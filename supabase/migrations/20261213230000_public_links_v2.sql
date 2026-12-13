-- Shelf: public links, second design (Joey, 2026-12-13).
--   * No passwords anywhere: the password columns and functions are removed. Existing links keep working (same code).
--   * View links: view AND download by default. The owner can turn on limits per link: block downloads, block
--     copying, block printing. Downloads are refused by the Edge Function when blocked; copy/print are applied by the
--     public page (see the function for what the server can and can't enforce).
--   * Add-photos links (albums only): anyone with the link can upload photos/videos into the album, no account.
--     Separate link, separate code, revoked on its own. Uploads count toward the album owner's storage like any upload.
--   * Short codes (10 characters, letters and digits) for new links: <site>/s/<code>.
--   * Still: RLS on with no policies and no grants; owner RPCs refuse OAuth (MCP) tokens; viewer and upload functions
--     run only as service_role (called by the Edge Function `share`).

-- ---------- remove the password design ----------
drop function if exists public.public_link_password(uuid, boolean);
drop function if exists public.pl_new_password();
drop function if exists public.public_link_open(text, text, text, uuid);
drop function if exists public.public_link_file(text, text, uuid);
drop function if exists public.pl_unlock(text, text, text);
drop function if exists public.pl_stamp(public.public_links);
drop function if exists public.public_link_list();
drop function if exists public.public_link_create(text, uuid, boolean, boolean, timestamptz);
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.public_links'::regclass and contype = 'c'
           and (pg_get_constraintdef(oid) ilike '%password%' or pg_get_constraintdef(oid) ilike '%char_length(token)%') loop
    execute format('alter table public.public_links drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.public_links drop column if exists password_hash, drop column if exists password_set_at;

-- ---------- new columns ----------
alter table public.public_links
  add column if not exists kind text not null default 'view',
  add column if not exists allow_copy boolean not null default true,
  add column if not exists allow_print boolean not null default true,
  add column if not exists upload_window_start timestamptz,
  add column if not exists upload_window_count int not null default 0;
alter table public.public_links alter column allow_download set default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'public_links_kind_check') then
    alter table public.public_links add constraint public_links_kind_check check (kind in ('view', 'upload'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'public_links_upload_albums_only') then
    alter table public.public_links add constraint public_links_upload_albums_only check (kind = 'view' or album_id is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'public_links_token_len') then
    alter table public.public_links add constraint public_links_token_len check (token ~ '^[A-Za-z0-9_-]{10,64}$');
  end if;
end $$;
drop index if exists public.public_links_one_per_item;
create unique index if not exists public_links_one_per_item_kind on public.public_links (coalesce(file_id, folder_id, album_id), kind);

-- Files that came in through an add-photos link and are not finished yet (so only that link can finish or cancel them).
create table if not exists public.public_link_uploads (
  file_id uuid primary key references public.files (id) on delete cascade,
  link_id uuid not null references public.public_links (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.public_link_uploads enable row level security;
revoke all on public.public_link_uploads from public, anon, authenticated;

-- 10 characters from 62 letters and digits (~59 bits), looked up through the function only.
create or replace function public.pl_new_token() returns text
language plpgsql volatile set search_path = '' as $$
declare
  abc constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  b bytea; s text;
begin
  loop
    b := extensions.gen_random_bytes(10); s := '';
    for i in 0..9 loop s := s || substr(abc, (get_byte(b, i) % 62) + 1, 1); end loop;
    exit when not exists (select 1 from public.public_links where token = s);
  end loop;
  return s;
end $$;
revoke execute on function public.pl_new_token() from public, anon, authenticated;

-- ---------- owner side ----------
create or replace function public.public_link_list()
returns table (id uuid, kind text, item_type text, item_id uuid, item_name text, item_kind text, item_trashed boolean, token text,
               allow_download boolean, allow_copy boolean, allow_print boolean, expires_at timestamptz, last_opened_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.pl_actor();
begin
  return query
  select l.id, l.kind,
         case when l.file_id is not null then 'file' when l.folder_id is not null then 'folder' else 'album' end,
         coalesce(l.file_id, l.folder_id, l.album_id),
         coalesce(fi.name, fo.name, al.name),
         coalesce(fi.mime, ''),
         coalesce(fi.trashed_at, fo.trashed_at) is not null,
         l.token, l.allow_download, l.allow_copy, l.allow_print, l.expires_at, l.last_opened_at, l.created_at
  from public.public_links l
  left join public.files fi on fi.id = l.file_id
  left join public.folders fo on fo.id = l.folder_id
  left join public.albums al on al.id = l.album_id
  where l.owner = me
  order by l.created_at desc;
end $$;

create or replace function public.public_link_create(p_type text, p_id uuid, p_kind text default 'view', p_expires_at timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor(); r public.public_links;
begin
  if coalesce(p_kind, '') not in ('view', 'upload') then raise exception 'Unknown link type'; end if;
  if p_kind = 'upload' and p_type <> 'album' then raise exception 'Add-photos links are for albums'; end if;
  if p_type = 'file' then
    if not exists (select 1 from public.files f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'folder' then
    if not exists (select 1 from public.folders f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'album' then
    if not exists (select 1 from public.albums a where a.id = p_id and a.owner = me) then raise exception 'Only the owner can share this'; end if;
  else raise exception 'Unknown item type';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if exists (select 1 from public.public_links l where coalesce(l.file_id, l.folder_id, l.album_id) = p_id and l.kind = p_kind) then
    raise exception 'This already has that link';
  end if;
  insert into public.public_links (owner, kind, file_id, folder_id, album_id, token, expires_at)
  values (me, p_kind, case when p_type = 'file' then p_id end, case when p_type = 'folder' then p_id end, case when p_type = 'album' then p_id end,
          public.pl_new_token(), p_expires_at)
  returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token);
end $$;

-- p_patch keys: allow_download, allow_copy, allow_print (bool), expires_at (timestamptz or null). Only keys present change.
create or replace function public.public_link_update(p_id uuid, p_patch jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor(); exp timestamptz;
begin
  if not exists (select 1 from public.public_links l where l.id = p_id and l.owner = me) then raise exception 'Link not found'; end if;
  update public.public_links set
    allow_download = case when p_patch ? 'allow_download' then coalesce((p_patch ->> 'allow_download')::boolean, true) else allow_download end,
    allow_copy = case when p_patch ? 'allow_copy' then coalesce((p_patch ->> 'allow_copy')::boolean, true) else allow_copy end,
    allow_print = case when p_patch ? 'allow_print' then coalesce((p_patch ->> 'allow_print')::boolean, true) else allow_print end,
    updated_at = now()
  where id = p_id;
  if p_patch ? 'expires_at' then
    exp := nullif(p_patch ->> 'expires_at', '')::timestamptz;
    if exp is not null and exp <= now() then raise exception 'Pick an expiry date in the future'; end if;
    update public.public_links set expires_at = exp, updated_at = now() where id = p_id;
  end if;
end $$;

revoke execute on function public.public_link_list(), public.public_link_create(text, uuid, text, timestamptz), public.public_link_update(uuid, jsonb) from public, anon;
grant execute on function public.public_link_list(), public.public_link_create(text, uuid, text, timestamptz), public.public_link_update(uuid, jsonb) to authenticated;

-- ---------- viewer / uploader side (Edge Function only, as service_role) ----------
create or replace function public.pl_live(p_token text) returns public.public_links
language plpgsql stable security definer set search_path = '' as $$
declare l public.public_links;
begin
  select * into l from public.public_links where token = p_token;
  if not found or (l.expires_at is not null and l.expires_at <= now()) then raise exception 'gone'; end if;
  if l.file_id is not null and not exists (select 1 from public.files f where f.id = l.file_id and f.trashed_at is null and f.ready) then raise exception 'gone'; end if;
  if l.folder_id is not null and not public.pl_folder_within(l.folder_id, l.folder_id) then raise exception 'gone'; end if;
  return l;
end $$;

-- The album's newest photo: the cover on the add-photos page (the only file an add-photos link can read).
create or replace function public.pl_album_cover(aid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.album_photos ap join public.files f on f.id = ap.file_id
  where ap.album_id = aid and f.trashed_at is null and f.ready and f.library = 'photos' and f.mime like 'image/%'
  order by ap.added_at desc limit 1
$$;

create or replace function public.public_link_open(p_token text, p_folder uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.public_links;
  cur uuid; crumbs jsonb := '[]'::jsonb; folders jsonb := '[]'::jsonb; files jsonb := '[]'::jsonb;
  item_type text; item_name text; cover uuid;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  update public.public_links set last_opened_at = now() where id = l.id and (last_opened_at is null or last_opened_at < now() - interval '1 minute');

  if l.kind = 'upload' then
    select name into item_name from public.albums where id = l.album_id;
    cover := public.pl_album_cover(l.album_id);
    return jsonb_build_object('link', jsonb_build_object('kind', 'upload', 'expires_at', l.expires_at, 'max_bytes', 52428800),
      'item', jsonb_build_object('type', 'album', 'name', item_name),
      'cover', case when cover is null then null else jsonb_build_object('id', cover) end);
  end if;

  if l.file_id is not null then
    item_type := 'file';
    select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at)), min(f.name)
      into files, item_name from public.files f where f.id = l.file_id;
  elsif l.folder_id is not null then
    item_type := 'folder';
    select name into item_name from public.folders where id = l.folder_id;
    cur := coalesce(p_folder, l.folder_id);
    if not public.pl_folder_within(cur, l.folder_id) then return jsonb_build_object('error', 'not_found'); end if;
    with recursive up as (
      select id, parent_id, name, 0 as d from public.folders where id = cur
      union all
      select p.id, p.parent_id, p.name, up.d + 1 from public.folders p join up on p.id = up.parent_id where up.id <> l.folder_id and up.d < 64
    ) select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by d desc), '[]') into crumbs from up;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'color', f.color, 'modified', f.updated_at) order by lower(f.name)), '[]')
      into folders from public.folders f where f.parent_id = cur and f.trashed_at is null;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at) order by lower(f.name)), '[]')
      into files from public.files f where f.folder_id = cur and f.trashed_at is null and f.ready;
  else
    item_type := 'album';
    select name into item_name from public.albums where id = l.album_id;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at) order by ap.added_at desc), '[]')
      into files from public.album_photos ap join public.files f on f.id = ap.file_id
      where ap.album_id = l.album_id and f.trashed_at is null and f.ready and f.library = 'photos';
  end if;

  return jsonb_build_object(
    'link', jsonb_build_object('kind', 'view', 'downloads', l.allow_download, 'copy', l.allow_copy, 'print', l.allow_print, 'expires_at', l.expires_at),
    'item', jsonb_build_object('type', item_type, 'name', item_name),
    'crumbs', crumbs, 'folders', folders, 'files', coalesce(files, '[]'::jsonb));
end $$;

-- One file through a link. View links: the shared file, anything in the shared folder tree, or in the shared album.
-- Add-photos links: only the album cover. 'downloads' says whether it may be sent as a download.
create or replace function public.public_link_file(p_token text, p_file uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.public_links; f public.files;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  select * into f from public.files where id = p_file and trashed_at is null and ready;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if l.kind = 'upload' then
    if f.id is distinct from public.pl_album_cover(l.album_id) then return jsonb_build_object('error', 'not_found'); end if;
    return jsonb_build_object('path', f.storage_path, 'name', f.name, 'mime', f.mime, 'size', f.size, 'downloads', false);
  end if;
  if not (
    (l.file_id is not null and f.id = l.file_id)
    or (l.folder_id is not null and f.folder_id is not null and public.pl_folder_within(f.folder_id, l.folder_id))
    or (l.album_id is not null and f.library = 'photos' and exists (select 1 from public.album_photos ap where ap.album_id = l.album_id and ap.file_id = f.id))
  ) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('path', f.storage_path, 'name', f.name, 'mime', f.mime, 'size', f.size, 'downloads', l.allow_download);
end $$;

-- Run the rest of this transaction as the album owner, so the normal file triggers (owner, storage path, quota,
-- "upload really finished" size check) apply to anonymous uploads exactly as to the owner's own uploads.
create or replace function public.pl_as(uid uuid) returns void
language sql volatile set search_path = '' as $$
  select set_config('request.jwt.claim.sub', uid::text, true),
         set_config('request.jwt.claims', jsonb_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
$$;

-- Same rules as uploading in Photos: photos and videos only, at most 50 MB each (the storage limit).
-- Abuse limit: 300 uploads per link per hour.
create or replace function public.public_link_upload_begin(p_token text, p_name text, p_size bigint, p_mime text)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.public_links; nm text := left(trim(coalesce(p_name, '')), 255); ext text; mime text := lower(coalesce(p_mime, '')); fid uuid := gen_random_uuid(); r public.files;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  if l.kind <> 'upload' then return jsonb_build_object('error', 'not_allowed'); end if;
  if nm = '' then nm := 'Photo'; end if;
  ext := lower(substring(nm from '\.([A-Za-z0-9]{1,6})$'));
  if not (mime ~ '^(image|video)/[a-z0-9.+-]+$' or ext in ('jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'mov', 'mp4', 'm4v', 'webm')) then
    return jsonb_build_object('error', 'type');
  end if;
  if mime !~ '^(image|video)/' then
    mime := case ext when 'heic' then 'image/heic' when 'heif' then 'image/heif' when 'mov' then 'video/quicktime' when 'mp4' then 'video/mp4' when 'm4v' then 'video/x-m4v'
      when 'webm' then 'video/webm' when 'png' then 'image/png' when 'gif' then 'image/gif' when 'webp' then 'image/webp' when 'avif' then 'image/avif' else 'image/jpeg' end;
  end if;
  if coalesce(p_size, 0) <= 0 or p_size > 52428800 then return jsonb_build_object('error', 'size'); end if;
  if l.upload_window_start is null or l.upload_window_start < now() - interval '1 hour' then
    update public.public_links set upload_window_start = now(), upload_window_count = 1 where id = l.id;
  elsif l.upload_window_count >= 300 then
    return jsonb_build_object('error', 'rate');
  else
    update public.public_links set upload_window_count = upload_window_count + 1 where id = l.id;
  end if;
  perform public.pl_as(l.owner);
  begin
    insert into public.files (id, folder_id, library, name, size, mime) values (fid, null, 'photos', nm, p_size, mime) returning * into r;
  exception when others then
    if sqlerrm ilike '%storage limit%' then return jsonb_build_object('error', 'full'); end if;
    raise;
  end;
  insert into public.public_link_uploads (file_id, link_id) values (r.id, l.id);
  return jsonb_build_object('file', r.id, 'path', r.storage_path);
end $$;

create or replace function public.public_link_upload_finish(p_token text, p_file uuid, p_width int default null, p_height int default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare l public.public_links;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  if l.kind <> 'upload' or not exists (select 1 from public.public_link_uploads u where u.file_id = p_file and u.link_id = l.id) then
    return jsonb_build_object('error', 'not_found');
  end if;
  perform public.pl_as(l.owner);
  begin
    update public.files set ready = true,
      width = case when p_width between 1 and 100000 then p_width else width end,
      height = case when p_height between 1 and 100000 then p_height else height end
    where id = p_file;
  exception when others then
    if sqlerrm ilike '%storage limit%' then return jsonb_build_object('error', 'full'); end if;
    if sqlerrm ilike '%upload not finished%' then return jsonb_build_object('error', 'not_uploaded'); end if;
    raise;
  end;
  insert into public.album_photos (album_id, file_id) values (l.album_id, p_file) on conflict do nothing;
  delete from public.public_link_uploads where file_id = p_file;
  return jsonb_build_object('ok', true);
end $$;

-- A failed or canceled upload: remove its pending row. Returns the storage path so the function can delete the object.
create or replace function public.public_link_upload_abort(p_token text, p_file uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare l public.public_links; p text;
begin
  select * into l from public.public_links where token = p_token;
  if not found or not exists (select 1 from public.public_link_uploads u where u.file_id = p_file and u.link_id = l.id) then return jsonb_build_object('error', 'not_found'); end if;
  delete from public.files where id = p_file and not ready returning storage_path into p;
  return jsonb_build_object('path', p);
end $$;

revoke execute on function public.pl_live(text), public.pl_album_cover(uuid), public.pl_as(uuid),
  public.public_link_open(text, uuid), public.public_link_file(text, uuid),
  public.public_link_upload_begin(text, text, bigint, text), public.public_link_upload_finish(text, uuid, int, int), public.public_link_upload_abort(text, uuid)
  from public, anon, authenticated;
grant execute on function public.public_link_open(text, uuid), public.public_link_file(text, uuid),
  public.public_link_upload_begin(text, text, bigint, text), public.public_link_upload_finish(text, uuid, int, int), public.public_link_upload_abort(text, uuid)
  to service_role;

notify pgrst, 'reload schema';

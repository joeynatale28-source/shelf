-- Shelf: public share links. A file, folder or album can get one link that anyone can open without an account.
--   * The link opens share.html, a clean public page. That page never talks to the database: it only calls the
--     Edge Function `share`, which uses the two service-role-only functions at the bottom of this file.
--   * Nobody but the owner's own RPCs and the service role can read public_links: RLS on, no policies, no grants.
--   * Password: generated here, returned once by the call that creates or resets it, stored only as a bcrypt hash.
--     Resetting or turning it off/on changes password_set_at, which kills every viewer ticket made before.
--   * Downloads off = view-only: the function refuses download requests for that link (checked on every request).
--   * Revoke deletes the row; expiry is checked on every request. Both take effect on the next request.
--   * Folder and album links read the live tree, so things added later are included; trashed things are not.
--   * OAuth (MCP) tokens can't manage public links: every owner RPC refuses a token that carries a client_id.

create table if not exists public.public_links (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  file_id uuid references public.files (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  album_id uuid references public.albums (id) on delete cascade,
  token text not null unique check (char_length(token) >= 32),
  allow_download boolean not null default false,
  password_hash text,
  password_set_at timestamptz,
  expires_at timestamptz,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(file_id, folder_id, album_id) = 1),
  check ((password_hash is null) = (password_set_at is null))
);
create unique index if not exists public_links_one_per_item on public.public_links (coalesce(file_id, folder_id, album_id));
create index if not exists public_links_owner on public.public_links (owner);
alter table public.public_links enable row level security;
revoke all on public.public_links from public, anon, authenticated;

-- ---------- helpers ----------
create or replace function public.pl_actor() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if coalesce(auth.jwt() ->> 'client_id', '') <> '' then raise exception 'Public links can only be managed in the Shelf app' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- 16 characters in 4 groups (about 90 bits), no look-alike characters: e.g. k7Pm-x9Qa-R4tz-Hw2c
create or replace function public.pl_new_password() returns text
language plpgsql volatile set search_path = '' as $$
declare
  abc constant text := 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(16);
  s text := '';
begin
  for i in 0..15 loop
    s := s || substr(abc, (get_byte(b, i) % char_length(abc)) + 1, 1);
    if i in (3, 7, 11) then s := s || '-'; end if;
  end loop;
  return s;
end $$;

create or replace function public.pl_new_token() returns text
language sql volatile set search_path = '' as $$
  select translate(rtrim(encode(extensions.gen_random_bytes(24), 'base64'), '='), '+/', '-_')
$$;

revoke execute on function public.pl_actor(), public.pl_new_password(), public.pl_new_token() from public, anon, authenticated;

-- ---------- owner side (signed-in app only) ----------
create or replace function public.public_link_list()
returns table (id uuid, item_type text, item_id uuid, item_name text, item_kind text, item_trashed boolean, token text,
               allow_download boolean, has_password boolean, expires_at timestamptz, last_opened_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.pl_actor();
begin
  return query
  select l.id,
         case when l.file_id is not null then 'file' when l.folder_id is not null then 'folder' else 'album' end,
         coalesce(l.file_id, l.folder_id, l.album_id),
         coalesce(fi.name, fo.name, al.name),
         coalesce(fi.mime, ''),
         coalesce(fi.trashed_at, fo.trashed_at) is not null,
         l.token, l.allow_download, l.password_hash is not null, l.expires_at, l.last_opened_at, l.created_at
  from public.public_links l
  left join public.files fi on fi.id = l.file_id
  left join public.folders fo on fo.id = l.folder_id
  left join public.albums al on al.id = l.album_id
  where l.owner = me
  order by l.created_at desc;
end $$;

create or replace function public.public_link_create(p_type text, p_id uuid, p_allow_download boolean default false,
                                                     p_password boolean default false, p_expires_at timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := public.pl_actor();
  pw text;
  r public.public_links;
begin
  if p_type = 'file' then
    if not exists (select 1 from public.files f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'folder' then
    if not exists (select 1 from public.folders f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'album' then
    if not exists (select 1 from public.albums a where a.id = p_id and a.owner = me) then raise exception 'Only the owner can share this'; end if;
  else raise exception 'Unknown item type';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if exists (select 1 from public.public_links l where coalesce(l.file_id, l.folder_id, l.album_id) = p_id) then
    raise exception 'This already has a public link';
  end if;
  if p_password then pw := public.pl_new_password(); end if;
  insert into public.public_links (owner, file_id, folder_id, album_id, token, allow_download, password_hash, password_set_at, expires_at)
  values (me, case when p_type = 'file' then p_id end, case when p_type = 'folder' then p_id end, case when p_type = 'album' then p_id end,
          public.pl_new_token(), coalesce(p_allow_download, false),
          case when pw is not null then extensions.crypt(pw, extensions.gen_salt('bf', 10)) end,
          case when pw is not null then clock_timestamp() end, p_expires_at)
  returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token, 'password', pw);
end $$;

-- p_patch keys: allow_download (bool), expires_at (timestamptz or null to clear). Only keys present are changed.
create or replace function public.public_link_update(p_id uuid, p_patch jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor(); exp timestamptz;
begin
  if not exists (select 1 from public.public_links l where l.id = p_id and l.owner = me) then raise exception 'Link not found'; end if;
  if p_patch ? 'allow_download' then
    update public.public_links set allow_download = coalesce((p_patch ->> 'allow_download')::boolean, false), updated_at = now() where id = p_id;
  end if;
  if p_patch ? 'expires_at' then
    exp := nullif(p_patch ->> 'expires_at', '')::timestamptz;
    if exp is not null and exp <= now() then raise exception 'Pick an expiry date in the future'; end if;
    update public.public_links set expires_at = exp, updated_at = now() where id = p_id;
  end if;
end $$;

-- Turn the password on (or reset it): returns the new password, the only time it is ever shown. Off: returns null.
create or replace function public.public_link_password(p_id uuid, p_on boolean)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor(); pw text;
begin
  if not exists (select 1 from public.public_links l where l.id = p_id and l.owner = me) then raise exception 'Link not found'; end if;
  if p_on then
    pw := public.pl_new_password();
    update public.public_links set password_hash = extensions.crypt(pw, extensions.gen_salt('bf', 10)), password_set_at = clock_timestamp(), updated_at = now() where id = p_id;
  else
    update public.public_links set password_hash = null, password_set_at = null, updated_at = now() where id = p_id;
  end if;
  return pw;
end $$;

create or replace function public.public_link_revoke(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor();
begin
  delete from public.public_links where id = p_id and owner = me;
  if not found then raise exception 'Link not found'; end if;
end $$;

revoke execute on function public.public_link_list(), public.public_link_create(text, uuid, boolean, boolean, timestamptz),
  public.public_link_update(uuid, jsonb), public.public_link_password(uuid, boolean), public.public_link_revoke(uuid) from public, anon;
grant execute on function public.public_link_list(), public.public_link_create(text, uuid, boolean, boolean, timestamptz),
  public.public_link_update(uuid, jsonb), public.public_link_password(uuid, boolean), public.public_link_revoke(uuid) to authenticated;

-- ---------- viewer side (Edge Function `share` only, as service_role) ----------
-- The password stamp a viewer ticket is bound to. Changes whenever the password is set, reset or removed.
create or replace function public.pl_stamp(l public.public_links) returns text
language sql immutable set search_path = '' as $$
  select coalesce(to_char(l.password_set_at at time zone 'UTC', 'YYYYMMDDHH24MISSUS'), 'open')
$$;

-- Is folder f inside (or equal to) folder root, with nothing on the way trashed?
create or replace function public.pl_folder_within(f uuid, root uuid) returns boolean
language sql stable set search_path = '' as $$
  with recursive up as (
    select id, parent_id, trashed_at, 0 as d from public.folders where id = f
    union all
    select p.id, p.parent_id, p.trashed_at, up.d + 1 from public.folders p join up on p.id = up.parent_id
    where up.id <> root and up.d < 64
  )
  select exists (select 1 from up where id = root) and not exists (select 1 from up where trashed_at is not null)
$$;

-- Find a live link and check access. Returns the row, or raises 'gone' / 'locked' / 'wrong_password'.
-- Access is granted by the right password, or by a ticket stamp (verified by the function) equal to the current stamp.
create or replace function public.pl_unlock(p_token text, p_password text, p_stamp text)
returns public.public_links
language plpgsql stable security definer set search_path = '' as $$
declare l public.public_links;
begin
  select * into l from public.public_links where token = p_token;
  if not found or (l.expires_at is not null and l.expires_at <= now()) then raise exception 'gone'; end if;
  if l.file_id is not null and not exists (select 1 from public.files f where f.id = l.file_id and f.trashed_at is null and f.ready) then raise exception 'gone'; end if;
  if l.folder_id is not null and not public.pl_folder_within(l.folder_id, l.folder_id) then raise exception 'gone'; end if;
  if p_stamp is not null and p_stamp = public.pl_stamp(l) then return l; end if;
  if l.password_hash is null then return l; end if;
  if coalesce(p_password, '') = '' then raise exception 'locked'; end if;
  if extensions.crypt(p_password, l.password_hash) <> l.password_hash then raise exception 'wrong_password'; end if;
  return l;
end $$;

-- What the public page shows. Nothing (not even a name) is returned for a locked link.
create or replace function public.public_link_open(p_token text, p_password text default null, p_stamp text default null, p_folder uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.public_links;
  root_name text; cur uuid; crumbs jsonb := '[]'::jsonb; folders jsonb := '[]'::jsonb; files jsonb := '[]'::jsonb;
  item_type text; item_name text;
begin
  begin
    l := public.pl_unlock(p_token, p_password, p_stamp);
  exception when others then
    if sqlerrm in ('gone', 'locked', 'wrong_password') then return jsonb_build_object('error', sqlerrm); end if;
    raise;
  end;
  update public.public_links set last_opened_at = now() where id = l.id and (last_opened_at is null or last_opened_at < now() - interval '1 minute');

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
    'link', jsonb_build_object('id', l.id, 'stamp', public.pl_stamp(l), 'downloads', l.allow_download, 'expires_at', l.expires_at),
    'item', jsonb_build_object('type', item_type, 'name', item_name),
    'crumbs', crumbs, 'folders', folders, 'files', coalesce(files, '[]'::jsonb));
end $$;

-- One file through a link: only if it is the shared file, inside the shared folder tree, or in the shared album.
create or replace function public.public_link_file(p_token text, p_stamp text, p_file uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.public_links; f public.files;
begin
  begin
    l := public.pl_unlock(p_token, null, p_stamp);
  exception when others then
    if sqlerrm in ('gone', 'locked', 'wrong_password') then return jsonb_build_object('error', sqlerrm); end if;
    raise;
  end;
  if p_stamp is distinct from public.pl_stamp(l) then return jsonb_build_object('error', 'locked'); end if;
  select * into f from public.files where id = p_file and trashed_at is null and ready;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if not (
    (l.file_id is not null and f.id = l.file_id)
    or (l.folder_id is not null and f.folder_id is not null and public.pl_folder_within(f.folder_id, l.folder_id))
    or (l.album_id is not null and f.library = 'photos' and exists (select 1 from public.album_photos ap where ap.album_id = l.album_id and ap.file_id = f.id))
  ) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('path', f.storage_path, 'name', f.name, 'mime', f.mime, 'size', f.size, 'downloads', l.allow_download);
end $$;

revoke execute on function public.pl_stamp(public.public_links), public.pl_folder_within(uuid, uuid), public.pl_unlock(text, text, text),
  public.public_link_open(text, text, text, uuid), public.public_link_file(text, text, uuid) from public, anon, authenticated;
grant execute on function public.public_link_open(text, text, text, uuid), public.public_link_file(text, text, uuid) to service_role;

notify pgrst, 'reload schema';

-- Sharing is links only: one public view link per file, folder or album. The add-photos (upload) links are removed.
-- Any pending anonymous upload rows are cleaned up first, then upload links, functions and the helper table go.
delete from public.files where id in (select file_id from public.public_link_uploads) and not ready;
delete from public.public_links where kind = 'upload';

drop function if exists public.public_link_upload_begin(text, text, bigint, text);
drop function if exists public.public_link_upload_finish(text, uuid, int, int);
drop function if exists public.public_link_upload_abort(text, uuid);
drop function if exists public.pl_as(uuid);
drop table if exists public.public_link_uploads;

alter table public.public_links drop constraint if exists public_links_upload_albums_only;
alter table public.public_links drop constraint if exists public_links_kind_check;
alter table public.public_links add constraint public_links_kind_check check (kind = 'view');

create or replace function public.public_link_create(p_type text, p_id uuid, p_kind text default 'view', p_expires_at timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.pl_actor(); r public.public_links;
begin
  if coalesce(p_kind, 'view') <> 'view' then raise exception 'Unknown link type'; end if;
  if p_type = 'file' then
    if not exists (select 1 from public.files f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'folder' then
    if not exists (select 1 from public.folders f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'album' then
    if not exists (select 1 from public.albums a where a.id = p_id and a.owner = me) then raise exception 'Only the owner can share this'; end if;
  else raise exception 'Unknown item type';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if exists (select 1 from public.public_links l where coalesce(l.file_id, l.folder_id, l.album_id) = p_id and l.kind = 'view') then
    raise exception 'This already has a link';
  end if;
  insert into public.public_links (owner, kind, file_id, folder_id, album_id, token, expires_at)
  values (me, 'view', case when p_type = 'file' then p_id end, case when p_type = 'folder' then p_id end, case when p_type = 'album' then p_id end,
          public.pl_new_token(), p_expires_at)
  returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token);
end $$;

notify pgrst, 'reload schema';

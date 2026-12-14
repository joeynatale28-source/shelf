-- Public pages show exactly what the owner sees in Photos: a Live Photo's short .MOV (a video with the same name as a
-- picture in the owner's Photos) is the picture's motion, not a separate item, so it is left out of public album pages
-- and cannot be fetched through them. Album items come in the order the app shows them (added first to last).
create or replace function public.pl_is_companion(f public.files) returns boolean
language sql stable security definer set search_path = '' as $$
  select f.library = 'photos'
    and (f.mime like 'video/%' or lower(f.name) ~ '\.(mp4|mov|m4v|webm)$')
    and exists (
      select 1 from public.files s
      where s.owner = f.owner and s.library = 'photos' and s.trashed_at is null and s.ready and s.id <> f.id
        and (s.mime like 'image/%' or lower(s.name) ~ '\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|svg)$')
        and lower(regexp_replace(s.name, '\.[^.]+$', '')) = lower(regexp_replace(f.name, '\.[^.]+$', '')))
$$;
revoke execute on function public.pl_is_companion(public.files) from public, anon, authenticated;

create or replace function public.public_link_open(p_token text, p_folder uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.public_links;
  cur uuid; crumbs jsonb := '[]'::jsonb; folders jsonb := '[]'::jsonb; files jsonb := '[]'::jsonb;
  item_type text; item_name text;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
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
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at) order by ap.added_at, f.id), '[]')
      into files from public.album_photos ap join public.files f on f.id = ap.file_id
      where ap.album_id = l.album_id and f.trashed_at is null and f.ready and f.library = 'photos' and not public.pl_is_companion(f);
  end if;

  return jsonb_build_object(
    'link', jsonb_build_object('kind', 'view', 'downloads', l.allow_download, 'copy', l.allow_copy, 'print', l.allow_print, 'expires_at', l.expires_at),
    'item', jsonb_build_object('type', item_type, 'name', item_name),
    'crumbs', crumbs, 'folders', folders, 'files', coalesce(files, '[]'::jsonb));
end $$;

-- One file through a link. View links: the shared file, anything in the shared folder tree, or in the shared album.
-- 'downloads' says whether it may be sent as a download.
create or replace function public.public_link_file(p_token text, p_file uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.public_links; f public.files;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  select * into f from public.files where id = p_file and trashed_at is null and ready;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if not (
    (l.file_id is not null and f.id = l.file_id)
    or (l.folder_id is not null and f.folder_id is not null and public.pl_folder_within(f.folder_id, l.folder_id))
    or (l.album_id is not null and f.library = 'photos' and not public.pl_is_companion(f) and exists (select 1 from public.album_photos ap where ap.album_id = l.album_id and ap.file_id = f.id))
  ) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('path', f.storage_path, 'name', f.name, 'mime', f.mime, 'size', f.size, 'downloads', l.allow_download);
end $$;

revoke execute on function public.public_link_open(text, uuid), public.public_link_file(text, uuid) from public, anon, authenticated;
grant execute on function public.public_link_open(text, uuid), public.public_link_file(text, uuid) to service_role;

notify pgrst, 'reload schema';

-- Link previews: what a chat app (iMessage, WhatsApp, Slack, Discord, email…) shows when a Shelf link is pasted.
-- public_link_preview(code) gives just enough to write the title, description and preview picture of one link:
-- the item's name and type, counts and sizes, and up to four pictures (files that already have a server thumbnail,
-- in the order the album cover uses). It never returns storage paths of originals, never marks the link as opened
-- (a chat app fetching a preview is not someone opening it), and a revoked, expired or trashed link is just 'gone'.
-- Called only by the Edge Function `share` (service role).
-- What a public album page shows (Live Photo motion clips left out, same as public_link_open), in album order
create or replace function public.pl_album_items(aid uuid)
returns table (id uuid, video boolean, added_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, (x.mime like 'video/%' or lower(x.name) ~ '\.(mp4|mov|m4v|webm)$'), ap.added_at
  from public.album_photos ap join public.files x on x.id = ap.file_id
  where ap.album_id = aid and x.trashed_at is null and x.ready and x.library = 'photos' and not public.pl_is_companion(x)
$$;
revoke execute on function public.pl_album_items(uuid) from public, anon, authenticated;

create or replace function public.public_link_preview(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.public_links;
  f public.files;
  item jsonb; pics jsonb := '[]'::jsonb;
begin
  begin l := public.pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;

  if l.file_id is not null then
    select * into f from public.files where id = l.file_id;
    item := jsonb_build_object('type', 'file', 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height,
      'modified', f.updated_at, 'created', f.created_at,
      'duration', (select t.duration from public.file_thumbs t where t.file_id = f.id));
    select coalesce(jsonb_agg(jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint)), '[]')
      into pics from public.file_thumbs t where t.file_id = f.id;

  elsif l.folder_id is not null then
    with kids as (
      select x.id, x.name, x.size, x.mime from public.files x where x.folder_id = l.folder_id and x.trashed_at is null and x.ready
    )
    select jsonb_build_object('type', 'folder', 'name', (select name from public.folders where id = l.folder_id),
      'files', (select count(*) from kids),
      'folders', (select count(*) from public.folders c where c.parent_id = l.folder_id and c.trashed_at is null),
      'size', (select coalesce(sum(size), 0) from kids))
      into item;
    select coalesce(jsonb_agg(p), '[]') into pics from (
      select jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint, 'video', x.mime like 'video/%',
        'media', x.mime like 'image/%' or x.mime like 'video/%') p
      from public.files x join public.file_thumbs t on t.file_id = x.id
      where x.folder_id = l.folder_id and x.trashed_at is null and x.ready
      order by (x.mime like 'image/%') desc, (x.mime like 'video/%') desc, lower(x.name)
      limit 4) s;

  else
    select jsonb_build_object('type', 'album', 'name', (select name from public.albums where id = l.album_id),
      'items', count(*), 'videos', count(*) filter (where ps.video))
      into item from public.pl_album_items(l.album_id) ps;
    select coalesce(jsonb_agg(p), '[]') into pics from (
      select jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint, 'video', ps.video) p
      from public.pl_album_items(l.album_id) ps join public.file_thumbs t on t.file_id = ps.id
      order by ps.video, ps.added_at, ps.id
      limit 4) s;
  end if;

  return jsonb_build_object(
    'link', jsonb_build_object('id', l.id, 'owner', l.owner, 'downloads', l.allow_download, 'expires_at', l.expires_at),
    'item', item,
    'pics', pics);
end $$;

revoke execute on function public.public_link_preview(text) from public, anon, authenticated;
grant execute on function public.public_link_preview(text) to service_role;

notify pgrst, 'reload schema';

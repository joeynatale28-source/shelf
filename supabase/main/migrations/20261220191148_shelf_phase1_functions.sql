set check_function_bodies = off;
-- ============ Functions (bodies as live on the old project; only names changed) ============
create or replace function public.shelf_album_perm(aid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or aid is null then null
    when exists (select 1 from public.shelf_albums a where a.id = aid and a.owner = auth.uid()) then 'owner'
    else (
      select case when bool_or(s.permission = 'edit') then 'edit' when count(*) > 0 then 'view' end
      from public.shelf_shares s
      where s.album_id = aid and s.kind = 'person'
        and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.shelf_my_email())
    )
  end
$$;

create or replace function public.shelf_album_photos_photos_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.shelf_files f where f.id = new.file_id and f.library = 'photos') then
    raise exception 'Only photos uploaded in Photos can go in an album';
  end if;
  return new;
end $$;

create or replace function public.shelf_albums_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.owner := old.owner; new.created_at := old.created_at;
  if new.starred is distinct from old.starred and auth.uid() is not null and auth.uid() <> old.owner then
    raise exception 'Only the owner can star this';
  end if;
  return new;
end $$;

create or replace function public.shelf_file_perm(fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then null
    when f.owner = auth.uid() then 'owner'
    else (
      select case when bool_or(x.p in ('edit', 'owner')) then 'edit' when bool_or(x.p = 'view') then 'view' end
      from (
        select s.permission as p from public.shelf_shares s
        where s.file_id = f.id
          and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.shelf_my_email()))
            or (s.kind = 'link' and exists (select 1 from public.shelf_share_link_members m where m.share_id = s.id and m.user_id = auth.uid())))
        union all
        select public.shelf_folder_perm(f.folder_id) where f.folder_id is not null
        union all
        select 'view' where f.library = 'photos' and exists (
          select 1 from public.shelf_album_photos ap where ap.file_id = f.id and public.shelf_album_perm(ap.album_id) is not null)
      ) x
    )
  end
  from public.shelf_files f where f.id = fid
$$;

create or replace function public.shelf_files_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used bigint; lim bigint;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if new.folder_id is null then
    new.owner := auth.uid();
  else
    if coalesce(public.shelf_folder_perm(new.folder_id), '') not in ('owner', 'edit') then raise exception 'You can''t upload to that folder'; end if;
    select f.owner into new.owner from public.shelf_folders f where f.id = new.folder_id;
  end if;
  new.uploaded_by := auth.uid();
  new.storage_path := new.owner::text || '/' || new.id::text;
  new.ready := false; new.created_at := now(); new.updated_at := now();
  select u.bytes, u.quota into used, lim from public.shelf_storage_usage u where u.user_id = new.owner;
  if coalesce(used, 0) + new.size > coalesce(lim, 16106127360) then raise exception 'Storage limit reached (15 GB)'; end if;
  return new;
end $$;

create or replace function public.shelf_files_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare real_size bigint; used bigint; lim bigint;
begin
  new.id := old.id; new.owner := old.owner; new.storage_path := old.storage_path; new.size := old.size;
  new.uploaded_by := old.uploaded_by; new.created_at := old.created_at; new.mime := old.mime;
  if old.ready then
    new.ready := true;
  elsif new.ready then
    select (o.metadata ->> 'size')::bigint into real_size
    from storage.objects o where o.bucket_id = 'shelf-files' and o.name = old.storage_path;
    if real_size is null then raise exception 'Upload not finished'; end if;
    select u.bytes, u.quota into used, lim from public.shelf_storage_usage u where u.user_id = old.owner;
    if coalesce(used, 0) - old.size + real_size > coalesce(lim, 16106127360) then raise exception 'Storage limit reached (15 GB)'; end if;
    new.size := real_size;
  end if;
  if new.folder_id is distinct from old.folder_id then
    if new.folder_id is not null then
      if coalesce(public.shelf_folder_perm(new.folder_id), '') not in ('owner', 'edit') then raise exception 'You can''t move into that folder'; end if;
      if (select f.owner from public.shelf_folders f where f.id = new.folder_id) <> old.owner then raise exception 'Files can only move within the same Drive'; end if;
    elsif old.owner <> auth.uid() then
      raise exception 'Only the owner can move this to the top of My Drive';
    end if;
  end if;
  new.updated_at := case when new.starred is distinct from old.starred and new.name = old.name and new.folder_id is not distinct from old.folder_id and new.trashed_at is not distinct from old.trashed_at and new.ready = old.ready then old.updated_at else now() end;
  return new;
end $$;

create or replace function public.shelf_files_library_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.library is distinct from old.library then raise exception 'Drive and Photos are separate: a file can''t move between them'; end if;
  if new.library = 'photos' and new.folder_id is not null then raise exception 'Photos can''t be moved into Drive folders'; end if;
  return new;
end $$;

create or replace function public.shelf_files_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then perform public.shelf_refresh_usage(new.owner); end if;
  if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.owner <> new.owner) then perform public.shelf_refresh_usage(old.owner); end if;
  return null;
end $$;

create or replace function public.shelf_folder_perm(fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  with recursive anc as (
    select f.id, f.parent_id, 0 as depth from public.shelf_folders f where f.id = fid
    union all
    select f.id, f.parent_id, a.depth + 1 from public.shelf_folders f join anc a on f.id = a.parent_id where a.depth < 64
  )
  select case
    when auth.uid() is null or fid is null then null
    when exists (select 1 from public.shelf_folders f where f.id = fid and f.owner = auth.uid()) then 'owner'
    else (
      select case when bool_or(s.permission = 'edit') then 'edit' when count(*) > 0 then 'view' end
      from public.shelf_shares s join anc on s.folder_id = anc.id
      where (s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.shelf_my_email()))
         or (s.kind = 'link' and exists (select 1 from public.shelf_share_link_members m where m.share_id = s.id and m.user_id = auth.uid()))
    )
  end
$$;

create or replace function public.shelf_folders_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if new.parent_id is null then
    new.owner := auth.uid();
  else
    if coalesce(public.shelf_folder_perm(new.parent_id), '') not in ('owner', 'edit') then
      raise exception 'You can''t add to that folder';
    end if;
    select f.owner into new.owner from public.shelf_folders f where f.id = new.parent_id;
  end if;
  new.created_at := now(); new.updated_at := now();
  return new;
end $$;

create or replace function public.shelf_folders_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur uuid; depth int := 0;
begin
  new.id := old.id; new.owner := old.owner; new.created_at := old.created_at;
  if new.parent_id is distinct from old.parent_id then
    if new.parent_id is not null then
      if coalesce(public.shelf_folder_perm(new.parent_id), '') not in ('owner', 'edit') then raise exception 'You can''t move into that folder'; end if;
      if (select f.owner from public.shelf_folders f where f.id = new.parent_id) <> old.owner then raise exception 'Folders can only move within the same Drive'; end if;
      cur := new.parent_id;
      while cur is not null and depth < 64 loop
        if cur = old.id then raise exception 'Can''t move a folder into itself'; end if;
        select f.parent_id into cur from public.shelf_folders f where f.id = cur; depth := depth + 1;
      end loop;
    elsif old.owner <> auth.uid() then
      raise exception 'Only the owner can move this to the top of My Drive';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.shelf_is_link_member(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shelf_share_link_members m where m.share_id = sid and m.user_id = auth.uid())
$$;

create or replace function public.shelf_mcp_client_can(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shelf_mcp_grants g
    where g.user_id = auth.uid() and g.client_id = (auth.jwt() ->> 'client_id') and g.revoked_at is null
      and g.can_read and (p_perm = 'read' or (p_perm = 'write' and g.can_write) or (p_perm = 'delete' and g.can_delete))
  )
$$;

create or replace function public.shelf_mcp_drive_tool(p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  client text := (select auth.jwt() ->> 'client_id');
  g public.shelf_mcp_grants%rowtype;
  need text;
  res jsonb;
  target text;
  fid uuid;
  pid uuid;
  nm text;
  kind text;
  lim int := least(greatest(coalesce((p_args ->> 'limit')::int, 100), 1), 200);
  term text;
  sz bigint;
  paths text[];
  oldnm text;
  ipath text;
  iid uuid;
begin
  if actor is null or client is null or client = '' then
    raise exception 'OAuth client authorization required' using errcode = '42501';
  end if;
  select * into g from public.shelf_mcp_grants where user_id = actor and client_id = client and revoked_at is null;
  if not found then raise exception 'This assistant is not connected to Shelf' using errcode = '42501'; end if;
  need := case
    when p_tool in ('list_files', 'search_files', 'read_file') then 'read'
    when p_tool in ('create_folder', 'begin_upload', 'finish_upload', 'rename', 'move', 'set_starred', 'restore') then 'write'
    when p_tool in ('move_to_trash', 'delete_forever') then 'delete' end;
  if need is null then raise exception 'Unknown tool' using errcode = '22023'; end if;
  if not (g.can_read and (need = 'read' or (need = 'write' and g.can_write) or (need = 'delete' and g.can_delete))) then
    insert into public.shelf_mcp_audit (user_id, client_id, client_name, tool, target, result)
    values (actor, client, g.client_name, p_tool, left(coalesce(
      (select f.name from public.shelf_files f where f.id = public.shelf_mcp_try_uuid(p_args ->> 'id') and f.owner = actor),
      (select f.name from public.shelf_folders f where f.id = public.shelf_mcp_try_uuid(p_args ->> 'id') and f.owner = actor),
      p_args ->> 'name', p_args ->> 'query'), 300), 'refused: needs ' || need);
    return jsonb_build_object('refused', true, 'message', format(
      'Shelf refused %s: this connection was not given %s access. To allow it, disconnect it in Shelf Settings → Connections, reconnect, and turn on %s in the Shelf approval popup.',
      p_tool, initcap(need), initcap(need)));
  end if;

  if p_tool in ('read_file', 'rename', 'move', 'set_starred', 'restore', 'move_to_trash', 'delete_forever', 'finish_upload') then
    begin fid := (p_args ->> 'id')::uuid; exception when others then raise exception 'id must be a file or folder id' using errcode = '22023'; end;
    if fid is null then raise exception 'id is required' using errcode = '22023'; end if;
    if exists (select 1 from public.shelf_files f where f.id = fid and f.owner = actor and f.library = 'drive') then kind := 'file';
    elsif exists (select 1 from public.shelf_folders f where f.id = fid and f.owner = actor) then kind := 'folder';
    else raise exception 'Item not found in your Drive' using errcode = '22023'; end if;
  end if;
  if p_tool in ('create_folder', 'begin_upload', 'move') then
    if nullif(coalesce(p_args ->> 'folder_id', p_args ->> 'parent_id'), '') is not null then
      begin pid := coalesce(p_args ->> 'folder_id', p_args ->> 'parent_id')::uuid; exception when others then raise exception 'folder_id must be a folder id' using errcode = '22023'; end;
      if not exists (select 1 from public.shelf_folders f where f.id = pid and f.owner = actor and f.trashed_at is null) then
        raise exception 'Destination folder not found' using errcode = '22023';
      end if;
    end if;
  end if;
  if p_tool in ('create_folder', 'begin_upload', 'rename') then
    nm := btrim(coalesce(p_args ->> 'name', ''));
    if nm = '' or char_length(nm) > 255 then raise exception 'name is required, up to 255 characters' using errcode = '22023'; end if;
  end if;

  if fid is not null then
    oldnm := coalesce((select f.name from public.shelf_files f where f.id = fid), (select f.name from public.shelf_folders f where f.id = fid));
    ipath := public.shelf_mcp_item_path(fid);
  end if;

  if p_tool = 'list_files' then
    if nullif(p_args ->> 'folder_id', '') is not null then
      begin fid := (p_args ->> 'folder_id')::uuid; exception when others then raise exception 'folder_id must be a folder id' using errcode = '22023'; end;
      if not exists (select 1 from public.shelf_folders f where f.id = fid and f.owner = actor and f.trashed_at is null) then
        raise exception 'Folder not found' using errcode = '22023';
      end if;
    end if;
    target := coalesce((select f.name from public.shelf_folders f where f.id = fid), 'My Drive');
    select jsonb_build_object(
      'folder', case when fid is null then jsonb_build_object('id', null, 'name', 'My Drive')
                     else (select jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id) from public.shelf_folders f where f.id = fid) end,
      'folders', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'starred', f.starred, 'color', f.color, 'modified', f.updated_at) order by lower(f.name))
                 from public.shelf_folders f where f.owner = actor and f.trashed_at is null and f.parent_id is not distinct from fid), '[]'::jsonb),
      'files', coalesce((select jsonb_agg(x.j order by x.n) from (
                 select lower(f.name) n, jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'starred', f.starred, 'modified', f.updated_at) j
                 from public.shelf_files f where f.owner = actor and f.library = 'drive' and f.ready and f.trashed_at is null and f.folder_id is not distinct from fid
                 order by lower(f.name) limit lim) x), '[]'::jsonb)) into res;
  elsif p_tool = 'search_files' then
    term := trim(coalesce(p_args ->> 'query', ''));
    if term = '' or char_length(term) > 200 then raise exception 'query is required (up to 200 characters)' using errcode = '22023'; end if;
    target := term;
    select jsonb_build_object('query', term,
      'folders', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id))
                 from (select * from public.shelf_folders f where f.owner = actor and f.trashed_at is null and f.name ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' order by lower(f.name) limit 50) f), '[]'::jsonb),
      'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'folder_id', f.folder_id, 'modified', f.updated_at))
                 from (select * from public.shelf_files f where f.owner = actor and f.library = 'drive' and f.ready and f.trashed_at is null and f.name ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' order by f.updated_at desc limit lim) f), '[]'::jsonb)) into res;
  elsif p_tool = 'read_file' then
    if kind <> 'file' then raise exception 'That id is a folder. Use list_files to see what is inside.' using errcode = '22023'; end if;
    select jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'folder_id', f.folder_id,
                              'modified', f.updated_at, 'created', f.created_at, 'storage_path', f.storage_path)
      into res from public.shelf_files f where f.id = fid and f.ready and f.trashed_at is null;
    if res is null then raise exception 'File not found' using errcode = '22023'; end if;
    target := res ->> 'name';

  elsif p_tool = 'create_folder' then
    if nullif(p_args ->> 'color', '') is not null and (p_args ->> 'color') !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'color must look like #4C8DFF' using errcode = '22023'; end if;
    insert into public.shelf_folders (name, parent_id, color) values (nm, pid, nullif(p_args ->> 'color', ''))
      returning jsonb_build_object('id', id, 'name', name, 'parent_id', parent_id, 'color', color) into res;
    target := nm;
  elsif p_tool = 'begin_upload' then
    sz := coalesce((p_args ->> 'size')::bigint, -1);
    if not public.shelf_mcp_upload_size_ok(sz) then raise exception 'Files uploaded by an assistant can be up to 100 MB' using errcode = '22023'; end if;
    insert into public.shelf_files (name, folder_id, size, mime) values (nm, pid, sz, left(coalesce(nullif(p_args ->> 'mime', ''), 'application/octet-stream'), 100))
      returning jsonb_build_object('id', id, 'storage_path', storage_path) into res;
    target := nm;
  elsif p_tool = 'finish_upload' then
    if kind <> 'file' then raise exception 'Not a file' using errcode = '22023'; end if;
    if exists (select 1 from public.shelf_files f where f.id = fid and f.ready) then raise exception 'That upload is already finished' using errcode = '22023'; end if;
    select (o.metadata ->> 'size')::bigint into sz from storage.objects o join public.shelf_files f on f.storage_path = o.name and o.bucket_id = 'shelf-files' where f.id = fid;
    if sz is null then raise exception 'Nothing has been uploaded for this file yet. Upload the bytes to the upload link first.' using errcode = '22023'; end if;
    if not public.shelf_mcp_upload_size_ok(sz) then raise exception 'Files uploaded by an assistant can be up to 100 MB' using errcode = '22023'; end if;
    update public.shelf_files set ready = true where id = fid
      returning jsonb_build_object('id', id, 'name', name, 'size', size, 'mime', mime, 'folder_id', folder_id) into res;
    target := res ->> 'name';
  elsif p_tool = 'rename' then
    if kind = 'file' then update public.shelf_files set name = nm where id = fid;
    else update public.shelf_folders set name = nm where id = fid; end if;
    res := jsonb_build_object('id', fid, 'name', nm); target := nm;
  elsif p_tool = 'move' then
    if kind = 'file' then update public.shelf_files set folder_id = pid where id = fid returning name into nm;
    else update public.shelf_folders set parent_id = pid where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'folder_id', pid); target := nm;
  elsif p_tool = 'set_starred' then
    if jsonb_typeof(p_args -> 'starred') <> 'boolean' then raise exception 'starred must be true or false' using errcode = '22023'; end if;
    if kind = 'file' then update public.shelf_files set starred = (p_args ->> 'starred')::boolean where id = fid returning name into nm;
    else update public.shelf_folders set starred = (p_args ->> 'starred')::boolean where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'starred', (p_args ->> 'starred')::boolean); target := nm;
  elsif p_tool = 'restore' then
    if kind = 'file' then update public.shelf_files set trashed_at = null where id = fid returning name into nm;
    else update public.shelf_folders set trashed_at = null where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'restored', true); target := nm;

  elsif p_tool = 'move_to_trash' then
    if kind = 'file' then update public.shelf_files set trashed_at = now() where id = fid and trashed_at is null returning name into nm;
    else update public.shelf_folders set trashed_at = now() where id = fid and trashed_at is null returning name into nm; end if;
    if nm is null then raise exception 'That item is already in Trash' using errcode = '22023'; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'trashed', true); target := nm;
  elsif p_tool = 'delete_forever' then
    if kind = 'file' then
      select f.name into nm from public.shelf_files f where f.id = fid and f.trashed_at is not null;
      if nm is null then raise exception 'Only items in Trash can be deleted forever. Move it to Trash first.' using errcode = '22023'; end if;
      delete from public.shelf_files f where f.id = fid returning array[f.storage_path] into paths;
    else
      select f.name into nm from public.shelf_folders f where f.id = fid and f.trashed_at is not null;
      if nm is null then raise exception 'Only items in Trash can be deleted forever. Move it to Trash first.' using errcode = '22023'; end if;
      with recursive tree as (select fid as id union all select c.id from public.shelf_folders c join tree t on c.parent_id = t.id)
      select coalesce(array_agg(f.storage_path), '{}') into paths from public.shelf_files f where f.folder_id in (select id from tree);
      delete from public.shelf_folders where id = fid;
    end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'deleted', true, 'storage_paths', to_jsonb(coalesce(paths, '{}'))); target := nm;
  end if;

  iid := case when p_tool in ('list_files', 'search_files') then null else coalesce(fid, public.shelf_mcp_try_uuid(res ->> 'id')) end;
  if p_tool = 'list_files' then ipath := public.shelf_mcp_folder_path(fid);
  elsif p_tool = 'search_files' then ipath := null;
  elsif p_tool <> 'delete_forever' and iid is not null then ipath := public.shelf_mcp_item_path(iid);
  end if;
  insert into public.shelf_mcp_audit (user_id, client_id, client_name, tool, target, result, item_id, path, old_name)
  values (actor, client, g.client_name, p_tool, left(target, 300), 'ok', iid, ipath, case when p_tool = 'rename' and oldnm is distinct from nm then left(oldnm, 300) end);
  update public.shelf_mcp_grants set last_used_at = now() where user_id = actor and client_id = client;
  return res;
end $$;

create or replace function public.shelf_mcp_folder_path(p_folder uuid) returns text
language sql stable set search_path to '' as $$
  with recursive up(id, parent_id, name, depth) as (
    select f.id, f.parent_id, f.name, 0 from public.shelf_folders f where f.id = p_folder
    union all
    select f.id, f.parent_id, f.name, up.depth + 1 from public.shelf_folders f join up on f.id = up.parent_id where up.depth < 64)
  select left('My Drive' || coalesce((select string_agg(' › ' || name, '' order by depth desc) from up), ''), 500)
$$;

create or replace function public.shelf_mcp_item_path(p_id uuid) returns text
language sql stable set search_path to '' as $$
  select coalesce(
    (select case when f.library = 'photos' then 'Photos' else public.shelf_mcp_folder_path(f.folder_id) end from public.shelf_files f where f.id = p_id),
    (select public.shelf_mcp_folder_path(f.parent_id) from public.shelf_folders f where f.id = p_id))
$$;

create or replace function public.shelf_mcp_orphan_object(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_name))[1] = auth.uid()::text
     and not exists (select 1 from public.shelf_files f where f.storage_path = p_name)
$$;

create or replace function public.shelf_mcp_pending_upload(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shelf_files f where f.storage_path = p_name and f.owner = auth.uid() and not f.ready)
$$;

create or replace function public.shelf_mcp_try_uuid(p text) returns uuid
language plpgsql immutable set search_path to '' as $$
begin return p::uuid; exception when others then return null; end $$;

create or replace function public.shelf_mcp_upload_size_ok(p_size bigint) returns boolean
language sql immutable set search_path = '' as $$ select p_size between 0 and 104857600 $$;

create or replace function public.shelf_my_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.shelf_owns_share(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shelf_shares s where s.id = sid and s.owner = auth.uid())
$$;

create or replace function public.shelf_pl_actor() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if coalesce(auth.jwt() ->> 'client_id', '') <> '' then raise exception 'Public links can only be managed in the Shelf app' using errcode = '42501'; end if;
  return auth.uid();
end $$;

create or replace function public.shelf_pl_album_cover(aid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select f.id from public.shelf_album_photos ap join public.shelf_files f on f.id = ap.file_id
  where ap.album_id = aid and f.trashed_at is null and f.ready and f.library = 'photos' and f.mime like 'image/%'
  order by ap.added_at desc limit 1
$$;

create or replace function public.shelf_pl_album_items(aid uuid)
returns table (id uuid, video boolean, added_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, (x.mime like 'video/%' or lower(x.name) ~ '\.(mp4|mov|m4v|webm)$'), ap.added_at
  from public.shelf_album_photos ap join public.shelf_files x on x.id = ap.file_id
  where ap.album_id = aid and x.trashed_at is null and x.ready and x.library = 'photos' and not public.shelf_pl_is_companion(x)
$$;

create or replace function public.shelf_pl_folder_within(f uuid, root uuid) returns boolean
language sql stable set search_path = '' as $$
  with recursive up as (
    select id, parent_id, trashed_at, 0 as d from public.shelf_folders where id = f
    union all
    select p.id, p.parent_id, p.trashed_at, up.d + 1 from public.shelf_folders p join up on p.id = up.parent_id
    where up.id <> root and up.d < 64
  )
  select exists (select 1 from up where id = root) and not exists (select 1 from up where trashed_at is not null)
$$;

create or replace function public.shelf_pl_is_companion(f public.shelf_files) returns boolean
language sql stable security definer set search_path = '' as $$
  select f.library = 'photos'
    and (f.mime like 'video/%' or lower(f.name) ~ '\.(mp4|mov|m4v|webm)$')
    and exists (
      select 1 from public.shelf_files s
      where s.owner = f.owner and s.library = 'photos' and s.trashed_at is null and s.ready and s.id <> f.id
        and (s.mime like 'image/%' or lower(s.name) ~ '\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|svg)$')
        and lower(regexp_replace(s.name, '\.[^.]+$', '')) = lower(regexp_replace(f.name, '\.[^.]+$', '')))
$$;

create or replace function public.shelf_pl_live(p_token text) returns public.shelf_public_links
language plpgsql stable security definer set search_path = '' as $$
declare l public.shelf_public_links;
begin
  select * into l from public.shelf_public_links where token = p_token;
  if not found or (l.expires_at is not null and l.expires_at <= now()) then raise exception 'gone'; end if;
  if l.file_id is not null and not exists (select 1 from public.shelf_files f where f.id = l.file_id and f.trashed_at is null and f.ready) then raise exception 'gone'; end if;
  if l.folder_id is not null and not public.shelf_pl_folder_within(l.folder_id, l.folder_id) then raise exception 'gone'; end if;
  return l;
end $$;

create or replace function public.shelf_pl_new_token() returns text
language plpgsql volatile set search_path = '' as $$
declare
  abc constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  b bytea; s text;
begin
  loop
    b := extensions.gen_random_bytes(10); s := '';
    for i in 0..9 loop s := s || substr(abc, (get_byte(b, i) % 62) + 1, 1); end loop;
    exit when not exists (select 1 from public.shelf_public_links where token = s);
  end loop;
  return s;
end $$;

create or replace function public.shelf_profiles_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.email := old.email; new.created_at := old.created_at;
  if new.avatar_path is not null and new.avatar_path not like old.id::text || '/%' then
    raise exception 'A profile picture must be in your own folder';
  end if;
  if new.avatar_path is distinct from old.avatar_path then new.avatar_updated_at := now(); end if;
  return new;
end $$;

create or replace function public.shelf_public_link_create(p_type text, p_id uuid, p_kind text default 'view', p_expires_at timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.shelf_pl_actor(); r public.shelf_public_links;
begin
  if coalesce(p_kind, 'view') <> 'view' then raise exception 'Unknown link type'; end if;
  if p_type = 'file' then
    if not exists (select 1 from public.shelf_files f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'folder' then
    if not exists (select 1 from public.shelf_folders f where f.id = p_id and f.owner = me and f.trashed_at is null) then raise exception 'Only the owner can share this'; end if;
  elsif p_type = 'album' then
    if not exists (select 1 from public.shelf_albums a where a.id = p_id and a.owner = me) then raise exception 'Only the owner can share this'; end if;
  else raise exception 'Unknown item type';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if exists (select 1 from public.shelf_public_links l where coalesce(l.file_id, l.folder_id, l.album_id) = p_id and l.kind = 'view') then
    raise exception 'This already has a link';
  end if;
  insert into public.shelf_public_links (owner, kind, file_id, folder_id, album_id, token, expires_at)
  values (me, 'view', case when p_type = 'file' then p_id end, case when p_type = 'folder' then p_id end, case when p_type = 'album' then p_id end,
          public.shelf_pl_new_token(), p_expires_at)
  returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token);
end $$;

create or replace function public.shelf_public_link_file(p_token text, p_file uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.shelf_public_links; f public.shelf_files;
begin
  begin l := public.shelf_pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  select * into f from public.shelf_files where id = p_file and trashed_at is null and ready;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if not (
    (l.file_id is not null and f.id = l.file_id)
    or (l.folder_id is not null and f.folder_id is not null and public.shelf_pl_folder_within(f.folder_id, l.folder_id))
    or (l.album_id is not null and f.library = 'photos' and not public.shelf_pl_is_companion(f) and exists (select 1 from public.shelf_album_photos ap where ap.album_id = l.album_id and ap.file_id = f.id))
  ) then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('path', f.storage_path, 'name', f.name, 'mime', f.mime, 'size', f.size, 'downloads', l.allow_download);
end $$;

create or replace function public.shelf_public_link_list()
returns table (id uuid, kind text, item_type text, item_id uuid, item_name text, item_kind text, item_trashed boolean, token text,
               allow_download boolean, allow_copy boolean, allow_print boolean, expires_at timestamptz, last_opened_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.shelf_pl_actor();
begin
  return query
  select l.id, l.kind,
         case when l.file_id is not null then 'file' when l.folder_id is not null then 'folder' else 'album' end,
         coalesce(l.file_id, l.folder_id, l.album_id),
         coalesce(fi.name, fo.name, al.name),
         coalesce(fi.mime, ''),
         coalesce(fi.trashed_at, fo.trashed_at) is not null,
         l.token, l.allow_download, l.allow_copy, l.allow_print, l.expires_at, l.last_opened_at, l.created_at
  from public.shelf_public_links l
  left join public.shelf_files fi on fi.id = l.file_id
  left join public.shelf_folders fo on fo.id = l.folder_id
  left join public.shelf_albums al on al.id = l.album_id
  where l.owner = me
  order by l.created_at desc;
end $$;

create or replace function public.shelf_public_link_open(p_token text, p_folder uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.shelf_public_links;
  cur uuid; crumbs jsonb := '[]'::jsonb; folders jsonb := '[]'::jsonb; files jsonb := '[]'::jsonb;
  item_type text; item_name text;
begin
  begin l := public.shelf_pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;
  update public.shelf_public_links set last_opened_at = now() where id = l.id and (last_opened_at is null or last_opened_at < now() - interval '1 minute');

  if l.file_id is not null then
    item_type := 'file';
    select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at)), min(f.name)
      into files, item_name from public.shelf_files f where f.id = l.file_id;
  elsif l.folder_id is not null then
    item_type := 'folder';
    select name into item_name from public.shelf_folders where id = l.folder_id;
    cur := coalesce(p_folder, l.folder_id);
    if not public.shelf_pl_folder_within(cur, l.folder_id) then return jsonb_build_object('error', 'not_found'); end if;
    with recursive up as (
      select id, parent_id, name, 0 as d from public.shelf_folders where id = cur
      union all
      select p.id, p.parent_id, p.name, up.d + 1 from public.shelf_folders p join up on p.id = up.parent_id where up.id <> l.folder_id and up.d < 64
    ) select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by d desc), '[]') into crumbs from up;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'color', f.color, 'modified', f.updated_at) order by lower(f.name)), '[]')
      into folders from public.shelf_folders f where f.parent_id = cur and f.trashed_at is null;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at) order by lower(f.name)), '[]')
      into files from public.shelf_files f where f.folder_id = cur and f.trashed_at is null and f.ready;
  else
    item_type := 'album';
    select name into item_name from public.shelf_albums where id = l.album_id;
    select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height, 'modified', f.updated_at) order by ap.added_at, f.id), '[]')
      into files from public.shelf_album_photos ap join public.shelf_files f on f.id = ap.file_id
      where ap.album_id = l.album_id and f.trashed_at is null and f.ready and f.library = 'photos' and not public.shelf_pl_is_companion(f);
  end if;

  return jsonb_build_object(
    'link', jsonb_build_object('kind', 'view', 'downloads', l.allow_download, 'copy', l.allow_copy, 'print', l.allow_print, 'expires_at', l.expires_at),
    'item', jsonb_build_object('type', item_type, 'name', item_name),
    'crumbs', crumbs, 'folders', folders, 'files', coalesce(files, '[]'::jsonb));
end $$;

create or replace function public.shelf_public_link_preview(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.shelf_public_links;
  f public.shelf_files;
  item jsonb; pics jsonb := '[]'::jsonb;
begin
  begin l := public.shelf_pl_live(p_token);
  exception when others then if sqlerrm = 'gone' then return jsonb_build_object('error', 'gone'); end if; raise; end;

  if l.file_id is not null then
    select * into f from public.shelf_files where id = l.file_id;
    item := jsonb_build_object('type', 'file', 'name', f.name, 'size', f.size, 'mime', f.mime, 'w', f.width, 'h', f.height,
      'modified', f.updated_at, 'created', f.created_at,
      'duration', (select t.duration from public.shelf_file_thumbs t where t.file_id = f.id));
    select coalesce(jsonb_agg(jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint)), '[]')
      into pics from public.shelf_file_thumbs t where t.file_id = f.id;

  elsif l.folder_id is not null then
    with kids as (
      select x.id, x.name, x.size, x.mime from public.shelf_files x where x.folder_id = l.folder_id and x.trashed_at is null and x.ready
    )
    select jsonb_build_object('type', 'folder', 'name', (select name from public.shelf_folders where id = l.folder_id),
      'files', (select count(*) from kids),
      'folders', (select count(*) from public.shelf_folders c where c.parent_id = l.folder_id and c.trashed_at is null),
      'size', (select coalesce(sum(size), 0) from kids))
      into item;
    select coalesce(jsonb_agg(p), '[]') into pics from (
      select jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint, 'video', x.mime like 'video/%',
        'media', x.mime like 'image/%' or x.mime like 'video/%') p
      from public.shelf_files x join public.shelf_file_thumbs t on t.file_id = x.id
      where x.folder_id = l.folder_id and x.trashed_at is null and x.ready
      order by (x.mime like 'image/%') desc, (x.mime like 'video/%') desc, lower(x.name)
      limit 4) s;

  else
    select jsonb_build_object('type', 'album', 'name', (select name from public.shelf_albums where id = l.album_id),
      'items', count(*), 'videos', count(*) filter (where ps.video))
      into item from public.shelf_pl_album_items(l.album_id) ps;
    select coalesce(jsonb_agg(p), '[]') into pics from (
      select jsonb_build_object('id', t.file_id, 'w', t.width, 'h', t.height, 'v', extract(epoch from t.made_at)::bigint, 'video', ps.video) p
      from public.shelf_pl_album_items(l.album_id) ps join public.shelf_file_thumbs t on t.file_id = ps.id
      order by ps.video, ps.added_at, ps.id
      limit 4) s;
  end if;

  return jsonb_build_object(
    'link', jsonb_build_object('id', l.id, 'owner', l.owner, 'downloads', l.allow_download, 'expires_at', l.expires_at),
    'item', item,
    'pics', pics);
end $$;

create or replace function public.shelf_public_link_revoke(p_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.shelf_pl_actor();
begin
  delete from public.shelf_public_links where id = p_id and owner = me;
  if not found then raise exception 'Link not found'; end if;
end $$;

create or replace function public.shelf_public_link_update(p_id uuid, p_patch jsonb)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := public.shelf_pl_actor(); exp timestamptz;
begin
  if not exists (select 1 from public.shelf_public_links l where l.id = p_id and l.owner = me) then raise exception 'Link not found'; end if;
  update public.shelf_public_links set
    allow_download = case when p_patch ? 'allow_download' then coalesce((p_patch ->> 'allow_download')::boolean, true) else allow_download end,
    allow_copy = case when p_patch ? 'allow_copy' then coalesce((p_patch ->> 'allow_copy')::boolean, true) else allow_copy end,
    allow_print = case when p_patch ? 'allow_print' then coalesce((p_patch ->> 'allow_print')::boolean, true) else allow_print end,
    updated_at = now()
  where id = p_id;
  if p_patch ? 'expires_at' then
    exp := nullif(p_patch ->> 'expires_at', '')::timestamptz;
    if exp is not null and exp <= now() then raise exception 'Pick an expiry date in the future'; end if;
    update public.shelf_public_links set expires_at = exp, updated_at = now() where id = p_id;
  end if;
end $$;

create or replace function public.shelf_redeem_share_link(p_token text)
returns table (item_type text, item_id uuid, permission text)
language plpgsql security definer set search_path = '' as $$
declare s public.shelf_shares;
begin
  if auth.uid() is null then raise exception 'Sign in to open this link'; end if;
  select * into s from public.shelf_shares where token = p_token and kind = 'link';
  if not found then raise exception 'This link was turned off or doesn''t exist'; end if;
  if s.owner <> auth.uid() then
    insert into public.shelf_share_link_members (share_id, user_id) values (s.id, auth.uid()) on conflict do nothing;
  end if;
  return query select case when s.file_id is not null then 'file' else 'folder' end, coalesce(s.file_id, s.folder_id), case when s.owner = auth.uid() then 'owner' else s.permission end;
end $$;

create or replace function public.shelf_refresh_usage(uid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.shelf_storage_usage (user_id, bytes, updated_at)
  values (uid, (select coalesce(sum(f.size), 0) from public.shelf_files f where f.owner = uid), now())
  on conflict (user_id) do update set bytes = excluded.bytes, updated_at = now();
$$;

create or replace function public.shelf_share_people()
returns table (email text, display_name text)
language sql stable security definer set search_path = '' as $$
  select distinct lower(p.email), p.display_name from public.shelf_profiles p
  where auth.uid() is not null and (
    exists (select 1 from public.shelf_shares s where s.owner = auth.uid() and s.kind = 'person' and lower(s.grantee_email) = lower(p.email))
    or exists (select 1 from public.shelf_shares s where s.owner = p.id and s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.shelf_my_email()))
  )
$$;

create or replace function public.shelf_shared_with_me()
returns table (share_id uuid, kind text, item_type text, item_id uuid, permission text, owner_id uuid, owner_email text, owner_name text, shared_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind,
         case when s.file_id is not null then 'file' when s.folder_id is not null then 'folder' else 'album' end,
         coalesce(s.file_id, s.folder_id, s.album_id), s.permission,
         p.id, p.email, p.display_name, coalesce(m.joined_at, s.created_at)
  from public.shelf_shares s
  join public.shelf_profiles p on p.id = s.owner
  left join public.shelf_share_link_members m on m.share_id = s.id and m.user_id = auth.uid()
  where auth.uid() is not null and s.owner <> auth.uid()
    and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.shelf_my_email()))
      or (s.kind = 'link' and m.user_id is not null))
$$;

create or replace function public.shelf_shares_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  new.owner := auth.uid();
  if new.file_id is not null and not exists (select 1 from public.shelf_files f where f.id = new.file_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
  if new.folder_id is not null and not exists (select 1 from public.shelf_folders f where f.id = new.folder_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
  if new.album_id is not null then
    if not exists (select 1 from public.shelf_albums a where a.id = new.album_id and a.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
    if new.kind <> 'person' then raise exception 'Albums can be shared with people, not by link'; end if;
  end if;
  if new.kind = 'person' then
    new.grantee_email := lower(trim(new.grantee_email));
    if new.grantee_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address'; end if;
    if new.grantee_email = public.shelf_my_email() then raise exception 'You already own this'; end if;
    select p.id into new.grantee_id from public.shelf_profiles p where lower(p.email) = new.grantee_email;
    new.token := null;
  else
    new.grantee_email := null; new.grantee_id := null;
    new.token := encode(extensions.gen_random_bytes(18), 'hex');
  end if;
  new.created_at := now();
  return new;
end $$;

create or replace function public.shelf_shares_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.owner := old.owner; new.file_id := old.file_id; new.folder_id := old.folder_id; new.album_id := old.album_id; new.kind := old.kind;
  new.grantee_email := old.grantee_email; new.grantee_id := old.grantee_id; new.token := old.token; new.created_at := old.created_at;
  return new;
end $$;

create or replace function public.shelf_admin_banner()
returns table (id uuid, body text, link text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.shelf_is_owner() then raise exception 'Only the owner can manage the banner'; end if;
  return query select b.id, b.body, b.link, b.created_at from public.shelf_banners b where b.active order by b.created_at desc limit 1;
end $$;

create or replace function public.shelf_current_banner()
returns table (id uuid, body text, link text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.body, b.link, b.created_at from public.shelf_banners b
  where auth.uid() is not null and (auth.jwt() ->> 'client_id') is null and b.active
    and not exists (select 1 from public.shelf_banner_dismissals d where d.banner_id = b.id and d.user_id = auth.uid())
  order by b.created_at desc limit 1
$$;

create or replace function public.shelf_dismiss_banner(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.shelf_banner_dismissals (banner_id, user_id)
  select p_id, auth.uid() where auth.uid() is not null and (auth.jwt() ->> 'client_id') is null
  on conflict do nothing
$$;

create or replace function public.shelf_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (auth.jwt() ->> 'client_id') is null
     and exists (select 1 from public.shelf_owners o where o.user_id = auth.uid())
$$;

create or replace function public.shelf_set_banner(p_body text, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_body text := btrim(coalesce(p_body, '')); v_link text := nullif(btrim(coalesce(p_link, '')), ''); v_id uuid;
begin
  if not public.shelf_is_owner() then raise exception 'Only the owner can manage the banner'; end if;
  if char_length(v_body) > 160 then raise exception 'Keep the banner to one line (160 characters at most)'; end if;
  if v_link is not null and (char_length(v_link) > 500 or v_link !~* '^https?://[^[:space:]]+$') then raise exception 'The link must start with http:// or https://'; end if;
  update public.shelf_banners set active = false where active;
  if v_body = '' then return null; end if;
  insert into public.shelf_banners (body, link, created_by) values (v_body, v_link, auth.uid()) returning id into v_id;
  return v_id;
end $$;

create or replace function public.shelf_smart_search(p_q text, p_vec extensions.vector(512) default null, p_min real default 0.2, p_limit int default 80)
returns table (file_id uuid, score real, matched text, snippet text)
language plpgsql stable security invoker set search_path = '' as $$
#variable_conflict use_column
declare
  ws text[];
  one tsquery;
  tsq tsquery;
  lim int := least(greatest(coalesce(p_limit, 80), 1), 200);
begin
  ws := array(select w from regexp_split_to_table(lower(left(coalesce(p_q, ''), 200)), '[^[:alnum:]]+') w where w <> '' limit 12);
  for i in 1 .. coalesce(array_length(ws, 1), 0) loop
    one := to_tsquery('english'::regconfig, ws[i] || ':*');
    if numnode(one) = 0 and i = array_length(ws, 1) then one := to_tsquery('simple'::regconfig, ws[i] || ':*'); end if;
    if numnode(one) > 0 then tsq := case when tsq is null then one else tsq && one end; end if;
  end loop;
  if tsq is not null and numnode(tsq) = 0 then tsq := null; end if;

  return query
  with t as (
    select si.file_id, ts_rank(si.fts, tsq)::real as r, si.labels, si.colors, si.content
    from public.shelf_search_index si
    join public.shelf_files f on f.id = si.file_id and f.ready and f.trashed_at is null
    where tsq is not null and si.fts @@ tsq
    order by 2 desc limit lim
  ), v as (
    select si.file_id, (1 - (si.embedding operator(extensions.<=>) p_vec))::real as sim
    from public.shelf_search_index si
    join public.shelf_files f on f.id = si.file_id and f.ready and f.trashed_at is null
    where p_vec is not null and si.embedding is not null
    order by si.embedding operator(extensions.<=>) p_vec limit 60
  )
  select coalesce(t.file_id, vv.file_id),
         (coalesce(t.r, 0) * 10 + greatest(coalesce(vv.sim, 0) - p_min, 0) * 20)::real,
         case when t.file_id is null then 'looks'
              when to_tsvector('english'::regconfig, t.labels) @@ tsq then 'labels'
              when to_tsvector('english'::regconfig, t.colors) @@ tsq then 'colors'
              else 'text' end,
         case when t.file_id is not null and t.content <> ''
                   and not to_tsvector('english'::regconfig, t.labels || ' ' || t.colors) @@ tsq
              then ts_headline('english'::regconfig, left(t.content, 20000), tsq, 'StartSel=[[, StopSel=]], MaxWords=16, MinWords=6, MaxFragments=1, FragmentDelimiter=" … "')
              else null end
  from t full join (select v.file_id, v.sim from v where v.sim >= p_min) vv on vv.file_id = t.file_id
  order by 2 desc
  limit lim;
end $$;

create or replace function public.shelf_starred_owner_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.starred is distinct from old.starred and auth.uid() is not null and auth.uid() <> old.owner then
    raise exception 'Only the owner can star this';
  end if;
  return new;
end $$;

create or replace function public.shelf_thumb_file_id(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(storage.filename(p_name), '.', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(storage.filename(p_name), '.', 1)::uuid end
$$;

create or replace function public.shelf_user_settings_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  return new;
end $$;

-- Membership: an account uses Shelf only if it has a shelf_profiles row (made by the import, never by sign-up).
create or replace function public.shelf_is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shelf_profiles p where p.id = auth.uid())
$$;

-- ============ Triggers (no trigger on auth.users) ============
create trigger album_photos_photos_only before insert or update on public.shelf_album_photos for each row execute function public.shelf_album_photos_photos_only();
create trigger albums_before_update before update on public.shelf_albums for each row execute function public.shelf_albums_before_update();
create trigger files_before_insert before insert on public.shelf_files for each row execute function public.shelf_files_before_insert();
create trigger files_before_update before update on public.shelf_files for each row execute function public.shelf_files_before_update();
create trigger files_library_guard before update on public.shelf_files for each row execute function public.shelf_files_library_guard();
create trigger files_starred_owner_only before update of starred on public.shelf_files for each row execute function public.shelf_starred_owner_only();
create trigger files_usage after insert or delete or update of size, owner, ready on public.shelf_files for each row execute function public.shelf_files_usage();
create trigger folders_before_insert before insert on public.shelf_folders for each row execute function public.shelf_folders_before_insert();
create trigger folders_before_update before update on public.shelf_folders for each row execute function public.shelf_folders_before_update();
create trigger folders_starred_owner_only before update of starred on public.shelf_folders for each row execute function public.shelf_starred_owner_only();
create trigger profiles_guard before update on public.shelf_profiles for each row execute function public.shelf_profiles_guard();
create trigger shares_before_insert before insert on public.shelf_shares for each row execute function public.shelf_shares_before_insert();
create trigger shares_before_update before update on public.shelf_shares for each row execute function public.shelf_shares_before_update();
create trigger user_settings_touch before insert or update on public.shelf_user_settings for each row execute function public.shelf_user_settings_touch();


-- Shelf MCP: write and delete tools, enforced per grant on every call.
--   Read   : list_files, search_files, read_file
--   Write  : create_folder, create_file (begin_upload / finish_upload), rename, move, set_starred, restore
--   Delete : move_to_trash, delete_forever (only items already in Trash)
-- Scope stays the user's own Drive. A call whose permission the grant lacks is refused with a clear message and
-- still gets an audit row. OAuth tokens still can't touch Drive tables directly (the *_no_oauth policies stay);
-- storage gets two narrow exceptions: uploading the object for a pending file row (Write) and removing objects
-- whose file row is already gone (Delete).

-- ---------- Storage helpers ----------
-- A not-ready file row of this user is waiting for exactly this object.
create or replace function public.mcp_pending_upload(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.files f where f.storage_path = p_name and f.owner = auth.uid() and not f.ready)
$$;
-- An object in this user's folder that no file row points to any more (left over after delete_forever).
create or replace function public.mcp_orphan_object(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(p_name))[1] = auth.uid()::text
     and not exists (select 1 from public.files f where f.storage_path = p_name)
$$;
revoke execute on function public.mcp_pending_upload(text), public.mcp_orphan_object(text) from public, anon;
grant execute on function public.mcp_pending_upload(text), public.mcp_orphan_object(text) to authenticated;

-- Upload: the normal policy looks the row up through the files table, which OAuth tokens can't read, so add the
-- OAuth path explicitly. Both still need a pending row the user owns.
drop policy if exists shelf_files_oauth_upload on storage.objects;
create policy shelf_files_oauth_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'files' and (select auth.jwt() ->> 'client_id') is not null
  and public.mcp_client_can('write') and public.mcp_pending_upload(objects.name)
);
drop policy if exists shelf_files_oauth_no_insert on storage.objects;
create policy shelf_files_oauth_no_insert on storage.objects as restrictive for insert to authenticated with check (
  (select auth.jwt() ->> 'client_id') is null
  or (bucket_id = 'files' and public.mcp_client_can('write') and public.mcp_pending_upload(objects.name))
);
drop policy if exists shelf_files_oauth_no_delete on storage.objects;
create policy shelf_files_oauth_no_delete on storage.objects as restrictive for delete to authenticated using (
  (select auth.jwt() ->> 'client_id') is null
  or (bucket_id = 'files' and public.mcp_client_can('delete') and public.mcp_orphan_object(objects.name))
);

-- ---------- The tool RPC ----------
create or replace function public.mcp_drive_tool(p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  client text := (select auth.jwt() ->> 'client_id');
  g public.mcp_grants%rowtype;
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
begin
  if actor is null or client is null or client = '' then
    raise exception 'OAuth client authorization required' using errcode = '42501';
  end if;
  select * into g from public.mcp_grants where user_id = actor and client_id = client and revoked_at is null;
  if not found then raise exception 'This assistant is not connected to Shelf' using errcode = '42501'; end if;
  need := case
    when p_tool in ('list_files', 'search_files', 'read_file') then 'read'
    when p_tool in ('create_folder', 'begin_upload', 'finish_upload', 'rename', 'move', 'set_starred', 'restore') then 'write'
    when p_tool in ('move_to_trash', 'delete_forever') then 'delete' end;
  if need is null then raise exception 'Unknown tool' using errcode = '22023'; end if;
  if not (g.can_read and (need = 'read' or (need = 'write' and g.can_write) or (need = 'delete' and g.can_delete))) then
    insert into public.mcp_audit (user_id, client_id, client_name, tool, target, result)
    values (actor, client, g.client_name, p_tool, null, 'refused: needs ' || need);
    return jsonb_build_object('refused', true, 'message', format(
      'Shelf refused %s: this connection was not given %s access. To allow it, disconnect it in Shelf Settings → Connections, reconnect, and turn on %s in the Shelf approval popup.',
      p_tool, initcap(need), initcap(need)));
  end if;

  -- Helper: the target item (file or folder) must be the user's own.
  if p_tool in ('read_file', 'rename', 'move', 'set_starred', 'restore', 'move_to_trash', 'delete_forever', 'finish_upload') then
    begin fid := (p_args ->> 'id')::uuid; exception when others then raise exception 'id must be a file or folder id' using errcode = '22023'; end;
    if fid is null then raise exception 'id is required' using errcode = '22023'; end if;
    if exists (select 1 from public.files f where f.id = fid and f.owner = actor) then kind := 'file';
    elsif exists (select 1 from public.folders f where f.id = fid and f.owner = actor) then kind := 'folder';
    else raise exception 'Item not found in your Drive' using errcode = '22023'; end if;
  end if;
  -- Helper: a destination folder (null = top of My Drive) must be the user's own and not in Trash.
  if p_tool in ('create_folder', 'begin_upload', 'move') then
    if nullif(coalesce(p_args ->> 'folder_id', p_args ->> 'parent_id'), '') is not null then
      begin pid := coalesce(p_args ->> 'folder_id', p_args ->> 'parent_id')::uuid; exception when others then raise exception 'folder_id must be a folder id' using errcode = '22023'; end;
      if not exists (select 1 from public.folders f where f.id = pid and f.owner = actor and f.trashed_at is null) then
        raise exception 'Destination folder not found' using errcode = '22023';
      end if;
    end if;
  end if;
  if p_tool in ('create_folder', 'begin_upload', 'rename') then
    nm := btrim(coalesce(p_args ->> 'name', ''));
    if nm = '' or char_length(nm) > 255 or nm ~ '/' then raise exception 'name is required, up to 255 characters, without /' using errcode = '22023'; end if;
  end if;

  if p_tool = 'list_files' then
    if nullif(p_args ->> 'folder_id', '') is not null then
      begin fid := (p_args ->> 'folder_id')::uuid; exception when others then raise exception 'folder_id must be a folder id' using errcode = '22023'; end;
      if not exists (select 1 from public.folders f where f.id = fid and f.owner = actor and f.trashed_at is null) then
        raise exception 'Folder not found' using errcode = '22023';
      end if;
    end if;
    target := coalesce((select f.name from public.folders f where f.id = fid), 'My Drive');
    select jsonb_build_object(
      'folder', case when fid is null then jsonb_build_object('id', null, 'name', 'My Drive')
                     else (select jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id) from public.folders f where f.id = fid) end,
      'folders', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'starred', f.starred, 'color', f.color, 'modified', f.updated_at) order by lower(f.name))
                 from public.folders f where f.owner = actor and f.trashed_at is null and f.parent_id is not distinct from fid), '[]'::jsonb),
      'files', coalesce((select jsonb_agg(x.j order by x.n) from (
                 select lower(f.name) n, jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'starred', f.starred, 'modified', f.updated_at) j
                 from public.files f where f.owner = actor and f.ready and f.trashed_at is null and f.folder_id is not distinct from fid
                 order by lower(f.name) limit lim) x), '[]'::jsonb)) into res;
  elsif p_tool = 'search_files' then
    term := trim(coalesce(p_args ->> 'query', ''));
    if term = '' or char_length(term) > 200 then raise exception 'query is required (up to 200 characters)' using errcode = '22023'; end if;
    target := term;
    select jsonb_build_object('query', term,
      'folders', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id))
                 from (select * from public.folders f where f.owner = actor and f.trashed_at is null and f.name ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' order by lower(f.name) limit 50) f), '[]'::jsonb),
      'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'folder_id', f.folder_id, 'modified', f.updated_at))
                 from (select * from public.files f where f.owner = actor and f.ready and f.trashed_at is null and f.name ilike '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' order by f.updated_at desc limit lim) f), '[]'::jsonb)) into res;
  elsif p_tool = 'read_file' then
    if kind <> 'file' then raise exception 'That id is a folder. Use list_files to see what is inside.' using errcode = '22023'; end if;
    select jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'folder_id', f.folder_id,
                              'modified', f.updated_at, 'created', f.created_at, 'storage_path', f.storage_path)
      into res from public.files f where f.id = fid and f.ready and f.trashed_at is null;
    if res is null then raise exception 'File not found' using errcode = '22023'; end if;
    target := res ->> 'name';

  -- ----- Write -----
  elsif p_tool = 'create_folder' then
    if nullif(p_args ->> 'color', '') is not null and (p_args ->> 'color') !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'color must look like #4C8DFF' using errcode = '22023'; end if;
    insert into public.folders (name, parent_id, color) values (nm, pid, nullif(p_args ->> 'color', ''))
      returning jsonb_build_object('id', id, 'name', name, 'parent_id', parent_id, 'color', color) into res;
    target := nm;
  elsif p_tool = 'begin_upload' then
    sz := coalesce((p_args ->> 'size')::bigint, -1);
    if sz < 0 or sz > 1000000 then raise exception 'Files created by an assistant can be up to 1 MB' using errcode = '22023'; end if;
    insert into public.files (name, folder_id, size, mime) values (nm, pid, sz, left(coalesce(nullif(p_args ->> 'mime', ''), 'text/plain'), 100))
      returning jsonb_build_object('id', id, 'storage_path', storage_path) into res;
    target := nm;
  elsif p_tool = 'finish_upload' then
    if kind <> 'file' then raise exception 'Not a file' using errcode = '22023'; end if;
    update public.files set ready = true where id = fid
      returning jsonb_build_object('id', id, 'name', name, 'size', size, 'mime', mime, 'folder_id', folder_id) into res;
    target := res ->> 'name';
  elsif p_tool = 'rename' then
    if kind = 'file' then update public.files set name = nm where id = fid;
    else update public.folders set name = nm where id = fid; end if;
    res := jsonb_build_object('id', fid, 'name', nm); target := nm;
  elsif p_tool = 'move' then
    if kind = 'file' then update public.files set folder_id = pid where id = fid returning name into nm;
    else update public.folders set parent_id = pid where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'folder_id', pid); target := nm;
  elsif p_tool = 'set_starred' then
    if jsonb_typeof(p_args -> 'starred') <> 'boolean' then raise exception 'starred must be true or false' using errcode = '22023'; end if;
    if kind = 'file' then update public.files set starred = (p_args ->> 'starred')::boolean where id = fid returning name into nm;
    else update public.folders set starred = (p_args ->> 'starred')::boolean where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'starred', (p_args ->> 'starred')::boolean); target := nm;
  elsif p_tool = 'restore' then
    if kind = 'file' then update public.files set trashed_at = null where id = fid returning name into nm;
    else update public.folders set trashed_at = null where id = fid returning name into nm; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'restored', true); target := nm;

  -- ----- Delete -----
  elsif p_tool = 'move_to_trash' then
    if kind = 'file' then update public.files set trashed_at = now() where id = fid and trashed_at is null returning name into nm;
    else update public.folders set trashed_at = now() where id = fid and trashed_at is null returning name into nm; end if;
    if nm is null then raise exception 'That item is already in Trash' using errcode = '22023'; end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'trashed', true); target := nm;
  elsif p_tool = 'delete_forever' then
    -- Only items already in Trash, so a permanent delete always takes two separate steps.
    if kind = 'file' then
      select f.name into nm from public.files f where f.id = fid and f.trashed_at is not null;
      if nm is null then raise exception 'Only items in Trash can be deleted forever. Move it to Trash first.' using errcode = '22023'; end if;
      delete from public.files f where f.id = fid returning array[f.storage_path] into paths;
    else
      select f.name into nm from public.folders f where f.id = fid and f.trashed_at is not null;
      if nm is null then raise exception 'Only items in Trash can be deleted forever. Move it to Trash first.' using errcode = '22023'; end if;
      with recursive tree as (select fid as id union all select c.id from public.folders c join tree t on c.parent_id = t.id)
      select coalesce(array_agg(f.storage_path), '{}') into paths from public.files f where f.folder_id in (select id from tree);
      delete from public.folders where id = fid; -- files and subfolders cascade
    end if;
    res := jsonb_build_object('id', fid, 'name', nm, 'deleted', true, 'storage_paths', to_jsonb(coalesce(paths, '{}'))); target := nm;
  end if;

  insert into public.mcp_audit (user_id, client_id, client_name, tool, target, result)
  values (actor, client, g.client_name, p_tool, left(target, 300), 'ok');
  update public.mcp_grants set last_used_at = now() where user_id = actor and client_id = client;
  return res;
end $$;
revoke execute on function public.mcp_drive_tool(text, jsonb) from public, anon;
grant execute on function public.mcp_drive_tool(text, jsonb) to authenticated;

notify pgrst, 'reload schema';

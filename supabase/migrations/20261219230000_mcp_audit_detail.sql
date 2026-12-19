-- MCP activity log detail (Dec 19 polish pass).
-- Each audit row now records the item it touched (item_id), where it lives (path, e.g. "My Drive › Personal") and,
-- for renames, the old name. Nothing about access changes: the grant is still read on every call, scopes and RLS
-- are untouched. The function body is patched in place (each patch must match exactly, or the migration stops).

alter table public.mcp_audit add column if not exists item_id uuid;
alter table public.mcp_audit add column if not exists path text;
alter table public.mcp_audit add column if not exists old_name text;

create or replace function public.mcp_try_uuid(p text) returns uuid
language plpgsql immutable set search_path to '' as $$
begin return p::uuid; exception when others then return null; end $$;

-- "My Drive › School › 26-27 School Year" for a folder id (null = My Drive)
create or replace function public.mcp_folder_path(p_folder uuid) returns text
language sql stable set search_path to '' as $$
  with recursive up(id, parent_id, name, depth) as (
    select f.id, f.parent_id, f.name, 0 from public.folders f where f.id = p_folder
    union all
    select f.id, f.parent_id, f.name, up.depth + 1 from public.folders f join up on f.id = up.parent_id where up.depth < 64)
  select left('My Drive' || coalesce((select string_agg(' › ' || name, '' order by depth desc) from up), ''), 500)
$$;

-- Where an item sits: the path of the folder holding it ("Photos" for the Photos library)
create or replace function public.mcp_item_path(p_id uuid) returns text
language sql stable set search_path to '' as $$
  select coalesce(
    (select case when f.library = 'photos' then 'Photos' else public.mcp_folder_path(f.folder_id) end from public.files f where f.id = p_id),
    (select public.mcp_folder_path(f.parent_id) from public.folders f where f.id = p_id))
$$;

revoke execute on function public.mcp_try_uuid(text) from public, anon;
revoke execute on function public.mcp_folder_path(uuid) from public, anon;
revoke execute on function public.mcp_item_path(uuid) from public, anon;

do $mig$
declare
  src text := pg_get_functiondef('public.mcp_drive_tool(text, jsonb)'::regprocedure);
  a text; b text;
begin
  -- 1. new locals
  a := E'  paths text[];\nbegin';
  b := E'  paths text[];\n  oldnm text;\n  ipath text;\n  iid uuid;\nbegin';
  if position(a in src) = 0 then raise exception 'mcp_drive_tool: declare block not found'; end if;
  src := replace(src, a, b);

  -- 2. refused calls name the item they were aimed at
  a := E'values (actor, client, g.client_name, p_tool, null, ''refused: needs '' || need);';
  b := E'values (actor, client, g.client_name, p_tool, left(coalesce(\n      (select f.name from public.files f where f.id = public.mcp_try_uuid(p_args ->> ''id'') and f.owner = actor),\n      (select f.name from public.folders f where f.id = public.mcp_try_uuid(p_args ->> ''id'') and f.owner = actor),\n      p_args ->> ''name'', p_args ->> ''query''), 300), ''refused: needs '' || need);';
  if position(a in src) = 0 then raise exception 'mcp_drive_tool: refused insert not found'; end if;
  src := replace(src, a, b);

  -- 3. before acting on an existing item: its name and place (an item deleted forever has no place afterwards)
  a := E'  if p_tool = ''list_files'' then\n';
  b := E'  if fid is not null then\n    oldnm := coalesce((select f.name from public.files f where f.id = fid), (select f.name from public.folders f where f.id = fid));\n    ipath := public.mcp_item_path(fid);\n  end if;\n\n  if p_tool = ''list_files'' then\n';
  if position(a in src) = 0 then raise exception 'mcp_drive_tool: list_files branch not found'; end if;
  src := regexp_replace(src, E'  if p_tool = ''list_files'' then\\n', b);

  -- 4. the audit row carries item, path and old name
  a := E'  insert into public.mcp_audit (user_id, client_id, client_name, tool, target, result)\n  values (actor, client, g.client_name, p_tool, left(target, 300), ''ok'');';
  b := E'  iid := case when p_tool in (''list_files'', ''search_files'') then null else coalesce(fid, public.mcp_try_uuid(res ->> ''id'')) end;\n'
    || E'  if p_tool = ''list_files'' then ipath := public.mcp_folder_path(fid);\n'
    || E'  elsif p_tool = ''search_files'' then ipath := null;\n'
    || E'  elsif p_tool <> ''delete_forever'' and iid is not null then ipath := public.mcp_item_path(iid);\n  end if;\n'
    || E'  insert into public.mcp_audit (user_id, client_id, client_name, tool, target, result, item_id, path, old_name)\n'
    || E'  values (actor, client, g.client_name, p_tool, left(target, 300), ''ok'', iid, ipath, case when p_tool = ''rename'' and oldnm is distinct from nm then left(oldnm, 300) end);';
  if position(a in src) = 0 then raise exception 'mcp_drive_tool: audit insert not found'; end if;
  src := replace(src, a, b);

  execute src;
end $mig$;

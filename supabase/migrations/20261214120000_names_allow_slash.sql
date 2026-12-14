-- A "/" in a name is just a character (Joey, 2026-12-14). Tables never banned it and storage paths are
-- <owner>/<file id>, never built from names; only the MCP tool (create_folder, upload, rename) refused it.
-- Patch that one check in the live function instead of restating the whole function, so nothing else changes.
do $$
declare
  fn regprocedure;
  d text;
  old_check constant text := $q$nm = '' or char_length(nm) > 255 or nm ~ '/' then raise exception 'name is required, up to 255 characters, without /'$q$;
  new_check constant text := $q$nm = '' or char_length(nm) > 255 then raise exception 'name is required, up to 255 characters'$q$;
begin
  select p.oid::regprocedure into fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'mcp_drive_tool';
  if fn is null then raise exception 'public.mcp_drive_tool not found'; end if;
  d := pg_get_functiondef(fn);
  if position(new_check in d) > 0 then return; end if; -- already applied
  if position(old_check in d) = 0 then raise exception 'mcp_drive_tool: slash check not found, left unchanged'; end if;
  execute replace(d, old_check, new_check); -- CREATE OR REPLACE keeps its owner and grants
end $$;

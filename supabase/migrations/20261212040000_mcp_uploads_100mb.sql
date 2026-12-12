-- Shelf MCP uploads: any file type, up to 100 MB per file (the same as a person uploading in the app, which has no
-- type restriction). The real cap is also the project's Storage "global file size limit" (50 MB on the Free plan).
-- Only begin_upload / finish_upload change; everything else in mcp_drive_tool stays as it was.
create or replace function public.mcp_upload_size_ok(p_size bigint) returns boolean
language sql immutable set search_path = '' as $$ select p_size between 0 and 104857600 $$;

do $$
declare src text;
begin
  select pg_get_functiondef('public.mcp_drive_tool(text, jsonb)'::regprocedure) into src;
  if position('Files created by an assistant can be up to 1 MB' in src) = 0 then raise exception 'mcp_drive_tool is not the expected version'; end if;
  src := replace(src,
    $r$if sz < 0 or sz > 1000000 then raise exception 'Files created by an assistant can be up to 1 MB' using errcode = '22023'; end if;$r$,
    $r$if not public.mcp_upload_size_ok(sz) then raise exception 'Files uploaded by an assistant can be up to 100 MB' using errcode = '22023'; end if;$r$);
  src := replace(src,
    $r$left(coalesce(nullif(p_args ->> 'mime', ''), 'text/plain'), 100)$r$,
    $r$left(coalesce(nullif(p_args ->> 'mime', ''), 'application/octet-stream'), 100)$r$);
  src := replace(src,
    $r$    if kind <> 'file' then raise exception 'Not a file' using errcode = '22023'; end if;$r$,
    $r$    if kind <> 'file' then raise exception 'Not a file' using errcode = '22023'; end if;
    if exists (select 1 from public.files f where f.id = fid and f.ready) then raise exception 'That upload is already finished' using errcode = '22023'; end if;
    select (o.metadata ->> 'size')::bigint into sz from storage.objects o join public.files f on f.storage_path = o.name and o.bucket_id = 'files' where f.id = fid;
    if sz is null then raise exception 'Nothing has been uploaded for this file yet. Upload the bytes to the upload link first.' using errcode = '22023'; end if;
    if not public.mcp_upload_size_ok(sz) then raise exception 'Files uploaded by an assistant can be up to 100 MB' using errcode = '22023'; end if;$r$);
  if position('mcp_upload_size_ok(sz)' in src) = 0 or position('application/octet-stream' in src) = 0 or position('already finished' in src) = 0 then
    raise exception 'mcp_drive_tool patch did not apply cleanly';
  end if;
  execute src;
end $$;
revoke execute on function public.mcp_drive_tool(text, jsonb) from public, anon;
grant execute on function public.mcp_drive_tool(text, jsonb) to authenticated;
notify pgrst, 'reload schema';

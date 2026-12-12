-- Shelf MCP: same pattern as Daylight's OAuth MCP.
--   * Supabase Auth's OAuth 2.1 server (with dynamic client registration) issues tokens to assistants.
--     Those tokens are normal user JWTs plus a client_id claim.
--   * mcp_grants: what each connected client may do. Written only from the Shelf app (never by an OAuth token).
--   * mcp_drive_tool(): the only way an OAuth token reaches Drive data. It checks the user, the client and an
--     active grant on every call, enforces the tool's permission, and writes mcp_audit.
--   * Restrictive policies stop OAuth tokens from reading tables or storage directly, so revoking the grant cuts
--     access immediately, even though the token itself is still unexpired.

-- ---------- Grants ----------
create table if not exists public.mcp_grants (
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  client_name text,
  can_read boolean not null default true,
  can_write boolean not null default false,
  can_delete boolean not null default false,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz,
  primary key (user_id, client_id),
  constraint mcp_grants_permission_hierarchy check ((not can_delete or can_write) and (not can_write or can_read))
);
alter table public.mcp_grants enable row level security;
revoke all on public.mcp_grants from public, anon, authenticated;
grant select on public.mcp_grants to authenticated;
grant insert (user_id, client_id, client_name, can_read, can_write, can_delete, granted_at, revoked_at) on public.mcp_grants to authenticated;
grant update (user_id, client_id, client_name, can_read, can_write, can_delete, granted_at, revoked_at) on public.mcp_grants to authenticated;
grant delete on public.mcp_grants to authenticated;
create policy mcp_grants_self_select on public.mcp_grants for select to authenticated using ((select auth.uid()) = user_id);
create policy mcp_grants_self_insert on public.mcp_grants for insert to authenticated with check ((select auth.uid()) = user_id);
create policy mcp_grants_self_update on public.mcp_grants for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy mcp_grants_self_delete on public.mcp_grants for delete to authenticated using ((select auth.uid()) = user_id);
-- An OAuth token can read its own grant, but can never create, widen, restore or delete one.
create policy mcp_grants_oauth_no_insert on public.mcp_grants as restrictive for insert to authenticated with check ((select auth.jwt() ->> 'client_id') is null);
create policy mcp_grants_oauth_no_update on public.mcp_grants as restrictive for update to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
create policy mcp_grants_oauth_no_delete on public.mcp_grants as restrictive for delete to authenticated using ((select auth.jwt() ->> 'client_id') is null);

-- ---------- Audit log (written only by mcp_drive_tool) ----------
create table if not exists public.mcp_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text,
  client_name text,
  tool text not null,
  target text,
  result text,
  created_at timestamptz not null default now()
);
create index if not exists mcp_audit_user_idx on public.mcp_audit (user_id, created_at desc);
alter table public.mcp_audit enable row level security;
revoke all on public.mcp_audit from public, anon, authenticated;
grant select on public.mcp_audit to authenticated;
create policy mcp_audit_self_select on public.mcp_audit for select to authenticated using ((select auth.uid()) = user_id);
create policy mcp_audit_no_oauth on public.mcp_audit as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

-- ---------- OAuth tokens never touch Drive tables directly ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','folders','files','shares','share_link_members','storage_usage','albums','album_photos'] loop
    execute format('drop policy if exists %I on public.%I', t || '_no_oauth', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select auth.jwt() ->> ''client_id'') is null) with check ((select auth.jwt() ->> ''client_id'') is null)', t || '_no_oauth', t);
  end loop;
end $$;

-- Active grant check for the signed-in OAuth client (false for normal app sessions).
create or replace function public.mcp_client_can(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.mcp_grants g
    where g.user_id = auth.uid() and g.client_id = (auth.jwt() ->> 'client_id') and g.revoked_at is null
      and g.can_read and (p_perm = 'read' or (p_perm = 'write' and g.can_write) or (p_perm = 'delete' and g.can_delete))
  )
$$;
revoke execute on function public.mcp_client_can(text) from public, anon;
grant execute on function public.mcp_client_can(text) to authenticated;

-- Storage: an OAuth token may only download objects in the user's own folder, and only while its grant has Read.
drop policy if exists shelf_files_oauth_read on storage.objects;
create policy shelf_files_oauth_read on storage.objects as restrictive for select to authenticated using (
  (select auth.jwt() ->> 'client_id') is null
  or (bucket_id = 'files' and (storage.foldername(objects.name))[1] = (select auth.uid())::text and public.mcp_client_can('read'))
);
drop policy if exists shelf_files_oauth_no_insert on storage.objects;
create policy shelf_files_oauth_no_insert on storage.objects as restrictive for insert to authenticated with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists shelf_files_oauth_no_update on storage.objects;
create policy shelf_files_oauth_no_update on storage.objects as restrictive for update to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists shelf_files_oauth_no_delete on storage.objects;
create policy shelf_files_oauth_no_delete on storage.objects as restrictive for delete to authenticated using ((select auth.jwt() ->> 'client_id') is null);

-- ---------- The MCP tool RPC: per-tool enforcement on the server ----------
-- Scope: the user's own Drive (files and folders they own, not in Trash). Read-only tools for now.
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
  lim int := least(greatest(coalesce((p_args ->> 'limit')::int, 100), 1), 200);
  term text;
begin
  if actor is null or client is null or client = '' then
    raise exception 'OAuth client authorization required' using errcode = '42501';
  end if;
  select * into g from public.mcp_grants where user_id = actor and client_id = client and revoked_at is null;
  if not found then raise exception 'This assistant is not connected to Shelf' using errcode = '42501'; end if;
  need := case p_tool when 'list_files' then 'read' when 'search_files' then 'read' when 'read_file' then 'read' end;
  if need is null then raise exception 'Unknown tool' using errcode = '22023'; end if;
  if not g.can_read then raise exception 'Insufficient Shelf permissions' using errcode = '42501'; end if;

  if p_tool = 'list_files' then
    if nullif(p_args ->> 'folder_id', '') is not null then
      fid := (p_args ->> 'folder_id')::uuid;
      if not exists (select 1 from public.folders f where f.id = fid and f.owner = actor and f.trashed_at is null) then
        raise exception 'Folder not found' using errcode = '22023';
      end if;
    end if;
    target := coalesce(fid::text, 'My Drive');
    select jsonb_build_object(
      'folder', case when fid is null then jsonb_build_object('id', null, 'name', 'My Drive')
                     else (select jsonb_build_object('id', f.id, 'name', f.name, 'parent_id', f.parent_id) from public.folders f where f.id = fid) end,
      'folders', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'starred', f.starred, 'modified', f.updated_at) order by lower(f.name))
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
  else -- read_file: metadata here; the Edge Function fetches the contents with the same token (storage policy re-checks the grant)
    begin fid := (p_args ->> 'id')::uuid; exception when others then raise exception 'id must be a file id' using errcode = '22023'; end;
    target := fid::text;
    select jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'folder_id', f.folder_id,
                              'modified', f.updated_at, 'created', f.created_at, 'storage_path', f.storage_path)
      into res from public.files f where f.id = fid and f.owner = actor and f.ready and f.trashed_at is null;
    if res is null then raise exception 'File not found' using errcode = '22023'; end if;
    target := res ->> 'name';
  end if;

  insert into public.mcp_audit (user_id, client_id, client_name, tool, target, result)
  values (actor, client, g.client_name, p_tool, left(target, 300), 'ok');
  update public.mcp_grants set last_used_at = now() where user_id = actor and client_id = client;
  return res;
end $$;
revoke execute on function public.mcp_drive_tool(text, jsonb) from public, anon;
grant execute on function public.mcp_drive_tool(text, jsonb) to authenticated;

notify pgrst, 'reload schema';

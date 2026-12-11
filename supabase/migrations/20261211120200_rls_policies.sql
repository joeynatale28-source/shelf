-- Shelf: Row Level Security policies. A user sees only their own rows plus what is shared with them.

-- Helpers that cross shares <-> share_link_members without policy recursion.
create or replace function public.is_link_member(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.share_link_members m where m.share_id = sid and m.user_id = auth.uid())
$$;
create or replace function public.owns_share(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shares s where s.id = sid and s.owner = auth.uid())
$$;
revoke execute on function public.is_link_member(uuid), public.owns_share(uuid) from public, anon;
grant execute on function public.is_link_member(uuid), public.owns_share(uuid) to authenticated;

-- Profiles: yourself, people who share with you, people you share with.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or exists (select 1 from public.shares s where s.owner = profiles.id and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
      or (s.kind = 'link' and public.is_link_member(s.id))))
  or exists (select 1 from public.shares s where s.owner = auth.uid() and s.kind = 'person' and s.grantee_id = profiles.id)
);
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Folders
create policy folders_select on public.folders for select to authenticated using (public.folder_perm(id) is not null);
create policy folders_insert on public.folders for insert to authenticated with check (
  (parent_id is null and owner = auth.uid()) or (parent_id is not null and coalesce(public.folder_perm(parent_id), '') in ('owner', 'edit'))
);
create policy folders_update on public.folders for update to authenticated
  using (coalesce(public.folder_perm(id), '') in ('owner', 'edit'))
  with check (coalesce(public.folder_perm(id), '') in ('owner', 'edit'));
create policy folders_delete on public.folders for delete to authenticated using (owner = auth.uid());

-- Files
create policy files_select on public.files for select to authenticated using (public.file_perm(id) is not null);
create policy files_insert on public.files for insert to authenticated with check (
  (folder_id is null and owner = auth.uid()) or (folder_id is not null and coalesce(public.folder_perm(folder_id), '') in ('owner', 'edit'))
);
create policy files_update on public.files for update to authenticated
  using (coalesce(public.file_perm(id), '') in ('owner', 'edit'))
  with check (coalesce(public.file_perm(id), '') in ('owner', 'edit'));
create policy files_delete on public.files for delete to authenticated using (owner = auth.uid());

-- Shares: owners manage them; people see the shares made to them and can remove themselves.
create policy shares_select on public.shares for select to authenticated using (
  owner = auth.uid()
  or (kind = 'person' and (grantee_id = auth.uid() or lower(grantee_email) = public.my_email()))
  or (kind = 'link' and public.is_link_member(id))
);
create policy shares_insert on public.shares for insert to authenticated with check (
  owner = auth.uid() and (
    (file_id is not null and exists (select 1 from public.files f where f.id = file_id and f.owner = auth.uid()))
    or (folder_id is not null and exists (select 1 from public.folders f where f.id = folder_id and f.owner = auth.uid()))
  )
);
create policy shares_update on public.shares for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy shares_delete on public.shares for delete to authenticated using (
  owner = auth.uid() or (kind = 'person' and (grantee_id = auth.uid() or lower(grantee_email) = public.my_email()))
);

-- Link members: you, or the link's owner. Joining happens only through redeem_share_link().
create policy slm_select on public.share_link_members for select to authenticated using (
  user_id = auth.uid() or public.owns_share(share_id)
);
create policy slm_delete on public.share_link_members for delete to authenticated using (
  user_id = auth.uid() or public.owns_share(share_id)
);

-- Storage usage: your own row, read only.
create policy usage_select on public.storage_usage for select to authenticated using (user_id = auth.uid());

-- Albums: yours only; photos in them must be files you can reach.
create policy albums_all on public.albums for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy album_photos_select on public.album_photos for select to authenticated using (
  exists (select 1 from public.albums a where a.id = album_id and a.owner = auth.uid())
);
create policy album_photos_insert on public.album_photos for insert to authenticated with check (
  exists (select 1 from public.albums a where a.id = album_id and a.owner = auth.uid()) and public.file_perm(file_id) is not null
);
create policy album_photos_delete on public.album_photos for delete to authenticated using (
  exists (select 1 from public.albums a where a.id = album_id and a.owner = auth.uid())
);

-- Table privileges for signed-in users (RLS still applies to every row).
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.folders, public.files, public.shares, public.albums, public.album_photos to authenticated;
grant select, delete on public.share_link_members to authenticated;
grant select on public.storage_usage to authenticated;
revoke insert, update, delete on public.storage_usage from authenticated;
revoke insert, update on public.share_link_members from authenticated;
revoke insert, delete on public.profiles from authenticated;
alter table public.albums alter column owner set default auth.uid();

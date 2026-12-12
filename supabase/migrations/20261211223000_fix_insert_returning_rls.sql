-- Fix: uploads and new folders failed with "new row violates row-level security policy".
--
-- Cause (reproduced on the live database): the app inserts with .select(), i.e. INSERT ... RETURNING.
-- Postgres then also checks the SELECT policy against the new row. The old SELECT policies were
-- `file_perm(id) is not null` / `folder_perm(id) is not null`, and those helpers look the row up by id
-- in the same table. Inside the INSERT statement the new row is not visible to that lookup yet, so the
-- helper returned null and the check failed. The INSERT policies themselves passed (the before-insert
-- triggers set owner = auth.uid()).
--
-- Fix: let each policy decide from the row's own columns first (owner, parent folder), and only then
-- fall back to the share-aware helpers. This grants nothing new: file_perm(id) already includes
-- folder_perm(folder_id), and folder_perm(id) already includes the shares of every folder above it.
-- RLS stays on for every table.

drop policy if exists folders_select on public.folders;
create policy folders_select on public.folders for select to authenticated using (
  owner = (select auth.uid())
  or (parent_id is not null and public.folder_perm(parent_id) is not null)
  or public.folder_perm(id) is not null
);

drop policy if exists folders_update on public.folders;
create policy folders_update on public.folders for update to authenticated
  using (owner = (select auth.uid()) or coalesce(public.folder_perm(id), '') in ('owner', 'edit'))
  with check (
    owner = (select auth.uid())
    or (parent_id is not null and coalesce(public.folder_perm(parent_id), '') in ('owner', 'edit'))
    or coalesce(public.folder_perm(id), '') in ('owner', 'edit')
  );

drop policy if exists files_select on public.files;
create policy files_select on public.files for select to authenticated using (
  owner = (select auth.uid())
  or (folder_id is not null and public.folder_perm(folder_id) is not null)
  or public.file_perm(id) is not null
);

drop policy if exists files_update on public.files;
create policy files_update on public.files for update to authenticated
  using (owner = (select auth.uid()) or coalesce(public.file_perm(id), '') in ('owner', 'edit'))
  with check (
    owner = (select auth.uid())
    or (folder_id is not null and coalesce(public.folder_perm(folder_id), '') in ('owner', 'edit'))
    or coalesce(public.file_perm(id), '') in ('owner', 'edit')
  );

-- INSERT policies: same rule as before, written against the row's own columns (owner is set by the
-- before-insert trigger, so a user can only ever insert rows they own or rows into a folder they can edit).
drop policy if exists folders_insert on public.folders;
create policy folders_insert on public.folders for insert to authenticated with check (
  (parent_id is null and owner = (select auth.uid()))
  or (parent_id is not null and coalesce(public.folder_perm(parent_id), '') in ('owner', 'edit'))
);
drop policy if exists files_insert on public.files;
create policy files_insert on public.files for insert to authenticated with check (
  (folder_id is null and owner = (select auth.uid()))
  or (folder_id is not null and coalesce(public.folder_perm(folder_id), '') in ('owner', 'edit'))
);

-- Storage policies: `name` inside the subquery resolved to files.name (the file's display name), not
-- storage.objects.name (the object path), so no upload or download could ever match. Qualify it.
drop policy if exists shelf_files_read on storage.objects;
create policy shelf_files_read on storage.objects for select to authenticated using (
  bucket_id = 'files' and (
    (storage.foldername(objects.name))[1] = (select auth.uid())::text
    or exists (select 1 from public.files f where f.storage_path = objects.name and public.file_perm(f.id) is not null)
  )
);
drop policy if exists shelf_files_upload on storage.objects;
create policy shelf_files_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'files' and exists (
    select 1 from public.files f
    where f.storage_path = objects.name and not f.ready and coalesce(public.file_perm(f.id), '') in ('owner', 'edit')
  )
);
drop policy if exists shelf_files_delete on storage.objects;
create policy shelf_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'files' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
);

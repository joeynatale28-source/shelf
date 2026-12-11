-- Shelf: private bucket for user files and its policies.
-- Objects live at <owner id>/<file id>. Access follows the files table: you can read an object
-- if you can reach its file row, upload it only while the row is not yet ready and you can edit,
-- and delete objects under your own owner folder.
insert into storage.buckets (id, name, public) values ('files', 'files', false)
on conflict (id) do update set public = false;

create policy shelf_files_read on storage.objects for select to authenticated using (
  bucket_id = 'files' and exists (select 1 from public.files f where f.storage_path = name and public.file_perm(f.id) is not null)
);
create policy shelf_files_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'files' and exists (select 1 from public.files f where f.storage_path = name and not f.ready and coalesce(public.file_perm(f.id), '') in ('owner', 'edit'))
);
create policy shelf_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text
);

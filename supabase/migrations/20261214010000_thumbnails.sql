-- Thumbnails kept on the server.
-- A small WebP of each picture (and a still frame of each video) is made once, in the owner's browser, when the file
-- is uploaded or first shown. It is stored in the private "thumbs" bucket at <owner id>/<file id>.webp, so every
-- device (and the public link pages) shows a ~40 KB picture instead of downloading and converting the original.
-- file_thumbs says which files have one, with the size and, for videos, the length (for the duration badge).
-- A separate table, not columns on files: writing it must not change a file's "modified" time or wake live updates.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbs', 'thumbs', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];

create table if not exists public.file_thumbs (
  file_id uuid primary key references public.files (id) on delete cascade,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  width int,
  height int,
  duration real, -- videos: length in seconds
  made_at timestamptz not null default now()
);
alter table public.file_thumbs enable row level security;

-- Read: anyone who can see the file (files' own RLS applies inside the subquery)
drop policy if exists file_thumbs_select on public.file_thumbs;
create policy file_thumbs_select on public.file_thumbs for select to authenticated using (
  owner = (select auth.uid()) or exists (select 1 from public.files f where f.id = file_thumbs.file_id)
);
-- Write: only the file's owner, only for their own files
drop policy if exists file_thumbs_insert on public.file_thumbs;
create policy file_thumbs_insert on public.file_thumbs for insert to authenticated with check (
  owner = (select auth.uid()) and exists (select 1 from public.files f where f.id = file_thumbs.file_id and f.owner = (select auth.uid()))
);
drop policy if exists file_thumbs_update on public.file_thumbs;
create policy file_thumbs_update on public.file_thumbs for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and exists (select 1 from public.files f where f.id = file_thumbs.file_id and f.owner = (select auth.uid())));
drop policy if exists file_thumbs_delete on public.file_thumbs;
create policy file_thumbs_delete on public.file_thumbs for delete to authenticated using (owner = (select auth.uid()));
drop policy if exists file_thumbs_no_oauth on public.file_thumbs;
create policy file_thumbs_no_oauth on public.file_thumbs as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
grant select, insert, update, delete on public.file_thumbs to authenticated;

-- The file id in a thumbnail's object path (<owner>/<file id>.webp), or null
create or replace function public.thumb_file_id(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when split_part(storage.filename(p_name), '.', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(storage.filename(p_name), '.', 1)::uuid end
$$;
grant execute on function public.thumb_file_id(text) to authenticated;

-- Storage: read like the file itself; write and delete only in your own folder, for your own files
drop policy if exists shelf_thumbs_read on storage.objects;
create policy shelf_thumbs_read on storage.objects for select to authenticated using (
  bucket_id = 'thumbs' and (
    (storage.foldername(objects.name))[1] = (select auth.uid())::text
    or public.file_perm(public.thumb_file_id(objects.name)) is not null
  )
);
drop policy if exists shelf_thumbs_insert on storage.objects;
create policy shelf_thumbs_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'thumbs' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
  and exists (select 1 from public.files f where f.id = public.thumb_file_id(objects.name) and f.owner = (select auth.uid()))
);
drop policy if exists shelf_thumbs_update on storage.objects;
create policy shelf_thumbs_update on storage.objects for update to authenticated
  using (bucket_id = 'thumbs' and (storage.foldername(objects.name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'thumbs' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (select 1 from public.files f where f.id = public.thumb_file_id(objects.name) and f.owner = (select auth.uid())));
drop policy if exists shelf_thumbs_delete on storage.objects;
create policy shelf_thumbs_delete on storage.objects for delete to authenticated using (
  bucket_id = 'thumbs' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
);

notify pgrst, 'reload schema';

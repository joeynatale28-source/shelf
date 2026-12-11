-- Shelf: a file only becomes "ready" once its object is really in storage, and its size (and so the
-- storage meter and the 15 GB limit) comes from the stored object, not from what the browser claimed.

create or replace function public.files_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare real_size bigint; used bigint; lim bigint;
begin
  new.id := old.id; new.owner := old.owner; new.storage_path := old.storage_path; new.size := old.size;
  new.uploaded_by := old.uploaded_by; new.created_at := old.created_at; new.mime := old.mime;
  if old.ready then
    new.ready := true;
  elsif new.ready then
    select (o.metadata ->> 'size')::bigint into real_size
    from storage.objects o where o.bucket_id = 'files' and o.name = old.storage_path;
    if real_size is null then raise exception 'Upload not finished'; end if;
    select u.bytes, u.quota into used, lim from public.storage_usage u where u.user_id = old.owner;
    if coalesce(used, 0) - old.size + real_size > coalesce(lim, 16106127360) then raise exception 'Storage limit reached (15 GB)'; end if;
    new.size := real_size;
  end if;
  if new.folder_id is distinct from old.folder_id then
    if new.folder_id is not null then
      if coalesce(public.folder_perm(new.folder_id), '') not in ('owner', 'edit') then raise exception 'You can''t move into that folder'; end if;
      if (select f.owner from public.folders f where f.id = new.folder_id) <> old.owner then raise exception 'Files can only move within the same Drive'; end if;
    elsif old.owner <> auth.uid() then
      raise exception 'Only the owner can move this to the top of My Drive';
    end if;
  end if;
  new.updated_at := case when new.starred is distinct from old.starred and new.name = old.name and new.folder_id is not distinct from old.folder_id and new.trashed_at is not distinct from old.trashed_at and new.ready = old.ready then old.updated_at else now() end;
  return new;
end $$;

-- Recount usage when a file becomes ready too (its size may have been corrected above).
drop trigger if exists files_usage on public.files;
create trigger files_usage after insert or update of size, owner, ready or delete on public.files
  for each row execute function public.files_usage();

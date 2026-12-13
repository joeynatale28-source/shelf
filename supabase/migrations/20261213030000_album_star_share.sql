-- Shelf: star albums, and share albums with people (folder sharing already exists and covers everything inside).
--   * albums.starred: the owner's star, shown on the album tile and in Photos > Favorites.
--   * Only the owner of a folder, file or album can change its star (an editor can't star someone else's things).
--   * shares.album_id: a person share on an album, Viewer ('view') or Editor ('edit'). No link sharing for albums.
--     - Viewer: sees the album and every photo in it, including photos added later.
--     - Editor: also renames the album and adds / removes photos. Editors can only add photos they own,
--       so nobody can pass on a photo that was only shared with them. Only the owner deletes or shares the album.
--   * A photo in an album you can reach is readable (view only) through file_perm, so the storage read policy covers it.
--   * OAuth (MCP) tokens stay blocked: the restrictive *_no_oauth policies on albums, album_photos and shares still apply,
--     and storage reads for OAuth tokens stay limited to the user's own folder.

alter table public.albums add column if not exists starred boolean not null default false;

-- ---------- Shares can point at an album ----------
alter table public.shares add column if not exists album_id uuid references public.albums (id) on delete cascade;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.shares'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%file_id IS NULL%folder_id IS NULL%' loop
    execute format('alter table public.shares drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'shares_one_target') then
    alter table public.shares add constraint shares_one_target check (num_nonnulls(file_id, folder_id, album_id) = 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'shares_album_person_only') then
    alter table public.shares add constraint shares_album_person_only check (album_id is null or kind = 'person');
  end if;
end $$;
create index if not exists shares_album on public.shares (album_id);
drop index if exists public.shares_one_person;
create unique index shares_one_person on public.shares (coalesce(file_id, folder_id, album_id), lower(grantee_email)) where kind = 'person';

-- 'owner' | 'edit' | 'view' | null for the signed-in user on an album.
create or replace function public.album_perm(aid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or aid is null then null
    when exists (select 1 from public.albums a where a.id = aid and a.owner = auth.uid()) then 'owner'
    else (
      select case when bool_or(s.permission = 'edit') then 'edit' when count(*) > 0 then 'view' end
      from public.shares s
      where s.album_id = aid and s.kind = 'person'
        and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email())
    )
  end
$$;
revoke execute on function public.album_perm(uuid) from public, anon;
grant execute on function public.album_perm(uuid) to authenticated;

-- file_perm: same as before, plus 'view' for a photo that sits in an album you can reach.
create or replace function public.file_perm(fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null then null
    when f.owner = auth.uid() then 'owner'
    else (
      select case when bool_or(x.p in ('edit', 'owner')) then 'edit' when bool_or(x.p = 'view') then 'view' end
      from (
        select s.permission as p from public.shares s
        where s.file_id = f.id
          and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
            or (s.kind = 'link' and exists (select 1 from public.share_link_members m where m.share_id = s.id and m.user_id = auth.uid())))
        union all
        select public.folder_perm(f.folder_id) where f.folder_id is not null
        union all
        select 'view' where f.library = 'photos' and exists (
          select 1 from public.album_photos ap where ap.file_id = f.id and public.album_perm(ap.album_id) is not null)
      ) x
    )
  end
  from public.files f where f.id = fid
$$;

-- ---------- Albums ----------
drop policy if exists albums_all on public.albums;
drop policy if exists albums_select on public.albums;
drop policy if exists albums_insert on public.albums;
drop policy if exists albums_update on public.albums;
drop policy if exists albums_delete on public.albums;
create policy albums_select on public.albums for select to authenticated using (
  owner = (select auth.uid()) or public.album_perm(id) is not null
);
create policy albums_insert on public.albums for insert to authenticated with check (owner = (select auth.uid()));
create policy albums_update on public.albums for update to authenticated
  using (owner = (select auth.uid()) or public.album_perm(id) = 'edit')
  with check (owner = (select auth.uid()) or public.album_perm(id) = 'edit');
create policy albums_delete on public.albums for delete to authenticated using (owner = (select auth.uid()));

create or replace function public.albums_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.owner := old.owner; new.created_at := old.created_at;
  if new.starred is distinct from old.starred and auth.uid() is not null and auth.uid() <> old.owner then
    raise exception 'Only the owner can star this';
  end if;
  return new;
end $$;
drop trigger if exists albums_before_update on public.albums;
create trigger albums_before_update before update on public.albums for each row execute function public.albums_before_update();

drop policy if exists album_photos_select on public.album_photos;
drop policy if exists album_photos_insert on public.album_photos;
drop policy if exists album_photos_delete on public.album_photos;
create policy album_photos_select on public.album_photos for select to authenticated using (public.album_perm(album_id) is not null);
create policy album_photos_insert on public.album_photos for insert to authenticated with check (
  coalesce(public.album_perm(album_id), '') in ('owner', 'edit')
  and exists (select 1 from public.files f where f.id = file_id and f.owner = (select auth.uid()) and f.library = 'photos')
);
create policy album_photos_delete on public.album_photos for delete to authenticated using (
  coalesce(public.album_perm(album_id), '') in ('owner', 'edit')
);

-- ---------- Stars belong to the owner (folders and files too) ----------
create or replace function public.starred_owner_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.starred is distinct from old.starred and auth.uid() is not null and auth.uid() <> old.owner then
    raise exception 'Only the owner can star this';
  end if;
  return new;
end $$;
drop trigger if exists folders_starred_owner_only on public.folders;
create trigger folders_starred_owner_only before update of starred on public.folders for each row execute function public.starred_owner_only();
drop trigger if exists files_starred_owner_only on public.files;
create trigger files_starred_owner_only before update of starred on public.files for each row execute function public.starred_owner_only();

-- ---------- Share rules, now with albums ----------
drop policy if exists shares_insert on public.shares;
create policy shares_insert on public.shares for insert to authenticated with check (
  owner = (select auth.uid()) and (
    (file_id is not null and exists (select 1 from public.files f where f.id = file_id and f.owner = (select auth.uid())))
    or (folder_id is not null and exists (select 1 from public.folders f where f.id = folder_id and f.owner = (select auth.uid())))
    or (album_id is not null and kind = 'person' and exists (select 1 from public.albums a where a.id = album_id and a.owner = (select auth.uid())))
  )
);

create or replace function public.shares_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  new.owner := auth.uid();
  if new.file_id is not null and not exists (select 1 from public.files f where f.id = new.file_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
  if new.folder_id is not null and not exists (select 1 from public.folders f where f.id = new.folder_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
  if new.album_id is not null then
    if not exists (select 1 from public.albums a where a.id = new.album_id and a.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
    if new.kind <> 'person' then raise exception 'Albums can be shared with people, not by link'; end if;
  end if;
  if new.kind = 'person' then
    new.grantee_email := lower(trim(new.grantee_email));
    if new.grantee_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address'; end if;
    if new.grantee_email = public.my_email() then raise exception 'You already own this'; end if;
    select p.id into new.grantee_id from public.profiles p where lower(p.email) = new.grantee_email;
    new.token := null;
  else
    new.grantee_email := null; new.grantee_id := null;
    new.token := encode(extensions.gen_random_bytes(18), 'hex');
  end if;
  new.created_at := now();
  return new;
end $$;

create or replace function public.shares_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- only the permission can change
  new.id := old.id; new.owner := old.owner; new.file_id := old.file_id; new.folder_id := old.folder_id; new.album_id := old.album_id; new.kind := old.kind;
  new.grantee_email := old.grantee_email; new.grantee_id := old.grantee_id; new.token := old.token; new.created_at := old.created_at;
  return new;
end $$;

-- Items shared directly with the signed-in user: files, folders and now albums.
create or replace function public.shared_with_me()
returns table (share_id uuid, kind text, item_type text, item_id uuid, permission text, owner_id uuid, owner_email text, owner_name text, shared_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind,
         case when s.file_id is not null then 'file' when s.folder_id is not null then 'folder' else 'album' end,
         coalesce(s.file_id, s.folder_id, s.album_id), s.permission,
         p.id, p.email, p.display_name, coalesce(m.joined_at, s.created_at)
  from public.shares s
  join public.profiles p on p.id = s.owner
  left join public.share_link_members m on m.share_id = s.id and m.user_id = auth.uid()
  where auth.uid() is not null and s.owner <> auth.uid()
    and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
      or (s.kind = 'link' and m.user_id is not null))
$$;
revoke execute on function public.shared_with_me() from public, anon;
grant execute on function public.shared_with_me() to authenticated;

notify pgrst, 'reload schema';

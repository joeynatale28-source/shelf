-- Shelf: access helpers, triggers and RPCs.
-- Access rule: you can reach a file or folder if you own it, if it (or a folder above it) is shared
-- with your email, or if you opened a share link for it (or a folder above it) that still exists.

-- Signed-in user's email, lower-cased, from the JWT.
create or replace function public.my_email() returns text
language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- 'owner' | 'edit' | 'view' | null for the signed-in user on a folder.
create or replace function public.folder_perm(fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  with recursive anc as (
    select f.id, f.parent_id, 0 as depth from public.folders f where f.id = fid
    union all
    select f.id, f.parent_id, a.depth + 1 from public.folders f join anc a on f.id = a.parent_id where a.depth < 64
  )
  select case
    when auth.uid() is null or fid is null then null
    when exists (select 1 from public.folders f where f.id = fid and f.owner = auth.uid()) then 'owner'
    else (
      select case when bool_or(s.permission = 'edit') then 'edit' when count(*) > 0 then 'view' end
      from public.shares s join anc on s.folder_id = anc.id
      where (s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
         or (s.kind = 'link' and exists (select 1 from public.share_link_members m where m.share_id = s.id and m.user_id = auth.uid()))
    )
  end
$$;

-- 'owner' | 'edit' | 'view' | null for the signed-in user on a file.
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
      ) x
    )
  end
  from public.files f where f.id = fid
$$;

-- ---------- New users get a profile and a usage row ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  insert into public.storage_usage (user_id) values (new.id) on conflict (user_id) do nothing;
  -- link any person-shares that were sent to this email before the account existed
  update public.shares set grantee_id = new.id where kind = 'person' and grantee_id is null and lower(grantee_email) = lower(new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Backfill any users created before this migration.
insert into public.profiles (id, email, display_name)
select u.id, coalesce(u.email, ''), split_part(coalesce(u.email, ''), '@', 1) from auth.users u on conflict (id) do nothing;
insert into public.storage_usage (user_id) select p.id from public.profiles p on conflict (user_id) do nothing;

-- Profiles: only the display name can change.
create or replace function public.profiles_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.email := old.email; new.created_at := old.created_at;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- ---------- Folders ----------
create or replace function public.folders_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if new.parent_id is null then
    new.owner := auth.uid();
  else
    if coalesce(public.folder_perm(new.parent_id), '') not in ('owner', 'edit') then
      raise exception 'You can''t add to that folder';
    end if;
    select f.owner into new.owner from public.folders f where f.id = new.parent_id;
  end if;
  new.created_at := now(); new.updated_at := now();
  return new;
end $$;
create trigger folders_before_insert before insert on public.folders for each row execute function public.folders_before_insert();

create or replace function public.folders_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur uuid; depth int := 0;
begin
  new.id := old.id; new.owner := old.owner; new.created_at := old.created_at;
  if new.parent_id is distinct from old.parent_id then
    if new.parent_id is not null then
      if coalesce(public.folder_perm(new.parent_id), '') not in ('owner', 'edit') then raise exception 'You can''t move into that folder'; end if;
      if (select f.owner from public.folders f where f.id = new.parent_id) <> old.owner then raise exception 'Folders can only move within the same Drive'; end if;
      cur := new.parent_id;
      while cur is not null and depth < 64 loop
        if cur = old.id then raise exception 'Can''t move a folder into itself'; end if;
        select f.parent_id into cur from public.folders f where f.id = cur; depth := depth + 1;
      end loop;
    elsif old.owner <> auth.uid() then
      raise exception 'Only the owner can move this to the top of My Drive';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger folders_before_update before update on public.folders for each row execute function public.folders_before_update();

-- ---------- Files ----------
create or replace function public.files_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used bigint; lim bigint;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if new.folder_id is null then
    new.owner := auth.uid();
  else
    if coalesce(public.folder_perm(new.folder_id), '') not in ('owner', 'edit') then raise exception 'You can''t upload to that folder'; end if;
    select f.owner into new.owner from public.folders f where f.id = new.folder_id;
  end if;
  new.uploaded_by := auth.uid();
  new.storage_path := new.owner::text || '/' || new.id::text;
  new.ready := false; new.created_at := now(); new.updated_at := now();
  select u.bytes, u.quota into used, lim from public.storage_usage u where u.user_id = new.owner;
  if coalesce(used, 0) + new.size > coalesce(lim, 16106127360) then raise exception 'Storage limit reached (15 GB)'; end if;
  return new;
end $$;
create trigger files_before_insert before insert on public.files for each row execute function public.files_before_insert();

create or replace function public.files_before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.id := old.id; new.owner := old.owner; new.storage_path := old.storage_path; new.size := old.size;
  new.uploaded_by := old.uploaded_by; new.created_at := old.created_at; new.mime := old.mime;
  if old.ready then new.ready := true; end if;
  if new.folder_id is distinct from old.folder_id then
    if new.folder_id is not null then
      if coalesce(public.folder_perm(new.folder_id), '') not in ('owner', 'edit') then raise exception 'You can''t move into that folder'; end if;
      if (select f.owner from public.folders f where f.id = new.folder_id) <> old.owner then raise exception 'Files can only move within the same Drive'; end if;
    elsif old.owner <> auth.uid() then
      raise exception 'Only the owner can move this to the top of My Drive';
    end if;
  end if;
  new.updated_at := case when new.starred is distinct from old.starred and new.name = old.name and new.folder_id is not distinct from old.folder_id and new.trashed_at is not distinct from old.trashed_at then old.updated_at else now() end;
  return new;
end $$;
create trigger files_before_update before update on public.files for each row execute function public.files_before_update();

-- Real usage: the sum of the owner's file sizes (Trash included, as in the UI).
create or replace function public.refresh_usage(uid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.storage_usage (user_id, bytes, updated_at)
  values (uid, (select coalesce(sum(f.size), 0) from public.files f where f.owner = uid), now())
  on conflict (user_id) do update set bytes = excluded.bytes, updated_at = now();
$$;
create or replace function public.files_usage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then perform public.refresh_usage(new.owner); end if;
  if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.owner <> new.owner) then perform public.refresh_usage(old.owner); end if;
  return null;
end $$;
create trigger files_usage after insert or update of size, owner or delete on public.files for each row execute function public.files_usage();

-- ---------- Shares ----------
create or replace function public.shares_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  new.owner := auth.uid();
  if new.file_id is not null and not exists (select 1 from public.files f where f.id = new.file_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
  if new.folder_id is not null and not exists (select 1 from public.folders f where f.id = new.folder_id and f.owner = auth.uid()) then raise exception 'Only the owner can share this'; end if;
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
create trigger shares_before_insert before insert on public.shares for each row execute function public.shares_before_insert();

create or replace function public.shares_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- only the permission can change
  new.id := old.id; new.owner := old.owner; new.file_id := old.file_id; new.folder_id := old.folder_id; new.kind := old.kind;
  new.grantee_email := old.grantee_email; new.grantee_id := old.grantee_id; new.token := old.token; new.created_at := old.created_at;
  return new;
end $$;
create trigger shares_before_update before update on public.shares for each row execute function public.shares_before_update();

-- Open a share link: the signed-in user joins it and gets exactly the link's permission.
create or replace function public.redeem_share_link(p_token text)
returns table (item_type text, item_id uuid, permission text)
language plpgsql security definer set search_path = '' as $$
declare s public.shares;
begin
  if auth.uid() is null then raise exception 'Sign in to open this link'; end if;
  select * into s from public.shares where token = p_token and kind = 'link';
  if not found then raise exception 'This link was turned off or doesn''t exist'; end if;
  if s.owner <> auth.uid() then
    insert into public.share_link_members (share_id, user_id) values (s.id, auth.uid()) on conflict do nothing;
  end if;
  return query select case when s.file_id is not null then 'file' else 'folder' end, coalesce(s.file_id, s.folder_id), case when s.owner = auth.uid() then 'owner' else s.permission end;
end $$;

-- Items shared directly with the signed-in user (by email or through a link they opened).
create or replace function public.shared_with_me()
returns table (share_id uuid, kind text, item_type text, item_id uuid, permission text, owner_id uuid, owner_email text, owner_name text, shared_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind, case when s.file_id is not null then 'file' else 'folder' end, coalesce(s.file_id, s.folder_id), s.permission,
         p.id, p.email, p.display_name, coalesce(m.joined_at, s.created_at)
  from public.shares s
  join public.profiles p on p.id = s.owner
  left join public.share_link_members m on m.share_id = s.id and m.user_id = auth.uid()
  where auth.uid() is not null and s.owner <> auth.uid()
    and ((s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
      or (s.kind = 'link' and m.user_id is not null))
$$;

-- Names for the people a user shares with (only people they share with, or who share with them).
create or replace function public.share_people()
returns table (email text, display_name text)
language sql stable security definer set search_path = '' as $$
  select distinct lower(p.email), p.display_name from public.profiles p
  where auth.uid() is not null and (
    exists (select 1 from public.shares s where s.owner = auth.uid() and s.kind = 'person' and lower(s.grantee_email) = lower(p.email))
    or exists (select 1 from public.shares s where s.owner = p.id and s.kind = 'person' and (s.grantee_id = auth.uid() or lower(s.grantee_email) = public.my_email()))
  )
$$;

-- Lock down: nothing for anonymous visitors; RPCs only for signed-in users.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_email(), public.folder_perm(uuid), public.file_perm(uuid), public.redeem_share_link(text), public.shared_with_me(), public.share_people() to authenticated;
revoke execute on function public.refresh_usage(uuid) from authenticated;

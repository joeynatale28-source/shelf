-- Shelf: settings follow the account, and a profile picture stored in Supabase.
--   * user_settings: one row per user, only that user can read or write it (not visible to people they share with).
--     updated_at is set by the server on every write, so the most recent change wins across devices.
--   * profiles.avatar_path / avatar_updated_at: where the picture is, in the private "avatars" bucket.
--   * avatars bucket: private, 2 MB, images only. Each user can only touch <their id>/... objects.
--     MCP (OAuth) tokens are already blocked from all storage writes by the restrictive shelf_files_oauth_* policies,
--     and from reads outside the files bucket by shelf_files_oauth_read.

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_settings_is_object check (jsonb_typeof(settings) = 'object'),
  constraint user_settings_size check (pg_column_size(settings) < 65536)
);
alter table public.user_settings enable row level security;

create or replace function public.user_settings_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  return new;
end $$;
drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch before insert or update on public.user_settings for each row execute function public.user_settings_touch();

drop policy if exists user_settings_select on public.user_settings;
create policy user_settings_select on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists user_settings_insert on public.user_settings;
create policy user_settings_insert on public.user_settings for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists user_settings_update on public.user_settings;
create policy user_settings_update on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists user_settings_no_oauth on public.user_settings;
create policy user_settings_no_oauth on public.user_settings as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
revoke all on public.user_settings from anon;
grant select, insert, update on public.user_settings to authenticated;

-- Profile picture
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists avatar_updated_at timestamptz;
create or replace function public.profiles_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.id := old.id; new.email := old.email; new.created_at := old.created_at;
  if new.avatar_path is not null and new.avatar_path not like old.id::text || '/%' then
    raise exception 'A profile picture must be in your own folder';
  end if;
  if new.avatar_path is distinct from old.avatar_path then new.avatar_updated_at := now(); end if;
  return new;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists shelf_avatars_read on storage.objects;
create policy shelf_avatars_read on storage.objects for select to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
);
drop policy if exists shelf_avatars_insert on storage.objects;
create policy shelf_avatars_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
);
drop policy if exists shelf_avatars_update on storage.objects;
create policy shelf_avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text);
drop policy if exists shelf_avatars_delete on storage.objects;
create policy shelf_avatars_delete on storage.objects for delete to authenticated using (
  bucket_id = 'avatars' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
);

notify pgrst, 'reload schema';

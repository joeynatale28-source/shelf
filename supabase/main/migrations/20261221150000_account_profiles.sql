-- One profile for the account, shared by Daylight, Shelf and Recall (all on Supabase "main").
--
-- Before this, each app kept the name and photo in the sign-in account's user_metadata (full_name / avatar_url).
-- Two problems with that:
--   1. A Google sign-in rewrites user_metadata from the Google account, so the photo (and name) set in an app was
--      silently replaced by Google's after the next Google sign-in.
--   2. Nothing told the other apps that the profile changed: they only saw it after a reload or token refresh.
--
-- Now public.account_profiles is the single source of truth (name, photo, email), one row per account:
--   * apps read their own row and subscribe to it over Realtime, so a change in one app shows in the others at once;
--   * apps write the name and photo only through account_profile_save(), which also mirrors them into
--     user_metadata so older readers (Daylight's sharing SQL, cached sessions) agree;
--   * the email column follows auth.users.email (it changes only when Supabase confirms an email change);
--   * a guard on auth.users keeps user_metadata equal to the profile: an app write that still goes through
--     auth.updateUser is taken into the profile, a Google sign-in rewrite is undone. It never blocks a sign-in.

create table if not exists public.account_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null default '',
  full_name   text not null default '',
  avatar_url  text,
  updated_at  timestamptz not null default now()
);

alter table public.account_profiles enable row level security;
alter table public.account_profiles replica identity full;

drop policy if exists account_profiles_select_own on public.account_profiles;
create policy account_profiles_select_own on public.account_profiles
  for select to authenticated using (id = (select auth.uid()));
-- No insert/update/delete policies: writes go through account_profile_save() and the auth.users triggers.

revoke all on public.account_profiles from anon;
grant select on public.account_profiles to authenticated;

-- A photo counts only if it is this account's own file in the public avatars bucket on this project.
create or replace function public.account_avatar_ok(p_uid uuid, p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select p_url is not null
     and p_url like 'https://pqnhcxtbaadzchtfufit.supabase.co/storage/v1/object/public/avatars/' || p_uid::text || '/%'
     and length(p_url) <= 500
$$;

create or replace function public.account_name_from_meta(m jsonb, p_email text)
returns text language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(m->>'full_name'), ''), nullif(btrim(m->>'name'), ''), split_part(coalesce(p_email, ''), '@', 1)), 60)
$$;

-- Save the name and/or photo. Pass null to leave a field as it is; p_clear_avatar removes the photo.
create or replace function public.account_profile_save(p_full_name text default null, p_avatar_url text default null, p_clear_avatar boolean default false)
returns public.account_profiles
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  nm  text := nullif(btrim(coalesce(p_full_name, '')), '');
  r public.account_profiles;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if coalesce((auth.jwt()->>'client_id'), '') <> '' then raise exception 'Not available to connected apps' using errcode = '42501'; end if;
  if p_full_name is not null and nm is null then raise exception 'Name can''t be empty' using errcode = '22023'; end if;
  if nm is not null and length(nm) > 60 then nm := left(nm, 60); end if;
  if p_avatar_url is not null and not public.account_avatar_ok(uid, p_avatar_url) then
    raise exception 'That photo address isn''t this account''s' using errcode = '22023';
  end if;

  insert into public.account_profiles (id, email, full_name)
    select u.id, coalesce(u.email, ''), public.account_name_from_meta(u.raw_user_meta_data, u.email) from auth.users u where u.id = uid
  on conflict (id) do nothing;

  update public.account_profiles p set
    full_name  = coalesce(nm, p.full_name),
    avatar_url = case when p_clear_avatar then null when p_avatar_url is not null then p_avatar_url else p.avatar_url end,
    updated_at = now()
  where p.id = uid
  returning * into r;

  -- Mirror into the sign-in account so everything that still reads user_metadata agrees.
  update auth.users u set raw_user_meta_data =
    coalesce(u.raw_user_meta_data, '{}'::jsonb)
    || jsonb_build_object('full_name', r.full_name, 'name', r.full_name, 'avatar_url', r.avatar_url)
  where u.id = uid;

  -- Shelf shows the owner's name to people it shares with.
  update public.shelf_profiles s set display_name = r.full_name where s.id = uid and s.display_name is distinct from r.full_name;

  return r;
end $$;

revoke all on function public.account_profile_save(text, text, boolean) from public, anon;
grant execute on function public.account_profile_save(text, text, boolean) to authenticated;

-- New accounts get a profile row.
create or replace function public.account_profiles_on_user_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into public.account_profiles (id, email, full_name, avatar_url)
    values (new.id, coalesce(new.email, ''), public.account_name_from_meta(new.raw_user_meta_data, new.email),
            case when public.account_avatar_ok(new.id, new.raw_user_meta_data->>'avatar_url') then new.raw_user_meta_data->>'avatar_url' end)
    on conflict (id) do nothing;
  exception when others then raise warning 'account_profiles insert skipped: %', sqlerrm;
  end;
  return new;
end $$;

-- Before an update of auth.users: user_metadata and the profile stay the same.
--   * An app (or an older cached app version) that still calls auth.updateUser({ data: { full_name / avatar_url } })
--     is taken into the profile: a photo inside the account's own avatars folder (or removing one), or a new
--     full_name with "name" left as it was. Those are things only an app does.
--   * Anything else that rewrites them (a Google sign-in sets full_name, name and avatar_url to Google's) is undone:
--     the profile's name and photo are written back.
create or replace function public.account_profiles_guard_meta()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p public.account_profiles;
  o jsonb := coalesce(old.raw_user_meta_data, '{}'::jsonb);
  n jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nm text; av text; av_set boolean := false;
begin
  begin
    if n is distinct from o then
      select * into p from public.account_profiles where id = new.id;
      if found then
        nm := p.full_name; av := p.avatar_url;
        if (n->>'full_name') is distinct from (o->>'full_name') and (n->>'name') is not distinct from (o->>'name')
           and nullif(btrim(n->>'full_name'), '') is not null then
          nm := left(btrim(n->>'full_name'), 60);
        end if;
        if (n->>'avatar_url') is distinct from (o->>'avatar_url') then
          if public.account_avatar_ok(new.id, n->>'avatar_url') then av := n->>'avatar_url'; av_set := true;
          elsif (n->>'avatar_url') is null and public.account_avatar_ok(new.id, o->>'avatar_url') then av := null; av_set := true;
          end if;
        end if;
        if nm is distinct from p.full_name or (av_set and av is distinct from p.avatar_url) then
          update public.account_profiles set full_name = nm, avatar_url = av, updated_at = now() where id = new.id;
          update public.shelf_profiles set display_name = nm where id = new.id and display_name is distinct from nm;
        end if;
        new.raw_user_meta_data := n || jsonb_build_object('full_name', nm, 'name', nm, 'avatar_url', av);
      end if;
    end if;
  exception when others then raise warning 'account_profiles guard skipped: %', sqlerrm;
  end;
  return new;
end $$;

-- After an update of auth.users: a confirmed email change reaches the profile (and Shelf's copy).
create or replace function public.account_profiles_on_user_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    update public.account_profiles set email = coalesce(new.email, ''), updated_at = now() where id = new.id and email is distinct from coalesce(new.email, '');
    update public.shelf_profiles set email = new.email where id = new.id and email is distinct from new.email;
  exception when others then raise warning 'account_profiles email sync skipped: %', sqlerrm;
  end;
  return new;
end $$;

revoke all on function public.account_profiles_on_user_insert() from public, anon, authenticated;
revoke all on function public.account_profiles_guard_meta() from public, anon, authenticated;
revoke all on function public.account_profiles_on_user_email() from public, anon, authenticated;

drop trigger if exists account_profiles_insert on auth.users;
create trigger account_profiles_insert after insert on auth.users
  for each row execute function public.account_profiles_on_user_insert();

drop trigger if exists account_profiles_guard on auth.users;
create trigger account_profiles_guard before update of raw_user_meta_data on auth.users
  for each row execute function public.account_profiles_guard_meta();

drop trigger if exists account_profiles_email on auth.users;
create trigger account_profiles_email after update of email on auth.users
  for each row execute function public.account_profiles_on_user_email();

-- Existing accounts: name from user_metadata; photo = the newest file in avatars/<id>/ if there is one
-- (a Google sign-in had already replaced the metadata's photo address), else an own-folder metadata address.
insert into public.account_profiles (id, email, full_name, avatar_url)
select u.id, coalesce(u.email, ''), public.account_name_from_meta(u.raw_user_meta_data, u.email),
  coalesce(
    (select 'https://pqnhcxtbaadzchtfufit.supabase.co/storage/v1/object/public/avatars/' || o.name || '?v=' || (extract(epoch from o.updated_at) * 1000)::bigint
       from storage.objects o where o.bucket_id = 'avatars' and o.name = u.id::text || '/avatar.png' limit 1),
    case when public.account_avatar_ok(u.id, u.raw_user_meta_data->>'avatar_url') then u.raw_user_meta_data->>'avatar_url' end)
from auth.users u
on conflict (id) do nothing;

-- Put the profile back into user_metadata for existing accounts (the guard trigger writes the profile's values).
update auth.users u set raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('_profile_sync', true)
where exists (select 1 from public.account_profiles p where p.id = u.id);
update auth.users u set raw_user_meta_data = u.raw_user_meta_data - '_profile_sync' where u.raw_user_meta_data ? '_profile_sync';

-- Realtime: each app listens to its own row.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'account_profiles') then
    alter publication supabase_realtime add table public.account_profiles;
  end if;
end $$;

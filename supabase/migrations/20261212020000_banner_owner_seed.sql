-- Shelf: owner role, announcement banner (Daylight pattern: owner posts, people dismiss, nothing shows when there is no
-- active banner), and the owner's real folder structure (folders only, no files).

-- ---------- Owners (decided by the database, like daylight_owners) ----------
create table if not exists public.shelf_owners (user_id uuid primary key references auth.users (id) on delete cascade);
alter table public.shelf_owners enable row level security;
revoke all on public.shelf_owners from public, anon, authenticated;
insert into public.shelf_owners (user_id)
select id from auth.users where lower(email) = 'joeynatale28@gmail.com' on conflict do nothing;

create or replace function public.shelf_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (auth.jwt() ->> 'client_id') is null
     and exists (select 1 from public.shelf_owners o where o.user_id = auth.uid())
$$;

-- ---------- Banner ----------
create table if not exists public.shelf_banners (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 160),
  link text check (link is null or (char_length(link) <= 500 and link ~* '^https?://[^[:space:]]+$')),
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.shelf_banner_dismissals (
  banner_id uuid not null references public.shelf_banners (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (banner_id, user_id)
);
alter table public.shelf_banners enable row level security;
alter table public.shelf_banner_dismissals enable row level security;
revoke all on public.shelf_banners, public.shelf_banner_dismissals from public, anon, authenticated;

-- The one active banner, unless this person dismissed it.
create or replace function public.shelf_current_banner()
returns table (id uuid, body text, link text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.body, b.link, b.created_at from public.shelf_banners b
  where auth.uid() is not null and (auth.jwt() ->> 'client_id') is null and b.active
    and not exists (select 1 from public.shelf_banner_dismissals d where d.banner_id = b.id and d.user_id = auth.uid())
  order by b.created_at desc limit 1
$$;

create or replace function public.shelf_dismiss_banner(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.shelf_banner_dismissals (banner_id, user_id)
  select p_id, auth.uid() where auth.uid() is not null and (auth.jwt() ->> 'client_id') is null
  on conflict do nothing
$$;

-- Owner: the active banner (even if they dismissed it themselves).
create or replace function public.shelf_admin_banner()
returns table (id uuid, body text, link text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.shelf_is_owner() then raise exception 'Only the owner can manage the banner'; end if;
  return query select b.id, b.body, b.link, b.created_at from public.shelf_banners b where b.active order by b.created_at desc limit 1;
end $$;

-- Owner: post a banner (replaces the current one). Empty text takes the banner down.
create or replace function public.shelf_set_banner(p_body text, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_body text := btrim(coalesce(p_body, '')); v_link text := nullif(btrim(coalesce(p_link, '')), ''); v_id uuid;
begin
  if not public.shelf_is_owner() then raise exception 'Only the owner can manage the banner'; end if;
  if char_length(v_body) > 160 then raise exception 'Keep the banner to one line (160 characters at most)'; end if;
  if v_link is not null and (char_length(v_link) > 500 or v_link !~* '^https?://[^[:space:]]+$') then raise exception 'The link must start with http:// or https://'; end if;
  update public.shelf_banners set active = false where active;
  if v_body = '' then return null; end if;
  insert into public.shelf_banners (body, link, created_by) values (v_body, v_link, auth.uid()) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.shelf_is_owner(), public.shelf_current_banner(), public.shelf_dismiss_banner(uuid), public.shelf_admin_banner(), public.shelf_set_banner(text, text) from public, anon;
grant execute on function public.shelf_is_owner(), public.shelf_current_banner(), public.shelf_dismiss_banner(uuid), public.shelf_admin_banner(), public.shelf_set_banner(text, text) to authenticated;

-- ---------- The owner's folder structure (folders only). Runs as that user so the normal triggers set the owner. ----------
do $$
declare uid uuid; personal uuid; school uuid; swim uuid; wt uuid; mr uuid;
begin
  select id into uid from auth.users where lower(email) = 'joeynatale28@gmail.com';
  if uid is null then raise notice 'Owner account not found; no folders seeded'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);

  select id into personal from public.folders where owner = uid and parent_id is null and name = 'Personal' and trashed_at is null;
  if personal is null then insert into public.folders (name) values ('Personal') returning id into personal; end if;
  select id into school from public.folders where owner = uid and parent_id is null and name = 'School' and trashed_at is null;
  if school is null then insert into public.folders (name) values ('School') returning id into school; end if;
  select id into swim from public.folders where owner = uid and parent_id is null and name = 'Swim' and trashed_at is null;
  if swim is null then insert into public.folders (name) values ('Swim') returning id into swim; end if;

  insert into public.folders (name, parent_id)
  select n, personal from unnest(array['Other']) n
  where not exists (select 1 from public.folders f where f.parent_id = personal and f.name = n);
  insert into public.folders (name, parent_id)
  select n, school from unnest(array['26-27 School Year', '25-26 School Year', 'Computer Science & Repair 1', 'ENGLISH 7 (ADV) Block 2', 'ALGEBRA I (College Prep) 1']) n
  where not exists (select 1 from public.folders f where f.parent_id = school and f.name = n);

  select id into wt from public.folders where parent_id = swim and name = 'Workouts & Technique Training';
  if wt is null then insert into public.folders (name, parent_id) values ('Workouts & Technique Training', swim) returning id into wt; end if;
  select id into mr from public.folders where parent_id = swim and name = 'Meet Results';
  if mr is null then insert into public.folders (name, parent_id) values ('Meet Results', swim) returning id into mr; end if;
  insert into public.folders (name, parent_id)
  select n, wt from unnest(array['Freestyle', 'Breaststroke', 'Backstroke', 'Butterfly']) n
  where not exists (select 1 from public.folders f where f.parent_id = wt and f.name = n);
  insert into public.folders (name, parent_id)
  select n, mr from unnest(array['Hungary Creek Marlins Swim Team', 'Shady Grove YMCA Swim Team']) n
  where not exists (select 1 from public.folders f where f.parent_id = mr and f.name = n);
end $$;

notify pgrst, 'reload schema';

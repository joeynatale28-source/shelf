-- Shelf on Supabase "main" (shared with Daylight). Phase 1: schema only, no rows.
-- Built from Shelf's live schema on the old project (kludemjewcxntajkyvly, 22 migrations), with every Shelf table,
-- function and bucket given a shelf_ / shelf- name so nothing collides with Daylight (which owns user_settings,
-- mcp_grants and the avatars bucket here). Function bodies are byte-identical to the live ones except for those names.
-- Differences from the old project, on purpose:
--   * no trigger on auth.users (that is Daylight's auth): Shelf rows for an account come from the import, not sign-up;
--   * Shelf is scoped to its members (accounts with a shelf_profiles row): restrictive policy on every Shelf table;
--   * OAuth-token rules on storage.objects only apply to Shelf's buckets, so Daylight's storage is unaffected;
--   * authenticated gets no TRUNCATE (it bypasses RLS); service_role gets full access (import + Edge Functions).
set check_function_bodies = off;
create extension if not exists vector with schema extensions;

-- ============ Tables ============
create table public.shelf_profiles (
  id uuid not null primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default ''::text,
  created_at timestamptz not null default now(),
  avatar_path text,
  avatar_updated_at timestamptz
);
create unique index shelf_profiles_email_lower on public.shelf_profiles using btree (lower(email));

create table public.shelf_storage_usage (
  user_id uuid not null primary key references public.shelf_profiles(id) on delete cascade,
  bytes bigint not null default 0,
  quota bigint not null default '16106127360'::bigint,
  updated_at timestamptz not null default now()
);

create table public.shelf_folders (
  id uuid not null default gen_random_uuid() primary key,
  owner uuid not null references public.shelf_profiles(id) on delete cascade,
  parent_id uuid references public.shelf_folders(id) on delete cascade,
  name text not null,
  color text,
  starred boolean not null default false,
  trashed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shelf_folders_check check ((parent_id is distinct from id)),
  constraint shelf_folders_color_check check (((color is null) or (color ~ '^#[0-9A-Fa-f]{6}$'::text))),
  constraint shelf_folders_name_check check (((char_length(name) >= 1) and (char_length(name) <= 255)))
);
create index shelf_folders_owner on public.shelf_folders using btree (owner);
create index shelf_folders_parent on public.shelf_folders using btree (parent_id);

create table public.shelf_files (
  id uuid not null default gen_random_uuid() primary key,
  owner uuid not null references public.shelf_profiles(id) on delete cascade,
  folder_id uuid references public.shelf_folders(id) on delete cascade,
  name text not null,
  size bigint not null default 0,
  mime text not null default ''::text,
  storage_path text not null unique,
  width integer,
  height integer,
  ready boolean not null default false,
  starred boolean not null default false,
  trashed_at timestamptz,
  uploaded_by uuid references public.shelf_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  library text not null default 'drive'::text,
  constraint shelf_files_library_check check ((library = any (array['drive'::text, 'photos'::text]))),
  constraint shelf_files_name_check check (((char_length(name) >= 1) and (char_length(name) <= 255))),
  constraint shelf_files_photos_no_folder check (((library = 'drive'::text) or (folder_id is null))),
  constraint shelf_files_size_check check ((size >= 0))
);
create index shelf_files_owner on public.shelf_files using btree (owner);
create index shelf_files_owner_library on public.shelf_files using btree (owner, library);
create index shelf_files_folder on public.shelf_files using btree (folder_id);

create table public.shelf_albums (
  id uuid not null default gen_random_uuid() primary key,
  owner uuid not null default auth.uid() references public.shelf_profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  starred boolean not null default false,
  constraint shelf_albums_name_check check (((char_length(name) >= 1) and (char_length(name) <= 120)))
);
create index shelf_albums_owner on public.shelf_albums using btree (owner);

create table public.shelf_album_photos (
  album_id uuid not null references public.shelf_albums(id) on delete cascade,
  file_id uuid not null references public.shelf_files(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (album_id, file_id)
);

create table public.shelf_shares (
  id uuid not null default gen_random_uuid() primary key,
  owner uuid not null references public.shelf_profiles(id) on delete cascade,
  file_id uuid references public.shelf_files(id) on delete cascade,
  folder_id uuid references public.shelf_folders(id) on delete cascade,
  kind text not null,
  grantee_email text,
  grantee_id uuid references public.shelf_profiles(id) on delete cascade,
  permission text not null default 'view'::text,
  token text unique,
  created_at timestamptz not null default now(),
  album_id uuid references public.shelf_albums(id) on delete cascade,
  constraint shelf_shares_album_person_only check (((album_id is null) or (kind = 'person'::text))),
  constraint shelf_shares_check1 check (((kind <> 'person'::text) or (grantee_email is not null))),
  constraint shelf_shares_check2 check (((kind <> 'link'::text) or (token is not null))),
  constraint shelf_shares_kind_check check ((kind = any (array['person'::text, 'link'::text]))),
  constraint shelf_shares_one_target check ((num_nonnulls(file_id, folder_id, album_id) = 1)),
  constraint shelf_shares_permission_check check ((permission = any (array['view'::text, 'edit'::text])))
);
create index shelf_shares_album on public.shelf_shares using btree (album_id);
create index shelf_shares_grantee_id on public.shelf_shares using btree (grantee_id);
create index shelf_shares_file on public.shelf_shares using btree (file_id);
create index shelf_shares_grantee_email on public.shelf_shares using btree (lower(grantee_email));
create unique index shelf_shares_one_link on public.shelf_shares using btree (coalesce(file_id, folder_id)) where (kind = 'link'::text);
create unique index shelf_shares_one_person on public.shelf_shares using btree (coalesce(file_id, folder_id, album_id), lower(grantee_email)) where (kind = 'person'::text);
create index shelf_shares_folder on public.shelf_shares using btree (folder_id);

create table public.shelf_share_link_members (
  share_id uuid not null references public.shelf_shares(id) on delete cascade,
  user_id uuid not null references public.shelf_profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (share_id, user_id)
);
create index shelf_share_link_members_user on public.shelf_share_link_members using btree (user_id);

create table public.shelf_file_thumbs (
  file_id uuid not null primary key references public.shelf_files(id) on delete cascade,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  width integer,
  height integer,
  duration real,
  made_at timestamptz not null default now()
);

create table public.shelf_search_index (
  file_id uuid not null primary key references public.shelf_files(id) on delete cascade,
  owner uuid not null references public.shelf_profiles(id) on delete cascade,
  version smallint not null default 1,
  labels text not null default ''::text,
  colors text not null default ''::text,
  content text not null default ''::text,
  embedding extensions.vector(512),
  indexed_at timestamptz not null default now(),
  fts tsvector generated always as ((setweight(to_tsvector('english'::regconfig, ((labels || ' '::text) || colors)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, "left"(content, 200000)), 'C'::"char"))) stored,
  constraint shelf_search_index_colors_check check ((char_length(colors) <= 400)),
  constraint shelf_search_index_content_check check ((char_length(content) <= 200000)),
  constraint shelf_search_index_labels_check check ((char_length(labels) <= 4000))
);
create index shelf_search_index_fts on public.shelf_search_index using gin (fts);
create index shelf_search_index_owner on public.shelf_search_index using btree (owner);
create index shelf_search_index_embedding on public.shelf_search_index using hnsw (embedding extensions.vector_cosine_ops);

create table public.shelf_mcp_grants (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  client_name text,
  can_read boolean not null default true,
  can_write boolean not null default false,
  can_delete boolean not null default false,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz,
  primary key (user_id, client_id),
  constraint shelf_mcp_grants_permission_hierarchy check ((((not can_delete) or can_write) and ((not can_write) or can_read)))
);

create table public.shelf_mcp_audit (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text,
  client_name text,
  tool text not null,
  target text,
  result text,
  created_at timestamptz not null default now(),
  item_id uuid,
  path text,
  old_name text
);
create index shelf_mcp_audit_user_idx on public.shelf_mcp_audit using btree (user_id, created_at desc);

create table public.shelf_public_links (
  id uuid not null default gen_random_uuid() primary key,
  owner uuid not null references public.shelf_profiles(id) on delete cascade,
  file_id uuid references public.shelf_files(id) on delete cascade,
  folder_id uuid references public.shelf_folders(id) on delete cascade,
  album_id uuid references public.shelf_albums(id) on delete cascade,
  token text not null unique,
  allow_download boolean not null default true,
  expires_at timestamptz,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null default 'view'::text,
  allow_copy boolean not null default true,
  allow_print boolean not null default true,
  upload_window_start timestamptz,
  upload_window_count integer not null default 0,
  constraint shelf_public_links_check check ((num_nonnulls(file_id, folder_id, album_id) = 1)),
  constraint shelf_public_links_kind_check check ((kind = 'view'::text)),
  constraint shelf_public_links_token_len check ((token ~ '^[A-Za-z0-9_-]{10,64}$'::text))
);
create unique index shelf_public_links_one_per_item_kind on public.shelf_public_links using btree (coalesce(file_id, folder_id, album_id), kind);
create index shelf_public_links_owner on public.shelf_public_links using btree (owner);

create table public.shelf_user_settings (
  user_id uuid not null primary key references public.shelf_profiles(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint shelf_user_settings_is_object check ((jsonb_typeof(settings) = 'object'::text)),
  constraint shelf_user_settings_size check ((pg_column_size(settings) < 65536))
);

create table public.shelf_owners (
  user_id uuid not null primary key references auth.users(id) on delete cascade
);

create table public.shelf_banners (
  id uuid not null default gen_random_uuid() primary key,
  body text not null,
  link text,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint shelf_banners_body_check check (((char_length(body) >= 1) and (char_length(body) <= 160))),
  constraint shelf_banners_link_check check (((link is null) or ((char_length(link) <= 500) and (link ~* '^https?://[^[:space:]]+$'::text))))
);

create table public.shelf_banner_dismissals (
  banner_id uuid not null references public.shelf_banners(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (banner_id, user_id)
);


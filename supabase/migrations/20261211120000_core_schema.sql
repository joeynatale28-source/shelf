-- Shelf core schema: profiles, folders, files, shares, link members, storage usage, albums.
-- Every table has Row Level Security (policies live in the next migration).

create extension if not exists pgcrypto with schema extensions;

-- ---------- Profiles (one per auth user) ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);
create unique index profiles_email_lower on public.profiles (lower(email));

-- ---------- Folders ----------
create table public.folders (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  parent_id uuid references public.folders (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  starred boolean not null default false,
  trashed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create index folders_owner on public.folders (owner);
create index folders_parent on public.folders (parent_id);

-- ---------- Files ----------
create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  size bigint not null default 0 check (size >= 0),
  mime text not null default '',
  storage_path text not null unique,
  width int,
  height int,
  ready boolean not null default false,
  starred boolean not null default false,
  trashed_at timestamptz,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index files_owner on public.files (owner);
create index files_folder on public.files (folder_id);

-- ---------- Shares: a person (by email) or a link, on a file or a folder ----------
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  file_id uuid references public.files (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  kind text not null check (kind in ('person', 'link')),
  grantee_email text,
  grantee_id uuid references public.profiles (id) on delete cascade,
  permission text not null default 'view' check (permission in ('view', 'edit')),
  token text unique,
  created_at timestamptz not null default now(),
  check ((file_id is null) <> (folder_id is null)),
  check (kind <> 'person' or grantee_email is not null),
  check (kind <> 'link' or token is not null)
);
create index shares_file on public.shares (file_id);
create index shares_folder on public.shares (folder_id);
create index shares_grantee_email on public.shares (lower(grantee_email));
create index shares_grantee_id on public.shares (grantee_id);
create unique index shares_one_person on public.shares (coalesce(file_id, folder_id), lower(grantee_email)) where kind = 'person';
create unique index shares_one_link on public.shares (coalesce(file_id, folder_id)) where kind = 'link';

-- People who opened a share link. Deleting the link share deletes these rows, so revoking is immediate.
create table public.share_link_members (
  share_id uuid not null references public.shares (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (share_id, user_id)
);
create index share_link_members_user on public.share_link_members (user_id);

-- ---------- Storage usage (bytes per user, kept by triggers) ----------
create table public.storage_usage (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  bytes bigint not null default 0,
  quota bigint not null default 16106127360, -- 15 GB
  updated_at timestamptz not null default now()
);

-- ---------- Albums (Photos) ----------
create table public.albums (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);
create index albums_owner on public.albums (owner);
create table public.album_photos (
  album_id uuid not null references public.albums (id) on delete cascade,
  file_id uuid not null references public.files (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (album_id, file_id)
);

alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.files enable row level security;
alter table public.shares enable row level security;
alter table public.share_link_members enable row level security;
alter table public.storage_usage enable row level security;
alter table public.albums enable row level security;
alter table public.album_photos enable row level security;

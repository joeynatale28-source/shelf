-- Photo details on main (Joey approved 2026-12-21): when a photo or video was taken, what the file says about itself
-- (camera, exposure, place, size, picture fingerprint) and a SHA-256 for exact-duplicate checks.
-- Read from the file in the owner's browser (media-meta.js) and saved on the thumbnail row, which only the owner can write
-- (existing file_thumbs_* policies). Additive only: nothing is changed or removed.
alter table public.shelf_file_thumbs
  add column if not exists taken_at timestamptz,
  add column if not exists meta jsonb,
  add column if not exists sha256 text;
alter table public.shelf_file_thumbs
  add constraint shelf_file_thumbs_meta_object check (meta is null or (jsonb_typeof(meta) = 'object' and pg_column_size(meta) < 4096)),
  add constraint shelf_file_thumbs_sha256_hex check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$');

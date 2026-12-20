# Shelf on Supabase "main"

Shelf now lives on the Supabase project **main** (ref `pqnhcxtbaadzchtfufit`), shared with Daylight so both apps use one login.
These three files are the Phase 1 migrations exactly as applied there on 2026-12-20 (`supabase_migrations` versions in the file names).

- Every Shelf table and function is named `shelf_*`; the buckets are `shelf-files`, `shelf-thumbs`, `shelf-avatars` (all private). Daylight owns the unprefixed names (`user_settings`, `mcp_grants`, `avatars`, …): never touch them.
- Function bodies match the old project's live bodies, with only the names changed.
- No trigger on `auth.users`. An account has a Shelf when it has a `shelf_profiles` row; restrictive `*_members_only` policies and `shelf_is_member()` enforce that on every table and bucket.

`supabase/migrations/` is the history of the old project (`kludemjewcxntajkyvly`), kept as the rollback record.

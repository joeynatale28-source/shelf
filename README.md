# Shelf

A Drive and Photos web app for Joey Natale, in the same design language as Daylight and Letter (dark, Inter, sidebar, settings in a centered dialog).

Live: https://joeynatale28-source.github.io/shelf/

## Backend

Shelf runs on the Supabase project "main" (`pqnhcxtbaadzchtfufit`), shared with Daylight so both apps use one login (email or Google). Every Shelf table and function is named `shelf_*` and every bucket `shelf-*`; Daylight's tables are never touched. See `supabase/main/README.md`. The old project (`kludemjewcxntajkyvly`) is kept frozen as the rollback.

- **Auth**: sign in only, with email and password, plus password reset. There is no sign-up in the app: accounts are created in the Supabase dashboard (Authentication → Users → Add user, with "Auto Confirm User" ticked). The `on_auth_user_created` trigger gives every new user a profile and a storage-usage row. Sessions persist on the device until you sign out. "Continue with Google" is on the sign-in screen but not connected yet.
- **Database**: `profiles`, `folders`, `files`, `shares`, `share_link_members`, `storage_usage`, `albums`, `album_photos`. Row Level Security is on for every table. You can read a file or folder only if you own it, it (or a folder above it) is shared with your email, or you opened a share link for it that still exists.
- **Storage**: private buckets `shelf-files`, `shelf-thumbs`, `shelf-avatars`. Objects live at `<owner id>/<file id>`. Storage policies follow the `shelf_files` table, so a revoked share stops working on the next request.
- **Quota**: 15 GB per user, enforced in the database. Usage is the real stored size of every file you own (Trash included).
- **Browser key**: only the publishable key is in `app.js`. No service-role key or other secret is in this repo.

All SQL is in `supabase/migrations/`, in order. Apply it with the Supabase CLI (`supabase db push`) or the SQL editor.

### One-time project settings (Supabase dashboard)

- Auth → URL Configuration: Site URL `https://joeynatale28-source.github.io/shelf/`, and add the same URL under Redirect URLs. Confirmation and reset emails link there.
- Auth → Providers → Email: keep "Confirm email" on (sharing by email relies on it), and turn off "Allow new users to sign up" so nobody can create an account through the API.

## Run it locally

No build step. Serve the folder and open it:

```sh
python3 -m http.server   # or: npx serve .
```

To sign in from localhost, add `http://localhost:8000` (or your port) to the Redirect URLs too.

## Files

- `index.html`: app shell
- `styles.css`: Letter-dark tokens and every component style
- `app.js`: rendering, interactions and all Supabase calls (vanilla JS)
- `data.js`: default device settings, plus the sample Domains and Connections previews
- `vendor/supabase-2.120.0.js`: supabase-js, vendored (UMD build)
- `supabase/main/migrations/`: Shelf's schema on "main" (tables, functions, RLS, buckets)
- `supabase/migrations/`: history of the old project (rollback record)

## What works

- **My Drive**: breadcrumbs, grid and list views, sort by name, date or size. Create, rename, color, move (drag or "Move to…"), star, trash, restore and delete forever. Deleting forever removes the stored file.
- **Upload**: files or whole folders, from the buttons or by drag and drop, with real per-file progress. Folder uploads keep their structure.
- **Download**: any file, or a whole folder as a .zip built in the browser from the files you can open.
- **Preview**: images, PDFs, text, audio and video.
- **Photos**: every image you own, grouped by date. Favorites, albums, multi-select.
- **Sharing**: add people by email as Viewer or Editor, change or remove access, and turn a link on or off ("Anyone with the link" means anyone signed in to Shelf who has it). Removing access works at once. Shared with me shows the real owner and your permission. No invite email is sent yet.
- **Settings**: profile name (saved to your account), storage breakdown, sharing defaults. Domains and Connections (MCP) are still previews saved on this device.

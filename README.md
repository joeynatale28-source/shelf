# Shelf

A Drive and Photos web app for Joey Natale, in the same design language as Daylight and Letter (dark, Inter, sidebar, settings in a centered dialog).

**UI only.** There is no backend, no real storage, no sign-in and no real sharing. Every file, photo, person and connection is sample data (`data.js`). Photos are seeded images from picsum.photos. Files you upload stay in the browser tab and never leave your device.

Live: https://joeynatale28-source.github.io/shelf/

## Run it

No build step. Serve the folder and open it:

```sh
python3 -m http.server   # or: npx serve .
```

## Files

- `index.html`: app shell (sidebar, content column, layers)
- `styles.css`: Letter-dark tokens and every component style
- `app.js`: rendering and interactions (vanilla JS, no dependencies)
- `data.js`: sample Drive, photos, albums, shared items, settings, domains and connections

## What works

- **My Drive**: folder tree in the sidebar, breadcrumbs, grid and list views, sort by name, date or size. Create, rename, color, move (drag onto a folder, breadcrumb or sidebar, or "Move to…"), star and delete folders and files. Nesting works.
- **Preview**: images, PDFs, text, and uploaded audio/video open in an in-app viewer with previous/next, info, star, share, download and delete.
- **Upload**: Upload button (files or a folder) or drag and drop anywhere. Upload panel with per-file progress, then done. Folder uploads keep their structure. Uploads go to the current folder.
- **Photos**: timeline grouped by Today, This week, This month and then by month. Favorites, albums (create, add photos, rename, delete), multi-select, full-screen lightbox. Images uploaded to Drive show up here.
- **Sharing**: share dialog for any file or folder: add people by email with Viewer/Editor, change or remove access, general link access, copy link. Shared with me lists sample items. No invites are sent.
- **Settings** (900×680 dialog): General, Storage, Sharing, Domains (custom domain setup steps, simulated verification), Connections (MCP: Muse sample, Read/Write grants, revoke, add connection with setup key, activity log), Appearance, About & data. Settings save to localStorage.

## Where the real features plug in later

- Storage and uploads: `startUploads()` / `finishUpload()` in `app.js`
- Sharing: `shareDialog()` and `shareUrl()`
- Domains and connections: `setDomains()`, `setConnections()`, `addConnection()`

/* Shelf — default settings for this device (layout, sharing defaults, theme).
   Your files, folders, photos, albums, shares and MCP connections come from the server, not from this file. */
window.SHELF_SETTINGS = () => ({
  startPage: 'drive',
  defaultLayout: 'grid',
  confirmForever: true,
  showExtensions: true,
  defaultPerm: 'view',
  defaultLink: 'restricted',
  thumbSize: 'comfortable',
  reduceMotion: false,
  theme: 'dark', // 'system', 'light' or 'dark' (shared with Daylight)
  accent: '#4C8DFF', // #4C8DFF = the default blue (drawn in Daylight's blues)
  lookAt: 0, // when the theme/accent was last picked (ms), to tell which of Shelf's and Daylight's is newer
  trashDays: 0, // empty Trash automatically after this many days (0 = off)
});

/* Internal tools (the announcement editor) stay hidden from personal Settings unless this is true. The code is kept. */
window.SHELF_ADMIN = false;

/* The address public share links start with: <this>/s/<code>. Empty = the address Shelf is open at.
   When the custom domain is live, set it here (e.g. 'https://shelf.example.com'). Links only store the code,
   so links already sent keep working on any address that serves Shelf. */
window.SHELF_LINK_DOMAIN = '';

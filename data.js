/* Shelf — default settings for this device (layout, sharing defaults, and the sample Domains and Connections previews).
   Your files, folders, photos, albums and shares come from the server, not from this file. */
window.SHELF_SETTINGS = () => ({
  startPage: 'drive',
  defaultLayout: 'grid',
  confirmForever: true,
  showExtensions: true,
  defaultPerm: 'view',
  defaultLink: 'restricted',
  thumbSize: 'comfortable',
  reduceMotion: false,
  theme: 'dark',
  domains: [
    { domain: 'files.joeynatale28.com', status: 'pending', token: 'shelf-verify-7f3k2q9d', added: Date.now() - 2 * 864e5, primary: false },
  ],
  connections: [
    { id: 'c-muse', name: 'Muse', kind: 'Assistant', grants: { read: true, write: false }, added: Date.now() - 12 * 864e5, lastUsed: Date.now() - 2 * 3600e3, status: 'active' },
  ],
  log: [
    { t: Date.now() - 2 * 3600e3, who: 'Muse', text: 'Listed files in School' },
    { t: Date.now() - 2 * 3600e3 - 60e3, who: 'Muse', text: 'Read “Course notes.txt”' },
    { t: Date.now() - 26 * 3600e3, who: 'Muse', text: 'Searched for “lab report”' },
    { t: Date.now() - 3 * 864e5, who: 'You', text: 'Turned off Write for Muse' },
    { t: Date.now() - 12 * 864e5, who: 'You', text: 'Connected Muse with Read and Write' },
  ],
});

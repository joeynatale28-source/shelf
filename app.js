/* Shelf — app shell, Drive, Photos, sharing, uploads and settings.
   UI only: everything is sample data held in this browser tab (sessionStorage);
   settings are saved on this device (localStorage). Nothing leaves the device. */
(() => {
'use strict';

// ---------- Utilities ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p = 'u') => p + Math.random().toString(36).slice(2, 9);
const SESSION = uid('s');
const KB = 1024, MB = KB * 1024, GB = MB * 1024;
const QUOTA = 15 * GB;

const P = {
  drive: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/>',
  photos: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  shared: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 4.8a3.2 3.2 0 0 1 0 6.4M20.5 19a5.5 5.5 0 0 0-3.2-5"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/>',
  upload: '<path d="M12 16V4m0 0-5 5m5-5 5 5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  download: '<path d="M12 4v12m0 0-5-5m5 5 5-5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  folderPlus: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/><path d="M12 10.5v5M9.5 13h5"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>', chevD: '<path d="m6 9 6 6 6-6"/>', chevU: '<path d="m6 15 6-6 6 6"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  pencil: '<path d="M14.5 5.5l4 4M4 20l1-4.5L16 4.5a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19z"/>',
  move: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/><path d="M10 13h5m0 0-2-2m2 2-2 2"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.7 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  album: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11a3 3 0 0 1 3 3v11"/><path d="m3 16 4-4 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5z"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  text: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 16.5h7M8.5 13h4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  audio: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  video: '<rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="m16 10 5-3v10l-5-3"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 12h7M8.5 15h7M8.5 18h4"/>',
  sheet: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 12h8v6H8zM12 12v6M8 15h8"/>',
  zip: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M10 5h1M10 8h1M10 11h1M10 14h1v3h-1z"/>',
  signout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.4 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  check2: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
};
const ic = (name, cls = '') => `<svg class="svg ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.file}</svg>`;
const folderIc = (color, cls = 'fi') => `<svg class="svg ${cls}" viewBox="0 0 24 24" aria-hidden="true" style="color:${color || 'var(--ink2)'}"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z" fill="currentColor" fill-opacity=".22"/></svg>`;
const COLORS = [null, '#4C8DFF', '#4DBDB3', '#7CB86A', '#E0AE57', '#E5534B', '#E57FA6', '#A58BEF'];
const COLOR_NAMES = ['No color', 'Blue', 'Teal', 'Green', 'Amber', 'Red', 'Pink', 'Purple'];

function fmtSize(b) {
  if (b == null) return '—';
  if (b < KB) return b + ' B';
  if (b < MB) return Math.round(b / KB) + ' KB';
  if (b < GB) return (b / MB).toFixed(b < 10 * MB ? 1 : 0) + ' MB';
  return (b / GB).toFixed(1) + ' GB';
}
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function fmtDate(t) {
  const d = new Date(t), now = new Date();
  if (sameDay(d, now)) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}
const fmtLong = (t) => new Date(t).toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
function fmtAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) { const h = Math.round(s / 3600); return h + (h === 1 ? ' hour ago' : ' hours ago'); }
  const d = Math.round(s / 86400); return d === 1 ? 'yesterday' : d + ' days ago';
}
function dateGroup(t) {
  const d = Date.now() - t;
  if (sameDay(t, Date.now())) return 'Today';
  if (d < 7 * 864e5) return 'This week';
  if (d < 30 * 864e5) return 'This month';
  return new Date(t).toLocaleDateString([], { month: 'long', year: 'numeric' });
}
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// ---------- State ----------
const DRIVE_KEY = 'shelf.drive.v2', SET_KEY = 'shelf.settings.v1';
let S, CFG;
function loadDrive() {
  try { const raw = sessionStorage.getItem(DRIVE_KEY); if (raw) return JSON.parse(raw); } catch (e) {}
  return window.SHELF_SAMPLE();
}
function loadSettings() {
  const def = window.SHELF_SETTINGS();
  try { const raw = localStorage.getItem(SET_KEY); if (raw) return Object.assign(def, JSON.parse(raw)); } catch (e) {}
  return def;
}
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { sessionStorage.setItem(DRIVE_KEY, JSON.stringify(S)); } catch (e) {} }, 150); }
function saveCfg() { try { localStorage.setItem(SET_KEY, JSON.stringify(CFG)); } catch (e) {} }
S = loadDrive(); CFG = loadSettings();

const UI = {
  route: { view: 'drive', id: 'root' }, q: '', layout: CFG.defaultLayout || 'grid',
  sorts: { drive: { key: 'name', dir: 1 }, shared: { key: 'date', dir: -1 }, starred: { key: 'name', dir: 1 }, recent: { key: 'date', dir: -1 }, trash: { key: 'date', dir: -1 }, search: { key: 'name', dir: 1 } },
  expanded: new Set(['root', 'f-school']), sel: new Set(),
  uploads: [], upMin: false, dragId: null,
};

// One sort control per section; the Sort button and list headers share it
Object.defineProperty(UI, 'sort', { get() { const k = UI.q ? 'search' : UI.route.view; return UI.sorts[k] || (UI.sorts[k] = { key: 'name', dir: 1 }); } });

// ---------- Model ----------
const it = (id) => S.items[id];
const all = () => Object.values(S.items);
const kids = (id) => all().filter((x) => x.parent === id);
const mine = (x) => x.owner === 'me';
function isGone(x) { let c = x; let guard = 0; while (c && guard++ < 64) { if (c.trashed) return true; c = S.items[c.parent]; } return false; }
const live = (x) => x && !isGone(x) && !x.removed;
function chain(id) { const out = []; let c = it(id); let g = 0; while (c && g++ < 64) { out.unshift(c); c = it(c.parent); } return out; }
function isInside(id, ancestorId) { let c = it(id); let g = 0; while (c && g++ < 64) { if (c.id === ancestorId) return true; c = it(c.parent); } return false; }
const personName = (email) => (S.people.find((p) => p.email === email) || {}).name || email;
const ownerLabel = (x) => mine(x) ? 'me' : personName(x.owner);
const photoSrc = (x, w, h) => x.src || (x.seed ? `https://picsum.photos/seed/${x.seed}/${w}/${h}` : '');
const isLostUpload = (x) => x.uploaded && x.session !== SESSION;
function displayName(x) {
  if (x.type === 'folder' || CFG.showExtensions) return x.name;
  const i = x.name.lastIndexOf('.'); return i > 0 ? x.name.slice(0, i) : x.name;
}
function folderSize(id) { return kids(id).filter((x) => !x.trashed).reduce((a, x) => a + (x.type === 'folder' ? folderSize(x.id) : x.size || 0), 0); }
const photos = () => all().filter((x) => x.type === 'file' && x.kind === 'image' && x.inPhotos !== false && mine(x) && live(x)).sort((a, b) => b.modified - a.modified);
const used = () => all().filter((x) => mine(x) && x.type === 'file').reduce((a, x) => a + (x.size || 0), 0);
function canEdit(x) { if (mine(x)) return true; let c = x, g = 0; while (c && g++ < 64) { if (c.myPerm) return c.myPerm === 'edit'; c = it(c.parent); } return false; }

function touch(x) { x.modified = Date.now(); }
function newItem(o) {
  const id = uid('i');
  S.items[id] = Object.assign({ id, owner: 'me', starred: false, trashed: false, shares: [], link: CFG.defaultLink, linkPerm: CFG.defaultPerm, color: null, modified: Date.now() }, o, { id });
  return S.items[id];
}

// ---------- Routing ----------
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = parts;
  if (!a) return CFG.startPage === 'photos' ? { view: 'photos', tab: 'library' } : { view: 'drive', id: 'root' };
  if (a === 'drive') return { view: 'drive', id: b && it(b) ? b : 'root' };
  if (a === 'photos') {
    if (b === 'album' && S.albums.some((x) => x.id === c)) return { view: 'photos', tab: 'album', album: c };
    return { view: 'photos', tab: ['favorites', 'albums'].includes(b) ? b : 'library' };
  }
  if (a === 's' && b) return { view: 'link', id: b };
  if (['shared', 'starred', 'recent', 'trash'].includes(a)) return { view: a };
  return { view: 'drive', id: 'root' };
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function route() {
  let r = parseHash();
  if (r.view === 'link') {
    const x = it(r.id);
    if (x && live(x)) {
      if (x.type === 'folder') { history.replaceState(null, '', '#/drive/' + x.id); r = { view: 'drive', id: x.id }; }
      else { const p = x.parent || 'root'; history.replaceState(null, '', x.sharedWithMe && !x.parent ? '#/shared' : '#/drive/' + p); r = parseHash(); setTimeout(() => openViewer([x.id], 0), 60); }
    } else { history.replaceState(null, '', '#/drive'); r = { view: 'drive', id: 'root' }; setTimeout(() => toast('That shared link points to an item that is not in this preview'), 60); }
  }
  if (r.view === 'drive' && r.id !== 'root' && (!it(r.id) || it(r.id).type !== 'folder' || !live(it(r.id)))) r = { view: 'drive', id: 'root' };
  if (r.view === 'drive' && r.id !== 'root') chain(r.id).forEach((x) => UI.expanded.add(x.parent || 'root'));
  UI.route = r; UI.sel.clear();
  if (UI.q) { UI.q = ''; const s = $('#q'); if (s) s.value = ''; }
  document.body.classList.remove('side-open');
  render(); $('#content').scrollTop = 0;
}
function uploadTarget() {
  const r = UI.route;
  if (r.view === 'drive' && !UI.q) { const f = it(r.id); if (r.id === 'root' || (f && canEdit(f))) return r.id; }
  if (r.view === 'photos' && it('f-photos') && live(it('f-photos'))) return 'f-photos';
  return 'root';
}
const folderLabel = (id) => id === 'root' ? 'My Drive' : (it(id) ? it(id).name : 'My Drive');

// ---------- Render: sidebar ----------
// Sidebar: Google Drive-style buttons. No folder tree: folders open from the grid and breadcrumbs.
function renderSide() {
  const r = UI.route, q = UI.q;
  const trashCount = all().filter((x) => x.trashed && mine(x) && !(it(x.parent) && isGone(it(x.parent)))).length;
  const nav = (key, label, icon, hash, extra = '') => { const sel = !q && r.view === key; return `<button class="nav ${sel ? 'sel' : ''}" data-go="${hash}" ${sel ? 'aria-current="page"' : ''} ${extra}>${ic(icon)}<span class="lbl">${label}</span>${key === 'trash' && trashCount ? `<span class="count">${trashCount}</span>` : ''}</button>`; };
  const u = used();
  $('#side').innerHTML = `
    <div class="brand"><span class="brand-mark">${'<svg class="svg" viewBox="0 0 24 24"><path d="M5 8h14M5 12h14M5 16h9"/></svg>'}</span><b>Shelf</b></div>
    <div class="new-wrap"><button class="new-btn" data-act="new-menu" aria-haspopup="menu">${ic('plus')}<span>New</span></button></div>
    <nav class="side-scroll" aria-label="Sections">
      ${nav('drive', 'My Drive', 'drive', '#/drive', 'data-drop="root"')}
      ${nav('photos', 'Photos', 'photos', '#/photos')}
      ${nav('shared', 'Shared with me', 'shared', '#/shared')}
      ${nav('starred', 'Starred', 'star', '#/starred')}
      ${nav('recent', 'Recent', 'recent', '#/recent')}
      ${nav('trash', 'Trash', 'trash', '#/trash', 'data-drop="trash"')}
    </nav>
    <div class="storage">
      <button class="storage-main" data-act="settings" data-sec="storage" aria-label="Storage: ${fmtSize(u)} of 15 GB used">
        <div class="row1">${ic('disk', 'sm')}<span>Storage</span></div>
        <div class="meter"><i style="width:${Math.max(1.5, u / QUOTA * 100).toFixed(1)}%"></i></div>
        <small>${fmtSize(u)} of 15 GB used</small>
      </button>
      <button class="more-storage" data-act="more-storage">Get more storage</button>
    </div>
    <div class="me">
      <button class="me-btn" data-act="profile" aria-haspopup="menu" aria-label="Profile menu for ${esc(CFG.name)}"><span class="av s32">${esc((CFG.name.trim()[0] || '?').toUpperCase())}</span><span class="who"><b>${esc(CFG.name)}</b><span>${esc(S.me.email)}</span></span></button>
      <button class="icon-btn sm tip" data-act="settings" data-sec="general" aria-label="Settings" title="Settings" data-tip="Settings">${ic('gear')}</button>
    </div>`;
}

// ---------- Render: toolbar ----------
function buildToolbar() {
  $('#toolbar').innerHTML = `
    <button class="icon-btn menu-btn" data-act="side" aria-label="Open navigation">${ic('menu')}</button>
    <label class="search">${ic('search', 'sm')}<input id="q" type="search" placeholder="Search in Shelf" autocomplete="off" aria-label="Search"><kbd>/</kbd></label>
    <span class="spacer"></span>
    <div class="seg icons" id="layout-seg" role="group" aria-label="Layout">
      <button data-act="layout" data-v="grid" aria-label="Grid view" title="Grid view">${ic('grid', 'sm')}</button>
      <button data-act="layout" data-v="list" aria-label="List view" title="List view">${ic('list', 'sm')}</button>
    </div>
    <button class="btn" id="tb-new" data-act="new-folder" title="New folder">${ic('folderPlus')}<span class="lbl-txt">New folder</span></button>
    <button class="btn primary" id="tb-up" data-act="upload" title="Upload">${ic('upload')}<span class="lbl-txt">Upload</span></button>
    <button class="btn primary" id="tb-upp" data-act="upload-photos" title="Upload photos">${ic('upload')}<span class="lbl-txt">Upload photos</span></button>`;
  const q = $('#q');
  q.addEventListener('input', () => { UI.q = q.value.trim(); renderSide(); renderContent(); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { q.value = ''; UI.q = ''; q.blur(); render(); } });
}
function updateToolbar() {
  const v = UI.route.view;
  const hideLayout = !UI.q && (v === 'photos' || v === 'trash');
  $('#layout-seg').hidden = hideLayout;
  const photosV = !UI.q && v === 'photos', trashV = !UI.q && v === 'trash';
  $('#tb-new').hidden = photosV || trashV; $('#tb-up').hidden = photosV || trashV; $('#tb-upp').hidden = !photosV;
  $$('#layout-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === UI.layout));
}

// ---------- Render: content ----------
function render() { renderSide(); updateToolbar(); renderContent(); }
function renderContent() {
  const c = $('#content'); const r = UI.route; imgN = 0;
  updateToolbar();
  if (UI.q) return c.innerHTML = searchView();
  if (r.view === 'drive') c.innerHTML = driveView(r.id);
  else if (r.view === 'photos') c.innerHTML = photosView(r);
  else if (r.view === 'shared') c.innerHTML = sharedView();
  else if (r.view === 'starred') c.innerHTML = listPage('Starred', all().filter((x) => x.starred && live(x)), { emptyIcon: 'star', empty: 'No starred items', emptySub: 'Star files and folders to find them here quickly.' });
  else if (r.view === 'recent') c.innerHTML = recentView();
  else if (r.view === 'trash') c.innerHTML = trashView();
}
function sorted(list) {
  const { key, dir } = UI.sort;
  const v = UI.q ? 'search' : UI.route.view;
  const when = (x) => v === 'trash' ? (x.trashedAt || x.modified) : v === 'shared' && x.sharedAt ? x.sharedAt : x.modified;
  const val = (x) => key === 'name' ? x.name.toLowerCase() : key === 'date' ? when(x) : (x.type === 'folder' ? folderSize(x.id) : x.size || 0);
  return list.slice().sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    const A = val(a), B = val(b);
    return (A < B ? -1 : A > B ? 1 : 0) * dir || a.name.localeCompare(b.name);
  });
}
const dateWord = () => ({ trash: 'Deleted', shared: 'Shared' }[UI.q ? '' : UI.route.view] || 'Modified');
const sortLabel = () => ({ name: 'Name', date: dateWord(), size: 'Size' }[UI.sort.key]);
const sortBtn = () => `<button class="btn sm ghost" data-act="sort-menu">${sortLabel()} ${ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs')}</button>`;

function thumbHtml(x) {
  if (x.kind === 'image' && !isLostUpload(x)) return `<img src="${esc(photoSrc(x, 320, 240))}" alt="" loading="${imgN++ < 12 ? 'eager' : 'lazy'}" decoding="async" draggable="false">`;
  return docPreview(x);
}
let imgN = 0;
// Miniature first-page previews for documents (never an empty box with one icon)
const bars = (ws) => ws.map((w) => `<i style="width:${w}%"></i>`).join('');
function docPreview(x) {
  const ext = (x.name.includes('.') ? x.name.split('.').pop() : x.kind).toUpperCase();
  if (x.kind === 'pdf') {
    const body = (x.body || []).slice(0, 5);
    return `<div class="mini page"><b>${esc(x.docTitle || displayName(x))}</b>${body.length ? body.map((t) => `<p>${esc(t)}</p>`).join('') : `<div class="bars">${bars([92, 80, 88, 60, 84, 72])}</div>`}</div><span class="ext">${esc(ext)}</span>`;
  }
  if (x.kind === 'text') {
    const lines = (x.text || '').split('\n').slice(0, 9);
    return `<div class="mini code">${lines.length && x.text ? lines.map((l) => `<span>${esc(l) || '&nbsp;'}</span>`).join('') : `<div class="bars">${bars([70, 90, 55, 80, 40])}</div>`}</div><span class="ext">${esc(ext)}</span>`;
  }
  if (x.kind === 'doc') return `<div class="mini page"><b>${esc(displayName(x))}</b><div class="bars">${bars([94, 88, 96, 70, 0, 90, 84, 92, 58])}</div></div><span class="ext">${esc(ext)}</span>`;
  if (x.kind === 'sheet') return `<div class="mini page sheet"><table>${[0, 1, 2, 3, 4, 5].map((r) => `<tr>${[0, 1, 2, 3].map((c) => r === 0 ? `<th>${'ABCD'[c]}</th>` : `<td>${c === 0 ? 'Row ' + r : ((r * 7 + c * 13) % 90 + 10)}</td>`).join('')}</tr>`).join('')}</table></div><span class="ext">${esc(ext)}</span>`;
  if (x.kind === 'slides') return `<div class="mini slide"><b>${esc(displayName(x))}</b><div class="bars">${bars([60, 45])}</div></div><span class="ext">${esc(ext)}</span>`;
  const what = { audio: 'Audio', video: 'Video', zip: 'Archive' }[x.kind] || 'File';
  return `<div class="mini type"><div class="type-h">${ic(x.kind === 'image' ? 'image' : x.kind, 'sm')}<span>${esc(what)}</span></div><b>${esc(displayName(x))}</b><div class="bars">${bars([80, 64, 72])}</div><small>${fmtSize(x.size)}</small></div><span class="ext">${esc(ext)}</span>`;
}
function marks(x) {
  return `${x.starred ? ic('star', 'star-ic filled') : ''}${mine(x) && (x.shares.length || x.link === 'anyone') ? `<span title="Shared">${ic('shared', 'share-ic')}</span>` : ''}`;
}
function folderCard(f) {
  return `<div class="fcard" data-open="${f.id}" data-ctx="${f.id}" data-drop="${f.id}" ${mine(f) ? `draggable="true" data-drag="${f.id}"` : ''} tabindex="0" role="button" aria-label="Folder ${esc(f.name)}">
    ${folderIc(f.color)}<span class="nm" title="${esc(f.name)}">${esc(f.name)}</span>${marks(f)}
    <button class="icon-btn sm" data-act="more" data-id="${f.id}" aria-label="More actions for ${esc(f.name)}">${ic('more')}</button></div>`;
}
function fileCard(x, sub) {
  return `<div class="card" data-open="${x.id}" data-ctx="${x.id}" ${mine(x) ? `draggable="true" data-drag="${x.id}"` : ''} tabindex="0" role="button" aria-label="${esc(x.name)}">
    <div class="thumb">${thumbHtml(x)}</div>
    <div class="card-b"><div class="t"><b title="${esc(x.name)}">${esc(displayName(x))}</b><span>${sub || (fmtDate(x.modified) + ' · ' + fmtSize(x.size))}</span></div>${marks(x)}
    <button class="icon-btn sm" data-act="more" data-id="${x.id}" aria-label="More actions for ${esc(x.name)}">${ic('more')}</button></div></div>`;
}
function listRow(x, opts = {}) {
  const icon = x.type === 'folder' ? folderIc(x.color) : (x.kind === 'image' && !isLostUpload(x) ? `<img class="mini-img" src="${esc(photoSrc(x, 80, 80))}" alt="" loading="lazy" draggable="false">` : ic(x.kind, 'fi'));
  const n = x.type === 'folder' ? kids(x.id).filter(live).length : 0;
  const size = x.type === 'folder' ? (n === 1 ? '1 item' : `${n} items`) : fmtSize(x.size);
  const where = opts.where ? ` · ${esc(whereLabel(x))}` : '';
  return `<div class="lrow" data-open="${x.id}" data-ctx="${x.id}" ${x.type === 'folder' ? `data-drop="${x.id}"` : ''} ${mine(x) ? `draggable="true" data-drag="${x.id}"` : ''} tabindex="0" role="button">
    <div class="n">${icon}<span class="nt"><b title="${esc(x.name)}">${esc(displayName(x))}</b><small>${fmtDate(x.modified)} · ${size}${where}</small></span>${marks(x)}</div>
    <div class="c">${esc(opts.where ? whereLabel(x) : ownerLabel(x))}</div><div class="c">${fmtDate(x.modified)}</div><div class="c">${size}</div>
    <button class="icon-btn sm" data-act="more" data-id="${x.id}" aria-label="More actions for ${esc(x.name)}">${ic('more')}</button></div>`;
}
function whereLabel(x) {
  if (x.sharedWithMe && !x.parent) return 'Shared with me';
  const p = x.parent === 'root' ? null : it(x.parent);
  return p ? p.name : 'My Drive';
}
function listHead(col2 = 'Owner', dateLbl = dateWord()) {
  const h = (key, label) => `<button data-act="sort" data-k="${key}" class="${UI.sort.key === key ? 'on' : ''}">${label}${UI.sort.key === key ? ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs') : ''}</button>`;
  return `<div class="lhead">${h('name', 'Name')}<span>${col2}</span>${h('date', dateLbl)}${h('size', 'Size')}<span></span></div>`;
}
function itemsBlock(list, opts = {}) {
  if (UI.layout === 'list') return `<div class="list">${listHead(opts.where ? 'Location' : 'Owner')}${list.map((x) => listRow(x, opts)).join('')}</div>`;
  const folders = list.filter((x) => x.type === 'folder'), files = list.filter((x) => x.type !== 'folder');
  return `${folders.length ? `${opts.noHeads ? '' : '<div class="sec-h">Folders</div>'}<div class="fgrid">${folders.map(folderCard).join('')}</div>` : ''}
    ${files.length ? `${opts.noHeads ? '' : '<div class="sec-h">Files</div>'}<div class="cgrid" ${folders.length && opts.noHeads ? 'style="margin-top:12px"' : ''}>${files.map((x) => fileCard(x, opts.sub && opts.sub(x))).join('')}</div>` : ''}`;
}
function emptyHtml(icon, title, sub, btns = '', cls = '') {
  return `<div class="empty ${cls}"><div class="ring">${ic(icon, 'lg')}</div><b>${title}</b><span>${sub}</span>${btns ? `<div class="btns">${btns}</div>` : ''}</div>`;
}
function crumbsHtml(id) {
  const c = id === 'root' ? [] : chain(id);
  const sharedTop = c.length && c[0].sharedWithMe;
  const first = sharedTop ? `<button class="crumb" data-go="#/shared">Shared with me</button>` : `<button class="crumb ${id === 'root' ? 'cur' : ''}" data-go="#/drive" data-drop="root">My Drive</button>`;
  return `<nav class="crumbs" aria-label="Folder path">${first}${c.map((f, i) => `${ic('chevR', 'crumb-sep')}<button class="crumb ${i === c.length - 1 ? 'cur' : ''}" data-go="#/drive/${f.id}" ${mine(f) ? `data-drop="${f.id}"` : ''} ${i === c.length - 1 ? `data-act="more" data-id="${f.id}"` : ''}>${esc(f.name)}${i === c.length - 1 ? ' ' + ic('chevD', 'xs') : ''}</button>`).join('')}</nav>`;
}
function driveView(id) {
  const list = sorted(kids(id).filter(live));
  const head = `<div class="page-head"><div class="grow">${crumbsHtml(id)}</div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml('upload', 'This folder is empty', 'Drop files here, or use the buttons below.', `<button class="btn primary" data-act="upload">${ic('upload')}Upload</button><button class="btn" data-act="new-folder">${ic('folderPlus')}New folder</button>`, 'dropzone');
  return head + itemsBlock(list);
}
function sharedView() {
  const list = sorted(all().filter((x) => x.sharedWithMe && !x.parent && live(x)));
  const head = `<div class="page-head"><div class="grow"><h1>Shared with me</h1><div class="sub">Files and folders other people shared with you</div></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml('shared', 'Nothing shared with you', 'When someone shares a file or folder with you, it shows up here.');
  if (UI.layout === 'list') return head + `<div class="list">${listHead('Shared by')}${list.map((x) => listRow(x).replace(`<div class="c">${esc(ownerLabel(x))}</div><div class="c">${fmtDate(x.modified)}</div>`, `<div class="c">${esc(ownerLabel(x))}</div><div class="c">${fmtDate(x.sharedAt)}</div>`)).join('')}</div>`;
  return head + itemsBlock(list, { sub: (x) => `${esc(ownerLabel(x))} · ${x.myPerm === 'edit' ? 'Can edit' : 'Can view'}` });
}
function listPage(title, list, o) {
  const head = `<div class="page-head"><div class="grow"><h1>${title}</h1></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml(o.emptyIcon, o.empty, o.emptySub);
  return head + itemsBlock(sorted(list), { where: true });
}
function recentView() {
  const recent = all().filter((x) => x.type === 'file' && live(x)).sort((a, b) => b.modified - a.modified).slice(0, 40);
  const list = sorted(recent);
  const head = `<div class="page-head"><div class="grow"><h1>Recent</h1><div class="sub">Files you or others changed lately</div></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml('recent', 'No recent files', 'Files you open or change show up here.');
  if (UI.sort.key !== 'date') return head + itemsBlock(list, { where: true });
  const groups = [];
  list.forEach((x) => { const g = sameDay(x.modified, Date.now()) ? 'Today' : Date.now() - x.modified < 7 * 864e5 ? 'This week' : Date.now() - x.modified < 30 * 864e5 ? 'This month' : 'Earlier'; const last = groups[groups.length - 1]; if (last && last.g === g) last.l.push(x); else groups.push({ g, l: [x] }); });
  return head + groups.map((g) => `<div class="sec-h">${g.g}</div>${itemsBlock(g.l, { noHeads: true, where: true })}`).join('');
}
function trashView() {
  const list = sorted(all().filter((x) => x.trashed && mine(x) && !(it(x.parent) && isGone(it(x.parent)))));
  const head = `<div class="page-head"><div class="grow"><h1>Trash</h1><div class="sub">Restore items, or delete them forever</div></div>${sortBtn()}${list.length ? `<button class="btn danger" data-act="empty-trash">${ic('trash')}Empty trash</button>` : ''}</div>`;
  if (!list.length) return head + emptyHtml('trash', 'Trash is empty', 'Deleted files and folders wait here until you delete them forever.');
  const h = (key, label) => `<button data-act="sort" data-k="${key}" class="${UI.sort.key === key ? 'on' : ''}">${label}${UI.sort.key === key ? ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs') : ''}</button>`;
  return head + `<div class="list trash"><div class="lhead">${h('name', 'Name')}${h('date', 'Deleted')}${h('size', 'Size')}<span></span></div>${list.map((x) => `
    <div class="lrow" data-ctx="${x.id}"><div class="n">${x.type === 'folder' ? folderIc(x.color) : ic(x.kind, 'fi')}<span class="nt"><b title="${esc(x.name)}">${esc(displayName(x))}</b><small>Deleted ${fmtDate(x.trashedAt || x.modified)} · from ${esc(x.parent === 'root' ? 'My Drive' : (it(x.parent) || {}).name || 'My Drive')}</small></span></div>
    <div class="c">${fmtDate(x.trashedAt || x.modified)}</div><div class="c">${x.type === 'folder' ? fmtSize(folderSize(x.id)) : fmtSize(x.size)}</div>
    <div class="acts"><button class="btn sm" data-act="restore" data-id="${x.id}">${ic('restore')}Restore</button><button class="btn sm ghost danger" data-act="forever" data-id="${x.id}" aria-label="Delete ${esc(x.name)} forever">${ic('trash')}</button></div></div>`).join('')}</div>`;
}
function searchView() {
  const q = UI.q.toLowerCase();
  const list = all().filter((x) => live(x) && x.name.toLowerCase().includes(q));
  const head = `<div class="page-head"><div class="grow"><h1>Results for “${esc(UI.q)}”</h1><div class="sub">${list.length} ${list.length === 1 ? 'item' : 'items'} in My Drive and Shared with me</div></div>${sortBtn()}<button class="btn sm ghost" data-act="clear-search">${ic('x')}Clear</button></div>`;
  if (!list.length) return head + emptyHtml('search', 'No matches', 'Try a different word, or check the spelling.');
  return head + itemsBlock(sorted(list), { where: true });
}

// ---------- Photos ----------
function photoList(r) {
  if (r.tab === 'favorites') return photos().filter((x) => x.starred);
  if (r.tab === 'album') { const a = S.albums.find((x) => x.id === r.album); return a ? a.photos.map(it).filter((x) => x && live(x)) : []; }
  return photos();
}
function photoTile(x, i = 99) {
  return `<div class="ph ${UI.sel.has(x.id) ? 'on' : ''}" data-photo="${x.id}" data-ctx="${x.id}" tabindex="0" role="button" aria-label="Photo ${esc(x.name)}, ${fmtDate(x.modified)}">
    <img src="${esc(photoSrc(x, 300, 300))}" alt="" loading="${i < 16 ? 'eager' : 'lazy'}" ${i < 8 ? 'fetchpriority="high"' : ''} decoding="async" draggable="false">
    <button class="pick" data-act="pick" data-id="${x.id}" aria-label="Select ${esc(x.name)}">${ic('check')}</button>
    ${x.starred ? ic('heart', 'fav filled') : ''}</div>`;
}
function photosView(r) {
  const tabs = `<div class="seg" role="tablist">${[['library', 'Library'], ['favorites', 'Favorites'], ['albums', 'Albums']].map(([k, l]) => `<button class="${r.tab === k || (k === 'albums' && r.tab === 'album') ? 'on' : ''}" data-go="#/photos${k === 'library' ? '' : '/' + k}" role="tab">${l}</button>`).join('')}</div>`;
  const selbar = UI.sel.size ? `<div class="selbar"><b>${UI.sel.size} selected</b>
      <button class="btn sm" data-act="sel-album">${ic('album')}Add to album</button>
      <button class="btn sm" data-act="sel-fav">${ic('heart')}Favorite</button>
      ${r.tab === 'album' ? `<button class="btn sm" data-act="sel-unalbum">${ic('minus')}Remove from album</button>` : ''}
      <button class="btn sm danger" data-act="sel-del">${ic('trash')}Delete</button>
      <button class="icon-btn sm" data-act="sel-clear" aria-label="Clear selection">${ic('x')}</button></div>` : '';
  if (r.tab === 'albums') {
    const head = `<div class="page-head"><div class="grow"><h1>Photos</h1></div>${tabs}</div>`;
    return head + `<div class="agrid">
      <div class="album new" data-act="new-album" role="button" tabindex="0"><div class="cover">${ic('plus', 'lg')}</div><b>New album</b><span>Group photos together</span></div>
      ${S.albums.map((a) => { const ps = a.photos.map(it).filter((x) => x && live(x)); const cover = ps[0];
        return `<div class="album" data-go="#/photos/album/${a.id}" data-album="${a.id}" role="button" tabindex="0"><div class="cover">${cover ? `<img src="${esc(photoSrc(cover, 300, 300))}" alt="" loading="lazy" decoding="async">` : ic('album', 'lg')}</div><b class="ell">${esc(a.name)}</b><span>${ps.length} ${ps.length === 1 ? 'photo' : 'photos'}</span></div>`; }).join('')}
    </div>`;
  }
  const list = photoList(r);
  if (r.tab === 'album') {
    const a = S.albums.find((x) => x.id === r.album);
    const head = `<div class="page-head"><div class="grow"><nav class="crumbs"><button class="crumb" data-go="#/photos/albums">Albums</button>${ic('chevR', 'crumb-sep')}<button class="crumb cur" data-act="album-menu" data-id="${a.id}">${esc(a.name)} ${ic('chevD', 'xs')}</button></nav><div class="sub" style="padding-left:0">${list.length} ${list.length === 1 ? 'photo' : 'photos'}</div></div>
      <button class="btn" data-act="album-add" data-id="${a.id}">${ic('plus')}Add photos</button><button class="icon-btn" data-act="album-menu" data-id="${a.id}" aria-label="Album actions">${ic('more')}</button></div>`;
    if (!list.length) return head + emptyHtml('album', 'This album is empty', 'Add photos from your library.', `<button class="btn primary" data-act="album-add" data-id="${a.id}">${ic('plus')}Add photos</button>`);
    return head + selbar + `<div class="pgrid ${UI.sel.size ? 'selecting' : ''}">${list.map((x, i) => photoTile(x, i)).join('')}</div>`;
  }
  const head = `<div class="page-head"><div class="grow"><h1>Photos</h1><div class="sub">${list.length} ${list.length === 1 ? 'photo' : 'photos'}${r.tab === 'favorites' ? ' marked as favorite' : ' · photos you upload to Drive appear here'}</div></div>${tabs}</div>`;
  if (!list.length) return head + (r.tab === 'favorites' ? emptyHtml('heart', 'No favorites yet', 'Tap the heart on a photo to add it here.') : emptyHtml('photos', 'No photos yet', 'Upload photos and they show up here, grouped by date.', `<button class="btn primary" data-act="upload">${ic('upload')}Upload photos</button>`));
  const groups = [];
  list.forEach((x) => { const g = dateGroup(x.modified); const last = groups[groups.length - 1]; if (last && last.g === g) last.l.push(x); else groups.push({ g, l: [x] }); });
  let n = 0;
  return head + selbar + groups.map((g) => `<div class="sec-h">${g.g}<span style="font-weight:500">· ${g.l.length}</span></div><div class="pgrid ${UI.sel.size ? 'selecting' : ''}">${g.l.map((x) => photoTile(x, n++)).join('')}</div>`).join('');
}

// ---------- Toasts ----------
function toast(text, undo) {
  const w = $('#toasts');
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  if (undo) el.querySelector('button').onclick = () => { undo(); kill(); };
  while (w.children.length > 2) w.firstChild.remove();
  w.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  setTimeout(kill, undo ? 6000 : 3200);
}

// ---------- Menus ----------
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
function openMenu(at, items) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  items.filter(Boolean).forEach((o) => {
    if (o.sep) { m.insertAdjacentHTML('beforeend', '<div class="msep"></div>'); return; }
    if (o.head) { m.insertAdjacentHTML('beforeend', `<div class="mh">${esc(o.head)}</div>`); return; }
    if (o.swatches) {
      const row = document.createElement('div'); row.className = 'mswatch';
      COLORS.forEach((c, i) => { const b = document.createElement('button'); b.className = `sw ${c ? '' : 'none'} ${o.value === c ? 'on' : ''}`; b.style.setProperty('--c', c || 'transparent'); b.innerHTML = '<i></i>'; b.title = COLOR_NAMES[i]; b.setAttribute('aria-label', COLOR_NAMES[i]); b.onclick = () => { closeMenu(); o.pick(c, i); }; row.appendChild(b); });
      m.appendChild(row); return;
    }
    const b = document.createElement('button'); b.className = `mi ${o.danger ? 'danger' : ''}`; b.setAttribute('role', 'menuitem');
    if (o.disabled) b.disabled = true;
    b.innerHTML = `<span class="mic">${o.icon ? ic(o.icon, 'sm') : ''}</span><span class="ml">${esc(o.label)}</span>${o.check ? `<span class="mck">${ic('check', 'sm')}</span>` : ''}${o.hint ? `<span class="mk">${esc(o.hint)}</span>` : ''}`;
    b.onclick = (e) => { e.stopPropagation(); closeMenu(); o.run && o.run(); };
    m.appendChild(b);
  });
  document.body.appendChild(m); menuEl = m; m._ev = window.event;
  const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const mw = m.offsetWidth, mh = m.offsetHeight, vw = innerWidth, vh = innerHeight;
  let x = at.getBoundingClientRect ? r.right - mw : r.left; let y = r.bottom + 4;
  if (x < 8) x = Math.min(r.left, vw - mw - 8); if (x + mw > vw - 8) x = vw - mw - 8; if (x < 8) x = 8;
  if (y + mh > vh - 8) y = Math.max(8, r.top - mh - 4);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  const first = m.querySelector('.mi'); if (first) first.focus({ preventScroll: true });
}

// ---------- Dialogs ----------
const layers = [];
function openDialog({ title, body, foot, cls = '', onMount, onClose }) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="scrim"></div><div class="dialog ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="dlg-h"><h2>${esc(title)}</h2><button class="icon-btn sm" data-x aria-label="Close">${ic('x')}</button></div>
    <div class="dlg-b">${body}</div>${foot != null ? `<div class="dlg-f">${foot}</div>` : ''}</div>`;
  wrap.style.cssText = `position:relative;z-index:${100 + layers.length}`;
  $('#layer').appendChild(wrap);
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); layers.splice(layers.indexOf(entry), 1); onClose && onClose(); };
  const entry = { close, el: wrap };
  layers.push(entry);
  wrap.querySelector('.scrim').onclick = close; wrap.querySelector('[data-x]').onclick = close;
  $$('[data-cancel]', wrap).forEach((b) => b.onclick = close);
  const d = wrap.querySelector('.dialog');
  onMount && onMount(d, close);
  const f = d.querySelector('input:not([type=hidden]), [autofocus]'); if (f) setTimeout(() => { f.focus(); if (f.select && f.dataset.sel !== 'no') f.select(); }, 30);
  return { el: d, close };
}
function confirmDialog({ title, text, ok = 'Delete', danger = true, run }) {
  openDialog({ title, body: `<p>${esc(text)}</p>`, foot: `<button class="btn ghost" data-cancel>Cancel</button><button class="btn ${danger ? 'danger solid' : 'primary'}" data-ok>${esc(ok)}</button>`,
    onMount: (d, close) => { const b = d.querySelector('[data-ok]'); b.onclick = () => { close(); run(); }; setTimeout(() => b.focus(), 30); } });
}
function promptDialog({ title, label, value = '', ok = 'Save', placeholder = '', extra = '', validate, run, selectStem }) {
  openDialog({ title, body: `<label class="field-l" for="pd-in">${esc(label)}</label><input id="pd-in" class="inp" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" ${selectStem ? 'data-sel="no"' : ''}><div class="err" id="pd-err"></div>${extra}`,
    foot: `<button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok>${esc(ok)}</button>`,
    onMount: (d, close) => {
      const inp = d.querySelector('#pd-in'), err = d.querySelector('#pd-err');
      if (selectStem) setTimeout(() => { const i = value.lastIndexOf('.'); inp.setSelectionRange(0, i > 0 ? i : value.length); }, 40);
      const go = () => { const v = inp.value.trim(); const msg = !v ? 'Enter a name' : validate && validate(v); if (msg) { err.textContent = msg; inp.classList.add('bad'); inp.focus(); return; } close(); run(v, d); };
      d.querySelector('[data-ok]').onclick = go;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      inp.addEventListener('input', () => { err.textContent = ''; inp.classList.remove('bad'); });
      d._extraMount && d._extraMount();
    } });
}

// ---------- Item actions ----------
function itemMenu(id, at) {
  const x = it(id); if (!x) return;
  const own = mine(x), folder = x.type === 'folder';
  if (x.trashed) return openMenu(at, [{ label: 'Restore', icon: 'restore', run: () => restore(id) }, { label: 'Delete forever', icon: 'trash', danger: true, run: () => forever(id) }]);
  openMenu(at, [
    folder ? { label: 'Open', icon: 'drive', run: () => go('#/drive/' + id) } : { label: 'Preview', icon: 'eye', run: () => openFile(id) },
    !folder && { label: 'Download', icon: 'download', run: () => download(id) },
    { sep: true },
    { label: 'Rename', icon: 'pencil', disabled: !canEdit(x), run: () => rename(id) },
    own && { label: 'Move to…', icon: 'move', run: () => moveDialog(id) },
    { label: 'Share', icon: 'share', run: () => shareDialog(id) },
    { label: x.starred ? 'Remove from Starred' : 'Add to Starred', icon: 'star', run: () => star(id) },
    folder && own && { head: 'Folder color' }, folder && own && { swatches: true, value: x.color, pick: (c, i) => { x.color = c; save(); render(); toast(c ? `${x.name} is now ${COLOR_NAMES[i].toLowerCase()}` : `Removed color from ${x.name}`); } },
    { sep: true },
    own ? { label: 'Move to Trash', icon: 'trash', danger: true, run: () => trash(id) } : { label: 'Remove from Shared with me', icon: 'x', danger: true, run: () => unshareMe(id) },
  ]);
}
function openItem(id) { const x = it(id); if (!x) return; if (x.type === 'folder') go('#/drive/' + id); else openFile(id); }
function openFile(id) {
  const x = it(id);
  const r = UI.route;
  let ctx;
  if (UI.q) ctx = all().filter((y) => live(y) && y.type === 'file' && y.name.toLowerCase().includes(UI.q.toLowerCase()));
  else if (r.view === 'drive') ctx = sorted(kids(r.id).filter((y) => live(y) && y.type === 'file'));
  else if (r.view === 'shared') ctx = sorted(all().filter((y) => y.sharedWithMe && !y.parent && live(y) && y.type === 'file'));
  else if (r.view === 'starred') ctx = sorted(all().filter((y) => y.starred && live(y) && y.type === 'file'));
  else if (r.view === 'recent') ctx = all().filter((y) => y.type === 'file' && live(y)).sort((a, b) => b.modified - a.modified).slice(0, 40);
  else ctx = [x];
  if (!ctx.includes(x)) ctx = [x];
  openViewer(ctx.map((y) => y.id), ctx.indexOf(x));
}
function star(id, quiet) { const x = it(id); x.starred = !x.starred; save(); render(); refreshViewer(); if (!quiet) toast(x.starred ? `Added “${x.name}” to Starred` : `Removed “${x.name}” from Starred`); }
function rename(id) {
  const x = it(id);
  promptDialog({ title: x.type === 'folder' ? 'Rename folder' : 'Rename file', label: 'Name', value: x.name, ok: 'Rename', selectStem: x.type !== 'folder',
    run: (v) => { const old = x.name; x.name = v; touch(x); save(); render(); refreshViewer(); toast(`Renamed to “${v}”`, () => { x.name = old; save(); render(); }); } });
}
function trash(id, quiet) {
  const x = it(id); x.trashed = true; x.trashedAt = Date.now(); save();
  if (UI.route.view === 'drive' && isInside(UI.route.id, id)) go('#/drive/' + (x.parent || 'root')); else render();
  if (!quiet) toast(`Moved “${x.name}” to Trash`, () => { x.trashed = false; save(); render(); });
}
function restore(id) {
  const x = it(id); x.trashed = false;
  if (x.parent !== 'root' && (!it(x.parent) || isGone(it(x.parent)))) x.parent = 'root';
  save(); render(); toast(`Restored “${x.name}”`);
}
function purge(id) {
  kids(id).forEach((k) => purge(k.id));
  const x = it(id); if (x && x.src && x.src.startsWith('blob:')) URL.revokeObjectURL(x.src);
  delete S.items[id];
  S.albums.forEach((a) => { a.photos = a.photos.filter((p) => p !== id); });
}
function forever(id) {
  const x = it(id);
  const doIt = () => { purge(id); save(); render(); toast(`Deleted “${x.name}” forever`); };
  if (CFG.confirmForever) confirmDialog({ title: 'Delete forever?', text: `“${x.name}” will be deleted forever. You can’t undo this.`, ok: 'Delete forever', run: doIt }); else doIt();
}
function emptyTrash(after) {
  const list = all().filter((x) => x.trashed && mine(x));
  const doIt = () => { list.forEach((x) => it(x.id) && purge(x.id)); save(); render(); toast(`Deleted ${list.length} ${list.length === 1 ? 'item' : 'items'} forever`); after && after(); };
  if (CFG.confirmForever) confirmDialog({ title: 'Empty trash?', text: `All ${list.length} ${list.length === 1 ? 'item' : 'items'} in Trash will be deleted forever. You can’t undo this.`, ok: 'Empty trash', run: doIt }); else doIt();
}
function unshareMe(id) { const x = it(id); x.removed = true; save(); render(); toast(`Removed “${x.name}” from Shared with me`, () => { x.removed = false; save(); render(); }); }
function canMoveTo(id, target) { const x = it(id); if (!x || !mine(x)) return false; if (target === x.parent) return false; if (target === 'root') return true; const t = it(target); if (!t || t.type !== 'folder' || !mine(t) || !live(t)) return false; return !(x.type === 'folder' && isInside(target, id)); }
function moveTo(id, target) {
  const x = it(id); if (!canMoveTo(id, target)) { if (target === x.parent) toast(`“${x.name}” is already in ${folderLabel(target)}`); else toast('Can’t move a folder into itself'); return; }
  const from = x.parent; x.parent = target; touch(x); save(); render();
  toast(`Moved “${x.name}” to ${folderLabel(target)}`, () => { x.parent = from; save(); render(); });
}
function moveDialog(id) {
  const x = it(id); let pick = null;
  const rows = (parent, d) => kids(parent).filter((f) => f.type === 'folder' && mine(f) && live(f)).sort((a, b) => a.name.localeCompare(b.name)).map((f) => {
    const bad = f.id === id || (x.type === 'folder' && isInside(f.id, id));
    return `<button class="pick-row" style="--d:${d}" data-pick="${f.id}" ${bad ? 'disabled' : ''}>${folderIc(f.color)}<span class="ell">${esc(f.name)}</span>${f.id === x.parent ? '<span class="chip" style="margin-left:auto">Current</span>' : ''}</button>${bad ? '' : rows(f.id, d + 1)}`; }).join('');
  openDialog({ title: `Move “${x.name}”`, cls: 'wide', body: `<p>Choose a folder. You can also drag items onto a folder, a breadcrumb or the sidebar.</p><div class="picker"><button class="pick-row" style="--d:0" data-pick="root">${ic('drive', 'fi')}<span>My Drive</span>${x.parent === 'root' ? '<span class="chip" style="margin-left:auto">Current</span>' : ''}</button>${rows('root', 1)}</div>`,
    foot: `<button class="btn ghost" data-new-in>${ic('folderPlus')}New folder</button><span class="note"></span><button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok disabled>Move here</button>`,
    onMount: (d, close) => {
      const ok = d.querySelector('[data-ok]');
      d.querySelector('.picker').addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (!b) return; $$('.pick-row', d).forEach((r) => r.classList.remove('on')); b.classList.add('on'); pick = b.dataset.pick; ok.disabled = pick === x.parent; ok.textContent = pick === x.parent ? 'Already here' : `Move to ${folderLabel(pick)}`; });
      ok.onclick = () => { close(); moveTo(id, pick); };
      d.querySelector('[data-new-in]').onclick = () => { const into = pick || 'root'; close(); newFolder(into, (f) => moveTo(id, f.id)); };
    } });
}
function newFolder(parent = uploadTarget(), after) {
  let color = null;
  promptDialog({ title: 'New folder', label: `Name · in ${folderLabel(parent)}`, value: 'Untitled folder', ok: 'Create',
    extra: `<label class="field-l">Color</label><div class="swatches" id="nf-sw">${COLORS.map((c, i) => `<button class="sw ${c ? '' : 'none'} ${i === 0 ? 'on' : ''}" style="--c:${c || 'transparent'}" data-c="${c || ''}" title="${COLOR_NAMES[i]}" aria-label="${COLOR_NAMES[i]}"><i></i></button>`).join('')}</div>`,
    run: (v) => {
      const f = newItem({ type: 'folder', name: v, parent, color });
      UI.expanded.add(parent); save();
      if (after) after(f); else { render(); toast(`Created “${v}” in ${folderLabel(parent)}`); }
      flash(f.id);
    } });
  const sw = $('#nf-sw'); if (sw) sw.onclick = (e) => { const b = e.target.closest('.sw'); if (!b) return; $$('.sw', sw).forEach((s) => s.classList.remove('on')); b.classList.add('on'); color = b.dataset.c || null; };
}
function flash(id) { requestAnimationFrame(() => { const el = $(`[data-open="${id}"]`); if (el) { el.scrollIntoView({ block: 'nearest' }); el.animate([{ boxShadow: 'inset 0 0 0 1.5px #4C8DFF' }, { boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.08)' }], { duration: 1400 }); } }); }

// ---------- Download ----------
function pdfBlob(title, lines) {
  const map = { '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '²': '^2', '×': 'x', '−': '-', '…': '...' };
  const clean = (s) => s.replace(/[—–’‘“”²×−…]/g, (c) => map[c]).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');
  const wrap = []; lines.forEach((l) => { let s = l; while (s.length > 84) { let i = s.lastIndexOf(' ', 84); if (i < 20) i = 84; wrap.push(s.slice(0, i)); s = s.slice(i + 1); } wrap.push(s, ''); });
  let y = 740, body = `BT /F1 20 Tf 60 ${y} Td (${clean(title)}) Tj ET\n`; y -= 40;
  wrap.forEach((l) => { if (y > 60 && l) body += `BT /F1 12 Tf 60 ${y} Td (${clean(l)}) Tj ET\n`; y -= l ? 18 : 8; });
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}endstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: 'application/pdf' });
}
function saveBlob(blob, name) { const a = document.createElement('a'); const u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
async function download(id) {
  const x = it(id);
  if (x.uploaded) {
    if (isLostUpload(x)) return toast('This upload was held in an earlier session, so its contents are gone');
    const a = document.createElement('a'); a.href = x.src; a.download = x.name; a.click(); return toast(`Downloading “${x.name}”`);
  }
  if (x.kind === 'text') { saveBlob(new Blob([x.text || ''], { type: 'text/plain' }), x.name); return toast(`Downloading “${x.name}”`); }
  if (x.kind === 'pdf') { saveBlob(pdfBlob(x.docTitle || x.name, x.body || []), x.name); return toast(`Downloading “${x.name}”`); }
  if (x.kind === 'image') {
    toast(`Downloading “${x.name}”`);
    try { const r = await fetch(photoSrc(x, x.w || 1600, x.h || 1067)); if (!r.ok) throw 0; saveBlob(await r.blob(), x.name); }
    catch (e) { window.open(photoSrc(x, x.w || 1600, x.h || 1067), '_blank', 'noopener'); }
    return;
  }
  toast(`“${x.name}” is a sample with no contents to download yet`);
}

// ---------- Viewer / lightbox ----------
let V = null;
function openViewer(ids, index, ctx = {}) {
  closeMenu();
  if (!V) { const el = document.createElement('div'); el.className = 'viewer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.style.zIndex = 100 + layers.length; $('#layer').appendChild(el); V = { el, info: false }; layers.push({ close: closeViewer, el, viewer: true }); bindSwipe(el); }
  Object.assign(V, { ids, index, ctx });
  drawViewer();
}
function closeViewer() { if (!V) return; V.el.remove(); const i = layers.findIndex((l) => l.viewer); if (i >= 0) layers.splice(i, 1); V = null; }
function refreshViewer() { if (!V) return; V.ids = V.ids.filter((id) => it(id) && live(it(id))); if (!V.ids.length) return closeViewer(); V.index = Math.min(V.index, V.ids.length - 1); drawViewer(); }
function stepViewer(d) { if (!V) return; const n = V.index + d; if (n < 0 || n >= V.ids.length) return; V.index = n; drawViewer(); }
function stageHtml(x) {
  const lost = isLostUpload(x);
  if (lost) return `<div class="no-prev"><div class="ring">${ic(x.kind, 'lg')}</div><b>${esc(x.name)}</b><span>This upload was held in an earlier session of this tab, so its contents are gone. Real storage comes later.</span></div>`;
  if (x.kind === 'image') return `<img src="${esc(photoSrc(x, x.w || 1600, x.h || 1067))}" alt="${esc(x.name)}">`;
  if (x.kind === 'pdf') {
    if (x.uploaded) return `<iframe src="${esc(x.src)}" title="${esc(x.name)}"></iframe>`;
    const body = x.body || []; const pages = []; for (let i = 0; i < body.length; i += 6) pages.push(body.slice(i, i + 6));
    if (!pages.length) pages.push([]);
    return `<div class="doc-pages">${pages.map((p, i) => `<div class="doc-page">${i === 0 ? `<h2>${esc(x.docTitle || x.name)}</h2>` : ''}${p.map((t) => `<p>${esc(t)}</p>`).join('')}<div class="pg">Page ${i + 1} of ${pages.length}</div></div>`).join('')}</div>`;
  }
  if (x.kind === 'text') return `<pre class="text-view">${esc(x.text != null ? x.text : '(This text file is too large to preview.)')}</pre>`;
  if (x.uploaded && x.kind === 'video') return `<video src="${esc(x.src)}" controls playsinline></video>`;
  if (x.uploaded && x.kind === 'audio') return `<div class="no-prev"><div class="ring">${ic('audio', 'lg')}</div><b>${esc(x.name)}</b><audio src="${esc(x.src)}" controls style="margin-top:12px"></audio></div>`;
  const what = { audio: 'music', video: 'video', doc: 'document', sheet: 'spreadsheet', zip: 'archive' }[x.kind] || 'file';
  return `<div class="no-prev"><div class="ring">${ic(x.kind, 'lg')}</div><b>${esc(x.name)}</b><span>${fmtSize(x.size)} · No preview for this ${what} in the sample library. Files you upload can be previewed.</span><button class="btn" data-v="download">${ic('download')}Download</button></div>`;
}
function drawViewer() {
  const x = it(V.ids[V.index]); if (!x) return closeViewer();
  const own = mine(x), isPhoto = x.kind === 'image';
  const album = V.ctx.album && S.albums.find((a) => a.id === V.ctx.album);
  const loc = x.sharedWithMe && !x.parent ? 'Shared with me' : (x.parent === 'root' ? 'My Drive' : chain(x.parent).map((f) => f.name).join(' › '));
  V.el.classList.toggle('with-info', V.info);
  V.el.innerHTML = `
    <div class="v-top">
      <button class="icon-btn" data-v="close" aria-label="Close">${ic('x')}</button>
      <div class="t"><b>${esc(x.name)}</b><span>${fmtLong(x.modified)} · ${fmtSize(x.size)}${V.ids.length > 1 ? ` · ${V.index + 1} of ${V.ids.length}` : ''}</span></div>
      <button class="icon-btn ${x.starred ? 'on' : ''}" data-v="star" aria-label="${x.starred ? 'Remove from favorites' : 'Add to favorites'}" title="${isPhoto ? 'Favorite' : 'Star'}">${ic(isPhoto ? 'heart' : 'star', x.starred ? 'filled' : '')}</button>
      ${isPhoto && own ? `<button class="icon-btn" data-v="album" aria-label="Add to album" title="Add to album">${ic('album')}</button>` : ''}
      <button class="icon-btn" data-v="share" aria-label="Share" title="Share">${ic('share')}</button>
      <button class="icon-btn hide-sm" data-v="download" aria-label="Download" title="Download">${ic('download')}</button>
      <button class="icon-btn ${V.info ? 'on' : ''}" data-v="info" aria-label="Info" title="Info">${ic('info')}</button>
      ${own ? `<button class="icon-btn" data-v="delete" aria-label="Delete" title="Move to Trash">${ic('trash')}</button>` : ''}
      <button class="icon-btn" data-v="more" aria-label="More">${ic('more')}</button>
    </div>
    <div class="v-stage">${stageHtml(x)}
      ${V.ids.length > 1 ? `<button class="v-nav prev" data-v="prev" aria-label="Previous" ${V.index === 0 ? 'disabled' : ''}>${ic('chevL')}</button><button class="v-nav next" data-v="next" aria-label="Next" ${V.index === V.ids.length - 1 ? 'disabled' : ''}>${ic('chevR')}</button>` : ''}
    </div>
    ${V.info ? `<aside class="v-info"><h3>Info</h3><dl class="kv">
      <dt>Name</dt><dd>${esc(x.name)}</dd>
      <dt>${isPhoto ? 'Taken' : 'Modified'}</dt><dd>${fmtLong(x.modified)}</dd>
      <dt>Size</dt><dd>${fmtSize(x.size)}</dd>
      ${isPhoto && x.w ? `<dt>Dimensions</dt><dd>${x.w} × ${x.h}</dd>` : ''}
      <dt>Type</dt><dd>${esc({ image: 'Image', pdf: 'PDF', text: 'Text', audio: 'Audio', video: 'Video', doc: 'Document', sheet: 'Spreadsheet', zip: 'Archive' }[x.kind] || 'File')}</dd>
      <dt>Location</dt><dd>${esc(loc)}</dd>
      <dt>Owner</dt><dd>${esc(mine(x) ? S.me.name + ' (you)' : personName(x.owner))}</dd>
      <dt>Access</dt><dd>${mine(x) ? (x.shares.length ? x.shares.length + (x.shares.length === 1 ? ' person' : ' people') : 'Only you') + (x.link === 'anyone' ? ' · Anyone with the link' : '') : (x.myPerm === 'edit' || canEdit(x) ? 'You can edit' : 'You can view')}</dd>
      ${isPhoto ? `<dt>Albums</dt><dd>${esc(S.albums.filter((a) => a.photos.includes(x.id)).map((a) => a.name).join(', ') || 'None')}</dd>` : ''}
      ${x.uploaded ? '<dt>Source</dt><dd>Uploaded in this browser session</dd>' : '<dt>Source</dt><dd>Sample data</dd>'}
    </dl></aside>` : ''}`;
  V.el.onclick = (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    const a = b.dataset.v;
    if (a === 'close') closeViewer();
    else if (a === 'prev') stepViewer(-1); else if (a === 'next') stepViewer(1);
    else if (a === 'star') { star(x.id, true); toast(x.starred ? (isPhoto ? 'Added to favorites' : 'Added to Starred') : (isPhoto ? 'Removed from favorites' : 'Removed from Starred')); }
    else if (a === 'album') albumMenu(b, [x.id]);
    else if (a === 'share') shareDialog(x.id);
    else if (a === 'download') download(x.id);
    else if (a === 'info') { V.info = !V.info; drawViewer(); }
    else if (a === 'delete') { trash(x.id); refreshViewer(); }
    else if (a === 'more') openMenu(b, [
      { label: 'Rename', icon: 'pencil', disabled: !canEdit(x), run: () => rename(x.id) },
      own && { label: 'Move to…', icon: 'move', run: () => moveDialog(x.id) },
      { label: 'Download', icon: 'download', run: () => download(x.id) },
      { label: 'Copy link', icon: 'link', run: () => copy(shareUrl(x), 'Link copied') },
      album && { label: `Remove from “${album.name}”`, icon: 'minus', run: () => { album.photos = album.photos.filter((p) => p !== x.id); save(); render(); V.ids = V.ids.filter((p) => p !== x.id); toast(`Removed from “${album.name}”`); refreshViewer(); } },
      { label: 'Show in folder', icon: 'drive', disabled: x.sharedWithMe && !x.parent, run: () => { const p = x.parent; closeViewer(); go('#/drive/' + (p || 'root')); setTimeout(() => flash(x.id), 50); } },
    ]);
  };
}
function bindSwipe(el) {
  let sx = null, sy = 0;
  el.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && e.target.closest('.v-stage')) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  el.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) stepViewer(dx < 0 ? 1 : -1); });
}

// ---------- Albums ----------
function albumMenu(anchor, ids) {
  openMenu(anchor, [{ head: 'Add to album' }, ...S.albums.map((a) => ({ label: a.name, icon: 'album', check: ids.every((i) => a.photos.includes(i)), run: () => addToAlbum(a.id, ids) })), { sep: true }, { label: 'New album…', icon: 'plus', run: () => newAlbum(ids) }]);
}
function addToAlbum(aid, ids) {
  const a = S.albums.find((x) => x.id === aid); const add = ids.filter((i) => !a.photos.includes(i));
  a.photos.push(...add); save(); UI.sel.clear(); render(); refreshViewer();
  toast(add.length ? `Added ${add.length} ${add.length === 1 ? 'photo' : 'photos'} to “${a.name}”` : `Already in “${a.name}”`);
}
function newAlbum(ids = []) {
  promptDialog({ title: 'New album', label: 'Album name', value: '', placeholder: 'e.g. Winter break', ok: 'Create', run: (v) => {
    const a = { id: uid('a'), name: v, photos: ids.slice(), created: Date.now() }; S.albums.unshift(a); save(); UI.sel.clear();
    if (V) { refreshViewer(); render(); toast(`Created “${v}” with 1 photo`); }
    else { go('#/photos/album/' + a.id); toast(ids.length ? `Created “${v}” with ${ids.length} ${ids.length === 1 ? 'photo' : 'photos'}` : `Created “${v}”. Add some photos.`); }
  } });
}
function albumActions(aid, at) {
  const a = S.albums.find((x) => x.id === aid);
  openMenu(at, [
    { label: 'Add photos', icon: 'plus', run: () => addPhotosDialog(aid) },
    { label: 'Rename album', icon: 'pencil', run: () => promptDialog({ title: 'Rename album', label: 'Album name', value: a.name, ok: 'Rename', run: (v) => { const old = a.name; a.name = v; save(); render(); toast(`Renamed to “${v}”`, () => { a.name = old; save(); render(); }); } }) },
    { sep: true },
    { label: 'Delete album', icon: 'trash', danger: true, run: () => confirmDialog({ title: 'Delete album?', text: `“${a.name}” will be deleted. The photos stay in your library.`, ok: 'Delete album', run: () => { const i = S.albums.indexOf(a); S.albums.splice(i, 1); save(); go('#/photos/albums'); toast(`Deleted album “${a.name}”`, () => { S.albums.splice(i, 0, a); save(); render(); }); } }) },
  ]);
}
function addPhotosDialog(aid) {
  const a = S.albums.find((x) => x.id === aid); const pick = new Set();
  const list = photos();
  openDialog({ title: `Add photos to “${a.name}”`, cls: 'xwide', body: `<p>Select photos from your library.</p><div class="pgrid" style="--thumb:110px">${list.map((x) => `<div class="ph ${a.photos.includes(x.id) ? 'on' : ''}" data-p="${x.id}" ${a.photos.includes(x.id) ? 'aria-disabled="true" style="opacity:.45;cursor:default"' : ''} role="button" tabindex="0"><img src="${esc(photoSrc(x, 200, 200))}" alt="" loading="lazy" decoding="async"><span class="pick" style="opacity:1">${ic('check')}</span></div>`).join('')}</div>`,
    foot: `<span class="note" id="ap-n">Nothing selected</span><button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok disabled>Add</button>`,
    onMount: (d, close) => {
      const ok = d.querySelector('[data-ok]'), n = d.querySelector('#ap-n');
      d.querySelector('.pgrid').onclick = (e) => { const t = e.target.closest('[data-p]'); if (!t || t.getAttribute('aria-disabled')) return; const id = t.dataset.p; pick.has(id) ? pick.delete(id) : pick.add(id); t.classList.toggle('on'); ok.disabled = !pick.size; ok.textContent = pick.size ? `Add ${pick.size}` : 'Add'; n.textContent = pick.size ? `${pick.size} selected` : 'Nothing selected'; };
      ok.onclick = () => { close(); addToAlbum(aid, [...pick]); };
    } });
}

// ---------- Sharing ----------
function primaryDomain() { return (CFG.domains || []).find((d) => d.status === 'verified' && d.primary); }
function shareUrl(x) { const d = primaryDomain(); return d ? `https://${d.domain}/s/${x.id}` : `${location.origin}${location.pathname}#/s/${x.id}`; }
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) {} t.remove(); toast(ok ? msg : 'Couldn’t copy. Select the text and copy it.'); }
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function shareDialog(id) {
  const x = it(id); const own = mine(x); let newPerm = CFG.defaultPerm;
  const permLbl = (p) => p === 'edit' ? 'Editor' : 'Viewer';
  const people = () => own
    ? `<div class="person"><span class="av s32">${esc(initials(CFG.name))}</span><div class="k"><b>${esc(CFG.name)} (you)</b><span>${esc(S.me.email)}</span></div><span class="perm-dd static">Owner</span></div>` +
      x.shares.map((s, i) => `<div class="person"><span class="av s32">${esc(initials(s.name || s.email))}</span><div class="k"><b>${esc(s.name || s.email)}</b><span>${esc(s.email)}</span></div><button class="perm-dd" data-perm="${i}">${permLbl(s.perm)}${ic('chevD')}</button></div>`).join('')
    : `<div class="person"><span class="av s32">${esc(initials(personName(x.owner)))}</span><div class="k"><b>${esc(personName(x.owner))}</b><span>${esc(x.owner)}</span></div><span class="perm-dd static">Owner</span></div>
       <div class="person"><span class="av s32">${esc(initials(CFG.name))}</span><div class="k"><b>${esc(CFG.name)} (you)</b><span>${esc(S.me.email)}</span></div><span class="perm-dd static">${canEdit(x) ? 'Editor' : 'Viewer'}</span></div>`;
  const general = () => `<div class="linkbox"><span class="ring ${x.link === 'anyone' ? 'on' : ''}">${ic(x.link === 'anyone' ? 'globe' : 'lock')}</span><div class="k">
      ${own ? `<button class="perm-dd" data-link style="margin-left:-12px;background:none">${x.link === 'anyone' ? 'Anyone with the link' : 'Restricted'}${ic('chevD')}</button>` : `<b>${x.link === 'anyone' ? 'Anyone with the link' : 'Restricted'}</b>`}
      <span>${x.link === 'anyone' ? `Anyone on the internet with the link can ${x.linkPerm === 'edit' ? 'edit' : 'view'}` : 'Only people with access can open with the link'}</span></div>
      ${x.link === 'anyone' && own ? `<button class="perm-dd" data-linkperm>${permLbl(x.linkPerm)}${ic('chevD')}</button>` : ''}</div>`;
  const body = () => `${own ? `<div class="add-line"><input class="inp" id="sh-email" type="email" list="sh-people" placeholder="Add people by email" autocomplete="off"><button class="perm-dd" data-newperm>${permLbl(newPerm)}${ic('chevD')}</button><button class="btn primary" data-add>Add</button></div>
      <datalist id="sh-people">${S.people.map((p) => `<option value="${esc(p.email)}">${esc(p.name)}</option>`).join('')}</datalist><div class="err" id="sh-err"></div>` : `<p>Only the owner can change who has access.</p>`}
    <div class="group-t">People with access</div><div class="people">${people()}</div>
    <div class="group-t" style="margin-bottom:8px">General access</div>${general()}
    <div class="copy-line"><code title="${esc(shareUrl(x))}">${esc(shareUrl(x))}</code><button class="btn" data-copy>${ic('copy')}Copy link</button></div>`;
  openDialog({ title: `Share “${x.name}”`, cls: 'wide', body: '<div id="sh-body"></div>', foot: `<span class="note">Preview: sharing is sample-only. No invites are sent.</span><button class="btn primary" data-cancel>Done</button>`,
    onMount: (d) => {
      const host = d.querySelector('#sh-body');
      const draw = (focus) => { const v = host.querySelector('#sh-email'); const val = v ? v.value : ''; host.innerHTML = body(); const e = host.querySelector('#sh-email'); if (e) { e.value = val; if (focus) e.focus(); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') addP(); }); e.addEventListener('input', () => { host.querySelector('#sh-err').textContent = ''; e.classList.remove('bad'); }); } };
      const addP = () => {
        const e = host.querySelector('#sh-email'); const v = e.value.trim().toLowerCase(); const err = host.querySelector('#sh-err');
        if (!EMAIL_RE.test(v)) { err.textContent = 'Enter a valid email address'; e.classList.add('bad'); e.focus(); return; }
        if (v === S.me.email) { err.textContent = 'You already own this'; e.classList.add('bad'); return; }
        const ex = x.shares.find((s) => s.email === v);
        if (ex) ex.perm = newPerm; else x.shares.push({ email: v, name: (S.people.find((p) => p.email === v) || {}).name || '', perm: newPerm });
        e.value = ''; save(); render(); draw(true); toast(`${ex ? 'Updated' : 'Added'} ${v} as ${permLbl(newPerm).toLowerCase()}. No invite was sent.`);
      };
      host.addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-add')) addP();
        else if (t.hasAttribute('data-copy')) copy(shareUrl(x), 'Link copied');
        else if (t.hasAttribute('data-newperm')) openMenu(t, [{ label: 'Viewer', hint: 'Can view', check: newPerm === 'view', run: () => { newPerm = 'view'; draw(); } }, { label: 'Editor', hint: 'Can edit', check: newPerm === 'edit', run: () => { newPerm = 'edit'; draw(); } }]);
        else if (t.dataset.perm != null) { const s = x.shares[+t.dataset.perm]; openMenu(t, [
          { label: 'Viewer', check: s.perm === 'view', run: () => { s.perm = 'view'; save(); draw(); toast(`${s.name || s.email} can now view`); } },
          { label: 'Editor', check: s.perm === 'edit', run: () => { s.perm = 'edit'; save(); draw(); toast(`${s.name || s.email} can now edit`); } },
          { sep: true }, { label: 'Remove access', icon: 'x', danger: true, run: () => { const i = x.shares.indexOf(s); x.shares.splice(i, 1); save(); render(); draw(); toast(`Removed ${s.name || s.email}`, () => { x.shares.splice(i, 0, s); save(); render(); draw(); }); } }]); }
        else if (t.hasAttribute('data-link')) openMenu(t, [{ label: 'Restricted', icon: 'lock', check: x.link !== 'anyone', run: () => { x.link = 'restricted'; save(); render(); draw(); toast('Link access: restricted'); } }, { label: 'Anyone with the link', icon: 'globe', check: x.link === 'anyone', run: () => { x.link = 'anyone'; save(); render(); draw(); toast('Anyone with the link can now ' + (x.linkPerm === 'edit' ? 'edit' : 'view')); } }]);
        else if (t.hasAttribute('data-linkperm')) openMenu(t, [{ label: 'Viewer', check: x.linkPerm !== 'edit', run: () => { x.linkPerm = 'view'; save(); draw(); } }, { label: 'Editor', check: x.linkPerm === 'edit', run: () => { x.linkPerm = 'edit'; save(); draw(); } }]);
      });
      draw(); setTimeout(() => { const e = host.querySelector('#sh-email'); if (e) e.focus(); }, 40);
    } });
}

// ---------- Uploads ----------
function kindOf(name, type = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'avif', 'bmp', 'svg'].includes(ext)) return 'image';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg'].includes(ext)) return 'audio';
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm', 'mkv', 'avi'].includes(ext)) return 'video';
  if (['xls', 'xlsx', 'csv', 'numbers', 'ods'].includes(ext)) return 'sheet';
  if (['doc', 'docx', 'pages', 'odt', 'rtf'].includes(ext)) return 'doc';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip';
  if (type.startsWith('text/') || ['txt', 'md', 'json', 'js', 'css', 'html', 'py', 'xml', 'yml', 'yaml', 'm3u', 'log'].includes(ext)) return 'text';
  return 'file';
}
function ensurePath(parent, dirs) {
  let cur = parent;
  dirs.forEach((name) => {
    let f = kids(cur).find((x) => x.type === 'folder' && x.name === name && live(x));
    if (!f) f = newItem({ type: 'folder', name, parent: cur });
    cur = f.id;
  });
  return cur;
}
function startUploads(entries, target = uploadTarget()) {
  if (!entries.length) return;
  const tgt = target;
  const roots = new Set();
  entries.forEach(({ file, path }) => {
    const dest = path.length ? ensurePath(tgt, path) : tgt;
    if (path.length) roots.add(path[0]);
    UI.uploads.push({ id: uid('up'), file, name: file.name, size: file.size, dest, loaded: 0, state: 'queued', speed: (6 + Math.random() * 10) * MB });
  });
  if (roots.size) { UI.expanded.add(tgt); save(); render(); }
  UI.upMin = false; UI.upTarget = tgt;
  drawUploads(); tickUploads();
  toast(`Uploading ${entries.length} ${entries.length === 1 ? 'file' : 'files'} to ${folderLabel(tgt)}`);
}
let upTimer = null, upLast = 0;
function tickUploads() {
  if (upTimer) return;
  upLast = performance.now();
  upTimer = setInterval(() => {
    const now = performance.now(), dt = (now - upLast) / 1000; upLast = now;
    let active = UI.uploads.filter((u) => u.state === 'up');
    UI.uploads.filter((u) => u.state === 'queued').slice(0, Math.max(0, 3 - active.length)).forEach((u) => { u.state = 'up'; });
    active = UI.uploads.filter((u) => u.state === 'up');
    active.forEach((u) => {
      if (!u.dur) u.dur = Math.min(6, Math.max(1.2, (u.size || 1) / u.speed)) + Math.random() * .8; // seconds: long enough to see, never slow
      u.loaded = Math.min(u.size || 1, u.loaded + (u.size || 1) * dt / u.dur);
      if (u.loaded >= (u.size || 1)) finishUpload(u);
    });
    drawUploads(true);
    if (!UI.uploads.some((u) => u.state === 'up' || u.state === 'queued')) { clearInterval(upTimer); upTimer = null; drawUploads(); }
  }, 100);
}
function finishUpload(u) {
  u.state = 'done';
  const kind = kindOf(u.name, u.file.type);
  const o = { type: 'file', name: u.name, parent: it(u.dest) || u.dest === 'root' ? u.dest : 'root', kind, size: u.size, uploaded: true, session: SESSION, src: URL.createObjectURL(u.file), modified: Date.now() };
  const x = newItem(o); u.itemId = x.id;
  if (kind === 'image') { const img = new Image(); img.onload = () => { x.w = img.naturalWidth; x.h = img.naturalHeight; save(); }; img.src = x.src; }
  if (kind === 'text' && u.size < 1 * MB) u.file.text().then((t) => { x.text = t; save(); });
  save(); renderSide(); renderContent();
}
function drawUploads(progressOnly) {
  const box = $('#uploads');
  if (!UI.uploads.length) { box.hidden = true; return; }
  const total = UI.uploads.length, done = UI.uploads.filter((u) => u.state === 'done').length, busy = done < total;
  const sig = UI.uploads.map((u) => u.id + u.state).join('|') + UI.upMin;
  if (progressOnly && box.dataset.sig === sig && !box.hidden) {
    UI.uploads.forEach((u) => { const row = box.querySelector(`[data-up="${u.id}"]`); if (!row) return; row.querySelector('.bar i').style.width = (u.loaded / (u.size || 1) * 100).toFixed(1) + '%'; if (u.state === 'up') row.querySelector('.t span').textContent = `${fmtSize(u.loaded)} of ${fmtSize(u.size)}`; });
    return;
  }
  box.dataset.sig = sig;
  box.hidden = false; box.dataset.n = total; box.classList.toggle('min', UI.upMin);
  box.innerHTML = `<div class="up-h"><b>${busy ? `Uploading ${done + 1} of ${total}` : `${total} ${total === 1 ? 'upload' : 'uploads'} complete`}</b>
      <button class="icon-btn sm" data-up-act="min" aria-label="${UI.upMin ? 'Expand' : 'Collapse'} uploads">${ic(UI.upMin ? 'chevU' : 'chevD')}</button>
      <button class="icon-btn sm" data-up-act="close" aria-label="${busy ? 'Cancel uploads' : 'Close'}">${ic('x')}</button></div>
    <div class="up-sub">To ${esc(folderLabel(UI.upTarget))} · held in this browser tab, nothing leaves your device</div>
    <div class="up-list">${UI.uploads.map((u) => `<div class="up-row ${u.state === 'done' ? 'done' : ''}" data-up="${u.id}" ${u.state === 'done' ? 'role="button" tabindex="0" title="Show file"' : ''}>${ic(kindOf(u.name, u.file.type), 'sm')}
      <div class="t"><b>${esc(u.name)}</b><span>${u.state === 'done' ? `${fmtSize(u.size)} · Done` : u.state === 'queued' ? `${fmtSize(u.size)} · Waiting` : `${fmtSize(u.loaded)} of ${fmtSize(u.size)}`}</span><div class="bar"><i style="width:${(u.loaded / (u.size || 1) * 100).toFixed(1)}%"></i></div></div>
      ${u.state === 'done' ? `<span class="ok">${ic('check2')}</span>` : `<button class="icon-btn sm" data-up-act="cancel" data-id="${u.id}" aria-label="Cancel ${esc(u.name)}">${ic('x')}</button>`}</div>`).join('')}</div>`;
}
$('#uploads').addEventListener('click', (e) => {
  const b = e.target.closest('[data-up-act]');
  if (b) {
    const a = b.dataset.upAct;
    if (a === 'min') { UI.upMin = !UI.upMin; drawUploads(); }
    else if (a === 'close') { const n = UI.uploads.filter((u) => u.state !== 'done').length; UI.uploads = []; drawUploads(); if (n) toast(`Canceled ${n} ${n === 1 ? 'upload' : 'uploads'}`); }
    else if (a === 'cancel') { const u = UI.uploads.find((x) => x.id === b.dataset.id); UI.uploads = UI.uploads.filter((x) => x !== u); drawUploads(); toast(`Canceled “${u.name}”`); }
    return;
  }
  const row = e.target.closest('.up-row.done');
  if (row) { const u = UI.uploads.find((x) => x.id === row.dataset.up); const x = u && it(u.itemId); if (!x || !live(x)) return toast('That file is no longer in Drive'); go('#/drive/' + x.parent); setTimeout(() => openFile(x.id), 40); }
});
async function entriesFromDrop(dt) {
  const out = [];
  const items = [...(dt.items || [])].filter((i) => i.kind === 'file');
  const entries = items.map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) return [...(dt.files || [])].map((file) => ({ file, path: [] }));
  const walk = async (entry, path) => {
    if (entry.isFile) { const file = await new Promise((res, rej) => entry.file(res, rej)); out.push({ file, path }); }
    else if (entry.isDirectory) {
      const reader = entry.createReader(); let batch;
      do { batch = await new Promise((res, rej) => reader.readEntries(res, rej)); for (const e of batch) await walk(e, [...path, entry.name]); } while (batch.length);
    }
  };
  for (const e of entries) await walk(e, []);
  return out;
}
function uploadMenu(at) {
  openMenu(at, [{ head: `Upload to ${folderLabel(uploadTarget())}` }, { label: 'Upload files', icon: 'upload', run: () => $('#pick-files').click() }, { label: 'Upload folder', icon: 'folderPlus', run: () => $('#pick-folder').click() }]);
}
$('#pick-photos').addEventListener('change', (e) => { startUploads([...e.target.files].map((file) => ({ file, path: [] }))); e.target.value = ''; });
$('#pick-files').addEventListener('change', (e) => { startUploads([...e.target.files].map((file) => ({ file, path: [] }))); e.target.value = ''; });
$('#pick-folder').addEventListener('change', (e) => { startUploads([...e.target.files].map((file) => ({ file, path: (file.webkitRelativePath || file.name).split('/').slice(0, -1) }))); e.target.value = ''; });

// ---------- Drag and drop ----------
let dragDepth = 0;
const isFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragstart', (e) => {
  const el = e.target.closest && e.target.closest('[data-drag]'); if (!el) return;
  UI.dragId = el.dataset.drag; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it(UI.dragId).name);
  el.classList.add('dragging'); closeMenu();
});
document.addEventListener('dragend', () => { UI.dragId = null; $$('.dragging, .drop-on').forEach((x) => x.classList.remove('dragging', 'drop-on')); });
document.addEventListener('dragover', (e) => {
  const t = e.target.closest && e.target.closest('[data-drop]');
  $$('.drop-on').forEach((x) => x !== t && x.classList.remove('drop-on'));
  if (UI.dragId) {
    if (t && (t.dataset.drop === 'trash' || canMoveTo(UI.dragId, t.dataset.drop))) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; t.classList.add('drop-on'); }
  } else if (isFiles(e)) {
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const ok = t && t.dataset.drop !== 'trash' && (t.dataset.drop === 'root' || (it(t.dataset.drop) && mine(it(t.dataset.drop))));
    if (ok) t.classList.add('drop-on');
    $('#drop-where').textContent = 'to ' + folderLabel(ok ? t.dataset.drop : uploadTarget());
  }
});
document.addEventListener('dragenter', (e) => { if (!UI.dragId && isFiles(e)) { dragDepth++; $('#drop-overlay').hidden = false; } });
document.addEventListener('dragleave', (e) => { if (!UI.dragId && isFiles(e)) { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('#drop-overlay').hidden = true; } });
document.addEventListener('drop', async (e) => {
  const t = e.target.closest && e.target.closest('[data-drop]');
  $$('.drop-on').forEach((x) => x.classList.remove('drop-on'));
  dragDepth = 0; $('#drop-overlay').hidden = true;
  if (UI.dragId) {
    e.preventDefault(); const id = UI.dragId; UI.dragId = null;
    if (!t) return;
    if (t.dataset.drop === 'trash') trash(id); else moveTo(id, t.dataset.drop);
  } else if (isFiles(e)) {
    e.preventDefault();
    const ok = t && t.dataset.drop !== 'trash' && (t.dataset.drop === 'root' || (it(t.dataset.drop) && mine(it(t.dataset.drop))));
    const target = ok ? t.dataset.drop : uploadTarget();
    startUploads(await entriesFromDrop(e.dataTransfer), target);
  }
});

// ---------- Settings ----------
const SECTIONS = [['general', 'General', 'user'], ['storage', 'Storage', 'disk'], ['sharing', 'Sharing', 'shared'], ['domains', 'Domains', 'globe'], ['connections', 'Connections (MCP)', 'plug'], ['appearance', 'Appearance', 'sun'], ['about', 'About & data', 'info']];
let SET = null;
function openSettings(sec = 'general') {
  closeMenu();
  if (SET) { SET.sec = sec; return drawSettings(); }
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="scrim"></div><div class="settings" role="dialog" aria-modal="true" aria-label="Settings"><nav class="settings-rail"></nav><div class="settings-pane"></div><button class="icon-btn settings-close" aria-label="Close settings">${ic('x')}</button></div>`;
  wrap.style.cssText = `position:relative;z-index:${100 + layers.length}`;
  $('#layer').appendChild(wrap);
  const close = () => { wrap.remove(); layers.splice(layers.findIndex((l) => l.settings), 1); SET = null; };
  layers.push({ close, el: wrap, settings: true });
  wrap.querySelector('.scrim').onclick = close; wrap.querySelector('.settings-close').onclick = close;
  SET = { wrap, sec, close };
  wrap.querySelector('.settings-rail').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (b) { SET.sec = b.dataset.sec; drawSettings(); } };
  wrap.querySelector('.settings-pane').addEventListener('click', settingsClick);
  wrap.querySelector('.settings-pane').addEventListener('change', settingsChange);
  drawSettings();
}
function savedPill() {
  saveCfg();
  if (!SET) return;
  let p = SET.wrap.querySelector('.saved-pill');
  if (!p) { p = document.createElement('div'); p.className = 'saved-pill'; p.setAttribute('role', 'status'); p.innerHTML = `${ic('check')}Saved on this device`; SET.wrap.querySelector('.settings').appendChild(p); }
  clearTimeout(p._t); p.style.opacity = 1; p._t = setTimeout(() => { p.style.opacity = 0; setTimeout(() => p.remove(), 250); }, 1600);
}
const tog = (key, on, extra = '') => `<button class="tog ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-tog="${key}" ${extra}></button>`;
const seg = (key, val, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button class="${val === v ? 'on' : ''}" data-seg="${key}" data-v="${v}" role="radio" aria-checked="${val === v}">${l}</button>`).join('')}</div>`;
function drawSettings() {
  const { wrap, sec } = SET;
  wrap.querySelector('.settings-rail').innerHTML = `<div class="sr-title">Settings</div>` + SECTIONS.map(([k, l, i]) => `<button class="nav ${k === sec ? 'sel' : ''}" data-sec="${k}" title="${l}">${ic(i)}<span class="lbl">${l}</span></button>`).join('');
  const pane = wrap.querySelector('.settings-pane');
  const keep = pane.dataset.sec === sec ? pane.scrollTop : 0;
  pane.dataset.sec = sec;
  pane.innerHTML = `<div class="pane-inner">${({ general: setGeneral, storage: setStorage, sharing: setSharing, domains: setDomains, connections: setConnections, appearance: setAppearance, about: setAbout })[sec]()}</div>`;
  pane.scrollTop = keep;
}
function setGeneral() {
  return `<h2>General</h2><p class="lede">Your profile and how Shelf opens.</p>
  <div class="set-group"><div class="identity"><span class="av s56">${esc(initials(CFG.name))}</span><div class="k"><b>${esc(CFG.name)}</b><span>${esc(S.me.email)} · sample account</span></div></div>
    <div class="set-row"><div class="k"><b>Display name</b><span>Shown in the sidebar and when you share</span></div><input class="inp inline" data-cfg="name" value="${esc(CFG.name)}" maxlength="60" aria-label="Display name"></div></div>
  <div class="set-group"><div class="set-group-title">Drive</div>
    <div class="set-row"><div class="k"><b>Start page</b><span>What opens when you launch Shelf</span></div>${seg('startPage', CFG.startPage, [['drive', 'My Drive'], ['photos', 'Photos']])}</div>
    <div class="set-row"><div class="k"><b>Default layout</b><span>Grid or list for files and folders</span></div>${seg('defaultLayout', CFG.defaultLayout, [['grid', 'Grid'], ['list', 'List']])}</div>
    <div class="set-row"><div class="k"><b>Show file extensions</b><span>Like .pdf and .jpg after file names</span></div>${tog('showExtensions', CFG.showExtensions)}</div>
    <div class="set-row"><div class="k"><b>Confirm before deleting forever</b><span>Ask first when you delete from Trash</span></div>${tog('confirmForever', CFG.confirmForever)}</div></div>`;
}
function breakdown() {
  const cats = [['Photos', '#4C8DFF', (x) => x.kind === 'image'], ['Videos', '#8DB6FF', (x) => x.kind === 'video'], ['Documents', '#ABABAB', (x) => ['pdf', 'doc', 'sheet', 'text'].includes(x.kind)], ['Music', '#6E6E6E', (x) => x.kind === 'audio'], ['Other', '#454545', () => true]];
  const files = all().filter((x) => mine(x) && x.type === 'file'); const seen = new Set();
  return cats.map(([n, c, f]) => { let s = 0; files.forEach((x) => { if (!seen.has(x.id) && f(x)) { seen.add(x.id); s += x.size || 0; } }); return { n, c, s }; });
}
function setStorage() {
  const u = used(); const b = breakdown();
  const trashSize = all().filter((x) => x.trashed && mine(x)).reduce((a, x) => a + (x.type === 'folder' ? folderSize(x.id) : x.size || 0), 0);
  const big = all().filter((x) => mine(x) && x.type === 'file' && live(x)).sort((a, c) => c.size - a.size).slice(0, 5);
  return `<h2>Storage</h2><p class="lede">Sample numbers: your files here are sample data.</p>
  <div class="set-group"><div class="storage-num"><b>${fmtSize(u)}</b><span>of 15 GB used · ${(u / QUOTA * 100).toFixed(0)}%</span></div>
    <div class="big-meter">${b.filter((x) => x.s).map((x) => `<i style="width:${(x.s / QUOTA * 100).toFixed(2)}%;background:${x.c}" title="${x.n}: ${fmtSize(x.s)}"></i>`).join('')}</div>
    <div class="legend">${b.map((x) => `<span><i style="background:${x.c}"></i>${x.n}<em>${fmtSize(x.s)}</em></span>`).join('')}</div></div>
  <div class="set-group"><div class="set-group-title">Largest files</div>
    ${big.map((x) => `<div class="set-row">${ic(x.kind, 'fi')}<div class="k"><b class="ell">${esc(x.name)}</b><span>${fmtSize(x.size)} · ${esc(whereLabel(x))}</span></div><button class="btn sm ghost" data-s="show" data-id="${x.id}">Show</button><button class="btn sm danger" data-s="trash" data-id="${x.id}">Move to Trash</button></div>`).join('')}</div>
  <div class="set-group"><div class="set-row"><div class="k"><b>Trash</b><span>${fmtSize(trashSize)} · items in Trash still count toward storage</span></div><button class="btn sm" data-s="empty" ${trashSize || all().some((x) => x.trashed && mine(x)) ? '' : 'disabled'}>Empty trash</button></div></div>`;
}
function setSharing() {
  const sharedByMe = all().filter((x) => mine(x) && live(x) && (x.shares.length || x.link === 'anyone'));
  return `<h2>Sharing</h2><p class="lede">Defaults for new shares, and everything you’ve shared. Sharing is sample-only for now: no invites are sent.</p>
  <div class="set-group">
    <div class="set-row"><div class="k"><b>Default permission</b><span>Used when you add people to a file or folder</span></div>${seg('defaultPerm', CFG.defaultPerm, [['view', 'Viewer'], ['edit', 'Editor']])}</div>
    <div class="set-row"><div class="k"><b>Link access for new items</b><span>Applies to folders you create and files you upload</span></div>${seg('defaultLink', CFG.defaultLink, [['restricted', 'Restricted'], ['anyone', 'Anyone with link']])}</div>
    <div class="set-row"><div class="k"><b>Share link address</b><span>${primaryDomain() ? `Links use ${esc(primaryDomain().domain)}` : 'Links use the Shelf address. Add a custom domain in Domains.'}</span></div><button class="btn sm" data-sec-go="domains">Domains</button></div></div>
  <div class="set-group"><div class="set-group-title">Shared by you · ${sharedByMe.length}</div>
    ${sharedByMe.length ? sharedByMe.map((x) => `<div class="set-row">${x.type === 'folder' ? folderIc(x.color) : ic(x.kind, 'fi')}<div class="k"><b class="ell">${esc(x.name)}</b><span>${[x.shares.length ? `${x.shares.length} ${x.shares.length === 1 ? 'person' : 'people'}` : '', x.link === 'anyone' ? 'Anyone with the link' : ''].filter(Boolean).join(' · ')}</span></div><button class="btn sm" data-s="share" data-id="${x.id}">Manage</button></div>`).join('') : '<div class="set-row"><div class="k"><span>You haven’t shared anything yet.</span></div></div>'}</div>`;
}
const HOST_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
function setDomains() {
  const ds = CFG.domains;
  return `<h2>Domains</h2><p class="lede">Use your own domain for share links, like files.yourname.com. Preview: no DNS is changed, and verification is simulated.</p>
  <div class="set-group"><div class="set-group-title">Add a domain</div>
    <div class="set-row stack"><div class="add-line"><input class="inp" id="dom-in" placeholder="files.example.com" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Domain"><button class="btn primary" data-s="dom-add">Add domain</button></div><div class="err" id="dom-err"></div></div></div>
  ${ds.length ? ds.map((d, i) => `<div class="set-group">
    <div class="set-row">${ic('globe')}<div class="k"><b>${esc(d.domain)}</b><span>Added ${fmtDate(d.added)}${d.status === 'verified' && d.primary ? ' · used for share links' : ''}</span></div>${d.status === 'verified' ? `<span class="chip ok">${ic('check', 'xs')}Verified</span>` : d.status === 'checking' ? '<span class="chip blue">Checking…</span>' : '<span class="chip warn">Not verified</span>'}<button class="icon-btn sm" data-s="dom-more" data-i="${i}" aria-label="Domain actions">${ic('more')}</button></div>
    ${d.status === 'verified' ? `<div class="set-row"><div class="k"><b>Use for share links</b><span>Copy link gives https://${esc(d.domain)}/s/…</span></div>${tog('primary', d.primary, `data-i="${i}"`)}</div>` : `
    <div class="set-row stack"><ol class="steps">
      <li><span class="num">1</span><div><b>Add a CNAME record</b><span>At your DNS provider, point the name to Shelf.</span>
        <div class="dns"><span class="h">Type</span><span class="h nm">Name</span><span class="h">Value</span><span class="h"></span>
          <code>CNAME</code><code class="nm">${esc(d.domain.split('.')[0])}</code><code title="joeynatale28-source.github.io">joeynatale28-source.github.io</code><button class="icon-btn sm" data-s="copy" data-v="joeynatale28-source.github.io" aria-label="Copy value">${ic('copy', 'sm')}</button></div></div></li>
      <li><span class="num">2</span><div><b>Add a TXT record to prove it’s yours</b><span>This lets Shelf confirm you own the domain.</span>
        <div class="dns"><span class="h">Type</span><span class="h nm">Name</span><span class="h">Value</span><span class="h"></span>
          <code>TXT</code><code class="nm">_shelf.${esc(d.domain.split('.')[0])}</code><code title="${esc(d.token)}">${esc(d.token)}</code><button class="icon-btn sm" data-s="copy" data-v="${esc(d.token)}" aria-label="Copy value">${ic('copy', 'sm')}</button></div></div></li>
      <li><span class="num">3</span><div><b>Verify</b><span>DNS changes can take a while to show up.</span><div style="margin-top:10px"><button class="btn sm primary" data-s="dom-verify" data-i="${i}" ${d.status === 'checking' ? 'disabled' : ''}>${d.status === 'checking' ? 'Checking DNS…' : 'Verify domain'}</button></div></div></li>
    </ol></div>`}</div>`).join('') : `<div class="set-group"><div class="set-row"><div class="k"><span>No custom domains yet. Share links use the Shelf address.</span></div></div></div>`}`;
}
function setConnections() {
  const cs = CFG.connections;
  return `<h2>Connections (MCP)</h2><p class="lede">Assistants you connect can use Shelf through MCP. Each one only gets the access you grant, you can revoke it any time, and everything it does is logged. Preview: sample connections, no real server yet.</p>
  <div class="set-group"><div class="set-group-title">Connected assistants</div>
    ${cs.length ? cs.map((c, i) => `<div class="conn">
      <div class="conn-h"><span class="av s40">${esc(initials(c.name))}</span><div class="k"><b>${esc(c.name)}</b><span>${c.status === 'revoked' ? `Revoked · ${fmtDate(c.revokedAt)}` : c.status === 'waiting' ? `Added ${fmtDate(c.added)} · waiting for first use` : `Connected ${fmtDate(c.added)} · last used ${fmtAgo(c.lastUsed)}`}</span></div>
        ${c.status === 'revoked' ? `<button class="btn sm" data-s="conn-remove" data-i="${i}">Remove</button>` : `<button class="btn sm danger" data-s="conn-revoke" data-i="${i}">Revoke</button>`}</div>
      ${c.status === 'revoked' ? '' : `<div class="grants">
        <div class="grant"><div class="k"><b>Read</b><span>See and search your files, folders and photos</span></div>${tog('read', c.grants.read, `data-i="${i}"`)}</div>
        <div class="grant"><div class="k"><b>Write</b><span>Create, rename, move and upload files</span></div>${tog('write', c.grants.write, `data-i="${i}"`)}</div></div>`}
    </div>`).join('') : '<div class="set-row"><div class="k"><span>No assistants connected.</span></div></div>'}
    <div class="set-row"><div class="k"><b>Add connection</b><span>Get a server address and setup key for an assistant</span></div><button class="btn sm primary" data-s="conn-add">${ic('plus')}Add connection</button></div></div>
  <div class="set-group"><div class="set-group-title">Activity log</div>
    ${CFG.log.slice().sort((a, b) => b.t - a.t).slice(0, 30).map((l) => `<div class="log-row"><span><b>${esc(l.who)}</b> · ${esc(l.text)}</span><time>${fmtDate(l.t)}</time></div>`).join('') || '<div class="log-row"><span>No activity yet.</span></div>'}</div>`;
}
function setAppearance() {
  return `<h2>Appearance</h2><p class="lede">Shelf uses the dark theme.</p>
  <div class="set-group"><div class="set-group-title">Theme</div><div class="theme-cards">
    <button class="theme-card sel" data-s="theme-dark" aria-pressed="true"><div class="tc-preview tc-dark"><div class="tc-side"><i class="tc-line a"></i><i class="tc-line"></i><i class="tc-line"></i></div><div class="tc-main"><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i></div></div><div class="tc-label">Dark <small>On</small></div></button>
    <button class="theme-card" disabled aria-disabled="true"><div class="tc-preview tc-light"><div class="tc-side"><i class="tc-line a"></i><i class="tc-line"></i><i class="tc-line"></i></div><div class="tc-main"><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i></div></div><div class="tc-label">Light <small>Later</small></div></button>
  </div></div>
  <div class="set-group">
    <div class="set-row"><div class="k"><b>Thumbnail size</b><span>Photo and file grids</span></div>${seg('thumbSize', CFG.thumbSize, [['comfortable', 'Large'], ['compact', 'Compact']])}</div>
    <div class="set-row"><div class="k"><b>Reduce motion</b><span>Turn off animations</span></div>${tog('reduceMotion', CFG.reduceMotion)}</div></div>`;
}
function setAbout() {
  const n = all().filter((x) => x.type === 'file' && mine(x)).length, up = all().filter((x) => x.uploaded).length;
  return `<h2>About & data</h2><p class="lede">Where your data lives in this preview.</p>
  <div class="set-group">
    <div class="set-row"><div class="k"><b>Shelf</b><span>Preview build · UI only</span></div><span class="v">v1 preview</span></div>
    <div class="set-row"><div class="k"><b>Files and photos</b><span>${n} files (${up} uploaded by you) held in this browser tab. Closing the tab clears uploads and changes.</span></div></div>
    <div class="set-row"><div class="k"><b>Settings</b><span>Saved on this device only</span></div></div>
    <div class="set-row"><div class="k"><b>Coming later</b><span>Real storage, sign-in, real sharing and the Shelf MCP server</span></div></div></div>
  <div class="set-group"><div class="set-group-title">Data</div>
    <div class="set-row"><div class="k"><b>Export settings</b><span>Download your settings as a JSON file</span></div><button class="btn sm" data-s="export">${ic('download')}Export</button></div>
    <div class="set-row"><div class="k"><b>Reset sample data</b><span>Restore the original sample files, photos and albums</span></div><button class="btn sm" data-s="reset-data">Reset</button></div>
    <div class="set-row"><div class="k"><b>Reset settings</b><span>Go back to the default settings</span></div><button class="btn sm danger" data-s="reset-cfg">Reset</button></div></div>`;
}
function applyCfg() {
  document.body.classList.toggle('compact', CFG.thumbSize === 'compact');
  document.body.classList.toggle('calm', !!CFG.reduceMotion);
}
function logAct(who, text) { CFG.log.push({ t: Date.now(), who, text }); }
function settingsChange(e) {
  const t = e.target;
  if (t.dataset.cfg === 'name') { const v = t.value.trim(); if (!v) { t.value = CFG.name; return toast('Name can’t be empty'); } CFG.name = v; renderSide(); drawSettings(); savedPill(); }
}
function settingsClick(e) {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.secGo) { SET.sec = t.dataset.secGo; return drawSettings(); }
  if (t.dataset.seg) {
    const k = t.dataset.seg, v = t.dataset.v; CFG[k] = v;
    if (k === 'defaultLayout') { UI.layout = v; render(); }
    if (k === 'thumbSize') applyCfg();
    drawSettings(); savedPill(); return;
  }
  if (t.dataset.tog) {
    const k = t.dataset.tog;
    if (k === 'read' || k === 'write') {
      const c = CFG.connections[+t.dataset.i]; c.grants[k] = !c.grants[k];
      logAct('You', `Turned ${c.grants[k] ? 'on' : 'off'} ${k === 'read' ? 'Read' : 'Write'} for ${c.name}`);
      if (!c.grants.read && !c.grants.write) toast(`${c.name} has no access now. Revoke it to disconnect fully.`);
    } else if (k === 'primary') {
      const d = CFG.domains[+t.dataset.i]; const on = !d.primary; CFG.domains.forEach((x) => { x.primary = false; }); d.primary = on;
      toast(on ? `Share links now use ${d.domain}` : 'Share links use the Shelf address');
    } else { CFG[k] = !CFG[k]; applyCfg(); if (k === 'showExtensions') render(); }
    drawSettings(); savedPill(); return;
  }
  const a = t.dataset.s; if (!a) return;
  const x = t.dataset.id && it(t.dataset.id);
  if (a === 'show') { SET.close(); go('#/drive/' + x.parent); setTimeout(() => flash(x.id), 60); }
  else if (a === 'trash') { trash(x.id); drawSettings(); }
  else if (a === 'empty') emptyTrash(() => SET && drawSettings());
  else if (a === 'share') shareDialog(x.id);
  else if (a === 'copy') copy(t.dataset.v, 'Copied');
  else if (a === 'dom-add') {
    const inp = $('#dom-in'), err = $('#dom-err'); const v = inp.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!HOST_RE.test(v)) { err.textContent = 'Enter a domain like files.example.com'; inp.classList.add('bad'); inp.focus(); return; }
    if (CFG.domains.some((d) => d.domain === v)) { err.textContent = 'That domain is already added'; return; }
    CFG.domains.push({ domain: v, status: 'pending', token: 'shelf-verify-' + Math.random().toString(36).slice(2, 10), added: Date.now(), primary: false });
    drawSettings(); savedPill(); toast(`Added ${v}. Follow the steps to verify it.`);
  }
  else if (a === 'dom-verify') {
    const d = CFG.domains[+t.dataset.i]; d.status = 'checking'; drawSettings();
    setTimeout(() => { d.status = 'verified'; if (!CFG.domains.some((y) => y.primary)) d.primary = true; saveCfg(); if (SET && SET.sec === 'domains') drawSettings(); toast(`${d.domain} is verified (simulated)`); }, 1400);
  }
  else if (a === 'dom-more') {
    const i = +t.dataset.i, d = CFG.domains[i];
    openMenu(t, [d.status === 'verified' && { label: 'Mark as not verified', icon: 'restore', run: () => { d.status = 'pending'; d.primary = false; drawSettings(); savedPill(); } }, { label: 'Remove domain', icon: 'trash', danger: true, run: () => confirmDialog({ title: 'Remove domain?', text: `Share links will stop using ${d.domain}.`, ok: 'Remove', run: () => { CFG.domains.splice(i, 1); drawSettings(); savedPill(); toast(`Removed ${d.domain}`); } }) }]);
  }
  else if (a === 'conn-revoke') {
    const c = CFG.connections[+t.dataset.i];
    confirmDialog({ title: `Revoke ${c.name}?`, text: `${c.name} will lose all access to Shelf right away. You can connect it again later.`, ok: 'Revoke', run: () => { c.status = 'revoked'; c.revokedAt = Date.now(); c.grants = { read: false, write: false }; logAct('You', `Revoked ${c.name}`); saveCfg(); drawSettings(); toast(`Revoked ${c.name}`); } });
  }
  else if (a === 'conn-remove') { const i = +t.dataset.i; const c = CFG.connections[i]; CFG.connections.splice(i, 1); logAct('You', `Removed ${c.name} from the list`); drawSettings(); savedPill(); }
  else if (a === 'conn-add') addConnection();
  else if (a === 'theme-dark') toast('Dark theme is on');
  else if (a === 'export') { saveBlob(new Blob([JSON.stringify(CFG, null, 2)], { type: 'application/json' }), 'shelf-settings.json'); toast('Exported shelf-settings.json'); }
  else if (a === 'reset-data') confirmDialog({ title: 'Reset sample data?', text: 'Your changes and uploads in this tab are replaced with the original sample files, photos and albums.', ok: 'Reset', run: () => { S = window.SHELF_SAMPLE(); save(); UI.uploads = []; drawUploads(); go('#/drive'); drawSettings(); toast('Sample data restored'); } });
  else if (a === 'reset-cfg') confirmDialog({ title: 'Reset settings?', text: 'All settings, domains and connections go back to their defaults.', ok: 'Reset', run: () => { CFG = window.SHELF_SETTINGS(); saveCfg(); applyCfg(); UI.layout = CFG.defaultLayout; render(); drawSettings(); toast('Settings reset'); } });
}
function addConnection() {
  const g = { read: true, write: false };
  openDialog({ title: 'Add connection', cls: 'wide', body: `<p>Connect an assistant or MCP client to Shelf. You choose what it can do, and can change or revoke it any time.</p>
    <label class="field-l" for="cn-name">Assistant name</label><input id="cn-name" class="inp" placeholder="e.g. Claude" autocomplete="off"><div class="err" id="cn-err"></div>
    <div class="group-t">Access</div>
    <div class="grant" style="border-top:0"><div class="k"><b>Read</b><span>See and search your files, folders and photos</span></div><button class="tog on" role="switch" aria-checked="true" data-g="read"></button></div>
    <div class="grant"><div class="k"><b>Write</b><span>Create, rename, move and upload files</span></div><button class="tog" role="switch" aria-checked="false" data-g="write"></button></div>`,
    foot: `<button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok>Continue</button>`,
    onMount: (d, close) => {
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; g[b.dataset.g] = !g[b.dataset.g]; b.classList.toggle('on', g[b.dataset.g]); b.setAttribute('aria-checked', g[b.dataset.g]); });
      const go2 = () => {
        const name = d.querySelector('#cn-name').value.trim();
        if (!name) { d.querySelector('#cn-err').textContent = 'Enter a name'; d.querySelector('#cn-name').classList.add('bad'); return; }
        if (!g.read && !g.write) { d.querySelector('#cn-err').textContent = 'Turn on Read or Write'; return; }
        const key = 'shk_' + Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
        const url = 'https://shelf.example/mcp';
        CFG.connections.push({ id: uid('c'), name, kind: 'Assistant', grants: { ...g }, added: Date.now(), lastUsed: Date.now(), status: 'waiting' });
        logAct('You', `Connected ${name} with ${[g.read && 'Read', g.write && 'Write'].filter(Boolean).join(' and ')}`);
        saveCfg(); if (SET) drawSettings();
        d.querySelector('.dlg-h h2').textContent = `Set up ${name}`;
        d.querySelector('.dlg-b').innerHTML = `<p>Add Shelf to ${esc(name)} as a custom MCP connector.</p>
          <ol class="steps"><li><span class="num">1</span><div><b>Server address</b><span>Paste this as the connector URL.</span><div class="copy-line"><code>${url}</code><button class="btn" data-c="${url}">${ic('copy')}Copy</button></div></div></li>
          <li><span class="num">2</span><div><b>Setup key</b><span>Paste this when ${esc(name)} asks for a key. It’s shown once.</span><div class="copy-line"><code>${key}</code><button class="btn" data-c="${key}">${ic('copy')}Copy</button></div></div></li>
          <li><span class="num">3</span><div><b>Approve</b><span>Shelf logs everything ${esc(name)} does. Revoke it any time in Settings → Connections.</span></div></li></ol>
          <p style="margin-top:16px;font-size:12.5px;color:var(--ink3)">Preview: the address and key are samples. The Shelf MCP server comes later.</p>`;
        d.querySelector('.dlg-f').innerHTML = `<button class="btn primary" data-done>Done</button>`;
        d.querySelector('[data-done]').onclick = close;
        d.querySelector('.dlg-b').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) copy(b.dataset.c, 'Copied'); };
        toast(`Added ${name}`);
      };
      d.querySelector('[data-ok]').onclick = go2;
      d.querySelector('#cn-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') go2(); });
    } });
}

// ---------- Global events ----------
const ACT = {
  side: () => document.body.classList.toggle('side-open'),
  layout: (b) => { UI.layout = b.dataset.v; renderContent(); },
  'new-folder': () => newFolder(),
  upload: (b) => uploadMenu(b),
  more: (b) => itemMenu(b.dataset.id, b),
  toggle: (b) => { const id = b.dataset.id; if (UI.q || UI.route.view !== 'drive') { UI.expanded.add(id); return go(id === 'root' ? '#/drive' : '#/drive/' + id); } UI.expanded.has(id) ? UI.expanded.delete(id) : UI.expanded.add(id); renderSide(); },
  settings: (b) => openSettings(b.dataset.sec),
  profile: (b) => openMenu(b, [{ head: S.me.email }, { label: 'Settings', icon: 'gear', run: () => openSettings('general') }, { label: 'Storage', icon: 'disk', run: () => openSettings('storage') }, { sep: true }, { label: 'Sign out', icon: 'signout', run: signOut }]),
  'upload-photos': () => $('#pick-photos').click(),
  'new-menu': (b) => openMenu(b, [{ head: `In ${folderLabel(uploadTarget())}` }, { label: 'New folder', icon: 'folderPlus', run: () => newFolder() }, { sep: true }, { label: 'Upload files', icon: 'upload', run: () => $('#pick-files').click() }, { label: 'Upload folder', icon: 'drive', run: () => $('#pick-folder').click() }]),
  'more-storage': () => { openSettings('storage'); toast('Preview: there are no storage plans yet. You can free up space from Largest files.'); },
  'sort-menu': (b) => openMenu(b, [{ head: 'Sort by' }, ...[['name', 'Name'], ['date', 'Date ' + dateWord().toLowerCase()], ['size', 'Size']].map(([k, l]) => ({ label: l, check: UI.sort.key === k, run: () => { if (UI.sort.key !== k) { UI.sort.key = k; UI.sort.dir = k === 'name' ? 1 : -1; } renderContent(); } })), { sep: true }, { label: 'Ascending', icon: 'chevU', check: UI.sort.dir > 0, run: () => { UI.sort.dir = 1; renderContent(); } }, { label: 'Descending', icon: 'chevD', check: UI.sort.dir < 0, run: () => { UI.sort.dir = -1; renderContent(); } }]),
  sort: (b) => { const k = b.dataset.k; if (UI.sort.key === k) UI.sort.dir *= -1; else { UI.sort.key = k; UI.sort.dir = k === 'name' ? 1 : -1; } renderContent(); },
  restore: (b) => restore(b.dataset.id),
  forever: (b) => forever(b.dataset.id),
  'empty-trash': () => emptyTrash(),
  'clear-search': () => { UI.q = ''; $('#q').value = ''; render(); },
  pick: (b) => { const id = b.dataset.id; UI.sel.has(id) ? UI.sel.delete(id) : UI.sel.add(id); renderContent(); },
  'sel-clear': () => { UI.sel.clear(); renderContent(); },
  'sel-album': (b) => albumMenu(b, [...UI.sel]),
  'sel-fav': () => { const ids = [...UI.sel]; const allFav = ids.every((i) => it(i).starred); ids.forEach((i) => { it(i).starred = !allFav; }); UI.sel.clear(); save(); render(); toast(allFav ? `Removed ${ids.length} from favorites` : `Added ${ids.length} to favorites`); },
  'sel-del': () => { const ids = [...UI.sel]; ids.forEach((i) => { it(i).trashed = true; it(i).trashedAt = Date.now(); }); UI.sel.clear(); save(); render(); toast(`Moved ${ids.length} ${ids.length === 1 ? 'photo' : 'photos'} to Trash`, () => { ids.forEach((i) => { it(i).trashed = false; }); save(); render(); }); },
  'sel-unalbum': () => { const a = S.albums.find((x) => x.id === UI.route.album); const ids = [...UI.sel]; a.photos = a.photos.filter((p) => !UI.sel.has(p)); UI.sel.clear(); save(); render(); toast(`Removed ${ids.length} from “${a.name}”`); },
  'new-album': () => newAlbum(),
  'album-add': (b) => addPhotosDialog(b.dataset.id),
  'album-menu': (b) => albumActions(b.dataset.id, b),
};
document.addEventListener('click', (e) => {
  if (menuEl && !e.target.closest('.menu') && menuEl._ev !== e) closeMenu();
  if (e.target.closest('#layer, .menu, #uploads')) return;
  const a = e.target.closest('[data-act]');
  if (a && ACT[a.dataset.act]) { e.preventDefault(); e.stopPropagation(); return ACT[a.dataset.act](a, e); }
  const g = e.target.closest('[data-go]');
  if (g) { if (UI.q) { UI.q = ''; $('#q').value = ''; } return go(g.dataset.go); }
  const ph = e.target.closest('[data-photo]');
  if (ph) {
    const id = ph.dataset.photo;
    if (UI.sel.size) { UI.sel.has(id) ? UI.sel.delete(id) : UI.sel.add(id); return renderContent(); }
    const list = photoList(UI.route); return openViewer(list.map((x) => x.id), list.findIndex((x) => x.id === id), { album: UI.route.tab === 'album' ? UI.route.album : null });
  }
  const o = e.target.closest('[data-open]');
  if (o) openItem(o.dataset.open);
});
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('#layer')) return;
  const t = e.target.closest('[data-ctx]'); if (!t) return;
  e.preventDefault();
  if (t.dataset.photo) { const x = it(t.dataset.ctx); return openMenu({ x: e.clientX, y: e.clientY }, [
    { label: 'Open', icon: 'eye', run: () => t.click() }, { label: x.starred ? 'Remove from favorites' : 'Add to favorites', icon: 'heart', run: () => star(x.id) },
    { label: 'Add to album', icon: 'album', run: () => albumMenu({ x: e.clientX, y: e.clientY }, [x.id]) }, { label: 'Share', icon: 'share', run: () => shareDialog(x.id) },
    { label: 'Download', icon: 'download', run: () => download(x.id) }, { sep: true }, { label: 'Move to Trash', icon: 'trash', danger: true, run: () => trash(x.id) }]); }
  itemMenu(t.dataset.ctx, { x: e.clientX, y: e.clientY });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (menuEl) return closeMenu();
    if (layers.length) return layers[layers.length - 1].close();
    if (document.body.classList.contains('side-open')) return document.body.classList.remove('side-open');
    if (UI.sel.size) { UI.sel.clear(); return renderContent(); }
  }
  if (V && layers[layers.length - 1] && layers[layers.length - 1].viewer) { if (e.key === 'ArrowLeft') stepViewer(-1); if (e.key === 'ArrowRight') stepViewer(1); }
  if (e.key === '/' && !e.target.closest('input, textarea') && !layers.length) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Enter' && e.target.matches('[role="button"]:not(button)')) e.target.click();
});
document.addEventListener('scroll', (e) => { if (menuEl && !(e.target.closest && e.target.closest('.menu'))) closeMenu(); }, true);
addEventListener('resize', closeMenu);
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('broken', 'loaded'); }, true);
document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('loaded'); }, true);
// Images that finished before the listener saw them (cache) still get marked
new MutationObserver(() => { $$('#content img:not(.loaded)').forEach((im) => { if (im.complete && im.naturalWidth) im.classList.add('loaded'); }); }).observe($('#content'), { childList: true, subtree: true });
$('#side-scrim').onclick = () => document.body.classList.remove('side-open');
addEventListener('hashchange', route);

// ---------- Sign out (preview: no real account, so this only shows the signed-out screen) ----------
function signOut() {
  closeMenu(); layers.slice().reverse().forEach((l) => l.close());
  const el = document.createElement('div'); el.className = 'signed-out'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Signed out');
  el.innerHTML = `<div class="so-card"><span class="brand-mark">${'<svg class="svg" viewBox="0 0 24 24"><path d="M5 8h14M5 12h14M5 16h9"/></svg>'}</span><h1>You’re signed out</h1><p>This is a preview, so there’s no real account yet. Sign-in comes later.</p><button class="btn primary" data-so>Sign back in as ${esc(CFG.name)}</button></div>`;
  document.body.appendChild(el);
  el.querySelector('[data-so]').onclick = () => { el.remove(); toast(`Signed in as ${CFG.name}`); };
  setTimeout(() => el.querySelector('[data-so]').focus(), 30);
}

// ---------- Start ----------
buildToolbar(); applyCfg(); route();
})();

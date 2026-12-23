/* Shelf — app shell, Drive, Photos, sharing, uploads and settings.
   Backed by Supabase project "main" (shared with Daylight: one login, email or Google): Postgres with Row Level Security and private Storage buckets.
   Only the publishable key is in the browser; every read and write is checked by RLS on the server.
   Settings (layout, theme, sharing defaults, view) are saved to your account (shelf_user_settings) and cached on the device. */
(() => {
'use strict';

// ---------- Utilities ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p = 'u') => p + Math.random().toString(36).slice(2, 9);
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
  key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".6" fill="currentColor"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  monitor: '<rect x="2.5" y="3.5" width="19" height="13" rx="2"/><path d="M8 20.5h8M12 16.5v4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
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
  slides: '<rect x="3.5" y="5" width="17" height="11.5" rx="2"/><path d="M12 16.5V20M8.5 20h7M8 9.5h5M8 12.5h8"/>',
  zip: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M10 5h1M10 8h1M10 11h1M10 14h1v3h-1z"/>',
  signout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.4 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  full: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  unfull: '<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>',
  check2: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  chevUD: '<path d="m7 9 5-5 5 5"/><path d="m7 15 5 5 5-5"/>',
  collapse: '<path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/>', expand: '<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>',
  dotsV: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
  fitW: '<path d="M4 5v14M20 5v14M7.5 12h9M10 9.5 7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5"/>',
  fitP: '<rect x="6" y="3.5" width="12" height="17" rx="2"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/>',
  print: '<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/>',
};
// The Shelf logo: books on a shelf, on the horizon line all three apps share (assets/shelf-logo-light.svg and -dark.svg, same shapes). Drawn inline so it follows the theme at once and
// never waits for a file: black on Light, white on Dark, no background. logoMark(24) sets a size; without one CSS decides.
const logoMark = (size) => `<svg class="shelf-mark" viewBox="0 0 512 512" aria-hidden="true"${size ? ` width="${size}" height="${size}"` : ""}><path d="M96 120a8 8 0 0 1 8-8h64a8 8 0 0 1 8 8v216H96z"/><path d="M196 184a8 8 0 0 1 8-8h48a8 8 0 0 1 8 8v152h-64z"/><path d="M274 159a8 8 0 0 1 5-10l59-20a8 8 0 0 1 10 5l66 202h-81z"/><rect x="64" y="368" width="384" height="24"/></svg>`;
const ic = (name, cls = '') => `<svg class="svg ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.file}</svg>`;
const folderIc = (color, cls = 'fi') => `<svg class="svg ${cls} fold" viewBox="0 0 24 24" aria-hidden="true"${color ? ` style="--fc:${color}"` : ''}><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z" fill="currentColor" fill-opacity=".22"/></svg>`;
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
const fmtDay2 = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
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
// Your own avatar: the profile picture when you have one, otherwise the initials as before
const meAv = (cls, text) => S.me.avatarUrl ? `<span class="av ${cls} pic"><img src="${S.me.avatarUrl}" alt=""></span>` : `<span class="av ${cls}">${esc(text != null ? text : initials(S.me.name))}</span>`;

// ---------- Backend (Supabase) ----------
// The publishable (anon) key is meant for browsers: it can only do what RLS allows a signed-in user.
const SB_URL = 'https://pqnhcxtbaadzchtfufit.supabase.co'; // Supabase project "main", shared with Daylight (one login)
const SB_KEY = 'sb_publishable_EVGoFIpADuC6-F45xA6k7w_xefMOzvC';
const BUCKET = 'shelf-files'; // every Shelf table, function and bucket on main is prefixed shelf_ / shelf-
const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, experimental: { passkey: true } } }); // passkeys as in Daylight (same project, same account)
const errMsg = (e) => { const m = (e && (e.message || e.error_description || e.error)) || String(e || 'Something went wrong'); return /Failed to fetch|NetworkError|Load failed/i.test(m) ? 'Can’t reach Shelf right now. Check your connection.' : m; };
const fail = (e, what) => { console.warn(what, e); toast(`${what ? what + ': ' : ''}${errMsg(e)}`); };
// Every database write bumps WGEN when it starts and when it ends. A background refresh that overlapped a write is
// thrown away (and retried), so it can never paint the page from data read before your change landed.
let WGEN = 0, INFLIGHT = 0;
const isWrite = (p) => !!p && typeof p.method === 'string' && !/^(GET|HEAD)$/.test(p.method) && !(p.url && /\/(rpc\/|shelf_user_settings|shelf_file_thumbs)/.test(String(p.url)));
async function q(p) {
  const w = isWrite(p); if (w) { WGEN++; INFLIGHT++; }
  try { const { data, error } = await p; if (error) throw error; return data; }
  finally { if (w) { INFLIGHT--; WGEN++; } }
}

// ---------- State ----------
const SET_KEY = 'shelf.settings.v1';
let S = { items: {}, albums: [], people: {}, me: { id: null, email: '', name: '' }, usage: { bytes: 0, quota: 15 * GB } }, CFG;
let ME = null; // auth user
// Settings belong to the account: the copy in Supabase (user_settings) is the real one, and the most recent
// change wins. This device keeps a cache only so the theme paints before sign-in finishes.
const SYNC_KEY = 'shelf.settings.sync.v1';
function cleanCfg(src) {
  const def = window.SHELF_SETTINGS();
  if (src && typeof src === 'object') Object.keys(def).forEach((k) => { if (k in src && typeof src[k] === typeof def[k]) def[k] = src[k]; });
  // Only known settings are kept: older builds stored sample domains and connections here.
  if (!['light', 'dark', 'system'].includes(def.theme)) def.theme = 'dark';
  if (typeof def.lookAt !== 'number' || !(def.lookAt >= 0)) def.lookAt = 0;
  if (!/^#[0-9A-Fa-f]{6}$/.test(def.accent || '')) def.accent = '#4C8DFF';
  if (!['grid', 'list'].includes(def.defaultLayout)) def.defaultLayout = 'grid';
  if (!['drive', 'photos'].includes(def.startPage)) def.startPage = 'drive';
  if (![0, 30, 60, 90].includes(def.trashDays)) def.trashDays = 0;
  return def;
}
function loadSettings() { try { return cleanCfg(JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { return cleanCfg({}); } }
let SYNC = { uid: null, at: null, pending: false, localAt: 0, view: null };
try { const raw = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); if (raw && typeof raw === 'object') SYNC = { ...SYNC, ...raw }; } catch (e) {}
function save() {} // data lives on the server; kept so callers read the same
function saveCfg() { try { localStorage.setItem(SET_KEY, JSON.stringify(CFG)); localStorage.setItem(SYNC_KEY, JSON.stringify(SYNC)); } catch (e) {} }
CFG = loadSettings(); saveCfg();

// Last-known profile, storage and counts for this device, so a reload paints real values at once
// (never placeholder text) and swaps in fresh numbers quietly. Cleared on sign-out.
const BOOT_KEY = 'shelf.boot.v1';
let BOOT = null;
try { BOOT = JSON.parse(localStorage.getItem(BOOT_KEY) || 'null'); if (!BOOT || typeof BOOT !== 'object' || typeof BOOT.uid !== 'string') BOOT = null; } catch (e) { BOOT = null; }
let bootT = null;
function saveBoot(now) {
  clearTimeout(bootT);
  const write = () => { if (!S.me.id || !UI.loaded) return; try { localStorage.setItem(BOOT_KEY, JSON.stringify(BOOT)); } catch (e) { /* full storage: drop the cached shapes and try once more */ try { BOOT.shapes = {}; localStorage.setItem(BOOT_KEY, JSON.stringify(BOOT)); } catch (er) {} } };
  if (!S.me.id || !UI.loaded) return;
  const prev = BOOT && BOOT.uid === S.me.id ? BOOT : { shapes: {} };
  BOOT = { ...prev, uid: S.me.id, name: S.me.name, email: S.me.email, bytes: S.usage.bytes, quota: S.usage.quota, counts: sideCounts(), shapes: prev.shapes || {} };
  if (now) write(); else bootT = setTimeout(write, 400);
}
// The session supabase-js keeps on this device (read synchronously, only to decide what to paint first)
function storedUid() { try { const s = JSON.parse(localStorage.getItem('sb-pqnhcxtbaadzchtfufit-auth-token') || 'null'); return (s && s.user && s.user.id) || (s && s.currentSession && s.currentSession.user && s.currentSession.user.id) || null; } catch (e) { return null; } }

const UI = {
  route: { view: 'drive', id: 'root' }, q: '', layout: CFG.defaultLayout || 'grid',
  sorts: { drive: { key: 'name', dir: 1 }, shared: { key: 'date', dir: -1 }, starred: { key: 'name', dir: 1 }, recent: { key: 'date', dir: -1 }, trash: { key: 'date', dir: -1 }, search: { key: 'name', dir: 1 } },
  expanded: new Set(['root']), sel: new (class extends Set { clear() { super.clear(); if (typeof UI !== 'undefined') UI.selMode = false; } })(), selMode: false,
  uploads: [], upMin: false, dragId: null, loaded: false,
  albumSort: {}, covers: {}, // per album: photo order ('new' | 'old' | 'added') and the chosen cover photo (synced with Settings)
};

// One sort control per section; the Sort button and list headers share it
Object.defineProperty(UI, 'sort', { get() { const k = searching() ? 'search' : UI.route.view; return UI.sorts[k] || (UI.sorts[k] = { key: 'name', dir: 1 }); } });

// ---------- Model ----------
const it = (id) => S.items[id];
// Drive and Photos are separate libraries. all() is Drive only; Photos has its own list.
const every = () => Object.values(S.items);
const all = () => every().filter((x) => x.lib !== 'photos');
const allPhotos = () => every().filter((x) => x.lib === 'photos');
const kids = (id) => all().filter((x) => x.parent === id);
const mine = (x) => !!x && x.owner === S.me.id;
const albumOf = (id) => S.albums.find((a) => a.id === id);
const ownAlbum = (a) => !!a && a.owner === S.me.id;
const canEditAlbum = (a) => ownAlbum(a) || (!!a && a.myPerm === 'edit');
function isGone(x) { let c = x; let guard = 0; while (c && guard++ < 64) { if (c.trashed) return true; c = S.items[c.parent]; } return false; }
const live = (x) => x && !isGone(x) && !x.removed;
function chain(id) { const out = []; let c = it(id); let g = 0; while (c && g++ < 64) { out.unshift(c); c = it(c.parent); } return out; }
function isInside(id, ancestorId) { let c = it(id); let g = 0; while (c && g++ < 64) { if (c.id === ancestorId) return true; c = it(c.parent); } return false; }
const person = (id) => S.people[id] || { name: '', email: '' };
const personName = (id) => person(id).name || person(id).email || 'Someone';
const ownerLabel = (x) => mine(x) ? 'Me' : personName(x.owner);
// Long names wrap at their own separators (after _ - . and spaces), not in the middle of a word
const nameBreaks = (n) => esc(n).replace(/([_\-.])(?=[^\s])/g, '$1<wbr>');
function displayName(x) {
  if (x.type === 'folder' || CFG.showExtensions) return x.name;
  const i = x.name.lastIndexOf('.'); return i > 0 ? x.name.slice(0, i) : x.name;
}
function folderSize(id) { return kids(id).filter((x) => !x.trashed).reduce((a, x) => a + (x.type === 'folder' ? folderSize(x.id) : x.size || 0), 0); }
// Live Photos: an iPhone sends the still and a short .MOV with the same name. The .MOV is the still's motion, not a
// separate video: it's left out of grids, covers and counts (the file itself stays, and Download still gives it).
// Exact copies (the same bytes, whatever their names) get a Duplicate badge and a review page; only files of the same
// size are ever compared, by SHA-256 of their contents (see metaPump), so this costs nothing for a normal library.
const baseOf = (n) => String(n || '').replace(/\.[^.]+$/, '').toLowerCase();
let PMEMO = { key: '', stills: new Set(), dups: new Set(), groups: [] };
function photoMeta() {
  if (PMEMO.key === 'ok' && PMEMO.items === S.items && PMEMO.mv === PMETA_V) return PMEMO; // reset by every redraw (renderContent)
  const ps = allPhotos(), key = 'ok';
  const stills = new Set(), dups = new Set(), bySha = new Map();
  ps.forEach((x) => { if (x.kind === 'image' && live(x)) stills.add(x.owner + '/' + baseOf(x.name)); });
  // Same bytes (SHA-256), or the same picture: thumbnails whose fingerprints (dHash) differ by at most 2 of 64 bits and
  // that were taken in the same second, or have no capture time and nearly the same file size (a copy re-saved by an app)
  const mineLive = ps.filter((x) => live(x) && mine(x)), parent = new Map(), find = (id) => { while (parent.get(id) !== id) id = parent.get(id); return id; };
  mineLive.forEach((x) => parent.set(x.id, x.id));
  const join = (a, b) => { const A = find(a.id), B = find(b.id); if (A !== B) parent.set(B, A); };
  mineLive.forEach((x) => { const m = PMETA.get(x.id); if (!m || !m.sha) return; const k = x.size + '/' + m.sha; const g = bySha.get(k); if (g) join(g, x); else bySha.set(k, x); });
  const fp = mineLive.filter((x) => (PMETA.get(x.id) || {}).ph);
  for (let i = 0; i < fp.length; i++) for (let j = i + 1; j < fp.length; j++) {
    const a = fp[i], b = fp[j]; if (a.kind !== b.kind) continue; const ma = PMETA.get(a.id), mb = PMETA.get(b.id);
    if (ham(ma.ph, mb.ph) > 2) continue;
    const sameTime = ma.taken && mb.taken && Math.abs(ma.taken - mb.taken) < 1500, noTime = !ma.taken && !mb.taken && Math.abs(a.size - b.size) <= Math.max(a.size, b.size) * 0.01;
    if (sameTime || noTime) join(a, b);
  }
  const byRoot = new Map(); mineLive.forEach((x) => { const r = find(x.id); (byRoot.get(r) || byRoot.set(r, []).get(r)).push(x); });
  // The first one added stays the "original"; the later copies are the duplicates
  const groups = [...byRoot.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => (a.created || a.modified) - (b.created || b.modified) || (a.id < b.id ? -1 : 1)));
  groups.forEach((g) => g.slice(1).forEach((x) => dups.add(x.id)));
  PMEMO = { key, items: S.items, mv: PMETA_V, stills, dups, groups }; return PMEMO;
}
const isCompanion = (x) => !!x && x.kind === 'video' && x.lib === 'photos' && photoMeta().stills.has(x.owner + '/' + baseOf(x.name));
const isDup = (x) => photoMeta().dups.has(x.id);
const ham = (a, b) => { let n = 0; for (let i = 0; i < 16; i++) { let v = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (v) { n += v & 1; v >>= 1; } } return n; };
// 64-bit difference hash of a picture's thumbnail: 9×8 grey pixels, one bit per left/right brightness step
async function dhash(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const c = document.createElement('canvas'); c.width = 9; c.height = 8; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, 9, 8); bmp.close && bmp.close(); const d = g.getImageData(0, 0, 9, 8).data; let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const i = (y * 9 + x) * 4, L = d[i] * 3 + d[i + 1] * 6 + d[i + 2], R = d[i + 4] * 3 + d[i + 5] * 6 + d[i + 6]; bits += L > R ? '1' : '0'; }
  let hex = ''; for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16); return hex;
}
// When a photo was taken (from its own EXIF / QuickTime data), else when it was uploaded
const shot = (x) => (PMETA.get(x.id) || {}).taken || x.created || x.modified;
const hasTaken = (x) => !!(PMETA.get(x.id) || {}).taken;
const photos = () => allPhotos().filter((x) => mine(x) && live(x) && !isCompanion(x)).sort((a, b) => shot(b) - shot(a) || (a.id < b.id ? -1 : 1));
// A name a phone or an export tool made up (a UUID or a long hex string) says nothing: Shelf offers to rename it
const isGenName = (n) => /^(?:[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}|[0-9a-f]{24,})(?:\.[a-z0-9]{1,5})?$/i.test(String(n || '').trim());
function suggestName(x) {
  const ext = x.name.includes('.') ? x.name.slice(x.name.lastIndexOf('.')) : '';
  const m = PMETA.get(x.id) || {}, t = m.taken || x.created || x.modified, d = new Date(t), p = (n) => String(n).padStart(2, '0');
  const word = x.kind === 'video' ? 'Video' : x.lib === 'photos' || x.kind === 'image' ? 'Photo' : (KIND_LABEL[x.kind] || 'File');
  return `${word} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}${ext.toLowerCase()}`;
}

// ---------- Files with no extension: what they really are, from their first bytes ----------
// "Contract" with no .pdf, a PNG saved as "Logo": the name and the stored type (application/octet-stream) say nothing,
// so Shelf reads the first 4 KB once (range request), remembers the answer on this device, and previews them properly.
const SNIFF_KEY = 'shelf.sniff.v1', SNIFF = new Map(); let sniffRun = false;
try { const j = JSON.parse(localStorage.getItem(SNIFF_KEY) || '{}'); Object.keys(j).forEach((k) => SNIFF.set(k, j[k])); } catch (e) {}
const needsSniff = (x) => x.type === 'file' && !/\.[a-z0-9]{1,6}$/i.test(x.name) && (!x.mime || x.mime === 'application/octet-stream') && x.size > 0;
function sniffBytes(b, text) {
  const has = (sig, at = 0) => sig.every((v, i) => b[at + i] === v);
  if (has([0x25, 0x50, 0x44, 0x46])) return { kind: 'pdf', label: 'PDF' };
  if (has([0x89, 0x50, 0x4e, 0x47])) return { kind: 'image', label: 'PNG image', mime: 'image/png' };
  if (has([0xff, 0xd8, 0xff])) return { kind: 'image', label: 'JPEG image', mime: 'image/jpeg' };
  if (has([0x47, 0x49, 0x46, 0x38])) return { kind: 'image', label: 'GIF image', mime: 'image/gif' };
  if (has([0x52, 0x49, 0x46, 0x46]) && has([0x57, 0x45, 0x42, 0x50], 8)) return { kind: 'image', label: 'WebP image', mime: 'image/webp' };
  if (has([0x66, 0x74, 0x79, 0x70], 4)) { const brand = String.fromCharCode(...b.slice(8, 12)); return /hei|mif|avi/.test(brand) ? { kind: 'image', label: 'HEIC image' } : { kind: 'video', label: 'Video' }; }
  if (has([0x50, 0x4b, 0x03, 0x04])) {
    if (/word\//.test(text)) return { kind: 'doc', fmt: 'docx', label: 'Word document' };
    if (/xl\//.test(text)) return { kind: 'sheet', fmt: 'xlsx', label: 'Excel spreadsheet' };
    if (/ppt\//.test(text)) return { kind: 'slides', fmt: 'pptx', label: 'PowerPoint presentation' };
    return { kind: 'zip', label: 'ZIP archive' };
  }
  if (/^<roblox[!\s]/.test(text)) return { kind: 'file', label: 'Roblox place file', why: 'Roblox place files open in Roblox Studio.' };
  if (/^\{\\rtf/.test(text)) return { kind: 'doc', fmt: 'rtf', label: 'Rich Text document' };
  if (/^\s*(<!doctype html|<html)/i.test(text)) return { kind: 'text', label: 'HTML' };
  const printable = b.slice(0, 1024).every((c) => c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127) || c >= 128);
  if (printable) return { kind: 'text', label: 'Text' };
  return { kind: 'file', label: 'File' };
}
async function sniffPump() {
  if (sniffRun) return; sniffRun = true;
  try {
    const list = every().filter((x) => needsSniff(x) && live(x) && !SNIFF.has(x.id)); let changed = false;
    for (const x of list) {
      try {
        const u = await signedUrl(x); const r = await fetch(u, { headers: { Range: 'bytes=0-4095' } }); if (!r.ok) continue;
        const b = new Uint8Array(await r.arrayBuffer()).slice(0, 4096), res = sniffBytes(b, new TextDecoder('latin1').decode(b));
        SNIFF.set(x.id, res); x.kind = res.kind; changed = true;
      } catch (e) {}
    }
    if (changed) { try { localStorage.setItem(SNIFF_KEY, JSON.stringify(Object.fromEntries([...SNIFF].slice(-2000)))); } catch (e) {} if (UI.loaded && !menuEl) renderContent(); if (V) drawViewer(); }
  } finally { sniffRun = false; }
}

// ---------- Photo details (capture date, camera, place) and duplicate fingerprints ----------
// Read once per photo from the file itself (media-meta.js, a few KB by range request), kept on this device, and saved to
// the account (shelf_file_thumbs.taken_at / meta / sha256) when the server has those columns, so every device has them.
const PMETA_KEY = 'shelf.meta.v1', PMETA = new Map(); let PMETA_V = 0, metaCols = null, metaRun = false, metaT = null;
try { const j = JSON.parse(localStorage.getItem(PMETA_KEY) || '{}'); Object.keys(j).forEach((k) => PMETA.set(k, j[k])); } catch (e) {}
function metaSave() { clearTimeout(metaT); metaT = setTimeout(() => { try { localStorage.setItem(PMETA_KEY, JSON.stringify(Object.fromEntries([...PMETA].slice(-5000)))); } catch (e) {} }, 400); }
function metaFromRow(r) {
  if (!r || (!r.taken_at && !r.meta && !r.sha256)) return;
  const m = { ...(r.meta && typeof r.meta === 'object' ? r.meta : {}), v: 1 };
  if (r.taken_at) m.taken = Date.parse(r.taken_at); if (r.sha256) m.sha = r.sha256;
  const had = PMETA.get(r.file_id); if (had && had.sha && !m.sha) m.sha = had.sha;
  PMETA.set(r.file_id, m);
}
let metaRedrawT = null;
function metaChanged() {
  PMETA_V++; metaSave();
  clearTimeout(metaRedrawT);
  metaRedrawT = setTimeout(() => { if (!UI.loaded || menuEl || document.querySelector('#layer .dialog')) return; const v = UI.route.view; if (v === 'photos' || v === 'starred' || (v === 'recent')) renderContent(); if (V && V.info) drawViewer(); }, 700);
}
async function metaSaveServer(id) {
  if (!metaCols || !TH.has(id)) return; const m = PMETA.get(id); if (!m) return; const x = it(id); if (!x || !mine(x)) return;
  const { taken, sha, v, ...rest } = m;
  try { await q(sb.from('shelf_file_thumbs').update({ taken_at: taken ? new Date(taken).toISOString() : null, meta: rest, ...(sha ? { sha256: sha } : {}) }).eq('file_id', id)); } catch (e) { console.warn('photo details', e); }
}
async function metaPump() {
  if (metaRun || !UI.loaded || !window.ShelfMeta) return; metaRun = true;
  try {
    const ps = allPhotos().filter((x) => mine(x) && live(x) && (x.kind === 'image' || x.kind === 'video'));
    const need = ps.filter((x) => !PMETA.has(x.id) || !PMETA.get(x.id).v);
    let changed = 0;
    const work = async (x) => {
      try { const u = await signedUrl(x); const m = await ShelfMeta.read(u, { name: x.name, mime: x.mime }); PMETA.set(x.id, { ...m, v: 1 }); }
      catch (e) { PMETA.set(x.id, { v: 1, err: 1 }); }
      changed++; metaSaveServer(x.id);
      if (changed % 12 === 0) metaChanged();
    };
    for (let i = 0; i < need.length; i += 4) await Promise.all(need.slice(i, i + 4).map(work));
    // Picture fingerprints from the thumbnails (already on this device or one small download each)
    for (const x of ps) { const m = PMETA.get(x.id); if (!m || m.ph || m.phErr) continue; try { m.ph = await dhash(await thumbUrl(x)); } catch (e) { m.phErr = 1; } PMETA.set(x.id, m); changed++; if (changed % 24 === 0) metaChanged(); }
    // Same size is the only way two files can be byte-for-byte identical: confirm those (and only those) by their contents
    const bySize = new Map(); ps.forEach((x) => { (bySize.get(x.size) || bySize.set(x.size, []).get(x.size)).push(x); });
    for (const g of bySize.values()) {
      if (g.length < 2) continue;
      for (const x of g) { const m = PMETA.get(x.id) || { v: 1 }; if (m.sha || x.size > 300 * MB) continue; try { m.sha = await ShelfMeta.hash(await signedUrl(x)); PMETA.set(x.id, m); changed++; metaSaveServer(x.id); } catch (e) {} }
    }
    if (changed) metaChanged();
  } finally { metaRun = false; }
}
const used = () => S.usage.bytes || 0;
function canEdit(x) { if (mine(x)) return true; let c = x, g = 0; while (c && g++ < 64) { if (c.myPerm) return c.myPerm === 'edit'; c = it(c.parent); } return false; }
const dbParent = (p) => (p === 'root' || !p ? null : p);

// ---------- Load from the server ----------
const ms = (t) => (t ? new Date(t).getTime() : 0);
function fromFolder(r) {
  return { id: r.id, type: 'folder', name: r.name, owner: r.owner, parentDb: r.parent_id, color: r.color, starred: r.starred, trashed: !!r.trashed_at, trashedAt: ms(r.trashed_at), modified: ms(r.updated_at), shares: [], link: 'restricted', linkPerm: 'view' };
}
function fromFile(r) {
  return { id: r.id, type: 'file', name: r.name, owner: r.owner, uploadedBy: r.uploaded_by, created: ms(r.created_at), parentDb: r.folder_id, size: Number(r.size) || 0, mime: r.mime, kind: (SNIFF.get(r.id) || {}).kind || kindOf(r.name, r.mime), path: r.storage_path, lib: r.library === 'photos' ? 'photos' : 'drive', w: r.width, h: r.height, starred: r.starred, trashed: !!r.trashed_at, trashedAt: ms(r.trashed_at), modified: ms(r.updated_at), shares: [], link: 'restricted', linkPerm: 'view' };
}
let loadSeq = 0;
async function loadAll() {
  const seq = ++loadSeq, g0 = WGEN, guard = UI.loaded;
  const [folders, files, shares, swm, profiles, usage, albums, aphotos, thumbs] = await Promise.all([
    q(sb.from('shelf_folders').select('*')),
    q(sb.from('shelf_files').select('*').eq('ready', true)),
    q(sb.from('shelf_shares').select('id,file_id,folder_id,album_id,kind,grantee_email,grantee_id,permission,token,created_at').eq('owner', S.me.id)),
    q(sb.rpc('shelf_shared_with_me')),
    q(sb.from('shelf_profiles').select('id,email,display_name,avatar_path,avatar_updated_at')),
    q(sb.from('shelf_storage_usage').select('bytes,quota').eq('user_id', S.me.id).maybeSingle()),
    q(sb.from('shelf_albums').select('id,name,created_at,owner,starred').order('created_at', { ascending: false })),
    q(sb.from('shelf_album_photos').select('album_id,file_id,added_at').order('added_at')),
    // Which files have a thumbnail on the server (null until the server has the table)
    thumbsOn ? loadThumbRows() : null,
  ]);
  if (seq !== loadSeq) return false;
  if (thumbs) { applyThumbs(thumbs); thumbsReady = true; kickBackfill(); }
  setTimeout(metaPump, 1500); setTimeout(sniffPump, 300);
  markThumbsKnown();
  if (guard && (WGEN !== g0 || INFLIGHT)) { setTimeout(sync, 1500); return false; } // a change of yours landed meanwhile: read again
  // Nothing changed on the server since the last read (and nothing was written from here): keep the page exactly as it is
  const sig = JSON.stringify([folders, files, shares, swm, profiles, usage, albums, aphotos]);
  if (UI.loaded && sig === DATA.sig && DATA.gen === g0) { refreshPub(); return 'same'; }
  applyData([folders, files, shares, swm, profiles, usage, albums, aphotos]);
  DATA.sig = sig; DATA.gen = WGEN; snapSave(sig);
  return true;
}
// Thumbnail rows, with each photo's capture date and details when the server keeps them (columns added Dec 21)
async function loadThumbRows() {
  const base = 'file_id,width,height,duration';
  if (metaCols !== false) {
    const r = await sb.from('shelf_file_thumbs').select(base + ',taken_at,meta,sha256');
    if (!r.error) { metaCols = true; return r.data; }
    if (!/42703|PGRST204|column/i.test(String(r.error.code) + ' ' + String(r.error.message))) { if (/file_thumbs|PGRST2|42P01|schema cache/i.test(String(r.error.message || r.error.code))) thumbsOn = false; return null; }
    metaCols = false;
  }
  return q(sb.from('shelf_file_thumbs').select(base)).catch((e) => { if (/file_thumbs|PGRST2|42P01|schema cache/i.test(String(e && (e.message || e.code)))) thumbsOn = false; return null; });
}
// Server thumbnails never redraw the page: tiles pick them up as they load. Video lengths saved with them make the
// duration badges (and short-clip checks) right from the first paint on every device.
function applyThumbs(rows) {
  const seen = new Set();
  rows.forEach((r) => { seen.add(r.file_id); TH.set(r.file_id, { w: r.width, h: r.height, dur: r.duration }); if (r.duration > 0 && !DUR.has(r.file_id)) DUR.set(r.file_id, r.duration); metaFromRow(r); });
  PMETA_V++;
  [...TH.keys()].forEach((id) => { if (!seen.has(id) && !TUP.some((u) => u.file_id === id)) TH.delete(id); });
  retryTiles();
}
// Tiles that gave up (or showed a video that can't play here) before Shelf knew a server thumbnail exists get it now
function retryTiles() {
  $$('#content img[data-fid].broken, #layer .ph img[data-fid].broken').forEach((im) => { const id = im.dataset.fid; if (!TH.has(id) || im.hasAttribute('data-full')) return; TRIES.delete(id); im.classList.remove('broken', 'loaded'); im._h = 1; loadImg(im); });
  $$('#content .nofmt, #content video[data-vid]').forEach((el) => {
    const tile = el.matches('video') ? el.closest('.ph, .thumb, .cover') : el; const v = el.matches('video') ? el : null;
    const id = v ? v.dataset.vid : (tile.querySelector('[data-vb]') || {}).dataset && tile.querySelector('[data-vb]').dataset.vb;
    const x = id && it(id); if (!x || !TH.has(x.id) || POSTER.has(x.id)) return;
    const im = document.createElement('img'); im.setAttribute('data-fid', x.id); im.alt = ''; im.decoding = 'async'; im.draggable = false; im._h = 1;
    if (v) v.replaceWith(im); else { tile.classList.remove('nofmt'); tile.insertBefore(im, tile.firstChild); }
    loadImg(im);
  });
}
// Everything the last read returned, kept on this device (IndexedDB) so the next visit paints your real files at once
// while fresh data loads. Cleared on sign-out.
const DATA = { sig: '', gen: -1 };
function snapDb() { return new Promise((res, rej) => { const r = indexedDB.open('shelf-data', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
let snapT = null;
function snapSave(sig) {
  clearTimeout(snapT); const uid = S.me.id;
  snapT = setTimeout(() => { if (!('indexedDB' in window) || S.me.id !== uid) return; snapDb().then((db) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put({ uid, sig, at: Date.now() }, 'data'); t.oncomplete = t.onerror = () => db.close(); }).catch(() => {}); }, 1200);
}
function snapLoad(uid) {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  return snapDb().then((db) => new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('data'); r.onsuccess = () => { db.close(); const v = r.result; res(v && v.uid === uid ? v : null); }; r.onerror = () => { db.close(); res(null); }; })).catch(() => null);
}
function snapClear() { clearTimeout(snapT); DATA.sig = ''; DATA.gen = -1; if ('indexedDB' in window) try { indexedDB.deleteDatabase('shelf-data'); } catch (e) {} }
// Public links load alongside, without holding up the page; badges and Settings fill in when they arrive.
function refreshPub() { loadPub().then((ch) => { ensureLinkThumbs(); if (ch && UI.loaded) { if (!menuEl && !layers.some((l) => !l.viewer && !l.settings)) render(); if (SET) drawSettings(); } }); }
function applyData([folders, files, shares, swm, profiles, usage, albums, aphotos]) {
  const items = {};
  folders.forEach((r) => { items[r.id] = fromFolder(r); });
  files.forEach((r) => { items[r.id] = fromFile(r); });
  const people = {};
  profiles.forEach((p) => { people[p.id] = { name: p.display_name || '', email: p.email, avatar: p.avatar_path ? p.avatar_path + '?' + (p.avatar_updated_at || '') : null }; });
  swm.forEach((s) => { if (!people[s.owner_id]) people[s.owner_id] = { name: s.owner_name || '', email: s.owner_email || '' }; });
  // Where each item sits: owned top-level items are in My Drive; shared items whose folder you can't see are in Shared with me
  Object.values(items).forEach((x) => { if (x.lib === 'photos') { x.parent = null; x.sharedWithMe = false; return; } x.parent = x.parentDb ? (items[x.parentDb] ? x.parentDb : null) : (x.owner === S.me.id ? 'root' : null); x.sharedWithMe = x.owner !== S.me.id && !x.parent; });
  const rank = { view: 1, edit: 2 };
  swm.forEach((s) => {
    const x = items[s.item_id]; if (!x) return;
    if (!x.myPerm || rank[s.permission] > rank[x.myPerm]) x.myPerm = s.permission;
    x.sharedAt = Math.max(x.sharedAt || 0, ms(s.shared_at));
    (x.via || (x.via = [])).push({ id: s.share_id, kind: s.kind });
  });
  shares.forEach((s) => {
    const x = items[s.file_id || s.folder_id]; if (!x) return;
    if (s.kind === 'link') { x.link = 'anyone'; x.linkPerm = s.permission; x.linkShare = s; }
    else x.shares.push({ id: s.id, email: s.grantee_email, uid: s.grantee_id, perm: s.permission, name: (people[s.grantee_id] || {}).name || '' });
  });
  S.items = items; S.people = people;
  if (usage) S.usage = { bytes: Number(usage.bytes) || 0, quota: Number(usage.quota) || 15 * GB };
  const inAlbum = {}; aphotos.forEach((p) => { (inAlbum[p.album_id] || (inAlbum[p.album_id] = [])).push(p.file_id); });
  S.albums = albums.map((a) => ({ id: a.id, type: 'album', name: a.name, owner: a.owner || S.me.id, starred: !!a.starred, created: ms(a.created_at), photos: inAlbum[a.id] || [], shares: [], link: 'restricted', linkPerm: 'view' }));
  const albumBy = Object.fromEntries(S.albums.map((a) => [a.id, a]));
  swm.forEach((s) => { const a = s.item_type === 'album' && albumBy[s.item_id]; if (!a) return; if (!a.myPerm || rank[s.permission] > rank[a.myPerm]) a.myPerm = s.permission; a.sharedAt = Math.max(a.sharedAt || 0, ms(s.shared_at)); (a.via || (a.via = [])).push({ id: s.share_id, kind: s.kind }); });
  shares.forEach((s) => { const a = s.album_id && albumBy[s.album_id]; if (a && s.kind === 'person') a.shares.push({ id: s.id, email: s.grantee_email, uid: s.grantee_id, perm: s.permission, name: (people[s.grantee_id] || {}).name || '' }); });
  const me = people[S.me.id]; if (me) S.me.name = sharedName() || me.name || S.me.email.split('@')[0];
  UI.loaded = true;
  saveBoot();
  refreshPub();
}
async function refreshUsage() { try { const u = await q(sb.from('shelf_storage_usage').select('bytes,quota').eq('user_id', S.me.id).maybeSingle()); if (u) { S.usage = { bytes: Number(u.bytes) || 0, quota: Number(u.quota) || 15 * GB }; renderSide(); saveBoot(); if (SET) drawSettings(); } } catch (e) {} }
// Pick up changes made by other people (shares, revokes, edits) without a reload
let syncing = false, syncAgain = false;
async function sync() {
  if (syncing) { syncAgain = true; return; }
  if (!S.me.id || document.hidden || UI.uploads.some((u) => u.state === 'up')) return;
  syncing = true; syncAgain = false;
  pullSettings();
  try { if (await loadAll() === true) { refreshAvatar(); pruneSel(); if (!menuEl && !layers.some((l) => !l.viewer && !l.settings)) render(); if (V && !V.ids.every((id) => it(id) && live(it(id)))) refreshViewer(); } } catch (e) { console.warn('sync', e); }
  finally { syncing = false; if (syncAgain) { syncAgain = false; setTimeout(sync, 0); } }
}
// Live updates: folders and files changed anywhere else (the MCP connector, another tab or device) show up right away.
// The server only sends rows you can see; a short pause folds a burst of changes into one refresh.
let LIVE = null, liveT = 0;
function startLive() {
  stopLive(); if (!S.me.id) return;
  const kick = () => { clearTimeout(liveT); liveT = setTimeout(() => { sync(); refreshUsage(); }, 300); };
  LIVE = sb.channel('drive-' + S.me.id);
  ['shelf_files', 'shelf_folders'].forEach((table) => {
    LIVE.on('postgres_changes', { event: 'INSERT', schema: 'public', table }, kick)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table }, kick)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, kick);
  });
  LIVE.subscribe();
}
function stopLive() { clearTimeout(liveT); if (LIVE) { try { sb.removeChannel(LIVE); } catch (e) {} LIVE = null; } }
function pruneSel() { [...UI.sel].forEach((id) => { if (!it(id)) UI.sel.delete(id); }); }
setInterval(sync, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

// ---------- Profile picture and name: one profile for the account, shared with Daylight ----------
// The photo is a 256 px PNG at avatars/<your id>/avatar.png (public bucket, ?v= busts caches). Only a photo stored under
// your own id counts, in all three apps. A photo set in Shelf before this (private shelf-avatars bucket) is still shown
// when the account has none. Where the profile is kept and how it stays live: see account_profiles below.
const AVATAR_PX = 256;
let avatarKey = null, META = {};
const sharedAvatar = () => { const u = META && META.avatar_url; return typeof u === 'string' && /^https:\/\//.test(u) && S.me.id && u.indexOf('/' + S.me.id + '/') !== -1 ? u : null; };
const sharedName = () => String((META && (META.full_name || META.name)) || '').trim().slice(0, 60);
let profKnown = false; // the shared account profile (name, photo) has been read since sign-in
async function refreshAvatar() {
  const me = S.people[S.me.id]; if (!me) return;
  const shared = sharedAvatar();
  const key = shared || me.avatar || null;
  if (key === avatarKey) return;
  // Until the shared account profile has been read, "no photo" only means "not known yet": keep the picture from
  // the last visit instead of flashing the initials
  if (!key && !profKnown && S.me.avatarUrl) return;
  avatarKey = key;
  const old = S.me.avatarUrl; let url = null, data = null;
  if (key) {
    try {
      if (shared) { const r = await fetch(shared, { cache: 'no-cache' }); if (!r.ok) throw Error('avatar ' + r.status); data = await r.blob(); }
      else { const r = await sb.storage.from('shelf-avatars').download(key.split('?')[0]); if (r.error) throw r.error; data = r.data; }
      url = URL.createObjectURL(data);
    }
    catch (e) { console.warn('avatar', e); avatarKey = null; if (old) return; } // a failed refresh keeps the picture you already see (never back to initials)
  }
  if (avatarKey !== key) { if (url) URL.revokeObjectURL(url); return; }
  S.me.avatarUrl = url; if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
  renderSide(); if (SET) drawSettings();
  // Keep a small copy for the next reload (the avatar is a 256 px WebP, a few KB)
  if (BOOT && BOOT.uid === S.me.id) {
    BOOT.avatarKey = key; BOOT.avatarData = null;
    // Any size of picture: a 160 px copy is kept, so a reload paints the photo at once instead of the initials
    if (data) { try { BOOT.avatarData = await smallAvatar(data); } catch (e) {} }
    saveBoot(true);
  }
}
async function smallAvatar(blob) {
  if (blob.size < 24 * KB) return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });
  const bmp = await createImageBitmap(blob); const n = 160, k = Math.max(n / bmp.width, n / bmp.height);
  const c = document.createElement('canvas'); c.width = n; c.height = n;
  c.getContext('2d').drawImage(bmp, (n - bmp.width * k) / 2, (n - bmp.height * k) / 2, bmp.width * k, bmp.height * k); bmp.close && bmp.close();
  const d = c.toDataURL('image/webp', 0.85); return d.startsWith('data:image/webp') ? d : c.toDataURL('image/jpeg', 0.85);
}
function pickAvatar() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) setAvatar(f); };
  inp.click();
}
// Square crop from the middle, scaled to 256 px, so any photo size works
async function avatarBlob(file, png) {
  let src;
  try { src = await createImageBitmap(file); }
  catch (e) { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('bad image')); im.src = URL.createObjectURL(file); }); }
  const w = src.width, h = src.height, side = Math.min(w, h); if (!side) throw new Error('bad image');
  const c = document.createElement('canvas'); c.width = c.height = Math.min(AVATAR_PX, side);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, c.width, c.height);
  if (src.close) src.close();
  if (png) return { blob: await new Promise((r) => c.toBlob(r, 'image/png')), ext: 'png', type: 'image/png' }; // the account photo, as Daylight saves it
  const webp = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9));
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp', type: 'image/webp' };
  const jpg = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  return { blob: jpg, ext: 'jpg', type: 'image/jpeg' };
}
async function setAvatar(file) {
  let out;
  try { out = await avatarBlob(file, true); } catch (e) { return toast('Couldn’t read that image. Try a JPG, PNG or WebP.'); }
  toast('Uploading your photo…');
  const path = `${S.me.id}/avatar.png`, store = sb.storage.from('avatars');
  try {
    const { error } = await store.upload(path, out.blob, { upsert: true, contentType: 'image/png', cacheControl: '3600' }); if (error) throw error;
    const pub = store.getPublicUrl(path).data.publicUrl, url = pub + (pub.indexOf('?') === -1 ? '?' : '&') + 'v=' + Date.now();
    await saveAccountProfile({ avatar: url });
    await dropShelfAvatar();
    await refreshAvatar();
    toast('Profile photo updated in Shelf and Daylight');
  } catch (e) { fail(e, 'Couldn’t update your photo'); }
}
// The photo from before Shelf shared Daylight's profile (private shelf-avatars bucket): gone once the account has one
async function dropShelfAvatar() {
  const oldPath = S.people[S.me.id] && S.people[S.me.id].avatar ? S.people[S.me.id].avatar.split('?')[0] : null;
  if (!oldPath) return;
  try { await q(sb.from('shelf_profiles').update({ avatar_path: null }).eq('id', S.me.id)); sb.storage.from('shelf-avatars').remove([oldPath]).catch(() => {}); S.people[S.me.id].avatar = null; } catch (e) { console.warn('avatar', e); }
}
async function removeAvatar() {
  try {
    if (sharedAvatar()) {
      await saveAccountProfile({ clearAvatar: true });
      sb.storage.from('avatars').remove([`${S.me.id}/avatar.png`]).catch(() => {});
    }
    await dropShelfAvatar();
    await refreshAvatar();
    toast('Profile photo removed');
  } catch (e) { fail(e, 'Couldn’t remove your photo'); }
}

// ---------- One profile for Daylight and Shelf (public.account_profiles on main, live) ----------
// Name, photo and email live in one row per account. Every app reads it, writes it through account_profile_save(),
// and listens to it over Realtime, so a change made in any of the three shows here at once (and the other way round).
// If that table isn't there (an older database), Shelf falls back to the account's metadata as before.
let PROF_CH = null;
function applyAccountProfile(p) {
  if (!p || !S.me.id || p.id !== S.me.id) return;
  const before = JSON.stringify([sharedName(), sharedAvatar(), S.me.email]);
  META = { ...META, full_name: p.full_name || META.full_name || '', name: p.full_name || META.name || '', avatar_url: p.avatar_url || null };
  if (p.email) S.me.email = p.email;
  if (JSON.stringify([sharedName(), sharedAvatar(), S.me.email]) === before) return;
  const oldName = S.me.name;
  if (sharedName()) S.me.name = sharedName();
  const me = S.people[S.me.id]; if (me) { me.name = S.me.name; me.email = S.me.email; }
  if (DRAFT && DRAFT.name === oldName) DRAFT.name = S.me.name; // an untouched name field follows the change
  if (BOOT && BOOT.uid === S.me.id) { BOOT.name = S.me.name; BOOT.email = S.me.email; saveBoot(true); }
  if (!UI.loaded) return;
  refreshAvatar(); renderSide(); if (SET) drawSettings();
}
async function loadAccountProfile() {
  if (!S.me.id) return;
  try { const r = await sb.from('account_profiles').select('id,email,full_name,avatar_url').eq('id', S.me.id).maybeSingle(); if (!r.error && r.data) applyAccountProfile(r.data); } catch (e) {}
  if (!profKnown) { profKnown = true; if (UI.loaded) refreshAvatar(); }
}
function watchAccountProfile() {
  unwatchAccountProfile(); if (!S.me.id) return;
  PROF_CH = sb.channel('account-profile-' + S.me.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'account_profiles', filter: 'id=eq.' + S.me.id }, (m) => applyAccountProfile(m && m.new))
    .subscribe((st) => { if (st === 'SUBSCRIBED') loadAccountProfile(); }); // catch anything changed while connecting
}
function unwatchAccountProfile() { if (PROF_CH) { try { sb.removeChannel(PROF_CH); } catch (e) {} PROF_CH = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAccountProfile(); });
// Save the name and/or photo for both apps. f = { name } | { avatar } | { clearAvatar: true }
async function saveAccountProfile(f) {
  const r = await sb.rpc('account_profile_save', { p_full_name: f.name != null ? f.name : null, p_avatar_url: f.avatar || null, p_clear_avatar: !!f.clearAvatar });
  if (!r.error) { applyAccountProfile(r.data); return; }
  if (!(r.error.code === 'PGRST202' || /account_profile_save/.test(r.error.message || ''))) throw r.error;
  const data = {}; if (f.name != null) data.full_name = f.name; if (f.avatar) data.avatar_url = f.avatar; if (f.clearAvatar) data.avatar_url = null;
  const u = await sb.auth.updateUser({ data }); if (u.error) throw u.error;
  META = (u.data && u.data.user && u.data.user.user_metadata) || { ...META, ...data };
}

// ---------- Settings sync (account-wide, most recent change wins) ----------
const SORT_KEYS = ['name', 'date', 'size'];
const viewSnap = () => ({ layout: UI.layout, sorts: UI.sorts, expanded: [...UI.expanded].slice(0, 500), albumSort: UI.albumSort, covers: UI.covers });
let viewJson = '', pushT = null, pulling = false;
function applyView(v) {
  if (!v || typeof v !== 'object') return;
  if (['grid', 'list'].includes(v.layout)) UI.layout = v.layout;
  if (v.sorts && typeof v.sorts === 'object') Object.keys(v.sorts).forEach((k) => { const o = v.sorts[k]; if (/^[a-z]{1,12}$/.test(k) && o && SORT_KEYS.includes(o.key) && (o.dir === 1 || o.dir === -1)) UI.sorts[k] = { key: o.key, dir: o.dir }; });
  if (Array.isArray(v.expanded)) UI.expanded = new Set(['root', ...v.expanded.filter((x) => typeof x === 'string').slice(0, 500)]);
  const idMap = (o, ok) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, x]) => /^[0-9a-f-]{36}$/.test(k) && ok(x)).slice(0, 500));
  if (v.albumSort) UI.albumSort = idMap(v.albumSort, (x) => ['new', 'old', 'added'].includes(x));
  if (v.covers) UI.covers = idMap(v.covers, (x) => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x));
  viewJson = JSON.stringify(viewSnap());
}
// Called after the view redraws: a changed layout, sort or folder tree saves to the account right away
function noteView() {
  if (!S.me.id || SYNC.uid !== S.me.id || !SYNC.ready) return;
  const j = JSON.stringify(viewSnap()); if (j === viewJson) return;
  viewJson = j; queueSettings();
}
function queueSettings(now) {
  SYNC.pending = true; SYNC.localAt = Date.now(); SYNC.view = viewSnap(); saveCfg();
  clearTimeout(pushT); pushT = setTimeout(pushSettings, now ? 0 : 600);
}
async function pushSettings() {
  clearTimeout(pushT);
  if (!S.me.id) return false;
  try {
    const row = await q(sb.from('shelf_user_settings').upsert({ user_id: S.me.id, settings: { cfg: CFG, view: viewSnap() } }).select('updated_at').single());
    SYNC = { ...SYNC, uid: S.me.id, at: row.updated_at, pending: false, view: viewSnap() }; saveCfg();
    return true;
  } catch (e) { console.warn('settings sync', e); return false; } // stays pending; the next pull pushes it again
}
async function pullSettings() {
  if (!S.me.id || pulling) return;
  pulling = true;
  try {
    if (SYNC.uid !== S.me.id) SYNC = { uid: S.me.id, at: null, pending: false, localAt: 0, view: null, ready: false };
    const row = await q(sb.from('shelf_user_settings').select('settings,updated_at').eq('user_id', S.me.id).maybeSingle());
    const serverAt = row ? Date.parse(row.updated_at) : 0;
    if (!row || (SYNC.pending && SYNC.localAt > serverAt)) {
      // First time on the account, or a change made here (offline) that is newer than the saved one
      if (!SYNC.ready && SYNC.view) applyView(SYNC.view);
      SYNC.ready = true; await pushSettings(); viewJson = JSON.stringify(viewSnap()); return;
    }
    if (SYNC.ready && SYNC.at && serverAt <= Date.parse(SYNC.at)) return; // nothing new
    if (SET && isDirty()) return; // don't swap settings under an open, unsaved edit; the next check applies them
    const st = row.settings || {};
    CFG = cleanCfg(st.cfg); applyView(st.view);
    SYNC = { ...SYNC, uid: S.me.id, at: row.updated_at, pending: false, view: viewSnap(), ready: true }; saveCfg();
    applyCfg(); adoptLook();
    if (SET) { DRAFT = { cfg: cfgCopy(CFG), name: S.me.name }; drawSettings(); }
    if (UI.loaded) render();
  } catch (e) { console.warn('settings pull', e); }
  finally { pulling = false; }
}

// ---------- File contents (private bucket) ----------
// Images are fetched with your session, so access is checked on every request and a revoked share stops working at once.
const BLOBS = new Map(); // file id -> object URL
const pending = new Map();
let active = 0; const waitQ = [];
async function authHeaders() { const { data } = await sb.auth.getSession(); const t = data.session && data.session.access_token; return { Authorization: `Bearer ${t}`, apikey: SB_KEY }; }
function slot() { return new Promise((res) => { if (active < 6) { active++; res(); } else waitQ.push(res); }); }
function release() { const n = waitQ.shift(); if (n) n(); else active--; }
async function fetchObject(x) {
  await slot();
  try {
    const r = await fetch(`${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${x.path.split('/').map(encodeURIComponent).join('/')}`, { headers: await authHeaders() });
    if (!r.ok) throw new Error(r.status === 400 || r.status === 404 || r.status === 403 ? 'You don’t have access to this file anymore' : `Couldn’t load the file (${r.status})`);
    return await r.blob();
  } finally { release(); }
}
function blobUrl(x) {
  if (BLOBS.has(x.id)) { const u = BLOBS.get(x.id); BLOBS.delete(x.id); BLOBS.set(x.id, u); return Promise.resolve(u); } // most recent last
  if (pending.has(x.id)) return pending.get(x.id);
  const p = (x.kind === 'image' ? imageBlob(x).then(screenSized) : fetchObject(x)).then((b) => keepBlob(x, b), (e) => { pending.delete(x.id); throw e; });
  pending.set(x.id, p); return p;
}
function keepBlob(x, b) { const u = URL.createObjectURL(b); BLOBS.set(x.id, u); BSIZE.set(x.id, b.size); pending.delete(x.id); trimBlobs(); return u; }
// Files stay in memory only for the last few opened (previews), so a long session never piles up gigabytes: at most
// 24 of them and 150 MB together. Grid tiles use small thumbnails instead (below).
const BLOBS_MAX = 24, BLOBS_BYTES = 150 * MB, BSIZE = new Map();
function trimBlobs() {
  const open = V ? V.ids[V.index] : null; let bytes = 0; BSIZE.forEach((n) => { bytes += n; });
  for (const [id, u] of BLOBS) {
    if (BLOBS.size <= BLOBS_MAX && bytes <= BLOBS_BYTES) break; if (id === open) continue;
    URL.revokeObjectURL(u); BLOBS.delete(id); bytes -= BSIZE.get(id) || 0; BSIZE.delete(id);
  }
}
// The preview shows a photo at your screen's full sharpness, not at the camera's: a 12-megapixel original is resized
// (off the main thread) to the screen's own pixels before it's shown. Every photo you open then takes a fraction of
// the memory, and nothing you can see changes (wide-color photos keep their colors); Download still gives you the
// original. Only JPEGs (camera photos and converted HEICs) are resized: PNGs, GIFs and other formats can have
// transparency or animation, so they stay as they are.
const SCREEN_PX = Math.ceil(Math.max(screen.width || 0, screen.height || 0, innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 3));
async function screenSized(b) {
  if (b.size < 600 * KB || !/^image\/jpe?g$/i.test(b.type || '')) return b;
  const w = thumbWorker(); if (!w) return b;
  try {
    const id = ++tSeq; const t = await new Promise((res, rej) => { tWait.set(id, { res, rej }); w.postMessage({ id, blob: b, edge: Infinity, max: SCREEN_PX, jpeg: 0.9, min: 0.8 }); });
    return t.same || !t.blob || t.blob.size >= b.size ? b : t.blob; // already about screen size (or no smaller): keep the original
  } catch (e) { return b; }
}
// ---------- Thumbnails ----------
// Grid tiles, covers and list icons show a small copy of each picture (WebP, about 640 px on the short side) instead
// of the full photo. Each one is made once on this device, off the main thread, and kept in Cache Storage, so it's
// there instantly on every later visit and reload. Supabase only resizes images on paid plans, so the first time a
// picture is shown on a device its original is downloaded once to make the thumbnail.
const THUMB_CACHE = 'shelf-thumb-v1', THUMB_EDGE = 640, THUMB_MAX = 1280, THUMB_SMALL = 160 * KB;
const THUMBS = new Map(), RATIO = new Map(); // file id -> object URL of its thumbnail; file id -> width / height
const tPending = new Map(), TQ = []; let tActive = 0;
const thumbKey = (x, k = 't') => `https://shelf.cache/${k}/${encodeURIComponent(x.path)}?s=${x.size}`;
async function cacheGet(key) { try { if (!('caches' in window)) return null; const r = await (await caches.open(THUMB_CACHE)).match(key); return r ? await r.blob() : null; } catch (e) { return null; } }
function cachePut(key, blob) { try { if ('caches' in window) return caches.open(THUMB_CACHE).then((c) => c.put(key, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }))).catch(() => {}); } catch (e) {} return Promise.resolve(); }
// A thumbnail that was just downloaded or made is shown from its saved copy: that copy lives on disk, so a library of
// thousands of pictures doesn't keep every thumbnail in memory as well. (If saving fails, the picture in hand is used.)
const keepThumb = (key, blob) => cachePut(key, blob).then(() => cacheGet(key)).then((d) => d || blob, () => blob);
// Resizing runs in a worker (decode, scale and encode never block scrolling); browsers without OffscreenCanvas do it here.
const THUMB_JS = `self.onmessage = async (e) => { const { id, blob, edge, max, jpeg, min } = e.data; try {
  const bmp = await createImageBitmap(blob); const k = Math.min(1, edge / Math.min(bmp.width, bmp.height), max / Math.max(bmp.width, bmp.height));
  if (min && k > min) { const W = bmp.width, H = bmp.height; bmp.close(); return self.postMessage({ id, same: true, w: W, h: H }); }
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', jpeg ? { colorSpace: 'display-p3' } : undefined); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
  let out = jpeg ? null : await cv.convertToBlob({ type: 'image/webp', quality: 0.8 }); if (!out || out.type !== 'image/webp') out = await cv.convertToBlob({ type: 'image/jpeg', quality: jpeg || 0.82 });
  self.postMessage({ id, blob: out, w, h }); } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); } };`;
let tWorker = null, tSeq = 0; const tWait = new Map();
function thumbWorker() {
  if (tWorker !== null) return tWorker;
  try {
    if (typeof OffscreenCanvas === 'undefined' || !('convertToBlob' in OffscreenCanvas.prototype)) throw new Error('no OffscreenCanvas');
    tWorker = new Worker(URL.createObjectURL(new Blob([THUMB_JS], { type: 'text/javascript' })));
    tWorker.onmessage = (e) => { const w = tWait.get(e.data.id); if (!w) return; tWait.delete(e.data.id); e.data.error ? w.rej(new Error(e.data.error)) : w.res(e.data); };
    tWorker.onerror = () => { tWait.forEach((w) => w.rej(new Error('thumbnail worker failed'))); tWait.clear(); tWorker = false; };
  } catch (e) { tWorker = false; }
  return tWorker;
}
async function shrink(blob) {
  const w = thumbWorker();
  if (w) { const id = ++tSeq; return new Promise((res, rej) => { tWait.set(id, { res, rej }); w.postMessage({ id, blob, edge: THUMB_EDGE, max: THUMB_MAX }); }); }
  const bmp = await createImageBitmap(blob); const k = Math.min(1, THUMB_EDGE / Math.min(bmp.width, bmp.height), THUMB_MAX / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
  const out = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Couldn’t make a thumbnail'))), 'image/jpeg', 0.82));
  return { blob: out, w: cv.width, h: cv.height };
}
// Small pictures and formats that can't be resized here (SVG) are kept as they are
async function makeThumb(x, src) {
  if (x.kind !== 'image') { // a document: a picture of its first page
    const f = docFmt(x); if (!f || x.size > DOC_THUMB_MAX) throw new Error('no picture for this file');
    const buf = await (src || await fetchObject(x)).arrayBuffer();
    return f === 'pdf' ? ShelfViewer.pdfThumb(buf) : ShelfViewer.docThumb(buf, f);
  }
  const b = src || await imageBlob(x);
  if (b.size <= THUMB_SMALL || /svg/i.test(b.type || x.mime || '')) return { blob: b };
  try { return await shrink(b); } catch (e) { return { blob: b }; }
}
// ---------- Thumbnails on the server ----------
// Once a thumbnail exists (made by any of your devices, at upload or the first time a picture is shown), it's kept in
// the private "thumbs" bucket at <owner>/<file id>.webp, with a row in file_thumbs. Every other device, and the public
// link pages, then load that ~40 KB picture instead of the original, so there's no download-and-convert step at all.
// Video stills (and lengths) are kept the same way, so a video your browser can't decode still gets its picture.
// Works before the server has the bucket too: then thumbnails just stay on each device.
const TH = new Map(); // file id -> { w, h, dur } of its server thumbnail
let thumbsOn = true, thumbsReady = false; // ready: the server has the thumbnails table
// Tiles wait (briefly) until Shelf knows which pictures already have a server thumbnail, so a page painted from this
// device's copy never starts converting HEIC photos or decoding videos it could simply download a thumbnail for.
let thumbsKnown = null, thumbsKnownRes = null;
function resetThumbsKnown() { thumbsKnown = new Promise((res) => { thumbsKnownRes = res; }); }
resetThumbsKnown();
function markThumbsKnown() { if (thumbsKnownRes) { thumbsKnownRes(); thumbsKnownRes = null; } }
const waitThumbsKnown = () => thumbsKnownRes ? Promise.race([thumbsKnown, new Promise((r) => setTimeout(r, 10000))]) : Promise.resolve();
const thumbObj = (x) => `${x.owner}/${x.id}.webp`;
async function fetchServerThumb(x) {
  const r = await fetch(`${SB_URL}/storage/v1/object/authenticated/shelf-thumbs/${thumbObj(x)}`, { headers: await authHeaders() });
  if (!r.ok) throw new Error('no server thumbnail');
  return r.blob();
}
const TUP = []; let tupT = 0;
async function storeThumb(x, t, dur) {
  if (!thumbsOn || !x || !mine(x) || TH.has(x.id) || !t || !t.blob) return;
  const b = t.blob; if (b.size > 900 * KB || !/^image\/(webp|jpeg|png)$/.test(b.type || '')) return;
  TH.set(x.id, { w: t.w || null, h: t.h || null, dur: dur || null });
  try {
    const r = await fetch(`${SB_URL}/storage/v1/object/shelf-thumbs/${thumbObj(x)}`, { method: 'POST', headers: { ...(await authHeaders()), 'x-upsert': 'true', 'content-type': b.type, 'cache-control': 'max-age=31536000' }, body: b });
    if (!r.ok) { TH.delete(x.id); if (r.status === 400 || r.status === 404) thumbsOn = false; return; }
    TUP.push({ file_id: x.id, width: t.w || null, height: t.h || null, duration: dur && isFinite(dur) ? Math.round(dur * 10) / 10 : null });
    clearTimeout(tupT); tupT = setTimeout(flushThumbRows, 1500);
  } catch (e) { TH.delete(x.id); }
}
// Backfill: on a computer, your browser quietly makes the missing thumbnails for your whole library (one file at a
// time, only while nothing on screen is waiting and nothing is uploading), so every device and every public link has
// them, even for pictures nobody has scrolled to yet. ensureThumbs(ids) puts the given files first (a link's items).
const BF = { on: false, first: [], tried: new Set(), t: 0 };
const canBackfill = () => thumbsReady && !!S.me.id && HEIC_LANES > 1;
const needsThumb = (x) => x && x.type === 'file' && mine(x) && !x.trashed && !TH.has(x.id) && !BF.tried.has(x.id) && (x.kind === 'image' || (x.kind === 'video' && !isCompanion(x)) || docThumbable(x));
function ensureThumbs(ids) { (ids || []).forEach((id) => { if (!BF.first.includes(id)) BF.first.push(id); }); kickBackfill(0); }
function kickBackfill(ms = 4000) { clearTimeout(BF.t); BF.t = setTimeout(backfillOne, ms); }
async function backfillOne() {
  if (!canBackfill() || BF.on) return;
  if (tActive || TQ.length || UI.uploads.some((u) => u.state === 'up') || document.hidden) return kickBackfill(3000);
  let x = null;
  while (BF.first.length && !x) { const y = it(BF.first.shift()); if (needsThumb(y)) x = y; }
  if (!x) x = every().find(needsThumb);
  if (!x) return; // all done; a new upload or load starts it again
  BF.on = true; BF.tried.add(x.id);
  try {
    if (x.kind === 'video') { const t = await posterFromUrl(x); noteDur(x.id, t.dur); cachePut(thumbKey(x), t.blob); await storeThumb(x, t, t.dur); }
    else { const hit = await cacheGet(thumbKey(x)); const t = hit ? { blob: hit } : await makeThumb(x); if (!hit) cachePut(thumbKey(x), t.blob); await storeThumb(x, t); }
  } catch (e) { /* this browser can't read it (an HEVC video in Chrome): another device will */ }
  finally { BF.on = false; }
  kickBackfill(150);
}
// A video's still and length from its stream, without downloading the whole file
async function posterFromUrl(x) { return posterFromFile(null, await videoUrl(x)); }
async function flushThumbRows() { const rows = TUP.splice(0); if (!rows.length) return; try { await q(sb.from('shelf_file_thumbs').upsert(rows)); } catch (e) { console.warn('thumbnails', e); } }
function setThumb(x, blob) {
  const old = THUMBS.get(x.id); const u = URL.createObjectURL(blob); THUMBS.set(x.id, u); if (old) URL.revokeObjectURL(old);
  document.querySelectorAll(`img[data-fid="${x.id}"]:not([data-full])`).forEach((im) => { if (im.src !== u) im.src = u; });
  return u;
}
// Pictures already saved on this device are read ahead, so a page opens with its photos in place instead of a grid of
// blank tiles that fill in a moment later. The saved copies stay on disk (only their addresses are held here).
async function readyThumbs(list) {
  if (!('caches' in window)) return;
  const want = list.filter((x) => x && !(THUMBS.has(x.id) && SEEN.has(x.id))); if (!want.length) return;
  try {
    const c = await caches.open(THUMB_CACHE), uid = S.me.id;
    await Promise.all(want.map(async (x) => {
      if (!THUMBS.has(x.id)) {
        const r = await c.match(thumbKey(x)); if (!r) return; const b = await r.blob();
        if (S.me.id !== uid) return; if (!THUMBS.has(x.id)) setThumb(x, b);
      }
      const im = new Image(); im.src = THUMBS.get(x.id); await im.decode().then(() => SEEN.add(x.id), () => {});
    }));
  } catch (e) { /* the tiles load them on their own */ }
}
// The first screens of the photo page being opened (null: another page)
const firstPhotos = (r) => r.view === 'photos' ? (r.tab === 'albums' ? S.albums.flatMap((a) => albumPhotos(a).slice(0, 4)) : photoList(r)).slice(0, 48) : r.view === 'starred' ? starredPhotos().slice(0, 48) : [];
// A moment after Shelf opens, the newest photos and the album covers are made ready, so Photos is instant from any page.
// The ones this device doesn't have yet are fetched too (small pictures), unless the connection asks to save data.
let aheadT = 0;
function photosAhead() {
  clearTimeout(aheadT);
  aheadT = setTimeout(async () => {
    const uid = S.me.id; if (!uid || !UI.loaded) return;
    const list = [...new Set([...firstPhotos({ view: 'photos', tab: 'library' }), ...firstPhotos({ view: 'photos', tab: 'albums' })])];
    await readyThumbs(list);
    const net = navigator.connection; if (S.me.id !== uid || (net && net.saveData)) return;
    const need = list.filter((x) => !THUMBS.has(x.id) && TH.has(x.id)); let i = 0;
    const next = async () => { while (i < need.length && S.me.id === uid) { try { await thumbUrl(need[i++]); } catch (e) {} } };
    await Promise.all([next(), next(), next(), next()]);
    if (S.me.id === uid) readyThumbs(list);
  }, 400);
}
// Tiles on screen go first: the newest request whose tile is still in view is made next; tiles you scrolled past wait.
function thumbUrl(x, img) {
  if (THUMBS.has(x.id)) return Promise.resolve(THUMBS.get(x.id));
  const had = tPending.get(x.id); if (had) { if (img) had.imgs.add(img); return had.p; }
  const job = { x, imgs: new Set(img ? [img] : []) };
  // A video's still comes from the video itself (a still made by the tile player is kept under its own key)
  const local = () => x.kind === 'video' ? cacheGet(thumbKey(x, 'p')).then((p) => p || posterFromUrl(x).then((t) => { noteDur(x.id, t.dur); cachePut(thumbKey(x), t.blob); storeThumb(x, t, t.dur); return t.blob; })) : new Promise((res, rej) => { job.res = res; job.rej = rej; TQ.push(job); tPump(); });
  job.p = cacheGet(thumbKey(x)).then(async (hit) => {
    if (hit) { if (!TH.has(x.id) && mine(x) && x.kind !== 'video') storeThumb(x, { blob: hit }); return hit; } // made here before: share it with your other devices
    if (!TH.has(x.id)) await waitThumbsKnown();
    if (TH.has(x.id)) return fetchServerThumb(x).then((b) => keepThumb(thumbKey(x), b), local);
    return local();
  }).then((b) => { tPending.delete(x.id); return THUMBS.get(x.id) || setThumb(x, b); }, (e) => { tPending.delete(x.id); throw e; });
  tPending.set(x.id, job); return job.p;
}
const tracked = (im) => { const t = im.closest('.ph, .thumb, .ct'); return t && t._v ? t : null; };
const inView = (j) => !j.imgs.size || [...j.imgs].some((im) => { if (!im.isConnected) return false; const t = tracked(im); return !t || t.classList.contains('vis'); });
// How far a job's tile is from the visible area (0 = on screen); tiles below the fold load before the ones far down
function dist(j) {
  let d = Infinity; const vh = innerHeight;
  j.imgs.forEach((im) => { if (!im.isConnected) return; const t = tracked(im) || im; const r = t.getBoundingClientRect(); d = Math.min(d, r.bottom < 0 ? -r.bottom : r.top > vh ? r.top - vh : 0); });
  return j.imgs.size ? d : 0;
}
function tPump() {
  for (let k = TQ.length - 1; k >= 0; k--) { const j = TQ[k]; if (j.imgs.size && ![...j.imgs].some((im) => im.isConnected)) { TQ.splice(k, 1); tPending.delete(j.x.id); j.rej(new Error('gone')); } } // its tile left the page: asked again if it comes back
  while (tActive < 4 && TQ.length) {
    let i = -1, best = Infinity; for (let k = TQ.length - 1; k >= 0; k--) if (inView(TQ[k])) { const d = dist(TQ[k]); if (d < best) { best = d; i = k; if (!d) break; } }
    if (i < 0) return; // nothing on screen is waiting; tiles you scrolled past load when they come back into view
    const j = TQ.splice(i, 1)[0];
    tActive++;
    makeThumb(j.x).then((t) => { storeThumb(j.x, t); return keepThumb(thumbKey(j.x), t.blob).then(j.res); }, j.rej).finally(() => { tActive--; tPump(); });
  }
}
// A picture you just uploaded: its thumbnail is made from the file on this device, so the new tile shows without a download
function thumbFromFile(x, file) {
  const job = { x, imgs: new Set() };
  job.p = makeThumb(x, file).then((t) => { cachePut(thumbKey(x), t.blob); storeThumb(x, t); tPending.delete(x.id); return setThumb(x, t.blob); }, (e) => { tPending.delete(x.id); throw e; });
  tPending.set(x.id, job); job.p.catch(() => {});
}
// ---------- HEIC / HEIF (iPhone photos) ----------
// Most browsers can't draw HEIC. Shelf turns it into a JPEG (long edge up to 2560 px) for thumbnails, covers and the
// preview, and keeps that JPEG in this browser's cache, so each photo is converted once. The stored file is never
// changed: Download still gives you the original HEIC. The decoder (vendor/heic-to, libheif in a worker) loads only
// when a HEIC photo is first shown.
const HEIC_CACHE = 'shelf-heic-v1', HEIC_MAX = 2560;
const isHeicName = (x) => /^image\/hei[cf]/i.test(x.mime || '') || /\.(heic|heif)$/i.test(x.name || '');
async function isHeicBlob(b) { try { const t = await b.slice(4, 12).text(); return t.slice(0, 4) === 'ftyp' && /^(mif1|msf1|heic|heix|hevc|hevx|heim|heis)/.test(t.slice(4)); } catch (e) { return false; } }
const heicKey = (x) => `https://shelf.cache/heic/${encodeURIComponent(x.path)}?s=${x.size}`;
async function heicCached(x) { try { if (!('caches' in window)) return null; const c = await caches.open(HEIC_CACHE); const r = await c.match(heicKey(x)); return r ? await r.blob() : null; } catch (e) { return null; } }
async function heicStore(x, jpg) { try { if ('caches' in window) await (await caches.open(HEIC_CACHE)).put(heicKey(x), new Response(jpg, { headers: { 'Content-Type': 'image/jpeg' } })); } catch (e) {} }
// Computers decode two photos at once (each decoder is its own copy of the module, so its own worker); phones one.
const HEIC_LANES = (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 8) >= 4 && !matchMedia('(pointer: coarse)').matches ? 2 : 1;
const heicLibs = [], heicLanes = Array.from({ length: HEIC_LANES }, () => Promise.resolve());
let heicNext = 0;
function heicDecoder(n = 0) { if (!heicLibs[n]) heicLibs[n] = import(new URL(`vendor/heic-to/heic-to.min.js${n ? '?lane=' + n : ''}`, location.href).href).catch((e) => { heicLibs[n] = null; throw e; }); return heicLibs[n]; }
async function toJpeg(bmp) {
  const k = Math.min(1, HEIC_MAX / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close();
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Couldn’t convert the photo'))), 'image/jpeg', 0.86));
}
// One conversion at a time per decoder; thumbnails on screen ask first, so they go first.
function heicToJpeg(blob) {
  const lane = heicNext++ % HEIC_LANES;
  const run = async () => {
    let bmp = null;
    try { bmp = await createImageBitmap(blob); } catch (e) {} // Safari can draw HEIC on its own
    if (!bmp) { const m = await heicDecoder(lane); bmp = await m.heicTo({ blob, type: 'bitmap' }); }
    return toJpeg(bmp);
  };
  const p = heicLanes[lane].then(run, run); heicLanes[lane] = p.catch(() => {}); return p;
}
async function imageBlob(x) {
  const named = isHeicName(x);
  if (named) { const hit = await heicCached(x); if (hit) return hit; }
  const b = await fetchObject(x);
  if (!named && !(await isHeicBlob(b))) return b;
  const jpg = await heicToJpeg(b); heicStore(x, jpg); return jpg;
}
// A HEIC you just uploaded: convert it from the local file right away, so the new tile shows without a download.
function heicFromUpload(x, file) {
  const p = heicToJpeg(file).then(async (jpg) => { heicStore(x, jpg); thumbFromFile(x, jpg); return keepBlob(x, await screenSized(jpg)); }, (e) => { pending.delete(x.id); throw e; });
  pending.set(x.id, p);
}
// Short-lived signed link for streaming (video, audio, PDF) and for downloads
async function signedUrl(x, opts) { const d = await q(sb.storage.from(BUCKET).createSignedUrl(x.path, 600, opts)); return d.signedUrl; }
// Thumbnails: an image already shown once is marked loaded in the markup, so redraws (view switch, sync) never blink.
// FIT remembers how each picture is framed: logos and flat-background graphics are shown whole on their own
// background color, photos are cropped around their busiest area (the subject).
const SEEN = new Set();
// How each picture is framed is remembered on this device too, so tiles never re-crop after a reload
const FIT_KEY = 'shelf.fit.v1';
const FIT = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem(FIT_KEY) || '{}')); } catch (e) { return []; } })());
let fitT = null;
const saveFit = () => { clearTimeout(fitT); fitT = setTimeout(() => { try { localStorage.setItem(FIT_KEY, JSON.stringify(Object.fromEntries([...FIT].slice(-3000)))); } catch (e) {} }, 1500); };
function isrc(x, cls = '') {
  const f = FIT.get(x.id);
  const t = THUMBS.get(x.id);
  const c = [cls, SEEN.has(x.id) && t ? 'loaded' : '', f && f.fit ? 'fit' : ''].filter(Boolean).join(' ');
  const st = f ? (f.fit ? `background:${f.bg}` : f.pos ? `object-position:${f.pos}` : '') : '';
  return `data-fid="${x.id}"${t ? ` src="${t}"` : ''}${c ? ` class="${c}"` : ''}${st ? ` style="${st}"` : ''}`;
}
function analyze(im) {
  const id = im.dataset.fid; if (!id) return;
  if (FIT.has(id)) return applyFit(im, FIT.get(id));
  let res = { fit: false, pos: '' };
  try {
    const w = im.naturalWidth, h = im.naturalHeight; if (!w || !h) return;
    const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data, px = (x, y) => { const k = (y * N + x) * 4; return [d[k], d[k + 1], d[k + 2], d[k + 3]]; };
    const edge = []; for (let i = 0; i < N; i++) edge.push(px(i, 0), px(i, N - 1), px(0, i), px(N - 1, i));
    const clear = edge.filter((p) => p[3] < 200).length / edge.length, solid = edge.filter((p) => p[3] >= 200);
    const avg = [0, 1, 2].map((j) => solid.length ? solid.reduce((a, p) => a + p[j], 0) / solid.length : 0);
    const flat = solid.filter((p) => Math.abs(p[0] - avg[0]) + Math.abs(p[1] - avg[1]) + Math.abs(p[2] - avg[2]) < 36).length / edge.length;
    const r = w / h;
    if (clear > 0.3) { // a cut-out logo: pick a backdrop its ink reads on
      let L = 0, n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 128) { L += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]; n++; }
      L = n ? L / n / 255 : 0.5;
      res = { fit: true, bg: L < 0.5 ? '#F4F3EF' : L > 0.72 ? '#1C1C1C' : 'var(--wash)' };
    } else if (flat > 0.82) res = { fit: true, bg: `rgb(${avg.map(Math.round).join(',')})` }; // logo / wordmark / screenshot on a plain background
    else if (r > 3 || r < 1 / 3) res = { fit: true, bg: 'var(--wash)' }; // banners and very tall strips read better whole
    else {
      let sx = 0, sy = 0, sw = 0;
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const a = px(x + 1, y), b = px(x - 1, y), u = px(x, y + 1), v = px(x, y - 1); const e = Math.abs(a[0] + a[1] + a[2] - b[0] - b[1] - b[2]) + Math.abs(u[0] + u[1] + u[2] - v[0] - v[1] - v[2]); sx += e * x; sy += e * y; sw += e; }
      if (sw) { const k = (v) => Math.max(15, Math.min(85, Math.round(v / (N - 1) * 100))); res.pos = `${k(sx / sw)}% ${k(sy / sw)}%`; }
    }
  } catch (e) { /* unreadable pixels: plain centered crop */ }
  FIT.set(id, res); applyFit(im, res); saveFit();
}
function applyFit(im, f) { im.classList.toggle('fit', !!f.fit); im.style.background = f.fit ? f.bg : ''; im.style.objectPosition = !f.fit && f.pos ? f.pos : ''; }
function hydrate(root = document) {
  // Tiles (photos, cards, cover pieces) are watched as a whole by one observer: it marks them on screen and loads
  // their picture the first time they come near. Other pictures (list icons) are watched on their own.
  if (vio) $$('#content .ph:not(.sk), #content .thumb, #content .ct, #layer .ph', root).forEach((t) => { if (t._v) return; t._v = 1; vio.observe(t); });
  $$('img[data-fid]:not([src])', root).forEach((img) => {
    if (img._h) return;
    if (THUMBS.has(img.dataset.fid) || !io || img.closest('.viewer')) { img._h = 1; loadImg(img); }
    else if (!tracked(img)) { img._h = 1; io.observe(img); }
  });
  $$('video[data-vid]:not([src])', root).forEach((v) => { if (v._h || (vio && tracked(v))) return; v._h = 1; if (io) io.observe(v); else loadVid(v); });
}
function wake(t) {
  t.querySelectorAll('img[data-fid]:not([src])').forEach((img) => { if (!img._h) { img._h = 1; loadImg(img); } });
  t.querySelectorAll('video[data-vid]:not([src])').forEach((v) => { if (!v._h) { v._h = 1; loadVid(v); } });
}
// Video thumbnails: the first frame becomes a still picture (kept for the session); formats this browser can't play get a clean tile
const POSTER = new Map(), VURL = new Map();
// Video lengths, remembered on this device so the corner badge shows straight away next time
const DUR_KEY = 'shelf.dur.v1';
const DUR = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem(DUR_KEY) || '{}')); } catch (e) { return []; } })());
let durT = null;
// In Photos a clip under 3 seconds (an iPhone Live Photo, a burst) counts as a photo: still frame, no badge, no player.
// Its length is read from the file itself (when the tile loads, or on upload); the stored file is never changed.
const CLIP_MAX = 3;
const isClip = (x) => !!x && x.kind === 'video' && x.lib === 'photos' && DUR.has(x.id) && DUR.get(x.id) < CLIP_MAX;
const asPhoto = (x) => x.kind === 'image' || isClip(x);
let clipT = null;
function posterFromFile(file, url) {
  return new Promise((res, rej) => {
    const v = document.createElement('video'), u = url || URL.createObjectURL(file); let done = false;
    const end = (f, val) => { if (done) return; done = true; if (!url) URL.revokeObjectURL(u); v.removeAttribute('src'); v.load(); f(val); };
    v.muted = true; v.playsInline = true; v.preload = 'auto'; if (url) v.crossOrigin = 'anonymous';
    v.onloadedmetadata = () => { try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch (e) {} };
    v.onseeked = () => {
      try {
        const k = Math.min(1, THUMB_EDGE / Math.min(v.videoWidth, v.videoHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); if (!cv.width) throw new Error('no frame');
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        cv.toBlob((b) => b ? end(res, { blob: b, w: cv.width, h: cv.height, dur: v.duration }) : end(rej, new Error('no frame')), 'image/webp', 0.8);
      } catch (e) { end(rej, e); }
    };
    v.onerror = () => end(rej, new Error('unreadable'));
    setTimeout(() => end(rej, new Error('timeout')), 20000);
    v.src = u;
  });
}
function readDur(file) { return new Promise((res, rej) => { const v = document.createElement('video'), u = URL.createObjectURL(file); const end = (f, val) => { URL.revokeObjectURL(u); v.removeAttribute('src'); f(val); }; v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = () => end(res, v.duration); v.onerror = () => end(rej, new Error('unreadable')); setTimeout(() => end(rej, new Error('timeout')), 15000); v.src = u; }); }
function noteDur(id, d) {
  if (!isFinite(d) || d <= 0 || DUR.get(id) === Math.round(d * 10) / 10) return;
  const was = DUR.has(id) ? DUR.get(id) < CLIP_MAX : null;
  DUR.set(id, Math.round(d * 10) / 10);
  const short = DUR.get(id) < CLIP_MAX, x = it(id), clip = isClip(x);
  document.querySelectorAll(`[data-vb="${id}"]`).forEach((b) => { b.innerHTML = vbadgeIn(id); b.hidden = clip; });
  // counts ("3 photos · 1 video") and an open preview follow as soon as a clip turns out to be short
  if (x && x.lib === 'photos' && was !== short) { clearTimeout(clipT); clipT = setTimeout(() => { if (UI.loaded && UI.route.view === 'photos' && !menuEl) renderContent(); if (V && V.ids[V.index] === id && short) drawViewer(); }, 250); }
  clearTimeout(durT); durT = setTimeout(() => { try { localStorage.setItem(DUR_KEY, JSON.stringify(Object.fromEntries([...DUR].slice(-800)))); } catch (e) {} }, 500);
}
const vbadgeIn = (id) => `${ic('play', 'xs filled')}${DUR.get(id) ? `<i>${fmtDur(DUR.get(id))}</i>` : ''}`;
const vbadge = (x) => `${isClip(x) ? '' : `<span class="vplay" aria-hidden="true">${ic('play', 'filled')}</span>`}<span class="vbadge" data-vb="${x.id}" ${isClip(x) ? 'hidden' : ''}>${vbadgeIn(x.id)}</span>`; // every real video shows a play mark (and its length once known)
async function videoUrl(x) { const c = VURL.get(x.id); if (c && c.t > Date.now() - 8 * 60e3) return c.u; const u = await signedUrl(x); VURL.set(x.id, { u, t: Date.now() }); return u; }
function loadVid(v) {
  const x = it(v.dataset.vid); if (!x) return;
  const tile = v.closest('.ph, .thumb, .cover');
  const bad = () => { if (tile) tile.classList.add('nofmt'); v.remove(); };
  // If the storage server ever refuses the cross-origin frame grab, play it plainly (no still) before giving up
  v.addEventListener('error', () => { if (v.hasAttribute('crossorigin') && v.src) { v.removeAttribute('crossorigin'); const u = v.src; v.removeAttribute('src'); v.load(); v.addEventListener('error', bad, { once: true }); v.src = u; } else bad(); }, { once: true });
  v.addEventListener('loadedmetadata', () => noteDur(x.id, v.duration), { once: true });
  v.addEventListener('loadeddata', () => {
    try {
      const cv = document.createElement('canvas'); const sc = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight));
      cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc); if (!cv.width) throw new Error('no frame');
      cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
      cv.toBlob((b) => { if (!b) return v.classList.add('loaded'); cachePut(thumbKey(x, 'p'), b); storeThumb(x, { blob: b, w: cv.width, h: cv.height }, v.duration); const u = URL.createObjectURL(b); POSTER.set(x.id, u); const im = document.createElement('img'); im.src = u; im.alt = ''; im.className = 'loaded'; im.draggable = false; if (v.isConnected) v.replaceWith(im); }, 'image/jpeg', 0.82);
    } catch (e) { v.classList.add('loaded'); } // the browser blocked reading the frame: keep the paused video as the thumbnail
  }, { once: true });
  // A still made on an earlier visit is used as is (with the length it remembered): no video download at all
  cacheGet(thumbKey(x, 'p')).then((hit) => {
    if (hit && DUR.has(x.id)) { const u = POSTER.get(x.id) || URL.createObjectURL(hit); POSTER.set(x.id, u); const im = document.createElement('img'); im.src = u; im.alt = ''; im.className = 'loaded'; im.draggable = false; if (v.isConnected) v.replaceWith(im); return; }
    videoUrl(x).then((u) => { v.src = u + '#t=0.1'; }, bad);
  });
}
const vthumb = (x) => (TH.has(x.id) || THUMBS.has(x.id) || !thumbsReady) && !POSTER.has(x.id) ? `<img ${isrc(x)} alt="" decoding="async" draggable="false">` : POSTER.has(x.id) ? `<img src="${POSTER.get(x.id)}" class="loaded" alt="" draggable="false">` : `<video data-vid="${x.id}" muted playsinline preload="metadata" crossorigin="anonymous" disablepictureinpicture></video>`;
const fbTile = (x) => `<span class="m-fb">${ic(x.kind === 'video' ? 'video' : 'image', 'lg')}<b>${esc((x.name.split('.').pop() || '').toUpperCase())}</b></span>`;
new MutationObserver((ms) => { if (ms.some((m) => m.addedNodes.length)) hydrate(); }).observe(document.body, { childList: true, subtree: true });
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); if (e.target.tagName === 'VIDEO') loadVid(e.target); else loadImg(e.target); } }), { rootMargin: '400px' }) : null;
function loadImg(img) {
  const x = it(img.dataset.fid); if (!x) return;
  if (img.hasAttribute('data-full')) return loadFull(img, x);
  thumbUrl(x, img).then((u) => { if (img.src !== u) img.src = u; img.classList.remove('broken'); }, (e) => {
    if (e && e.message === 'gone') { img._h = 0; return; }
    img.classList.add('broken', 'loaded');
    // A dropped connection or a busy moment shouldn't leave a tile empty for good: try again twice, a little later each time
    const n = (TRIES.get(x.id) || 0) + 1; TRIES.set(x.id, n);
    if (n <= 2 && x.kind !== 'video') setTimeout(() => { if (!img.isConnected) return; img.classList.remove('broken', 'loaded'); loadImg(img); }, n * 4000);
  });
}
const TRIES = new Map();
// Previews: the thumbnail shows at once (sized like the real picture, so nothing jumps), the full picture replaces it
function loadFull(img, x) {
  blobUrl(x).then((u) => {
    if (!img.isConnected) return;
    const swap = () => { img.style.width = img.style.height = ''; img.classList.remove('pv-thumb'); };
    if (!img.getAttribute('src')) { img.src = u; return; }
    const pre = new Image(); pre.decoding = 'async'; pre.src = u;
    (pre.decode ? pre.decode() : Promise.resolve()).catch(() => {}).then(() => { if (!img.isConnected) return; img.src = u; swap(); });
  }, () => { if (img.isConnected && !img.getAttribute('src')) { img.classList.add('broken', 'loaded'); viewerFallback(img); } });
}
// Which tiles are on screen (or about to be): only those shimmer, and their thumbnails are made first
const vio = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { es.forEach((e) => { e.target.classList.toggle('vis', e.isIntersecting); if (e.isIntersecting) wake(e.target); }); tPump(); }, { rootMargin: '1200px 0px' }) : null; // well ahead of the scroll, so tiles are sharp when they arrive

// ---------- Routing ----------
// A preview's address is its page plus ?view=<file id>, e.g. #/drive/<folder>?view=<file>: Back closes it, and a
// copied address opens the same file again (for anyone signed in who can see it).
const hashBase = () => location.hash.replace(/\?.*$/, '');
// The address without its ?view= part (a search keeps its ?q= and filters), and the search's own settings
const hashNoView = () => { const i = location.hash.indexOf('?'); if (i < 0) return location.hash; const p = new URLSearchParams(location.hash.slice(i + 1)); p.delete('view'); p.delete('settings'); const t = p.toString().replace(/\+/g, '%20'); return location.hash.slice(0, i) + (t ? '?' + t : ''); };
const hashParams = () => { const i = location.hash.indexOf('?'); return new URLSearchParams(i < 0 ? '' : location.hash.slice(i + 1)); };
function searchHash() {
  const p = new URLSearchParams(); if (UI.q) p.set('q', UI.q);
  if (SF.lib !== 'all') p.set('in', SF.lib); if (SF.type !== 'any') p.set('type', SF.type); if (SF.starred) p.set('starred', '1'); if (SF.date !== 'any') p.set('date', SF.date);
  return '#/search?' + p.toString().replace(/\+/g, '%20');
}
// Search has its own address (#/search?q=…): the first letter adds one history step (Back returns to the page you
// searched from), every change after it replaces that step, and the address reloads or shares the same results
let SEARCH_FROM = null, SEARCH_PUSHED = false;
function syncSearchHash() {
  if (!UI.loaded || V) return;
  const want = searchHash();
  if (hashBase() !== '#/search') { SEARCH_FROM = location.hash; history.pushState(null, '', want); SEARCH_PUSHED = true; }
  else if (location.hash !== want) history.replaceState(null, '', want);
  VIEW_BASE = hashNoView();
}
function endSearch() {
  UI.q = ''; const qi = $('#q'); if (qi) qi.value = ''; SF = SF_DEF();
  if (hashBase() !== '#/search') return render();
  if (SEARCH_PUSHED) { SEARCH_PUSHED = false; history.back(); return; }
  history.replaceState(null, '', SEARCH_FROM && !/^#\/search/.test(SEARCH_FROM) ? SEARCH_FROM : '#/drive'); route();
}
// Settings sections have their own address too: <page>?settings=storage reopens Storage on reload or from a link
const hashSettings = () => { const s = hashParams().get('settings'); return s && SECTIONS.some((x) => x[0] === s) ? s : null; };
function noteSettingsHash(sec) {
  if (!UI.loaded || /^#\/(s|i)\//.test(location.hash) || (!sec && !hashSettings())) return;
  const p = hashParams(); if (sec) p.set('settings', sec); else p.delete('settings');
  const t = p.toString().replace(/\+/g, '%20'), want = (hashBase() || '#/drive') + (t ? '?' + t : '');
  if (location.hash !== want) history.replaceState(null, '', want);
}
const hashView = () => { const m = location.hash.match(/[?&]view=([^&]+)/); return m ? decodeURIComponent(m[1]) : null; };
const ROUTES = ['drive', 'photos', 's', 'i', 'shared', 'starred', 'recent', 'trash', 'search'];
function parseHash() {
  const parts = hashBase().replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = parts;
  if (!a) return CFG.startPage === 'photos' ? { view: 'photos', tab: 'library' } : { view: 'drive', id: 'root' };
  if (a === 'drive') { if (!b) return { view: 'drive', id: 'root' }; const f = it(b); return f && f.type === 'folder' && live(f) ? { view: 'drive', id: b } : { view: 'missing', what: 'folder' }; }
  if (a === 'photos') {
    if (b === 'album') return S.albums.some((x) => x.id === c) ? { view: 'photos', tab: 'album', album: c } : { view: 'missing', what: 'album' };
    if (b === 'duplicates') return { view: 'photos', tab: 'duplicates' };
    if (!b || ['starred', 'favorites', 'albums', 'library'].includes(b)) return { view: 'photos', tab: b === 'starred' || b === 'favorites' ? 'favorites' : b === 'albums' ? 'albums' : 'library' };
    return { view: 'missing', what: 'page' };
  }
  if (a === 'search') return { view: 'search' };
  if (a === 's' && b) return { view: 'link', token: b };
  if (a === 'i' && b) return { view: 'item', id: b };
  if (['shared', 'starred', 'recent', 'trash'].includes(a)) return { view: a };
  return { view: 'missing', what: 'page' };
}
// The route from the address alone, before any data is here (for the first paint's skeletons)
function rawRoute() {
  const [a, b, c] = hashBase().replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (!a) return CFG.startPage === 'photos' ? { view: 'photos', tab: 'library' } : { view: 'drive', id: 'root' };
  if (a === 'drive') return { view: 'drive', id: b || 'root' };
  if (a === 'photos') return b === 'album' && c ? { view: 'photos', tab: 'album', album: c } : b === 'duplicates' ? { view: 'photos', tab: 'duplicates' } : { view: 'photos', tab: b === 'starred' || b === 'favorites' ? 'favorites' : b === 'albums' ? 'albums' : 'library' };
  if (['shared', 'starred', 'recent', 'trash'].includes(a)) return { view: a };
  if (a === 'search') return { view: 'drive', id: 'root' };
  return { view: 'missing', what: 'page' };
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function openFound(x) {
  if (x.type === 'folder') { history.replaceState(null, '', '#/drive/' + x.id); return { view: 'drive', id: x.id }; }
  history.replaceState(null, '', x.parent ? '#/drive/' + x.parent : '#/shared'); const r = parseHash(); setTimeout(() => openViewer([x.id], 0), 60); return r;
}
async function redeem(token) {
  try {
    const rows = await q(sb.rpc('shelf_redeem_share_link', { p_token: token }));
    const row = rows && rows[0]; if (!row) throw new Error('This link was turned off or doesn’t exist');
    await loadAll();
    const x = it(row.item_id);
    if (!x || !live(x)) throw new Error('This item is no longer available');
    if (!mine(x)) toast(`Opened “${x.name}” · you can ${row.permission === 'edit' ? 'edit' : 'view'}`);
    UI.route = openFound(x);
  } catch (e) { history.replaceState(null, '', '#/drive'); UI.route = { view: 'drive', id: 'root' }; toast(errMsg(e)); }
  render();
}
function route() {
  if (!S.me.id) return; // signed out: the sign-in screen is showing
  if (!UI.loaded) { UI.route = rawRoute(); document.body.classList.remove('side-open'); render(); $('#content').scrollTop = 0; return; }
  let r = parseHash();
  if (r.view === 'link') { $('#content').innerHTML = `<div class="empty"><b>Opening shared link…</b></div>`; return redeem(r.token); }
  if (r.view === 'item') {
    const x = it(r.id);
    if (x && live(x)) r = openFound(x);
    else { history.replaceState(null, '', '#/drive'); r = { view: 'drive', id: 'root' }; setTimeout(() => toast('You don’t have access to that item, or it was deleted'), 60); }
  }
  if (r.view === 'shared' && !hasSharedWithMe()) { history.replaceState(null, '', '#/drive'); r = { view: 'drive', id: 'root' }; }
  if (r.view === 'search') {
    // A search address (typed, reloaded, shared or reached with Back): the results over the page it was made from
    const p = hashParams(), q = (p.get('q') || '').trim();
    SF = SF_DEF(); const lib = p.get('in'), type = p.get('type'), date = p.get('date');
    if (['drive', 'photos'].includes(lib)) SF.lib = lib; if (SF_TYPES.some((t) => t[0] === type)) SF.type = type; if (SF_DATES.some((t) => t[0] === date)) SF.date = date; SF.starred = p.get('starred') === '1';
    if (!q && !sfOn()) { history.replaceState(null, '', '#/drive'); return route(); }
    UI.q = q; const s = $('#q'); if (s && s.value.trim() !== q) s.value = q;
    if (!UI.route || UI.route.view === 'search' || UI.route.view === 'missing') UI.route = { view: 'drive', id: 'root' };
    UI.sel.clear(); dropMenus(); document.body.classList.remove('side-open');
    render(); $('#content').scrollTop = 0; VIEW_BASE = hashNoView(); syncViewerToHash(); return;
  }
  UI.route = r; UI.sel.clear(); dropMenus();
  if (searching()) { UI.q = ''; SF = SF_DEF(); SEARCH_PUSHED = false; const s = $('#q'); if (s) s.value = ''; }
  document.body.classList.remove('side-open');
  render(); $('#content').scrollTop = 0;
  VIEW_BASE = hashNoView(); syncViewerToHash();
}
// Back/forward between a page and a preview on it only opens or closes the preview: the page underneath stays put
let VIEW_BASE = null;
function onHash() {
  const ss = UI.loaded ? hashSettings() : null;
  if (ss && hashNoView() === VIEW_BASE) return openSettings(ss); // same page: only Settings opens (or changes section)
  if (UI.loaded && VIEW_BASE !== null && hashNoView() === VIEW_BASE && !/^#\/(s|i)\//.test(location.hash)) return syncViewerToHash();
  route();
  if (ss) openSettings(ss);
}
function syncViewerToHash() {
  if (!UI.loaded) return;
  const id = hashView();
  if (!id) { if (V) closeViewer(true); return; }
  if (V && V.ids[V.index] === id) return;
  const x = it(id);
  if (!x || !live(x) || x.type !== 'file' || (x.lib === 'photos' && !mine(x))) { history.replaceState(null, '', hashNoView()); if (V) closeViewer(true); setTimeout(() => toast('That file isn’t available. It may have been deleted, or you don’t have access.'), 60); return; }
  if (x.lib === 'photos' && (UI.route.view === 'photos' || UI.route.view === 'starred')) { const list = UI.route.view === 'photos' ? photoList(UI.route) : sorted(starredPhotos()); const i = list.findIndex((y) => y.id === id); return openViewer(i > -1 ? list.map((y) => y.id) : [id], Math.max(0, i), { album: UI.route.tab === 'album' ? UI.route.album : null }); }
  openFile(id);
}
// The browser tab says where you are: the page, or the open file's name
function PAGE_TITLE(r) {
  if (r.view === 'drive') return r.id === 'root' ? 'My Drive' : (it(r.id) || {}).name || 'My Drive';
  if (r.view === 'photos') { const al = r.tab === 'album' && albumOf(r.album); return al ? al.name : ({ favorites: 'Starred photos', albums: 'Albums', album: 'Album', duplicates: 'Duplicates' })[r.tab] || 'Photos'; }
  return ({ shared: 'Shared with me', starred: 'Starred', recent: 'Recent', trash: 'Trash', search: 'Search', missing: 'Not found' })[r.view] || '';
}
function setTitle() {
  const x = V && it(V.ids[V.index]); const r = UI.route;
  if (x) { document.title = `${x.name} - Shelf`; return; }
  if (!UI.loaded || !S.me.id) {
    // Signed out, or still loading: the sign-in page's name, or the page being opened (names of folders and albums follow)
    if (AUTH) { document.title = 'Sign in - Shelf'; return; }
    const p = rawRoute(), t = storedUid() && !(p.view === 'drive' && p.id !== 'root') ? PAGE_TITLE(p) : ''; document.title = t ? `${t} - Shelf` : 'Shelf'; return;
  }
  if (consentFor) { document.title = `Connect ${consentFor} - Shelf`; return; }
  if (searching()) { document.title = UI.q ? `“${UI.q}” - Search - Shelf` : 'Search - Shelf'; return; }
  document.title = `${PAGE_TITLE(r) || 'Shelf'} - Shelf`;
}
function uploadTarget() {
  const r = UI.route;
  if (r.view === 'drive' && !searching()) { const f = it(r.id); if (r.id === 'root' || (f && canEdit(f))) return r.id; }
  return 'root';
}
const folderLabel = (id) => id === 'root' ? 'My Drive' : (it(id) ? it(id).name : 'My Drive');

// ---------- Render: sidebar ----------
// Sidebar: Google Drive-style buttons. No folder tree: folders open from the grid and breadcrumbs.
// Each number is what you find on that page: files in Drive (in every folder), photos and videos, and the items
// listed under Shared, Starred, Recent and Trash. Nothing there = no number.
const sideCounts = () => ({ drive: all().filter((x) => x.type === 'file' && mine(x) && live(x)).length, photos: photos().length, shared: all().filter((x) => x.sharedWithMe && !x.parent && live(x)).length, starred: starredDrive().length + starredPhotos().length, recent: recentList().length, trash: trashList().length });
const COUNT_WORD = { drive: 'file', photos: 'photo or video', recent: 'recent file' };
// Sharing is links-only now; older person shares may still give access to someone else's items, so the section
// stays reachable only while there is something in it
const hasSharedWithMe = () => all().some((x) => x.sharedWithMe && !x.parent && live(x));
// Daylight's sidebar grammar (Dec 20): brand row with the collapse control, the New pill, fixed-height rows, then a
// pinned footer (storage, profile). Collapsed = Daylight's 64px icon rail, remembered on this device only.
const RAIL_KEY = 'shelf.rail';
const railOn = () => { try { return localStorage.getItem(RAIL_KEY) === '1'; } catch (e) { return false; } };
function setRail(on) {
  try { localStorage.setItem(RAIL_KEY, on ? '1' : '0'); } catch (e) {}
  closeMenu(); document.documentElement.classList.toggle('side-rail', on); renderSide();
  const f = $(on ? '#side .side-expand' : '#side .side-collapse'); if (f) f.focus({ preventScroll: true });
}
// ---------- App switcher ----------
// The same switcher as Letter's (letter-app js/main.js): a menu of the three apps, the one you're in ticked. The
// whole brand block (logo, name, chevron) opens it, and the menu lines up with the block's left edge. Marks are drawn in the text colour of the theme (#111 on light, white on dark).
const appLogo = (inner) => `<svg class="app-logo" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true">${inner}</svg>`;
const APPS = [
  ['Daylight', 'https://calendar.joeynatale.com/', '<path d="M96 336a160 160 0 0 1 320 0z"/><rect x="64" y="368" width="384" height="24"/>'],
  ['Shelf', '', '<path d="M96 120a8 8 0 0 1 8-8h64a8 8 0 0 1 8 8v216H96z"/><path d="M196 184a8 8 0 0 1 8-8h48a8 8 0 0 1 8 8v152h-64z"/><path d="M274 159a8 8 0 0 1 5-10l59-20a8 8 0 0 1 10 5l66 202h-81z"/><rect x="64" y="368" width="384" height="24"/>'],
  ['Letter', 'https://mail.joeynatale.com/', '<mask id="app-letter-m"><rect width="512" height="512" fill="white"/><path d="M112 176l144 104 144-104v36L256 316 112 212z" fill="black"/></mask><rect x="96" y="152" width="320" height="208" rx="12" mask="url(#app-letter-m)"/><rect x="64" y="392" width="384" height="24"/>'],
];
function appsMenu(b) {
  const busy = UI.uploads.some((u) => u.state === 'up' || u.state === 'queued'); // leaving this tab would stop a running upload
  openMenu(b, APPS.map(([label, url, mark]) => ({ label, lead: appLogo(mark), check: !url, run: () => { if (!url) return; if (busy) window.open(url, '_blank', 'noopener'); else location.assign(url); } })), { cls: 'app-menu' });
}
function renderSide() {
  queueMicrotask(noteView);
  const r = UI.route, q = searching(), rail = railOn();
  document.documentElement.classList.toggle('side-rail', rail);
  // Until the first load lands, the numbers come from this device's last visit (never a placeholder)
  const counts = UI.loaded ? sideCounts() : (BOOT && BOOT.uid === S.me.id && BOOT.counts) || {};
  const count = (key) => { const n = counts[key] || 0; return n ? `<span class="count" aria-label="${plural(n, COUNT_WORD[key] || 'item', key === 'photos' ? 'photos and videos' : '')}">${n > 999 ? '999+' : n}</span><b class="rail-badge" aria-hidden="true">${n > 99 ? '99+' : n}</b>` : ''; };
  const nav = (key, label, icon, hash, extra = '') => { const sel = !q && r.view === key; return `<button class="nav side-row ${sel ? 'sel' : ''}" data-go="${hash}" title="${label}" ${sel ? 'aria-current="page"' : ''} ${extra}>${ic(icon)}<span class="lbl">${label}</span>${count(key)}</button>`; };
  const u = used(), pct = u > 0 ? Math.min(100, Math.max(1.5, u / QUOTA * 100)).toFixed(1) : 0;
  $('#side').innerHTML = `
    <div class="side-top">
      <div class="brand-row">
        <button class="brand-home app-switch" data-act="apps" title="Switch app" aria-label="Shelf, switch app" aria-haspopup="menu" aria-expanded="false"><span class="logo-tile" aria-hidden="true">${logoMark()}</span><span class="brand-text"><span class="brand-name">Shelf</span><span class="brand-sub">Drive and Photos</span></span><span class="app-chev" aria-hidden="true">${ic('chevUD')}</span></button>
        <button class="icon-btn side-collapse" data-act="rail" data-v="1" aria-label="Collapse sidebar" title="Collapse sidebar">${ic('collapse', 'sm')}</button>
      </div>
      <button class="create-pill" data-act="new-menu" aria-haspopup="menu" aria-label="New" title="New">${ic('plus')}<span class="create-label">New</span><span class="create-chev" aria-hidden="true">${ic('chevD', 'xs')}</span></button>
    </div>
    <nav class="side-scroll" aria-label="Sections">
      ${nav('drive', 'My Drive', 'drive', '#/drive', 'data-drop="root"')}
      ${nav('photos', 'Photos', 'photos', '#/photos')}
      ${hasSharedWithMe() ? nav('shared', 'Shared with me', 'shared', '#/shared') : ''}
      ${nav('starred', 'Starred', 'star', '#/starred')}
      ${nav('recent', 'Recent', 'recent', '#/recent')}
      ${nav('trash', 'Trash', 'trash', '#/trash', 'data-drop="trash"')}
    </nav>
    <div class="side-bottom">
      <div class="side-label" id="side-storage-h">Storage</div>
      <button class="side-storage" aria-describedby="side-storage-h" data-act="settings" data-sec="storage" aria-label="Storage: ${fmtSize(u)} of 15 GB used" title="${esc(storageSplitLabel())}">
        <span class="st-rail" aria-hidden="true">${ic('disk')}</span>
        <span class="st-text">${fmtSize(u)} of 15 GB used</span>
        <span class="meter" aria-hidden="true"><i style="width:${pct}%"></i></span>
      </button>
      <button class="nav side-row side-expand" data-act="rail" data-v="0" aria-label="Expand sidebar" title="Expand sidebar">${ic('expand')}<span class="lbl">Expand sidebar</span></button>
      <div class="profile-wrap">
        <button class="profile-row" data-act="profile" aria-haspopup="menu" aria-label="Account: ${esc(S.me.name)}" title="Account">${meAv('s38')}<span class="who"><b>${esc(S.me.name)}</b><span>${esc(S.me.email || '')}</span></span><span class="dots" aria-hidden="true">${ic('dotsV', 'sm')}</span></button>
      </div>
    </div>`;
  // A redraw (a sync, an upload) replaces the buttons: an open sidebar menu keeps working from its new one
  const was = menuEl && menuEl._anchor;
  if (was && !was.isConnected && was.dataset.act) { const now = $(`#side [data-act="${was.dataset.act}"]`); if (now) { menuEl._anchor = now; now.setAttribute('aria-expanded', 'true'); } }
}

// ---------- Render: toolbar ----------
function buildToolbar() {
  $('#toolbar').innerHTML = `
    <button class="icon-btn menu-btn" data-act="side" aria-label="Open navigation">${ic('menu')}</button>
    <label class="search">${ic('search', 'sm')}<input id="q" type="search" placeholder="Search in Shelf" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="spop" aria-label="Search"><button type="button" class="search-x" data-act="clear-search" aria-label="Clear search" title="Clear search">${ic('x', 'xs')}</button><kbd>/</kbd></label>
    <span class="spacer"></span>
    <div class="seg icons" id="layout-seg" role="group" aria-label="Layout">
      <button data-act="layout" data-v="grid" aria-label="Grid view" title="Grid view">${ic('grid', 'sm')}</button>
      <button data-act="layout" data-v="list" aria-label="List view" title="List view">${ic('list', 'sm')}</button>
    </div>
    <button class="btn" id="tb-new" data-act="new-folder" title="New folder">${ic('folderPlus')}<span class="lbl-txt">New folder</span></button>
    <button class="btn primary" id="tb-up" data-act="upload" title="Upload">${ic('upload')}<span class="lbl-txt">Upload</span></button>
    <button class="btn primary" id="tb-upp" data-act="upload-photos" title="Upload photos">${ic('upload')}<span class="lbl-txt">Upload photos</span></button>`;
  const q = $('#q');
  // Typing never waits on the page: results redraw once per frame with the latest text, and the sidebar only when
  // search starts or ends
  let qRaf = 0;
  q.addEventListener('input', () => {
    if (qRaf) return; qRaf = requestAnimationFrame(() => { qRaf = 0; const v = q.value.trim(), was = searching(); if (v === UI.q) return; if (!v && !sfOn()) return endSearch(); UI.q = v; if (!was) renderSide(); renderContent(); });
  });
  q.addEventListener('input', () => { if (q.value) closeSearchPop(); else openSearchPop(); });
  q.addEventListener('focus', openSearchPop); q.addEventListener('click', openSearchPop);
  q.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== q) closeSearchPop(); }, 120));
  q.addEventListener('keydown', (e) => {
    const its = SPOP ? $$('[data-pi]', SPOP) : [], cur = its.findIndex((x) => x.classList.contains('kb'));
    if (its.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault(); const n = e.key === 'ArrowDown' ? (cur + 1) % its.length : (cur <= 0 ? its.length : cur) - 1;
      its.forEach((x, i) => x.classList.toggle('kb', i === n)); q.setAttribute('aria-activedescendant', its[n].id); its[n].scrollIntoView({ block: 'nearest' }); return;
    }
    if (e.key === 'Enter') { if (cur > -1) { e.preventDefault(); return pickSearch(its[cur]); } rememberSearch(q.value); closeSearchPop(); }
    if (e.key === 'Escape' && !menuEl) { if (SPOP) { e.stopPropagation(); return closeSearchPop(); } q.blur(); endSearch(); }
  });
}
// The panel under the search box, as in Letter: recent searches and one-tap filters. It steps aside as you type.
const RECENT_KEY = 'shelf.searches';
const recentSearches = () => { try { const l = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; } catch (e) { return []; } };
function rememberSearch(v) { v = String(v || '').trim(); if (v.length < 2) return; try { localStorage.setItem(RECENT_KEY, JSON.stringify([v, ...recentSearches().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 5))); } catch (e) {} }
const SF_QUICK = [['type', 'folder', 'Folders'], ['type', 'doc', 'Documents'], ['type', 'pdf', 'PDFs'], ['type', 'image', 'Photos and images'], ['type', 'video', 'Videos'], ['starred', true, 'Starred'], ['date', '7', 'Past 7 days'], ['date', '30', 'Past 30 days']];
let SPOP = null;
function closeSearchPop() { if (!SPOP) return; SPOP.remove(); SPOP = null; const q = $('#q'); q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); }
function openSearchPop() {
  const q = $('#q'); if (!UI.loaded || searching() || document.activeElement !== q) return; // the results page has the same chips itself
  if (!SPOP) {
    SPOP = document.createElement('div'); SPOP.className = 'spop'; SPOP.id = 'spop'; SPOP.setAttribute('role', 'listbox'); SPOP.setAttribute('aria-label', 'Search suggestions');
    SPOP.addEventListener('mousedown', (e) => { e.preventDefault(); }); // the search box keeps the focus
    SPOP.addEventListener('click', (e) => { const b = e.target.closest('[data-pi]'); if (b) pickSearch(b); });
    document.body.appendChild(SPOP);
  }
  const has = q.value.trim().toLowerCase(), rec = recentSearches().filter((x) => x.toLowerCase() !== has); let n = 0;
  const opt = (on) => `data-pi id="sp-${n++}" role="option" aria-selected="${on}" tabindex="-1"`;
  SPOP.innerHTML = (rec.length ? `<div class="mh">Recent</div>${rec.map((x) => `<button class="sp-rec" ${opt(false)} data-set="${esc(x)}">${ic('recent', 'sm')}<span>${esc(x)}</span></button>`).join('')}` : '')
    + `<div class="mh">Filters</div><div class="sp-chips">${SF_QUICK.map(([k, v, l], i) => { const on = SF[k] === v; return `<button class="chip ${on ? 'on' : ''}" ${opt(on)} data-qf="${i}">${k === 'starred' ? ic('star', 'xs' + (on ? ' filled' : '')) : ''}${l}</button>`; }).join('')}</div>`;
  const r = q.closest('.search').getBoundingClientRect(); SPOP.style.left = r.left + 'px'; SPOP.style.top = r.bottom + 6 + 'px'; SPOP.style.width = r.width + 'px';
  q.setAttribute('aria-expanded', 'true');
}
function pickSearch(b) {
  const q = $('#q'); closeSearchPop();
  if (b.dataset.set != null) { q.value = UI.q = b.dataset.set; rememberSearch(UI.q); }
  else { const [k, v] = SF_QUICK[b.dataset.qf]; SF[k] = SF[k] === v ? SF_DEF()[k] : v; }
  sfChanged();
}
addEventListener('resize', closeSearchPop);
function updateToolbar() {
  const v = UI.route.view;
  const hideLayout = !searching() && (v === 'photos' || v === 'trash');
  $('#layout-seg').hidden = hideLayout;
  // Only actions that apply here: New folder and Upload belong to a Drive folder you can add to; Upload photos to Photos
  const photosV = !searching() && v === 'photos', driveV = !searching() && v === 'drive';
  const canAdd = driveV && (UI.route.id === 'root' || canEdit(it(UI.route.id) || {}));
  const al = photosV && UI.route.tab === 'album' ? albumOf(UI.route.album) : null;
  $('#tb-new').hidden = !canAdd; $('#tb-up').hidden = !canAdd; $('#tb-upp').hidden = !photosV || (al && !canEditAlbum(al));
  $('#layout-seg').hidden = hideLayout || (!searching() && (v === 'missing' || (v === 'starred' && !starredDrive().length && !starredPhotos().length)));
  $$('#layout-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === UI.layout));
}

// ---------- Render: content ----------
function render() { renderSide(); updateToolbar(); renderContent(); }
// Long pages (a big Photos library, a folder with hundreds of files, broad search results) show their first screens
// at once and build the rest right after, in small slices between frames, so opening them never freezes the page.
// A redraw of the same page (a sync, a change you made) builds everything at once, so the scroll position holds.
const PROG = { on: false, budget: 0, n: 0, q: [], t: 0 };
const PROG_FIRST = 180, PROG_SLICE = 120;
function lazyJoin(list, fn) {
  if (!PROG.on || list.length <= PROG.budget) { PROG.budget -= list.length; return list.map(fn).join(''); }
  const first = Math.max(0, PROG.budget); PROG.budget = 0;
  const k = ++PROG.n; PROG.q.push({ k, list, fn, i: first });
  return list.slice(0, first).map(fn).join('') + `<template data-rest="${k}"></template>`;
}
function pumpRest() {
  clearTimeout(PROG.t); if (!PROG.q.length) return;
  PROG.t = setTimeout(() => {
    const t0 = performance.now();
    while (PROG.q.length && performance.now() - t0 < 12) {
      const j = PROG.q[0], tpl = document.querySelector(`#content template[data-rest="${j.k}"]`);
      if (!tpl) { PROG.q.shift(); continue; }
      const end = Math.min(j.list.length, j.i + PROG_SLICE);
      tpl.insertAdjacentHTML('beforebegin', j.list.slice(j.i, end).map((x, n) => j.fn(x, j.i + n)).join('')); j.i = end;
      if (end >= j.list.length) { tpl.remove(); PROG.q.shift(); }
    }
    if (PROG.q.length) pumpRest(); else syncSel();
  }, 16);
}
// Anything that needs every tile on the page (Select all) finishes the build first
function flushRest() { while (PROG.q.length) { const j = PROG.q.shift(), tpl = document.querySelector(`#content template[data-rest="${j.k}"]`); if (!tpl) continue; tpl.insertAdjacentHTML('beforebegin', j.list.slice(j.i).map((x, n) => j.fn(x, j.i + n)).join('')); tpl.remove(); } clearTimeout(PROG.t); }
let lastView = '', lastQ = '';
function renderContent() {
  queueMicrotask(noteView);
  const c = $('#content'); const r = UI.route; imgN = 0;
  updateToolbar();
  // A new section or layout eases in; a refresh of the same view swaps in place with no motion
  const vk = (searching() ? 'q' : viewKey()) + '|' + UI.layout;
  if (vk !== lastView && lastView) { c.classList.remove('view-anim'); void c.offsetWidth; c.classList.add('view-anim'); }
  PMEMO.key = ''; PROG.q = []; clearTimeout(PROG.t); const sq = searching() ? searchHash() : ''; PROG.on = vk !== lastView || (!!sq && sq !== lastQ); lastQ = sq; PROG.budget = sq ? 60 : PROG_FIRST; // the same search redrawn (content results arriving) keeps its scroll
  lastView = vk;
  c.dataset.view = searching() ? 'search' : r.view;
  if (!UI.loaded) { setTitle(); return c.innerHTML = skeletonView(); }
  if (searching()) { c.innerHTML = searchView(); syncSearchHash(); setTitle(); return pumpRest(); }
  if (r.view === 'drive') c.innerHTML = driveView(r.id);
  else if (r.view === 'photos') c.innerHTML = photosView(r);
  else if (r.view === 'shared') c.innerHTML = sharedView();
  else if (r.view === 'starred') c.innerHTML = starredView();
  else if (r.view === 'recent') c.innerHTML = recentView();
  else if (r.view === 'trash') c.innerHTML = trashView();
  else if (r.view === 'missing') c.innerHTML = missingView(r);
  rememberShape(); syncSel(); pumpRest(); setTitle();
}
// ---------- Selection (Photos): toggles update the page in place, so nothing reloads or jumps ----------
const selecting = () => UI.selMode || UI.sel.size > 0;
const selectable = () => { if (selecting()) flushRest(); return [...document.querySelectorAll('#content .ph .pick')].map((b) => b.dataset.id); };
function selBarHtml() {
  const r = UI.route, n = UI.sel.size, a = r.tab === 'album' ? albumOf(r.album) : null, own = !a || ownAlbum(a);
  const ids = selectable(), all = ids.length > 0 && ids.every((id) => UI.sel.has(id)), dis = n ? '' : 'disabled';
  const B = (act, icon, label, cls = '') => `<button class="btn sm ${cls}" data-act="${act}" ${dis} title="${label}" aria-label="${label}">${ic(icon)}<span>${label}</span></button>`;
  return `<button class="icon-btn sm" data-act="sel-clear" aria-label="Exit selection" title="Exit selection (Esc)">${ic('x')}</button>
    <b class="sel-n" aria-live="polite">${n ? `${n} selected` : 'Select photos'}</b>
    <button class="btn sm ghost sel-all" data-act="sel-all" ${ids.length ? '' : 'disabled'}>${all ? 'Deselect all' : 'Select all'}</button>
    <span class="sel-acts">${B('sel-dl', 'download', 'Download')}${own ? B('sel-album', 'album', 'Add to album') + B('sel-fav', 'star', 'Star') : ''}${a ? B('sel-unalbum', 'minus', 'Remove from album') : ''}${own ? B('sel-del', 'trash', 'Delete', 'danger') : ''}</span>`;
}
function syncSel() {
  const main = $('#main'); if (!main) return;
  const on = UI.loaded && !searching() && UI.route.view === 'photos' && UI.route.tab !== 'albums' && selecting() && selectable().length > 0;
  if (!on && (UI.sel.size || UI.selMode) && UI.route.view !== 'photos') UI.sel.clear();
  // Only tiles whose state changed are touched
  const setA = (el, k, v) => { v = String(v); if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
  document.querySelectorAll('#content .ph[data-photo]').forEach((el) => { const s = UI.sel.has(el.dataset.photo); if (el.classList.contains('on') !== s) el.classList.toggle('on', s); const b = el.querySelector('.pick'); if (b) setA(b, 'aria-pressed', s); });
  document.querySelectorAll('#content .pgrid').forEach((g) => { if (g.classList.contains('selecting') !== on) g.classList.toggle('selecting', on); });
  document.querySelectorAll('#content .sel-toggle').forEach((b) => setA(b, 'aria-pressed', on));
  let bar = $('#selbar');
  if (on) {
    if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; bar.className = 'selbar float'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Selection'); main.appendChild(bar); requestAnimationFrame(() => bar.classList.add('in')); }
    bar.classList.remove('out'); const h = selBarHtml(); if (bar._h !== h) { bar._h = h; bar.innerHTML = h; }
  } else if (bar && !bar.classList.contains('out')) { bar.classList.add('out'); bar.classList.remove('in'); setTimeout(() => { if (bar.classList.contains('out')) bar.remove(); }, 160); }
}
function toggleSel(id, force) { const s = force === undefined ? !UI.sel.has(id) : force; s ? UI.sel.add(id) : UI.sel.delete(id); syncSel(); }
// Phones: press and hold a photo to start selecting
(() => {
  let t = null, sx = 0, sy = 0, fired = 0;
  const cancel = () => { clearTimeout(t); t = null; };
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return; const ph = e.target.closest('#content .ph[data-photo]'); if (!ph || !ph.querySelector('.pick')) return;
    sx = e.clientX; sy = e.clientY; cancel();
    t = setTimeout(() => { t = null; fired = Date.now(); UI.selMode = true; toggleSel(ph.dataset.photo, true); if (navigator.vibrate) navigator.vibrate(10); }, 450);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); }, { passive: true });
  ['pointerup', 'pointercancel', 'scroll'].forEach((ev) => document.addEventListener(ev, cancel, { passive: true, capture: true }));
  // the click and the long-press menu that follow a hold are swallowed
  document.addEventListener('click', (e) => { if (Date.now() - fired < 700 && e.target.closest('#content .ph')) { e.preventDefault(); e.stopImmediatePropagation(); fired = 0; } }, true);
  document.addEventListener('contextmenu', (e) => { if (Date.now() - fired < 1200 && e.target.closest('#content .ph')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
})();
// ---------- Skeletons: the same boxes as the real page, so nothing moves when it lands ----------
const viewKey = () => { const r = UI.route; return r.view === 'drive' ? 'drive/' + r.id : r.view === 'photos' ? 'photos/' + (r.tab === 'album' ? 'album/' + r.album : r.tab) : r.view; };
// After a real render, note the page's shape (its header and how many cards of each kind) for the next first paint
function rememberShape() {
  if (!BOOT || BOOT.uid !== S.me.id || searching()) return;
  const c = $('#content'), out = [];
  [...c.children].forEach((el) => {
    const k = el.classList;
    if (k.contains('page-head')) out.push(['head', el.outerHTML.replace(/data-act="[^"]*"/g, '').slice(0, 4000)]);
    else if (k.contains('sec-h')) out.push(['sec', el.innerHTML.slice(0, 300)]);
    else if (k.contains('fgrid')) out.push(['fgrid', el.children.length]);
    else if (k.contains('cgrid')) out.push(['cgrid', el.children.length]);
    else if (k.contains('pgrid')) out.push(['pgrid', el.children.length]);
    else if (k.contains('agrid')) out.push(['agrid', el.children.length]);
    else if (k.contains('list')) out.push(['list', el.querySelectorAll('.lrow').length, k.contains('trash') ? 1 : 0, (el.querySelector('.lhead') || {}).outerHTML || '']);
    else if (k.contains('selbar')) {}
    else out.push(['gap']); // empty state and anything else: leave the space blank until it's real
  });
  const key = viewKey() + '|' + UI.layout, sh = BOOT.shapes || (BOOT.shapes = {});
  const j = JSON.stringify(out); if (sh[key] && JSON.stringify(sh[key]) === j) return;
  delete sh[key]; sh[key] = out;
  const ks = Object.keys(sh); if (ks.length > 40) ks.slice(0, ks.length - 40).forEach((x) => delete sh[x]);
  saveBoot();
}
const SK = (w, cls = '') => `<span class="sk sk-line ${cls}" style="width:${w}"></span>`;
function skelBlock(b) {
  const n = (k) => Array.from({ length: Math.min(b[1], 60) }, (_, i) => k(i)).join('');
  if (b[0] === 'head') return b[1];
  if (b[0] === 'sec') return `<div class="sec-h">${b[1]}</div>`;
  if (b[0] === 'fgrid') return `<div class="fgrid">${n((i) => `<div class="fcard sk-card"><span class="sk sk-ic"></span>${SK(30 + (i * 17) % 35 + '%')}</div>`)}</div>`;
  if (b[0] === 'cgrid') return `<div class="cgrid">${n((i) => `<div class="card sk-card"><div class="thumb sk"></div><div class="card-b"><div class="t"><b>${SK(45 + (i * 23) % 40 + '%')}</b><span>${SK('38%', 'sm')}</span></div><span class="icon-btn sm"></span></div></div>`)}</div>`;
  if (b[0] === 'pgrid') return `<div class="pgrid">${n(() => '<div class="ph sk"></div>')}</div>`;
  if (b[0] === 'agrid') return `<div class="agrid">${n((i) => `<div class="album"><div class="cover sk"></div><b>${SK(40 + (i * 19) % 40 + '%')}</b><span>${SK('30%', 'sm')}</span></div>`)}</div>`;
  if (b[0] === 'list') return `<div class="list ${b[2] ? 'trash' : ''}">${b[3] || ''}${n((i) => `<div class="lrow sk-card"><div class="n"><span class="sk sk-ic"></span>${SK(25 + (i * 13) % 30 + '%')}</div>${b[2] ? '' : `<div class="c">${SK('60%', 'sm')}</div>`}<div class="c">${SK('50%', 'sm')}</div><div class="c">${SK('45%', 'sm')}</div>${b[2] ? '<div class="acts"></div>' : '<span></span>'}</div>`)}</div>`;
  return '';
}
function skeletonView() {
  const r = UI.route, key = viewKey() + '|' + UI.layout;
  let shape = BOOT && BOOT.uid === S.me.id && BOOT.shapes && BOOT.shapes[key];
  if (!shape) {
    const head = (t, sub) => ['head', `<div class="page-head"><div class="grow">${t}${sub ? `<div class="sub">${SK('140px', 'sm')}</div>` : ''}</div></div>`];
    const title = r.view === 'drive' ? (r.id === 'root' ? `<nav class="crumbs"><span class="crumb cur">My Drive</span></nav>` : `<div class="crumbs">${SK('220px', 'lg')}</div>`) : `<h1>${({ photos: 'Photos', shared: 'Shared with me', starred: 'Starred', recent: 'Recent', trash: 'Trash' })[r.view] || ''}</h1>`;
    const list = UI.layout === 'list' && r.view !== 'photos';
    shape = r.view === 'photos' ? (r.tab === 'albums' ? [head(title), ['agrid', 4]] : [head(title, 1), ['sec', SK('70px', 'sm')], ['pgrid', 12]])
      : r.view === 'trash' ? [head(title, 1), ['list', 4, 1, '']]
      : list ? [head(title, r.view !== 'drive' && r.view !== 'starred'), ['list', 8, 0, '']]
      : r.view === 'drive' ? [head(title), ['sec', 'Folders'], ['fgrid', 3], ['sec', 'Files'], ['cgrid', 8]]
      : [head(title, r.view !== 'starred'), ['cgrid', 8]];
  }
  return `<div class="skel" inert aria-busy="true" aria-label="Loading">${shape.map(skelBlock).join('')}</div>`;
}
function sorted(list) {
  const { key, dir } = UI.sort;
  const v = searching() ? 'search' : UI.route.view;
  const when = (x) => v === 'trash' ? (x.trashedAt || x.modified) : v === 'shared' && x.sharedAt ? x.sharedAt : x.modified;
  const val = (x) => key === 'name' ? x.name.toLowerCase() : key === 'date' ? when(x) : (x.type === 'folder' ? folderSize(x.id) : x.size || 0);
  return list.slice().sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    const A = val(a), B = val(b);
    return (A < B ? -1 : A > B ? 1 : 0) * dir || a.name.localeCompare(b.name);
  });
}
const dateWord = () => ({ trash: 'Deleted', shared: 'Shared' }[searching() ? '' : UI.route.view] || 'Modified');
const sortLabel = () => ({ name: 'Name', date: dateWord(), size: 'Size' }[UI.sort.key]);
// In list view the column headers are the sort control, so this button only shows where the headers are hidden (phones)
const sortBtn = (list = UI.layout === 'list') => `<button class="btn sm ghost sort-btn ${list ? 'list-dup' : ''}" data-act="sort-menu">${sortLabel()} ${ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs')}</button>`;

function thumbHtml(x) {
  if (x.kind === 'image') return `<img ${isrc(x)} alt="" loading="${imgN++ < 12 ? 'eager' : 'lazy'}" decoding="async" draggable="false">${fbTile(x)}`;
  if (x.kind === 'video') return `${vthumb(x)}${fbTile(x)}${vbadge(x)}`;
  if (docThumbable(x)) return `${docPreview(x)}<img ${isrc(x, 'doc-th')} alt="" loading="lazy" decoding="async" draggable="false">`; // the first page, over the file-type tile until it's ready
  return docPreview(x);
}
let imgN = 0;
// Documents get a clean file-type tile (no made-up page content): the type's icon, its name and extension
// Documents whose first page Shelf can draw (PDF, Word, Excel, PowerPoint, OpenDocument, CSV, RTF), up to a size worth downloading for it
const DOC_THUMB_MAX = 30 * MB;
const docFmt = (x) => (x.kind === 'pdf' ? 'pdf' : (SNIFF.get(x.id) || {}).fmt || (window.ShelfViewer ? ShelfViewer.docFormat(x.name, x.mime || '') : null));
const docThumbable = (x) => x.type === 'file' && x.size > 0 && x.size <= DOC_THUMB_MAX && !!docFmt(x);
const KIND_LABEL = { pdf: 'PDF', doc: 'Document', sheet: 'Spreadsheet', slides: 'Slides', text: 'Text', audio: 'Audio', video: 'Video', zip: 'Archive', image: 'Image', file: 'File' };
function docPreview(x) {
  const ext = (x.name.includes('.') ? x.name.split('.').pop() : '').toUpperCase().slice(0, 6);
  return `<div class="ftile k-${x.kind}"><span class="ft-ic">${ic(x.kind, 'lg')}</span><span class="ft-l">${esc(ext || KIND_LABEL[x.kind] || 'File')}</span></div>`;
}
function starBtn(id, on, label, act = 'star', cls = '') {
  return `<button class="star-btn tip ${cls} ${on ? 'on' : ''}" data-act="${act}" data-id="${id}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${esc(label)} ${on ? 'from' : 'to'} Starred" data-tip="${on ? 'Remove from Starred' : 'Add to Starred'}">${ic('star', on ? 'filled' : '')}</button>`;
}
// Share from the tile, without opening the folder or album; opens the same share dialog as everywhere else
const shareBtn = (id, label, act = 'share-item', cls = '') => `<button class="star-btn share-btn tip ${cls}" data-act="${act}" data-id="${id}" aria-label="Share ${esc(label)}" data-tip="Share">${ic('share')}</button>`;
function marks(x, noStar) {
  return `${x.starred && mine(x) && !noStar ? ic('star', 'star-ic filled') : ''}${mine(x) ? shareBadge(x) : ''}`;
}
// Quiet second line on folder cards: what's inside, its size, when it last changed
function folderMeta(f) {
  const k = kids(f.id).filter(live), n = k.length, sz = folderSize(f.id);
  const last = Math.max(f.modified || 0, ...k.map((x) => x.modified || 0));
  return [n ? plural(n, 'item') : 'Empty', sz ? fmtSize(sz) : ''].filter(Boolean).join(' · ');
}
function folderMetaFull(f) { const k = kids(f.id).filter(live); const last = Math.max(f.modified || 0, ...k.map((x) => x.modified || 0)); return [folderMeta(f), last ? 'Changed ' + fmtDate(last) : ''].filter(Boolean).join(' · '); }
function folderCard(f) {
  return `<div class="fcard ${mine(f) && f.starred ? 'starred' : ''}" data-open="${f.id}" data-ctx="${f.id}" data-drop="${f.id}" ${mine(f) ? `draggable="true" data-drag="${f.id}"` : ''} aria-label="Folder ${esc(f.name)}"><button class="hit" aria-label="Open folder ${esc(f.name)}"></button>
    ${folderIc(f.color)}<span class="nm-w"><span class="nm" title="${esc(f.name)}">${esc(f.name)}</span><small class="fmeta" title="${esc(folderMetaFull(f))}">${folderMeta(f)}</small></span><span class="tile-marks">${marks(f)}</span>
    <button class="icon-btn sm" data-act="more" data-id="${f.id}" aria-label="More actions for ${esc(f.name)}">${ic('more')}</button></div>`;
}
function fileCard(x, sub) {
  return `<div class="card" data-open="${x.id}" data-ctx="${x.id}" ${mine(x) ? `draggable="true" data-drag="${x.id}"` : ''} aria-label="${esc(x.name)}"><button class="hit" aria-label="Open ${esc(x.name)}"></button>
    <div class="thumb">${thumbHtml(x)}</div>
    <div class="card-b"><div class="t"><b title="${esc(x.name)}">${nameBreaks(displayName(x))}</b><span>${sub || (fmtDate(x.modified) + ' · ' + fmtSize(x.size))}</span></div><span class="tile-marks">${marks(x)}</span>
    <button class="icon-btn sm" data-act="more" data-id="${x.id}" aria-label="More actions for ${esc(x.name)}">${ic('more')}</button></div></div>`;
}
function listRow(x, opts = {}) {
  const icon = x.type === 'folder' ? folderIc(x.color) : (x.kind === 'image' ? `<img ${isrc(x, 'mini-img')} alt="" loading="lazy" draggable="false">` : ic(x.kind, 'fi'));
  const n = x.type === 'folder' ? kids(x.id).filter(live).length : 0;
  // The Size column is always a size (a folder's is what's inside it); how many items a folder holds goes in its second line
  const size = x.type === 'folder' ? fmtSize(folderSize(x.id)) : fmtSize(x.size), count = x.type === 'folder' ? (n ? plural(n, 'item') : 'Empty') : '';
  const where = (opts.where ? ` · ${esc(pathOf(x, false))}` : '') + (opts.whyList && opts.whyList(x) ? ` · ${opts.whyList(x)}` : '');
  return `<div class="lrow" data-open="${x.id}" data-ctx="${x.id}" ${x.type === 'folder' ? `data-drop="${x.id}"` : ''} ${mine(x) ? `draggable="true" data-drag="${x.id}"` : ''}><button class="hit" aria-label="Open ${esc(x.name)}"></button>
    <div class="n">${icon}<span class="nt"><b title="${esc(x.name)}">${esc(displayName(x))}</b><small>${fmtDate(x.modified)} · ${count || size}${where}</small></span>${marks(x)}</div>
    <div class="c ell" ${opts.where ? `title="${esc(pathOf(x))}"` : ''}>${esc(opts.where ? pathOf(x) : ownerLabel(x))}</div><div class="c">${fmtDate(x.modified)}</div><div class="c">${size}</div>
    <button class="icon-btn sm" data-act="more" data-id="${x.id}" aria-label="More actions for ${esc(x.name)}">${ic('more')}</button></div>`;
}
// Where an item lives, as a path: "My Drive › Personal › JumpPlanet DMCA Evidence" (the folder holding it), or
// "Photos" / "Photos › Albums" for the Photos library. withSelf adds the item's own name (for folders).
function pathOf(x, withSelf) {
  if (!x) return '';
  if (x.lib === 'photos') { const al = S.albums.filter((a) => a.photos.includes(x.id)).map((a) => a.name); return al.length ? `Photos › ${al.slice(0, 2).join(', ')}${al.length > 2 ? ' +' + (al.length - 2) : ''}` : 'Photos'; }
  if (x.sharedWithMe && !x.parent) return 'Shared with me';
  const c = x.parent && x.parent !== 'root' ? chain(x.parent) : [];
  return ['My Drive', ...c.map((f) => f.name), ...(withSelf ? [x.name] : [])].join(' › ');
}
function whereLabel(x) {
  if (x.lib === 'photos') return 'Photos';
  if (x.sharedWithMe && !x.parent) return 'Shared with me';
  const p = x.parent === 'root' ? null : it(x.parent);
  return p ? p.name : 'My Drive';
}
function listHead(col2 = 'Owner', dateLbl = dateWord()) {
  const h = (key, label) => `<button data-act="sort" data-k="${key}" class="${UI.sort.key === key ? 'on' : ''}">${label}${UI.sort.key === key ? ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs') : ''}</button>`;
  return `<div class="lhead">${h('name', 'Name')}<span>${col2}</span>${h('date', dateLbl)}${h('size', 'Size')}<span></span></div>`;
}
function itemsBlock(list, opts = {}) {
  if (UI.layout === 'list') return `<div class="list">${listHead(opts.where ? 'Location' : 'Owner')}${lazyJoin(list, (x) => listRow(x, opts))}</div>`;
  const folders = list.filter((x) => x.type === 'folder'), files = list.filter((x) => x.type !== 'folder');
  return `${folders.length ? `${opts.noHeads ? '' : '<div class="sec-h">Folders</div>'}<div class="fgrid">${lazyJoin(folders, folderCard)}</div>` : ''}
    ${files.length ? `${opts.noHeads ? '' : '<div class="sec-h">Files</div>'}<div class="cgrid" ${folders.length && opts.noHeads ? 'style="margin-top:12px"' : ''}>${lazyJoin(files, (x) => fileCard(x, opts.sub && opts.sub(x)))}</div>` : ''}`;
}
// Empty states are one quiet line where the content would be: no illustration, nothing around it moves
// Empty states: Daylight's empty-state pattern (a quiet icon badge, a title, one line of help, at most two actions), centered
function emptyHtml(icon, title, sub, btns = '', cls = '') {
  return `<div class="es ${cls}" role="status">${icon === 'shelf' ? `<span class="es-logo">${logoMark()}</span>` : `<span class="es-badge">${ic(icon || 'info')}</span>`}<div class="es-title">${title}</div>${sub ? `<p class="es-sub">${sub}</p>` : ''}${btns ? `<div class="es-btns">${btns}</div>` : ''}</div>`;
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
  if (!list.length) return head + emptyHtml(id === 'root' ? 'shelf' : 'upload', id === 'root' ? 'Nothing here yet' : 'This folder is empty', 'Drop files here, or upload some.', `<button class="btn primary" data-act="upload">${ic('upload')}Upload</button><button class="btn" data-act="new-folder">${ic('folderPlus')}New folder</button>`, 'dropzone');
  return head + itemsBlock(list);
}
function sharedView() {
  const list = sorted(all().filter((x) => x.sharedWithMe && !x.parent && live(x)));
  const head = `<div class="page-head"><div class="grow"><h1>Shared with me</h1><div class="sub">Files and folders other people shared with you${S.albums.some((a) => !ownAlbum(a)) ? ` · <button class="link-btn" data-go="#/photos/albums">Shared albums are in Photos</button>` : ''}</div></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml('shared', 'Nothing shared with you', 'When someone shares a file or folder with you, it shows up here.');
  if (UI.layout === 'list') return head + `<div class="list">${listHead('Shared by')}${list.map((x) => listRow(x).replace(`<div class="c">${fmtDate(x.modified)}</div>`, `<div class="c">${fmtDate(x.sharedAt || x.modified)}</div>`)).join('')}</div>`;
  return head + itemsBlock(list, { sub: (x) => `${esc(ownerLabel(x))} · ${x.myPerm === 'edit' ? 'Can edit' : 'Can view'}` });
}
function listPage(title, list, o) {
  const head = `<div class="page-head"><div class="grow"><h1>${title}</h1></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml(o.emptyIcon, o.empty, o.emptySub);
  return head + itemsBlock(sorted(list), { where: true });
}
// Starred gathers both libraries: Drive files and folders, then Photos (the same stars Photos and Drive show)
const starredDrive = () => all().filter((x) => x.starred && mine(x) && live(x));
const starredPhotos = () => photos().filter((x) => x.starred);
function starredView() {
  const d = sorted(starredDrive()), p = sorted(starredPhotos());
  const head = `<div class="page-head"><div class="grow"><h1>Starred</h1><div class="sub">${[d.length ? `${plural(d.length, 'item')} in Drive` : '', p.length ? `${countLabel(p)} in Photos` : ''].filter(Boolean).join(' · ') || 'Drive and Photos'}</div></div>${d.length || p.length ? sortBtn() : ''}</div>`;
  if (!d.length && !p.length) return head + emptyHtml('star', 'Nothing starred yet', 'Star a file, folder or photo to find it here quickly.', `<button class="btn primary" data-act="upload">${ic('upload')}Upload</button><button class="btn" data-go="#/drive">Go to My Drive</button>`);
  return head + (d.length ? `<div class="sec-h lib-h">Drive <em>${d.length}</em></div>${itemsBlock(d, { where: true, noHeads: true, sub: (x) => esc(pathOf(x)) })}` : '')
    + (p.length ? `<div class="sec-h lib-h">Photos <em>${p.length}</em></div>${UI.layout === 'list' ? `<div class="list">${listHead('Location')}${p.map((x) => listRow(x, { where: true })).join('')}</div>` : `<div class="pgrid">${p.map((x, i) => photoTile(x, i, true)).join('')}</div>`}` : '');
}
// Recent covers both libraries: the latest files from Drive and Photos, each with where it lives
const recentList = () => every().filter((x) => x.type === 'file' && mine(x) && live(x) && !isCompanion(x)).sort((a, b) => b.modified - a.modified).slice(0, 60);
function recentView() {
  const list = sorted(recentList());
  const head = `<div class="page-head"><div class="grow"><h1>Recent</h1><div class="sub">Files and photos added or changed lately, in Drive and Photos</div></div>${sortBtn()}</div>`;
  if (!list.length) return head + emptyHtml('recent', 'No recent files', 'Files and photos you add or change show up here.', `<button class="btn primary" data-act="upload">${ic('upload')}Upload</button>`);
  // The date first, so a long folder path is what gets cut short, never the date
  const sub = (x) => `${fmtDate(x.modified)} · ${esc(pathOf(x))}`;
  if (UI.sort.key !== 'date') return head + itemsBlock(list, { where: true, sub });
  const groups = [];
  list.forEach((x) => { const g = sameDay(x.modified, Date.now()) ? 'Today' : Date.now() - x.modified < 7 * 864e5 ? 'This week' : Date.now() - x.modified < 30 * 864e5 ? 'This month' : 'Earlier'; const last = groups[groups.length - 1]; if (last && last.g === g) last.l.push(x); else groups.push({ g, l: [x] }); });
  return head + groups.map((g) => `<div class="sec-h">${g.g}</div>${itemsBlock(g.l, { noHeads: true, where: true, sub })}`).join('');
}
// An address Shelf doesn't know (or a folder or album that's gone): say so in place, with the way back
function missingView(r) {
  const t = { folder: 'This folder isn’t available', album: 'This album isn’t available', page: 'Page not found' }[r.what] || 'Page not found';
  const sub = r.what === 'page' ? 'Shelf doesn’t have a page at this address.' : 'It may have been deleted or moved to Trash.';
  return emptyHtml('shelf', t, sub, `<button class="btn primary" data-go="${r.what === 'album' ? '#/photos/albums' : '#/drive'}">${r.what === 'album' ? 'Go to Albums' : 'Go to My Drive'}</button>`, 'es-page');
}
function trashView() {
  const list = sorted(trashList());
  const days = Number(CFG.trashDays) || 0;
  const rule = days ? `Items are deleted forever after ${days} days in Trash` : 'Items stay until you delete them forever. Auto-delete is off';
  const head = `<div class="page-head"><div class="grow"><h1>Trash</h1><div class="sub">${rule} · <button class="link-btn" data-act="settings" data-sec="storage">${days ? 'Change' : 'Turn on'}</button></div></div>${sortBtn(true)}${list.length ? `<button class="btn danger" data-act="empty-trash">${ic('trash')}Empty trash</button>` : ''}</div>`;
  if (!list.length) return head + emptyHtml('trash', 'Trash is empty', days ? `Deleted files and folders wait here for ${days} days, then they’re deleted forever.` : 'Deleted files and folders wait here until you delete them forever.', '<button class="btn" data-go="#/drive">Go to My Drive</button>');
  const h = (key, label) => `<button data-act="sort" data-k="${key}" class="${UI.sort.key === key ? 'on' : ''}">${label}${UI.sort.key === key ? ic(UI.sort.dir > 0 ? 'chevU' : 'chevD', 'xs') : ''}</button>`;
  return head + `<div class="list trash"><div class="lhead">${h('name', 'Name')}${h('date', 'Deleted')}${h('size', 'Size')}<span></span></div>${list.map((x) => `
    <div class="lrow" data-ctx="${x.id}"><div class="n">${x.type === 'folder' ? folderIc(x.color) : ic(x.kind, 'fi')}<span class="nt"><b title="${esc(x.name)}">${esc(displayName(x))}</b><small>Deleted ${fmtDate(x.trashedAt || x.modified)} · from ${esc(x.lib === 'photos' ? 'Photos' : x.parent === 'root' ? 'My Drive' : (it(x.parent) || {}).name || 'My Drive')}</small></span></div>
    <div class="c">${fmtDate(x.trashedAt || x.modified)}</div><div class="c">${x.type === 'folder' ? fmtSize(folderSize(x.id)) : fmtSize(x.size)}</div>
    <div class="acts"><button class="btn sm" data-act="restore" data-id="${x.id}">${ic('restore')}Restore</button><button class="btn sm ghost danger" data-act="forever" data-id="${x.id}" aria-label="Delete ${esc(x.name)} forever">${ic('trash')}</button></div></div>`).join('')}</div>`;
}
// Search covers Drive and Photos. Names match right away; what's inside files and photos
// (objects, scenes, colors, text) comes from smart.js and the search_index table, with a skeleton until it arrives.
let SEARCH_IDS = [], smartT = null;
const searchPool = () => every().filter((x) => x.type === 'file' || x.lib !== 'photos').filter((x) => live(x) && (x.lib !== 'photos' || (mine(x) && !isCompanion(x))));
function smartFor(q) {
  const SM = window.ShelfSmart; if (!SM || q.trim().length < 2 || SM.status().off) return { off: true };
  const ent = SM.peek(q); if (ent) return ent;
  clearTimeout(smartT);
  smartT = setTimeout(() => { if (UI.q !== q) return; const e = SM.search(q); if (!e) return; let sig = null; const again = (rows) => { const k = (rows || []).map((r) => r.file_id + r.matched).join(); if (UI.q !== q || k === sig) return; sig = k; renderContent(); }; e.lex.then(again); e.sem.then(again); }, 220);
  return { pending: true };
}
function smartWhy(r) {
  if (r.matched === 'text' && r.snippet) return `<span class="snip">“${esc(r.snippet.replace(/\s+/g, ' ').trim()).replace(/\[\[/g, '<mark>').replace(/\]\]/g, '</mark>')}”</span>`;
  return esc({ labels: `Shows “${UI.q}”`, colors: `Color matches “${UI.q}”`, looks: `Looks like “${UI.q}”`, text: `Mentions “${UI.q}”` }[r.matched] || 'Content match');
}
function searchStatus() {
  const SM = window.ShelfSmart; if (!SM) return '';
  const s = SM.status(); if (s.off || !s.left) return '';
  return s.model && s.model.pct < 100 ? ` · Getting smart search ready (${s.model.pct}%)` : ` · Indexing ${s.left} more`;
}
// Search filters (library, type, starred, date): kept while you search, reset when the search is cleared
const SF_DEF = () => ({ lib: 'all', type: 'any', starred: false, date: 'any' });
let SF = SF_DEF();
const SF_TYPES = [['any', 'Any type'], ['folder', 'Folders'], ['doc', 'Documents'], ['pdf', 'PDFs'], ['image', 'Photos and images'], ['video', 'Videos'], ['other', 'Other']];
const SF_DATES = [['any', 'Any time'], ['7', 'Past 7 days'], ['30', 'Past 30 days'], ['365', 'Past year']];
function sfMatch(x) {
  if (SF.lib !== 'all' && (x.lib === 'photos' ? 'photos' : 'drive') !== SF.lib) return false;
  if (SF.starred && !(x.starred && mine(x))) return false;
  if (SF.date !== 'any' && !(x.modified >= Date.now() - Number(SF.date) * 864e5)) return false;
  const t = SF.type; if (t === 'any') return true;
  if (t === 'folder') return x.type === 'folder';
  if (x.type === 'folder') return false;
  if (t === 'doc') return ['doc', 'sheet', 'slides', 'text'].includes(x.kind);
  if (t === 'other') return !['doc', 'sheet', 'slides', 'text', 'pdf', 'image', 'video'].includes(x.kind);
  return x.kind === t;
}
const sfOn = () => SF.lib !== 'all' || SF.type !== 'any' || SF.starred || SF.date !== 'any';
const searching = () => !!UI.q || sfOn(); // a search is words, filters, or both
function sfChanged() { if (!searching()) return endSearch(); renderSide(); renderContent(); }
function sfBar() {
  const lbl = (arr, v) => (arr.find((o) => o[0] === v) || arr[0])[1];
  const chip = (k, text, on) => `<button class="chip ${on ? 'on' : ''}" data-act="sf-${k}" ${k === 'starred' ? `aria-pressed="${on}"` : 'aria-haspopup="menu"'}>${text}${k === 'starred' ? '' : ic('chevD', 'xs')}</button>`;
  return `<div class="filters" role="toolbar" aria-label="Search filters">${chip('lib', { all: 'Drive and Photos', drive: 'Drive', photos: 'Photos' }[SF.lib], SF.lib !== 'all')}${chip('type', lbl(SF_TYPES, SF.type), SF.type !== 'any')}${chip('starred', `${ic('star', 'xs' + (SF.starred ? ' filled' : ''))}Starred`, SF.starred)}${chip('date', lbl(SF_DATES, SF.date), SF.date !== 'any')}${sfOn() ? '<button class="link-btn" data-act="sf-reset">Clear filters</button>' : ''}</div>`;
}
function searchView() {
  const q = UI.q.toLowerCase();
  const pool = searchPool().filter(sfMatch);
  const byName = sorted(pool.filter((x) => x.name.toLowerCase().includes(q)));
  const seen = new Set(byName.map((x) => x.id));
  const ent = UI.q ? smartFor(UI.q) : { off: true };
  const rows = ent.off ? [] : ent.semDone || ent.lexDone;
  const loading = !ent.off && rows === undefined;
  const hits = [];
  // "Looks like" matches are a fallback: when tags or text already match the words, they only add near misses
  // (a dog photo for "guinea pig"), so they show only when nothing else does
  const exact = (rows || []).some((r) => r.matched !== 'looks');
  (rows || []).filter((r) => !exact || r.matched !== 'looks').forEach((r) => { const x = it(r.file_id); if (!x || seen.has(x.id) || !live(x) || (x.lib === 'photos' && !mine(x)) || !sfMatch(x)) return; seen.add(x.id); hits.push({ x, r }); });
  const why = new Map(hits.map((h) => [h.x.id, smartWhy(h.r)]));
  // Grouped by library: Drive first, then Photos; in each, name matches first and matches inside files after them
  const all2 = byName.concat(hits.map((h) => h.x));
  const drive = all2.filter((x) => x.lib !== 'photos'), pics = all2.filter((x) => x.lib === 'photos');
  SEARCH_IDS = drive.concat(pics).filter((x) => x.type === 'file').map((x) => x.id);
  // Albums match by name (and photos inside them by the album's name, so "Louie" finds the Louie album and its photos)
  const albumHits = !(q || SF.starred) || SF.lib === 'drive' || !['any', 'image', 'video'].includes(SF.type) || SF.date !== 'any' ? [] : S.albums.filter((a) => a.name.toLowerCase().includes(q) && (!SF.starred || a.starred));
  const n = all2.length + albumHits.length;
  const sub = (x) => `${esc(pathOf(x))} · ${why.get(x.id) || fmtDate(x.modified)}`;
  const scope = SF.lib === 'drive' ? 'Drive' : SF.lib === 'photos' ? 'Photos' : 'Drive and Photos';
  const title = UI.q ? `Results for “${esc(UI.q)}”` : 'Search';
  const head = `<div class="page-head"><div class="grow"><h1 class="ell" title="${title}">${title}</h1><div class="sub" id="search-sub">${loading && !n ? 'Searching…' : `${plural(n, 'item')} in ${scope}`}${esc(searchStatus())}</div></div>${sortBtn()}<button class="btn sm ghost" data-act="clear-search">${ic('x')}Clear</button></div>${sfBar()}`;
  if (!n && !loading) return head + emptyHtml('search', UI.q ? `No matches for “${esc(UI.q)}”` : 'No matches', sfOn() ? 'Nothing fits these filters. Clear them, or try a different word.' : 'Try a different word, or check the spelling.', `<button class="btn primary" data-act="clear-search">Clear search</button>${UI.q && sfOn() ? '<button class="btn" data-act="sf-reset">Clear filters</button>' : ''}`);
  const group = (label, list) => list.length ? `<div class="sec-h lib-h">${label} <em>${list.length}</em></div>${itemsBlock(list, { where: true, noHeads: true, sub, whyList: (x) => why.get(x.id) })}` : '';
  const albumsHtml = albumHits.length ? `<div class="sec-h lib-h">Albums <em>${albumHits.length}</em></div><div class="agrid">${albumHits.map(albumTile).join('')}</div>` : '';
  return head + `<div id="smart-res">${albumsHtml}${group('Drive', drive)}${group('Photos', pics)}</div>`;
}
function onSmartStatus() { const el = $('#search-sub'); if (!el || !searching()) return; el.textContent = el.textContent.replace(/ · (Getting smart search ready|Indexing \d+ more).*$/, '') + searchStatus(); }

// ---------- Photos ----------
function photoList(r) {
  if (r.tab === 'favorites') return photos().filter((x) => x.starred);
  if (r.tab === 'album') { const a = albumOf(r.album); return a ? albumPhotos(a) : []; }
  if (r.tab === 'duplicates') return photoMeta().groups.flat().filter((x) => live(x));
  return photos();
}
function photoTile(x, i = 99, noPick) {
  const what = `${x.kind === 'video' && !isClip(x) ? 'video' : 'photo'} ${esc(x.name)}, ${hasTaken(x) ? 'taken' : 'added'} ${fmtDay2(shot(x))}`;
  return `<div class="ph ${UI.sel.has(x.id) ? 'on' : ''}" data-photo="${x.id}" ${mine(x) ? `data-ctx="${x.id}"` : ''} aria-label="${what}"><button class="hit" aria-label="Open ${what}"></button>
    ${x.kind === 'video' ? `${vthumb(x)}${vbadge(x)}` : `<img ${isrc(x)} alt="" loading="${i < 16 ? 'eager' : 'lazy'}" ${i < 8 ? 'fetchpriority="high"' : ''} decoding="async" draggable="false">`}${fbTile(x)}
    ${noPick ? '' : `<button class="pick" data-act="pick" data-id="${x.id}" aria-pressed="${UI.sel.has(x.id)}" aria-label="Select ${esc(x.name)}">${ic('check')}</button>`}
    ${x.starred && mine(x) ? ic('star', 'fav filled') : ''}${isDup(x) ? '<span class="dupbadge" title="An exact copy of another item in your library">Duplicate</span>' : ''}</div>`;
}
// An album's photos in its chosen order: newest taken first (default), oldest first, or the order they were added
const albumOrder = (a) => UI.albumSort[a.id] || 'new';
function albumPhotos(a) {
  const ps = a.photos.map(it).filter((x) => x && live(x) && !isCompanion(x)), o = albumOrder(a);
  if (o === 'added') return ps;
  return ps.sort((p, q2) => (o === 'old' ? shot(p) - shot(q2) : shot(q2) - shot(p)) || (p.id < q2.id ? -1 : 1));
}
// Album cover tile: auto collage; the star sits on the cover (owner only); shared albums say who shared them.
function albumTile(a) {
  const ps = albumPhotos(a); const own = ownAlbum(a);
  const sub = own ? `${countLabel(ps)}${sharedOut(a) ? ` · ${shareBadge(a, true)}` : ''}` : `${esc(personName(a.owner))} · ${a.myPerm === 'edit' ? 'Can edit' : 'Can view'}`;
  const cover = own ? albumCover(ps, a) : albumCover(ps, a).replace(/<\/div>\s*$/, `<span class="shared-tag" title="Shared with you">${ic('shared')}</span></div>`);
  // Same footer as every other tile: name and details, the star when it's starred, and an always-visible "…" (no hover-only buttons)
  const mark = own && a.starred ? `<span class="tile-marks">${ic('star', 'star-ic filled')}</span>` : '';
  return `<div class="album" data-go="#/photos/album/${a.id}" data-album="${a.id}" aria-label="Album ${esc(a.name)}"><button class="hit" aria-label="Open album ${esc(a.name)}"></button>${cover}
    <div class="album-b"><div class="t"><b title="${esc(a.name)}">${nameBreaks(a.name)}</b><span>${sub}</span></div>${mark}<button class="icon-btn sm" data-act="album-menu" data-id="${a.id}" aria-label="More actions for album ${esc(a.name)}">${ic('more')}</button></div></div>`;
}
function photosView(r) {
  const tabs = `<div class="seg ptabs" role="tablist" aria-label="Photos">${[['library', 'Library', 'photos'], ['favorites', 'Starred', 'star'], ['albums', 'Albums', 'album']].map(([k, l, icn]) => { const on = r.tab === k || (k === 'albums' && r.tab === 'album'); return `<button class="${on ? 'on' : ''}" data-go="#/photos${k === 'library' ? '' : '/' + (k === 'favorites' ? 'starred' : k)}" role="tab" aria-selected="${on}">${ic(icn)}<span>${l}</span></button>`; }).join('')}</div>`;
  const selBtn = `<button class="btn sel-toggle" data-act="sel-mode" aria-pressed="${selecting()}">${ic('check')}<span>Select</span></button>`;
  if (r.tab === 'albums') {
    const head = `<div class="page-head"><div class="grow"><h1>Photos</h1></div>${tabs}</div>`;
    const minez = S.albums.filter(ownAlbum), others = S.albums.filter((a) => !ownAlbum(a));
    return head + `<div class="agrid">
      <div class="album new" data-act="new-album"><button class="hit" aria-label="New album"></button><div class="cover">${ic('plus', 'lg')}</div><div class="album-b"><div class="t"><b>New album</b><span>Group photos together</span></div></div></div>
      ${minez.map(albumTile).join('')}
    </div>${others.length ? `<div class="sec-h" style="margin-top:28px">Shared with you</div><div class="agrid">${others.map(albumTile).join('')}</div>` : ''}`;
  }
  const list = photoList(r);
  if (r.tab === 'album') {
    const a = albumOf(r.album);
    if (!a) return `<div class="page-head"><div class="grow"><nav class="crumbs"><button class="crumb" data-go="#/photos/albums">Albums</button></nav></div></div>` + emptyHtml('album', 'Album not available', 'It was deleted, or you no longer have access to it.');
    const own = ownAlbum(a), edit = canEditAlbum(a);
    const who = own ? (pubOf(a) ? ' · Link on' : '') : ` · Shared by ${esc(personName(a.owner))} · ${edit ? 'You can edit' : 'You can view'}`;
    const head = `<div class="page-head"><div class="grow"><nav class="crumbs"><button class="crumb" data-go="#/photos/albums">Albums</button>${ic('chevR', 'crumb-sep')}<span class="crumb cur" aria-current="page">${esc(a.name)}</span></nav><div class="sub" style="padding-left:0">${countLabel(list)}${who}</div></div>
      ${own ? starBtn(a.id, a.starred, a.name, 'album-star').replace('star-btn', 'star-btn lg') : ''}
      ${own ? `<button class="btn" data-act="album-share" data-id="${a.id}">${ic('share')}Share</button>` : ''}
      ${edit ? `<button class="btn" data-act="album-add" data-id="${a.id}">${ic('plus')}Add photos</button>` : ''}<button class="icon-btn" data-act="album-menu" data-id="${a.id}" aria-label="Album actions">${ic('more')}</button></div>`;
    if (!list.length) return head + (edit ? emptyHtml('album', 'This album is empty', 'Upload photos and videos straight into it, or pick some from your library.', `<button class="btn primary" data-act="album-upload" data-id="${a.id}">${ic('upload')}Upload here</button><button class="btn" data-act="album-pick" data-id="${a.id}">${ic('plus')}Choose from Photos</button>`) : emptyHtml('album', 'This album is empty', 'Photos added to it will show up here.'));
    return head.replace(`<button class="icon-btn" data-act="album-menu"`, `${edit ? selBtn : ''}<button class="icon-btn" data-act="album-menu"`) + `<div class="pgrid ${selecting() ? 'selecting' : ''}">${lazyJoin(list, (x, i) => photoTile(x, i, !edit))}</div>`;
  }
  if (r.tab === 'duplicates') {
    const groups = photoMeta().groups.map((g) => g.filter(live)).filter((g) => g.length > 1), extra = groups.reduce((n, g) => n + g.length - 1, 0);
    const head = `<div class="page-head"><div class="grow"><nav class="crumbs"><button class="crumb" data-go="#/photos">Photos</button>${ic('chevR', 'crumb-sep')}<span class="crumb cur">Duplicates</span></nav><div class="sub" style="padding-left:0">${extra ? `${plural(extra, 'extra copy', 'extra copies')} in ${plural(groups.length, 'group')} · the first in each group is the one added first` : 'No duplicates'}</div></div>${extra ? `<button class="btn" data-act="dup-select">${ic('check')}Select extra copies</button>${selBtn}` : ''}</div>`;
    if (!groups.length) return head + emptyHtml('photos', 'No duplicates', 'Photos and videos that are exact copies of each other show up here.', `<button class="btn" data-go="#/photos">Back to Photos</button>`);
    let n = 0;
    return head + groups.map((g, i) => `<div class="sec-h">Group ${i + 1}<span style="font-weight:500">· ${hasTaken(g[0]) ? 'taken ' + esc(fmtTaken(g[0], false)) : 'added ' + fmtDay2(g[0].created || g[0].modified)}</span></div><div class="pgrid dup-grid ${selecting() ? 'selecting' : ''}">${g.map((x) => photoTile(x, n++)).join('')}</div>`).join('');
  }
  const favAlbums = r.tab === 'favorites' ? S.albums.filter((a) => a.starred && ownAlbum(a)) : [];
  const head = `<div class="page-head"><div class="grow"><h1>Photos</h1><div class="sub">${r.tab === 'favorites' ? `${favAlbums.length ? `${favAlbums.length} starred ${favAlbums.length === 1 ? 'album' : 'albums'} · ` : ''}${list.length} starred ${list.length === 1 ? 'photo' : 'photos'}` : (list.length ? countLabel(list) : 'No photos')}${r.tab === 'library' && photoMeta().dups.size ? ` · <button class="link-btn" data-go="#/photos/duplicates">${plural(photoMeta().dups.size, 'duplicate')}</button>` : ''}</div></div>${list.length ? selBtn : ''}${tabs}</div>`;
  const albumsRow = favAlbums.length ? `<div class="sec-h">Starred albums</div><div class="agrid fav-albums">${favAlbums.map(albumTile).join('')}</div>${list.length ? '<div style="height:20px"></div>' : ''}` : '';
  if (!list.length && favAlbums.length) return head + albumsRow;
  if (!list.length) return head + (r.tab === 'favorites' ? emptyHtml('star', 'Nothing starred yet', 'Star a photo or an album to find it here quickly.') : emptyHtml('shelf', 'No photos yet', 'Upload photos and they show up here, grouped by date.', `<button class="btn primary" data-act="upload-photos">${ic('upload')}Upload photos</button>`));
  const groups = [];
  list.forEach((x) => { const g = dateGroup(shot(x)); const last = groups[groups.length - 1]; if (last && last.g === g) last.l.push(x); else groups.push({ g, l: [x] }); });
  let n = 0;
  return head + albumsRow + groups.map((g) => `<div class="sec-h">${g.g}<span style="font-weight:500">· ${g.l.length}</span></div><div class="pgrid ${selecting() ? 'selecting' : ''}">${lazyJoin(g.l, (x) => photoTile(x, n++))}</div>`).join('');
}

// Album covers build themselves from what's inside: one picture, two side by side, or a big one with two or three
// beside it. Photos come first (logos and graphics last), newest additions don't reshuffle the first picks.
const countLabel = (ps) => { const v = ps.filter((x) => x.kind === 'video').length, p = ps.length - v; return !ps.length ? 'Empty' : [p ? `${p} ${p === 1 ? 'photo' : 'photos'}` : '', v ? `${v} ${v === 1 ? 'video' : 'videos'}` : ''].filter(Boolean).join(' · '); };
function mediaTile(x) {
  return `<span class="ct">${x.kind === 'video' ? vthumb(x) + vbadge(x) : `<img ${isrc(x)} alt="" loading="lazy" decoding="async" draggable="false">`}${fbTile(x)}</span>`;
}
function albumCover(ps, a) {
  if (!ps.length) return `<div class="cover empty-cover"><span class="ec-stack"><i></i><i></i><i>${ic('plus')}</i></span><small>Add photos</small></div>`;
  const chosen = a && UI.covers[a.id] && ps.find((x) => x.id === UI.covers[a.id]);
  if (chosen) return `<div class="cover col-1">${mediaTile(chosen)}</div>`; // a cover you picked is the whole cover
  const score = (x) => (asPhoto(x) ? 0 : 1) + ((FIT.get(x.id) || {}).fit ? 2 : 0);
  const pick = ps.map((x, i) => [x, i]).sort((a, b) => score(a[0]) - score(b[0]) || a[1] - b[1]).slice(0, 4).map((p) => p[0]);
  const n = ps.length >= 4 ? 4 : ps.length >= 3 ? 3 : ps.length;
  return `<div class="cover col-${n}">${pick.slice(0, n).map(mediaTile).join('')}</div>`;
}
const fmtDur = (t) => { t = Math.max(0, Math.round(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s2 = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s2}` : `${m}:${s2}`; };

// ---------- Toasts ----------
function toast(text, undo, label = 'Undo') {
  const w = $('#toasts');
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button>${esc(label)}</button>` : ''}`;
  if (undo) el.querySelector('button').onclick = () => { undo(); kill(); };
  while (w.children.length > 2) w.firstChild.remove();
  w.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  setTimeout(kill, undo ? 6000 : 3200);
}

// ---------- Menus ----------
let menuEl = null;
// Navigating drops every menu at once, including one that is still fading out, so nothing ghosts over the new view
function dropMenus() { menuEl = null; $$('body > .menu').forEach((m) => m.remove()); }
function closeMenu() {
  if (!menuEl) return;
  const m = menuEl; menuEl = null;
  if (m._anchor && m._anchor.setAttribute) m._anchor.setAttribute('aria-expanded', 'false');
  if (calmMotion()) return m.remove();
  m.classList.add('out'); m.style.pointerEvents = 'none'; setTimeout(() => m.remove(), 140);
}
// Menus open from their trigger and stay inside the viewport and inside the column they belong to (the sidebar's
// menus never spill over the files, a card's menu never covers the sidebar). Clicking the trigger again closes it.
function openMenu(at, items, opts = {}) {
  if (menuEl && at && menuEl._anchor === at) return closeMenu();
  closeMenu();
  const m = document.createElement('div'); m.className = opts.cls ? `menu ${opts.cls}` : 'menu'; m.setAttribute('role', 'menu');
  const checks = items.some((o) => o && 'check' in o); if (checks) m.classList.add('has-check'); // a reserved checkmark column, so labels line up
  items.filter(Boolean).forEach((o) => {
    if (o.sep) { m.insertAdjacentHTML('beforeend', '<div class="msep"></div>'); return; }
    if (o.head) { m.insertAdjacentHTML('beforeend', `<div class="mh">${esc(o.head)}</div>`); return; }
    if (o.who) { m.classList.add('acct'); m.insertAdjacentHTML('beforeend', `<div class="mwho">${meAv('s32')}<span class="who"><b>${esc(o.who.name || '')}</b>${o.who.email ? `<span>${esc(o.who.email)}</span>` : ''}</span></div>`); return; }
    if (o.swatches) {
      const row = document.createElement('div'); row.className = 'mswatch';
      COLORS.forEach((c, i) => { const b = document.createElement('button'); b.className = `sw ${c ? '' : 'none'} ${o.value === c ? 'on' : ''}`; b.style.setProperty('--c', c || 'transparent'); b.innerHTML = '<i></i>'; b.title = COLOR_NAMES[i]; b.setAttribute('aria-label', COLOR_NAMES[i]); b.onclick = () => { closeMenu(); o.pick(c, i); }; row.appendChild(b); });
      m.appendChild(row); return;
    }
    const b = document.createElement('button'); b.className = `mi ${o.danger ? 'danger' : ''}`; b.setAttribute('role', 'check' in o ? 'menuitemradio' : 'menuitem'); if ('check' in o) b.setAttribute('aria-checked', !!o.check);
    if (o.disabled) b.disabled = true;
    b.innerHTML = `<span class="mic">${o.lead || (o.icon ? ic(o.icon, 'sm') : '')}</span><span class="ml">${esc(o.label)}</span>${o.check ? `<span class="mck">${ic('check', 'sm')}</span>` : checks ? '<span class="mck" aria-hidden="true"></span>' : ''}${o.hint ? `<span class="mk">${esc(o.hint)}</span>` : ''}`;
    b.onclick = (e) => { e.stopPropagation(); closeMenu(); o.run && o.run(); };
    m.appendChild(b);
  });
  const isEl = !!at.getBoundingClientRect;
  // The column the trigger sits in bounds the menu: the sidebar (desktop), the files area, or the whole window
  const col = isEl && at.closest ? at.closest('.side, .main, .settings, .dialog, .viewer') : null;
  const side = !!col && col.classList.contains('side');
  const cb = col && (side || col.classList.contains('main')) ? col.getBoundingClientRect() : { left: 0, right: innerWidth };
  const lo = Math.max(8, cb.left + 8), hi = Math.min(innerWidth - 8, cb.right - 8);
  m.style.maxWidth = Math.max(200, Math.min(300, hi - lo)) + 'px';
  document.body.appendChild(m); menuEl = m; m._ev = window.event; m._anchor = isEl ? at : null;
  if (isEl && at.setAttribute) at.setAttribute('aria-expanded', 'true');
  const r = isEl ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const mw = m.offsetWidth, mh = m.offsetHeight, vh = innerHeight;
  // Prefer lining up with the trigger's right edge (cards) or left edge (sidebar, toolbar left side, right-clicks)
  let x = !isEl || side ? r.left : r.right - mw;
  if (x < lo) x = Math.min(r.left, hi - mw); if (x + mw > hi) x = hi - mw; if (x < lo) x = lo;
  let y = r.bottom + 4, up = false;
  if (y + mh > vh - 8) { if (r.top - mh - 4 >= 8) { y = r.top - mh - 4; up = true; } else y = Math.max(8, vh - 8 - mh); }
  // Daylight's account menu: beside the sidebar (never over its rows), bottom-aligned with the trigger
  // The account menu opens attached to the profile row: straight above it and as wide as it (beside the collapsed rail)
  if (opts.acct && side && innerWidth > 860) {
    if (document.documentElement.classList.contains('side-rail')) { const sb = col.getBoundingClientRect(); x = Math.min(sb.right + 8, innerWidth - mw - 8); y = Math.max(8, Math.min(r.bottom - mh, vh - mh - 8)); }
    else { m.style.maxWidth = 'none'; m.style.width = Math.round(r.width) + 'px'; x = r.left; y = Math.max(8, r.top - m.offsetHeight - 6); }
    up = true;
  }
  if (opts.cls === 'app-menu') x = Math.max(8, Math.min(r.left, innerWidth - mw - 8)); // flush with the brand block; it may run past the sidebar, over the page
  m.style.left = (opts.cls === 'app-menu' ? x : Math.round(x)) + 'px'; m.style.top = Math.round(y) + 'px';
  // Grow out of the trigger
  const ox = Math.max(0, Math.min(mw, (isEl ? (r.left + r.right) / 2 : r.left) - x));
  m.style.transformOrigin = `${Math.round(ox)}px ${up ? '100%' : '0'}`;
  const first = (opts.cls === 'app-menu' && m.querySelector('[aria-checked="true"]')) || m.querySelector('.mi'); if (first) first.focus({ preventScroll: true });
}

// ---------- Dialogs ----------
const layers = [];
// Dialogs and Settings fade out (and sink slightly) instead of vanishing
function dropLayer(wrap) {
  if (calmMotion()) return wrap.remove();
  wrap.classList.add('closing'); wrap.style.pointerEvents = 'none'; setTimeout(() => wrap.remove(), 170);
}
function openDialog({ title, body, foot, cls = '', onMount, onClose }) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="scrim"></div><div class="dialog ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="dlg-h"><h2>${esc(title)}</h2><button class="icon-btn sm" data-x aria-label="Close">${ic('x')}</button></div>
    <div class="dlg-b">${body}</div>${foot != null ? `<div class="dlg-f">${foot}</div>` : ''}</div>`;
  wrap.style.cssText = `position:relative;z-index:${100 + layers.length}`;
  $('#layer').appendChild(wrap);
  const close = () => { if (!wrap.isConnected || wrap.classList.contains('closing')) return; dropLayer(wrap); layers.splice(layers.indexOf(entry), 1); onClose && onClose(); };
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
function promptDialog({ title, label, value = '', ok = 'Save', placeholder = '', extra = '', validate, run, selectStem, text = '' }) {
  openDialog({ title, body: `${text ? `<p>${esc(text)}</p>` : ''}<label class="field-l" for="pd-in">${esc(label)}</label><input id="pd-in" class="inp" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" ${selectStem ? 'data-sel="no"' : ''}><div class="err" id="pd-err"></div>${extra}`,
    foot: `<button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok ${value.trim() ? '' : 'disabled'}>${esc(ok)}</button>`,
    onMount: (d, close) => {
      const inp = d.querySelector('#pd-in'), err = d.querySelector('#pd-err'), okb = d.querySelector('[data-ok]');
      if (selectStem) setTimeout(() => { const i = value.lastIndexOf('.'); inp.setSelectionRange(0, i > 0 ? i : value.length); }, 40);
      let done = false;
      const go = () => { if (done) return; const v = inp.value.trim(); const msg = !v ? 'Enter a name' : validate && validate(v); if (msg) { err.textContent = msg; inp.classList.add('bad'); inp.focus(); return; } done = true; close(); run(v, d); };
      d.querySelector('[data-ok]').onclick = go;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } });
      inp.addEventListener('input', () => { err.textContent = ''; inp.classList.remove('bad'); okb.disabled = !inp.value.trim(); });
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
    { label: folder ? 'Download as zip' : 'Download', icon: 'download', run: () => download(id) },
    { sep: true },
    { label: 'Rename', icon: 'pencil', disabled: !canEdit(x), run: () => rename(id) },
    own && { label: 'Move to…', icon: 'move', run: () => moveDialog(id) },
    own && { label: 'Share', icon: 'share', hint: shareHint(x), run: () => shareDialog(id) },
    own && { label: x.starred ? 'Remove from Starred' : 'Add to Starred', icon: 'star', run: () => star(id) },
    folder && own && { head: 'Folder color' }, folder && own && { swatches: true, value: x.color, pick: (c, i) => setColor(x, c, i) },
    { sep: true },
    own ? { label: 'Move to Trash', icon: 'trash', danger: true, run: () => trash(id) } : x.sharedWithMe ? { label: 'Remove from Shared with me', icon: 'x', danger: true, run: () => unshareMe(id) } : null,
  ]);
}
function openItem(id) { const x = it(id); if (!x) return; if (x.type === 'folder') go('#/drive/' + id); else openFile(id); }
function openFile(id) {
  const x = it(id);
  const r = UI.route;
  let ctx;
  if (searching()) ctx = SEARCH_IDS.map(it).filter((y) => live(y) && y.type === 'file');
  else if (r.view === 'drive') ctx = sorted(kids(r.id).filter((y) => live(y) && y.type === 'file'));
  else if (r.view === 'shared') ctx = sorted(all().filter((y) => y.sharedWithMe && live(y) && y.type === 'file'));
  else if (r.view === 'starred') ctx = x.lib === 'photos' ? sorted(starredPhotos()) : sorted(starredDrive().filter((y) => y.type === 'file'));
  else if (r.view === 'recent') ctx = sorted(recentList());
  else ctx = [x];
  if (!ctx.includes(x)) ctx = [x];
  openViewer(ctx.map((y) => y.id), ctx.indexOf(x));
}
// Writes go to the server first-hand: the screen changes right away and goes back if the server says no.
const table = (x) => (x.type === 'folder' ? 'shelf_folders' : 'shelf_files');
async function patch(x, fields, local, undoLocal) {
  local(); render(); refreshViewer();
  try { const rows = await q(sb.from(table(x)).update(fields).eq('id', x.id).select('updated_at')); if (!rows.length) throw new Error('You don’t have permission to change this'); if (fields.starred === undefined || Object.keys(fields).length > 1) x.modified = ms(rows[0].updated_at); return true; }
  catch (e) { undoLocal(); render(); refreshViewer(); fail(e, 'Couldn’t save'); return false; }
}
async function setColor(x, c, i) {
  const old = x.color;
  if (await patch(x, { color: c }, () => { x.color = c; }, () => { x.color = old; })) toast(c ? `${x.name} is now ${COLOR_NAMES[i].toLowerCase()}` : `Removed color from ${x.name}`);
}
async function star(id, quiet) {
  const x = it(id); if (!mine(x)) return toast('Only the owner can star this');
  const v = !x.starred;
  if (await patch(x, { starred: v }, () => { x.starred = v; }, () => { x.starred = !v; }) && !quiet) toast(v ? `Added “${x.name}” to Starred` : `Removed “${x.name}” from Starred`);
}
// Rename a run of generated names one after another, each with a name from its date
const GEN_UP = []; let genT = null;
function renameGen(ids) { const id = ids.find((i) => it(i) && isGenName(it(i).name)); if (!id) return; rename(id, suggestName(it(id)), () => renameGen(ids.filter((i) => i !== id))); }
function rename(id, suggest, next) {
  const x = it(id);
  promptDialog({ title: x.type === 'folder' ? 'Rename folder' : x.lib === 'photos' ? (x.kind === 'video' ? 'Rename video' : 'Rename photo') : 'Rename file', label: 'Name', value: suggest || x.name, ok: 'Rename', selectStem: x.type !== 'folder',
    text: suggest ? `“${x.name}” is a generated name. Here’s one from ${hasTaken(x) ? 'when it was taken' : 'when it was added'}; change it to anything you like.` : '',
    validate: (v) => (v.length > 255 ? 'Name is too long' : /[\/]/.test(v) ? 'Names can’t contain /' : ''),
    run: async (v) => {
      const old = x.name; if (v === old) return;
      const kind = x.kind;
      if (await patch(x, { name: v }, () => { x.name = v; if (x.type === 'file') x.kind = kindOf(v, x.mime); }, () => { x.name = old; x.kind = kind; }))
        { if (next) setTimeout(next, 250); toast(`Renamed to “${v}”`, () => patch(x, { name: old }, () => { x.name = old; if (x.type === 'file') x.kind = kindOf(old, x.mime); }, () => { x.name = v; })); }
    } });
}
async function trash(id, quiet) {
  const x = it(id); const at = new Date().toISOString();
  const leave = UI.route.view === 'drive' && isInside(UI.route.id, id);
  const ok = await patch(x, { trashed_at: at }, () => { x.trashed = true; x.trashedAt = Date.now(); if (leave) history.replaceState(null, '', '#/drive/' + (x.parent || 'root')), UI.route = parseHash(); }, () => { x.trashed = false; });
  if (ok && !quiet) toast(`Moved “${x.name}” to Trash`, () => patch(x, { trashed_at: null }, () => { x.trashed = false; }, () => { x.trashed = true; }));
  return ok;
}
async function restore(id) {
  const x = it(id); const toRoot = x.lib !== 'photos' && x.parent !== 'root' && (!it(x.parent) || isGone(it(x.parent)));
  const fields = { trashed_at: null }; if (toRoot) fields[x.type === 'folder' ? 'parent_id' : 'folder_id'] = null;
  const oldP = x.parent;
  if (await patch(x, fields, () => { x.trashed = false; if (toRoot) x.parent = 'root'; }, () => { x.trashed = true; x.parent = oldP; })) toast(`Restored “${x.name}”${toRoot ? ' to My Drive' : ''}`);
}
// Deleting forever removes the stored contents too. Only the owner can do this (RLS).
function descendants(id) { const out = []; const walk = (pid) => kids(pid).forEach((k) => { out.push(k); if (k.type === 'folder') walk(k.id); }); walk(id); return out; }
async function purgeMany(list) {
  const files = [], folders = [];
  list.forEach((x) => { if (x.type === 'folder') { folders.push(x); descendants(x.id).forEach((d) => (d.type === 'folder' ? folders : files).push(d)); } else files.push(x); });
  // Files inside the folders that this browser doesn't have loaded (for example not-ready uploads) are found on the server
  const fids = folders.map((f) => f.id);
  let extra = [];
  if (fids.length) extra = await q(sb.from('shelf_files').select('id,storage_path').in('folder_id', fids));
  const paths = [...new Set([...files.map((f) => f.path), ...extra.map((f) => f.storage_path)])].filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) await q(sb.storage.from(BUCKET).remove(paths.slice(i, i + 100)));
  if (thumbsOn) for (let i = 0; i < paths.length; i += 100) sb.storage.from('shelf-thumbs').remove(paths.slice(i, i + 100).map((p) => p + '.webp')).catch(() => {}); // their thumbnails too (rows go with the files)
  const topFolders = list.filter((x) => x.type === 'folder').map((x) => x.id), topFiles = files.map((x) => x.id);
  for (let i = 0; i < topFiles.length; i += 100) await q(sb.from('shelf_files').delete().in('id', topFiles.slice(i, i + 100)));
  if (topFolders.length) await q(sb.from('shelf_folders').delete().in('id', topFolders));
  [...files, ...folders].forEach((x) => { if (BLOBS.has(x.id)) { URL.revokeObjectURL(BLOBS.get(x.id)); BLOBS.delete(x.id); BSIZE.delete(x.id); } delete S.items[x.id]; S.albums.forEach((a) => { a.photos = a.photos.filter((p) => p !== x.id); }); });
}
function forever(id) {
  const x = it(id);
  const doIt = async () => { try { await purgeMany([x]); render(); refreshUsage(); toast(`Deleted “${x.name}” forever`); } catch (e) { fail(e, 'Couldn’t delete'); sync(); } };
  if (CFG.confirmForever) confirmDialog({ title: 'Delete forever?', text: `“${x.name}” will be deleted forever. You can’t undo this.`, ok: 'Delete forever', run: doIt }); else doIt();
}
function trashList() { return every().filter((x) => x.trashed && mine(x) && !(it(x.parent) && isGone(it(x.parent)))); }
function emptyTrash(after) {
  const list = trashList();
  const doIt = async () => { try { await purgeMany(list); render(); refreshUsage(); toast(`Deleted ${list.length} ${list.length === 1 ? 'item' : 'items'} forever`); } catch (e) { fail(e, 'Couldn’t empty Trash'); sync(); } after && after(); };
  if (CFG.confirmForever) confirmDialog({ title: 'Empty trash?', text: `All ${list.length} ${list.length === 1 ? 'item' : 'items'} in Trash will be deleted forever. You can’t undo this.`, ok: 'Empty trash', run: doIt }); else doIt();
}
// Leave a share: a share sent to your email is deleted; for a link you opened, you leave the link.
function unshareMe(id) {
  const x = it(id);
  confirmDialog({ title: 'Remove from Shared with me?', text: `You’ll lose access to “${x.name}”. To get it back, the owner has to share it again or send the link again.`, ok: 'Remove', run: async () => {
    try {
      for (const v of x.via || []) {
        if (v.kind === 'person') await q(sb.from('shelf_shares').delete().eq('id', v.id));
        else await q(sb.from('shelf_share_link_members').delete().eq('share_id', v.id).eq('user_id', S.me.id));
      }
      await loadAll(); render(); closeViewerIfGone(); toast(`Removed “${x.name}” from Shared with me`);
    } catch (e) { fail(e, 'Couldn’t remove it'); }
  } });
}
function closeViewerIfGone() { refreshViewer(); }
function canMoveTo(id, target) { const x = it(id); if (!x || !mine(x)) return false; if (target === x.parent) return false; if (target === 'root') return true; const t = it(target); if (!t || t.type !== 'folder' || !mine(t) || !live(t)) return false; return !(x.type === 'folder' && isInside(target, id)); }
async function moveTo(id, target) {
  const x = it(id); if (!canMoveTo(id, target)) { if (target === x.parent) toast(`“${x.name}” is already in ${folderLabel(target)}`); else toast('Can’t move a folder into itself'); return; }
  const from = x.parent; const col = x.type === 'folder' ? 'parent_id' : 'folder_id';
  if (await patch(x, { [col]: dbParent(target) }, () => { x.parent = target; }, () => { x.parent = from; }))
    toast(`Moved “${x.name}” to ${folderLabel(target)}`, () => patch(x, { [col]: dbParent(from) }, () => { x.parent = from; }, () => { x.parent = target; }));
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
    validate: (v) => (v.length > 255 ? 'Name is too long' : ''),
    run: async (v) => {
      try {
        const f = await createFolder(v, parent, color);
        if (after) after(f); else { render(); toast(`Created “${v}” in ${folderLabel(parent)}`); }
        flash(f.id);
      } catch (e) { fail(e, 'Couldn’t create the folder'); }
    } });
  const sw = $('#nf-sw'); if (sw) sw.onclick = (e) => { const b = e.target.closest('.sw'); if (!b) return; $$('.sw', sw).forEach((s) => s.classList.remove('on')); b.classList.add('on'); color = b.dataset.c || null; };
}
async function createFolder(name, parent, color = null) {
  const row = await q(sb.from('shelf_folders').insert({ name, parent_id: dbParent(parent), color }).select().single());
  const f = fromFolder(row); f.parent = parent; S.items[f.id] = f;
  if (parent !== 'root' && !mine(f)) f.sharedWithMe = false;
  return f;
}
function flash(id) { flushRest(); requestAnimationFrame(() => { const el = $(`[data-open="${id}"]`); if (el) { el.scrollIntoView({ block: 'nearest' }); el.animate([{ boxShadow: 'inset 0 0 0 1.5px ' + accentHex() }, { boxShadow: 'inset 0 0 0 1px transparent' }], { duration: 1400 }); } }); }

// ---------- Download ----------
function saveBlob(blob, name) { const a = document.createElement('a'); const u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
async function download(id) {
  const x = it(id); if (!x) return;
  if (x.type === 'folder') return downloadZip(x);
  try {
    // A signed link made just now, for this file only; the server checks your access before making it
    const url = await signedUrl(x, { download: x.name });
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    toast(`Downloading “${x.name}”`);
  } catch (e) { fail(e, 'Couldn’t download'); }
}
// Folder → .zip, built in the browser from the files you can open (stored, not compressed)
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(entries) {
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  const dt = new Date(); const dosT = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1); const dosD = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
  entries.forEach(({ name, data }) => {
    const nm = enc.encode(name); const crc = crc32(data); const dir = name.endsWith('/');
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, nm.length, true);
    c.setUint32(38, dir ? 0x10 : 0, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + data.length;
  });
  const csize = central.reduce((a, b) => a + b.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function downloadZip(f) {
  const files = [], dirs = [];
  const walk = (id, prefix) => kids(id).filter((k) => !k.trashed).sort((a, b) => a.name.localeCompare(b.name)).forEach((k) => { if (k.type === 'folder') { dirs.push(prefix + k.name + '/'); walk(k.id, prefix + k.name + '/'); } else files.push({ x: k, name: prefix + k.name }); });
  walk(f.id, f.name + '/');
  const total = files.reduce((a, y) => a + (y.x.size || 0), 0);
  if (total > 2 * GB) return toast('This folder is over 2 GB. Download its files one by one for now.');
  toast(`Preparing “${f.name}.zip” · ${files.length} ${files.length === 1 ? 'file' : 'files'}`);
  try {
    const entries = [{ name: f.name + '/', data: new Uint8Array(0) }, ...dirs.map((d) => ({ name: d, data: new Uint8Array(0) }))];
    const seen = new Set(); let skipped = 0;
    for (const y of files) {
      let nm = y.name; let n = 1; while (seen.has(nm)) { const i = y.name.lastIndexOf('.'); nm = i > y.name.lastIndexOf('/') ? `${y.name.slice(0, i)} (${n})${y.name.slice(i)}` : `${y.name} (${n})`; n++; }
      seen.add(nm);
      try { entries.push({ name: nm, data: new Uint8Array(await (await fetchObject(y.x)).arrayBuffer()) }); } catch (e) { skipped++; }
    }
    saveBlob(makeZip(entries), f.name + '.zip');
    toast(skipped ? `Downloaded “${f.name}.zip” · ${skipped} ${skipped === 1 ? 'file' : 'files'} you can’t open were left out` : `Downloaded “${f.name}.zip”`);
  } catch (e) { fail(e, 'Couldn’t make the zip'); }
}

// Several files at once (a selection, an album): one file downloads as itself, more come as one .zip
async function downloadMany(list, zipName) {
  list = list.filter((x) => x && x.type === 'file' && live(x));
  if (!list.length) return;
  if (list.length === 1) return download(list[0].id);
  const total = list.reduce((a, y) => a + (y.size || 0), 0);
  if (total > 2 * GB) return toast('That’s over 2 GB. Download fewer at a time.');
  toast(`Preparing “${zipName}.zip” · ${plural(list.length, 'file')}`);
  try {
    const entries = [], seen = new Set(); let skipped = 0;
    for (const y of list) {
      const base = dlName(y.name); let nm = base, n = 1;
      while (seen.has(nm.toLowerCase())) { const i = base.lastIndexOf('.'); nm = i > 0 ? `${base.slice(0, i)} (${n})${base.slice(i)}` : `${base} (${n})`; n++; }
      seen.add(nm.toLowerCase());
      try { entries.push({ name: nm, data: new Uint8Array(await (await fetchObject(y)).arrayBuffer()) }); } catch (e) { skipped++; }
    }
    saveBlob(makeZip(entries), dlName(zipName) + '.zip');
    toast(skipped ? `Downloaded “${zipName}.zip” · ${plural(skipped, 'file')} couldn’t be read` : `Downloaded “${zipName}.zip”`);
  } catch (e) { fail(e, 'Couldn’t make the zip'); }
}

// ---------- Document viewer: viewer.js (ShelfViewer), shared with the public link page ----------
const calmMotion = () => document.body.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const loadPdfjs = () => window.ShelfViewer.loadPdfjs();
const pdfAbs = (p) => window.ShelfViewer.pdfAbs(p);

// ---------- Viewer / lightbox ----------
let V = null;
function openViewer(ids, index, ctx = {}) {
  closeMenu();
  if (!V) { const el = document.createElement('div'); el.className = 'viewer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.style.zIndex = 100 + layers.length; $('#layer').appendChild(el); V = { el, info: false }; layers.push({ close: closeViewer, el, viewer: true }); bindSwipe(el); }
  Object.assign(V, { ids, index, ctx });
  drawViewer();
}
// The open file goes in the address: the first file adds a history step (so Back closes it), stepping replaces it
function noteViewHash(id) {
  if (!V || !UI.loaded || /^#\/(s|i)\//.test(location.hash)) return;
  const base = hashNoView(), want = base + (base.includes('?') ? '&' : '?') + 'view=' + encodeURIComponent(id); if (location.hash === want) return;
  if (hashView()) history.replaceState(null, '', want); else { history.pushState(null, '', want); V.pushed = true; }
  VIEW_BASE = hashNoView();
}
function closeViewer(fromHash) {
  if (!V) return;
  if (fromHash !== true && hashView()) { if (V.pushed) { V.pushed = false; history.back(); } else history.replaceState(null, '', hashNoView()); } // the address goes back to the page
  const el = V.el; if (V.pdf) V.pdf.destroy(); if (V.video) V.video.destroy();
  const i = layers.findIndex((l) => l.viewer); if (i >= 0) layers.splice(i, 1); V = null; setTitle();
  // Fade out instead of vanishing
  if (calmMotion()) return el.remove();
  el.classList.add('closing'); el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 170);
}
function refreshViewer() { if (!V) return; V.ids = V.ids.filter((id) => it(id) && live(it(id))); if (!V.ids.length) return closeViewer(); V.index = Math.min(V.index, V.ids.length - 1); drawViewer(); }
function stepViewer(d) { if (!V) return; const n = V.index + d; if (n < 0 || n >= V.ids.length) return; V.index = n; drawViewer(); }
function stageHtml(x) {
  if (x.kind === 'image') { const src = BLOBS.get(x.id) || THUMBS.get(x.id); return `<img data-fid="${x.id}" data-full${src ? ` src="${src}"` : ''}${!BLOBS.has(x.id) && src ? ' class="pv-thumb"' : ''} alt="${esc(x.name)}" draggable="false">`; }
  const wait = `<div class="no-prev" data-stage><div class="ring">${ic(x.kind, 'lg')}</div><b>${esc(x.name)}</b><span>Loading…</span></div>`;
  if (x.kind === 'pdf' || (x.kind === 'text' && x.size <= 2 * MB) || x.kind === 'video' || x.kind === 'audio' || docViewable(x)) return wait;
  return `<div class="no-prev"><div class="ring">${ic(x.kind, 'lg')}</div><b>${esc(x.name)}</b><span>${fmtSize(x.size)} · ${esc(noPreviewWhy(x))} Download it to open it.</span><button class="btn" data-v="download">${ic('download')}Download</button></div>`;
}
// Office, OpenDocument, CSV and RTF files open in Shelf's document viewer (up to 60 MB)
const docViewable = (x) => x.kind !== 'pdf' && x.size <= 60 * MB && !!docFmt(x);
// Why a file has no preview, in plain words (the format, not a vague "no preview")
function noPreviewWhy(x) {
  const ext = (x.name.split('.').pop() || '').toLowerCase();
  if (docFmt(x) && x.size > 60 * MB) return 'This file is too large to preview here.';
  const old = { doc: 'older Word (.doc)', xls: 'older Excel (.xls)', ppt: 'older PowerPoint (.ppt)', pages: 'Apple Pages', numbers: 'Apple Numbers', key: 'Apple Keynote' }[ext];
  if (old) return `Shelf can’t preview ${old} files in the browser.`;
  const sn = SNIFF.get(x.id); if (sn && sn.why) return `${sn.label}. ${sn.why}`;
  const what = { audio: 'music', video: 'video', doc: 'document', sheet: 'spreadsheet', slides: 'presentation', zip: 'archive', text: 'large text file' }[x.kind] || 'file';
  return `No preview for this ${what}.`;
}
// Fill in previews that need the file's contents
async function fillStage(x) {
  const el = V && V.el.querySelector('[data-stage]'); if (!el) return;
  const id = x.id; const still = () => V && V.ids[V.index] === id && el.isConnected;
  try {
    if (x.kind === 'pdf') {
      if (V.pdf && V.pdf.id === id) { el.replaceWith(V.pdf.root); V.pdf.reattach(); return; } // same PDF, viewer redrawn (star, info…)
      const u = await blobUrl(x); const buf = await (await fetch(u)).arrayBuffer(); if (!still()) return;
      let ctl;
      try { ctl = await window.ShelfViewer.mountPdf(buf, { name: x.name, toast }); ctl.id = id; }
      catch (e) { console.warn('pdf', e); if (still()) el.innerHTML = `<div class="ring">${ic('pdf', 'lg')}</div><b>${esc(x.name)}</b><span>Shelf couldn’t open this PDF. Download it to open it.</span><button class="btn" data-v="download">${ic('download')}Download</button>`; return; }
      if (!still()) return ctl.destroy();
      if (V.pdf) V.pdf.destroy();
      V.pdf = ctl; el.replaceWith(ctl.root); ctl.start();
    }
    else if (docViewable(x)) {
      if (V.pdf && V.pdf.id === id) { el.replaceWith(V.pdf.root); V.pdf.reattach(); return; } // same document, viewer redrawn
      const u = await blobUrl(x); const buf = await (await fetch(u)).arrayBuffer(); if (!still()) return;
      let ctl;
      try { ctl = await window.ShelfViewer.mountDoc(buf, { name: x.name, format: docFmt(x), toast }); ctl.id = id; }
      catch (e) { console.warn('document', e); if (still()) el.innerHTML = `<div class="ring">${ic(x.kind, 'lg')}</div><b>${esc(x.name)}</b><span>Shelf couldn’t read this file. It may be damaged or password-protected. Download it to open it.</span><button class="btn" data-v="download">${ic('download')}Download</button>`; return; }
      if (!still()) return ctl.destroy();
      if (V.pdf) V.pdf.destroy();
      V.pdf = ctl; el.replaceWith(ctl.root); await ctl.start();
      if (mine(x) && !TH.has(x.id) && docThumbable(x)) ensureThumbs([x.id]); // its card picture, if it doesn't have one yet
    }
    else if (x.kind === 'text') { const u = await blobUrl(x); const t = await (await fetch(u)).text(); if (still()) el.outerHTML = `<pre class="text-view">${esc(t)}</pre>`; }
    else if (isClip(x)) {
      if (V.video) { V.video.destroy(); V.video = null; }
      const u = await videoUrl(x); if (!still()) return;
      el.outerHTML = `<video class="clip-still" src="${esc(u)}#t=0.1" muted playsinline preload="auto" disablepictureinpicture></video>`;
    }
    else if (x.kind === 'video') {
      if (V.video && V.video.id === id) { el.replaceWith(V.video.root); return; } // same video, viewer redrawn (star, info…): keep playing
      const u = await videoUrl(x); if (!still()) return;
      const pl = mountVideo(x, u); el.replaceWith(pl.root); V.video = pl;
    }
    else if (x.kind === 'audio') { const u = await signedUrl(x); if (still()) el.innerHTML = `<div class="ring">${ic('audio', 'lg')}</div><b>${esc(x.name)}</b><audio src="${esc(u)}" controls style="margin-top:12px"></audio>`; }
  } catch (e) { if (still()) el.querySelector('span').textContent = errMsg(e); }
}
// ---------- Video player (Shelf's own controls: play/pause, scrub bar, time, volume, fullscreen) ----------
// The player box takes the video's shape from the start (from its saved thumbnail size), shows the still as its poster,
// and keeps its controls on the picture. iPhone videos are often HEVC: browsers without an HEVC decoder (Chrome on many
// computers, Firefox) play the sound but no picture. Shelf notices (no picture size, or no frames after a moment) and
// converts the video to H.264 on this device (video-worker.js), keeps the result in this browser's cache, and plays that.
const VCONV_CACHE = 'shelf-video-v1', FFCORE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
const convKey = (x) => `https://shelf.cache/mp4/${encodeURIComponent(x.path)}?s=${x.size}`;
async function convCached(x) { try { if (!('caches' in window)) return null; const r = await (await caches.open(VCONV_CACHE)).match(convKey(x)); return r ? await r.blob() : null; } catch (e) { return null; } }
const VCONV = new Map(); // file id -> { p: promise of Blob, prog: 0..1, subs: Set }
function convertVideo(x) {
  if (VCONV.has(x.id)) return VCONV.get(x.id);
  const job = { prog: 0, subs: new Set() };
  job.p = (async () => {
    const hit = await convCached(x); if (hit) return hit;
    const url = await signedUrl(x);
    const buf = await new Promise((res, rej) => {
      const w = new Worker('video-worker.js?v=1');
      w.onmessage = ({ data }) => { if ('p' in data) { job.prog = data.p; job.subs.forEach((f) => f(data.p)); return; } w.terminate(); data.ok ? res(data.buf) : rej(new Error(data.error)); };
      w.onerror = (e) => { w.terminate(); rej(new Error(e.message || 'worker')); };
      w.postMessage({ url, name: x.name, core: FFCORE });
    });
    const blob = new Blob([buf], { type: 'video/mp4' });
    try { if ('caches' in window) await (await caches.open(VCONV_CACHE)).put(convKey(x), new Response(blob, { headers: { 'Content-Type': 'video/mp4' } })); } catch (e) {}
    return blob;
  })();
  job.p.catch(() => VCONV.delete(x.id));
  VCONV.set(x.id, job); return job;
}
function mountVideo(x, url) {
  const root = document.createElement('div'); root.className = 'vplayer paused fresh'; root.tabIndex = -1;
  const known = TH.get(x.id) || {}, kw = x.w || known.w || 0, kh = x.h || known.h || 0;
  const poster = POSTER.get(x.id) || THUMBS.get(x.id) || '';
  root.innerHTML = `<video playsinline preload="metadata"${poster ? ` poster="${poster}"` : ''}></video>
    <button class="vp-big" data-p="toggle" aria-label="Play video">${ic('play', 'filled')}</button>
    <div class="vp-conv" hidden role="status"><span class="vp-conv-t">Getting this video ready for this browser…</span><span class="vp-conv-bar"><i></i></span><small>iPhone videos use HEVC, which this browser can’t show. Shelf converts it on this device, once.</small></div>
    <div class="vp-ctl">
      <div class="vp-scrub" role="slider" aria-label="Seek" tabindex="0" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span class="vp-track"><i class="vp-buf"></i><i class="vp-fill"></i></span><span class="vp-knob"></span><span class="vp-tip"></span></div>
      <div class="vp-row">
        <button class="vp-btn" data-p="toggle" aria-label="Play">${ic('play', 'filled')}</button>
        <span class="vp-time"><b>0:00</b> / <span>${DUR.get(x.id) ? fmtDur(DUR.get(x.id)) : '0:00'}</span></span>
        <span class="vp-grow"></span>
        <button class="vp-btn" data-p="mute" aria-label="Mute">${ic('vol')}</button>
        <input class="vp-vol" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
        <button class="vp-btn" data-p="full" aria-label="Full screen">${ic('full')}</button>
      </div>
    </div>`;
  const v = root.querySelector('video'), scrub = root.querySelector('.vp-scrub'), fill = root.querySelector('.vp-fill'), buf = root.querySelector('.vp-buf'), knob = root.querySelector('.vp-knob'), tip = root.querySelector('.vp-tip');
  const cur = root.querySelector('.vp-time b'), tot = root.querySelector('.vp-time span'), vol = root.querySelector('.vp-vol'), conv = root.querySelector('.vp-conv');
  if (!poster && (TH.has(x.id) || x.kind === 'video')) thumbUrl(x).then((u) => { if (u && !v.getAttribute('poster')) v.poster = u; }, () => {});
  let dragging = false, hideT = null, gone = false, converting = false, checkT = null;
  const vs = (() => { try { return JSON.parse(localStorage.getItem('shelf.vol') || 'null'); } catch (e) { return null; } })();
  if (vs) { v.volume = vs.v; v.muted = !!vs.m; }
  const dur = () => (isFinite(v.duration) ? v.duration : 0);
  const paint = (t = v.currentTime) => {
    const d = dur(), f = d ? Math.min(1, t / d) : 0;
    fill.style.width = knob.style.left = (f * 100) + '%'; cur.textContent = fmtDur(t);
    scrub.setAttribute('aria-valuenow', Math.round(t)); scrub.setAttribute('aria-valuetext', `${fmtDur(t)} of ${fmtDur(d)}`);
  };
  const paintBuf = () => { const d = dur(); if (!d || !v.buffered.length) return; buf.style.width = Math.min(100, v.buffered.end(v.buffered.length - 1) / d * 100) + '%'; };
  const paintVol = () => { const m = v.muted || v.volume === 0; root.querySelector('[data-p="mute"]').innerHTML = ic(m ? 'mute' : 'vol'); root.querySelector('[data-p="mute"]').setAttribute('aria-label', m ? 'Unmute' : 'Mute'); vol.value = m ? 0 : v.volume; vol.style.setProperty('--v', (m ? 0 : v.volume) * 100 + '%'); };
  // One play control on screen: the big button only before the first play (and after the end); the bar has the rest
  const paintPlay = () => { const p = v.paused; root.classList.toggle('paused', p); const b = root.querySelector('.vp-btn[data-p="toggle"]'); b.setAttribute('aria-label', p ? 'Play' : 'Pause'); b.innerHTML = ic(p ? 'play' : 'pause', p ? 'filled' : ''); };
  const wake = () => { root.classList.remove('idle'); clearTimeout(hideT); if (!v.paused && !dragging) hideT = setTimeout(() => root.classList.add('idle'), 2200); };
  const toggle = () => { if (converting) return; if (v.paused || v.ended) v.play().catch(() => {}); else v.pause(); };
  const seekTo = (t) => { const d = dur(); if (!d) return; v.currentTime = Math.max(0, Math.min(d, t)); paint(v.currentTime); };
  const atX = (cx) => { const r = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (cx - r.left) / r.width)) * dur(); };
  // The box is the picture's size (fitted to the stage), so the controls sit on the picture, never below an empty area
  const fit = () => {
    const host = root.parentElement, vw = v.videoWidth || kw, vh = v.videoHeight || kh;
    if (!host || !vw || !vh || root.classList.contains('fs')) { root.style.width = root.style.height = ''; root.classList.toggle('sized', false); return; }
    const cs = getComputedStyle(host), W = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), H = host.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = Math.min(W / vw, H / vh); if (!(k > 0)) return;
    root.style.width = Math.floor(vw * k) + 'px'; root.style.height = Math.floor(vh * k) + 'px'; root.classList.add('sized');
  };
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
  requestAnimationFrame(() => { fit(); if (ro && root.parentElement) ro.observe(root.parentElement); });
  // No picture this browser can decode: convert (or fall back to the Download card if that fails too)
  const noPicture = () => {
    if (converting || gone || root.dataset.conv === 'done') return;
    converting = true; const at = v.currentTime || 0; try { v.pause(); } catch (e) {}
    root.classList.add('converting'); conv.hidden = false; root.classList.remove('fresh');
    const bar = conv.querySelector('i'), t = conv.querySelector('.vp-conv-t');
    const job = convertVideo(x); const on = (p) => { bar.style.width = Math.round(p * 100) + '%'; t.textContent = `Getting this video ready for this browser… ${Math.round(p * 100)}%`; };
    on(job.prog); job.subs.add(on);
    job.p.then((blob) => {
      job.subs.delete(on); if (gone) return;
      converting = false; root.dataset.conv = 'done'; root.classList.remove('converting'); conv.hidden = true;
      if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src);
      v.src = URL.createObjectURL(blob); v.addEventListener('loadedmetadata', () => { try { v.currentTime = at; } catch (e) {} v.play().catch(() => {}); }, { once: true });
    }, (e) => { job.subs.delete(on); console.warn('video convert', e); if (!gone) viewerFallback(root); });
  };
  // Sound but no frames: Chrome without HEVC reports a 0×0 picture; some browsers report a size but never draw a frame
  const frames = () => { try { if (v.getVideoPlaybackQuality) return v.getVideoPlaybackQuality().totalVideoFrames; if ('webkitDecodedFrameCount' in v) return v.webkitDecodedFrameCount; } catch (e) {} return -1; };
  const checkPicture = () => { clearTimeout(checkT); checkT = setTimeout(() => { if (!gone && !v.paused && v.currentTime > 0.4 && (v.videoWidth === 0 || frames() === 0)) noPicture(); }, 900); };
  v.addEventListener('loadedmetadata', () => { fit(); tot.textContent = fmtDur(dur()); scrub.setAttribute('aria-valuemax', Math.round(dur())); noteDur(x.id, dur()); paint(); if (!v.videoWidth && v.duration > 0 && root.dataset.conv !== 'done') noPicture(); });
  v.addEventListener('timeupdate', () => { if (!dragging) paint(); });
  v.addEventListener('progress', paintBuf);
  v.addEventListener('play', () => { root.classList.remove('fresh'); paintPlay(); wake(); }); v.addEventListener('pause', () => { paintPlay(); wake(); }); v.addEventListener('ended', () => { paintPlay(); root.classList.add('fresh'); root.classList.remove('idle'); });
  v.addEventListener('playing', checkPicture);
  v.addEventListener('volumechange', () => { paintVol(); try { localStorage.setItem('shelf.vol', JSON.stringify({ v: v.volume, m: v.muted })); } catch (e) {} });
  v.addEventListener('waiting', () => root.classList.add('buffering')); v.addEventListener('playing', () => root.classList.remove('buffering'));
  // A format the browser refuses outright (HEVC in Firefox): convert it too; anything else gets the Download card
  v.addEventListener('error', () => { if (converting || gone) return; const err = v.error && v.error.code; if (root.dataset.conv !== 'done' && (err === 3 || err === 4) && /\.(mov|mp4|m4v|hevc)$/i.test(x.name)) noPicture(); else viewerFallback(root); });
  v.addEventListener('click', toggle);
  v.addEventListener('dblclick', () => root.querySelector('[data-p="full"]').click());
  root.addEventListener('pointermove', wake); root.addEventListener('pointerleave', () => { if (!v.paused) root.classList.add('idle'); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return; e.stopPropagation(); wake();
    const a = b.dataset.p;
    if (a === 'toggle') toggle();
    else if (a === 'mute') { if (v.muted || v.volume === 0) { v.muted = false; if (!v.volume) v.volume = 0.6; } else v.muted = true; }
    else if (a === 'full') {
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iPhone: the system player
    }
  });
  const onFs = () => { const on = (document.fullscreenElement || document.webkitFullscreenElement) === root; root.classList.toggle('fs', on); fit(); const b = root.querySelector('[data-p="full"]'); b.innerHTML = ic(on ? 'unfull' : 'full'); b.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen'); };
  document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
  vol.addEventListener('input', () => { v.volume = +vol.value; v.muted = +vol.value === 0; });
  // Scrub bar: press anywhere and drag; the picture follows while you drag
  scrub.addEventListener('pointerdown', (e) => { if (!dur()) return; e.preventDefault(); dragging = true; scrub.setPointerCapture(e.pointerId); root.classList.add('scrubbing'); seekTo(atX(e.clientX)); });
  scrub.addEventListener('pointermove', (e) => { const t = atX(e.clientX), r = scrub.getBoundingClientRect(); tip.textContent = fmtDur(t); tip.style.left = Math.max(18, Math.min(r.width - 18, e.clientX - r.left)) + 'px'; if (dragging) seekTo(t); });
  const end = () => { if (!dragging) return; dragging = false; root.classList.remove('scrubbing'); wake(); };
  scrub.addEventListener('pointerup', end); scrub.addEventListener('pointercancel', end);
  scrub.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); seekTo(v.currentTime + (e.key === 'ArrowRight' ? 5 : -5)); } });
  // Converted here before: play that copy straight away; otherwise stream the original
  convCached(x).then((hit) => { if (gone) return; if (hit) { root.dataset.conv = 'done'; v.src = URL.createObjectURL(hit); } else v.src = url; });
  paintVol(); paintPlay();
  return {
    root, id: x.id,
    // Space / K play-pause, J / L jump 10 s, M mute, F full screen (arrow keys keep moving between files)
    key(e) {
      if (e.target.closest && e.target.closest('input, textarea')) return false;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); toggle(); wake(); return true; }
      if (k === 'j' || k === 'l') { seekTo(v.currentTime + (k === 'l' ? 10 : -10)); wake(); return true; }
      if (k === 'm') { root.querySelector('[data-p="mute"]').click(); return true; }
      if (k === 'f') { root.querySelector('[data-p="full"]').click(); return true; }
      return false;
    },
    destroy() { gone = true; clearTimeout(checkT); try { v.pause(); if (v.src.startsWith('blob:')) URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); } catch (e) {} document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); clearTimeout(hideT); if (ro) ro.disconnect(); },
  };
}
// A file the browser can't show (HEIC in Chrome, some MOV codecs): a clean card with Download instead of a broken preview
function viewerFallback(el) {
  if (!V || !el.isConnected) return; const x = it(V.ids[V.index]); if (!x) return;
  const what = x.kind === 'video' ? 'This browser can’t play this video format' : 'This browser can’t show this image format';
  const box = document.createElement('div'); box.className = 'no-prev';
  box.innerHTML = `<div class="ring">${ic(x.kind === 'video' ? 'video' : 'image', 'lg')}</div><b>${esc(x.name)}</b><span>${fmtSize(x.size)} · ${what}. Download it to open it.</span><button class="btn" data-v="download">${ic('download')}Download</button>`;
  el.replaceWith(box);
}
// Arrows at the screen edges switch FILES (the toolbar's up/down arrows switch pages): each says which file it opens
function navBtns() {
  const nb = (d, cls, icon) => { const y = it(V.ids[V.index + d]); const lbl = `${d < 0 ? 'Previous' : 'Next'} file`; return `<button class="v-nav ${cls} tip" data-v="${cls}" aria-label="${y ? `${lbl}: ${esc(y.name)}` : lbl}" data-tip="${y ? `${lbl} · ${esc(y.name.length > 40 ? y.name.slice(0, 38) + '…' : y.name)}` : lbl}" ${y ? '' : 'disabled'}>${ic(icon)}</button>`; };
  return nb(-1, 'prev', 'chevL') + nb(1, 'next', 'chevR');
}
// The time a photo was taken, as the clock where it was taken showed it (with that place's UTC offset when known)
function fmtTaken(x, long = true) {
  const m = PMETA.get(x.id) || {}; if (!m.taken) return '';
  const o = /^([+-])(\d\d):(\d\d)$/.exec(m.tz || ''); const opts = long ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (!o) return new Date(m.taken).toLocaleString([], opts);
  const mins = (o[1] === '-' ? -1 : 1) * (+o[2] * 60 + +o[3]);
  const here = -new Date(m.taken).getTimezoneOffset() === mins;
  return new Date(m.taken + mins * 60000).toLocaleString([], { ...opts, timeZone: 'UTC' }) + (here ? '' : ` (UTC${o[1] === '-' ? '−' : '+'}${+o[2]}${o[3] !== '00' ? ':' + o[3] : ''})`);
}
function infoHtml(x) {
  const own = mine(x), isPhoto = x.lib === 'photos', m = PMETA.get(x.id) || {};
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
  const who = (id) => esc(id === S.me.id ? `${S.me.name || 'You'} (you)` : personName(id));
  const type = isClip(x) ? 'Photo (short clip)' : ({ image: 'Image', pdf: 'PDF', text: 'Text', audio: 'Audio', video: 'Video', doc: 'Document', sheet: 'Spreadsheet', slides: 'Presentation', zip: 'Archive' }[x.kind] || 'File');
  const ext = /\.[a-z0-9]{1,6}$/i.test(x.name) ? x.name.split('.').pop().toUpperCase() : (SNIFF.get(x.id) ? 'no extension · ' + SNIFF.get(x.id).label : '');
  let out = row('Name', esc(x.name));
  if (isPhoto) {
    const rot = m.orient >= 5 && m.orient <= 8, w = (rot ? m.h : m.w) || x.w, h = (rot ? m.w : m.h) || x.h;
    const exp = m.exp ? (m.exp >= 1 ? `${Math.round(m.exp * 10) / 10} s` : `1/${Math.round(1 / m.exp)} s`) : '';
    const shotBits = [m.fnum ? `f/${Math.round(m.fnum * 10) / 10}` : '', exp, m.iso ? `ISO ${m.iso}` : '', m.f35 ? `${m.f35} mm` : m.focal ? `${Math.round(m.focal * 10) / 10} mm` : ''].filter(Boolean).join(' · ');
    const place = typeof m.lat === 'number' && typeof m.lon === 'number' ? `<a href="https://www.openstreetmap.org/?mlat=${m.lat.toFixed(5)}&amp;mlon=${m.lon.toFixed(5)}#map=15/${m.lat.toFixed(5)}/${m.lon.toFixed(5)}" target="_blank" rel="noopener noreferrer">${Math.abs(m.lat).toFixed(4)}° ${m.lat < 0 ? 'S' : 'N'}, ${Math.abs(m.lon).toFixed(4)}° ${m.lon < 0 ? 'W' : 'E'}</a>${typeof m.alt === 'number' ? `<small>${Math.round(m.alt)} m above sea level</small>` : ''}` : '';
    const albums = S.albums.filter((a) => a.photos.includes(x.id));
    const dupOf = isDup(x) && (photoMeta().groups.find((g) => g.some((y) => y.id === x.id)) || [])[0];
    out += row('Taken', m.taken ? esc(fmtTaken(x)) : `<span class="muted">${m.v ? 'Not in the file' : 'Reading…'}</span>`)
      + row('Added', esc(fmtLong(x.created || x.modified)))
      + (x.kind === 'video' && DUR.get(x.id) ? row('Length', fmtDur(DUR.get(x.id))) : '')
      + row('Dimensions', w && h ? `${w} × ${h}${x.kind !== 'video' && w * h > 1e6 ? ` <small>${Math.round(w * h / 1e5) / 10} MP</small>` : ''}` : '')
      + row('Size', fmtSize(x.size)) + row('Type', `${esc(type)}${ext ? ` <small>${esc(ext)}</small>` : ''}`)
      + row('Camera', esc([m.make && !(m.model || '').startsWith(m.make) ? m.make : '', m.model].filter(Boolean).join(' ')))
      + row('Lens', esc(m.lens || '')) + row('Exposure', esc(shotBits)) + row('Place', place)
      + row('Albums', albums.length ? albums.map((a) => `<button class="link-btn" data-v="goalbum" data-id="${a.id}">${esc(a.name)}</button>`).join(', ') : '<span class="muted">None</span>')
      + (dupOf && dupOf.id !== x.id ? row('Duplicate', `${m.sha && (PMETA.get(dupOf.id) || {}).sha === m.sha ? 'Exact copy of' : 'Looks identical to'} <button class="link-btn" data-v="goorig" data-id="${dupOf.id}">${esc(dupOf.name)}</button>`) : '');
  } else {
    const path = x.sharedWithMe && !x.parent ? 'Shared with me' : pathOf(x);
    out += row('Location', `<button class="link-btn" data-v="gofolder" title="Show in folder">${esc(path)}</button>`)
      + row('Size', fmtSize(x.size)) + row('Type', `${esc(type)}${ext ? ` <small>${esc(ext)}</small>` : ''}`)
      + row('Owner', who(x.owner))
      + row('Added', `${esc(fmtLong(x.created || x.modified))}${x.uploadedBy && x.uploadedBy !== x.owner ? ` <small>by ${who(x.uploadedBy)}</small>` : ''}`)
      + row('Modified', esc(fmtLong(x.modified)));
  }
  out += row('Access', own ? (pubOf(x) ? 'Anyone with the link' : 'Only you') : (x.myPerm === 'edit' || canEdit(x) ? 'You can edit' : 'You can view'));
  if (isPhoto) out += row('Owner', who(x.owner));
  return `<aside class="v-info" aria-label="Info"><h3>Info</h3><dl class="kv">${out}</dl></aside>`;
}
function drawViewer() {
  const x = it(V.ids[V.index]); if (!x) return closeViewer();
  noteViewHash(x.id); setTitle();
  if (V.pdf && V.pdf.id !== x.id) { V.pdf.destroy(); V.pdf = null; }
  if (V.video && V.video.id !== x.id) { V.video.destroy(); V.video = null; }
  const own = mine(x), isPhoto = x.lib === 'photos';
  const album = V.ctx.album && S.albums.find((a) => a.id === V.ctx.album);
  const loc = isPhoto ? 'Photos' : x.sharedWithMe && !x.parent ? 'Shared with me' : (x.parent === 'root' ? 'My Drive' : chain(x.parent).map((f) => f.name).join(' › '));
  V.el.classList.toggle('with-info', V.info);
  V.el.innerHTML = `
    <div class="v-top">
      <button class="icon-btn tip below start" data-v="close" aria-label="Close" data-tip="Close">${ic('x')}</button>
      <div class="t"><b>${esc(x.name)}${isGenName(x.name) && canEdit(x) ? ` <button class="chip sm v-rename" data-v="rename-suggest">${ic('pencil', 'xs')}Rename</button>` : ''}</b><span>${isPhoto ? (hasTaken(x) ? fmtTaken(x) : `Added ${fmtLong(x.created || x.modified)}`) : `Modified ${fmtLong(x.modified)}`} · ${fmtSize(x.size)}${V.ids.length > 1 ? ` · ${V.index + 1} of ${V.ids.length}` : ''}</span></div>
      <span class="v-acts">
        ${own ? `<button class="icon-btn tip below ${x.starred ? 'on' : ''}" data-v="star" aria-label="${x.starred ? 'Remove from Starred' : 'Add to Starred'}" data-tip="${x.starred ? 'Remove from Starred' : 'Add to Starred'}">${ic('star', x.starred ? 'filled' : '')}</button>` : ''}
        ${own ? `<button class="icon-btn tip below" data-v="share" aria-label="Share" data-tip="Share">${ic('share')}</button>` : ''}
        ${isPhoto && own ? `<button class="icon-btn tip below" data-v="album" aria-label="Add to album" data-tip="Add to album">${ic('album')}</button>` : ''}
        ${own ? '<span class="v-sep" aria-hidden="true"></span>' : ''}
        <button class="icon-btn tip below hide-sm" data-v="download" aria-label="Download" data-tip="Download">${ic('download')}</button>
        <button class="icon-btn tip below ${V.info ? 'on' : ''}" data-v="info" aria-label="${V.info ? 'Hide info' : 'Show info'}" aria-pressed="${V.info}" data-tip="${V.info ? 'Hide info' : 'Info'}">${ic('info')}</button>
        <button class="icon-btn tip below ${own ? '' : 'end'}" data-v="more" aria-label="More actions" data-tip="More">${ic('more')}</button>
        ${own ? `<span class="v-sep" aria-hidden="true"></span><button class="icon-btn tip below end v-del" data-v="delete" aria-label="Move to Trash" data-tip="Move to Trash">${ic('trash')}</button>` : ''}
      </span>
    </div>
    <div class="v-stage">${stageHtml(x)}
      ${V.ids.length > 1 ? navBtns() : ''}
    </div>
    ${V.info ? infoHtml(x) : ''}`;
  V.el.onclick = (e) => {
    const b = e.target.closest('[data-v]');
    // Click-off: only the empty backdrop closes (not the file, the top bar or the arrows)
    if (!b) { const c = e.target.classList; if (e.target === V.el || c.contains('v-stage') || c.contains('pdfv-scroll') || c.contains('pdfv-pages') || c.contains('docv-pages') || c.contains('pdfv-body')) closeViewer(); return; }
    const a = b.dataset.v;
    if (a === 'close') closeViewer();
    else if (a === 'prev') stepViewer(-1); else if (a === 'next') stepViewer(1);
    else if (a === 'star') { const v = !x.starred; star(x.id, true).then(() => { if (x.starred === v) toast(v ? 'Added to Starred' : 'Removed from Starred'); }); }
    else if (a === 'album') albumMenu(b, [x.id]);
    else if (a === 'share') shareDialog(x.id);
    else if (a === 'download') download(x.id);
    else if (a === 'info') { V.info = !V.info; drawViewer(); }
    else if (a === 'rename-suggest') rename(x.id, suggestName(x));
    else if (a === 'goalbum') { closeViewer(); go('#/photos/album/' + b.dataset.id); }
    else if (a === 'gofolder') { const p = x.parent; closeViewer(); go('#/drive/' + (p || 'root')); setTimeout(() => flash(x.id), 50); }
    else if (a === 'goorig') { const i = V.ids.indexOf(b.dataset.id); if (i > -1) { V.index = i; drawViewer(); } else openViewer([b.dataset.id], 0); }
    else if (a === 'delete') { trash(x.id); refreshViewer(); }
    else if (a === 'more') openMenu(b, [
      { label: 'Rename', icon: 'pencil', disabled: !canEdit(x), run: () => rename(x.id) },
      own && !isPhoto && { label: 'Move to…', icon: 'move', run: () => moveDialog(x.id) },
      innerWidth < 720 && { label: 'Download', icon: 'download', run: () => download(x.id) }, // the header has the Download button on bigger screens
      own ? (pubOf(x) ? { label: 'Copy public link', icon: 'link', run: () => copy(pubUrl(pubOf(x)), 'Link copied') } : { label: 'Get a public link…', icon: 'link', run: () => shareDialog(x.id) }) : { label: 'Copy link', icon: 'link', hint: 'For people with access', run: () => copy(shareUrl(x), 'Link copied') },
      album && ownAlbum(album) && { label: UI.covers[album.id] === x.id ? 'This is the album cover' : `Use as cover of “${album.name}”`, icon: 'album', disabled: UI.covers[album.id] === x.id, run: () => { UI.covers[album.id] = x.id; noteView(); render(); toast(`Cover of “${album.name}” set`); } },
      album && canEditAlbum(album) && { label: `Remove from “${album.name}”`, icon: 'minus', run: async () => { if (await removeFromAlbum(album, [x.id])) { V.ids = V.ids.filter((p) => p !== x.id); refreshViewer(); } } },
      !isPhoto && { label: 'Show in folder', icon: 'drive', disabled: x.sharedWithMe && !x.parent, run: () => { const p = x.parent; closeViewer(); go('#/drive/' + (p || 'root')); setTimeout(() => flash(x.id), 50); } },
    ]);
  };
  const pv = V.el.querySelector('.v-stage > img[data-fid]');
  if (pv) { if (pv.classList.contains('pv-thumb')) sizeThumb(pv, x); if (pv.getAttribute('src')) loadFull(pv, x); }
  fillStage(x); preloadNext();
}
// The thumbnail stands in at the size the full picture will have, so swapping it in moves nothing
function sizeThumb(img, x) {
  const r = RATIO.get(x.id) || (x.w && x.h ? x.w / x.h : 0), st = img.parentElement; if (!r || !st) return;
  const cs = getComputedStyle(st), bw = st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), bh = st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let w = Math.min(bw, x.w || Infinity), h = w / r; if (h > bh) { h = Math.min(bh, x.h || Infinity); w = h * r; }
  if (w > 0 && h > 0) { img.style.width = Math.round(w) + 'px'; img.style.height = Math.round(h) + 'px'; }
}
// The next and previous pictures load in the background, so stepping through is instant
function preloadNext() {
  if (!V) return; const ids = [V.ids[V.index + 1], V.ids[V.index - 1]];
  setTimeout(() => ids.forEach((id) => { const y = id && it(id); if (y && y.kind === 'image') blobUrl(y).catch(() => {}); }), 300);
}
function bindSwipe(el) {
  let sx = null, sy = 0;
  el.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && e.target.closest('.v-stage') && !e.target.closest('.pdfv, .vp-ctl')) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  el.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) stepViewer(dx < 0 ? 1 : -1); });
}

// ---------- Albums ----------
function albumMenu(anchor, ids) {
  openMenu(anchor, [{ head: 'Add to album' }, ...S.albums.filter(canEditAlbum).map((a) => ({ label: a.name, icon: 'album', check: ids.every((i) => a.photos.includes(i)), run: () => addToAlbum(a.id, ids) })), { sep: true }, { label: 'New album…', icon: 'plus', run: () => newAlbum(ids) }]);
}
async function addToAlbum(aid, ids) {
  const a = albumOf(aid); const add = ids.filter((i) => !a.photos.includes(i));
  UI.sel.clear();
  if (!add.length) { render(); return toast(`Already in “${a.name}”`); }
  try { await q(sb.from('shelf_album_photos').insert(add.map((file_id) => ({ album_id: aid, file_id })))); a.photos.push(...add); render(); refreshViewer(); toast(`Added ${add.length} ${add.length === 1 ? 'photo' : 'photos'} to “${a.name}”`); }
  catch (e) { render(); fail(e, 'Couldn’t add to the album'); }
}
async function removeFromAlbum(a, ids) {
  try { await q(sb.from('shelf_album_photos').delete().eq('album_id', a.id).in('file_id', ids)); a.photos = a.photos.filter((p) => !ids.includes(p)); render(); toast(ids.length === 1 ? `Removed from “${a.name}”` : `Removed ${ids.length} from “${a.name}”`); return true; }
  catch (e) { fail(e, 'Couldn’t remove from the album'); return false; }
}
let creatingAlbum = false;
function newAlbum(ids = []) {
  if (creatingAlbum) return;
  promptDialog({ title: 'New album', label: 'Album name', value: '', placeholder: 'e.g. Winter break', ok: 'Create', validate: (v) => (v.length > 120 ? 'Name is too long' : ''), run: async (v) => {
    try {
      creatingAlbum = true;
      const row = await q(sb.from('shelf_albums').insert({ name: v }).select().single()).finally(() => { creatingAlbum = false; });
      const a = { id: row.id, type: 'album', name: row.name, owner: row.owner || S.me.id, starred: !!row.starred, photos: [], created: ms(row.created_at), shares: [], link: 'restricted', linkPerm: 'view' }; S.albums.unshift(a);
      if (ids.length) { await q(sb.from('shelf_album_photos').insert(ids.map((file_id) => ({ album_id: a.id, file_id })))); a.photos = ids.slice(); }
      UI.sel.clear();
      if (V) { refreshViewer(); render(); toast(`Created “${v}” with 1 photo`); }
      else { go('#/photos/album/' + a.id); toast(ids.length ? `Created “${v}” with ${ids.length} ${ids.length === 1 ? 'photo' : 'photos'}` : `Created “${v}”. Add some photos.`); }
    } catch (e) { fail(e, 'Couldn’t create the album'); sync(); }
  } });
}
async function starAlbum(aid) {
  const a = albumOf(aid); if (!a) return; if (!ownAlbum(a)) return toast('Only the owner can star this');
  const v = !a.starred; a.starred = v; render();
  try { const rows = await q(sb.from('shelf_albums').update({ starred: v }).eq('id', a.id).select('id')); if (!rows.length) throw new Error('You don’t have permission to change this'); toast(v ? `Added “${a.name}” to Starred` : `Removed “${a.name}” from Starred`); }
  catch (e) { a.starred = !v; render(); fail(e, 'Couldn’t save'); }
}
function leaveAlbum(a) {
  confirmDialog({ title: 'Remove shared album?', text: `You’ll lose access to “${a.name}”. To get it back, ${personName(a.owner)} has to share it again.`, ok: 'Remove', run: async () => {
    try { for (const v of a.via || []) await q(sb.from('shelf_shares').delete().eq('id', v.id)); await loadAll(); go('#/photos/albums'); render(); toast(`Removed “${a.name}”`); }
    catch (e) { fail(e, 'Couldn’t remove it'); }
  } });
}
function albumActions(aid, at) {
  const a = albumOf(aid); if (!a) return;
  const onPage = UI.route.view === 'photos' && UI.route.tab === 'album' && UI.route.album === aid;
  if (!ownAlbum(a)) return openMenu(at, [
    { head: `Shared by ${personName(a.owner)} · ${canEditAlbum(a) ? 'can edit' : 'can view'}` },
    canEditAlbum(a) && !onPage && { label: 'Add photos', icon: 'plus', run: () => addPhotosDialog(aid) },
    canEditAlbum(a) && { label: 'Rename album', icon: 'pencil', run: () => renameAlbum(a) },
    { label: 'Download album', icon: 'download', disabled: !albumPhotos(a).length, run: () => downloadMany(albumPhotos(a), a.name) },
    { sep: true },
    { label: 'Remove from Shared with you', icon: 'x', danger: true, run: () => leaveAlbum(a) },
  ]);
  openMenu(at, [
    !onPage && { label: 'Add photos', icon: 'plus', run: () => addPhotosDialog(aid) },
    !onPage && { label: 'Share', icon: 'share', hint: shareHint(a), run: () => shareDialog(a) },
    !onPage && { label: a.starred ? 'Remove from Starred' : 'Add to Starred', icon: 'star', run: () => starAlbum(aid) },
    { label: 'Rename album', icon: 'pencil', run: () => renameAlbum(a) },
    { label: 'Download album', icon: 'download', disabled: !albumPhotos(a).length, run: () => downloadMany(albumPhotos(a), a.name) },
    { sep: true },
    { head: 'Order' },
    ...[['new', 'Newest first'], ['old', 'Oldest first'], ['added', 'Order added']].map(([k, l]) => ({ label: l, check: albumOrder(a) === k, run: () => { if (k === 'new') delete UI.albumSort[a.id]; else UI.albumSort[a.id] = k; noteView(); render(); } })),
    UI.covers[a.id] && { label: 'Use automatic cover', icon: 'album', run: () => { delete UI.covers[a.id]; noteView(); render(); toast('The cover picks itself again'); } },
    { sep: true },
    { label: 'Delete album', icon: 'trash', danger: true, run: () => confirmDialog({ title: 'Delete album?', text: `“${a.name}” will be deleted${pubOf(a) ? ' and its public link stops working' : ''}. The photos stay in your library.`, ok: 'Delete album', run: async () => {
      try { await q(sb.from('shelf_albums').delete().eq('id', a.id)); S.albums.splice(S.albums.indexOf(a), 1); go('#/photos/albums'); toast(`Deleted album “${a.name}”`); } catch (e) { fail(e, 'Couldn’t delete the album'); }
    } }) },
  ]);
}
function renameAlbum(a) {
  promptDialog({ title: 'Rename album', label: 'Album name', value: a.name, ok: 'Rename', run: async (v) => {
      const old = a.name; a.name = v; render();
      try { const rows = await q(sb.from('shelf_albums').update({ name: v }).eq('id', a.id).select('id')); if (!rows.length) throw new Error('You don’t have permission to rename this'); toast(`Renamed to “${v}”`); } catch (e) { a.name = old; render(); fail(e, 'Couldn’t rename'); }
    } });
}
function addPhotosDialog(aid) {
  const a = albumOf(aid); const pick = new Set();
  const list = photos();
  openDialog({ title: `Add photos to “${a.name}”`, cls: 'xwide', body: list.length ? `<p>Select photos from your library.</p><div class="pgrid pick-grid" role="group" aria-label="Photos in your library">${list.map((x) => { const inA = a.photos.includes(x.id); const lbl = `${x.kind === 'video' ? 'Video' : 'Photo'} ${x.name}, ${fmtDate(x.modified)}${inA ? ', already in this album' : ''}`; return `<div class="ph ${inA ? 'in-album' : ''}" data-p="${x.id}" role="checkbox" aria-checked="false" ${inA ? 'aria-disabled="true" tabindex="-1"' : 'tabindex="0"'} aria-label="${esc(lbl)}" title="${esc(lbl)}">${x.kind === 'video' ? vthumb(x) + `${vbadge(x)}` : `<img ${isrc(x)} alt="" loading="lazy" decoding="async">`}${fbTile(x)}${inA ? `<span class="in-tag">${ic('check', 'xs')}In album</span>` : `<span class="pick">${ic('check')}</span>`}</div>`; }).join('')}</div>` : '<p>Your Photos library is empty. Upload photos straight into this album instead.</p>',
    foot: `<button class="btn ghost" data-upl>${ic('upload')}Upload new</button><span class="note" id="ap-n">${list.length ? 'Nothing selected' : ''}</span><button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok disabled>Add</button>`,
    onMount: (d, close) => {
      d.querySelector('[data-upl]').onclick = () => { close(); pickPhotos(aid); };
      if (!list.length) return;
      const ok = d.querySelector('[data-ok]'), n = d.querySelector('#ap-n');
      const grid = d.querySelector('.pgrid');
      const flip = (t) => { if (!t || t.getAttribute('aria-disabled')) return; const id = t.dataset.p; pick.has(id) ? pick.delete(id) : pick.add(id); t.classList.toggle('on', pick.has(id)); t.setAttribute('aria-checked', pick.has(id)); ok.disabled = !pick.size; ok.textContent = pick.size ? `Add ${pick.size}` : 'Add'; n.textContent = pick.size ? `${pick.size} selected` : 'Nothing selected'; };
      grid.onclick = (e) => flip(e.target.closest('[data-p]'));
      grid.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { const t = e.target.closest('[data-p]'); if (t) { e.preventDefault(); flip(t); } } };
      ok.onclick = () => { close(); addToAlbum(aid, [...pick]); };
    } });
}

// ---------- Sharing ----------
// Links always use the Shelf address. "Anyone with the link" means anyone signed in to Shelf who has the link.
function primaryDomain() { return null; }
const appUrl = () => `${location.origin}${location.pathname}`;
// In-app address of an item, for people who already have access to it
function shareUrl(x) { return `${appUrl()}#/i/${x.id}`; }
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) {} t.remove(); toast(ok ? msg : 'Couldn’t copy. Select the text and copy it.'); }
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Sharing is links only: one public view link per file, folder or album. The dialog is the same for all three.
function shareDialog(id) {
  const x = typeof id === 'object' ? id : it(id); if (!x) return;
  const own = x.type === 'album' ? ownAlbum(x) : mine(x);
  if (!own) return toast('Only the owner can share this');
  const pub = { draft: { dl: false, copy: false, print: false, days: 0 }, creating: false, confirm: false };
  openDialog({ title: `Share “${x.name}”`, cls: 'share', body: '<div id="sh-body"></div>', foot: '',
    onMount: (d, close) => {
      const host = d.querySelector('#sh-body'), foot = d.querySelector('.dlg-f');
      const draw = () => {
        if (!host.isConnected) return;
        host.innerHTML = pubBlock(x, pub); foot.innerHTML = pubFoot(x, pub);
        host.style.minHeight = Math.max(parseInt(host.style.minHeight || '0', 10), host.offsetHeight) + 'px'; // the dialog never changes size between its states
      };
      d.addEventListener('click', (ev) => { const t = ev.target.closest('button[data-pl]'); if (!t) return; if (t.dataset.pl === 'close') close(); else pubAction(x, pub, t, draw); });
      draw();
      loadPub().then(() => draw());
    } });
}

// ---------- Public links (no account needed) ----------
// A file, folder or album can have one public (view) link: anyone with it can open it and, unless the owner blocks
// it, download. Downloads, copying and printing can each be blocked per link, chosen when the link is made and
// changeable any time.
// Links are <link domain>/s/<code>; the code is all the server stores, so the domain (data.js SHELF_LINK_DOMAIN) can
// change without breaking links. Everything is checked by the server: public_link_* RPCs for the owner, and the Edge
// Function `share` for people opening a link. The list is loaded with the rest of the app, so badges and the
// Settings list are ready straight away; changes made here show at once and are confirmed by the server after.
const PUB = { list: null, loading: null, gen: 0 };
// gen counts changes made here; a list read that started before one of them is stale and read again.
function loadPub() {
  if (!PUB.loading) {
    const g = PUB.gen;
    PUB.loading = q(sb.rpc('shelf_public_link_list')).then((r) => {
      if (g !== PUB.gen) return 'again';
      const strip = (k, v) => (k === '_days' ? undefined : v), before = JSON.stringify(PUB.list, strip), keep = new Map((PUB.list || []).map((l) => [l.id, l._days]));
      PUB.list = (r || []).map((l) => (keep.get(l.id) != null ? { ...l, _days: keep.get(l.id) } : l)); return before !== JSON.stringify(PUB.list, strip);
    }, (e) => { console.warn('public links', e); PUB.list = PUB.list || []; return false; }).finally(() => { PUB.loading = null; });
    PUB.loading = PUB.loading.then((v) => v === 'again' ? loadPub() : v);
  }
  return PUB.loading;
}
// Everything a public link shows gets its small server picture first in the thumbnail backfill, so link pages open sharp
function shareFiles(x) {
  if (!x) return [];
  if (x.type === 'album') return x.photos.map(it).filter((f) => f && live(f) && !isCompanion(f));
  if (x.type === 'folder') { const out = []; const walk = (id) => kids(id).forEach((c) => { if (c.trashed) return; if (c.type === 'folder') walk(c.id); else out.push(c); }); walk(x.id); return out; }
  return [x];
}
function ensureLinkThumbs() {
  const ids = []; (PUB.list || []).forEach((l) => shareFiles(l.item_type === 'album' ? albumOf(l.item_id) : it(l.item_id)).forEach((f) => { if (f.type === 'file' && mine(f) && (f.kind === 'image' || f.kind === 'video')) ids.push(f.id); }));
  if (ids.length && typeof ensureThumbs === 'function') ensureThumbs(ids.slice(0, 400));
}
const pubOf = (x) => (PUB.list || []).find((l) => l.item_id === x.id && l.kind === 'view') || null;
const linkBase = () => String(window.SHELF_LINK_DOMAIN || appUrl().replace(/index\.html$/, '')).replace(/\/+$/, '');
const pubUrl = (l) => `${linkBase()}/s/${l.token}`;
const pubType = (x) => x.type === 'album' ? 'album' : x.type === 'folder' ? 'folder' : 'file';
const sharedOut = (x) => !!pubOf(x);
// Badge on tiles and rows: a link icon while a public link is on.
function shareBadge(x, text) {
  if (!sharedOut(x)) return '';
  return text ? `<span class="share-tag">${ic('link', 'sm')}Link on</span>` : `<span class="share-badge" title="Public link on" aria-label="Public link on">${ic('link', 'share-ic')}</span>`;
}
const dayVal = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todayVal = () => dayVal(new Date(Date.now() + 864e5).toISOString());
// A date picked in the owner's time zone: the link works through the end of that day.
const dayEnd = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString(); };
const fmtDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function pubSummary(l) {
  const lims = [!l.allow_download ? 'View only' : 'View and download', !l.allow_copy && 'Copy discouraged', !l.allow_print && 'Print button hidden'].filter(Boolean);
  return lims.join(' · ') + (l.expires_at ? ` · Expires ${fmtDay(l.expires_at)}` : '');
}
const shareHint = (x) => pubOf(x) ? 'Link on' : '';
const EXP = [[0, 'Never'], [1, '1 day'], [7, '7 days'], [30, '30 days']];
const expIn = (n) => dayEnd(dayVal(new Date(Date.now() + n * 864e5).toISOString()));
function pubBlock(x, pub) {
  const what = x.type === 'album' ? 'this album and every photo in it' : x.type === 'folder' ? 'this folder and everything in it' : 'this file';
  const l = pubOf(x);
  if (!PUB.list) return `<div class="sh-load"><span class="spin sm" role="progressbar" aria-label="Loading"></span></div>`;
  if (pub.confirm && l) return `<div class="sh-confirm"><b>Turn off this link?</b><p>Anyone with the link loses access right away, even if they have it open. A new link would have a new address.</p></div>`;
  const sw = (k, on, label, note) => `<div class="pl-opt"><span class="pl-t"><b>${label}</b><small>${note}</small></span><button class="tog ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${label}" data-pl="${k}"></button></div>`;
  const v = l ? { dl: !l.allow_download, copy: !l.allow_copy, print: !l.allow_print, days: l._days != null ? l._days : l.expires_at ? -1 : 0 } : pub.draft;
  const pre = l ? 'lim-' : 'd-';
  const chips = EXP.map(([n, lbl]) => `<button class="${v.days === n ? 'on' : ''}" data-pl="${pre}days-${n}" aria-pressed="${v.days === n}">${lbl}</button>`).join('')
    + (v.days === -1 && l ? `<button class="on" disabled>Until ${fmtDay(l.expires_at)}</button>` : '');
  const status = l ? `<div class="sh-status on"><i></i><b>Link is on</b><span>Created ${fmtDay(l.created_at)} · ${l.expires_at ? 'Expires ' + fmtDay(l.expires_at) : 'Never expires'}</span></div>` : '<div class="sh-status"><i></i><b>Link is off</b><span>Nothing is shared yet</span></div>';
  // What people can do is one choice, shown once: the sentence above it always says the same as the selected option
  const access = `<div class="pl-opt"><span class="pl-t"><b>People with the link can</b><small>${v.dl ? 'No Download button, and the server refuses download requests for this link.' : 'Open it and save their own copy.'}</small></span><div class="seg chips" role="radiogroup" aria-label="People with the link can">${[[false, 'View and download'], [true, 'View only']].map(([on, lbl]) => `<button role="radio" class="${v.dl === on ? 'on' : ''}" aria-checked="${v.dl === on}" ${v.dl === on ? '' : `data-pl="${pre}dl"`}>${lbl}</button>`).join('')}</div></div>`;
  return `<p class="sh-lede">${v.dl ? `Anyone with the link can view ${what}, but not download it.` : `Anyone with the link can view and download ${what}.`} No account needed.</p>
    ${status}
    <div class="sh-link ${l ? '' : 'off'}"><span class="url" ${l ? `title="${esc(pubUrl(l))}"` : ''}>${l ? esc(pubUrl(l).replace(/^https?:\/\//, '')) : 'Your link will appear here'}</span>${l ? `<button class="btn primary sm" data-pl="copy-view">${ic('copy')}Copy link</button>` : ''}</div>
    ${l && l.item_trashed ? '<p class="pl-warn">It’s in Trash, so the link shows “not available” until you restore it.</p>' : ''}
    <div class="sh-group">Limits<span>${l ? 'Saved as you change them' : 'Applied when you create the link'}</span></div>
    <div class="pl-opts">${access}${sw(pre + 'copy', v.copy, 'Discourage copying', 'Turns off text selection on the page. It can’t stop screenshots or someone saving what they can see.')}${sw(pre + 'print', v.print, 'Hide the Print button', 'Removes Print from the page. A browser’s own print or a screenshot still works.')}
      <p class="pl-honest">Anyone with the link can still take screenshots or photos of what they see. Turn the link off to stop access completely.</p>
      <div class="pl-opt"><span class="pl-t"><b>Link expires</b><small>${l ? 'The link stops working after this.' : 'Optional. You can change it later.'}</small></span><div class="seg chips" role="group" aria-label="Link expires">${chips}</div></div></div>`;
}
function pubFoot(x, pub) {
  const l = pubOf(x);
  if (!PUB.list) return '<button class="btn" data-pl="close">Close</button>';
  if (pub.confirm && l) return '<button class="btn ghost" data-pl="keep">Keep link</button><button class="btn danger solid" data-pl="revoke-yes">Turn off link</button>';
  if (l) return '<button class="btn ghost danger" data-pl="revoke-view">Turn off link</button><span class="grow"></span><button class="btn" data-pl="close">Done</button>';
  return `<button class="btn ghost" data-pl="close">Cancel</button><button class="btn primary" data-pl="create-view" ${pub.creating ? 'disabled' : ''}>${pub.creating ? 'Creating…' : 'Create link'}</button>`;
}
// After a change: show it now, then let the server's list confirm it (badges, Settings) in the background.
function pubSettle(redraw) { redraw(); render(); if (SET) drawSettings(); loadPub().then((changed) => { if (changed) { redraw(); render(); if (SET) drawSettings(); } }); }
async function pubAction(x, pub, t, redraw) {
  const k = t.dataset.pl, l = pubOf(x);
  const LIM = { dl: 'allow_download', copy: 'allow_copy', print: 'allow_print' };
  if (k === 'keep') { pub.confirm = false; return redraw(); }
  if (k === 'revoke-view' && l) { pub.confirm = true; return redraw(); }
  if (k === 'revoke-yes' && l) {
    pub.confirm = false;
    PUB.gen++; const i = (PUB.list || []).indexOf(l); if (i > -1) PUB.list.splice(i, 1);
    redraw(); render(); if (SET) drawSettings();
    try { await q(sb.rpc('shelf_public_link_revoke', { p_id: l.id })); toast('Link turned off'); }
    catch (e) { fail(e, 'Couldn’t turn off the link'); }
    return pubSettle(redraw);
  }
  if (k.startsWith('d-')) {
    const f = k.slice(2);
    if (f.startsWith('days-')) pub.draft.days = +f.slice(5); else pub.draft[f] = !pub.draft[f];
    return redraw();
  }
  if (k === 'create-view') {
    if (pub.creating || l) return;
    pub.creating = true; redraw();
    try {
      const d = pub.draft, exp = d.days ? expIn(d.days) : null;
      const r = await q(sb.rpc('shelf_public_link_create', { p_type: pubType(x), p_id: x.id, p_kind: 'view', p_expires_at: exp }));
      const lim = { allow_download: !d.dl, allow_copy: !d.copy, allow_print: !d.print };
      if (d.dl || d.copy || d.print) await q(sb.rpc('shelf_public_link_update', { p_id: r.id, p_patch: lim }));
      PUB.gen++; (PUB.list = PUB.list || []).unshift({ id: r.id, kind: 'view', item_type: pubType(x), item_id: x.id, item_name: x.name, item_kind: x.mime || '', item_trashed: false, token: r.token, ...lim, expires_at: exp, _days: d.days, created_at: new Date().toISOString() });
      copy(pubUrl({ token: r.token }), 'Link created and copied');
    } catch (e) { fail(e, 'Couldn’t create the link'); }
    pub.creating = false; return pubSettle(redraw);
  }
  if (k === 'copy-view' && l) return copy(pubUrl(l), 'Link copied');
  if (!l || !k.startsWith('lim-')) return;
  const f = k.slice(4);
  let patch, days = null;
  if (LIM[f]) patch = { [LIM[f]]: !l[LIM[f]] };
  else if (f.startsWith('days-')) { days = +f.slice(5); patch = { expires_at: days ? expIn(days) : null }; }
  else return;
  const old = { ...l }; PUB.gen++; Object.assign(l, patch); if (days != null) l._days = days; redraw(); // show it now
  try {
    await q(sb.rpc('shelf_public_link_update', { p_id: l.id, p_patch: patch }));
    if (LIM[f]) toast({ dl: l[LIM[f]] ? 'Downloads allowed for this link' : 'This link is view only now', copy: l[LIM[f]] ? 'Copying allowed on this link' : 'Copying discouraged on this link', print: l[LIM[f]] ? 'Print button shown on this link' : 'Print button hidden on this link' }[f]);
    else toast(l.expires_at ? `Link works through ${fmtDay(l.expires_at)}` : 'The link no longer expires');
  } catch (e) { Object.assign(l, old); fail(e, 'Couldn’t change the link'); }
  pubSettle(redraw);
}
function pubRevoke(l, after) {
  confirmDialog({ title: 'Turn off this link?', text: `Anyone with the link to “${l.item_name}” loses access right away, even if they have it open. A new link would have a new address.`, ok: 'Turn off link',
    run: async () => {
      PUB.gen++; const i = (PUB.list || []).indexOf(l); if (i > -1) PUB.list.splice(i, 1);
      if (after) after(); render(); if (SET) drawSettings();
      try { await q(sb.rpc('shelf_public_link_revoke', { p_id: l.id })); toast('Link turned off'); }
      catch (e) { fail(e, 'Couldn’t turn off the link'); }
      pubSettle(after || (() => {}));
    } });
}

// ---------- Uploads ----------
function kindOf(name, type = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'avif', 'bmp', 'svg'].includes(ext)) return 'image';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg'].includes(ext)) return 'audio';
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm', 'mkv', 'avi'].includes(ext)) return 'video';
  if (['heif', 'heic', 'tif', 'tiff', 'jfif'].includes(ext)) return 'image';
  if (['m4v', '3gp', 'hevc', 'mts', 'm2ts', 'wmv'].includes(ext)) return 'video';
  if (['xls', 'xlsx', 'xlsm', 'xltx', 'csv', 'tsv', 'numbers', 'ods'].includes(ext)) return 'sheet';
  if (['doc', 'docx', 'docm', 'dotx', 'pages', 'odt', 'rtf'].includes(ext)) return 'doc';
  if (['ppt', 'pptx', 'pptm', 'ppsx', 'potx', 'key', 'odp'].includes(ext)) return 'slides';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip';
  if (type.startsWith('text/') || ['txt', 'md', 'json', 'js', 'css', 'html', 'py', 'xml', 'yml', 'yaml', 'm3u', 'log'].includes(ext)) return 'text';
  return 'file';
}
// Folder uploads: make (or reuse) the folders on the server, one level at a time
async function ensurePath(parent, dirs, made) {
  let cur = parent; let key = parent;
  for (const name of dirs) {
    key += '/' + name;
    if (made.has(key)) { cur = made.get(key); continue; }
    let f = kids(cur).find((x) => x.type === 'folder' && x.name === name && live(x));
    if (!f) f = await createFolder(name, cur);
    made.set(key, f.id); cur = f.id;
  }
  return cur;
}
const isMedia = (f) => /^(image|video)\//.test(f.type) || ['image', 'video'].includes(kindOf(f.name, f.type));
async function startUploads(entries, target = uploadTarget(), lib = 'drive', album = null) {
  if (lib === 'photos') {
    const n = entries.length; entries = entries.filter((e) => isMedia(e.file)).map((e) => ({ ...e, path: [] }));
    if (!entries.length) return toast('Photos takes photos and videos. Upload other files in Drive.');
    if (entries.length < n) toast(`Skipped ${n - entries.length} ${n - entries.length === 1 ? 'file that isn’t' : 'files that aren’t'} a photo or video`);
  }
  if (album && !(albumOf(album) && canEditAlbum(albumOf(album)))) album = null;
  if (!entries.length) return;
  const total = entries.reduce((a, e) => a + e.file.size, 0);
  if (it(target) && !mine(it(target))) { /* uploads into someone else's folder count toward their storage */ }
  else if (used() + total > QUOTA) return toast(`Not enough storage: these files need ${fmtSize(total)} and ${fmtSize(Math.max(0, QUOTA - used()))} is free`);
  const made = new Map(); const ups = [];
  entries.forEach(({ file, path }) => { const u = { id: uid('up'), file, name: file.name, size: file.size, path, tgt: target, lib, album, dest: null, loaded: 0, state: 'queued' }; UI.uploads.push(u); ups.push(u); });
  UI.upMin = false; UI.upTarget = target; UI.upLib = lib; UI.upAlbum = album;
  drawUploads();
  toast(`Uploading ${entries.length} ${entries.length === 1 ? 'file' : 'files'} to ${upWhere(lib, target, album)}`);
  try { for (const u of ups) u.dest = u.path.length ? await ensurePath(target, u.path, made) : target; }
  catch (e) { ups.forEach((u) => { if (!u.dest) { u.state = 'error'; u.err = errMsg(e); } }); }
  if (made.size) render();
  pump();
}
// Up to three at a time, with real progress from the browser
function pump() {
  const busy = UI.uploads.filter((u) => u.state === 'up').length;
  UI.uploads.filter((u) => u.state === 'queued' && u.dest).slice(0, Math.max(0, 3 - busy)).forEach(uploadOne);
  drawUploads();
}
function readImageSize(file) {
  return new Promise((res) => { const url = URL.createObjectURL(file); const img = new Image(); img.onload = () => { res([img.naturalWidth, img.naturalHeight]); URL.revokeObjectURL(url); }; img.onerror = () => { res([null, null]); URL.revokeObjectURL(url); }; img.src = url; });
}
async function uploadOne(u) {
  u.state = 'up'; drawUploads();
  let row = null;
  try {
    const mime = u.file.type || ({ mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/x-m4v', heic: 'image/heic', heif: 'image/heif', webm: 'video/webm' })[(u.name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
    row = await q(sb.from('shelf_files').insert({ id: crypto.randomUUID(), folder_id: u.lib === 'photos' ? null : dbParent(u.dest), library: u.lib === 'photos' ? 'photos' : 'drive', name: u.name.slice(0, 255), size: u.size, mime }).select().single());
    if (u.state === 'canceled') throw new Error('Canceled');
    const headers = await authHeaders();
    await new Promise((res, rej) => {
      const xhr = new XMLHttpRequest(); u.xhr = xhr;
      xhr.open('POST', `${SB_URL}/storage/v1/object/${BUCKET}/${row.storage_path}`);
      xhr.setRequestHeader('Authorization', headers.Authorization); xhr.setRequestHeader('apikey', headers.apikey);
      xhr.setRequestHeader('x-upsert', 'false'); xhr.setRequestHeader('cache-control', 'max-age=3600'); xhr.setRequestHeader('content-type', mime);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) { u.loaded = e.loaded; drawUploads(true); } };
      xhr.onload = () => { if (xhr.status >= 200 && xhr.status < 300) return res(); let m = ''; try { const j = JSON.parse(xhr.responseText); m = j.message || j.error; } catch (er) {} rej(new Error(xhr.status === 413 || /maximum allowed size|too large/i.test(m) ? 'This file is larger than the upload limit' : m || `Upload failed (${xhr.status})`)); };
      xhr.onerror = () => rej(new Error('Upload failed. Check your connection.'));
      xhr.onabort = () => rej(new Error('Canceled'));
      xhr.send(u.file);
    });
    const kind = kindOf(u.name, mime);
    const fields = { ready: true };
    if (kind === 'image') { const [w, h] = await readImageSize(u.file); if (w) { fields.width = w; fields.height = h; } }
    const done = await q(sb.from('shelf_files').update(fields).eq('id', row.id).select().single());
    const x = fromFile(done); x.parent = x.lib === 'photos' ? null : u.dest; S.items[x.id] = x; u.itemId = x.id;
    if (kind === 'image') { if (isHeicName(x)) heicFromUpload(x, u.file); else thumbFromFile(x, u.file); }
    else if (docThumbable(x)) thumbFromFile(x, u.file); // a document's first page, from the file on this device
    // Videos: the still and length are read from the file on this device and saved with it, so every browser shows them
    if (kind === 'video') posterFromFile(u.file).then((t) => { noteDur(x.id, t.dur); if (isCompanion(x)) return; cachePut(thumbKey(x), t.blob); setThumb(x, t.blob); storeThumb(x, t, t.dur); }, () => readDur(u.file).then((d) => noteDur(x.id, d), () => {}));
    if (window.ShelfSmart) ShelfSmart.enqueue(x, u.file);
    // Uploaded from inside an album: it lands in Photos and in that album, in one step
    if (u.album && x.lib === 'photos') {
      const a = S.albums.find((y) => y.id === u.album);
      if (a) { try { await q(sb.from('shelf_album_photos').insert({ album_id: a.id, file_id: x.id })); if (!a.photos.includes(x.id)) a.photos.push(x.id); } catch (e) { toast(`“${u.name}” is in Photos, but couldn’t be added to “${a.name}”`); } }
    }
    u.state = 'done'; u.loaded = u.size;
    renderSide(); renderContent();
    // A made-up name (a UUID from an export or another app): read the photo's own date, then offer a real name
    if (isGenName(x.name) && mine(x)) {
      clearTimeout(genT); GEN_UP.push(x.id);
      genT = setTimeout(async () => {
        const ids = GEN_UP.splice(0).filter((id) => it(id) && live(it(id)) && isGenName(it(id).name)); if (!ids.length) return;
        if (window.ShelfMeta) for (const id of ids) { const y = it(id); if (PMETA.has(id) || (y.kind !== 'image' && y.kind !== 'video')) continue; try { PMETA.set(id, { ...(await ShelfMeta.read(await signedUrl(y), { name: y.name, mime: y.mime })), v: 1 }); metaSaveServer(id); } catch (e) {} }
        metaChanged();
        const first = it(ids[0]);
        toast(ids.length === 1 ? `“${first.name}” has a generated name` : `${ids.length} uploads have generated names`, () => renameGen(ids), ids.length === 1 ? 'Rename' : 'Rename them');
      }, 1500);
    }
  } catch (e) {
    if (u.state !== 'canceled') { u.state = 'error'; u.err = errMsg(e); }
    if (row) { try { await q(sb.storage.from(BUCKET).remove([row.storage_path])); } catch (er) {} try { await q(sb.from('shelf_files').delete().eq('id', row.id)); } catch (er) {} }
  }
  u.xhr = null;
  if (!UI.uploads.some((y) => y.state === 'up' || y.state === 'queued')) refreshUsage();
  pump();
}
const upWhere = (lib, target, album) => { const a = album && S.albums.find((x) => x.id === album); return a ? `“${a.name}”` : lib === 'photos' ? 'Photos' : folderLabel(target); };
function cancelUpload(u) { if (u.state === 'done' || u.state === 'error') return; u.state = 'canceled'; if (u.xhr) u.xhr.abort(); }
function drawUploads(progressOnly) {
  const box = $('#uploads');
  if (!UI.uploads.length) { box.hidden = true; return; }
  const total = UI.uploads.length, done = UI.uploads.filter((u) => u.state === 'done').length, bad = UI.uploads.filter((u) => u.state === 'error').length;
  const busy = UI.uploads.some((u) => u.state === 'up' || u.state === 'queued');
  const sig = UI.uploads.map((u) => u.id + u.state).join('|') + UI.upMin;
  if (progressOnly && box.dataset.sig === sig && !box.hidden) {
    UI.uploads.forEach((u) => { const row = box.querySelector(`[data-up="${u.id}"]`); if (!row) return; row.querySelector('.bar i').style.width = (u.loaded / (u.size || 1) * 100).toFixed(1) + '%'; if (u.state === 'up') row.querySelector('.t span').textContent = `${fmtSize(u.loaded)} of ${fmtSize(u.size)}`; });
    return;
  }
  box.dataset.sig = sig;
  box.hidden = false; box.dataset.n = total; box.classList.toggle('min', UI.upMin);
  const status = (u) => u.state === 'done' ? `${fmtSize(u.size)} · Done` : u.state === 'queued' ? `${fmtSize(u.size)} · Waiting` : u.state === 'error' ? esc(u.err || 'Failed') : u.state === 'canceled' ? 'Canceled' : `${fmtSize(u.loaded)} of ${fmtSize(u.size)}`;
  box.innerHTML = `<div class="up-h"><b>${busy ? `Uploading ${Math.min(total, done + bad + 1)} of ${total}` : bad ? `${done} of ${total} uploaded · ${bad} failed` : `${total} ${total === 1 ? 'upload' : 'uploads'} complete`}</b>
      <button class="icon-btn sm" data-up-act="min" aria-label="${UI.upMin ? 'Expand' : 'Collapse'} uploads">${ic(UI.upMin ? 'chevU' : 'chevD')}</button>
      <button class="icon-btn sm" data-up-act="close" aria-label="${busy ? 'Cancel uploads' : 'Close'}">${ic('x')}</button></div>
    <div class="up-sub">To ${esc(upWhere(UI.upLib, UI.upTarget, UI.upAlbum))}${UI.upAlbum ? ' in Photos' : ''}</div>
    <div class="up-list">${UI.uploads.map((u) => `<div class="up-row ${u.state === 'done' ? 'done' : ''}" data-up="${u.id}" ${u.state === 'done' ? 'role="button" tabindex="0" title="Show file"' : ''}>${ic(kindOf(u.name, u.file.type), 'sm')}
      <div class="t"><b>${esc(u.name)}</b><span${u.state === 'error' ? ' style="color:var(--danger)"' : ''}>${status(u)}</span><div class="bar"><i style="width:${(u.loaded / (u.size || 1) * 100).toFixed(1)}%"></i></div></div>
      ${u.state === 'done' ? `<span class="ok">${ic('check2')}</span>` : u.state === 'up' || u.state === 'queued' ? `<button class="icon-btn sm" data-up-act="cancel" data-id="${u.id}" aria-label="Cancel ${esc(u.name)}">${ic('x')}</button>` : ''}</div>`).join('')}</div>`;
}
$('#uploads').addEventListener('click', (e) => {
  const b = e.target.closest('[data-up-act]');
  if (b) {
    const a = b.dataset.upAct;
    if (a === 'min') { UI.upMin = !UI.upMin; drawUploads(); }
    else if (a === 'close') { const open = UI.uploads.filter((u) => u.state === 'up' || u.state === 'queued'); open.forEach(cancelUpload); UI.uploads = []; drawUploads(); if (open.length) toast(`Canceled ${open.length} ${open.length === 1 ? 'upload' : 'uploads'}`); }
    else if (a === 'cancel') { const u = UI.uploads.find((x) => x.id === b.dataset.id); cancelUpload(u); UI.uploads = UI.uploads.filter((x) => x !== u); drawUploads(); toast(`Canceled “${u.name}”`); }
    return;
  }
  const row = e.target.closest('.up-row.done');
  if (row) { const u = UI.uploads.find((x) => x.id === row.dataset.up); const x = u && it(u.itemId); if (!x || !live(x)) return toast(u && u.lib === 'photos' ? 'That photo is no longer in Photos' : 'That file is no longer in Drive');
    if (x.lib === 'photos') { const hash = u.album && S.albums.some((a) => a.id === u.album) ? '#/photos/album/' + u.album : '#/photos'; go(hash); setTimeout(() => { const list = photoList(UI.route); const i = list.findIndex((y) => y.id === x.id); openViewer(list.map((y) => y.id), Math.max(0, i), { album: UI.route.tab === 'album' ? UI.route.album : null }); }, 40); return; }
    go(x.parent && x.parent !== 'root' ? '#/drive/' + x.parent : '#/drive'); setTimeout(() => openFile(x.id), 40); }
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
$('#pick-photos').addEventListener('change', (e) => { const al = UI.pickAlbum; UI.pickAlbum = null; startUploads([...e.target.files].map((file) => ({ file, path: [] })), 'root', 'photos', al); e.target.value = ''; });
// Upload photos: inside an album they go straight into that album (and Photos)
function pickPhotos(album = null) { UI.pickAlbum = album; $('#pick-photos').click(); }
const curAlbum = () => !searching() && UI.route.view === 'photos' && UI.route.tab === 'album' ? UI.route.album : null;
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
    if (UI.route.view === 'photos' && !searching()) return startUploads(await entriesFromDrop(e.dataTransfer), 'root', 'photos', curAlbum());
    const target = ok ? t.dataset.drop : uploadTarget();
    startUploads(await entriesFromDrop(e.dataTransfer), target);
  }
});

// ---------- Settings ----------
// Edits are staged in DRAFT and only kept when Save Changes is pressed. Theme, thumbnail size and reduce motion
// preview right away; Discard (or closing without saving) puts the saved settings back.
// One scrolling page with a rail, as in Daylight: the rail jumps to a section and follows the scroll.
const SECTIONS = [['profile', 'Profile', 'user'], ['appearance', 'Appearance', 'sun'], ['general', 'General', 'gear'], ['storage', 'Storage', 'disk'], ['sharing', 'Sharing', 'shared'], ['connections', 'Connections (MCP)', 'plug'], ['security', 'Security', 'lock'], ['about', 'About & data', 'info']];
const SEC_DRAW = () => ({ profile: setProfile, appearance: setAppearance, general: setGeneral, storage: setStorage, sharing: setSharing, connections: setConnections, security: setSecurity, about: setAbout });
// The address assistants connect to. Settings and the connect popup show it as text, with a Copy button.
const MCP_URL = SB_URL + '/functions/v1/shelf-mcp'; // Daylight's MCP is /functions/v1/mcp on the same project
// Always one line: when space runs out the middle gives way ("https://…/shelf-mcp"), never the end that names the server.
// Selecting it and pressing Copy still copies the whole address.
const urlLine = (u) => { const i = u.lastIndexOf('/'); return `<code class="url-line" data-url="${esc(u)}" title="${esc(u)}"><span>${esc(u.slice(0, i))}</span><span>${esc(u.slice(i))}</span></code>`; };
document.addEventListener('copy', (e) => { const s = getSelection(), n = s && s.rangeCount && s.anchorNode, u = n && (n.nodeType === 1 ? n : n.parentElement).closest('.url-line'); if (u && u.contains(s.focusNode)) { e.preventDefault(); e.clipboardData.setData('text/plain', u.dataset.url); } });
let SET = null, DRAFT = null;
const cfgCopy = (c) => JSON.parse(JSON.stringify(c));
const isDirty = () => !!DRAFT && (JSON.stringify(DRAFT.cfg) !== JSON.stringify(CFG) || DRAFT.name.trim() !== S.me.name);
function openSettings(sec = 'profile') {
  closeMenu();
  if (!SECTIONS.some((x) => x[0] === sec)) sec = 'profile';
  if (SET) { noteSettingsHash(null); goSection(sec); return; }
  DRAFT = { cfg: cfgCopy(CFG), name: S.me.name };
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="scrim"></div><div class="settings" role="dialog" aria-modal="true" aria-label="Settings"><nav class="settings-rail"></nav><div class="settings-pane"></div><button class="icon-btn settings-close" aria-label="Close settings">${ic('x')}</button></div>`;
  wrap.style.cssText = `position:relative;z-index:${100 + layers.length}`;
  $('#layer').appendChild(wrap);
  const shut = () => { dropLayer(wrap); const i = layers.findIndex((l) => l.settings); if (i > -1) layers.splice(i, 1); SET = null; DRAFT = null; applyCfg(); noteSettingsHash(null); setTitle(); };
  // As in Daylight: with unsaved changes, closing points at the Save pill (one pulse) instead of opening another popup
  const close = () => {
    const f = document.activeElement; if (f && f.tagName === 'INPUT' && wrap.contains(f)) f.blur();
    if (!isDirty()) return shut();
    const b = wrap.querySelector('.set-bar'); if (b) { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); }
  };
  layers.push({ close, el: wrap, settings: true });
  wrap.querySelector('.scrim').onclick = close; wrap.querySelector('.settings-close').onclick = close;
  SET = { wrap, sec, close, goal: null };
  noteSettingsHash(null); // a ?settings= link opens the dialog, then the address goes back to the page under it
  wrap.querySelector('.settings-rail').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (b) goSection(b.dataset.sec, true); };
  const pane = wrap.querySelector('.settings-pane');
  pane.addEventListener('click', settingsClick);
  pane.addEventListener('input', settingsInput);
  pane.addEventListener('change', (e) => { if (e.target.hasAttribute('data-accent-custom')) drawSettings(); });
  let tick = 0;
  pane.addEventListener('scroll', () => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; spySection(); }); }, { passive: true });
  // Scrolling by hand hands the rail back to the scroll position
  ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach((ev) => pane.addEventListener(ev, () => { if (SET) SET.goal = null; }, { passive: true }));
  const size = new ResizeObserver(() => { if (!SET) return size.disconnect(); sizePane(); if (SET.goal) landSection(false); }); size.observe(pane);
  drawSettings();
  goSection(sec);
}
// Where a section starts in the scrolling page: its heading, SEC_GAP below the top edge
const SEC_GAP = 28;
const secOf = (pane, sec) => pane.querySelector(`.set-sec[data-sec="${sec}"]`);
function offsetIn(pane, el) { let y = 0; while (el && el !== pane) { y += el.offsetTop; el = el.offsetParent; } return y; }
const secTop = (pane, el) => Math.max(0, offsetIn(pane, el.querySelector('h2') || el) - SEC_GAP);
// The last section is at least as tall as the window, so it can reach the top like every other one
function sizePane() { const p = SET.wrap.querySelector('.settings-pane'); p.style.setProperty('--pane-h', p.clientHeight + 'px'); }
// The rail follows the section being read. After a click it stays on the section that was asked for until you scroll.
function spySection() {
  if (!SET || SET.goal) return;
  const pane = SET.wrap.querySelector('.settings-pane'); let cur = SECTIONS[0][0];
  $$('.set-sec', pane).forEach((el) => { if (secTop(pane, el) <= pane.scrollTop + 72) cur = el.dataset.sec; });
  railSel(cur);
}
function railSel(sec) {
  if (!SET) return; SET.sec = sec;
  $$('.settings-rail [data-sec]', SET.wrap).forEach((b) => { const on = b.dataset.sec === sec; b.classList.toggle('sel', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
}
function goSection(sec, smooth) {
  if (!SET || !secOf(SET.wrap, sec)) return;
  railSel(sec); SET.goal = sec; landSection(smooth);
  clearTimeout(SET.land); SET.land = setTimeout(() => { if (SET && SET.goal) landSection(false); }, 1000);
}
function landSection(smooth) {
  const pane = SET.wrap.querySelector('.settings-pane'), el = secOf(pane, SET.goal);
  if (el) pane.scrollTo({ top: secTop(pane, el), behavior: smooth && !calmMotion() ? 'smooth' : 'auto' });
}
// Search settings, as in Letter: the rail narrows to the sections that mention the words, the page goes to the first
// match, and the matching rows are marked.
function findSettings(jump) {
  if (!SET) return; const { wrap } = SET, pane = wrap.querySelector('.settings-pane'), v = wrap.querySelector('.sr-find').value.trim().toLowerCase();
  const hits = SECTIONS.filter(([k, l]) => !v || l.toLowerCase().includes(v) || secOf(pane, k).textContent.toLowerCase().includes(v));
  wrap.querySelector('.sr-list').innerHTML = hits.map(([k, l, i]) => `<button class="nav" data-sec="${k}" title="${l}">${ic(i)}<span class="lbl">${l}</span></button>`).join('') || '<p class="sr-none">Nothing matches.</p>';
  $$('.set-row', pane).forEach((x) => x.classList.toggle('found', v.length > 1 && x.textContent.toLowerCase().includes(v)));
  if (!jump || !v || !hits.length) return railSel(SET.sec);
  // A section named like the search wins over one that only mentions it
  goSection((hits.find(([, l]) => l.toLowerCase().includes(v)) || hits[0])[0]);
  const row = secOf(pane, SET.goal).querySelector('.set-row.found');
  if (row && offsetIn(pane, row) + row.offsetHeight > pane.scrollTop + pane.clientHeight - 24) { SET.goal = null; row.scrollIntoView({ block: 'center' }); }
}
const tog = (key, on, extra = '') => `<button class="tog ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-tog="${key}" ${extra}></button>`;
const seg = (key, val, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button class="${val === v ? 'on' : ''}" data-seg="${key}" data-v="${v}" role="radio" aria-checked="${val === v}">${l}</button>`).join('')}</div>`;
// One save pattern in every section (Daylight's): a floating Save pill appears only once something changed.
// Actions that act right away (sign out, disconnect, links, photo upload) say so with a toast and never use it.
function saveBar() {
  const d = isDirty(), noName = !!DRAFT && !DRAFT.name.trim(), saved = !!SET && SET.saved > Date.now();
  if (saved && !d) return `<div class="set-bar pill in saved" role="status" aria-live="polite"><span class="sb-note">Changes saved</span><button class="btn sm primary" disabled>${ic('tick')}Saved</button></div>`;
  const note = noName ? 'Enter your name to save' : 'You have unsaved changes';
  return `<div class="set-bar pill${d ? ' dirty in' : ''}${noName ? ' bad' : ''}" ${d ? '' : 'hidden'} role="region" aria-label="Unsaved changes"><span class="sb-note">${note}</span><button class="btn sm ghost" data-s="discard">Discard</button><button class="btn sm primary" data-s="save" ${noName ? 'disabled' : ''}>Save changes</button></div>`;
}
function syncBar() { if (!SET) return; const b = SET.wrap.querySelector('.set-bar'); if (b) b.outerHTML = saveBar(); }
function drawSettings() {
  const { wrap } = SET, rail = wrap.querySelector('.settings-rail');
  if (!rail.firstChild) {
    rail.innerHTML = '<div class="sr-title">Settings</div><input class="sr-find" type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false"><div class="sr-list"></div>';
    const f = rail.querySelector('.sr-find'); f.oninput = () => findSettings(true);
    f.onkeydown = (e) => { if (e.key === 'Escape' && f.value) { e.stopPropagation(); f.value = ''; findSettings(); } };
  }
  const pane = wrap.querySelector('.settings-pane'), D = SEC_DRAW();
  // Redraws keep the page where it is, measured from the section being read: rows that arrive above it (connections,
  // links) don't push it away, and a jump that is still on its way lands.
  const at = pane.scrollTop, was = secOf(pane, SET.sec), off = was ? at - was.offsetTop : 0;
  pane.innerHTML = `<div class="pane-inner">${SECTIONS.map(([k]) => `<section class="set-sec" data-sec="${k}" aria-label="${esc(SECTIONS.find((x) => x[0] === k)[1])}">${D[k]()}</section>`).join('')}</div>${saveBar()}`;
  sizePane();
  pane.scrollTop = SET.goal || !was ? at : secOf(pane, SET.sec).offsetTop + off;
  if (SET.goal) landSection(false); // a redraw stops a smooth jump part-way: finish it
  findSettings();
  if (!CONN.loaded && !CONN.loading) loadConnections();
}
async function saveSettings() {
  if (!DRAFT) return false;
  const name = DRAFT.name.trim().slice(0, 60);
  if (!name) { toast('Display name can’t be empty'); return false; }
  const btn = SET && SET.wrap.querySelector('[data-s="save"]'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
  if (name !== S.me.name) {
    try {
      await saveAccountProfile({ name }); // the account’s name, shared with Daylight
      await q(sb.from('shelf_profiles').update({ display_name: name }).eq('id', S.me.id));
    }
    catch (e) { fail(e, 'Couldn’t save settings'); if (SET) syncBar(); return false; }
    S.me.name = name; if (S.people[S.me.id]) S.people[S.me.id].name = name;
  }
  const layoutChanged = DRAFT.cfg.defaultLayout !== CFG.defaultLayout;
  const pageChanged = layoutChanged || DRAFT.cfg.showExtensions !== CFG.showExtensions; // theme, accent, size and motion are CSS only
  const lookChanged = DRAFT.cfg.theme !== CFG.theme || String(DRAFT.cfg.accent).toUpperCase() !== String(CFG.accent).toUpperCase();
  if (lookChanged) DRAFT.cfg.lookAt = Date.now();
  CFG = cfgCopy(DRAFT.cfg); applyCfg();
  if (lookChanged) writeLook(CFG.lookAt); // Daylight opens in this theme too
  if (layoutChanged) UI.layout = CFG.defaultLayout;
  SYNC.pending = true; SYNC.localAt = Date.now(); saveCfg();
  const synced = await pushSettings(); // saved to your account, so every device you sign in on gets it
  viewJson = JSON.stringify(viewSnap());
  DRAFT = { cfg: cfgCopy(CFG), name: S.me.name };
  renderSide(); if (pageChanged) renderContent();
  // Same feedback as Daylight: the pill says Saved for a moment, then slides away
  if (SET) { SET.saved = Date.now() + 900; drawSettings(); setTimeout(() => { if (SET && SET.saved && SET.saved <= Date.now()) { const b = SET.wrap.querySelector('.set-bar'); if (b) { b.classList.add('out'); setTimeout(syncBar, 180); } } }, 950); }
  if (!synced) toast('Saved on this device. Shelf will sync it to your account when it’s back online');
  return true;
}
function discardSettings() { DRAFT = { cfg: cfgCopy(CFG), name: S.me.name }; applyCfg(); drawSettings(); }
// Profile: the account's name and photo, shared with Daylight (account_profiles). Same layout as Daylight's Profile.
function setProfile() {
  const has = !!S.me.avatarUrl;
  return `<h2>Profile</h2><p class="lede">Your name and photo. Changing them here changes them in Daylight too.</p>
  <div class="set-group"><div class="id-grid">${meAv('s44', initials(DRAFT.name || S.me.name))}
      <label class="idf"><span class="idf-k">Full name</span><input class="inp idf-in" data-cfg="name" value="${esc(DRAFT.name)}" maxlength="60" autocomplete="name" placeholder="Your name" aria-label="Full name"></label>
      <div class="idf"><span class="idf-k">Email</span><div class="idf-lock" title="Your sign-in address for Shelf and Daylight. Change it under Security.">${ic('lock')}<span>${esc(S.me.email)}</span></div></div></div>
    <div class="pic-acts"><button class="btn sm" data-s="avatar">${has ? 'Change photo' : 'Upload photo'}</button>${has ? '<button class="btn sm ghost" data-s="avatar-remove">Remove photo</button>' : ''}</div></div>`;
}
function setGeneral() {
  const c = DRAFT.cfg;
  return `<h2>General</h2><p class="lede">How Shelf opens and shows your files.</p>
  <div class="set-group"><div class="set-group-title">Drive</div>
    <div class="set-row"><div class="k"><b>Start page</b><span>What opens when you launch Shelf</span></div>${seg('startPage', c.startPage, [['drive', 'My Drive'], ['photos', 'Photos']])}</div>
    <div class="set-row"><div class="k"><b>Default layout</b><span>Grid or list for files and folders</span></div>${seg('defaultLayout', c.defaultLayout, [['grid', 'Grid'], ['list', 'List']])}</div>
    <div class="set-row"><div class="k"><b>Show file extensions</b><span>Like .pdf and .jpg after file names</span></div>${tog('showExtensions', c.showExtensions)}</div>
    <div class="set-row"><div class="k"><b>Confirm before deleting forever</b><span>Ask first when you delete from Trash</span></div>${tog('confirmForever', c.confirmForever)}</div></div>`;
}
// What the storage total is made of, by where it lives, so the sidebar total and the folder sizes add up:
// Drive (live files), Photos (incl. Live Photo motion files), Trash, and whatever the server counts beyond those.
function libBytes() {
  const mineFiles = every().filter((x) => mine(x) && x.type === 'file');
  const sum = (f) => mineFiles.filter(f).reduce((a, x) => a + (x.size || 0), 0);
  const drive = sum((x) => x.lib !== 'photos' && live(x)), photos = sum((x) => x.lib === 'photos' && live(x)), trash = sum((x) => !live(x));
  const other = Math.max(0, used() - drive - photos - trash);
  return { drive, photos, trash, other: other > used() * 0.005 ? other : 0 };
}
function storageSplitLabel() {
  if (!UI.loaded) return 'Storage';
  const l = libBytes();
  return ['Drive ' + fmtSize(l.drive), 'Photos ' + fmtSize(l.photos), l.trash ? 'Trash ' + fmtSize(l.trash) : '', l.other ? 'Other ' + fmtSize(l.other) : ''].filter(Boolean).join(' · ');
}
function breakdown() {
  // Fixed, clearly different hues (not the accent, which can be any color, even white)
  const cats = [['Photos', '#4C8DFF', (x) => asPhoto(x)], ['Videos', '#A58BEF', (x) => x.kind === 'video' && !isClip(x)], ['Documents', '#E0AE57', (x) => ['pdf', 'doc', 'sheet', 'slides', 'text'].includes(x.kind)], ['Music', '#4DBDB3', (x) => x.kind === 'audio'], ['Other', 'var(--ink3)', () => true]];
  const files = every().filter((x) => mine(x) && x.type === 'file'); const seen = new Set();
  return cats.map(([n, c, f]) => { let s = 0; files.forEach((x) => { if (!seen.has(x.id) && f(x)) { seen.add(x.id); s += x.size || 0; } }); return { n, c, s }; });
}
function setStorage() {
  const u = used(); const b = breakdown();
  const trashSize = all().filter((x) => x.trashed && mine(x)).reduce((a, x) => a + (x.type === 'folder' ? folderSize(x.id) : x.size || 0), 0);
  // Both libraries, by real size (Live Photo motion files are part of their photo, so they're left out)
  const big = every().filter((x) => mine(x) && x.type === 'file' && live(x) && !isCompanion(x)).sort((a, c) => c.size - a.size).slice(0, 5);
  return `<h2>Storage</h2><p class="lede">Everything you own counts, including Trash and files other people add to folders you own.</p>
  <div class="set-group"><div class="storage-num"><b>${fmtSize(u)}</b><span>of 15 GB used · ${Math.min(100, u / QUOTA * 100).toFixed(0)}%</span></div>
    <div class="big-meter">${b.filter((x) => x.s).map((x) => `<i style="width:${(x.s / QUOTA * 100).toFixed(2)}%;background:${x.c}" title="${x.n}: ${fmtSize(x.s)}"></i>`).join('')}</div>
    <div class="legend">${b.filter((x) => x.s).map((x) => `<span><i style="background:${x.c}"></i>${x.n}<em>${fmtSize(x.s)}</em></span>`).join('')}</div></div>
  <div class="set-group"><div class="set-group-title">Where it is</div>${(() => { const l = libBytes(); return [
    ['drive', 'Drive', 'Files and folders in My Drive', l.drive, '#/drive'], ['photos', 'Photos', 'Photos and videos, with Live Photo motion', l.photos, '#/photos'],
    ['trash', 'Trash', 'Still counts until it’s deleted forever', l.trash, '#/trash'], l.other ? ['disk', 'Other', 'Thumbnails and uploads that didn’t finish, counted by the server', l.other, ''] : null,
  ].filter(Boolean).map(([icn, n, sub, v, href]) => `<div class="set-row">${ic(icn, 'fi')}<div class="k"><b>${n}</b><span>${sub}</span></div><span class="v num">${fmtSize(v)}</span>${href ? `<button class="btn sm ghost" data-s="go" data-href="${href}">Open</button>` : '<span class="btn-slot"></span>'}</div>`).join(''); })()}</div>
  <div class="set-group"><div class="set-group-title">Largest files</div>
    ${big.length ? big.map((x) => `<div class="set-row">${ic(x.kind, 'fi')}<div class="k"><b class="ell" title="${esc(x.name)}">${esc(x.name)}</b><span>${fmtSize(x.size)} · ${x.lib === 'photos' ? 'Photos' : 'Drive · ' + esc(pathOf(x))}</span></div><button class="btn sm ghost" data-s="show" data-id="${x.id}">Show</button><button class="btn sm danger" data-s="trash" data-id="${x.id}">Move to Trash</button></div>`).join('') : '<div class="set-row"><div class="k"><span>No files yet. Upload something and it shows up here.</span></div></div>'}</div>
  <div class="set-group"><div class="set-group-title">Trash</div><div class="set-row"><div class="k"><b>In Trash now</b><span>${fmtSize(trashSize)} · items in Trash still count toward storage</span></div><button class="btn sm" data-s="empty" ${trashList().length ? '' : 'disabled'}>Empty trash</button></div>
    <div class="set-row"><div class="k"><b>Empty Trash automatically</b><span>Delete items forever once they’ve been in Trash this long. Checked each time you open Shelf.</span></div>${seg('trashDays', String(DRAFT.cfg.trashDays || 0), [['0', 'Off'], ['30', '30 days'], ['60', '60 days'], ['90', '90 days']])}</div></div>`;
}
function setSharing() {
  return `<h2>Sharing</h2><p class="lede">Sharing is by link only. Each file, folder or album can have one public link; anyone with it can open it without a Shelf account.</p>
  ${setSharedList()}`;
}
// One list of every public link. "Edit link" opens the item's share dialog (limits, expiry, turn off).
function setSharedList() {
  const loading = !PUB.list;
  if (loading) loadPub().then(() => { if (SET) drawSettings(); });
  const rows = (PUB.list || []).filter((l) => l.kind === 'view').map((l) => ({ l, x: l.item_type === 'album' ? albumOf(l.item_id) : it(l.item_id) }));
  const icon = (r) => r.l.item_type === 'album' ? ic('album', 'fi') : r.l.item_type === 'folder' ? folderIc((r.x || {}).color) : ic(kindOf(r.l.item_name, r.l.item_kind || ''), 'fi');
  const list = rows.map((r) => `<div class="set-row">${icon(r)}<div class="k"><b class="ell">${esc(r.l.item_name)}</b><span>${esc(pubSummary(r.l))}${r.l.item_trashed ? ' · In Trash, so the link shows “not available”' : ''}</span></div>
    <button class="btn sm ghost" data-s="copy" data-v="${esc(pubUrl(r.l))}">${ic('copy')}Copy link</button>${r.x && !r.l.item_trashed ? `<button class="btn sm" data-s="share-edit" data-id="${r.x.id}" data-album="${r.x.type === 'album' ? 1 : ''}">Edit link</button>` : `<button class="btn sm danger" data-s="pl-revoke" data-lid="${r.l.id}">Turn off</button>`}</div>`).join('');
  return `<div class="set-group"><div class="set-group-title">Public links${loading ? '' : ` · ${rows.length}`}</div>
    ${list}${loading ? `<div class="set-row"><span class="spin sm" role="progressbar" aria-label="Loading"></span><div class="k"><span>Loading public links…</span></div></div>`
      : rows.length ? '' : '<div class="set-row"><div class="k"><span>No public links yet. Use Share on any file, folder or album to make one.</span></div></div>'}</div>`;
}

// Connections (MCP) = Daylight's "AI access" pane: one row per AI with its logo and live status, how to connect,
// and recent AI activity. The list is shelf_mcp_grants, the rows the MCP function checks on every call, and nothing else:
// Supabase's own consent list can come back slow or partial, and connected apps then vanished from the page.
// Disconnect revokes the grant and the consent, so access ends at once.
const AIS = [
  { id: 'claude', name: 'Claude', re: /claude|anthropic/i, logo: 'assets/Claude_AI_symbol.svg',
    steps: ['Open Claude and go to Settings → Connectors.', 'Choose Add custom connector.', 'Paste the address above.', 'Choose “Register automatically”.', 'Leave Client ID and Client Secret blank.', 'Approve access in Shelf.'] },
  { id: 'chatgpt', name: 'ChatGPT', re: /chatgpt|openai/i, logo: 'assets/ChatGPT-Logo.svg.webp', invert: true,
    steps: ['In ChatGPT, create a new connector.', 'Paste the address above.', 'Leave Client ID and Client Secret blank.', 'Approve access in Shelf.'] },
  { id: 'other', name: 'Other apps', re: /(?!)/, logo: null, other: true, note: 'Muse, Cursor, VS Code, or any app that can add a remote MCP server',
    steps: ['In the app, add a remote MCP server (it may be called a custom connector or MCP integration).', 'Paste the address above.', 'If it asks how to sign in, choose OAuth and leave any Client ID and Client Secret blank.', 'Approve access in Shelf.'] },
];
// Fetch the assistant logos early so Settings → Connections never shows empty tiles
function preloadArt() { setTimeout(() => AIS.filter((a) => a.logo).forEach((a) => { const im = new Image(); im.decoding = 'async'; im.src = a.logo; }), 800); }
const aiFor = (name) => AIS.find((a) => a.re.test(name || '')) || null;
const aiTile = (ai, small, label) => ai && ai.logo ? `<span class="ai-tile${small ? ' sm' : ''}" aria-hidden="true"><img src="${ai.logo}" alt="" decoding="async"${ai.invert ? ' style="filter:invert(1)"' : ''}></span>` : `<span class="ai-tile other${small ? ' sm' : ''}" aria-hidden="true">${ai && ai.other ? ic('plug') : esc(((label || '?').trim()[0] || '?').toUpperCase())}</span>`;
const levelOf = (g) => g.can_delete ? 'Read, write and delete' : g.can_write ? 'Read and write' : 'Read only';
const CONN = { loaded: false, loading: false, grants: [], log: [], err: '' };
async function loadConnections() {
  CONN.loading = true; CONN.err = '';
  const seen = () => JSON.stringify([CONN.loaded, CONN.err, CONN.grants, CONN.log]), was = seen();
  try {
    const [g, l] = await Promise.all([
      q(sb.from('shelf_mcp_grants').select('client_id,client_name,can_read,can_write,can_delete,granted_at,revoked_at,last_used_at').order('granted_at', { ascending: false })),
      q(sb.from('shelf_mcp_audit').select('*').order('created_at', { ascending: false }).limit(30)),
    ]);
    CONN.grants = g; CONN.log = l.filter((x) => !(x.tool === 'begin_upload' && x.result === 'ok'));
    CONN.loaded = true;
  } catch (e) { CONN.err = errMsg(e); }
  CONN.loading = false;
  if (SET && seen() !== was) drawSettings();
}
// One entry per assistant. An app that reconnects registers with Supabase again and gets a new client id, so grants with the
// same name are one connection: the newest one speaks for it, and Access and Disconnect apply to all of them.
function liveConnections() {
  const by = new Map();
  CONN.grants.filter((g) => !g.revoked_at).sort((x, y) => ms(y.granted_at) - ms(x.granted_at)).forEach((g) => {
    const name = (g.client_name || '').trim() || 'Unnamed app', key = name.toLowerCase();
    if (!by.has(key)) by.set(key, { name, ai: aiFor(name), newest: g, ids: [] });
    by.get(key).ids.push(g.client_id);
  });
  return [...by.values()].sort((a, b) => (b.name === (b.ai && b.ai.name)) - (a.name === (a.ai && a.ai.name))); // “Claude” before “Claude Code”
}
const lastUsed = (ids) => Math.max(0, ...CONN.grants.filter((g) => ids.includes(g.client_id) && g.last_used_at).map((g) => ms(g.last_used_at)), ...CONN.log.filter((l) => ids.includes(l.client_id)).map((l) => ms(l.created_at)));
// Where an audited action happened: the path the server recorded, or the item's current place in Drive
function auditWhere(l) {
  if (l.path) return l.path;
  const x = l.item_id && it(l.item_id); if (x) return x.type === 'folder' ? pathOf(x, true) : pathOf(x);
  return '';
}
const toolText = (l) => {
  const t = l.target || '';
  if (/^refused/.test(l.result || '')) return `Refused: ${(l.tool === 'begin_upload' ? 'create file' : (l.tool || '').replace(/_/g, ' '))}${t ? ` “${t}”` : ''} (needs ${(l.result || '').replace('refused: needs ', '')} access)`;
  if (l.result && l.result !== 'ok') return `Failed: ${(l.tool || '').replace(/_/g, ' ')}${t ? ` “${t}”` : ''}`;
  return ({ list_files: t === 'My Drive' ? 'Listed My Drive' : `Listed “${t}”`, search_files: `Searched for “${t}”`, read_file: `Read “${t}”`,
    create_folder: `Created folder “${t}”`, begin_upload: `Started creating “${t}”`, finish_upload: `Created file “${t}”`, rename: l.old_name ? `Renamed “${l.old_name}” to “${t}”` : `Renamed an item to “${t}”`,
    move: `Moved “${t}”`, set_starred: `Changed the star on “${t}”`, restore: `Restored “${t}”`, move_to_trash: `Moved “${t}” to Trash`,
    delete_forever: `Deleted “${t}” forever` })[l.tool] || 'Used Drive access';
};
function setConnections() {
  const live = liveConnections();
  const on = (c) => { const last = lastUsed(c.ids), ids = esc(c.ids.join(' ')), name = esc(c.name); return `<div class="set-row ai-row">${aiTile(c.ai, false, c.name)}<div class="k"><b class="ai-name">${name}<span class="ai-badge on">Connected</span></b><span>Connected ${fmtDate(ms(c.newest.granted_at))} · ${levelOf(c.newest)} · ${last ? 'Last used ' + fmtAgo(last) : 'Not used yet'}</span></div>
      <button class="btn sm" data-s="ai-scope" data-ids="${ids}" data-label="${name}" aria-haspopup="menu">Access ${ic('chevD', 'xs')}</button><button class="btn sm danger" data-s="ai-disconnect" data-ids="${ids}" data-label="${name}">Disconnect</button></div>`; };
  const off = (ai) => { const last = ai.other ? 0 : lastUsed(CONN.grants.filter((g) => ai.re.test(g.client_name || '')).map((g) => g.client_id)); return `<div class="set-row ai-row">${aiTile(ai, false, ai.name)}<div class="k"><b class="ai-name">${esc(ai.name)}${ai.other ? '' : '<span class="ai-badge">Not connected</span>'}</b><span>${esc(ai.other ? ai.note : last ? `Disconnected · Last used ${fmtAgo(last)}` : 'Not connected yet')}</span></div>
      <button class="btn sm" data-s="ai-connect" data-ai="${ai.id}">Connect</button></div>`; };
  const rows = () => AIS.filter((ai) => !ai.other).map((ai) => live.filter((c) => c.ai === ai).map(on).join('') || off(ai)).join('') + live.filter((c) => !c.ai).map(on).join('') + off(AIS.find((ai) => ai.other));
  const max = CONN.more ? 30 : 8;
  return `<h2>Connections (MCP)</h2><p class="lede">Let an AI assistant work with your Drive. You choose what it can do, and you can disconnect it any time.</p>
  <div class="set-group"><div class="set-group-title">Shelf server address</div>
    <div class="set-row"><div class="k">${urlLine(MCP_URL)}</div><button class="btn sm" data-s="copy" data-v="${MCP_URL}" data-what="the Shelf address">${ic('copy')}Copy</button></div></div>
  <div class="set-group"><div class="set-group-title">Assistants</div>
    ${CONN.loaded ? rows() : CONN.err ? `<div class="set-row"><div class="k"><span>Couldn’t load your AI connections: ${esc(CONN.err)}</span></div><button class="btn sm" data-s="conn-reload">Try again</button></div>`
      : AIS.map((ai) => `<div class="set-row ai-row">${aiTile(ai, false, ai.name)}<div class="k"><b class="ai-name">${esc(ai.name)}${ai.other ? '' : '<span class="sk sk-line sm" style="width:72px"></span>'}</b><span>${ai.other ? esc(ai.note) : SK('180px', 'sm')}</span></div><span class="sk sk-pill"></span></div>`).join('')}</div>
  <div class="set-group"><div class="set-group-title">Recent AI activity</div>
    ${CONN.log.length ? CONN.log.slice(0, max).map((l) => { const where = auditWhere(l); return `<div class="set-row ai-act">${aiTile(aiFor(l.client_name), true, l.client_name)}<div class="k"><b>${esc(toolText(l))}</b><span>${esc(l.client_name || 'An AI connection')}${where ? ` · ${esc(where)}` : ''} · ${fmtLong(ms(l.created_at))}</span></div></div>`; }).join('') + (CONN.log.length > max ? '<div class="set-row"><button class="btn sm ghost" data-s="ai-more">Show more activity</button></div>' : '') : (CONN.loaded ? '<div class="set-row"><div class="k"><span>No AI activity yet.</span></div></div>' : [0, 1].map(() => `<div class="set-row ai-act"><span class="ai-tile sm sk"></span><div class="k"><b>${SK('46%')}</b><span>${SK('30%', 'sm')}</span></div></div>`).join(''))}</div>`;
}
function openConnect(ai) {
  openDialog({ title: ai.other ? 'Connect another app' : `Connect ${ai.name}`, cls: 'connect', body: `<label class="field-l">Shelf server address</label><div class="copy-line">${urlLine(MCP_URL)}<button class="btn" data-c>Copy</button></div>
    <ol class="ai-steps">${ai.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`,
    foot: '<button class="btn primary" data-cancel>Done</button>',
    onMount: (d) => { const c = d.querySelector('[data-c]'); c.onclick = () => copy(MCP_URL, 'Copied the Shelf address'); setTimeout(() => c.focus(), 30); } });
}
// An approval finishes in the assistant's own tab, so coming back to an open Settings page refreshes the list
document.addEventListener('visibilitychange', () => { if (!document.hidden && SET && !CONN.loading) loadConnections(); });
// Theme cards as in Daylight's Settings: System, Light and Dark, each with a preview, an icon, a caption and a check.
const THEMES = [['system', 'monitor', 'System', 'Follows your device'], ['light', 'sun', 'Light', 'Bright, white surfaces'], ['dark', 'moon', 'Dark', 'Soft dark, easy at night']];
const tcMock = (k) => `<div class="tc-half tc-${k}"><div class="tc-side"><i class="tc-line a"></i><i class="tc-line"></i><i class="tc-line"></i></div><div class="tc-main"><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i><i class="tc-tile"></i></div></div>`;
const themeCard = ([v, icon, label, cap], cur) => `<button class="theme-card ${cur === v ? 'sel' : ''}" data-seg="theme" data-v="${v}" role="radio" aria-checked="${cur === v}" aria-label="Theme: ${label}"><span class="tc-check" aria-hidden="true">${ic('tick')}</span><div class="tc-preview">${v === 'system' ? tcMock('light') + tcMock('dark') : tcMock(v)}</div><div class="tc-label">${ic(icon)}${label}</div><div class="tc-cap">${cap}</div></button>`;
function setAppearance() {
  const c = DRAFT.cfg;
  return `<h2>Appearance</h2><p class="lede">How Shelf looks. Changes preview right away. Save to keep them. Daylight uses the same theme and accent.</p>
  <div class="set-group"><div class="set-group-title">Theme</div><div class="theme-cards" role="radiogroup" aria-label="Theme">${THEMES.map((t) => themeCard(t, c.theme)).join('')}</div>
    <p class="set-help">System follows your device’s light or dark setting. Pick Light or Dark to keep Shelf in that theme all the time.</p></div>
  <div class="set-group"><div class="set-group-title">Accent color</div>
    <div class="set-row stack"><div class="k"><span>Used for switches, the selected item and focus rings. The same in Daylight.</span></div>
      <div class="accent-sw" role="radiogroup" aria-label="Accent color">${ACCENTS.map(([h, n]) => `<button class="swatch ${c.accent.toUpperCase() === h ? 'on' : ''}" style="--sw:${h};--sw-check:${onAccent(h)}" data-seg="accent" data-v="${h}" role="radio" aria-checked="${c.accent.toUpperCase() === h}" aria-label="${n}" title="${n}"></button>`).join('')}
        <label class="swatch custom ${ACCENTS.some(([h]) => h === c.accent.toUpperCase()) ? '' : 'on'}" style="--sw:${esc(c.accent)};--sw-check:${onAccent(c.accent)}" title="Custom color"><input type="color" value="${esc(c.accent)}" data-accent-custom aria-label="Custom accent color"><span>${ic('plus', 'xs')}</span></label>
        <span class="sw-name">${esc((ACCENTS.find(([h]) => h === c.accent.toUpperCase()) || [0, 'Custom ' + c.accent.toUpperCase()])[1])}</span></div></div></div>
  <div class="set-group">
    <div class="set-row"><div class="k"><b>Thumbnail size</b><span>Photo and file grids</span></div>${seg('thumbSize', c.thumbSize, [['comfortable', 'Large'], ['compact', 'Compact']])}</div>
    <div class="set-row"><div class="k"><b>Reduce motion</b><span>Turn off animations</span></div>${tog('reduceMotion', c.reduceMotion)}</div></div>`;
}
// Counts straight from your data: Drive files (and folders), Photos items (photos and videos; Live Photo motion is
// part of its photo), and the storage the server counts.
function libCounts() {
  // Counted the way you browse: everything reachable from My Drive (so the numbers match the folders you open)
  let files = 0, folders = 0; const walk = (id) => kids(id).filter(live).forEach((x) => { if (x.type === 'folder') { folders++; walk(x.id); } else files++; }); walk('root');
  const ps = photos(), v = ps.filter((x) => x.kind === 'video').length;
  return { files, folders, photos: ps.length - v, videos: v, items: ps.length };
}
const dlName = (n) => String(n || 'file').replace(/[\/\\]/g, '_'); // names may hold "/", a saved file's can't
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
// The version is the app's release number (app.js?v=N in index.html, bumped by every release), plus the commit and
// date when the deploy wrote build.js
function buildLabel() {
  const sc = document.querySelector('script[src*="app.js"]'), m = sc && /[?&]v=(\d+)/.exec(sc.getAttribute('src'));
  const b = window.SHELF_BUILD, d = b && b.date ? new Date(b.date + 'T12:00:00Z') : null;
  return [`Version ${m ? '1.' + m[1] : '1'}`, b && b.sha ? esc(b.sha) : '', d && !isNaN(d) ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''].filter(Boolean).join(' · ');
}
function setAbout() {
  const c = libCounts();
  return `<h2>About & data</h2><p class="lede">What’s in Shelf, and where it lives.</p>
  <div class="set-group">
    <div class="set-row about-brand"><span class="brand-tile sm">${logoMark()}</span><div class="k"><b>Shelf</b><span>Drive and Photos</span></div><span class="v">${buildLabel()}</span></div>
    <div class="set-row"><div class="k"><b>Drive</b><span>${plural(c.files, 'file')} in ${plural(c.folders, 'folder')}</span></div></div>
    <div class="set-row"><div class="k"><b>Photos</b><span>${plural(c.photos, 'photo')} and ${plural(c.videos, 'video')}</span></div></div>
    <div class="set-row"><div class="k"><b>Storage</b><span>${fmtSize(used())} of 15 GB, stored privately. Only you can open your files unless you turn on a link.</span></div></div>
    <div class="set-row"><div class="k"><b>Settings</b><span>Saved to your account, so they follow you to every device you sign in on. This device keeps a copy only for a fast start.</span></div></div></div>
  <div class="set-group"><div class="set-group-title">Data</div>
    <div class="set-row"><div class="k"><b>Export everything</b><span>One .zip of Drive (with its folders) and Photos (with an Albums folder). ${fmtSize(exportSize())} to download.</span></div><button class="btn sm" data-s="export-all">${ic('download')}Export all</button></div>
    <div class="set-row"><div class="k"><b>Export settings</b><span>Download your saved settings as a JSON file</span></div><button class="btn sm" data-s="export">${ic('download')}Export</button></div>
    <div class="set-row"><div class="k"><b>Reset settings</b><span>Stage the default settings. Nothing changes until you save.</span></div><button class="btn sm danger" data-s="reset-cfg">Reset</button></div></div>
  ${BANNER.owner && window.SHELF_ADMIN ? bannerEditor() : ''}`;
}
// Security: this device's session, signing out everywhere else, and the password
function setSecurity() {
  return `<h2>Security</h2><p class="lede">How you sign in, and where you’re signed in.</p>
  <div class="set-group"><div class="set-group-title">Sessions</div>
    <div class="set-row"><div class="k"><b>This device</b><span>${esc(deviceLabel())} · signed in as ${esc(S.me.email)}</span></div><button class="btn sm danger" data-s="signout">${ic('signout')}Log out</button></div>
    <div class="set-row"><div class="k"><b>Other devices</b><span>Log out every other browser and device. This one stays signed in.</span></div><button class="btn sm danger" data-s="signout-others">${ic('signout')}Log out others</button></div></div>
  <div class="set-group"><div class="set-group-title">Sign-in</div>
    <div class="set-row"><div class="k"><b>Email</b><span>${esc(S.me.email)} · the same in Daylight</span></div><button class="btn sm" data-s="email">Change email</button></div>
    <div class="set-row"><div class="k"><b>Password</b><span>Choose a new password for ${esc(S.me.email)}</span></div><button class="btn sm" data-s="password">${ic('key')}Change password</button></div>
    <div class="set-row"><div class="k"><b>Passkeys</b><span>Not available yet: Shelf’s sign-in service doesn’t support passkeys for this account type.</span></div></div></div>
  <div class="set-group"><div class="set-group-title">AI access</div>
    <div class="set-row"><div class="k"><b>Connections</b><span>Assistants that can reach your Drive, and what each one can do</span></div><button class="btn sm" data-sec-go="connections">Review</button></div></div>`;
}
function deviceLabel() {
  const u = navigator.userAgent;
  const b = /Edg\//.test(u) ? 'Edge' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
  const o = /iPhone|iPad/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'macOS' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '';
  return o ? `${b} on ${o}` : b;
}
// Owner-only banner editor (Daylight's announcement, kept to one quiet line). Posting goes live right away for
// everyone; it isn't part of Save changes because it isn't a personal setting.
function bannerEditor() {
  const b = BANNER.admin;
  return `<div class="set-group"><div class="set-group-title">Announcement banner</div>
    <div class="set-row stack"><div class="k"><span>One line shown at the top of Shelf for everyone until they dismiss it. ${b ? 'Live now.' : 'Nothing is showing right now.'}</span></div>
      <input class="inp" data-ban="body" maxlength="160" placeholder="Announcement text" value="${esc(b ? b.body : '')}" aria-label="Announcement text">
      <input class="inp" data-ban="link" maxlength="300" placeholder="Optional link (https://…)" value="${esc(b && b.link ? b.link : '')}" aria-label="Announcement link">
      <div class="ban-acts"><button class="btn sm primary" data-s="ban-post">${b ? 'Update banner' : 'Post banner'}</button>${b ? '<button class="btn sm danger" data-s="ban-down">Take down</button>' : ''}</div></div></div>`;
}
// ---------- Announcement banner ----------
const BANNER = { owner: false, admin: null, cur: null };
function drawBanner() {
  let el = document.getElementById('ann'); const b = BANNER.cur;
  if (!b) { if (el) el.remove(); document.documentElement.style.setProperty('--banner-h', '0px'); document.body.classList.remove('has-ann'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'ann'; el.className = 'ann'; el.setAttribute('role', 'status'); document.body.insertBefore(el, document.body.firstChild); }
  const link = b.link && /^https?:\/\//i.test(b.link) ? ` <a href="${esc(b.link)}" target="_blank" rel="noopener noreferrer">Learn more</a>` : '';
  el.innerHTML = `<i class="ann-dot"></i><span class="ann-t">${esc(b.body)}${link}</span><button class="icon-btn" data-ann-x aria-label="Dismiss announcement">${ic('x')}</button>`;
  el.querySelector('[data-ann-x]').onclick = async () => {
    const id = b.id; BANNER.cur = null; drawBanner();
    try { await q(sb.rpc('shelf_dismiss_banner', { p_id: id })); } catch (e) { console.warn('dismiss banner', e); }
  };
  document.body.classList.add('has-ann');
  document.documentElement.style.setProperty('--banner-h', el.offsetHeight + 'px');
}
async function loadBanner() {
  try {
    const r = await sb.rpc('shelf_current_banner'); if (r.error) throw r.error;
    BANNER.cur = (Array.isArray(r.data) ? r.data[0] : r.data) || null;
    const w = await sb.rpc('shelf_is_owner'); BANNER.owner = w.data === true;
    if (BANNER.owner) { const o = await sb.rpc('shelf_admin_banner'); BANNER.admin = o.error ? null : ((Array.isArray(o.data) ? o.data[0] : o.data) || null); }
  } catch (e) { BANNER.cur = null; BANNER.owner = false; console.warn('banner', e); }
  drawBanner();
}
window.addEventListener('resize', () => { const el = document.getElementById('ann'); if (el) document.documentElement.style.setProperty('--banner-h', el.offsetHeight + 'px'); });
const ACCENTS = [['#4C8DFF', 'Blue'], ['#2BB3A3', 'Teal'], ['#4FAE5B', 'Green'], ['#E0A23A', 'Amber'], ['#E5534B', 'Red'], ['#E5679C', 'Pink'], ['#9B7BEF', 'Purple']];
const accentHex = () => ((DRAFT ? DRAFT.cfg : CFG).accent || '#4C8DFF');
// Text on an accent fill: white on darker accents, near-black on light ones (amber, light custom colors).
function onAccent(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); if (!m) return '#FFFFFF';
  const lin = (v) => { v = parseInt(v, 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]);
  return (1.05 / (L + 0.05)) >= 3 ? '#FFFFFF' : '#141414';
}
const lumOf = (hex) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); if (!m) return 0; const lin = (v) => { v = parseInt(v, 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * lin(m[1]) + 0.7152 * lin(m[2]) + 0.0722 * lin(m[3]); };
const contrast = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// An accent too close to the theme's background (white on Light, near-black on Dark) gets outlines and a readable
// stand-in wherever it would otherwise disappear: selected pills, the storage meter, switches, swatch rings.
function applyAccent(hex) {
  const r = document.documentElement.style, light = document.documentElement.dataset.theme === 'light';
  if (String(hex).toUpperCase() === LOOK_BLUE) hex = light ? '#1A73E8' : '#8AB4F8'; // the default blue is Daylight's, per theme
  const low = Math.min(contrast(hex, light ? '#F6F5F1' : '#121212'), contrast(hex, light ? '#FFFEFA' : '#1E1E1E')) < 1.6;
  // An accent that disappears on this theme's background (white on Light, near-black on Dark) is drawn in the text
  // color instead, so primary buttons, switches and checks stay one readable style everywhere
  const eff = low ? (light ? '#191817' : '#EDEDED') : hex;
  r.setProperty('--accent', eff); r.setProperty('--on-accent', onAccent(eff));
  document.documentElement.dataset.accent = low ? 'low' : 'ok';
}
const prefersLight = () => !!(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
function applyTheme(t) {
  const light = t === 'light' || (t === 'system' && prefersLight());
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = light ? '#F6F5F1' : '#121212';
}
// ---------- One look with Daylight ----------
// Theme (System, Light or Dark) and accent are shared with Daylight (calendar.joeynatale.com) through a cookie on
// joeynatale.com: both apps read it before they paint and write it when you save a change, so the theme you pick in
// one is the theme the other opens in. Your Shelf settings keep a copy with the time it was picked (cfg.lookAt), so a
// change saved on another device still wins when it's newer than this device's cookie.
// Cookie jn-look = "<system|light|dark>|<#RRGGBB, empty for the default blue>|<ms>". Daylight: dashboard/daylight-look.js.
const LOOK_BLUE = '#4C8DFF';
function readLook() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)jn-look=([^;]*)/); if (!m) return null;
    const [mode, accent, at] = decodeURIComponent(m[1]).split('|');
    if (!['system', 'light', 'dark'].includes(mode)) return null;
    return { mode, accent: /^#[0-9A-F]{6}$/i.test(accent || '') ? accent.toUpperCase() : LOOK_BLUE, at: Number(at) || 0 };
  } catch (e) { return null; }
}
function writeLook(at) {
  try {
    const acc = String(CFG.accent || LOOK_BLUE).toUpperCase(), dom = /(^|\.)joeynatale\.com$/.test(location.hostname) ? '; domain=joeynatale.com' : '';
    document.cookie = `jn-look=${encodeURIComponent([CFG.theme, acc === LOOK_BLUE ? '' : acc, at != null ? at : (CFG.lookAt || 0)].join('|'))}; path=/; max-age=31536000; samesite=lax${dom}${location.protocol === 'https:' ? '; secure' : ''}`;
  } catch (e) {}
}
const sameLook = (c) => !!c && c.mode === CFG.theme && c.accent === String(CFG.accent || LOOK_BLUE).toUpperCase();
// Take the newer of this device's cookie (maybe set by Daylight) and Shelf's own copy. Never under an unsaved edit.
function adoptLook() {
  if (SET && isDirty()) return false;
  const c = readLook();
  const known = !!S.me.id && SYNC.uid === S.me.id && !!SYNC.ready; // your saved settings are loaded (not just defaults)
  if (!c) { if (known) writeLook(CFG.lookAt || 0); return false; }
  if (sameLook(c)) return false;
  if ((CFG.lookAt || 0) > c.at) { if (known) writeLook(CFG.lookAt); return false; } // a tie goes to the cookie: the app opened first sets the shared look
  CFG = { ...CFG, theme: c.mode, accent: c.accent, lookAt: c.at }; saveCfg(); applyCfg();
  if (SET) { DRAFT = { cfg: cfgCopy(CFG), name: DRAFT ? DRAFT.name : S.me.name }; drawSettings(); }
  if (S.me.id && SYNC.uid === S.me.id && SYNC.ready) queueSettings(true);
  return true;
}
window.addEventListener('focus', adoptLook);
document.addEventListener('visibilitychange', () => { if (!document.hidden) adoptLook(); });
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if ((DRAFT ? DRAFT.cfg : CFG).theme === 'system') applyCfg(); });
function applyCfg(c) {
  c = c || (DRAFT ? DRAFT.cfg : CFG);
  document.body.classList.toggle('compact', c.thumbSize === 'compact');
  document.body.classList.toggle('calm', !!c.reduceMotion);
  applyTheme(c.theme);
  applyAccent(c.accent || '#4C8DFF');
}
function settingsInput(e) {
  const t = e.target;
  if (t.dataset.cfg === 'name' && DRAFT) { DRAFT.name = t.value; syncBar(); }
  if (t.hasAttribute('data-accent-custom') && DRAFT) { DRAFT.cfg.accent = t.value.toUpperCase(); applyCfg(); const l = t.closest('.swatch'); l.style.setProperty('--sw', t.value); syncBar(); }
}
function settingsClick(e) {
  const t = e.target.closest('button'); if (!t || t.disabled) return;
  if (t.dataset.secGo) { goSection(t.dataset.secGo, true); return; }
  if (t.dataset.seg) {
    DRAFT.cfg[t.dataset.seg] = t.dataset.seg === 'trashDays' ? Number(t.dataset.v) || 0 : t.dataset.v; applyCfg();
    // Plain segmented controls switch in place (the pill slides); theme and accent redraw their previews
    if (t.closest('.seg')) { $$('button', t.closest('.seg')).forEach((b) => { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); syncBar(); }
    else drawSettings();
    return;
  }
  if (t.dataset.tog) { const k = t.dataset.tog; DRAFT.cfg[k] = !DRAFT.cfg[k]; applyCfg(); t.classList.toggle('on', DRAFT.cfg[k]); t.setAttribute('aria-checked', DRAFT.cfg[k]); syncBar(); return; }
  const a = t.dataset.s; if (!a) return;
  const x = t.dataset.id && it(t.dataset.id);
  if (a === 'save') saveSettings();
  else if (a === 'avatar') pickAvatar();
  else if (a === 'avatar-remove') removeAvatar();
  else if (a === 'discard') discardSettings();
  else if (a === 'show') { SET.close(); if (!SET) { if (x.lib === 'photos') { go('#/photos'); setTimeout(() => openViewer(photos().map((y) => y.id), Math.max(0, photos().findIndex((y) => y.id === x.id))), 60); } else { go('#/drive/' + x.parent); setTimeout(() => flash(x.id), 60); } } }
  else if (a === 'go') { const h = t.dataset.href; SET.close(); if (!SET) go(h); }
  else if (a === 'trash') { trash(x.id); drawSettings(); }
  else if (a === 'empty') emptyTrash(() => SET && drawSettings());
  else if (a === 'share') shareDialog(x.id);
  else if (a === 'share-edit') { const target = t.dataset.album ? albumOf(t.dataset.id) : it(t.dataset.id); if (target) shareDialog(target); }
  else if (a === 'pl-revoke') { const l = (PUB.list || []).find((y) => y.id === t.dataset.lid); if (!l) return; pubRevoke(l); }
  else if (a === 'copy') copy(t.dataset.v, t.dataset.what ? `Copied ${t.dataset.what}` : 'Copied');
  else if (a === 'conn-reload') { loadConnections(); drawSettings(); }
  else if (a === 'ai-connect') { const ai = AIS.find((y) => y.id === t.dataset.ai); if (ai) openConnect(ai); }
  else if (a === 'ai-disconnect') {
    const ids = (t.dataset.ids || '').split(' ').filter(Boolean), label = t.dataset.label || 'this assistant';
    confirmDialog({ title: `Disconnect ${label}?`, text: `${label} will immediately lose access to your Drive.`, ok: 'Disconnect', run: async () => {
      try {
        for (const cid of ids) {
          if (sb.auth.oauth && sb.auth.oauth.revokeGrant) { try { await sb.auth.oauth.revokeGrant({ clientId: cid }); } catch (er) { console.warn('revokeGrant', er); } }
          await q(sb.from('shelf_mcp_grants').update({ revoked_at: new Date().toISOString() }).eq('user_id', S.me.id).eq('client_id', cid));
        }
        toast(`${label} was disconnected`);
      } catch (er) { fail(er, `Couldn’t disconnect ${label}`); }
      loadConnections();
    } });
  }
  else if (a === 'export-all') exportAll(t);
  else if (a === 'signout-others') confirmDialog({ title: 'Log out other devices?', text: 'Every other browser and device signed in to Shelf will be logged out. This device stays signed in.', ok: 'Log out others', run: async () => { try { const { error } = await sb.auth.signOut({ scope: 'others' }); if (error) throw error; toast('Logged out of your other devices'); } catch (er) { fail(er, 'Couldn’t log out other devices'); } } });
  else if (a === 'password') passwordDialog();
  else if (a === 'email') emailDialog();
  else if (a === 'ai-more') { CONN.more = true; drawSettings(); }
  else if (a === 'ai-scope') scopeMenu(t);
  else if (a === 'export') { saveBlob(new Blob([JSON.stringify(CFG, null, 2)], { type: 'application/json' }), 'shelf-settings.json'); toast('Exported shelf-settings.json'); }
  else if (a === 'signout') signOut();
  else if (a === 'ban-post' || a === 'ban-down') {
    const pane = t.closest('.pane-inner') || document;
    const body = a === 'ban-down' ? '' : (pane.querySelector('[data-ban="body"]').value || '').trim();
    const link = a === 'ban-down' ? '' : (pane.querySelector('[data-ban="link"]').value || '').trim();
    if (a === 'ban-post' && !body) return toast('Write the announcement first');
    if (link && !/^https?:\/\/\S+$/i.test(link)) return toast('The link must start with https://');
    t.disabled = true;
    (async () => {
      try { await q(sb.rpc('shelf_set_banner', { p_body: body, p_link: link || null })); toast(body ? 'Banner posted' : 'Banner taken down'); }
      catch (er) { fail(er, 'Couldn’t update the banner'); }
      await loadBanner(); if (SET) drawSettings();
    })();
  }
  else if (a === 'reset-cfg') { DRAFT.cfg = window.SHELF_SETTINGS(); applyCfg(); drawSettings(); toast('Defaults staged. Save changes to keep them.'); }
}

// Change what a connected assistant may do, without disconnecting it. The MCP server reads this row on every call, so
// a lower level applies to the very next request. Raising it again goes through the assistant's approval popup.
function scopeMenu(b) {
  const ids = (b.dataset.ids || '').split(' ').filter(Boolean), label = b.dataset.label || 'This assistant';
  const g = CONN.grants.find((x) => ids.includes(x.client_id) && !x.revoked_at); if (!g) return;
  const cur = g.can_delete ? 3 : g.can_write ? 2 : 1;
  const set = async (lvl) => {
    if (lvl === cur) return;
    try {
      // Only ever lowers: an older registration of the same app that had less keeps what it had
      for (const x of CONN.grants.filter((y) => ids.includes(y.client_id) && !y.revoked_at)) {
        const row = { can_read: true, can_write: x.can_write && lvl >= 2, can_delete: x.can_delete && lvl >= 3 };
        await q(sb.from('shelf_mcp_grants').update(row).eq('user_id', S.me.id).eq('client_id', x.client_id).is('revoked_at', null));
        Object.assign(x, row);
      }
      toast(`${label} can now ${lvl === 1 ? 'only read your Drive' : 'read and change files, but not delete'}`); drawSettings();
    } catch (e) { fail(e, `Couldn’t change ${label}’s access`); loadConnections(); }
  };
  openMenu(b, [{ head: 'What it can do' },
    { label: 'Read only', check: cur === 1, hint: 'List, search, read', run: () => set(1) },
    { label: 'Read and write', check: cur === 2, disabled: cur < 2, hint: cur < 2 ? 'Reconnect to raise' : 'Create, rename, move', run: () => set(2) },
    { label: 'Read, write and delete', check: cur === 3, disabled: cur < 3, hint: cur < 3 ? 'Reconnect to raise' : 'Also Trash and delete', run: () => set(3) }]);
}
// The account's email (one for Daylight and Shelf). Supabase emails a link to confirm the change; once it's
// opened the new address shows in all three apps right away (account_profiles follows auth.users.email).
function emailDialog() {
  openDialog({ title: 'Change email', body: `<p>You sign in to Shelf and Daylight with this address. We’ll email a link to confirm it; nothing changes until you open it.</p>
    <label class="field-l" for="ne1">New email</label><input id="ne1" class="inp" type="email" autocomplete="email" placeholder="${esc(S.me.email)}"><div class="err" id="ne-err" role="alert"></div>`,
    foot: '<button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok disabled>Send link</button>',
    onMount: (d, close) => {
      const a = d.querySelector('#ne1'), ok = d.querySelector('[data-ok]'), err = d.querySelector('#ne-err');
      const val = () => a.value.trim().toLowerCase();
      const chk = () => { ok.disabled = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val()) || val() === String(S.me.email || '').toLowerCase(); err.textContent = ''; };
      a.oninput = chk; setTimeout(() => a.focus(), 30);
      ok.onclick = async () => {
        ok.disabled = true;
        try { const { error } = await sb.auth.updateUser({ email: val() }, { emailRedirectTo: location.origin + location.pathname }); if (error) throw error; close(); toast(`Check ${val()} for a link to confirm the change`); }
        catch (e) { err.textContent = authMsg(e); chk(); }
      };
    } });
}
function passwordDialog() {
  openDialog({ title: 'Change password', body: `<label class="field-l" for="np1">New password</label><input id="np1" class="inp" type="password" autocomplete="new-password" minlength="8" placeholder="At least 8 characters">
    <label class="field-l" for="np2">Type it again</label><input id="np2" class="inp" type="password" autocomplete="new-password" minlength="8"><div class="err" id="np-err" role="alert"></div>`,
    foot: '<button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-ok disabled>Change password</button>',
    onMount: (d, close) => {
      const a = d.querySelector('#np1'), b2 = d.querySelector('#np2'), ok = d.querySelector('[data-ok]'), err = d.querySelector('#np-err');
      const chk = () => { ok.disabled = a.value.length < 8 || a.value !== b2.value; err.textContent = b2.value && a.value !== b2.value ? 'The passwords don’t match' : ''; };
      a.oninput = b2.oninput = chk; setTimeout(() => a.focus(), 30);
      ok.onclick = async () => { ok.disabled = true; try { const { error } = await sb.auth.updateUser({ password: a.value }); if (error) throw error; close(); toast('Password changed'); } catch (e) { err.textContent = authMsg(e); chk(); } };
    } });
}
// Export everything: Drive keeps its folders, Photos keeps every photo and video (Live Photo motion included) plus an
// Albums folder with each album's photos. Built in the browser from your own files; nothing is changed on the server.
const exportSize = () => every().filter((x) => mine(x) && x.type === 'file' && live(x)).reduce((a, x) => a + (x.size || 0), 0);
let EXPORTING = false;
async function exportAll(btn) {
  if (EXPORTING) return; const total = exportSize();
  if (total > 2 * GB) return toast('Your library is over 2 GB, too big to zip in the browser. Download folders one by one for now.');
  EXPORTING = true; if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
  const root = 'Shelf export/', entries = [{ name: root, data: new Uint8Array(0) }, { name: root + 'Drive/', data: new Uint8Array(0) }, { name: root + 'Photos/', data: new Uint8Array(0) }];
  const used = new Set(); const uniq = (n) => { let nm = n, k = 1; while (used.has(nm)) { const i = n.lastIndexOf('.'); nm = i > n.lastIndexOf('/') ? `${n.slice(0, i)} (${k})${n.slice(i)}` : `${n} (${k})`; k++; } used.add(nm); return nm; };
  const clean = (n) => dlName(n); const jobs = [];
  const walk = (id, prefix) => kids(id).filter((k) => !k.trashed && mine(k)).sort((a, b) => a.name.localeCompare(b.name)).forEach((k) => { if (k.type === 'folder') { const d = uniq(prefix + clean(k.name) + '/'); entries.push({ name: d, data: new Uint8Array(0) }); walk(k.id, d); } else jobs.push({ x: k, name: uniq(prefix + clean(k.name)) }); });
  walk('root', root + 'Drive/');
  const ps = allPhotos().filter((x) => mine(x) && live(x)).sort((a, b) => a.name.localeCompare(b.name)); const pName = new Map();
  ps.forEach((x) => { const n = uniq(root + 'Photos/' + clean(x.name)); pName.set(x.id, n); jobs.push({ x, name: n }); });
  const albums = S.albums.filter(ownAlbum); const links = [];
  if (albums.length) { entries.push({ name: uniq(root + 'Photos/Albums/'), data: new Uint8Array(0) }); albums.forEach((a) => { const d = uniq(root + 'Photos/Albums/' + clean(a.name) + '/'); entries.push({ name: d, data: new Uint8Array(0) }); a.photos.map(it).filter((x) => x && live(x)).forEach((x) => links.push({ id: x.id, name: uniq(d + clean(x.name)) })); }); }
  toast(`Preparing your export · ${plural(jobs.length, 'file')}, ${fmtSize(total)}`);
  const data = new Map(); let skipped = 0, done = 0;
  try {
    for (const j of jobs) {
      try { const buf = new Uint8Array(await (await fetchObject(j.x)).arrayBuffer()); data.set(j.x.id, buf); entries.push({ name: j.name, data: buf }); } catch (e) { skipped++; }
      done++; if (btn && btn.isConnected) btn.textContent = `${Math.round(done / jobs.length * 100)}%`;
    }
    links.forEach((l) => { if (data.has(l.id)) entries.push({ name: l.name, data: data.get(l.id) }); }); // album copies reuse the same bytes
    saveBlob(makeZip(entries), 'Shelf export.zip');
    toast(skipped ? `Exported “Shelf export.zip” · ${plural(skipped, 'file')} couldn’t be read and were left out` : 'Exported “Shelf export.zip”');
  } catch (e) { fail(e, 'Couldn’t make the export'); }
  EXPORTING = false; if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = `${ic('download')}Export all`; }
}
// Trash retention (Settings → Storage, off unless you turn it on): items that have been in Trash longer than you
// chose are deleted forever when Shelf opens. Only your own items, only ones already in Trash.
async function autoEmptyTrash() {
  const days = Number(CFG.trashDays) || 0; if (days <= 0 || !UI.loaded) return;
  const cut = Date.now() - days * 864e5;
  const old = trashList().filter((x) => x.trashedAt && x.trashedAt < cut);
  if (!old.length) return;
  try { await purgeMany(old); render(); refreshUsage(); toast(`Emptied ${plural(old.length, 'item')} that had been in Trash over ${days} days`); } catch (e) { console.warn('auto-empty trash', e); sync(); }
}

// ---------- OAuth consent (Daylight's AI access popup, for Shelf) ----------
// Daylight, Shelf and Letter share one Supabase project with one consent address, Daylight's. That address asks the server which
// app a request is for (mcp_consent_app) and sends Shelf's here as ?oauth_consent=1&authorization_id=… before drawing anything.
// Allow access writes the grant row the MCP function checks on every tool call, then approves; Cancel grants nothing.
const OAUTH_KEY = 'shelf.oauthConsent';
let consentFor = ''; // the app asking for access, while its popup is open (the tab's title)
(function captureConsent() {
  const p = new URLSearchParams(location.search); const id = p.get('authorization_id');
  if (id && (p.has('oauth_consent') || /\/oauth\/consent\/?$/.test(location.pathname))) sessionStorage.setItem(OAUTH_KEY, id);
})();
const SHELF_TILE = `<span class="ai-tile shelf" role="img" aria-label="Shelf">${logoMark()}</span>`;
async function maybeConsent() {
  const id = sessionStorage.getItem(OAUTH_KEY); if (!id) return;
  sessionStorage.removeItem(OAUTH_KEY);
  const problem = (msg) => openDialog({ title: 'Unable to authorize', body: `<p>${esc(msg)}</p><p>Start the connection again from your assistant.</p>`, foot: '<button class="btn primary" data-cancel>OK</button>' });
  let info = {}; try { const r = await sb.rpc('mcp_consent_app', { p_authorization_id: id }); info = (!r.error && r.data) || {}; } catch (e) {}
  const home = { daylight: 'https://calendar.joeynatale.com/dashboard/', letter: 'https://mail.joeynatale.com/' }[info.app];
  if (home) return location.replace(`${home}?oauth_consent=1&authorization_id=${encodeURIComponent(id)}`);
  let d, ready = null;
  try { const r = await sb.auth.oauth.getAuthorizationDetails(id); if (r.error) throw r.error; d = r.data; if (!d) throw Error('Authorization request not found'); }
  catch (e) { return problem(errMsg(e)); }
  if (!('authorization_id' in d)) {
    // Supabase approved an assistant it already knows. If that approval was for another app, Shelf still has to ask.
    if (!d.redirect_url) return problem('The request had nowhere to return to.');
    let has = true; if (info.client_id) { try { has = !!(await q(sb.from('shelf_mcp_grants').select('client_id').eq('client_id', info.client_id).is('revoked_at', null).maybeSingle())); } catch (e) { return problem(errMsg(e)); } }
    if (has) return location.assign(d.redirect_url);
    ready = d.redirect_url; d = { client: { id: info.client_id, name: info.client_name }, redirect_uri: info.redirect_uri };
  }
  const cid = String((d.client && (d.client.id || d.client.client_id)) || '');
  if (!cid) return problem('The requesting app could not be identified.');
  const name = String((d.client && (d.client.name || d.client.client_name)) || 'Unknown application').slice(0, 80);
  let host = 'Unspecified redirect'; try { host = new URL(d.redirect_uri).host; } catch (e) {}
  let pref = {};
  try { pref = (await q(sb.from('shelf_mcp_grants').select('can_read,can_write,can_delete').eq('client_id', cid).is('revoked_at', null).maybeSingle())) || {}; } catch (e) {}
  const perm = { read: pref.can_read !== false, write: !!pref.can_write, del: !!pref.can_delete };
  const ai = aiFor(name);
  let done = false;
  const sw = (k, label, sub, extra = '') => `<div class="grant"><div class="k"><b>${label}${extra}</b><span>${sub}</span></div><button class="tog ${perm[k] ? 'on' : ''}" role="switch" aria-checked="${perm[k]}" data-p="${k}" aria-label="${label}"></button></div>`;
  consentFor = name; setTitle();
  openDialog({ title: 'Authorize connected application', cls: 'consent',
    body: `<div class="oc-logos">${aiTile(ai, false, name)}<span class="oc-swap">${ic('chevR')}</span>${SHELF_TILE}</div>
      <h3 class="oc-h">${esc(name)} wants to access your Shelf account</h3>
      <p class="oc-redirect">Requesting app: ${esc(host)}</p>
      <div class="oc-account">${meAv('s40')}<span><small>Signed in as</small><b>${esc(S.me.name)}</b><span>${esc(S.me.email)}</span></span></div>
      <p class="oc-allow">This will allow ${esc(name)} to</p>
      <div class="oc-perms">${sw('read', 'Read my files and photos', 'See, search and open the files and folders in your Drive.')}${sw('write', 'Add and change files', 'Create folders, upload any file up to 100 MB, rename, move, star, and restore items from Trash.')}${sw('del', 'Delete files', 'Move items to Trash, and permanently delete items that are already in Trash.', ' <span class="oc-sensitive">Sensitive</span>')}</div>
      <p class="oc-summary" id="oc-sum"></p><div class="err" id="oc-err" role="alert"></div>
      <div class="oc-actions"><button class="btn ghost" data-deny>Cancel</button><button class="btn primary" data-allow>Allow access</button></div>
      <p class="oc-foot">You can disconnect ${esc(name)} from your Shelf account at any time.</p>
      <p class="oc-foot oc-switch">Logged in as ${esc(S.me.email)} · <button type="button" class="link-btn" data-switch>Switch accounts</button></p>`,
    onClose: () => { consentFor = ''; setTitle(); if (!done && !ready) sb.auth.oauth.denyAuthorization(id).catch(() => {}); },
    onMount: (dl, close) => {
      dl.previousElementSibling.onclick = null; // a stray click outside doesn't answer the request
      const allow = dl.querySelector('[data-allow]'), deny = dl.querySelector('[data-deny]'), err = dl.querySelector('#oc-err');
      const sync = () => {
        dl.querySelectorAll('[data-p]').forEach((b) => { b.classList.toggle('on', perm[b.dataset.p]); b.setAttribute('aria-checked', perm[b.dataset.p]); });
        const allowed = [perm.read && 'see and read your files and photos', perm.write && 'create folders, upload files, and rename, move and star items', perm.del && 'move items to Trash and permanently delete them from Trash'].filter(Boolean);
        dl.querySelector('#oc-sum').textContent = allowed.length ? `If you allow access, ${name} can ${allowed.join(', and ')}.` : 'No access is selected. Turn on Read to let this connection use Shelf.';
        allow.disabled = !perm.read;
      };
      dl.querySelector('.oc-perms').onclick = (e) => {
        const b = e.target.closest('[data-p]'); if (!b) return; const k = b.dataset.p; perm[k] = !perm[k];
        if (k === 'read' && !perm.read) { perm.write = false; perm.del = false; }
        if (k === 'write') { if (perm.write) perm.read = true; else perm.del = false; }
        if (k === 'del' && perm.del) { perm.write = true; perm.read = true; }
        sync();
      };
      sync();
      // The request waits in this tab while the other account signs in
      dl.querySelector('[data-switch]').onclick = async () => { done = true; sessionStorage.setItem(OAUTH_KEY, id); close(); try { const r = await sb.auth.signOut({ scope: 'local' }); if (r.error) throw r.error; } catch (e) { fail(e, 'Couldn’t sign out'); } };
      allow.onclick = async () => {
        allow.disabled = deny.disabled = true; err.textContent = '';
        try {
          await q(sb.from('shelf_mcp_grants').upsert({ user_id: S.me.id, client_id: cid, client_name: name, can_read: perm.read, can_write: perm.write, can_delete: perm.del, revoked_at: null, granted_at: new Date().toISOString() }, { onConflict: 'user_id,client_id' }));
          // Connecting again replaces this app's earlier registrations' access: none of them keeps more than was just allowed
          const same = (await q(sb.from('shelf_mcp_grants').select('client_id,client_name,can_write,can_delete').eq('user_id', S.me.id).neq('client_id', cid).is('revoked_at', null))).filter((x) => (x.client_name || '').trim().toLowerCase() === name.trim().toLowerCase());
          for (const x of same) if ((x.can_write && !perm.write) || (x.can_delete && !perm.del)) await q(sb.from('shelf_mcp_grants').update({ can_write: x.can_write && perm.write, can_delete: x.can_delete && perm.del }).eq('user_id', S.me.id).eq('client_id', x.client_id));
          const r = ready ? { data: { redirect_url: ready } } : await sb.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }); if (r.error) throw r.error;
          if (!r.data || !r.data.redirect_url) throw Error('Approval did not return a client redirect');
          done = true; CONN.loaded = false;
          dl.querySelector('.dlg-b').innerHTML = `<div class="oc-logos">${aiTile(ai, false, name)}</div><h3 class="oc-h">${esc(name)} is connected</h3><p class="oc-redirect">Returning you to ${esc(name)}…</p>`;
          location.assign(r.data.redirect_url);
        } catch (e) { err.textContent = errMsg(e) || 'Authorization failed'; allow.disabled = !perm.read; deny.disabled = false; }
      };
      deny.onclick = async () => {
        if (ready) return close();
        allow.disabled = deny.disabled = true;
        try {
          const r = await sb.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true }); if (r.error) throw r.error; done = true;
          if (r.data && r.data.redirect_url) { dl.querySelector('.dlg-b').innerHTML = `<h3 class="oc-h">Access was not allowed</h3><p class="oc-redirect">Returning you to ${esc(name)}…</p>`; location.assign(r.data.redirect_url); }
          else close();
        } catch (e) { err.textContent = errMsg(e) || 'Unable to deny'; allow.disabled = !perm.read; deny.disabled = false; }
      };
    } });
}

// ---------- Global events ----------
// A hover action counts as clicked only once it is actually showing
function shownEnough(el) { let o = 1; for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.visibility === 'hidden') return false; o *= parseFloat(cs.opacity); } return o > .85; }
const ACT = {
  side: () => document.body.classList.toggle('side-open'),
  rail: (b) => setRail(b.dataset.v === '1'),
  layout: (b) => { UI.layout = b.dataset.v; renderContent(); },
  'new-folder': () => newFolder(),
  upload: (b) => uploadMenu(b),
  more: (b) => itemMenu(b.dataset.id, b),
  toggle: (b) => { const id = b.dataset.id; if (searching() || UI.route.view !== 'drive') { UI.expanded.add(id); return go(id === 'root' ? '#/drive' : '#/drive/' + id); } UI.expanded.has(id) ? UI.expanded.delete(id) : UI.expanded.add(id); renderSide(); },
  settings: (b) => openSettings(b.dataset.sec),
  apps: (b) => appsMenu(b),
  // Account menu, as in Daylight: above the profile row. Other apps live in the switcher at the top of the sidebar.
  profile: (b) => openMenu(b, [{ who: { name: S.me.name, email: S.me.email } }, { sep: true }, { label: 'Settings', icon: 'gear', run: () => openSettings('profile') },
    { sep: true },
    { label: 'Log out', icon: 'signout', danger: true, run: signOut }], { acct: true }),
  'upload-photos': () => pickPhotos(curAlbum()),
  'new-menu': (b) => openMenu(b, [{ head: `In ${folderLabel(uploadTarget())}` }, { label: 'New folder', icon: 'folderPlus', run: () => newFolder() }, { sep: true }, { label: 'Upload files', icon: 'upload', run: () => $('#pick-files').click() }, { label: 'Upload folder', icon: 'drive', run: () => $('#pick-folder').click() }]),
  'sort-menu': (b) => openMenu(b, [{ head: 'Sort by' }, ...[['name', 'Name'], ['date', 'Date ' + dateWord().toLowerCase()], ['size', 'Size']].map(([k, l]) => ({ label: l, check: UI.sort.key === k, run: () => { if (UI.sort.key !== k) { UI.sort.key = k; UI.sort.dir = k === 'name' ? 1 : -1; } renderContent(); } })), { sep: true }, { label: 'Ascending', icon: 'chevU', check: UI.sort.dir > 0, run: () => { UI.sort.dir = 1; renderContent(); } }, { label: 'Descending', icon: 'chevD', check: UI.sort.dir < 0, run: () => { UI.sort.dir = -1; renderContent(); } }]),
  sort: (b) => { const k = b.dataset.k; if (UI.sort.key === k) UI.sort.dir *= -1; else { UI.sort.key = k; UI.sort.dir = k === 'name' ? 1 : -1; } renderContent(); },
  restore: (b) => restore(b.dataset.id),
  forever: (b) => forever(b.dataset.id),
  'empty-trash': () => emptyTrash(),
  'clear-search': () => endSearch(),
  'sf-lib': (b) => openMenu(b, [['all', 'Drive and Photos'], ['drive', 'Drive'], ['photos', 'Photos']].map(([v, l]) => ({ label: l, check: SF.lib === v, run: () => { SF.lib = v; sfChanged(); } }))),
  'sf-type': (b) => openMenu(b, SF_TYPES.map(([v, l]) => ({ label: l, check: SF.type === v, run: () => { SF.type = v; sfChanged(); } }))),
  'sf-date': (b) => openMenu(b, SF_DATES.map(([v, l]) => ({ label: l, check: SF.date === v, run: () => { SF.date = v; sfChanged(); } }))),
  'sf-starred': () => { SF.starred = !SF.starred; sfChanged(); },
  'sf-reset': () => { SF = SF_DEF(); sfChanged(); },
  pick: (b) => { UI.selMode = true; toggleSel(b.dataset.id); },
  'sel-clear': () => { UI.sel.clear(); syncSel(); },
  'sel-mode': () => { if (selecting()) UI.sel.clear(); else UI.selMode = true; syncSel(); },
  'sel-all': () => { const ids = selectable(); if (ids.every((id) => UI.sel.has(id))) ids.forEach((id) => UI.sel.delete(id)); else ids.forEach((id) => UI.sel.add(id)); syncSel(); },
  'sel-album': (b) => albumMenu(b, [...UI.sel]),
  'sel-dl': () => { const ids = [...UI.sel], a = UI.route.tab === 'album' && albumOf(UI.route.album); downloadMany(ids.map(it), a ? `${a.name} (${ids.length})` : `Shelf photos (${ids.length})`); },
  'dup-select': () => { UI.selMode = true; UI.sel.clear(); UI.selMode = true; photoMeta().groups.forEach((g) => g.filter(live).slice(1).forEach((x) => UI.sel.add(x.id))); syncSel(); },
  'sel-fav': async () => {
    const xs = [...UI.sel].map(it).filter(mine); const allFav = xs.every((x) => x.starred); UI.sel.clear();
    xs.forEach((x) => { x.starred = !allFav; }); render();
    try { await q(sb.from('shelf_files').update({ starred: !allFav }).in('id', xs.map((x) => x.id))); toast(allFav ? `Removed ${xs.length} from Starred` : `Added ${xs.length} to Starred`); }
    catch (e) { xs.forEach((x) => { x.starred = allFav; }); render(); fail(e, 'Couldn’t save'); }
  },
  'sel-del': async () => {
    const xs = [...UI.sel].map(it).filter(mine); UI.sel.clear(); const at = new Date().toISOString();
    xs.forEach((x) => { x.trashed = true; x.trashedAt = Date.now(); }); render();
    const undo = async () => { xs.forEach((x) => { x.trashed = false; }); render(); try { await q(sb.from('shelf_files').update({ trashed_at: null }).in('id', xs.map((x) => x.id))); } catch (e) { fail(e, 'Couldn’t restore'); sync(); } };
    try { await q(sb.from('shelf_files').update({ trashed_at: at }).in('id', xs.map((x) => x.id))); toast(`Moved ${xs.length} ${xs.length === 1 ? 'photo' : 'photos'} to Trash`, undo); }
    catch (e) { xs.forEach((x) => { x.trashed = false; }); render(); fail(e, 'Couldn’t move to Trash'); }
  },
  'sel-unalbum': () => { const a = albumOf(UI.route.album); const ids = [...UI.sel]; UI.sel.clear(); removeFromAlbum(a, ids); },
  'new-album': () => newAlbum(),
  reload: () => location.reload(),
  'album-add': (b) => openMenu(b, [{ label: 'Upload from this device', icon: 'upload', run: () => pickPhotos(b.dataset.id) }, { label: 'Choose from Photos', icon: 'photos', run: () => addPhotosDialog(b.dataset.id) }]),
  'album-upload': (b) => pickPhotos(b.dataset.id),
  star: (b) => star(b.dataset.id),
  'album-star': (b) => starAlbum(b.dataset.id),
  'share-item': (b) => shareDialog(b.dataset.id),
  'album-share': (b) => { const a = albumOf(b.dataset.id); if (a) shareDialog(a); },
  'album-menu': (b) => albumActions(b.dataset.id, b),
  'album-pick': (b) => addPhotosDialog(b.dataset.id),
};
document.addEventListener('click', (e) => {
  if (menuEl && !e.target.closest('.menu') && menuEl._ev !== e) {
    const onTrigger = menuEl._anchor && menuEl._anchor.contains(e.target);
    const sw = menuEl._anchor && menuEl._anchor.matches('.app-switch') ? menuEl._anchor : null;
    closeMenu();
    if (sw && sw.isConnected && !e.target.closest('input, textarea, select')) sw.focus({ preventScroll: true }); // clicking away hands focus back to the brand
    if (onTrigger) { e.preventDefault(); e.stopPropagation(); return; } // second click on the trigger just closes it
  }
  if (e.target.closest('#layer, .menu, #uploads')) return;
  let a = e.target.closest('[data-act]');
  if (a && a.matches('.star-btn') && !shownEnough(a)) a = null;
  if (a && ACT[a.dataset.act]) { e.preventDefault(); e.stopPropagation(); return ACT[a.dataset.act](a, e); }
  const g = e.target.closest('[data-go]');
  if (g) { if (searching()) { UI.q = ''; SF = SF_DEF(); $('#q').value = ''; } return go(g.dataset.go); }
  const ph = e.target.closest('[data-photo]');
  if (ph) {
    const id = ph.dataset.photo;
    if (selecting() && ph.querySelector('.pick')) return toggleSel(id);
    const list = UI.route.view === 'starred' ? sorted(starredPhotos()) : photoList(UI.route); return openViewer(list.map((x) => x.id), list.findIndex((x) => x.id === id), { album: UI.route.tab === 'album' ? UI.route.album : null });
  }
  const o = e.target.closest('[data-open]');
  if (o) openItem(o.dataset.open);
});
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('#layer')) return;
  const t = e.target.closest('[data-ctx]'); if (!t) return;
  e.preventDefault();
  if (t.dataset.photo) { const x = it(t.dataset.ctx); return openMenu({ x: e.clientX, y: e.clientY }, [
    { label: 'Open', icon: 'eye', run: () => t.click() }, { label: x.starred ? 'Remove from Starred' : 'Add to Starred', icon: 'star', run: () => star(x.id) },
    { label: 'Add to album', icon: 'album', run: () => albumMenu({ x: e.clientX, y: e.clientY }, [x.id]) }, { label: 'Share', icon: 'share', hint: shareHint(x), run: () => shareDialog(x.id) },
    { label: 'Download', icon: 'download', run: () => download(x.id) }, { sep: true }, { label: 'Move to Trash', icon: 'trash', danger: true, run: () => trash(x.id) }]); }
  itemMenu(t.dataset.ctx, { x: e.clientX, y: e.clientY });
});
document.addEventListener('keydown', (e) => {
  const topViewer = V && layers[layers.length - 1] && layers[layers.length - 1].viewer;
  if (menuEl && /^(ArrowDown|ArrowUp|Home|End|Tab)$/.test(e.key)) {
    const its = [...menuEl.querySelectorAll('.mi:not(:disabled)')]; if (!its.length) return;
    if (e.key === 'Tab') { const a = menuEl._anchor; closeMenu(); if (a && a.isConnected && a.focus) a.focus({ preventScroll: true }); return; } // Tab leaves the menu and moves on from its trigger
    e.preventDefault(); const i = its.indexOf(document.activeElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? its.length - 1 : e.key === 'ArrowDown' ? (i + 1) % its.length : (i <= 0 ? its.length - 1 : i - 1);
    its[n].focus({ preventScroll: true }); return;
  }
  if (e.key === 'Escape' && menuEl) { const a = menuEl._anchor; closeMenu(); if (a && a.isConnected && a.focus) a.focus({ preventScroll: true }); return; }
  if (topViewer && !menuEl && V.pdf && V.pdf.key(e)) return; // the PDF viewer's own keys (pages, zoom, search)
  if (topViewer && !menuEl && V.video && V.video.root.isConnected && V.video.key(e)) return; // the video player's keys
  if (e.key === 'Escape') {
    if (menuEl) return closeMenu();
    if (layers.length) return layers[layers.length - 1].close();
    if (document.body.classList.contains('side-open')) return document.body.classList.remove('side-open');
    if (selecting()) { UI.sel.clear(); return syncSel(); }
  }
  if (V && layers[layers.length - 1] && layers[layers.length - 1].viewer) { if (e.key === 'ArrowLeft') stepViewer(-1); if (e.key === 'ArrowRight') stepViewer(1); }
  if (e.key === '/' && !e.target.closest('input, textarea') && !layers.length) { e.preventDefault(); $('#q').focus(); }
  if (e.key === 'Enter' && e.target.matches('[role="button"]:not(button)')) e.target.click();
});
document.addEventListener('scroll', (e) => { if (menuEl && !(e.target.closest && e.target.closest('.menu'))) closeMenu(); }, true);
addEventListener('resize', closeMenu);
document.addEventListener('error', (e) => { const t = e.target; if (t.tagName !== 'IMG') return; t.classList.add('broken', 'loaded'); if (t.closest('.v-stage')) viewerFallback(t); }, true);
function imgReady(im) {
  if (im.dataset.fid && im.matches('.thumb img, .ph img, .cover img, img.mini-img') && !im.classList.contains('doc-th')) analyze(im);
  if (im.dataset.fid && THUMBS.has(im.dataset.fid)) SEEN.add(im.dataset.fid);
  if (im.dataset.fid && im.naturalWidth && !RATIO.has(im.dataset.fid)) RATIO.set(im.dataset.fid, im.naturalWidth / im.naturalHeight);
  im.classList.add('loaded');
}
document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') imgReady(e.target); }, true);
// Images that finished before the listener saw them (cache) still get marked
new MutationObserver(() => { $$('#content img:not(.loaded), #layer img:not(.loaded)').forEach((im) => { if (im.complete && im.naturalWidth) imgReady(im); }); }).observe(document.body, { childList: true, subtree: true });
// The files area's scrollbar shows while scrolling, then fades away
{ let st = null; const c = $('#content'); c.addEventListener('scroll', () => { c.classList.add('scrolling'); clearTimeout(st); st = setTimeout(() => c.classList.remove('scrolling'), 900); }, { passive: true }); }
$('#side-scrim').onclick = () => document.body.classList.remove('side-open');
addEventListener('hashchange', onHash);

// ---------- Account: sign in, reset password, sign out (no sign-up: accounts are made in the Supabase dashboard) ----------
const BRAND = `<span class="brand-tile" aria-hidden="true">${logoMark()}</span>`;
const G_IC = '<svg class="svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.6-3.9 2.6-6.5z"/><path d="M12 21c2.4 0 4.4-.8 5.9-2.2L15 16.5c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.6-5-3.7H4v2.3A9 9 0 0 0 12 21z"/><path d="M7 13.7a5.4 5.4 0 0 1 0-3.4V8H4a9 9 0 0 0 0 8z"/><path d="M12 6.6c1.3 0 2.5.5 3.4 1.3L18 5.4A9 9 0 0 0 4 8l3 2.3c.7-2.1 2.7-3.7 5-3.7z"/></svg>';
const LINK_KEY = 'shelf.pendingLink';
let AUTH = null;
function authMsg(e) {
  const m = errMsg(e);
  // Supabase gives the same answer for a wrong password and an unknown email, on purpose, so nobody can probe which emails have accounts
  if (/invalid login credentials/i.test(m)) return 'That email and password don’t match an account. Check the password, or that this email has an account.';
  if (/email not confirmed/i.test(m)) return 'This account isn’t confirmed yet. Ask the Shelf owner to confirm it, or open the confirmation email, then sign in.';
  if (/user is banned|banned/i.test(m)) return 'This account has been turned off. Ask the Shelf owner.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return 'Shelf accounts are created by the owner. Ask them for one.';
  if (/failed to fetch|network/i.test(m)) return 'Can’t reach Shelf. Check your connection and try again.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  return m;
}
// Sign-in screen: Daylight's layout and auth setup (same Supabase project, same account). Form on the left, one quiet picture
// on the right; switching between sign in / reset / new password only replaces the form, never the shell.
// Private app: no sign-up anywhere. Google sign-in goes through Supabase (signInWithOAuth, PKCE); the provider's on/off state
// is read from the project's public /auth/v1/settings first, so a provider that isn't set up says so instead of an error page.
const G_COLOR = '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-5.9-2.1-6.8-5l-3.9 3C3.3 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-3.9-3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l3.9-3z"/><path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l3.9 3c.9-2.8 3.6-4.9 6.8-4.9z"/></svg>';
const OAUTH_PENDING = 'shelf.oauthPending';
const AUTH_MARK = `<span class="auth-mark-img" aria-hidden="true">${logoMark()}</span>`;
let authFlash = '';
// A Google round trip that failed or was abandoned comes back here with a plain message; the form stays usable.
(function oauthReturn() {
  try {
    const qs = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.replace(/^#/, ''));
    const failed = !!(qs.get('error') || h.get('error') || qs.get('error_code') || h.get('error_code'));
    const pending = sessionStorage.getItem(OAUTH_PENDING), ok = !!(qs.get('code') || h.get('access_token'));
    if (pending) sessionStorage.removeItem(OAUTH_PENDING);
    if (failed) history.replaceState(null, '', location.pathname);
    if (failed || (pending && !ok)) authFlash = 'Google sign-in didn’t go through. Try again, or use your email and password.';
  } catch (e) {}
})();
async function providerOn(name) {
  try { const r = await fetch(`${SB_URL}/auth/v1/settings`, { headers: { apikey: SB_KEY } }); if (!r.ok) return true; const j = await r.json(); return !j || !j.external || j.external[name] !== false; }
  catch (e) { return true; }
}
const passkeyOk = () => !!(window.PublicKeyCredential && sb.auth && typeof sb.auth.signInWithPasskey === 'function');
function authArt() {
  const rows = [62, 44, 54].map((w, i) => `<div class="auth-art-row"><span class="auth-art-fold${i === 0 ? ' on' : ''}">${ic('drive')}</span><span class="auth-art-bar" style="width:${w}%"></span></div>`).join('');
  const tiles = Array.from({ length: 8 }, (_, i) => `<div class="auth-art-tile${i === 2 ? ' on' : ''}"></div>`).join('');
  return `<div class="auth-art"><div class="auth-art-float"><div class="auth-art-card"><p class="auth-art-label">Drive</p>${rows}<p class="auth-art-label">Photos</p><div class="auth-art-grid">${tiles}</div></div></div>
    <p class="auth-art-tag"><b>Your Drive and Photos, one calm place.</b><span>Files, folders and photos, private to you. One account with Daylight.</span></p></div>`;
}
function authPill(id, label, input, eye) {
  return `<div class="auth-field"><div class="auth-pill" data-pill-for="${id}"><label class="auth-pill-label" for="${id}">${label}</label>${input}${eye ? `<button type="button" class="auth-eye" data-eye="${id}" aria-label="Show password" title="Show password">${ic('eye')}</button>` : ''}</div></div>`;
}
function authInner(mode, note) {
  const flash = (txt, kind = 'error') => txt ? `<div class="auth-msg is-${kind}" role="${kind === 'error' ? 'alert' : 'status'}"><span class="m-ic">${ic(kind === 'error' ? 'info' : 'check')}</span><span>${esc(txt)}</span></div>` : '';
  const head = (h, sub) => `<div class="auth-mark">${AUTH_MARK}</div><h1 class="auth-headline">${h}</h1>${sub ? `<p class="auth-subline">${esc(sub)}</p>` : ''}`;
  const email = authPill('au-email', 'Email', '<input class="auth-pill-input" id="au-email" type="email" autocomplete="email" inputmode="email" placeholder="Email address" required>');
  if (mode === 'sent') return head('Check your email') + `<div class="auth-sent"><span class="auth-sent-ic">${ic('check')}</span><p>${esc(note)}</p></div><button type="button" class="auth-primary" data-mode="in">Back to sign in</button>`;
  if (mode === 'nomember') return head('No Shelf here yet', '') + `<div class="auth-sent"><p>You’re signed in as <b>${esc(note)}</b>, but this account doesn’t have a Shelf. Ask the Shelf owner, or sign in with a different account.</p></div><button type="button" class="auth-primary" data-signout>Sign out</button>`;
  if (mode === 'reset') return head('Forgot password?', 'Enter the email for your account and we’ll send you a link to reset it.') + `<div class="auth-fields">${email}</div><div class="auth-err" id="au-err" role="alert"></div><button type="submit" class="auth-primary">Send reset link</button><div class="auth-back-row"><button type="button" class="auth-back" data-mode="in">Back to sign in</button></div>`;
  if (mode === 'newpw') return head('Set a new password', 'At least 8 characters.') + `<div class="auth-fields">${authPill('au-pw', 'New password', '<input class="auth-pill-input" id="au-pw" type="password" autocomplete="new-password" minlength="8" placeholder="Create a new password" required>', true)}</div><div class="auth-err" id="au-err" role="alert">${esc(note)}</div><button type="submit" class="auth-primary">Save password</button>`;
  const linkNote = localStorage.getItem(LINK_KEY) ? 'Sign in to open the item that was shared with you.' : '';
  const f = note || authFlash; authFlash = '';
  return head('Sign in', linkNote) + `<div class="auth-fields">${email}${authPill('au-pw', 'Password', '<input class="auth-pill-input" id="au-pw" type="password" autocomplete="current-password" placeholder="Your password" required>', true)}</div>
    <div class="auth-err" id="au-err" role="alert"></div>
    <button type="submit" class="auth-primary">Log in</button>
    <div class="auth-forgot-row"><button type="button" class="auth-forgot" data-mode="reset">Forgot password?</button></div>
    ${flash(f)}
    <div class="auth-methods"><div class="auth-divider"><span>or</span></div><button type="button" class="auth-social" data-google><span class="auth-social-ic">${G_COLOR}</span><span>Continue with Google</span></button>${passkeyOk() ? `<button type="button" class="auth-social" data-passkey><span class="auth-social-ic">${ic('key')}</span><span>Use a passkey</span></button>` : ''}</div>`;
}
function showAuth(mode = 'in', note = '') {
  closeMenu(); layers.slice().reverse().forEach((l) => l.close());
  if (mode === 'loading') { showBoot(); return; }
  let first = false;
  if (!AUTH) {
    first = true;
    AUTH = document.createElement('div'); AUTH.className = 'signed-out auth-screen is-enter'; AUTH.setAttribute('role', 'dialog'); AUTH.setAttribute('aria-modal', 'true'); AUTH.setAttribute('aria-label', 'Sign in to Shelf');
    AUTH.innerHTML = `<section class="auth-form-panel"><div class="auth-topbar"><span class="auth-brand">${AUTH_MARK}<span class="auth-wordmark">Shelf</span></span><button type="button" class="auth-theme-btn" data-theme-toggle></button></div>
      <form class="auth-form-wrap" novalidate><div class="auth-form-inner"></div></form></section>
      <aside class="auth-visual-panel" aria-hidden="true"><span class="auth-visual-word">Shelf</span>${authArt()}</aside>`;
    document.body.appendChild(AUTH);
    const tb = AUTH.querySelector('[data-theme-toggle]');
    const paintTb = () => { const dk = document.documentElement.dataset.theme !== 'light'; tb.innerHTML = ic(dk ? 'sun' : 'moon'); tb.title = tb.ariaLabel = dk ? 'Switch to light theme' : 'Switch to dark theme'; };
    paintTb(); tb.onclick = () => { CFG.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; saveCfg(); applyCfg(CFG); paintTb(); };
    setTimeout(() => AUTH && AUTH.classList.remove('is-enter'), 900);
  }
  AUTH.dataset.mode = mode; setTitle();
  const f = AUTH.querySelector('form'), inner = AUTH.querySelector('.auth-form-inner');
  const keep = (AUTH.querySelector('#au-email') || {}).value || '';
  inner.innerHTML = authInner(mode, note);
  const em = AUTH.querySelector('#au-email'); if (em && keep) em.value = keep;
  const err = AUTH.querySelector('#au-err') || { textContent: '' };
  const btns = () => $$('.auth-primary, .auth-social', AUTH);
  const busy = (on) => btns().forEach((b) => { b.disabled = on; });
  AUTH.querySelectorAll('[data-pill-for]').forEach((p) => { p.onclick = (e) => { if (!e.target.closest('button')) p.querySelector('input').focus(); }; });
  AUTH.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => showAuth(b.dataset.mode); });
  AUTH.querySelectorAll('[data-eye]').forEach((b) => { b.onclick = () => { const i = AUTH.querySelector('#' + b.dataset.eye), show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.ariaLabel = b.title = show ? 'Hide password' : 'Show password'; b.classList.toggle('on', show); i.focus(); }; });
  const so = AUTH.querySelector('[data-signout]'); if (so) so.onclick = () => { busy(true); sb.auth.signOut().catch(() => {}).finally(() => busy(false)); };
  const gb = AUTH.querySelector('[data-google]');
  if (gb) gb.onclick = async () => {
    err.textContent = ''; busy(true);
    try {
      if (!(await providerOn('google'))) { busy(false); err.textContent = 'Google sign-in isn’t turned on yet. Use your email and password for now.'; return; }
      try { sessionStorage.setItem(OAUTH_PENDING, String(Date.now())); } catch (e) {}
      const m = location.hash.match(/^#\/s\/([^/]+)/); if (m) localStorage.setItem(LINK_KEY, decodeURIComponent(m[1]));
      await q(sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl() } }));
      setTimeout(() => { if (gb.isConnected) busy(false); }, 6000); // the browser is on its way to Google
    } catch (e) { busy(false); err.textContent = 'We couldn’t start Google sign-in. Please try again.'; }
  };
  const pk = AUTH.querySelector('[data-passkey]');
  if (pk) pk.onclick = async () => {
    err.textContent = ''; busy(true);
    try { const r = await sb.auth.signInWithPasskey(); if (r && r.error) throw r.error; busy(false); } // onAuthStateChange opens Shelf
    catch (e) {
      busy(false); const m = String(((e && e.name) || '') + ' ' + ((e && e.message) || '')).toLowerCase();
      err.textContent = /notallowed|abort|cancel|timed out/.test(m) ? 'Passkey sign-in was cancelled.' : /not enabled|disabled|not supported|unsupported/.test(m) ? 'Passkeys aren’t turned on yet.' : 'We couldn’t sign you in with that passkey. Try again or use your password.';
    }
  };
  f.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = '';
    if (mode === 'sent' || mode === 'nomember') return;
    const email = (AUTH.querySelector('#au-email') || {}).value?.trim().toLowerCase(), pw = (AUTH.querySelector('#au-pw') || {}).value || '';
    if (mode !== 'newpw' && !EMAIL_RE.test(email || '')) { err.textContent = 'Enter a valid email address'; return; }
    if (mode === 'newpw' && pw.length < 8) { err.textContent = 'Use at least 8 characters'; return; }
    if (mode === 'in' && !pw) { err.textContent = 'Enter your password'; return; }
    const btn = f.querySelector('[type=submit]'); busy(true); const lbl = btn.textContent; btn.textContent = 'One moment…';
    try {
      if (mode === 'in') { await q(sb.auth.signInWithPassword({ email, password: pw })); }
      else if (mode === 'reset') { await q(sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() })); return showAuth('sent', `If ${email} has an account, a link to reset the password is on its way. It can take a minute to arrive.`); }
      else if (mode === 'newpw') { await q(sb.auth.updateUser({ password: pw })); hideAuth(); toast('Password updated'); if (!UI.loaded) enterApp((await sb.auth.getUser()).data.user); }
    } catch (ex) { err.textContent = authMsg(ex); }
    if (btn.isConnected) { busy(false); btn.textContent = lbl; }
  };
  window.addEventListener('pageshow', () => { if (AUTH) busy(false); }, { once: true });
  setTimeout(() => { const i = AUTH && AUTH.querySelector('input'); if (i && !first) i.focus(); else if (i && matchMedia('(min-width: 900px)').matches) i.focus(); }, 30);
}
function hideAuth(now) { if (!AUTH) return; const a = AUTH; AUTH = null; if (now || calmMotion()) return a.remove(); a.classList.add('out'); setTimeout(() => a.remove(), 220); }
const recovering = () => !!AUTH && AUTH.dataset.mode === 'newpw';
async function signOut() {
  closeMenu(); layers.slice().reverse().forEach((l) => l.close());
  UI.uploads.forEach(cancelUpload); UI.uploads = []; drawUploads();
  try { await sb.auth.signOut(); } catch (e) { fail(e, 'Couldn’t sign out'); }
}
function clearData() {
  try { localStorage.removeItem(RECENT_KEY); } catch (e) {} closeSearchPop();
  stopLive(); unwatchAccountProfile(); profKnown = false;
  BLOBS.forEach((u) => URL.revokeObjectURL(u)); BLOBS.clear(); BSIZE.clear(); THUMBS.forEach((u) => URL.revokeObjectURL(u)); THUMBS.clear(); TH.clear(); thumbsOn = true; thumbsReady = false; resetThumbsKnown(); BF.first = []; BF.tried.clear(); clearTimeout(BF.t); TQ.length = 0; tPending.clear(); FIT.clear(); RATIO.clear(); try { localStorage.removeItem(FIT_KEY); } catch (e) {} if (S.me.avatarUrl && S.me.avatarUrl.startsWith('blob:')) URL.revokeObjectURL(S.me.avatarUrl); avatarKey = null; pending.clear(); PUB.list = null;
  S = { items: {}, albums: [], people: {}, me: { id: null, email: '', name: '' }, usage: { bytes: 0, quota: QUOTA } }; UI.loaded = false; UI.sel.clear(); closeViewer();
  $('#side').innerHTML = ''; $('#content').innerHTML = '';
  BANNER.cur = null; BANNER.owner = false; BANNER.admin = null; drawBanner();
  if (window.ShelfSmart) ShelfSmart.reset();
}
// The boot screen (logo + spinner, in index.html) covers the page until Shelf knows what to show, then fades out once.
function hideBoot() { const b = $('#boot'); if (!b || b.classList.contains('out')) return; b.classList.add('out'); setTimeout(() => b.remove(), 260); }
// Same account as last time on this device: paint the app right away with the cached name, storage and counts,
// and skeletons where the files go. Fresh data replaces them in place when it arrives.
function useBoot(id) {
  const c = BOOT && BOOT.uid === id && BOOT.name ? BOOT : null; if (!c) return false;
  S.me.name = c.name; if (!S.me.email) S.me.email = c.email || '';
  S.usage = { bytes: Number(c.bytes) || 0, quota: Number(c.quota) || QUOTA };
  if (c.avatarData && c.avatarKey) { S.me.avatarUrl = c.avatarData; avatarKey = c.avatarKey; }
  if (SYNC.uid === id && SYNC.view) applyView(SYNC.view);
  return true;
}
function warmStart() {
  const id = storedUid(); if (!id) return false;
  S.me = { id, email: '', name: '', warm: true };
  if (!useBoot(id)) { S.me = { id: null, email: '', name: '' }; return false; }
  // Nothing paints yet: the loading screen stays until Supabase confirms the session (enterApp), so a signed-out or
  // expired session never shows a glimpse of Drive. Your files from the last visit are read meanwhile, so the app
  // paints with them the moment sign-in is confirmed.
  WARM_SNAP = /^#\/(s|i)\//.test(location.hash) ? Promise.resolve(null) : snapLoad(id);
  return true;
}
let WARM_SNAP = null;
// Paints your files from this device's copy (true), or leaves the loading screen up until fresh data is here (false):
// never a skeleton page in between, so there is exactly one loading state.
async function paintWarm(id) {
  const snap = WARM_SNAP || (/^#\/(s|i)\//.test(location.hash) ? Promise.resolve(null) : snapLoad(id)); WARM_SNAP = null;
  const v = await Promise.race([snap, new Promise((r) => setTimeout(() => r(null), 600))]);
  if (!v || UI.loaded || S.me.id !== id) return false;
  try { applyData(JSON.parse(v.sig)); DATA.sig = v.sig; DATA.gen = WGEN; UI.snap = true; } catch (e) { return false; }
  // The photos on the first screen come with the page (they are on this device), behind the same loading screen
  await Promise.race([readyThumbs(firstPhotos(parseHash()).slice(0, 18)), new Promise((r) => setTimeout(r, 200))]);
  if (S.me.id !== id) return false;
  route(); return true;
}
// One loading screen for the whole start: the boot screen from index.html, put back if it was already gone
function showBoot() {
  if ($('#boot')) return;
  const b = document.createElement('div'); b.className = 'boot'; b.id = 'boot';
  b.innerHTML = window.SHELF_BOOT_SK ? window.SHELF_BOOT_SK() : '';
  document.body.appendChild(b);
}
// After fresh data replaces the copy from this device: same place, same scroll, only what changed
function softRoute() {
  let r = parseHash(); if (r.view === 'link' || r.view === 'item') return route();
  if (r.view === 'shared' && !hasSharedWithMe()) { history.replaceState(null, '', '#/drive'); r = { view: 'drive', id: 'root' }; }
  UI.route = r; pruneSel(); refreshAvatar();
  const c = $('#content'), keep = c.scrollTop; render(); c.scrollTop = keep;
  if (V) refreshViewer();
}
async function enterApp(user) {
  if (!user) return;
  if (S.me.id === user.id) { const prev = JSON.stringify([sharedName(), sharedAvatar()]); META = user.user_metadata || {}; if (JSON.stringify([sharedName(), sharedAvatar()]) !== prev && UI.loaded) { if (sharedName()) S.me.name = sharedName(); refreshAvatar(); renderSide(); } }
  else META = user.user_metadata || {};
  const warm = S.me.id === user.id && S.me.warm;
  if (S.me.id === user.id && !warm) { if (!recovering()) hideAuth(); return; }
  let known = warm;
  if (warm) { S.me.warm = false; S.me.email = user.email || S.me.email; }
  else { clearData(); S.me = { id: user.id, email: user.email || '', name: '' }; known = useBoot(user.id); }
  // Shared login: any account on the project can sign in, but only accounts with a Shelf (a row in shelf_profiles) get one.
  // Asked before your files load; the server enforces the same rule on every table and bucket.
  const memberP = Promise.resolve(sb.rpc('shelf_is_member')).then((r) => (r && !r.error ? r.data !== false : true), () => true);
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  const pend = localStorage.getItem(LINK_KEY); if (pend) { localStorage.removeItem(LINK_KEY); if (!/^#\/s\//.test(location.hash)) history.replaceState(null, '', '#/s/' + pend); }
  // First visit on this device: keep the clean loading screen until your name and files are here
  if (!recovering()) { showBoot(); hideAuth(true); }
  if (known && await paintWarm(user.id)) { if (S.me.id !== user.id) return; if (!recovering()) hideBoot(); }
  if (!(await memberP)) { if (S.me.id !== user.id) return; const em = user.email || ''; clearData(); showAuth('nomember', em); hideBoot(); return; }
  if (S.me.id !== user.id) return;
  let fresh;
  try {
    [fresh] = await Promise.all([loadAll(), pullSettings()]); cleanupStale();
    // First paint on this device: the profile photo and the font are part of it, so nothing swaps in a moment later
    // (initials then photo, fallback font then Inter). Never waits long: a slow photo just arrives after.
    const av = refreshAvatar();
    if (!UI.snap) await Promise.race([Promise.all([av, document.fonts ? document.fonts.ready : null]), new Promise((r) => setTimeout(r, 1200))]);
  }
  catch (e) {
    if (UI.snap) { toast(`Showing your files from your last visit. ${errMsg(e)}`); return; } // offline: the copy on this device stays usable
    if (!recovering()) hideAuth(); hideBoot(); render(); $('#content').innerHTML = emptyHtml('shelf', 'Couldn’t load your Drive', esc(errMsg(e)), `<button class="btn primary" data-act="reload">Try again</button>`); maybeConsent(); return; // an approval doesn’t need the Drive
  }
  maybeConsent();
  if (UI.snap) { UI.snap = false; if (fresh === true) softRoute(); } else route();
  if (!recovering()) hideAuth(); hideBoot();
  if (hashSettings() && !SET) openSettings(hashSettings());
  startLive(); watchAccountProfile(); photosAhead();
  setTimeout(autoEmptyTrash, 3000);
  loadBanner();
  if (window.ShelfSmart) ShelfSmart.init({ sb, me: () => S.me, item: it, myFiles: () => every().filter((x) => x.type === 'file' && mine(x) && !x.trashed), fetchObject, loadPdfjs, pdfAbs, busy: () => UI.uploads.some((u) => u.state === 'up'), onStatus: onSmartStatus });
  setTimeout(() => { if (S.me.id && !CONN.loaded && !CONN.loading) loadConnections(); }, 1500); // ready before Settings opens
}
// Uploads that never finished (closed tab, lost connection) leave a placeholder row: tidy up your own after a day
async function cleanupStale() {
  try {
    const old = await q(sb.from('shelf_files').select('id,storage_path').eq('owner', S.me.id).eq('ready', false).lt('created_at', new Date(Date.now() - 864e5).toISOString()));
    if (!old.length) return;
    await sb.storage.from(BUCKET).remove(old.map((r) => r.storage_path));
    await q(sb.from('shelf_files').delete().in('id', old.map((r) => r.id))); refreshUsage();
  } catch (e) { console.warn('cleanup', e); }
}
function onAuth(ev, session) {
  if (ev === 'PASSWORD_RECOVERY') { hideBoot(); return showAuth('newpw'); }
  if (session && session.user) { if (ev !== 'TOKEN_REFRESHED') enterApp(session.user); return; }
  if (ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') {
    const wasIn = !!S.me.id && !S.me.warm;
    const m = location.hash.match(/^#\/s\/([^/]+)/); if (m) localStorage.setItem(LINK_KEY, decodeURIComponent(m[1]));
    BOOT = null; try { localStorage.removeItem(BOOT_KEY); } catch (e) {}
    try { if ('caches' in window) { caches.delete(HEIC_CACHE); caches.delete(THUMB_CACHE); } } catch (e) {} // converted photos and thumbnails stay with the account that saw them
    snapClear();
    showAuth('in'); clearData(); hideBoot();
    if (wasIn) { history.replaceState(null, '', location.pathname); toast('Signed out'); }
  }
}

// ---------- Start ----------
buildToolbar(); adoptLook(); applyCfg(); warmStart(); setTitle(); preloadArt();
sb.auth.onAuthStateChange((ev, session) => { setTimeout(() => onAuth(ev, session), 0); });
})();

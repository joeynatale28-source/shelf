/* Shelf public link page. Opens from <site>/s/<code> (404.html hands the code over as share.html#<code>).
   Two kinds of link, decided by the server:
     * view link: shows only what was shared (a file, or a folder/album and what's inside). Downloads, copying and
       printing are on unless the owner blocked them for this link.
     * add-photos link: anyone can add photos and videos to one album. Nothing in the album is shown but its cover.
   No account, no Supabase client, no storage URLs: everything goes through the Edge Function `share`, which checks
   the link on every request. Folder navigation uses #<folder id>. */
(() => {
'use strict';
const FN = 'https://kludemjewcxntajkyvly.supabase.co/functions/v1/share';
const BASE = new URL('.', location.href).href; // the site root, whatever address the page shows
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  text: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 16.5h7M8.5 13h4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  audio: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  video: '<rect x="3" y="5" width="13" height="14" rx="2.5"/><path d="m16 10 5-3v10l-5-3"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 12h7M8.5 15h7M8.5 18h4"/>',
  sheet: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8 12h8v6H8zM12 12v6M8 15h8"/>',
  zip: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M10 5h1M10 8h1M10 11h1M10 14h1v3h-1z"/>',
  album: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11a3 3 0 0 1 3 3v11"/><path d="m3 16 4-4 4 4"/>',
  download: '<path d="M12 4v12m0 0-5-5m5 5 5-5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  upload: '<path d="M12 16V4m0 0-5 5m5-5 5 5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  retry: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/>',
};
const ic = (n, c = '') => `<svg class="svg ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.file}</svg>`;
const folderIc = (color) => `<svg class="svg fi" viewBox="0 0 24 24" aria-hidden="true" style="color:${/^#[0-9A-Fa-f]{6}$/.test(color || '') ? color : 'var(--ink2)'}">${P.folder}</svg>`;
function kindOf(name, type = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'svg'].includes(ext)) return 'image';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg'].includes(ext)) return 'audio';
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video';
  if (['xls', 'xlsx', 'csv', 'numbers', 'ods'].includes(ext)) return 'sheet';
  if (['doc', 'docx', 'pages', 'odt', 'rtf'].includes(ext)) return 'doc';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip';
  if (type.startsWith('text/') || ['txt', 'md', 'json', 'js', 'css', 'html', 'py', 'xml', 'yml', 'yaml', 'log'].includes(ext)) return 'text';
  return 'file';
}
// Same size format as the app (Drive, Settings, viewer)
const KB = 1024, MB = KB * 1024, GB = MB * 1024;
function fmtSize(b) {
  if (b == null) return '—'; b = Number(b) || 0;
  if (b < KB) return b + ' B';
  if (b < MB) return Math.round(b / KB) + ' KB';
  if (b < GB) return (b / MB).toFixed(b < 10 * MB ? 1 : 0) + ' MB';
  return (b / GB).toFixed(1) + ' GB';
}
const fmtDate = (s) => new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// ---------- state and routing ----------
const root = $('#pub'), layer = $('#pub-layer');
const CODE_RE = /^[A-Za-z0-9_-]{10,64}$/, UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const S = { code: '', folder: null, data: null, urls: new Map(), lim: { downloads: true, copy: true, print: true } };
(function boot() {
  const fromPath = (location.pathname.match(/\/s\/([A-Za-z0-9_-]{10,64})\/?$/) || [])[1];
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  if (fromPath) S.code = fromPath; else if (CODE_RE.test(h) && !UUID_RE.test(h)) S.code = h;
  // Show the clean link in the address bar. <base> keeps the page's own files loading from the site root.
  if (S.code && !fromPath) {
    const b = document.createElement('base'); b.href = BASE; document.head.prepend(b);
    try { history.replaceState(null, '', BASE + 's/' + S.code); } catch (e) {}
  }
  S.folder = UUID_RE.test(h) ? h : null;
})();
addEventListener('hashchange', () => { const h = location.hash.replace(/^#\/?/, ''); S.folder = UUID_RE.test(h) ? h : null; closeViewer(); load(); });
const goFolder = (id) => { if (id) location.hash = id; else history.pushState(null, '', BASE + 's/' + S.code), (S.folder = null), load(); };
addEventListener('popstate', () => { const h = location.hash.replace(/^#\/?/, ''); if (!h && S.folder) { S.folder = null; load(); } });
const fileUrl = (id, dl) => `${FN}/file?c=${encodeURIComponent(S.code)}&f=${id}${dl ? '&dl=1' : ''}`;

async function call(path, body) {
  const r = await fetch(FN + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: S.code, ...body }) });
  let j = {}; try { j = await r.json(); } catch (e) { j = { error: 'server' }; }
  return j;
}
function wipe() { closeViewer(); S.urls.forEach((u) => URL.revokeObjectURL(u)); S.urls.clear(); S.data = null; applyLimits({ downloads: false, copy: false, print: false }); }
async function load() {
  if (!S.code) return gone();
  const j = await call('', S.folder ? { folder: S.folder } : {});
  if (j.error === 'not_found' && S.folder) return goFolder(null);
  if (j.error) { wipe(); return j.error === 'server' ? broken() : gone(); }
  S.data = j;
  if (j.link.kind === 'upload') return drawUpload();
  applyLimits(j.link); draw();
}
// The owner can revoke the link or change its limits at any time: the open page checks again every 30 s and on return.
async function recheck() {
  if (!S.data || document.hidden || S.data.link.kind === 'upload') return;
  const j = await call('', S.folder ? { folder: S.folder } : {}).catch(() => null);
  if (!j || j.error === 'server') return;
  if (j.error) { wipe(); return gone(); }
  const before = JSON.stringify([S.data.folders, S.data.files, S.data.link]);
  S.data = j; applyLimits(j.link);
  if (JSON.stringify([j.folders, j.files, j.link]) !== before) { if (V) { const i = V.i; draw(); openViewer(Math.min(i, j.files.length - 1)); } else draw(); }
}
setInterval(recheck, 30000);
document.addEventListener('visibilitychange', recheck);

// ---------- limits (the server refuses downloads; the page applies copy and print) ----------
function applyLimits(l) {
  S.lim = { downloads: !!l.downloads, copy: !!l.copy, print: !!l.print };
  document.body.classList.toggle('no-copy', !S.lim.copy);
  document.body.classList.toggle('no-print', !S.lim.print);
  document.body.classList.toggle('no-save', !S.lim.downloads);
}
const blocked = (what) => note(what === 'print' ? 'Printing is turned off for this link' : what === 'copy' ? 'Copying is turned off for this link' : 'Downloads are turned off for this link');
['copy', 'cut'].forEach((ev) => document.addEventListener(ev, (e) => { if (!S.lim.copy && S.data) { e.preventDefault(); blocked('copy'); } }));
document.addEventListener('selectstart', (e) => { if (!S.lim.copy && S.data && !e.target.closest('input, textarea')) e.preventDefault(); });
document.addEventListener('contextmenu', (e) => { if ((!S.lim.copy || !S.lim.downloads) && S.data && e.target.closest('.pub-main, .pub-viewer')) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (!S.lim.downloads && e.target.closest && e.target.closest('img, video')) e.preventDefault(); });
document.addEventListener('keydown', (e) => {
  const k = (e.key || '').toLowerCase(), mod = e.metaKey || e.ctrlKey;
  if (!mod || !S.data) return;
  if (k === 'p' && !S.lim.print) { e.preventDefault(); blocked('print'); }
  else if (k === 's' && !S.lim.downloads) { e.preventDefault(); blocked('save'); }
  else if ((k === 'c' || k === 'x' || k === 'a') && !S.lim.copy && !e.target.closest('input, textarea')) { e.preventDefault(); if (k !== 'a') blocked('copy'); }
}, true);
addEventListener('beforeprint', () => { if (!S.lim.print) blocked('print'); });
let noteT = null;
function note(text) {
  let n = $('.pub-note'); if (!n) { n = document.createElement('div'); n.className = 'pub-note'; n.setAttribute('role', 'status'); document.body.appendChild(n); }
  n.textContent = text; n.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => n.classList.remove('on'), 2400);
}

// ---------- screens ----------
const brand = `<span class="brand-tile sm" aria-hidden="true"><img class="mk-d" src="${BASE}assets/shelf-logo-dark.png" alt=""><img class="mk-l" src="${BASE}assets/shelf-logo-light.png" alt=""></span>`;
function card(inner) { root.innerHTML = `<div class="pub-center"><div class="pub-card">${brand}${inner}</div></div>`; }
function gone() { document.title = 'Shelf'; card(`<h1>This link isn’t available</h1><p>It may have been turned off or expired, or the address is incomplete. Ask the person who sent it for a new link.</p>`); }
function broken() { card(`<h1>Couldn’t open this link</h1><p>Something went wrong on our side. Try again in a moment.</p><button class="btn primary wide" data-retry>Try again</button>`); $('[data-retry]').onclick = () => load(); }

function draw() {
  const d = S.data; if (!d) return;
  const { item } = d, dl = S.lim.downloads;
  document.title = `${item.name} · Shelf`;
  const exp = d.link.expires_at ? ` · Link expires ${fmtDate(d.link.expires_at)}` : '';
  const lims = [!dl && 'View only', !S.lim.copy && 'Copying off', !S.lim.print && 'Printing off'].filter(Boolean).join(' · ');
  const meta = (lims ? ' · ' + lims : '') + exp;
  let head, body;
  if (item.type === 'file') {
    const f = d.files[0];
    head = `<div class="grow"><h1 class="ell">${esc(item.name)}</h1><div class="sub">${fmtSize(f.size)}${meta}</div></div>
      ${dl ? `<a class="btn primary" href="${fileUrl(f.id, 1)}" download>${ic('download')}Download</a>` : ''}`;
    body = `<div class="pub-single" id="single"></div>`;
  } else {
    const crumbs = item.type === 'folder' && d.crumbs.length > 1
      ? `<nav class="crumbs pub-crumbs" aria-label="Folder path">${d.crumbs.map((c, i) => i === d.crumbs.length - 1 ? `<span class="crumb cur">${esc(c.name)}</span>` : `<button class="crumb" data-folder="${i ? c.id : ''}">${esc(c.name)}</button>${ic('chevR', 'crumb-sep')}`).join('')}</nav>`
      : `<h1 class="ell">${esc(item.name)}</h1>`;
    const n = d.folders.length + d.files.length;
    head = `<div class="grow">${crumbs}<div class="sub">${item.type === 'album' ? 'Album' : 'Folder'} · ${n} ${n === 1 ? 'item' : 'items'}${meta}</div></div>`;
    if (!n) body = `<div class="empty"><span class="ring">${ic(item.type === 'album' ? 'album' : 'folder', 'lg')}</span><b>Nothing here yet</b><span>Anything added later shows up here.</span></div>`;
    else if (item.type === 'album') body = `<div class="pgrid">${d.files.map((f, i) => `<button class="ph pub-ph" data-i="${i}" aria-label="${esc(f.name)}">${thumb(f)}</button>`).join('')}</div>`;
    else body = (d.folders.length ? `<div class="pub-sec">Folders</div><div class="fgrid">${d.folders.map((f) => `<button class="fcard" data-folder="${f.id}">${folderIc(f.color)}<span class="nm">${esc(f.name)}</span></button>`).join('')}</div>` : '')
      + (d.files.length ? `<div class="pub-sec">Files</div><div class="cgrid">${d.files.map((f, i) => `<button class="card" data-i="${i}"><div class="thumb">${thumb(f)}</div><div class="card-b"><div class="t"><b>${esc(f.name)}</b><span>${fmtSize(f.size)}</span></div></div></button>`).join('')}</div>` : '');
  }
  const kindIc = item.type === 'file' ? ic(kindOf(item.name, d.files[0] && d.files[0].mime), 'fi') : item.type === 'album' ? ic('album', 'fi') : ic('folder', 'fi');
  root.innerHTML = `<div class="pub-wrap ${item.type === 'file' ? 'is-file' : ''}"><div class="page-head"><span class="pub-kind" aria-hidden="true">${kindIc}</span>${head}</div>${body}<footer class="pub-foot">${brand}<span>Shared with Shelf</span></footer></div>`;
  root.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => openViewer(+b.dataset.i); });
  root.querySelectorAll('[data-folder]').forEach((b) => { b.onclick = () => goFolder(b.dataset.folder || null); });
  if (!dl) root.querySelectorAll('img, video').forEach(guard);
  hydrate(root);
  if (item.type === 'file') mountPreview($('#single'), d.files[0], false);
}
function thumb(f) {
  const k = kindOf(f.name, f.mime);
  if (k === 'image') return `<img data-fid="${f.id}" alt="" draggable="false">`;
  if (k === 'video') return `<video data-vid="${f.id}" muted playsinline preload="metadata"></video><span class="pub-play">${ic('play', 'filled')}</span>`;
  return `${ic(k, 'big')}<span class="ext">${esc((f.name.split('.').pop() || '').slice(0, 5))}</span>`;
}
function guard(el) { el.setAttribute('draggable', 'false'); if (el.tagName === 'VIDEO' || el.tagName === 'AUDIO') el.setAttribute('controlslist', 'nodownload noplaybackrate'); }

// ---------- pictures (HEIC is converted in this browser, like in the app) ----------
const isHeic = (f) => /^image\/hei[cf]/i.test(f.mime || f.type || '') || /\.(heic|heif)$/i.test(f.name || '');
let heicLib = null, chain = Promise.resolve();
const heicDecoder = () => heicLib || (heicLib = import(BASE + 'vendor/heic-to/heic-to.min.js').catch((e) => { heicLib = null; throw e; }));
function toJpeg(blob, max = 2560) {
  const run = async () => {
    let bmp = null; try { bmp = await createImageBitmap(blob); } catch (e) {}
    if (!bmp) bmp = await (await heicDecoder()).heicTo({ blob, type: 'bitmap' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); if (bmp.close) bmp.close();
    return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('convert'))), 'image/jpeg', 0.86));
  };
  const p = chain.then(run, run); chain = p.catch(() => {}); return p;
}
const pending = new Map();
function imageUrl(f) {
  if (S.urls.has(f.id)) return Promise.resolve(S.urls.get(f.id));
  if (pending.has(f.id)) return pending.get(f.id);
  const p = (async () => {
    const r = await fetch(fileUrl(f.id)); if (!r.ok) { if (r.status === 404) recheck(); throw new Error('load ' + r.status); }
    let b = await r.blob(); if (isHeic(f)) b = await toJpeg(b);
    const u = URL.createObjectURL(b); S.urls.set(f.id, u); return u;
  })().finally(() => pending.delete(f.id));
  pending.set(f.id, p); return p;
}
const byId = (id) => S.data && S.data.files && S.data.files.find((f) => f.id === id);
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }), { rootMargin: '300px' }) : null;
function fill(el) {
  if (el.dataset.fid) { const f = byId(el.dataset.fid); if (f) imageUrl(f).then((u) => { el.src = u; el.classList.add('loaded'); }, () => el.replaceWith(Object.assign(document.createElement('span'), { innerHTML: ic('image', 'big') }))); }
  else if (el.dataset.vid) el.src = fileUrl(el.dataset.vid) + '#t=0.1';
}
function hydrate(r) { r.querySelectorAll('img[data-fid], video[data-vid]').forEach((el) => (io ? io.observe(el) : fill(el))); }

// ---------- viewer ----------
let V = null;
function closeViewer() { if (!V) return; V.el.remove(); document.removeEventListener('keydown', V.key); V = null; }
function openViewer(i) {
  const files = S.data.files; if (!files[i]) return;
  closeViewer();
  const el = document.createElement('div'); el.className = 'pub-viewer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  const key = (e) => { if (e.key === 'Escape') closeViewer(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  V = { el, i, key }; document.addEventListener('keydown', key); layer.appendChild(el);
  const go = (d) => { const n = V.i + d; if (n >= 0 && n < files.length) { V.i = n; paint(); } };
  function paint() {
    const f = files[V.i], dl = S.lim.downloads;
    el.innerHTML = `<div class="pub-vbar"><button class="icon-btn" data-x aria-label="Close">${ic('x')}</button><div class="grow"><b class="ell">${esc(f.name)}</b><span>${fmtSize(f.size)}${files.length > 1 ? ` · ${V.i + 1} of ${files.length}` : ''}</span></div>
      ${dl ? `<a class="btn" href="${fileUrl(f.id, 1)}" download>${ic('download')}Download</a>` : `<span class="pub-vo">${ic('eye', 'sm')}View only</span>`}</div>
      <div class="pub-vbody"></div>
      ${V.i > 0 ? `<button class="pub-nav l" data-d="-1" aria-label="Previous">${ic('chevL')}</button>` : ''}${V.i < files.length - 1 ? `<button class="pub-nav r" data-d="1" aria-label="Next">${ic('chevR')}</button>` : ''}`;
    el.querySelector('[data-x]').onclick = closeViewer;
    el.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => go(+b.dataset.d); });
    el.querySelector('.pub-vbody').onclick = (e) => { if (e.target.classList.contains('pub-vbody')) closeViewer(); };
    mountPreview(el.querySelector('.pub-vbody'), f, true);
  }
  paint();
}
async function mountPreview(host, f, inViewer) {
  const k = kindOf(f.name, f.mime), dl = S.lim.downloads;
  const none = (msg) => { host.innerHTML = `<div class="empty"><span class="ring">${ic(k, 'lg')}</span><b>${esc(msg)}</b><span>${dl ? 'Use Download to open it on your device.' : 'Downloads are turned off for this link.'}</span></div>`; };
  host.innerHTML = `<div class="pub-loading" role="progressbar" aria-label="Loading preview"><span class="ring sk"></span><span class="sk sk-line" style="width:140px"></span></div>`;
  try {
    if (k === 'image') { const u = await imageUrl(f); if (!host.isConnected) return; host.innerHTML = `<img class="pub-img" src="${u}" alt="${esc(f.name)}" draggable="false">`; }
    else if (k === 'video') host.innerHTML = `<video class="pub-vid" src="${fileUrl(f.id)}" controls playsinline ${inViewer ? 'autoplay' : ''}></video>`;
    else if (k === 'audio') host.innerHTML = `<div class="pub-audio">${ic('audio', 'lg')}<audio src="${fileUrl(f.id)}" controls></audio></div>`;
    else if (k === 'text' && f.size <= 1_000_000) {
      const r = await fetch(fileUrl(f.id)); if (!r.ok) throw new Error(String(r.status));
      const t = await r.text(); if (!host.isConnected) return; host.innerHTML = `<pre class="pub-text">${esc(t)}</pre>`;
    } else if (k === 'pdf' && f.size <= 60_000_000) await mountPdf(host, f);
    else return none('No preview for this file');
    if (!dl) host.querySelectorAll('img, video, audio').forEach(guard);
  } catch (e) { console.warn(e); if (host.isConnected) none('Couldn’t show this file'); recheck(); }
}
let pdfjsP = null;
const pdfAbs = (p) => BASE + 'vendor/pdfjs/' + p;
async function mountPdf(host, f) {
  if (!pdfjsP) pdfjsP = import(pdfAbs('pdf.min.mjs')).then((m) => { m.GlobalWorkerOptions.workerSrc = pdfAbs('pdf.worker.min.mjs'); return m; }).catch((e) => { pdfjsP = null; throw e; });
  const [lib, buf] = await Promise.all([pdfjsP, fetch(fileUrl(f.id)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })]);
  const doc = await lib.getDocument({ data: buf, cMapUrl: pdfAbs('cmaps/'), cMapPacked: true, standardFontDataUrl: pdfAbs('standard_fonts/'), wasmUrl: pdfAbs('wasm/'), iccUrl: pdfAbs('iccs/'), isEvalSupported: false, enableXfa: false }).promise;
  if (!host.isConnected) return;
  host.innerHTML = '<div class="pub-pdf"></div>'; const wrap = host.firstChild;
  const W = Math.min(900, host.clientWidth - 32), dpr = Math.min(2, devicePixelRatio || 1);
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n), vp1 = pg.getViewport({ scale: 1 }), s = W / vp1.width;
    const cv = document.createElement('canvas'); cv.width = Math.floor(vp1.width * s * dpr); cv.height = Math.floor(vp1.height * s * dpr);
    cv.style.width = Math.floor(vp1.width * s) + 'px'; cv.style.height = Math.floor(vp1.height * s) + 'px'; cv.className = 'pub-page';
    wrap.appendChild(cv); pages.push({ pg, cv, s, done: false });
  }
  const draw1 = (p) => { if (p.done) return; p.done = true; p.pg.render({ canvasContext: p.cv.getContext('2d'), viewport: p.pg.getViewport({ scale: p.s * dpr }) }); };
  const pio = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { const p = pages.find((x) => x.cv === e.target); if (p) { draw1(p); pio.unobserve(e.target); } } }), { root: host.closest('.pub-vbody') || null, rootMargin: '600px' });
  pages.forEach((p) => pio.observe(p.cv));
}

// ---------- add-photos link ----------
// Same rules as Photos in the app: photos and videos, up to 50 MB each. Three uploads at a time, real progress.
const UP = { list: [], max: 52428800 };
const OK_EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif|mov|mp4|m4v|webm)$/i;
const isMedia = (f) => /^(image|video)\//.test(f.type) || OK_EXT.test(f.name);
function drawUpload() {
  const d = S.data; UP.max = d.link.max_bytes || UP.max;
  document.title = `Add to ${d.item.name} · Shelf`;
  root.innerHTML = `<div class="up-wrap">
    <div class="up-head"><div class="up-cover">${d.cover ? `<img data-fid="${d.cover.id}" alt="">` : ic('album', 'lg')}</div>
      <div class="k"><span class="up-eyebrow">Add to album</span><h1>${esc(d.item.name)}</h1><p>Add photos and videos. No account needed, and your name isn’t shown.</p></div></div>
    <label class="up-drop" id="drop"><input type="file" id="pick" multiple accept="image/*,video/*,.heic,.heif,.mov,.mp4,.m4v,.webm" hidden>
      <span class="ring">${ic('upload', 'lg')}</span><b>Choose photos</b><span class="up-hint"><span class="up-desk">or drop them here · </span>Photos and videos up to ${fmtSize(UP.max)}</span></label>
    <div class="up-done" id="done" hidden></div>
    <div class="up-list" id="list"></div>
    <footer class="pub-foot">Shared with Shelf</footer></div>`;
  if (d.cover) { const im = root.querySelector('.up-cover img'); imageUrl({ id: d.cover.id, name: '', mime: '' }).then((u) => { im.src = u; im.classList.add('loaded'); }, () => { im.parentNode.innerHTML = ic('album', 'lg'); }); }
  const pick = $('#pick'), drop = $('#drop');
  pick.onchange = () => { add([...pick.files]); pick.value = ''; };
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => add([...(e.dataTransfer.files || [])]));
  document.addEventListener('dragover', (e) => e.preventDefault()); document.addEventListener('drop', (e) => { if (!e.target.closest('#drop')) { e.preventDefault(); add([...(e.dataTransfer.files || [])]); } });
  paintList();
}
function add(files) {
  files.forEach((file) => {
    const u = { id: Math.random().toString(36).slice(2), file, name: file.name || 'Photo', size: file.size, loaded: 0, state: 'queued', err: '', thumb: '' };
    if (!isMedia(file)) { u.state = 'error'; u.err = 'Only photos and videos can be added'; u.final = true; }
    else if (file.size > UP.max) { u.state = 'error'; u.err = `Larger than ${fmtSize(UP.max)}`; u.final = true; }
    else if (!file.size) { u.state = 'error'; u.err = 'This file is empty'; u.final = true; }
    UP.list.unshift(u);
    if (/^image\//.test(file.type) && !isHeic(file)) u.thumb = URL.createObjectURL(file);
    else if (isHeic(file)) toJpeg(file, 240).then((b) => { u.thumb = URL.createObjectURL(b); paintRow(u); }, () => {});
  });
  paintList(); pump();
}
function pump() {
  const busy = UP.list.filter((u) => u.state === 'up').length;
  UP.list.filter((u) => u.state === 'queued').reverse().slice(0, Math.max(0, 3 - busy)).forEach(send);
  paintDone();
}
const ERR = { type: 'Only photos and videos can be added', size: 'Too large to add', rate: 'Too many uploads right now. Try again in a few minutes.', full: 'The album owner’s storage is full', not_uploaded: 'The upload didn’t finish. Try again.', server: 'Something went wrong. Try again.' };
function readSize(file) {
  if (!/^image\//.test(file.type) || isHeic(file)) return Promise.resolve([null, null]);
  return new Promise((res) => { const url = URL.createObjectURL(file), im = new Image(); im.onload = () => { res([im.naturalWidth, im.naturalHeight]); URL.revokeObjectURL(url); }; im.onerror = () => { res([null, null]); URL.revokeObjectURL(url); }; im.src = url; });
}
async function send(u) {
  u.state = 'up'; u.loaded = 0; u.err = ''; paintRow(u);
  let fileId = null;
  try {
    const b = await call('/upload/begin', { name: u.name, size: u.size, type: u.file.type || '' });
    if (b.error) throw Object.assign(new Error(b.error), { code: b.error });
    fileId = b.file;
    await new Promise((res, rej) => {
      const x = new XMLHttpRequest(); u.xhr = x;
      x.open('PUT', b.upload); x.setRequestHeader('content-type', u.file.type || 'application/octet-stream'); x.setRequestHeader('x-upsert', 'false');
      x.upload.onprogress = (e) => { if (e.lengthComputable) { u.loaded = e.loaded; paintRow(u); } };
      x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(Object.assign(new Error('upload ' + x.status), { code: x.status === 413 ? 'size' : 'server' })));
      x.onerror = () => rej(Object.assign(new Error('network'), { code: 'network' }));
      x.send(u.file);
    });
    u.loaded = u.size; u.state = 'saving'; paintRow(u);
    const [w, h] = await readSize(u.file);
    const f = await call('/upload/finish', { file: fileId, width: w, height: h });
    if (f.error) throw Object.assign(new Error(f.error), { code: f.error });
    u.state = 'done'; fileId = null;
  } catch (e) {
    if (fileId) call('/upload/abort', { file: fileId }).catch(() => {});
    if (e.code === 'gone') { UP.list.forEach((x) => { if (x.xhr && x.state === 'up') try { x.xhr.abort(); } catch (er) {} }); wipe(); return gone(); }
    u.state = 'error'; u.err = e.code === 'network' ? 'Connection lost. Try again.' : ERR[e.code] || ERR.server; u.final = ['type', 'size', 'full'].includes(e.code);
  }
  u.xhr = null; paintRow(u); pump();
}
function rowHtml(u) {
  const pct = u.size ? Math.round((u.loaded / u.size) * 100) : 0;
  const status = u.state === 'done' ? `<span class="up-ok">${ic('check', 'sm')}Added</span>`
    : u.state === 'error' ? `<span class="up-err">${esc(u.err)}</span>${u.final ? '' : `<button class="btn sm ghost" data-retry="${u.id}">${ic('retry', 'sm')}Retry</button>`}`
    : u.state === 'saving' ? '<span class="up-st">Adding to album…</span>' : u.state === 'queued' ? '<span class="up-st">Waiting…</span>' : `<span class="up-st">${pct}%</span>`;
  return `<div class="up-thumb">${u.thumb ? `<img src="${u.thumb}" alt="">` : ic(/^video\//.test(u.file.type) || /\.(mov|mp4|m4v|webm)$/i.test(u.name) ? 'video' : 'image')}</div>
    <div class="k"><b class="ell">${esc(u.name)}</b><span>${fmtSize(u.size)}</span>${u.state === 'up' || u.state === 'saving' ? `<i class="up-bar"><i style="width:${u.state === 'saving' ? 100 : pct}%"></i></i>` : ''}</div>
    <div class="up-right">${status}</div>`;
}
function paintList() {
  const list = $('#list'); if (!list) return;
  list.innerHTML = UP.list.map((u) => `<div class="up-row ${u.state}" data-u="${u.id}">${rowHtml(u)}</div>`).join('');
  list.onclick = (e) => { const b = e.target.closest('[data-retry]'); if (!b) return; const u = UP.list.find((x) => x.id === b.dataset.retry); if (u) { u.state = 'queued'; paintRow(u); pump(); } };
  paintDone();
}
function paintRow(u) { const el = document.querySelector(`[data-u="${u.id}"]`); if (!el) return paintList(); el.className = `up-row ${u.state}`; el.innerHTML = rowHtml(u); }
function paintDone() {
  const el = $('#done'); if (!el) return;
  const busy = UP.list.some((u) => ['queued', 'up', 'saving'].includes(u.state)), n = UP.list.filter((u) => u.state === 'done').length, bad = UP.list.filter((u) => u.state === 'error').length;
  if (busy || !n) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="ring">${ic('check', 'lg')}</span><div class="k"><b>${n} ${n === 1 ? 'item' : 'items'} added to ${esc(S.data.item.name)}</b><span>${bad ? `${bad} couldn’t be added. ` : ''}Everyone with the album can see them now.</span></div>`;
}
addEventListener('beforeunload', (e) => { if (UP.list.some((u) => ['up', 'saving'].includes(u.state))) { e.preventDefault(); e.returnValue = ''; } });

load();
})();

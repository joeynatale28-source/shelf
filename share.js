/* Shelf public link page. Shows only what one public link shares. No account, no Supabase client, no storage URLs:
   everything comes from the Edge Function `share`, which checks the link (and its password) on every request.
   URL: share.html#<token> or share.html#<token>/<folder id> inside a shared folder. */
(() => {
'use strict';
const FN = 'https://kludemjewcxntajkyvly.supabase.co/functions/v1/share';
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
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>', off: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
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
const fmtSize = (b) => { b = Number(b) || 0; if (b < 1024) return b + ' B'; const u = ['KB', 'MB', 'GB']; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 2); return (b < 10 ? b.toFixed(1) : Math.round(b)) + ' ' + u[i]; };
const fmtDate = (s) => new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// ---------- state ----------
const root = $('#pub'), layer = $('#pub-layer');
const S = { token: '', folder: null, ticket: '', data: null, urls: new Map(), dead: false };
const TK = (t) => 'shelf.pub.ticket.' + t.slice(0, 12);
function parseHash() {
  const [t, f] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  S.token = /^[A-Za-z0-9_-]{32,64}$/.test(t || '') ? t : '';
  S.folder = /^[0-9a-f-]{36}$/i.test(f || '') ? f : null;
  try { S.ticket = S.ticket || sessionStorage.getItem(TK(S.token)) || ''; } catch (e) {}
}
const fileUrl = (id, dl) => `${FN}/file?t=${encodeURIComponent(S.token)}&k=${encodeURIComponent(S.ticket)}&f=${id}${dl ? '&dl=1' : ''}`;

async function call(body) {
  const r = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: S.token, ticket: S.ticket || undefined, folder: S.folder || undefined, ...body }) });
  let j = {}; try { j = await r.json(); } catch (e) { j = { error: 'server' }; }
  return j;
}
function wipe() {
  closeViewer();
  S.urls.forEach((u) => URL.revokeObjectURL(u)); S.urls.clear(); S.data = null;
}
async function load(password) {
  if (!S.token) return gone();
  const j = await call(password ? { password } : {});
  if (j.error === 'locked' || j.error === 'wrong_password') { S.ticket = ''; try { sessionStorage.removeItem(TK(S.token)); } catch (e) {} wipe(); return gate(j.error === 'wrong_password'); }
  if (j.error === 'not_found' && S.folder) { location.hash = '#' + S.token; return; }
  if (j.error) { wipe(); return j.error === 'server' ? broken() : gone(); }
  S.ticket = j.ticket; try { sessionStorage.setItem(TK(S.token), j.ticket); } catch (e) {}
  S.data = j; draw();
}
// Revoked, expired or password changed while open: the next check clears the page.
async function recheck() {
  if (!S.data || document.hidden) return;
  const j = await call({}).catch(() => null);
  if (!j || j.error === 'server') return;
  if (j.error) { wipe(); if (j.error === 'locked') gate(false); else gone(); return; }
  S.ticket = j.ticket; try { sessionStorage.setItem(TK(S.token), j.ticket); } catch (e) {}
  const before = JSON.stringify([S.data.folders, S.data.files, S.data.link]);
  S.data = j; if (JSON.stringify([j.folders, j.files, j.link]) !== before && !layer.firstChild) draw();
}
setInterval(recheck, 30000);
document.addEventListener('visibilitychange', recheck);

// ---------- screens ----------
const brand = `<span class="brand-tile sm" aria-hidden="true"><img class="mk-d" src="assets/shelf-logo-dark.png" alt=""><img class="mk-l" src="assets/shelf-logo-light.png" alt=""></span>`;
function card(inner) { root.innerHTML = `<div class="pub-center"><div class="pub-card">${brand}${inner}</div></div>`; }
function gone() { document.title = 'Shelf'; card(`<h1>This link isn’t available</h1><p>It may have been turned off or expired, or the address is incomplete. Ask the person who sent it for a new link.</p>`); }
function broken() { card(`<h1>Couldn’t open this link</h1><p>Something went wrong on our side. Try again in a moment.</p><button class="btn primary wide" data-retry>Try again</button>`); $('[data-retry]').onclick = () => load(); }
function gate(wrong) {
  document.title = 'Shelf';
  card(`<h1>Enter the password</h1><p>This link is protected. Enter the password the owner gave you.</p>
    <form class="pub-form" autocomplete="off"><input class="inp ${wrong ? 'bad' : ''}" id="pw" type="password" placeholder="Password" aria-label="Password" autocomplete="off" spellcheck="false" autocapitalize="off">
    <div class="err" id="pw-err">${wrong ? 'That password isn’t right.' : ''}</div><button class="btn primary wide" type="submit">Open</button></form>`);
  const inp = $('#pw'); inp.focus();
  $('.pub-form').onsubmit = async (e) => {
    e.preventDefault(); const v = inp.value.trim(); if (!v) { inp.classList.add('bad'); return; }
    const b = $('.pub-form button'); b.disabled = true; b.textContent = 'Checking…';
    await load(v);
  };
}

function draw() {
  const d = S.data; if (!d) return;
  const { item, link } = d;
  document.title = `${item.name} · Shelf`;
  const dl = link.downloads;
  const exp = link.expires_at ? ` · Link expires ${fmtDate(link.expires_at)}` : '';
  let head, body;
  if (item.type === 'file') {
    const f = d.files[0];
    head = `<div class="grow"><h1 class="ell">${esc(item.name)}</h1><div class="sub">${fmtSize(f.size)}${dl ? '' : ' · View only'}${exp}</div></div>
      ${dl ? `<a class="btn primary" href="${fileUrl(f.id, 1)}" download>${ic('download')}Download</a>` : ''}`;
    body = `<div class="pub-single" id="single"></div>`;
  } else {
    const crumbs = item.type === 'folder' && d.crumbs.length > 1
      ? `<nav class="crumbs pub-crumbs" aria-label="Folder path">${d.crumbs.map((c, i) => i === d.crumbs.length - 1 ? `<span class="crumb cur">${esc(c.name)}</span>` : `<a class="crumb" href="#${S.token}${i ? '/' + c.id : ''}">${esc(c.name)}</a>${ic('chevR', 'crumb-sep')}`).join('')}</nav>`
      : `<h1 class="ell">${esc(item.name)}</h1>`;
    const n = d.folders.length + d.files.length;
    head = `<div class="grow">${crumbs}<div class="sub">${item.type === 'album' ? 'Album' : 'Folder'} · ${n} ${n === 1 ? 'item' : 'items'}${dl ? '' : ' · View only'}${exp}</div></div>`;
    if (!n) body = `<div class="empty"><span class="ring">${ic(item.type === 'album' ? 'album' : 'folder', 'lg')}</span><b>Nothing here yet</b><span>Anything added later shows up here.</span></div>`;
    else if (item.type === 'album') body = `<div class="pgrid">${d.files.map((f, i) => `<button class="ph pub-ph" data-i="${i}" aria-label="${esc(f.name)}">${thumb(f)}</button>`).join('')}</div>`;
    else body = (d.folders.length ? `<div class="pub-sec">Folders</div><div class="fgrid">${d.folders.map((f) => `<a class="fcard" href="#${S.token}/${f.id}">${folderIc(f.color)}<span class="nm">${esc(f.name)}</span></a>`).join('')}</div>` : '')
      + (d.files.length ? `<div class="pub-sec">Files</div><div class="cgrid">${d.files.map((f, i) => `<button class="card" data-i="${i}"><div class="thumb">${thumb(f)}</div><div class="card-b"><div class="t"><b>${esc(f.name)}</b><span>${fmtSize(f.size)}</span></div></div></button>`).join('')}</div>` : '');
  }
  root.innerHTML = `<div class="pub-wrap"><div class="page-head">${brand}${head}</div>${body}<footer class="pub-foot">Shared with Shelf</footer></div>`;
  root.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => openViewer(+b.dataset.i); });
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
function guard(el) { el.addEventListener('contextmenu', (e) => e.preventDefault()); el.setAttribute('draggable', 'false'); if (el.tagName === 'VIDEO') el.setAttribute('controlslist', 'nodownload noplaybackrate'); }

// ---------- pictures (HEIC is converted in this browser, like in the app) ----------
const isHeic = (f) => /^image\/hei[cf]/i.test(f.mime || '') || /\.(heic|heif)$/i.test(f.name || '');
let heicLib = null, chain = Promise.resolve();
const heicDecoder = () => heicLib || (heicLib = import(new URL('vendor/heic-to/heic-to.min.js', location.href).href).catch((e) => { heicLib = null; throw e; }));
function toJpeg(blob) {
  const run = async () => {
    let bmp = null; try { bmp = await createImageBitmap(blob); } catch (e) {}
    if (!bmp) bmp = await (await heicDecoder()).heicTo({ blob, type: 'bitmap' });
    const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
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
    const r = await fetch(fileUrl(f.id)); if (!r.ok) { if (r.status === 401 || r.status === 404) recheck(); throw new Error('load ' + r.status); }
    let b = await r.blob(); if (isHeic(f)) b = await toJpeg(b);
    const u = URL.createObjectURL(b); S.urls.set(f.id, u); return u;
  })().finally(() => pending.delete(f.id));
  pending.set(f.id, p); return p;
}
const byId = (id) => S.data && S.data.files.find((f) => f.id === id);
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
    const f = files[V.i], dl = S.data.link.downloads;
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
  const k = kindOf(f.name, f.mime), dl = S.data.link.downloads;
  const none = (msg) => { host.innerHTML = `<div class="empty"><span class="ring">${ic(k, 'lg')}</span><b>${esc(msg)}</b><span>${dl ? 'Download it to open it on your device.' : 'The owner made this link view only.'}</span>${dl ? `<div class="btns"><a class="btn primary" href="${fileUrl(f.id, 1)}" download>${ic('download')}Download</a></div>` : ''}</div>`; };
  host.innerHTML = '<span class="spin" role="progressbar" aria-label="Loading"></span>';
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
const pdfAbs = (p) => new URL('vendor/pdfjs/' + p, location.href).href;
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

addEventListener('hashchange', () => { const t = S.token; parseHash(); if (S.token !== t) { S.ticket = ''; parseHash(); wipe(); } closeViewer(); load(); });
parseHash(); load();
})();

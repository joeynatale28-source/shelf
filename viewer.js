/* Shelf document viewer: one module for the app's preview and the public link page (share.html).
   PDFs render with pdf.js (vendor/pdfjs), so no browser PDF UI ever shows.

   ShelfViewer.mountPdf(buf, opts) -> controller
     opts.name        file name (print title)
     opts.onDownload  shows a Download button in the toolbar when given (the app leaves it out: its header has one)
     opts.allowPrint  false hides Print and ignores Ctrl/Cmd+P (public links with printing blocked)
     opts.toast(msg)  optional status line ("Getting the pages ready to print…")
   controller: { root, start(), reattach(), destroy(), key(e) -> true when handled }
   ShelfViewer.mountDoc(buf, opts) -> the same controller for Word, Excel/CSV/ODS, PowerPoint, ODT/ODP and RTF
     (opts as above plus format: ShelfViewer.docFormat(name, mime), allowCopy: false blocks selecting/copying text).
     Its reader (viewer-office.js + vendor/office) loads the first time a document opens.
   ShelfViewer.pdfThumb(buf) / docThumb(buf, format) -> { blob, w, h }: a picture of the first page, for grid cards.
   Mount root in a sized box, then call start() (await it for documents). Styles: viewer.css. */
(() => {
'use strict';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  sidebar: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>',
  chevU: '<path d="m6 15 6-6 6 6"/>', chevD: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  fitW: '<path d="M4 5v14M20 5v14M7.5 12h9M10 9.5 7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5"/>',
  fitP: '<rect x="6" y="3.5" width="12" height="17" rx="2"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  download: '<path d="M12 4v12m0 0-5-5m5 5 5-5M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  print: '<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/>',
};
const ic = (n) => `<svg class="svg" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
const calmMotion = () => document.body.classList.contains('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const THUMBS_KEY = 'shelf.pdf.thumbs'; // the page sidebar stays the way you left it (closed until you open it)

// The vendor folder sits next to this script, wherever the page lives (/, /s/<code>, a project subpath)
const BASE = (() => { const s = document.currentScript && document.currentScript.src; return s ? new URL('.', s).href : new URL('.', location.href).href; })();
const PDFJS_DIR = BASE + 'vendor/pdfjs/';
const pdfAbs = (p) => PDFJS_DIR + p;
let pdfjsP = null;
function loadPdfjs() {
  if (!pdfjsP) pdfjsP = import(pdfAbs('pdf.min.mjs')).then((m) => { m.GlobalWorkerOptions.workerSrc = pdfAbs('pdf.worker.min.mjs'); return m; }).catch((e) => { pdfjsP = null; throw e; });
  return pdfjsP;
}
const pdfOpts = (data) => ({ data, cMapUrl: pdfAbs('cmaps/'), cMapPacked: true, standardFontDataUrl: pdfAbs('standard_fonts/'), wasmUrl: pdfAbs('wasm/'), iccUrl: pdfAbs('iccs/'), isEvalSupported: false, enableXfa: false });
const CSS_PX = 96 / 72; // 100% zoom = the page's real size on screen

async function mountPdf(buf, opts = {}) {
  const toast = opts.toast || (() => {});
  const allowPrint = opts.allowPrint !== false;
  const lib = await loadPdfjs();
  const task = lib.getDocument(pdfOpts(buf));
  const doc = await task.promise;
  const N = doc.numPages;
  const pages = [];
  for (let i = 1; i <= N; i += 12) {
    const batch = await Promise.all(Array.from({ length: Math.min(12, N - i + 1) }, (_, k) => doc.getPage(i + k)));
    batch.forEach((pg) => { const vp = pg.getViewport({ scale: 1 }); pages.push({ n: pg.pageNumber, w: vp.width, h: vp.height, pg, rz: 0, task: null, thumb: false }); });
  }
  const small = () => innerWidth < 720;
  const root = document.createElement('div');
  root.className = 'pdfv' + (N > 1 && store.get(THUMBS_KEY, false) && !small() ? ' thumbs-on' : '');
  // Toolbar buttons carry their own tooltip (below the docked bar)
  const B = (p, icon, label, extra = '') => `<button class="icon-btn sm tip below" data-p="${p}" aria-label="${label}" data-tip="${label}" ${extra}>${ic(icon)}</button>`;
  root.innerHTML = `
    <div class="pdfv-bar" role="toolbar" aria-label="Document">
      ${N > 1 ? `<span class="pdfv-grp">${B('thumbs', 'sidebar', 'Show page thumbnails', 'aria-pressed="false"')}</span><span class="pdfv-sep"></span>` : ''}
      <span class="pdfv-grp pdfv-nav" aria-label="Pages">
        <span class="pdfv-pg"><span class="pdfv-pgw">Page</span><input class="pdfv-pin" value="1" inputmode="numeric" autocomplete="off" aria-label="Page number"><span>of ${N}</span></span>
        ${N > 1 ? B('prev', 'chevU', 'Previous page') + B('next', 'chevD', 'Next page') : ''}
      </span>
      <span class="pdfv-sep"></span>
      <span class="pdfv-grp pdfv-zoom">${B('out', 'minus', 'Zoom out')}<button class="pdfv-zl tip below" data-p="actual" data-tip="Actual size" aria-label="Zoom level, click for actual size">100%</button>${B('in', 'plus', 'Zoom in')}
      <span class="pdfv-fits">${B('fitw', 'fitW', 'Fit to width', 'aria-pressed="false"')}${B('fitp', 'fitP', 'Fit to page', 'aria-pressed="false"')}</span></span>
      <span class="pdfv-grow"></span>
      <span class="pdfv-find">${B('find', 'search', 'Search in document')}<span class="pdfv-fx"><input class="pdfv-q" type="search" placeholder="Search in document" aria-label="Search in document" autocomplete="off" tabindex="-1"><span class="pdfv-cnt" aria-live="polite"></span>${B('fprev', 'chevU', 'Previous match')}${B('fnext', 'chevD', 'Next match')}${B('fclose', 'x', 'Close search')}</span></span>
      ${allowPrint || opts.onDownload ? '<span class="pdfv-sep"></span>' : ''}
      ${allowPrint ? B('print', 'print', 'Print') : ''}${opts.onDownload ? B('download', 'download', 'Download') : ''}
    </div>
    <div class="pdfv-body">
      ${N > 1 ? '<aside class="pdfv-thumbs" aria-label="Pages"><div class="pdfv-thl"></div></aside>' : ''}
      <div class="pdfv-scroll" tabindex="-1"><div class="pdfv-pages"></div></div>
    </div>`;
  const $p = (s) => root.querySelector(s);
  const sc = $p('.pdfv-scroll'), wrap = $p('.pdfv-pages'), thumbsEl = $p('.pdfv-thumbs'), thList = $p('.pdfv-thl'), pin = $p('.pdfv-pin'), zl = $p('.pdfv-zl'), qIn = $p('.pdfv-q'), cnt = $p('.pdfv-cnt');
  wrap.innerHTML = pages.map((p) => `<div class="pdfv-page" data-n="${p.n}"><div class="pdfv-hls"></div></div>`).join('');
  pages.forEach((p) => { p.el = wrap.children[p.n - 1]; p.hls = p.el.firstChild; });
  if (thumbsEl) {
    thList.innerHTML = pages.map((p) => `<button class="pdfv-th" data-p="page" data-n="${p.n}" aria-label="Page ${p.n}"><span class="pdfv-thc" style="aspect-ratio:${p.w} / ${p.h}"></span><small>${p.n}</small></button>`).join('');
    pages.forEach((p) => { p.th = thList.children[p.n - 1]; });
  }
  const st = { z: 1, fit: 'width', cur: 1, dead: false, lastTop: 0, lastLeft: 0, zt: null, near: new Set(), nearTh: new Set(), queue: false };
  const clampZ = (z) => Math.min(5, Math.max(0.25, z));
  const PAD_X = () => (small() ? 16 : 48);
  const fitZ = (mode) => {
    const p = pages[st.cur - 1] || pages[0];
    const aw = Math.max(120, sc.clientWidth - PAD_X()), ah = Math.max(120, sc.clientHeight - 32);
    const zw = aw / (p.w * CSS_PX), zp = Math.min(zw, ah / (p.h * CSS_PX));
    return mode === 'page' ? zp : zw;
  };
  function layout() {
    pages.forEach((p) => { p.el.style.width = Math.round(p.w * CSS_PX * st.z) + 'px'; p.el.style.height = Math.round(p.h * CSS_PX * st.z) + 'px'; });
    zl.textContent = Math.round(st.z * 100) + '%';
    $p('[data-p="fitw"]').setAttribute('aria-pressed', st.fit === 'width');
    $p('[data-p="fitp"]').setAttribute('aria-pressed', st.fit === 'page');
  }
  // Rendering: pages near the screen, current page first; the old picture stays until the sharper one is ready
  async function renderPage(p) {
    if (st.dead || p.rz === st.z) return;
    const z = st.z, dpr = Math.min(window.devicePixelRatio || 1, 3);
    let s = z * CSS_PX * dpr; const max = 4096 * 4096; if (p.w * p.h * s * s > max) s = Math.sqrt(max / (p.w * p.h));
    const vp = p.pg.getViewport({ scale: s });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    if (p.task) { try { p.task.cancel(); } catch (e) {} }
    p.task = p.pg.render({ canvasContext: c.getContext('2d'), viewport: vp });
    try { await p.task.promise; } catch (e) { if (z === st.z) p.rz = z; return; } finally { p.task = null; }
    if (st.dead || z !== st.z) return;
    const old = p.el.querySelector('canvas');
    p.el.insertBefore(c, p.hls); p.rz = z;
    if (old) { old.remove(); c.classList.add('on'); } else requestAnimationFrame(() => c.classList.add('on'));
  }
  async function renderThumb(p) {
    if (st.dead || p.thumb) return; p.thumb = true;
    const s = (112 * Math.min(window.devicePixelRatio || 1, 2)) / p.w;
    const vp = p.pg.getViewport({ scale: s });
    const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    try { await p.pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; } catch (e) { return; }
    if (st.dead) return; p.th.firstChild.appendChild(c); requestAnimationFrame(() => c.classList.add('on'));
  }
  async function pump() {
    if (st.queue || st.dead) return; st.queue = true;
    try {
      for (;;) {
        const pg = [...st.near].map((n) => pages[n - 1]).filter((p) => p.rz !== st.z).sort((a, b) => Math.abs(a.n - st.cur) - Math.abs(b.n - st.cur))[0];
        if (pg) { await renderPage(pg); if (st.dead) return; continue; }
        const th = thumbsEl && root.classList.contains('thumbs-on') && [...st.nearTh].map((n) => pages[n - 1]).find((p) => !p.thumb);
        if (th) { await renderThumb(th); if (st.dead) return; continue; }
        break;
      }
    } finally { st.queue = false; }
  }
  const io = new IntersectionObserver((es) => { es.forEach((e) => { const n = +e.target.dataset.n; e.isIntersecting ? st.near.add(n) : st.near.delete(n); }); pump(); }, { root: sc, rootMargin: '900px 200px' });
  pages.forEach((p) => io.observe(p.el));
  const ioT = thumbsEl && new IntersectionObserver((es) => { es.forEach((e) => { const n = +e.target.dataset.n; e.isIntersecting ? st.nearTh.add(n) : st.nearTh.delete(n); }); pump(); }, { root: thumbsEl, rootMargin: '400px 0px' });
  if (ioT) pages.forEach((p) => ioT.observe(p.th));
  // Which page is in view
  function track() {
    st.lastTop = sc.scrollTop; st.lastLeft = sc.scrollLeft;
    const mid = sc.scrollTop + sc.clientHeight * 0.4;
    let n = 1; for (const p of pages) { if (p.el.offsetTop <= mid) n = p.n; else break; }
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) n = N;
    if (n !== st.cur) { st.cur = n; showCur(); }
  }
  function showCur() {
    if (document.activeElement !== pin) pin.value = st.cur;
    if (N > 1) { $p('[data-p="prev"]').disabled = st.cur <= 1; $p('[data-p="next"]').disabled = st.cur >= N; }
    if (thumbsEl) { thList.querySelectorAll('.pdfv-th.on').forEach((t) => t.classList.remove('on')); const t = pages[st.cur - 1].th; t.classList.add('on'); if (root.classList.contains('thumbs-on')) { const r = t.offsetTop - thumbsEl.scrollTop; if (r < 0 || r + t.offsetHeight > thumbsEl.clientHeight) thumbsEl.scrollTo({ top: t.offsetTop - thumbsEl.clientHeight / 2 + t.offsetHeight / 2, behavior: calmMotion() ? 'auto' : 'smooth' }); } }
  }
  let raf = 0; sc.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; track(); }); }, { passive: true });
  const centerX = () => { const p = pages[st.cur - 1]; sc.scrollLeft = p.el.offsetLeft + p.el.offsetWidth / 2 - sc.clientWidth / 2; };
  const GAP_TOP = 12; // a page you jump to starts just below the toolbar, never under it
  function goPage(n, smooth = true) {
    n = Math.min(N, Math.max(1, n | 0)); const p = pages[n - 1];
    st.cur = n; showCur();
    sc.scrollTo({ top: p.el.offsetTop - GAP_TOP, behavior: smooth && !calmMotion() ? 'smooth' : 'auto' });
  }
  // Zoom: scale the pages smoothly around a point, then lay them out at the new size and keep that point still
  function setZoom(nz, fit = null, anchor = null, animate = true) {
    nz = clampZ(nz);
    if (st.zt) { clearTimeout(st.zt); st.zfin(); }
    st.fit = fit;
    if (Math.abs(nz - st.z) < 0.001) { layout(); return; }
    const ratio = nz / st.z;
    const cx = anchor ? anchor.x : sc.clientWidth / 2, cy = anchor ? anchor.y : sc.clientHeight / 2;
    const px = sc.scrollLeft + cx, py = sc.scrollTop + cy;
    const fin = () => { st.zt = null; wrap.style.transition = 'none'; wrap.style.transform = ''; st.z = nz; layout(); sc.scrollLeft = px * ratio - cx; sc.scrollTop = py * ratio - cy; track(); pump(); };
    if (!animate || calmMotion()) return fin();
    wrap.style.transformOrigin = `${px}px ${py}px`; wrap.style.transition = 'transform 180ms cubic-bezier(.2,.7,.2,1)'; wrap.style.transform = `scale(${ratio})`;
    st.zfin = fin; st.zt = setTimeout(fin, 185);
  }
  const stepZoom = (dir) => { const steps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]; const z = st.z; const nz = dir > 0 ? steps.find((s) => s > z + 0.01) || 5 : [...steps].reverse().find((s) => s < z - 0.01) || 0.25; setZoom(nz); };
  sc.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = sc.getBoundingClientRect(); setZoom(st.z * Math.exp(-e.deltaY * 0.0025), null, { x: e.clientX - r.left, y: e.clientY - r.top }, false); }, { passive: false });
  const ro = new ResizeObserver(() => { if (st.dead || !root.isConnected) return; if (st.fit) { const p = pages[st.cur - 1]; const off = sc.scrollTop - p.el.offsetTop; const z0 = st.z; setZoom(fitZ(st.fit), st.fit, null, false); sc.scrollTop = p.el.offsetTop + off * (st.z / z0); centerX(); } });
  ro.observe(sc);
  // Search: page text from pdf.js, matches drawn as highlights placed in % of the page, so zoom never moves them
  const texts = new Map(); let matches = [], mi = -1, seq = 0, qT = null;
  const pageText = (p) => { if (!texts.has(p.n)) texts.set(p.n, p.pg.getTextContent().then((tc) => { let str = ''; const map = []; tc.items.forEach((t, i) => { if (typeof t.str !== 'string') return; for (let k = 0; k < t.str.length; k++) map.push([i, k]); str += t.str; if (t.hasEOL) { str += ' '; map.push(null); } }); return { items: tc.items, styles: tc.styles || {}, str: str.toLowerCase(), map }; })); return texts.get(p.n); };
  const meas = document.createElement('canvas').getContext('2d');
  // Where a character sits inside a text run, measured with a matching font (proportional fonts make counting characters drift)
  const frac = (t, it2, k) => { if (k <= 0) return 0; if (k >= it2.str.length) return 1; const f = (t.styles[it2.fontName] || {}).fontFamily || 'sans-serif'; meas.font = `100px ${f}`; const all = meas.measureText(it2.str).width; return all ? meas.measureText(it2.str.slice(0, k)).width / all : k / it2.str.length; };
  function rectsFor(p, t, at, len) {
    const segs = new Map();
    for (let k = at; k < at + len; k++) { const m = t.map[k]; if (!m) continue; const s = segs.get(m[0]); if (s) s[1] = m[1] + 1; else segs.set(m[0], [m[1], m[1] + 1]); }
    const vp = p.pg.getViewport({ scale: 1 });
    return [...segs].map(([i, [a, b]]) => {
      const it2 = t.items[i], tr = it2.transform, fh = Math.hypot(tr[2], tr[3]) || it2.height || 10;
      const x0 = tr[4] + it2.width * frac(t, it2, a), x1 = tr[4] + it2.width * frac(t, it2, b);
      const p0 = vp.convertToViewportPoint(x0, tr[5] - fh * 0.22), p1 = vp.convertToViewportPoint(x1, tr[5] + fh * 0.84); const r = [p0[0], p0[1], p1[0], p1[1]];
      const l = Math.min(r[0], r[2]), tp = Math.min(r[1], r[3]);
      return [l / vp.width * 100, tp / vp.height * 100, Math.abs(r[2] - r[0]) / vp.width * 100, Math.abs(r[3] - r[1]) / vp.height * 100];
    });
  }
  async function runSearch(term) {
    st.qRan = term; const my = ++seq; term = term.trim().toLowerCase();
    pages.forEach((p) => { p.hls.innerHTML = ''; }); matches = []; mi = -1; root.classList.toggle('has-q', !!term);
    if (!term) { cnt.textContent = ''; return; }
    cnt.textContent = 'Searching…';
    for (const p of pages) {
      const t = await pageText(p); if (my !== seq || st.dead) return;
      let at = t.str.indexOf(term); const html = [];
      while (at >= 0) { const rs = rectsFor(p, t, at, term.length); const idx = matches.length; matches.push({ n: p.n }); html.push(rs.map((r) => `<i class="pdfv-hl" data-m="${idx}" style="left:${r[0]}%;top:${r[1]}%;width:${r[2]}%;height:${r[3]}%"></i>`).join('')); at = t.str.indexOf(term, at + term.length); }
      if (html.length) p.hls.insertAdjacentHTML('beforeend', html.join(''));
    }
    if (!matches.length) { cnt.textContent = 'No matches'; return; }
    const first = matches.findIndex((m) => m.n >= st.cur); showMatch(first < 0 ? 0 : first);
  }
  function showMatch(i) {
    if (!matches.length) return;
    mi = (i + matches.length) % matches.length;
    root.querySelectorAll('.pdfv-hl.cur').forEach((h) => h.classList.remove('cur'));
    const hs = root.querySelectorAll(`.pdfv-hl[data-m="${mi}"]`); hs.forEach((h) => h.classList.add('cur'));
    cnt.textContent = `${mi + 1} of ${matches.length}`;
    const p = pages[matches[mi].n - 1], h = hs[0]; if (!h) return;
    const top = p.el.offsetTop + h.offsetTop, left = p.el.offsetLeft + h.offsetLeft;
    const smooth = calmMotion() ? 'auto' : 'smooth';
    if (top < sc.scrollTop + 40 || top > sc.scrollTop + sc.clientHeight - 60) sc.scrollTo({ top: top - sc.clientHeight / 3, behavior: smooth });
    if (left < sc.scrollLeft || left > sc.scrollLeft + sc.clientWidth - 40) sc.scrollTo({ left: left - sc.clientWidth / 3, behavior: smooth });
  }
  qIn.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { qT = null; runSearch(qIn.value); }, 250); });
  const openFind = () => { root.classList.add('find-open'); qIn.tabIndex = 0; qIn.focus(); qIn.select(); };
  const closeFind = () => { root.classList.remove('find-open'); qIn.tabIndex = -1; if (qIn.value) { qIn.value = ''; runSearch(''); } qIn.blur(); };
  // Print: render each page to an image in a hidden frame, so the browser's PDF viewer never shows
  async function printDoc() {
    if (!allowPrint) return;
    toast('Getting the pages ready to print…');
    const urls = [];
    try {
      for (const p of pages) {
        const vp = p.pg.getViewport({ scale: 2 }); const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        await p.pg.render({ canvasContext: g, viewport: vp, intent: 'print' }).promise;
        urls.push(URL.createObjectURL(await new Promise((r) => c.toBlob(r, 'image/png'))));
      }
    } catch (e) { urls.forEach((u) => URL.revokeObjectURL(u)); toast('Couldn’t print'); return; }
    printImages(urls, opts.name);
  }
  function toggleThumbs(on, save = true) {
    if (!thumbsEl) return;
    on = on == null ? !root.classList.contains('thumbs-on') : on;
    root.classList.toggle('thumbs-on', on);
    const b = $p('[data-p="thumbs"]'); b.setAttribute('aria-pressed', on); b.dataset.tip = on ? 'Hide page thumbnails' : 'Show page thumbnails'; b.setAttribute('aria-label', b.dataset.tip);
    if (save && !small()) store.set(THUMBS_KEY, on);
    if (on) { showCur(); pump(); }
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled) return;
    const a = b.dataset.p;
    if (a === 'prev') goPage(st.cur - 1); else if (a === 'next') goPage(st.cur + 1);
    else if (a === 'page') { goPage(+b.dataset.n); if (small()) toggleThumbs(false, false); }
    else if (a === 'thumbs') toggleThumbs();
    else if (a === 'in') stepZoom(1); else if (a === 'out') stepZoom(-1); else if (a === 'actual') setZoom(1);
    else if (a === 'fitw') { setZoom(fitZ('width'), 'width'); setTimeout(centerX, 200); } else if (a === 'fitp') { setZoom(fitZ('page'), 'page'); setTimeout(() => { centerX(); goPage(st.cur); }, 200); }
    else if (a === 'find') { root.classList.contains('find-open') ? qIn.focus() : openFind(); }
    else if (a === 'fclose') closeFind();
    else if (a === 'fnext') showMatch(mi + 1); else if (a === 'fprev') showMatch(mi - 1);
    else if (a === 'download' && opts.onDownload) opts.onDownload();
    else if (a === 'print') printDoc();
  });
  pin.addEventListener('focus', () => pin.select());
  pin.addEventListener('blur', () => { pin.value = st.cur; });
  return {
    root, pages: N,
    // Opens fit to width: the text is readable right away, the page fills the space between the arrows
    start() { layout(); setZoom(fitZ('width'), 'width', null, false); layout(); sc.scrollTop = 0; centerX(); showCur(); track(); toggleThumbs(root.classList.contains('thumbs-on'), false); },
    reattach() { requestAnimationFrame(() => { sc.scrollTop = st.lastTop; sc.scrollLeft = st.lastLeft; }); },
    destroy() { st.dead = true; io.disconnect(); if (ioT) ioT.disconnect(); ro.disconnect(); clearTimeout(qT); pages.forEach((p) => { if (p.task) try { p.task.cancel(); } catch (e) {} }); task.destroy(); },
    // Keys while the document is open. Returns true when the viewer handled it.
    key(e) {
      const t = e.target;
      if (t === qIn) {
        if (e.key === 'Enter') { e.preventDefault(); if (qT || st.qRan !== qIn.value) { clearTimeout(qT); qT = null; runSearch(qIn.value); } else showMatch(mi + (e.shiftKey ? -1 : 1)); }
        else if (e.key === 'Escape') { e.preventDefault(); if (qIn.value) { qIn.value = ''; runSearch(''); } else closeFind(); }
        return true;
      }
      if (t === pin) {
        if (e.key === 'Enter') { e.preventDefault(); const n = parseInt(pin.value, 10); if (n >= 1 && n <= N) goPage(n); pin.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); pin.blur(); }
        return true;
      }
      if (t.closest && t.closest('input, textarea')) return false;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); return true; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); printDoc(); return true; }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); goPage(st.cur - 1); return true; }
      if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown') { e.preventDefault(); goPage(st.cur + 1); return true; }
      if (k === 'Home') { e.preventDefault(); goPage(1); return true; }
      if (k === 'End') { e.preventDefault(); goPage(N); return true; }
      if (k === '+' || k === '=') { e.preventDefault(); stepZoom(1); return true; }
      if (k === '-') { e.preventDefault(); stepZoom(-1); return true; }
      if (k === '0') { e.preventDefault(); setZoom(1); return true; }
      return false;
    },
  };
}

// Prints a list of page images from a hidden frame (no browser PDF UI)
function printImages(urls, title) {
  const fr = document.createElement('iframe'); fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  fr.srcdoc = `<!doctype html><html><head><title>${esc(title || '')}</title><style>@page{margin:0}html,body{margin:0;background:#fff}img{display:block;width:100%;break-after:page}img:last-child{break-after:auto}</style></head><body>${urls.map((u) => `<img src="${u}" alt="">`).join('')}</body></html>`;
  fr.onload = async () => { const ims = [...fr.contentDocument.images]; await Promise.all(ims.map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))); fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => { fr.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }, 60000); };
  document.body.appendChild(fr);
}

function docFormat(name, mime = '') {
  const ext = (String(name).split('.').pop() || '').toLowerCase();
  if (['docx', 'docm', 'dotx', 'dotm'].includes(ext) || /wordprocessingml/.test(mime)) return 'docx';
  if (['xlsx', 'xlsm', 'xltx', 'xltm'].includes(ext) || /spreadsheetml/.test(mime)) return 'xlsx';
  if (['csv', 'tsv'].includes(ext) || mime === 'text/csv') return 'csv';
  if (ext === 'ods') return 'ods';
  if (['pptx', 'pptm', 'ppsx', 'potx'].includes(ext) || /presentationml/.test(mime)) return 'pptx';
  if (ext === 'odt') return 'odt';
  if (ext === 'odp') return 'odp';
  if (ext === 'rtf' || mime === 'application/rtf') return 'rtf';
  return null;
}

// Office and OpenDocument files: the reader (viewer-office.js) loads the first time one is opened
let officeP = null;
const loadOffice = () => { if (!officeP) officeP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = BASE + 'viewer-office.js?v=1'; s.onload = res; s.onerror = () => { officeP = null; rej(new Error('Couldn’t load the document reader')); }; document.head.appendChild(s); }); return officeP; };
const mountDoc = (buf, opts) => loadOffice().then(() => SV.mountDocNow(buf, opts));
const docThumb = (buf, format, edge) => loadOffice().then(() => SV.docThumbNow(buf, format, edge));
// A small picture of a PDF's first page (grid cards)
async function pdfThumb(buf, edge = 640) {
  const lib = await loadPdfjs(); const task = lib.getDocument(pdfOpts(buf));
  try {
    const doc = await task.promise; const pg = await doc.getPage(1); const vp1 = pg.getViewport({ scale: 1 });
    const crop = Math.min(vp1.height, vp1.width * 1.3); // portrait pages: the top of the page, like the card shows
    const s = Math.min(edge / Math.min(vp1.width, crop), 3); const vp = pg.getViewport({ scale: s });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(crop * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82)) || await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    if (!blob) throw new Error('Couldn’t make a picture of the PDF');
    return { blob, w: c.width, h: c.height };
  } finally { task.destroy(); }
}
const SV = window.ShelfViewer = { mountPdf, mountDoc, docFormat, docThumb, pdfThumb, loadPdfjs, pdfAbs, pdfOpts, calmMotion, esc, base: BASE, icons: P };
})();

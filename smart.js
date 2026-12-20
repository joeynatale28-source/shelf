/* Shelf smart search: finds files and photos by what's inside them, not only their names.
   Everything is read on this device:
     - pictures: objects, scenes and colors, plus a "meaning" fingerprint (MobileCLIP in smart-worker.js)
     - text in pictures and scanned PDFs: OCR (Tesseract, vendored in vendor/tesseract)
     - documents: text pulled out of PDF (pdf.js), Word, Excel, PowerPoint, OpenDocument and plain text files
   Only that text and fingerprint are saved, in search_index (your own rows; RLS on the server).
   Indexing runs after each upload and works through older files in the background, one file at a time.
   On phones and small-memory devices pictures and scans are left for a computer to index (the model is too heavy). */
(() => {
'use strict';
const VERSION = 3; // bump to re-index everything
const MIN_SIM = 0.19; // how close a photo must look to the words, for "looks like" matches (measured: real matches 0.19-0.31, others under 0.18)
const TEXT_MAX = 150000;
const DOC_EXT = { docx: 'docx', docm: 'docx', dotx: 'docx', xlsx: 'xlsx', xlsm: 'xlsx', pptx: 'pptx', odt: 'odf', ods: 'odf', odp: 'odf' };
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'js', 'ts', 'css', 'html', 'htm', 'py', 'xml', 'yml', 'yaml', 'log', 'ini', 'toml', 'sql', 'sh', 'java', 'c', 'cpp', 'h', 'swift', 'kt', 'go', 'rs', 'rb', 'php', 'tex', 'srt', 'vtt', 'rtf']);
const IMG_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp']);
const LIMIT = { image: 40e6, pdf: 60e6, doc: 40e6, text: 20e6 };

let C = null; // context from app.js
const st = { queue: [], queued: new Set(), done: new Set(), running: false, total: 0, finished: 0, off: false, pauseUntil: 0, model: null, current: null };
const cache = new Map(); // query -> { lex, sem }

// Devices that can run the image model: not phones, and not low-memory devices
const phone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const canVision = () => !phone() && (navigator.deviceMemory || 8) >= 4 && typeof OffscreenCanvas !== 'undefined' && typeof WebAssembly === 'object';

const extOf = (name) => (name.includes('.') ? name.split('.').pop() : '').toLowerCase();
function kindFor(x) {
  const e = extOf(x.name), m = x.mime || '';
  if (m === 'image/heic' || m === 'image/heif' || e === 'heic' || e === 'heif' || e === 'svg') return null;
  if (m.startsWith('image/') || IMG_EXT.has(e)) return 'image';
  if (m === 'application/pdf' || e === 'pdf') return 'pdf';
  if (DOC_EXT[e]) return 'doc';
  if (TEXT_EXT.has(e) || m.startsWith('text/')) return 'text';
  return null;
}

// ---------- Worker (image model) ----------
let W = null, wSeq = 0; const wWait = new Map();
function worker() {
  if (W) return W;
  W = new Worker(new URL('smart-worker.js?v=4', location.href), { type: 'module' });
  W.onmessage = (e) => {
    const d = e.data;
    if (d.type === 'progress') { st.model = { what: d.what, pct: Math.round(d.loaded / d.total * 100) }; note(); return; }
    const w = wWait.get(d.id); if (!w) return; wWait.delete(d.id);
    d.ok ? w.res(d.res) : w.rej(new Error(d.err));
  };
  W.onerror = (e) => { wWait.forEach((w) => w.rej(new Error(e.message || 'Image model failed to start'))); wWait.clear(); W = null; };
  return W;
}
function call(type, data = {}, transfer) {
  if (type !== 'rest') quiet(); // searches keep the worker open; it closes after a few quiet minutes
  return new Promise((res, rej) => { const id = ++wSeq; wWait.set(id, { res, rej }); worker().postMessage({ id, type, ...data }, transfer || []); });
}

// ---------- OCR ----------
let tessP = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Couldn’t load ' + src)); document.head.appendChild(s); }); }
function tess() {
  if (!tessP) tessP = (async () => {
    const base = new URL('vendor/tesseract/', location.href).href;
    if (!window.Tesseract) await loadScript(base + 'tesseract.min.js');
    return window.Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base + 'core/', langPath: base + 'lang', gzip: true, workerBlobURL: false, logger: () => {} });
  })().catch((e) => { tessP = null; throw e; });
  return tessP;
}
async function toCanvas(src, max) {
  const bmp = src instanceof Blob ? await createImageBitmap(src) : src;
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  if (bmp.close) bmp.close();
  return cv;
}
async function ocr(canvas) {
  const w = await tess();
  const { data } = await w.recognize(canvas);
  if (!data || (data.confidence || 0) < 50) return '';
  // Keep only real-looking words: OCR on photos makes noise
  return clean((data.text || '').split(/\s+/).filter((t) => /[A-Za-z0-9]{2,}/.test(t) && !/^[^A-Za-z0-9]*(.)\1{3,}/.test(t)).join(' '));
}

// ---------- Text out of documents ----------
const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, TEXT_MAX);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, c) => c[0] === '#' ? String.fromCodePoint(parseInt(c[1] === 'x' || c[1] === 'X' ? c.slice(2) : c.slice(1), c[1] === 'x' || c[1] === 'X' ? 16 : 10) || 32) : ENT[c] ?? m);
const xmlText = (xml, para) => unxml(xml.replace(para, '\n').replace(/<(w:tab|w:br|a:br|text:tab|text:line-break)\b[^>]*\/>/g, ' ').replace(/<[^>]+>/g, ''));

async function unzip(buf, want) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), out = [];
  let e = buf.byteLength - 22; const stop = Math.max(0, e - 65557);
  while (e >= stop && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < stop) throw new Error('Not a zip file');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  const td = new TextDecoder();
  for (let i = 0; i < n && p + 46 <= buf.byteLength; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const raw = u8.subarray(start, start + csize);
    let bytes;
    if (method === 0) bytes = raw;
    else if (method === 8) bytes = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else continue;
    out.push({ name, text: td.decode(bytes) });
  }
  return out;
}
const num = (s) => +((s.match(/(\d+)\.xml$/) || [0, 0])[1]);
async function docText(blob, ext) {
  const t = DOC_EXT[ext], buf = await blob.arrayBuffer();
  if (t === 'docx') return (await unzip(buf, (n) => /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/.test(n))).sort((a, b) => (b.name === 'word/document.xml') - (a.name === 'word/document.xml')).map((f) => xmlText(f.text, /<\/w:p>/g)).join('\n');
  if (t === 'pptx') return (await unzip(buf, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n))).sort((a, b) => (a.name.includes('notes') - b.name.includes('notes')) || num(a.name) - num(b.name)).map((f) => xmlText(f.text, /<\/a:p>/g)).join('\n');
  if (t === 'xlsx') {
    const fs = await unzip(buf, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const parts = [];
    fs.forEach((f) => {
      if (f.name === 'xl/workbook.xml') { (f.text.match(/<sheet\b[^>]*\bname="([^"]*)"/g) || []).forEach((m) => parts.push(unxml(m.replace(/.*name="([^"]*)".*/, '$1')))); return; }
      if (f.name === 'xl/sharedStrings.xml') { (f.text.match(/<si>[\s\S]*?<\/si>/g) || []).forEach((si) => parts.push(xmlText(si, /<\/t>/g).replace(/\n/g, ''))); return; }
      (f.text.match(/<is>[\s\S]*?<\/is>/g) || []).forEach((is) => parts.push(xmlText(is, /<\/t>/g).replace(/\n/g, '')));
    });
    return parts.join('\n');
  }
  return (await unzip(buf, (n) => n === 'content.xml')).map((f) => xmlText(f.text, /<\/text:(p|h)>/g)).join('\n');
}
async function textFile(blob, ext) {
  let s = await blob.slice(0, 600000).text();
  if (ext === 'html' || ext === 'htm' || ext === 'xml') s = unxml(s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '));
  if (ext === 'rtf') s = s.replace(/\\'[0-9a-f]{2}/gi, ' ').replace(/\\[a-z]+-?\d* ?/gi, ' ').replace(/[{}]/g, ' ');
  return s;
}
async function pdfText(blob, scans) {
  const lib = await C.loadPdfjs();
  const task = lib.getDocument({ data: await blob.arrayBuffer(), cMapUrl: C.pdfAbs('cmaps/'), cMapPacked: true, standardFontDataUrl: C.pdfAbs('standard_fonts/'), wasmUrl: C.pdfAbs('wasm/'), isEvalSupported: false, enableXfa: false });
  const doc = await task.promise;
  try {
    const out = []; let len = 0;
    for (let i = 1; i <= Math.min(doc.numPages, 80) && len < TEXT_MAX; i++) {
      const pg = await doc.getPage(i); const tc = await pg.getTextContent();
      const s = tc.items.map((t) => t.str + (t.hasEOL ? '\n' : ' ')).join(''); out.push(s); len += s.length;
      pg.cleanup();
    }
    let text = out.join('\n');
    // A scan: no text layer. Read the first pages with OCR (computers only).
    if (text.replace(/\s/g, '').length < 40) {
      if (!scans) return null;
      const got = [];
      for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
        const pg = await doc.getPage(i); const vp = pg.getViewport({ scale: 1 }); const sc = Math.min(2.2, 1800 / Math.max(vp.width, vp.height));
        const v = pg.getViewport({ scale: sc }); const cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height);
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        await pg.render({ canvasContext: cx, viewport: v }).promise; pg.cleanup();
        got.push(await ocr(cv)); cv.width = cv.height = 0;
      }
      text = got.join('\n');
    }
    return text;
  } finally { task.destroy(); }
}

// ---------- Index one file ----------
const vecStr = (a) => '[' + a.join(',') + ']';
async function save(x, row) {
  const { error } = await C.sb.from('shelf_search_index').upsert({ file_id: x.id, owner: C.me().id, version: VERSION, labels: (row.labels || '').slice(0, 4000), colors: (row.colors || '').slice(0, 400), content: clean(row.content || ''), embedding: row.embedding ? vecStr(row.embedding) : null, indexed_at: new Date().toISOString() }, { onConflict: 'file_id' });
  if (error) throw Object.assign(new Error(error.message), { fatal: true });
  st.done.add(x.id); cache.clear();
}
// Returns false when this device should leave the file for another (a computer)
async function indexOne(x, blob) {
  const k = kindFor(x); if (!k) return true;
  if (x.size > LIMIT[k]) { await save(x, {}); return true; }
  const vision = canVision();
  if (k === 'image' && !vision) return false;
  if (!blob) blob = await C.fetchObject(x);
  let row = {};
  try {
    if (k === 'image') {
      const r = await call('image', { blob });
      row = { labels: r.labels, colors: r.colors, embedding: r.embedding };
      if (r.texty || /screen|scan|receipt|note|doc|page|whiteboard|slide|menu|ticket|invoice/i.test(x.name)) {
        try { row.content = await ocr(await toCanvas(blob, 2000)); } catch (e) { console.warn('smart: ocr', x.name, e); }
      }
      if (window.SHELF_SMART_DEBUG) console.log('smart:', x.name, r.top, r.colors, row.content ? row.content.slice(0, 80) : '');
    } else if (k === 'pdf') {
      const t = await pdfText(blob, vision);
      if (t == null) return false;
      row = { content: t };
    } else if (k === 'doc') row = { content: await docText(blob, extOf(x.name)) };
    else row = { content: await textFile(blob, extOf(x.name)) };
  } catch (e) {
    // The image model itself failed to load (network, no WebAssembly): try again later instead of marking the file done
    if (/model|onnx|wasm|fetch|network|load|worker|import/i.test(e.message || '') && k === 'image') throw e;
    console.warn('smart: could not read', x.name, e);
    row = {};
  }
  await save(x, row);
  return true;
}

// ---------- Background queue ----------
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 200)));
const blobs = new Map(); // fresh uploads: use the local file, no re-download
function enqueue(x, file) {
  if (!x || !C || st.off || st.done.has(x.id) || st.queued.has(x.id) || !kindFor(x)) return;
  if (file) blobs.set(x.id, file);
  st.queue.unshift(x.id); st.queued.add(x.id); st.total++; note(); run();
}
async function run() {
  if (st.running || st.off) return;
  st.running = true;
  try {
    while (st.queue.length) {
      if (Date.now() < st.pauseUntil) break;
      if (C.busy()) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      await idle();
      const id = st.queue.shift(); st.queued.delete(id);
      const x = C.item(id);
      if (!x || x.trashed || st.done.has(id)) { st.finished++; continue; }
      st.current = x.name; note();
      try { await indexOne(x, blobs.get(id)); }
      catch (e) {
        if (e.fatal && /search_index|relation|does not exist|schema cache/i.test(e.message)) { st.off = true; console.info('smart search: index table not set up yet'); break; }
        console.warn('smart: paused', e); st.queue.unshift(id); st.queued.add(id); st.pauseUntil = Date.now() + 5 * 60e3; setTimeout(run, 5 * 60e3 + 50); break;
      }
      blobs.delete(id); st.finished++; note();
    }
  } finally { st.running = false; st.current = null; if (!st.queue.length) { st.total = st.finished = 0; st.model = null; rest(); } note(); }
}
// Nothing left to read: give back the memory the readers hold. The OCR engine and the picture model are only needed
// while indexing (the next upload loads them again); the small text model stays for searches, and the whole model
// worker closes after a few quiet minutes (the next "looks like" search reopens it from the browser's cache).
let restT = null;
function rest() {
  if (tessP) { const p = tessP; tessP = null; p.then((w) => w.terminate()).catch(() => {}); }
  if (W) call('rest').catch(() => {});
  quiet();
}
function quiet() {
  clearTimeout(restT);
  restT = setTimeout(() => { restT = null; if (st.running || st.queue.length || wWait.size || !W) return; W.terminate(); W = null; }, 5 * 60e3);
}
async function backfill() {
  if (!C || st.off) return;
  try {
    const have = new Map(); let from = 0;
    for (;;) {
      const { data, error } = await C.sb.from('shelf_search_index').select('file_id,version').eq('owner', C.me().id).range(from, from + 999);
      if (error) { if (/search_index|does not exist|schema cache/i.test(error.message)) { st.off = true; return; } throw error; }
      data.forEach((r) => have.set(r.file_id, r.version)); if (data.length < 1000) break; from += 1000;
    }
    have.forEach((v, id) => { if (v >= VERSION) st.done.add(id); });
    const vision = canVision();
    const todo = C.myFiles().filter((x) => !st.done.has(x.id) && !st.queued.has(x.id) && kindFor(x) && (vision || kindFor(x) !== 'image')).sort((a, b) => b.modified - a.modified);
    todo.forEach((x) => { st.queue.push(x.id); st.queued.add(x.id); });
    st.total += todo.length; note(); run();
  } catch (e) { console.warn('smart: backfill', e); }
}

// ---------- Search ----------
async function rpc(q, vec) {
  const { data, error } = await C.sb.rpc('shelf_smart_search', vec ? { p_q: q, p_vec: vecStr(vec), p_min: MIN_SIM } : { p_q: q });
  if (error) { if (/smart_search|does not exist|schema cache/i.test(error.message)) return []; throw error; }
  return data || [];
}
let semOK = true;
function search(q) {
  q = q.trim(); if (!C || q.length < 2) return null;
  if (cache.has(q)) return cache.get(q);
  const ent = {};
  ent.lex = rpc(q).catch((e) => { console.warn('smart: search', e); return []; });
  ent.sem = canVision() && semOK && /[a-z]{3,}/i.test(q)
    ? call('text', { q }).then((v) => rpc(q, v)).catch((e) => { console.warn('smart: meaning search off', e); semOK = false; return null; })
    : Promise.resolve(null);
  ent.lex.then((r) => { ent.lexDone = r; }); ent.sem.then((r) => { ent.semDone = r; });
  cache.set(q, ent); if (cache.size > 40) cache.delete(cache.keys().next().value);
  return ent;
}

// ---------- Status for the search page ----------
let noteT = null;
function note() { if (noteT) return; noteT = setTimeout(() => { noteT = null; if (C && C.onStatus) C.onStatus(); }, 400); }
function status() {
  const left = st.queue.length + (st.running && st.current ? 1 : 0);
  return { off: st.off, left, model: st.model, vision: canVision() };
}

window.ShelfSmart = {
  init(ctx) { C = ctx; st.off = false; setTimeout(backfill, 4000); },
  reset() { st.queue = []; st.queued.clear(); st.done.clear(); st.total = st.finished = 0; cache.clear(); blobs.clear(); },
  enqueue, search, status, kindFor,
  peek: (q) => cache.get(q.trim()),
};
})();

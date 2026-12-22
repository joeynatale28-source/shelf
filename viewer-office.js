/* Shelf document viewer, part 2: Office and OpenDocument files, read in the browser (nothing is uploaded anywhere).
   Loaded by viewer.js the first time a document is opened. Adds to window.ShelfViewer:
     docFormat(name, mime)        -> 'docx' | 'xlsx' | 'csv' | 'ods' | 'pptx' | 'odt' | 'odp' | 'rtf' | null
     mountDoc(buf, opts)          -> controller like mountPdf's ({ root, start, reattach, destroy, key })
                                     opts: { name, format, onDownload, allowPrint, allowCopy, toast }
     docThumb(buf, format)        -> { blob, w, h } picture of the first page / slide / sheet
   Word (.docx) uses docx-preview (vendor/office, Apache-2.0) on JSZip (MIT). Spreadsheets, slides, OpenDocument and
   RTF are read by the code below. What a browser can't do faithfully (charts, SmartArt, legacy binary .doc/.xls/.ppt,
   Apple iWork) is left out or shown as a plain box: never made up. */
(() => {
'use strict';
const SV = window.ShelfViewer;
const esc = SV.esc, calmMotion = SV.calmMotion;
const BASE = SV.base;
const scripts = new Map();
const loadScript = (src) => {
  if (!scripts.has(src)) scripts.set(src, new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { scripts.delete(src); rej(new Error('Couldn’t load the document reader')); }; document.head.appendChild(s); }));
  return scripts.get(src);
};
const loadZip = () => loadScript(BASE + 'vendor/office/jszip.min.js').then(() => window.JSZip);
const loadDocx = () => loadZip().then(() => loadScript(BASE + 'vendor/office/docx-preview.min.js')).then(() => window.docx);

const docFormat = SV.docFormat;

// ---------- small XML helpers (namespace-blind: match on local names) ----------
const parseXml = (t) => new DOMParser().parseFromString(t, 'application/xml');
const kids = (el, n) => (el ? [...el.children].filter((c) => !n || c.localName === n) : []);
const kid = (el, n) => (el ? [...el.children].find((c) => c.localName === n) || null : null);
const path = (el, p) => p.split('/').reduce((e, n) => kid(e, n), el);
const attr = (el, n) => { if (!el) return null; if (el.hasAttribute(n)) return el.getAttribute(n); for (const a of el.attributes) if (a.localName === n) return a.value; return null; };
const rid = (el) => { if (!el) return null; for (const a of el.attributes) if (a.localName === 'id' && /relationships/.test(a.namespaceURI || '')) return a.value; return null; }; // r:id, not the plain id
const num = (v, d = 0) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const descAll = (el, n) => (el ? [...el.getElementsByTagNameNS('*', n)] : []);
const hex6 = (v) => (/^[0-9a-f]{6}$/i.test(v || '') ? v.toUpperCase() : null);
const fontName = (f) => String(f || '').replace(/[^\w \-]/g, '').trim();
const fontStack = (f) => { const n = fontName(f); return `${n ? `'${n}', ` : ''}Calibri, Carlito, Arial, Helvetica, sans-serif`; };
async function zipText(zip, p) { const f = zip.file(p); return f ? f.async('string') : null; }
async function zipXml(zip, p) { const t = await zipText(zip, p); return t ? parseXml(t) : null; }
const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1);
function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dirOf(base) + target).split('/'); const out = [];
  parts.forEach((s) => { if (s === '..') out.pop(); else if (s !== '.') out.push(s); });
  return out.join('/');
}
async function rels(zip, p) {
  const r = await zipXml(zip, dirOf(p) + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels'); const m = new Map();
  if (r) kids(r.documentElement, 'Relationship').forEach((x) => { if (attr(x, 'TargetMode') === 'External') return; m.set(attr(x, 'Id'), { type: attr(x, 'Type') || '', target: resolvePath(p, attr(x, 'Target') || '') }); });
  return m;
}
const IMG_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff' };
// Pictures inside a document become blob: URLs owned by the viewer (freed when it closes)
function blobStore() {
  const urls = new Map();
  return {
    async get(zip, p) {
      if (urls.has(p)) return urls.get(p);
      const f = zip.file(p); const t = IMG_TYPES[(p.split('.').pop() || '').toLowerCase()];
      const u = f && t ? URL.createObjectURL(new Blob([await f.async('uint8array')], { type: t })) : null;
      urls.set(p, u); return u;
    },
    free() { urls.forEach((u) => u && URL.revokeObjectURL(u)); urls.clear(); },
  };
}

// ---------- colors ----------
function hexToRgb(h) { return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function rgbToHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hslToRgb([h, s, l]) { if (!s) { const v = Math.round(l * 255); return [v, v, v]; } const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255)); }
const rgbHex = (c) => c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
function tintHex(h, tint) { if (!tint) return h; const [hh, s, l] = rgbToHsl(hexToRgb(h)); const nl = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint; return rgbHex(hslToRgb([hh, s, Math.max(0, Math.min(1, nl))])); }
// A DrawingML color element (srgbClr, schemeClr…) with its modifiers -> CSS color
function dmlColor(holder, scheme) {
  if (!holder) return null;
  const c = [...holder.children].find((e) => /^(srgbClr|schemeClr|sysClr|prstClr|scrgbClr|hslClr)$/.test(e.localName)); if (!c) return null;
  let h = null;
  if (c.localName === 'srgbClr') h = hex6(attr(c, 'val'));
  else if (c.localName === 'sysClr') h = hex6(attr(c, 'lastClr')) || (attr(c, 'val') === 'window' ? 'FFFFFF' : '000000');
  else if (c.localName === 'schemeClr') h = scheme ? scheme(attr(c, 'val')) : null;
  else if (c.localName === 'prstClr') h = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '00FF00', blue: '0000FF', yellow: 'FFFF00', gray: '808080' }[attr(c, 'val')] || '000000';
  else if (c.localName === 'scrgbClr') h = rgbHex(['r', 'g', 'b'].map((k) => num(attr(c, k)) / 100000 * 255));
  if (!h) return null;
  let rgb = hexToRgb(h), a = 1;
  for (const m of c.children) {
    const v = num(attr(m, 'val')) / 100000;
    if (m.localName === 'lumMod') { const hsl = rgbToHsl(rgb); hsl[2] *= v; rgb = hslToRgb(hsl); }
    else if (m.localName === 'lumOff') { const hsl = rgbToHsl(rgb); hsl[2] = Math.min(1, hsl[2] + v); rgb = hslToRgb(hsl); }
    else if (m.localName === 'tint') rgb = rgb.map((x) => x + (255 - x) * (1 - v));
    else if (m.localName === 'shade') rgb = rgb.map((x) => x * v);
    else if (m.localName === 'alpha') a = v;
  }
  return a < 1 ? `rgba(${rgb.join(',')},${a.toFixed(2)})` : '#' + rgbHex(rgb);
}

// ---------- Word (.docx) ----------
// docx-preview builds the pages; Shelf then strips anything active (scripts, event handlers, javascript: links)
function sanitize(root) {
  root.querySelectorAll('script, iframe, object, embed, link, meta, base, form, input, button, textarea, select').forEach((e) => e.remove());
  const ok = (v) => /^(https?:|mailto:|tel:|#|blob:|data:image\/)/i.test(String(v).trim());
  root.querySelectorAll('*').forEach((e) => {
    [...e.attributes].forEach((a) => { const n = a.name.toLowerCase(); if (n.startsWith('on')) e.removeAttribute(a.name); else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action' || n === 'formaction') && !ok(a.value)) e.removeAttribute(a.name); });
    if (e.tagName === 'A' && e.getAttribute('href') && !e.getAttribute('href').startsWith('#')) { e.target = '_blank'; e.rel = 'noopener noreferrer'; }
  });
}
async function buildDocx(buf) {
  const lib = await loadDocx();
  const body = document.createElement('div'), styles = document.createElement('div');
  await lib.renderAsync(buf, body, styles, { className: 'docx', inWrapper: false, ignoreLastRenderedPageBreak: false, renderAltChunks: false, renderComments: false, renderChanges: false, useBase64URL: false, experimental: true });
  sanitize(body); styles.querySelectorAll('*:not(style)').forEach((e) => e.remove());
  // List bullets drawn in the Symbol/Wingdings fonts (which browsers don't have): use the matching Unicode bullet
  const PUA = { '\uF0B7': '•', '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓', '\uF076': '❖', '\uF06E': '■', '\uF0A8': '▪', '\uF0E0': '➔' };
  styles.querySelectorAll('style').forEach((st) => {
    st.textContent = st.textContent.replace(/content:\s*"([^"]*)";([^}]*?)font-family:\s*(Symbol|Wingdings[^;]*|"Wingdings[^"]*");/g, (m, c, mid) => {
      let t = c.replace(/\\([0-9a-fA-F]{1,6}) ?/g, (q, h) => String.fromCodePoint(parseInt(h, 16)));
      t = t.replace(/[\uF000-\uF0FF]/g, (ch) => PUA[ch] || '•'); if (!t.replace(/\t/g, '').trim()) t = '•' + t;
      return `content: "${t.replace(/\t/g, '\\9 ').replace(/"/g, '')}";${mid}`;
    });
  });
  const pages = [...body.children].filter((e) => e.tagName === 'SECTION');
  if (!pages.length) throw new Error('empty document');
  // Some files (exports from web apps) carry a page margin of almost nothing on one side: Word lets the text run to the
  // paper's edge, which reads as cut off here. Give such a side the other side's margin (at least half an inch).
  pages.forEach((p) => {
    const pt = (v) => (/pt$/.test(v) ? parseFloat(v) : NaN), L = pt(p.style.paddingLeft), R = pt(p.style.paddingRight);
    if (R < 18 && L >= 0) p.style.paddingRight = Math.min(72, Math.max(36, L)) + 'pt';
    if (L < 18 && R >= 0) p.style.paddingLeft = Math.min(72, Math.max(36, R)) + 'pt';
  });
  return { kind: 'pages', label: 'Page', pages, styles: [...styles.children], fit: 'width', maxFit: 1.6 };
}

// ---------- Spreadsheets (.xlsx, .ods, .csv) ----------
const COL = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const cellRef = (r) => { const m = /^([A-Z]+)(\d+)$/.exec(r || ''); if (!m) return null; let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return [num(m[2]) - 1, c - 1]; };
const INDEXED = ['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','800000','008000','000080','808000','800080','008080','C0C0C0','808080','9999FF','993366','FFFFCC','CCFFFF','660066','FF8080','0066CC','CCCCFF','000080','FF00FF','FFFF00','00FFFF','800080','800000','008080','0000FF','00CCFF','CCFFFF','CCFFCC','FFFF99','99CCFF','FF99CC','CC99FF','FFCC99','3366FF','33CCCC','99CC00','FFCC00','FF9900','FF6600','666699','969696','003366','339966','003300','333300','993300','993366','333399','333333'];
const BUILTIN_FMT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 44: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@' };
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function splitSections(code) { const out = []; let cur = '', q = false; for (let i = 0; i < code.length; i++) { const ch = code[i]; if (ch === '"') q = !q; if (ch === '\\' && !q) { cur += ch + (code[i + 1] || ''); i++; continue; } if (ch === ';' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }
// Excel number formats, the common parts: decimals, thousands, percent, currency, scientific, dates and times
function fmtValue(v, code, d1904) {
  if (typeof v !== 'number' || !isFinite(v)) return String(v ?? '');
  code = code || 'General';
  const secs = splitSections(code);
  let sec = secs[0], neg = false;
  if (v < 0 && secs.length > 1) { sec = secs[1]; v = -v; neg = true; } else if (v === 0 && secs.length > 2) sec = secs[2];
  let color = null; sec = sec.replace(/\[(Red|Blue|Green|Black|White|Yellow|Magenta|Cyan|Color\s*\d+)\]/gi, (m, c) => { color = c; return ''; });
  sec = sec.replace(/\[\$([^\]-]*)(-[0-9A-Fa-f]+)?\]/g, (m, s) => (s ? `"${s}"` : '')).replace(/\[[<>=][^\]]*\]/g, '');
  const bare = sec.replace(/"[^"]*"/g, '').replace(/\\./g, '');
  let out;
  if (/^\s*General\s*$/i.test(sec) || !sec.trim()) { out = v === 0 ? '0' : Math.abs(v) >= 1e11 || (Math.abs(v) < 1e-9 && v) ? v.toExponential(5).replace(/\.?0+e/, 'E') : String(Number(v.toPrecision(11))); if (neg) out = '-' + out; return { text: out, color }; }
  if (/[dmyhs]/i.test(bare.replace(/\[h+\]|\[m+\]|\[s+\]/gi, 'h')) && !/[0#?]/.test(bare.replace(/s\.0+/i, ''))) out = fmtDate(v, sec, d1904);
  else if (sec.trim() === '@') out = String(v);
  else out = fmtNumber(v, sec);
  if (neg && secs.length > 1 === false) out = '-' + out;
  return { text: out, color };
}
function lit(sec) { return sec.replace(/_./g, ' ').replace(/\*./g, '').replace(/\\(.)/g, '$1').replace(/"([^"]*)"/g, '$1'); }
function fmtNumber(v, sec) {
  const m = /[#0?,.]*[0#?][#0?,.]*(E[+-][0#]+)?%?/i.exec(sec.replace(/"[^"]*"/g, (s) => ' '.repeat(s.length)));
  if (!m) return lit(sec);
  const core = m[0]; let pre = lit(sec.slice(0, m.index)), post = lit(sec.slice(m.index + core.length));
  if (/%/.test(core) || /%/.test(post)) v *= 100;
  const dec = (/\.([0#?]+)/.exec(core) || ['', ''])[1].length;
  let s;
  if (/E[+-]/i.test(core)) { s = v.toExponential(dec).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2'); }
  else {
    const scaled = /,+$/.test(core.replace(/%$/, '').replace(/\..*$/, '')) && !/[0#?],[0#?]/.test(core) ? v / Math.pow(1000, /,+$/.exec(core.replace(/\..*$/, ''))[0].length) : v;
    s = Math.abs(scaled).toFixed(dec);
    if (/[0#?],[0#?]/.test(core)) { const [a, b] = s.split('.'); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); }
    const minInt = (/([0]+)(?:\.|$|%|,)/.exec(core.replace(/^[#,?]*/, '')) || ['', ''])[1].length;
    if (!minInt && /^0\./.test(s)) s = s.slice(1);
    if (scaled < 0) s = '-' + s;
  }
  if (/%/.test(core)) s += '%';
  return pre + s + post;
}
function fmtDate(v, sec, d1904) {
  const ms = Math.round((v + (d1904 ? 1462 : 0) - 25569) * 86400000);
  const d = new Date(ms); const Y = d.getUTCFullYear(), Mo = d.getUTCMonth(), D = d.getUTCDate(), wd = d.getUTCDay();
  let H = d.getUTCHours(); const Mi = d.getUTCMinutes(), S = d.getUTCSeconds();
  const ampm = /AM\/PM|A\/P/i.test(sec); const H12 = ((H + 11) % 12) + 1;
  const toks = sec.match(/"[^"]*"|\\.|\[h+\]|\[m+\]|\[s+\]|yyyy|yy|mmmmm|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM|A\/P|\.0+|_.|\*.|./gi) || [];
  let out = '', lastH = false;
  toks.forEach((t, i) => {
    const l = t.toLowerCase();
    const minuteCtx = () => lastH || /^s/i.test((toks.slice(i + 1).find((x) => /^[a-z]/i.test(x)) || ''));
    if (t[0] === '"') out += t.slice(1, -1);
    else if (t[0] === '\\') out += t[1];
    else if (t[0] === '_') out += ' ';
    else if (t[0] === '*') {}
    else if (/^\[h+\]$/i.test(t)) { out += Math.floor(v * 24); lastH = true; }
    else if (/^\[m+\]$/i.test(t)) out += Math.floor(v * 1440);
    else if (/^\[s+\]$/i.test(t)) out += Math.floor(v * 86400);
    else if (l === 'yyyy') out += Y; else if (l === 'yy') out += String(Y).slice(2);
    else if (l === 'mmmmm') out += MONTHS[Mo][0]; else if (l === 'mmmm') out += MONTHS[Mo]; else if (l === 'mmm') out += MONTHS[Mo].slice(0, 3);
    else if (l === 'mm' || l === 'm') { if (minuteCtx()) { out += l === 'mm' ? String(Mi).padStart(2, '0') : Mi; lastH = false; } else out += l === 'mm' ? String(Mo + 1).padStart(2, '0') : Mo + 1; }
    else if (l === 'dddd') out += DAYS[wd]; else if (l === 'ddd') out += DAYS[wd].slice(0, 3); else if (l === 'dd') out += String(D).padStart(2, '0'); else if (l === 'd') out += D;
    else if (l === 'hh' || l === 'h') { const h = ampm ? H12 : H; out += l === 'hh' ? String(h).padStart(2, '0') : h; lastH = true; }
    else if (l === 'ss' || l === 's') { out += l === 'ss' ? String(S).padStart(2, '0') : S; lastH = false; }
    else if (/^\.0+$/.test(t)) out += (v * 86400 % 1).toFixed(t.length - 1).slice(1);
    else if (l === 'am/pm') out += H < 12 ? 'AM' : 'PM'; else if (l === 'a/p') out += H < 12 ? 'A' : 'P';
    else out += t;
  });
  return out;
}
const MAX_ROWS = 3000, MAX_COLS = 150;
async function buildXlsx(buf) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const wb = await zipXml(zip, 'xl/workbook.xml'); if (!wb) throw new Error('not a workbook');
  const wbRels = await rels(zip, 'xl/workbook.xml');
  const d1904 = attr(path(wb.documentElement, 'workbookPr'), 'date1904') === '1' || attr(path(wb.documentElement, 'workbookPr'), 'date1904') === 'true';
  const sst = await zipXml(zip, 'xl/sharedStrings.xml');
  const strings = sst ? kids(sst.documentElement, 'si').map((si) => descAll(si, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')) : [];
  // Theme colors (Excel's order: lt1, dk1, lt2, dk2, accents, links)
  const theme = await zipXml(zip, 'xl/theme/theme1.xml'); let tc = [];
  if (theme) { const cs = descAll(theme.documentElement, 'clrScheme')[0]; if (cs) { const m = {}; kids(cs).forEach((e) => { m[e.localName] = dmlColor(e) || '#000000'; }); tc = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map((k) => (m[k] || '#000000').slice(1)); } }
  const xColor = (e) => { if (!e) return null; let h = null; const rgb = attr(e, 'rgb'), th = attr(e, 'theme'), ix = attr(e, 'indexed'); if (rgb && /^[0-9A-F]{8}$/i.test(rgb)) h = rgb.slice(2); else if (rgb) h = hex6(rgb); else if (th != null) h = tc[+th] || null; else if (ix != null) h = +ix === 64 ? null : INDEXED[+ix] || null; if (!h) return null; return '#' + tintHex(h, num(attr(e, 'tint'))); };
  const sty = await zipXml(zip, 'xl/styles.xml'); const S = { fmts: {}, fonts: [], fills: [], borders: [], xfs: [] };
  if (sty) {
    const R = sty.documentElement;
    kids(path(R, 'numFmts'), 'numFmt').forEach((f) => { S.fmts[attr(f, 'numFmtId')] = attr(f, 'formatCode'); });
    S.fonts = kids(path(R, 'fonts'), 'font').map((f) => ({ b: !!kid(f, 'b') && attr(kid(f, 'b'), 'val') !== '0', i: !!kid(f, 'i') && attr(kid(f, 'i'), 'val') !== '0', u: !!kid(f, 'u') && attr(kid(f, 'u'), 'val') !== 'none', s: !!kid(f, 'strike'), sz: num(attr(kid(f, 'sz'), 'val'), 11), color: xColor(kid(f, 'color')), name: attr(kid(f, 'name'), 'val') }));
    S.fills = kids(path(R, 'fills'), 'fill').map((f) => { const p = kid(f, 'patternFill'); if (!p || !attr(p, 'patternType') || attr(p, 'patternType') === 'none') return null; return xColor(kid(p, 'fgColor')) || xColor(kid(p, 'bgColor')); });
    S.borders = kids(path(R, 'borders'), 'border').map((b) => { const o = {}; ['left', 'right', 'top', 'bottom'].forEach((k) => { const e = kid(b, k); const s = attr(e, 'style'); if (s && s !== 'none') o[k] = `${/medium|thick/.test(s) ? (s === 'thick' ? 3 : 2) : 1}px ${/dash|dot/i.test(s) ? 'dashed' : s === 'double' ? 'double' : 'solid'} ${xColor(kid(e, 'color')) || '#000'}`; }); return o; });
    S.xfs = kids(path(R, 'cellXfs'), 'xf').map((x) => { const al = kid(x, 'alignment'); return { fmt: attr(x, 'numFmtId') || '0', font: +attr(x, 'fontId') || 0, fill: +attr(x, 'fillId') || 0, border: +attr(x, 'borderId') || 0, h: attr(al, 'horizontal'), v: attr(al, 'vertical'), wrap: attr(al, 'wrapText') === '1' || attr(al, 'wrapText') === 'true', indent: num(attr(al, 'indent')) }; });
  }
  const sheets = [];
  for (const s of kids(path(wb.documentElement, 'sheets'), 'sheet')) {
    if (/hidden/i.test(attr(s, 'state') || '')) continue;
    const rel = wbRels.get(rid(s)); if (!rel || !/worksheet/.test(rel.type)) continue;
    const p = rel.target;
    sheets.push({ name: attr(s, 'name') || 'Sheet', async read() {
      const x = await zipXml(zip, p); if (!x) return { rows: [] };
      const R = x.documentElement; const grid = []; let maxR = -1, maxC = -1;
      const cols = []; kids(path(R, 'cols'), 'col').forEach((c) => { for (let i = num(attr(c, 'min')) - 1; i < Math.min(num(attr(c, 'max')), MAX_COLS); i++) cols[i] = { w: num(attr(c, 'width'), 8.43), hidden: attr(c, 'hidden') === '1' }; });
      const defW = num(attr(path(R, 'sheetFormatPr'), 'defaultColWidth'), num(attr(path(R, 'sheetFormatPr'), 'baseColWidth'), 8) + 0.43);
      const heights = [];
      for (const row of kids(path(R, 'sheetData'), 'row')) {
        const r = num(attr(row, 'r')) - 1; if (r >= MAX_ROWS) break;
        if (attr(row, 'ht')) heights[r] = { h: num(attr(row, 'ht')), hidden: attr(row, 'hidden') === '1' }; else if (attr(row, 'hidden') === '1') heights[r] = { hidden: true };
        let ci = -1;
        for (const c of kids(row, 'c')) {
          const ref = cellRef(attr(c, 'r')); const col = ref ? ref[1] : ci + 1; ci = col; if (col >= MAX_COLS) continue;
          const t = attr(c, 't'), sIdx = +attr(c, 's') || 0, vEl = kid(c, 'v'); let v = vEl && vEl.textContent !== '' ? vEl.textContent : null;
          if (t === 's') v = strings[+v] ?? ''; else if (t === 'inlineStr') v = descAll(kid(c, 'is'), 't').map((e) => e.textContent).join(''); else if (t === 'b') v = v === '1' ? 'TRUE' : 'FALSE'; else if (t === 'e' || t === 'str') v = v ?? ''; else if (v != null) v = num(v);
          if (v == null || v === '') { if (sIdx && (S.fills[(S.xfs[sIdx] || {}).fill] || Object.keys(S.borders[(S.xfs[sIdx] || {}).border] || {}).length)) { (grid[r] = grid[r] || [])[col] = { v: '', s: sIdx }; maxR = Math.max(maxR, r); maxC = Math.max(maxC, col); } continue; }
          (grid[r] = grid[r] || [])[col] = { v, s: sIdx, t }; maxR = Math.max(maxR, r); maxC = Math.max(maxC, col);
        }
      }
      const merges = kids(path(R, 'mergeCells'), 'mergeCell').map((m) => { const [a, b] = (attr(m, 'ref') || '').split(':').map(cellRef); return a && b ? { r0: a[0], c0: a[1], r1: b[0], c1: b[1] } : null; }).filter(Boolean);
      merges.forEach((m) => { maxR = Math.max(maxR, Math.min(m.r1, MAX_ROWS - 1)); maxC = Math.max(maxC, Math.min(m.c1, MAX_COLS - 1)); });
      const truncated = descAll(path(R, 'sheetData'), 'row').length > grid.length && maxR >= MAX_ROWS - 1;
      return { grid, maxR, maxC, cols, defW, heights, merges, truncated, cell: (c) => cellView(c, S, d1904) };
    } });
  }
  if (!sheets.length) throw new Error('no sheets');
  return { kind: 'sheets', sheets };
}
function cellView(c, S, d1904) {
  const xf = S.xfs[c.s] || {}; const f = S.fonts[xf.font] || {};
  let text = c.v, color = f.color, align = xf.h;
  if (typeof c.v === 'number') { const r = fmtValue(c.v, S.fmts[xf.fmt] || BUILTIN_FMT[xf.fmt] || 'General', d1904); text = r.text; if (r.color) color = { red: '#C00000', blue: '#0000FF', green: '#008000' }[r.color.toLowerCase()] || color; if (!align || align === 'general') align = 'right'; }
  else if (c.t === 'b' && (!align || align === 'general')) align = 'center';
  const st = [];
  if (f.b) st.push('font-weight:700'); if (f.i) st.push('font-style:italic'); if (f.u || f.s) st.push(`text-decoration:${f.u ? 'underline' : ''} ${f.s ? 'line-through' : ''}`);
  if (f.sz && f.sz !== 11) st.push(`font-size:${(f.sz * 4 / 3).toFixed(1)}px`);
  if (color && color !== '#000000') st.push(`color:${color}`);
  if (f.name && !/^(Calibri|Aptos.*)$/i.test(f.name)) st.push(`font-family:${fontStack(f.name)}`);
  const fill = S.fills[xf.fill]; if (fill) st.push(`background:${fill}`);
  const b = S.borders[xf.border] || {}; ['left', 'right', 'top', 'bottom'].forEach((k) => { if (b[k]) st.push(`border-${k}:${b[k]}`); });
  if (align && align !== 'general') st.push(`text-align:${{ centerContinuous: 'center', distributed: 'justify', fill: 'left' }[align] || align}`);
  if (xf.v) st.push(`vertical-align:${{ center: 'middle', top: 'top', bottom: 'bottom' }[xf.v] || 'bottom'}`);
  if (xf.wrap) st.push('white-space:pre-wrap'); if (xf.indent) st.push(`padding-left:${4 + xf.indent * 9}px`);
  return { text: String(text), style: st.join(';') };
}
function sheetTable(d) {
  const nC = Math.max(d.maxC + 1, 6), nR = Math.max(d.maxR + 1, 20);
  const cw = (i) => { const c = d.cols[i]; if (c && c.hidden) return 0; return Math.round((c ? c.w : d.defW) * 7 + 5); };
  const covered = new Set(), span = new Map();
  d.merges.forEach((m) => { span.set(m.r0 + ':' + m.c0, m); for (let r = m.r0; r <= m.r1; r++) for (let c = m.c0; c <= m.c1; c++) if (r !== m.r0 || c !== m.c0) covered.add(r + ':' + c); });
  const visC = []; for (let i = 0; i < nC; i++) if (cw(i)) visC.push(i);
  const h = [`<table class="xl-t"><colgroup><col style="width:44px">${visC.map((i) => `<col style="width:${cw(i)}px">`).join('')}</colgroup>`];
  h.push(`<thead><tr><th class="xl-c0"></th>${visC.map((i) => `<th>${COL(i)}</th>`).join('')}</tr></thead><tbody>`);
  for (let r = 0; r < nR; r++) {
    const hr = d.heights[r]; if (hr && hr.hidden) continue;
    const row = d.grid[r] || [];
    h.push(`<tr${hr && hr.h ? ` style="height:${Math.round(hr.h * 4 / 3)}px"` : ''}><th class="xl-rn">${r + 1}</th>`);
    for (const c of visC) {
      if (covered.has(r + ':' + c)) continue;
      const m = span.get(r + ':' + c); const cell = row[c];
      const sp = m ? `${m.c1 > m.c0 ? ` colspan="${visC.filter((i) => i >= m.c0 && i <= m.c1).length}"` : ''}${m.r1 > m.r0 ? ` rowspan="${m.r1 - m.r0 + 1}"` : ''}` : '';
      if (!cell) { h.push(`<td${sp}></td>`); continue; }
      const v = d.cell(cell);
      h.push(`<td${sp}${v.style ? ` style="${esc(v.style)}"` : ''}>${esc(v.text)}</td>`);
    }
    h.push('</tr>');
  }
  h.push('</tbody></table>');
  return h.join('');
}
function parseCsv(text) {
  const first = text.slice(0, 2000); const delim = [',', ';', '\t'].map((d) => [d, (first.match(new RegExp(d === '\t' ? '\\t' : d, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length && rows.length < MAX_ROWS; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === delim) { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const plainSheet = (rows) => {
  const grid = rows.map((r) => r.slice(0, MAX_COLS).map((v) => { const n = /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null; return v === '' ? undefined : { v: n ?? v }; }));
  const maxC = Math.max(0, ...rows.map((r) => Math.min(r.length, MAX_COLS))) - 1;
  return { grid, maxR: grid.length - 1, maxC, cols: [], defW: 10, heights: [], merges: [], cell: (c) => ({ text: typeof c.v === 'number' ? String(c.v) : c.v, style: typeof c.v === 'number' ? 'text-align:right' : '' }) };
};
async function buildCsv(buf) {
  const text = new TextDecoder().decode(buf); const rows = parseCsv(text);
  return { kind: 'sheets', sheets: [{ name: 'Sheet 1', read: async () => plainSheet(rows) }], single: true };
}
async function buildOds(buf) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const x = await zipXml(zip, 'content.xml'); if (!x) throw new Error('no content');
  const tables = descAll(x.documentElement, 'table').filter((t) => t.namespaceURI && /table/.test(t.namespaceURI) && t.parentNode.localName === 'spreadsheet');
  return { kind: 'sheets', sheets: tables.map((t) => ({ name: attr(t, 'name') || 'Sheet', read: async () => {
    const rows = []; let pendingEmpty = 0;
    for (const tr of descAll(t, 'table-row')) {
      const rep = Math.min(num(attr(tr, 'number-rows-repeated'), 1), MAX_ROWS);
      const row = [];
      for (const tdEl of kids(tr).filter((e) => /table-cell$/.test(e.localName))) { const n = Math.min(num(attr(tdEl, 'number-columns-repeated'), 1), MAX_COLS); const vt = attr(tdEl, 'value-type'); const txt = kids(tdEl, 'p').map((p) => p.textContent).join('\n'); const v = vt === 'float' || vt === 'percentage' || vt === 'currency' ? (txt || attr(tdEl, 'value')) : txt; for (let k = 0; k < n && row.length < MAX_COLS; k++) row.push(v || ''); }
      while (row.length && !row[row.length - 1]) row.pop();
      if (!row.length) { pendingEmpty += rep; continue; }
      for (let k = 0; k < pendingEmpty && rows.length < MAX_ROWS; k++) rows.push([]); pendingEmpty = 0;
      for (let k = 0; k < rep && rows.length < MAX_ROWS; k++) rows.push(row);
    }
    return plainSheet(rows);
  } })) };
}

// ---------- Slides (.pptx) ----------
const EMU = 9525; // EMU per CSS px
async function buildPptx(buf, store) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const pres = await zipXml(zip, 'ppt/presentation.xml'); if (!pres) throw new Error('not a presentation');
  const P = pres.documentElement, pRels = await rels(zip, 'ppt/presentation.xml');
  const sz = kid(P, 'sldSz'); const W = num(attr(sz, 'cx'), 12192000) / EMU, H = num(attr(sz, 'cy'), 6858000) / EMU;
  const defText = kid(P, 'defaultTextStyle');
  const cache = new Map();
  const part = async (p) => { if (!cache.has(p)) cache.set(p, (async () => ({ p, x: await zipXml(zip, p), rels: await rels(zip, p) }))()); return cache.get(p); };
  const slides = [];
  for (const s of kids(path(P, 'sldIdLst'), 'sldId')) { const r = pRels.get(rid(s)); if (r) slides.push(r.target); }
  const out = [];
  for (const sp of slides) {
    try { out.push(await renderSlide(sp)); } catch (e) { console.warn('slide', sp, e); const d = document.createElement('div'); d.className = 'sl'; d.style.cssText = `width:${W}px;height:${H}px`; d.innerHTML = '<div class="sl-miss">This slide couldn’t be shown</div>'; out.push(d); }
  }
  if (!out.length) throw new Error('no slides');
  return { kind: 'pages', label: 'Slide', pages: out, fit: 'width', maxFit: 1.25, slides: true };

  async function renderSlide(sp) {
    const slide = await part(sp);
    const layoutP = [...slide.rels.values()].find((r) => /slideLayout$/.test(r.type)); const layout = layoutP ? await part(layoutP.target) : null;
    const masterP = layout && [...layout.rels.values()].find((r) => /slideMaster$/.test(r.type)); const master = masterP ? await part(masterP.target) : null;
    const themeP = master && [...master.rels.values()].find((r) => /theme$/.test(r.type)); const theme = themeP ? await part(themeP.target) : null;
    // Theme colors through the master's color map (bg1 -> lt1 …)
    const scheme = {}; const cs = theme && theme.x && descAll(theme.x.documentElement, 'clrScheme')[0];
    if (cs) kids(cs).forEach((e) => { const c = dmlColor(e); if (c) scheme[e.localName] = c.slice(1); });
    const map = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' }; const cm = master && master.x && kid(master.x.documentElement, 'clrMap');
    if (cm) for (const a of cm.attributes) map[a.localName] = a.value;
    const ov = layout && layout.x && path(layout.x.documentElement, 'clrMapOvr/overrideClrMapping'); if (ov) for (const a of ov.attributes) map[a.localName] = a.value;
    const sc = (v) => scheme[map[v] || v] || scheme[v] || null;
    const fs = theme && theme.x && descAll(theme.x.documentElement, 'fontScheme')[0];
    const fonts = { mj: attr(path(fs, 'majorFont/latin'), 'typeface'), mn: attr(path(fs, 'minorFont/latin'), 'typeface') };
    const face = (f) => (!f ? null : f === '+mj-lt' ? fonts.mj : f === '+mn-lt' ? fonts.mn : /^\+/.test(f) ? fonts.mn : f);
    const ctx = { slide, layout, master, sc, face };
    const el = document.createElement('div'); el.className = 'sl'; el.style.cssText = `width:${W}px;height:${H}px`;
    // Background: the slide's own, else its layout's, else the master's
    let bg = null; for (const pt of [slide, layout, master]) { const b = pt && pt.x && path(pt.x.documentElement, 'cSld/bg'); if (b) { bg = await bgCss(b, pt, ctx); if (bg) break; } }
    el.style.background = bg || '#FFFFFF';
    const html = [];
    const showMaster = (x) => !x || attr(path(x.x.documentElement, 'cSld'), 'showMasterSp') !== '0' && attr(x.x.documentElement, 'showMasterSp') !== '0';
    if (master && master.x && showMaster(slide) && showMaster(layout)) html.push(await tree(path(master.x.documentElement, 'cSld/spTree'), master, ctx, ident, true));
    if (layout && layout.x && showMaster(slide)) html.push(await tree(path(layout.x.documentElement, 'cSld/spTree'), layout, ctx, ident, true));
    html.push(await tree(path(slide.x.documentElement, 'cSld/spTree'), slide, ctx, ident, false));
    el.innerHTML = html.join('');
    return el;
  }
  function ident(x, y, w, h) { return [x, y, w, h]; }
  async function bgCss(b, pt, ctx) {
    const pr = kid(b, 'bgPr');
    if (pr) return fillCss(pr, pt, ctx);
    const ref = kid(b, 'bgRef'); if (ref) return dmlColor(ref, ctx.sc);
    return null;
  }
  async function fillCss(spPr, pt, ctx) {
    if (!spPr) return undefined;
    if (kid(spPr, 'noFill')) return 'transparent';
    const sf = kid(spPr, 'solidFill'); if (sf) return dmlColor(sf, ctx.sc);
    const gf = kid(spPr, 'gradFill');
    if (gf) { const stops = kids(path(gf, 'gsLst'), 'gs').map((g) => `${dmlColor(g, ctx.sc) || '#fff'} ${num(attr(g, 'pos')) / 1000}%`); const lin = kid(gf, 'lin'); const ang = lin ? num(attr(lin, 'ang')) / 60000 : 90; return stops.length ? `linear-gradient(${(ang + 90) % 360}deg, ${stops.join(', ')})` : undefined; }
    const bf = kid(spPr, 'blipFill');
    if (bf) { const r = pt.rels.get(attr(kid(bf, 'blip'), 'embed')); const u = r && await store.get(zip, r.target); return u ? `center / cover no-repeat url("${u}")` : undefined; }
    return undefined;
  }
  // Placeholders take their position and text styles from the layout, then the master
  function phOf(sp) { const ph = path(sp, 'nvSpPr/nvPr/ph') || path(sp, 'nvPicPr/nvPr/ph') || path(sp, 'nvGraphicFramePr/nvPr/ph'); return ph ? { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') } : null; }
  function findPh(pt, ph) {
    if (!pt || !pt.x || !ph) return null;
    const all = descAll(path(pt.x.documentElement, 'cSld/spTree'), 'sp');
    const norm = (t) => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body' }[t] || t);
    return (ph.idx != null && all.find((s) => { const p = phOf(s); return p && p.idx === ph.idx; })) || all.find((s) => { const p = phOf(s); return p && norm(p.type) === norm(ph.type); }) || null;
  }
  async function tree(spTree, pt, ctx, tf, isTemplate) {
    if (!spTree) return '';
    const out = [];
    for (let n of kids(spTree)) {
      if (n.localName === 'AlternateContent') { n = kid(n, 'Fallback') ? kids(kid(n, 'Fallback'))[0] : kids(kid(n, 'Choice'))[0]; if (!n) continue; }
      try { out.push(await shape(n, pt, ctx, tf, isTemplate)); } catch (e) { console.warn('shape', e); }
    }
    return out.join('');
  }
  async function shape(n, pt, ctx, tf, isTemplate) {
    const ln = n.localName;
    if (ln === 'grpSp') {
      const x = path(n, 'grpSpPr/xfrm'); if (!x) return tree(n, pt, ctx, tf, isTemplate);
      const off = kid(x, 'off'), ext = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt');
      const ox = num(attr(off, 'x')), oy = num(attr(off, 'y')), ew = num(attr(ext, 'cx'), 1), eh = num(attr(ext, 'cy'), 1), cx0 = num(attr(co, 'x')), cy0 = num(attr(co, 'y')), cw = num(attr(ce, 'cx'), ew) || 1, ch = num(attr(ce, 'cy'), eh) || 1;
      const sub = (a, b, c, d) => tf(ox + (a - cx0) * ew / cw, oy + (b - cy0) * eh / ch, c * ew / cw, d * eh / ch);
      return tree(n, pt, ctx, sub, isTemplate);
    }
    if (!/^(sp|pic|cxnSp|graphicFrame)$/.test(ln)) return '';
    const ph = phOf(n);
    if (isTemplate && ph) return ''; // a layout's empty placeholders are prompts, not content
    const spPr = kid(n, 'spPr');
    let xfrm = ln === 'graphicFrame' ? kid(n, 'xfrm') : path(spPr, 'xfrm');
    let lph = null, mph = null;
    if (ph) { lph = findPh(ctx.layout, ph); mph = findPh(ctx.master, ph); if (!xfrm) xfrm = path(lph, 'spPr/xfrm') || path(mph, 'spPr/xfrm'); }
    if (!xfrm) return '';
    const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext');
    const [x, y, w, h] = tf(num(attr(off, 'x')), num(attr(off, 'y')), num(attr(ext, 'cx')), num(attr(ext, 'cy')));
    const rot = num(attr(xfrm, 'rot')) / 60000, flipH = attr(xfrm, 'flipH') === '1', flipV = attr(xfrm, 'flipV') === '1';
    const tr = [rot ? `rotate(${rot}deg)` : '', flipH ? 'scaleX(-1)' : '', flipV ? 'scaleY(-1)' : ''].filter(Boolean).join(' ');
    const box = `left:${(x / EMU).toFixed(1)}px;top:${(y / EMU).toFixed(1)}px;width:${(w / EMU).toFixed(1)}px;height:${(h / EMU).toFixed(1)}px${tr ? `;transform:${tr}` : ''}`;
    if (ln === 'pic') {
      const blip = path(n, 'blipFill/blip'); const r = blip && pt.rels.get(attr(blip, 'embed'));
      const u = r && /\.(png|jpe?g|gif|bmp|webp|svg|tiff?)$/i.test(r.target) ? await store.get(zip, r.target) : null;
      if (!u) return `<div class="sl-s sl-miss" style="${box}">Picture</div>`;
      const src = path(n, 'blipFill/srcRect'); let ist = 'width:100%;height:100%;object-fit:fill';
      if (src) { const l = num(attr(src, 'l')) / 1000, t = num(attr(src, 't')) / 1000, rr = num(attr(src, 'r')) / 1000, b = num(attr(src, 'b')) / 1000; const sw = 100 - l - rr, sh = 100 - t - b; if (sw > 0 && sh > 0) ist = `position:absolute;width:${10000 / sw}%;height:${10000 / sh}%;left:${-l * 100 / sw}%;top:${-t * 100 / sh}%`; }
      const geo = attr(path(spPr, 'prstGeom'), 'prst');
      return `<div class="sl-s" style="${box};overflow:hidden${geo === 'ellipse' ? ';border-radius:50%' : geo === 'roundRect' ? ';border-radius:8%' : ''}"><img src="${u}" alt="" style="${ist}" draggable="false"></div>`;
    }
    if (ln === 'graphicFrame') {
      const gd = path(n, 'graphic/graphicData'); const uri = attr(gd, 'uri') || '';
      const tbl = kid(gd, 'tbl'); if (tbl) return `<div class="sl-s" style="${box}">${tableHtml(tbl, ctx)}</div>`;
      const what = /chart/.test(uri) ? 'Chart' : /diagram/.test(uri) ? 'Diagram' : 'Embedded object';
      return `<div class="sl-s sl-miss" style="${box}">${what} (not shown in preview)</div>`;
    }
    // Shapes and text boxes
    const style = kid(n, 'style');
    let fill = await fillCss(spPr, pt, ctx);
    if (fill === undefined && style) { const fr = kid(style, 'fillRef'); if (fr && num(attr(fr, 'idx')) > 0) fill = dmlColor(fr, ctx.sc); }
    if (fill === undefined && ph) fill = await fillCss(kid(lph, 'spPr'), ctx.layout, ctx);
    const lnEl = kid(spPr, 'ln'); let stroke = null;
    if (lnEl && !kid(lnEl, 'noFill')) { const c = dmlColor(kid(lnEl, 'solidFill'), ctx.sc) || (style && dmlColor(kid(style, 'lnRef'), ctx.sc)); if (c) stroke = `${Math.max(1, num(attr(lnEl, 'w'), 12700) / EMU).toFixed(1)}px solid ${c}`; }
    else if (!lnEl && style && num(attr(kid(style, 'lnRef'), 'idx')) > 0 && ln !== 'sp') { const c = dmlColor(kid(style, 'lnRef'), ctx.sc); if (c) stroke = `1px solid ${c}`; }
    else if (!lnEl && style && num(attr(kid(style, 'lnRef'), 'idx')) > 0 && !ph) { const c = dmlColor(kid(style, 'lnRef'), ctx.sc); if (c) stroke = `1px solid ${c}`; }
    const geo = attr(path(spPr, 'prstGeom'), 'prst') || (ph ? 'rect' : kid(spPr, 'custGeom') ? 'cust' : 'rect');
    if (ln === 'cxnSp' || geo === 'line' || /Connector/.test(geo)) {
      const c = (lnEl && dmlColor(kid(lnEl, 'solidFill'), ctx.sc)) || (style && dmlColor(kid(style, 'lnRef'), ctx.sc)) || '#000';
      const wpx = Math.max(1, num(attr(lnEl, 'w'), 12700) / EMU);
      const L = (x / EMU), T = (y / EMU), Wd = w / EMU, Hd = h / EMU; const len = Math.hypot(Wd, Hd); let a = Math.atan2(Hd, Wd) * 180 / Math.PI; if (flipH) a = 180 - a; if (flipV) a = -a; a += rot;
      const cx = L + Wd / 2, cy = T + Hd / 2;
      return `<div class="sl-s" style="left:${(cx - len / 2).toFixed(1)}px;top:${(cy - wpx / 2).toFixed(1)}px;width:${len.toFixed(1)}px;height:0;border-top:${wpx.toFixed(1)}px solid ${c};transform:rotate(${a.toFixed(2)}deg)"></div>`;
    }
    const shapeCss = { ellipse: 'border-radius:50%', roundRect: 'border-radius:12px', triangle: 'clip-path:polygon(50% 0,100% 100%,0 100%)', rtTriangle: 'clip-path:polygon(0 0,100% 100%,0 100%)', diamond: 'clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)', rightArrow: 'clip-path:polygon(0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%)', leftArrow: 'clip-path:polygon(100% 25%,40% 25%,40% 0,0 50%,40% 100%,40% 75%,100% 75%)', chevron: 'clip-path:polygon(0 0,75% 0,100% 50%,75% 100%,0 100%,25% 50%)', homePlate: 'clip-path:polygon(0 0,80% 0,100% 50%,80% 100%,0 100%)', hexagon: 'clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)', pentagon: 'clip-path:polygon(50% 0,100% 38%,82% 100%,18% 100%,0 38%)', parallelogram: 'clip-path:polygon(25% 0,100% 0,75% 100%,0 100%)' }[geo] || '';
    const tb = kid(n, 'txBody');
    const text = tb ? textHtml(tb, ph, lph, mph, ctx, style) : '';
    if (geo === 'cust' && !text && (!fill || fill === 'transparent')) return ''; // a freeform outline: can't draw it faithfully, so leave it out
    const st = [box, fill && fill !== 'transparent' ? `background:${fill}` : '', stroke && !shapeCss.includes('clip') ? `border:${stroke}` : '', shapeCss].filter(Boolean).join(';');
    return `<div class="sl-s" style="${st}">${text}</div>`;
  }
  // Text: each attribute comes from the first place that sets it: the run, the paragraph, the shape's list style, the
  // layout's and master's placeholder, the master's title/body/other styles, then the presentation's defaults
  function textHtml(tb, ph, lph, mph, ctx, style) {
    const bp = kid(tb, 'bodyPr'); const bps = [bp, path(lph, 'txBody/bodyPr'), path(mph, 'txBody/bodyPr')];
    const ba = (k, d) => { for (const b of bps) { const v = attr(b, k); if (v != null) return v; } return d; };
    const anchor = ba('anchor', 't'); const fsc = num(attr(path(bp, 'normAutofit'), 'fontScale'), 100000) / 100000; const lnRed = num(attr(path(bp, 'normAutofit'), 'lnSpcReduction')) / 100000;
    const ins = (k, d) => num(ba(k, d)) / EMU;
    const vert = ba('vert', 'horz'); const wrapNone = ba('wrap', 'square') === 'none';
    const mx = ctx.master && ctx.master.x && kid(ctx.master.x.documentElement, 'txStyles');
    const kind = !ph ? 'other' : /title|ctrTitle/.test(ph.type) ? 'title' : /body|subTitle|obj/.test(ph.type) ? 'body' : 'other';
    const master = kind === 'title' ? kid(mx, 'titleStyle') : kind === 'body' ? kid(mx, 'bodyStyle') : kid(mx, 'otherStyle');
    const lvlChain = (lvl) => [kid(tb, 'lstStyle'), path(lph, 'txBody/lstStyle'), path(mph, 'txBody/lstStyle'), master, ph ? null : defText].map((ls) => kid(ls, `lvl${lvl + 1}pPr`)).filter(Boolean);
    const fontRefColor = style ? dmlColor(kid(style, 'fontRef'), ctx.sc) : null;
    const paras = kids(tb, 'p').map((p) => {
      const pPr = kid(p, 'pPr'); const lvl = num(attr(pPr, 'lvl')); const chain = [pPr, ...lvlChain(lvl)].filter(Boolean);
      const pa = (k) => { for (const e of chain) { const v = attr(e, k); if (v != null) return v; } return null; };
      const pk = (k) => { for (const e of chain) { const v = kid(e, k); if (v) return v; } return null; };
      const defs = chain.map((e) => kid(e, 'defRPr')).filter(Boolean);
      const runs = kids(p).filter((e) => /^(r|br|fld)$/.test(e.localName));
      const endSz = attr(kid(p, 'endParaRPr'), 'sz');
      const runCss = (rPr) => {
        const all = [rPr, ...defs].filter(Boolean); const ra = (k) => { for (const e of all) { const v = attr(e, k); if (v != null) return v; } return null; };
        const rk = (k) => { for (const e of all) { const v = kid(e, k); if (v) return v; } return null; };
        const szv = num(ra('sz'), 1800) / 100 * fsc; const col = dmlColor(kid(rPr, 'solidFill'), ctx.sc) || fontRefColor || dmlColor(rk('solidFill'), ctx.sc) || '#' + (ctx.sc('tx1') || '000000');
        const fc = ctx.face(attr(rk('latin'), 'typeface')) || ctx.face(kind === 'title' ? '+mj-lt' : '+mn-lt');
        const s = [`font-size:${(szv * 4 / 3).toFixed(1)}px`, `color:${col}`, `font-family:${fontStack(fc)}`];
        if (ra('b') === '1' || ra('b') === 'true') s.push('font-weight:700'); if (ra('i') === '1' || ra('i') === 'true') s.push('font-style:italic');
        const u = ra('u'), stk = ra('strike'); if ((u && u !== 'none') || (stk && stk !== 'noStrike')) s.push(`text-decoration:${u && u !== 'none' ? 'underline' : ''} ${stk && stk !== 'noStrike' ? 'line-through' : ''}`);
        const bl = num(ra('baseline')); if (bl) s.push(`vertical-align:${bl > 0 ? 'super' : 'sub'};font-size:${(szv * 4 / 3 * 0.7).toFixed(1)}px`);
        const cap = ra('cap'); if (cap === 'all') s.push('text-transform:uppercase'); else if (cap === 'small') s.push('font-variant:small-caps');
        return { css: s.join(';'), sz: szv };
      };
      let maxSz = 0, firstCol = null;
      const inner = runs.map((r) => { if (r.localName === 'br') return '<br>'; const c = runCss(kid(r, 'rPr')); maxSz = Math.max(maxSz, c.sz); if (!firstCol) firstCol = /color:([^;]+)/.exec(c.css)[1]; return `<span style="${c.css}">${esc(path(r, 't') ? path(r, 't').textContent : '')}</span>`; }).join('');
      if (!runs.length) { const c = runCss(kid(p, 'endParaRPr')); maxSz = c.sz; }
      const algn = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[pa('algn')] || 'left';
      const marL = num(pa('marL')) / EMU, indent = num(pa('indent')) / EMU;
      const spc = (k) => { const e = pk(k); if (!e) return 0; const pts = path(e, 'spcPts'), pct = path(e, 'spcPct'); return pts ? num(attr(pts, 'val')) / 100 * 4 / 3 : pct ? num(attr(pct, 'val')) / 100000 * maxSz * 4 / 3 : 0; };
      const lnE = pk('lnSpc'); const lh = lnE && path(lnE, 'spcPct') ? num(attr(path(lnE, 'spcPct'), 'val')) / 100000 * 1.2 * (1 - lnRed) : lnE && path(lnE, 'spcPts') ? `${(num(attr(path(lnE, 'spcPts'), 'val')) / 100 * 4 / 3).toFixed(1)}px` : 1.2 * (1 - lnRed);
      let bullet = '';
      const hasText = runs.some((r) => r.localName !== 'br' && path(r, 't') && path(r, 't').textContent.trim());
      if (hasText && !pk('buNone')) { const bc = pk('buChar'), an = pk('buAutoNum'); if (bc || an) { const bcol = dmlColor(pk('buClr'), ctx.sc) || firstCol; const bsz = maxSz * 4 / 3 * (pk('buSzPct') ? num(attr(pk('buSzPct'), 'val'), 100000) / 100000 : 1); const bfont = attr(pk('buFont'), 'typeface'); const ch = bc ? attr(bc, 'char') || '•' : `${kids(tb, 'p').indexOf(p) + 1}.`; bullet = `<span class="sl-bu" style="${bcol ? `color:${bcol};` : ''}font-size:${bsz.toFixed(1)}px;${bfont && !/symbol|wingdings/i.test(bfont) ? `font-family:${fontStack(bfont)};` : ''}width:${Math.max(0, -indent).toFixed(1)}px;margin-left:${indent.toFixed(1)}px">${esc(/^[\uF000-\uF0FF]$/.test(ch) ? ({ '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓' }[ch] || '•') : ch)}</span>`; } }
      const blank = !hasText ? `<span style="font-size:${(maxSz * 4 / 3).toFixed(1)}px">&#8203;</span>` : '';
      return `<p style="text-align:${algn};padding-left:${marL.toFixed(1)}px;${bullet ? '' : `text-indent:${indent.toFixed(1)}px;`}line-height:${lh};margin:${spc('spcBef').toFixed(1)}px 0 ${spc('spcAft').toFixed(1)}px">${bullet}${inner}${blank}</p>`;
    });
    const jc = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';
    return `<div class="sl-tx" style="justify-content:${jc};padding:${ins('tIns', 45720).toFixed(1)}px ${ins('rIns', 91440).toFixed(1)}px ${ins('bIns', 45720).toFixed(1)}px ${ins('lIns', 91440).toFixed(1)}px${wrapNone ? ';white-space:nowrap' : ''}${vert === 'vert' || vert === 'eaVert' ? ';writing-mode:vertical-rl' : vert === 'vert270' ? ';writing-mode:vertical-rl;transform:rotate(180deg)' : ''}">${paras.join('')}</div>`;
  }
  function tableHtml(tbl, ctx) {
    const tp = kid(tbl, 'tblPr'); const first = attr(tp, 'firstRow') === '1', band = attr(tp, 'bandRow') === '1';
    const acc = '#' + (ctx.sc('accent1') || '4472C4');
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => num(attr(c, 'w')) / EMU);
    const rows = kids(tbl, 'tr').map((tr, ri) => {
      const cells = kids(tr, 'tc').map((tc) => {
        if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') return '';
        const tcPr = kid(tc, 'tcPr'); let bg = dmlColor(kid(tcPr, 'solidFill'), ctx.sc);
        const head = first && ri === 0; if (!bg && !kid(tcPr, 'noFill')) bg = head ? acc : band ? (ri % 2 ? tintHexCss(acc, 0.8) : tintHexCss(acc, 0.9)) : null;
        const tb = kid(tc, 'txBody');
        const txt = tb ? kids(tb, 'p').map((p) => `<p>${kids(p, 'r').map((r) => { const rp = kid(r, 'rPr'); const c = dmlColor(kid(rp, 'solidFill'), ctx.sc); const s = attr(rp, 'sz'); return `<span style="${c ? `color:${c};` : ''}${s ? `font-size:${(num(s) / 100 * 4 / 3).toFixed(1)}px;` : ''}${attr(rp, 'b') === '1' ? 'font-weight:700' : ''}">${esc(path(r, 't') ? path(r, 't').textContent : '')}</span>`; }).join('') || '&#8203;'}</p>`).join('') : '';
        const sp = `${attr(tc, 'gridSpan') ? ` colspan="${num(attr(tc, 'gridSpan'))}"` : ''}${attr(tc, 'rowSpan') ? ` rowspan="${num(attr(tc, 'rowSpan'))}"` : ''}`;
        return `<td${sp} style="${bg ? `background:${bg};` : ''}${head ? 'color:#fff;font-weight:700' : ''}">${txt}</td>`;
      }).join('');
      return `<tr style="height:${(num(attr(tr, 'h')) / EMU).toFixed(1)}px">${cells}</tr>`;
    });
    return `<table class="sl-tbl" style="font-family:${fontStack(ctx.face('+mn-lt'))}"><colgroup>${cols.map((w) => `<col style="width:${w.toFixed(1)}px">`).join('')}</colgroup>${rows.join('')}</table>`;
  }
}
const tintHexCss = (c, t) => '#' + tintHex(c.slice(1), t);

// ---------- OpenDocument text / slides, RTF ----------
async function buildOdt(buf, store) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const x = await zipXml(zip, 'content.xml'); if (!x) throw new Error('no content');
  const body = descAll(x.documentElement, 'text')[0] && [...x.getElementsByTagNameNS('*', 'text')].find((e) => e.parentNode.localName === 'body');
  if (!body) throw new Error('no text');
  const inline = async (el) => { let s = ''; for (const n of el.childNodes) { if (n.nodeType === 3) s += esc(n.nodeValue); else if (n.localName === 's') s += ' '.repeat(num(attr(n, 'c'), 1)); else if (n.localName === 'tab') s += '\t'; else if (n.localName === 'line-break') s += '<br>'; else if (n.localName === 'frame') { const im = kid(n, 'image'); const u = im && await store.get(zip, attr(im, 'href') || ''); if (u) s += `<img src="${u}" alt="" style="max-width:100%">`; } else s += await inline(n); } return s; };
  const block = async (el) => {
    const ln = el.localName;
    if (ln === 'h') { const l = Math.min(6, num(attr(el, 'outline-level'), 1)); return `<h${l}>${await inline(el)}</h${l}>`; }
    if (ln === 'p') return `<p>${(await inline(el)) || '&#8203;'}</p>`;
    if (ln === 'list') { let s = '<ul>'; for (const li of kids(el, 'list-item')) { let c = ''; for (const k of kids(li)) c += await block(k); s += `<li>${c}</li>`; } return s + '</ul>'; }
    if (ln === 'table') { let s = '<table class="od-t">'; for (const tr of descAll(el, 'table-row')) { s += '<tr>'; for (const tdEl of kids(tr, 'table-cell')) { let c = ''; for (const k of kids(tdEl)) c += await block(k); s += `<td>${c}</td>`; } s += '</tr>'; } return s + '</table>'; }
    if (ln === 'section') { let s = ''; for (const k of kids(el)) s += await block(k); return s; }
    return '';
  };
  let html = ''; for (const k of kids(body)) html += await block(k);
  return flowPage(html);
}
function flowPage(html) {
  const pg = document.createElement('section'); pg.className = 'od-page'; pg.innerHTML = html;
  return { kind: 'pages', label: 'Page', pages: [pg], fit: 'width', maxFit: 1.6 };
}
async function buildOdp(buf) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const x = await zipXml(zip, 'content.xml'), st = await zipXml(zip, 'styles.xml'); if (!x) throw new Error('no content');
  const len = (v) => { const m = /^(-?[\d.]+)(cm|mm|in|pt|px)?$/.exec(v || ''); if (!m) return 0; const n = +m[1]; return { cm: n * 37.795, mm: n * 3.7795, in: n * 96, pt: n * 4 / 3, px: n }[m[2] || 'px']; };
  const pl = st && descAll(st.documentElement, 'page-layout-properties')[0];
  const W = len(attr(pl, 'page-width')) || 1024, H = len(attr(pl, 'page-height')) || 768;
  const pages = descAll(x.documentElement, 'page').map((pg) => {
    const el = document.createElement('div'); el.className = 'sl'; el.style.cssText = `width:${W}px;height:${H}px;background:#fff`;
    el.innerHTML = descAll(pg, 'frame').map((f) => { const t = descAll(f, 'p').map((p) => `<p>${esc(p.textContent)}</p>`).join(''); if (!t) return ''; const big = attr(f, 'class') === 'title'; return `<div class="sl-s" style="left:${len(attr(f, 'x'))}px;top:${len(attr(f, 'y'))}px;width:${len(attr(f, 'width'))}px;height:${len(attr(f, 'height'))}px"><div class="sl-tx" style="padding:6px 10px;font-size:${big ? 44 : 24}px;font-family:${fontStack('')}">${t}</div></div>`; }).join('');
    return el;
  });
  if (!pages.length) throw new Error('no slides');
  return { kind: 'pages', label: 'Slide', pages, fit: 'width', maxFit: 1.25, slides: true, textOnly: true };
}
function rtfText(src) {
  let out = '', depth = 0; const skip = []; let skipDepth = -1;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') { depth++; if (src.startsWith('{\\*', i) && skipDepth < 0) skipDepth = depth; const m = /^\{\\(fonttbl|colortbl|stylesheet|info|pict|header|footer|listtable|listoverridetable|rsidtbl|generator|themedata|colorschememapping|latentstyles|datastore|xmlnstbl)\b/.exec(src.slice(i, i + 40)); if (m && skipDepth < 0) skipDepth = depth; continue; }
    if (ch === '}') { if (depth === skipDepth) skipDepth = -1; depth--; continue; }
    if (ch === '\\') {
      const m = /^\\([a-z]+)(-?\d+)? ?|^\\'([0-9a-f]{2})|^\\(.)/i.exec(src.slice(i, i + 40)); if (!m) continue; i += m[0].length - 1;
      if (skipDepth >= 0) continue;
      if (m[3]) { out += String.fromCharCode(parseInt(m[3], 16)); continue; }
      if (m[4]) { if (m[4] === '\n' || m[4] === '\r') out += '\n'; else if ('\\{}'.includes(m[4])) out += m[4]; else if (m[4] === '~') out += ' '; continue; }
      const w = m[1]; if (w === 'par' || w === 'line' || w === 'sect' || w === 'page') out += '\n'; else if (w === 'tab' || w === 'cell') out += '\t'; else if (w === 'row') out += '\n'; else if (w === 'u') { out += String.fromCharCode((+m[2] + 65536) % 65536); if (src.startsWith("\\'", i + 1)) i += 4; else if (src[i + 1] && src[i + 1] !== '\\' && src[i + 1] !== '{' && src[i + 1] !== '}') i++; } // skip the plain-text stand-in after a Unicode character else if (w === 'emdash') out += '—'; else if (w === 'endash') out += '–'; else if (w === 'bullet') out += '•'; else if (w === 'lquote') out += '‘'; else if (w === 'rquote') out += '’'; else if (w === 'ldblquote') out += '“'; else if (w === 'rdblquote') out += '”';
      continue;
    }
    if (skipDepth >= 0 || ch === '\r' || ch === '\n') continue;
    out += ch;
  }
  return out;
}
async function buildRtf(buf) {
  const t = rtfText(new TextDecoder('latin1').decode(buf)).replace(/[\uF000-\uF0FF]/g, '•'); // Symbol-font bullets
  return flowPage(t.split('\n').map((l) => `<p>${esc(l) || '&#8203;'}</p>`).join(''));
}
// When the layout can't be read, show the words in the file (marked as text only), never a made-up page
async function buildTextOnly(buf) {
  const JSZip = await loadZip(); const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files).filter((n) => /^(word\/document|ppt\/slides\/slide\d+|xl\/sharedStrings|content)\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const paras = [];
  for (const n of names) { const x = await zipXml(zip, n); if (!x) continue; const ps = [...x.getElementsByTagNameNS('*', 'p'), ...x.getElementsByTagNameNS('*', 'si')]; ps.forEach((p) => { const t = p.textContent.trim(); if (t) paras.push(t); }); }
  if (!paras.length) throw new Error('no text');
  const r = flowPage(`<p class="od-note">Text only: Shelf couldn’t lay out this file, so here are its words.</p>${paras.map((p) => `<p>${esc(p)}</p>`).join('')}`);
  r.textOnly = true; return r;
}
async function build(format, buf, store) {
  const b = { docx: buildDocx, xlsx: buildXlsx, csv: buildCsv, ods: buildOds, pptx: buildPptx, odt: buildOdt, odp: buildOdp, rtf: buildRtf }[format];
  if (!b) throw new Error('unsupported');
  try { return await b(buf, store); }
  catch (e) { if (['docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods'].includes(format)) { console.warn('document layout', e); return buildTextOnly(buf); } throw e; }
}

// ---------- The viewer around it (same docked toolbar as PDFs) ----------
const P = SV.icons;
const ic = (n) => `<svg class="svg" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
async function mountDoc(buf, opts = {}) {
  const store = blobStore();
  const format = opts.format || docFormat(opts.name || '');
  let model;
  try { model = await build(format, buf, store); } catch (e) { store.free(); throw e; }
  const toast = opts.toast || (() => {});
  const allowPrint = opts.allowPrint !== false, allowCopy = opts.allowCopy !== false;
  const sheets = model.kind === 'sheets';
  const pages = sheets ? [] : model.pages; const N = pages.length;
  const root = document.createElement('div');
  root.className = `pdfv docv ${sheets ? 'docv-sheets' : model.slides ? 'docv-slides' : 'docv-flow'}${allowCopy ? '' : ' nocopy'}`;
  const B = (p, icon, label, extra = '') => `<button class="icon-btn sm tip below" data-p="${p}" aria-label="${label}" data-tip="${label}" ${extra}>${ic(icon)}</button>`;
  const what = sheets ? 'spreadsheet' : model.slides ? 'presentation' : 'document';
  root.innerHTML = `
    <div class="pdfv-bar" role="toolbar" aria-label="Document">
      ${!sheets ? `<span class="pdfv-grp pdfv-nav"><span class="pdfv-pg"><span class="pdfv-pgw">${model.label}</span><input class="pdfv-pin" value="1" inputmode="numeric" autocomplete="off" aria-label="${model.label} number"><span>of ${N}</span></span>${N > 1 ? B('prev', 'chevU', `Previous ${model.label.toLowerCase()}`) + B('next', 'chevD', `Next ${model.label.toLowerCase()}`) : ''}</span><span class="pdfv-sep"></span>` : ''}
      <span class="pdfv-grp pdfv-zoom">${B('out', 'minus', 'Zoom out')}<button class="pdfv-zl tip below" data-p="actual" data-tip="Actual size" aria-label="Zoom level, click for actual size">100%</button>${B('in', 'plus', 'Zoom in')}<span class="pdfv-fits">${B('fitw', 'fitW', 'Fit to width', 'aria-pressed="false"')}${sheets ? '' : B('fitp', 'fitP', 'Fit to page', 'aria-pressed="false"')}</span></span>
      <span class="pdfv-grow">${model.textOnly ? '<span class="docv-note tip below" data-tip="Shelf shows this file’s words, not its full design">Text only</span>' : ''}</span>
      <span class="pdfv-find">${B('find', 'search', `Search in ${sheets ? 'sheet' : what}`)}<span class="pdfv-fx"><input class="pdfv-q" type="search" placeholder="Search in ${sheets ? 'this sheet' : what}" aria-label="Search" autocomplete="off" tabindex="-1"><span class="pdfv-cnt" aria-live="polite"></span>${B('fprev', 'chevU', 'Previous match')}${B('fnext', 'chevD', 'Next match')}${B('fclose', 'x', 'Close search')}</span></span>
      ${allowPrint || opts.onDownload ? '<span class="pdfv-sep"></span>' : ''}
      ${allowPrint ? B('print', 'print', 'Print') : ''}${opts.onDownload ? B('download', 'download', 'Download') : ''}
    </div>
    <div class="pdfv-body"><div class="pdfv-scroll docv-scroll" tabindex="-1"><div class="docv-pages"></div></div></div>
    ${sheets ? `<div class="docv-tabs" role="tablist" aria-label="Sheets">${model.sheets.map((s, i) => `<button role="tab" class="docv-tab" data-p="sheet" data-n="${i}" aria-selected="${i === 0}">${esc(s.name)}</button>`).join('')}</div>` : ''}`;
  const $p = (s) => root.querySelector(s);
  const sc = $p('.docv-scroll'), wrap = $p('.docv-pages'), pin = $p('.pdfv-pin'), zl = $p('.pdfv-zl'), qIn = $p('.pdfv-q'), cnt = $p('.pdfv-cnt');
  if (model.styles) model.styles.forEach((s) => root.appendChild(s)); // docx-preview's page styles (scoped to .docx)
  const st = { z: 1, fit: model.fit || null, cur: 1, dead: false, lastTop: 0, lastLeft: 0, sheet: 0 };
  let units = []; // the zoomable pieces: pages, slides, or the current sheet's table
  function showPages() { pages.forEach((p) => { const h = document.createElement('div'); h.className = 'docv-page'; h.appendChild(p); wrap.appendChild(h); }); units = pages; }
  const sheetCache = new Map();
  async function showSheet(i) {
    st.sheet = i; $$('.docv-tab').forEach((t, k) => t.setAttribute('aria-selected', k === i));
    if (!sheetCache.has(i)) sheetCache.set(i, model.sheets[i].read().then((d) => { const h = document.createElement('div'); h.className = 'xl'; h.innerHTML = sheetTable(d) + (d.truncated ? `<p class="xl-more">Showing the first ${MAX_ROWS.toLocaleString()} rows. Download the file to see the rest.</p>` : ''); return h; }));
    const h = await sheetCache.get(i); if (st.dead || st.sheet !== i) return;
    if (qIn.value) clearMarks();
    wrap.replaceChildren(h); units = [h]; applyZoom(); sc.scrollTop = 0; sc.scrollLeft = 0;
    if (qIn.value) runSearch(qIn.value);
  }
  function $$(s) { return [...root.querySelectorAll(s)]; }
  const natW = () => Math.max(1, ...units.map((u) => { const z = u.style.zoom; u.style.zoom = ''; const w = u.offsetWidth; u.style.zoom = z; return w; }));
  // A Word page that runs long (the preview doesn't break pages) still fits by its paper size, not its full length
  const natH = () => { const u = units[st.cur - 1] || units[0]; if (!u) return 1; const z = u.style.zoom; u.style.zoom = ''; const h = u.offsetHeight, mh = parseFloat(getComputedStyle(u).minHeight) || 0; u.style.zoom = z; return Math.max(1, mh > 0 ? Math.min(h, mh) : h); };
  // Fit to width fills the column (capped, so short pages don't blow up); fit to page shows the whole page
  const fitZ = (mode = 'width') => {
    const zw = Math.max(0.25, (sc.clientWidth - (innerWidth < 720 ? 16 : 48)) / natW());
    if (mode === 'page') { const ps = getComputedStyle(wrap); return Math.max(0.25, Math.min(zw, (sc.clientHeight - parseFloat(ps.paddingTop) - parseFloat(ps.paddingBottom) - 2) / natH())); }
    return Math.min(model.maxFit || 2, zw);
  };
  function applyZoom() { units.forEach((u) => { u.style.zoom = st.z; }); zl.textContent = Math.round(st.z * 100) + '%'; $p('[data-p="fitw"]').setAttribute('aria-pressed', st.fit === 'width'); const fp = $p('[data-p="fitp"]'); if (fp) fp.setAttribute('aria-pressed', st.fit === 'page'); }
  function setZoom(z, fit = null) {
    z = Math.min(4, Math.max(0.25, z)); const fy = sc.scrollHeight > sc.clientHeight ? (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight : 0; const fx = sc.scrollWidth > sc.clientWidth ? (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth : 0.5;
    st.z = z; st.fit = fit; applyZoom();
    if (fy) sc.scrollTop = fy * sc.scrollHeight - sc.clientHeight / 2; sc.scrollLeft = fx * sc.scrollWidth - sc.clientWidth / 2; track();
  }
  const stepZoom = (dir) => { const steps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]; const z = st.z; setZoom(dir > 0 ? steps.find((s) => s > z + 0.01) || 4 : [...steps].reverse().find((s) => s < z - 0.01) || 0.25); };
  sc.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(st.z * Math.exp(-e.deltaY * 0.0025)); }, { passive: false });
  const ro = new ResizeObserver(() => { if (!st.dead && root.isConnected && st.fit) setZoom(fitZ(st.fit), st.fit); }); ro.observe(sc);
  function track() {
    st.lastTop = sc.scrollTop; st.lastLeft = sc.scrollLeft; if (sheets || !N) return;
    const top = sc.getBoundingClientRect().top + sc.clientHeight * 0.4; let n = 1;
    pages.forEach((p, i) => { if (p.getBoundingClientRect().top <= top) n = i + 1; });
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) n = N;
    if (n !== st.cur) { st.cur = n; showCur(); }
  }
  function showCur() { if (!pin) return; if (document.activeElement !== pin) pin.value = st.cur; if (N > 1) { $p('[data-p="prev"]').disabled = st.cur <= 1; $p('[data-p="next"]').disabled = st.cur >= N; } }
  let raf = 0; sc.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; track(); }); }, { passive: true });
  function goPage(n) { n = Math.min(N, Math.max(1, n | 0)); st.cur = n; showCur(); const p = pages[n - 1].parentElement; sc.scrollTo({ top: sc.scrollTop + p.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12, behavior: calmMotion() ? 'auto' : 'smooth' }); }
  // Search: matches are marked in the text itself
  let marks = [], mi = -1, qT = null;
  function clearMarks() { const parents = new Set(); root.querySelectorAll('mark.dv-hl').forEach((m) => { parents.add(m.parentNode); m.replaceWith(document.createTextNode(m.textContent)); }); parents.forEach((p) => p && p.normalize()); marks = []; mi = -1; }
  function runSearch(term) {
    st.qRan = term; clearMarks(); term = term.trim().toLowerCase(); root.classList.toggle('has-q', !!term);
    if (!term) { cnt.textContent = ''; return; }
    const tw = document.createTreeWalker(wrap, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentNode.closest('style, th.xl-rn, thead') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    for (const n of nodes) {
      const t = n.nodeValue.toLowerCase(); let at = t.indexOf(term); if (at < 0) continue;
      let node = n;
      while (at >= 0 && node) { const mid = node.splitText(at); const after = mid.splitText(term.length); const m = document.createElement('mark'); m.className = 'dv-hl'; mid.replaceWith(m); m.appendChild(mid); marks.push(m); node = after; at = node.nodeValue.toLowerCase().indexOf(term); }
      if (marks.length > 5000) break;
    }
    if (!marks.length) { cnt.textContent = 'No matches'; return; }
    showMatch(0);
  }
  function showMatch(i) {
    if (!marks.length) return; mi = (i + marks.length) % marks.length;
    marks.forEach((m) => m.classList.remove('cur')); const m = marks[mi]; m.classList.add('cur'); cnt.textContent = `${mi + 1} of ${marks.length}`;
    const r = m.getBoundingClientRect(), b = sc.getBoundingClientRect();
    if (r.top < b.top + 40 || r.bottom > b.bottom - 40) sc.scrollTo({ top: sc.scrollTop + r.top - b.top - sc.clientHeight / 3, behavior: calmMotion() ? 'auto' : 'smooth' });
    if (r.left < b.left || r.right > b.right) sc.scrollTo({ left: sc.scrollLeft + r.left - b.left - sc.clientWidth / 3, behavior: calmMotion() ? 'auto' : 'smooth' });
  }
  qIn.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { qT = null; runSearch(qIn.value); }, 250); });
  const openFind = () => { root.classList.add('find-open'); qIn.tabIndex = 0; qIn.focus(); qIn.select(); };
  const closeFind = () => { root.classList.remove('find-open'); qIn.tabIndex = -1; if (qIn.value) { qIn.value = ''; runSearch(''); } qIn.blur(); };
  // Print: the rendered pages (or the current sheet) in a hidden frame, with their own styles
  function printDoc() {
    if (!allowPrint) return;
    toast('Getting the pages ready to print…');
    const css = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${esc(l.href)}">`).join('') + (model.styles || []).map((s) => s.outerHTML).join('');
    const body = sheets ? wrap.innerHTML : pages.map((p) => { const c = p.cloneNode(true); c.style.zoom = ''; return `<div class="docv-pp">${c.outerHTML}</div>`; }).join('');
    const fr = document.createElement('iframe'); fr.setAttribute('aria-hidden', 'true'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    fr.srcdoc = `<!doctype html><html data-theme="light"><head><title>${esc(opts.name || '')}</title>${css}<style>@page{margin:${sheets || !model.slides ? '0' : '0'}${model.slides ? ';size:landscape' : ''}}html,body{margin:0;background:#fff!important;color:#000}.docv-pp{break-after:page}.docv-pp:last-child{break-after:auto}.docv-pp>.sl{zoom:${model.slides ? (1000 / Math.max(1, pages[0].offsetWidth || 1000)).toFixed(3) : 1}}.docv-pp>section{box-shadow:none!important;margin:0!important}mark.dv-hl{background:none!important;outline:0!important}.xl-t{zoom:.8}</style></head><body class="docv-print">${body}</body></html>`;
    fr.onload = () => { const ims = [...fr.contentDocument.images]; Promise.all(ims.map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; })))).then(() => setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000); }, 300)); };
    document.body.appendChild(fr);
  }
  if (!allowCopy) { root.addEventListener('copy', (e) => { if (e.target !== qIn) e.preventDefault(); }); root.addEventListener('contextmenu', (e) => { if (e.target.closest('.docv-scroll')) e.preventDefault(); }); }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled) return;
    const a = b.dataset.p;
    if (a === 'prev') goPage(st.cur - 1); else if (a === 'next') goPage(st.cur + 1);
    else if (a === 'in') stepZoom(1); else if (a === 'out') stepZoom(-1); else if (a === 'actual') setZoom(1);
    else if (a === 'fitw') setZoom(fitZ('width'), 'width');
    else if (a === 'fitp') { setZoom(fitZ('page'), 'page'); goPage(st.cur); }
    else if (a === 'find') { root.classList.contains('find-open') ? qIn.focus() : openFind(); }
    else if (a === 'fclose') closeFind();
    else if (a === 'fnext') showMatch(mi + 1); else if (a === 'fprev') showMatch(mi - 1);
    else if (a === 'download' && opts.onDownload) opts.onDownload();
    else if (a === 'print') printDoc();
    else if (a === 'sheet') showSheet(+b.dataset.n);
  });
  if (pin) { pin.addEventListener('focus', () => pin.select()); pin.addEventListener('blur', () => { pin.value = st.cur; }); }
  if (!sheets) showPages();
  return {
    root, pages: N,
    async start() { if (sheets) { st.fit = null; await showSheet(0); } else { st.fit = 'page'; setZoom(fitZ('page'), 'page'); sc.scrollTop = 0; showCur(); } }, // opens with the whole first page in view
    reattach() { requestAnimationFrame(() => { sc.scrollTop = st.lastTop; sc.scrollLeft = st.lastLeft; }); },
    destroy() { st.dead = true; ro.disconnect(); clearTimeout(qT); store.free(); },
    key(e) {
      const t = e.target;
      if (t === qIn) {
        if (e.key === 'Enter') { e.preventDefault(); if (qT || st.qRan !== qIn.value) { clearTimeout(qT); qT = null; runSearch(qIn.value); } else showMatch(mi + (e.shiftKey ? -1 : 1)); }
        else if (e.key === 'Escape') { e.preventDefault(); if (qIn.value) { qIn.value = ''; runSearch(''); } else closeFind(); }
        return true;
      }
      if (pin && t === pin) {
        if (e.key === 'Enter') { e.preventDefault(); const n = parseInt(pin.value, 10); if (n >= 1 && n <= N) goPage(n); pin.blur(); }
        else if (e.key === 'Escape') { e.preventDefault(); pin.blur(); }
        return true;
      }
      if (t.closest && t.closest('input, textarea')) return false;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); return true; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); printDoc(); return true; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !allowCopy) { e.preventDefault(); return true; }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key;
      if (!sheets && N > 1 && (k === 'PageUp' || (model.slides && (k === 'ArrowLeft' || k === 'ArrowUp')))) { e.preventDefault(); goPage(st.cur - 1); return true; }
      if (!sheets && N > 1 && (k === 'PageDown' || (model.slides && (k === 'ArrowRight' || k === 'ArrowDown')))) { e.preventDefault(); goPage(st.cur + 1); return true; }
      if (k === 'ArrowUp' || k === 'ArrowDown') { sc.scrollBy({ top: k === 'ArrowUp' ? -60 : 60 }); e.preventDefault(); return true; }
      if (k === 'ArrowLeft' || k === 'ArrowRight') return true; // arrows scroll the document; files switch with the edge buttons
      if (k === 'Home') { e.preventDefault(); sc.scrollTo({ top: 0 }); return true; }
      if (k === 'End') { e.preventDefault(); sc.scrollTo({ top: sc.scrollHeight }); return true; }
      if (k === '+' || k === '=') { e.preventDefault(); stepZoom(1); return true; }
      if (k === '-') { e.preventDefault(); stepZoom(-1); return true; }
      if (k === '0') { e.preventDefault(); setZoom(1); return true; }
      return false;
    },
  };
}

// ---------- First-page pictures for grid cards ----------
// The document is laid out off screen, then its first page is painted onto a canvas: backgrounds, borders, pictures
// and every word at the position the browser gave it. One document at a time, so scrolling stays smooth.
let lane = Promise.resolve();
function docThumb(buf, format, edge = 640) {
  const run = async () => {
    const store = blobStore();
    const host = document.createElement('div'); host.className = 'docv-off'; host.setAttribute('aria-hidden', 'true');
    document.body.appendChild(host);
    try {
      const model = await build(format, buf, store);
      if (model.styles) model.styles.forEach((s) => host.appendChild(s));
      let target, clipW, clipH;
      if (model.kind === 'sheets') {
        const d = await model.sheets[0].read(); const h = document.createElement('div'); h.className = 'xl'; h.innerHTML = sheetTable(d); host.appendChild(h);
        target = h.querySelector('table'); clipW = Math.min(target.offsetWidth, 900); clipH = Math.round(clipW * 0.75);
      } else {
        target = model.pages[0]; const pg = document.createElement('div'); pg.className = 'docv-page'; pg.appendChild(target); host.appendChild(pg);
        clipW = target.offsetWidth; clipH = model.slides ? target.offsetHeight : Math.min(target.offsetHeight, Math.round(clipW * 1.3));
      }
      await Promise.all([...host.querySelectorAll('img')].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
      if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
      const k = edge / Math.max(1, Math.min(clipW, clipH)) > 1 ? Math.min(edge / clipW, 1.5) : edge / Math.min(clipW, clipH);
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(clipW * k)); cv.height = Math.max(1, Math.round(clipH * k));
      paint(cv.getContext('2d'), target, k, clipW, clipH);
      const blob = await new Promise((res) => cv.toBlob(res, 'image/webp', 0.82)) || await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.85));
      if (!blob) throw new Error('Couldn’t make a picture of the document');
      return { blob, w: cv.width, h: cv.height };
    } finally { host.remove(); store.free(); }
  };
  const p = lane.then(run, run); lane = p.catch(() => {}); return p;
}
function paint(g, root, k, W, H) {
  const o = root.getBoundingClientRect();
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W * k, H * k);
  const inside = (r) => r.right > o.left && r.bottom > o.top && r.left < o.left + W && r.top < o.top + H;
  const visible = (c) => c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
  const walk = (el) => {
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
    const r = el.getBoundingClientRect();
    if (r.width && r.height && inside(r)) {
      const x = (r.left - o.left) * k, y = (r.top - o.top) * k, w = r.width * k, h = r.height * k;
      if (visible(cs.backgroundColor)) { g.fillStyle = cs.backgroundColor; g.fillRect(x, y, w, h); }
      [['Top', x, y, w, 0], ['Bottom', x, y + h, w, 0], ['Left', x, y, 0, h], ['Right', x + w, y, 0, h]].forEach(([s, bx, by, bw, bh]) => { const bwid = parseFloat(cs[`border${s}Width`]); if (bwid > 0 && cs[`border${s}Style`] !== 'none' && visible(cs[`border${s}Color`])) { const t = Math.max(0.5, bwid * k); g.fillStyle = cs[`border${s}Color`]; g.fillRect(bx - (bw ? 0 : t / 2), by - (bh ? 0 : t / 2), bw || t, bh || t); } });
      if (el.tagName === 'IMG' && el.complete && el.naturalWidth) { try { g.drawImage(el, x, y, w, h); } catch (e) {} }
    }
    for (const n of el.childNodes) {
      if (n.nodeType === 1) walk(n);
      else if (n.nodeType === 3 && n.nodeValue.trim()) text(n, cs);
    }
  };
  const rg = document.createRange();
  const text = (n, cs) => {
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`; g.fillStyle = cs.color; g.textBaseline = 'alphabetic';
    const s = n.nodeValue; const re = /\S+/g; let m;
    while ((m = re.exec(s))) {
      rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
      const rs = rg.getClientRects(); if (!rs.length) continue; const r = rs[0];
      if (!inside(r)) { if (r.top > o.top + H) return; continue; }
      const fs = parseFloat(cs.fontSize);
      g.fillText(m[0], (r.left - o.left) * k, (r.top - o.top + (r.height + fs * 0.7) / 2) * k);
    }
  };
  walk(root);
}

Object.assign(SV, { mountDocNow: mountDoc, docThumbNow: docThumb });
})();

/* Shelf — what a photo or video says about itself: when it was taken (with its time zone), the camera, exposure,
   place and size. Reads only the bytes it needs with HTTP Range requests on the file's own signed link:
   photos (JPEG, HEIC, PNG, TIFF) through exifr (vendor/exifr, MIT), QuickTime/MP4 videos by walking their boxes here.
   window.ShelfMeta.read(url, { name, mime }) -> { taken, tz, w, h, make, model, lens, exp, fnum, iso, focal, lat, lon, alt } (missing keys left out)
   window.ShelfMeta.hash(url) -> hex SHA-256 of the whole file (used only to confirm duplicates that already match in size) */
(() => {
  'use strict';
  let exifrP = null;
  const loadExifr = () => exifrP || (exifrP = new Promise((res, rej) => {
    if (window.exifr) return res(window.exifr);
    const s = document.createElement('script'); s.src = 'vendor/exifr/lite.umd.js'; s.async = true;
    s.onload = () => (window.exifr ? res(window.exifr) : rej(new Error('exifr'))); s.onerror = () => { exifrP = null; rej(new Error('exifr')); };
    document.head.appendChild(s);
  }));
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : undefined);
  // EXIF dates are wall-clock times ("2024:07:04 14:32:10") with an optional offset ("-04:00") stored separately
  function exifTime(raw, off) {
    if (!raw) return null;
    if (raw instanceof Date) {
      // exifr turned it into a Date in this browser's time zone: rebuild the wall-clock parts as they were written
      const p = (n) => String(n).padStart(2, '0');
      raw = `${raw.getFullYear()}:${p(raw.getMonth() + 1)}:${p(raw.getDate())} ${p(raw.getHours())}:${p(raw.getMinutes())}:${p(raw.getSeconds())}`;
    }
    const m = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):?(\d\d)?/.exec(String(raw)); if (!m || m[1] === '0000') return null;
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}`;
    const tz = /^[+-]\d\d:\d\d$/.test(off || '') ? off : '';
    const t = Date.parse(iso + (tz || '')); // no offset: read as this device's local time, like the camera's clock
    return isFinite(t) ? { taken: t, tz } : null;
  }
  async function readImage(url) {
    const exifr = await loadExifr();
    const d = await exifr.parse(url, { tiff: true, exif: true, gps: true, ifd1: false, interop: false, xmp: false, icc: false, iptc: false, jfif: false, reviveValues: false, translateValues: false, chunked: true, firstChunkSize: 65536, chunkSize: 65536 });
    if (!d) return {};
    const o = {}, t = exifTime(d.DateTimeOriginal || d.CreateDate || d.DateTimeDigitized, d.OffsetTimeOriginal || d.OffsetTime);
    if (t) { o.taken = t.taken; if (t.tz) o.tz = t.tz; }
    o.w = num(d.ExifImageWidth) || num(d.ImageWidth); o.h = num(d.ExifImageHeight) || num(d.ImageHeight);
    if (d.Make) o.make = String(d.Make).trim(); if (d.Model) o.model = String(d.Model).trim(); if (d.LensModel) o.lens = String(d.LensModel).trim();
    o.exp = num(d.ExposureTime); o.fnum = num(d.FNumber); o.iso = num(d.ISO) || num(Array.isArray(d.ISO) ? d.ISO[0] : undefined); o.focal = num(d.FocalLength); o.f35 = num(d.FocalLengthIn35mmFormat);
    const dms = (a, ref, neg) => { if (!Array.isArray(a) || a.length < 3) return undefined; const v = a[0] + a[1] / 60 + a[2] / 3600; return isFinite(v) ? (ref === neg ? -v : v) : undefined; };
    o.lat = dms(d.GPSLatitude, d.GPSLatitudeRef, 'S'); o.lon = dms(d.GPSLongitude, d.GPSLongitudeRef, 'W'); o.alt = num(d.GPSAltitude);
    o.orient = num(d.Orientation);
    return o;
  }
  // ---------- QuickTime / MP4 ----------
  const rng = async (url, a, b) => { const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } }); if (!r.ok) throw new Error('range ' + r.status); const buf = new Uint8Array(await r.arrayBuffer()); return r.status === 200 ? buf.subarray(a, b + 1) : buf; };
  const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const typ = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  function boxes(b, from = 0, to = b.length) {
    const out = []; let o = from;
    while (o + 8 <= to) {
      let size = u32(b, o), hdr = 8; const t = typ(b, o + 4);
      if (size === 1) { if (o + 16 > to) break; size = u32(b, o + 8) * 4294967296 + u32(b, o + 12); hdr = 16; } else if (size === 0) size = to - o;
      if (size < hdr) break; out.push({ t, o, size, body: o + hdr }); o += size;
    }
    return out;
  }
  // Walks the top-level boxes (reading only their headers) until it finds moov: iPhone videos keep it after the media data
  async function findMoov(url) {
    const head = await rng(url, 0, 65535); let o = 0;
    for (let guard = 0; guard < 32; guard++) {
      const h = o + 16 <= head.length ? head.subarray(o, o + 16) : await rng(url, o, o + 15);
      if (h.length < 8) break;
      let size = u32(h, 0), hdr = 8; const t = typ(h, 4);
      if (size === 1) { size = u32(h, 8) * 4294967296 + u32(h, 12); hdr = 16; }
      if (!size || size < hdr) break;
      if (t === 'moov') { if (size > 8 * 1048576) throw new Error('moov too big'); return o + size <= head.length ? head.subarray(o, o + size) : rng(url, o, o + size - 1); }
      o += size;
    }
    throw new Error('no moov');
  }
  function readMov(moov) {
    const o = {}, top = boxes(moov, 8);
    const mvhd = top.find((x) => x.t === 'mvhd');
    if (mvhd) { const v = moov[mvhd.body]; const secs = v === 1 ? u32(moov, mvhd.body + 4) * 4294967296 + u32(moov, mvhd.body + 8) : u32(moov, mvhd.body + 4); if (secs > 0) o.taken = (secs - 2082844800) * 1000; }
    // Apple keeps the local time with its offset in meta/keys + ilst: com.apple.quicktime.creationdate, plus make, model, place
    const meta = top.find((x) => x.t === 'meta');
    if (meta) {
      const inner = boxes(moov, meta.body, meta.o + meta.size), keys = inner.find((x) => x.t === 'keys'), ilst = inner.find((x) => x.t === 'ilst');
      if (keys && ilst) {
        const names = []; let k = keys.body + 8; const n = u32(moov, keys.body + 4);
        for (let i = 0; i < n && k < keys.o + keys.size; i++) { const sz = u32(moov, k); names.push(new TextDecoder().decode(moov.subarray(k + 8, k + sz))); k += sz; }
        boxes(moov, ilst.body, ilst.o + ilst.size).forEach((it) => {
          const idx = u32(moov, it.o + 4) - 1, name = names[idx]; if (!name) return;
          const data = boxes(moov, it.body, it.o + it.size).find((x) => x.t === 'data'); if (!data) return;
          const val = new TextDecoder().decode(moov.subarray(data.body + 8, data.o + data.size));
          if (name === 'com.apple.quicktime.creationdate') { const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)([+-]\d\d)(\d\d)$/.exec(val); if (m) { o.taken = Date.parse(`${m[1]}${m[2]}:${m[3]}`); o.tz = `${m[2]}:${m[3]}`; } else if (isFinite(Date.parse(val))) o.taken = Date.parse(val); }
          else if (name === 'com.apple.quicktime.make') o.make = val.trim();
          else if (name === 'com.apple.quicktime.model') o.model = val.trim();
          else if (name === 'com.apple.quicktime.location.ISO6709') { const m = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/.exec(val); if (m) { o.lat = +m[1]; o.lon = +m[2]; if (m[3]) o.alt = +m[3]; } }
        });
      }
    }
    // Picture size from the video track's header
    top.filter((x) => x.t === 'trak').some((tr) => { const tk = boxes(moov, tr.body, tr.o + tr.size).find((x) => x.t === 'tkhd'); if (!tk) return false; const v = moov[tk.body], off = tk.body + (v === 1 ? 88 : 76); const w = u32(moov, off) / 65536, h = u32(moov, off + 4) / 65536; if (w > 0 && h > 0) { o.w = Math.round(w); o.h = Math.round(h); return true; } return false; });
    return o;
  }
  async function read(url, { name = '', mime = '' } = {}) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    let o;
    if (/^video\//.test(mime) || ['mov', 'mp4', 'm4v', '3gp'].includes(ext)) o = readMov(await findMoov(url));
    else o = await readImage(url);
    Object.keys(o).forEach((k) => { if (o[k] === undefined || o[k] === null || o[k] === '') delete o[k]; });
    if (o.taken && (o.taken < Date.UTC(1990, 0, 1) || o.taken > Date.now() + 864e5 * 2)) delete o.taken; // a camera clock that was never set
    return o;
  }
  async function hash(url) {
    const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status);
    const d = await crypto.subtle.digest('SHA-256', await r.arrayBuffer());
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  window.ShelfMeta = { read, hash };
})();

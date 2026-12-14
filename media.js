/* Shelf media: tells which video format a file really is, and whether this browser can play it.
   Used by the app and the public link page when a video won't play, so the message names the real reason
   (an HEVC video in a browser without HEVC, Apple ProRes, a damaged file) instead of a generic error.
   It reads only the file's header boxes (a few hundred KB at most), never the whole video. */
(function () {
  const td = new TextDecoder('latin1');
  const fourcc = (dv, o) => td.decode(new Uint8Array(dv.buffer, dv.byteOffset + o, 4));
  // Box sizes in MP4/MOV are 32-bit, or 64-bit when the 32-bit size is 1; 0 means "to the end of the file"
  function boxAt(dv, o, end) {
    if (o + 8 > end) return null;
    let size = dv.getUint32(o), hdr = 8; const type = fourcc(dv, o + 4);
    if (size === 1) { if (o + 16 > end) return null; size = Number(dv.getBigUint64(o + 8)); hdr = 16; }
    else if (size === 0) size = end - o;
    if (size < hdr) return null;
    return { type, start: o, body: o + hdr, end: o + size };
  }
  function kids(dv, from, to, fn) { let o = from, n = 0; while (o < to && n++ < 4096) { const b = boxAt(dv, o, to); if (!b) return; fn(b); if (b.end <= o) return; o = b.end; } }
  // The codec of each track, from moov > trak > mdia > (hdlr, minf > stbl > stsd)
  function readMoov(dv, from, to) {
    const tracks = [];
    kids(dv, from, to, (trak) => {
      if (trak.type !== 'trak') return;
      let handler = '', codec = '';
      kids(dv, trak.body, Math.min(trak.end, to), (mdia) => {
        if (mdia.type !== 'mdia') return;
        kids(dv, mdia.body, mdia.end, (b) => {
          if (b.type === 'hdlr' && b.body + 12 <= b.end) handler = fourcc(dv, b.body + 8);
          if (b.type === 'minf') kids(dv, b.body, b.end, (s) => { if (s.type === 'stbl') kids(dv, s.body, s.end, (d) => { if (d.type === 'stsd' && d.body + 16 <= d.end) codec = fourcc(dv, d.body + 12); }); });
        });
      });
      if (handler === 'vide' || handler === 'soun') tracks.push({ kind: handler === 'vide' ? 'video' : 'audio', codec: codec.trim() });
    });
    return tracks;
  }
  // read(start, endInclusive) -> ArrayBuffer. size: the file's size in bytes.
  async function sniff(read, size) {
    const first = await read(0, Math.min(size, 256 * 1024) - 1), dv = new DataView(first);
    if (dv.byteLength < 12) return { container: 'unknown', damaged: true };
    if (dv.getUint32(0) === 0x1A45DFA3) return { container: 'webm' }; // Matroska / WebM: the browser decides from here
    if (fourcc(dv, 0) === 'RIFF' && fourcc(dv, 8) === 'AVI ') return { container: 'avi' };
    if (dv.getUint8(0) === 0x47 && dv.byteLength > 376 && dv.getUint8(188) === 0x47) return { container: 'ts' };
    if (fourcc(dv, 0) === 'FLV\x01') return { container: 'flv' };
    // MP4 / MOV / M4V / 3GP: walk the top-level boxes; the moov box may be at the start or after the media data
    let o = 0, brand = '', guard = 0;
    while (o < size && guard++ < 64) {
      let head = o + 16 <= first.byteLength ? new DataView(first, o, 16) : new DataView(await read(o, Math.min(size, o + 16) - 1));
      const b = boxAt(head, 0, head.byteLength); if (!b) break;
      const len = b.end - b.start;
      if (b.type === 'ftyp' && o + 12 <= first.byteLength) brand = fourcc(dv, o + 8);
      if (b.type === 'moov') {
        if (len > 32 * 1024 * 1024) return { container: 'mp4', brand, tracks: [], big: true };
        const buf = o + len <= first.byteLength ? first.slice(o, o + len) : await read(o, Math.min(size, o + len) - 1);
        const m = new DataView(buf); const mb = boxAt(m, 0, m.byteLength);
        return { container: brand === 'qt  ' ? 'mov' : 'mp4', brand, tracks: mb ? readMoov(m, mb.body, m.byteLength) : [] };
      }
      if (!/^[\x20-\x7e]{4}$/.test(b.type)) break; // not a box: not an MP4/MOV, or damaged
      o += len;
    }
    return { container: brand ? 'mp4' : 'unknown', brand, tracks: [], noMoov: !!brand, damaged: !brand };
  }
  // Codec strings a browser understands, for each sample-entry name we may find
  const TEST = {
    avc1: 'avc1.640028', avc3: 'avc1.640028', hvc1: 'hvc1.1.6.L93.B0', hev1: 'hev1.1.6.L93.B0', dvh1: 'dvh1.05.06', dvhe: 'dvhe.05.06',
    vp09: 'vp09.00.10.08', av01: 'av01.0.05M.08', mp4v: 'mp4v.20.9', mp4a: 'mp4a.40.2', 'ac-3': 'ac-3', 'ec-3': 'ec-3', Opus: 'opus', fLaC: 'flac',
  };
  const NAME = {
    avc1: 'H.264', avc3: 'H.264', hvc1: 'HEVC (H.265)', hev1: 'HEVC (H.265)', dvh1: 'Dolby Vision HDR', dvhe: 'Dolby Vision HDR', vp09: 'VP9', vp08: 'VP8', av01: 'AV1', mp4v: 'MPEG-4 Part 2',
    apcn: 'Apple ProRes', apch: 'Apple ProRes', apcs: 'Apple ProRes', apco: 'Apple ProRes', ap4h: 'Apple ProRes', ap4x: 'Apple ProRes', jpeg: 'Motion JPEG', mjpa: 'Motion JPEG', mjpb: 'Motion JPEG', 'dvc ': 'DV', dvcp: 'DV', s263: 'H.263', h263: 'H.263',
    mp4a: 'AAC', 'ac-3': 'Dolby Digital', 'ec-3': 'Dolby Digital Plus', Opus: 'Opus', fLaC: 'FLAC', lpcm: 'PCM', sowt: 'PCM', twos: 'PCM', alac: 'Apple Lossless',
  };
  let probe = null;
  function playable(codec) {
    const c = TEST[codec]; if (!c) return false;
    const t = `video/mp4; codecs="${c}"`;
    try { if (window.MediaSource && MediaSource.isTypeSupported(t)) return true; } catch (e) {}
    try { probe = probe || document.createElement('video'); return probe.canPlayType(t) !== ''; } catch (e) { return false; }
  }
  // What to tell the person, from what sniff() found and whether the browser could start it
  function explain(info) {
    if (!info) return { reason: 'unknown' };
    const where = { hvc1: 'It plays in Safari, and in Chrome or Edge on most Macs, Windows PCs and Android phones.', hev1: 'It plays in Safari, and in Chrome or Edge on most Macs, Windows PCs and Android phones.', dvh1: 'It plays in Safari on Apple devices.', dvhe: 'It plays in Safari on Apple devices.', apcn: 'It plays in Safari on a Mac.', apch: 'It plays in Safari on a Mac.', apcs: 'It plays in Safari on a Mac.', apco: 'It plays in Safari on a Mac.', ap4h: 'It plays in Safari on a Mac.', ap4x: 'It plays in Safari on a Mac.' };
    if (['avi', 'flv', 'ts'].includes(info.container)) return { reason: 'container', label: { avi: 'AVI', flv: 'Flash video (FLV)', ts: 'MPEG transport stream' }[info.container], text: `This is an ${info.container === 'avi' ? 'AVI' : info.container === 'flv' ? 'FLV' : 'MPEG-TS'} video, which browsers can’t play.` };
    if (info.damaged || info.noMoov) return { reason: 'damaged', text: 'This video file looks damaged or incomplete (it may not have finished uploading).' };
    const v = (info.tracks || []).find((t) => t.kind === 'video');
    if (v && !playable(v.codec)) {
      const label = NAME[v.codec] || `“${v.codec}”`;
      return { reason: 'codec', codec: v.codec, label, text: `This video uses ${label}, which this browser can’t play.${where[v.codec] ? ' ' + where[v.codec] : ''}` };
    }
    return { reason: 'other', codec: v && v.codec, label: v && (NAME[v.codec] || v.codec) };
  }
  window.ShelfMedia = { sniff, explain, playable, codecName: (c) => NAME[c] || c };
})();

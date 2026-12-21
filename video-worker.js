/* Shelf — converts a video the browser can't play (iPhone HEVC .MOV in Chrome or Firefox) into H.264 MP4, on this device.
   Runs FFmpeg compiled to WebAssembly (@ffmpeg/core 0.12.10, LGPL/GPL, loaded from jsDelivr like transformers.js) in this
   worker, so the page stays responsive. Nothing leaves the browser: the bytes come from your own signed link and the
   result is kept in this browser's cache for next time.
   Messages in:  { url, name, core }        out: { p: 0..1 } while working, then { ok: true, buf } or { ok: false, error } */
'use strict';
let core = null;
async function load(base) {
  if (core) return core;
  const js = base + 'ffmpeg-core.js', wasm = base + 'ffmpeg-core.wasm';
  importScripts(js);
  core = await self.createFFmpegCore({ mainScriptUrlOrBlob: js + '#' + btoa(JSON.stringify({ wasmURL: wasm, workerURL: '' })) });
  return core;
}
self.onmessage = async ({ data }) => {
  try {
    const res = await fetch(data.url); if (!res.ok) throw new Error('download ' + res.status);
    const total = Number(res.headers.get('content-length')) || 0, rd = res.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) self.postMessage({ p: 0.15 * got / total }); }
    const input = new Uint8Array(got); let o = 0; parts.forEach((p) => { input.set(p, o); o += p.length; });
    const ff = await load(data.core);
    self.postMessage({ p: 0.17 });
    ff.setProgress(({ progress }) => { if (progress >= 0 && progress <= 1) self.postMessage({ p: 0.17 + 0.83 * progress }); });
    ff.FS.writeFile('in', input);
    // Picture: H.264 up to 1280 px wide (the preview size), fast preset. Sound: copied when it's AAC, else re-encoded.
    const args = (audio) => ['-i', 'in', '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(1280,iw)':-2", '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p', ...audio, '-movflags', '+faststart', '-f', 'mp4', 'out.mp4'];
    ff.exec(...args(['-c:a', 'copy'])); let ret = ff.ret; ff.reset();
    if (ret !== 0) { try { ff.FS.unlink('out.mp4'); } catch (e) {} ff.exec(...args(['-c:a', 'aac', '-b:a', '128k'])); ret = ff.ret; ff.reset(); }
    if (ret !== 0) throw new Error('convert failed');
    const out = ff.FS.readFile('out.mp4'); ff.FS.unlink('in'); ff.FS.unlink('out.mp4');
    self.postMessage({ ok: true, buf: out.buffer }, [out.buffer]);
  } catch (e) { self.postMessage({ ok: false, error: String(e && e.message || e) }); }
};

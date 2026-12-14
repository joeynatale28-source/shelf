/* Shelf smart search: image model worker. Runs off the main thread so the app never stutters.
   MobileCLIP S0 (Apple) through transformers.js 4.3.2, loaded from jsDelivr (pinned version; only code comes from there).
   The model weights come from Hugging Face once, then the browser caches them. No file ever leaves the device:
   pictures are read here, and only the tags, colors and fingerprint go back to the page. */
import { env, AutoTokenizer, AutoProcessor, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
import { VOCAB_VERSION, OBJECTS, SCENES, KINDS, TEXTY, parseVocab } from './smart-vocab.js?v=2';

const MODEL = 'Xenova/mobileclip_s0';
const LOGIT_SCALE = 100;
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;

let textP = null, visionP = null, vocabP = null;
const progress = (what) => (p) => { if (p && p.status === 'progress' && p.total > 1e6) postMessage({ type: 'progress', what, file: p.file, loaded: p.loaded, total: p.total }); };

function loadText() {
  if (!textP) textP = Promise.all([
    AutoTokenizer.from_pretrained(MODEL),
    CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback: progress('text') }),
  ]).catch((e) => { textP = null; throw e; });
  return textP;
}
async function makeVision(device) {
  return Promise.all([
    AutoProcessor.from_pretrained(MODEL),
    CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'fp32', device, progress_callback: progress('vision') }),
  ]);
}
function loadVision() {
  if (!visionP) visionP = (async () => {
    if (self.navigator && navigator.gpu) { try { const a = await navigator.gpu.requestAdapter(); if (a) return await makeVision('webgpu'); } catch (e) { /* fall back to wasm */ } }
    return makeVision('wasm');
  })().catch((e) => { visionP = null; throw e; });
  return visionP;
}

function norm(arr) {
  let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
  s = Math.sqrt(s) || 1; const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] / s;
  return out;
}
async function embedTexts(texts) {
  const [tok, model] = await loadText();
  const out = [];
  for (let i = 0; i < texts.length; i += 32) {
    const inputs = tok(texts.slice(i, i + 32), { padding: 'max_length', truncation: true });
    const { text_embeds } = await model(inputs);
    const d = text_embeds.dims[1], data = text_embeds.data;
    for (let j = 0; j < text_embeds.dims[0]; j++) out.push(norm(data.subarray(j * d, (j + 1) * d)));
  }
  return out;
}

// Label prompts, embedded once per browser and kept in Cache Storage
async function loadVocab() {
  if (!vocabP) vocabP = (async () => {
    const groups = { objects: parseVocab(OBJECTS), scenes: parseVocab(SCENES), kinds: parseVocab(KINDS) };
    const prompt = { objects: (l) => `a photo of a ${l}.`, scenes: (l) => `a photo of a ${l}.`, kinds: (l) => `a ${l}.` };
    const key = `https://shelf.local/smart-vocab-${MODEL.replace('/', '_')}-v${VOCAB_VERSION}-${Object.values(groups).map((g) => g.length).join('-')}.bin`;
    let cache = null; try { cache = await caches.open('shelf-smart'); } catch (e) {}
    const all = [].concat(...Object.entries(groups).map(([g, list]) => list.map((v) => prompt[g](v.label))));
    let flat = null;
    if (cache) { const r = await cache.match(key); if (r) { const b = new Float32Array(await r.arrayBuffer()); if (b.length % all.length === 0) flat = b; } }
    if (!flat) {
      const embs = await embedTexts(all);
      flat = new Float32Array(embs.length * embs[0].length); embs.forEach((e, i) => flat.set(e, i * e.length));
      if (cache) cache.put(key, new Response(flat.buffer.slice(0))).catch(() => {});
    }
    const dim = flat.length / all.length; let k = 0;
    for (const g of Object.keys(groups)) groups[g].forEach((v) => { v.emb = flat.subarray(k * dim, (k + 1) * dim); k++; });
    return groups;
  })().catch((e) => { vocabP = null; throw e; });
  return vocabP;
}

function softmaxScores(img, list) {
  const z = list.map((v) => { let s = 0; for (let i = 0; i < img.length; i++) s += img[i] * v.emb[i]; return s * LOGIT_SCALE; });
  const m = Math.max(...z); const e = z.map((x) => Math.exp(x - m)); const t = e.reduce((a, b) => a + b, 0);
  return list.map((v, i) => ({ v, p: e[i] / t })).sort((a, b) => b.p - a.p);
}

// Main colors, from a small copy of the picture
function colorName(r, g, b) {
  const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (l < 0.13) return 'black';
  if (l > 0.9 && s < 0.35) return 'white';
  if (s < 0.16) return l > 0.7 ? 'white' : l < 0.25 ? 'black' : 'gray';
  let h; const R = r / 255, G = g / 255, B = b / 255;
  if (d === 0) h = 0; else if (mx === R) h = 60 * (((G - B) / d) % 6); else if (mx === G) h = 60 * ((B - R) / d + 2); else h = 60 * ((R - G) / d + 4);
  if (h < 0) h += 360;
  if (h < 15 || h >= 345) return l < 0.3 && s < 0.6 ? 'brown' : l > 0.72 ? 'pink' : 'red';
  if (h < 45) return l < 0.42 ? 'brown' : 'orange';
  if (h < 68) return l < 0.35 ? 'brown' : 'yellow';
  if (h < 165) return 'green';
  if (h < 195) return 'teal';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return l > 0.65 ? 'pink' : 'purple';
}
const COLOR_EXTRA = { gray: 'grey', teal: 'turquoise cyan', purple: 'violet', pink: 'magenta', brown: 'tan' };
function colorsOf(data) {
  const n = {}; let t = 0;
  for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; const c = colorName(data[i], data[i + 1], data[i + 2]); n[c] = (n[c] || 0) + 1; t++; }
  return Object.entries(n).filter(([, c]) => c / t >= 0.12).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
}

async function decode(blob, max) {
  const bmp = await createImageBitmap(blob);
  const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
  const cv = new OffscreenCanvas(w, h); const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h);
  const small = new OffscreenCanvas(48, 48); const sx = small.getContext('2d', { willReadFrequently: true }); sx.drawImage(bmp, 0, 0, 48, 48);
  bmp.close();
  return { img: cx.getImageData(0, 0, w, h), tiny: sx.getImageData(0, 0, 48, 48) };
}

async function indexImage(blob) {
  const { img, tiny } = await decode(blob, 448);
  const [[proc, vision], vocab] = await Promise.all([loadVision(), loadVocab()]);
  const raw = new RawImage(img.data, img.width, img.height, 4).rgb();
  const inputs = await proc(raw);
  const { image_embeds } = await vision(inputs);
  const emb = norm(image_embeds.data);
  const objs = softmaxScores(emb, vocab.objects), scenes = softmaxScores(emb, vocab.scenes), kinds = softmaxScores(emb, vocab.kinds);
  const pick = (list, min, max) => list.filter((x) => x.p >= min && !x.v.skip).slice(0, max);
  // The best object counts from 15%; a second or third one needs 30%, so a dog photo doesn't also become a guinea pig
  const tags = [...pick(objs, 0.15, 1), ...pick(objs.slice(1), 0.3, 3), ...pick(scenes, 0.25, 2), ...kinds.slice(0, 1).filter((x) => x.p >= 0.5 && !x.v.skip)];
  const colors = colorsOf(tiny.data);
  const texty = tags.some((x) => TEXTY.includes(x.v.label)) || kinds.slice(0, 2).some((x) => !x.v.skip && TEXTY.includes(x.v.label) && x.p >= 0.35);
  return {
    labels: tags.map((x) => [x.v.label, x.v.extra].filter(Boolean).join(' ')).join('; '),
    top: tags.map((x) => `${x.v.label} ${(x.p * 100).toFixed(0)}%`),
    colors: colors.map((c) => [c, COLOR_EXTRA[c]].filter(Boolean).join(' ')).join('; '),
    embedding: Array.from(emb, (v) => Math.round(v * 1e5) / 1e5),
    texty,
  };
}

self.onmessage = async (e) => {
  const { id, type } = e.data;
  try {
    let res;
    if (type === 'image') res = await indexImage(e.data.blob);
    else if (type === 'text') res = Array.from((await embedTexts([`a photo of ${e.data.q}`]))[0]);
    else if (type === 'warm') { await loadText(); res = true; }
    else if (type === 'rest') { // indexing is done: free the picture model (the text model stays for searches)
      const v = visionP; visionP = null;
      if (v) { try { const [, model] = await v; await model.dispose(); } catch (err) { /* it never loaded */ } }
      res = true;
    }
    postMessage({ id, ok: true, res });
  } catch (err) {
    postMessage({ id, ok: false, err: String((err && err.message) || err) });
  }
};

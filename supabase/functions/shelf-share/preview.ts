// Link previews (Open Graph + Twitter cards) for Shelf public links: what iMessage, WhatsApp, Slack, Discord, email and
// other chat apps show when a link is pasted. Two parts:
//   describe(): the title, description and <meta> tags of one link, from public_link_preview (never storage paths)
//   renderPicture(): the preview picture, made from the server thumbnails (at most ~1280 px, never the original file):
//     a photo is the photo, a video its still frame with a play mark, a document its first page, an album or folder
//     the same collage as its cover in Shelf, and anything without a picture a drawn card for its kind.
// A revoked, expired or trashed link describes itself as unavailable, with no name, count or picture.
import { Image } from 'npm:imagescript@4.3.0'

export type Pic = { id: string; w?: number | null; h?: number | null; v?: number; video?: boolean; media?: boolean }
export type PreviewData = {
  error?: string
  link?: { id: string; owner: string; downloads: boolean; expires_at: string | null }
  item?: Record<string, any>
  pics?: Pic[]
}
export type Described = { title: string; description: string; card: 'summary' | 'summary_large_image'; picture: boolean; alt: string; key: string; w: number; h: number }

const KB = 1024, MB = KB * 1024, GB = MB * 1024
// Same size format as the app
export function fmtSize(b: number) {
  b = Number(b) || 0
  if (b < KB) return b + ' B'
  if (b < MB) return Math.round(b / KB) + ' KB'
  if (b < GB) return (b / MB).toFixed(b < 10 * MB ? 1 : 0) + ' MB'
  return (b / GB).toFixed(1) + ' GB'
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const fmtDate = (s: string) => { const d = new Date(s); return isNaN(+d) ? '' : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}` }
export const fmtDur = (t: number) => { t = Math.max(0, Math.round(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}` }
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

// Same kinds as the app and the public page
export function kindOf(name: string, type = '') {
  const ext = (String(name).split('.').pop() || '').toLowerCase()
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'avif', 'bmp', 'svg'].includes(ext)) return 'image'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (type.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg'].includes(ext)) return 'audio'
  if (type.startsWith('video/') || ['mp4', 'mov', 'webm', 'm4v'].includes(ext)) return 'video'
  if (['xls', 'xlsx', 'csv', 'numbers', 'ods'].includes(ext)) return 'sheet'
  if (['doc', 'docx', 'pages', 'odt', 'rtf'].includes(ext)) return 'doc'
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext)) return 'slides'
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip'
  if (type.startsWith('text/') || ['txt', 'md', 'json', 'js', 'css', 'html', 'py', 'xml', 'yml', 'yaml', 'log'].includes(ext)) return 'text'
  return 'file'
}
const KIND_LABEL: Record<string, string> = { image: 'Photo', video: 'Video', pdf: 'PDF', doc: 'Document', sheet: 'Spreadsheet', slides: 'Presentation', text: 'Text file', audio: 'Audio', zip: 'Archive', file: 'File' }
const SHARED = 'Shared with Shelf'

// Picture size: a photo/video keeps its shape (long side up to 1200 px); everything else is a 1200 × 630 card
function fitInside(w: number, h: number, max = 1200) { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))] }

export function describe(d: PreviewData): Described {
  const none = { card: 'summary' as const, picture: false, alt: '', key: '', w: 0, h: 0 }
  if (d.error || !d.item) return { title: 'Link unavailable', description: 'This Shelf link was turned off or has expired.', ...none }
  const it = d.item, pics = d.pics || []
  const key = (it.type || '') + ':' + pics.map((p) => `${p.id}.${p.v || 0}`).join(',')
  const big = { card: 'summary_large_image' as const, picture: true, key }
  if (it.type === 'album') {
    const n = Number(it.items) || 0, v = Number(it.videos) || 0, p = n - v
    const counts = !n ? ['No photos yet'] : [p ? plural(p, 'photo') : '', v ? plural(v, 'video') : ''].filter(Boolean)
    return { title: it.name || 'Album', description: [it.name || 'Album', ...counts, SHARED].join(' · '), alt: `Photos from the album ${it.name}`, w: 1200, h: 630, ...big }
  }
  if (it.type === 'folder') {
    const fo = Number(it.folders) || 0, fi = Number(it.files) || 0
    const counts = !fo && !fi ? ['Empty'] : [fo ? plural(fo, 'folder') : '', fi ? plural(fi, 'file') : '', fi ? fmtSize(it.size) : ''].filter(Boolean)
    return { title: it.name || 'Folder', description: ['Folder', ...counts, SHARED].join(' · '), alt: pics.length ? `Files in the folder ${it.name}` : `Folder ${it.name}`, w: 1200, h: 630, ...big }
  }
  const k = kindOf(it.name, it.mime || '')
  const pic = pics[0]
  const dur = k === 'video' && it.duration ? fmtDur(it.duration) : ''
  const parts = [KIND_LABEL[k] || 'File', dur, fmtSize(it.size), k === 'video' ? '' : fmtDate(it.modified), SHARED].filter(Boolean)
  const [w, h] = pic && (k === 'image' || k === 'video') && pic.w && pic.h ? fitInside(pic.w, pic.h) : [1200, 630]
  const alt = k === 'image' ? `Photo ${it.name}` : k === 'video' ? `Still from the video ${it.name}` : pic ? `First page of ${it.name}` : `${KIND_LABEL[k] || 'File'} ${it.name}`
  return { title: it.name || 'File', description: parts.join(' · '), alt, w, h, ...big }
}

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
// The <meta> tags for one link. pageUrl: the link itself; pictureUrl: where its preview picture is served.
export function headTags(x: Described, pageUrl: string, pictureUrl: string) {
  const m = (p: string, c: string) => `<meta property="${p}" content="${esc(c)}">`
  const n = (p: string, c: string) => `<meta name="${p}" content="${esc(c)}">`
  const t = [
    `<title>${esc(x.title)} · Shelf</title>`,
    n('description', x.description),
    m('og:site_name', 'Shelf'), m('og:type', 'website'), m('og:url', pageUrl),
    m('og:title', x.title), m('og:description', x.description),
    n('twitter:card', x.card), n('twitter:title', x.title), n('twitter:description', x.description),
  ]
  if (x.picture) t.push(
    m('og:image', pictureUrl), m('og:image:secure_url', pictureUrl), m('og:image:type', 'image/jpeg'),
    m('og:image:width', String(x.w)), m('og:image:height', String(x.h)), m('og:image:alt', x.alt),
    n('twitter:image', pictureUrl), n('twitter:image:alt', x.alt))
  return t.join('\n')
}

// ---------- The picture ----------
const BG = 0x121212ff
const GLYPH_COLOR: Record<string, string> = { pdf: '#E5484D', doc: '#4C8DFF', sheet: '#30A46C', slides: '#F76B15', text: '#ABABAB', audio: '#8E4EC6', zip: '#ABABAB', video: '#4C8DFF', image: '#4C8DFF', file: '#ABABAB', folder: '#4C8DFF', album: '#4C8DFF' }

// A drawn card for something without a picture: the kind's shape (folder, album, page), in Shelf's dark colors
function glyphSvg(kind: string) {
  const c = GLYPH_COLOR[kind] || '#ABABAB'
  let body: string
  if (kind === 'folder') body = `<path d="M470 205h88l26 30h146a24 24 0 0 1 24 24v152a24 24 0 0 1-24 24H470a24 24 0 0 1-24-24V229a24 24 0 0 1 24-24z" fill="${c}"/><path d="M446 268h308v143a24 24 0 0 1-24 24H470a24 24 0 0 1-24-24z" fill="#fff" fill-opacity=".14"/>`
  else if (kind === 'album') body = `<rect x="482" y="188" width="236" height="236" rx="28" fill="#2A2A2A" transform="rotate(-8 600 306)"/><rect x="482" y="198" width="236" height="236" rx="28" fill="${c}"/><circle cx="548" cy="262" r="22" fill="#fff" fill-opacity=".85"/><path d="M500 400l70-80 50 52 34-34 50 62z" fill="#fff" fill-opacity=".85"/>`
  else body = `<path d="M520 170h118l82 82v206a22 22 0 0 1-22 22H520a22 22 0 0 1-22-22V192a22 22 0 0 1 22-22z" fill="#2A2A2A" stroke="${c}" stroke-width="6"/><path d="M638 170v60a22 22 0 0 0 22 22h60" fill="none" stroke="${c}" stroke-width="6"/><rect x="540" y="300" width="140" height="12" rx="6" fill="${c}"/><rect x="540" y="336" width="140" height="12" rx="6" fill="${c}" fill-opacity=".6"/><rect x="540" y="372" width="96" height="12" rx="6" fill="${c}" fill-opacity=".6"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#121212"/>${body}</svg>`
}
const PLAY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="58" fill="#000" fill-opacity=".45"/><circle cx="60" cy="60" r="57" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="3"/><path d="M48 36l38 24-38 24z" fill="#fff"/></svg>`

const jpeg = (im: Image) => im.encodeJPEG({ quality: 82, progressive: true })

// Collage cells inside 1200 × 630, laid out like the album cover in Shelf: 1, 2 side by side, a big one with two
// beside it, or 2 × 2
function cells(n: number): [number, number, number, number][] {
  const W = 1200, H = 630, g = 4, hw = (W - g) / 2, hh = (H - g) / 2
  if (n <= 1) return [[0, 0, W, H]]
  if (n === 2) return [[0, 0, hw, H], [hw + g, 0, hw, H]]
  if (n === 3) { const bw = Math.round((W - g) * 2 / 3); return [[0, 0, bw, H], [bw + g, 0, W - bw - g, hh], [bw + g, hh + g, W - bw - g, hh]] }
  return [[0, 0, hw, hh], [hw + g, 0, hw, hh], [0, hh + g, hw, hh], [hw + g, hh + g, hw, hh]]
}

export async function renderPicture(d: PreviewData, getThumb: (id: string) => Promise<Uint8Array | null>): Promise<Uint8Array> {
  const it = d.item || {}
  let pics = (d.pics || []).slice(0, 4)
  // A folder's collage is made of its photos and videos; a folder of documents shows its first document's page
  const pageCard = it.type === 'file' || (it.type === 'folder' && pics.length > 0 && !pics.some((p) => p.media))
  if (it.type === 'folder') pics = pageCard ? pics.slice(0, 1) : pics.filter((p) => p.media)
  const kind = it.type === 'album' || it.type === 'folder' ? it.type : kindOf(it.name || '', it.mime || '')
  const decoded: Image[] = []
  for (const p of pics) {
    try { const b = await getThumb(p.id); if (b) decoded.push(await Image.decode(b)) } catch { /* that one is skipped */ }
  }
  if (!decoded.length) return jpeg(await Image.renderSVG(glyphSvg(kind)))

  if (it.type === 'file' && (kind === 'image' || kind === 'video')) {
    const im = decoded[0], [w, h] = fitInside(im.width, im.height)
    if (w !== im.width || h !== im.height) im.resize({ width: w, height: h })
    if (kind === 'video') {
      const s = Math.max(48, Math.round(Math.min(w, h) * 0.2))
      const play = await Image.renderSVG(PLAY_SVG, { width: s })
      im.composite(play, { x: Math.round((w - s) / 2), y: Math.round((h - s) / 2) })
    }
    return jpeg(im)
  }
  const out = new Image(1200, 630).fill(BG)
  if (pageCard) { // a document: its first page on a dark card
    const pg = decoded[0], ph = 570, pw = Math.min(1100, Math.round(pg.width * ph / pg.height))
    pg.resize({ width: pw, height: ph, fit: 'cover' })
    out.composite(new Image(pw + 2, ph + 2).fill(0x2e2e2eff), { x: Math.round((1200 - pw) / 2) - 1, y: 29 })
    out.composite(pg, { x: Math.round((1200 - pw) / 2), y: 30 })
    return jpeg(out)
  }
  const cs = cells(decoded.length)
  cs.forEach(([x, y, w, h], i) => {
    const im = decoded[i].resize({ width: Math.round(w), height: Math.round(h), fit: 'cover' })
    out.composite(im, { x: Math.round(x), y: Math.round(y) })
  })
  return jpeg(out)
}

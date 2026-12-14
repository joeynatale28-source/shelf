// Shelf public links. Anyone with a link can call this function; nothing else about Shelf is public.
//   POST /share                 {code, folder?}                 -> what a view link shares
//   GET  /share/file?c=&f=&dl=1                                 -> one file's bytes (Range supported)
//   GET  /share/thumb?c=&f=                                     -> the file's small picture (thumbs bucket: <owner>/<file id>.webp, filled by the owner's Shelf)
// Every request looks the link up again (exists, not expired, item not in Trash), so revoking or expiring a link, or
// changing its limits, applies to the very next request. The page never gets a storage URL for reading: bytes are
// streamed through here. With downloads blocked, download requests (dl=1) are refused.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BUCKET = 'files'
const CHUNK = 8 * 1024 * 1024
const SVC = { apikey: SERVICE, authorization: `Bearer ${SERVICE}` }

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, range, authorization, apikey, x-client-info',
  'access-control-expose-headers': 'content-range, content-length, content-disposition, accept-ranges',
  'access-control-max-age': '86400',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
})
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...SVC, 'content-type': 'application/json' }, body: JSON.stringify(args) })
  if (!r.ok) throw Error(`${fn} ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return await r.json()
}
const objPath = (p: string) => String(p).split('/').map(encodeURIComponent).join('/')
const CODE_RE = /^[A-Za-z0-9_-]{10,64}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const asciiName = (n: string) => n.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
const statusOf = (e: string) => e === 'gone' || e === 'not_found' ? 404 : e === 'not_allowed' ? 403 : e === 'rate' ? 429 : e === 'full' ? 507 : 400
async function body(req: Request) { const raw = await req.text(); if (raw.length > 4000) throw Error('too large'); return JSON.parse(raw) }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const url = new URL(req.url)
  const route = url.pathname.replace(/^.*\/share/, '') || '/'
  try {
    if (req.method === 'GET' && /^\/file\/?$/.test(route)) {
      const code = url.searchParams.get('c') || '', fid = url.searchParams.get('f') || '', dl = url.searchParams.get('dl') === '1'
      if (!CODE_RE.test(code) || !UUID_RE.test(fid)) return json({ error: 'not_found' }, 404)
      const f = await rpc('public_link_file', { p_token: code, p_file: fid })
      if (f.error) return json({ error: f.error }, 404)
      if (dl && !f.downloads) return json({ error: 'downloads_off' }, 403)
      // Players ask for "bytes=N-" (everything from N on). Streaming a whole long video through one function call can
      // run into the function's time limit and cut playback off, so open-ended ranges are answered in 8 MB pieces;
      // every browser then simply asks for the next piece (that's how 206 Partial Content works).
      let range = req.headers.get('range')
      const open = range && /^bytes=(\d+)-$/.exec(range.trim())
      if (open && !dl) range = `bytes=${open[1]}-${Number(open[1]) + CHUNK - 1}`
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${objPath(f.path)}`, { headers: { ...SVC, ...(range ? { range } : {}) } })
      if (!up.ok && up.status !== 206) return json({ error: 'not_found' }, up.status === 416 ? 416 : 404)
      const h = new Headers(CORS)
      // An iPhone .MOV is the same container as MP4; labelled as MP4 for playing, so browsers that refuse the
      // "video/quicktime" label (Firefox) still try it. Downloads keep the file's own type.
      const type = f.mime || up.headers.get('content-type') || 'application/octet-stream'
      h.set('content-type', !dl && type === 'video/quicktime' ? 'video/mp4' : type)
      for (const k of ['content-length', 'content-range', 'accept-ranges', 'etag']) { const v = up.headers.get(k); if (v) h.set(k, v) }
      if (!h.has('accept-ranges')) h.set('accept-ranges', 'bytes')
      h.set('content-disposition', `${dl ? 'attachment' : 'inline'}; filename="${asciiName(f.name)}"; filename*=UTF-8''${encodeURIComponent(f.name)}`)
      h.set('cache-control', 'private, no-store')
      h.set('x-content-type-options', 'nosniff')
      // A shared HTML or SVG file must never run as a page on this domain.
      h.set('content-security-policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox")
      h.set('referrer-policy', 'no-referrer')
      return new Response(up.body, { status: up.status, headers: h })
    }
    if (req.method === 'GET' && /^\/thumb\/?$/.test(route)) {
      const code = url.searchParams.get('c') || '', fid = url.searchParams.get('f') || ''
      if (!CODE_RE.test(code) || !UUID_RE.test(fid)) return json({ error: 'not_found' }, 404)
      const f = await rpc('public_link_file', { p_token: code, p_file: fid })
      if (f.error) return json({ error: f.error }, 404)
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/thumbs/${objPath(String(f.path).split('/')[0] + '/' + fid + '.webp')}`, { headers: SVC })
      if (!up.ok) return json({ error: 'no_thumb' }, 404)
      const h = new Headers(CORS)
      h.set('content-type', up.headers.get('content-type') || 'image/webp')
      const len = up.headers.get('content-length'); if (len) h.set('content-length', len)
      // Small and short-lived: a turned-off link stops showing pictures within a couple of minutes at most
      h.set('cache-control', 'private, max-age=120')
      h.set('x-content-type-options', 'nosniff')
      h.set('content-security-policy', "default-src 'none'; img-src 'self' data:; sandbox")
      h.set('referrer-policy', 'no-referrer')
      return new Response(up.body, { status: 200, headers: h })
    }
    if (req.method !== 'POST') return json({ error: 'not_found' }, 404)
    let b: any
    try { b = await body(req) } catch { return json({ error: 'bad_request' }, 400) }
    const code = String(b.code || b.token || '')
    if (!CODE_RE.test(code)) return json({ error: 'gone' }, 404)

    if (route === '/' || route === '') {
      const folder = b.folder && UUID_RE.test(String(b.folder)) ? String(b.folder) : null
      const out = await rpc('public_link_open', { p_token: code, p_folder: folder })
      return out.error ? json({ error: out.error }, statusOf(out.error)) : json(out)
    }
    return json({ error: 'not_found' }, 404)
  } catch (e) {
    console.error('share', e instanceof Error ? e.message : e)
    return json({ error: 'server' }, 500)
  }
})

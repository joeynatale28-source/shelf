// Shelf public links. Anyone with a link can call this function; nothing else about Shelf is public.
//   POST /share                 {code, folder?}                 -> what a view link shares, or an add-photos link's album
//   GET  /share/file?c=&f=&dl=1                                 -> one file's bytes (Range supported)
//   POST /share/upload/begin    {code, name, size, type}        -> add-photos link: a pending photo + a one-time upload URL
//   POST /share/upload/finish   {code, file, width?, height?}   -> the photo goes into the album
//   POST /share/upload/abort    {code, file}                    -> a failed/canceled upload is removed
// Every request looks the link up again (exists, not expired, item not in Trash), so revoking or expiring a link, or
// changing its limits, applies to the very next request. The page never gets a storage URL for reading: bytes are
// streamed through here. With downloads blocked, download requests (dl=1) are refused. View links can't upload;
// add-photos links can't read anything but the album cover.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BUCKET = 'files'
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
      const range = req.headers.get('range')
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${objPath(f.path)}`, { headers: { ...SVC, ...(range ? { range } : {}) } })
      if (!up.ok && up.status !== 206) return json({ error: 'not_found' }, up.status === 416 ? 416 : 404)
      const h = new Headers(CORS)
      h.set('content-type', f.mime || up.headers.get('content-type') || 'application/octet-stream')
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
    if (route === '/upload/begin') {
      const out = await rpc('public_link_upload_begin', { p_token: code, p_name: String(b.name || '').slice(0, 255), p_size: Number(b.size) || 0, p_mime: String(b.type || '').slice(0, 100) })
      if (out.error) return json({ error: out.error }, statusOf(out.error))
      // A one-time URL to put exactly this object (it can't overwrite anything, and expires on its own).
      const s = await fetch(`${SB_URL}/storage/v1/object/upload/sign/${BUCKET}/${objPath(out.path)}`, { method: 'POST', headers: { ...SVC, 'content-type': 'application/json' }, body: '{}' })
      const sj = await s.json().catch(() => ({}))
      if (!s.ok || !sj.url) {
        await rpc('public_link_upload_abort', { p_token: code, p_file: out.file }).catch(() => {})
        throw Error('sign upload ' + s.status + ' ' + JSON.stringify(sj).slice(0, 200))
      }
      return json({ file: out.file, upload: `${SB_URL}/storage/v1${sj.url}` })
    }
    if (route === '/upload/finish') {
      if (!UUID_RE.test(String(b.file))) return json({ error: 'not_found' }, 404)
      const w = Number.isInteger(b.width) ? b.width : null, hh = Number.isInteger(b.height) ? b.height : null
      const out = await rpc('public_link_upload_finish', { p_token: code, p_file: b.file, p_width: w, p_height: hh })
      return out.error ? json({ error: out.error }, statusOf(out.error)) : json({ ok: true })
    }
    if (route === '/upload/abort') {
      if (!UUID_RE.test(String(b.file))) return json({ error: 'not_found' }, 404)
      const out = await rpc('public_link_upload_abort', { p_token: code, p_file: b.file })
      if (out.path) await fetch(`${SB_URL}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { ...SVC, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: [out.path] }) }).catch(() => {})
      return json({ ok: true })
    }
    return json({ error: 'not_found' }, 404)
  } catch (e) {
    console.error('share', e instanceof Error ? e.message : e)
    return json({ error: 'server' }, 500)
  }
})

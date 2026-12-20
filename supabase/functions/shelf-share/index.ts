// Shelf public links. Anyone with a link can call this function; nothing else about Shelf is public.
//   POST /shelf-share           {code, folder?}                 -> what a view link shares
//   GET  /shelf-share/file?c=&f=&dl=1                                 -> one file's bytes (Range supported)
//   GET  /shelf-share/thumb?c=&f=                                     -> the file's small picture (shelf-thumbs bucket: <owner>/<file id>.webp, filled by the owner's Shelf)
//   GET  /shelf-share/meta?c=&b=<site>                                -> link preview: title, description and the <meta> tags for chat apps
//   GET  /shelf-share/og?c=                                           -> link preview picture (JPEG, made from thumbnails only; see preview.ts)
// Every request looks the link up again (exists, not expired, item not in Trash), so revoking or expiring a link, or
// changing its limits, applies to the very next request. The page never gets a storage URL for reading: bytes are
// streamed through here. With downloads blocked, download requests (dl=1) are refused.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { describe, headTags, renderPicture } from './preview.ts'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BUCKET = 'shelf-files'
const SVC = { apikey: SERVICE, authorization: `Bearer ${SERVICE}` }

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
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
async function shortHash(s: string) { const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); return [...b.slice(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('') }
async function body(req: Request) { const raw = await req.text(); if (raw.length > 4000) throw Error('too large'); return JSON.parse(raw) }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const url = new URL(req.url)
  const route = url.pathname.replace(/^.*\/shelf-share/, '') || '/'
  try {
    if (req.method === 'GET' && /^\/file\/?$/.test(route)) {
      const code = url.searchParams.get('c') || '', fid = url.searchParams.get('f') || '', dl = url.searchParams.get('dl') === '1'
      if (!CODE_RE.test(code) || !UUID_RE.test(fid)) return json({ error: 'not_found' }, 404)
      const f = await rpc('shelf_public_link_file', { p_token: code, p_file: fid })
      if (f.error) return json({ error: f.error }, 404)
      if (dl && !f.downloads) return json({ error: 'downloads_off' }, 403)
      const range = req.headers.get('range')
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${objPath(f.path)}`, { headers: { ...SVC, ...(range ? { range } : {}) } })
      if (!up.ok && up.status !== 206) return json({ error: 'not_found' }, up.status === 416 ? 416 : 404)
      const h = new Headers(CORS)
      h.set('content-type', f.mime || up.headers.get('content-type') || 'application/octet-stream')
      for (const k of ['content-length', 'content-range', 'accept-ranges', 'etag']) { const v = up.headers.get(k); if (v) h.set(k, v) }
      if (!h.has('accept-ranges')) h.set('accept-ranges', 'bytes')
      // "/" is an ordinary character in a Shelf name, but a separator to the computer that saves it: "_" there (same as the app)
      const saveAs = String(f.name).replace(/[\/\\]/g, '_') || 'download'
      h.set('content-disposition', `${dl ? 'attachment' : 'inline'}; filename="${asciiName(saveAs)}"; filename*=UTF-8''${encodeURIComponent(saveAs)}`)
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
      const f = await rpc('shelf_public_link_file', { p_token: code, p_file: fid })
      if (f.error) return json({ error: f.error }, 404)
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/shelf-thumbs/${objPath(String(f.path).split('/')[0] + '/' + fid + '.webp')}`, { headers: SVC })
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
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/meta\/?$/.test(route)) {
      const code = url.searchParams.get('c') || ''
      const d = CODE_RE.test(code) ? await rpc('shelf_public_link_preview', { p_token: code }) : { error: 'gone' }
      const x = describe(d)
      // The address links are shown at (the site serving /s/<code>); this function's own address otherwise
      let site = url.searchParams.get('b') || ''
      try { const u = new URL(site); site = (u.protocol === 'https:' || u.hostname === 'localhost') && !u.username && !u.password ? u.origin + u.pathname.replace(/\/+$/, '') : '' } catch { site = '' }
      const page = site ? `${site}/s/${encodeURIComponent(code)}` : ''
      const v = x.key ? await shortHash(x.key) : ''
      const picture = site ? `${site}/s/${encodeURIComponent(code)}/preview.jpg?v=${v}` : `${SB_URL}/functions/v1/shelf-share/og?c=${encodeURIComponent(code)}&v=${v}`
      return json({ ok: !d.error, title: x.title, description: x.description, picture: x.picture ? picture : null, head: headTags(x, page, picture) })
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/og\/?$/.test(route)) {
      const code = url.searchParams.get('c') || ''
      if (!CODE_RE.test(code)) return json({ error: 'gone' }, 404)
      const d = await rpc('shelf_public_link_preview', { p_token: code })
      if (d.error) return json({ error: d.error }, 404)
      const owner = String(d.link.owner)
      const pic = await renderPicture(d, async (id) => {
        if (!UUID_RE.test(id)) return null
        const r = await fetch(`${SB_URL}/storage/v1/object/authenticated/shelf-thumbs/${objPath(owner + '/' + id + '.webp')}`, { headers: SVC })
        return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
      })
      return new Response(req.method === 'HEAD' ? null : pic, { status: 200, headers: { ...CORS,
        'content-type': 'image/jpeg', 'content-length': String(pic.byteLength),
        // Short: a turned-off link stops showing its picture within minutes (chat apps keep their own copy of a sent preview)
        'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } })
    }
    if (req.method !== 'POST') return json({ error: 'not_found' }, 404)
    let b: any
    try { b = await body(req) } catch { return json({ error: 'bad_request' }, 400) }
    const code = String(b.code || b.token || '')
    if (!CODE_RE.test(code)) return json({ error: 'gone' }, 404)

    if (route === '/' || route === '') {
      const folder = b.folder && UUID_RE.test(String(b.folder)) ? String(b.folder) : null
      const out = await rpc('shelf_public_link_open', { p_token: code, p_folder: folder })
      return out.error ? json({ error: out.error }, statusOf(out.error)) : json(out)
    }
    return json({ error: 'not_found' }, 404)
  } catch (e) {
    console.error('share', e instanceof Error ? e.message : e)
    return json({ error: 'server' }, 500)
  }
})

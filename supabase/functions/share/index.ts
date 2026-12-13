// Shelf public share links. Anyone with a link can call this function; nothing else about Shelf is public.
//   POST /share            {token, password?, ticket?, folder?}  -> what the link shares (or {error})
//   GET  /share/file?t=&k=&f=&dl=0|1                              -> one file's bytes (Range supported)
// Every request re-checks the link in the database (exists, not expired, password stamp unchanged), so revoking,
// expiring or resetting the password works on the very next request. The page never gets a storage URL: bytes are
// streamed through here. Downloads (dl=1, sent as an attachment) are refused unless the owner allowed them.
// After the password is accepted the page gets a short ticket (HMAC, 2 hours) bound to this link's token and its
// current password stamp, so the password isn't sent again with every picture.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const SB_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const TICKET_TTL = 2 * 60 * 60
const BUCKET = 'files'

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
const enc = new TextEncoder()
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
let keyP: Promise<CryptoKey> | null = null
function hmacKey() {
  if (!keyP) keyP = crypto.subtle.digest('SHA-256', enc.encode('shelf-public-link-ticket:' + (Deno.env.get('SHARE_TICKET_SECRET') || SERVICE)))
    .then((raw) => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']))
  return keyP
}
async function tokenTag(token: string) { return b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)))).slice(0, 22) }
async function sign(payload: string) { return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(), enc.encode(payload)))) }
async function makeTicket(token: string, stamp: string) {
  const p = b64u(enc.encode(JSON.stringify({ t: await tokenTag(token), s: stamp, e: Math.floor(Date.now() / 1000) + TICKET_TTL })))
  return p + '.' + await sign(p)
}
// Returns the password stamp the ticket vouches for, or null.
async function readTicket(ticket: unknown, token: string): Promise<string | null> {
  if (typeof ticket !== 'string' || ticket.length > 600) return null
  const [p, sig] = ticket.split('.')
  if (!p || !sig) return null
  const want = await sign(p)
  if (want.length !== sig.length) return null
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i)
  if (diff) return null
  try {
    const o = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))
    if (typeof o.s !== 'string' || typeof o.e !== 'number' || o.e < Date.now() / 1000) return null
    if (o.t !== await tokenTag(token)) return null
    return o.s
  } catch { return null }
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw Error(`${fn} ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return await r.json()
}
const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const asciiName = (n: string) => n.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const url = new URL(req.url)
  try {
    if (req.method === 'POST') {
      let body: any
      try { const raw = await req.text(); if (raw.length > 4000) throw Error(); body = JSON.parse(raw) } catch { return json({ error: 'bad_request' }, 400) }
      const token = String(body.token || '')
      if (!TOKEN_RE.test(token)) return json({ error: 'gone' }, 404)
      const folder = body.folder && UUID_RE.test(String(body.folder)) ? String(body.folder) : null
      const password = typeof body.password === 'string' ? body.password.trim().slice(0, 200) : null
      const stamp = await readTicket(body.ticket, token)
      const out = await rpc('public_link_open', { p_token: token, p_password: password || null, p_stamp: stamp, p_folder: folder })
      if (out.error) return json({ error: out.error }, out.error === 'gone' || out.error === 'not_found' ? 404 : 401)
      const ticket = await makeTicket(token, out.link.stamp)
      delete out.link.stamp
      delete out.link.id
      return json({ ...out, ticket })
    }

    if (req.method === 'GET' && /\/file\/?$/.test(url.pathname)) {
      const token = url.searchParams.get('t') || '', fid = url.searchParams.get('f') || '', dl = url.searchParams.get('dl') === '1'
      if (!TOKEN_RE.test(token) || !UUID_RE.test(fid)) return json({ error: 'not_found' }, 404)
      const stamp = await readTicket(url.searchParams.get('k'), token)
      if (!stamp) return json({ error: 'locked' }, 401)
      const f = await rpc('public_link_file', { p_token: token, p_stamp: stamp, p_file: fid })
      if (f.error) return json({ error: f.error }, f.error === 'locked' ? 401 : 404)
      if (dl && !f.downloads) return json({ error: 'downloads_off' }, 403)
      const range = req.headers.get('range')
      const path = String(f.path).split('/').map(encodeURIComponent).join('/')
      const up = await fetch(`${SB_URL}/storage/v1/object/authenticated/${BUCKET}/${path}`, {
        headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, ...(range ? { range } : {}) },
      })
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
    return json({ error: 'not_found' }, 404)
  } catch (e) {
    console.error('share', e instanceof Error ? e.message : e)
    return json({ error: 'server' }, 500)
  }
})

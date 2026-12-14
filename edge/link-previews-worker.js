// Shelf link previews: a Cloudflare Worker that puts Shelf at an address where share links unfurl in chat apps.
//
// Why it exists: iMessage, WhatsApp, Slack, Discord, email and other apps read a pasted link's page WITHOUT running its
// scripts, looking for Open Graph / Twitter <meta> tags. GitHub Pages serves one static page for every /s/<code> (and
// answers 404), and Supabase Edge Functions may not serve web pages without a paid custom domain. This Worker:
//   /s/<code>              -> the normal public share page, with that link's title, description and picture tags
//                             (asked of the `share` Edge Function each time, so a turned-off link shows as unavailable
//                             at once and never shows its name)
//   /s/<code>/preview.jpg  -> the link's preview picture (made by the `share` function from thumbnails, never the original)
//   anything else          -> the same file from Shelf's GitHub Pages site, so the whole app works at this address too
//
// Set up (free plan is plenty): Cloudflare dashboard -> Workers & Pages -> Create -> Worker -> name it (e.g. "shelf")
// -> Deploy -> Edit code -> paste this whole file -> Deploy. Later, a custom domain is added to this same Worker
// (Settings -> Domains & Routes) and nothing here changes. Share links only store the code, so every link keeps working
// at every address that runs this Worker.

const SITE = 'https://joeynatale28-source.github.io/shelf' // Shelf on GitHub Pages (no trailing slash)
const FN = 'https://kludemjewcxntajkyvly.supabase.co/functions/v1/share' // the `share` Edge Function
const PAGE = /^\/s\/([A-Za-z0-9_-]{10,64})\/?$/
const PIC = /^\/s\/([A-Za-z0-9_-]{10,64})\/preview\.jpg$/

export default {
  async fetch(req) {
    const url = new URL(req.url)
    const get = req.method === 'GET' || req.method === 'HEAD'
    let m
    if (get && (m = url.pathname.match(PIC))) return picture(req, m[1], url.searchParams.get('v') || '')
    if (get && (m = url.pathname.match(PAGE))) return sharePage(req, url, m[1])
    return fromSite(req, url)
  },
}

// The public page with this link's preview tags. <base href="/"> keeps its styles and scripts loading from the root.
async function sharePage(req, url, code) {
  const [page, meta] = await Promise.all([
    fetch(SITE + '/share.html', { cf: { cacheTtl: 60, cacheEverything: true } }),
    fetch(`${FN}/meta?c=${code}&b=${encodeURIComponent(url.origin)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ])
  if (!page.ok) return new Response('Shelf is not reachable right now. Try again in a minute.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  let html = await page.text()
  const head = '<base href="/">\n' + ((meta && meta.head) || '')
  if (meta && meta.head) html = html.replace(/<title>[^<]*<\/title>\s*/i, '') // the link's own title is in its tags
  html = html.replace(/<meta charset="utf-8">/i, (c) => c + '\n' + head)
  return new Response(req.method === 'HEAD' ? null : html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store', // turning a link off applies to the very next visit or unfurl
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    },
  })
}

async function picture(req, code, v) {
  const r = await fetch(`${FN}/og?c=${code}&v=${encodeURIComponent(v)}`, { method: req.method, cf: { cacheTtl: 300, cacheEverything: true } })
  const h = new Headers()
  for (const k of ['content-type', 'content-length', 'cache-control']) { const x = r.headers.get(k); if (x) h.set(k, x) }
  h.set('x-content-type-options', 'nosniff')
  return new Response(r.ok && req.method !== 'HEAD' ? r.body : null, { status: r.ok ? 200 : 404, headers: h })
}

// Everything else is Shelf's own site, unchanged. Redirects that point at the Pages address point back here.
async function fromSite(req, url) {
  const r = await fetch(SITE + url.pathname + url.search, { method: req.method, headers: req.headers, body: req.body, redirect: 'manual' })
  const h = new Headers(r.headers)
  const loc = h.get('location')
  if (loc) { const to = new URL(loc, SITE + url.pathname); if ((to.origin + to.pathname).startsWith(SITE)) h.set('location', url.origin + to.pathname.slice(new URL(SITE).pathname.length) + to.search + to.hash) }
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h })
}

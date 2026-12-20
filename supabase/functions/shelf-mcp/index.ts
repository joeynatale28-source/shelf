// Shelf MCP server (OAuth). Same pipeline as Daylight's MCP: Supabase's OAuth protected-resource middleware and a
// user-scoped Supabase client. No service key: every read runs as the user, through mcp_drive_tool() and storage
// policies that re-check the grant, so revoking in Shelf cuts access on the next call. Write and delete tools go
// through the same RPC, which refuses anything the grant doesn't allow and logs every call.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { pipeline } from 'npm:@supabase/middleware@1'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1'
import { dispatchMcp } from './protocol.js'

const fail = (error = 'insufficient_scope', status = 403) => new Response(JSON.stringify({ error }), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'www-authenticate': 'Bearer error="' + error + '"' },
})
function claimsOf(token: string) {
  try { const p = token.split('.')[1]; return JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))) } catch { return {} }
}
const TEXT_RE = /^(text\/|application\/(json|xml|javascript|x-yaml|yaml|csv|x-sh|sql|toml|x-ndjson))/i
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|yaml|yml|toml|ini|log|html?|css|js|mjs|ts|tsx|jsx|py|rb|go|rs|java|c|h|cpp|sh|sql|tex|srt|vtt)$/i
const MAX_TEXT = 1_000_000, MAX_IMAGE = 4_000_000

const MAX_UPLOAD = 104_857_600, MAX_INLINE = 4_500_000
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', pdf: 'application/pdf', zip: 'application/zip', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', html: 'text/html', htm: 'text/html', xml: 'application/xml', yaml: 'application/x-yaml', yml: 'application/x-yaml', css: 'text/css', js: 'text/javascript' }
const mimeFor = (name: string, fallback = 'application/octet-stream') => MIME[(name.split('.').pop() || '').toLowerCase()] || fallback
const mimeArg = (m: unknown, name: string, fallback?: string) => typeof m === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(m) ? m.toLowerCase() : mimeFor(name, fallback)
function unb64(s: string) {
  const clean = s.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(clean)) throw Error('content_base64 is not valid base64')
  const bin = atob(clean.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function b64(bytes: Uint8Array) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }

Deno.serve(pipeline([withOAuthProtectedResource(), withSupabase({ auth: 'user' })], async (req: Request, { supabase }: any) => {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  // getUser validates the token with Supabase Auth. Never trust a JWT payload on its own.
  const { data: identity, error: authError } = await supabase.auth.getUser(token)
  if (authError || !identity?.user) return fail('invalid_token', 401)
  const claims = claimsOf(token)
  const clientId = typeof claims.client_id === 'string' ? claims.client_id : ''
  if (!clientId || claims.sub !== identity.user.id) return fail('invalid_token', 401)
  const { data: grant, error: grantError } = await supabase.from('shelf_mcp_grants').select('can_read,can_write,can_delete')
    .eq('user_id', identity.user.id).eq('client_id', clientId).is('revoked_at', null).maybeSingle()
  if (grantError || !grant || !grant.can_read) return fail()
  if (req.method === 'GET') return new Response('MCP event streams are request scoped.', { status: 405, headers: { allow: 'POST, OPTIONS', 'cache-control': 'no-store' } })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS' } })
  if (!(req.headers.get('content-type') || '').includes('application/json')) return new Response('JSON required', { status: 415 })
  let body: any
  try { const raw = await req.text(); if (raw.length > 6_500_000) throw Error('too large'); body = JSON.parse(raw) }
  catch { return new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), { status: 400, headers: { 'content-type': 'application/json' } }) }

  const rpc = async (tool: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc('shelf_mcp_drive_tool', { p_tool: tool, p_args: args || {} })
    if (error) throw Error(error.message)
    if (data && data.refused) throw Error(String(data.message || 'Shelf refused this request').replace('begin_upload', 'create_file'))
    return data
  }
  const result = await dispatchMcp(body, grant, async (tool: string, args: Record<string, unknown>) => {
    if (tool === 'create_file') {
      // Three steps, each checked by the database: a pending row (Write grant, quota), the object upload (storage
      // policy: Write grant + that pending row), then finish (size taken from the stored object).
      const text = String(args.content ?? '')
      const bytes = new TextEncoder().encode(text)
      if (bytes.length > MAX_TEXT) throw Error('Files created by an assistant can be up to 1 MB')
      const name = String(args.name || '')
      const mime = mimeArg(args.mime, name, 'text/plain')
      const pending = await rpc('begin_upload', { name, folder_id: args.folder_id ?? null, size: bytes.length, mime })
      const { error: upError } = await supabase.storage.from('shelf-files').upload(pending.storage_path, new Blob([bytes], { type: mime }), { contentType: mime, upsert: false })
      if (upError) throw Error('Could not store the file: ' + upError.message)
      const done = await rpc('finish_upload', { id: pending.id })
      return { content: [{ type: 'text', text: JSON.stringify(done) }] }
    }
    if (tool === 'upload_file') {
      const name = String(args.name || '')
      const bytes = unb64(String(args.content_base64 || ''))
      if (bytes.length > MAX_INLINE) throw Error('That file is too big to send inline. Use create_upload_link for files over about 4 MB (up to 100 MB).')
      const mime = mimeArg(args.mime, name)
      const pending = await rpc('begin_upload', { name, folder_id: args.folder_id ?? null, size: bytes.length, mime })
      const { error: upError } = await supabase.storage.from('shelf-files').upload(pending.storage_path, new Blob([bytes], { type: mime }), { contentType: mime, upsert: false })
      if (upError) throw Error('Could not store the file: ' + upError.message)
      const done = await rpc('finish_upload', { id: pending.id })
      return { content: [{ type: 'text', text: JSON.stringify(done) }] }
    }
    if (tool === 'create_upload_link') {
      const name = String(args.name || '')
      const size = Number(args.size)
      if (!Number.isFinite(size) || size < 0 || size > MAX_UPLOAD) throw Error('Files uploaded by an assistant can be up to 100 MB')
      const mime = mimeArg(args.mime, name)
      const pending = await rpc('begin_upload', { name, folder_id: args.folder_id ?? null, size: Math.round(size), mime })
      const { data: signed, error: signError } = await supabase.storage.from('shelf-files').createSignedUploadUrl(pending.storage_path)
      if (signError || !signed?.signedUrl) throw Error('Could not create an upload link: ' + (signError?.message || 'unknown error'))
      return { content: [{ type: 'text', text: JSON.stringify({ upload_id: pending.id, upload_url: signed.signedUrl, method: 'PUT', headers: { 'content-type': mime, 'x-upsert': 'false' }, expires_in_seconds: 7200, next: 'PUT the file bytes to upload_url, then call finish_upload with this upload_id.', note: 'The largest file the Shelf project accepts may be lower than 100 MB (Storage global file size limit).' }) }] }
    }
    if (tool === 'finish_upload') {
      const done = await rpc('finish_upload', { id: String(args.upload_id || '') })
      return { content: [{ type: 'text', text: JSON.stringify(done) }] }
    }
    const data = await rpc(tool, args)
    if (tool === 'delete_forever') {
      const { storage_paths, ...rest } = data || {}
      const paths: string[] = Array.isArray(storage_paths) ? storage_paths.filter(Boolean) : []
      let leftover = 0
      for (let i = 0; i < paths.length; i += 100) {
        const { error: rmError } = await supabase.storage.from('shelf-files').remove(paths.slice(i, i + 100))
        if (rmError) leftover += paths.slice(i, i + 100).length
      }
      return { content: [{ type: 'text', text: JSON.stringify(leftover ? { ...rest, note: 'Deleted, but some stored contents could not be cleared yet.' } : rest) }] }
    }
    if (tool !== 'read_file') return { content: [{ type: 'text', text: JSON.stringify(data) }] }
    const { storage_path, ...meta } = data || {}
    const isText = TEXT_RE.test(meta.mime || '') || TEXT_EXT.test(meta.name || '')
    const isImage = /^image\/(png|jpe?g|gif|webp)$/i.test(meta.mime || '')
    if ((isText && meta.size <= MAX_TEXT) || (isImage && meta.size <= MAX_IMAGE)) {
      const { data: blob, error: dlError } = await supabase.storage.from('shelf-files').download(storage_path)
      if (dlError || !blob) throw Error('Could not read the file contents')
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (isText) return { content: [{ type: 'text', text: JSON.stringify(meta) }, { type: 'text', text: new TextDecoder().decode(bytes) }] }
      return { content: [{ type: 'text', text: JSON.stringify(meta) }, { type: 'image', data: b64(bytes), mimeType: meta.mime.toLowerCase().replace('jpg', 'jpeg') }] }
    }
    return { content: [{ type: 'text', text: JSON.stringify({ ...meta, note: isText || isImage ? 'File is too large to return through MCP.' : 'This file type has no text to return. Details only.' }) }] }
  })
  if (result.insufficientScope) return fail()
  if (result.data === null) return new Response(null, { status: result.status })
  return new Response(JSON.stringify(result.data), { status: result.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}))

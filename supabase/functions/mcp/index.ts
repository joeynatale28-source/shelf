// Shelf MCP server (OAuth). Same pipeline as Daylight's MCP: Supabase's OAuth protected-resource middleware and a
// user-scoped Supabase client. No service key: every read runs as the user, through mcp_drive_tool() and storage
// policies that re-check the grant, so revoking in Shelf cuts access on the next call.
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

function b64(bytes: Uint8Array) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }

Deno.serve(pipeline([withOAuthProtectedResource(), withSupabase({ auth: 'user' })], async (req: Request, { supabase }: any) => {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  // getUser validates the token with Supabase Auth. Never trust a JWT payload on its own.
  const { data: identity, error: authError } = await supabase.auth.getUser(token)
  if (authError || !identity?.user) return fail('invalid_token', 401)
  const claims = claimsOf(token)
  const clientId = typeof claims.client_id === 'string' ? claims.client_id : ''
  if (!clientId || claims.sub !== identity.user.id) return fail('invalid_token', 401)
  const { data: grant, error: grantError } = await supabase.from('mcp_grants').select('can_read,can_write,can_delete')
    .eq('user_id', identity.user.id).eq('client_id', clientId).is('revoked_at', null).maybeSingle()
  if (grantError || !grant || !grant.can_read) return fail()
  if (req.method === 'GET') return new Response('MCP event streams are request scoped.', { status: 405, headers: { allow: 'POST, OPTIONS', 'cache-control': 'no-store' } })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS' } })
  if (!(req.headers.get('content-type') || '').includes('application/json')) return new Response('JSON required', { status: 415 })
  let body: any
  try { const raw = await req.text(); if (raw.length > 1_000_000) throw Error('too large'); body = JSON.parse(raw) }
  catch { return new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), { status: 400, headers: { 'content-type': 'application/json' } }) }

  const result = await dispatchMcp(body, grant, async (tool: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc('mcp_drive_tool', { p_tool: tool, p_args: args || {} })
    if (error) throw Error(error.message)
    if (tool !== 'read_file') return { content: [{ type: 'text', text: JSON.stringify(data) }] }
    const { storage_path, ...meta } = data || {}
    const isText = TEXT_RE.test(meta.mime || '') || TEXT_EXT.test(meta.name || '')
    const isImage = /^image\/(png|jpe?g|gif|webp)$/i.test(meta.mime || '')
    if ((isText && meta.size <= MAX_TEXT) || (isImage && meta.size <= MAX_IMAGE)) {
      const { data: blob, error: dlError } = await supabase.storage.from('files').download(storage_path)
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

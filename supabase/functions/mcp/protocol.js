// Stateless MCP JSON-RPC dispatcher (same shape as Daylight's). Supports the 2026-07-28 server/discover path
// and the older initialize / tools/list / tools/call path. The Edge Function authenticates the OAuth user and
// loads the grant before calling this; the database RPC checks the grant again on every tool call.
export const supportedVersions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = { type: 'string' };
const opt = (name, description, inputSchema, permission) => ({
  name, title: name.split('_').map((x) => x[0].toUpperCase() + x.slice(1)).join(' '), description, inputSchema, permission,
  annotations: { readOnlyHint: permission === 'read', destructiveHint: permission === 'delete' },
});
export const tools = [
  opt('list_files', 'List the folders and files in a folder of your Shelf Drive. Leave folder_id out for the top of My Drive. Items in Trash are not included.', object({ folder_id: str, limit: { type: 'number' } }), 'read'),
  opt('search_files', 'Search your Shelf Drive for files and folders whose name contains the query.', object({ query: str, limit: { type: 'number' } }, ['query']), 'read'),
  opt('read_file', 'Read one file from your Shelf Drive by its id (from list_files or search_files). Text files return their text; images return the image; other files return their details.', object({ id: str }, ['id']), 'read'),
];
const publicTool = ({ permission, ...rest }) => rest;
export function availableTools(grant) {
  return tools.filter((t) => grant?.can_read && (t.permission === 'read' || (t.permission === 'write' && grant.can_write) || (t.permission === 'delete' && grant.can_delete))).map(publicTool);
}
export function rpcError(id, code, message) { return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }; }
function validArgs(def, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
  const schema = def.inputSchema;
  for (const key of schema.required || []) if (!(key in args)) return false;
  for (const [key, val] of Object.entries(args)) { const typ = schema.properties[key]?.type; if (!typ || typeof val !== typ) return false; }
  return true;
}
const INFO = { name: 'shelf', version: '1.0.0' };
const INSTRUCTIONS = 'Read-only access to your own Shelf Drive: list folders, search by name and read files. What it can reach is set by the grant you approved in Shelf, and you can revoke it in Shelf Settings → Connections.';
export async function dispatchMcp(message, grant, invoke) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return { status: 400, data: rpcError(message?.id, -32600, 'Invalid JSON-RPC request') };
  const modern = message.params?._meta?.['io.modelcontextprotocol/protocolVersion'] === '2026-07-28' || message.method === 'server/discover';
  const id = message.id ?? null;
  const reply = (result) => ({ status: 200, data: { jsonrpc: '2.0', id, result } });
  if (message.method === 'server/discover') return reply({ resultType: 'complete', supportedVersions, capabilities: { tools: { listChanged: false } }, _meta: { 'io.modelcontextprotocol/serverInfo': INFO }, instructions: INSTRUCTIONS, cacheScope: 'private', ttlMs: 15000 });
  if (message.method === 'initialize') {
    const offered = message.params?.protocolVersion;
    return reply({ protocolVersion: supportedVersions.includes(offered) ? offered : '2025-11-25', capabilities: { tools: { listChanged: false } }, serverInfo: INFO, instructions: INSTRUCTIONS });
  }
  if (message.method.startsWith('notifications/')) return { status: 202, data: null };
  if (message.method === 'ping') return reply({});
  if (message.method === 'tools/list') return reply(modern ? { resultType: 'complete', tools: availableTools(grant), cacheScope: 'private', ttlMs: 15000 } : { tools: availableTools(grant) });
  if (message.method === 'tools/call') {
    const name = message.params?.name;
    const def = tools.find((t) => t.name === name);
    if (!def) return { status: 200, data: rpcError(id, -32601, 'Unknown tool') };
    if (!grant?.can_read || (def.permission === 'write' && !grant.can_write) || (def.permission === 'delete' && !grant.can_delete)) return { status: 403, insufficientScope: true, data: { error: 'insufficient_scope' } };
    const args = message.params?.arguments || {};
    if (!validArgs(def, args)) return reply({ isError: true, content: [{ type: 'text', text: 'Invalid tool arguments' }] });
    try {
      const value = await invoke(name, args);
      const content = Array.isArray(value?.content) ? value.content : [{ type: 'text', text: JSON.stringify(value) }];
      return reply(modern ? { resultType: 'complete', content } : { content });
    } catch (err) { return reply({ isError: true, content: [{ type: 'text', text: String(err?.message || 'Tool failed').slice(0, 700) }] }); }
  }
  return { status: 200, data: rpcError(id, -32601, 'Method not found') };
}

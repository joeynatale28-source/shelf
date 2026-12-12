// Stateless MCP JSON-RPC dispatcher (same shape as Daylight's). Supports the 2026-07-28 server/discover path
// and the older initialize / tools/list / tools/call path. The Edge Function authenticates the OAuth user and
// loads the grant before calling this; the database RPC checks the grant again on every tool call.
export const supportedVersions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = { type: 'string' };
const opt = (name, description, inputSchema, permission) => ({
  name, title: name.split('_').map((x) => x[0].toUpperCase() + x.slice(1)).join(' '), description, inputSchema, permission,
  annotations: { readOnlyHint: permission === 'read', destructiveHint: permission === 'delete', idempotentHint: permission === 'read' || name === 'set_starred' || name === 'rename', openWorldHint: false },
});
const idArg = { type: 'string', description: 'A file or folder id from list_files or search_files' };
const folder = { type: 'string', description: 'Destination folder id. Leave out for the top of My Drive.' };
export const tools = [
  opt('list_files', 'List the folders and files in a folder of your Shelf Drive. Leave folder_id out for the top of My Drive. Items in Trash are not included.', object({ folder_id: str, limit: { type: 'number' } }), 'read'),
  opt('search_files', 'Search your Shelf Drive for files and folders whose name contains the query.', object({ query: str, limit: { type: 'number' } }, ['query']), 'read'),
  opt('read_file', 'Read one file from your Shelf Drive by its id (from list_files or search_files). Text files return their text; images return the image; other files return their details.', object({ id: idArg }, ['id']), 'read'),
  opt('create_folder', 'Create a folder in your Shelf Drive. Optional color like #4C8DFF.', object({ name: str, folder_id: folder, color: str }, ['name']), 'write'),
  opt('create_file', 'Create a new text file (up to 1 MB) in your Shelf Drive, for example notes.md or data.csv.', object({ name: str, content: str, folder_id: folder, mime: { type: 'string', description: 'Optional, defaults from the file name (text/plain otherwise)' } }, ['name', 'content']), 'write'),
  opt('upload_file', 'Upload any file (image, video, PDF, document, archive…) to your Shelf Drive by sending its bytes as base64. Use this for files up to about 4 MB; for bigger files (up to 100 MB) use create_upload_link.', object({ name: str, content_base64: { type: 'string', description: 'The file bytes, base64 encoded' }, folder_id: folder, mime: { type: 'string', description: 'Optional, guessed from the file name otherwise' } }, ['name', 'content_base64']), 'write'),
  opt('create_upload_link', 'Start uploading a file of up to 100 MB (any type). Returns a one-time upload URL: send the bytes with an HTTP PUT to that URL (with the given content-type), then call finish_upload with the upload_id. The file only appears in Shelf after finish_upload.', object({ name: str, size: { type: 'number', description: 'File size in bytes' }, folder_id: folder, mime: { type: 'string', description: 'Optional, guessed from the file name otherwise' } }, ['name', 'size']), 'write'),
  opt('finish_upload', 'Finish an upload started with create_upload_link, after the bytes were PUT to the upload URL. Shelf checks the real stored size against the limits and your 15 GB storage.', object({ upload_id: { type: 'string' } }, ['upload_id']), 'write'),
  opt('rename', 'Rename a file or folder in your Shelf Drive.', object({ id: idArg, name: str }, ['id', 'name']), 'write'),
  opt('move', 'Move a file or folder into another folder, or to the top of My Drive when folder_id is left out.', object({ id: idArg, folder_id: folder }, ['id']), 'write'),
  opt('set_starred', 'Star or unstar a file or folder.', object({ id: idArg, starred: { type: 'boolean' } }, ['id', 'starred']), 'write'),
  opt('restore', 'Restore a file or folder from Trash.', object({ id: idArg }, ['id']), 'write'),
  opt('move_to_trash', 'Move a file or folder to Trash. It can be restored from Trash later.', object({ id: idArg }, ['id']), 'delete'),
  opt('delete_forever', 'Permanently delete a file or folder that is already in Trash, including its contents. This cannot be undone. Only use it when the person clearly asked for a permanent delete.', object({ id: idArg }, ['id']), 'delete'),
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
  for (const [key, val] of Object.entries(args)) {
    const typ = schema.properties[key]?.type; if (!typ) return false;
    if (val === null && !(schema.required || []).includes(key)) continue; // optional, left empty
    if (typeof val !== typ) return false;
  }
  return true;
}
const INFO = { name: 'shelf', version: '1.0.0' };
const INSTRUCTIONS = 'Access to your own Shelf Drive. What this connection can do is exactly what you approved in Shelf: Read (list, search and read files), Write (create folders, upload any file up to 100 MB, create text files, rename, move, star, restore) and Delete (move to Trash, and permanently delete items already in Trash). Only the tools your approval allows are listed; anything else is refused. Change or revoke access in Shelf Settings → Connections.';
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
    // A tool the grant doesn't allow still goes to the database, which refuses it with a clear message and logs it.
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

// Runs the real front door on this computer, for trying changes and for the tests.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import worker from '../worker/worker.js';
import * as rules from '../worker/door-rules.js';
const root = new URL('../public/', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.zip': 'application/zip', '.mp3': 'audio/mpeg' };
export const ASSETS = { async fetch(request) {
  let path = normalize(decodeURIComponent(new URL(request.url).pathname)); if (path === '/') path = '/index.html';
  try { return new Response(await readFile(join(root, path)), { headers: { 'Content-Type': types[extname(path)] || 'application/octet-stream' } }); } catch { return new Response('Not found', { status: 404 }); }
} };
// The same door as online, kept in memory.
export function doorHere(clock = Date.now) { let d = rules.newDoor(); const door = { knock: async (k, known) => rules.knock(d, k, known, clock()), welcome: async (k, known) => rules.welcome(d, k, known), letIn: async () => { d = rules.letIn(); }, wrongToday: async () => rules.wrongToday(d, clock()) }; return { idFromName: n => n, get: () => door }; }
export function serve({ port = 8730, password = 'try it here', first } = {}) {
  const env = { PASSWORD: password, SESSION_KEY: 'only-for-this-computer', ASSETS, DOOR: doorHere(), YOUTUBE_KEY: process.env.YOUTUBE_KEY, TUBE_DL_URL: process.env.TUBE_DL_URL, TUBE_DL_KEY: process.env.TUBE_DL_KEY };
  const server = createServer(async (req, res) => {
    if (first?.(req, res)) return;
    const chunks = []; for await (const c of req) chunks.push(c);
    const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    if (req.url.startsWith('/room')) { res.writeHead(503); return res.end(); } // the phone link needs `npx wrangler dev`
    const answer = await worker.fetch(request, env);
    res.writeHead(answer.status, [...answer.headers].filter(([k]) => k !== 'strict-transport-security'));
    res.end(answer.body ? Buffer.from(await answer.arrayBuffer()) : undefined);
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] === new URL(import.meta.url).pathname) { await serve(); console.log('http://localhost:8730  password: try it here'); }

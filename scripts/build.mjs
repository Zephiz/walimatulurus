// Puts the app's own files inside the worker, so that they can only be reached through its password door.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
const here = new URL('..', import.meta.url).pathname, from = join(here, 'public'), to = join(here, 'build');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8', '.zip': 'application/zip', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const walk = d => readdirSync(d).sort().flatMap(n => n.startsWith('.') ? [] : statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
if (!existsSync(join(from, 'offline.zip'))) throw new Error('Run "node scripts/pack.mjs" first: offline.zip is missing');
rmSync(to, { recursive: true, force: true }); mkdirSync(to);
let top = "import worker from '../worker/worker.js';\nexport { Room } from '../worker/room.js';\nexport { Door } from '../worker/door.js';\n", list = '';
walk(from).forEach((f, i) => {
  const type = TYPES[extname(f)]; if (!type) throw new Error(`No type known for ${f}`);
  cpSync(f, join(to, `${i}.bin`)); top += `import f${i} from './${i}.bin';\n`;
  list += `  ${JSON.stringify(`/${relative(from, f)}`)}: [f${i}, ${JSON.stringify(type)}, '"${createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 20)}"'],\n`;
});
writeFileSync(join(to, 'index.js'), `${top}const files = {\n${list}};
const ASSETS = { async fetch(request) {
  const path = new URL(request.url).pathname, file = Object.hasOwn(files, path) && files[path];
  if (!file) return new Response('Not found', { status: 404 });
  const headers = { 'Content-Type': file[1], ETag: file[2] };
  if ((request.headers.get('If-None-Match') || '').replaceAll('W/', '').split(', ').includes(file[2])) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : file[0], { headers });
} };
export default { fetch: (request, env, more) => worker.fetch(request, { ...env, ASSETS }, more) };
`);

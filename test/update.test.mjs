// How a device gets the newest version: the real service worker, with a pretend browser cache and a pretend server.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), mark = text => createHash('sha256').update(text).digest('hex').slice(0, 8), isPage = f => f === '/' || f.endsWith('.html'), wait = ms => new Promise(ok => setTimeout(ok, ms));
// server: rules go along with every file. scanner: a virus scanner on the device writes this into every page. stale: the file from before still comes, because a new version just went online. delay: how slow the line is.
function device(files) {
  const boxes = new Map(), on = {}, server = { files, version: 'v1', rules: 'old', scanner: '', stale: {}, delay: 0, asked: [] }, clients = { list: [], claim: async () => {}, matchAll: async () => clients.list };
  const caches = { keys: async () => [...boxes.keys()], delete: async name => boxes.delete(name), open: async name => { if (!boxes.has(name)) boxes.set(name, new Map()); const box = boxes.get(name); return { match: async key => box.get(key)?.clone(), put: async (key, answer) => { box.set(key, answer.clone()); }, delete: async key => box.delete(key) }; } };
  const fetch = async file => {
    server.asked.push(file); await wait(server.delay); if (file === '/files.json') return Response.json({ version: server.version, files: Object.keys(server.files), marks: Object.values(server.files).map(mark) });
    return new Response((server.stale[file] ?? server.files[file]) + (isPage(file) ? server.scanner : ''), { headers: { 'Content-Security-Policy': server.rules } });
  };
  const here = { addEventListener: (type, work) => { on[type] = work; }, skipWaiting() {}, clients };
  new Function('self', 'caches', 'fetch', 'location', 'navigator', 'AbortSignal', code)(here, caches, fetch, new URL('https://show.test/sw.js'), { onLine: true }, {}); // an iPad from before iOS 16 has no AbortSignal.timeout
  const event = (type, more) => { const waits = []; let answer = null; on[type]({ ...more, waitUntil: p => waits.push(p), respondWith: p => { answer = p; } }); return { over: Promise.all(waits), answer }; };
  return {
    server, clients, boxes, install: () => event('install').over, activate: () => event('activate').over, version: () => boxes.get('version').get('/__now').clone().text(), forgets: () => boxes.get('app-v1').delete('/__marks'),
    open: async path => { const { over, answer } = event('fetch', { request: { url: `https://show.test${path}`, method: 'GET', mode: 'navigate' } }), got = await answer; await over.catch(() => {}); return got; },
    next: (version, more) => { Object.assign(server, { version, files: { ...server.files, ...more }, asked: [] }); },
  };
}
const APP = { '/': 'home', '/guest.html': 'projector', '/js/app.js': 'one', '/icon.svg': 'sign' };

test('the next opening has the newest version, and only what changed is fetched. A page brings along what it may load, also when nothing else in it changed', async () => {
  const d = device(APP); await d.install(); assert.equal(await d.version(), 'v1'); d.next('v2', { '/js/app.js': 'two' }); d.server.rules = 'new';
  assert.equal((await d.open('/')).headers.get('Content-Security-Policy'), 'new'); assert.equal(await d.version(), 'v2'); assert.equal((await d.open('/guest.html')).headers.get('Content-Security-Policy'), 'new'); assert.ok(!d.server.asked.includes('/icon.svg'));
});
test('just after a new version went online an old file can still come. Then the whole version waits for the next opening', async () => {
  const d = device(APP); await d.install(); d.next('v2', { '/js/app.js': 'two' }); await d.open('/');
  for (const [version, file, was] of [['v3', '/', 'home'], ['v4', '/js/app.js', 'two'], ['v5', '/icon.svg', 'sign']]) { const before = await d.version(); d.next(version, { [file]: `${was} ${version}` }); d.server.stale = { [file]: was }; await d.open('/'); assert.equal(await d.version(), before, file); d.server.stale = {}; await d.open('/'); assert.equal(await d.version(), version); }
});
test('a virus scanner that writes into every page doesn’t keep the newest version away', async () => {
  const d = device(APP); d.server.scanner = '<script>scanned</script>'; await d.install(); d.forgets(); // the version from before kept no marks
  for (const [version, more] of [['v2', { '/js/app.js': 'two' }], ['v3', { '/js/app.js': 'three' }], ['v4', { '/': 'new home' }]]) { d.next(version, more); await d.open('/'); assert.equal(await d.version(), version); }
});
test('while the projector is on the version stays, and nobody waits while the newest one is on its way', async () => {
  const d = device(APP); await d.install(); d.clients.list = [{ url: 'https://show.test/guest.html', postMessage() {} }]; d.next('v2', { '/js/app.js': 'two' }); await d.open('/'); assert.equal(await d.version(), 'v1'); d.clients.list = [];
  d.server.delay = 300; const from = Date.now(); await d.activate(); assert.ok(Date.now() - from < 200, 'a projector window that is opened now would stay empty'); await wait(1200); await d.open('/'); assert.equal(await d.version(), 'v2');
});
test('what this app kept in the browser under an earlier name goes away, but not under an open projector window', async () => {
  const d = device(APP), box = new Map([['earlier-version', new Map()], ['earlier-app-v0', new Map()]]); for (const [name, x] of box) d.boxes.set(name, x); d.clients.list = [{ url: 'https://show.test/guest.html', postMessage() {} }]; await assert.rejects(d.install()); assert.deepEqual([...d.boxes.keys()], [...box.keys()]);
  d.server.delay = 50; d.clients.list = []; const slow = d.install(); await wait(20); d.clients.list = [{ url: 'https://show.test/guest.html', postMessage() {} }]; await assert.rejects(slow, 'the projector was opened meanwhile'); for (const name of box.keys()) assert.ok(d.boxes.has(name)); d.server.delay = 0; d.clients.list = []; await d.install(); await d.activate(); assert.deepEqual([...d.boxes.keys()].sort(), ['app-v1', 'version']); assert.equal(await (await d.open('/')).text(), 'home');
});

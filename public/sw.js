// Lets the app open without internet, and opens the newest version every time.
// Only a laptop with the projector on keeps the version it has, so nothing changes there while guests are watching. Somebody can still get the newest one there, in Settings.
const META = 'wedding-show-version', NOW = '/__now', NEXT = '/__next', APP = 'wedding-show-app-';
const PAGES = ['/', '/index.html', '/phone.html'], PROJECTOR = '/guest.html', offline = location.port === '8722'; // offline: the copy from a USB stick. Its files are in the folder that was unzipped, and a newer folder counts there
const boxOf = version => caches.open(APP + version), wait = ms => new Promise(ok => setTimeout(ok, ms));
const read = async key => (await (await caches.open(META)).match(key))?.text(), write = async (key, version) => (await caches.open(META)).put(key, new Response(version)), forget = async key => (await caches.open(META)).delete(key);
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }), pathOf = c => new URL(c.url).pathname;
const projecting = async () => (await windows()).some(c => pathOf(c) === PROJECTOR);

// The newest version comes onto this device whole, or not at all. It waits there, and counts from the next opening on, so no page gets half of each. marks: what is in each file, in short. So only what changed is fetched.
let taking = null, newer = false; const take = () => taking ||= get().finally(() => { taking = null; newer = false; });
const markOf = async answer => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await answer.arrayBuffer()))].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
async function get() {
  const answer = await fetch('/files.json', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(20000) });
  if (!answer.ok) throw new Error(answer.status === 401 ? 'signed-out' : 'offline');
  const { version, files, marks = [] } = await answer.json(), now = await read(NOW), next = await read(NEXT);
  if (version === now) { await forget(NEXT); return version; } if (version === next) return version; newer = true;
  for (const name of await caches.keys()) if (name.startsWith(APP) && ![now, next].includes(name.slice(APP.length))) await caches.delete(name); // what is left of one that didn't come whole
  const box = await boxOf(version), old = now ? await boxOf(now) : null;
  await Promise.all(files.map(async (file, i) => {
    const mark = marks[i], kept = mark && await old?.match(file), was = kept && await markOf(kept.clone()); if (kept && was === mark) return box.put(file, kept);
    const got = await fetch(file, { cache: 'no-store', credentials: 'same-origin' }); if (!got.ok || got.redirected) throw new Error(`missing ${file}`);
    // Just after a new version went online, the old file can still come for a minute. A page that a virus scanner wrote something into is fine.
    if (mark) { const is = await markOf(got.clone()); if (is !== mark && (is === was || /\.(js|css)$/.test(file))) throw new Error(`old ${file}`); } return box.put(file, got);
  }));
  if (!now) { await write(NOW, version); return version; } await write(NEXT, version); for (const c of await windows()) if (PAGES.includes(pathOf(c))) c.postMessage('new-version'); return version;
}
// The version that waits counts from now on.
async function change() { const next = await read(NEXT); if (!next) return; const was = await read(NOW); await write(NOW, next); await forget(NEXT); if (was && was !== next) await caches.delete(APP + was); }

// A page is opened. Nobody waits long for that: 1.5 seconds to hear whether there is a newer one, and 5 more for it to come. What comes later counts at the next opening.
async function open(event) {
  if (await projecting()) return; if (offline || navigator.onLine !== false) { const look = take().catch(() => {}); event.waitUntil(look); await Promise.race([look, wait(1500)]); if (newer) await Promise.race([look, wait(5000)]); } await change();
}
const look = async () => { if (!await projecting()) await take().catch(() => {}); };

self.addEventListener('install', event => { self.skipWaiting(); event.waitUntil(read(NOW).then(v => v || take())); });
self.addEventListener('activate', event => event.waitUntil(self.clients.claim().then(look)));
self.addEventListener('message', event => {
  if (['look', 'phone-open'].includes(event.data)) return event.waitUntil(look()); // somebody came back to a page that was open. phone-open: from a page of the version before
  if (event.data === 'update') event.waitUntil(take().then(async version => { await change(); event.ports[0].postMessage({ version }); }, error => event.ports[0].postMessage({ error: error.message })));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || ['/files.json', '/login', '/offline.zip'].includes(url.pathname) || /^\/(media|small|thumb|tube|room|door)\b/.test(url.pathname)) return;
  event.respondWith((async () => {
    if (event.request.mode === 'navigate' && PAGES.includes(url.pathname)) await open(event).catch(() => {});
    const version = await read(NOW), kept = version && await (await boxOf(version)).match(url.pathname === '/index.html' ? '/' : url.pathname);
    return kept || fetch(event.request);
  })());
});

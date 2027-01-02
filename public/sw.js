// Lets the app open without internet, and opens the newest version every time.
// Only a laptop with the projector on keeps the version it has, so nothing changes there while guests are watching. Somebody can still get the newest one there, in Settings.
const META = 'version', NOW = '/__now', NEXT = '/__next', MARKS = '/__marks', APP = 'app-';
const PAGES = ['/', '/index.html', '/phone.html'], PROJECTOR = '/guest.html', offline = location.port === '8722'; // offline: the copy from a USB stick. Its files are in the folder that was unzipped, and a newer folder counts there
const boxOf = version => caches.open(APP + version), wait = ms => new Promise(ok => setTimeout(ok, ms));
const read = async key => (await (await caches.open(META)).match(key))?.text(), write = async (key, version) => (await caches.open(META)).put(key, new Response(version)), forget = async key => (await caches.open(META)).delete(key);
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }), pathOf = c => new URL(c.url).pathname;
const tell = async () => { for (const c of await windows()) if (PAGES.includes(pathOf(c))) c.postMessage('new-version'); };
const projecting = async () => (await windows()).some(c => pathOf(c) === PROJECTOR);

const until = ms => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; }; // AbortSignal.timeout isn't there on an iPad from before iOS 16

// The newest version comes onto this device whole, or not at all. It waits there, and counts from the next opening on, so no page gets half of each. marks: what is in each file, in short. So only what changed is fetched, and the pages, because a page brings along what it may load. before: the marks of the version in use.
let taking = null, newer = false; const take = () => taking ||= get().finally(() => { taking = null; newer = false; });
const markOf = async answer => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await answer.arrayBuffer()))].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('');
async function get() {
  const answer = await fetch('/files.json', { cache: 'no-store', credentials: 'same-origin', signal: until(20000) });
  if (!answer.ok) throw new Error(answer.status === 401 ? 'signed-out' : 'offline');
  const { version, files, marks = [] } = await answer.json(), now = await read(NOW), next = await read(NEXT);
  if (version === now) { await forget(NEXT); return version; } if (version === next) return version; newer = true;
  for (const name of await caches.keys()) if (name.startsWith(APP) && ![now, next].includes(name.slice(APP.length))) await caches.delete(name); // what is left of one that didn't come whole
  const box = await boxOf(version), old = now ? await boxOf(now) : null, before = await (await old?.match(MARKS))?.json().catch(() => null) || {};
  await Promise.all(files.map(async (file, i) => {
    const mark = marks[i], page = /(^\/|\.html)$/.test(file), kept = mark && await old?.match(file), was = kept && await markOf(kept.clone()); if (kept && was === mark && !page) return box.put(file, kept);
    const got = await fetch(file, { cache: 'no-store', credentials: 'same-origin' }); if (!got.ok || got.redirected) throw new Error(`missing ${file}`);
    // Just after a new version went online, the old file can still come for a minute. A page that a virus scanner wrote something into is fine, also when it writes the same each time.
    if (mark) { const is = await markOf(got.clone()); if (is !== mark && (/\.(js|css)$/.test(file) || is === was && (!page || before[file] && before[file] !== mark))) throw new Error(`old ${file}`); } return box.put(file, got);
  }));
  await box.put(MARKS, new Response(JSON.stringify(Object.fromEntries(files.map((file, i) => [file, marks[i]])))));
  if (!now) { await write(NOW, version); return version; } await write(NEXT, version); await tell(); return version;
}
// The version that waits counts from now on.
async function change() { const next = await read(NEXT); if (!next) return; const was = await read(NOW); await write(NOW, next); await forget(NEXT); if (was && was !== next) await caches.delete(APP + was); }

// A page is opened. Nobody waits long for that: 1.5 seconds to hear whether there is a newer one, and 5 more for it to come. What comes later counts at the next opening.
async function open(event) {
  if (await projecting()) return; if (offline || navigator.onLine !== false) { const look = take().catch(() => {}); event.waitUntil(look); await Promise.race([look, wait(1500)]); if (newer) await Promise.race([look, wait(5000)]); } await change();
}
const look = async () => { if (!await projecting()) await take().catch(() => {}); };

// What this app kept under an earlier name. It goes once this version is here, but never under an open projector window: the version from before then stays on this laptop, and the browser tries again at the next opening.
const earlier = async () => (await caches.keys()).filter(name => name !== META && !name.startsWith(APP)), tidy = async () => { for (const name of await earlier()) await caches.delete(name); };
const waits = async () => { if ((await earlier()).length && await projecting()) throw new Error('later'); };
self.addEventListener('install', event => { self.skipWaiting(); event.waitUntil(waits().then(() => read(NOW)).then(v => v || take()).then(waits)); });
const arrive = async () => { const before = (await earlier()).length; await Promise.all([self.clients.claim(), tidy()]); if (before) await tell(); }; // a page from before that is still open opens itself again when nobody uses it: it doesn't understand a projector window of today
self.addEventListener('activate', event => { event.waitUntil(arrive()); look(); }); // nobody waits for the newest version here: until this is over, no page of this device gets an answer. When the browser stops it halfway, the next opening gets the rest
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

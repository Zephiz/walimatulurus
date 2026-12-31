// Lets the app open without internet, and never changes version by itself.
// On a laptop a new version is used only after someone presses "Get the newest version", so nothing can change on the wedding day.
// A phone only works with internet, so it gets the newest version by itself each time it is opened.
const META = 'wedding-show-version', NOW = '/__now';
const boxOf = version => `wedding-show-app-${version}`;

async function current() { return (await (await caches.open(META)).match(NOW))?.text(); }

async function take(onlyNew = false) {
  const answer = await fetch('/files.json', { cache: 'no-store', credentials: 'same-origin' });
  if (!answer.ok) throw new Error(answer.status === 401 ? 'signed-out' : 'offline');
  const { version, files } = await answer.json();
  if (onlyNew && version === await current()) return null;
  const box = await caches.open(boxOf(version));
  await Promise.all(files.map(async file => {
    const got = await fetch(file, { cache: 'no-store', credentials: 'same-origin' });
    if (!got.ok || got.redirected) throw new Error(`missing ${file}`);
    await box.put(file, got);
  }));
  await (await caches.open(META)).put(NOW, new Response(version)); // switched only when every file is here
  for (const name of await caches.keys()) if (name.startsWith('wedding-show-app-') && name !== boxOf(version)) await caches.delete(name);
  return version;
}

self.addEventListener('install', event => { self.skipWaiting(); event.waitUntil(current().then(v => v || take())); });
// On a laptop the page for phones never brings a new version while the show is open there.
async function refresh(openingPhone) {
  const phone = c => c.id === openingPhone || isPhone(c.url);
  if (!/Android|iPhone|iPad|Mobile/.test(navigator.userAgent) && (await self.clients.matchAll({ includeUncontrolled: true })).some(c => !phone(c))) return;
  if (await current() && await take(true).catch(() => null)) for (const c of await self.clients.matchAll()) if (phone(c)) c.postMessage('new-version');
}
const isPhone = address => new URL(address).pathname === '/phone.html';
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data === 'phone-open') return event.waitUntil(refresh(event.source.id));
  if (event.data !== 'update') return;
  event.waitUntil(take().then(version => event.ports[0].postMessage({ version }), error => event.ports[0].postMessage({ error: error.message })));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || ['/files.json', '/login', '/offline.zip'].includes(url.pathname) || /^\/(media|small|thumb|tube|room|door)\b/.test(url.pathname)) return;
  if (event.request.mode === 'navigate' && isPhone(event.request.url)) event.waitUntil(refresh());
  event.respondWith((async () => {
    // On localhost the files are in the folder that was unzipped. A newer folder counts, unless the show is open.
    if (location.port === '8722' && event.request.mode === 'navigate' && !(await self.clients.matchAll({ includeUncontrolled: true })).some(c => c.id !== event.resultingClientId && c.id !== event.clientId)) await Promise.race([take(true).catch(() => null), new Promise(ok => setTimeout(ok, 5000))]);
    const version = await current();
    const kept = version && await (await caches.open(boxOf(version))).match(url.pathname === '/index.html' ? '/' : url.pathname);
    return kept || fetch(event.request);
  })());
});

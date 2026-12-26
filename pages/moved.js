// For an address that isn't used any more. It opens the new address, and nothing of the show can be reached here.
// A device that used it keeps the app for use without internet. /sw.js takes that away, so it opens the new address too. Files on the device stay.
const TO = 'https://walimatulurus.pages.dev/';
const WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('wedding-show-')) await caches.delete(name);
  await self.clients.claim(); await self.registration.unregister();
  const open = await self.clients.matchAll({ type: 'window' }); if (open.some(c => new URL(c.url).pathname === '/guest.html')) return; // never while the projector is open
  for (const c of open) c.navigate(c.url).catch(() => {});
})()));`;
export default { fetch(request) {
  const { pathname } = new URL(request.url), headers = { 'Cache-Control': 'no-store' };
  if (pathname === '/sw.js') return new Response(WORKER, { headers: { ...headers, 'Content-Type': 'text/javascript' } });
  if (request.method === 'GET' && !request.headers.get('Upgrade') && ['/', '/index.html', '/phone.html', '/guest.html', '/login', '/backup-plan.html'].includes(pathname)) return new Response(null, { status: 302, headers: { ...headers, Location: TO } });
  return new Response('This address isn’t used any more. Open ' + TO, { status: 410, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
} };

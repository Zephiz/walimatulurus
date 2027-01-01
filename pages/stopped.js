// For an address that is turned off. Nothing of the show can be reached here, and it doesn't say where the show is now.
// A device that used it keeps the app for use without internet. /sw.js takes that away. Files and changes on the device stay, and can be reached again when the address is turned on again.
const WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('wedding-show-')) await caches.delete(name);
  await self.clients.claim(); await self.registration.unregister();
  const open = await self.clients.matchAll({ type: 'window' }); if (open.some(c => new URL(c.url).pathname === '/guest.html')) return; // never while the projector is open
  for (const c of open) c.navigate(c.url).catch(() => {});
})()));`;
export default { fetch(request) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (new URL(request.url).pathname === '/sw.js') return new Response(WORKER, { headers: { ...headers, 'Content-Type': 'text/javascript' } });
  return new Response('This address isn’t used any more.', { status: 410, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });
} };

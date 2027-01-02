// Every page is the newest version. It comes when a page is opened (sw.js). A page that stayed open gets it too: when it was opened a moment ago over a slow line, or when somebody comes back to it.
// It is never opened again while somebody uses it, or while the projector is on. Then Settings says that there is a newer one.
const AWAY = 60000, YOUNG = 20000, QUIET = 8000, now = () => performance.now(); // milliseconds. AWAY: so long it has to be out of sight. YOUNG: so long after its opening it counts as just opened. QUIET: so long nobody has touched it
let used = -1; for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(type, () => { used = now(); }, { capture: true, passive: true });
export const idleFor = () => used < 0 ? Infinity : now() - used; // since somebody touched this page the last time
// busy(): somebody would lose something. on(): the projector is on.
export function keepNewest({ busy, on }) {
  const sw = navigator.serviceWorker; if (!sw) return; let gone = 0, back = 0, timer = 0;
  const again = () => { clearTimeout(timer); if (!busy() && (used < 0 && now() < YOUNG || !on() && idleFor() > QUIET)) return location.reload(); timer = setTimeout(again, 2000); };
  sw.register('/sw.js').catch(() => {}); sw.addEventListener('message', ({ data }) => { if (data === 'new-version') again(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gone = now(); else if (now() - gone > AWAY && now() - back > AWAY) { back = now(); sw.controller?.postMessage('look'); } });
}

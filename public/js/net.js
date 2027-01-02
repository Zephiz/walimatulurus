// How the internet does. Videos start in full quality. When they keep stopping it is weak, and the smaller copies play.
// It is strong again only after it has been fast enough for a while, so the picture never jumps back and forth.
import { every } from './beat.js';
import { heavy, mediaUrl } from './store.js';

const LOOK = 5000, SECONDS = 1.5, ROOM = 1.6, CALM = 180000; // a piece that lasts 1.5 seconds at 1.6 times the speed the video needs
// Seconds that are loaded ahead of the place now.
export function ahead(el) {
  const b = el.buffered, at = el.currentTime; if (!b) return Infinity;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= at + 0.3 && b.end(i) >= at) return b.end(i) >= el.duration - 0.5 ? Infinity : b.end(i) - at;
  return 0;
}
export class Net extends EventTarget {
  // spare: each says if there is room now to measure, so that measuring never takes the internet away from what plays. runs: each says if this file streams there now.
  constructor() { super(); this.weak = false; this.file = null; this.good = 0; this.need = 3; this.strongAt = -Infinity; this.spare = []; this.runs = []; this.stops = []; this.bad = this.rest = 0; }
  // A video stood still for a moment. Three times in a minute is weak too.
  stopped(f) { const now = performance.now(); this.stops = [...this.stops.filter(t => now - t < 60000), now]; if (this.stops.length >= 3) this.slow(f); }
  // This file came too slowly.
  slow(f) {
    this.good = this.bad = this.rest = 0; this.file = f; this.stops = []; if (this.weak) return;
    this.need = performance.now() - this.strongAt < CALM ? Math.min(12, this.need * 2) : 3; this.weak = true; this.end = every(LOOK, () => this.look()); this.dispatchEvent(new Event('change'));
  }
  async look() {
    const f = this.file, same = heavy(f) && f.small && this.runs.some(on => on(f)); if (this.looking || !this.weak) return;
    if (!this.spare.every(ok => ok())) { if (same) this.good = 0; return; } if (!same && this.rest-- > 0) return; this.looking = true;
    const good = same || await this.fast(f).catch(() => false); this.looking = false; if (f !== this.file) return; // a big one streams as its smaller copy anyway. Enough of it loaded ahead says as much as a measurement, and costs nothing
    this.good = good ? this.good + 1 : 0; this.bad = good ? 0 : this.bad + 1; this.rest = this.bad > 3 ? Math.min(11, 2 ** (this.bad - 3) - 1) : 0; if (this.good >= this.need) this.strong(); // slow for long: it measures less often, up to once a minute
  }
  strong() { if (!this.weak) return; this.weak = false; this.strongAt = performance.now(); this.end?.(); this.dispatchEvent(new Event('change')); }
  // Is the full video fast enough now? It asks for one piece of it, and stops when that takes too long. A big one always streams as its smaller copy, so it is never asked to be faster than the biggest that streams in full.
  async fast(f) {
    const rate = heavy(f) && f.small ? 6e6 / 8 : f.size / (f.duration || 1), size = Math.round(Math.min(f.size, 8e6, Math.max(4e5, rate * ROOM * SECONDS))), stop = new AbortController(), timer = setTimeout(() => stop.abort(), (SECONDS + 0.4) * 1000);
    try { const r = await fetch(mediaUrl(f), { headers: { Range: `bytes=0-${size - 1}` }, cache: 'no-store', signal: stop.signal }); if (r.status === 404) return true; if (!r.ok) return false; return (await r.arrayBuffer()).byteLength > 0; } finally { clearTimeout(timer); }
  }
}

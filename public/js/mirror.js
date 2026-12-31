// The video of the item that plays, on this device, in time with the projector and without sound. It is there while guests see something else, such as the Display picture,
// and over the whole screen of a device that follows the laptop: somebody reads the words of a song from it.
import { ahead } from './net.js';
import { isTube } from './logic.js';
import { thumbOf, tubeThumb } from './store.js';
import { Tube, tubeUrl } from './tube.js';

const FAR = 0.6, LATE = 0.1; // seconds. From here on it jumps, and below that it only runs a little faster or slower. LATE: what a jump takes
export class Mirror {
  constructor(el, state) {
    this.el = el; this.state = state; this.id = null; this.url = null; this.heard = []; el.muted = true; el.playsInline = true;
    this.ytBox = document.createElement('div'); this.ytBox.id = 'ytMirror'; this.ytBox.hidden = true; el.after(this.ytBox);
    this.ytT = null; this.ytId = null; this.ytHeard = [];
    document.addEventListener('click', () => {
      if (this.ytBlocked && this.ytPlays && !this.ytT?.error) { this.ytBlocked = false; this.ytTick(); }
    });
    setInterval(() => this.ytTick(), 300);
    setInterval(() => this.tick(), 150); document.addEventListener('click', () => this.tick()); // a tablet that saves its battery starts a video only after a touch
    state.net?.spare.push(() => !this.id || el.paused || ahead(el) > 8); state.net?.runs.push(f => this.id === f.id && !el.paused); state.net?.addEventListener('change', () => this.id && this.load());
  }
  // want: null, or the file, where the projector was in it (at, in seconds) and when this device heard that (when), and whether it plays.
  show(want) {
    if (!want) return this.drop();
    if (isTube(want.f)) return this.ytShow(want);
    if (this.ytT || this.ytId) this.ytDrop();
    const { f, at, when, plays } = want; this.el.hidden = false;
    if (this.id !== f.id) { this.drop(); this.id = f.id; this.el.hidden = false; this.el.poster = thumbOf(f) || ''; this.load(); }
    if (when === this.when && plays === this.plays) return; const sum = at - when / 1000, best = Math.max(...this.heard);
    // What comes over the internet is late, once more and once less. The one that was least late is the nearest to the truth.
    if (plays !== this.plays || Math.abs(sum - best) > FAR) this.heard = []; this.heard = [...this.heard, sum].slice(-12); this.plays = plays; this.when = when; this.at = at;
  }
  get now() { return this.plays ? Math.max(...this.heard) + Date.now() / 1000 : this.at; }
  async load() {
    const { id, el } = this, from = await this.state.source(id); if (this.id !== id || !from || isTube(id) || from === el.getAttribute('src')) { if (from?.startsWith('blob:')) URL.revokeObjectURL(from); return; }
    if (from.startsWith('/') === false && this.url) { URL.revokeObjectURL(from); return; } // the file on this device is there already
    this.letGo(); this.url = from.startsWith('blob:') ? from : null; el.src = from; el.currentTime = Math.max(0, this.now || 0);
  }
  tick() {
    const { el, id } = this; if (!id || !el.getAttribute('src') || !this.heard.length && this.plays) return; const to = Math.max(0, this.now), end = el.duration || Infinity;
    if (!this.plays) { if (!el.paused) el.pause(); if (el.readyState && !el.seeking && Math.abs(el.currentTime - to) > 0.04) el.currentTime = Math.min(to, end); return; }
    if (to >= end) return; if (el.paused || el.ended) { if (!this.asking) { this.asking = true; el.play().catch(() => {}).finally(() => { this.asking = false; }); } }
    if (!el.readyState || el.seeking) return; const off = to - el.currentTime; if (el.readyState < 3) { this.stood ||= Date.now(); if (Date.now() - this.stood > 2500) { this.stood = Date.now(); this.state.net?.slow(this.state.show.files[id]); } } else this.stood = 0;
    if (Math.abs(off) > FAR) { if (Date.now() - (this.jumped || 0) > 1000) { this.jumped = Date.now(); el.currentTime = Math.min(to + LATE, end); } return; }
    const rate = Math.abs(off) < (el.playbackRate === 1 ? 0.08 : 0.025) ? 1 : 1 + Math.max(-0.12, Math.min(0.12, off * 0.8)); if (Math.abs(rate - el.playbackRate) > 0.01 || rate === 1 && el.playbackRate !== 1) el.playbackRate = rate;
  }
  letGo() { if (this.url) URL.revokeObjectURL(this.url); this.url = null; }
  ytShow(want) {
    const { f, at, when, plays } = want;
    // The laptop with the projector plays it there already. A second one here would take the internet from it, so here it is only the picture.
    if (want.still) {
      if (this.id !== null || this.url) this.drop(); if (this.ytT || this.ytId) this.ytDrop();
      const picture = tubeThumb(f, true); this.el.hidden = false; if (this.el.getAttribute('poster') !== picture) this.el.poster = picture; return;
    }
    if (this.id !== null || this.url) this.drop();
    if (this.ytId !== f.id) {
      this.ytDrop(); this.ytId = f.id; this.ytHeard = []; this.ytBox.hidden = false;
      this.ytT = new Tube(this.ytBox); this.ytT.muted = true; this.ytT.volume = 0; this.ytT.src = tubeUrl(f.id);
      const mine = this.ytT;
      mine.currentTime = at;
      mine.ready.then(() => mine.call('setPlaybackQuality', 'small'), () => {});
      this.ytPoster = tubeThumb(f, true);
    }
    if (this.ytWhen !== when || this.ytPlays !== plays || this.ytAt !== at) {
      const restart = plays && this.ytAt !== undefined && (this.ytAt - at > FAR || !this.ytPlays);
      const sum = at - when / 1000, best = this.ytHeard.length ? Math.max(...this.ytHeard) : sum;
      if (plays !== this.ytPlays || !this.ytHeard.length || Math.abs(sum - best) > 0.8) this.ytHeard = [];
      this.ytHeard = [...this.ytHeard, sum].slice(-10); this.ytPlays = plays; this.ytWhen = when; this.ytAt = at;
      if (restart && !this.ytT.error) this.ytT.currentTime = at;
    }
  }
  get ytNow() { return this.ytPlays && this.ytHeard.length ? Math.max(...this.ytHeard) + Date.now() / 1000 : (this.ytAt || 0); }
  ytTick() {
    const t = this.ytT; if (!t || !this.ytId) return;
    const blocked = !!t.error || this.ytBlocked;
    this.ytBox.hidden = !!blocked;
    this.el.hidden = !blocked;
    if (blocked) {
      const poster = this.state.link?.picture || this.ytPoster;
      if (this.el.getAttribute('poster') !== poster) this.el.poster = poster;
      return;
    }
    const to = Math.max(0, this.ytNow), end = t.duration || Infinity;
    if (t.ended && to > end - FAR) return;
    if (!this.ytPlays || to >= end) {
      if (!t.paused) t.pause();
      if (!t.seeking && Math.abs(t.currentTime - Math.min(to, end)) > 0.1) t.currentTime = Math.min(to, end);
      return;
    }
    if (t.ended || !t.seeking && Math.abs(to - t.currentTime) > FAR) t.currentTime = to;
    if (t.paused && !this.ytAsking) {
      this.ytAsking = true;
      t.play().catch(error => {
        if (t === this.ytT && error.name !== 'AbortError') this.ytBlocked = true;
      }).finally(() => { if (t === this.ytT) this.ytAsking = false; });
    }
  }
  ytDrop() {
    this.ytAsking = this.ytBlocked = false;
    this.el.hidden = true; this.el.removeAttribute('poster');
    if (this.ytT) { try { this.ytT.close(); } catch {} this.ytT = null; }
    this.ytId = null; this.ytHeard = []; this.ytAt = this.ytWhen = this.ytPlays = undefined; this.ytBox.hidden = true;
  }
  drop() {
    if (this.ytT || this.ytId) this.ytDrop();
    if (this.id === null) { this.el.hidden = true; return; } const { el } = this; this.id = null; this.heard = []; this.when = this.plays = undefined; this.stood = 0; el.pause(); el.hidden = true; el.removeAttribute('src'); el.removeAttribute('poster'); el.load(); el.playbackRate = 1; this.letGo(); }
}
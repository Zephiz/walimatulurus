// The video of the item that plays, on this device, in time with the projector and without sound. It is there while guests see something else, such as the Display picture,
// and over the whole screen of a device that follows the laptop: somebody reads the words of a song from it, or plays along with it.
import { ahead } from './net.js';
import { Pace } from './in-time.js';
import { isTube } from './logic.js';
import { thumbOf, tubeThumb } from './store.js';
import { Tube, tubeUrl } from './tube.js';

const FAR = 0.6, MOVED = 0.03, BUSY = 12; // seconds. From FAR on it jumps, and below that it only runs faster or slower for a moment. MOVED: the sound isn't where it was going to be. BUSY: of each hundred pictures on the projector so many were late
export class Mirror {
  constructor(el, state) {
    this.el = el; this.state = state; this.id = null; this.url = null; this.place = null; this.heard = []; this.framed = -9999; this.drawn = false; el.muted = true; el.playsInline = true; el.preload = 'auto';
    this.pace = new Pace({ far: FAR, speed: to => { el.playbackRate = to; }, jump: more => { el.currentTime = Math.min(Math.max(0, this.now + more), el.duration || Infinity); } });
    this.ytBox = document.createElement('div'); this.ytBox.id = 'ytMirror'; this.ytBox.hidden = true; el.after(this.ytBox);
    this.ytT = null; this.ytId = null; this.ytPace = new Pace({ far: 1.2, speed: to => this.ytT?.call('setPlaybackRate', to), jump: more => { if (this.ytT) this.ytT.currentTime = Math.max(0, this.now + more); } });
    document.addEventListener('click', () => {
      if (this.ytBlocked && this.plays && !this.ytT?.error) { this.ytBlocked = false; this.ytTick(); }
    });
    setInterval(() => { this.tick(); this.ytTick(); }, 100); document.addEventListener('click', () => this.tick()); // a tablet that saves its battery starts a video only after a touch
    el.addEventListener('loadedmetadata', () => this.plays && this.pace.leap()); el.addEventListener('loadeddata', () => { this.drawn = true; });
    // What is really on the screen, and when: the browser says it for each picture.
    const frame = (now, { mediaTime, expectedDisplayTime: at = now }) => { el.requestVideoFrameCallback(frame); this.framed = performance.now(); if (this.runs) this.pace.see(this.now + (at - performance.now()) / 1000 - mediaTime, this.wide); }; el.requestVideoFrameCallback?.(frame);
    state.net?.spare.push(() => !this.id || el.paused || ahead(el) > 8); state.net?.runs.push(f => this.id === f.id && !el.paused); state.net?.addEventListener('change', () => this.id && this.load());
  }
  // want: null, or the file, where the projector was in it (at, in seconds) and when that was on the clock of this device (when), and whether it plays.
  // sure: that time is exact. ahead: it comes next, so it is only made ready and nobody sees it yet.
  show(want) {
    if (!want) return this.drop();
    if (isTube(want.f)) return this.ytShow(want);
    if (this.ytT || this.ytId) this.ytDrop();
    const { f } = want, hidden = !!want.ahead; if (this.id !== f.id) { this.drop(); this.id = f.id; this.el.poster = thumbOf(f) || ''; this.load(); } else if (hidden && !this.url && !this.state.away?.has(f.id)) this.load(); // it has come onto this device meanwhile
    this.el.hidden = hidden; this.hear(want, this.pace);
  }
  // Where the sound is. Without the exact time, what comes over the internet is late, sometimes more and sometimes less. The one that was least late is the nearest to the truth then.
  hear({ at, when = 0, plays, sure = true }, pace) {
    let place = plays ? at - when / 1000 : at; this.wide = sure ? 0 : 0.2;
    if (!sure && plays) { if (when !== this.when) { if (!this.plays || Math.abs(place - this.place) > FAR) this.heard = []; this.heard = [...this.heard, place].slice(-12); this.when = when; } place = Math.max(...this.heard); } else this.heard = [];
    const moved = plays !== this.plays || this.place === null || Math.abs(place - this.place) > MOVED; this.plays = plays; this.place = place; if (moved) pace.fresh();
  }
  get now() { return this.plays ? this.place + Date.now() / 1000 : this.place || 0; }
  get runs() { const { el } = this; return !!this.id && !!this.plays && !el.paused && !el.seeking && el.readyState > 2; }
  async load() {
    if (this.loading === this.id) return; const { id, el } = this; this.loading = id; const from = await this.state.source(id).finally(() => { if (this.loading === id) this.loading = null; }); if (this.id !== id || !from || isTube(id) || from === el.getAttribute('src')) { if (from?.startsWith('blob:')) URL.revokeObjectURL(from); return; }
    if (from.startsWith('/') === false && this.url) { URL.revokeObjectURL(from); return; } // the file on this device is there already
    this.letGo(); this.url = from.startsWith('blob:') ? from : null; this.drawn = false; this.pace.fresh(); el.src = from; el.currentTime = Math.max(0, this.now || 0);
  }
  tick() {
    const { el, id, pace } = this; if (!id || !el.getAttribute('src') || this.place === null) return; const to = Math.max(0, this.now), end = el.duration || Infinity;
    if (!this.plays) { pace.stop(); if (!el.paused) el.pause(); if (el.readyState && !el.seeking && Math.abs(el.currentTime - to) > 0.04) el.currentTime = Math.min(to, end); return; }
    if (to >= end) return; if (el.paused || el.ended) { if (!this.asking) { this.asking = true; el.play().catch(() => {}).finally(() => { this.asking = false; }); } }
    if (!el.readyState) return; if (el.seeking) return pace.again(); if (el.readyState < 3) { pace.again(); this.stood ||= Date.now(); if (Date.now() - this.stood > 2500) { this.stood = Date.now(); this.state.net?.slow(this.state.show.files[id]); } return; } this.stood = 0;
    if (performance.now() - this.framed > 400 && this.runs) pace.see(to - el.currentTime, this.wide); // a browser that doesn't tell each picture
  }
  // May the laptop with the projector play this one a second time, for its own screen? Only its own file, and not when the projector itself can't keep up.
  may(f, s) { if (!f || isTube(f) || this.state.away.has(f.id) || this.busy === f.id) return false; if (this.id === f.id && !this.el.hidden && s.drops > BUSY) { this.busy = f.id; return false; } return true; } // busy: with this one it couldn't
  letGo() { if (this.url) URL.revokeObjectURL(this.url); this.url = null; }
  ytShow(want) {
    const { f } = want;
    // The laptop with the projector plays it there already. A second one here would take the internet from it, so here it is only the picture.
    if (want.still) {
      if (this.id !== null || this.url) this.drop(); if (this.ytT || this.ytId) this.ytDrop();
      const picture = tubeThumb(f, true); this.el.hidden = !!want.ahead; if (this.el.getAttribute('poster') !== picture) this.el.poster = picture; return;
    }
    if (this.id !== null || this.url) this.drop();
    if (this.ytId !== f.id) {
      this.ytDrop(); this.ytId = f.id;
      this.ytT = new Tube(this.ytBox); this.ytT.muted = true; this.ytT.volume = 0; this.ytT.src = tubeUrl(f.id);
      const mine = this.ytT;
      mine.currentTime = want.at;
      mine.ready.then(() => mine.call('setPlaybackQuality', 'small'), () => {});
      this.ytPoster = tubeThumb(f, true);
    }
    this.ytAhead = !!want.ahead; this.hear(want, this.ytPace);
  }
  ytTick() {
    const t = this.ytT, pace = this.ytPace; if (!t || !this.ytId) return;
    const blocked = !!t.error || this.ytBlocked;
    this.ytBox.hidden = blocked; this.ytBox.classList.toggle('ahead', this.ytAhead);
    this.el.hidden = !blocked || this.ytAhead;
    if (blocked) {
      const poster = this.state.link?.picture || this.ytPoster;
      if (this.el.getAttribute('poster') !== poster) this.el.poster = poster;
      return;
    }
    const to = Math.max(0, this.now), end = t.duration || Infinity;
    if (t.ended && to > end - FAR) return;
    if (!this.plays || to >= end) {
      pace.stop(); if (!t.paused) t.pause();
      if (!t.seeking && Math.abs(t.currentTime - Math.min(to, end)) > 0.1) t.currentTime = Math.min(to, end);
      return;
    }
    if (t.ended) t.currentTime = to;
    if (t.paused && !this.ytAsking) {
      this.ytAsking = true;
      t.play().catch(error => {
        if (t === this.ytT && error.name !== 'AbortError') this.ytBlocked = true;
      }).finally(() => { if (t === this.ytT) this.ytAsking = false; });
    }
    if (t.seeking || t.state !== 1) pace.again(); else pace.see(to - t.currentTime, this.wide);
  }
  ytDrop() {
    this.ytAsking = this.ytBlocked = this.ytAhead = false; this.ytPace.stop();
    this.el.hidden = true; this.el.removeAttribute('poster');
    if (this.ytT) { try { this.ytT.close(); } catch {} this.ytT = null; }
    this.ytId = this.place = null; this.heard = []; this.when = this.plays = undefined; this.ytBox.hidden = true;
  }
  drop() {
    if (this.ytT || this.ytId) this.ytDrop();
    if (this.id === null) { this.el.hidden = true; return; } const { el } = this; this.pace.stop(); this.id = this.place = null; this.heard = []; this.when = this.plays = undefined; this.stood = 0; this.drawn = false; el.pause(); el.hidden = true; el.removeAttribute('src'); el.removeAttribute('poster'); el.load(); el.playbackRate = 1; this.letGo(); }
}

// The video of the item that plays, on this device, in time with the projector and without sound. It is there while guests see something else, such as the Display picture,
// and over the whole screen of a device that follows the laptop: somebody reads the words of a song from it, or plays along with it.
import { ahead } from './net.js';
import { Pace } from './in-time.js';
import { isTube } from './logic.js';
import { thumbOf, tubeThumb } from './store.js';
import { Tube, tubeUrl } from './tube.js';

const FAR = 0.6, MOVED = 0.03, BUSY = 12; // seconds. From FAR on it jumps, and below that it only runs faster or slower for a moment. MOVED: the sound isn't where it was going to be. BUSY: of each hundred pictures on the projector so many were late
const TUBE_FAR = 2.5, TUBE_NEAR = 0.3, SETTLES = 600, AWAY = 10000, AGAIN = [2000, 5000, 15000]; // YouTube lays its title and a sign over the picture for some seconds after every jump, so it jumps later. SETTLES: so many milliseconds after an order it doesn't know its own place. AWAY: so long it stays ready when nobody sees it. AGAIN: when it is tried again after it failed
const kept = name => { try { return JSON.parse(localStorage.getItem(name)) || []; } catch { return []; } };
// What this device needs for a jump and for a change of the speed stays known, so the next video is in time sooner.
const learns = (name, pace) => { const [takes, costs, rough] = kept(name); if ([takes, costs, rough].every(Number.isFinite)) Object.assign(pace, { takes, costs, rough }); let was = `${pace.takes} ${pace.costs} ${pace.rough}`; setInterval(() => { const now = `${pace.takes} ${pace.costs} ${pace.rough}`; if (now === was) return; was = now; try { localStorage.setItem(name, JSON.stringify([pace.takes, pace.costs, pace.rough].map(x => Math.round(x * 1000) / 1000))); } catch { /* the device is full */ } }, 5000); return pace; };
export class Mirror {
  constructor(el, state) {
    this.el = el; this.state = state; this.id = null; this.url = null; this.place = null; this.heard = []; this.framed = -9999; this.drawn = this.blocked = false; el.muted = true; el.playsInline = true; el.preload = 'auto';
    el.preservesPitch = el.webkitPreservesPitch = false; // nobody hears it, and with it Safari stands still for a moment each time the speed changes
    this.pace = learns('wedding-pace', new Pace({ far: FAR, speed: to => { this.turned = performance.now(); el.playbackRate = to; }, jump: more => { el.currentTime = Math.min(Math.max(0, this.now + more), el.duration || Infinity); } }));
    this.ytBox = document.createElement('div'); this.ytBox.id = 'ytMirror'; this.ytBox.hidden = true; el.after(this.ytBox);
    this.ytT = null; this.ytId = null; this.ytPace = learns('wedding-pace-web', new Pace({ far: TUBE_FAR, top: 1, speed: to => this.ytT?.call('setPlaybackRate', to), jump: more => { if (this.ytT) this.ytT.currentTime = Math.max(0, this.now + more); } }));
    // A tablet that saves its battery, or that is too hot, starts a video only in a touch. The first touch anywhere on the page is enough for all videos that come later in the same place.
    let touched = false; document.addEventListener('click', () => {
      if (!touched) { touched = true; if (!el.getAttribute('src')) el.load(); }
      if (this.ytBlocked && this.plays && !this.ytT?.error) { this.ytBlocked = false; this.ytT.call('playVideo'); this.ytTick(); } this.blocked = false; this.tick();
    });
    setInterval(() => { this.tick(); this.ytTick(); }, 100);
    el.addEventListener('loadedmetadata', () => this.plays && this.pace.leap()); el.addEventListener('loadeddata', () => { this.drawn = true; }); el.addEventListener('playing', () => { this.fails = 0; this.blocked = false; }); el.addEventListener('seeking', () => { this.jumped = true; });
    el.addEventListener('error', () => { const { id } = this; this.fails = (this.fails || 0) + 1; if (id && el.getAttribute('src') && this.fails <= AGAIN.length) setTimeout(() => this.id === id && el.error && this.load(true), AGAIN[this.fails - 1]); });
    // What is really on the screen, and when: the browser says it for each picture. The first one after a jump can be from before it.
    const frame = (now, { mediaTime, expectedDisplayTime: at = now }) => { el.requestVideoFrameCallback(frame); const late = at - performance.now(), first = this.jumped && !el.seeking; if (!el.seeking) this.jumped = false; if (Math.abs(late) > 1000) return; this.framed = performance.now(); if (this.runs && !first) this.pace.see(this.now + late / 1000 - mediaTime, this.wide); }; el.requestVideoFrameCallback?.(frame);
    state.net?.spare.push(() => !this.id || el.paused || ahead(el) > 8); state.net?.runs.push(f => this.id === f.id && !el.paused); state.net?.addEventListener('change', () => this.id && this.load());
  }
  // want: null, or the file, where the projector was in it (at, in seconds) and when that was on the clock of this device (when), and whether it plays.
  // sure: that time is exact. ahead: it comes next, so it is only made ready and nobody sees it yet.
  show(want) {
    if (!want) return this.drop();
    if (isTube(want.f)) return this.ytShow(want);
    if (this.ytT || this.ytId) this.ytRest();
    const { f } = want, hidden = !!want.ahead; if (this.id !== f.id) { this.letFilm(); this.id = f.id; this.el.poster = thumbOf(f) || ''; this.load(); } else if (hidden && !this.url && !this.state.away?.has(f.id)) this.load(); // it has come onto this device meanwhile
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
  async load(again = false) {
    if (this.loading === this.id) return; const { id, el } = this; this.loading = id; const from = await this.state.source(id).finally(() => { if (this.loading === id) this.loading = null; }); if (this.id !== id || !from || isTube(id) || from === el.getAttribute('src') && !again) { if (from?.startsWith('blob:')) URL.revokeObjectURL(from); return; }
    if (from.startsWith('/') === false && this.url && !again) { URL.revokeObjectURL(from); return; } // the file on this device is there already
    this.letGo(); this.url = from.startsWith('blob:') ? from : null; this.drawn = false; this.pace.fresh(); el.src = from; el.currentTime = Math.max(0, this.now || 0);
  }
  begin() { const { el } = this; if (this.asking) return; this.asking = true; el.play().catch(error => { if (error.name === 'NotAllowedError') this.blocked = true; }).finally(() => { this.asking = false; }); }
  tick() {
    const { el, id, pace } = this, now = performance.now(); if (!id || !el.getAttribute('src') || this.place === null) return; const to = Math.max(0, this.now), end = el.duration || Infinity;
    if (!this.plays) { pace.stop(); this.blocked = false; if (!el.paused) el.pause(); if (el.readyState && !el.seeking && Math.abs(el.currentTime - to) > 0.04) el.currentTime = Math.min(to, end); return; }
    if (to >= end) return; if ((el.paused || el.ended) && !this.blocked) this.begin();
    if (!el.readyState) return; if (el.seeking) return pace.again(); if (el.readyState < 3) { pace.again(); this.stood ||= Date.now(); if (Date.now() - this.stood > 2500) { this.stood = Date.now(); this.state.net?.slow(this.state.show.files[id]); } return; } this.stood = 0;
    // After the page was away a tablet may say that a video plays, while it stands. Then it begins once more.
    if (!this.runs || el.currentTime !== this.spot) { this.spot = el.currentTime; this.spotAt = now; } else if (now - this.spotAt > 1500) { this.spotAt = now + 3500; el.pause(); this.begin(); }
    if (now - this.framed > 1000 && now - (this.turned || 0) > 300 && this.runs) pace.see(to - el.currentTime, this.wide); // a browser that doesn't tell each picture
  }
  // A tablet that saves its battery wants a touch first.
  get wants() { return !!this.plays && (this.ytT ? !!this.ytBlocked && !this.ytT.error : this.blocked); }
  // May the laptop with the projector play this one a second time, for its own screen? Only its own file, and not when the projector itself can't keep up.
  may(f, s) { if (!f || isTube(f) || this.state.away.has(f.id) || this.busy === f.id) return false; if (this.id === f.id && !this.el.hidden && s.drops > BUSY) { this.busy = f.id; return false; } return true; } // busy: with this one it couldn't
  letGo() { if (this.url) URL.revokeObjectURL(this.url); this.url = null; }

  // ---- a video of YouTube ----
  ytShow(want) {
    const { f } = want;
    // The laptop with the projector plays it there already. A second one here would take the internet from it, so here it is only the picture.
    if (want.still) {
      if (this.id !== null || this.url) this.letFilm(); if (this.ytT || this.ytId) this.ytDrop();
      const picture = tubeThumb(f, true); this.el.hidden = !!want.ahead; if (this.el.getAttribute('poster') !== picture) this.el.poster = picture; return;
    }
    if (this.id !== null || this.url) this.letFilm();
    clearTimeout(this.ytGoes); this.ytGoes = 0; if (this.ytId !== f.id) { this.ytDrop(); this.ytId = f.id; this.ytFails = 0; this.ytPoster = tubeThumb(f, true); this.ytMake(want.at); }
    this.ytAhead = !!want.ahead; this.hear(want, this.ytPace);
  }
  ytMake(at) {
    this.ytT?.close(); const mine = this.ytT = new Tube(this.ytBox), here = () => mine === this.ytT; this.ytAsking = this.ytBlocked = false; mine.muted = true; mine.volume = 0; mine.src = tubeUrl(this.ytId); mine.currentTime = at;
    mine.ready.then(() => { if (!here()) return; this.ytPace.far = mine.call('getAvailablePlaybackRates')?.length > 1 ? TUBE_FAR : FAR; }, () => {}); // some videos have only one speed
    mine.addEventListener('playing', () => { if (!here()) return; this.ytFails = 0; mine.call('setOption', 'captions', 'track', {}); this.ytPace.again(SETTLES); });
    mine.addEventListener('taken', () => here() && mine.call(this.plays ? 'playVideo' : 'pauseVideo')); // somebody pressed Play or Pause on a keyboard or on headphones, and YouTube took it
    mine.addEventListener('error', () => { if (here() && !mine.error?.refused && this.ytFails < AGAIN.length) setTimeout(() => here() && this.ytMake(Math.max(0, this.now)), AGAIN[this.ytFails++]); });
  }
  ytTick() {
    const t = this.ytT, pace = this.ytPace; if (!t || !this.ytId || this.ytGoes) return;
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
      if (!t.seeking && Math.abs(t.currentTime - Math.min(to, end)) > (t.began ? TUBE_NEAR : 0.1)) t.currentTime = Math.min(to, end);
      return;
    }
    if (t.ended) t.currentTime = to;
    if (t.paused && !this.ytAsking) {
      this.ytAsking = true;
      t.play().catch(error => {
        if (t === this.ytT && error.name !== 'AbortError') this.ytBlocked = true;
      }).finally(() => { if (t === this.ytT) this.ytAsking = false; });
    }
    if (t.seeking || t.state !== 1) pace.again(); else if (t.settled(SETTLES)) pace.see(to - t.currentTime, this.wide); else pace.again(0);
  }
  // Nobody sees it any more. It stays ready for a while, because it often comes back: somebody closes the full screen and opens it again.
  ytRest() {
    if (!this.ytT || this.ytT.error || this.ytAhead) return this.ytDrop(); if (this.ytGoes) return;
    this.ytPace.stop(); this.ytT.pause(); this.ytBox.hidden = true; this.el.hidden = true; this.el.removeAttribute('poster'); this.place = null; this.heard = []; this.when = this.plays = undefined; this.ytGoes = setTimeout(() => this.ytDrop(), AWAY);
  }
  ytDrop() {
    clearTimeout(this.ytGoes); this.ytGoes = 0; this.ytAsking = this.ytBlocked = this.ytAhead = false; this.ytPace.stop();
    if (this.id === null) { this.el.hidden = true; this.el.removeAttribute('poster'); this.place = null; this.heard = []; this.when = this.plays = undefined; }
    if (this.ytT) { try { this.ytT.close(); } catch {} this.ytT = null; }
    this.ytId = null; this.ytBox.hidden = true;
  }
  letFilm() {
    if (this.id === null) return; const { el } = this; this.pace.stop(); this.id = this.place = null; this.heard = []; this.when = this.plays = undefined; this.stood = this.fails = 0; this.drawn = this.blocked = false; el.pause(); el.hidden = true; el.removeAttribute('src'); el.removeAttribute('poster'); el.load(); el.playbackRate = 1; this.letGo();
  }
  drop() { if (this.ytT || this.ytId) this.ytRest(); if (this.id === null) { this.el.hidden = true; return; } this.letFilm(); }
}

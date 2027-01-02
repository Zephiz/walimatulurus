// A video of YouTube, with the same buttons as a video element: src, currentTime, play, pause, volume, ended. So the player treats it like any other video.
// The picture and the sound come out of YouTube's own player, in a frame that belongs to YouTube. This page can only ask it to do something, and hears from it a moment later what it does.
import { tubeOf } from './logic.js';

const HOME = 'https://www.youtube.com', LAST = 0.35, GOES = 1, STANDS = 2, LOADS = 3, READY = 5; // LAST: so many seconds before the end of the video it is over here, because YouTube shows other videos at its end
const ORDERS = new Set(['playVideo', 'pauseVideo', 'seekTo', 'setPlaybackRate', 'cueVideoById']);
const REFUSED = { 2: 1, 100: 1, 101: 1, 150: 1 }, wait = ms => new Promise(ok => setTimeout(ok, ms));
const trouble = (says, more = {}) => Object.assign(new Error(says), { says, ...more });
export const tubeUrl = id => `tube:${tubeOf(id)}`, isTubeUrl = url => !!url?.startsWith('tube:');

// YouTube's own tool for its player. It is fetched when the first video needs it, and once more when that failed.
let tool = null;
function api() {
  return tool ||= new Promise((ok, no) => {
    if (window.YT?.Player) return ok(window.YT); const s = document.createElement('script'); let t = null;
    const lost = () => { clearTimeout(t); s.remove(); tool = null; if (!window.YT?.Player) window.YT = window.YTConfig = undefined; /* they can't be deleted, and while they are there YouTube thinks that it is still loading */ no(trouble('YouTube can’t be reached. Check the internet', { away: true })); };
    window.onYouTubeIframeAPIReady = () => { clearTimeout(t); ok(window.YT); }; t = setTimeout(lost, 12000); s.src = `${HOME}/iframe_api`; s.onerror = lost; document.head.append(s);
  });
}

export class Tube extends EventTarget {
  // box: where its picture goes. It fills it. touch: where the browser wants a touch on the picture itself before it plays, that touch reaches YouTube.
  constructor(box, touch = false) {
    super(); this.box = box; this.touch = touch; this.y = this.frame = this.url = null; this.turn = 0; this.loud = 1; this.deaf = false; this.sent = {}; this.error = null; this.plain();
    this.beat = setInterval(() => this.tick(), 100);
  }
  get web() { return true; } // its sound can't be led to another output
  // As if nothing had happened yet. want: the place that was asked for, until YouTube is there. goes: it should play.
  plain() { this.want = 0; this.wantAt = 0; this.goes = this.over = this.began = this.heard = false; this.state = -1; this.long = 0; this.asks = null; this.stood = 0; this.last = 0; this.halts = this.blocked = this.rests = false; } // rests: it really stands still since the last Pause. halts: Pause is on its way. blocked: the browser didn't let it begin

  // ---- which video ----
  get src() { return this.url || ''; }
  set src(url) { this.drop(); this.url = url; this.error = null; this.plain(); this.build(url.slice(5), this.turn); }
  getAttribute(name) { return name === 'src' ? this.url : null; }
  removeAttribute(name) { if (name === 'src') this.drop(); }
  load() {}
  drop() { this.turn++; this.answer(new DOMException('Another one came', 'AbortError')); try { this.y?.destroy?.(); } catch { /* it wasn't there yet */ } this.frame?.remove(); this.y = this.frame = this.url = null; this.sent = {}; this.ready = null; this.cued = undefined; this.plain(); }
  close() { this.drop(); clearInterval(this.beat); }
  build(video, turn) {
    const here = () => turn === this.turn; let done, bad; this.ready = new Promise((ok, no) => { done = ok; bad = no; }); this.ready.catch(() => {});
    const fails = error => { if (here()) { bad(error); this.fail(error); } }, late = setTimeout(() => fails(trouble('YouTube doesn’t answer. Check the internet', { away: true })), 25000);
    api().then(YT => {
      if (!here()) return clearTimeout(late); const f = this.frame = document.createElement('iframe'), q = new URLSearchParams({ enablejsapi: 1, origin: location.origin, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, autoplay: 0 });
      Object.assign(f, { src: `${HOME}/embed/${video}?${q}`, allow: 'autoplay; encrypted-media', referrerPolicy: 'strict-origin-when-cross-origin', tabIndex: -1, title: 'YouTube' }); this.box.append(f);
      this.y = new YT.Player(f, { events: {
        onReady: () => { if (!here()) return; clearTimeout(late); this.cued = this.want; if (this.want) this.call('cueVideoById', { videoId: video, startSeconds: this.want }); this.turned(this.y.getPlayerState()); this.sound(); done(); },
        onStateChange: e => here() && this.turned(e.data), onError: e => { if (!here()) return; clearTimeout(late); fails(REFUSED[e.data] ? trouble('YouTube doesn’t let this video play here. Choose another one', { refused: true, code: e.data }) : trouble('YouTube couldn’t play this video. Press Play again', { code: e.data })); },
        onAutoplayBlocked: () => { if (!here()) return; this.blocked = this.touch; this.answer(new DOMException('Sound is not allowed yet', 'NotAllowedError')); } } });
    }, error => { clearTimeout(late); fails(error); });
  }
  fail(error) { this.error = error; this.goes = false; this.answer(error); this.dispatchEvent(new Event('error')); }
  // What play() promised.
  answer(error = null) { const a = this.asks; this.asks = null; if (!a) return; clearTimeout(a.timer); if (error) { a.no(error); if (error.name === 'NotAllowedError') this.goes = false; } else { this.heard = true; this.sound(); a.ok(); } }

  // ---- what YouTube says ----
  turned(state) {
    const was = this.state; this.state = state; this.stateAt = performance.now();
    if (state === GOES) { if (this.blocked) { this.blocked = false; this.goes = this.heard = true; } if (!this.goes) { if (this.rests && this.began && performance.now() - this.stood > 600 && !this.seeking) this.dispatchEvent(new Event('taken')); if (!this.goes) return this.call('pauseVideo'); } this.began = true; this.rests = false; this.measure(); this.sent = {}; this.answer(); this.sound(); this.dispatchEvent(new Event('playing')); } // it came on although nobody wants it now. taken: somebody pressed Play on a keyboard or on headphones, and YouTube took that press
    if (state === STANDS) { this.stood = performance.now(); this.halts = false; this.rests = !this.goes; } if (state === 0) this.finish(); if (state === READY) { this.measure(); this.dispatchEvent(new Event('loadeddata')); if (this.goes) this.call('playVideo'); } // Play that came while it was made ready is forgotten by YouTube
  }
  call(what, ...with_) { if (ORDERS.has(what)) { this.told = performance.now(); this.toldAt = Date.now() / 1000; } try { return this.y?.[what]?.(...with_); } catch { return undefined; } }
  // Right after an order YouTube's tool guesses its place from before it. settled: it has told a newer one, or so many milliseconds are over.
  settled(most) { const passed = performance.now() - (this.told || -1e9), at = this.y?.playerInfo?.currentTimeLastUpdated_; return passed > most || passed > 120 && Number.isFinite(at) && at > this.toldAt + 0.02; }
  // The length in whole seconds is known at once, and the exact one when it plays.
  measure() { const long = this.call('getDuration') || 0; if (long && Math.abs(long - this.long) > 0.02) { this.long = long; this.dispatchEvent(new Event('durationchange')); } }
  finish() { if (this.over) return; this.want = this.last = this.duration; this.wantAt = 0; this.over = true; this.goes = false; if (this.state === GOES || this.state === LOADS) this.call('pauseVideo'); this.dispatchEvent(new Event('ended')); }
  tick() {
    if (!this.y || !this.ready) return; const now = performance.now(), waits = this.blocked || this.goes && this.state !== GOES && now - (this.askedAt || now) > 2500; if (this.frame && this.waits !== waits) { this.waits = waits; this.frame.style.pointerEvents = waits ? 'auto' : ''; } // an ad may be there, with a button to skip it. Otherwise a press on the picture belongs to the page
    if (this.goes && this.state === GOES) { this.measure(); if (this.long && !this.seeking && this.currentTime >= this.duration) return this.finish(); }
    if (this.halts && this.goes && this.state === GOES && now - this.stood > 700) { this.halts = false; this.answer(); } // Pause and Play came so fast that it never stopped
    if (this.goes && this.began && this.state === STANDS && !this.asks && !this.seeking && now - this.stood > 500) { this.stood = now + 2000; this.dispatchEvent(new Event('taken')); } // somebody pressed Pause on a keyboard
  }

  // ---- where it is ----
  get duration() { return this.long ? Math.max(0.5, this.long - LAST) : NaN; }
  get seeking() {
    if (!this.wantAt) return false; const at = this.call('getCurrentTime') ?? -9, near = Math.abs(at - this.want) < 1.2 || at > this.want && at - this.want < 3, long = performance.now() - this.wantAt;
    if (near && this.state !== LOADS && long > 150 || long > 15000) this.wantAt = 0; return !!this.wantAt;
  }
  get currentTime() {
    if (this.over || !this.began || this.seeking) return this.want; const at = this.call('getCurrentTime') ?? this.want, top = this.duration || Infinity;
    if (at < this.last && this.last - at < 0.6) return this.last; return this.last = Math.min(at, top); // YouTube tells it a few times in a second, and between them it is guessed, so it never goes back a little
  }
  set currentTime(to) {
    to = Math.max(0, Number(to) || 0); this.over = false; this.want = this.last = to; if (!this.y || !this.began && this.state !== READY && this.cued === undefined) return;
    if (this.began) { this.wantAt = performance.now(); return this.call('seekTo', to, true); }
    if (this.cued !== to && !this.goes) { this.cued = to; this.call('cueVideoById', { videoId: this.url.slice(5), startSeconds: to }); } else if (this.goes) { this.wantAt = performance.now(); this.call('seekTo', to, true); } // before it has played, moving would start it
  }
  get buffered() { const end = (this.call('getVideoLoadedFraction') || 0) * (this.long || 0); return { length: 1, start: () => 0, end: () => end }; }
  get readyState() { return this.error || !this.y ? 0 : this.began ? this.state === LOADS || this.seeking ? 2 : 4 : this.state === READY ? 4 : 0; }
  get networkState() { return this.url ? this.state === LOADS ? 2 : 1 : 0; }
  get videoWidth() { return this.began ? 1920 : 0; } get videoHeight() { return this.began ? 1080 : 0; }

  // ---- Play and Pause ----
  get paused() { return !this.goes; }
  get ended() { return this.over; }
  // It has begun when the picture moves. A video can have an ad before it, and YouTube doesn't say so. So after a few seconds without a picture it counts as begun too, and guests see what YouTube shows.
  async play() {
    if (!this.url) throw new DOMException('Nothing to play', 'AbortError'); if (this.over) this.currentTime = 0; const { turn } = this; this.goes = true; this.blocked = false; this.askedAt = performance.now(); this.answer(new DOMException('Asked again', 'AbortError'));
    const asked = new Promise((ok, no) => { this.asks = { ok, no, timer: null }; }), mine = this.asks; asked.catch(() => {});
    this.ready.then(async () => {
      if (turn !== this.turn || this.asks !== mine) return; this.call('playVideo'); if (this.state === GOES && !this.halts) return this.answer();
      mine.timer = setTimeout(() => this.asks === mine && this.answer(), this.began ? 8000 : 4500); // the second time there is no ad, so it is only slow
    }, error => this.asks === mine && this.answer(error)); return asked;
  }
  pause() { const was = this.goes; this.goes = false; if (was) this.rests = this.state === STANDS; this.answer(new DOMException('Paused', 'AbortError')); if (was && this.y) { this.stood = performance.now(); this.halts = this.state === GOES; this.call('pauseVideo'); } }

  // ---- how loud it is ----
  // Until its picture is there nobody hears it either.
  get volume() { return this.loud; }
  set volume(v) { this.loud = Math.min(1, Math.max(0, Number(v) || 0)); this.sound(); }
  get muted() { return this.deaf; }
  set muted(on) { this.deaf = !!on; this.sound(); }
  sound() {
    if (!this.y?.setVolume) return; const off = this.deaf || !this.heard || !this.loud, to = Math.round(this.loud * 100);
    if (this.sent.off !== off) { this.sent.off = off; this.call(off ? 'mute' : 'unMute'); } if (this.sent.to !== to) { this.sent.to = to; this.call('setVolume', to); }
  }
}

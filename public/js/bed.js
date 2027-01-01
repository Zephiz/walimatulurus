import { evenOf, isTube } from './logic.js';
import { isOut, through } from './out.js';
import { Tube, isTubeUrl } from './tube.js';
// One background: what guests hear and see while no item is on, and after Pause. It goes round until something is played.
// Its songs have their own sound, so they are never in the way of the items. Its photos change slowly. A video is silent when there are songs, and without songs its own sound is heard.
const EACH = 8000; // how long one of several photos stays
const wait = ms => new Promise(ok => setTimeout(ok, ms));
// How quiet it is in this moment, on the way from one level to another. Into a speech and out of it, it arrives at till, a time. Without that it follows a slider quickly.
export const nearer = (from, to, step, now, till) => from === to ? to : till !== null ? now >= till ? to : from + (to - from) * step * 1000 / (till - now + step * 1000) : to > from ? Math.min(to, from + step * 1.3) : Math.max(to, from - step * 1.3);
// The full video has arrived on this device while guests see its lighter copy, without sound. It gets ready behind it, at the same second, and then takes its place.
// make: what every video here needs. still: whether it is wanted yet. take: it is the one now.
export async function finer(old, url, make, still, take) {
  const el = make(old.cloneNode()), drop = x => { x.pause(); x.remove(); x.removeAttribute('src'); x.load(); }, until = async (ok, ms) => { for (const from = performance.now(); !ok(); await wait(30)) if (el.error || !still() || performance.now() - from > ms) return false; return still(); };
  el.muted = el.loop = true; el.src = url; old.before(el); const can = () => !el.seeking && el.readyState > 2;
  if (!await until(() => el.readyState > 0, 10000)) return drop(el), false;
  const to = el.currentTime = (old.currentTime + 0.5) % (el.duration || 1); if (!await until(can, 10000)) return drop(el), false;
  if (!old.paused) { await until(() => old.paused || old.currentTime >= to - 0.03, 800); await el.play().catch(() => {}); if (!await until(can, 3000)) return drop(el), false; }
  if (!still()) return drop(el), false; take(el); drop(old); return true;
}

export class Bed {
  // box: its picture, behind everything else. source: the address of a file. say: something changed. begins: the second where a video begins. places: where each background was, so it goes on from there.
  constructor({ box, source, say, places = new Map(), allow = 'Click once on the projector window to allow sound', fixed = false, begins = () => 0 }) {
    this.begins = begins; this.allow = allow; this.fixed = fixed; this.source = source; this.say = say; this.places = places; this.audio = through(new Audio()); this.audio.preload = 'auto';
    this.box = box; box.innerHTML = '<video playsinline loop muted preload="auto" disablepictureinpicture></video><img alt=""><img alt=""><div class="tubeSong"></div>'; this.images = [...box.querySelectorAll('img')]; this.tubeBox = box.querySelector('.tubeSong'); this.tube = null; this.waitingYt = false; this.holdAt = 0; this.ytPos = 0; this.stillAt = 0; this.stalled = false; this.stallProblem = '';
    this.wire = el => { through(el); el.addEventListener('error', () => { if (el !== this.video || !el.getAttribute('src')) return; if (isOut(el.error)) return this.again(el); this.bad.set(this.film, performance.now()); if (this.own && this.on) this.failed(); this.picture(); }); el.addEventListener('loadeddata', () => { if (el === this.video) this.say(); }); return el; }; this.video = this.wire(box.querySelector('video')); this.video.muted = true;
    this.bg = null; this.own = false; this.songs = []; this.files = {}; this.gone = () => true; this.volume = 0.6; this.bad = new Map(); this.shown = false; this.film = null; this.photo = null; this.face = 0; this.look = 0; this.turn = 0; this.urls = new Map(); this.far = false; this.dry = this.swapped = 0; this.open = 1; this.takes = 0; this.songTime = 1; this.seekTime = 0.3; this.showTime = 0.8; this.hop = null; this.away = this.cue = this.getting = null; this.still(); // far: its video comes from the internet. dry: since when that isn't fast enough. away: the files that aren't on this device. cue: { id, at }, where a song that isn't heard yet has to begin. getting: { id } of the song that is being fetched
    this.audio.addEventListener('ended', () => this.on && !this.own && this.next()); this.audio.addEventListener('error', () => this.audio.getAttribute('src') && !this.own && (isOut(this.audio.error) ? this.again(this.audio) : this.failed()));
  }
  // hush: Mute, for the background alone. It plays on, and goes away and comes back in a moment.
  hush(on, seconds = 0) { this.mute = on; this.takes = seconds; if (!seconds || this.level < 0.03) this.open = on ? 0 : 1; this.volumes(); }
  still() { this.on = this.wanted = this.going = false; this.level = 0; this.ramp = this.hop = null; this.duck = 1; this.stalled = false; this.problem = null; }
  get media() { return this.own ? this.video : this.tube || this.audio; }
  shutTube() { this.tube?.close(); this.tube = null; this.waitingYt = false; }
  get heard() { return this.own && (this.on || this.level > 0 && !!this.ramp); } // the sound of its video
  // Is there something to hear, or to see?
  get sounds() { return this.own ? !!this.film : this.songs.length > 0; }
  get coming() { return !!this.film || !!this.loading; } // a picture is on its way
  get pictured() { return this.film ? this.video.readyState > 1 && this.video.videoWidth > 0 : !!this.photo; }
  get id() { return this.own ? this.film : this.song; }
  get name() { return this.on && this.id && this.files[this.id]?.name || null; }
  // The song that is on, or that comes when the background does. wish: the one that somebody chose, until it begins.
  get up() { if (this.own || !this.bg) return null; const was = this.places.get(this.bg.id)?.id; return this.wish || (this.getting && this.songs.includes(this.getting.id) ? this.getting.id : this.song && this.songs.includes(this.song) ? this.song : this.songs.includes(was) ? was : this.pick(this.song)); }
  // Where the song that is up is now, or where it begins the next time, and how long it is.
  get at() {
    if (this.hop) return this.hop.at; if (this.own) return this.video.currentTime || 0; const id = this.up; if (!id) return 0; if (this.cue?.id === id) return this.cue.at; if (this.here(id)) return this.media.currentTime;
    const was = !this.wish && !this.song && this.places.get(this.bg.id); return was && was.id === id ? was.at : 0;
  }
  get long() { const { media } = this, id = this.own ? this.film : this.up; return (this.own || this.here(id)) && Number.isFinite(media.duration) ? media.duration : id && this.files[id]?.duration || 0; }
  here(id) { const m = this.media; return !!id && !this.wish && !this.getting && id === this.song && !!m.getAttribute('src') && !m.ended && !m.error; }
  get using() { return [this.song, this.film, this.photo].filter(Boolean); }

  // Another background comes in here. The one that was here is remembered.
  take(bg, files, missing) {
    if (bg?.id !== this.bg?.id) { if (this.bg && this.up && (this.cue || this.song)) this.places.set(this.bg.id, { id: this.up, at: this.at }); this.cue = null; this.empty(); this.clear(); this.still(); this.wish = null; this.box.classList.remove('on'); this.shown = false; this.bg = null; }
    this.set(bg, files, missing);
  }
  // What is in it can change while it plays. The song that is on is played to its end.
  set(bg, files, missing) {
    const own = !!bg?.video && !bg.songs.length, due = !!this.bg && this.wanted; if (own !== this.own && this.bg) { if (own) this.empty(); this.still(); this.turn++; }
    this.bg = bg; this.own = own; this.files = files; this.gone = id => !files[id] || missing.has(id); this.volume = bg?.volume ?? 0.6; this.songs = (bg?.songs || []).filter(id => !this.gone(id));
    if (!this.songs.includes(this.wish)) this.wish = null; if (!this.songs.includes(this.cue?.id)) this.cue = null; if (!bg || !bg.songs.length && !own) this.problem = null; if (this.song && !bg?.songs.includes(this.song) && !this.on) this.empty();
    this.picture(); if (due) { this.wanted = true; if (!this.on && this.sounds && this.usable(this.own ? this.film : this.pick(this.song))) this.start(1.5); }
  }

  // ---- what guests see ----
  // It is here, but only its own window decides whether it is seen: an item with a picture lies over it.
  show(on) { this.shown = !!on; this.box.classList.toggle('on', this.shown && this.pictured); }
  clear() { this.look++; this.film = this.photo = this.loading = null; this.video.pause(); if (this.video.getAttribute('src')) { this.video.removeAttribute('src'); this.video.load(); } for (const img of this.images) { img.removeAttribute('src'); img.classList.remove('on'); } for (const url of this.urls.values()) URL.revokeObjectURL(url); this.urls.clear(); }
  // The video is stopped, because the internet is too slow for it.
  get stands() { return !!this.dry && performance.now() - this.dry > 700; }
  usable(id) { return !!id && !this.gone(id) && !(performance.now() - this.bad.get(id) < 60000); }
  get photos() { return (this.bg?.photos || []).filter(id => this.usable(id)); }
  async picture(at = 0) {
    const film = this.usable(this.bg?.video) ? this.bg.video : null, turn = this.look;
    if (film !== this.film) {
      this.clear(); if (film) { this.film = film; const now = this.look, url = await this.source(this.files[film]).catch(() => null); if (now !== this.look) { if (url) URL.revokeObjectURL(url); return; } if (url) { this.urls.set(film, url); this.far = url.startsWith('/'); this.video.src = url; if (at ||= this.begins(film)) this.video.currentTime = at; } else { this.bad.set(film, performance.now()); this.film = null; } }
    }
    if (!film) { const list = this.photos; if (!list.length) { if (this.photo && turn === this.look) this.clear(); } else if (!list.includes(this.photo)) await this.turnTo(list[0]); }
    this.show(this.shown); this.say();
  }
  // The same while guests see it. One with its own sound waits until it isn't seen.
  async refine() {
    this.refines = true; const { film, look } = this, still = () => look === this.look && film === this.film && !this.heard, url = await this.source(this.files[film]).catch(() => null), here = !!url && !url.startsWith('/');
    const took = here && still() && await finer(this.video, url, this.wire, still, el => { this.video = el; this.urls.set(film, url); this.far = false; }).catch(() => false); if (here && !took) URL.revokeObjectURL(url); this.refines = false;
  }
  async turnTo(id) {
    const now = ++this.look; this.loading = id; const url = this.urls.get(id) || await this.source(this.files[id]).catch(() => null); if (now !== this.look) { if (url && this.urls.get(id) !== url) URL.revokeObjectURL(url); return; }
    const img = this.images[this.photo ? 1 - this.face : this.face]; let ok = !!url; if (url) { this.urls.set(id, url); img.src = url; await img.decode().catch(() => { ok = false; }); } if (now !== this.look) return;
    this.loading = null; if (!ok) { this.bad.set(id, performance.now()); return this.photo ? undefined : this.picture(); }
    // The first one comes together with its background.
    if (this.photo) { this.face = 1 - this.face; this.box.style.setProperty('--turns', `${this.showTime}s`); } else this.box.style.removeProperty('--turns'); this.photo = id; this.photoAt = performance.now(); this.images.forEach((el, i) => el.classList.toggle('on', i === this.face)); this.show(this.shown); this.say();
    for (const [old, u] of this.urls) if (![id, this.last].includes(old)) { URL.revokeObjectURL(u); this.urls.delete(old); } this.last = id;
  }

  // ---- what guests hear ----
  empty() { this.turn++; this.hop = null; this.audio.pause(); if (this.audio.getAttribute('src')) { this.audio.removeAttribute('src'); this.audio.load(); } this.shutTube(); if (this.url) URL.revokeObjectURL(this.url); this.url = this.song = this.getting = null; this.stalled = false; }
  // hop: another second of the song that is on, that comes when it is silent. Something else comes first: then at once.
  fade(to, seconds, done, hop = null) {
    const { hop: old } = this; this.hop = hop; if (old && !hop) this.media.currentTime = old.at; this.going = false; if (this.fixed) this.media.muted = !to; this.ramp = { from: this.level, to, start: performance.now(), ms: Math.max(1, seconds * 1000), done };
  }
  // It goes on where it was the last time, so guests don't hear the same beginning after each item.
  async start(seconds = 3) {
    this.wanted = true; if (this.on) return; if (!this.sounds) { if (this.bg?.songs.length || this.own) { this.problem = 'The background can’t play'; this.say(); } return; } this.on = true; this.problem = null; const turn = ++this.turn; this.say();
    if (this.own) { if (!this.ramp) this.level = 0; this.volumes(); for (let i = 0; i < 100 && turn === this.turn && !this.video.getAttribute('src'); i++) await wait(50); if (turn === this.turn && await this.play(turn)) this.fade(1, seconds); return; }
    if (this.wish) { this.on = true; return this.change(seconds); }
    if (this.song && this.media.getAttribute('src') && !this.media.ended && !this.media.error) { if (await this.play(turn)) this.fade(1, seconds); return; }
    this.level = 0; const was = this.places.get(this.bg?.id), back = was && this.songs.includes(was.id) && !this.song; if (await this.load(back ? was.id : this.pick(this.song), turn, back ? was.at : 0)) this.fade(1, seconds);
  }
  // Another song of this background. When it is heard, the one that is on goes away softly first. Else it is the first one the next time.
  go(id) { if (this.own || !this.songs.includes(id)) return; this.bad.delete(id); this.wish = id; this.cue = null; if (this.on && !this.going) this.change(this.songTime); this.say(); }
  skip() { this.go(this.pick(this.up)); }
  // Another second of the song that is up. One that isn't heard yet begins there.
  moveTo(at) {
    const { long } = this, id = this.up; if (!long) return; at = Math.max(0, Math.min(long - 0.5, Number(at) || 0));
    if (!this.own && !this.here(id)) this.cue = { id, at }; else if (this.hop) this.hop.at = at; else if (!this.on || this.going || this.level < 0.03 || this.fixed) this.media.currentTime = at;
    else { const hop = { at }; this.fade(0, this.seekTime, () => { if (this.hop === hop) this.media.currentTime = hop.at; this.hop = null; if (this.on) this.fade(1, this.seekTime); }, hop); } this.say();
  }
  change(seconds) {
    this.turn++; this.fade(0, this.level > 0.03 ? this.songTime : 0, () => { this.going = false; const id = this.wish || this.pick(this.song); this.wish = null; if (!this.on) return; this.level = 0; this.load(id, ++this.turn).then(ok => ok && !this.going && this.fade(1, seconds)); }); this.going = true; // pressed again meanwhile: it takes the newest one
  }
  stop(seconds = 1.5) {
    this.wanted = false; if (!this.on) return; this.on = false; const turn = ++this.turn, { own } = this;
    this.fade(0, seconds, () => { if (turn === this.turn && !own) this.media.pause(); }); this.say();
  }
  // Every background begins with its first song again. What is still heard goes away softly first.
  rewind() {
    this.places.clear(); this.wish = this.cue = null; this.wanted = false; const first = () => { if (this.own) this.video.currentTime = 0; else this.empty(); this.say(); };
    if (!this.on && this.level < 0.03) return first(); this.on = false; const turn = ++this.turn; this.fade(0, 1, () => { if (turn === this.turn) first(); }); this.say();
  }
  // It is still going away, and has to be gone soon. Says if somebody has to wait for that.
  hurry() { const r = this.ramp; if (this.on || !r || this.level < 0.03) return false; if (r.start + r.ms - performance.now() > 300) this.fade(0, 0.3, r.done); return true; }
  // The song after this one that can play. One that failed is passed over for a minute.
  pick(after) { const n = this.songs.length, at = this.songs.indexOf(after); for (let i = 1; i <= n; i++) { const id = this.songs[(at + i + n) % n]; if (this.usable(id)) return id; } return null; }
  async load(id, turn, at = 0) {
    if (!id) { this.on = false; this.empty(); this.problem = this.songs.length ? this.songs.some(x => isTube(x)) ? 'YouTube background songs couldn’t play — check the internet, or download them as MP3' : 'The background can’t play' : null; this.say(); return false; }
    const get = this.getting = { id }, url = await this.source(this.files[id]).catch(() => null); if (this.getting === get) this.getting = null; if (turn !== this.turn) { if (url && !isTubeUrl(url)) URL.revokeObjectURL(url); return false; }
    if (this.url) URL.revokeObjectURL(this.url); this.hop = null; this.url = url; this.song = id; this.even = null; if (this.cue?.id === id) ({ at } = this.cue); this.cue = null; this.stalled = false;
    if (!url) { this.failed(); return false; }
    if (isTubeUrl(url)) {
      // A YouTube song plays in its own frame of sound only; its picture never lies in the background.
      this.audio.pause(); if (this.audio.getAttribute('src')) { this.audio.removeAttribute('src'); this.audio.load(); }
      this.shutTube(); this.ytPos = at; this.stillAt = performance.now();
      const t = this.tube = new Tube(this.tubeBox);
      t.addEventListener('error', () => { if (t === this.tube && this.on && !this.own) this.failed(); }); t.addEventListener('ended', () => { if (t === this.tube && this.on && !this.own) this.next(); });
      this.waitingYt = true; t.src = url; t.muted = true; t.volume = 0; if (at) t.currentTime = at; return this.play(turn);
    }
    this.shutTube(); this.audio.src = url; if (at) this.audio.currentTime = at; return this.play(turn);
  }
  async play(turn) {
    const { media, own } = this; if (own) media.muted = false;
    try {
      await media.play(); if (turn !== this.turn) { if (!this.on && !own) media.pause(); return false; } // it was stopped while it began
      if (media === this.tube && media) {
        // Tube's play() also answers after a timer while an ad or loading still runs: nothing rises until the song itself is in YouTube's playing state.
        // Mute stays on (not only volume 0) so the timer answering inside Tube never un-mutes an ad, and tick() keeps it at 0 while waitingYt is on.
        const t = media, from = performance.now(); t.muted = true; t.volume = 0;
        while (!t.began) {
          if (t !== this.tube || turn !== this.turn) { if (t === this.tube && !this.on) t.pause(); return false; }
          if (!this.on || t.error) { t.pause(); return false; }
          if (performance.now() - from > 45000) { this.failed(); return false; }
          t.muted = true; t.volume = 0; await wait(100);
        }
        if (turn !== this.turn || t !== this.tube) return false; this.waitingYt = false; t.muted = false; this.ytPos = t.currentTime; this.stillAt = performance.now(); this.volumes();
      }
      this.stalled = false; this.problem = null; this.say(); return true;
    }
    catch (error) { if (turn !== this.turn || error?.name === 'AbortError') return false; if (own) media.muted = true; if (error?.name === 'NotAllowedError') { this.on = false; this.problem = this.allow; this.say(); return false; } this.failed(); return false; }
  }
  // The speakers went away for a moment. The same song or video goes on from the same second.
  again(media) {
    const at = media.currentTime, src = media.getAttribute('src'); setTimeout(() => {
      if (media.getAttribute('src') !== src) return; media.load(); media.currentTime = at; if (media === this.audio && this.on) media.play().catch(error => error?.name === 'AbortError' || isOut(media.error) || this.failed()); if (this.on && media === this.media && this.level < 1 && !this.ramp) this.fade(1, 1);
    }, 500); // the video is started by tick()
  }
  next() {
    if (this.going) return; const id = this.pick(this.song); if (id === this.song) { this.media.currentTime = 0; this.play(this.turn); return; }
    // MP3s go straight on at the same level. A YouTube song has to pass any ad in silence first, so it begins at 0 and fades back in once its music starts.
    if (isTube(id)) { const keep = this.level || 1, turn = ++this.turn; this.level = 0; this.load(id, turn).then(ok => { if (ok && this.on && turn === this.turn && !this.going) this.fade(keep, 0.5); }); return; }
    this.load(id, ++this.turn);
  }
  failed() {
    if (!this.on || this.failing || isOut(this.media.error)) return; this.bad.set(this.id, performance.now()); this.stalled = false; if (this.own) { this.still(); this.problem = 'The background can’t play'; return this.say(); }
    this.failing = true; setTimeout(() => { this.failing = false; if (this.on && !this.going) { const turn = ++this.turn; this.level = 0; this.load(this.pick(this.song), turn).then(ok => ok && this.level < 1 && this.fade(1, 2)); } }, 500);
  }
  // How much softer this song has to be, so that all are equally loud. It stays the same while guests hear it.
  evened() { const { id } = this; if (this.even?.id !== id || this.level < 0.03) this.even = { id, by: evenOf(this.files[id]) }; return this.even.by; }
  volumes(master = this.master ?? 1) { this.master = master; const { media } = this, v = this.waitingYt ? 0 : Math.min(1, Math.max(0, this.open * this.volume * master * this.level * this.duck * this.evened())); if (media.volume !== v) media.volume = v; }
  // master: 0 for a layer that only shows a picture. loud: 1, or something else while somebody speaks. open: guests can see it now.
  tick(now, step, master, loud, open, till = null) {
    const heardTo = this.mute ? 0 : 1; if (this.open !== heardTo) this.open = this.takes ? heardTo ? Math.min(1, this.open + step / this.takes) : Math.max(0, this.open - step / this.takes) : heardTo;
    const r = this.ramp, wanted = this.on ? loud : this.duck; if (r) { const t = Math.min(1, (now - r.start) / r.ms); this.level = r.from + (r.to - r.from) * t; if (t === 1) { this.ramp = null; r.done?.(); } }
    this.duck = nearer(this.duck, wanted, step, now, till);
    this.volumes(master); this.holdTube(now); this.watchSong(now); const { heard } = this, run = heard || open && this.shown; // starting it also makes a browser that saves data fetch it
    if (this.film && this.video.getAttribute('src')) { if (!heard && !this.video.muted) this.video.muted = true; if (run && this.video.paused && !this.trying) { this.trying = true; this.video.play().catch(() => {}).finally(() => setTimeout(() => { this.trying = false; }, 500)); } else if (!run && !this.video.paused) this.video.pause(); }
    this.dry = run && this.film && this.far && this.video.getAttribute('src') && this.video.readyState < 3 ? this.dry || now : 0;
    if (this.film && this.far && this.away && !this.away.has(this.film) && now - this.swapped > 10000) { if (!run || this.stands) { this.swapped = now; const at = this.video.currentTime; this.clear(); this.picture(at); } else if (!heard && !this.refines && this.pictured) { this.swapped = now; this.refine(); } } // it has arrived on this device: from now on without the internet
    if (this.shown && this.film && this.pictured && !this.box.classList.contains('on')) this.box.classList.add('on');
    const list = open && this.shown && !this.film && !this.loading && this.photo && now - this.photoAt > EACH ? this.photos : []; if (list.length > 1) this.turnTo(list[(list.indexOf(this.photo) + 1) % list.length]);
  }
  // While a YouTube background song has not reached its music yet, keep YouTube's own mute and volume at 0 against tick(), timers and YouTube's ad slot itself.
  holdTube(now) {
    if (!this.waitingYt) return; const t = this.tube; if (!t) return;
    t.muted = true; t.volume = 0;
    if (t.y && (now - this.holdAt > 800 || !t.sent || t.sent.off !== true || t.sent.to !== 0)) { t.sent = {}; t.sound(); this.holdAt = now; }
  }
  // A YouTube song that stops moving while it should be heard: say so after a moment, and go on to another song when it doesn't come back. Items do the same in watchTube.
  watchSong(now) {
    const t = this.tube;
    if (!t || !this.on || this.going || this.mute || !t.began || t.seeking || t.ended || t.error) { if (!this.on && this.stalled) { this.stalled = false; if (this.problem === this.stallProblem) this.problem = null; } return; }
    const pos = t.currentTime;
    if (Math.abs(pos - this.ytPos) > 0.1) { this.ytPos = pos; this.stillAt = now; if (this.stalled) { this.stalled = false; if (this.problem === this.stallProblem) this.problem = null; this.say(); } return; }
    if (!this.stillAt) this.stillAt = now;
    const still = now - this.stillAt, limit = navigator.onLine ? 45000 : 8000; // offline a link gives up sooner so songs on this device can play; online a long ad gets its time
    if (still > limit) { this.failed(); return; }
    if (still > 6000 && !this.stalled) { this.stalled = true; this.stallProblem = navigator.onLine ? 'The YouTube background song is waiting — it goes on when it is back, or another song follows' : 'The internet is off — the background moves on to a song on this device'; this.problem = this.stallProblem; this.say(); }
  }
}

// Two layers in one place, so that one display goes over into another. The old one stays until the new one has come in, and an empty place shows what lies behind it.
const COMES = 1300, MOST = 5000; // how long one takes to come in or to go away, and how long the old one waits for the new one
export class Pair {
  constructor(beds) { this.beds = beds; [this.top] = beds; this.free = new Map(beds.map(b => [b, 0])); this.since = this.inAt = 0; this.ready = null; }
  get other() { return this.beds.find(b => b !== this.top); }
  get here() { return this.top.shown && this.top.box.classList.contains('on'); }
  // Nothing behind it can be seen any more.
  get full() { if (!this.here) return false; this.inAt ||= performance.now(); return performance.now() - this.inAt > COMES; }
  // bg: what has to be seen, or null. ready: what is loaded meanwhile, for the press that may come.
  go(bg, ready, files, missing, away) {
    const { top, other } = this; for (const b of this.beds) b.away = away; this.ready = bg || !ready ? null : { bg: ready, files, missing };
    if (bg && top.bg?.id !== bg.id) { this.top = other; other.take(bg, files, missing); other.box.style.zIndex = 1; top.box.style.zIndex = 0; } else if (bg) top.set(bg, files, missing);
    if (!bg) for (const b of this.beds) this.hide(b); else if (top !== this.top || !this.top.shown) { this.since = performance.now(); this.inAt = 0; this.top.show(true); }
    this.settle();
  }
  hide(b) { if (!b.shown) return; this.free.set(b, b.box.classList.contains('on') ? performance.now() + COMES : 0); b.show(false); }
  // Takes the old one away when nobody can see it any more.
  settle() {
    clearTimeout(this.timer); const now = performance.now(), { top, other, ready } = this, later = ms => { this.timer = setTimeout(() => this.settle(), ms); }, free = b => { const left = this.free.get(b) - now; if (left > 0) later(left + 10); return left <= 0; };
    if (top.shown) {
      if (other.shown && !this.full) { if (this.here || now - this.since < MOST) return later(100); this.hide(other); } else if (other.shown) { other.show(false); this.free.set(other, 0); }
      if (free(other) && other.bg) other.take(null, {}, new Set()); return;
    }
    if (!free(top) || !free(other)) return; if (other.bg) other.take(null, {}, new Set()); if (ready || top.bg) top.take(ready?.bg || null, ready?.files || {}, ready?.missing || new Set());
  }
}

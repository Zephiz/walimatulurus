// The big screen's player. It owns the picture, the sound and the running order,
// so the show carries on even if the control window is reloaded or closed.
import { LoopMedia, decodeSong, sound, wakeSound } from './loop-player.js';
import { every } from './beat.js';
import { Bed, Pair, finer, nearer } from './bed.js';
import { Tuner, isLed } from './key.js';
import { Net, ahead } from './net.js';
import { answered, elsewhere, forgotten, original, started, timesOf } from './late.js';
import { isOut, through } from './out.js';
import { Tube, isTubeUrl } from './tube.js';
import { BACKUP, LONG_SONG, after, bedAt, bedOf, bedSpeechOf, canLoop, endAction, endless, evenOf, fileOf, fadesOf, goesRound, holdsBed, isPick, isTube, jumpsOf, lend, mainDisplay, partOf, speechMost, speechOf, photoAt, photoTime, runOf, runWith, titleOf, tracksOf, tracksToPlay, tubeFile, wayOf, partLength, partProblem } from './logic.js';

const STANDS = 800; // so many milliseconds the item may stand still before the other devices wait for it
const wait = ms => new Promise(ok => setTimeout(ok, ms));
// When the sound output fails, the browser reports the error and never answers play(). So the error counts as the answer.
const begin = media => new Promise((ok, no) => { const bad = () => no(media.error || new Error('stopped')); media.addEventListener?.('error', bad, { once: true }); starts(media).then(ok, no).finally(() => media.removeEventListener?.('error', bad)); });
// mutely: this window plays along with another laptop, and the browser doesn't allow its sound yet. Then its picture is there all the same.
// Such a browser lets a muted video play, but no muted song. So a song plays in a video without a picture there. And it is muted before it begins: one that begins at volume 0 is stopped as soon as it gets louder.
let mutely = false; const starts = media => { if (mutely && media.muted === false) media.muted = true; return media.play(); }, voice = () => mutely ? document.createElement('video') : new Audio();

class Slot {
  constructor(root, onError) {
    this.box = root;
    this.box.innerHTML = '<video playsinline disablepictureinpicture></video><img alt=""><img alt=""><canvas hidden></canvas>';
    this.video = this.box.querySelector('video'); this.frozen = this.box.querySelector('canvas'); this.stands = null; this.away = this.bedWas = false; // stands: the second at which Pause was pressed. away: the background is seen instead
    this.images = [...this.box.querySelectorAll('img')];
    this.audio = new Audio(); this.tuner = null;
    this.level = 0; this.ramp = this.jump = this.comes = null; this.urls = new Map(); this.token = 0; this.turn = 0; this.onError = onError; this.tube = null;
    this.watch = el => { through(el); el.preload = 'auto'; el.addEventListener('error', () => { if (el !== this.video && el !== this.audio || !el.getAttribute('src')) return; if (el === this.video && this.film) { this.film = false; this.box.classList.remove('has-picture'); return; } onError(this, el.error); }); return el; }; // film: a video that is only the picture of songs. They play on without it
    this.watch(this.video); this.watch(this.audio); this.clear();
  }
  get media() { return this.loop || this.tube || (this.part?.kind === 'video' ? this.video : this.audio); }
  // A video of YouTube has a player of its own, in front of the place for the others.
  open(url, taken) {
    this.shut(); if (!isTubeUrl(url)) return; const t = this.tube = new Tube(this.box); t.addEventListener('error', () => t === this.tube && this.onError(this, t.error)); t.addEventListener('taken', () => t === this.tube && taken(this));
    t.addEventListener('durationchange', () => { const id = this.part?.video; if (t !== this.tube || !this.files[id]) return; this.files[id].duration = t.duration; this.tracks = tracksToPlay(this.part, this.files); }); // the list knows whole seconds only
  }
  shut() { this.tube?.close(); this.tube = null; }
  clear() {
    this.token++; this.turn++; this.stands = null; this.away = this.bedWas = this.film = this.unseen = false; this.video.loop = false; this.frozen.hidden = true; this.loop?.close(); this.loop = null; this.shut(); this.played = 0;
    for (const el of [this.video, this.audio]) { el.pause(); el.muted = false; if (el.getAttribute('src')) { el.removeAttribute('src'); el.load(); } }
    // One that was played in another key goes through the sound card's own path for good. The next part gets a new one.
    if (isLed(this.audio) || mutely || this.audio.tagName === 'VIDEO') this.audio = this.watch(voice());
    if (isLed(this.video)) { const el = this.watch(this.video.cloneNode()); this.video.replaceWith(el); this.video = el; }
    for (const img of this.images) { img.removeAttribute('src'); img.classList.remove('on'); }
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    this.files = {}; // what the files of this part were when it was loaded. It plays to its end also when they are replaced meanwhile
    this.bad = new Map(); this.deafAt = undefined; this.tries = 0; this.spot = 0; this.place = 0; this.duck = 1; this.changing = false; this.go = this.off = null; this.under = this.held = false; this.seenAt = 0; // held: it is on, and begins when what was heard before has gone. off: takes the one before it away
    this.part = null; this.low = false; this.stopping = false; this.tracks = []; this.track = 0; this.photo = -1; this.face = 0; this.level = 0; this.ramp = this.jump = this.comes = null;
    this.silentTime = 0; this.begins = 0; this.hurried = false; this.box.style.transitionDuration = this.box.style.transitionDelay = '0s'; this.box.classList.remove('on', 'has-picture'); // an empty place is never seen, also not for a moment
  }
  // jump: another place of the item, { at, index, left, go }, that comes as soon as the sound has gone away. comes: the seconds in which it comes in again there.
  // Back to the second at which Pause was pressed. An endless song may have gone back once more while its sound went away.
  stand() { if (this.loop) this.loop.put(this.stands, this.far); else this.media.currentTime = this.stands; }
  // The picture stands still at once, while its sound is still going away.
  freeze() {
    const v = this.video, size = Math.min(1, 1920 / (v.videoWidth || 1)); if (this.part?.kind !== 'video' || v.readyState < 2 || !v.videoWidth) return;
    try { Object.assign(this.frozen, { width: v.videoWidth * size, height: v.videoHeight * size }).getContext('2d').drawImage(v, 0, 0, this.frozen.width, this.frozen.height); this.frozen.hidden = false; } catch { /* then it moves on until the sound has gone */ }
  }
  // Another song comes, from its file. The endless one goes away without a click.
  unloop() { const { loop } = this; if (!loop) return; this.loop = null; loop.pause(); setTimeout(() => loop.close(), 100); }
  thaw() { if (this.frozen.hidden) return; const { token } = this, go = () => { if (token === this.token && this.stands === null) this.frozen.hidden = true; }; if (!this.video.seeking) return go(); this.video.addEventListener('seeked', go, { once: true }); setTimeout(go, 3000); }
}

export class Player extends EventTarget {
  // place: where this device remembers the part. fixed: a page can't change how loud it is here (iPhone), only turn the sound off. allow: what to do when the browser doesn't allow sound yet.
  // covers: an item that says so plays behind the Display. A phone that plays by itself shows it, because nobody else sees that.
  constructor({ stage, source, bytes, net = new Net(), light = () => false, place = 'wedding-show-where', fixed = false, covers = true, allow = 'Click once on the projector window to allow sound' }) {
    super(); this.stage = stage; this.net = net; this.light = light; this.where = place; this.fixed = fixed; this.covers = covers; this.allow = allow;
    this.source = source; this.bytes = bytes; // the address of a file, and what is in it
    this.slots = [...stage.querySelectorAll('.slot')].map(el => new Slot(el, (slot, error) => this.failed(slot, error)));
    this.rest = stage.querySelector('.rest'); this.stills = [...stage.querySelectorAll('.still')]; this.still = null; this.curtain = stage.querySelector('.curtain');
    this.show = null; this.missing = new Set(); this.lent = new Map(); this.refused = new Set(); // lent: videos that are played straight from the search on YouTube, without being in the show. refused: the ones that YouTube doesn't let play here
    this.on = null;         // the slot guests see and hear
    this.leaving = null;    // the slot that is fading away
    this.state = 'waiting'; // waiting, playing, paused
    this.nextId = null; this.plan = null; this.from = null; this.keep = null; this.one = undefined; this.black = this.auto = this.kept = false; this.master = 0.8; this.muted = null; this.gate = null; this.loud = null; // gate: Mute is on its way: { from, start, ms }. muted: how loud it was when somebody turned the sound off. loud: the last level that stood for a second
    this.hushed = this.bedHushed = null; this.quiet = false; // quieter while someone speaks. hushed: how loud the item is then, and bedHushed the background, when it was set during this speech
    this.problem = null; this.undo = null; this.doneIds = []; this.blocked = false; this.run = null; this.lasts = {}; this.times = this.untold = null; // times: how far the planned times have moved this evening
    this.lastDisplays = {}; this.returnAt = null; // A manual choice cancels the return for this pause or stop.
    this.background = true; this.bedAt = 0; this.bedPick = null; this.half = null; // the background, when it may begin by itself, and the one that somebody chose. half: the item that was on when the window was closed
    this.rest.innerHTML = '<img class="display" alt=""><div class="layers"></div><div class="behind"></div><div class="behind"></div>'; this.curtain.innerHTML = '<img class="display" alt=""><div class="layers"></div><div class="layers"></div>'; this.displays = [this.rest, this.curtain].map(x => x.querySelector('.display')); const places = new Map(), low = f => f.type === 'video' && this.small(f.id);
    const rest = [...this.rest.querySelectorAll('.behind')], bedIn = (box, more = {}) => new Bed({ box, source: f => this.source(f, low(f)), say: () => this.changed(), allow, fixed, ...more });
    this.beds = rest.map(box => bedIn(box, { places })); this.bed = this.beds[0]; // two, so that one can go over into the other
    [this.under, this.front, this.films] = [this.rest, ...this.curtain.querySelectorAll('.layers')].map(x => { const box = x === this.rest ? x.querySelector('.layers') : x; box.innerHTML = '<div class="behind"></div><div class="behind"></div>'; return new Pair([...box.children].map(b => bedIn(b, { begins: film => this.filmAt(film) }))); }); this.filmOff = this.face = this.hiddenAt = null; // under and front: the main display when it is a video, behind everything and in front of everything. films: another one that somebody chose, before all of that. face: which one guests see while Display is on
    net.spare.push(() => this.spare); net.runs.push(f => !!this.on && this.streams(this.on) && this.on.tracks[this.on.track]?.id === f.id); net.addEventListener('change', () => { if (this.show) this.prepare(); this.changed(); }); addEventListener('online', () => { this.netAt = performance.now(); this.refused.clear(); });
    this.beat(true);
  }

  beat(on) { this.stopBeat?.(); this.stopBeat = on ? every(50, () => this.tick()) : null; }

  get quiet() { return this.calm; }
  set quiet(on) { if (!!on !== !!this.calm) this.speaks = performance.now() + this.speechTime * 1000; this.calm = !!on; if (!on) this.hushed = this.bedHushed = null; } // speaks: when it has to be as quiet, or as loud, as it should be
  // Under a speech everything goes down to the same level. What is quieter than that already stays as it is.
  // An item: as if the main volume went down to that level. The background: as if its own volume did.
  duckOf() { return !this.quiet || !this.master ? 1 : this.hushed === null ? Math.min(1, speechOf(this.show) / this.master) : this.hushed / this.master; }
  bedDuck(volume) { return !this.quiet || !volume ? 1 : this.bedHushed === null ? Math.min(1, bedSpeechOf(this.show) / volume) : this.bedHushed / volume; }

  // ---- the displays: the main one is what guests see whenever there is nothing else to see, and each can be chosen with Display. An item can have one of its own ----
  // The main one stands behind everything, and once more in front of everything: a picture in both images, a video in both pairs. Another one takes its place only when it is ready.
  async setDisplay() {
    const id = mainDisplay(this.show), file = this.show.files[id], show = (id, url) => { const old = this.display?.url; this.display = id && { id, url }; for (const img of this.displays) if (url) img.src = url; else img.removeAttribute('src'); if (old && old !== url) URL.revokeObjectURL(old); };
    if (!file) return void (this.wants = null, this.display && show(null)); if (this.display?.id === id || file.type !== 'photo' && !this.display) return void (this.wants = null); if (this.wants === id) return; this.wants = id; let url = null;
    if (file.type !== 'photo') { while (this.wants === id && !(this.under.full && this.under.top.film === id && (!this.black || this.front.full && this.front.top.film === id))) await wait(200); if (this.wants === id) { show(null); this.wants = null; } return; } // the picture stays behind the video until that has come in
    try { url = await this.source(file, false); if (!url) throw new Error('missing'); const img = new Image(); img.src = url; await img.decode(); if (this.wants !== id) throw new Error('changed'); show(id, url); this.setFaces(); } catch { if (url && this.display?.url !== url) URL.revokeObjectURL(url); } if (this.wants === id) this.wants = null; // when it can't be shown now, it is tried again the next time the show comes in
  }

  // A display as a silent background: a video that goes round, or a picture.
  faceOf(id) { const f = this.show?.files[id]; return f && !this.missing.has(id) ? { id, video: f.type === 'video' ? id : null, photos: f.type === 'photo' ? [id] : [], songs: [], volume: 0 } : null; }
  // One of the list, or the one of an item that is on.
  canShow(id) { return !!this.faceOf(id) && (this.show.displays.includes(id) || this.slots.some(s => s.part?.face === id)); }
  // What lies in front of the main one is there only while somebody has chosen it. The one that may be pressed for next is loaded before that, but not from the internet: the one of the next item, or a second one.
  setFaces() {
    const list = this.show?.displays || [], files = this.show?.files || {}, main = mainDisplay(this.show), film = files[main]?.type === 'video' ? this.faceOf(main) : null, of = id => id && id !== main ? this.faceOf(id) : null, go = (pair, bg, ready = null) => pair.go(bg, ready, files, this.missing, this.away);
    if (this.face ? !this.canShow(this.face) : this.black) this.face = this.black && [main, ...list].find(id => this.faceOf(id)) || null; this.soon = this.soonFace;
    if (film || !main || this.display?.id === main) { go(this.under, film); go(this.front, film && (this.black || !this.away?.has(main)) ? film : null); } // a video stays until the picture that comes after it is there
    const up = of(this.face); if (up || !this.filmOff) go(this.films, up, [this.soon, ...list].map(of).find(b => b && !this.away?.has(b.id)));
  }
  get soonFace() { const p = this.show && this.covers && this.part(this.nextId); return p && p.cover && p.face || null; }
  // The main one, as a video, is there twice. What guests see goes on from the same second when it comes to the front or goes back.
  meet(a, b) { if (a.film && a.film === b.film && Math.abs(a.video.currentTime - b.video.currentTime) > 0.2) b.video.currentTime = a.video.currentTime; }
  // The second of this video when it is also the picture of the songs that are on, or null. A display with the same video goes on from there, and what is loaded already is used again.
  filmAt(film) { const s = this.on; return film && s?.film && s.part.picture === film ? s.video.currentTime : null; }
  // Display lies over everything, and nothing behind it can be seen. A device that streams shouldn't fetch and unpack two videos at once.
  get hidden() { return this.hiddenAt !== null && performance.now() - this.hiddenAt > this.veil * 1000 + 100; }

  // ---- the show ----
  // A press counts at once. For a few seconds an older saved copy, still on its way, can't undo it.
  hold(what, value) { (this.held ||= new Map()).set(what, { value, at: performance.now() }); }
  async setShow(show, missing, away = new Set()) {
    for (const f of this.lent.values()) lend(show, f);
    if (this.show && speechMost(show) !== speechMost(this.show)) { this.hushed = this.bedHushed = null; for (const k of ['quietTo', 'bedQuiet']) this.held?.delete(k); } // another limit counts at once, also in the middle of a speech
    for (const [k, h] of this.held || []) if (performance.now() - h.at > 3000) this.held.delete(k); else if (k === 'bedVolume') { const b = bedOf(show, h.value.id); if (b) b.volume = h.value.value; } else if (['background', 'quietTo', 'bedQuiet'].includes(k)) show[k] = h.value; else if (show.files[k]) show.files[k].key = h.value;
    const run = runOf(show).id, other = !!this.run && this.run !== run, ids = this.show?.parts.map(p => p.id) || [], at = ids.indexOf(this.lastId); if (at >= 0) this.ahead = ids.slice(at + 1);
    for (const s of this.slots) for (const id of Object.keys(s.files)) if (!show.files[id] && this.show?.files[id]) s.files[id].key = this.show.files[id].key; // a file that was deleted plays on in its key
    // Another event was opened. What plays goes on, and each event goes on where it was. lasts: the last item of the events that aren't open.
    if (other) { this.lasts[this.run] = this.lastId; this.lastId = this.lasts[run] ?? null; delete this.lasts[run]; this.ahead = this.plan = null; if (!isPick(this.from?.id)) this.from = null; if (!isPick(this.nextId)) { this.nextId = null; this.chosen = false; } }
    const main = mainDisplay(show); if (this.black && this.show && this.face === mainDisplay(this.show) && this.face !== main && !(this.auto && this.on?.part?.face)) this.face = main; // another one was made the current one while guests see it
    if (this.show?.id !== show.id) this.lastDisplays = {};
    else if (main !== mainDisplay(this.show)) delete this.lastDisplays[run];
    this.run = run; this.show = show; this.missing = missing; this.away = away; for (const b of this.beds) Object.assign(b, { away, songTime: this.songTime, seekTime: this.seekTime, showTime: this.showTime }); this.stage.style.setProperty('--shows', `${this.showTime}s`); if (show.background !== this.background) this.setBackground(show.background); this.setTheBed(); this.setDisplay(); this.setFaces();
    if (this.plan && !this.part(this.plan)) this.plan = null; const stands = this.part(this.nextId);
    if (!stands || partProblem(stands, show.files, missing)) this.chosen = false; // its only file may have been deleted
    if (!this.chosen && (!stands || partProblem(stands, show.files, missing) || (this.lastId && this.on))) this.nextId = this.planned();
    else if (!this.on && !this.starting && !this.chosen && !this.plan && !this.from && !isPick(this.nextId)) this.nextId = this.lastId ? this.expected() : this.first(); // a new item may stand before the one that is ready. One that somebody chose stays
    this.prune(this.on);
    if (this.on?.part) { // volume, fades and what happens at the end can change while it plays
      const fresh = this.freshen(this.on);
      if (fresh && this.auto && this.black && this.hides(this.on.part) && this.face !== (this.on.part.face || main)) this.setBlack(true, this.on.part.face, true); if (fresh && this.hides(this.on.part) !== !!this.on.hides) { this.on.hides = !this.on.hides; if (this.on.hides) { if ((!this.black || this.on.part.face) && !this.still) this.setBlack(true, this.on.part.face, true); } else if (this.auto) this.setBlack(false); }
      this.volumes(); this.tune(this.on); if (this.on.loop) { const now = this.on.tracks[this.on.track], f = show.files[now?.id]; if (f) this.on.loop.setJumps(jumpsOf(f, show, now)); }
    }
    this.prepare(); this.changed();
  }
  // What an item says now, also when it was changed after Play was pressed.
  freshen({ part }) {
    const now = this.part(part.id); if (!now) return null; for (const k of ['name', 'note', 'volume', 'fadeOut', 'atEnd', 'silent', 'cover', 'face']) part[k] = now[k];
    const alone = endless(now) && canLoop(part); part.ways = alone ? {} : Object.fromEntries(part.songs.map(id => [id, wayOf(now, id)]).filter(([, way]) => way)); if (endless(now) && !alone) part.atEnd = 'stop'; return now;
  }
  // Files that were deleted and are still to come in the item that is on: they don't come any more. The song that is on plays to its end.
  prune(slot) {
    if (!slot?.part || slot.changing) return; const { part } = slot, { files } = this.show, id = slot.tracks[slot.track]?.id, songs = part.songs.filter(x => files[x] || x === id), photos = part.photos.filter(x => files[x]);
    if (songs.length < part.songs.length) { part.songs = songs; slot.tracks = tracksToPlay(part, slot.files); slot.track = Math.max(0, slot.tracks.findIndex(t => t.id === id)); slot.bad.clear(); }
    if (photos.length && photos.length < part.photos.length) { part.photos = photos; slot.photo = -1; }
  }
  // The next part that can really play. A part with a missing file is passed over, and the control screen says so.
  // When the part itself was removed, it is the first one that came after it.
  following(id) { let p = this.show.parts.some(x => x.id === id) ? after(this.show.parts, id) : this.show.parts.find(x => this.ahead?.includes(x.id)); while (p && partProblem(p, this.show.files, this.missing)) p = after(this.show.parts, p.id); return p?.id ?? null; }
  first() { return this.show?.parts.find(p => !partProblem(p, this.show.files, this.missing))?.id ?? null; }
  expected() { if (this.lastId && (this.part(this.lastId) || this.ahead)) return this.following(this.lastId); const p = isPick(this.nextId) ? null : this.part(this.nextId); return p && !partProblem(p, this.show.files, this.missing) ? p.id : this.first(); }
  // The one that was chosen before something from a list came in between.
  planned() { const p = this.part(this.plan); return p && !partProblem(p, this.show.files, this.missing) ? p.id : this.expected(); }
  part(id) { return partOf(this.show, id); }
  lend(file) { const f = tubeFile(file); if (!f) return; this.lent.delete(f.id); this.lent.set(f.id, f); if (this.lent.size > 40) this.lent.delete([...this.lent.keys()].find(id => !this.borrows.some(x => x.id === id))); if (this.show) lend(this.show, f); }
  // The ones that every page has to know by name, and this one again after it was closed.
  get borrows() { return [...new Set([this.on?.part.id, this.leaving?.part?.id, this.starting?.id, this.nextId, this.plan, this.undo?.id, this.from?.id].filter(isPick).map(fileOf))].map(id => this.lent.get(id)).filter(Boolean).map(({ id, name, duration, type }) => ({ id, name, duration, type })); }
  get current() { return this.on?.part || null; }
  get idle() {
    const free = this.slots.filter(s => s !== this.on && s !== this.leaving && !s.hurried);
    return free.find(s => s.part && !s.used) || free[0] || null;
  }

  async url(slot, id) {
    if (slot.urls.has(id)) return slot.urls.get(id);
    const file = this.show.files[id] || slot.files[id]; const token = slot.token;
    const small = this.small(id), url = file && await this.source(file, small); if (file?.type === 'video' && id === slot.part?.video) slot.low = small;
    if (token !== slot.token) return null;
    if (!url) throw new Error('missing');
    if (url.startsWith('/')) this.away?.add(id);
    if (!slot.urls.has(id)) slot.urls.set(id, url);
    return slot.urls.get(id);
  }

  async load(slot, part, at = 0) {
    slot.clear();
    const token = slot.token;
    slot.part = structuredClone(part);
    for (const id of [part.video, part.picture, ...part.songs, ...part.photos]) if (this.show.files[id]) slot.files[id] = { ...this.show.files[id], thumb: null };
    const hurry = new Promise(ok => { slot.go = ok; }); // Play was pressed
    slot.tracks = tracksToPlay(part, slot.files);
    let left = at, index = 0;
    while (index < slot.tracks.length - 1 && left >= slot.tracks[index].to - slot.tracks[index].from) { left -= slot.tracks[index].to - slot.tracks[index].from; index++; }
    slot.track = index; slot.silentTime = at;
    const rolls = part.kind === 'music' && slot.files[part.picture]?.type === 'video'; slot.box.classList.toggle('has-picture', part.kind === 'video' || part.kind === 'photos' || !!part.picture && !rolls);
    slot.ready = (async () => {
      if (part.kind === 'photos') await this.showPhoto(slot, Math.max(0, photoAt(part, slot.files, at)), true);
      if (part.kind === 'music' && part.picture) { const url = await this.url(slot, part.picture).catch(() => null); if (token !== slot.token) return false; if (url && rolls) this.roll(slot, url); else if (url) { slot.images[0].src = url; slot.images[0].classList.add('on'); } else slot.box.classList.remove('has-picture'); } // the song never waits for its picture
      if (this.keyOf(slot, index)) { await this.tuned(slot); if (token !== slot.token) return false; }
      if (slot.tracks.length && !(this.bytes && !mutely && endless(part) && slot.files[slot.tracks[0].id].duration <= LONG_SONG && await this.loadLoop(slot, at, token, hurry))) { if (token === slot.token) await this.loadTrack(slot, index, left); }
      return token === slot.token;
    })();
    slot.ready.catch(() => {});
    return slot.ready;
  }

  // A video as the picture of songs: it goes round without its sound, and nobody sees it before it can be shown.
  roll(slot, url) {
    const { video: v, token } = slot; slot.film = true; v.muted = v.loop = true; v.src = url;
    v.addEventListener('loadeddata', () => { if (token !== slot.token || !slot.film || !v.videoWidth) return; if (slot === this.on && this.still && this.stillAt > slot.startedAt) { slot.under = true; return; } slot.box.classList.add('has-picture'); if (slot === this.on && slot.box.classList.contains('on')) this.dropStill(1); }, { once: true });
  }
  // The full one has arrived on this device meanwhile.
  async refine(slot) {
    slot.refined = performance.now(); const id = slot.part.picture, { token } = slot, still = () => token === slot.token && slot.film, url = await this.source(this.show.files[id] || slot.files[id], false).catch(() => null), here = !!url && !url.startsWith('/');
    const took = here && still() && await finer(slot.video, url, slot.watch, still, el => { slot.video = el; slot.urls.set(id, url); }).catch(() => false); if (here && !took) URL.revokeObjectURL(url);
  }
  // It moves while its songs do, and while it can be seen.
  turns(slot) {
    if (slot === this.on && slot.urls.get(slot.part?.picture)?.startsWith('/') && this.away && !this.away.has(slot.part.picture) && slot.video.readyState > 2 && !(performance.now() - slot.refined < 40000)) this.refine(slot);
    const v = slot.video, runs = !this.hidden && (slot === this.on ? this.state === 'playing' && !slot.held && this.halts !== slot : slot === this.leaving); if (!runs) return v.paused || v.pause(); if (!v.paused || slot.asks || v.readyState < 2) return;
    slot.asks = true; v.play().catch(() => {}).finally(() => { slot.asks = false; });
  }

  // The whole song is kept in memory, so it also plays on when the internet goes. If anything is wrong with it, it repeats in the usual way.
  // Unpacking takes a lot of memory and can't be stopped. So it starts when the choice has stood for a second, one song at a time, or at once when Play is pressed.
  async loadLoop(slot, at, token, hurry) {
    const { id, from, to } = slot.tracks[0], file = slot.files[id], before = this.unpacking; let done; this.unpacking = new Promise(ok => { done = ok; });
    try {
      await Promise.race([Promise.all([wait(1000), before]), hurry]); if (token !== slot.token) return true;
      const song = await decodeSong(await this.bytes(file)); if (token !== slot.token) return true;
      slot.loop = new LoopMedia(song, jumpsOf(file, this.show, { from, to }), { from, to }); slot.loop.currentTime = from + at; slot.loop.volume = this.volumeOf(slot); this.tune(slot); return true;
    } catch (error) { console.warn(error); return false; } finally { done(); }
  }

  // Endless loop was pressed while the song plays from its file. The song is unpacked, and when that is ready it goes on in there, from the same place. Until then nothing is heard of it.
  async intoLoop(slot) {
    const index = slot.track, { token } = slot, track = slot.tracks[index], file = this.show.files[track?.id] || slot.files[track?.id], here = () => token === slot.token && slot === this.on && slot.track === index && !slot.changing && !slot.loop && this.song === 'endless';
    if (mutely || slot.turning || slot.held || !this.bytes || !file || slot.part.kind === 'video' || file.duration > LONG_SONG || performance.now() - (slot.deafAt ?? -99999) < 10000) return;
    const before = this.unpacking; let done, loop = null; slot.turning = true; this.unpacking = new Promise(ok => { done = ok; });
    try {
      await before; if (!here()) return; const song = await decodeSong(await this.bytes(file)); done();
      if (sound().state !== 'running') { await Promise.race([sound().resume(), wait(1200)]); if (sound().state !== 'running') throw new DOMException('Sound is not allowed yet', 'NotAllowedError'); } // before anything changes, so the file simply plays on
      while (here() && (this.state !== 'playing' || slot.media.paused || slot.media.seeking)) await wait(50); if (!here()) return;
      const old = slot.audio, level = old.volume; loop = slot.loop = new LoopMedia(song, jumpsOf(this.show.files[track.id] || file, this.show, track), { from: track.from, to: track.to }); loop.volume = this.volumeOf(slot); this.tune(slot);
      const later = await loop.over(old, 0.08, isLed(old)); await wait(later * 1000); for (let i = 1; i <= 8 && token === slot.token && slot.loop === loop; i++) { old.volume = level * (1 - i / 8); await wait(10); }
      if (token === slot.token && old === slot.audio && slot.loop === loop) { old.pause(); old.removeAttribute('src'); old.load(); }
    } catch (error) { console.warn(error); slot.deafAt = performance.now(); if (loop && slot.loop === loop) { slot.loop = null; loop.close(); } } finally { slot.turning = false; done(); }
  }

  async loadTrack(slot, index, offset = 0) {
    const track = slot.tracks[index]; const url = await this.url(slot, track.id);
    if (!url) return;
    slot.track = index; slot.open(url, s => this.taken(s));
    slot.media.src = url;
    slot.media.currentTime = track.from + offset;
    slot.media.volume = this.volumeOf(slot); this.tune(slot);
  }

  // Another song of the same part, or the same one again.
  async goTrack(slot, index, offset = 0) {
    const turn = ++slot.turn; slot.changing = true; slot.spot = offset; slot.unloop();
    try { await this.loadTrack(slot, index, offset); if (this.state === 'playing' && slot === this.on) await begin(slot.media); }
    catch (error) { if (turn !== slot.turn) return; slot.changing = false; this.failed(slot, error); }
    if (turn === slot.turn) { slot.changing = false; this.stuckSince = 0; if (this.state === 'playing') slot.stands = null; if (slot === this.on) this.prune(slot); this.changed(); }
  }
  // The next song that can play. One that failed is passed over for a minute.
  goodTrack(slot, from, around = false) {
    const all = slot.tracks.map((_, i) => i), good = i => !(performance.now() - slot.bad.get(i) < 60000);
    return [...all.slice(from), ...(around ? all.slice(0, from) : [])].find(good) ?? -1;
  }

  async showPhoto(slot, index, first = false) {
    const id = slot.part?.photos[index];
    if (!id || slot.photo === index) return;
    slot.photo = index;
    const url = await this.url(slot, id).catch(() => null);
    if (!url || slot.photo !== index) return;
    const img = slot.images[first ? slot.face : 1 - slot.face];
    img.src = url;
    await img.decode().catch(() => {});
    if (slot.photo !== index) return;
    if (!first) { slot.face = 1 - slot.face; slot.box.style.setProperty('--turns', `${Math.min(this.showTime, photoTime(slot.part, slot.files) * 0.8)}s`); } // it has come in before the next one comes
    slot.images.forEach((el, i) => el.classList.toggle('on', i === slot.face));
    const nextId = slot.part.photos[(index + 1) % slot.part.photos.length];
    this.url(slot, nextId).then(u => { if (u) { const warm = new Image(); warm.src = u; warm.decode?.().catch(() => {}); } }).catch(() => {});
  }

  // Changes when the part changes, and also when a file it needs was downloaded, so the copy on this laptop is used.
  makeOf(part) { return JSON.stringify([part, [...part.songs, ...part.photos, part.video, part.picture].filter(id => this.away?.has(id)).map(id => id + this.small(id)), endless(part) ? jumpsOf(this.show.files[part.songs[0]], this.show) : 0]); }
  // The smaller copy plays while the internet is weak. A file that is on this device always plays in full.
  small(id) { const f = this.show?.files[id]; return !!f?.small && !!this.away?.has(id) && (this.net.weak || this.light(f)); }
  streams(slot) { return !!slot && !slot.loop && !!slot.urls.get(slot.tracks[slot.track]?.id)?.startsWith('/'); } // the address that plays now decides: the file may have arrived on this device since
  // What plays gets the internet first: has it less than so many seconds loaded ahead? Also while it is paused, because it fills up then.
  short(least) { const s = this.on, far = v => v.getAttribute('src')?.startsWith('/'); return !!s && !s.changing && ((this.streams(s) || s.tube) && ahead(s.media) < least || s.film && !s.video.paused && far(s.video) && ahead(s.video) < least); }
  // The next part gives the internet back when what plays runs short. It is loaded again when there is enough.
  yield(now) {
    const s = this.idle, takes = s?.part && !s.used && !this.starting && !this.shifting && this.streams(s) && s.media.networkState === 2 && ahead(s.media) !== Infinity;
    if (!takes || !this.short(3)) this.shortAt = 0; else if (now - (this.shortAt ||= now) > 1200) { this.shortAt = 0; s.clear(); this.waits = true; }
    if (this.waits && !this.short(8)) this.prepare();
  }
  get spare() { return !this.starting && !this.shifting && !this.short(8); }

  // The video that is on goes to the other quality, or to the copy that has arrived on this device, from the same second: the free place gets ready behind it, and takes over when it moves.
  async shift(slot) {
    const mine = this.shifting = { slot, next: this.idle }, { next } = mine, here = () => this.shifting === mine && this.on === slot && !slot.changing, still = () => this.state !== 'playing' || performance.now() - (this.stuckSince || performance.now()) > 600;
    // On the way down a few seconds are enough. The full video takes half of the internet until then, so the browser never says that all of it will come in time.
    const down = !slot.low, good = ({ media } = next) => !media.seeking && (media.readyState > 3 || down && next.low && media.readyState > 2 && ahead(media) > 2);
    this.shiftedAt = performance.now();
    try {
      for (let round = 0; round < 4 && here(); round++) {
        const to = Math.min(this.position(slot) + (still() ? 0 : 2 + round * 2), this.length(slot) - 1), files = slot.files;
        if (!round) { this.load(next, slot.part, to); next.used = true; next.made = null; next.files = files; if (!await next.ready) return; } else next.media.currentTime = next.tracks[0].from + to;
        for (const from = performance.now(); here() && !good() && !next.media.error && performance.now() - from < (down ? 60000 : 20000);) await wait(50);
        if (!here() || !good()) return;
        while (here() && !still() && this.position(slot) < to - 0.03) await wait(15);
        while (here() && slot.ramp?.done) await wait(30); // Pause is still fading
        if (!here()) return; if (Math.abs(this.position(slot) - to) > 0.5) continue; // it got away. Once more, further on
        next.media.volume = 0; next.media.muted = this.fixed; if (this.state === 'playing') await begin(next.media); if (!here()) return;
        return this.takeOver(slot, next);
      }
    } catch (error) { console.warn(error); } finally { if (this.shifting === mine) { this.shifting = null; if (this.on !== next) next.clear(); this.prepare(); this.changed(); } }
  }
  takeOver(slot, next) {
    for (const k of ['level', 'ramp', 'comes', 'duck', 'played', 'silentTime', 'place', 'spot', 'under', 'unseen', 'hides', 'startedAt', 'ending', 'bed', 'bedWas', 'stands', 'away', 'even']) next[k] = slot[k];
    if (next.under) next.box.classList.remove('has-picture');
    next.box.style.transitionDuration = '0s'; next.box.style.zIndex = 2; slot.box.style.zIndex = 1; next.box.classList.toggle('on', slot.box.classList.contains('on')); this.on = next;
    next.media.volume = this.volumeOf(next); next.media.muted = slot.media.muted; if (this.state !== 'playing') next.media.pause(); this.stuckSince = 0; if (this.problem?.stuck) this.problem = null;
    const { token } = slot; slot.ramp = null; slot.level = 0; slot.used = true; slot.video.pause(); setTimeout(() => token === slot.token && slot.clear(), 150); // it lies under the new one until that is seen
  }
  unshift() { const mine = this.shifting; if (!mine) return; this.shifting = null; if (this.on !== mine.next) mine.next.clear(); }

  // Loads the next part ahead of time, so it starts at once.
  prepare() {
    if (!this.black && this.show && this.soon !== this.soonFace) this.setFaces(); if (this.starting || this.shifting) return; // a part is just about to start in the free place. What follows is loaded after that
    const slot = this.idle, part = this.part(this.nextId);
    if (!slot || !part || !this.show || part.list === 'photos') return;
    if (partProblem(part, this.show.files, this.missing) || tracksOf(part).some(id => this.refused.has(id))) { if (slot.part) slot.clear(); return; }
    const at = this.from?.id === part.id ? this.from.at : 0; if (slot.part?.id === part.id && slot.made === this.makeOf(part) && slot.begins === at && !slot.used) return void (this.waits = false);
    this.waits = this.short(8); if (this.waits) { if (slot.part) slot.clear(); return; }
    this.load(slot, part, at); slot.made = this.makeOf(part); slot.begins = at; slot.used = false;
  }

  // ---- the key, for a singer ----
  keyOf(slot, index = slot.track) { const id = slot.tracks[index]?.id; return isTube(id) ? 0 : (this.show.files[id] || slot.files[id])?.key || 0; }
  // The tool that changes the key. Without it a song plays in its own key: that is better than no song.
  async tuned(slot) { try { slot.tuner ||= new Tuner(); await slot.tuner.ready(); return true; } catch (error) { console.warn(error); return false; } }
  tune(slot) {
    const steps = this.keyOf(slot), media = slot.media; if (!steps && !(slot.loop ? slot.loop.through : isLed(media))) return;
    if (!slot.tuner?.node) return void this.tuned(slot).then(ok => ok ? slot.part && media === slot.media && this.tune(slot) : this.show.files[slot.tracks[slot.track]?.id] && (this.note = { text: 'The key can’t be changed on this laptop. The song plays in its own key', at: Date.now() }));
    slot.tuner.lead(media); slot.tuner.set(steps);
  }
  setKey(id, value) { const f = this.show?.files[fileOf(id) || id]; if (!f) return; f.key = value; this.hold(f.id, value); for (const s of this.slots) if (s.part && s.tracks.length) this.tune(s); this.changed(); }

  // ---- what the operator does ----
  // A chosen part always waits for Play, whatever the part before it is set to do.
  choose(id) {
    if (!this.part(id)) return;
    if (this.from?.id !== id) this.from = null; if (this.again && this.again.id !== id) this.again.next = null; if (this.state === 'waiting' && !isPick(id)) this.plan = id; this.nextId = id; this.chosen = this.state !== 'waiting'; this.chosenAt = performance.now();
    this.prepare(); this.remember(); this.changed();
  }
  // From a list. When nothing is on it starts at once. Otherwise it goes next, so a wrong press never cuts anything off.
  pick(id) { if (this.on?.part.id === id) return; if (this.state === 'waiting' && !this.starting && !this.leaving?.stopping) return this.play(id); this.choose(id); }
  unchoose() {
    if (this.leaving?.stopping && this.leaving.ramp) return this.keepPlaying(); // only while it fades. One that is silent already stays away
    if (!this.chosen && !isPick(this.nextId)) return;
    this.callOff(); if (this.chosen) this.plan = null; this.chosen = false; this.nextId = this.planned();
    this.prepare(); this.changed();
  }
  // An item that is still loading doesn't begin any more.
  callOff() { if (this.starting) this.asked = (this.asked || 0) + 1; }
  // Space. While something is on, it only pauses or continues that part.
  space() {
    if (this.leaving?.stopping) { this.leaving.clear(); this.leaving = null; this.unhide(); this.endedAt = performance.now(); this.prepare(); this.changed(); return; } // during a fade out: silent at once
    if (this.state === 'playing') return this.pause();
    if (this.state === 'paused') return this.resume();
    return this.startReady();
  }
  // Right arrow, a clicker, and the Next button. While something is on, the first press chooses and the second starts.
  // From a button it says what was on that button: which item, and whether it was Play now (go) or only Next. So a press that comes late, over the internet, never starts something else.
  next(id = null, go = null) {
    if (this.leaving?.stopping) return; const fresh = this.state !== 'waiting' && performance.now() - this.on.startedAt < 1000;
    if (go === false) return this.state === 'waiting' || this.chosen || fresh ? undefined : (this.choose(id), this.byNext = this.chosenAt);
    if (go) return id !== this.nextId || this.byNext === this.chosenAt && performance.now() - this.chosenAt < 600 ? undefined : this.state === 'waiting' ? this.startReady(true) : this.play(id); // Next and Play now are the same button, so one nervous double press on it is one press
    if (this.state === 'waiting') return this.startReady(this.confirms(600));
    if (!this.nextId || fresh) return;
    if (!this.chosen) return this.choose(this.nextId);
    if (performance.now() - this.chosenAt < 600) return; // one nervous double press is one press
    return this.play(this.nextId);
  }
  // Stop now, during a fade out. It never starts anything.
  hush() { if (this.leaving?.stopping) this.space(); }
  startReady(sure = false) {
    if (!this.nextId || !sure && performance.now() - (this.endedAt ?? -9999) < 1000) return; // a late press, meant for the part that just ended
    return this.play(this.nextId);
  }
  // The second press of two, when the part before it ended by itself in between.
  confirms(ms) { return !!this.chosen && this.endedItself && performance.now() - this.chosenAt >= ms; }

  // as: how it is on the laptop that leads, when this one begins to play along in the middle of an item. still: it is paused there. covered: the Display lies over it.
  play(id = this.nextId, at = null, back = false, as = null) {
    const now = this.starting; at ??= this.state === 'waiting' && this.from?.id === id ? this.from.at : 0; // without a place it goes on where it was stopped, with the window that was closed. 0 is its beginning
    if (now?.id === id && now.at === at && now.ask === this.asked) return now.work; // pressed again while it loads
    if (!at && this.on?.part.id === id && this.state === 'playing') return;
    const mine = this.starting = { id, at, back, as };
    mine.work = this.start(mine).finally(() => { if (this.starting === mine) { this.starting = null; if (this.show) this.prepare(); } });
    mine.ask = this.asked; return mine.work;
  }
  async start(mine) {
    const { id, at } = mine; let part = this.part(id);
    if (!part) return;
    const problem = partProblem(part, this.show.files, this.missing);
    if (problem) { this.problem = { part: part.id, text: problem }; this.changed(); return; } // guests keep what they have
    const ask = this.asked = (this.asked || 0) + 1; this.unshift();
    if (part.list === 'photos') return this.showStill(part, ask);
    const slot = this.idle || this.slots.find(s => s.hurried);
    let ok = true, token = -1, still = !!mine.as?.still && !this.on;
    const slow = setTimeout(() => { if (ask === this.asked) { this.problem = { part: id, text: `“${part.name}” is still loading${slot.tracks.some(t => this.away?.has(t.id)) ? '. The internet is slow' : ''}`, stuck: true }; this.changed(); const f = this.show.files[part.video]; if (f?.small && this.away?.has(f.id) && !slot.low) { this.net.slow(f); this.starting = null; mine.again = this.play(id, at, mine.back, mine.as); if (slot.token === token) slot.clear(); } } }, 3000); // too slow for the full video: the smaller copy instead
    try {
      if (!(slot.part?.id === id && slot.made === this.makeOf(part) && !slot.used && slot.begins === at)) { this.load(slot, part, at); slot.made = this.makeOf(part); slot.begins = at; }
      slot.used = true; slot.go?.(); token = slot.token;
      ok = await slot.ready;
      for (const from = performance.now(); ok && ask === this.asked && slot.low && this.streams(slot) && ahead(slot.media) < 2 && performance.now() - from < 2500;) await wait(50); // two seconds ahead, or it would stop again right after it began
      if (ask !== this.asked || !ok) { if (slot.token === token) slot.clear(); return mine.again; }
      if (slot.tracks.length) {
        const heard = this.heard(slot), from = slot.media.currentTime; still = !!mine.as?.still && !this.on && !heard; if (this.on?.part.id === id) slot.duck = this.duckOf(); slot.media.volume = part.fadeIn || heard || still ? 0 : this.volumeOf(slot, 1); this.tune(slot); wakeSound(); await begin(slot.media);
        if (heard && ask === this.asked && this.heard(slot)) { slot.held = true; slot.media.pause(); slot.media.currentTime = from; } // it can play. It begins when nothing else is heard any more
      }
      if (part.kind === 'video' && !slot.media.videoWidth && !slot.tube) throw Object.assign(new Error('picture'), { says: 'This laptop can’t show this video. Replace it with an MP4 (H.264)' }); // it would be only sound
    } catch (error) {
      if (ask !== this.asked) { if (slot.token === token) slot.clear(); return mine.again; }
      this.blocked = error?.name === 'NotAllowedError';
      this.problem = { part: id, text: this.blocked ? this.allow : isOut(error) ? 'The speakers don’t answer. Check their cable, then press Play again' : error?.says || `This item didn’t start.${this.on ? ' The one before is still on.' : ' Press Play again, or choose another item.'}` };
      slot.clear(); this.changed(); return;
    } finally { clearTimeout(slow); if (ask !== this.asked && this.problem?.stuck && this.problem.part === id) this.problem = null; }
    if (ask !== this.asked) { if (slot.token === token) slot.clear(); return mine.again; }
    this.refused.delete(part.video); this.blocked = false; this.problem = this.from = null; this.bedAt = 0; if (slot.tracks.length) this.bed.stop(this.bedTime); if (this.leaving) this.hurry(this.leaving);
    this.freshen(slot); part = slot.part;
    const same = this.on?.part.id === id ? this.wishes() : this.again?.id === id ? this.again : null, calm = this.on?.part.id === id && this.quiet; this.again = null; // the same item again, after Reset or Back: what was pressed for it stays
    this.wait(false); const old = this.on, hides = slot.hides = this.hides(part), uncover = this.black && !hides && !this.stays(part) && !mine.as?.covered;
    this.on = slot; this.quiet = calm; slot.duck = this.duckOf();
    if (old) {
      if (mine.back && this.state !== 'waiting' && old.part.id !== id) this.takeBack(old.part.id);
      if (this.state !== 'waiting') this.undo = mine.back ? null : { id: old.part.id, at: this.position(old), name: old.part.name }; // Back goes back once, not to and fro
      if (old.part.id !== id && !old.held) this.done(old.part.id); old.held = false;
      // It goes away softly, whatever it is. After its own end only its picture is left.
      const seconds = this.fadeTime, sound = Math.min(seconds, this.leftOf(old)), stays = slot.held ? Infinity : Math.max(seconds, 0.4, Math.min(part.fadeIn, 2), hides ? this.veil : 0), { token: was } = old, off = () => { if (this.leaving !== old) return; if (old.token === was) old.clear(); this.leaving = null; this.prepare(); };
      this.leaving = old; this.fade(old, 0, sound, () => { if (sound < seconds && old.token === was) old.media.pause(); if (stays === Infinity) return; if (stays > sound) setTimeout(off, (stays - sound) * 1000); else off(); }); slot.off = slot.held ? off : null;
      // The old picture stays under the new one until that has come in. It goes at once when the Display was hiding it.
      if (uncover || !slot.box.classList.contains('has-picture')) { old.box.style.transitionDuration = `${uncover ? 0 : Math.max(0.4, seconds)}s`; old.box.classList.remove('on'); }
    }
    if (uncover) this.setBlack(false); else if (hides && (!this.black || this.auto || this.returnAt !== null || part.face)) this.setBlack(true, part.face, true); // its own display comes, also when another one was chosen before
    this.returnAt = null;
    this.state = 'playing'; this.endedItself = false; this.bedAnyway = null; this.keep = same?.keep ?? null; this.one = same && same.track === slot.tracks[slot.track]?.id ? same.one : undefined; slot.ending = false; slot.startedAt = performance.now();
    slot.box.style.zIndex = 2; if (old) old.box.style.zIndex = 1;
    if (slot.held) { slot.level = 0; slot.heldAt = performance.now(); } else if (still) this.standsStill(slot); else this.comesIn(slot);
    this.chosen = false; if (!isPick(id)) { if (this.half && this.half !== id) this.done(this.half); this.half = null; this.lastId = id; this.plan = null; this.setTheBed(); this.countTimes(id, !at && !mine.back, mine.back); } this.nextId = isPick(id) ? this.planned() : this.following(id); // something from a list leaves the order as it was
    if (same?.next && same.next !== id && this.part(same.next)) { this.nextId = same.next; this.chosen = true; this.chosenAt = performance.now(); }
    this.stuckSince = 0;
    this.prepare(); this.changed();
  }

  // It is paused on the laptop that leads. So it stands here at the same second, without a sound, as if Pause had been pressed a while ago.
  standsStill(slot) {
    slot.media.pause(); this.state = 'paused'; slot.ramp = slot.comes = null; slot.level = 0; slot.stands = slot.tracks.length && !slot.tube ? slot.media.currentTime : null; slot.seenAt = performance.now(); this.pausedAt = performance.now() - this.gap; this.bedAt = this.bedMay ? performance.now() : 0;
    slot.box.style.transitionDuration = '0.4s'; slot.box.classList.add('on'); if (slot.box.classList.contains('has-picture')) this.dropStill(0.4);
  }
  // What plays on the laptop that leads stands still there, because it loads. So it stands here too until the other one has come so far, and nothing else changes. halts: the one that stands.
  wait(on) {
    const slot = this.on, was = this.halts, rests = x => !!x.tube || !!x.loop; // rests: that one can only be paused. Any other stands at the speed zero, and goes on without a moment of loading
    if (!on) { this.halts = null; if (!was?.part) return; this.stuckSince = 0; if (!rests(was)) was.media.playbackRate = 1; else if (was === slot && this.state === 'playing') starts(was.media).catch(error => this.failed(was, error)); return; }
    if (was === slot || this.state !== 'playing' || !slot?.tracks.length || slot.held || slot.changing || slot.jump) return; this.halts = slot; if (rests(slot)) slot.media.pause(); else slot.media.playbackRate = 0;
  }

  // Only one thing is heard at a time. What was on goes away softly, all the way, and then the next one begins.
  heard(but) { return this.heardAt > 0.01 && this.slots.some(s => s !== but && s.part && s.tracks.length && s.level > 0.02 && !s.media.paused && !s.media.ended && (mutely || !s.media.muted)) || this.beds.some(b => b.open > 0.02 && b.volume > 0.01 && b.sounds && (b.on || b.ramp) && b.level > 0.02 && !b.media.paused && !b.media.muted); }
  comesIn(slot) {
    const { part, off } = slot, soft = Math.max(0.4, Math.min(part.fadeIn, 2)), over = slot.hides ? Math.max(soft, this.veil) : soft; slot.seenAt = performance.now(); slot.level = part.fadeIn ? 0 : 1; slot.media.volume = this.volumeOf(slot); this.fade(slot, 1, fadesOf(part, slot.files)[0]);
    if (slot.hides) { const { token } = slot; slot.box.style.transitionDelay = `${this.veil}s`; setTimeout(() => { if (token === slot.token) slot.box.style.transitionDelay = '0s'; }, this.veil * 1000 + 100); } // the Display lies over it first, so nobody sees a glimpse of it
    slot.box.style.transitionDuration = `${soft}s`; slot.box.classList.add('on'); if (slot.box.classList.contains('has-picture')) this.dropStill(over); if (off) { slot.off = null; setTimeout(off, over * 1000); }
  }
  async enter(slot) {
    const { token } = slot, here = () => slot.token === token && this.on === slot; slot.held = false; this.stuckSince = 0; wakeSound();
    try { await begin(slot.media); } catch (error) { return here() ? this.failed(slot, error) : undefined; }
    if (here() && this.state === 'playing') { this.comesIn(slot); this.changed(); }
  }

  // One photo from the list. It only changes what guests see: music goes on. A video goes away for it.
  async showStill(part, ask) {
    const file = this.show.files[part.photos[0]], img = this.stills.find(x => x !== this.still?.img); this.nextId = this.planned(); this.chosen = false;
    try {
      const url = await this.source(file, false); if (!url) throw new Error('missing');
      const old = img.src; img.src = url; if (old) URL.revokeObjectURL(old); await img.decode(); if (ask !== this.asked) return;
    } catch { if (ask === this.asked) { this.problem = { part: part.id, text: 'This photo can’t be shown' }; this.changed(); } return; }
    this.returnAt = null;
    const was = this.still, slot = this.on; this.problem = null; this.still = { id: part.id, name: part.name, img }; this.stillAt = performance.now(); img.style.zIndex = 1; if (was) was.img.style.zIndex = 0; img.classList.add('on');
    if (was) setTimeout(() => { if (this.still?.img !== was.img) was.img.classList.remove('on'); }, this.showTime * 1000 + 100); this.done(part.id);
    const unseen = !!slot && this.hides(slot.part) && (this.black || slot.unseen), covers = !!slot && !unseen && (slot.part.kind === 'video' || !slot.tracks.length); if (unseen) { slot.unseen = true; slot.box.style.transitionDuration = '0s'; } if (this.black) this.setBlack(false); if (!covers && slot?.box.classList.contains('has-picture')) { slot.under = true; slot.box.classList.remove('has-picture'); }
    if (covers) { const back = { id: slot.part.id, at: this.position(slot), name: slot.part.name }, seconds = Math.min(slot.part.fadeOut || 1, 2); this.settle(slot.part); this.finish(Math.max(0.5, seconds)); this.undo = back; if (this.bedAt) this.bedAt = Math.max(this.bedAt, performance.now() + seconds * 1000); }
    else if (!slot) { this.endedAt = performance.now(); this.overId = null; } // a nervous second press must not start the next part
    this.prepare(); this.changed();
  }
  dropStill(seconds = 0) {
    const { still, on: slot } = this; if (!still) return; const hides = !!slot?.unseen && !!slot.hides; if (slot) slot.unseen = false; if (hides) { seconds = Math.max(seconds, this.veil); if (!this.black) this.setBlack(true, slot.part.face, true); }
    if (slot?.under) { slot.under = false; const { token } = slot, back = () => token === slot.token && !slot.under && slot.box.classList.add('has-picture'); if (hides) setTimeout(back, this.veil * 1000); else back(); }
    setTimeout(() => { if (this.still?.img !== still.img) still.img.classList.remove('on'); }, seconds * 1000); this.still = null; this.changed();
  }

  // ---- the background ----
  // Where the show is in the order of the day: at the item that is on, or was on last.
  get place() { const { parts } = this.show, i = parts.findIndex(p => p.id === this.lastId); if (i >= 0 || !this.lastId || !this.ahead) return i; const k = parts.findIndex(p => this.ahead.includes(p.id)); return k < 0 ? parts.length - 1 : k - 1; }
  // The one that started last in the day. Or the one that somebody chose, until the day comes to another one.
  get bedId() { const auto = bedAt(this.show, this.place)?.id ?? null, mine = this.bedPick; if (mine && (mine.auto !== auto || !bedOf(this.show, mine.id))) this.bedPick = null; return this.bedPick?.id ?? auto; }
  setBed(id) { if (!bedOf(this.show, id)) return; this.bedPick = null; const auto = this.bedId; this.bedPick = id === auto ? null : { id, auto }; this.setTheBed(); this.changed(); }
  // One song of the background. It is heard at once when no item is in the way, and else it begins when the background comes back. Without a song it is the next one, and then only the background that is on changes.
  setBedSong(song) {
    if (!song) { this.bed.skip(); return this.changed(); } if (!this.bed.songs.includes(song)) return; this.bed.go(song);
    if (!this.bed.on && !(this.on?.tracks.length && this.state === 'playing') && !this.starting) { this.bedPressed = null; this.toBackground(); } this.changed();
  }
  moveBedTo(at, song) { if (song && song !== this.bed.up) return; this.bed.moveTo(at); this.changed(); } // meant for a song that is over by now
  setTheBed(seconds = this.bedTime) {
    const bg = bedOf(this.show, this.bedId), { files } = this.show, old = this.bed; if ((old.bg?.id ?? null) === (bg?.id ?? null)) { old.set(bg, files, this.missing); return old.show(this.bedMay); }
    const next = this.beds.find(b => b !== old), on = old.wanted; if (next.bg?.id !== bg?.id && next.hurry()) { clearTimeout(this.bedSoon); this.bedSoon = setTimeout(() => this.show && this.setTheBed(seconds), 350); return; } // the one that is still going away goes first
    this.bed = next; next.take(bg, files, this.missing); next.box.style.zIndex = 1; old.box.style.zIndex = 0; next.show(this.bedMay); if (on) { old.stop(seconds); next.wanted = true; setTimeout(() => this.bed === next && next.wanted && !next.on && next.start(seconds), seconds * 1000); }
    // The old picture stays under the new one until that has come in.
    const from = performance.now(), look = () => { if (this.bed !== next) return; const still = bg && (next.film || next.loading || next.photo) && !next.box.classList.contains('on') && this.bedMay && performance.now() - from < 5000; if (still) return void setTimeout(look, 100); setTimeout(() => this.bed === next && old.show(false), next.box.classList.contains('on') ? 1300 : 0); }; look();
  }
  // "No background music": the background stays off while that item is on, when it is paused, and after it, until another item begins. The switch itself keeps its place, so the background goes on from where it was. bedAnyway: somebody pressed the switch meanwhile, so it may come all the same.
  get silence() { const part = this.on?.part || this.show && this.part(this.overId); return holdsBed(part) && this.bedAnyway !== part.id; }
  get bedMay() { return this.background && !this.silence; }
  // An item has ended and nothing follows: the background comes by itself, a moment later.
  settle(part) { this.bedAt = this.bedMay && this.bed.sounds && part?.atEnd !== 'silence' ? performance.now() + 1000 : 0; }
  // pressed: somebody switched it on here, so it also begins when nothing has played yet.
  setBackground(on, pressed = false) { if (on && pressed && this.silence) this.bedAnyway = this.on?.part.id || this.overId; this.background = !!on; if (this.show) this.show.background = this.background; this.hold('background', this.background); this.bed.show(this.bedMay);
    if (!this.bedMay) { this.bedAt = 0; this.bed.stop(this.bedTime); } else if (this.state === 'paused') this.bedAt = Math.max(performance.now(), this.pausedAt + this.gap); else if ((this.state === 'waiting' || this.on && !this.on.tracks.length) && pressed) this.bed.start(this.bedTime); else if (this.state === 'waiting' && this.endedItself) this.settle(); this.changed(); }
  // The play sign beside Background, and the key M. Pressed again it stops. A nervous double press is one press. It never cuts off an item that plays well: for that there is Pause. Under photos without a song it plays along.
  toBackground() {
    if (this.bed.on) { if (performance.now() - (this.bedPressed ?? -9999) > 1000) { this.bedPressed = performance.now(); this.bed.stop(this.bedTime); this.changed(); } return; }
    if (performance.now() - (this.bedPressed ?? -9999) < 1000) return; if (this.state === 'paused' && this.bedMay) { this.bedAt = this.bedPressed = performance.now(); return; } if (!this.bedMay) { this.bedPressed = performance.now(); return this.setBackground(true, true); }
    if (!this.bed.sounds || this.on?.tracks.length && this.problem?.part !== this.on.part.id) return;
    if (this.on?.tracks.length) this.fadeOut(2); this.bedAt = 0; this.bedPressed = performance.now(); this.bed.start(this.bedTime);
  }

  twice() { const now = performance.now(), again = now - (this.heldAt ?? -9999) < 400; if (!again) this.heldAt = now; return again; }
  // How long the file that is on may still be heard: nothing behind its End ever is.
  leftOf(slot) { const track = slot.tracks[slot.track]; return track && !slot.changing && !slot.loop?.endless ? Math.max(0.1, track.to - slot.media.currentTime) : Infinity; }
  // One that is still going away when the next one comes goes quickly, but not in one step.
  hurry(slot) {
    if (this.leaving === slot) this.leaving = null; const { token } = slot; slot.hurried = true; slot.box.style.zIndex = 0; slot.box.style.transitionDuration = '0.3s'; slot.box.classList.remove('on');
    this.fade(slot, 0, 0.3, () => { if (slot.token === token) { slot.clear(); this.prepare(); } });
  }
  // The sound goes away softly, but never plays on past the end of the item.
  pause() {
    if (this.state !== 'playing' || performance.now() - this.on.startedAt < 500 || this.twice()) return;
    this.callOff(); this.wait(false); this.state = 'paused'; const slot = this.on, { jump } = slot, seconds = Math.min(this.leftOf(slot), this.fixed ? 0.35 : slot.tube ? Math.min(0.8, this.pauseTime) : this.pauseTime, jump && slot.ramp ? Math.min(0.3, Math.max(0.05, (slot.ramp.start + slot.ramp.ms - performance.now()) / 1000)) : Infinity); this.pausedAt = performance.now(); this.bedAt = this.bedMay ? this.pausedAt + this.gap : 0;
    this.offerDisplay(slot, this.pausedAt + this.showTime * 1000);
    if (jump) jump.go = false; // it was on its way to another place, so it waits there
    if (slot.held && this.leaving) { this.leaving.box.style.transitionDuration = '1s'; this.leaving.box.classList.remove('on'); }
    slot.bedWas = this.bed.on; slot.stands = slot.tracks.length && !slot.changing && !slot.tube ? slot.media.currentTime : null; /* the picture of YouTube can't be held, so it moves until the sound has gone, and it goes on from there */ slot.far = slot.loop?.back || 0; slot.freeze();
    this.fade(slot, 0, seconds, () => { if (this.state !== 'paused' || this.on !== slot) return; slot.media.pause(); if (jump) return void this.land(slot, jump); if (slot.stands !== null) slot.stand(); }, jump);
    this.changed();
  }
  // Somebody listens to a file on this phone: the item waits, and no background comes until something is played again.
  park() { this.pause(); this.bedAt = 0; this.bed.stop(0.6); this.changed(); }
  // The seconds of the fades, from Settings. gap: how long after Pause the background comes in. veil: when the Display lies over everything.
  get fadeTime() { return this.show?.fade ?? 3; }
  get pauseTime() { return this.show?.fadePause ?? this.fadeTime; }
  get songTime() { return this.show?.fadeSong ?? 1; }
  get bedTime() { return this.show?.fadeBed ?? 2; }
  get muteTime() { return this.fixed ? 0 : this.show?.fadeMute ?? 0.5; }
  get playTime() { return this.pauseTime; }
  get speechTime() { return this.show?.fadeMute ?? 0.5; }
  get seekTime() { return this.show?.fadeSeek ?? 0.3; }
  get showTime() { return this.show?.fadeDisplay ?? 0.8; }
  get veil() { return this.showTime + 0.1; }
  get gap() { return Math.max(2, this.fixed ? 0 : this.pauseTime) * 1000; }
  // Only visible videos borrow the last Display. The background still owns its own picture and sound.
  offerDisplay(slot, at) {
    if (!this.black && !this.still && slot.part.kind === 'video' && !slot.hides) this.returnAt = at;
  }
  returnDisplay() {
    const { displays, returnDisplay } = this.show;
    const wanted = returnDisplay && !(this.bedMay && this.bed.pictured);
    if (wanted && this.black && this.face || !wanted && !this.black) return;
    const last = this.lastDisplays[this.run], main = mainDisplay(this.show);
    const id = wanted && (displays.includes(last) && this.faceOf(last) ? last : this.faceOf(main) ? main : displays.find(f => this.faceOf(f)));
    if (id || this.black) this.setBlack(!!id, id, false, true);
    else this.returnAt = null;
  }
  // While an item is paused, guests see the background instead, as soon as that has a picture and may be there.
  cover() {
    const slot = this.on, away = this.state === 'paused' && this.bedMay && !this.bedAt && performance.now() - this.pausedAt >= this.gap - 50 && (this.bed.pictured || !!slot?.away && this.bed.coming); if (!slot || slot.away === away) return;
    slot.away = away; slot.box.style.transitionDuration = away ? '1.2s' : `${Math.max(0.4, Math.min(this.playTime, 2))}s`; slot.box.classList.toggle('on', !away); this.changed();
  }
  async resume() {
    if (this.state !== 'paused' || this.twice()) return; if (this.uncovers(this.on.part)) this.setBlack(false); // Play means that guests see it
    this.returnAt = null;
    const slot = this.on; if (slot.jump) this.land(slot, slot.jump); this.bedAt = 0; if (slot.tracks.length || !slot.bedWas) this.bed.stop(Math.min(1, this.bedTime)); this.state = 'playing'; this.cover();
    if (slot.held) { slot.heldAt = performance.now(); slot.stands = slot.ramp = null; slot.level = 0; slot.frozen.hidden = true; return this.changed(); } if (slot.off) setTimeout(slot.off, Math.max(400, Math.min(this.playTime, 2) * 1000));
    if (slot.changing) { this.fade(slot, 1, this.playTime); return this.changed(); } // it starts when it is loaded
    this.problem = null; this.stuckSince = 0; wakeSound(); slot.box.classList.add('on');
    if (slot.stands !== null) { if (Math.abs(slot.media.currentTime - slot.stands) > (slot.tube ? 1.2 : 0.05)) slot.stand(); slot.stands = null; } // exactly where Pause was pressed
    if (slot.ending) { slot.ending = false; slot.ramp = null; const [rest, soft] = this.restOf(slot); slot.level = Math.min(1, Math.max(0, rest) / (soft || 1)); } else this.fade(slot, 1, this.playTime); this.changed();
    try { if (slot.tracks.length && !slot.media.ended) await starts(slot.media); slot.thaw(); } // one that is at its end would begin again. With slow internet this can take a while, and the smaller copy may be on by then
    catch (error) { if (error?.name !== 'NotAllowedError') return this.failed(slot, error); if (this.on !== slot || this.state !== 'playing') return; this.state = 'paused'; slot.ramp = null; slot.level = 0; this.problem = { part: slot.part.id, text: this.allow }; this.changed(); }
  }
  // Sound and picture go away softly. The place is kept, so Undo can bring the part back.
  fadeOut(asked) {
    const seconds = asked === undefined ? this.fadeTime : Math.max(1, asked);
    this.asked = (this.asked || 0) + 1; this.endedItself = false; this.bedAt = 0; this.wait(false); // also stops a part that was just about to start
    const slot = this.on; if (!slot || this.state === 'waiting') { this.quiet = false; return this.bed.stop(Math.max(1, seconds)); }
    const back = { id: slot.part.id, at: this.position(slot), name: slot.part.name };
    const silent = this.state === 'paused' || slot.held; slot.bed = this.bed.on; slot.calm = this.quiet; this.bed.stop(Math.max(1, seconds));
    slot.stopping = !silent; this.finish(silent ? 0.5 : seconds); this.undo = back; // stopping comes first, so no page hears “Ready” before “Fading out”
    this.changed();
  }
  // An item goes back to its beginning. One that plays goes on playing from there. Any other waits for Play, as if it had not been on yet. song: only to the beginning of the song that is on, so the ones before it count as played. "Back to" can still bring its place back.
  reset(id, song = false, to = null) { // to: the beginning of another song, for an item that waits
    const asked = performance.now(), since = asked - (this.resetAt ?? -9999), first = !song && this.resetSong === id && since < 4500 && this.undo?.id === id ? this.undo : null; // first the song and then the whole item: the place before the first press counts
    if (this.on?.part.id === id && this.state === 'playing') {
      const slot = this.on, { times } = this, now = this.position(slot), old = slot.tracks.slice(0, this.upOf(slot)).reduce((s, t) => s + t.to - t.from, 0), at = song && old ? Math.round(old * 100) / 100 + 0.02 : 0; if (slot.held || since < 1000 && !first) return; this.resetAt = asked; this.resetSong = song ? id : null; this.problem = null; if (!first && (this.undo?.id !== id || since >= 4500)) this.undo = { id, at: now, name: slot.part.name }; // pressed twice: the place before the first press counts
      if (!song && !isPick(id)) { this.takeBack(id); this.countTimes(id, true); this.untold = { id, was: times, now: this.times }; } // it begins now
      const list = tracksToPlay(this.part(id) || slot.part, slot.tube ? slot.files : this.show.files); /* only YouTube's player knows the exact length */ if (!song && this.part(id) && (list.length !== slot.tracks.length || list.some((t, i) => t.id !== slot.tracks[i].id || t.from !== slot.tracks[i].from || t.to !== slot.tracks[i].to))) return void this.play(id, 0.01); // its songs were changed since it began, so it is loaded again
      return void this.moveTo(at, false, this.seekTime);
    }
    const at = to ?? (song ? this.songAt(id) : 0), kept = to !== null && this.resetSong === id && this.undo?.id === id ? this.undo : first; let { again } = this; if (song) { this.resetAt = asked; this.resetSong = id; }
    if (this.on?.part.id === id && this.state === 'paused') {
      const heard = this.bed.on, calm = this.quiet, due = this.bedAt; again = this.wishes(); this.fadeOut(); if (this.leaving) this.leaving.stopping = false; // Play doesn't have to wait until it is gone
      if (heard || due && this.bed.sounds) this.quiet = calm; if (heard) this.bed.start(0.6); else this.bedAt = due; // the background was on already, so it stays. One that was about to come still comes
    } else if (this.state === 'waiting' && this.from?.id === id && Math.abs(this.from.at - at) > 0.1) { this.undo = kept || { id, at: this.from.at, name: this.part(id)?.name }; this.from = this.half = null; } else return;
    this.doneIds = this.doneIds.filter(x => x !== id); this.problem = null; if (at) { this.from = { id, at, ready: true }; this.half = isPick(id) ? null : id; } else if (to === null) this.takeBack(id); this.choose(id); this.again = again?.id === id ? again : null;
  }
  // The next song, or the one before. An item that waits in a later song stands at the beginning of that one then, and still waits. One that came on meanwhile stays as it is.
  // no: which song of the item it is. The player knows best where that begins, because its start or end can have been changed since it began. at: the same, for the page.
  toSong(id, at, no) {
    const slot = this.on, part = this.part(id), list = slot ? slot.tracks : part ? tracksToPlay(part, this.show.files) : []; if (slot && slot.part.id !== id) return;
    if (list[no]) at = no ? Math.round(list.slice(0, no).reduce((s, t) => s + t.to - t.from, 0) * 100) / 100 + 0.02 : 0;
    if (slot && !(slot.held && this.state === 'paused')) return void this.moveTo(at);
    if (!slot && this.starting?.id === id && this.starting.ask === this.asked) return void this.play(id, at); // Play was pressed, and it is still loading
    if (slot || this.state === 'waiting' && this.from?.id === id) this.reset(id, true, at);
  }
  // What was pressed for the item that is on, and which one was chosen to come after it. track: the song that Loop belongs to.
  wishes() { const slot = this.on; return { id: slot.part.id, keep: this.keep, one: this.one, track: slot.tracks[this.upOf(slot)]?.id, next: this.chosen && this.nextId !== slot.part.id ? this.nextId : null }; }
  // Where the song begins that is on, or that the item stands in, counted from the beginning of the item. A little later, so it is never the end of the one before.
  songAt(id) {
    const part = this.part(id), list = part ? tracksToPlay(part, this.show.files) : [], slot = this.on?.part.id === id ? this.on : null, starts = []; let sum = 0; for (const t of list) { starts.push(sum); sum += t.to - t.from; }
    const up = slot && this.upOf(slot), now = slot?.tracks[up]?.id, i = !slot ? starts.findLastIndex(x => x <= (this.from?.at ?? 0) + 0.05) : list[up]?.id === now ? up : list.findIndex(t => t.id === now); return i > 0 ? Math.round(starts[i] * 100) / 100 + 0.02 : 0;
  }
  keepPlaying() {
    const slot = this.leaving; if (!slot?.stopping || this.on) return; if (this.uncovers(slot.part)) this.setBlack(false);
    this.returnAt = null;
    this.callOff(); slot.stopping = false; this.leaving = null; this.on = slot; [this.keep, this.one] = slot.was; this.state = 'playing'; this.bedAt = 0; if (slot.bed) this.bed.start(0.6); else this.bed.stop(0.6); this.undo = null; this.quiet = slot.calm; slot.ending = false;
    slot.box.style.transitionDuration = '0.4s'; slot.box.classList.add('on'); this.fade(slot, 1, 0.4); this.doneIds = this.doneIds.filter(id => id !== slot.part.id); if (slot.changing) this.goTrack(slot, slot.track, slot.spot);
    this.changed();
  }
  finish(seconds) {
    const slot = this.on; if (!slot) return; this.unshift();
    if (!slot.held) this.done(slot.part.id); slot.held = false;
    if (this.leaving) this.hurry(this.leaving);
    this.overId = slot.part.id; this.on = null; this.state = 'waiting'; this.leaving = slot; slot.was = [this.keep, this.one]; this.keep = null; this.one = undefined; this.quiet &&= !!(this.bedAt || this.bed.on); this.endedAt = performance.now();
    this.offerDisplay(slot, this.endedAt);
    slot.box.style.transitionDuration = slot.hides && this.black ? '0s' : `${Math.max(0.5, seconds)}s`; slot.box.classList.remove('on'); // one that guests don't see is gone before the Display is
    const { token } = slot, off = () => { if (token !== slot.token || this.on === slot) return; slot.clear(); this.unhide(); if (this.leaving === slot) { this.leaving = null; if (this.state === 'waiting') this.endedAt = performance.now(); } this.prepare(); }; // a press meant for the fade may come just after it
    this.fade(slot, 0, seconds, seconds ? off : () => setTimeout(off, 500)); // without a fade the sound is gone at once, and its picture still goes softly
    this.changed();
  }
  // What guests saw on another device, while this one was off.
  played(ids, times, taken) { if (times?.day && JSON.stringify(this.timesNow) === JSON.stringify(taken ?? null)) this.times = times; for (const id of Array.isArray(ids) ? ids : []) if (this.part(id)) this.done(id); this.changed(); }
  done(id) { if (!this.doneIds.includes(id)) this.doneIds.push(id); }
  get back() { const u = this.undo, p = u && this.part(u.id); return p && !partProblem(p, this.show.files, this.missing) ? u : null; }
  // A nervous double press is one press. The second would bring back the wrong part again.
  async goBack() { const u = this.undo; if (!u || performance.now() - (this.backAt ?? -9999) < 1000) return; this.undo = null; await this.play(u.id, u.at, true); this.backAt = performance.now(); if (!this.undo && this.on?.part.id !== u.id && this.part(u.id)) { this.undo = u; this.changed(); } }
  // id: which one. Without it the main one. A video that isn't the main one begins at its beginning every time guests get to see it.
  // auto: an item that guests don't see put it there, and it goes with that item. kept: it came while something played, so Pause and Play leave it.
  setBlack(on, id = null, auto = false, returning = false) {
    if (!returning) this.returnAt = null;
    if (on && this.canShow(id) && !this.show.displays.includes(id)) auto = true; // the display of an item goes with that item, also when somebody has chosen it again
    const main = mainDisplay(this.show), was = this.films.top.shown ? this.films.top.film : null, before = this.black; if (!on) this.kept = false; else if (!this.black || this.state === 'playing') this.kept = auto || this.state === 'playing'; this.auto = !!on && auto; this.black = !!on; this.face = !on ? null : this.canShow(id) ? id : main; clearTimeout(this.filmOff); this.filmOff = null;
    if (on !== before) on ? this.meet(this.under.top, this.front.top) : this.meet(this.front.top, this.under.top);
    if (before && !on) { const { top } = this.films.top.shown ? this.films : this.front; if (this.filmAt(top.film) !== null && top.video.readyState > 1) this.on.video.currentTime = top.video.currentTime; } // the songs' own video is the same one, so it goes on from there too
    if (this.black) { this.setFaces(); const first = this.face === main, { top } = first ? this.front : this.films, at = this.filmAt(top.film); if (first ? !before && at !== null : top.film && top.film !== was) { const to = at ?? 0; if (Math.abs(top.video.currentTime - to) > 0.2) top.video.currentTime = to; } } else this.filmOff = setTimeout(() => { this.filmOff = null; this.setFaces(); }, this.veil * 1000); // when all of it goes, the main one isn't seen for a moment
    if (this.black && this.face && !auto && !returning) this.lastDisplays[this.run] = this.face;
    this.curtain.classList.toggle('on', this.black); this.changed();
  }
  // Songs play on under one that somebody chose instead of the main one. Only what guests have to see takes it away.
  get second() { return this.black && !!this.face && this.face !== mainDisplay(this.show); }
  stays(part) { return this.returnAt === null && this.second && !this.auto && part?.kind === 'music'; }
  // "Guests see Display": a video that only the team watches, such as the words that somebody plays along with.
  hides(part) { return this.covers && part?.kind === 'video' && !!part.cover; }
  get ownFace() { const p = this.on?.part; return p && this.hides(p) && p.face && this.canShow(p.face) ? p.face : null; }
  uncovers(part) { return this.black && !this.kept && !this.stays(part) && !this.hides(part); }
  unhide() { if (this.auto && !this.on) this.setBlack(false); }
  // Two buttons, and the item itself stays as it is. Loop (one) is for the song that is on: it goes back inside itself, so that it has no end, until it is turned off, another song is chosen or another item starts. Repeat is for the whole item, also a video: it begins again at its end, or not this time.
  // An older page can still ask for 'repeat' for one song: that begins it again at its end. Its key R says back when it is off again: then the song does what it does by itself. Without on it is the other way round, as with the key R.
  setKeep(on, one = true, how = 'repeat', back = false) { const slot = this.on; if (!slot) return; if (slot.part.kind === 'video' || !slot.tracks.length) one = false; on ??= !(one ? this.song : this.rounds); if (one) this.one = !on ? back ? undefined : null : how === 'endless' ? 'endless' : 'repeat'; else this.keep = !!on === goesRound(slot.part) ? null : !!on; if (one) slot.deafAt = undefined; this.changed(); }
  // What the song does: 'repeat', 'endless' or null. An item with one song can be endless by itself.
  get song() { return !this.on ? null : this.one !== undefined ? this.one : wayOf(this.on.part, this.on.tracks[this.upOf(this.on)]?.id); }
  get loops() { return !!this.song; }
  get rounds() { return !!this.on && (this.keep ?? goesRound(this.on.part)); }
  get goes() { return this.loops || this.rounds; }
  setQuiet(on) { this.quiet = !!on && (!!this.on || this.bed.on); this.changed(); }
  // How loud music is while somebody speaks. It is remembered for the next speech.
  setSpeech(v, bed = false) { v = Math.min(speechMost(this.show), Math.max(0, Number(v) || 0)); const k = bed ? 'bedQuiet' : 'quietTo'; if (this.quiet) this[bed ? 'bedHushed' : 'hushed'] = v; if (bed) this.muteBed(false); if (this.show) this.show[k] = v; this.hold(k, v); this.changed(); }
  setBedVolume(v) { v = Math.min(1, Math.max(0, Number(v) || 0)); const was = this.bed.volume; this.bed.volume = v; if (!was) this.bed.duck = this.bedDuck(v); this.muteBed(false); const b = bedOf(this.show, this.bed.bg?.id); if (b) { b.volume = v; this.hold('bedVolume', { id: b.id, value: v }); } this.changed(); }
  // Only the background is silent. It plays on, and its volume stays as it was.
  muteBed(on, seconds = 0) { if (!!on === !!this.bed.mute) return; for (const b of this.beds) b.hush(!!on, seconds); this.changed(); }
  level() { if (this.master && performance.now() - (this.masterAt ?? -9999) > 1000) this.loud = this.master; return this.loud; }
  // Only for the items. The background has its own volume and its own Mute, so neither moves the other (W135).
  // mute: the sound goes off, and it is remembered how loud it was.
  setMaster(v, mute = false) {
    const was = this.master, from = this.heardAt; this.level(); this.master = Math.min(1, Math.max(0, Number(v))); this.masterAt = performance.now(); const soft = mute || this.muted !== null ? this.muteTime * 1000 : 0; this.gate = soft ? { from, start: performance.now(), ms: soft } : null; this.muted = mute && !this.master ? was || this.muted : null;
    if (!was && this.master && this.on) this.on.duck = this.duckOf(); this.volumes(); this.changed(); // nothing was heard, so the level of a speech counts at once
  }
  // How loud the main volume is at this moment, while Mute goes on or off.
  get heardAt() { const { gate } = this; if (!gate) return this.master; const t = (performance.now() - gate.start) / gate.ms; return t >= 1 ? this.master : gate.from + (this.master - gate.from) * t; }
  jump(seconds) { if (this.on) this.moveTo(this.position() + seconds); }
  // Moves inside the item that is on, without the picture leaving. What is heard goes away softly first, and comes in softly at the new place. How long that takes is in Settings: of another song, of a step inside a song, and of Reset (own).
  async moveTo(at, go = false, own = null) {
    const slot = this.on; if (!slot) return; this.wait(false); this.unshift();
    at = Math.max(0, Math.min(this.length() - 1, at)); let index = 0, left = at;
    while (index < slot.tracks.length - 1 && left >= slot.tracks[index].to - slot.tracks[index].from) { left -= slot.tracks[index].to - slot.tracks[index].from; index++; }
    this.stuckSince = 0; const other = index !== this.upOf(slot), jump = { at, index, left, go, own, id: slot.tracks[index]?.id }, { ramp } = slot; if (slot.held && index !== slot.track) return; if (other) this.one = undefined;
    const soft = own ?? (index === slot.track ? this.seekTime : this.songTime), heard = !this.fixed && slot.tracks.length && !slot.held && !slot.changing && slot.level > 0.02 && !slot.media.paused && this.heardAt > 0, silentIn = !heard ? 0 : slot.jump ? Math.max(0, ramp.start + ramp.ms - performance.now()) / 1000 : Math.min(soft, this.leftOf(slot), this.state === 'paused' ? 0.3 : Infinity);
    if (!silentIn) return this.land(slot, jump);
    slot.ending = false; this.fade(slot, 0, silentIn, () => this.land(slot, jump), jump); this.changed();
  }
  // It is silent now, or nothing had to go away: the new place comes.
  async land(slot, { at, index, left, go, own, id }) {
    if (slot !== this.on) return; if (slot.tracks[index]?.id !== id) { index = slot.tracks.findIndex(t => t.id === id); if (index < 0) return void (slot.jump = null); } // its song was taken out in this very moment
    const { from } = slot.tracks[index] || {}, other = index !== slot.track; slot.jump = null; this.stuckSince = 0; slot.silentTime = at; slot.ending = false; if (slot.held && other) return;
    if (this.state === 'playing' && !slot.held) { const soft = this.fixed || !slot.tracks.length ? 0 : Math.min(own ?? (other ? Math.min(1, this.songTime) : this.seekTime), slot.loop?.endless ? Infinity : Math.max(0.05, (slot.tracks[index].to - from - left) / 3)); slot.level = soft ? 0 : 1; slot.ramp = null; slot.comes = soft; }
    if (!slot.tracks.length) return this.changed();
    if (this.state === 'paused') { slot.stands = from + left; slot.far = 0; slot.frozen.hidden = true; slot.level = 0; slot.ramp = null; slot.media.pause(); }
    if (!other) { slot.spot = left; if (slot.loop) slot.loop.put(from + left); else { slot.media.currentTime = from + left; if (this.state === 'playing' && !slot.held && slot.media.paused) slot.media.play().catch(e => this.failed(slot, e)); } } // it had come to its end meanwhile
    else { slot.track = index; await this.goTrack(slot, index, left); }
    this.volumes(); this.changed(); if (go && this.on === slot) this.resume(); // a song that was pressed starts, also after Pause
  }
  // The song that is up: the one that plays, or the one that comes in a moment.
  upOf(slot) { return slot.jump ? slot.jump.index : slot.track; }
  // How many seconds are left until the sound has to be gone, and how long it takes to go: at the end of the item, and before a song begins again. A song that goes over into the next one plays to its own end.
  restOf(slot) {
    const { part } = slot, track = slot.tracks[slot.track], last = slot.track >= slot.tracks.length - 1, again = this.action(slot) === 'repeat'; if (!track) return [again ? Infinity : this.length(slot) - this.position(slot), part.fadeOut];
    if (slot.loop?.endless || !last && !this.song) return [Infinity, part.fadeOut]; return [track.to - (slot.stands ?? slot.media.currentTime), last ? fadesOf(part, slot.files)[1] : Math.min(part.fadeOut, (track.to - track.from) / 2)];
  }

  // ---- sound ----
  // Where a page can't change how loud it is (iPhone), a song that goes over into the endless one stays as loud as it was.
  volumeOf(slot, level = slot.level) { const loud = this.heardAt; if (this.fixed && slot.loop) return loud ? Math.min(1, Math.max(0, level * slot.duck)) : 0; return Math.min(1, Math.max(0, (slot.part?.volume ?? 1) * loud * level * slot.duck * this.evenFor(slot))); }
  // How much softer the file that plays has to be, so that all are equally loud. It stays the same while guests hear it.
  evenFor(slot) { const id = slot.tracks[slot.track]?.id; if (!slot.even || slot.even.id !== id || slot !== this.on || this.state !== 'playing') slot.even = { id, by: evenOf(this.show?.files[id]) }; return slot.even.by; }
  volumes() { for (const s of this.slots) if (s.part) s.media.volume = this.volumeOf(s); }
  // jump: what comes when it is silent. Any other fade means that it doesn't come any more.
  fade(slot, to, seconds, done, jump = null) {
    slot.jump = jump; slot.comes = null;
    if (this.fixed && slot.part && !slot.loop) slot.media.muted = !to && !(slot.ending && slot === this.on); // the last seconds of a part are played to the end
    if (!seconds) { slot.level = to; slot.ramp = null; if (slot.part) slot.media.volume = this.volumeOf(slot); done?.(); return; }
    slot.ramp = { from: slot.level, to, start: performance.now(), ms: seconds * 1000, done };
  }

  // ---- time ----
  position(slot = this.on) {
    if (!slot?.part) return 0; if (slot.jump) return slot.jump.at;
    if (!slot.tracks.length) return slot.silentTime;
    const before = slot.tracks.slice(0, slot.track).reduce((s, t) => s + t.to - t.from, 0);
    return Math.max(0, before + (slot.stands ?? slot.media.currentTime) - slot.tracks[slot.track].from);
  }
  length(slot = this.on) { return slot?.part ? partLength(slot.part, slot.files) : 0; }

  tick() {
    const now = performance.now(), step = Math.min(1, (now - (this.last || now)) / 1000); this.last = now; this.hiddenAt = this.black ? this.hiddenAt ?? now : null;
    for (const slot of this.slots) {
      if (slot.film) this.turns(slot); const r = slot.ramp; if (!r) continue;
      const t = Math.min(1, (now - r.start) / r.ms);
      slot.level = r.from + (r.to - r.from) * t;
      if (slot.part) slot.media.volume = this.volumeOf(slot);
      if (t === 1) { slot.ramp = null; r.done?.(); }
    }
    if (this.gate) { if (this.heardAt === this.master) this.gate = null; this.volumes(); }
    if (this.show && !!this.bed.shown !== this.bedMay) this.bed.show(this.bedMay); if (this.silence && this.bed.on && this.state !== 'playing') this.bed.stop(this.bedTime); const { open } = this; for (const b of this.beds) b.tick(now, step, 1, this.bedDuck(b.volume), open, this.speaks); for (const b of this.films.beds) b.tick(now, step, 0, 1, true); for (const b of this.front.beds) b.tick(now, step, 0, 1, (this.black || !!this.filmOff) && !this.films.full); for (const b of this.under.beds) b.tick(now, step, 0, 1, open && !this.black && !this.still && !this.slots.some(s => s.box.classList.contains('on') && s.box.classList.contains('has-picture')) && !(this.bedMay && this.bed.pictured));
    if (this.bedAt && now >= this.bedAt && !this.starting) { this.bedAt = 0; if (this.state !== 'playing') this.bed.start(this.bedTime); }
    if (this.returnAt !== null && now >= this.returnAt) this.returnDisplay();
    if (this.state === 'paused') this.cover(); const slot = this.on, wanted = !slot ? 1 : this.gate && !this.master ? slot.duck : this.duckOf();
    if (slot && slot.duck !== wanted) { slot.duck = nearer(slot.duck, wanted, step, now, this.speaks); slot.media.volume = this.volumeOf(slot); } if (now >= this.speaks) this.speaks = null;
    if (slot?.held) { if (this.state === 'playing' && (!this.heard(slot) || now - slot.heldAt > (Math.max(this.fadeTime, this.bedTime) + 2) * 1000)) this.enter(slot); }
    else if (slot && this.state === 'playing' && !slot.jump && this.halts !== slot) {
      const part = slot.part;
      this.watch(slot, now); if (slot.comes !== null && !slot.ramp && !slot.changing && !slot.tube?.seeking) { this.fade(slot, 1, slot.comes); if (slot.ramp) slot.ramp.first = true; } // it is at its new place. first: its last seconds, when it is there already, begin after this
      slot.played += step; if (!slot.tracks.length) slot.silentTime += step;
      const track = slot.tracks[slot.track], media = slot.media;
      const lastTrack = slot.track >= slot.tracks.length - 1;
      const place = this.position(slot), left = this.length(slot) - place, action = this.action(slot);
      if (!slot.changing) { slot.place = place; if (track) slot.spot = media.currentTime - track.from; }
      const far = slot.loop?.back || 0; if (part.kind === 'photos') this.showPhoto(slot, photoAt(part, slot.files, far || action === 'repeat' ? place + far : Math.min(place, this.length(slot) - 0.05)));
      if (this.song === 'endless' && track && !slot.loop && !slot.changing) this.intoLoop(slot); if (slot.loop) slot.loop.endless = this.song === 'endless';
      const over = slot.loop?.endless ? false : track ? media.ended || media.currentTime >= track.to - 0.06 : left <= 0;
      const more = over && !lastTrack && !this.song ? this.goodTrack(slot, slot.track + 1) : -1;
      if (over) { if (slot.changing) { /* it is on its way */ } else if (more >= 0) { this.one = undefined; this.goTrack(slot, more); } else this.ended(slot, action); }
      else { const [rest, soft] = this.restOf(slot); if (soft && rest <= soft && !slot.ending && !slot.changing && slot.comes === null && !slot.ramp?.first) { slot.ending = true; this.fade(slot, 0, Math.max(0.05, rest)); } else if (slot.ending && rest > soft + 0.5) { slot.ending = false; this.fade(slot, 1, 0.5); } } // Repeat or Endless loop was pressed during the last fade, or the song went back once more after Off
    }
    this.yield(now); if (now - (this.told || 0) > 200) this.changed();
    if (now - (this.saved || 0) > 1000) { this.saved = now; this.remember(); }
  }

  // Can guests see the background now? A picture that has come in all the way hides it, so its video can rest.
  get open() { const s = this.on, still = this.still?.img; return !(s && s.box.classList.contains('on') && s.box.classList.contains('has-picture') && performance.now() - s.seenAt > 2600) && !(still && performance.now() - (this.stillAt ?? 0) > this.showTime * 1000 + 700); }

  action(slot) { return endAction(slot.part, this.goes); }

  // Something outside the show can stop a file: a pulled speaker cable, a busy laptop. Try to start it again, then say so.
  watch(slot, now) {
    if (!slot.tracks.length || slot.changing) return;
    const at = slot.media.currentTime;
    const f = this.show.files[slot.tracks[slot.track]?.id], far = this.streams(slot);
    if (far && f?.type === 'video' && !this.shifting && !this.starting && this.idle && (!!slot.low !== this.small(f.id) || !this.away?.has(f.id)) && now - (this.shiftedAt ?? -9999) > 5000) this.shift(slot);
    if (at !== this.lastAt || slot.media.ended) { if (far && this.stuckSince && now - this.stuckSince > 700) this.net.stopped(f); this.lastAt = at; this.stuckSince = now; if (this.problem?.stuck && this.problem.part === slot.part.id) this.problem = null; return; }
    if (!this.stuckSince) this.stuckSince = now;
    const still = now - this.stuckSince;
    if (slot.tube) return this.watchTube(slot, still, now);
    if (still > 1500 && !slot.retried) { slot.retried = true; wakeSound(); (slot.media.paused || isLed(slot.media) ? slot.media.play() : Promise.resolve()).catch(() => {}).finally(() => setTimeout(() => { slot.retried = false; }, 1500)); } // a song in another key, or an endless one, goes through the sound card's own clock. That one stops with the speakers and has to be woken
    if (still > 1000 && far && f?.type === 'song' && !this.away?.has(f.id)) return void this.tryAgain(slot, f.id); // it is on this device by now
    if (still > 2500 && far && f && !slot.media.paused && !this.net.weak) this.net.slow(f);
    if (still > (this.shifting ? 12000 : 4000) && !this.problem) { this.problem = { part: slot.part.id, stuck: true, text: far ? 'The internet is too slow for this file. Press Pause, or choose another item' : 'This item has stopped moving. Press Pause, or choose another item' }; this.changed(); }
  }

  // YouTube loads by itself again when the internet is back. It is opened again only when that doesn't help. Before the video it can also be an ad, and nobody can know that here.
  watchTube(slot, still, now) {
    const back = this.netAt && this.netAt > this.stuckSince && now - this.netAt > 6000; if (navigator.onLine && (back || still > 50000) && slot.tries < 4) { this.netAt = 0; this.stuckSince = now; return void this.tryAgain(slot, slot.tracks[slot.track].id); }
    if (still > 4000 && !this.problem) { this.problem = { part: slot.part.id, stuck: true, text: !navigator.onLine ? 'The internet stopped. This item goes on by itself when it is back. Or press Pause' : `YouTube ${slot.media.began ? 'is still loading' : 'shows an ad or is still loading'}. It goes on by itself, or press Pause` }; this.changed(); }
  }
  // Somebody pressed Play or Pause on a keyboard or on headphones, and YouTube took that press for itself. So it counts here too.
  taken(slot) { if (slot !== this.on || slot.changing || slot.held) return; if (this.state === 'playing' && !slot.ending) this.pause(); else if (this.state === 'paused') this.resume(); }

  ended(slot, action) {
    if (action === 'repeat') {
      const soft = !this.fixed && slot.tracks.length ? fadesOf(slot.part, slot.files)[0] : 0; slot.ending = false; slot.silentTime = 0; slot.level = soft ? 0 : 1; slot.ramp = null; slot.comes = soft; // it begins again as softly as the first time
      if (!slot.tracks.length) return;
      if (slot.tracks.length === 1 || this.song) { slot.media.currentTime = slot.tracks[slot.track].from; slot.media.play().catch(e => this.failed(slot, e)); this.volumes(); return; }
      const first = this.goodTrack(slot, 0); this.one = undefined; return first < 0 ? this.giveUp(slot) : void this.goTrack(slot, first);
    }
    if (slot.part.atEnd === 'silence' || this.silence) this.bed.stop(this.bedTime); this.undo = null; this.endedItself = true; this.settle(slot.part); this.finish(0.5);
  }

  failed(slot, error) {
    if (!slot.part || error?.name === 'AbortError') return;
    const id = slot.part.kind === 'video' ? slot.part.video : slot.tracks[slot.track]?.id, silent = isOut(error), tube = isTube(id), far = silent || tube || this.streams(slot) || !!this.away?.has(id); if (tube && error?.refused) this.refused.add(id);
    if (slot !== this.on) {
      if (slot === this.leaving || slot.used) return; // start() sees it itself
      slot.clear(); if (error?.refused) { /* it is tried again only when somebody presses Play */ } else if (far) { clearTimeout(this.retry); this.retry = setTimeout(() => this.show && this.prepare(), 5000); } else this.missing.add(id); // the internet may be back in a moment
      return this.changed();
    }
    if (slot.changing) return;
    if (silent) { if (performance.now() - (slot.silentAt ?? -99999) > 60000) { slot.silentAt = performance.now(); slot.silences = 0; } return ++slot.silences < 60 ? void this.tryAgain(slot, id, true) : this.giveUp(slot); }
    if (tube && error?.refused) return this.giveUp(slot, error.says); slot.bad.set(slot.track, performance.now());
    const other = slot.tracks.length > 1 ? this.goodTrack(slot, slot.track + 1, this.action(slot) === 'repeat') : -1;
    if (other >= 0) { this.note = { text: `“${slot.files[id]?.name || 'A song'}” couldn’t play, so another song of this item plays`, at: Date.now() }; return void this.goTrack(slot, other); }
    if (far && slot.tries < 4) return void this.tryAgain(slot, id);
    this.giveUp(slot);
  }
  // The internet stopped in the middle. The last picture stays, and the part goes on from the same second.
  // silent: the speakers went away, or changed. The file itself is fine.
  async tryAgain(slot, id, silent = false) {
    const turn = ++slot.turn, since = performance.now(), here = () => slot === this.on && turn === slot.turn; slot.changing = true; if (!silent) slot.tries++;
    const says = () => { this.problem = { part: slot.part.id, stuck: true, text: silent ? 'The speakers stopped. Check their cable. This item goes on by itself' : 'The internet stopped. This item goes on by itself when it is back. Or press Pause' }; this.changed(); }; if (silent) await wait(300); else says();
    while (here() && (this.state === 'paused' || performance.now() - since < 45000)) {
      if (silent && performance.now() - since > 1500 && !this.problem) says(); if (!silent) slot.urls.delete(id); const url = await this.url(slot, id).catch(() => null), there = url && (silent || url.startsWith('blob:') || (isTubeUrl(url) ? navigator.onLine : await fetch(url, { headers: { Range: 'bytes=0-1' }, cache: 'no-store' }).then(r => r.ok, () => false)));
      if (!here()) return;
      if (there) try { await this.loadTrack(slot, slot.track, slot.spot); if (this.state === 'playing') await begin(slot.media); if (!here()) return; slot.changing = false; if (this.state === 'playing') { slot.stands = null; slot.thaw(); } this.stuckSince = 0; this.problem = null; return this.changed(); } catch { /* not yet */ }
      await wait(silent ? 500 : 1500);
    }
    if (here()) { slot.changing = false; this.giveUp(slot); }
  }
  giveUp(slot, why = 'This file stopped playing. Choose it again, or another item') {
    const back = { id: slot.part.id, at: Math.max(0, slot.place - 1), name: slot.part.name };
    this.problem = { part: slot.part.id, text: why };
    this.settle(slot.part); this.finish(0.3); this.undo = back; this.changed();
  }

  // May it begin without its sound, when the browser doesn't allow that yet? Once it is allowed, it is heard.
  get silently() { return mutely; }
  set silently(on) { mutely = !!on; if (on) return this.slots.forEach(s => { if (!s.part) s.audio = s.watch(voice()); }); for (const s of this.slots) if (s.part && s.media.muted) s.media.muted = false; if (this.problem?.text === this.allow) this.problem = null; for (const b of this.beds) if (b.problem === this.allow) { b.problem = null; if (b.wanted && !b.on) b.start(1); } }

  // ---- telling the control window, and remembering the place ----
  remember() {
    if (this.blank) return; // it plays along with another laptop, and hasn't heard it yet. So it has no place of its own, and the one from before stays
    const p = this.on ? { id: this.on.part.id, at: Math.max(0, this.position() - 1), name: this.on.part.name } : this.from?.ready ? { ...this.from, name: this.part(this.from.id)?.name } : null;
    try { localStorage.setItem(this.where, JSON.stringify({ on: p, undo: this.undo || null, nextId: this.nextId, plan: this.plan, lastId: this.lastId, run: this.run, lasts: this.lasts, lastDisplays: this.lastDisplays, doneIds: this.doneIds, times: this.times, master: this.muted ?? this.master, loud: this.loud, bed: this.bedPick, lent: this.borrows, when: Date.now(), show: this.show?.id })); } catch { /* the show goes on */ }
  }
  recall(last = null) { // last: where another device was that played the show
    this.again = null;
    try {
      const w = last || JSON.parse(localStorage.getItem(this.where));
      if (!w || w.show !== this.show?.id || Date.now() - w.when > 12 * 3600e3) return;
      this.lastDisplays = { ...w.lastDisplays };
      if (Array.isArray(w.lent)) for (const f of w.lent) this.lend(f); this.times = w.times || null; this.doneIds = (w.doneIds || []).filter(id => this.part(id) || runWith(this.show, id)); const same = !w.run || w.run === this.run; this.lasts = { ...w.lasts, ...(same ? {} : { [w.run]: w.lastId ?? null }) }; this.master = Number.isFinite(w.master) ? w.master : 0.8; this.muted = null; this.loud = w.loud ?? null;
      this.chosen = false; this.plan = this.part(w.plan) ? w.plan : null; this.lastId = (same ? w.lastId : this.lasts[this.run]) ?? null; delete this.lasts[this.run]; this.bedPick = w.bed ?? null; this.setTheBed();
      if (this.part(w.nextId)) this.nextId = w.nextId; else if (this.part(this.lastId)) this.nextId = this.following(this.lastId);
      const there = x => x && x.id !== BACKUP && this.part(x.id) ? x : null, on = there(w.on), stood = on && !partProblem(this.part(on.id), this.show.files, this.missing) ? on : null;
      this.from = stood && { id: stood.id, at: stood.at, ...(stood.ready ? { ready: true } : {}) }; this.half = stood && !isPick(stood.id) ? stood.id : null; if (stood) this.nextId = stood.id; this.undo = stood ? there(w.undo) : on || there(w.undo); // what was on stands ready, at the same second
      if (!isPick(this.nextId) && this.nextId !== (this.lastId ? this.expected() : this.first())) this.plan ??= this.nextId; // the order of the day says another one, so somebody chose it, and a change in the show doesn't move it
      this.prepare(); this.changed();
    } catch { /* nothing to recall */ }
  }
  // How far the planned times have moved. An item that is taken back, with Reset media or with the clicker, wasn't on. When the reset itself is taken back, it was.
  countTimes(id, fresh, back) { const x = this.untold; this.untold = null; this.times = back && x?.id === id && x.now === this.times ? x.was : (fresh ? started : elsewhere)(this.show.parts, this.times, id); }
  takeBack(id) { const was = this.times; this.times = forgotten(was, id); this.untold = { id, was, now: this.times }; }
  // An item started late or early: whether the times after it move along, or whether the first ones come back.
  late(answer) { this.times = answer.original ? original(this.times) : answered(this.show.parts, this.times, answer); this.changed(); }

  // What plays goes away softly first, and nothing brings it back.
  startOver() { if (this.on) this.fadeOut(); if (this.leaving) this.leaving.stopping = false; this.ahead = this.from = this.half = null; this.bedAt = 0; this.bed.stop(1); this.dropStill(); this.again = null; this.doneIds = this.doneIds.filter(id => !isPick(id) && !this.part(id) && runWith(this.show, id)); this.undo = this.times = this.untold = null; this.problem = null; this.lastId = null; this.plan = null; this.chosen = false; this.nextId = this.first(); this.bedPick = null; this.setTheBed(); this.bed.rewind(); this.prepare(); this.changed(); }

  // Everything of it, because a phone or another laptop may have to go on from here.
  get timesNow() { const t = timesOf(this.times); return t.last || Object.keys(t.moves).length ? t : null; }
  status() {
    const slot = this.on;
    return {
      state: this.state, currentId: slot?.part.id ?? null, position: this.position(), length: this.length(), track: slot ? this.upOf(slot) : 0, tracks: slot ? slot.tracks.length : 0,
      shows: slot && { kind: slot.part.kind, picture: slot.part.picture, video: slot.part.video, songs: slot.part.songs, photos: slot.part.photos, start: slot.part.start, end: slot.part.end }, // what was loaded: the list may say something newer by now
      runs: this.state === 'playing' && !!slot && !slot.held && !slot.jump && !slot.changing && this.halts !== slot && !(this.stuckSince && performance.now() - this.stuckSince > STANDS), overId: this.overId ?? null, photo: slot?.photo ?? -1, trackId: slot?.tracks[this.upOf(slot)]?.id ?? null, key: slot ? this.keyOf(slot, this.upOf(slot)) : 0, endless: !!slot?.loop?.endless, turns: slot?.loop?.endless ? slot.loop.turns : null, played: slot?.played ?? 0, nextId: this.nextId, plan: this.plan, planned: this.show ? this.planned() : null, lastId: this.lastId ?? null, run: this.run, lasts: this.lasts, goes: this.goes, loops: this.loops, rounds: this.rounds, song: this.song, held: !!slot?.held, keep: this.keep === true, black: this.black, returned: this.black && this.returnAt !== null, second: !!this.face && this.face === this.show?.display2, face: this.face, quiet: this.quiet, fades: 2, again: !slot && this.again?.id === this.nextId ? this.again : null, master: this.master, muted: this.muted, loud: this.level(), level: slot ? slot.level : 0, sound: slot?.tracks.length ? slot.media.volume : 0,
      apart: true, background: this.background, silent: this.background && this.silence, bedVolume: this.bed.volume, bedMuted: !!this.bed.mute, speech: this.hushed ?? Math.min(speechOf(this.show), this.master), bedSpeech: this.bedHushed ?? Math.min(bedSpeechOf(this.show), this.bed.volume), bed: this.bed.on ? { id: this.bed.id, name: this.bed.name && titleOf({ name: this.bed.name }), sound: this.bed.media.volume } : null,
      bg: this.bed.bg && { id: this.bed.bg.id, name: this.bed.bg.name, song: this.bed.up, at: Math.round(this.bed.at * 10) / 10, long: Math.round(this.bed.long * 10) / 10, hand: !!this.bedPick, stands: this.bed.stands, seen: this.bedMay && this.bed.pictured && (slot ? !slot.box.classList.contains('on') || !slot.box.classList.contains('has-picture') : !this.leaving?.box.classList.contains('has-picture')) && !this.still }, still: this.still && { id: this.still.id, name: this.still.name },
      problem: this.problem || (this.bed.problem ? { part: BACKUP, text: this.bed.problem } : null), note: this.note && Date.now() - this.note.at < 20000 ? this.note.text : null, weak: this.net.weak && !!this.away?.size, low: !!slot?.low, undo: this.back, doneIds: this.doneIds, times: this.timesNow, starting: this.starting && this.starting.ask === this.asked ? this.starting.id : null, from: !slot && this.from?.id === this.nextId ? this.from : null, using: [...new Set([...(this.display ? [this.display.id] : []), ...[...this.beds, ...this.under.beds, ...this.front.beds, ...this.films.beds].flatMap(b => b.using), ...(this.still ? [fileOf(this.still.id)] : []), ...this.slots.filter(s => s.part && (s === this.on || s === this.leaving || s.used)).flatMap(s => Object.keys(s.files))])],
      gone: [slot, this.leaving].map(s => s?.part).find(p => p && !this.part(p.id)) ?? null, // it is on now, but not in the order any more
      lent: this.borrows, blocked: this.blocked, missing: [...this.missing], fading: this.leaving?.stopping && this.leaving.ramp ? { id: this.leaving.part.id, name: this.leaving.part.name, position: this.position(this.leaving), left: Math.max(0, this.leaving.ramp.ms * (1 - (performance.now() - this.leaving.ramp.start) / this.leaving.ramp.ms)) / 1000 } : null, chosen: !!this.chosen, justEnded: this.state === 'waiting' && performance.now() - (this.endedAt ?? -9999) < 1000, changedShow: this.show?.changed ?? null,
    };
  }
  changed() { this.told = performance.now(); this.dispatchEvent(new CustomEvent('status', { detail: this.status() })); }
}

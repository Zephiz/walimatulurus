// The big screen's player. It owns the picture, the sound and the running order,
// so the show carries on even if the control window is reloaded or closed.
import { LoopMedia, decodeSong } from './loop-player.js';
import { BACKUP, after, endAction, endless, photoAt, photoTime, tracksToPlay, partLength, partProblem } from './logic.js';

const REMEMBER = 'wedding-show-where';

class Slot {
  constructor(root, onError) {
    this.box = root;
    this.box.innerHTML = '<video playsinline disablepictureinpicture></video><img alt=""><img alt="">';
    this.video = this.box.querySelector('video');
    this.images = [...this.box.querySelectorAll('img')];
    this.audio = new Audio();
    this.level = 0; this.ramp = null; this.urls = new Map(); this.token = 0;
    for (const el of [this.video, this.audio]) {
      el.preload = 'auto';
      el.addEventListener('error', () => { if (el.getAttribute('src')) onError(this, el.error); });
    }
    this.clear();
  }
  get media() { return this.loop || (this.part?.kind === 'video' ? this.video : this.audio); }
  clear() {
    this.token++; this.loop?.close(); this.loop = null; this.played = 0;
    for (const el of [this.video, this.audio]) { el.pause(); if (el.getAttribute('src')) { el.removeAttribute('src'); el.load(); } }
    for (const img of this.images) { img.removeAttribute('src'); img.classList.remove('on'); }
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    this.part = null; this.stopping = false; this.tracks = []; this.track = 0; this.photo = -1; this.face = 0; this.level = 0; this.ramp = null;
    this.silentTime = 0; this.box.classList.remove('on', 'has-picture');
  }
}

export class Player extends EventTarget {
  constructor({ stage, source, bytes }) {
    super();
    this.source = source; this.bytes = bytes; // the address of a file, and what is in it
    this.slots = [...stage.querySelectorAll('.slot')].map(el => new Slot(el, (slot, error) => this.failed(slot, error)));
    this.rest = stage.querySelector('.rest'); this.curtain = stage.querySelector('.curtain');
    this.show = null; this.missing = new Set();
    this.on = null;         // the slot guests see and hear
    this.leaving = null;    // the slot that is fading away
    this.state = 'waiting'; // waiting, playing, paused
    this.nextId = null; this.auto = true; this.keep = false; this.black = false; this.master = 0.8;
    this.quiet = false; this.duck = 1; // quieter while someone speaks
    this.problem = null; this.undo = null; this.doneIds = []; this.blocked = false;
    this.low = false; this.slow = new Set(); // stream the smaller copies: all of them, or only the files that were too slow
    this.timer = setInterval(() => this.tick(), 50);
  }

  // ---- the show ----
  async setShow(show, missing, away = new Set()) {
    this.show = show; this.missing = missing; this.away = away; this.auto = show.auto;
    const stands = show.parts.find(p => p.id === this.nextId);
    if (!stands) this.chosen = false;
    if (!this.chosen && (!stands || partProblem(stands, show.files, missing) || (this.lastId && this.on))) this.nextId = this.lastId && this.part(this.lastId) ? this.following(this.lastId) : this.first();
    if (this.on?.part) { // volume, fades and what happens at the end can change while it plays
      const fresh = this.part(this.on.part.id);
      if (fresh) for (const k of ['name', 'note', 'volume', 'fadeOut', 'atEnd']) this.on.part[k] = fresh[k];
      if (fresh && this.on.loop) this.on.loop.setJumps(show.files[this.on.part.songs[0]]?.loop);
    }
    const file = show.restPicture && show.files[show.restPicture];
    if (this.restId !== (file?.id ?? null)) { if (this.restUrl) URL.revokeObjectURL(this.restUrl); this.restId = file?.id ?? null; this.restUrl = file ? await this.source(file, false) : null; }
    this.rest.style.backgroundImage = this.restUrl ? `url("${this.restUrl}")` : 'none';
    this.prepare(); this.changed();
  }
  // The next part that can really play. A part with a missing file is passed over, and the control screen says so.
  following(id) { let p = after(this.show.parts, id); while (p && partProblem(p, this.show.files, this.missing)) p = after(this.show.parts, p.id); return p?.id ?? null; }
  first() { return this.show?.parts.find(p => !partProblem(p, this.show.files, this.missing))?.id ?? null; }
  part(id) { return id === BACKUP ? this.show?.backup || null : this.show?.parts.find(p => p.id === id) || null; }
  get current() { return this.on?.part || null; }
  get idle() {
    const free = this.slots.filter(s => s !== this.on && s !== this.leaving);
    return free.find(s => s.part && !s.used) || free[0] || null;
  }

  async url(slot, id) {
    if (slot.urls.has(id)) return slot.urls.get(id);
    const file = this.show.files[id]; const token = slot.token;
    const url = file && await this.source(file, this.low || this.slow.has(id));
    if (token !== slot.token) return null;
    if (!url) throw new Error('missing');
    if (!slot.urls.has(id)) slot.urls.set(id, url);
    return slot.urls.get(id);
  }

  async load(slot, part, at = 0) {
    slot.clear();
    const token = slot.token;
    slot.part = structuredClone(part);
    slot.tracks = tracksToPlay(part, this.show.files);
    let left = at, index = 0;
    while (index < slot.tracks.length - 1 && left >= slot.tracks[index].to - slot.tracks[index].from) { left -= slot.tracks[index].to - slot.tracks[index].from; index++; }
    slot.track = index; slot.silentTime = at;
    slot.box.classList.toggle('has-picture', part.kind === 'video' || part.kind === 'photos' || !!part.picture);
    slot.ready = (async () => {
      if (part.kind === 'photos') await this.showPhoto(slot, Math.max(0, photoAt(part, this.show.files, at)), true);
      if (part.kind === 'music' && part.picture) { slot.images[0].src = await this.url(slot, part.picture) || ''; slot.images[0].classList.add('on'); }
      if (slot.tracks.length && !(this.bytes && endless(part) && await this.loadLoop(slot, at, token))) { if (token === slot.token) await this.loadTrack(slot, index, left); }
      return token === slot.token;
    })();
    slot.ready.catch(() => {});
    return slot.ready;
  }

  // The whole song is kept in memory, so it also plays on when the internet goes. If anything is wrong with it, it repeats in the usual way.
  async loadLoop(slot, at, token) {
    const { id, from, to } = slot.tracks[0], file = this.show.files[id];
    try {
      const song = await decodeSong(await this.bytes(file)); if (token !== slot.token) return true;
      slot.loop = new LoopMedia(song, file.loop, { from, to }); slot.loop.currentTime = from + at; slot.loop.volume = this.volumeOf(slot); return true;
    } catch (error) { console.warn(error); return false; }
  }

  async loadTrack(slot, index, offset = 0) {
    const track = slot.tracks[index]; const url = await this.url(slot, track.id);
    if (!url) return;
    slot.track = index;
    slot.media.src = url;
    slot.media.currentTime = track.from + offset;
    slot.media.volume = this.volumeOf(slot);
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
    if (!first) slot.face = 1 - slot.face;
    slot.images.forEach((el, i) => el.classList.toggle('on', i === slot.face));
    const nextId = slot.part.photos[(index + 1) % slot.part.photos.length];
    this.url(slot, nextId).then(u => { if (u) { const warm = new Image(); warm.src = u; warm.decode?.().catch(() => {}); } }).catch(() => {});
  }

  // Changes when the part changes, and also when a file it needs was downloaded, so the copy on this laptop is used.
  makeOf(part) { return JSON.stringify([part, [...part.songs, ...part.photos, part.video, part.picture].filter(id => this.away?.has(id)).map(id => id + (this.low || this.slow.has(id))), endless(part) ? this.show.files[part.songs[0]]?.loop : 0]); }
  setLow(on) { this.low = !!on; this.prepare(); this.changed(); } // the part that is on now carries on as it is

  // Loads the next part ahead of time, so it starts at once.
  prepare() {
    if (this.starting) return; // a part is just about to start in the free place. What follows is loaded after that
    const slot = this.idle, part = this.part(this.nextId);
    if (!slot || !part || !this.show) return;
    if (partProblem(part, this.show.files, this.missing)) { if (slot.part) slot.clear(); return; }
    if (slot.part?.id === part.id && slot.made === this.makeOf(part) && !slot.used) return;
    this.load(slot, part); slot.made = this.makeOf(part); slot.used = false;
  }

  // ---- what the operator does ----
  // A chosen part always waits for Play, whatever the part before it is set to do.
  choose(id) {
    if (!this.part(id)) return;
    this.nextId = id; this.chosen = this.state !== 'waiting'; this.chosenAt = performance.now();
    this.prepare(); this.changed();
  }
  unchoose() {
    if (this.leaving?.stopping) return this.keepPlaying();
    if (!this.chosen) return;
    this.chosen = false; this.nextId = this.lastId && this.part(this.lastId) ? this.following(this.lastId) : this.first();
    this.prepare(); this.changed();
  }
  // Space. While something is on, it only pauses or continues that part.
  space() {
    if (this.leaving?.stopping) { this.leaving.clear(); this.leaving = null; this.prepare(); this.changed(); return; } // during a fade out: silent at once
    if (this.state === 'playing') return this.pause();
    if (this.state === 'paused') return this.resume();
    return this.startReady();
  }
  // Right arrow, a clicker, and the Next button. While something is on, the first press chooses and the second starts.
  next() {
    if (this.leaving?.stopping) return;
    if (this.state === 'waiting') return this.startReady();
    if (!this.nextId || performance.now() - this.on.startedAt < 1000) return;
    if (!this.chosen) return this.choose(this.nextId);
    if (performance.now() - this.chosenAt < 600) return; // one nervous double press is one press
    this.setBlack(false); return this.play(this.nextId);
  }
  startReady() {
    if (!this.nextId || performance.now() - (this.endedAt ?? -9999) < 1000) return; // a late press, meant for the part that just ended
    this.setBlack(false); return this.play(this.nextId);
  }
  enter() { if (this.state === 'waiting') return this.startReady(); if (this.chosen && performance.now() - this.chosenAt >= 300) { this.setBlack(false); return this.play(this.nextId); } }

  async play(id, at) {
    const mine = this.starting = {};
    try { await this.start(id, at); } finally { if (this.starting === mine) { this.starting = null; if (this.show) this.prepare(); } }
  }
  async start(id = this.nextId, at = 0) {
    const part = this.part(id);
    if (!part) return;
    const problem = partProblem(part, this.show.files, this.missing);
    if (problem) { this.problem = { part: part.id, text: problem }; this.changed(); return; } // guests keep what they have
    const ask = this.asked = (this.asked || 0) + 1;
    if (this.leaving) { this.leaving.clear(); this.leaving = null; }
    const slot = this.idle;
    let ok = true, token = -1;
    try {
      if (!(slot.part?.id === id && slot.made === this.makeOf(part) && !slot.used && !at)) { this.load(slot, part, at); slot.made = this.makeOf(part); }
      slot.used = true; token = slot.token;
      ok = await slot.ready;
      if (ask !== this.asked || !ok) { if (slot.token === token) slot.clear(); return; }
      if (slot.tracks.length) { slot.media.volume = part.fadeIn ? 0 : this.volumeOf(slot, 1); const slow = setTimeout(() => { if (ask === this.asked) { this.problem = { part: id, text: `“${part.name}” is still loading. The internet is slow`, stuck: true }; this.changed(); } }, 5000); try { await slot.media.play(); } finally { clearTimeout(slow); } }
    } catch (error) {
      if (ask !== this.asked) { if (slot.token === token) slot.clear(); return; }
      this.blocked = error?.name === 'NotAllowedError';
      this.problem = { part: id, text: this.blocked ? 'Click once on the big screen window to allow sound' : 'This part didn’t start. The one before is still on.' };
      slot.clear(); this.changed(); return;
    }
    if (ask !== this.asked) { if (slot.token === token) slot.clear(); return; }
    this.blocked = false; this.problem = null;
    const old = this.on;
    if (old) {
      if (this.state !== 'waiting') this.undo = { id: old.part.id, at: this.position(old), name: old.part.name };
      if (old.part.id !== id) this.done(old.part.id);
      this.leaving = old; this.fade(old, 0, Math.min(old.part.fadeOut, 2), () => { old.clear(); if (this.leaving === old) this.leaving = null; this.prepare(); });
    }
    this.on = slot; this.state = 'playing'; this.keep = false; slot.ending = false; slot.startedAt = performance.now();
    slot.box.style.zIndex = 2; if (old) old.box.style.zIndex = 1;
    slot.level = part.fadeIn ? 0 : 1; this.fade(slot, 1, part.fadeIn);
    slot.box.style.transitionDuration = `${Math.max(0.4, Math.min(part.fadeIn, 2))}s`;
    slot.box.classList.add('on');
    if (id !== BACKUP) { this.lastId = id; this.nextId = this.following(id); this.chosen = false; } // backup music leaves the plan as it was
    this.quiet = false; this.stuckSince = 0;
    this.prepare(); this.changed();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused'; const slot = this.on;
    this.fade(slot, 0, 0.35, () => { if (this.state === 'paused' && this.on === slot) slot.media.pause(); });
    this.changed();
  }
  async resume() {
    if (this.state !== 'paused') return;
    const slot = this.on;
    try { if (slot.tracks.length) await slot.media.play(); } catch { this.problem = { part: slot.part.id, text: 'Click once on the big screen window to allow sound' }; this.changed(); return; }
    this.state = 'playing'; this.problem = null; slot.box.classList.add('on');
    this.fade(slot, 1, 0.35); this.changed();
  }
  // Sound and picture go away softly. The place is kept, so Undo can bring the part back.
  fadeOut(seconds = this.current?.fadeOut || 3) {
    this.asked = (this.asked || 0) + 1; // also stops a part that was just about to start
    const slot = this.on; if (!slot || this.state === 'waiting') return;
    const back = { id: slot.part.id, at: this.position(slot), name: slot.part.name };
    const silent = this.state === 'paused';
    this.finish(silent ? 0.5 : Math.max(1, seconds)); this.undo = back;
    if (this.leaving) this.leaving.stopping = !silent;
    this.changed();
  }
  keepPlaying() {
    const slot = this.leaving; if (!slot?.stopping || this.on) return;
    slot.stopping = false; this.leaving = null; this.on = slot; this.state = 'playing'; this.undo = null; slot.ending = false;
    slot.box.style.transitionDuration = '0.4s'; slot.box.classList.add('on'); this.fade(slot, 1, 0.4); this.doneIds = this.doneIds.filter(id => id !== slot.part.id);
    this.changed();
  }
  finish(seconds) {
    const slot = this.on; if (!slot) return;
    this.done(slot.part.id);
    if (this.leaving) this.leaving.clear();
    this.on = null; this.state = 'waiting'; this.leaving = slot; this.keep = false; this.quiet = false; this.endedAt = performance.now();
    slot.box.style.transitionDuration = `${Math.max(0.5, seconds)}s`; slot.box.classList.remove('on');
    this.fade(slot, 0, seconds, () => { slot.clear(); if (this.leaving === slot) this.leaving = null; this.prepare(); });
    this.changed();
  }
  done(id) { if (id !== BACKUP && !this.doneIds.includes(id)) this.doneIds.push(id); }
  goBack() { const u = this.undo; if (u) { this.undo = null; this.play(u.id, u.at); } }
  setBlack(on) { this.black = !!on; this.curtain.classList.toggle('on', this.black); this.changed(); }
  setKeep(on) { this.keep = !!on && !!this.on; this.changed(); }
  setQuiet(on) { this.quiet = !!on && !!this.on; this.changed(); }
  setAuto(on) { this.auto = !!on; this.changed(); }
  setMaster(v) { this.master = Math.min(1, Math.max(0, Number(v))); this.volumes(); this.changed(); }
  jump(seconds) { if (this.on) this.moveTo(this.position() + seconds); }
  async moveTo(at) { // moves inside the part that is on, without the picture leaving
    const slot = this.on; if (!slot) return;
    at = Math.max(0, Math.min(this.length() - 1, at)); let index = 0, left = at;
    while (index < slot.tracks.length - 1 && left >= slot.tracks[index].to - slot.tracks[index].from) { left -= slot.tracks[index].to - slot.tracks[index].from; index++; }
    slot.silentTime = at; slot.ending = false; if (this.state === 'playing') { slot.level = 1; slot.ramp = null; }
    if (!slot.tracks.length) return this.changed();
    if (index === slot.track) slot.media.currentTime = slot.tracks[index].from + left;
    else { await this.loadTrack(slot, index, left); if (this.state === 'playing') await slot.media.play().catch(() => {}); }
    this.volumes(); this.changed();
  }

  // ---- sound ----
  volumeOf(slot, level = slot.level) { return Math.min(1, Math.max(0, (slot.part?.volume ?? 1) * this.master * level * this.duck)); }
  volumes() { for (const s of this.slots) if (s.part) s.media.volume = this.volumeOf(s); }
  fade(slot, to, seconds, done) {
    if (!seconds) { slot.level = to; slot.ramp = null; if (slot.part) slot.media.volume = this.volumeOf(slot); done?.(); return; }
    slot.ramp = { from: slot.level, to, start: performance.now(), ms: seconds * 1000, done };
    if (to === 0 && slot !== this.on) { slot.box.style.transitionDuration = `${seconds}s`; slot.box.classList.remove('on'); }
  }

  // ---- time ----
  position(slot = this.on) {
    if (!slot?.part) return 0;
    if (!slot.tracks.length) return slot.silentTime;
    const before = slot.tracks.slice(0, slot.track).reduce((s, t) => s + t.to - t.from, 0);
    return Math.max(0, before + slot.media.currentTime - slot.tracks[slot.track].from);
  }
  length(slot = this.on) { return slot?.part ? partLength(slot.part, this.show.files) : 0; }

  tick() {
    const now = performance.now(), step = Math.min(1, (now - (this.last || now)) / 1000); this.last = now;
    for (const slot of this.slots) {
      const r = slot.ramp; if (!r) continue;
      const t = Math.min(1, (now - r.start) / r.ms);
      slot.level = r.from + (r.to - r.from) * t;
      if (slot.part) slot.media.volume = this.volumeOf(slot);
      if (t === 1) { slot.ramp = null; r.done?.(); }
    }
    const wanted = this.quiet ? 0.2 : 1;
    if (this.duck !== wanted) { this.duck = wanted > this.duck ? Math.min(wanted, this.duck + step * 1.3) : Math.max(wanted, this.duck - step * 1.3); this.volumes(); }
    const slot = this.on;
    if (slot && this.state === 'playing') {
      const part = slot.part;
      this.watch(slot, now);
      slot.played += step; if (!slot.tracks.length) slot.silentTime += step;
      if (part.kind === 'photos') this.showPhoto(slot, photoAt(part, this.show.files, this.position(slot)));
      const track = slot.tracks[slot.track], media = slot.media;
      const lastTrack = slot.track >= slot.tracks.length - 1;
      const left = this.length(slot) - this.position(slot);
      let action = endAction(part, { auto: this.auto, keepRepeating: this.keep });
      if (action === 'next' && this.chosen) action = 'stop';
      if (slot.loop) slot.loop.endless = action === 'repeat';
      const over = slot.loop?.endless ? false : track ? media.ended || media.currentTime >= track.to - 0.06 : left <= 0;
      if (over && !lastTrack) { if (!slot.changing) { slot.changing = true; this.loadTrack(slot, slot.track + 1).then(() => this.state === 'playing' && slot === this.on && media.play()).catch(e => this.failed(slot, e)).finally(() => { slot.changing = false; }); } }
      else if (over && !slot.changing) this.ended(slot, action);
      else if (action !== 'repeat' && lastTrack && part.fadeOut && left <= part.fadeOut && !slot.ending) { slot.ending = true; this.fade(slot, 0, Math.max(0.05, left)); }
      else if (action === 'repeat' && slot.ending) { slot.ending = false; this.fade(slot, 1, 0.5); } // Keep repeating was pressed during the last fade
    }
    if (now - (this.told || 0) > 200) this.changed();
    if (now - (this.saved || 0) > 1000) { this.saved = now; this.remember(); }
  }

  // Something outside the show can stop a file: a pulled speaker cable, a busy laptop. Try to start it again, then say so.
  watch(slot, now) {
    if (!slot.tracks.length || slot.changing) return;
    const at = slot.media.currentTime;
    if (at !== this.lastAt || slot.media.ended) { this.lastAt = at; this.stuckSince = now; if (this.problem?.stuck) this.problem = null; return; }
    if (!this.stuckSince) this.stuckSince = now;
    const still = now - this.stuckSince;
    if (still > 1500 && slot.media.paused && !slot.retried) { slot.retried = true; slot.media.play().catch(() => {}).finally(() => setTimeout(() => { slot.retried = false; }, 1500)); }
    const id = slot.tracks[slot.track]?.id; if (still > 4000 && this.away?.has(id) && this.show.files[id]?.small && !this.low && !this.slow.has(id)) return void this.useSmall(slot);
    if (still > 4000 && !this.problem) { this.problem = { part: slot.part.id, stuck: true, text: this.away?.has(id) ? 'The internet is too slow for this file. Press Backup music, or choose another part' : 'This part has stopped moving. Press Backup music, or choose another part' }; this.changed(); }
  }

  // The internet is too slow for the full video: carry on with the smaller copy, from the same second.
  async useSmall(slot) {
    const track = slot.tracks[slot.track], at = slot.media.currentTime - track.from; this.slow.add(track.id); slot.urls.delete(track.id); slot.changing = true;
    try { await this.loadTrack(slot, slot.track, at); if (this.state === 'playing' && slot === this.on) await slot.media.play(); this.note = { text: 'The internet was slow, so this video now plays in lower quality', at: Date.now() }; }
    catch (error) { this.failed(slot, error); } finally { slot.changing = false; this.stuckSince = 0; this.changed(); }
  }

  ended(slot, action) {
    if (action === 'repeat') {
      slot.ending = false; slot.silentTime = 0; slot.level = 1; slot.ramp = null;
      if (!slot.tracks.length) return;
      if (slot.tracks.length === 1) { slot.media.currentTime = slot.tracks[0].from; slot.media.play().catch(e => this.failed(slot, e)); this.volumes(); return; }
      slot.changing = true;
      this.loadTrack(slot, 0).then(() => slot === this.on && this.state === 'playing' && slot.media.play()).catch(e => this.failed(slot, e)).finally(() => { slot.changing = false; });
      return;
    }
    const next = action === 'next' ? after(this.show.parts, slot.part.id) : null;
    if (next && !partProblem(next, this.show.files, this.missing)) { slot.changing = true; this.play(next.id).finally(() => { slot.changing = false; if (this.on === slot) this.finish(0.5); }); return; }
    if (next) this.problem = { part: next.id, text: `${partProblem(next, this.show.files, this.missing)}, so it didn’t start` };
    this.undo = null; this.finish(0.5);
  }

  failed(slot, error) {
    if (slot !== this.on) { if (slot.part && slot !== this.leaving) { this.missing.add(slot.media === slot.video ? slot.part.video : slot.tracks[slot.track]?.id); this.changed(); } return; }
    if (error?.name === 'AbortError') return;
    this.problem = { part: slot.part.id, text: 'This file stopped playing. Choose another part.' };
    this.finish(0.3);
  }

  // ---- telling the control window, and remembering the place ----
  remember() {
    const p = this.on && { id: this.on.part.id, at: Math.max(0, this.position() - 1), name: this.on.part.name };
    try { localStorage.setItem(REMEMBER, JSON.stringify({ on: p, nextId: this.nextId, lastId: this.lastId, doneIds: this.doneIds, auto: this.auto, master: this.master, when: Date.now(), show: this.show?.id })); } catch { /* the show goes on */ }
  }
  recall() {
    try {
      const w = JSON.parse(localStorage.getItem(REMEMBER));
      if (!w || w.show !== this.show?.id || Date.now() - w.when > 12 * 3600e3) return;
      this.doneIds = (w.doneIds || []).filter(id => this.part(id)); this.auto = w.auto !== false; this.master = Number.isFinite(w.master) ? w.master : 0.8;
      if (this.part(w.nextId)) this.nextId = w.nextId;
      this.lastId = w.lastId ?? null;
      if (w.on && this.part(w.on.id)) this.undo = w.on;
      this.prepare(); this.changed();
    } catch { /* nothing to recall */ }
  }
  startOver() { this.doneIds = []; this.undo = null; this.problem = null; this.lastId = null; this.chosen = false; this.nextId = this.first(); this.prepare(); this.changed(); }

  status() {
    const slot = this.on;
    return {
      state: this.state, currentId: slot?.part.id ?? null, position: this.position(), length: this.length(), track: slot ? slot.track : 0, tracks: slot ? slot.tracks.length : 0,
      photo: slot?.photo ?? -1, endless: !!slot?.loop?.endless, played: slot?.played ?? 0, nextId: this.nextId, auto: this.auto, keep: this.keep, black: this.black, quiet: this.quiet, master: this.master, level: slot ? slot.level : 0, sound: slot?.tracks.length ? slot.media.volume : 0,
      problem: this.problem, note: this.note && Date.now() - this.note.at < 20000 ? this.note.text : null, low: this.low, undo: this.undo, doneIds: this.doneIds, blocked: this.blocked, missing: [...this.missing], fading: this.leaving?.stopping && this.leaving.ramp ? { id: this.leaving.part.id, name: this.leaving.part.name, position: this.position(this.leaving), left: Math.max(0, this.leaving.ramp.ms * (1 - (performance.now() - this.leaving.ramp.start) / this.leaving.ramp.ms)) / 1000 } : null, chosen: !!this.chosen, justEnded: this.state === 'waiting' && performance.now() - (this.endedAt ?? -9999) < 1000, changedShow: this.show?.changed ?? null,
    };
  }
  changed() { this.told = performance.now(); this.dispatchEvent(new CustomEvent('status', { detail: this.status() })); }
}

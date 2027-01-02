// The show as the control window sees it: loading, changing, saving, files and the shared folder.
import * as store from './store.js';
import { timeNow } from './late.js';
import { removeOnline, uploadThumb } from './cloud.js';
import { analyse, shapeOf } from './loop-player.js';
import { loudnessOf } from './loudness.js';
import { Net } from './net.js';
import { LONG_SONG, RUNS, allParts, applyDiff, bedName, bedOf, calledIn, cantPlay, diffShow, displayName, filesOfBed, filmIn, isPlaceholder, isTube, keepStarts, keepTube, lend, listOnly, mergePart, needs, noChange, partProblem, partsFrom, partsOf, placeByTime, placeholderFor, putAgain, tellDisplays, putIn, renamed, replaceIn, runOf, runWith, sameName, snapshot, soundsOf, swapFile, swapLinkKeepTrim, markDeleted, takeOut, titleOf, toDefault, toLoop, tracksOf, tubeFile, tubeIdOf, tubeOf, usesOf } from './logic.js';
import { savedFileId } from './tubedl.js';


export class State extends EventTarget {
  constructor(link) {
    super();
    this.link = link; this.show = null; this.missing = new Set(); this.away = new Set();
    this.busy = null;      // { text, done } while files are being copied
    this.failures = [];    // files that could not be added, with the reason
    this.adds = [];        // what was added to the day, one step for each time, so that Undo goes back step by step. as: how the item was then
    this.folder = null; this.folderReady = false; this.theirs = null; this.saveError = null;
    this.cant = new Set(store.cantPlay()); this.testing = false; this.late = new Map(); this.tried = new Set(); this.net = new Net(); // cant: files this laptop can't play, found by opening each one once. tried: those that failed since this page opened. The next page tries them again
    this.getting = null; this.begun = new Map(); // downloads: the ones that were asked for, and how much is here of the ones that aren't finished
    this.taken = []; this.takenHere = new Map(); // files that this device has and another one deleted: { f, uses }. And the ones that were deleted here, with the time
    this.news = []; this.seenIds = null; this.seenIn = null; // files that came in while this page was open, and that nobody here added. seenIds: every file that this page has seen
    this.only = ''; // the category that the lists show now. What is added then belongs to it
    this.lent = new Map(); // videos of YouTube that were found or are on now, without being in the show
    this.looping = null; this.deaf = new Set(); // endless music: the song that is being looked at, and the ones that can't be read
  }
  fire() { this.lookNew(); this.dispatchEvent(new Event('change')); }
  // Files that another device added, or that came out of the shared folder by themselves. A file is new only once, also when it is deleted and put back.
  lookNew() {
    if (!this.show) return; const { files, id } = this.show, all = Object.keys(files); if (this.seenIn !== id) { this.seenIn = id; this.seenIds = new Set(all); this.news = []; return; }
    this.news = this.news.filter(x => files[x]); for (const x of all) if (!this.seenIds.has(x)) { this.seenIds.add(x); if (!isPlaceholder(files[x])) this.news.push(x); }
  }
  // Somebody adds this one here, so nobody has to be told.
  mine(id) { this.seenIds?.add(id); }
  async load() {
    this.show = await store.loadShow(); this.base = structuredClone(this.show); await this.look();
    this.folder = await store.savedFolder().catch(() => null);
    this.folderReady = !!this.folder && await store.allowFolder(this.folder).catch(() => false);
    navigator.storage.persist?.().catch(() => {});
    this.fire();
  }
  // away: not on this laptop. missing: not online either, so it can't play.
  async look() { this.away = await store.missingFiles(this.show); this.missing = store.lacking(this.show, this.away); this.begun = await store.begun(this.toDownload); await this.lookTaken(); this.sweep(); }
  // Somebody reset the show, here or on another device: the files that were deleted leave this device too.
  async sweep() {
    const at = this.show.reset; if (!at || this.busy || this.sweeping || localStorage.getItem('reset') === at) return; this.sweeping = true;
    try { if (await store.sweep(this.show, this.using, this.taken.map(x => x.f.id)) && this.show.reset === at) localStorage.setItem('reset', at); } catch (error) { console.warn(error); } this.sweeping = false;
  }
  get toDownload() { return this.show ? Object.values(this.show.files).filter(f => this.away.has(f.id) && f.online) : []; }
  // “Sync files automatically” in Settings, for this device only: new files are copied onto it by themselves.
  get autoSync() { return localStorage.getItem('autoSync') === 'on'; }
  set autoSync(on) { if (on) localStorage.setItem('autoSync', 'on'); else localStorage.removeItem('autoSync'); }
  // Is there room for a download that nobody asked for? Not while guests see a video that comes from the internet.
  get calm() { const s = this.link.on ? this.link.status : null; return navigator.onLine && !this.net.weak && !(s && (s.weak || s.bg?.stands || s.state === 'playing' && (isTube(s.trackId) || this.away.has(s.trackId) && this.show.files[s.trackId]?.type === 'video'))); }
  // Somebody pressed a button that needs the files: what goes on by itself makes way, and goes on later.
  async makeWay() { if (!this.busy?.quiet) return; this.soft?.abort(); for (let i = 0; i < 100 && this.busy?.quiet; i++) await new Promise(ok => setTimeout(ok, 50)); }
  // Where a file can be watched or heard from: this laptop first, then the internet.
  async source(id) { const f = this.show.files[id]; return f ? store.addressOf(f, this.net.weak || store.heavy(f)) : null; }
  problem(part) { return partProblem(part, this.show.files, this.missing) || cantPlay(part, this.cant); }
  // Files that must stay on this laptop, whatever happens to the list: the ones in the show, and the ones guests see or hear now.
  get using() { return [...Object.keys(this.show.files), ...Object.keys(this.show.def?.files || {}), ...this.taken.map(x => x.f.id), ...(this.link.on && this.link.status.using || [])]; }
  inUse(id) { return !!(this.link.on && this.link.status.using?.includes(id)); }
  // A film that was added on a phone may be one that this laptop can't play. Each file is opened once, while nothing plays.
  async testFiles() {
    if (this.testing || !this.show || this.busy || this.link.on && this.link.status.state !== 'waiting') return;
    const known = store.playsHere(), used = store.usedFiles(this.show), all = Object.values(this.show.files).filter(x => x.type !== 'photo' && !isTube(x)), f = [...all.filter(x => used.has(x.id)), ...all].find(x => !known[x.id] && !this.tried.has(x.id) && (this.late.get(x.id) || 0) < Date.now() && !this.missing.has(x.id)); if (!f) return;
    this.testing = true; const ok = await store.testFile(f).catch(() => null); this.testing = false;
    if (ok === null) this.late.set(f.id, Date.now() + 300000); if (ok === false) this.tried.add(f.id); this.cant = new Set(store.cantPlay()); this.fire();
  }
  // Files that can't be used here.
  lost(id) { return !this.show.files[id] || this.missing.has(id) || this.cant.has(id); }
  // What can be heard of a background here, and whether it shows something.
  heard(bed) { return bed ? soundsOf(bed).filter(id => !this.lost(id)) : []; }
  seen(bed) { return !!bed && [bed.video, ...bed.photos].some(id => id && !this.lost(id)); }
  get problems() { return this.show.parts.map(p => ({ part: p, text: this.problem(p) })).filter(x => x.text); }

  // ---- videos of YouTube ----
  // list: { id, name, duration } of each. They can be drawn and played by their id, and they are in no list.
  borrow(list) { for (const x of list || []) { if (this.lent.has(x?.id)) continue; const f = tubeFile(x); if (f) this.lent.set(f.id, f); } while (this.lent.size > 300) this.lent.delete(this.lent.keys().next().value); }
  lendTo(show) { if (show) for (const f of this.lent.values()) lend(show, f); return show; }
  // Now it belongs to the show, and stands in Videos.
  keepTube(id, audio = false) {
    const f = this.lent.get(id); if (!f || this.locked) return false;
    const video = tubeOf(f.id); if (!video) return false;
    const targetId = tubeIdOf(video, audio), fType = audio ? 'song' : 'video', realId = savedFileId(video, this.show, audio); if (!targetId) return false;
    this.mine(realId || targetId);
    this.quietly(() => this.edit(show => {
      const links = Object.keys(show.files).filter(x => isTube(x) && tubeOf(x) === video && show.files[x]?.type === fType);
      if (realId && show.files[realId]) {
        // The downloaded file of this type is already in our library: use it, never keep a second YouTube link of the same type.
        for (const lid of links) swapLinkKeepTrim(show, lid, realId);
        return;
      }
      for (const lid of links.filter(x => x !== targetId)) { swapFile(show, lid, targetId, { sameRecording: true }); delete show.files[lid]; }
      keepTube(show, { ...structuredClone(f), id: targetId, type: fType, category: this.only });
    }));
    return true;
  }

  // What a video shows now becomes its thumbnail, on every device. The picture goes online first, so nobody fetches the old one under the new address.
  async setThumb(id, video) {
    const at = Math.max(0.1, Math.round(video.currentTime * 10) / 10), thumb = await store.smallPicture(video, video.videoWidth, video.videoHeight), f = this.show.files[id];
    if (!f || this.locked) return; if (f.online && store.onlinePart) await uploadThumb({ id, thumb });
    this.quietly(() => this.edit(show => { if (show.files[id]) Object.assign(show.files[id], { thumbAt: at, thumb }); }));
  }
  // Every change goes through here: it is shown at once, saved, and sent to the big screen.
  // locked: this change is also allowed while the show is locked for the event.
  get locked() { return !!this.show?.lock; }
  edit(change, locked = false) {
    if (this.locked && !locked) return;
    const was = RUNS.map(r => partsOf(this.show, r.id).map(p => ({ id: p.id }))), before = this.trail && !locked ? structuredClone(this.show) : null; change(this.show); keepStarts(this.show, ...was); if (before) this.noteBack(before); this.show.unsent = true; this.fire();
    clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 250);
  }
  // ---- the x beside Done ----
  // While the list is being changed, each change made here is noted the other way round. So the x takes back only these, and nothing that another device did meanwhile.
  begin() { if (!this.trail) { this.trail = []; this.binWas = [...this.bin || []]; } }
  end() { this.trail = this.binWas = null; }
  noteBack(before) { const d = listOnly(diffShow(this.show, before)); if (noChange(d)) return; this.trail.push(d); this.undone = null; }
  // What was saved in an open item stays.
  quietly(work) { const { trail } = this; this.trail = null; try { return work(); } finally { this.trail = trail; } }
  goBack() {
    const { trail, binWas } = this, before = structuredClone(this.show), bin = this.bin; this.end(); if (!trail?.length || this.locked) return;
    this.edit(show => { let now = show; for (const d of trail.reverse()) now = applyDiff(now, d); Object.assign(show, now); });
    this.adds = []; this.bin = binWas; const again = listOnly(diffShow(this.show, before)); this.undone = noChange(again) ? null : { again, bin };
  }
  goForth() { const { undone } = this; if (!undone || this.locked) return; this.undone = null; this.edit(show => Object.assign(show, applyDiff(show, undone.again))); this.bin = undone.bin; }
  async save() {
    clearTimeout(this.timer); this.timer = null;
    const mine = structuredClone(this.show);
    try {
      const saved = await store.saveMerged(this.base, mine); this.base = structuredClone(saved); this.saveError = null;
      if (saved !== mine) this.show = applyDiff(saved, diffShow(mine, this.show)); else this.show.changed = saved.changed;
    } catch (error) { this.saveError = `The last change isn’t saved. ${error.name === 'QuotaExceededError' ? 'The laptop is full.' : 'Try again.'}`; }
    this.link.say('reload'); this.link.tell({ to: 'control', type: 'changed' }); this.fire(); // the big screen, and any other control window
  }
  // Someone changed the show from a phone or another window. Changes made here and not saved yet are kept.
  async sync() {
    const saved = await store.loadShow(), mine = diffShow(this.base, this.show), old = this.show;
    this.show = noChange(mine) ? saved : applyDiff(saved, mine); this.base = structuredClone(saved); this.letGo(old);
    await this.look(); this.fire();
  }
  part(id) { return this.show.parts.find(p => p.id === id); }
  // Heard at once on the big screen, and kept with the song for every device.
  setKey(id, value) { this.link.say('key', { id, value }); this.edit(show => { if (show.files[id]) show.files[id].key = value; }, true); }

  async addFiles(files, { offline = false } = {}) {
    if (this.locked) return []; if (!offline && (!this.busy || this.busy.quiet)) this.failures = []; await this.makeWay(); const list = [...files], added = []; // what went wrong with files that came in at the same time stays
    for (const [i, file] of list.entries()) {
      const text = `Copying ${file.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`;
      this.busy = { text, done: 0 }; this.fire();
      try {
        const id = await store.idOf(file);
        if (!this.show.files[id] || this.away.has(id)) {
          const record = await store.addFile(file, { id, was: this.show.files[id], using: this.using, onProgress: done => { this.busy = { text, done }; this.fire(); } });
          record.category ||= this.only; this.mine(id); this.show.files[id] = store.joined(record, this.show.files[id]); this.missing.delete(id); this.away.delete(id); // the list may be a newer one by now
        }
        added.push(id);
      } catch (error) { this.failures.push({ name: file.name, why: error.message }); }
    }
    this.busy = null; await this.save();
    if (store.onlinePart && this.folderReady && added.length) this.toFolder(false, new Set(added)).catch(() => {});
    return added;
  }
  // Files added in one of the lists stay out of the day. A placeholder with the same name makes way for the real file.
  intoList(ids) {
    this.fill(ids, true);
    // A placeholder that is only in a list has done its work too.
    const files = this.show.files, used = store.usedFiles(this.show), bin = this.bin?.flatMap(r => r.part || []) || [];
    for (const id of ids) for (const old of Object.values(files).filter(f => files[id] && f.id !== id && isPlaceholder(f) && f.type === files[id].type && !used.has(f.id) && sameName(f, files[id]))) { swapFile({ parts: bin }, old.id, id); this.forget(old.id); }
  }
  // Another file takes the place of this one everywhere: in the items of every event, in the backgrounds and as the Display picture. A placeholder has done its work then. A real file stays in its list.
  swap(from, to, options) {
    const { files } = this.show, old = files[from], now = files[to]; if (this.locked || !old || !now || from === to || old.type !== now.type) return;
    const held = new Set(store.usedFiles(this.show)), again = x => x && JSON.parse(JSON.stringify(x).replaceAll(JSON.stringify(from), JSON.stringify(to))); let names = [];
    this.quietly(() => this.edit(show => {
      names = swapFile(show, from, to, options);
      if (old.category) show.files[to].category ||= old.category;
      if (options?.sameRecording && isTube(old)) delete show.files[from];
    }));
    for (const k of ['bin', 'binWas', 'trail', 'undone']) this[k] = again(this[k]); // what is put back later has the new file too
    this.filled = [{ was: titleOf(old), name: titleOf(now), names }]; this.clearPlaceholders(held);
  }
  rename(id, title) { this.quietly(() => this.edit(show => { const f = show.files[id]; if (f) f.name = renamed(f, title); })); }
  // at: the place in the run of show. Without it they go to the end.
  makeParts(ids, at = this.show.parts.length) {
    const made = partsFrom(this.show.files, ids); for (const p of made) p.category ||= this.only; this.edit(show => show.parts.splice(at, 0, ...made)); return made; }
  // Files that didn't fit in an item stand right after it.
  beside(partId, ids) { const made = this.makeParts(ids, this.show.parts.findIndex(p => p.id === partId) + 1 || undefined); this.noteAdded(made); }
  // together: it belongs to the step before it, because the files were chosen at the same time.
  noteAdded(parts, together = false) { if (!parts.length) return; const step = parts.map(p => ({ id: p.id, as: JSON.stringify(p) })); if (together && this.adds.length) this.adds.at(-1).push(...step); else this.adds.push(step); }
  // The steps of which something is still in the day.
  get added() { if (!this.adds.length) return []; const here = new Set(this.show.parts.map(p => p.id)); return this.adds.map(step => step.filter(x => here.has(x.id))).filter(step => step.length); }
  // Takes out what came last. An item that somebody worked on since then, that is on now or that starts a background can be put back again.
  takeBack(on) {
    const i = this.adds.findLastIndex(step => step.some(x => this.part(x.id))); if (i < 0 || this.locked) return; const step = this.adds[i], same = x => x.id !== on && JSON.stringify(this.part(x.id)) === x.as && !this.show.backgrounds.some(b => b.from === x.id), out = new Set(step.filter(same).map(x => x.id)); this.adds.length = i;
    if (out.size) this.edit(show => { show.parts = show.parts.filter(p => !out.has(p.id)); }); for (const x of step) if (!out.has(x.id)) this.remove(x.id);
  }
  replace(partId, ids) {
    const files = this.show.files, held = new Set(store.usedFiles(this.show)); let extra = [];
    this.edit(show => { const part = show.parts.find(p => p.id === partId); if (!part) return; const old = part.video || (part.songs.length === 1 ? part.songs[0] : null); extra = replaceIn(part, files, ids);
      const now = part.video || (part.songs.length === 1 ? part.songs[0] : null); if (old && now && old !== now && isPlaceholder(files[old]) && files[old].type === files[now].type) swapFile(show, old, now); }); // the same song can be used twice in the day
    if (extra.length) this.beside(partId, extra);
    this.clearPlaceholders(held);
  }
  // Files added all at once go to the placeholders with the same name. The others are returned.
  // strict: only a placeholder with exactly the same name, because these files were added in a list.
  fill(ids, strict = false) {
    const files = this.show.files, held = new Set(store.usedFiles(this.show)), rest = []; this.filled = [];
    this.edit(show => { for (const id of ids) { let old = placeholderFor(files[id], files); if (strict && old && !sameName(files[old], files[id])) old = null; const names = old && held.has(old) ? swapFile(show, old, id) : []; if (names.length) { held.add(old); this.filled.push({ name: files[id].name, names }); } else rest.push(id); } });
    this.clearPlaceholders(held); return rest;
  }
  // A placeholder that isn't used any more has done its work.
  clearPlaceholders(held) { const now = store.usedFiles(this.show); for (const id of held) if (!now.has(id) && isPlaceholder(this.show.files[id])) this.forget(id); }
  // Save was pressed for an open item. was: how it looked when it was opened. Only what is different goes on top of it as it is now.
  // A real file that took the place of a placeholder takes it everywhere, because the same song can be used twice.
  // home: the event in which it was opened. It may not be the one that is open now.
  savePart(was, mine, home = runOf(this.show).id, times = null) {
    const files = this.show.files, held = new Set(store.usedFiles(this.show)), old = tracksOf(was), now = tracksOf(mine), swap = old.length === 1 && now.length === 1 && old[0] !== now[0] && isPlaceholder(files[old[0]]) && files[now[0]] && files[old[0]].type === files[now[0]].type;
    this.edit(show => {
      const run = runWith(show, mine.id) || home; if (run !== runOf(show).id) (show.others ||= {})[run] ||= []; const parts = partsOf(show, run), i = parts.findIndex(p => p.id === mine.id), next = structuredClone(mergePart(was, mine, parts[i], show.files)); if (i < 0) parts.splice(next.time ? placeByTime(parts.map(p => ({ ...p, time: timeNow(p, times) })), next.time) : parts.length, 0, next); else parts[i] = next;
      if (swap) swapFile(show, old[0], now[0]);
    });
    this.clearPlaceholders(held);
  }
  // The same for a background. Its songs, photos and the rest each go on their own.
  saveBed(was, mine) {
    const held = new Set(store.usedFiles(this.show));
    this.edit(show => { const now = bedOf(show, mine.id), next = structuredClone(mine); if (!now) return void show.backgrounds.push(next); for (const k of Object.keys(next)) if (JSON.stringify(next[k]) !== JSON.stringify(was[k])) now[k] = next[k]; if (now.video && now.photos.length) now[mine.video ? 'photos' : 'video'] = mine.video ? [] : null; });
    this.clearPlaceholders(held);
  }
  removeBed(id) { const at = this.show.backgrounds.findIndex(b => b.id === id); if (at < 0) return; this.removed = { bed: this.show.backgrounds[at], at }; this.edit(show => show.backgrounds.splice(at, 1)); }
  // Puts files into one part: the missing ones first, then as extra songs or photos.
  assign(partId, ids) {
    const files = this.show.files, extra = [], held = new Set(store.usedFiles(this.show)), now = this.part(partId), film = id => files[id]?.type === 'video', aside = now?.songs.length && [now.picture, ...now.photos].some(id => files[id]?.type === 'photo') ? ids.filter(film) : []; // a video never takes pictures away here, where nobody sees them go: it gets an item of its own
    this.edit(show => {
      const part = show.parts.find(p => p.id === partId); if (!part) return; extra.push(...putIn(part, files, ids.filter(id => !aside.includes(id)), this.missing), ...aside);
      const photos = part.photos.filter(id => !isPlaceholder(files[id])); if (photos.length) part.photos = photos;
    });
    if (extra.length) this.beside(partId, extra);
    this.clearPlaceholders(held);
  }
  move(id, to) { this.edit(show => { const from = show.parts.findIndex(p => p.id === id); if (from < 0) return; const [part] = show.parts.splice(from, 1); show.parts.splice(Math.max(0, Math.min(show.parts.length, to)), 0, part); }); }
  // What was removed can come back, the last one first.
  // An item comes back into its own event, so it is only offered there.
  get back() { return (this.bin || []).filter(r => !r.run || r.run === runOf(this.show).id); }
  get removed() { return this.back.at(-1) || null; }
  set removed(r) { if (r) (this.bin ||= []).push(r); else this.bin = []; }
  remove(id) { const at = this.show.parts.findIndex(p => p.id === id); if (at < 0) return; this.removed = { part: this.show.parts[at], run: runOf(this.show).id, at, beds: this.show.backgrounds.filter(b => b.from === id).map(b => b.id) }; this.edit(show => show.parts.splice(at, 1)); }
  putBack() {
    const r = this.removed; if (!r) return; this.bin = this.bin.filter(x => x !== r); if (r.bed) { this.edit(show => show.backgrounds.splice(r.at, 0, { ...r.bed, from: runWith(show, r.bed.from) ? r.bed.from : null })); return r.bed.id; }
    this.edit(show => { const i = show.parts.findIndex(p => p.id === r.part.id), [now] = i < 0 ? [r.part] : show.parts.splice(i, 1); show.parts.splice(r.at, 0, now); for (const b of show.backgrounds) if (r.beds.includes(b.id)) b.from = r.part.id; }); return r.part.id;
  }
  // Takes a file out of the show. The file itself goes when the big screen has no more use for it.
  async forget(id) {
    if (this.locked) return;
    const f = this.show.files[id]; if (!f) return; this.lent.delete(id); this.goesHere([id]); markDeleted(this.show, f); delete this.show.files[id]; this.missing.delete(id);
    const has = ({ part, bed }) => bed ? filesOfBed(bed).length : part.video || part.picture || part.songs.length || part.photos.length, bin = this.bin?.filter(has); if (bin) { takeOut({ parts: bin.flatMap(r => r.part || []), backgrounds: bin.flatMap(r => r.bed || []) }, id); this.bin = this.bin.filter(r => has(r) || !bin.includes(r)); } // an item that was removed can still be put back, as long as something is left in it
    (this.leftover ||= []).push(f); await this.save(); this.tidy();
  }
  // Delete was pressed for one file. Items that used it stay, and say what they miss.
  async erase(id) { if (this.locked || !this.show.files[id]) return; this.edit(show => takeOut(show, id)); await this.forget(id); }
  // Other windows of this device hear that it was deleted here, so none of them asks.
  goesHere(ids) { const was = JSON.parse(localStorage.getItem('deletedHere') || '{}'), now = Date.now(); localStorage.setItem('deletedHere', JSON.stringify({ ...Object.fromEntries(Object.entries(was).filter(([, at]) => now - at < 300000)), ...Object.fromEntries(ids.map(id => [id, now])) })); }
  // Deleted on another device. A copy on this one stays until somebody answers, whatever else is cleaned up meanwhile. A part of a download goes.
  letGo(old) {
    if (old?.id !== this.show.id) return; const gone = Object.values(old.files).filter(f => !this.show.files[f.id]); if (!gone.length) return; const here = JSON.parse(localStorage.getItem('deletedHere') || '{}'), mine = f => Date.now() - here[f.id] < 300000 || isPlaceholder(f) || isTube(f);
    (this.leftover ||= []).push(...gone.filter(mine).map(f => ({ ...f, online: false }))); const list = gone.filter(f => !mine(f)).map(f => ({ f: { ...f, online: false }, uses: usesOf(old, f.id), unsure: true })); this.taken.push(...list.filter(x => !this.taken.some(y => y.f.id === x.f.id)));
    if (list.length) this.sure(list).catch(error => console.warn(error));
  }
  async sure(list) {
    const real = []; for (const x of list) if (await store.getFile(x.f)) real.push({ f: x.f, uses: x.uses }); else (this.leftover ||= []).push(x.f);
    if (real.length) await store.saveTaken(was => [...was.filter(x => !real.some(y => y.f.id === x.f.id)), ...real]); this.taken = this.taken.filter(x => !list.includes(x)); await this.lookTaken(); this.fire();
  }
  // What waits for an answer. A file that is back in the show, because another device put it back, isn't asked about any more.
  async lookTaken() {
    const saved = await store.loadTaken().catch(() => []), now = saved.filter(x => !this.show.files[x.f.id]); if (now.length < saved.length) store.saveTaken(l => l.filter(x => !this.show.files[x.f.id])).catch(() => {});
    this.taken = [...now, ...this.taken.filter(x => x.unsure && !now.some(y => y.f.id === x.f.id))];
  }
  get asks() { return this.locked ? [] : this.taken.filter(x => !x.unsure && !this.show.files[x.f.id]); }
  async answered(list) { const ids = list.map(x => x.f.id); this.taken = this.taken.filter(x => !ids.includes(x.f.id)); await store.saveTaken(was => was.filter(x => !ids.includes(x.f.id))); this.link.tell?.({ to: 'control', type: 'changed' }); this.fire(); }
  // Back for everybody, also in the items that it was in.
  async keepTaken(list = this.asks) {
    if (this.locked || !list.length) return; const back = []; this.failures = [];
    for (const x of list) try { const file = await store.getFile(x.f); if (!file) { await this.answered([x]); continue; } back.push({ ...x, f: await this.again(x.f, file) }); } catch (error) { if (error.message !== 'stopped') this.failures.push({ name: x.f.name, why: error.message }); }
    for (const { f } of back) this.mine(f.id); this.edit(show => { for (const { f } of back) show.files[f.id] ||= f; for (const { f, uses } of back) putAgain(show, f.id, uses); }); for (const { f } of back) { this.away.delete(f.id); this.missing.delete(f.id); } await this.save(); await this.answered(back);
  }
  // The copy online may be gone, so it is saved there again.
  async again(f, file) { const kept = this.show.def?.files[f.id]; return { ...f, online: !!kept?.online, small: kept?.online ? f.small || 0 : 0, thumb: f.thumb || (f.type === 'song' ? null : await store.inspect(new File([file], f.name, { type: f.mime }), { strict: false, thumbAt: f.thumbAt }).then(x => x.record.thumb, () => null)) }; }
  async dropTaken(list = this.asks) { await this.answered(list); (this.leftover ||= []).push(...list.map(x => x.f)); this.tidy(); }
  tidy() {
    if (this.busy) return; // a file that was deleted may just be coming in again
    for (const f of this.leftover || []) if (!needs(this.show, f.id) && !this.inUse(f.id)) { removeOnline(f); store.dropFile(f).catch(() => {}); f.done = true; }
    this.leftover = this.leftover?.filter(f => !f.done && !needs(this.show, f.id));
  }
  // Back to the default. No file is deleted.
  async reset() {
    if (!this.show.def || this.locked) return; await this.makeWay();
    this.removed = this.filled = null; this.adds = []; this.failures = []; for (const id of Object.keys(this.show.def.files)) this.mine(id); this.edit(show => toDefault(show)); await this.save(); await this.look(); this.fire();
  }
  async keepDefault() {
    if (this.locked) return;
    const old = Object.values(this.show.def?.files || {}); this.edit(show => { show.def = snapshot(show); }); (this.leftover ||= []).push(...old); await this.save(); this.tidy();
  }
  get notOnline() { return store.onlinePart && this.show ? Object.values(this.show.files).filter(f => !f.online).length : 0; }

  // ---- shared folder ----
  async connectFolder() {
    const dir = await store.chooseFolder(); if (!await store.seenIn(dir)) await store.saveSeen(dir, []); // whatever lies in it already comes in too
    this.folder = dir; this.folderGone = false; this.folderReady = await store.allowFolder(dir, true); this.fire(); return this.folderReady;
  }
  async needFolder() {
    if (!this.folder) return this.connectFolder();
    this.folderReady = await store.allowFolder(this.folder, true); this.fire();
    return this.folderReady;
  }
  async get() {
    if (this.locked || !await this.needFolder()) return null; await this.makeWay(); this.failures = [];
    try {
      const result = await this.fromFolder(); this.folderGone = false; this.dispatchEvent(new CustomEvent('folder', { detail: result.keys }));
      this.failures = result.failed; await this.look();
      const order = await store.folderOrder(this.folder), shared = await store.lastShared();
      this.theirs = order && allParts(order).length && order.changed !== shared && !(store.onlinePart && allParts(this.show).length) ? order : null; // online, everyone already has the newest order
      this.busy = null;
      if (this.theirs && !allParts(this.show).length) await this.useTheirs(); else await this.save();
      return { ...result, order: !!this.theirs };
    } catch (error) {
      this.busy = null; this.failures = [{ name: 'The shared folder', why: error.name === 'NotFoundError' ? 'It can’t be found. Start Google Drive, or choose another folder.' : error.message }];
      if (error.name === 'NotFoundError') this.folderGone = true;
      this.fire(); return null;
    }
  }
  fromFolder(only = null, signal = undefined) {
    let text = 'Reading the shared folder'; const { using } = this, say = done => { if (signal?.aborted) return; this.busy = { text, done, quiet: !!only }; this.fire(); }; say(0);
    return store.getFromFolder(() => this.show, this.folder, { only, signal, onFile: f => { text = `Copying ${f.name}${f.count > 1 ? ` (${f.index} of ${f.count})` : ''}`; say(0); }, onProgress: say, onRecord: r => { using.push(r.id); this.show.files[r.id] = { ...store.joined(r, this.show.files[r.id]), ...(r.category ? { category: r.category } : {}) }; }, using });
  }
  // New files that somebody put in the folder come into the lists by themselves. A file that Google Drive is still bringing never holds up what somebody has pressed: then it goes on behind that.
  async takeNew(paths) {
    const { signal } = this.soft = new AbortController(), timer = setInterval(() => (this.calm && !this.locked) || this.soft.abort(), 500), over = new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('stopped')))); let result = null;
    const work = this.taking = this.fromFolder(paths, signal).then(async r => { if (r.added.length || r.same) { await this.look(); await this.save(); } return r; }).finally(() => { if (this.taking === work) this.taking = null; });
    try { result = await Promise.race([work, over]); } catch (error) { if (!signal.aborted) console.warn(error); } clearInterval(timer); if (this.busy?.quiet) this.busy = null; this.fire(); return result;
  }
  // Takes the running order from the folder. Files are matched by name and size, so nothing is copied twice.
  async useTheirs() {
    const theirs = this.theirs; if (!theirs || this.locked) return;
    const files = { ...theirs.files };
    for (const [id, f] of Object.entries(this.show.files)) if (!files[id] || !this.missing.has(id)) files[id] = theirs.files[id] ? { ...f, key: theirs.files[id].key, category: theirs.files[id].category || f.category } : f; // the key belongs to the order
    const { backgrounds } = this.show; for (const b of theirs.bare ? backgrounds : []) for (const id of filesOfBed(b)) if (this.show.files[id]) files[id] = this.show.files[id];
    if (!theirs.displays.length) { theirs.displays = [...this.show.displays]; for (const id of theirs.displays) files[id] ||= this.show.files[id]; tellDisplays(Object.assign(theirs, { files })); }
    this.show = { ...theirs, files, unsent: false, ...(theirs.bare ? { backgrounds } : {}) }; delete this.show.bare; this.theirs = null; // an order that an older version wrote says nothing about them
    await this.look();
    await store.markShared(theirs.changed); const when = theirs.changed;
    this.base = await store.loadShow(); await this.save(); await store.markShared(when);
  }
  async send(replace = false) {
    if (!await this.needFolder()) return false; await this.makeWay();
    const order = await store.folderOrder(this.folder).catch(() => null), shared = await store.lastShared();
    if (order && order.changed !== shared && !replace) { this.theirs = order; this.fire(); return false; } // someone else changed it
    try {
      this.busy = { text: 'Sending the order to the shared folder', done: 0 }; this.fire();
      const sent = await store.putFiles(this.show, this.folder, (name, done) => { this.busy = { text: `Sending ${name}`, done }; this.fire(); });
      this.folderSays(sent); this.placed(sent.paths); this.show.unsent = false; await this.save(); this.dispatchEvent(new CustomEvent('folder'));
      await store.writeOrder(this.show, this.folder); await store.markShared(this.show.changed); this.theirs = null; this.busy = null; this.fire(); return true;
    } catch (error) { this.busy = null; this.failures = [{ name: 'The shared folder', why: error.message }]; this.fire(); return false; }
  }

  // ---- downloads: every file with one press, or one by one ----
  // One that fails doesn't stop the others. What came in stays here, so the next press goes on from there.
  get continues() { return this.begun.size > 0 || localStorage.getItem('downloading') === 'yes'; }
  // quiet: nobody asked for it. Then nothing is asked or told, and it stops at once when there is something better to do. Returns what went wrong.
  async download(ids = null, { quiet = false } = {}) {
    const list = (ids || this.toDownload.map(f => f.id)).filter(id => this.away.has(id) && this.show.files[id]?.online), all = !ids;
    if (this.getting) { if (quiet) return null; if (this.getting.quiet) { this.getting.quiet = false; this.failures = []; if (all) localStorage.setItem('downloading', 'yes'); } for (const id of list) { this.getting.over.delete(id); if (!this.getting.list.includes(id)) this.getting.list.push(id); } return this.progress(); }
    if (!quiet) await this.makeWay(); if (this.busy || !list.length) return null;
    const g = this.getting = { list, over: new Set(), going: new Map(), waits: false, quiet }, out = { came: 0, net: false, signIn: false, failed: [] }, { signal } = this.soft = new AbortController(), halt = () => this.stopped || g.quiet && (signal.aborted || !this.calm); let later = [], since = Date.now(), told = 0, wake = null, end = false; if (!quiet) this.failures = []; this.stopped = false; this.progress();
    if (all) localStorage.setItem('downloading', 'yes');
    if (all && !this.remote && navigator.userActivation?.isActive) { if (this.folder) { if (!this.folderReady) await this.needFolder().catch(() => {}); } else if (window.showDirectoryPicker) await this.connectFolder().catch(() => {}); } // no folder chosen: the files still go onto this laptop
    navigator.storage.persist?.().catch(() => {}); if (!quiet) try { wake = await navigator.wakeLock.request('screen'); } catch { /* the screen may go dark, and then it waits */ }
    const one = async (id, f, asked) => {
      try {
        const { thumb } = await store.download(f, { onProgress: done => { since = Date.now(); this.begun.set(id, done * f.size); if (since - told > 200) { told = since; this.progress(); } }, onAsked: asked, stopped: () => halt() || end, gentle: () => g.quiet || !this.calm, using: this.using, show: this.remote ? this.show : null });
        if (thumb && !this.remote && this.show.files[id] && (this.show.files[id].thumbAt || 0) === (f.thumbAt || 0)) this.show.files[id].thumb = thumb; g.over.add(id); out.came++; this.full = false; this.arrived(id);
      } catch (error) {
        if (error.message === 'stopped') return; if (error.net) { later.push(id); if (g.quiet) out.net = end = true; return; }
        if (error.full) this.full = true; if (g.quiet && error.signIn) { out.signIn = end = true; return; } g.over.add(id); (g.quiet ? out.failed : this.failures).push({ id, name: f.name, why: error.message, full: !!error.full, twice: !!error.twice }); if (error.signIn) { later = []; end = true; } if (g.quiet && error.full) end = true;
      } finally { g.going.delete(id); asked(); this.progress(); }
    };
    while (!halt() && !end) { // the next file begins as soon as every piece of the last one is on its way
      const id = g.list.find(x => !g.over.has(x) && !later.includes(x) && !g.going.has(x));
      if (!id && g.going.size) { await Promise.race(g.going.values()); continue; }
      if (!id) { // everything else is here. The rest waits for the internet, for ten minutes at most
        if (!later.length || g.quiet || Date.now() - since > 600000) break; g.waits = true; this.progress();
        for (let i = 0; i < 10 && !this.stopped; i++) await new Promise(ok => setTimeout(ok, 500)); g.waits = false; later = []; continue;
      }
      const f = this.show.files[id]; if (!f || !this.away.has(id)) { g.over.add(id); continue; }
      await new Promise(asked => { g.going.set(id, one(id, f, asked)); this.progress(); });
    }
    await Promise.all(g.going.values());
    const left = g.list.filter(id => !g.over.has(id)).length; if (left && !this.stopped && later.length && !g.quiet) this.failures.push({ name: left === 1 ? '1 file' : `${left} files`, why: 'The internet stopped. Press Continue download when it is back.' });
    wake?.release().catch(() => {}); this.busy = this.getting = null; this.cant = new Set(store.cantPlay()); await this.look(); if (!this.toDownload.length) localStorage.removeItem('downloading'); if (!g.quiet || out.came) await this.save();
    if (!halt() && !g.quiet) await this.toFolder(); return out;
  }
  // The big screen uses the copy on this device from now on.
  arrived(id) { this.away.delete(id); this.begun.delete(id); this.link.say('reload'); }
  progress() {
    const g = this.getting; if (!g) return; const files = g.list.map(id => this.show.files[id]).filter(Boolean), all = files.reduce((a, f) => a + f.size, 0) || 1, here = files.reduce((a, f) => a + (this.away.has(f.id) ? this.begun.get(f.id) || 0 : f.size), 0), n = files.length;
    this.busy = { text: g.waits ? 'Waiting for the internet' : `Downloading ${this.show.files[g.going.keys().next().value]?.name || ''}${n > 1 ? ` (${Math.min(n, g.over.size + 1)} of ${n})` : ''}`, done: here / all, canStop: true, quiet: g.quiet }; this.fire();
  }
  // The same original files, in the shared Google Drive folder.
  get notInFolder() { return this.show && this.folder && store.onlinePart ? Object.values(this.show.files).filter(f => !f.path && !isTube(f) && !this.away.has(f.id)) : []; }
  // only: the ids of a few files. quiet: nobody asked for it. Then only files that never had a place there are saved.
  async toFolder(quiet = false, only = null) {
    if (!this.folder || !this.folderReady) return; if (!quiet) await this.makeWay(); const { signal } = this.soft = new AbortController();
    const text = name => `Saving ${name} in “${this.folder.name}”`, say = (text, done) => { this.busy = { text, done, canStop: true, quiet }; this.fire(); }; this.stopped = false; let failed = []; say(`Looking in “${this.folder.name}”`, 0);
    try {
      const saved = await store.putFiles(this.show, this.folder, (name, done) => say(text(name), done), () => this.stopped || quiet && signal.aborted, only); this.folderGone = false; failed = saved.failed;
      if (!quiet) this.folderSays(saved); this.placed(saved.paths); await this.save(); await store.writeOrder(this.show, this.folder); this.dispatchEvent(new CustomEvent('folder'));
    } catch (error) { if (quiet) { console.warn(error); this.folderGone = error.name === 'NotFoundError'; } else this.failures.push({ name: 'The Google Drive folder', why: error.name === 'NotFoundError' ? 'It can’t be found. Start Google Drive, or choose another folder.' : error.message }); if (error.name === 'NotFoundError') this.folderGone = true; }
    this.busy = null; this.fire(); return failed;
  }
  placed(paths) { for (const [id, path] of Object.entries(paths)) if (this.show.files[id]) this.show.files[id].path = path; }
  folderSays({ failed, newer }) {
    this.failures.push(...failed, ...newer.map(name => ({ name, why: 'The one in the Google Drive folder is different from the one in the show. Nothing was changed. To use that one, open its item, press Replace and choose it.' })));
  }
  stop() { if (this.getting) { this.autoSync = false; this.halted = true; } this.stopped = true; } // halted: nothing comes by itself any more, also not the video that is next

  // ---- endless music ----
  bytes(id) { return store.contentOf(this.show.files[id]); }
  // Looks for smooth loops in each song that needs them, one at a time. The answer is kept with the song, for every device. A song with a shorter list from before is left to the laptop, so that no phone downloads it only for that. first: a song that somebody made endless while it plays.
  async findLoops(first = null) {
    if (this.looping || !this.show) return; const now = this.show.files[first], id = [...(now && now.type === 'song' && !now.jumps && !(this.remote && now.turns) && now.duration <= LONG_SONG ? [first] : []), ...toLoop(this.show)].find(x => !this.deaf.has(x) && (this.remote ? this.show.files[x].online && !this.show.files[x].turns : !this.missing.has(x))); if (!id) return;
    this.looping = id; this.fire();
    try { const loops = await analyse(await this.bytes(id)); this.edit(show => { if (show.files[id]) show.files[id].jumps = loops; }, true); const f = this.show.files[id]; if (f && !f.jumps) { f.jumps = loops; this.onlyHere?.(id, loops); } } // a phone that is switched off on the laptop changes nothing for others, but its own player still needs them
    catch (error) { console.warn(error); this.deaf.add(id); if (error.message === 'away') setTimeout(() => { this.deaf.delete(id); this.fire(); }, 30000); }
    this.looping = null; this.fire();
  }

  // The shape of each song, drawn on the screens. It is found once, also for songs that are only online, and kept with the song for all of them.
  async findShapes(first = null) {
    if (this.shaping || !this.show || this.link.on && this.link.status.state === 'playing' && !first) return; const all = Object.values(this.show.files).filter(f => f.type !== 'photo' && !isTube(f) && !f.shape && f.duration < 2400 && !this.shapeless?.has(f.id));
    const f = first ? all.find(x => x.id === first) : all.find(x => !this.away.has(x.id) && x.size < 6e7) || all.find(x => x.type === 'song' && x.online && x.size < 15e6 && !this.missing.has(x.id)); if (!f || this.missing.has(f.id) || this.away.has(f.id) && f.size > 15e6) return;
    this.shaping = f.id; try { const shape = await shapeOf(await this.bytes(f.id)); this.edit(show => { if (show.files[f.id]) show.files[f.id].shape = shape; }, true); } catch { (this.shapeless ||= new Set()).add(f.id); } this.shaping = null; this.fire();
  }

  // How loud each file is, so that all of them sound alike. It is found once, on a device that has the file, and kept with it for all of them. inHand: files that were just added here.
  async findLoud() {
    if (this.weighing || !this.show || this.link.on && this.link.status.state === 'playing') return;
    const f = Object.values(this.show.files).find(x => x.type !== 'photo' && (x.loud ?? null) === null && !this.unheard?.has(x.id) && (this.inHand?.has(x.id) || !this.away.has(x.id) && !this.missing.has(x.id))); if (!f) return;
    this.weighing = f.id; let loud = null; try { const blob = this.inHand?.get(f.id) || await store.getFile(f); if (blob) loud = await Promise.race([loudnessOf(blob), new Promise(ok => setTimeout(ok, 180000, null))]); } catch (error) { console.warn(error); }
    if (loud === null) (this.unheard ||= new Set()).add(f.id); else this.edit(show => { if (show.files[f.id]) show.files[f.id].loud = loud; }, true);
    this.inHand?.delete(f.id); this.weighing = null; this.fire();
  }

  // ---- USB stick ----
  async backup() {
    const folder = await window.showDirectoryPicker({ id: 'usb', mode: 'readwrite' }); await this.makeWay();
    this.failures = []; this.busy = { text: 'Saving the backup', done: 0 }; this.fire();
    try {
      const r = await store.saveBackup(this.show, folder, (name, done) => { this.busy = { text: `Saving ${name}`, done }; this.fire(); }, () => localStorage.removeItem('usb')); // until it is finished, it doesn't count
      localStorage.setItem('usb', JSON.stringify({ when: Date.now(), changed: this.show.changed, files: r.files, bytes: r.bytes }));
      if (r.skipped.length) this.failures = [{ name: 'The backup', why: `It is saved, but without these, because they aren’t on this laptop: ${r.skipped.map(f => f.name).join(', ')}.${store.onlinePart && r.skipped.some(f => f.online) ? ' Press “Download all” in Offline files first.' : ''}` }];
    } catch (error) { this.failures = [{ name: 'The backup', why: error.message }]; }
    this.busy = null; this.fire();
  }

  // ---- "Check before the show" ----
  async checks() {
    const s = this.link.on ? this.link.status : null, list = [];
    const add = (ok, good, bad) => list.push({ ok, text: ok ? good : bad });
    await this.look();
    const all = allParts(this.show), bad = all.map(p => ({ part: p, text: this.problem(p) })).filter(x => x.text), far = this.toDownload, late = Object.values(this.show.files).filter(f => !f.online && this.away.has(f.id)), { backgrounds: beds } = this.show, parts = b => [...soundsOf(b), b.video, ...b.photos].filter(Boolean), broken = beds.filter(b => parts(b).some(id => this.lost(id))), full = beds.some(b => parts(b).length);
    const web = all.filter(p => [p.video, ...p.songs, p.picture, p.face, ...p.photos].some(isTube)).map(p => calledIn(this.show, p));
    const webBeds = beds.filter(b => filesOfBed(b).some(isTube));
    add(!!all.length && !bad.length, web.length ? 'Every item has a file or link' : 'Every item has its files', all.length ? `${bad.map(b => calledIn(this.show, b.part)).join(', ')}: ${bad[0]?.text.toLowerCase()}` : 'No items added yet');
    if ((this.show.background || full) && (!webBeds.length || broken.length)) add(full && !broken.length, `The background${beds.length > 1 ? 's are' : ' is'} ready`, !full ? 'The background is still empty. Press the pencil and open it at the end of the list' : `${broken.map(b => b.name).join(', ')}: a file of the background is missing or can’t play. Press the pencil and open it at the end of the list`);
    web.push(...webBeds.map(bedName));
    const links = Object.values(this.show.files).some(isTube);
    if (store.onlinePart && (!links || far.length || late.length)) add(!far.length && !late.length, 'Every file is on this laptop', !far.length ? `${late.length === 1 ? `“${late[0]?.name}” isn’t` : `${late.length} files aren’t`} on this laptop, and not online yet` : `${far.length === 1 ? `“${far[0].name}” plays` : `${far.length} files play`} from the internet. In Offline files, press “Download all”`);
    if (web.length) add(false, '', `YouTube links need internet for ${web.join(', ')}. Download them in Offline files.`);
    if (store.onlinePart && this.folder && !this.locked) if (this.folderReady && this.folderGone) add(false, '', `The folder “${this.folder.name}” can’t be found. Start Google Drive`); else if (!this.folderReady) add(false, '', `New files in “${this.folder.name}” don’t come in yet. In Offline files, press “Get new files”`);
    const bare = all.filter(p => p.picture && this.missing.has(p.picture)); if (bare.length) add(false, '', `${bare.map(p => calledIn(this.show, p)).join(', ')}: the picture is missing. The song plays without it`);
    const dark = all.filter(p => filmIn(p, this.show.files) && this.cant.has(p.picture)); if (dark.length) add(false, '', `${dark.map(p => calledIn(this.show, p)).join(', ')}: the laptop can’t show the video over the songs. Replace it with an MP4 (H.264)`);
    for (const [is, text] of [[this.missing, 'the display is missing. Guests see the one in Settings'], [this.cant, 'the laptop can’t show the video of the display. Replace it with an MP4 (H.264)']]) { const its = all.filter(p => p.kind === 'video' && p.cover && p.face && !this.show.displays.includes(p.face) && is.has(p.face)); if (its.length) add(false, '', `${its.map(p => calledIn(this.show, p)).join(', ')}: ${text}`); }
    for (const id of this.show.displays) { const name = displayName(this.show, id); if (this.cant.has(id)) add(false, '', `The laptop can’t show the video of ${name}. Replace it with an MP4 (H.264)`); else if (this.missing.has(id)) add(false, '', `The file of ${name} is missing. Choose it again in Settings`); }
    const held = Object.values(this.show.files).filter(f => isPlaceholder(f) && store.usedFiles(this.show).has(f.id)).length; if (held) add(false, '', `${held} placeholder file${held > 1 ? 's are' : ' is'} still in the show. Open the item, then replace it`);
    add(!!s?.ready, 'The projector window is open', 'The projector window isn’t open yet');
    if (s?.ready && !s.master) add(false, '', 'The sound of songs and videos is off. Press the speaker sign beside their volume');
    if (s?.ready && s.background && (s.bedMuted || !s.bedVolume)) add(false, '', 'The sound of the background is off. Press the speaker sign beside its volume');
    add(!!s?.fullscreen && s.twoScreens, 'It fills the second display', s?.twoScreens === false || !screen.isExtended ? 'No second display found. Connect it and choose Extend in Windows (Windows key + P)' : 'It doesn’t fill the second display yet');
    let offline = false;
    try { offline = !!await (await caches.open('version')).match('/__now') && !!navigator.serviceWorker?.controller; } catch { /* stays false */ }
    add(offline, web.length ? 'The app opens offline. YouTube links need internet' : 'It opens without internet', 'It isn’t ready for use without internet. Close this page and open it again');
    try { const b = await navigator.getBattery?.(); if (b) add(b.charging, 'The laptop is charging', `The laptop is on battery (${Math.round(b.level * 100)}%). Plug it in`); } catch { /* not told */ }
    add(s ? !!s.awake : false, 'The laptop won’t go to sleep during the show', s?.ready ? 'The laptop may go to sleep. In Windows, set Sleep and Screen off to Never' : 'Open the projector first to stop the laptop from sleeping');
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    add(!this.full && quota - usage > 2e9, 'There is enough free space', 'The laptop is almost full. Free some space');
    this.checked = list; this.checkedAt = Date.now(); this.fire(); return list;
  }
}

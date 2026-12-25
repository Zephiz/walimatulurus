// The show as the control window sees it: loading, changing, saving, files and the shared folder.
import * as store from './store.js';
import { removeOnline } from './cloud.js';
import { analyse } from './loop-player.js';
import { BACKUP, applyDiff, diffShow, isPlaceholder, noChange, partProblem, partsFrom, placeholderFor, replaceIn, swapFile, toLoop } from './logic.js';


export class State extends EventTarget {
  constructor(link) {
    super();
    this.link = link; this.show = null; this.missing = new Set(); this.away = new Set();
    this.busy = null;      // { text, done } while files are being copied
    this.failures = [];    // files that could not be added, with the reason
    this.folder = null; this.folderReady = false; this.theirs = null; this.saveError = null;
    this.looping = null; this.deaf = new Set(); // endless music: the song that is being looked at, and the ones that can't be read
  }
  fire() { this.dispatchEvent(new Event('change')); }
  async load() {
    this.show = await store.loadShow(); this.base = structuredClone(this.show); await this.look();
    this.folder = await store.savedFolder().catch(() => null);
    this.folderReady = !!this.folder && await store.allowFolder(this.folder).catch(() => false);
    navigator.storage.persist?.().catch(() => {});
    this.fire();
  }
  // away: not on this laptop. missing: not online either, so it can't play.
  async look() { this.away = await store.missingFiles(this.show); this.missing = store.lacking(this.show, this.away); }
  get toDownload() { return this.show ? Object.values(this.show.files).filter(f => this.away.has(f.id) && f.online) : []; }
  // Where a file can be watched or heard from: this laptop first, then the internet.
  async source(id) { const f = this.show.files[id]; if (!f) return null; const blob = await store.getFile(f); return blob ? URL.createObjectURL(blob) : f.online ? store.streamUrl(f, store.lowQuality()) : null; }
  // For slow internet. Files that were downloaded always play in full.
  setQuality(low) { store.setLowQuality(low); this.link.say('quality', { low }); this.fire(); }
  get low() { return store.lowQuality(); }
  problem(part) { return partProblem(part, this.show.files, this.missing); }
  get problems() { return this.show.parts.map(p => ({ part: p, text: this.problem(p) })).filter(x => x.text); }

  // Every change goes through here: it is shown at once, saved, and sent to the big screen.
  edit(change) {
    change(this.show); this.show.unsent = true; this.fire();
    clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 250);
  }
  async save() {
    clearTimeout(this.timer); this.timer = null;
    const mine = structuredClone(this.show);
    try {
      const saved = await store.saveMerged(this.base, mine); this.base = structuredClone(saved); this.saveError = null;
      if (saved !== mine) this.show = applyDiff(saved, diffShow(mine, this.show)); else this.show.changed = saved.changed;
    } catch (error) { this.saveError = `The last change isn’t saved. ${error.name === 'QuotaExceededError' ? 'The laptop is full.' : 'Try again.'}`; }
    this.link.say('reload'); this.fire();
  }
  // Someone changed the show from a phone or another window. Changes made here and not saved yet are kept.
  async sync() {
    const saved = await store.loadShow(), mine = diffShow(this.base, this.show);
    this.show = noChange(mine) ? saved : applyDiff(saved, mine); this.base = structuredClone(saved);
    await this.look(); this.fire();
  }
  part(id) { return this.show.parts.find(p => p.id === id); }

  async addFiles(files) {
    const list = [...files], added = []; this.failures = [];
    for (const [i, file] of list.entries()) {
      const text = `Copying ${file.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`;
      this.busy = { text, done: 0 }; this.fire();
      try {
        const id = await store.idFor(file.name, file.size);
        if (!this.show.files[id] || this.away.has(id)) {
          const was = this.show.files[id];
          this.show.files[id] = await store.addFile(file, { path: was?.path ?? null, onProgress: done => { this.busy = { text, done }; this.fire(); } });
          this.show.files[id].online = !!was?.online; this.show.files[id].small = was?.small || 0; this.show.files[id].loop = was?.loop || null; this.missing.delete(id); this.away.delete(id);
        }
        added.push(id);
      } catch (error) { this.failures.push({ name: file.name, why: error.message }); }
    }
    this.busy = null; await this.save();
    if (store.onlinePart && this.folderReady && added.length) this.toFolder().catch(() => {});
    return added;
  }
  makeParts(ids) { const made = partsFrom(this.show.files, ids); this.edit(show => show.parts.push(...made)); return made; }
  replace(partId, ids) {
    const files = this.show.files, held = new Set(store.usedFiles(this.show)); let extra = [];
    this.edit(show => { const part = partId === BACKUP ? show.backup : show.parts.find(p => p.id === partId); if (!part) return; const old = part.video || (part.songs.length === 1 ? part.songs[0] : null); extra = replaceIn(part, files, ids);
      const now = part.video || (part.songs.length === 1 ? part.songs[0] : null); if (old && now && old !== now && isPlaceholder(files[old]) && files[old].type === files[now].type) swapFile(show, old, now); }); // the same song can be used twice in the day
    if (extra.length) this.makeParts(extra);
    this.clearPlaceholders(held);
  }
  // Files added all at once go to the placeholders with the same name. The others are returned.
  fill(ids) {
    const files = this.show.files, held = new Set(store.usedFiles(this.show)), rest = []; this.filled = [];
    this.edit(show => { for (const id of ids) { const old = placeholderFor(files[id], files), names = old && held.has(old) ? swapFile(show, old, id) : []; if (names.length) { held.add(old); this.filled.push({ name: files[id].name, names }); } else rest.push(id); } });
    this.clearPlaceholders(held); return rest;
  }
  // A placeholder that isn't used any more has done its work.
  clearPlaceholders(held) { const now = store.usedFiles(this.show); for (const id of held) if (!now.has(id) && isPlaceholder(this.show.files[id])) this.forget(id); }
  // Puts files into one part: the missing ones first, then as extra songs or photos.
  assign(partId, ids) {
    const files = this.show.files, extra = [], held = new Set(store.usedFiles(this.show));
    this.edit(show => {
      const part = partId === BACKUP ? show.backup : show.parts.find(p => p.id === partId); if (!part) return;
      const gone = id => !files[id] || this.missing.has(id) || isPlaceholder(files[id]);
      const put = (list, id) => { const i = list.findIndex(gone); if (i >= 0) list[i] = id; else if (!list.includes(id)) list.push(id); };
      for (const id of ids) {
        const type = files[id]?.type;
        if (type === 'video' && part.kind === 'video') Object.assign(part, { video: id, start: 0, end: null });
        else if (type === 'song' && part.kind !== 'video') { if (!part.songs.length) part.end = null; put(part.songs, id); }
        else if (type === 'photo' && part.kind === 'photos') put(part.photos, id);
        else if (type === 'photo' && part.kind === 'music' && part !== show.backup) part.picture = id;
        else extra.push(id);
      }
      const photos = part.photos.filter(id => !isPlaceholder(files[id])); if (photos.length) part.photos = photos;
    });
    if (extra.length) this.makeParts(extra);
    this.clearPlaceholders(held);
  }
  move(id, to) { this.edit(show => { const from = show.parts.findIndex(p => p.id === id); if (from < 0) return; const [part] = show.parts.splice(from, 1); show.parts.splice(Math.max(0, Math.min(show.parts.length, to)), 0, part); }); }
  remove(id) { const at = this.show.parts.findIndex(p => p.id === id); if (at < 0) return; this.removed = { part: this.show.parts[at], at }; this.edit(show => show.parts.splice(at, 1)); }
  putBack() { const r = this.removed; if (!r) return; this.removed = null; this.edit(show => show.parts.splice(r.at, 0, r.part)); return r.part.id; }
  async forget(id) { removeOnline(this.show.files[id]); await store.deleteFile(this.show, id); this.missing.delete(id); await this.save(); }

  get unused() {
    const used = store.usedFiles(this.show);
    return Object.values(this.show.files).filter(f => !used.has(f.id));
  }

  // ---- shared folder ----
  async connectFolder() {
    this.folder = await store.chooseFolder(); this.folderReady = await store.allowFolder(this.folder, true); this.fire();
    return this.folderReady;
  }
  async needFolder() {
    if (!this.folder) return this.connectFolder();
    this.folderReady = await store.allowFolder(this.folder, true); this.fire();
    return this.folderReady;
  }
  async get() {
    if (!await this.needFolder()) return null;
    this.failures = []; let name = '';
    const show = done => { this.busy = { text: name, done }; this.fire(); };
    name = 'Reading the shared folder'; show(0);
    try {
      const result = await store.getFromFolder(this.show, this.folder, { onFile: f => { name = `Copying ${f.name} (${f.index} of ${f.count})`; show(0); }, onProgress: show });
      this.failures = result.failed; await this.look();
      const order = await store.folderOrder(this.folder), shared = await store.lastShared();
      this.theirs = order?.parts.length && order.changed !== shared && !(store.onlinePart && this.show.parts.length) ? order : null; // online, everyone already has the newest order
      this.busy = null;
      if (this.theirs && !this.show.parts.length) await this.useTheirs(); else await this.save();
      return { ...result, order: !!this.theirs };
    } catch (error) {
      this.busy = null; this.failures = [{ name: 'The shared folder', why: error.name === 'NotFoundError' ? 'It isn’t there any more. Choose it again.' : error.message }];
      if (error.name === 'NotFoundError') this.folder = null;
      this.fire(); return null;
    }
  }
  // Takes the running order from the folder. Files are matched by name and size, so nothing is copied twice.
  async useTheirs() {
    const theirs = this.theirs; if (!theirs) return;
    const files = { ...theirs.files };
    for (const [id, f] of Object.entries(this.show.files)) if (!files[id] || !this.missing.has(id)) files[id] = f;
    this.show = { ...theirs, files, unsent: false }; this.theirs = null;
    await this.look();
    await store.markShared(theirs.changed); const when = theirs.changed;
    this.base = await store.loadShow(); await this.save(); await store.markShared(when);
  }
  async send(replace = false) {
    if (!await this.needFolder()) return false;
    const order = await store.folderOrder(this.folder).catch(() => null), shared = await store.lastShared();
    if (order && order.changed !== shared && !replace) { this.theirs = order; this.fire(); return false; } // someone else changed it
    try {
      this.busy = { text: 'Sending the order to the shared folder', done: 0 }; this.fire();
      if (this.timer) await this.save();
      await store.sendToFolder(this.show, this.folder, (name, done) => { this.busy = { text: `Sending ${name}`, done }; this.fire(); });
      this.base = structuredClone(this.show); this.link.say('reload'); this.theirs = null; this.busy = null; this.fire(); return true;
    } catch (error) { this.busy = null; this.failures = [{ name: 'The shared folder', why: error.message }]; this.fire(); return false; }
  }

  // ---- "Download all for offline": one press for every file ----
  async download() {
    if (!this.folder && store.onlinePart && window.showDirectoryPicker && navigator.userActivation?.isActive) try { await this.connectFolder(); } catch { /* no folder chosen: the files still go onto this laptop */ }
    else if (this.folder && !this.folderReady && navigator.userActivation?.isActive) await this.needFolder().catch(() => {});
    const list = this.toDownload, all = list.reduce((a, f) => a + f.size, 0); let before = 0; this.failures = []; this.stopped = false;
    for (const [i, f] of list.entries()) {
      if (this.stopped) break;
      const text = `Downloading ${f.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`; this.busy = { text, done: before / all, canStop: true }; this.fire();
      try {
        const { thumb } = await store.download(f, done => { this.busy = { text, done: (before + done * f.size) / all, canStop: true }; this.fire(); }, () => this.stopped);
        if (this.show.files[f.id] && thumb) this.show.files[f.id].thumb = thumb;
      } catch (error) { if (error.message !== 'stopped') this.failures.push({ name: f.name, why: error.message }); if (error.message.startsWith('Sign in')) break; }
      before += f.size;
    }
    this.busy = null; await this.look(); await this.save();
    if (!this.stopped) await this.toFolder();
  }
  // The same original files, in the shared Google Drive folder.
  get notInFolder() { return this.show && this.folder && store.onlinePart ? Object.values(this.show.files).filter(f => !f.path && !this.away.has(f.id)) : []; }
  async toFolder() {
    if (!this.folder || !this.folderReady) return;
    const text = name => `Saving ${name} in “${this.folder.name}”`; this.stopped = false; this.busy = { text: `Looking in “${this.folder.name}”`, done: 0, canStop: true }; this.fire();
    try {
      const { paths } = await store.saveToFolder(this.show, this.folder, (name, done) => { this.busy = { text: text(name), done, canStop: true }; this.fire(); }, () => this.stopped);
      for (const [id, path] of Object.entries(paths)) if (this.show.files[id]) this.show.files[id].path = path;
    } catch (error) { this.failures.push({ name: 'The Google Drive folder', why: error.name === 'NotFoundError' ? 'It isn’t there any more. Choose it again. The files are safe on this laptop.' : `${error.message} The files are safe on this laptop.` }); if (error.name === 'NotFoundError') this.folder = null; }
    this.busy = null; await this.save();
  }
  stop() { this.stopped = true; }

  // ---- endless music ----
  async bytes(id) {
    const f = this.show.files[id], blob = this.remote ? null : await store.getFile(f); if (blob) return blob.arrayBuffer();
    const r = await fetch(store.mediaUrl(f)).catch(() => null); if (!r?.ok) throw new Error('away'); return r.arrayBuffer();
  }
  // Looks for smooth loops in each song that needs them, one at a time. The answer is kept with the song, for every device.
  async findLoops() {
    if (this.looping || !this.show) return; const id = toLoop(this.show).find(x => !this.deaf.has(x) && (this.remote ? this.show.files[x].online : !this.missing.has(x))); if (!id) return;
    this.looping = id; this.fire();
    try { const loops = await analyse(await this.bytes(id)); this.edit(show => { if (show.files[id]) show.files[id].loop = loops; }); }
    catch (error) { console.warn(error); this.deaf.add(id); if (error.message === 'away') setTimeout(() => { this.deaf.delete(id); this.fire(); }, 30000); }
    this.looping = null; this.fire();
  }

  // ---- USB stick ----
  async backup() {
    const folder = await window.showDirectoryPicker({ id: 'wedding-usb', mode: 'readwrite' });
    this.failures = []; this.busy = { text: 'Saving the backup', done: 0 }; this.fire();
    try {
      const r = await store.saveBackup(this.show, folder, (name, done) => { this.busy = { text: `Saving ${name}`, done }; this.fire(); });
      localStorage.setItem('usb', JSON.stringify({ when: Date.now(), changed: this.show.changed, ...r }));
    } catch (error) { this.failures = [{ name: 'The backup', why: error.message }]; }
    this.busy = null; this.fire();
  }

  // ---- "Check before the show" ----
  async checks() {
    const s = this.link.on ? this.link.status : null, list = [];
    const add = (ok, good, bad) => list.push({ ok, text: ok ? good : bad });
    await this.look();
    const bad = this.problems, far = this.toDownload;
    add(!!this.show.parts.length && !bad.length, 'Every part has its files', this.show.parts.length ? `${bad.map(b => b.part.name).join(', ')}: ${bad[0]?.text.toLowerCase()}` : 'No parts added yet');
    if (store.onlinePart) add(!far.length, 'Every file is on this laptop, so it plays without internet', `${far.length === 1 ? `“${far[0].name}” plays` : `${far.length} files play`} from the internet. In Prepare, press Download all for offline`);
    const held = Object.values(this.show.files).filter(f => isPlaceholder(f) && store.usedFiles(this.show).has(f.id)).length; if (held) add(false, '', `${held} placeholder file${held > 1 ? 's are' : ' is'} still in the show. In Prepare, press Replace`);
    add(!!s?.ready, 'The big screen window is open', 'The big screen window isn’t open yet');
    add(!!s?.fullscreen && s.twoScreens, 'It fills the second display', s?.twoScreens === false || !screen.isExtended ? 'No second display found. Connect it and choose Extend in Windows (Windows key + P)' : 'It doesn’t fill the second display yet');
    let offline = false;
    try { offline = !!await (await caches.open('wedding-show-version')).match('/__now') && !!navigator.serviceWorker?.controller; } catch { /* stays false */ }
    add(offline, 'It opens without internet', 'It isn’t ready for use without internet. Close this page and open it again');
    try { const b = await navigator.getBattery?.(); if (b) add(b.charging, 'The laptop is charging', `The laptop is on battery (${Math.round(b.level * 100)}%). Plug it in`); } catch { /* not told */ }
    add(s ? !!s.awake : false, 'The laptop won’t go to sleep during the show', s?.ready ? 'The laptop may go to sleep. In Windows, set Sleep and Screen off to Never' : 'Open the big screen first to stop the laptop from sleeping');
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    add(quota - usage > 2e9, 'There is enough free space', 'The laptop is almost full. Free some space');
    this.checked = list; this.fire(); return list;
  }
}

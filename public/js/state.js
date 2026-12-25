// The show as the control window sees it: loading, changing, saving, files and the shared folder.
import * as store from './store.js';
import { BACKUP, newPart, partProblem } from './logic.js';

const nice = name => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/^\s*\d{1,3}\s*[-. ]+\s*(?=\S)/, '').trim().slice(0, 80) || 'New part';

export class State extends EventTarget {
  constructor(link) {
    super();
    this.link = link; this.show = null; this.missing = new Set();
    this.busy = null;      // { text, done } while files are being copied
    this.failures = [];    // files that could not be added, with the reason
    this.folder = null; this.folderReady = false; this.theirs = null; this.saveError = null;
  }
  fire() { this.dispatchEvent(new Event('change')); }
  async load() {
    this.show = await store.loadShow(); this.missing = await store.missingFiles(this.show);
    this.folder = await store.savedFolder();
    this.folderReady = !!this.folder && await store.allowFolder(this.folder).catch(() => false);
    navigator.storage.persist?.().catch(() => {});
    this.fire();
  }
  problem(part) { return partProblem(part, this.show.files, this.missing); }
  get problems() { return this.show.parts.map(p => ({ part: p, text: this.problem(p) })).filter(x => x.text); }

  // Every change goes through here: it is shown at once, saved, and sent to the big screen.
  edit(change) {
    change(this.show); this.show.unsent = true; this.fire();
    clearTimeout(this.timer); this.timer = setTimeout(() => this.save(), 250);
  }
  async save() {
    clearTimeout(this.timer); this.timer = null;
    try { await store.saveShow(this.show); this.saveError = null; } catch (error) { this.saveError = `The last change isn’t saved. ${error.name === 'QuotaExceededError' ? 'The laptop is full.' : 'Try again.'}`; }
    this.link.say('reload'); this.fire();
  }
  part(id) { return this.show.parts.find(p => p.id === id); }

  async addFiles(files) {
    const list = [...files], added = []; this.failures = [];
    for (const [i, file] of list.entries()) {
      const text = `Copying ${file.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`;
      this.busy = { text, done: 0 }; this.fire();
      try {
        const id = await store.idFor(file.name, file.size);
        if (!this.show.files[id] || this.missing.has(id)) {
          const was = this.show.files[id];
          this.show.files[id] = await store.addFile(file, { path: was?.path ?? null, onProgress: done => { this.busy = { text, done }; this.fire(); } });
          this.missing.delete(id);
        }
        added.push(id);
      } catch (error) { this.failures.push({ name: file.name, why: error.message }); }
    }
    this.busy = null; await this.save();
    return added;
  }
  // One part for each video and each song. All photos added together make one slideshow.
  makeParts(ids) {
    const files = this.show.files, made = [];
    for (const id of ids) {
      if (files[id]?.type === 'video') made.push(Object.assign(newPart('video', nice(files[id].name)), { video: id }));
      if (files[id]?.type === 'song') made.push(Object.assign(newPart('music', nice(files[id].name)), { songs: [id] }));
    }
    const photos = ids.filter(id => files[id]?.type === 'photo');
    if (photos.length) made.push(Object.assign(newPart('photos', 'Photo slideshow'), { photos }));
    this.edit(show => show.parts.push(...made));
    return made;
  }
  // Puts files into one part: the missing ones first, then as extra songs or photos.
  assign(partId, ids) {
    const files = this.show.files, extra = [];
    this.edit(show => {
      const part = partId === BACKUP ? show.backup : show.parts.find(p => p.id === partId); if (!part) return;
      const gone = id => !files[id] || this.missing.has(id);
      const put = (list, id) => { const i = list.findIndex(gone); if (i >= 0) list[i] = id; else if (!list.includes(id)) list.push(id); };
      for (const id of ids) {
        const type = files[id]?.type;
        if (type === 'video' && part.kind === 'video') Object.assign(part, { video: id, start: 0, end: null });
        else if (type === 'song' && part.kind !== 'video') { if (!part.songs.length) part.end = null; put(part.songs, id); }
        else if (type === 'photo' && part.kind === 'photos') put(part.photos, id);
        else if (type === 'photo' && part.kind === 'music' && part !== show.backup) part.picture = id;
        else extra.push(id);
      }
    });
    if (extra.length) this.makeParts(extra);
  }
  move(id, to) { this.edit(show => { const from = show.parts.findIndex(p => p.id === id); if (from < 0) return; const [part] = show.parts.splice(from, 1); show.parts.splice(Math.max(0, Math.min(show.parts.length, to)), 0, part); }); }
  remove(id) { const at = this.show.parts.findIndex(p => p.id === id); if (at < 0) return; this.removed = { part: this.show.parts[at], at }; this.edit(show => show.parts.splice(at, 1)); }
  putBack() { const r = this.removed; if (!r) return; this.removed = null; this.edit(show => show.parts.splice(r.at, 0, r.part)); return r.part.id; }
  async forget(id) { await store.deleteFile(this.show, id); this.missing.delete(id); await this.save(); }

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
      this.failures = result.failed; this.missing = await store.missingFiles(this.show);
      const order = await store.folderOrder(this.folder), shared = await store.lastShared();
      this.theirs = order?.parts.length && order.changed !== shared ? order : null;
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
    this.missing = await store.missingFiles(this.show);
    await store.markShared(theirs.changed); const when = theirs.changed;
    await this.save(); await store.markShared(when);
  }
  async send(replace = false) {
    if (!await this.needFolder()) return false;
    const order = await store.folderOrder(this.folder).catch(() => null), shared = await store.lastShared();
    if (order && order.changed !== shared && !replace) { this.theirs = order; this.fire(); return false; } // someone else changed it
    try {
      this.busy = { text: 'Sending the order to the shared folder', done: 0 }; this.fire();
      await store.sendToFolder(this.show, this.folder, (name, done) => { this.busy = { text: `Sending ${name}`, done }; this.fire(); });
      this.theirs = null; this.busy = null; this.fire(); return true;
    } catch (error) { this.busy = null; this.failures = [{ name: 'The shared folder', why: error.message }]; this.fire(); return false; }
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
    this.missing = await store.missingFiles(this.show);
    const bad = this.problems;
    add(!!this.show.parts.length && !bad.length, 'Every part has its files on this laptop', this.show.parts.length ? `${bad.map(b => b.part.name).join(', ')}: ${bad[0]?.text.toLowerCase()}` : 'No parts added yet');
    add(!!s?.ready, 'The big screen window is open', 'The big screen window isn’t open yet');
    add(!!s?.fullscreen && s.twoScreens, 'It fills the second display', s?.twoScreens === false || !screen.isExtended ? 'No second display found. Connect it and choose Extend in Windows (Windows key + P)' : 'It doesn’t fill the second display yet');
    let offline = false;
    try { offline = !!await (await caches.open('wedding-show-version')).match('/__now') && !!navigator.serviceWorker?.controller; } catch { /* stays false */ }
    add(offline, 'It opens without internet', 'It isn’t ready for use without internet. Close this page and open it again');
    try { const b = await navigator.getBattery?.(); if (b) add(b.charging, 'The laptop is charging', `The laptop is on battery (${Math.round(b.level * 100)}%). Plug it in`); } catch { /* not told */ }
    add(s ? !!s.awake : false, 'The laptop won’t go to sleep during the show', s ? 'The laptop may go to sleep. In Windows, set Sleep and Screen off to Never' : 'Open the big screen first to stop the laptop from sleeping');
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    add(quota - usage > 2e9, 'There is enough free space', 'The laptop is almost full. Free some space');
    this.checked = list; this.fire(); return list;
  }
}

// What a device does by itself. With “Sync files automatically” on, files that came online on another device are copied onto it. And on a laptop new files in the Google Drive folder come into the lists.
// Nobody is asked anything, and it stands still while a video plays that isn't on this laptop yet.
import * as store from './store.js';

const EACH = 5000, FOLDER = 25000, STILL = 3000, MINUTE = 60000;
const shortOf = f => `${f.path}|${f.size}`;
const spares = () => { const c = navigator.connection; return !!c && (c.saveData || c.type === 'cellular'); }; // this device pays for what it loads

export class KeepUp {
  constructor(state) {
    this.state = state; this.wait = 0; this.folderAt = 0; // until when it rests
    this.rest = new Map(); this.told = new Set(); this.first = new Map(); this.due = new Map(); // one file that is left alone for a while, what was said already, when a new file in the folder was seen first, and when one may be saved there
    this.keys = null; this.dir = null; // what was in the folder already, so a file that was deleted from the show never comes back by itself
    setInterval(() => this.go(), EACH); addEventListener('focus', () => { this.folderAt = 0; this.go(); }); addEventListener('online', () => { this.wait = 0; });
    state.addEventListener('folder', ({ detail }) => this.mark(detail).catch(error => console.warn(error))); state.addEventListener('change', () => this.known());
  }
  // One window of the laptop at a time.
  async go() {
    const { state } = this; if (this.on || !store.onlinePart || !state.show || state.busy || state.timer) return; this.on = true;
    try { await navigator.locks.request('wedding-keep-up', { ifAvailable: true }, async lock => { if (lock) { await this.copies(); await this.folder(); await this.place(); } }); } catch (error) { console.warn(error); } this.on = false;
  }
  tell(key, { name, why }) { if (this.told.has(key)) return; this.told.add(key); this.state.failures.push({ name, why }); this.state.fire(); }

  // ---- files that are online ----
  async copies() {
    const { state, rest } = this, now = Date.now(), soon = state.soon && (state.autoSync || !state.halted && !store.heavy(state.show.files[state.soon]) && !spares()) ? state.soon : null, bg = state.link.on && state.link.status.bg; if (bg?.stands) this.wait = Math.max(this.wait, now + MINUTE / 2); if (!state.autoSync && !soon || !state.calm || now < this.wait) return; // the video of the background needs the internet more than this does
    const film = bg && state.show.backgrounds.find(b => b.id === bg.id)?.video, first = id => (id === soon) * 2 + (id === film), ids = state.toDownload.map(f => f.id).filter(id => !(rest.get(id) > now) && (state.autoSync || id === soon)).sort((a, b) => first(b) - first(a)), out = ids.length && await state.download(ids, { quiet: true }); if (!out) return; // soon: the video that comes next on this screen. It would stream here anyway, and from its own file it begins at once. Of a big one only its smaller copy would
    if (out.net) this.wait = Date.now() + MINUTE; if (out.signIn) this.wait = Date.now() + 10 * MINUTE;
    for (const x of out.failed) { if (x.full) this.wait = Date.now() + 30 * MINUTE; else rest.set(x.id, Date.now() + (x.twice ? 1 : 30) * MINUTE); if (!x.twice && state.autoSync) this.tell(x.full ? 'full' : x.id, x); }
  }

  // ---- the Google Drive folder ----
  // A file that came in online is saved there too. Two laptops can have the same folder, so each waits a different while, and looks again if the other one was first.
  async place() {
    const { state, due } = this; if (!state.autoSync || !state.folder || !state.folderReady || state.busy || state.timer || !state.calm) return;
    const now = Date.now(), ids = state.notInFolder.map(f => f.id); for (const id of ids) if (!due.has(id)) due.set(id, now + 5000 + Math.random() * MINUTE / 2);
    const some = ids.filter(id => due.get(id) <= now); if (!some.length) return; for (const id of some) due.set(id, now + MINUTE); for (const x of await state.toFolder(true, new Set(some)) || []) { due.set(x.id, Date.now() + 30 * MINUTE); this.tell('put' + x.id, x); }
  }
  async list(dir) {
    const out = []; for (const x of await store.listFolder(dir)) try { const file = await x.handle.getFile(); out.push({ ...x, size: file.size, key: store.keyOf(x.path, file) }); } catch { /* it can't be read now */ } return out;
  }
  // Files of the show that lie in the folder. Their names stay known when they are deleted from the show.
  known() { if (this.keys && this.dir === this.state.folder) for (const f of Object.values(this.state.show?.files || {})) if (f.path && !f.resized) this.keys.add(shortOf(f)); }
  async load(dir) { if (this.dir === dir && this.keys) return true; const keys = await store.seenIn(dir); if (this.dir === dir && this.keys) return true; this.dir = dir; this.keys = keys && new Set(keys); this.kept = keys?.length; return !!keys; }
  // A big photo has a smaller copy in the show, so there only what is in the file itself says if it is the same one.
  async isOurs(x) {
    for (const f of Object.values(this.state.show.files)) if (f.path === x.path) { if (f.size === x.size) return true; if (f.resized && await x.handle.getFile().then(store.idOf).catch(() => f.id) === f.id) return true; } return false;
  }
  async keep(dir) { this.known(); this.kept = this.keys.size; await store.saveSeen(dir, [...this.keys].slice(-9000)); }
  // keys: files that were looked at, because somebody pressed "Get new files".
  async mark(keys = null) {
    const dir = this.state.folder; if (!dir || !await this.load(dir) && !keys) return; this.keys ||= new Set(); for (const k of keys || []) this.keys.add(k); await this.keep(dir);
  }
  async folder() {
    const { state, rest } = this, dir = state.folder; if (!dir || !state.folderReady || state.locked || state.busy || state.taking || !state.calm || Date.now() < this.folderAt) return; this.folderAt = Date.now() + FOLDER;
    const list = await this.list(dir).catch(() => null), gone = !list; if (dir !== state.folder) return; if (!!state.folderGone !== gone) { state.folderGone = gone; state.fire(); } if (gone) return;
    // The first time with a folder that an older version of this page had. Files that were deleted from the show may still lie there, so nothing comes in by itself.
    if (!await this.load(dir)) { this.keys = new Set(); let n = 0; for (const x of list) { if (!await this.isOurs(x)) n++; this.keys.add(x.key); } await this.keep(dir); if (n) this.tell('first', { name: `The folder “${dir.name}”`, why: `${n === 1 ? '1 file in it isn’t' : `${n} files in it aren’t`} in the show. To add ${n === 1 ? 'it' : 'them'}, press “Get new files” in Offline files.` }); return; }
    this.known(); const seen = x => this.keys.has(x.key) || this.keys.has(shortOf(x)); for (const x of list) if (!seen(x) && await this.isOurs(x)) this.keys.add(x.key); if (this.keys.size !== this.kept) await this.keep(dir);
    // A new one is taken when it stayed the same for a moment, because it may still be on its way into the folder.
    const now = Date.now(), fresh = list.filter(x => x.size && !seen(x)); for (const x of fresh) if (!this.first.has(x.key)) this.first.set(x.key, now);
    const still = x => now - this.first.get(x.key) >= STILL, sure = fresh.filter(x => still(x) && !(rest.get(x.key) > now)); if (!fresh.every(still)) this.folderAt = 0;
    if (!sure.length || state.busy) return; const result = await state.takeNew(new Set(sure.map(x => x.path))); if (!result) return;
    for (const x of sure) {
      const bad = result.failed.find(f => f.path === x.path); if (result.left.has(x.path)) continue; if (!bad) { this.keys.add(x.key); continue; }
      // It may still be on its way, or Google Drive has no internet: then it is tried again.
      if (Date.now() - this.first.get(x.key) < (bad.soon ? 30 : 3) * MINUTE) { rest.set(x.key, Date.now() + MINUTE / 2); continue; } this.tell(x.key, bad); this.keys.add(x.key);
    }
    await this.keep(dir);
  }
}

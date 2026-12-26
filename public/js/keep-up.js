// What the laptop does by itself. Files that came online on another device are copied onto it, once somebody has pressed "Download all" there. And new files in the Google Drive folder come into the lists.
// Nobody is asked anything, and it stands still while a video plays that isn't on this laptop yet.
import * as store from './store.js';

const EACH = 5000, FOLDER = 25000, STILL = 3000, MINUTE = 60000;
const shortOf = f => `${f.path}|${f.size}`;

export class KeepUp {
  constructor(state) {
    this.state = state; this.wait = 0; this.folderAt = 0; // until when it rests
    this.rest = new Map(); this.told = new Set(); this.first = new Map(); // one file that is left alone for a while, what was said already, and when a new file in the folder was seen first
    this.keys = null; this.dir = null; // what was in the folder already, so a file that was deleted from the show never comes back by itself
    setInterval(() => this.go(), EACH); addEventListener('focus', () => { this.folderAt = 0; this.go(); }); addEventListener('online', () => { this.wait = 0; });
    state.addEventListener('folder', ({ detail }) => this.mark(detail === 'all').catch(error => console.warn(error))); state.addEventListener('change', () => this.known());
  }
  // One window of the laptop at a time.
  async go() {
    const { state } = this; if (this.on || !store.onlinePart || !state.show || state.busy || state.timer) return; this.on = true;
    try { await navigator.locks.request('wedding-keep-up', { ifAvailable: true }, async lock => { if (lock) { await this.copies(); await this.folder(); } }); } catch (error) { console.warn(error); } this.on = false;
  }
  tell(key, { name, why }) { if (this.told.has(key)) return; this.told.add(key); this.state.failures.push({ name, why }); this.state.fire(); }

  // ---- files that are online ----
  async copies() {
    const { state, rest } = this, now = Date.now(); if (!state.keepsCopies || !state.calm || now < this.wait) return;
    const ids = state.toDownload.map(f => f.id).filter(id => !(rest.get(id) > now)), out = ids.length && await state.download(ids, { quiet: true }); if (!out) return;
    if (out.net) this.wait = Date.now() + MINUTE; if (out.signIn) this.wait = Date.now() + 10 * MINUTE;
    for (const x of out.failed) { if (x.full) this.wait = Date.now() + 30 * MINUTE; else rest.set(x.id, Date.now() + (x.twice ? 1 : 30) * MINUTE); if (!x.twice) this.tell(x.full ? 'full' : x.id, x); }
  }

  // ---- the Google Drive folder ----
  async list(dir) {
    const out = []; for (const x of await store.listFolder(dir)) try { const { size, lastModified } = await x.handle.getFile(); out.push({ path: x.path, name: x.name, size, key: `${x.path}|${size}|${lastModified}` }); } catch { /* it can't be read now */ } return out;
  }
  // Files of the show that lie in the folder. Their names stay known when they are deleted from the show.
  known() { if (this.keys && this.dir === this.state.folder) for (const f of Object.values(this.state.show?.files || {})) if (f.path && !f.resized) this.keys.add(shortOf(f)); }
  async load(dir) { if (this.dir === dir && this.keys) return true; const keys = await store.seenIn(dir); if (this.dir === dir && this.keys) return true; this.dir = dir; this.keys = keys && new Set(keys); this.kept = keys?.length; return !!keys; }
  isOurs(x) { return Object.values(this.state.show.files).some(f => f.path === x.path && (f.resized || f.size === x.size)); }
  async mark(all, list = null) {
    const dir = this.state.folder; if (!dir) return; list ||= await this.list(dir); if (!await this.load(dir)) { this.keys = new Set(); all = true; } // the first time, everything that is there was there before
    this.known(); for (const x of list) if (all || this.isOurs(x)) this.keys.add(x.key); this.kept = this.keys.size; await store.saveSeen(dir, [...this.keys].slice(-9000));
  }
  async folder() {
    const { state, rest } = this, dir = state.folder; if (!dir || !state.folderReady || state.locked || state.busy || !state.calm || Date.now() < this.folderAt) return; this.folderAt = Date.now() + FOLDER;
    const list = await this.list(dir).catch(() => null); if (!list || dir !== state.folder) return; if (!await this.load(dir)) await this.mark(true, list); this.known();
    for (const x of list) if (this.isOurs(x)) this.keys.add(x.key); if (this.keys.size !== this.kept) await this.mark(false, []);
    // A new one is taken when it stayed the same for a moment, because it may still be on its way into the folder.
    const now = Date.now(), fresh = list.filter(x => x.size && !this.keys.has(x.key) && !this.keys.has(shortOf(x))); for (const x of fresh) if (!this.first.has(x.key)) this.first.set(x.key, now);
    const still = x => now - this.first.get(x.key) >= STILL, sure = fresh.filter(x => still(x) && !(rest.get(x.key) > now)); if (!fresh.every(still)) this.folderAt = 0;
    if (!sure.length) return; const result = await state.takeNew(new Set(sure.map(x => x.path))); if (!result) return;
    for (const x of sure) {
      const bad = result.failed.find(f => f.path === x.path); if (result.left.has(x.path)) continue; if (!bad) { this.keys.add(x.key); continue; }
      // It may still be on its way, or Google Drive has no internet: then it is tried again.
      if (Date.now() - this.first.get(x.key) < (bad.soon ? 30 : 3) * MINUTE) { rest.set(x.key, Date.now() + MINUTE / 2); continue; } this.tell(x.key, bad); this.keys.add(x.key);
    }
    await this.mark(false, []);
  }
}

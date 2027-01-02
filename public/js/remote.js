// The show as a phone sees it. It has the same shape as on the laptop, so the phone uses the same screens. The order and the files come from the online copy.
import { upload, uploadSmall } from './cloud.js';
import { applyDiff, cantPlay, cleanShow, diffShow, emptyShow, isBlank, isTube, noChange, onlyFound, partProblem } from './logic.js';
import { Sent } from './room.js';
import { State } from './state.js';
import { makeSmall, worthIt } from './small.js';
import * as store from './store.js';

export class RemoteState extends State {
  constructor(link) {
    super(link); this.remote = true; this.desk = null; this.base = null; this.here = new Set(); this.sent = new Sent();
    link.addEventListener('message', ({ detail: m }) => {
      if (m.type === 'show') this.arrive(m.show, m.n);
      if (m.type === 'desk') { this.desk = m.desk; this.checked = m.desk?.checked || null; this.fire(); }
    });
    link.room.addEventListener('change', () => { this.sent.clear(); if (this.show && this.base) this.save(); }); // without a line it only says that something isn't saved yet
  }
  // Something was changed here that isn't online yet, as far as this device knows. Also what went into a line that was dead already.
  get unsaved() { return !!this.base && !!this.show && !onlyFound(diffShow(this.base, this.show), this.base); }
  get locked() { return !!this.link.barred || !!this.show?.lock; }
  edit(change, locked) { if (!this.link.barred) super.edit(change, locked); }
  // What a phone that is switched off found out about a song. It is never sent, so it doesn't count as a change made here.
  onlyHere(id, jumps) { (this.found ||= {})[id] = jumps; if (this.base?.files[id]) this.base.files[id].jumps = jumps; }
  // The newest online copy. Changes made here that it doesn't have yet stay on top of it.
  arrive(theirs, n) {
    const first = !this.show; this.vacant = !theirs; theirs = theirs ? cleanShow(theirs) : first ? emptyShow() : this.base; // vacant: nothing is online. A laptop puts its whole show there, and until then a small change from here waits
    const mine = this.base && this.show ? diffShow(this.sent.on(this.base), this.show) : null, old = this.show, back = this.sent.back(n); if (theirs.lock) this.refused(back, theirs);
    for (const [id, jumps] of Object.entries(this.found || {})) if (theirs.files[id]) theirs.files[id].jumps ||= jumps;
    this.base = structuredClone(theirs); theirs = this.sent.on(theirs); this.show = mine && !noChange(mine) ? applyDiff(theirs, mine) : theirs; this.letGo(old); this.away = this.notHere(); this.fire(); this.look().then(() => this.fire());
    clearTimeout(this.copying); this.copying = setTimeout(() => store.saveCopy(this.base).catch(() => {}), 1500);
    if (mine && !this.timer && !noChange(diffShow(this.sent.on(this.base), this.show))) this.timer = setTimeout(() => this.save(), 300);
  }
  // The show was locked on another device before this change came in, so it didn't count.
  refused(diffs, theirs) {
    for (const d of diffs) { if (d.top?.lock !== undefined || noChange(diffShow(theirs, applyDiff(theirs, d)))) continue; const id = Object.keys(d.parts || {})[0], name = this.show?.parts.find(p => p.id === id)?.name || 'The last change'; if (!this.failures.some(f => f.name === name)) this.failures.push({ name, why: 'The show is locked, so this change isn’t saved.' }); }
  }
  // Without internet the phone opens the order as it saw it last.
  async load() { const copy = await store.loadCopy().catch(() => null); if (!copy || this.show) return; this.base = structuredClone(copy); this.show = copy; this.away = this.notHere(); await this.look(); this.fire(); }
  // Which files are on this phone.
  notHere() { return new Set(Object.keys(this.show.files).filter(id => !this.here.has(id) && !isTube(id))); }
  async look() {
    if (!this.show) return; const ids = Object.keys(this.show.files), away = await store.missingFiles(this.show).catch(() => new Set(ids));
    this.here = new Set(ids.filter(id => !away.has(id))); this.away = this.notHere(); this.begun = await store.begun(this.toDownload); await this.lookTaken(); this.sweep();
  }
  arrived(id) { this.here.add(id); super.arrived(id); }
  setKey(id, value) { if (this.link.own) this.link.own.forget(id); super.setKey(id, value); this.link.own?.forget(id); }
  // What can't play: on the laptop, or on this phone when it plays by itself.
  get lacking() { return this.link.own ? store.lacking(this.show, this.away) : new Set(); }
  get broken() { return this.link.own ? this.cant : new Set(this.desk?.cant); }
  problem(part) { return partProblem(part, this.show.files, this.lacking) || cantPlay(part, this.broken); }
  lost(id) { return !this.show.files[id] || this.lacking.has(id) || this.broken.has(id); }
  inUse(id) { return [this.link.own?.status, this.link.box?.status].some(s => s?.using?.includes(id)); }
  async save() {
    clearTimeout(this.timer); this.timer = null; const diff = diffShow(this.sent.on(this.base), this.show); if (noChange(diff)) { this.saveError = null; return; }
    for (const f of Object.values(diff.files)) diff.files[f.id] = { ...f, thumb: null };
    this.saveError = this.link.room.open && (!this.vacant || isBlank(this.base)) && this.link.room.send({ order: 'edit', id: this.show.id, diff, n: this.sent.add(diff), whole: isBlank(this.base) }) || onlyFound(diff, this.base) ? null : 'No connection. The last change isn’t saved yet. Keep this page open.';
    this.fire();
  }
  // A phone saves the file online itself.
  async again(f, file) {
    const out = await super.again(f, file); if (out.online) return out; let wake = null; this.stopped = false; try { wake = await navigator.wakeLock.request('screen'); } catch { /* the phone may go dark, and then the sending waits */ }
    try { await upload(out, file, done => { this.busy = { text: `Uploading ${f.name}`, done, canStop: true }; this.fire(); }, () => this.stopped); return { ...out, online: true }; } finally { this.busy = null; wake?.release().catch(() => {}); this.fire(); }
  }
  async testFiles() {}
  // These run on the laptop, because the shared folder is there.
  job(name) { this.link.say('job', { job: name }); }
  async get() { this.job('get'); } async send(replace) { if (this.timer) await this.save(); this.job(replace ? 'mine' : 'send'); } async useTheirs() { this.job('theirs'); } async checks() { this.job('checks'); }
  // The shared folder is on the laptop.
  async toFolder() {}

  // Checks each file on the phone, then saves it online. The laptop isn't needed.
  async addFiles(files, { offline = false } = {}) {
    if (offline) await this.makeWay();
    const list = [...files], ids = [], big = []; if (!offline && !this.busy) this.failures = []; this.stopped = false; let wake = null;
    try { wake = await navigator.wakeLock.request('screen'); } catch { /* the phone may go dark, and then the sending waits */ }
    for (const [i, file] of list.entries()) {
      if (this.stopped) break;
      const text = `Uploading ${file.name}${list.length > 1 ? ` (${i + 1} of ${list.length})` : ''}`; this.busy = { text, done: 0, canStop: true }; this.fire();
      try {
        const { data, record } = await store.inspect(file, { strict: false }), was = this.show.files[record.id];
        if (offline && !await store.getFile(record)) {
          await store.saveLocal(record, data, { using: this.using, show: this.show });
        }
        if (!was?.online) await upload(record, data, done => { this.busy = { text, done, canStop: true }; this.fire(); }, () => this.stopped);
        if (this.locked) throw new Error('The show is locked, so it isn’t added.');
        if (offline) this.arrived(record.id);
        record.category ||= this.only; this.mine(record.id); this.show.files[record.id] = { ...store.joined(record, this.show.files[record.id]), online: true }; this.away = this.notHere(); ids.push(record.id); if (record.type !== 'photo') (this.inHand ||= new Map()).set(record.id, file); if (worthIt(record) && !was?.small) big.push([record, file]);
      } catch (error) { if (error.message !== 'stopped') this.failures.push({ name: file.name, why: error.message }); }
    }
    wake?.release().catch(() => {}); this.busy = null; await this.save(); this.fire(); this.smaller(big); return ids;
  }
  // Smaller copies for slow internet are made after everything is saved. If this page closes first, a laptop that has the file makes them.
  async smaller(list) {
    this.queue = [...this.queue || [], ...list]; if (this.making) return;
    while (this.queue.length) {
      const [f, file] = this.queue.shift(); this.making = { name: f.name, done: 0, left: this.queue.length }; this.fire();
      try {
        const stop = () => !this.show.files[f.id], copy = await makeSmall(file, done => { if (this.making) { this.making.done = done * 0.7; if (performance.now() - (this.told || 0) > 700) { this.told = performance.now(); this.fire(); } } }, stop);
        if (copy) { await uploadSmall(f, copy, done => { this.making.done = 0.7 + done * 0.3; }, stop); if (this.show.files[f.id]) { this.show.files[f.id].small = copy.size; await this.save(); } }
      } catch (error) { console.warn(error); }
    }
    this.making = null; this.fire();
  }
}

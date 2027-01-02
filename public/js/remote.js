// The show as a phone sees it. It has the same shape as on the laptop, so the phone uses the same screens. The order and the files come from the online copy.
import { removeOnline, upload, uploadSmall } from './cloud.js';
import { applyDiff, cantPlay, cleanShow, diffShow, emptyShow, isTube, leads, noChange, onlyFound, partProblem, runsNow } from './logic.js';
import { THERE, This } from './device.js';
import { Clock } from './in-time.js';
import { me } from './me.js';
import { Room, Sent } from './room.js';
import { State } from './state.js';
import { makeSmall, worthIt } from './small.js';
import * as store from './store.js';

const STALE = 7000, MOVES = 4000, LOST = 25000; // milliseconds. So long a laptop counts that says nothing any more. MOVES: so long what it showed stays, when another laptop goes on with it in a moment. LOST: and when only the line of this device is gone. Then what it showed goes on by itself for a while, as it does on the laptop
// Each laptop can have a projector of its own. This device controls one of them: mine, its number on the line, and follows, its own mark, which it still has when it comes back with another number. of: which show it leads, because that can go over to another laptop (along.js).
export class RemoteLink extends EventTarget {
  constructor() {
    super(); this.own = null; this.laptops = new Map(); this.mine = this.follows = this.of = this.picture = this.sent = null; this.signedOut = false; // own: this phone plays the show itself, because no laptop does
    this.room = new Room('phone');
    this.room.addEventListener('change', () => { if (this.room.open) { this.openedAt = Date.now(); this.order('hello'); } else this.pick(); this.fire('status'); });
    this.room.addEventListener('message', ({ detail }) => this.take(detail));
    this.room.addEventListener('piece', ({ detail }) => {
      if (new TextDecoder().decode(new Uint8Array(detail, 0, 8)) !== this.mine) return;
      const old = this.picture; this.picture = URL.createObjectURL(new Blob([new Uint8Array(detail, 8)], { type: 'image/jpeg' })); this.fire('status'); if (old) setTimeout(() => URL.revokeObjectURL(old), 1500);
    });
    let n = 0; this.beat = setInterval(() => { this.pick(); this.fire('status'); if (this.room.open && Date.now() - this.room.heard > 6000) this.room.check(); if (!this.room.open && n++ % 8 === 3) this.why(); }, 500);
  }
  end() { clearInterval(this.beat); clearTimeout(this.comparing); this.room.stop(); }
  fire(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })); }
  get box() { return this.laptops.get(this.mine) || null; }
  // barred: remote control is off on the laptop, for all or for this phone. It still sees everything, and changes nothing. outWords: what it says then.
  get barred() { const { box } = this; return !!box && (box.allowed === false || !!box.off?.includes(me.id)); }
  get outWords() { return this.box?.allowed === false ? `Remote control is off on ${THERE}` : `${This} is switched off on ${THERE}`; }
  get status() { return this.own ? this.own.status : this.box?.status || null; }
  // When the laptop was where it says, on the clock of this device. Without that, every message would count as late as it came.
  get statusAt() { const { box } = this; return !box ? 0 : this.sure ? Math.min(box.heard, box.stamp - box.clock.ahead) : box.heard; }
  get sure() { const { box } = this; return !!box?.stamp && box.clock.known; }
  get laptopReady() { return this.room.open && !!this.box?.status?.ready; }
  get on() { return !!this.status; }
  // The laptops that play along with it. One of them may have the cable of the projector: full.
  get along() { return this.own ? [] : this.box?.along || []; }
  get relay() { return null; }
  // Seconds into the part now, between two messages from the laptop.
  get position() { if (this.own) return this.own.position; const s = this.status; return !s ? 0 : runsNow(s) ? Math.min(s.length, s.position + (Date.now() - this.statusAt) / 1000) : s.position; }
  get bedAt() { const s = this.status, bg = s?.bg; return !(bg?.at >= 0) ? 0 : s.bed && !this.own ? Math.min(bg.long, bg.at + (Date.now() - this.statusAt) / 1000) : bg.at; }
  take(m) {
    if (m.type === 'gone') { this.laptops.delete(m.laptop); this.pick(); return this.fire('status'); }
    if (m.type === 'clock') return this.laptops.get(m.laptop)?.clock.hear(m.there, Date.now(), m.asked);
    if (m.type === 'state') { const heard = Date.now(), was = this.laptops.get(m.laptop), clock = was?.clock || new Clock(), moves = !m.status && was?.status && was.along.some(x => x.full) && (was.moves || heard); if (m.stamp) clock.hear(m.stamp, heard);
      if (moves && heard - moves < MOVES) Object.assign(was, { moves, heard }); else this.laptops.set(m.laptop, { status: m.status, allowed: m.allowed, off: m.off, who: m.who || null, along: m.along || [], heard, stamp: m.stamp, clock });
      if (this.sent && !this.sent.failed) this.sent = null; this.pick(); return this.fire('status'); }
    if (m.type === 'name') return this.rename(m.name);
    if (m.type === 'show') return this.fire('message', m);
    if (!this.mine) this.mine = m.laptop;
    if (m.laptop === this.mine) this.fire('message', m);
  }
  // It begins with the one that has its projector on, and of those the one that plays. Right after connecting they answer one after the other.
  // Then it stays with that one, also when it is closed or gone for a while: a press that was meant for one projector must never reach another one. Only somebody here chooses another.
  pick() {
    const most = this.room.open && Date.now() - this.openedAt > 2500 ? STALE : LOST, all = [...this.laptops].filter(([, x]) => Date.now() - x.heard < most), was = this.mine, now = all.find(([id]) => id === was), ready = all.filter(([, x]) => x.status?.ready), same = this.follows && all.filter(([, x]) => x.who?.id === this.follows).sort((a, b) => b[1].heard - a[1].heard)[0];
    const first = !this.stays && Date.now() - this.openedAt < 4000 && !(this.sent || this.pressedAt >= this.openedAt) && now?.[1].status?.state === 'waiting' && ready.some(([, x]) => x.status.state !== 'waiting');
    // The show went over to another laptop, and this device goes along. Both may lead it for a moment.
    const heir = this.of && ready.filter(([, x]) => x.status.one?.of === this.of).sort(([, a], [, b]) => leads(a.status.one, b.status.one) ? -1 : 1)[0];
    if (heir && heir[0] !== was && !(now?.[1].status?.ready && now[1].status.one?.of === this.of && !now[1].moves && !leads(heir[1].status.one, now[1].status.one))) { this.mine = heir[0]; this.follows = heir[1].who?.id || null; }
    else if (this.follows && (!now || same && same[1].heard > now[1].heard)) this.mine = same?.[0] ?? null; // it has come back with another number
    else if (!now || first || ready.length && !ready.includes(now) && !this.follows) this.mine = (ready.find(([, x]) => x.status.state !== 'waiting') || ready[0] || all.find(([, x]) => x.status) || all[0])?.[0] ?? null;
    const { box } = this; if (box?.status?.ready && !box.moves) { if (box.who?.id) this.follows = box.who.id; this.of = box.status.one?.of ?? null; }
    if (this.mine && this.mine !== was) { this.order('hello'); this.compare(); }
  }
  // The laptops that are connected, each once and with its name. Two with the same name have a number, the same one on every device.
  get list() {
    const each = new Map(); for (const [id, x] of this.laptops) { const key = x.who?.id || id; if (Date.now() - x.heard < STALE && !(each.get(key)?.x.heard > x.heard)) each.set(key, { id, key, x }); }
    const all = [...each.values()].sort((a, b) => a.key < b.key ? -1 : 1).map(({ id, x }) => ({ id, name: x.who?.name || '', ready: !!x.status?.ready, plays: !!x.status?.ready && (x.status.state === 'playing' || !!x.status.bed), mine: id === this.mine }));
    return all.map(x => { const same = all.filter(y => y.name === x.name); return { ...x, name: same.length > 1 ? `${x.name || 'Laptop'} ${same.indexOf(x) + 1}` : x.name || 'Laptop' }; });
  }
  choose(id) { const x = this.laptops.get(id); if (!x || id === this.mine) return; this.mine = id; this.follows = x.who?.id || null; this.of = x.status?.one?.of ?? null; this.stays = true; this.pressedAt = Date.now(); this.sent = null; this.fire('message', { type: 'desk', desk: null }); this.order('hello'); this.compare(); this.fire('status'); }
  // Compares the two clocks. Each time it asks a few times one after another, because one answer can be slow.
  compare(times = 5) { clearTimeout(this.comparing); if (!this.mine || this.own || document.visibilityState !== 'visible') return; this.order('watch', { asked: Date.now() }); if (times > 1) this.comparing = setTimeout(() => this.compare(times - 1), 300); }
  rename(name) { me.name = name; this.order('hello'); this.fire('status'); }
  // What a phone played by itself is told once. When another window of the laptop takes over in that moment, it hears it too.
  order(order, extra = {}) { if (order === 'hello' && extra.played) this.told = { at: Date.now(), extra }; else if (order === 'hello' && Date.now() - this.told?.at < 5000) extra = { ...this.told.extra, ...extra }; if (order === 'hello') extra = { who: { id: me.id, name: me.name, kind: me.kind }, ...extra }; return this.room.send({ order, laptop: this.mine || undefined, ...extra }); }
  say(order, extra = {}) { if (order === 'reload') return true; if (this.own && order !== 'job') { this.own.say(order, extra); return this.fire('status'); } navigator.vibrate?.(15); this.pressedAt = Date.now(); this.sent = { at: Date.now(), failed: !this.mine || !this.order(order, extra) }; this.fire('status'); }
  // Lost internet and a lost sign-in look the same from here, so ask the front door which one it is.
  async why() { try { this.signedOut = (await fetch('/files.json', { cache: 'no-store' })).status === 401; } catch { this.signedOut = false; } }
}

export class RemoteState extends State {
  constructor(link) {
    super(link); this.remote = true; this.desk = null; this.base = null; this.here = new Set(); this.sent = new Sent();
    link.addEventListener('message', ({ detail: m }) => {
      if (m.type === 'show') this.arrive(m.show, m.n);
      if (m.type === 'desk') { this.desk = m.desk; this.checked = m.desk?.checked || null; this.fire(); }
    });
    link.room.addEventListener('change', () => { this.sent.clear(); if (link.room.open && this.show && this.base) this.save(); });
  }
  get locked() { return !!this.link.barred || !!this.show?.lock; }
  edit(change, locked) { if (!this.link.barred) super.edit(change, locked); }
  // What a phone that is switched off found out about a song. It is never sent, so it doesn't count as a change made here.
  onlyHere(id, jumps) { (this.found ||= {})[id] = jumps; if (this.base?.files[id]) this.base.files[id].jumps = jumps; }
  // The newest online copy. Changes made here that it doesn't have yet stay on top of it.
  arrive(theirs, n) {
    const first = !this.show; theirs = theirs ? cleanShow(theirs) : first ? emptyShow() : this.base;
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
    this.saveError = this.link.room.open && this.link.room.send({ order: 'edit', id: this.show.id, diff, n: this.sent.add(diff) }) || onlyFound(diff, this.base) ? null : 'No connection. The last change isn’t saved yet. Keep this page open.';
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

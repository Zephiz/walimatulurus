// The laptop's internet side: remote control, the online copy of the order, and saving files online. One window of the laptop holds the line: the big screen window when it is open, otherwise the control window.
// The show never waits for anything in this file.
import { removeOnline, upload, uploadSmall } from './cloud.js';
import { every } from './beat.js';
import { allParts, applyDiff, calm, cleanShow, diffShow, emptyShow, isBlank, leads, noChange, runsNow } from './logic.js';
import { clean, me } from './me.js';
import { Room, Sent } from './room.js';
import { makeSmall, worthIt } from './small.js';
import * as store from './store.js';

const PLAY = { pause: 'Paused', resume: 'Continued', play: 'Started', pick: 'Chosen in a list', choose: 'Next item chosen', next: 'Next pressed', hush: 'Stopped at once', moveTo: 'Moved to another second', speech: 'Speech volume changed', bedSpeech: 'Speech volume changed', bedVolume: 'Background volume changed', cancel: 'Choice cancelled', fadeOut: 'Faded out', keepPlaying: 'Kept playing', goBack: 'Went back', black: 'Display pressed', quiet: 'Speech pressed', backup: 'Background pressed', background: 'Background changed', setBed: 'Background chosen', bedMoveTo: 'Background moved to another second', key: 'Key changed', photoAway: 'Photo taken away', keep: 'Repeat changed', master: 'Volume changed', testSound: 'Test sound played', late: 'Planned times changed', startOver: 'Started from the top' };

class Relay {
  // held: the newest show from the internet, that isn't saved on this laptop yet.
  constructor(held = null) {
    this.line = new BroadcastChannel('show'); this.phones = 0; this.watch = 0; this.pictureAt = 0; this.last = null; this.saving = null; this.making = null; this.gaveUp = new Map(); this.over = false; this.left = 0; this.work = Promise.resolve(); this.near = new Map(); this.with = new Map(); this.shown = 0; // near: the other laptops with a projector of their own. with: those that play along with this one. shown: when this one last said that it has a projector
    this.ids = null; this.who = new Map(); // ids: the phones that are connected. who: which phone each of them is, as it said itself
    this.status = null; this.heard = 0; this.desk = null; this.deskHeard = 0; this.key = ''; this.at = 0; this.place = null;
    this.line.onmessage = ({ data }) => this.local(data);
    this.room = new Room('laptop'); this.sent = new Sent();
    this.room.addEventListener('change', () => { this.sent.clear(); if (this.room.open) this.signedOut = false; this.tell(); });
    this.room.addEventListener('message', ({ detail }) => this.phone(detail).catch(error => console.error(error)));
    let n = 0; this.stopBeat = every(1000, () => { this.present(); this.state(); this.tell(); this.saveFiles(); if (!this.room.open && n++ % 10 === 3) this.why(); });
    this.say({ to: 'guest', order: 'hello' }); this.say({ to: 'control', type: 'job', job: 'desk' }); if (held) this.sync({ show: held, first: true });
    addEventListener('pagehide', this.bye = () => { this.state(undefined, true); if (this.shown) this.room.send({ type: 'presenting', on: false, plays: false, device: me.id }); this.left = Date.now(); }); // the other devices know at once that this window closes, so a laptop that plays along goes on without a gap
  }
  say(message) { if (!this.over) this.line.postMessage(message); }
  // There is no line to the internet. Perhaps the sign-in is over, and then somebody has to do something.
  async why() { try { this.signedOut = (await fetch('/files.json', { cache: 'no-store' })).status === 401 && !this.room.open; } catch { this.signedOut = false; } this.tell(); }
  // A window that closes lives on for a moment. It has said so, and must not say after that that it is here.
  get leaves() { return Date.now() - this.left < 3000; }
  get allowed() { return localStorage.getItem('phones') !== 'off'; }
  // Remote control off, for all of them or for one: they still see everything, and change nothing. Which ones are off is kept on this laptop, by the mark of the phone.
  get off() { try { return JSON.parse(localStorage.getItem('phonesOff')) || []; } catch { return []; } }
  // New phones come in switched on, unless that was turned off. Then only those that were here before, or are switched on by hand, can press.
  get fresh() { return localStorage.getItem('phonesNew') !== 'off'; }
  barred(phone) { if (!this.allowed) return true; const x = this.who.get(phone); return x ? this.off.includes(x.id) : !this.fresh; }
  // Every phone that was here in the last 30 days, so it can be switched off or on also when it isn't connected.
  get before() { try { return (JSON.parse(localStorage.getItem('phonesKnown')) || []).filter(x => Date.now() - x.seen < 30 * 864e5); } catch { return []; } }
  note({ id, name, kind }) { localStorage.setItem('phonesKnown', JSON.stringify([{ id, name, kind, seen: Date.now() }, ...this.before.filter(x => x.id !== id)].slice(0, 40))); }
  bar(id, on) { const off = this.off.filter(x => x !== id); if (!on) off.push(id); localStorage.setItem('phonesOff', JSON.stringify(off.slice(-80))); this.key = ''; }
  // The phones: first those that are connected, each once, because one that comes back can be there twice for a moment. Then the others. late: how many have an older version open, that doesn't say who it is.
  get list() {
    const here = [...this.who].filter(([k]) => !this.ids || this.ids.includes(k)), each = new Map(here.map(([, x]) => [x.id, x])), { off } = this;
    return [...[...each.values()].sort((a, b) => a.since - b.since).map(x => ({ ...x, here: true })), ...this.before.filter(x => !each.has(x.id))].map(({ id, name, kind, here, seen }) => ({ id, name, kind, here: !!here, seen, on: !off.includes(id) }));
  }
  get late() { return this.ids && Date.now() - this.changedAt > 5000 ? this.ids.filter(k => !this.who.has(k)).length : 0; }
  one({ id, on, name, forget }) {
    if (on !== undefined) { this.bar(id, on); this.state(); }
    if (forget) localStorage.setItem('phonesKnown', JSON.stringify(this.before.filter(x => x.id !== id))); // one that was switched off stays off, also when it comes back
    if (name !== undefined) for (const [phone, x] of this.who) if (x.id === id) { x.name = name; this.note(x); this.room.send({ type: 'name', name, phone }); }
    this.tell();
  }
  // Tells the laptop's own windows how the phones are doing.
  tell() { this.say({ to: 'control', type: 'relay', relay: { knows: 7, merged: !!this.merged, phones: this.phones, list: this.list, late: this.late, allowed: this.allowed, fresh: this.fresh, online: this.room.open, last: this.last, saving: this.saving, making: this.making, signedOut: this.signedOut, full: this.full, others: this.others, other: this.others.length > 0, along: this.along } }); }
  // The other laptops that have their projector on. Each one plays on its own.
  get others() { const mine = this.status?.one?.of; return [...this.near.values()].filter(x => Date.now() - x.at < 12000 && !(mine && x.one?.of === mine)).map(({ name, plays }) => ({ name, plays })); }
  // The laptops that play along with this one (along.js). full: its projector shows it now.
  get beside() { return [...this.with].filter(([k, x]) => Date.now() - x.at < 12000 && (!this.ids || this.ids.includes(k))); }
  get along() { return this.beside.map(([, { id, name, full, stuck, problem }]) => ({ id, name, full, stuck, problem })); }

  // ---- from the laptop's windows ----
  local(data) {
    if (data?.type === 'status' && !data.status.along) { const was = this.status?.ready; this.status = data.status; this.heard = Date.now(); if (was !== data.status.ready) this.present(true); this.state(); }
    if (data?.type === 'picture' && this.phones && Date.now() < this.watch && Date.now() - this.pictureAt > 900 && this.room.waiting < 2e5) { this.pictureAt = Date.now(); data.picture.arrayBuffer().then(b => this.room.send(b)); }
    if (data?.type === 'desk') { this.desk = data.desk; this.deskHeard = Date.now(); this.sendDesk(); }
    if (data?.to === 'guest' && data.order === 'reload') this.sync();
    if (data?.to === 'relay' && data.order === 'phones' && data.id) return this.one(data);
    if (data?.to === 'relay' && data.order === 'phones' && data.fresh !== undefined) { localStorage.setItem('phonesNew', data.fresh ? 'on' : 'off'); return this.tell(); }
    if (data?.to === 'relay' && data.order === 'phones') { localStorage.setItem('phones', data.on ? 'on' : 'off'); this.key = ''; this.state(); this.tell(); }
  }
  // ---- to the other laptops ----
  // The video that is on here, and its second now.
  get film() { const s = this.status; return s?.currentId && s.shows?.kind === 'video' ? { id: s.currentId, at: s.position + (runsNow(s) ? (Date.now() - (s.stamp ?? this.heard)) / 1000 : 0) } : null; }
  // This laptop has its projector on: said at once, again every few seconds, when it plays or stops, and when it ends. asked: another laptop has just come.
  present(asked = false) {
    const s = this.status && Date.now() - this.heard < 3000 ? this.status : null, on = !!s?.ready, plays = on && (s.state === 'playing' || !!s.bed); if (this.leaves || !this.room.open || !on && !this.shown || on && !asked && plays === this.plays && Date.now() - this.shown < 5000) return;
    this.shown = on ? Date.now() : 0; this.plays = plays; this.room.send({ type: 'presenting', on, plays, device: me.id, name: me.name, one: s?.one, place: s && this.film });
  }
  // ---- to the phones ----
  state(phone, closes = false) {
    if (this.over || this.leaves || !this.phones || !this.room.open) return;
    const now = Date.now(), s = !closes && this.status && now - this.heard < 3000 ? this.status : null, { position, level, sound, bg, stamp = this.heard, drops, ...rest } = s || {}, late = s && runsNow(s) ? (now - stamp) / 1000 : 0;
    const { off, along } = this, key = JSON.stringify([rest, this.allowed, off, along, me.name, { ...bg, at: 0 }]), line = position + late - (late ? now / 1000 : 0), same = Math.abs(line - this.place) < 0.03;
    if (!phone && key === this.key && (!s || same) && now - this.at < 2000) return; // what plays stood still for a moment, or was moved: the pictures on the other devices have to know it at once
    if (!phone) Object.assign(this, { key, at: now, place: line }); this.room.send({ type: 'state', status: late ? { ...s, position: position + late } : s, stamp: now, who: { id: me.id, name: me.name }, allowed: this.allowed, off, along, phone }); // stamp: this laptop's clock, when it was there
  }
  sendDesk(phone) { if (this.phones) this.room.send({ type: 'desk', desk: Date.now() - this.deskHeard < 60000 ? this.desk : null, phone }); }

  // ---- from a phone ----
  async phone(m) {
    if (m.type === 'show') return this.sync(m);
    if (m.type === 'who') return this.present(true); if (m.type === 'presenting') return this.meets(m);
    if (m.type === 'phones') { this.phones = m.count; this.ids = Array.isArray(m.ids) ? m.ids : null; this.changedAt = Date.now(); if (this.ids) for (const [k, x] of this.who) if (!this.ids.includes(k)) { this.who.delete(k); this.note(x); } if (m.hello) this.state(); return this.tell(); }
    if (m.type === 'take') return void (m.device !== me.id && Date.now() - this.heard < 3000 && this.say({ to: 'guest', order: 'close' })); // from a page of the version before: somebody there moved the projector to that laptop
    if (m.type !== 'order') return;
    const { phone, who } = m;
    if (m.order === 'hello' && who?.id) {
      const x = { id: String(who.id).slice(0, 40), name: clean(who.name), kind: clean(who.kind) || 'Phone', since: this.who.get(phone)?.since ?? Date.now() };
      if (!this.fresh && !this.before.some(k => k.id === x.id)) this.bar(x.id, false); this.who.set(phone, x); this.note(x); this.tell();
    }
    if (m.order === 'along') { if (m.over) this.with.delete(phone); else this.with.set(phone, { at: Date.now(), id: String(who?.id).slice(0, 40), name: clean(who?.name), full: m.full === true, stuck: String(m.stuck || '').slice(0, 20), problem: m.problem ? String(m.problem).slice(0, 200) : null }); this.state(); return this.tell(); } // it shows what plays, and changes nothing. So it may do that without control too
    if (this.barred(phone) && !['hello', 'watch'].includes(m.order)) return this.state(phone);
    if (Object.hasOwn(PLAY, m.order)) { const { type, phone: p, laptop, ...order } = m, word = m.order === 'keep' ? `${m.one === false ? 'Repeat of the item' : m.how === 'endless' ? 'Loop of the song' : 'Repeat'} turned ${m.on ? 'on' : 'off'}` : m.order === 'moveTo' && m.reset ? `${m.song ? 'Song' : 'Item'} restarted` : m.order === 'moveTo' && m.of ? 'Moved to another song' : m.order === 'late' && m.move === false ? 'Planned times kept' : PLAY[m.order]; const { name, kind } = this.who.get(phone) || {}; this.last = { text: name ? `${name}: ${word.toLowerCase()}` : `${word} from ${/^Laptop/.test(kind) ? 'another laptop' : /tablet|iPad/.test(kind) ? 'a tablet' : 'a phone'}`, at: Date.now() }; this.key = ''; this.say({ to: 'guest', ...order }); return this.tell(); }
    if (m.order === 'hello') { if (Array.isArray(m.played) && !this.barred(phone)) this.say({ to: 'guest', order: 'played', ids: m.played, times: m.times, taken: m.taken }); this.state(phone); this.say({ to: 'control', type: 'job', job: 'desk' }); return this.sendDesk(phone); }
    if (m.order === 'watch') { if (m.asked) this.room.send({ type: 'clock', asked: m.asked, there: Date.now(), phone }); if (m.only === 'clock') return; this.watch = Date.now() + 9000; return this.say({ to: 'guest', order: 'preview' }); } // asked: that device compares its clock with this one
    if (m.order === 'job' && m.job === 'projector' && this.status && Date.now() - this.heard < 3000) { // the window is open, so it fills the projector itself. Or the cable is in the laptop that plays along, and then the window there does
      const { unplugged, twoScreens } = this.status, [there] = unplugged && !twoScreens ? this.beside : []; return there ? this.room.send({ type: 'putBack', phone: there[0] }) : this.say({ to: 'guest', order: 'putBack' });
    }
    if (m.order === 'job') return this.say({ to: 'control', type: 'job', job: String(m.job) });
  }

  // Another laptop has its projector on. When both lead the same show, because the line between them was gone for a while, one of them plays along with the other again.
  meets(m) {
    if (m.device === me.id) return; if (!m.on) this.near.delete(m.device); else this.near.set(m.device, { at: Date.now(), name: clean(m.name), plays: !!m.plays, one: m.one }); this.tell();
    const mine = this.status && Date.now() - this.heard < 3000 && this.status.one; if (!m.on || !mine || !m.one) return; const { film } = this, same = m.one.of === mine.of;
    const ahead = same && calm(mine, m.one) && film && m.place?.id === film.id ? film.at - m.place.at : 0; // nothing was pressed meanwhile, and one of them stood still for a while. So that one comes along, and the picture of the other one doesn't jump back
    if (same ? Math.abs(ahead) > 1 ? ahead < 0 : !leads(mine, m.one) : mine.before === m.one.of && mine.n < 0.5) this.say({ to: 'guest', order: 'yield', laptop: String(m.device) }); // before: the show that this laptop played along with, until it had to go on with one of its own. It goes back to it, unless somebody has pressed something here
  }

  // ---- the online copy of the order ----
  // theirs: the newest online copy. Without it, this laptop's own changes go out. One at a time, so nothing is mixed up.
  sync(theirs) { this.work = this.work.then(() => this.merge(theirs)).catch(error => { if (error.name === 'QuotaExceededError') { this.full = true; this.tell(); } else console.error(error); }); return this.work; }
  async merge(m) {
    if (this.over) return;
    if (m) this.known = true;
    let base = await store.loadOnline(), here = await store.loadShow(); this.files = here.files; if (m && m.show?.id !== base?.id) base = null; // nothing is online any more, or another show that a new device has just begun. So all of this one goes there, and nothing here is taken away
    if (m?.show) {
      const theirs = cleanShow(m.show), same = !base && here.id === theirs.id && allParts(theirs).length; // what this laptop had seen before was lost. Its order comes from there, so the newest one online counts
      const mine = same ? diffShow(here, here) : diffShow(this.sent.on(base || emptyShow()), here); this.sent.back(m.n); const now = applyDiff(this.sent.on(theirs), mine);
      if (same) for (const [id, f] of Object.entries(here.files)) if (!f.online) now.files[id] ??= f;
      for (const [id, f] of Object.entries(now.files)) if ((here.files[id]?.thumbAt || 0) === (f.thumbAt || 0)) f.thumb ||= here.files[id]?.thumb || null; // small pictures and folder places belong to this laptop
      now.id = theirs.id; now.unsent = here.unsent;
      // First this laptop's own copy, then the note of what was seen online. The other way round, a full disk would look like a change made here, and undo theirs.
      if (!noChange(diffShow(here, now)) || here.id !== now.id) { here = await store.saveMerged(here, now); this.say({ to: 'guest', order: 'reload' }); this.say({ to: 'control', type: 'changed' }); }
      await store.saveOnline(theirs); base = theirs; this.full = false; if (m.first) this.say({ to: 'guest', order: 'reload' }); if (!this.merged) { this.merged = true; this.tell(); }
    }
    if (!this.known || !this.room.open) return; // nothing goes out before the online copy was read
    const out = diffShow(this.sent.on(base || emptyShow()), here); if (noChange(out)) return;
    for (const f of Object.values(out.files)) out.files[f.id] = { ...f, thumb: null };
    this.room.send({ order: 'edit', id: here.id, diff: out, n: this.sent.add(out), whole: isBlank(base) });
  }
  // Files added on this laptop go online by themselves, but never while guests are watching something.
  async saveFiles() {
    if (this.saving || !this.room.open || !this.known || this.over || this.status?.state === 'playing' && Date.now() - this.heard < 3000) return;
    const show = await store.loadShow(); this.files = show.files; const list = Object.values(show.files).filter(f => !f.online && (this.gaveUp.get(f.id) || 0) < Date.now());
    if (!list.length) return this.smaller(show); if (this.saving || this.making) return; const f = list[0], blob = await store.getFile(f); if (!blob) { this.gaveUp.set(f.id, Date.now() + 60000); return; }
    this.saving = { name: f.name, done: 0, left: list.length }; this.tell();
    try {
      await upload(f, blob, done => { if (this.saving) this.saving.done = done; }, () => this.over || !this.files[f.id] || this.status?.state === 'playing' && Date.now() - this.heard < 3000 && 'wait'); // one that was deleted makes room for the next
      const now = await store.saveFile(f.id, { online: true }); if (!now) removeOnline({ ...f, online: true }); else { this.say({ to: 'guest', order: 'reload' }); this.say({ to: 'control', type: 'changed' }); this.sync(); }
    } catch (error) { this.signedOut = /Sign in/.test(error.message); this.gaveUp.set(f.id, Date.now() + (error.message === 'stopped' ? 2000 : 30000)); }
    this.saving = null; this.tell();
  }
  // Smaller copies of the videos, for streaming on slow internet. It stops at once when a part starts.
  async smaller(show) {
    if (this.making || this.saving) return; const f = Object.values(show.files).find(x => x.online && !x.small && worthIt(x) && (this.gaveUp.get(`${x.id}s`) || 0) < Date.now()); if (!f) return;
    this.making = { name: f.name, done: 0 }; const stop = () => this.over || !this.files[f.id] || this.status?.state === 'playing' && Date.now() - this.heard < 3000; let again = 24 * 3600e3;
    try {
      const blob = await store.getFile(f), copy = blob && await makeSmall(blob, done => { this.making.done = done * 0.7; }, stop);
      if (copy) { await uploadSmall(f, copy, done => { this.making.done = 0.7 + done * 0.3; }, stop); if (!await store.saveFile(f.id, { small: copy.size })) removeOnline(f); this.say({ to: 'guest', order: 'reload' }); this.say({ to: 'control', type: 'changed' }); this.sync(); }
      if (!blob) again = 60000;
    } catch (error) { again = error.message === 'stopped' ? 20000 : 600000; if (error.message !== 'stopped') console.warn(error); }
    this.gaveUp.set(`${f.id}s`, Date.now() + again); this.making = null; this.tell();
  }
  end() { this.over = true; removeEventListener('pagehide', this.bye); this.stopBeat(); this.line.close(); this.room.stop(); }
}

// The localhost version has no internet part, so there is nothing to start there. Returns what ends it: then another window of this laptop takes the line.
export function startRelay(first = false, held = null) {
  if (!store.onlinePart || !navigator.locks) return () => {};
  let relay = null, over = false, leave = () => {};
  const hold = () => { if (over) return; relay = new Relay(held); held = null; return new Promise(ok => { leave = ok; }); }, lost = () => { relay?.end(); relay = null; if (!over) wait(); };
  const wait = () => navigator.locks.request('relay', hold).catch(lost); // the big screen window took over
  if (first) navigator.locks.request('relay', { steal: true }, hold).catch(lost); else wait();
  return () => { over = true; relay?.end(); relay = null; leave(); };
}

// The line of a remote device to the laptops with a projector. It follows one of them, knows what that one plays and where it is, and sends what is pressed here.
import { THERE, This } from './device.js';
import { Clock } from './in-time.js';
import { leads, runsNow } from './logic.js';
import { me } from './me.js';
import { Room } from './room.js';

const STALE = 7000, MOVES = 4000, LOST = 25000; // milliseconds. So long a laptop counts that says nothing any more. MOVES: so long what it showed stays, when another laptop goes on with it in a moment. LOST: and when only the line of this device is gone. Then what it showed goes on by itself for a while, as it does on the laptop
// Each laptop can have a projector of its own. This device controls one of them: mine, its number on the line, and follows, its own mark, which it still has when it comes back with another number. of: which show it leads, because that can go over to another laptop (along.js).
export class RemoteLink extends EventTarget {
  // looks: this page shows what guests see.
  constructor(looks = true) {
    super(); this.looks = looks; this.own = null; this.laptops = new Map(); this.mine = this.follows = this.of = this.picture = this.sent = this.later = this.access = null; this.signedOut = false; // own: this phone plays the show itself, because no laptop does. later: what was pressed while the show goes over to another laptop. access: what that laptop last said about remote control
    this.room = new Room('phone');
    this.room.addEventListener('change', () => { if (this.room.open) { this.openedAt = Date.now(); if (this.follows) this.stays = true; this.order('hello'); } else this.pick(); this.fire('status'); });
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
  // barred: remote control is off on the laptop, for all or for this phone. It still sees everything, and changes nothing. While the laptop isn't connected that stays so, until the phone plays by itself. outWords: what it says then.
  get barred() { const x = this.box || !this.own && this.access; return !!x && (x.allowed === false || !!x.off?.includes(me.id)); }
  get outWords() { return (this.box || this.access)?.allowed === false ? `Remote control is off on ${THERE}` : `${This} is switched off on ${THERE}`; }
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
    if (m.type === 'gone') { if (!this.passes(m.laptop, true)) this.laptops.delete(m.laptop); this.pick(); return this.fire('status'); }
    if (m.type === 'clock') return this.laptops.get(m.laptop)?.clock.hear(m.there, Date.now(), m.asked);
    if (m.type === 'state') { const heard = Date.now(), clock = this.laptops.get(m.laptop)?.clock || new Clock(); if (m.stamp) clock.hear(m.stamp, heard);
      if (m.status || !this.passes(m.laptop)) this.laptops.set(m.laptop, { status: m.status, allowed: m.allowed, off: m.off, who: m.who || null, along: m.along || [], heard, stamp: m.stamp, clock });
      if (m.laptop === this.mine) { if (this.sent && !this.sent.failed) this.sent = null; if (!this.box.moves) this.sendLater(); } this.pick(); return this.fire('status'); }
    if (m.type === 'name') return this.rename(m.name);
    if (m.type === 'show') return this.fire('message', m);
    if (!this.mine && !this.follows) this.mine = m.laptop;
    if (m.laptop === this.mine) this.fire('message', m);
  }
  // That laptop has closed its projector, or is gone, and another one that plays along has the cable. It leads in a moment, so until then everything stays as it was, and a press waits for it.
  // lost: it didn't say so, only its line is gone. It may be back at once.
  passes(id, lost = false) { const x = this.laptops.get(id); if (x?.status && !x.moves && x.along.some(y => y.full)) Object.assign(x, { moves: Date.now(), lost }); return !!x?.moves; }
  // It begins with the one that has its projector on, and of those the one that plays. Right after connecting they answer one after the other.
  // Then it stays with that one, also when it is closed or gone for a while: a press that was meant for one projector must never reach another one. Only somebody here chooses another.
  pick() {
    for (const [id, x] of this.laptops) if (x.moves && Date.now() - x.moves > MOVES) { this.laptops.delete(id); if (this.later && id === this.mine) Object.assign(this, { later: null, sent: { at: Date.now(), failed: true } }); } // nobody went on with it
    const most = this.room.open && Date.now() - this.openedAt > 2500 ? STALE : LOST, all = [...this.laptops].filter(([, x]) => Date.now() - x.heard < most), was = this.mine, now = all.find(([id]) => id === was), ready = all.filter(([, x]) => x.status?.ready), same = this.follows && all.filter(([, x]) => x.who?.id === this.follows).sort((a, b) => b[1].heard - a[1].heard)[0];
    const first = !this.stays && Date.now() - this.openedAt < 4000 && !(this.sent || this.pressedAt >= this.openedAt) && now?.[1].status?.state === 'waiting' && ready.some(([, x]) => x.status.state !== 'waiting');
    // The show went over to another laptop, and this device goes along. Both may lead it for a moment.
    const heir = this.of && ready.filter(([, x]) => !x.moves && x.status.one?.of === this.of).sort(([, a], [, b]) => leads(a.status.one, b.status.one) ? -1 : 1)[0];
    if (heir && heir[0] !== was && !(now?.[1].status?.ready && now[1].status.one?.of === this.of && !now[1].moves && !leads(heir[1].status.one, now[1].status.one))) { this.mine = heir[0]; this.follows = heir[1].who?.id || null; } else if (now?.[1].moves) return;
    else if (this.follows && (!now || same && same[1].heard > now[1].heard)) this.mine = same?.[0] ?? null; // it has come back with another number
    else if (!now || first || ready.length && !ready.includes(now) && !this.follows) this.mine = (ready.find(([, x]) => x.status.state !== 'waiting') || ready[0] || all.find(([, x]) => x.status) || all[0])?.[0] ?? null;
    const { box } = this; if (box) this.access = { allowed: box.allowed, off: box.off }; if (box?.status?.ready && !box.moves && !this.own) { if (box.who?.id) this.follows = box.who.id; this.of = box.status.one?.of ?? null; } // a phone that plays by itself follows nobody
    if (this.mine && this.mine !== was) { this.order('hello'); this.compare(); this.sendLater(); }
  }
  sendLater() { const all = this.later || []; this.later = null; for (const x of all) this.order(...x); }
  // The laptops that are connected, each once and with its name. Two with the same name have a number, the same one on every device.
  // One show on two laptops is one projector: the one that leads it, or that will in a moment.
  get list() {
    const heard = [...this.laptops.values()].filter(x => x.status?.ready && Date.now() - x.heard < STALE), on = x => !!x.status?.ready && !heard.some(y => y !== x && y.status.one && y.status.one.of === x.status.one?.of && (x.moves || !y.moves && leads(y.status.one, x.status.one)));
    const each = new Map(); for (const [id, x] of this.laptops) { const key = x.who?.id || id; if (Date.now() - x.heard < STALE && !(each.get(key)?.x.heard > x.heard)) each.set(key, { id, key, x }); }
    const all = [...each.values()].sort((a, b) => a.key < b.key ? -1 : 1).map(({ id, x }) => ({ id, name: x.who?.name || '', ready: on(x), plays: on(x) && (x.status.state === 'playing' || !!x.status.bed), mine: id === this.mine }));
    return all.map(x => { const same = all.filter(y => y.name === x.name); return { ...x, name: same.length > 1 ? `${x.name || 'Laptop'} ${same.indexOf(x) + 1}` : x.name || 'Laptop' }; });
  }
  choose(id) { const x = this.laptops.get(id); if (!x) return; this.stays = true; if (id === this.mine) return; this.mine = id; this.follows = x.who?.id || null; this.of = x.status?.one?.of ?? null; this.access = { allowed: x.allowed, off: x.off }; this.pressedAt = Date.now(); this.sent = this.later = null; this.fire('message', { type: 'desk', desk: null }); this.order('hello'); this.compare(); this.fire('status'); }
  // Compares the two clocks. Each time it asks a few times one after another, because one answer can be slow.
  compare(times = 5) { clearTimeout(this.comparing); if (!this.mine || this.own || this.looks && document.visibilityState !== 'visible') return; this.order('watch', { asked: Date.now(), ...(this.looks ? {} : { only: 'clock' }) }); if (times > 1) this.comparing = setTimeout(() => this.compare(times - 1), 300); }
  rename(name) { me.name = name; this.order('hello'); this.fire('status'); }
  // What a phone played by itself is told once. When another window of the laptop takes over in that moment, it hears it too.
  order(order, extra = {}) { if (order === 'hello' && extra.played) this.told = { at: Date.now(), extra }; else if (order === 'hello' && Date.now() - this.told?.at < 5000) extra = { ...this.told.extra, ...extra }; if (order === 'hello') extra = { who: { id: me.id, name: me.name, kind: me.kind }, ...extra }; return this.room.send({ order, laptop: this.mine || undefined, ...extra }); }
  say(order, extra = {}) { if (order === 'reload') return this.fire('files'); if (this.own && order !== 'job') { this.own.say(order, extra); return this.fire('status'); } navigator.vibrate?.(15); this.pressedAt = Date.now(); const waits = !!this.box?.moves; if (waits) (this.later ||= []).push([order, extra]); this.sent = { at: Date.now(), failed: !waits && (!this.mine || !this.order(order, extra)) }; this.fire('status'); }
  // Lost internet and a lost sign-in look the same from here, so ask the front door which one it is.
  async why() { try { this.signedOut = (await fetch('/files.json', { cache: 'no-store' })).status === 401; } catch { this.signedOut = false; } }
}

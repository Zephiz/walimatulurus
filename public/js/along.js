// One show on two laptops. The projector window of this laptop plays along with the one of another laptop: the same item at the same second, with the same pictures, the same volume and the same background.
// So the cable of the projector can come to this laptop in the middle of a song, and the cable of the speakers later. When the other laptop closes its projector, this one simply goes on, and leads.
// The window has a player of its own, and that plays by itself as always. Here only what is different is put right. Everything that is pressed goes to the laptop that leads.
import { every } from './beat.js';
import { Pace } from './in-time.js';
import { runsNow } from './logic.js';
import { me } from './me.js';
import { RemoteLink } from './remote-link.js';

const FAR = 0.6, WEB_FAR = 2.5, NEAR = 0.25, STARTS = 1.5, LOADS = 0.3, CUT = 0.1, AHEAD = [0.2, 0.06], WEB_AHEAD = [0.7, 0.2]; // seconds. From FAR on it jumps, and below that it only runs a little faster or slower. AHEAD: while the item stands still and loads there, this one waits for it from so many seconds on, and until only so few are left. NEAR: so much is left alone where nobody can see it. STARTS: an item that began so short a time ago begins here at its beginning too. LOADS: so long one takes that begins in its middle. CUT: how softly the sound goes over a jump
const QUIET = 4000, SHUT = 500, GONE = 3000, SILENT = 10000, SETTLES = 600, LOADING = 250; // milliseconds. QUIET: after so long without a word from the other laptop nothing is put right any more. SHUT: so long its projector has to be closed, GONE: so long its line has to be away, and SILENT: so long it has to say nothing at all, before this one leads. SETTLES: so long after an order YouTube doesn't know its own place. LOADING: so long the item has to stand still there before this one waits

export class Along {
  // leader: the mark of the laptop that leads. look(): { full, out, stuck }, whether this window fills its projector, whether the cable has gone from this laptop again, and what is missing. show: the newest show has come in. putBack: somebody pressed Projector on a remote device. leads: this laptop leads from here on.
  constructor(player, leader, { look, show, putBack, leads }) {
    Object.assign(this, { player, leader, look, leads, name: '', one: null, chose: -9999, theirs: -9999, shut: 0, heard: performance.now(), since: new Map(), did: new Map() }); const link = this.link = new RemoteLink(false); link.follows = leader; link.stays = true;
    link.addEventListener('message', ({ detail: m }) => { if (m.type === 'show' && m.show) show(m.show); if (m.type === 'putBack') putBack(); });
    const jump = more => player.moveTo(link.position + more, false, CUT), steps = much => much > 0.25 ? 0.25 : much > 0.1 ? 0.1 : 0.04; // somebody may hear it
    this.pace = new Pace({ far: FAR, steps, jump, speed: to => { this.media.playbackRate = to; } }); this.web = new Pace({ far: WEB_FAR, top: 1, jump, speed: to => this.media.call('setPlaybackRate', to) }); this.media = null;
    let n = 0; this.beats = [every(50, () => this.step()), every(1000, () => { this.tell(); if (n++ % 5 === 4 && link.mine) link.order('watch', { asked: Date.now(), only: 'clock' }); })];
    addEventListener('pagehide', this.bye = () => this.tell(true));
  }
  end() { this.tell(true); for (const stop of this.beats) stop(); this.pace.stop(); this.web.stop(); this.link.end(); removeEventListener('pagehide', this.bye); }
  // The other laptop tells all remote devices that this one is there, and whether its projector shows the show now.
  tell(over = false) {
    const { full, stuck } = this.look(), problem = this.player.problem?.text || null, said = JSON.stringify([full, stuck, problem]), now = Date.now(); if (!over && said === this.said && now - this.saidAt < 3000) return;
    if (this.link.mine && this.link.order('along', { who: { id: me.id, name: me.name }, full, stuck, problem, ...(over ? { over } : {}) })) Object.assign(this, { said, saidAt: now });
  }
  // What somebody pressed on this laptop: a key, a clicker, or the keys on a headphone. Over the internet it says what it means.
  press(order, extra = {}) {
    const s = this.link.status, now = performance.now(), idle = s?.state === 'waiting'; if (!s) return; if (order === 'halt') order = 'pause'; // idle: then Next goes out as it is, and the other laptop starts what stands ready there
    if (order === 'next' && !extra.id && !idle) { if (s.chosen && now - this.theirs < 2000) return; this.chose = now; extra = { id: s.nextId, go: !!s.chosen }; } // somebody else has just pressed Next, so this press was meant for the same thing
    if (order === 'space' && idle && s.justEnded) return; // a late press, meant for the item that just ended
    if (order === 'space') [order, extra] = s.fading ? ['hush', {}] : s.state === 'playing' ? ['pause', {}] : s.state === 'paused' ? ['resume', {}] : ['play', { id: s.nextId }];
    if (['black', 'quiet'].includes(order)) extra = { on: !s[order], ...extra }; if (order === 'keep') extra = { one: true, how: 'endless', on: !s.song, ...extra }; this.link.order(order, extra);
  }

  step() {
    const { link, player: p } = this, { box } = link, now = performance.now(), says = box && !box.moves ? box.status : null;
    if (says) { Object.assign(this, { one: says.one ?? null, barred: link.barred, heard: now - (Date.now() - box.heard), shut: 0 }); this.name = box.who?.name || ''; if (box.who?.id) this.leader = box.who.id; } else if (box) this.shut ||= now;
    if (this.shut && now - this.shut > (box?.lost ? GONE : SHUT)) { if (!this.look().out) return this.takes(box?.lost ? this.name || 'The other laptop' : ''); if (!box?.lost && p.on && !p.leaving?.stopping) p.fadeOut(1); } // nobody sees this window, so when somebody closes the other one, nothing goes on here
    if (now - this.heard > SILENT && this.look().full) return this.takes(this.name || 'The other laptop');
    if (!p.show || !says || now - this.heard > QUIET) return p.wait(false); const s = says; if (s !== this.was) this.hears(s); if (this.slept && this.look().full && !this.barred) return this.takes('', 1); this.slept = false; // its show stood still, and guests saw it go on here
    const id = s.state === 'waiting' ? null : s.currentId, here = p.on?.part.id ?? null;
    this.next(s); if (id && id !== here) return this.begin(s, id, now);
    if (!id && p.on) { if (s.fading?.id === here || p.state === 'paused') p.fadeOut(s.fading?.left || 1); else this.right('ends', true, 1500, () => p.fadeOut(1)); } else this.right('ends', false);
    if (s.state !== 'playing' || runsNow(s)) this.stood = 0; else this.stood ||= now; // it is on there and doesn't move: it loads
    if (id) { if (s.state === 'paused' && p.state === 'playing') { p.on.startedAt -= 500; p.pause(); } else if (s.state === 'playing' && p.state === 'paused') p.resume(); else this.time(s, now); }
    else { this.right('hush', !!p.leaving?.stopping && !s.fading && (p.leaving.ramp?.start + p.leaving.ramp?.ms - now > 600), 300, () => p.hush()); this.right('off', !!p.starting && !s.starting && p.starting.id !== s.still?.id, 300, () => p.callOff()); }
    this.looks(s); this.sounds(s); this.bed(s);
  }
  // This laptop leads from here on. The show stays the same one for all remote devices, so they go along. Not when this laptop may only look: then it is a show of its own, and somebody has to choose it.
  takes(gone = '', more = 0) { const { one } = this; this.player.wait(false); this.leads(one && !this.barred ? { ...one, n: one.n + more, split: one.n } : null, gone, !more && one?.of || null); }
  // Does what puts it right, when it has been different for so many milliseconds without a break. Then it waits a moment for what comes of it.
  right(what, wrong, ms, act, rest = 1000) {
    const now = performance.now(), { since, did } = this; let x = since.get(what); if (!wrong) return void since.delete(what); if (!x || now - x.seen > 400) since.set(what, x = { from: now }); x.seen = now;
    if (now - x.from < ms || now - (did.get(what) ?? -1e9) < rest) return; did.set(what, now); act();
  }
  // A new word from the other laptop. What the player only remembers is simply the same. leapt: somebody moved it to another second there. slept: nobody did, but that laptop was asleep for some seconds, so it is still where it was.
  hears(s) {
    const { link, player: p, was } = this, at = link.statusAt, then = was && was.currentId === s.currentId && was.state !== 'waiting' ? was.position + (runsNow(was) ? (at - this.wasAt) / 1000 : 0) : null; this.leapt = then !== null && Math.abs(s.position - then) > FAR; this.slept = this.leapt && s.position < then && s.position > was.position - 0.5 && at - this.wasAt > GONE && runsNow(was) && (s.one?.n ?? 0) <= (was.one?.n ?? 0); if (s.chosen && was && (!was.chosen || was.nextId !== s.nextId) && performance.now() - this.chose > 3000) this.theirs = performance.now(); this.was = s; this.wasAt = at;
    for (const f of s.lent || []) if (!p.lent.has(f.id)) p.lend(f);
    Object.assign(p, { blank: false, lastId: s.lastId, lasts: { ...s.lasts }, doneIds: [...s.doneIds], times: s.times, undo: s.undo, loud: s.loud });
  }
  // What comes next, and where it begins.
  next(s) {
    const p = this.player, from = p.from?.id === p.nextId ? p.from : null, to = s.state === 'waiting' ? s.from : null; if (p.starting || p.nextId === s.nextId && p.plan === s.plan && !!p.chosen === !!s.chosen && from?.at === to?.at && from?.id === to?.id) return;
    Object.assign(p, { nextId: s.nextId, plan: s.plan, chosen: s.chosen, from: to && { ...to } }); p.prepare(); p.changed();
  }
  begin(s, id, now) {
    const p = this.player, at = this.link.position, { leaving } = p; this.right('stray', !!p.on && !p.starting, 3000, () => p.fadeOut(1)); // the next one can't play here. What guests hear is another item, so this one goes
    if (!p.on && leaving?.stopping && leaving.part?.id === id) return p.keepPlaying(); if (p.starting?.id === id && p.starting.ask === p.asked) return; // it is still loading
    if (!p.on && p.overId === id && !s.rounds && s.length - at < STARTS) return; // it has just ended here, and ends there in a moment
    if (!p.part(id) || this.tried === id && now - this.triedAt < 1500) return; this.tried = id; this.triedAt = now;
    const covered = !!s.black && !p.on; if (covered && !p.black) this.display(s); p.play(id, s.state !== 'playing' ? at : at < STARTS ? 0 : at + LOADS, false, p.on ? null : { still: s.state === 'paused', covered }); // this laptop has just come, so nobody sees or hears a glimpse of what is covered or paused there
  }
  // The same second. off: so many seconds this laptop is behind.
  time(s, now) {
    const { link, player: p } = this, slot = p.on, m = slot.media, at = link.position, round = s.song ? this.long(slot) : s.rounds ? p.length() : 0; let off = at - p.position(); if (round && Math.abs(off) > round / 2) off -= Math.sign(off) * round; // one of them has begun again already, and the other one does in a moment
    if (this.leapt && !slot.jump && !slot.held) { this.leapt = false; if (Math.abs(off) > FAR && !(slot.loop && s.endless)) return void p.moveTo(at); } // an endless song goes back by itself, and here too
    if (p.state === 'paused') return this.right('place', Math.abs(off) > NEAR && !slot.jump, 300, () => p.moveTo(at)); this.right('place', false);
    const [much, little] = slot.tube ? WEB_AHEAD : AHEAD; if (p.halts === slot) { if (-off > little) return; p.wait(false); this.pace.again(); this.web.again(); } else if (slot.tracks.length && this.stood && now - this.stood > LOADING && -off > much && -off < 30) { this.pace.fresh(); this.web.fresh(); return p.wait(true); } // it loads there. Farther away than that somebody moved it
    if (this.stood) this.pace.did = this.web.did = null; // what comes out now teaches nothing
    const runs = runsNow(s) && !slot.held && !slot.jump && !slot.changing && slot.comes === null;
    if (!slot.tracks.length) { if (runs && Math.abs(off) > NEAR) slot.silentTime = at; return; } // only photos
    if (slot.loop && s.turns) slot.loop.turns = s.turns; if (slot.loop) return this.right('loop', runs && Math.abs(off) > NEAR, 700, () => p.moveTo(at + CUT * 1.5, false, CUT)); this.right('loop', false);
    const pace = slot.tube ? this.web : this.pace, other = slot.tube ? this.pace : this.web; if (this.media !== m || this.song !== s.trackId) { pace.stop(); other.stop(); this.media = m; this.song = s.trackId; pace.fresh(); }
    if (!runs || m.paused || m.seeking || m.ended || (slot.tube ? m.state !== 1 : m.readyState < 3)) return pace.again(); if (slot.tube && !m.settled(SETTLES)) return pace.again(0); pace.see(off);
  }
  long(slot) { const t = slot.tracks[slot.track]; return t ? t.to - t.from : 0; }
  // What guests see: a photo that somebody chose, and the Display.
  looks(s) {
    const p = this.player, face = s.black && p.canShow(s.face) ? s.face : null;
    this.right('still', (s.still?.id ?? null) !== (p.still?.id ?? null) && !p.starting, 300, () => s.still ? p.play(s.still.id) : p.dropStill());
    this.right('black', !!s.black !== p.black || !!face && face !== p.face, 250, () => this.display(s));
  }
  display(s) { const p = this.player; p.setBlack(!!s.black, s.face, false, !!s.returned); if (s.returned) p.returnAt ??= performance.now(); }
  sounds(s) {
    const p = this.player, slot = p.on, mine = p.status(), same = !!slot && mine.trackId === s.trackId, apart = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) > 0.004;
    this.right('master', apart(s.master, p.master) || (s.muted === null) !== (p.muted === null), 0, () => { p.setMaster(s.master, s.muted !== null || p.muted !== null); p.muted = s.muted; }, 0);
    this.right('quiet', !!s.quiet !== !!p.quiet && (!!slot || p.bed.on), 150, () => p.setQuiet(s.quiet)); this.right('speech', apart(s.speech, mine.speech), 250, () => p.setSpeech(s.speech), 0); this.right('bedSpeech', apart(s.bedSpeech, mine.bedSpeech), 250, () => p.setSpeech(s.bedSpeech, true), 0);
    this.right('rounds', same && !!s.rounds !== p.rounds, 250, () => p.setKeep(!!s.rounds, false)); this.right('song', same && (s.song ?? null) !== (p.song ?? null), 250, () => p.setKeep(!!s.song, true, s.song || 'repeat')); this.right('key', same && s.key !== mine.key, 250, () => p.setKey(s.trackId, s.key));
  }
  bed(s) {
    const p = this.player, { bed } = p, on = !!s.bed, same = !!s.bg && bed.bg?.id === s.bg.id, song = same && !!s.bg.song;
    this.right('background', !!s.background !== p.background, 250, () => p.setBackground(!!s.background)); this.right('which', !!s.bg && !same, 250, () => p.setBed(s.bg.id)); if (p.silence && s.background && !s.silent) p.bedAnyway = p.on?.part.id || p.overId;
    this.right('bedVolume', Math.abs(s.bedVolume - bed.volume) > 0.004, 100, () => p.setBedVolume(s.bedVolume), 0); this.right('bedMuted', !!s.bedMuted !== !!bed.mute, 100, () => p.muteBed(!!s.bedMuted, p.muteTime));
    this.right('plays', on !== !!bed.on, bed.problem ? 8000 : 700, () => { p.bedAt = 0; if (on) bed.start(p.bedTime); else bed.stop(p.bedTime); });
    this.right('bedSong', song && bed.up !== s.bg.song, 1500, () => bed.go(s.bg.song)); this.right('bedPlace', song && on && bed.on && bed.up === s.bg.song && !bed.hop && Math.abs(this.link.bedAt - bed.at) > 0.5, 1500, () => bed.moveTo(this.link.bedAt + p.seekTime + 0.05));
  }
}

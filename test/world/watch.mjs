// Writes down what guests would see and hear of one projector window: each jump of the sound or picture, each item, each pause, each gap.
import { at, now, sounds } from './world.mjs';
export function watch(win, log, { far = 0.12, quiet = false } = {}) {
  let was = null; const say = text => { if (!quiet) console.log(`      ${(now() / 1000).toFixed(2).padStart(7)} ${win.name.padEnd(18)} ${text}`); log?.push({ t: now(), win: win.name, text }); };
  const step = () => {
    if (win.closed) return say('window closed'); const w = win.peek(); if (!w) return void at(20, step);
    const { player: p, along, one } = w, slot = p.on, m = slot?.tracks.length ? slot.media : null, s = { state: p.state, item: slot?.part.id ?? null, track: slot?.tracks[slot.track]?.id ?? null, at: m ? m.currentTime : null, moves: !!m && !m.paused && !m.seeking && p.state === 'playing', rate: m?.playbackRate ?? 1, loud: m ? m.volume : 0, role: along ? `along ${along.leader}` : one ? `leads ${one.of.slice(0, 6)} n${one.n} took${one.took}` : '-', real: now(), awake: win.machine.awake, still: p.still?.id ?? null, black: p.black, bed: p.bed.on ? p.bed.song : null, master: p.master, quiet: p.quiet };
    if (was) {
      const role = x => x.role.replace(/ n-?\d+/, ''); if (role(was) !== role(s)) say(`ROLE ${was.role} -> ${s.role}`);
      if (was.item !== s.item) say(`item ${was.item} (at ${was.at?.toFixed(1)}) -> ${s.item} (at ${s.at?.toFixed(1)})`); else if (was.state !== s.state) say(`state ${was.state} -> ${s.state} at ${s.at?.toFixed(1)}`);
      if (was.still !== s.still) say(`photo ${was.still} -> ${s.still}`); if (was.black !== s.black) say(`display ${s.black}`); if (was.bed !== s.bed) say(`background ${was.bed} -> ${s.bed}`); if (Math.abs(was.master - s.master) > 0.01) say(`volume ${was.master} -> ${s.master}`); if (was.quiet !== s.quiet) say(`speech ${s.quiet}`);
      if (was.item === s.item && was.track === s.track && s.at !== null && was.at !== null) { const d = s.at - was.at - (was.moves ? (s.awake - was.awake) / 1000 * was.rate : 0); if (Math.abs(d) > far) say(`JUMP ${d > 0 ? '+' : ''}${d.toFixed(2)} s (from ${was.at.toFixed(1)} to ${s.at.toFixed(1)})`); }
    }
    was = s; at(20, step);
  }; step();
}
// How far B is from A now, in seconds.
export const apart = (a, b) => { const x = a.peek().player, y = b.peek().player; return x.on && y.on && x.on.part.id === y.on.part.id ? +(y.position() - x.position()).toFixed(3) : `${x.on?.part.id || x.state} / ${y.on?.part.id || y.state}`; };

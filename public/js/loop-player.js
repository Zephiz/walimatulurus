// Plays one song without an end. Every jump is planned ahead on the sound card's own clock, so a busy laptop can't make a gap.
// It has the same buttons as an audio element (play, pause, currentTime, volume), so the player treats both the same.
import { shapeText } from './logic.js';
import { through } from './out.js';
let ctx = null;
export const sound = () => ctx ||= through(new AudioContext({ latencyHint: 'playback' }));
export const wakeSound = () => ctx?.resume().catch(() => {});
export const decodeSong = bytes => sound().decodeAudioData(bytes);

// Looks for the loops of a song, in the file itself. It takes a few seconds.
export async function analyse(bytes) {
  const rate = 11025, whole = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes), mono = new Float32Array(whole.length);
  for (let c = 0; c < whole.numberOfChannels; c++) { const d = whole.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / whole.numberOfChannels; }
  const worker = new Worker('/js/loop-worker.js', { type: 'module' });
  try {
    return await new Promise((ok, no) => { worker.onmessage = ({ data }) => data.error ? no(new Error(data.error)) : ok(data.loops); worker.onerror = e => no(new Error(e.message || 'It can’t be read')); worker.postMessage({ sound: mono, rate }, [mono.buffer]); });
  } finally { worker.terminate(); }
}

// How loud the song is from its beginning to its end, in 120 steps.
export async function shapeOf(bytes) {
  const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes), data = sound.getChannelData(0), n = 120, step = data.length / n, out = [];
  for (let i = 0; i < n; i++) { let sum = 0, k = Math.floor(i * step), count = 0; for (const end = Math.floor((i + 1) * step); k < end; k += 3) { sum += data[k] * data[k]; count++; } out.push(Math.sqrt(sum / (count || 1))); }
  const most = Math.max(...out) || 1; return shapeText(out.map(v => v / most));
}

const curve = (up, level) => Float32Array.from({ length: 33 }, (_, i) => { const u = up ? i / 32 : 1 - i / 32; return level ? u : Math.sin(u * Math.PI / 2); });
// Sound is made in blocks. A start that falls inside a block that is already made comes late, and then the first jump would not fit. So start a few blocks ahead.
const lead = () => 0.08 + 3 * (ctx.baseLatency || 0.03);

export class LoopMedia {
  constructor(buffer, jumps, { from = 0, to = buffer.duration } = {}) {
    this.buffer = buffer; this.from = from; this.to = Math.min(to || buffer.duration, buffer.duration); this.ctx = sound(); this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination);
    this.at = from; this.loud = 1; this.pieces = []; this.stopped = true; this.used = new Map(); this.on = true; this.count = 0; this.far = 0; this.setJumps(jumps);
  }
  // Only the jumps inside the chosen start and end. Without any, the end blends softly into the start.
  setJumps(jumps) {
    const old = JSON.stringify(this.jumps), fits = (jumps || []).filter(([a, b, fade]) => b >= this.from && a + fade <= this.to && a - b >= 5), good = fits.filter(j => j[3] > 0), soft = Math.min(4, (this.to - this.from) / 6);
    this.jumps = good.length ? good : fits.length ? fits.slice(0, 1) : [[this.to - soft, this.from, soft, 0]]; if (old && old !== JSON.stringify(this.jumps)) this.replan();
  }
  get paused() { return this.stopped || this.ctx.state !== 'running'; }
  get ended() { return false; }
  get duration() { return this.buffer.duration; }
  get endless() { return this.on; }
  set endless(on) { if (this.on === on) return; this.on = on; this.replan(); }
  get volume() { return this.loud; }
  set volume(v) { this.loud = v; this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.012); }
  get currentTime() {
    if (this.stopped) return this.at; const now = this.ctx.currentTime; this.plan();
    const p = this.pieces.findLast(x => x.when <= now) || this.pieces[0]; return p.offset + Math.max(0, now - p.when);
  }
  // How many seconds it went back in all, since somebody last chose the place. So the photos of a slideshow go on, although the song goes back.
  get back() { if (this.stopped) return this.far; const now = this.ctx.currentTime; return (this.pieces.findLast(x => x.when <= now) || this.pieces[0])?.far ?? this.far; }
  set currentTime(at) { this.put(at, this.back); }
  put(at, far = 0) { this.far = far; this.at = Math.max(0, Math.min(at, this.buffer.duration - 0.05)); if (!this.stopped) { this.quiet(); this.begin(); } }
  async play() {
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(ok => setTimeout(ok, 1200))]);
    if (this.ctx.state !== 'running') throw new DOMException('Sound is not allowed yet', 'NotAllowedError');
    if (this.stopped && this.buffer) { this.stopped = false; this.begin(); }
  }
  pause() { if (this.stopped) return; this.at = this.currentTime; this.far = this.back; this.stopped = true; this.quiet(); }
  close() { this.pause(); this.out.disconnect(); this.buffer = null; }

  // The places where it goes back the next times. On a laptop that plays along with another one they are the ones of that laptop, so both go back at the same second.
  get turns() { const now = this.ctx.currentTime; return this.stopped ? [] : this.pieces.filter(p => p.jump && p.leave > now).map(p => p.jump.slice(0, 2)); }
  set turns(list) { const mine = this.turns.map(String), theirs = list.map(String); if (!this.on || this.stopped || !mine.length || theirs.every((t, i) => !mine[i] || t === mine[i])) return; this.theirs = theirs; this.replan(); this.theirs = null; }

  // Where it goes back this time. Never soon after a jump, if that can be, and each place in its turn, the latest one first. So the whole song is heard, and then it goes on differently each time.
  // With many places it would take hours until the early ones have their turn. So after the first time it is any of those that were used least.
  choose(offset, fade) {
    const next = this.theirs?.length && this.jumps.find(j => String(j.slice(0, 2)) === this.theirs[0] && j[0] > offset + fade + 0.1); if (next) { this.theirs.shift(); this.used.set(String(next), (this.used.get(String(next)) || 0) + 1); return next; }
    const ahead = this.jumps.filter(j => j[0] > offset + fade + 0.1), later = ahead.filter(j => j[0] > offset + 8), often = j => this.used.get(String(j)) || 0, turn = (later.length ? later : ahead).sort((a, b) => often(a) - often(b) || b[0] - a[0]), many = this.jumps.length > 12 && [...this.used.values()].some(Boolean) && turn.length, jump = turn[many ? Math.floor(Math.random() * turn.filter(j => often(j) === often(turn[0])).length) : 0];
    if (jump) this.used.set(String(jump), often(jump) + 1); return jump;
  }

  begin(fade = 0.02) { this.pieces = []; this.add(this.at, this.ctx.currentTime + lead(), fade, true); this.plan(); }
  // Takes over from an audio element that plays the same song, at the same place. Answers how many seconds later it is heard. led: that element goes through the sound card's own path too, so both are equally late.
  async over(media, fade, led) {
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(ok => setTimeout(ok, 1200))]); if (this.ctx.state !== 'running') throw new DOMException('Sound is not allowed yet', 'NotAllowedError');
    const later = lead() + (led ? 0 : this.ctx.outputLatency || 0); this.at = Math.min(media.currentTime + later, this.buffer.duration - 0.05); this.stopped = false; this.begin(fade); return later;
  }
  // Where it goes on is decided again. What is heard now plays on without a gap, and only what was planned after it goes.
  replan() {
    if (this.stopped || !this.pieces.length) return; const now = this.ctx.currentTime, forget = j => { const k = String(j); if (this.used.get(k)) this.used.set(k, this.used.get(k) - 1); };
    const n = Math.max(0, this.pieces.findLastIndex(p => p.when <= now + 0.15)), last = this.pieces[n];
    for (const { src, gain, jump } of this.pieces.splice(n + 1)) { forget(jump); src.onended = () => { src.disconnect(); gain.disconnect(); }; gain.disconnect(); src.stop(); }
    if (last.jump) { forget(last.jump); last.gain.gain.cancelScheduledValues(last.leave - 0.001); last.jump = null; last.leave = Infinity; last.src.stop(now + this.buffer.duration + 1); }
    if (this.on) { this.aim(last, Math.max(last.offset + last.fade, last.offset + now - last.when) + 0.3, 0); this.plan(); }
  }
  // The next two jumps are always planned, so nothing depends on how quickly this window reacts.
  plan() { const now = this.ctx.currentTime; while (this.pieces.length > 1 && this.pieces[1].when <= now - 1) this.pieces.shift(); for (let last = this.pieces.at(-1); last?.jump && this.pieces.length < 3; last = this.pieces.at(-1)) this.add(last.jump[1], last.leave, last.jump[2], last.jump[3] > 0.6, last.far + last.jump[0] - last.jump[1]); }
  add(offset, when, fade, level, far = this.far) {
    when = Math.max(when, this.ctx.currentTime + 0.01); const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(); src.buffer = this.buffer; src.connect(gain).connect(this.out);
    gain.gain.setValueCurveAtTime(curve(true, level), when, fade);
    const piece = { src, gain, offset, when, fade, far, jump: null, leave: Infinity };
    src.start(when, offset); if (this.on) this.aim(piece, offset, fade);
    src.onended = () => { src.disconnect(); gain.disconnect(); if (!this.stopped && this.pieces.includes(piece)) this.plan(); };
    this.pieces.push(piece);
  }
  // Where this piece goes back. from: not before this second of the song.
  aim(piece, from, fade) {
    const jump = this.choose(from, fade) || [Math.max(from + fade + 0.2, Math.min(this.to, this.buffer.duration) - 0.6), this.from, 0.5, 0];
    piece.jump = jump; piece.leave = piece.when + jump[0] - piece.offset; piece.gain.gain.setValueCurveAtTime(curve(false, jump[3] > 0.6), piece.leave, jump[2]); piece.src.stop(piece.leave + jump[2] + 0.02); this.count++;
  }
  // Takes the sound away in a moment too short to click. The jumps that were only planned don't count.
  quiet() { const now = this.ctx.currentTime; for (const { src, gain, jump, leave } of this.pieces) { const k = String(jump); if (leave > now && this.used.get(k)) this.used.set(k, this.used.get(k) - 1); src.onended = () => { src.disconnect(); gain.disconnect(); }; try { gain.gain.cancelAndHoldAtTime(now); gain.gain.linearRampToValueAtTime(0, now + 0.02); src.stop(now + 0.03); } catch { try { src.stop(); } catch { /* it wasn't playing */ } } } this.pieces = []; }
}

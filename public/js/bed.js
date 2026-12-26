// The background music: soft songs that go round until the next part is played. It has its own sound, so it is never in the way of the parts.
export class Bed {
  // source: the address of a file. say: something changed.
  constructor({ source, say, allow = 'Click once on the projector window to allow sound', fixed = false }) {
    this.allow = allow; this.fixed = fixed; this.source = source; this.say = say; this.audio = new Audio(); this.audio.preload = 'auto';
    this.on = false; this.songs = []; this.files = {}; this.volume = 0.6; this.level = 0; this.ramp = null; this.duck = 1; this.id = null; this.url = null; this.turn = 0; this.bad = new Map(); this.problem = null;
    this.audio.addEventListener('ended', () => this.on && this.next()); this.audio.addEventListener('error', () => this.audio.getAttribute('src') && this.failed());
  }
  // The songs can change while one plays. That one is played to its end.
  set({ songs, volume }, files, missing) { this.songs = songs.filter(id => files[id] && !missing.has(id)); this.files = files; this.volume = volume; if (!this.songs.length) this.problem = null; if (this.id && !songs.includes(this.id) && !this.on) this.empty(); }
  get name() { return this.on && this.id && this.files[this.id]?.name || null; }
  empty() { this.turn++; this.audio.pause(); if (this.audio.getAttribute('src')) { this.audio.removeAttribute('src'); this.audio.load(); } if (this.url) URL.revokeObjectURL(this.url); this.url = null; this.id = null; }
  fade(to, seconds, done) { if (this.fixed) this.audio.muted = !to; this.ramp = { from: this.level, to, start: performance.now(), ms: Math.max(1, seconds * 1000), done }; }
  // It goes on where it was the last time, so guests don't hear the same beginning after each part.
  async start(seconds = 3) {
    if (this.on || !this.songs.length) return; this.on = true; this.problem = null; const turn = ++this.turn; this.say();
    if (this.id && this.audio.getAttribute('src') && !this.audio.ended && !this.audio.error) { if (await this.play(turn)) this.fade(1, seconds); return; }
    this.level = 0; if (await this.load(this.pick(this.id), turn)) this.fade(1, seconds);
  }
  stop(seconds = 1.5) {
    if (!this.on) return; this.on = false; const turn = ++this.turn;
    this.fade(0, seconds, () => { if (turn === this.turn) this.audio.pause(); }); this.say();
  }
  // The song after this one that can play. One that failed is passed over for a minute.
  pick(after) { const n = this.songs.length, at = this.songs.indexOf(after); for (let i = 1; i <= n; i++) { const id = this.songs[(at + i + n) % n]; if (!(performance.now() - this.bad.get(id) < 60000)) return id; } return null; }
  async load(id, turn) {
    if (!id) { this.on = false; this.empty(); this.problem = this.songs.length ? 'The background music can’t play' : null; this.say(); return false; }
    const url = await this.source(this.files[id]).catch(() => null); if (turn !== this.turn) { if (url) URL.revokeObjectURL(url); return false; }
    if (this.url) URL.revokeObjectURL(this.url); this.url = url; this.id = id;
    if (!url) { this.failed(); return false; }
    this.audio.src = url; return this.play(turn);
  }
  async play(turn) {
    try { await this.audio.play(); if (turn !== this.turn) { if (!this.on) this.audio.pause(); return false; } this.say(); return true; } // it was stopped while it began
    catch (error) { if (turn !== this.turn || error?.name === 'AbortError') return false; if (error?.name === 'NotAllowedError') { this.on = false; this.problem = this.allow; this.say(); return false; } this.failed(); return false; }
  }
  next() { const id = this.pick(this.id); if (id === this.id) { this.audio.currentTime = 0; this.play(this.turn); return; } this.load(id, ++this.turn); }
  failed() { if (!this.on || this.failing) return; this.failing = true; this.bad.set(this.id, performance.now()); setTimeout(() => { this.failing = false; if (this.on) { const turn = ++this.turn; this.load(this.pick(this.id), turn).then(ok => ok && this.level < 1 && this.fade(1, 2)); } }, 500); }
  // loud: 1, or something else while somebody speaks.
  tick(now, step, master, loud) {
    const r = this.ramp, wanted = this.on ? loud : this.duck; if (r) { const t = Math.min(1, (now - r.start) / r.ms); this.level = r.from + (r.to - r.from) * t; if (t === 1) { this.ramp = null; r.done?.(); } }
    if (this.duck !== wanted) this.duck = wanted > this.duck ? Math.min(wanted, this.duck + step * 1.3) : Math.max(wanted, this.duck - step * 1.3);
    const v = Math.min(1, Math.max(0, this.volume * master * this.level * this.duck)); if (this.audio.volume !== v) this.audio.volume = v;
  }
}

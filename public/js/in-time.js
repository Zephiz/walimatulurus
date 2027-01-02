// What keeps a picture on one device in time with the sound of another one: the other clock, and the way to put a difference right.

// The clock of the laptop on the projector, as seen from here. Two devices never show exactly the same time, and a message needs a while, sometimes more and sometimes less.
// Every answer proves two limits: the laptop looked at its clock after this device had asked, and before the answer was here. What all of them leave open gets smaller and smaller. Its middle is the best guess.
const DRIFT = 5e-5; // two clocks run apart by so much at most
export class Clock {
  constructor() { this.least = -Infinity; this.most = Infinity; this.at = 0; }
  // there: what the laptop's clock said. now: when that came in here. asked: when this device asked for it, or nothing when nobody asked.
  hear(there, now, asked = null) {
    const more = Math.abs(now - this.at) * DRIFT, low = there - now, high = asked === null ? Infinity : there - asked; this.at = now;
    this.least = Math.max(this.least - more, low); this.most = Math.min(this.most + more, high);
    if (this.least > this.most) { this.least = low; this.most = high; } // somebody set one of the two clocks
  }
  get known() { return this.most - this.least < 1500; }
  get ahead() { return (this.least + this.most) / 2; } // so many milliseconds the laptop's clock is ahead of this one
}

// Puts a difference right in one go: for a while the picture runs faster or slower, or it jumps when it is too far away. Then it looks again.
// How long a jump takes, and what a change of the speed costs, is different on every device. So each player learns both from what came out.
const FINE = 0.03, LOOSE = 0.045, LOOK = 350, CALM = 250, middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
export class Pace {
  // jump(more): go to the place where the sound is, and so many seconds further. speed(rate): run at this speed. far: from so many seconds on it jumps.
  constructor({ jump, speed, far }) { Object.assign(this, { jump, speed, far }); this.takes = 0.1; this.costs = 0; this.fresh(); }
  // A new video, or the sound went somewhere else. What was learned stays.
  fresh() { this.stop(); this.tries = 0; this.did = null; this.again(0); }
  // What was seen until now doesn't count any more.
  again(rest = CALM) { this.seen = []; this.from = performance.now() + rest; }
  stop() { if (this.runs) { clearTimeout(this.runs); this.runs = 0; this.speed(1); } }
  // off: so many seconds the picture is behind the sound now. Less than nothing: it is before it. wide: what doesn't count as a difference, where nobody knows it exactly.
  see(off, wide = 0) {
    const now = performance.now(); if (this.runs || now < this.from) return; this.seen.push(off); if (this.seen.length > 15) this.seen.shift();
    if (Math.abs(off) > this.far && this.seen.every(x => Math.abs(x) > this.far) && this.seen.length > 1 && !this.did) return this.leap(off); // much too far away: there is nothing to look at for long
    if (this.seen.length < 5 || now - this.from < LOOK) return; const by = middle(this.seen), { did } = this; this.did = null;
    if (did === 'jump') this.takes = Math.min(3, Math.max(0, this.takes + by * 0.8)); if (did === 'speed') this.costs = Math.min(0.5, Math.max(-0.1, this.costs + by * 0.8));
    const fine = Math.max(wide, this.tries > 4 ? 0.1 : did ? FINE : LOOSE); if (Math.abs(by) <= fine) { if (!did) this.tries = 0; return; } // after some tries that didn't help it is left alone, as long as it is near
    this.tries++; if (Math.abs(by) > this.far) return this.leap(by); const side = Math.sign(by), step = Math.abs(by) > 0.2 ? 0.5 : 0.25, time = Math.max(0.1, (Math.abs(by) + side * this.costs) / step);
    this.did = 'speed'; this.speed(1 + side * step); this.runs = setTimeout(() => { this.runs = 0; this.speed(1); this.again(); }, time * 1000);
  }
  leap() { this.did = 'jump'; this.jump(this.takes); this.again(); }
}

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
// How long a jump takes, what a change of the speed costs, and how exact it comes out: all of it is different on every device. So each player learns it from what came out.
const FINE = 0.03, LOOSE = 0.045, MOST = 0.12, LOOK = 350, CALM = 300, HOLDS = 3000, LONG = 2000; // seconds, and then milliseconds. MOST: so much is left alone on a device where nothing comes out exactly. HOLDS: so long it waits before it jumps again. LONG: a jump that took longer waited for the internet, and teaches nothing
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
export class Pace {
  // jump(more): go to the place where the sound is, and so many seconds further. speed(rate): run at this speed. far: from so many seconds on it jumps. top: so much faster it may run at most. steps: how much faster or slower, for so many seconds of difference.
  constructor({ jump, speed, far, top = 0.5, steps = much => much > 0.6 ? 1 : much > 0.2 ? 0.5 : 0.25 }) { Object.assign(this, { jump, speed, far, top, steps }); this.takes = 0.1; this.costs = this.rough = 0; this.gap = HOLDS; this.fresh(); }
  // A new video, or the sound went somewhere else. What was learned stays.
  fresh() { this.stop(); this.tries = 0; this.did = null; this.leapt = -1e9; this.again(0); }
  // What was seen until now doesn't count any more.
  again(rest = CALM) { this.seen = []; this.from = Math.max(performance.now() + rest, this.deaf || 0); }
  stop() { if (this.runs) { clearTimeout(this.runs); this.runs = 0; this.speed(1); } }
  // off: so many seconds the picture is behind the sound now. Less than nothing: it is before it. wide: what doesn't count as a difference, where nobody knows it exactly.
  see(off, wide = 0) {
    const now = performance.now(); if (this.runs || now < this.from) return; this.seen.push(off); if (this.seen.length > 15) this.seen.shift(); const far = x => Math.abs(x) > this.far;
    if (far(off) && this.seen.every(far) && this.seen.length > 1 && !this.did) return this.leap(now); // much too far away: there is nothing to look at for long
    if (this.seen.length < 5 || now - this.from < LOOK) return; const by = middle(this.seen), { did } = this; this.did = null;
    if (did === 'jump' && this.from - this.leapt < LONG) this.takes = Math.min(1.5, Math.max(0, this.takes + by * 0.8)); // left: what it knew that it wouldn't put right
    if (did === 'speed') { const miss = by - this.left; this.costs = Math.min(0.8, Math.max(-0.1, this.costs + miss * 0.6)); this.rough = this.rough * 0.7 + Math.min(0.4, Math.abs(miss)) * 0.3; }
    const fine = Math.max(wide, did ? Math.max(FINE, Math.min(MOST, this.rough)) : Math.max(LOOSE, Math.min(MOST, this.rough * 1.5)), this.tries > 4 ? 0.1 : 0); if (Math.abs(by) <= fine) { if (!did) { this.tries = 0; this.gap = HOLDS; } return; } // after some tries that didn't help it is left alone, as long as it is near
    this.tries++; if (far(by)) return this.leap(now);
    // A change of the speed costs something too, in both directions. So a picture that is a little before the sound may have to run faster, to end at the right place.
    const need = by + this.costs, side = Math.sign(need) || 1, much = Math.abs(need), step = Math.min(side > 0 ? this.top : 0.75, this.steps(much)), time = Math.max(0.1, much / step);
    this.did = 'speed'; this.left = need - side * step * time; this.speed(1 + side * step); this.runs = setTimeout(() => { this.runs = 0; this.speed(1); this.again(); }, time * 1000);
  }
  // One that didn't hold is tried again later and later: then it waits for the internet.
  leap(now = performance.now()) { if (now - this.leapt < this.gap) return this.again(0); if (this.leapt > 0) this.gap = Math.min(20000, this.gap * 2); this.did = 'jump'; this.leapt = now; this.jump(this.takes); this.again(); }
}

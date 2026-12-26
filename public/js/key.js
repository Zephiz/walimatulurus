// Plays a song in a higher or lower key. The speed stays the same. A song in its own key never comes through here.
import { sound } from './loop-player.js';
import { ready } from './out.js';

const wait = ms => new Promise(ok => setTimeout(ok, ms));
let making = null;
async function maker() {
  const { default: make } = await import('./lib/stretch.js'); make.moduleUrl = new URL('./lib/stretch.js', import.meta.url).href; return make;
}
const wired = new WeakMap(); // an audio or video element goes through the sound card's own path for good, once it has been led there

export class Tuner {
  constructor() { this.ctx = sound(); this.in = this.ctx.createGain(); this.own = this.ctx.createGain(); this.out = this.ctx.createGain(); this.out.gain.value = 0; this.in.connect(this.own).connect(this.ctx.destination); this.out.connect(this.ctx.destination); this.steps = 0; this.node = null; }
  // Loads the part that changes the key. It works only while the browser allows sound.
  async ready() {
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), wait(1200)]);
    if (this.ctx.state !== 'running') throw new DOMException('Sound is not allowed yet', 'NotAllowedError');
    this.loading ||= (async () => { const make = await (making ||= maker()); this.node = await make(this.ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); this.node.connect(this.out); })().catch(error => { this.loading = making = null; throw error; });
    await Promise.race([this.loading, wait(4000).then(() => { throw new Error('The key can’t be changed'); })]);
  }
  // Leads an element, or an endless song, through this tuner.
  lead(media) {
    if (media.out) { if (media.through !== this) { media.out.disconnect(); media.out.connect(this.in); media.through = this; } return; }
    if (!wired.has(media)) wired.set(media, this.ctx.createMediaElementSource(media)); const from = wired.get(media); from.disconnect(); from.connect(this.in);
  }
  // 0 is the song's own key. One step is a half tone.
  set(steps) {
    if (steps === this.steps) return; clearTimeout(this.timer); const now = this.ctx.currentTime, was = this.steps; this.steps = steps;
    if (steps && this.node) { if (!was) this.in.connect(this.node); this.node.schedule({ active: true, semitones: steps, tonalityHz: 8000 }); }
    this.own.gain.setTargetAtTime(steps ? 0 : 1, now, 0.03); this.out.gain.setTargetAtTime(steps ? 1 : 0, now, 0.03);
    if (!steps && this.node) { const { node } = this; this.timer = setTimeout(() => { if (this.steps) return; this.in.disconnect(node); node.schedule({ active: false }); }, 400); }
  }
}
// True when this element already goes through the sound card's own path, so it needs a tuner that is on.
export const isLed = media => wired.has(media) || !!media.through;
// Somebody listens to a song by themselves. False when it may not be heard, because it would come out of the guests' speakers. mine: keeps the tuner for the next song.
export async function inKey(mine, media, steps) {
  if (!steps && !isLed(media)) return true; if (!await ready(sound())) return false;
  try { mine.tuner ||= new Tuner(); await mine.tuner.ready(); if (!await ready(sound())) return false; mine.tuner.lead(media); mine.tuner.set(steps); return true; } catch (error) { console.warn(error); return !isLed(media); }
}

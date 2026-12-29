// The phone plays the show itself while no laptop does. It is the same player as on the big screen.
// What is pressed here stays on this phone: the show itself never changes by it.
import { bedOf, mainDisplay } from './logic.js';
import { sound, wakeSound } from './loop-player.js';
import { mediaKeys, ordersOf } from './orders.js';
import { Player } from './player.js';
import { addressOf, contentOf, heavy, lacking } from './store.js';

const STARTS = ['play', 'pick', 'space', 'next', 'resume', 'goBack', 'backup'], APPLE = /iPhone|iPad/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;

export class Own extends EventTarget {
  constructor(stage, state) { super(); this.stage = stage; this.state = state; this.on = false; this.used = false; this.ready = false; this.player = null; this.mine = { keys: {} }; this.kept = ''; this.fixed = APPLE; } // used: somebody played something here
  // last: where the laptop was, when this phone takes over from it.
  start(last = null) {
    if (this.on) return; this.on = true; this.stage.hidden = false; try { if (APPLE && navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* then the silent switch counts for an endless song */ } if (last) { this.mine = { keys: {} }; this.last = last; this.ready = false; this.kept = ''; }
    if (this.player) this.player.beat(true);
    else {
      this.player = new Player({ stage: this.stage, source: addressOf, bytes: contentOf, net: this.state.net, light: heavy, place: 'wedding-show-phone', fixed: APPLE, covers: false, allow: 'Press Play again to allow sound' }); this.orders = ordersOf(this.player);
      this.player.addEventListener('status', () => this.on && this.dispatchEvent(new Event('status')));
    }
    mediaKeys(this.orders); this.update();
  }
  // A fade that was going on already ends sooner too, so all is silent before the clock stops.
  stop() {
    if (!this.on) return; this.on = this.used = false; this.stage.hidden = true; mediaKeys(null); const p = this.player, { bed } = p;
    p.fadeOut(0.6); if (p.leaving?.ramp) p.fade(p.leaving, 0, 0.6, p.leaving.ramp.done); if (bed.ramp) bed.fade(0, 0.6, bed.ramp.done); setTimeout(() => this.on || p.beat(false), 1500);
  }
  // Somebody plays something here, or did a moment ago. Each touch counts.
  touch() { this.usedAt = Date.now(); }
  get busy() { const s = this.status; if (s && (s.state !== 'waiting' || s.bed || s.still || s.fading || s.starting)) this.usedAt = Date.now(); return this.used && Date.now() - this.usedAt < 60000; }
  // The show, with what was pressed on this phone.
  get show() {
    const { show } = this.state, { background = show.background, beds = {}, speech, bedSpeech, keys } = this.mine, files = { ...show.files };
    for (const [id, key] of Object.entries(keys)) if (files[id]) files[id] = { ...files[id], key };
    return this.state.lendTo({ ...show, background, files, ...(speech ? { quietTo: speech.value } : {}), ...(bedSpeech ? { bedQuiet: bedSpeech.value } : {}), backgrounds: show.backgrounds.map(b => beds[b.id] && b.volume === beds[b.id].was ? { ...b, volume: beds[b.id].value } : b) }); // when the show itself gets another volume, that one counts
  }
  // The order, or what is on this phone, may have changed.
  async update() {
    if (!this.on || !this.state.show) return; const { away } = this.state, show = this.show, gone = lacking(show, away), key = JSON.stringify([show, [...away], [...gone]]); if (key === this.kept) return; this.kept = key;
    await this.player.setShow(structuredClone(show), gone, new Set(away)); this.sameFace(); if (!this.ready) { this.ready = true; this.player.recall(this.last); this.last = null; } this.dispatchEvent(new Event('status'));
  }
  // Display or Video in the preview. Here the display comes over the video, and it goes with that item.
  face(on) { const { player } = this, part = player?.on?.part; if (!part || on === player.black) return; navigator.vibrate?.(15); this.touch(); player.setBlack(on, part.cover ? part.face : null, true); }
  // The item got another display while this one shows it.
  sameFace() { const p = this.player, part = p.on?.part; if (p.black && p.auto && part?.cover && p.face !== (p.canShow(part.face) ? part.face : mainDisplay(p.show))) p.setBlack(true, part.face, true); }
  // The key was changed in Prepare, for everyone.
  forget(id) { delete this.mine.keys[id]; }
  get status() { return this.ready ? { ...this.player.status(), ready: true } : null; }
  get position() { return this.player.position(); }
  say(order, extra = {}) {
    if (!this.ready || !Object.hasOwn(this.orders, order)) return; navigator.vibrate?.(15); this.unlock(); this.touch(); if (STARTS.includes(order)) this.used = true;
    if (order === 'bedVolume' && extra.mute === undefined) { const { id, volume } = bedOf(this.state.show, this.player.bed.bg?.id) || {}; if (id) (this.mine.beds ||= {})[id] = { value: extra.value, was: volume }; } if (['speech', 'bedSpeech'].includes(order)) this.mine[order] = { value: extra.value };
    if (order === 'background') this.mine.background = extra.on; if (order === 'key') this.mine.keys[extra.id] = extra.value;
    if (extra.lend) this.player.lend(extra.lend); Promise.resolve(this.orders[order](extra)).catch(error => console.error(error));
  }
  // An iPhone lets each player make sound only after it was touched once by a press.
  unlock() {
    if (APPLE) sound(); wakeSound(); if (this.open || !APPLE) return; // what plays endless songs has to begin in a press there too
    this.open = true; const p = this.player;
    for (const s of p.slots) if (s !== p.on && s !== p.leaving) { s.clear(); s.video.load(); s.audio.load(); } for (const b of p.beds) if (!b.on) { b.audio.load(); if (b.video.getAttribute('src')) b.video.load(); } p.prepare();
  }
}

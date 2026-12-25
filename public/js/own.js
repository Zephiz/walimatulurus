// The phone plays the show itself while no laptop does. It is the same player as on the big screen.
// What is pressed here stays on this phone: the show itself never changes by it.
import { wakeSound } from './loop-player.js';
import { mediaKeys, ordersOf } from './orders.js';
import { Player } from './player.js';
import { addressOf, contentOf, lacking } from './store.js';

const STARTS = ['play', 'space', 'next', 'enter', 'resume', 'goBack', 'backup'], APPLE = /iPhone|iPad/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;

export class Own extends EventTarget {
  constructor(stage, state) { super(); this.stage = stage; this.state = state; this.on = false; this.used = false; this.ready = false; this.player = null; this.mine = { keys: {} }; this.kept = ''; } // used: somebody played something here
  start() {
    if (this.on) return; this.on = true; this.stage.hidden = false;
    if (this.player) this.player.beat(true);
    else {
      this.player = new Player({ stage: this.stage, source: addressOf, bytes: contentOf, net: this.state.net, place: 'wedding-show-phone', allow: 'Press Play again to allow sound' }); this.orders = ordersOf(this.player);
      this.player.addEventListener('status', () => this.on && this.dispatchEvent(new Event('status')));
    }
    mediaKeys(this.orders); this.update();
  }
  stop() { if (!this.on) return; this.on = this.used = false; this.stage.hidden = true; mediaKeys(null); this.player.fadeOut(0.6); setTimeout(() => this.on || this.player.beat(false), 1500); }
  // The show, with what was pressed on this phone.
  get show() {
    const { show } = this.state, { autoplay = show.autoplay, background = show.background, keys } = this.mine, files = { ...show.files };
    for (const [id, key] of Object.entries(keys)) if (files[id]) files[id] = { ...files[id], key }; return { ...show, autoplay, background, files };
  }
  // The order, or what is on this phone, may have changed.
  async update() {
    if (!this.on || !this.state.show) return; const { away } = this.state, show = this.show, gone = lacking(show, away), key = JSON.stringify([show, [...away], [...gone]]); if (key === this.kept) return; this.kept = key;
    await this.player.setShow(structuredClone(show), gone, new Set(away)); if (!this.ready) { this.ready = true; this.player.recall(); } this.dispatchEvent(new Event('status'));
  }
  // The key was changed in Prepare, for everyone.
  forget(id) { delete this.mine.keys[id]; }
  get status() { return this.ready ? { ...this.player.status(), ready: true } : null; }
  get position() { return this.player.position(); }
  say(order, extra = {}) {
    if (!this.ready || !Object.hasOwn(this.orders, order)) return; navigator.vibrate?.(15); this.unlock(); if (STARTS.includes(order)) this.used = true;
    if (order === 'auto') this.mine.autoplay = extra.on; if (order === 'background') this.mine.background = extra.on; if (order === 'key') this.mine.keys[extra.id] = extra.value;
    Promise.resolve(this.orders[order](extra)).catch(error => console.error(error));
  }
  // An iPhone lets each player make sound only after it was touched once by a press.
  unlock() {
    wakeSound(); if (this.open || !APPLE) return; this.open = true; const p = this.player;
    for (const s of p.slots) if (s !== p.on && s !== p.leaving) { s.clear(); s.video.load(); s.audio.load(); } if (!p.bed.on) p.bed.audio.load(); p.prepare();
  }
}

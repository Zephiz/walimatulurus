// Changes that were sent and haven't come back yet. Without them a change that is taken back at once looks like no change.
export class Sent {
  constructor() { this.list = []; }
  add(diff) { const n = Math.random().toString(36).slice(2); this.list.push({ n, diff }); return n; }
  on(show) { return this.list.reduce((s, x) => applyDiff(s, x.diff), show); }
  back(n) { const i = n ? this.list.findIndex(x => x.n === n) : -1; return i >= 0 ? this.list.splice(0, i + 1).map(x => x.diff) : []; }
  clear() { this.list = []; }
}
// The line between a phone and the laptop, over the internet. The show never depends on it.
import { every } from './beat.js';
import { applyDiff } from './logic.js';
export class Room extends EventTarget {
  constructor(as) { super(); this.as = as; this.open = false; this.tries = 0; this.connect(); addEventListener('online', () => this.now()); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.now()); }
  now() { if (this.open) return this.check(); clearTimeout(this.again); this.tries = 0; this.connect(); }
  // A line can go dead without saying so. This asks, and opens a new one when no answer comes.
  check() {
    const { ws } = this; if (!ws || ws.readyState !== 1 || this.asking) return; const was = this.heard; this.asking = true; ws.send('ping');
    setTimeout(() => { this.asking = false; if (this.ws === ws && this.heard === was) { ws.close(); this.gone(); } }, 3000);
  }
  connect() {
    if (this.ws && this.ws.readyState < 2) return;
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room?as=${this.as}`); ws.binaryType = 'arraybuffer';
    let alive = Date.now();
    const stopBeat = every(10000, () => { if (Date.now() - alive > 25000) { ws.close(); gone(); } else if (ws.readyState === 1) ws.send('ping'); });
    ws.onopen = () => { this.open = true; this.heard = Date.now(); this.tries = 0; this.dispatchEvent(new Event('change')); };
    ws.onmessage = ({ data }) => { if (this.ws !== ws) return; alive = this.heard = Date.now(); if (typeof data !== 'string') this.dispatchEvent(new CustomEvent('piece', { detail: data })); else if (data !== 'pong') { const m = JSON.parse(data); if (m?.type === 'laptopKey' && typeof m.key === 'string') { try { sessionStorage.setItem('laptopKey', m.key); } catch { /* private mode */ } return; } this.dispatchEvent(new CustomEvent('message', { detail: m })); } };
    // On a dead line the browser itself can take minutes to say that it closed.
    const gone = this.gone = ws.onclose = () => {
      stopBeat(); if (this.ws !== ws) return; this.ws = null;
      this.open = false; this.dispatchEvent(new Event('change'));
      this.again = setTimeout(() => this.connect(), Math.min(30000, 1000 * 2 ** this.tries++));
    };
  }
  send(message) { if (!this.open) return false; this.ws.send(message instanceof ArrayBuffer ? message : JSON.stringify(message)); return true; }
  get waiting() { return this.ws?.bufferedAmount || 0; }
  stop() { clearTimeout(this.again); const ws = this.ws; this.ws = null; this.open = false; this.now = () => {}; ws?.close(); }
}

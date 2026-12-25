// The line between a phone and the laptop, over the internet. The show never depends on it.
import { every } from './beat.js';
export class Room extends EventTarget {
  constructor(as) { super(); this.as = as; this.open = false; this.tries = 0; this.connect(); addEventListener('online', () => this.now()); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.now()); }
  now() { if (this.open) return; clearTimeout(this.again); this.tries = 0; this.connect(); }
  connect() {
    if (this.ws && this.ws.readyState < 2) return;
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room?as=${this.as}`); ws.binaryType = 'arraybuffer';
    let alive = Date.now();
    const stopBeat = every(10000, () => { if (Date.now() - alive > 25000) ws.close(); else if (ws.readyState === 1) ws.send('ping'); });
    ws.onopen = () => { this.open = true; this.tries = 0; this.dispatchEvent(new Event('change')); };
    ws.onmessage = ({ data }) => { alive = Date.now(); if (typeof data !== 'string') this.dispatchEvent(new CustomEvent('piece', { detail: data })); else if (data !== 'pong') this.dispatchEvent(new CustomEvent('message', { detail: JSON.parse(data) })); };
    ws.onclose = () => {
      stopBeat(); if (this.ws !== ws) return;
      this.open = false; this.dispatchEvent(new Event('change'));
      this.again = setTimeout(() => this.connect(), Math.min(30000, 1000 * 2 ** this.tries++));
    };
  }
  send(message) { if (!this.open) return false; this.ws.send(message instanceof ArrayBuffer ? message : JSON.stringify(message)); return true; }
  get waiting() { return this.ws?.bufferedAmount || 0; }
  stop() { clearTimeout(this.again); const ws = this.ws; this.ws = null; this.open = false; this.now = () => {}; ws?.close(); }
}

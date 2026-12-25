// The line between a phone and the laptop, over the internet. The show never depends on it.
export class Room extends EventTarget {
  constructor(as) { super(); this.as = as; this.open = false; this.tries = 0; this.connect(); addEventListener('online', () => this.now()); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.now()); }
  now() { if (this.open) return; clearTimeout(this.again); this.tries = 0; this.connect(); }
  connect() {
    if (this.ws && this.ws.readyState < 2) return;
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/room?as=${this.as}`);
    let alive = Date.now();
    const beat = setInterval(() => { if (Date.now() - alive > 25000) ws.close(); else if (ws.readyState === 1) ws.send('ping'); }, 10000);
    ws.onopen = () => { this.open = true; this.tries = 0; this.dispatchEvent(new Event('change')); };
    ws.onmessage = ({ data }) => { alive = Date.now(); if (data !== 'pong') this.dispatchEvent(new CustomEvent('message', { detail: JSON.parse(data) })); };
    ws.onclose = () => {
      clearInterval(beat); if (this.ws !== ws) return;
      this.open = false; this.dispatchEvent(new Event('change'));
      this.again = setTimeout(() => this.connect(), Math.min(30000, 1000 * 2 ** this.tries++));
    };
  }
  send(message) { if (!this.open) return false; this.ws.send(JSON.stringify(message)); return true; }
}

// The control window's line to the big screen window.
export class Link extends EventTarget {
  // looks: this page shows what guests see.
  constructor(looks = true) {
    super();
    this.status = null; this.heard = 0; this.picture = null; this.window = null; this.relay = null; // relay: how the phones are doing
    this.line = new BroadcastChannel('wedding-show');
    this.line.onmessage = ({ data }) => {
      if (data?.to !== 'control') return;
      if (data.type === 'relay') { this.relay = data.relay; return this.fire('status'); }
      if (data.type === 'changed') return this.fire('changed');
      if (data.type === 'job') return this.dispatchEvent(new CustomEvent('job', { detail: data.job }));
      this.heard = Date.now();
      if (data.type === 'status') { this.statusAt = data.status.stamp ?? Date.now(); this.status = data.status; this.fire('status'); } // stamp: when the projector was there
      if (data.type === 'picture') { const old = this.picture; this.picture = URL.createObjectURL(data.picture); this.fire('picture'); if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); }
    };
    this.say('hello');
    setInterval(() => {
      if (looks && document.visibilityState === 'visible') this.say('preview');
      const on = this.on; if (on !== this.wasOn) { this.wasOn = on; if (!on) this.status = null; this.fire('status'); }
    }, 1000);
  }
  // The big screen reports five times a second. Three seconds of silence means it is closed or stuck.
  get on() { return !!this.status && Date.now() - this.heard < 3000; }
  fire(name) { this.dispatchEvent(new Event(name)); }
  say(order, extra = {}) { this.line.postMessage({ to: order === 'phones' ? 'relay' : 'guest', order, ...extra }); }
  tell(message) { this.line.postMessage(message); }

  async screens() {
    if (!('getScreenDetails' in window)) return { screens: [], current: null };
    try { const d = await window.getScreenDetails(); return { screens: [...d.screens], current: d.currentScreen }; } catch { return { screens: [], current: null }; }
  }
  // Opens the big screen window on the other display when the browser allows it, otherwise as a window to drag there. along: the mark of the laptop that it plays along with. of: the mark of the show that goes on here.
  async open(along = null, of = null) {
    const { screens, current } = await this.screens();
    const other = screens.find(s => s !== current && !(s.left === current?.left && s.top === current?.top));
    const place = other ? `left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}` : 'width=960,height=540';
    this.window = window.open(`/guest.html${along || of ? `?${new URLSearchParams({ ...(along ? { along } : {}), ...(of ? { of } : {}) })}` : ''}`, 'wedding-big-screen', `popup,${place}`);
    return this.window ? (other ? 'other' : 'same') : 'blocked';
  }
  // One click puts a window that fell back onto the laptop on the big screen again.
  async putBack() {
    const { screens, current } = await this.screens();
    const other = screens.find(s => s !== current && !(s.left === current?.left && s.top === current?.top));
    const w = this.find(); if (!w) return false;
    if (other) { w.moveTo(other.availLeft, other.availTop); w.resizeTo(other.availWidth, other.availHeight); await new Promise(ok => setTimeout(ok, 350)); } else w.focus();
    return this.fill();
  }
  // After this page was closed and opened again, the browser may no longer let it reach the big screen window.
  find() {
    if (this.window && !this.window.closed) return this.window;
    const w = window.open('', 'wedding-big-screen'); if (!w) return null;
    try { if (w.location.href === 'about:blank') { w.close(); return null; } } catch { return null; }
    return this.window = w;
  }
  // Must be called from its own click, after open(). Lets the big screen fill its display without anyone touching it.
  fill() {
    const w = this.find(); if (!w) return false;
    try { w.postMessage('fill-the-screen', { targetOrigin: location.origin, delegate: 'fullscreen' }); } catch { w.postMessage('fill-the-screen', location.origin); }
    return true;
  }
}

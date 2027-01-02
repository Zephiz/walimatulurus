// The projector window of this laptop, for the times when nobody has pressed its button here: somebody pressed Projector on a remote device, or the cable of the projector came into this laptop.
// The browser opens a window and fills a screen only after a click on this laptop, except when it was set up for it (setup.js). So then the next click or key on this page does it, whatever it was for.

// A window that fills a screen takes the keys to itself, so not while somebody is writing here.
export const writes = el => !!el?.closest?.('input:not([type=range],[type=file]),textarea,select,label');
export class Opener {
  // asked: until when this page waits for that click to open the window. fresh: until when a window that was opened like this still has to be filled. along: which laptop the window plays along with.
  constructor(link, draw) {
    Object.assign(this, { link, draw, asked: 0, fresh: 0, along: null, drag: false, lent: -9999 });
    link.addEventListener('status', () => {
      if (link.on && Date.now() < this.fresh && !link.status.ready) { this.fresh = 0; link.say('putBack'); }
      if (navigator.userActivation?.isActive) this.lend(); // choosing a file or a folder counts as a click too, and only the browser knows when that is over
    });
    for (const type of ['click', 'keydown']) addEventListener(type, e => {
      if (!this.wants || !e.isTrusted || ['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || e.target.closest?.('[data-do=open],[data-do=fill],[data-do=putBack]') || writes(e.target) || writes(document.activeElement)) return;
      if (link.on) return this.lend(); this.asked = 0; this.open(this.along).then(how => { if (how !== 'blocked') this.fresh = Date.now() + 15000; this.draw(); });
    }, true);
  }
  get wants() { const { link } = this; return !link.on ? Date.now() < this.asked : ['press', 'soon'].includes(link.status.stuck); }
  async open(along = null) { const how = await this.link.open(along); this.drag = how === 'same'; if (how !== 'blocked') this.asked = 0; return how; }
  // Opens it now if the browser lets it, and else with the next click.
  async byItself(along = null) {
    if (this.link.on || (await navigator.locks.query()).held.some(l => l.name === 'wedding-big-screen')) return;
    await navigator.locks.request('wedding-opens', { ifAvailable: true }, async mine => { // one tab of this page is enough
      if (!mine) return; this.along = along; if (await this.open(along) === 'blocked') this.asked = Date.now() + 120000; else this.fresh = Date.now() + 15000; this.draw(); await new Promise(ok => setTimeout(ok, 3000));
    });
  }
  lend() { if (this.link.on && this.wants && navigator.userActivation?.isActive !== false && performance.now() - this.lent > 1500 && !writes(document.activeElement)) { this.lent = performance.now(); this.link.fill(); } }
  // What somebody has to do here, or nothing. line: how this page writes a line.
  lines(line) {
    const s = this.link.on ? this.link.status : null, sign = { sign: 'laptop' };
    return [this.wants && s?.stuck !== 'soon' && line(`Click anywhere on this page to ${s ? 'fill' : 'open'} the projector`, sign), s?.stuck === 'sound' && line('Click once on the projector window to allow sound', sign),
      s?.stuck === 'drag' && line('Drag the new window to the projector, then click it once', sign)].filter(Boolean);
  }
}

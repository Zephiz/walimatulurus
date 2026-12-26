// The look of this device (Settings, Theme). It only changes the pages of the technical team, never what guests see. The looks themselves are in css/theme.css.
const page = document.documentElement;
export const THEMES = { mawar: 'Renjis mawar', dewan: 'Dewan', original: 'Original' };
let now = 'mawar'; try { const kept = localStorage.getItem('theme'); if (Object.hasOwn(THEMES, kept)) now = kept; } catch {}
export const theme = {
  get now() { return now; },
  set now(name) { now = name; try { localStorage.setItem('theme', name); } catch {} /* the device is full: it counts until the page closes */ this.show(); },
  // The bar of a phone's browser gets the colour behind the page.
  show() { page.dataset.theme = this.now; const bar = document.querySelector('meta[name=theme-color]'); if (bar) bar.content = getComputedStyle(page).getPropertyValue('--bg').trim(); },
};
theme.show();

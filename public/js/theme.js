// The look of this device (Settings, Theme). It only changes the pages of the technical team, never what guests see. The looks themselves are in css/theme.css.
const page = document.documentElement;
export const THEMES = { mawar: 'Renjis mawar', dewan: 'Dewan', original: 'Original' };
export const theme = {
  get now() { const kept = localStorage.getItem('theme'); return Object.hasOwn(THEMES, kept) ? kept : 'mawar'; },
  set now(name) { localStorage.setItem('theme', name); this.show(); },
  // The bar of a phone's browser gets the colour behind the page.
  show() { page.dataset.theme = this.now; const bar = document.querySelector('meta[name=theme-color]'); if (bar) bar.content = getComputedStyle(page).getPropertyValue('--bg').trim(); },
};
theme.show();

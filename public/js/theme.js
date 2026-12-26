// The colours of this device: those of the wedding, or the original ones (Settings). They only change the pages of the technical team, never what guests see.
const page = document.documentElement;
export const theme = {
  get original() { return localStorage.getItem('theme') === 'original'; },
  set original(on) { if (on) localStorage.setItem('theme', 'original'); else localStorage.removeItem('theme'); this.show(); },
  show() { page.dataset.theme = this.original ? 'original' : 'wedding'; },
};
theme.show();

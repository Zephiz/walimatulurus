// Small helpers and the icons, shared by the laptop screens and the phone page.
import { AT_END, clock, endless, partLength, repeats } from './logic.js';
import { thumbOf } from './store.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
export const kbd = k => `<kbd>${k}</kbd>`;
// Writes to the page only when something changed, and waits while a finger is on that piece of the page. A button that is replaced between touching and letting go loses its press.
let held = null, letGo = 0; const late = new Map(), waiting = new Set();
export const fingerOn = el => !!held && el.contains(held), whenFree = fn => { waiting.add(fn); };
export function put(el, html) { if (el.kept === html) { late.delete(el); return; } if (held && el.contains(held)) { late.set(el, html); return; } late.delete(el); el.kept = html; el.innerHTML = html; }
function release() { clearTimeout(letGo); held = null; if (late.size || waiting.size) setTimeout(() => { if (held) return; for (const [el, html] of [...late]) put(el, html); const all = [...waiting]; waiting.clear(); for (const fn of all) fn(); }); }
addEventListener('pointerdown', e => { release(); held = e.target; letGo = setTimeout(release, 1500); }, true); // never longer than this, so the page can't stand still
addEventListener('pointerup', () => { clearTimeout(letGo); letGo = setTimeout(release, 120); }, true); // the click comes just after it
for (const t of ['click', 'pointercancel']) addEventListener(t, release, true);
export function words(el, text) { if (el.textContent !== text) el.textContent = text; }

export function what(part) {
  if (part.kind === 'video') return part.start ? `From ${clock(part.start)}` : 'Video';
  if (part.kind === 'photos') return `${part.photos.length} photo${part.photos.length === 1 ? '' : 's'}`;
  if (part.songs.length > 1) return `${part.songs.length} songs`;
  return part.start ? `From ${clock(part.start)}` : 'Music only';
}
// The small picture of a part in the lists: a still of the video, the first photo, or a sign for music.
export function tile(part, files) {
  const id = part.kind === 'video' ? part.video : part.kind === 'photos' ? part.photos[0] : part.picture, small = id && thumbOf(files[id]);
  return `<span class="tile">${icon(part.kind)}${small ? `<img src="${esc(small)}" alt="" loading="lazy">` : ''}</span>`;
}
// What guests see and hear, in words.
export function guestsHave(s, part, show) {
  const live = s.state !== 'waiting', volume = Math.round((s.master ?? 0.8) * 100);
  const sees = s.still ? `the photo “${s.still.name}”` : !live || part.kind === 'music' && !part.picture ? show.restPicture ? 'the resting picture' : 'a black screen' : part.kind === 'video' ? 'this video' : part.kind === 'photos' ? 'these photos' : 'this picture';
  const hears = s.bed && !(live && s.tracks) ? volume === 0 ? 'the volume is 0' : `hear the background music${s.quiet ? ', quieter' : ''}` : s.state !== 'playing' || !s.tracks ? 'hear nothing' : volume === 0 ? 'the volume is 0' : `hear ${part.kind === 'video' ? 'its sound' : 'the music'}${s.quiet ? ', quieter' : ''}`;
  return `Guests see ${s.black ? 'a black screen' : sees} and ${hears}`;
}
// What the list says about the end of a part. next: the one that Autoplay starts after it, or nothing.
export function ending(part, next) {
  if (endless(part)) return ['endless', 'Endless'];
  if (repeats(part)) return ['repeat', 'Repeats'];
  return next ? ['next', `Then ${next.name}`] : part.atEnd === 'silence' ? ['stop', 'Then silence'] : ['stop', ''];
}
// A small picture that can't be fetched makes way for the sign under it.
addEventListener('error', e => { if (e.target.matches?.('.tile img,.pic img')) e.target.hidden = true; }, true);
export const lengthOf = (part, files) => clock(partLength(part, files));
export { AT_END };

const sheet = document.createElement('div');
sheet.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="i-video" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14"/><path class="f" fill="currentColor" stroke="none" d="M10 8.6v6.8l5.6-3.4z"/></symbol>
  <symbol id="i-music" viewBox="0 0 24 24"><path d="M9 18V5l11-2v12.5"/><ellipse cx="6" cy="18" rx="3" ry="2.6" fill="currentColor"/><ellipse cx="17" cy="15.8" rx="3" ry="2.6" fill="currentColor"/></symbol>
  <symbol id="i-photos" viewBox="0 0 24 24"><path d="M6 6V3h16v13h-3"/><rect x="2" y="7" width="16" height="14"/><path d="M3 18l4-5 4 4 2-2 4 4"/></symbol>
  <symbol id="i-stop" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" fill="currentColor"/></symbol>
  <symbol id="i-next" viewBox="0 0 24 24"><path d="M12 3v15M5.5 12l6.500 6.500 6.500-6.500"/></symbol>
  <symbol id="i-repeat" viewBox="0 0 24 24"><path d="M4 11a8 8 0 0 1 14-4.500L20.500 9M20.500 3.500V9H15M20 13a8 8 0 0 1-14 4.500L3.500 15M3.500 20.500V15H9"/></symbol>
  <symbol id="i-endless" viewBox="0 0 24 24"><path d="M12 12C10 9 8.300 7.500 6 7.500a4.500 4.500 0 0 0 0 9C8.300 16.500 10 15 12 12s3.700-4.500 6-4.500a4.500 4.500 0 0 1 0 9c-2.300 0-4-1.500-6-4.500z"/></symbol>
  <symbol id="i-tick" viewBox="0 0 24 24"><path d="M4 13l5.500 5.500L20.500 6"/></symbol>
  <symbol id="i-warn" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3L22.500 21h-21z"/><path stroke="var(--hole,#152228)" stroke-width="2.400" d="M12 9.500v5M12 17.700v.1"/></symbol>
  <symbol id="i-play" viewBox="0 0 24 24"><path fill="currentColor" d="M7 4l13 8-13 8z"/></symbol>
  <symbol id="i-pause" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M5 4h5v16H5zM14 4h5v16h-5z"/></symbol>
  <symbol id="i-skip" viewBox="0 0 24 24"><path fill="currentColor" d="M4 5l11 7-11 7z"/><path stroke-width="3" d="M19.500 5v14"/></symbol>
  <symbol id="i-fade" viewBox="0 0 24 24"><path fill="currentColor" d="M2 5l20 14H2z"/></symbol>
  <symbol id="i-black" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="13"/><path d="M8 21h8"/></symbol>
  <symbol id="i-add" viewBox="0 0 24 24"><path d="M12 3v12M6 9.500l6 6 6-6M3 20.500h18"/></symbol>
  <symbol id="i-up" viewBox="0 0 24 24"><path d="M5 15l7-7 7 7"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></symbol>
  <symbol id="i-grip" viewBox="0 0 24 24"><path stroke-width="3.400" d="M9 5v.1M9 12v.1M9 19v.1M16 5v.1M16 12v.1M16 19v.1"/></symbol>
  <symbol id="i-minus" viewBox="0 0 24 24"><path stroke-width="3" d="M5 12h14"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path stroke-width="3" d="M5 12h14M12 5v14"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/></symbol>
  <symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.6"/><path stroke-width="3.4" stroke-linecap="butt" d="M12 1.800v3.600M12 18.600v3.600M1.800 12h3.600M18.600 12h3.600M4.790 4.790l2.550 2.550M16.660 16.660l2.550 2.550M19.210 4.790l-2.550 2.550M7.340 16.660l-2.550 2.550"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path stroke-width="2.600" d="M5 5l14 14M19 5L5 19"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M9 5L3 11l6 6M4 11h10a6 6 0 0 1 0 12"/></symbol>
  <symbol id="i-phone" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20"/><path d="M10.500 18.500h3"/></symbol>
  <symbol id="i-left" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></symbol>
  <symbol id="i-right" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></symbol>
</svg>`;
document.body.prepend(sheet.firstElementChild);

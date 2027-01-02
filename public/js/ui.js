// Small helpers and the icons, shared by the laptop screens and the phone page.
import { clock, dayTime, isPlaceholder, isTube, nameParts, partLength, titleOf, tracksOf } from './logic.js';
import { timeNow } from './late.js';
import { thumbOf } from './store.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// Writes to the page only when something changed, and waits while a finger is on that piece of the page. A button that is replaced between touching and letting go loses its press.
let held = null, letGo = 0; const late = new Map(), waiting = new Set();
export const fingerOn = el => !!held && el.contains(held), whenFree = fn => { waiting.add(fn); };
// A list of choices that is open now. Its keys are its own: Escape only closes it, and the space bar is not Play. What is drawn new meanwhile waits, else the list would be gone.
const CAN = CSS.supports('selector(:open)'); export const openList = el => CAN && (el || document).querySelector('select:open');
addEventListener('keydown', e => { if (openList()) e.stopImmediatePropagation(); }, true);
export function put(el, html) { if (el.kept === html) { late.delete(el); return; } if (openList(el) || CAN && el.matches('select:open')) { late.set(el, html); return; } if (held && el.contains(held)) { late.set(el, html); return; } late.delete(el); el.kept = html; const on = focused(el); el.innerHTML = html; on?.(); }
// With the keyboard: the button that was pressed is written again, or another one takes its place. That one has the focus then, so a second Enter never goes to the show. One that is there and can't be pressed now gives the focus to nobody.
export const nameOf = b => b.id || `${b.className.split(' ')[0]} ${JSON.stringify({ ...b.dataset, extra: undefined })}`;
function focused(el) { const b = document.activeElement; if (!b?.matches('button,a') || !el.contains(b) || b === el) return null; const all = () => [...el.querySelectorAll('button,a')], n = all().indexOf(b), name = nameOf(b); return () => { const now = all(), same = now.filter(x => nameOf(x) === name); if (same.length && same.every(x => x.disabled)) return; (same.find(x => !x.disabled) || now.slice(0, n + 1).findLast(x => !x.disabled) || now.find(x => !x.disabled))?.focus({ preventScroll: true }); }; }
// A touch beside an open menu closes it, and doesn't also press the row or the file that lies there.
export function onlyCloses(e) { if (!e.target.closest('#list,#cards,#beds')) return; const no = c => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', no, { capture: true, once: true }); const over = () => { for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, over, true); setTimeout(() => removeEventListener('click', no, true), 80); }; for (const t of ['pointerup', 'pointercancel']) addEventListener(t, over, true); } // a finger that scrolls ends with pointercancel, and the press after it counts
// A nervous double press is one press. The second one often lands on what has just come to that place: Done instead of the pencil, or the bin of the row above.
// detail: the second press of a double click or a double tap. A switch, the speaker sign, Speech and Display would go on and off again.
// Restart song is Previous song right after a press on it, so for that one only the time counts: also for a finger, for the keyboard, and for a key that is held down. AGAIN: a press that comes sooner after the one before is a nervous one.
export const AGAIN = 350; let taker = null; export const takes = fn => { taker = fn; }; // takes: a page that knows what a press in this place was meant for
let pressed = '', pressedAt = -9999; addEventListener('click', e => {
  const no = () => { e.preventDefault(); e.stopImmediatePropagation(); }; if (taker?.(e)) return no(); const b = e.target.closest?.('button,a,summary'); if (!b) return;
  if (b.matches('#again,[data-press=again]')) { const now = performance.now(), soon = pressed === 'again' ? now - pressedAt < AGAIN : e.detail > 1; pressed = 'again'; pressedAt = now; return soon && e.isTrusted ? no() : undefined; }
  if (!e.detail) return; const name = nameOf(b);
  if (e.detail > 1 && (name !== pressed || b.matches('#speech,#black,#keep,#againItem,#round,#mute,#bedMute,[data-press],[role=switch]'))) return no(); pressed = name;
}, true);
// A key that is held down presses a button once.
addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && document.activeElement?.matches('button,a,summary')) e.preventDefault(); }, true);
function release() { clearTimeout(letGo); held = null; if (late.size || waiting.size) setTimeout(() => { if (held) return; for (const [el, html] of [...late]) put(el, html); const all = [...waiting]; waiting.clear(); for (const fn of all) fn(); }); }
addEventListener('pointerdown', e => { const list = openList(); if (list && !list.contains(e.target)) onlyCloses(e); release(); held = e.target; if (!held.matches?.('input[type=range]')) letGo = setTimeout(release, 1500); }, true); // never longer than this, so the page can't stand still. A slider is held as long as the finger is on it
addEventListener('pointerup', () => { clearTimeout(letGo); letGo = setTimeout(release, 120); }, true); // the click comes just after it
for (const t of ['click', 'pointercancel']) addEventListener(t, release, true);
export function words(el, text) { if (el.textContent !== text) el.textContent = text; }

// The small picture of a part in the lists: a still of the video, the first photo, or a sign for music.
// display: the picture that guests see with an item that has none itself. The sign for music stays on it.
export function tile(part, files, display = null) {
  const own = part.kind === 'video' ? part.video : part.kind === 'photos' ? part.photos[0] : part.picture, lent = !own && part.kind === 'music' && !!files[display], small = (own || lent) && thumbOf(files[own || display]);
  return `<span class="tile${lent && small ? ' lent' : ''}">${icon(part.kind)}${small ? `<img src="${esc(small)}" alt="" loading="lazy">` : ''}</span>`;
}
// A background: its first picture, and what is in it.
export const bedTile = (bed, files) => tile({ kind: bed.video ? 'video' : bed.photos.length && !bed.songs.length ? 'photos' : 'music', video: bed.video, picture: bed.photos[0], photos: bed.photos }, files);
export function bedLine(bed) { const n = (list, one) => list.length ? `${list.length} ${one}${list.length === 1 ? '' : 's'}` : ''; return [n(bed.songs, 'song'), n(bed.photos, 'photo'), bed.video ? bed.songs.length ? '1 video' : '1 video, with its own sound' : ''].filter(Boolean).join(' · '); }
// A small picture that can't be fetched makes way for the sign under it.
addEventListener('error', e => { if (e.target.matches?.('.tile img,.thumb img')) e.target.hidden = true; }, true);

// The two buttons that are for a whole item: back to its beginning, and once more after its end. songs: how many it plays.
export const itemWords = (part, songs) => { const what = part.kind === 'video' ? 'video' : songs > 1 ? songs === 2 ? 'both songs' : `all ${songs} songs` : songs ? 'song' : 'photos'; return [`Restart ${what}`, `Repeat ${what}`]; };
// What a file is called, and what stands under it: "A Thousand Years" and "Instrumental · 4:45".
export function fileWords(f) { const [title, more] = nameParts(titleOf(f)); return { title, more, length: f.type === 'photo' ? '' : clock(f.duration) }; }
// A note with more lines, where there is room for one line only.
export const oneLine = text => text.trim().replace(/\s*\n\s*/g, ' · ');
// How long an item lasts, once through.
export function lasts(part, files) { const long = partLength(part, files); return long > 0 ? clock(long) : ''; }
// What can be a display: every picture and every video, without those that are there already (out).
export const FACES = ['photo', 'video'], faceFiles = (show, out) => FACES.flatMap(type => Object.values(show.files).filter(f => f.type === type && !isPlaceholder(f) && !isTube(f) && !out.includes(f.id)).sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: 'base' })));
export const faceOf = f => `${icon(f.type === 'video' ? 'video' : 'photos')}${thumbOf(f) ? `<img src="${esc(thumbOf(f))}" alt="">` : ''}`;
// The small line under the name of an item: its song, or its note, or how much is in it. long: also its length, where that doesn't stand elsewhere.
export function under(part, files, long = true) {
  const note = oneLine(part.note), one = tracksOf(part).length === 1 && files[tracksOf(part)[0]], w = one && fileWords(one), photos = part.kind === 'photos' ? `${part.photos.length} photo${part.photos.length === 1 ? '' : 's'}` : '';
  if (part.kind === 'video') { const kind = isTube(one) ? 'YouTube' : 'Video'; return note || (w ? long ? `${kind} · ${clock(partLength(part, files))}` : kind : ''); }
  if (w) { const same = w.title.toLowerCase() === part.name.toLowerCase(); return [same ? '' : w.title, w.more, photos, same && !w.more ? note || (long ? clock(partLength(part, files)) : photos ? '' : 'Song') : ''].filter(Boolean).join(' · '); }
  return [part.songs.length ? `${part.songs.length} songs` : '', photos, note].filter(Boolean).join(' · ');
}
// "8:15 PM", with the PM small.
export const timeOf = t => { const [a, b] = dayTime(t).split(' '); return t ? `${a}<small>${b}</small>` : ''; };
// The planned time of an item. One that has moved this evening: the new one, and the old one crossed out.
export const timeCell = (p, times) => { const now = timeNow(p, times), bare = t => dayTime(t).split(' ')[0]; return now === p.time || !now ? timeOf(p.time) : `<b>${bare(now)}</b><s aria-label="planned ${bare(p.time)}">${bare(p.time)}</s>`; };
export const timeLine = (p, times, half = false) => { const now = timeNow(p, times), say = t => half ? dayTime(t) : dayTime(t).split(' ')[0]; return !now ? '' : now === p.time ? say(now) : `<s>${dayTime(p.time).split(' ')[0]}</s> ${say(now)}`; };
export const two = n => String(n).padStart(2, '0');
// A switch. Its name is read out, also where only a sign is shown.
export const lever = (id, name, on, more = '') => `<button class="sw${on ? ' on' : ''}" id="${id}" role="switch" aria-checked="${!!on}" ${more}>${name}<b></b></button>`;
export function setLever(el, on) { const v = String(!!on); if (el.getAttribute('aria-checked') !== v) { el.setAttribute('aria-checked', v); el.classList.toggle('on', !!on); } }
// A slider says how far it is with a line that is filled up to its handle. While a finger is on it, and just after, nothing else moves it.
export function setSlide(el, value, max = null) { if (el.busy > performance.now()) return fill(el); if (max !== null && el.max !== String(max)) el.max = max; if (Number(el.value) !== value) el.value = value; fill(el); }
// Small gaps in the line of a slider, where the next song begins. They stand where the handle is at that moment.
export function cutSlide(el, places) { const v = places.map(p => `linear-gradient(var(--surface),var(--surface)) calc(${(p * 100).toFixed(2)}% + ${(7.5 - 18 * p).toFixed(1)}px) 0/3px 100% no-repeat`).join(',') || 'none'; if (el.cuts !== v) { el.cuts = v; if (places.length) el.style.setProperty('--cuts', v); else el.style.removeProperty('--cuts'); } }
let sliding = null; const range = e => e.target.matches?.('input[type=range]') ? e.target : null;
// A finger that comes down on a slider may only want to scroll the page. The browser moves the slider at once, so that is held back until the finger goes sideways, or is lifted. Once the page scrolls, it never happened.
let thumb = null; const settle = el => { thumb.go = true; if (thumb.now === null) return; el.value = thumb.now; el.dispatchEvent(new Event('input', { bubbles: true })); };
addEventListener('pointerdown', e => { const el = range(e); thumb = el && !el.disabled && e.pointerType === 'touch' ? { el, x: e.clientX, was: el.value, now: null, go: false } : null; }, true);
addEventListener('pointermove', e => { if (thumb && !thumb.go && !thumb.off && Math.abs(e.clientX - thumb.x) > 6) settle(thumb.el); }, true);
addEventListener('input', e => { if (!thumb || thumb.go || e.target !== thumb.el) return; e.stopImmediatePropagation(); if (!thumb.off) thumb.now = thumb.el.value; thumb.el.value = thumb.was; }, true);
addEventListener('pointerup', () => { if (thumb && !thumb.go && !thumb.off) settle(thumb.el); }, true);
addEventListener('pointercancel', () => { if (thumb && !thumb.go) { thumb.off = true; thumb.el.value = thumb.was; fill(thumb.el); } }, true);
addEventListener('change', e => { if (thumb?.off && e.target === thumb.el) { e.stopImmediatePropagation(); thumb.el.value = thumb.was; } }, true);
addEventListener('pointerdown', e => { const el = range(e); if (el && !el.disabled) { sliding = el; el.busy = Infinity; } }, true);
addEventListener('input', e => { const el = range(e); if (el) { if (el !== sliding) el.busy = performance.now() + 700; fill(el); } }, true);
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => { const el = sliding; if (!el) return; sliding = null; el.busy = performance.now() + 700; el.blur(); }, true); // the arrow keys belong to the show again
export function fill(el) { const p = (el.value - el.min) / (el.max - el.min || 1) * 100, v = `${p.toFixed(2)}%`; if (el.style.getPropertyValue('--p') !== v) el.style.setProperty('--p', v); }

// The shape of a song: the bars before p are the ones that were heard. from and to: only this piece plays.
export function wave(shape, { bars = 96, p = -1, from = 0, to = 1 } = {}) {
  const step = shape.length / bars; let out = '';
  for (let i = 0; i < bars; i++) { let top = 0; for (let k = Math.floor(i * step); k < Math.max(Math.floor(i * step) + 1, (i + 1) * step); k++) top = Math.max(top, shape[k] || 0); const at = (i + 0.5) / bars, h = 4 + top * 44; out += `<rect class="${at < from || at > to ? 'cut' : at <= p ? 'p' : ''}" x="${i * 6}" y="${(26 - h / 2).toFixed(1)}" width="2.600" height="${h.toFixed(1)}" rx="1.300"/>`; }
  return `<svg class="wave" viewBox="0 0 ${bars * 6 - 3.4} 52" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

// One question in the middle of the screen. Answers with the name of the button, or null. A nervous double press never answers it, and never goes through to what lies behind it: once it is answered it stays there unseen for a moment.
// stop: says why the first answer can't be given now, also while the question is open.
export function ask(title, keys, list = [], stop = null) {
  const box = document.createElement('dialog'); box.className = 'ask'; box.innerHTML = `<h2>${esc(title)}</h2>${list.length || stop ? `<ul>${list.join('')}${stop ? '<li class="warns stop" hidden></li>' : ''}</ul>` : ''}<div class="answers">${keys.map(([id, text, cls = '', off = false]) => `<button class="key ${cls}" value="${id}"${off ? ' disabled' : ''}>${esc(text)}</button>`).join('')}</div>`;
  const look = () => { const why = stop(), li = box.querySelector('.stop'), b = box.querySelector('.answers button'); li.hidden = !why; if (why) put(li, `${icon('warn')}<span>${why}</span>`); b.disabled = !!why; }, timer = stop && setInterval(look, 250); if (stop) look();
  document.body.append(box); const at = performance.now(); box.showModal();
  let pressed = null; box.addEventListener('pointerdown', e => { pressed = e.target; }); // A press beside the question closes it. Not when there is something to write in it, and not when the press began inside it, as when a text is marked with the mouse.
  return new Promise(ok => { let said = null; box.addEventListener('close', () => { clearInterval(timer); box.remove(); ok(said); }); const answer = v => { if (box.classList.contains('gone')) return; said = v; box.classList.add('gone'); setTimeout(() => box.close(), 450); ok(said); }; box.addEventListener('click', e => { const b = e.target.closest('button'); if (performance.now() - at < 400) return; if (b && !b.disabled) answer(b.value); else if (e.target === box && pressed === box && !box.querySelector('input.text')) answer(null); }); });
}

// One line of text in the middle of the screen. Answers with the text, or null when nothing should change. With names, two lines with a name each, and it answers with both.
export async function askText(title, value, { most = 40, more = '', names = null, second = '', hint = '' } = {}) {
  const said = ask(title, [['yes', 'Save', 'go'], ['no', 'Cancel']], names ? [['askText', names[0], value, ''], ['askMore', names[1], second, hint]].map(([id, name, v, hint]) => `<li><label>${esc(name)}<input class="text" id="${id}" maxlength="${most}" autocomplete="off" spellcheck="false" enterkeyhint="done" value="${esc(v)}" placeholder="${esc(hint)}"></label></li>`) : [`<li><input class="text" id="askText" maxlength="${most}" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="${esc(title)}" value="${esc(value)}" ${more}></li>`]), box = document.querySelector('dialog.ask:last-of-type'), field = box.querySelector('#askText'), at = performance.now();
  field.focus(); field.select(); for (const el of box.querySelectorAll('input')) el.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); setTimeout(() => box.querySelector('[value=yes]').click(), Math.max(0, 420 - (performance.now() - at))); });
  return await said === 'yes' ? names ? [field.value, box.querySelector('#askMore').value] : field.value : null;
}

// The same question with a password. The first answer counts only with the right one, and until then the question stays open.
export async function askCode(title, keys, list, stop, right) {
  const said = ask(title, keys, [...list, `<li class="code"><input class="text" id="askCode" inputmode="numeric" maxlength="20" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="Password" placeholder="Password"></li><li class="warns wrong" hidden>${icon('warn')}<span>That password isn’t right</span></li>`], stop);
  const box = document.querySelector('dialog.ask:last-of-type'), field = box.querySelector('#askCode'), wrong = box.querySelector('.wrong'), first = box.querySelector('.answers button'), at = performance.now(); let ok = false;
  box.addEventListener('click', async e => { // before the question itself hears it
    if (ok || !e.target.closest('button') || e.target.closest('button') !== first) return; e.stopImmediatePropagation(); if (first.disabled || performance.now() - at < 400) return;
    ok = await right(field.value); if (ok) return first.click(); wrong.hidden = false; field.focus(); field.select();
  }, true);
  field.addEventListener('input', () => { wrong.hidden = true; }); field.focus();
  field.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); setTimeout(() => first.click(), Math.max(0, 420 - (performance.now() - at))); });
  return said;
}

const sheet = document.createElement('div');
sheet.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="i-video" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="1.500"/><path fill="currentColor" stroke="none" d="M10 8.600v6.800l5.600-3.400z"/></symbol>
  <symbol id="i-music" viewBox="0 0 24 24"><path d="M9 18V5l11-2v12.500"/><ellipse cx="6" cy="18" rx="3" ry="2.600" fill="currentColor"/><ellipse cx="17" cy="15.800" rx="3" ry="2.600" fill="currentColor"/></symbol>
  <symbol id="i-photos" viewBox="0 0 24 24"><path d="M6 6V4.500A1.500 1.500 0 0 1 7.500 3h13A1.500 1.500 0 0 1 22 4.500v10a1.500 1.500 0 0 1-1.500 1.500H19"/><rect x="2" y="7" width="16" height="14" rx="1.500"/><path d="M3 18l4-5 4 4 2-2 4 4"/></symbol>
  <symbol id="i-stop" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/></symbol>
  <symbol id="i-play" viewBox="0 0 24 24"><path fill="currentColor" d="M7 4l13 8-13 8z"/></symbol>
  <symbol id="i-pause" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M6 4h4v16H6zM14 4h4v16h-4z"/></symbol>
  <symbol id="i-start" viewBox="0 0 24 24"><path fill="currentColor" d="M19 5L9 12l10 7z"/><path stroke-width="2.500" d="M5 5v14"/></symbol>
  <symbol id="i-skip" viewBox="0 0 24 24"><path fill="currentColor" d="M5 5l10 7-10 7z"/><path stroke-width="2.500" d="M19 5v14"/></symbol>
  <symbol id="i-mic" viewBox="0 0 24 24"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/></symbol>
  <symbol id="i-pencil" viewBox="0 0 24 24"><path d="M21.170 6.810a1 1 0 0 0-3.980-3.980L3.840 16.170a2 2 0 0 0-.5.830l-1.320 4.350a.5.5 0 0 0 .620.620l4.350-1.320a2 2 0 0 0 .830-.5zM15 5l4 4"/></symbol>
  <symbol id="i-lock" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></symbol>
  <symbol id="i-unlock" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.900-1"/></symbol>
  <symbol id="i-volume" viewBox="0 0 24 24"><path d="M11 4.700a.7.7 0 0 0-1.200-.5L6.400 7.590A1.400 1.400 0 0 1 5.420 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.420a1.400 1.400 0 0 1 1 .410l3.380 3.390a.7.7 0 0 0 1.200-.5zM16 9a5 5 0 0 1 0 6M19.360 18.360a9 9 0 0 0 0-12.720"/></symbol>
 <symbol id="i-muted" viewBox="0 0 24 24"><path d="M11 4.700a.7.7 0 0 0-1.200-.5L6.400 7.590A1.400 1.400 0 0 1 5.420 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.420a1.400 1.400 0 0 1 1 .410l3.380 3.390a.7.7 0 0 0 1.200-.5zM22 9l-6 6M16 9l6 6"/></symbol>
  <symbol id="i-ears" viewBox="0 0 24 24"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></symbol>
  <symbol id="i-full" viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></symbol>
  <symbol id="i-laptop" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></symbol>
  <symbol id="i-tablet" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/></symbol>
  <symbol id="i-phone" viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5"/></symbol>
  <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500"/><path d="M12 6.500V12l3.500 2"/></symbol>
  <symbol id="i-display" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="15" rx="2"/><path d="M8 22h8M5.500 14.500l3.700-4.500 3.300 3.800 2-2.100 4 3.800"/></symbol>
  <symbol id="i-bars" viewBox="0 0 24 24"><path stroke-width="2.200" d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/></symbol>
  <symbol id="i-tick" viewBox="0 0 24 24"><path d="M4 13l5 5L20 6.500"/></symbol>
  <symbol id="i-swap" viewBox="0 0 24 24"><path d="M4 8h16l-4-4M20 16H4l4 4"/></symbol>
  <symbol id="i-repeat" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></symbol>
  <symbol id="i-repeat1" viewBox="0 0 24 24"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M10.700 9.900l1.700-.900v6"/></symbol>
  <symbol id="i-endless" viewBox="0 0 24 24"><path d="M12 12C10 9 8.300 7.500 6 7.500a4.500 4.500 0 0 0 0 9C8.300 16.500 10 15 12 12s3.700-4.500 6-4.500a4.500 4.500 0 0 1 0 9c-2.300 0-4-1.500-6-4.500z"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>
  <symbol id="i-dots" viewBox="0 0 24 24"><path stroke-width="2.800" d="M5 12h.010M12 12h.010M19 12h.010"/></symbol>
  <symbol id="i-bin" viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/></symbol>
  <symbol id="i-grip" viewBox="0 0 24 24"><path stroke-width="3" d="M9 5v.010M9 12v.010M9 19v.010M15 5v.010M15 12v.010M15 19v.010"/></symbol>
  <symbol id="i-note" viewBox="0 0 24 24"><path d="M4 4h16v11l-5 5H4zM15 20v-5h5M8 9h8M8 13h4"/></symbol>
  <symbol id="i-left" viewBox="0 0 24 24"><path d="M20 12H6M11 6l-6 6 6 6"/></symbol>
  <symbol id="i-once" viewBox="0 0 24 24"><path d="M4 12h14M13 6l6 6-6 6"/></symbol>
  <symbol id="i-gear" viewBox="0 0 24 24"><path d="M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></symbol>
  <symbol id="i-warn" viewBox="0 0 24 24"><path fill="currentColor" stroke-linejoin="round" d="M12 3.500L22 20.500H2z"/><path stroke="var(--hole,var(--surface))" stroke-width="2.400" d="M12 9.500v5M12 17.500v.010"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path stroke-width="2.200" d="M6 6l12 12M18 6L6 18"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M9 6L4 11l5 5M4 11h10a5.500 5.500 0 0 1 0 11h-2"/></symbol>
  <symbol id="i-right" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></symbol>
  <symbol id="i-up" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></symbol>
  <symbol id="i-minus" viewBox="0 0 24 24"><path stroke-width="2.500" d="M5 12h14"/></symbol>
  <symbol id="i-add" viewBox="0 0 24 24"><path stroke-width="2.500" d="M5 12h14M12 5v14"/></symbol>
  <symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 6.500A1.500 1.500 0 0 1 4.500 5H9l2.500 3h8A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500z"/></symbol>
  <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500"/><path d="M12 11v5.500M12 7.500v.010"/></symbol>
  <symbol id="i-help" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500"/><path d="M9.200 9a2.900 2.900 0 1 1 4 2.700c-.800.400-1.200 1-1.200 1.900v.400M12 17.400v.010"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500"/><path d="M8 12.300l2.800 2.800L16 9.600"/></symbol>
</svg>`;
document.body.prepend(sheet.firstElementChild);

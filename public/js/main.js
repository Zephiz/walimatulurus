// What the laptop page and the phone page share: they draw the same screen, and the same presses do the same things.
import { KEYS_MOST, SPEECH_MOST, bedAt, bedOf, bedsInOrder, partOf, pickId } from './logic.js';
import { startEditor } from './edit.js';
import { startDrawers } from './drawers.js';
import { build, draw as paint, found, library, slideTo, tick } from './screen.js';
import { $, $$, ask, bedLine, bedTile, esc, fill, icon, put } from './ui.js';

// ctx: { phone, state, link, show, s, can, own, position(), say() }. warns: lines above the player. after: what else a page draws.
export function start(ctx, { warns, after = () => {}, jobs = {} }) {
  build(ctx.phone); const { state, link } = ctx, say = ctx.say; let editor = null, drawers = null, v = null;
  ctx.say = (order, extra) => {
    const theirs = turned[order]; if (theirs && Date.now() - theirs.at < 1200 && theirs.by) return; // two people press Speech or Black at the same moment: both want it, so the second press doesn't take it back
    if (theirs) theirs.mine = Date.now(); if (['next', 'enter', 'choose', 'pick', 'play'].includes(order)) ctx.choseAt = Date.now(); if (order !== 'phones') ctx.saidAt = Date.now(); return say(order, extra); // so that this device knows its own presses from those of others
  };
  const turned = { quiet: { at: 0 }, black: { at: 0 } }, notice = s => { for (const [k, x] of Object.entries(turned)) { const on = s ? !!s[k] : undefined; if (x.on !== undefined && on !== undefined && on !== x.on) { x.at = Date.now(); x.by = Date.now() - (x.mine || 0) > 1500; } x.on = on; } };
  $('#runBox').addEventListener('pointerdown', () => { ctx.listAt = Date.now(); }, true);
  function draw() {
    const there = !!ctx.show; $('#deck').hidden = !there || ctx.opening?.(); $('#lock').hidden = $('#gear').hidden = !there; put($('#warn'), warns().join('')); if (!there) return after(null);
    notice(ctx.s); v = paint(ctx, editor); editor.draw(); drawers.draw(); after(v); if (ctx.phone) { if (ctx.opening?.()) $('#dock').hidden = true; guard(); }
  }
  editor = startEditor(ctx, () => draw()); drawers = startDrawers(ctx, () => draw());

  // ---- switches that count for the whole show ----
  async function lock() {
    const on = !state.show.lock; if (on && !await editor.leave()) return; if (!on && await ask('Unlock the show?', [['yes', 'Unlock', 'go'], ['no', 'Cancel']]) !== 'yes') return;
    state.edit(show => { show.lock = on; }, true);
  }
  // A phone that plays by itself keeps Autoplay and the background for itself.
  function flip(order, field) { const s = ctx.s, on = !(s ? s[field] : state.show[field]); ctx.say(order, { on }); if (ctx.own) return draw(); if (s) s[field] = on; state.edit(show => { show[field] = on; }, true); }
  function key(id, by, all) { const value = Math.max(-KEYS_MOST, Math.min(KEYS_MOST, ((all ? state : ctx).show.files[id]?.key || 0) + by)); if (ctx.own && !all) { ctx.say('key', { id, value }); draw(); } else state.setKey(id, value); }

  // ---- sliders. While a finger moves one, the sound follows it a few times a second ----
  const gap = ctx.phone && !ctx.own ? 160 : 60, sent = new Map();
  const soon = (order, extra) => { const x = sent.get(order) || { at: 0 }; sent.set(order, x); clearTimeout(x.timer); const go = () => { x.at = performance.now(); ctx.say(order, extra); }; performance.now() - x.at > gap ? go() : x.timer = setTimeout(go, gap); };
  // The background that belongs to this moment: the one the player has, or the one of the item that is ready.
  const bedNow = show => bedOf(show, ctx.s?.bg?.id) || bedAt(show, show.parts.findIndex(p => p.id === v?.part?.id));
  let seeking = 0; const seekDone = () => { clearInterval(seeking); seeking = 0; slideTo(null); draw(); };
  const slides = {
    seek: { input: v => { clearInterval(seeking); slideTo(v); draw(); }, change: v => { ctx.say('moveTo', { at: v }); const from = Date.now(); clearInterval(seeking); seeking = setInterval(() => { if (Math.abs(ctx.position() - v) < 1.5 || Date.now() - from > 2500) seekDone(); }, 100); } }, // the line stays under the finger until the player is there
    master: { input: v => { if (ctx.s) ctx.s.master = v / 100; soon('master', { value: v / 100 }); draw(); } },
    bedVol: { input: v => { const s = ctx.s, speech = !!s?.quiet, el = $('#bedVol'); if (speech && v > SPEECH_MOST * 100) { v = el.value = SPEECH_MOST * 100; fill(el); } if (s) { s[speech ? 'speech' : 'bedVolume'] = v / 100; soon(speech ? 'speech' : 'bedVolume', { value: v / 100 }); } draw(); }, change: v => { if (ctx.own) return; const speech = !!ctx.s?.quiet; state.edit(show => { if (speech) show.quietTo = Math.min(SPEECH_MOST, v / 100); else { const b = bedNow(show); if (b) b.volume = v / 100; } }, true); } },
  };
  for (const type of ['input', 'change']) $('#page').addEventListener(type, e => slides[e.target.id]?.[type]?.(Number(e.target.value)));

  // ---- the picture over the whole screen ----
  const stage = $('#stage'), whole = on => { stage.classList.toggle('whole', on); draw(); };
  async function full() { if (document.fullscreenElement) return document.exitFullscreen(); if (stage.classList.contains('whole')) return whole(false); try { await stage.requestFullscreen({ navigationUI: 'hide' }); } catch { whole(true); } } // an iPhone can't do it, so the picture covers the page there
  document.addEventListener('fullscreenchange', () => draw());

  // ---- the day and the lists of files, one of them at a time ----
  // On a phone the page scrolls. A list opens where it was left, and its bar stays where it is.
  const left = {}, run = $('#run'), placeOf = () => library.day ? 'day' : library.which;
  function openTab(which) {
    const y = ctx.phone ? scrollY : 0, top = ctx.phone ? run.getBoundingClientRect().top + y : 0; left[placeOf()] = y > top ? y : 0; library.day = which === 'day'; if (!library.day) library.which = which; library.query = field.value = ''; $('#noSearch').hidden = true;
    draw(); if (ctx.phone) { if (y > top) scrollTo(0, Math.max(top, left[placeOf()] || 0)); } else if (!library.day) $('#lib').scrollTop = 0;
  }
  ctx.openTab = openTab;

  // ---- another background, by hand ----
  let menu = null; const closeMenu = () => { menu?.remove(); menu = null; $('#bgNow').setAttribute('aria-expanded', 'false'); };
  function backgrounds() {
    if (menu) return closeMenu(); const { show } = ctx, now = bedNow(show); menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'bgMenu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = bedsInOrder(show).map(({ bed: b }) => `<button role="menuitemradio" aria-checked="${b === now}" data-bg="${b.id}"${ctx.can ? '' : ' disabled'}>${bedTile(b, show.files)}<span class="words"><b>${esc(b.name)}</b><small>${bedLine(b) || 'Empty'}</small></span></button>`).join('') + (state.locked ? '' : `<hr><button data-edit="beds">${icon('pencil')}Edit backgrounds</button>`);
    $('#bgNow').closest('.bed').append(menu); $('#bgNow').setAttribute('aria-expanded', 'true'); if (menu.getBoundingClientRect().top < 0) menu.classList.add('under');
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('#bgNow')) closeMenu(); }, true);
  document.addEventListener('keydown', e => { if (menu && e.key === 'Escape') { e.stopImmediatePropagation(); closeMenu(); $('#bgNow').focus(); } }, true);

  // ---- presses ----
  const presses = {
    lock, keep: () => ctx.say('keep', { on: !ctx.s?.goes }), full, less: full, speech: () => ctx.say('quiet', { on: !ctx.s?.quiet }), loud: () => { const on = $('#vol').classList.toggle('open'); $('#loud').setAttribute('aria-expanded', String(on)); },
    bgNow: backgrounds, auto: () => flip('auto', 'autoplay'), bed: () => flip('background', 'background'), gear: () => drawers.open('gear'), offlineKey: () => drawers.open('offline'), noSearch: () => { $('#search').value = ''; library.query = ''; $('#noSearch').hidden = true; $('#search').focus(); draw(); }, ...jobs,
  };
  $('#page').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; if (e.detail) b.blur(); const d = b.dataset; // Space must never press the button that was clicked last
    if (ctx.wait?.() && (d.say || d.key || b.id in slides)) return;
    if (d.say) return ctx.say(d.say, d.extra ? JSON.parse(d.extra) : {}); if (d.do) return jobs[d.do]?.(b); if (d.key) return key(d.of, Number(d.key), !!b.closest('.card')); // in the library the key counts for everyone
    if (d.bg) { closeMenu(); return ctx.say('setBed', { id: d.bg }); } if (menu && d.edit) closeMenu();
    if (d.tab) { openTab(d.tab); return library.day ? undefined : listOpened(); } if (Object.hasOwn(presses, b.id)) return presses[b.id](b);
  });

  // ---- the search. The keys of the show belong to the show, so on a laptop the search lets go of them by itself ----
  const field = $('#search'); let away = false, timer = 0; const letGo = () => { clearTimeout(timer); if (!ctx.phone) timer = setTimeout(() => { if (document.activeElement === field) { field.blur(); away = true; } }, 6000); };
  field.addEventListener('input', () => { library.query = field.value; $('#noSearch').hidden = !field.value; letGo(); draw(); }); field.addEventListener('focus', () => { away = false; letGo(); }); document.addEventListener('pointerdown', () => { away = false; }, true);
    // Enter takes the first one that was found: it comes next, and never starts by itself.
  const enter = () => { const hit = library.query.trim() && !editor.mode && ctx.can && found(ctx.show).find(f => !state.problem(partOf(ctx.show, pickId(f.id)))); if (hit) ctx.say('choose', { id: pickId(hit.id) }); };
  field.addEventListener('keydown', e => { if (e.key === 'Enter') { field.blur(); enter(); } if (e.key === 'Escape') { e.stopPropagation(); if (field.value) presses.noSearch(); else field.blur(); } });
  // away: it let go in the middle of a word, or a list was only just opened. So the next letter belongs to it, and never makes the screen black.
  const typed = e => { if (!away) return false; if (e.key === 'Enter' && library.query) { away = false; e.preventDefault(); enter(); return true; } if (e.key.length !== 1 || e.key === ' ') return false; field.focus(); return true; };
  function listOpened() { clearTimeout(timer); if (ctx.phone) return; away = true; timer = setTimeout(() => { away = false; }, 10000); }

  // ---- the Back of a phone closes what is open, and only then leaves the page ----
  let spare = false;
  const layer = () => $('dialog[open]') || stage.classList.contains('whole') || drawers.on || editor.mode;
  function guard() { if (!spare && layer()) { spare = true; history.pushState({ spare: true }, ''); } }
  async function goBack() {
    spare = false; const box = $('dialog[open]'); if (box) box.close(); else if (stage.classList.contains('whole')) whole(false); else if (drawers.on) drawers.close(); else if (editor.mode === 'edit') await editor.leave('arrange'); else if (editor.mode) await editor.leave(null); draw();
  }
  if (ctx.phone) addEventListener('popstate', goBack);

  state.addEventListener('change', draw); link.addEventListener('status', draw); link.addEventListener('picture', draw); addEventListener('again', draw); tick(); setInterval(tick, 1000);
  return { draw, editor, drawers, typed, key, get v() { return v; } };
}
export const line = (text, { bad = true, more = '', sign = 'warn' } = {}) => `<div class="says${bad ? ' bad' : ''}">${icon(sign)}<p>${text}</p>${more}</div>`;
export { $, $$, partOf };

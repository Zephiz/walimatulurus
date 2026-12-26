// The phone page. It is the same screen as on the laptop. With a laptop on, that one plays for the guests. Without one, the phone plays by itself.
import { clock, isPick, partOf } from './logic.js';
import { line, start } from './main.js';
import { Own } from './own.js';
import { RemoteLink, RemoteState } from './remote.js';
import { act } from './screen.js';
import { $, esc, icon, put, tile } from './ui.js';

const link = new RemoteLink(), state = new RemoteState(link); let own = null, page = null, settled = 0;
const ctx = {
  phone: true, state, link, get own() { return link.own; }, get show() { return link.own ? own.show : state.show; }, get s() { return link.status; }, position: () => link.position, say: (order, extra) => link.say(order, extra), opening: () => opening(), wait: () => Date.now() < settled,
  place: () => link.own ? null : last, // what the laptop was doing when it was last heard
  get can() { return link.own ? !!link.status : !!link.box && link.room.open && link.allowed && !!link.status?.ready; },
};
let wake = null; // the phone stays on while someone is using it
async function keepOn() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* it may go dark */ } }

// ---- who plays: the laptop, or this phone ----
// A phone that has followed a laptop changes over only when somebody asks for it. So a press that was meant for the guests never plays something here.
// It is written down with the place where the laptop was, because a phone often opens the page again by itself.
const KEEP = 6 * 3600e3, opened = Date.now(); let followed = false, last = null, noted = 0, stays = false; // stays: somebody asked for this phone, so only somebody can end it
try { const was = JSON.parse(localStorage.getItem('followed')); if (opened - was.at < KEEP) { followed = true; last = was.last; } } catch { /* it never followed one */ }
function follow() {
  followed = true; const s = link.box?.status; if (!s?.ready || !state.show) return; const on = s.state !== 'waiting' && partOf(state.show, s.currentId);
  last = { on: on ? { id: on.id, at: Math.max(0, link.position - 1), name: on.name } : null, undo: s.undo, nextId: s.nextId, lastId: on && !isPick(on.id) ? on.id : s.doneIds?.filter(id => !isPick(id)).at(-1) ?? null, doneIds: s.doneIds, master: s.master, when: Date.now(), show: state.show.id };
  if (Date.now() - noted > 1000) { noted = Date.now(); try { localStorage.setItem('followed', JSON.stringify({ at: noted, last })); } catch { /* the phone is full */ } }
}
function change(to, asked = false) {
  stays = to === 'phone' && asked; if (stays && link.laptopReady) own.used = true;
  settled = link.status ? Date.now() + 700 : 0; link.own = to === 'phone' ? own : null; // a press that was on its way to the other one doesn't count
  if (link.own) { followed = false; localStorage.removeItem('followed'); own.start(last); last = null; } else { followed = true; own.stop(); link.order('hello'); } page.draw();
}
// In the first moments it isn't clear yet who plays. The lists come after that, so they never move away under a finger.
const opening = () => !link.status && !link.signedOut && !followed && Date.now() - opened < 6000, asked = () => link.room.open && Date.now() - link.openedAt > 1000;
function whoPlays() {
  if (!state.show) { if (Date.now() - opened > 3000 && !link.room.open && !link.signedOut) state.load(); return; }
  if (link.own) { const busy = own.busy; if (link.laptopReady && !busy && !(stays && own.used)) change('laptop'); else own.update(); } else if (link.laptopReady) follow(); else if (!followed && (asked() || Date.now() - opened > 2500)) change('phone');
}

// ---- what stands above the player ----
const side = (to, text) => `<button class="little" data-do="${to}">${text}</button>`;
function warns() {
  const { box, status: s } = link, mine = !!link.own, { show } = state, now = Date.now(), sent = mine ? null : link.sent, list = [], here = side('phone', `${icon('phone')}Use this phone`);
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 3000 && now - sent.at < 9000);
  if (link.signedOut && !link.room.open) list.push(line('<a href="/login">Sign in again</a> to control the show'));
  else if (!show || opening()) list.push(link.room.open || now - opened < 3000 ? line('Opening the show…', { bad: false, sign: 'clock' }) : line('No connection. Trying again.'));
  else if (!link.room.open) list.push(line(state.saveError ? 'No connection. The last change isn’t saved yet, so keep this page open.' : 'No connection. Trying again.', { more: mine ? '' : here }));
  else if (mine) { if (link.laptopReady) list.push(line('The laptop is on', { bad: false, sign: 'laptop', more: side('laptop', 'Control the laptop') })); }
  else if (!box) list.push(line('The laptop isn’t connected', { more: here }));
  else if (!box.allowed) list.push(line('Phone control is turned off on the laptop', { more: here }));
  else if (lost) list.push(line('The laptop didn’t answer. Press it on the laptop.'));
  else if (s && !('speech' in s)) list.push(line('The laptop has an older version. In its settings, press “Get the newest version”.'));
  else if (!s) list.push(line('On the laptop, press “Open the projector”', { more: here }));
  else if (!s.ready) list.push(line('On the laptop, press “Fill the projector”', { more: here }));
  else if (s.unplugged && !s.twoScreens) list.push(line('The projector is unplugged. Check its cable and the projector.'));
  if (state.saveError && link.room.open) list.push(line(esc(state.saveError)));
  const bad = show && !opening() ? state.problems : []; if (bad.length) list.push(line(bad.length === 1 ? `<b>${esc(bad[0].part.name)}</b>: ${esc(bad[0].text)}` : `<b>${bad.length} items can’t play</b>`, { more: show.lock ? '' : `<button class="little" data-open="${bad[0].part.id}">${icon('pencil')}Open${bad.length > 1 ? ' the first' : ''}</button>` }));
  return list;
}

// ---- Laptop or This phone ----
let menu = null; const closeMenu = () => { menu?.remove(); menu = null; $('#who').setAttribute('aria-expanded', 'false'); };
function who() {
  if (menu) return closeMenu(); const mine = !!link.own, { box } = link, there = link.laptopReady, small = there ? 'Projector on' : box ? box.allowed ? 'Projector off' : 'Phone control is off' : 'Not connected'; menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'whoMenu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = `<button role="menuitemradio" aria-checked="${!mine}" data-do="laptop"${!there && mine ? ' disabled' : ''}>${icon('laptop')}<span>Laptop<small>${small}</small></span></button><button role="menuitemradio" aria-checked="${mine}" data-do="phone">${icon('phone')}<span>This phone</span></button>${!mine && link.others.length ? `<hr><button data-do="other">${icon('repeat')}Use the other laptop</button>` : ''}<hr><button data-do="files">${icon('download')}Offline files</button>`;
  $('#where').append(menu); $('#who').setAttribute('aria-expanded', 'true');
}
document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('#who')) closeMenu(); }, true);

function after(v) {
  if (page) { drawWhere(); drawDock(v); }
}
function drawWhere() {
  const mine = !!link.own, s = link.status, p = $('#projector'), wait = opening(); $('#where').hidden = !state.show; put($('#who'), `${icon(mine ? 'phone' : 'laptop')}<span>${mine ? 'This phone' : 'Laptop'}</span>${icon('down')}`); p.hidden = mine || wait; $('#offlineKey').hidden = !mine;
  const on = !mine && link.laptopReady; p.className = `link${on ? '' : ' bad'}`; put(p, `<i class="dot"></i><span>${on ? 'Projector on' : !link.box || !link.room.open ? 'Not connected' : link.box.allowed ? 'Projector off' : 'Phone control is off'}</span>`);
}
// The buttons that matter come along at the bottom while the player is out of sight.
const dock = document.createElement('div'); dock.id = 'dock'; dock.hidden = true; document.body.append(dock); let past = false, upId = null, upAt = 0;
function drawDock(v) {
  const s = link.status, show = !!v && !!v.part && !!s?.ready && (past || document.body.dataset.mode === 'edit' && v.live); dock.hidden = !show; document.body.classList.toggle('docked', show); if (!show) return;
  const { part, live, fading, mode, files } = v, dis = ctx.can ? '' : ' disabled', [order, sign, extra] = { playing: ['pause', 'pause'], paused: ['resume', 'play'], fading: ['keepPlaying', 'play'] }[mode] || ['play', part.list === 'photos' ? 'photos' : 'play', { id: part.id }];
  // It has just come up where a finger chose something in the list. So the second touch of a nervous double one does nothing.
  if (upId !== (v.chosen?.id || null)) { upId = v.chosen?.id || null; upAt = Date.now(); if (upId) setTimeout(() => page.draw(), 1250); }
  const up = v.chosen, go = up ? `<div class="up"><span class="link a">${icon('skip')}</span><b>${esc(up.name)}</b><button class="little" ${act('cancel')}${dis} aria-label="Cancel">${icon('close')}</button><button class="key go" ${act('next', { id: up.id, go: true })}${v.fresh || Date.now() - upAt < 1200 ? ' disabled' : dis}>${icon(up.list === 'photos' ? 'photos' : 'play')}${up.list === 'photos' ? 'Show now' : 'Play now'}</button></div>` : '';
  put(dock, `${go}${tile(part, files)}<span class="words"><b>${esc(part.name)}</b><small>${live && !(part.list === 'photos') ? `${clock(link.position)} / ${s.endless ? icon('endless') : clock(s.length)}` : fading ? 'Fading out' : live ? 'On now' : 'Ready'}</small></span>
    ${ctx.own?.fixed ? '' : `<button class="square bare${s.quiet ? ' lit' : ''}" ${act('quiet', { on: !s.quiet })} aria-label="Speech" aria-pressed="${!!s.quiet}"${ctx.can && (live || s.bed) ? '' : ' disabled'}>${icon('mic')}</button>`}<button class="play" ${act(order, extra)} aria-label="${{ pause: 'Pause', play: 'Play', photos: 'Show' }[sign]}"${dis}${mode === 'waiting' && s.justEnded ? ' disabled' : ''}>${icon(sign)}</button>`);
}
dock.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled || ctx.wait()) return; keepOn(); ctx.say(b.dataset.say, b.dataset.extra ? JSON.parse(b.dataset.extra) : {}); });

const jobs = { laptop: () => { closeMenu(); if (link.own) change('laptop', true); }, phone: () => { closeMenu(); if (!link.own) change('phone', true); }, other: () => { closeMenu(); link.other(); }, files: () => { closeMenu(); page.drawers.open('offline'); }, who };
page = start(ctx, { warns, after, jobs }); own = new Own($('#own'), state);
for (const t of ['pointerdown', 'keydown', 'scroll']) addEventListener(t, () => own.touch(), { passive: true }); document.addEventListener('click', keepOn);
link.addEventListener('status', () => { whoPlays(); page.draw(); }); own.addEventListener('status', page.draw); state.addEventListener('change', () => { own.update(); page.draw(); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); });
const watch = () => { if (!link.own && document.visibilityState === 'visible' && link.status?.ready) link.order('watch'); }; setInterval(watch, 3000); setInterval(() => { if (state.show) { state.tidy(); state.findShapes(); } }, 20000);
addEventListener('beforeunload', e => { if (state.busy || state.timer || page.editor.changed || link.own && link.status?.state === 'playing') e.preventDefault(); }); // the sound of a phone that plays by itself would stop
new IntersectionObserver(([e]) => { past = !e.isIntersecting && e.boundingClientRect.top < 0; page.draw(); }).observe($('#controls'));
page.draw(); document.body.dataset.app = 'phone';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data !== 'new-version') return; const go = () => state.busy || state.making || state.timer || own.on && own.busy || page.editor.mode || page.drawers.on || document.activeElement?.matches('input,textarea') ? setTimeout(go, 2000) : location.reload(); go(); });
}

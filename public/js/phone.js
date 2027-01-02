// Phones and tablets follow a ready projector at startup. After that, only the operator can switch devices.
import { DEVICE, THIS, THERE, There, This } from './device.js';
import { KeepUp } from './keep-up.js';
import { isPick, partOf } from './logic.js';
import { line, start } from './main.js';
import { Own } from './own.js';
import { RemoteLink, RemoteState } from './remote.js';
import { $, esc, icon, onlyCloses, put } from './ui.js';

const link = new RemoteLink(), state = new RemoteState(link); let own = null, page = null, settled = 0;
const ctx = {
  phone: true, state, link, get own() { return link.own; }, get show() { const show = link.own ? own.show : state.show; return link.barred && show ? Object.create(show, { lock: { value: true, enumerable: true } }) : show; }, get s() { return link.status; }, position: () => link.position, bedAt: () => link.bedAt, say: (order, extra) => link.say(order, extra), opening: () => opening(), wait: () => Date.now() < settled,
  place: () => link.own ? null : last, // what the laptop was doing when it was last heard
  get can() { return link.own ? !!link.status : !!link.box && link.room.open && !link.barred && !!link.status?.ready; },
};
let wake = null; // the phone stays on while someone is using it
async function keepOn() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* it may go dark */ } }

// ---- who plays: the laptop, or this phone ----
// A reload of a disconnected remote must still ask before playing locally. A fresh visit makes its own choice.
const KEEP = 6 * 3600e3, opened = Date.now();
let followed = false, last = null, noted = 0, ticks = null, taken = null;
try {
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    const was = JSON.parse(sessionStorage.getItem('followed'));
    if (was && opened - was.at < KEEP) { followed = true; last = was.last; }
  } else sessionStorage.removeItem('followed');
} catch { /* storage is optional */ }
function follow() {
  followed = true; const s = link.box?.status; if (!s?.ready || !state.show) return; const on = s.state !== 'waiting' && partOf(state.show, s.currentId);
  last = { on: on ? { id: on.id, at: Math.max(0, link.position - 1), name: on.name } : null, undo: s.undo, nextId: s.nextId, plan: s.plan ?? null, run: s.run, lasts: s.lasts, lastId: on && !isPick(on.id) ? on.id : s.lastId ?? s.doneIds?.filter(id => !isPick(id)).at(-1) ?? null, doneIds: s.doneIds, times: s.times ?? null, master: s.muted ?? s.master, lent: s.lent, when: Date.now(), show: state.show.id };
  if (Date.now() - noted > 1000) { noted = Date.now(); try { sessionStorage.setItem('followed', JSON.stringify({ at: noted, last })); } catch { /* the phone is full */ } }
}
function change(to) {
  settled = link.status ? Date.now() + 700 : 0; link.own = to === 'phone' ? own : null; // a press that was on its way to the other one doesn't count
  if (link.own) {
    followed = false;
    try { sessionStorage.removeItem('followed'); } catch { /* storage is optional */ }
    ticks = !link.laptopReady && last?.doneIds || null; taken = last?.times || null; own.start(last); last = null;
  } else { const now = own.status?.doneIds, played = ticks && now?.filter(id => !ticks.includes(id) && !isPick(id)); followed = true; const { times } = own.player || {}, newer = ticks && times && JSON.stringify(times) !== JSON.stringify(taken); own.stop(); link.order('hello', played?.length || newer ? { played: played || [], ...(newer ? { times, taken } : {}) } : {}); ticks = null; } // the laptop ticks what guests saw here while it was off
  page.draw();
}
// A laptop that follows another one never plays by itself on this page. It has a page of its own for that, with the projector.
function here() { try { sessionStorage.setItem('here', 'yes'); } catch { /* it may come back here */ } location.replace('/'); }
// In the first moments it isn't clear yet who plays. The lists come after that, so they never move away under a finger.
const opening = () => !link.own && !followed && !link.signedOut && Date.now() - opened < 6000;
function whoPlays() {
  const elapsed = Date.now() - opened;
  if (!state.show) { if (elapsed > 3000 && !link.room.open && !link.signedOut) state.load(); return; }
  if (link.own) return own.update();
  if (link.laptopReady) return follow();
  if (followed) return;
  if (DEVICE === 'laptop') { if (!link.box && elapsed > 6000) here(); return; }
  // Give the initial room request time to hear from an already open projector.
  if (link.room.open ? Date.now() - link.openedAt >= 1000 : elapsed >= 2500) change('phone');
}

// ---- what stands above the player ----
const side = (to, text) => `<button class="little" data-do="${to}">${text}</button>`;
function warns() {
  const { box, status: s } = link, mine = !!link.own, { show } = state, now = Date.now(), sent = mine ? null : link.sent, list = [], here = side('phone', `${icon(DEVICE)}Use ${THIS}`);
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 3000 && now - sent.at < 9000);
  if (link.signedOut && !link.room.open) list.push(line('<a href="/login">Sign in again</a> to control the show'));
  else if (!show || opening()) list.push(link.room.open || now - opened < 3000 ? line('Opening the show…', { bad: false, sign: 'clock' }) : line('No connection. Trying again.'));
  else if (!link.room.open) list.push(line(state.saveError ? 'No connection. The last change isn’t saved yet, so keep this page open.' : 'No connection. Trying again.', { more: mine ? '' : here }));
  else if (mine) {
    if (link.laptopReady) {
      if (link.barred) list.push(line('Projector on · View only', { bad: false, sign: 'laptop', more: side('laptop', 'View the laptop') }));
      else list.push(line(`<b>Projector on</b><br>Play still uses ${THIS}.`, { sign: 'laptop', more: '<button class="key go" data-do="laptop">Control the laptop</button>' }));
    }
  }
  else if (!box) list.push(line(`${There} isn’t connected`, { more: here }));
  else if (link.barred) list.push(line(link.outWords, { more: here }));
  else if (lost) list.push(line(`${There} didn’t answer. Press it on ${THERE}.`));
  else if (s?.ready && (s.fades !== 2 || !s.apart)) list.push(line(`${There} has an older version. There, press the gear, then “Get the newest version”.`));
  else if (!s) list.push(line(`On ${THERE}, press “Open the projector”`, { more: here }));
  else if (!s.ready) list.push(line(`On ${THERE}, press “Fill the projector”`, { more: here }));
  else if (s.unplugged && !s.twoScreens) list.push(line('The projector is unplugged. Check its cable and the projector.'));
  if (!mine && s?.ready) for (const [text] of page?.ears.lines() || []) list.push(line(text));
  if (state.saveError && link.room.open) list.push(line(esc(state.saveError)));
  const bad = show && !opening() ? state.problems : []; if (bad.length) list.push(line(bad.length === 1 ? `<b>${esc(bad[0].part.name)}</b>: ${esc(bad[0].text)}` : `<b>${bad.length} items can’t play</b>`, { more: show.lock ? '' : `<button class="little" data-open="${bad[0].part.id}">${icon('pencil')}Open${bad.length > 1 ? ' the first' : ''}</button>` }));
  return list;
}

// ---- Laptop or This phone ----
let menu = null; const closeMenu = () => { menu?.remove(); menu = null; $('#who').setAttribute('aria-expanded', 'false'); };
function who() {
  if (menu) return closeMenu(); const mine = !!link.own, { box } = link, there = link.laptopReady, small = there ? 'Projector on' : box ? 'Projector off' : 'Not connected'; menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'whoMenu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = `<button role="menuitemradio" aria-checked="${!mine}" data-do="laptop"${!there && mine ? ' disabled' : ''}>${icon('laptop')}<span>${DEVICE === 'laptop' ? 'Other laptop' : 'Laptop'}<small>${small}</small></span></button><button role="menuitemradio" aria-checked="${mine}" data-do="phone">${icon(DEVICE)}<span>${This}</span></button>${!mine && link.others.length ? `<hr><button data-do="other">${icon('repeat')}Use the other laptop</button>` : ''}<hr><button data-do="files">${icon('download')}Offline files</button>`;
  $('#where').append(menu); $('#who').setAttribute('aria-expanded', 'true');
}
document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('#who')) { closeMenu(); onlyCloses(e); } }, true); addEventListener('closemenus', () => menu && closeMenu());

function after() {
  if (page) drawWhere();
}
function drawWhere() {
  const mine = !!link.own, s = link.status, p = $('#projector'), wait = opening(); $('#where').hidden = !state.show || wait; put($('#who'), `${icon(mine ? DEVICE : 'laptop')}<span>${mine ? This : DEVICE === 'laptop' ? 'Other laptop' : 'Laptop'}</span>${icon('down')}`); p.hidden = mine || wait; $('#offlineKey').hidden = !mine;
  const on = !mine && link.laptopReady && !link.barred; p.className = `link${on ? '' : ' bad'}`; put(p, `<i class="dot"></i><span>${on ? 'Projector on' : !link.box || !link.room.open ? 'Not connected' : link.laptopReady ? 'View only' : 'Projector off'}</span>`);
}
const jobs = { laptop: () => { closeMenu(); if (link.own) change('laptop'); }, phone: () => { closeMenu(); if (DEVICE === 'laptop') return here(); if (!link.own) change('phone'); }, other: () => { closeMenu(); link.other(); }, files: () => { closeMenu(); page.drawers.open('offline'); }, who };
page = start(ctx, { warns, after, jobs }); own = new Own($('#own'), state);
for (const t of ['pointerdown', 'keydown', 'scroll']) addEventListener(t, () => own.touch(), { passive: true }); document.addEventListener('click', keepOn);
link.addEventListener('status', () => { whoPlays(); page.draw(); }); own.addEventListener('status', page.draw); own.addEventListener('status', () => { const s = own.status; if (link.own && s?.song === 'endless') state.findLoops(s.trackId); }); state.addEventListener('change', () => { own.update(); page.draw(); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); state.findLoud(); });
const watch = () => { if (!link.own && document.visibilityState === 'visible' && link.status?.ready) link.order('watch', { asked: Date.now() }); }; setInterval(watch, 3000); document.addEventListener('visibilitychange', () => link.compare()); setInterval(() => { if (state.show) { state.tidy(); state.findShapes(); state.findLoud(); } }, 20000);
addEventListener('beforeunload', e => { if (state.busy || state.timer || page.editor.changed || link.own && link.status?.state === 'playing') e.preventDefault(); }); // the sound of a phone that plays by itself would stop
new KeepUp(state); page.draw(); document.body.dataset.app = 'phone';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data !== 'new-version') return; const go = () => state.busy || state.making || state.timer || own.on && own.busy || page.editor.mode || page.drawers.on || document.activeElement?.matches('input,textarea') ? setTimeout(go, 2000) : location.reload(); go(); });
}

// Phones and tablets follow a ready projector at startup. After that, only the operator can switch devices.
import { DEVICE, THIS, THERE, There, This } from './device.js';
import { KeepUp } from './keep-up.js';
import { startKeyboard } from './keyboard.js';
import { Link } from './link.js';
import { isPick, partOf, runsNow } from './logic.js';
import { line, start } from './main.js';
import { me } from './me.js';
import { idleFor, keepNewest, mayLeave } from './newest.js';
import { Opener, writes } from './opener.js';
import { Own } from './own.js';
import { RemoteLink } from './remote-link.js';
import { RemoteState } from './remote.js';
import { saveMerged } from './store.js';
import { dlJobs } from './tubedl.js';
import { $, ask, esc, icon, onlyCloses, put } from './ui.js';

const link = new RemoteLink(), state = new RemoteState(link); let own = null, page = null, settled = 0;
const ctx = {
  phone: true, keys: DEVICE === 'laptop', state, link, get own() { return link.own; }, get show() { const show = link.own ? own.show : state.show; return link.barred && show ? Object.create(show, { lock: { value: true, enumerable: true } }) : show; }, get s() { return link.status; }, position: () => link.position, bedAt: () => link.bedAt, say: (order, extra) => link.say(order, extra), opening: () => opening(), wait: () => Date.now() < settled, get beside() { return local?.on ? local.status : null; }, // beside: what the projector window of this laptop says, while it plays along, and until this page has gone over to the other one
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
    if (was && opened - was.at < KEEP) { followed = true; last = was.last; link.access = was.access ?? null; if (was.laptop) { link.follows = was.laptop; link.of = was.of ?? null; link.stays = true; } }
  } else sessionStorage.removeItem('followed');
} catch { /* storage is optional */ }
function follow() {
  followed = true; const s = link.box?.status; if (!s?.ready || !state.show) return; const on = s.state !== 'waiting' && partOf(state.show, s.currentId);
  last = { on: on ? { id: on.id, at: Math.max(0, link.position - 1), name: on.name } : null, undo: s.undo, nextId: s.nextId, plan: s.plan ?? null, run: s.run, lasts: s.lasts, lastId: on && !isPick(on.id) ? on.id : s.lastId ?? s.doneIds?.filter(id => !isPick(id)).at(-1) ?? null, doneIds: s.doneIds, times: s.times ?? null, master: s.muted ?? s.master, lent: s.lent, when: Date.now(), show: state.show.id };
  if (Date.now() - noted > 1000) { noted = Date.now(); try { sessionStorage.setItem('followed', JSON.stringify({ at: noted, last, laptop: link.follows, of: link.of, access: link.access })); } catch { /* the phone is full */ } }
}
function change(to) {
  settled = link.status ? Date.now() + 700 : 0; link.own = to === 'phone' ? own : null; // a press that was on its way to the other one doesn't count
  if (link.own) {
    followed = false; link.follows = link.of = null;
    try { sessionStorage.removeItem('followed'); } catch { /* storage is optional */ }
    ticks = !link.laptopReady && last?.doneIds || null; taken = last?.times || null; own.start(last); last = null;
  } else { const now = own.status?.doneIds, played = ticks && now?.filter(id => !ticks.includes(id) && !isPick(id)); followed = true; const { times } = own.player || {}, newer = ticks && times && JSON.stringify(times) !== JSON.stringify(taken); own.stop(); link.order('hello', played?.length || newer ? { played: played || [], ...(newer ? { times, taken } : {}) } : {}); ticks = null; } // the laptop ticks what guests saw here while it was off
  page.draw();
}
// A laptop that follows another one never plays by itself on this page. It has a page of its own for that, with a projector of its own. chosen: somebody wants it, so it doesn't follow again by itself. open: and wants the projector there. When no laptop has it any more, it is the same show that goes on there, so the other remote devices go along.
// That projector goes on from where the other one is, or was when it was last heard. While the projector window of this laptop plays along already, it only has to lead.
function keepPlace() { try { if (last && last.show === state.show?.id && !(JSON.parse(localStorage.getItem('wedding-show-where'))?.when > last.when)) localStorage.setItem('wedding-show-where', JSON.stringify({ ...last, plays: link.laptopReady && runsNow(link.status) })); } catch { /* then it stands at its beginning */ } }
async function here(chosen = true, open = false) {
  if (local?.on && local.status.along) return local.say('lead'); if (!local?.on) keepPlace();
  try {
    if (chosen) sessionStorage.setItem('here', 'yes'); else if (!link.openedAt) sessionStorage.setItem('full', Date.now() + 120000); if (open) sessionStorage.setItem('open', !link.laptopReady && link.of || 'yes');
  } catch { /* it opens without them */ }
  if (mayLeave(chosen)) leave();
}
// What was changed here and isn't online yet goes along. The other page sends it as soon as it can.
async function leave() { if (state.unsaved) { await saveMerged(state.base, state.show).then(() => { clearTimeout(state.timer); state.timer = null; }, () => {}); local?.say('reload'); } location.replace('/'); }
// In the first moments it isn't clear yet who plays. The lists come after that, so they never move away under a finger.
const opening = () => !link.own && !followed && !link.signedOut && Date.now() - opened < 6000;
function whoPlays() {
  const elapsed = Date.now() - opened;
  if (!state.show) { if (elapsed > 3000 && !link.room.open && !link.signedOut) state.load(); return; }
  if (link.own) return own.update();
  if (link.laptopReady) return follow();
  if (followed) return;
  if (DEVICE === 'laptop') { if (!link.box && elapsed > 6000 && !local.on) here(false); return; }
  // Give the initial room request time to hear from an already open projector.
  if (link.room.open ? Date.now() - link.openedAt >= 1000 : elapsed >= 2500) change('phone');
}

// ---- the button Projector ----
// It does what the same button on the laptop does: it opens the projector there, fills it, or puts it back. asked: when it was pressed here. help: what somebody has to do on the laptop, because its browser wants it.
const WAIT = 9000, plays = s => !!s?.ready && (s.fullscreen || link.along.some(x => x.full)), NEEDS = { // plays: a projector shows it, the one of that laptop or the one of another laptop that plays along
  display: 'No second display found. Check the cable, then choose Extend in Windows (Windows key + P).', drag: `On ${THERE}, drag the new window to the projector, then click it once.`,
  typing: `Somebody is writing on ${THERE}. Press it again in a moment.`,
  sound: 'Click once on the projector window to allow sound',
  press: `The browser wants one click on ${THERE}. Click anywhere on its page to fill the projector.`, popups: `The browser wants one click on ${THERE}. Click anywhere on its page to open the projector.`,
};
let asked = 0, help = {};
function projector() {
  const { box, status: s } = link, now = Date.now(), there = link.room.open && !!box, beside = s && s.unplugged && !s.twoScreens ? link.along[0] : null, stuck = NEEDS[s ? (beside || s).stuck : state.desk?.stuck] || '', full = plays(s), w = mine(); if (link.own) { asked = 0; help = {}; return null; }
  if (w && (w.fullscreen || screen.isExtended)) { asked = 0; help = {}; return w.ready && w.fullscreen ? { text: 'Projector <span>on</span>' } : { text: w.ready ? 'Put projector <span>back</span>' : 'Fill <span>projector</span>', bad: true, can: true }; } // the one of this laptop
  const late = asked && now - asked > WAIT; if (asked && (full || !there || stuck && stuck !== NEEDS.sound && now - asked > 1200 || late)) { if (late && !stuck && !full) missed = { at: now, s: !!s }; asked = 0; } if (full || !there || !!s !== missed?.s || now - missed?.at > 20000) missed = null;
  help = there && !link.barred && !asked && (!full || s.stuck === 'sound') ? { text: stuck || missed && `Press “Projector” on ${THERE} itself.` || '' } : {};
  if (!there) return { text: 'Not <span>connected</span>', bad: true, can: DEVICE === 'laptop' }; if (link.barred) return { text: s?.ready ? 'View only' : 'Projector <span>off</span>', bad: true };
  if (asked) return { text: 'One moment…' }; return !s ? { text: 'Projector <span>off</span>', bad: true, can: true } : full ? { text: 'Projector <span>on</span>', can: DEVICE === 'laptop' } : { text: s.ready ? 'Put projector <span>back</span>' : 'Fill <span>projector</span>', bad: true, can: true };
}
let missed = null; // it was pressed, and nothing came of it
const press = () => { asked = Date.now(); missed = null; state.job('projector'); page.draw(); };
async function onProjector() {
  const s = link.laptopReady ? link.status : null, full = plays(s), other = link.box?.who?.name ? `“${link.box.who.name}”` : 'the other laptop', to = cable(); if (link.own || asked) return; if (DEVICE !== 'laptop') return press();
  if (local.on) { if (await local.putBack() === false) local.say('putBack'); return; } if (to && s?.one && out(s)) return along();
  const how = await ask(full ? 'Open a projector on this laptop too?' : 'Open the projector', [...(s?.one ? [['along', `On this laptop, the same as ${other}`, full || to ? 'go' : '']] : []), ['here', s?.one ? 'On this laptop, on its own' : full ? 'Open it here' : 'On this laptop', !s?.one && (full || to) ? 'go' : ''], ...(!full && link.box && link.room.open ? [['there', `${s ? 'Put it back' : 'On'} ${s ? 'on ' : ''}${other}`, to ? '' : 'go']] : []), ['no', 'Cancel']].sort((a, b) => (b[2] === 'go') - (a[2] === 'go')));
  if (how === 'there') press(); if (how === 'here') here(true, true); if (how === 'along') along();
}

// ---- a projector on this laptop ----
// local: the line to the projector window of this laptop, and opener: what opens and fills it. It plays along with the other laptop (along.js) when the cable of the projector came from there. Then the show goes on, and only the cable has moved.
// Or it is opened for a show of its own. Then this laptop needs its own page again, and the same when the other laptop has closed its projector, or doesn't answer, and the window here goes on and leads.
const local = DEVICE === 'laptop' ? new Link(false) : null, opener = local && new Opener(local, () => page?.draw()), mine = () => local?.on && local.status.along ? local.status : null;
local?.addEventListener('status', () => page?.draw()); local?.addEventListener('job', ({ detail }) => detail === 'typing' && document.hasFocus() && writes(document.activeElement) && idleFor() < 4000 && local.say('typing')); link.addEventListener('files', () => local?.say('reload'));
const out = s => !!s?.unplugged && !s.twoScreens && !link.along.some(x => x.full) && !mine()?.fullscreen; // the cable has gone from that laptop, and nobody has it yet
const theirs = () => { keepPlace(); opener.of = link.barred ? null : link.of; return link.box.who.id; }; let blocked = false; async function along() { blocked = await opener.open(theirs()) === 'blocked'; if (!blocked) opener.fresh = Date.now() + 15000; page.draw(); }
// plugged: when somebody put the cable of the projector into this laptop. It counts for a while, and as long as the other laptop has no projector. done: that it was seen to. led: since when the window here leads. none: since when no laptop has a projector.
const NEW = 120000; let plugged = 0, done = 0, led = 0, none = 0, two = !!screen.isExtended; if (local) screen.addEventListener?.('change', () => { const now = !!screen.isExtended; if (now !== two) plugged = now ? Date.now() : 0; two = now; if (!now) opener.asked = 0; page.draw(); });
const cable = () => !!local && !local.on && !link.own && !!screen.isExtended && (Date.now() - plugged < NEW || !link.status?.ready || out(link.status));
const busy = () => page.inUse || state.busy && !state.busy.quiet || dlJobs.size; // leaving now would lose something. The browser would ask first too, and its question stops the projector window as well
function moves() {
  if (!local || link.own || !state.show) return; const now = Date.now(), s = link.laptopReady ? link.status : null;
  if (local.on && !local.status.along) { led ||= now; if (now - led > 800 && !busy() && mayLeave()) leave(); return; } led = 0;
  if (local.on || !screen.isExtended || !plugged || done === plugged || now - plugged > NEW) return void (none = 0);
  if (s) { none = 0; if (s.one && out(s)) { done = plugged; opener.byItself(theirs()); } return; }
  none ||= now; if (now - none > 3000 && !busy()) { done = plugged; here(true, true); }
}
// Another laptop has its projector on, and the one that this device controls hasn't. all: also those without a projector, because the one that it controlled is gone.
const onThem = (all = false, list = link.list) => list.filter(x => (x.ready || all) && !x.mine).map(x => `<button class="little" data-do="choose" data-laptop="${esc(x.id)}">${icon('laptop')}Control “${esc(x.name)}”</button>`).join('');

// ---- what stands above the player ----
const side = (to, text) => `<button class="little" data-do="${to}">${text}</button>`;
function warns() {
  projector(); const { box, status: s } = link, own = !!link.own, { show } = state, now = Date.now(), sent = own ? null : link.sent, list = [], here = side('phone', `${icon(DEVICE)}Use ${THIS}`), name = x => `“${esc(x)}”`;
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 3000 && now - sent.at < 9000);
  if (link.signedOut && !link.room.open) list.push(line('<a href="/login">Sign in again</a> to control the show'));
  else if (!show || opening()) list.push(link.room.open || now - opened < 3000 ? line('Opening the show…', { bad: false, sign: 'clock' }) : line('No connection. Trying again.'));
  else if (!link.room.open) list.push(line(state.saveError ? 'No connection. The last change isn’t saved yet, so keep this page open.' : 'No connection. Trying again.', { more: own ? '' : here }));
  else if (own) {
    if (link.laptopReady) {
      if (link.barred) list.push(line('Projector on · View only', { bad: false, sign: 'laptop', more: side('laptop', 'View the laptop') }));
      else list.push(line(`<b>Projector on</b><br>Play still uses ${THIS}.`, { sign: 'laptop', more: `<button class="key go" data-do="laptop">Control ${link.list.length > 1 ? name(link.list.find(x => x.mine)?.name || THERE) : 'the laptop'}</button>` }));
    }
  }
  else if (!box) list.push(line(`${There} isn’t connected`, { more: `${onThem(true)}${here}` }));
  else if (link.barred) list.push(line(link.outWords, { more: here }));
  else if (lost) list.push(line(`${There} didn’t answer. Press it on ${THERE}.`));
  else if (s?.ready && (s.fades !== 2 || !s.apart)) list.push(line(`${There} has an older version. There, press the gear, then “Get the newest version”.`));
  else if (help.text) list.push(line(help.text, { sign: 'laptop' }));
  else if (!s && !asked) list.push(line('The projector is off', { more: `${onThem()}${here}` }));
  else if (s?.ready && out(s)) list.push(line('The projector is unplugged. Check its cable and the projector.', { more: onThem() }));
  if (!own && link.room.open && s?.alone && !link.along.some(x => x.name === s.alone)) list.push(line(`${name(s.alone)} doesn’t answer, so ${box.who?.name ? name(box.who.name) : 'another laptop'} goes on. If ${name(s.alone)} still plays the sound, press there too.`, { sign: 'laptop' }));
  if (!own) for (const x of link.along) if (x.full && (x.problem || x.stuck === 'sound' && !(local?.on && x.id === me.id))) list.push(line(`${name(x.name || 'The other laptop')}: ${esc(x.problem || 'Click once on the projector window to allow sound')}`, { sign: 'laptop' }));
  if (opener?.says) list.push(line(opener.says, { sign: 'laptop' })); else if (blocked && !local.on) list.push(line('The browser blocked the window. Allow pop-ups for this page, then press again.', { sign: 'laptop' }));
  const w = mine(); if (w && !w.ready && opener.drag && screen.isExtended) list.push(line('Drag the new window to the projector, then click it once.', { bad: false, sign: 'laptop' }));
  if (w?.unplugged && !screen.isExtended) list.push(line('The small projector window still plays along', { bad: false, sign: 'laptop', more: '<button class="little" data-do="closeMine">Close it</button>' }));
  if (cable() && !opener.says && show && !opening()) list.push(line('A second display is connected to this laptop', { bad: false, sign: 'laptop', more: '<button class="key go" data-do="projector">Open the projector here</button>' }));
  const loud = own ? [] : link.list.filter(x => x.plays); if (loud.length > 1 && loud.some(x => x.mine)) list.push(line(`${loud.length} projectors are playing: ${loud.map(x => `“${esc(x.name)}”`).join(', ')}`, { sign: 'laptop', more: onThem(false, loud) }));
  if (!own && s?.ready) for (const [text, more] of page?.ears.lines() || []) list.push(line(text, { more }));
  if (state.saveError && link.room.open) list.push(line(esc(state.saveError)));
  const bad = show && !opening() ? state.problems : []; if (bad.length) list.push(line(bad.length === 1 ? `<b>${esc(bad[0].part.name)}</b>: ${esc(bad[0].text)}` : `<b>${bad.length} items can’t play</b>`, { more: show.lock ? '' : `<button class="little" data-open="${bad[0].part.id}">${icon('pencil')}Open${bad.length > 1 ? ' the first' : ''}</button>` }));
  return list;
}

// ---- Laptop or This phone ----
let menu = null; const closeMenu = () => { menu?.remove(); menu = null; $('#who').setAttribute('aria-expanded', 'false'); };
function who() {
  if (menu) return closeMenu(); const mine = !!link.own, { box, list } = link, there = link.laptopReady, several = list.length > 1 || !!list[0] && !list[0].mine, small = on => on ? 'Projector on' : 'Projector off'; menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'whoMenu'; menu.setAttribute('role', 'menu');
  menu.innerHTML = `${several ? list.map(x => `<button role="menuitemradio" aria-checked="${!mine && x.mine}" data-do="choose" data-laptop="${esc(x.id)}">${icon('laptop')}<span>${esc(x.name)}<small>${small(x.ready)}</small></span></button>`).join('') : `<button role="menuitemradio" aria-checked="${!mine}" data-do="laptop"${!box && mine ? ' disabled' : ''}>${icon('laptop')}<span>${DEVICE === 'laptop' ? 'Other laptop' : 'Laptop'}<small>${box ? small(there) : 'Not connected'}</small></span></button>`}<button role="menuitemradio" aria-checked="${mine}" data-do="phone">${icon(DEVICE)}<span>${This}</span></button><hr><button data-do="files">${icon('download')}Offline files</button>`;
  $('#where').append(menu); $('#who').setAttribute('aria-expanded', 'true');
}
document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('#who')) { closeMenu(); onlyCloses(e); } }, true); addEventListener('closemenus', () => menu && closeMenu());

function after() {
  if (page) drawWhere();
}
function drawWhere() {
  const mine = !!link.own, p = $('#projector'), wait = opening(), { list } = link, its = list.length > 1 && list.find(x => x.mine)?.name; $('#where').hidden = !state.show || wait; put($('#who'), `${icon(mine ? DEVICE : 'laptop')}<span>${mine ? This : esc(its || (DEVICE === 'laptop' ? 'Other laptop' : 'Laptop'))}</span>${icon('down')}`); p.hidden = mine || wait; $('#offlineKey').hidden = !mine;
  const x = projector(); if (!x) return; p.className = `link${x.bad ? ' bad' : ''}`; p.disabled = !x.can; put(p, `<i class="dot"></i><span class="t">${x.text}</span>`);
}
const jobs = { laptop: () => { closeMenu(); if (link.own) change('laptop'); }, phone: () => { closeMenu(); if (DEVICE === 'laptop') return here(); if (!link.own) change('phone'); }, projector: onProjector, closeMine: () => local.say('close'), useHall: () => page.ears.hall(true), keepHall: () => page.ears.hall(false), showOuts: () => page.ears.names(), noEars: () => page.ears.forget(), choose: b => { const { laptop } = b.dataset; closeMenu(); settled = Date.now() + 700; last = null; link.choose(laptop); if (link.own) change('laptop'); else page.draw(); }, files: () => { closeMenu(); page.drawers.open('offline'); }, who };
page = start(ctx, { warns, after, jobs }); own = new Own($('#own'), state);
if (ctx.keys) startKeyboard(ctx, page);
for (const t of ['pointerdown', 'keydown', 'scroll']) addEventListener(t, () => own.touch(), { passive: true }); document.addEventListener('click', keepOn); document.addEventListener('visibilitychange', keepOn);
link.addEventListener('status', () => { whoPlays(); moves(); page.draw(); }); own.addEventListener('status', page.draw); own.addEventListener('status', () => { const s = own.status; if (link.own && s?.song === 'endless') state.findLoops(s.trackId); }); state.addEventListener('change', () => { own.update(); page.draw(); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); state.findLoud(); });
const watch = () => { if (!link.own && document.visibilityState === 'visible' && link.status?.ready) link.order('watch', { asked: Date.now() }); }; setInterval(watch, 3000); document.addEventListener('visibilitychange', () => link.compare()); setInterval(() => { if (state.show) { state.tidy(); state.findShapes(); state.findLoud(); } }, 20000);
addEventListener('beforeunload', e => { if (state.busy && !state.busy.quiet || state.timer || page.editor.changed || link.own && link.status?.state === 'playing') e.preventDefault(); }); // the sound of a phone that plays by itself would stop
new KeepUp(state); page.draw(); document.body.dataset.app = 'phone';
keepNewest({ busy: () => busy() || state.making || state.timer || state.unsaved || own.on && own.busy, on: () => !link.own && (link.laptopReady || !link.room.open) }); // without a connection nobody knows whether the projector is on

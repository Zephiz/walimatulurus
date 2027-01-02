// The laptop page. It shows the whole show and sends orders to the projector window, which plays everything.
import { KeepUp } from './keep-up.js';
import { startKeyboard } from './keyboard.js';
import { Link } from './link.js';
import { timesThen } from './late.js';
import { NOT_HERE, isPick, isPlaceholder, partLength, partOf, runOf } from './logic.js';
import { line, start } from './main.js';
import { idleFor, keepNewest } from './newest.js';
import { startRelay } from './relay.js';
import { State } from './state.js';
import { $, ask, esc, icon, put } from './ui.js';

const link = new Link(), state = new State(link); let told = '', drag = false; // why the projector window didn't open, or that it opened on this display
const ctx = { phone: false, keys: true, state, link, own: null, get show() { return state.show; }, get s() { return link.on ? link.status : null; }, get can() { return !!this.s?.ready; }, position() { return this.s?.position ?? 0; }, bedAt() { return this.s?.bg?.at ?? 0; }, say: (order, extra) => !link.on && ['choose', 'cancel'].includes(order) ? stand(extra?.id, extra?.lend) : link.say(order, extra), place, stand };
// Where the show was when the projector window closed. The player wrote it down there, and goes on from the same place.
function place() { try { const w = JSON.parse(localStorage.getItem('wedding-show-where')); return w.show === state.show.id && Date.now() - w.when < 12 * 3600e3 ? w : null; } catch { return null; } }

// An item that is chosen before the projector is on stands ready, and the projector opens there. The place is written down where the player reads it when it opens. on: what was on when the projector closed stays known, so that it can still go on from its second. Without an id: a file that was chosen isn't next any more.
function stand(id, lend = null) {
  const w = place() || { show: state.show.id, run: runOf(state.show).id, on: null, lastId: null, doneIds: [], times: timesThen(state.show.id, null), when: Date.now() }, on = w.on || w.stood || null;
  if (!id) id = w.day || null; else if (isPick(id)) { if (!isPick(w.nextId)) w.day = w.on ? w.on.id : w.nextId; } else delete w.day;
  Object.assign(w, { on: on && (!id || on.id === id) ? on : null, stood: on, nextId: id, plan: id && !isPick(id) ? id : null, lent: [...(w.lent || []).filter(x => x.id !== lend?.id), ...(lend ? [lend] : [])].slice(-10) }); try { localStorage.setItem('wedding-show-where', JSON.stringify(w)); } catch { /* the disk is full: it stays as it was */ } page.draw();
}

// Another laptop has its projector on, and this one hasn't. This page follows it then as a remote device, the way a phone does: at once when it was just opened, and later as soon as nobody is in the middle of something here.
// Somebody who chose this laptop on purpose stays here, until its own projector was on.
const stays = () => { try { return sessionStorage.getItem('here') === 'yes'; } catch { return true; } };
const sending = () => !!link.relay?.saving || Object.values(state.show?.files || {}).some(f => !f.online && !isPlaceholder(f) && !state.away.has(f.id) && !state.missing.has(f.id)); // files that were added here go online from this page
const follow = async () => {
  if (sending() && await ask('Files from this laptop are still going online', [['yes', 'Follow anyway'], ['no', 'Stay here', 'mint']], [`<li class="warns">${icon('warn')}<span>They stop until this page is open again</span></li>`]) !== 'yes') return;
  try { sessionStorage.removeItem('here'); } catch { /* it asks again */ } location.assign('/phone.html');
};
const inUse = () => page.inUse || !!state.busy && !state.busy.quiet || !!state.timer || sending(), opened = performance.now(); let since = 0;
setInterval(() => {
  if (ctx.can && stays()) try { sessionStorage.removeItem('here'); } catch { /* it stays here */ }
  if (!link.relay?.online || !link.relay.other || link.on || stays()) return void (since = 0); const now = performance.now(); since ||= now; const first = since - opened < 4000;
  if (now - since > (first ? 1000 : 3000) && !inUse() && (first || idleFor() > 5000)) location.replace('/phone.html');
}, 500);

// A projector window from before the update holds the line to the phones and saves the show by its old rules, so this page takes the line from it. The same for another tab of this page that is from before.
const before = s => s.fades !== 2 || !s.stamp; let taken = false; link.addEventListener('status', () => { if (!taken && state.show && (link.on && link.status.ready && before(link.status) || link.relay && !(link.relay.knows >= 7))) { taken = true; startRelay(true); } });

const little = (job, text) => `<button class="little" data-${job}>${text}</button>`;
function warns() {
  const { show, s } = ctx, list = []; if (!show) return [line('Opening the show…', { bad: false, sign: 'clock' })];
  const others = link.relay?.others || [], theirs = x => x.name ? `“${esc(x.name)}”` : 'Another laptop';
  if (s?.unplugged && !s.twoScreens) list.push(line(`The projector is unplugged. ${others.length ? `${theirs(others[0])} has its projector on.` : 'Check its cable and the projector.'}`, { more: others.length ? little('do="over"', 'Follow it') : '' }));
  else if (s && !s.ready && (drag || !screen.isExtended)) list.push(line(screen.isExtended ? 'Drag the new window to the projector, then press “Fill the projector”.' : 'No second display found. To try it on this laptop, click the small window.', { bad: false, sign: 'laptop' }));
  else if (told && !s) list.push(line(esc(told), { sign: 'laptop' }));
  if (wants()) list.push(line(`Click anywhere on this page to ${s ? 'fill' : 'open'} the projector`, { sign: 'laptop' })); else if (s?.stuck === 'sound') list.push(line('Click once on the projector window to allow sound', { sign: 'laptop' }));
  if (s?.ready && before(s)) list.push(line('The projector window is from before the update. Close it and open it again.', { sign: 'laptop' }));
  const loud = s?.ready && (s.state === 'playing' || s.bed) ? others.filter(x => x.plays) : []; if (loud.length) list.push(line(loud.length > 1 ? `${loud.length + 1} projectors are playing: this one, ${loud.map(theirs).join(', ')}` : `${theirs(loud[0])} plays on its own projector at the same time`, { sign: 'laptop' }));
  if (others.length && !s) list.push(line(`${theirs(others[0])} has its projector on`, { bad: false, sign: 'laptop', more: little('do="follow"', 'Follow it') }));
  for (const [text, more] of ctx.ears.lines()) list.push(line(text, { more }));
  if (state.saveError) list.push(line(esc(state.saveError), { more: little('job="save"', 'Save again') }));
  if (link.relay?.full && !state.saveError) list.push(line('The laptop is full, so changes from the phones can’t be saved here. Delete files that Windows doesn’t need.'));
  const far = navigator.onLine ? [] : state.toDownload, bad = state.problems.filter(x => !far.length || x.text !== NOT_HERE), cut = state.problems.length - bad.length;
  if (cut) list.push(line(`<b>No internet</b>: ${cut === 1 ? '1 item isn’t' : `${cut} items aren’t`} on this laptop, so ${cut === 1 ? 'it' : 'they'} can’t play now`, { more: little('do="files"', `${icon('download')}Offline files`) }));
  if (bad.length) list.push(line(bad.length === 1 ? `<b>${esc(bad[0].part.name)}</b>: ${esc(bad[0].text)}` : `<b>${bad.length} items can’t play</b>: ${esc(bad.slice(0, 3).map(x => x.part.name).join(', '))}${bad.length > 3 ? ' and more' : ''}`, { more: show.lock ? '' : little(`open="${bad[0].part.id}"`, `${icon('pencil')}Open${bad.length > 1 ? ' the first' : ''}`) }));
  return list;
}
// The sign is only calm while the projector window fills its screen. That counts with one screen too: at the hall that means the laptop doesn't see the projector.
function projector() {
  const s = ctx.s, b = $('#projector'), good = s?.ready && s.fullscreen, text = !s ? 'Projector <span>off</span>' : s.ready && !good ? 'Put projector <span>back</span>' : 'Projector'; if (s?.ready) told = '';
  const left = state.toDownload.length, k = $('#offlineKey'); put(k, `${icon('download')}<span class="t">Offline <span>files</span></span>${left ? `<small class="tag">${left} left</small>` : ''}`); k.title = left ? `${left} ${left === 1 ? 'file isn’t' : 'files aren’t'} on this laptop yet` : '';
  b.className = `link${good ? '' : ' bad'}`; b.disabled = !!good; b.dataset.do = !s ? 'open' : s.ready ? 'putBack' : 'fill'; b.title = !s ? 'Open the projector' : s.ready ? '' : screen.isExtended ? 'Fill the projector' : 'Show the small window'; put(b, `${icon('laptop')}<span class="t">${text}</span><i class="dot"></i>`);
}
const opens = async () => { const how = await link.open(); drag = how === 'same'; if (how !== 'blocked') asked = 0; return how; };

// Somebody pressed Projector on a remote device. The browser of this laptop opens a window and fills a screen only after a click here, except when it was set up for it. So the next click or key on this page does it, whatever it was for.
// asked: until when this page waits for that click to open the window. fresh: until when a window that was opened like this still has to be filled.
let asked = 0, fresh = 0; const wants = () => !link.on ? Date.now() < asked : link.status.stuck === 'press';
async function fromAfar() {
  if (link.on || (await navigator.locks.query()).held.some(l => l.name === 'wedding-big-screen')) return;
  await navigator.locks.request('wedding-opens', { ifAvailable: true }, async mine => { // one tab of this page is enough
    if (!mine) return; if (await opens() === 'blocked') asked = Date.now() + 120000; else fresh = Date.now() + 15000; desk(); page.draw(); await new Promise(ok => setTimeout(ok, 3000));
  });
}
link.addEventListener('status', () => { if (link.on && Date.now() < fresh && !link.status.ready) { fresh = 0; link.say('putBack'); } });
// A window that fills a screen takes the keys to itself, so not while somebody is writing here.
const writes = el => !!el?.closest?.('input:not([type=range],[type=file]),textarea,select,label'), lend = () => { if (link.on && wants() && navigator.userActivation?.isActive !== false && performance.now() - lent > 1500 && !writes(document.activeElement)) { lent = performance.now(); link.fill(); } }; let lent = -9999;
for (const type of ['click', 'keydown']) addEventListener(type, e => {
  if (!wants() || !e.isTrusted || ['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || e.target.closest?.('[data-do=open],[data-do=fill],[data-do=putBack]') || writes(e.target) || writes(document.activeElement)) return;
  if (link.on) return lend(); asked = 0; opens().then(how => { if (how !== 'blocked') fresh = Date.now() + 15000; page.draw(); });
}, true);
link.addEventListener('status', () => navigator.userActivation?.isActive && lend()); // choosing a file or a folder counts as a click too, and only the browser knows when that is over

const jobs = {
  follow,
  // The cable went to another laptop, and this one follows it. Its own projector window closes, and with it the sound of this laptop.
  over: async () => {
    const s = link.status; if (link.on && (s.state === 'playing' || s.bed) && await ask('This laptop is still playing', [['yes', 'Stop it and follow', 'bad'], ['no', 'Cancel']]) !== 'yes') return;
    link.say('close'); for (let i = 0; i < 40 && link.on; i++) await new Promise(ok => setTimeout(ok, 100)); if (!link.on) follow();
  },
  open: async () => { const how = await opens(); told = how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.' : ''; page.draw(); },
  useHall: () => ctx.ears.hall(true), keepHall: () => ctx.ears.hall(false), showOuts: () => ctx.ears.names(), noEars: () => ctx.ears.forget(),
  files: () => page.drawers.open('offline'), fill: () => { if (!screen.isExtended) link.find()?.focus(); link.fill(); }, putBack: async () => { if (ctx.s?.unplugged && !ctx.s.twoScreens) { state.failures = [{ name: 'Projector', why: 'No second display found. Check the cable, then choose Extend in Windows (Windows key + P).' }]; return state.fire(); } if (await link.putBack() === false) { state.failures = [{ name: 'Projector', why: 'Click the projector window twice to fill the screen.' }]; state.fire(); } },
};
const page = start(ctx, { warns, jobs, after: v => v && projector() });

startKeyboard(ctx, page);

// ---- phones: what this window can do for them ----
const desk = () => link.tell({ to: 'relay', type: 'desk', desk: { folder: state.folder?.name ?? null, folderReady: state.folderReady, busy: state.busy, failures: state.failures, theirs: state.theirs && { changed: state.theirs.changed, parts: state.theirs.parts.length }, checked: state.checked || null, checkedAt: state.checkedAt || 0, stuck: Date.now() < asked ? 'popups' : '', cant: [...state.cant], away: state.toDownload.length, awaySize: state.toDownload.reduce((a, f) => a + f.size, 0) } });
let deskTimer = 0; const deskSoon = () => { deskTimer ||= setTimeout(() => { deskTimer = 0; desk(); }, 300); };
const forPhones = { desk, projector: fromAfar, typing: () => document.hasFocus() && writes(document.activeElement) && idleFor() < 4000 && link.say('typing'), checks: () => state.checks(), get: () => folderJob(() => state.get()), send: () => folderJob(() => state.send()), theirs: () => state.useTheirs(), download: () => state.busy && !state.busy.quiet || state.download(), mine: () => folderJob(() => state.send(true)), seen: () => { state.failures = []; state.fire(); } };
function folderJob(work) { if (state.folderReady) return work(); state.failures = [{ name: 'The shared folder', why: 'Press “Get new files” in Offline files once on the laptop, so the browser there allows it.' }]; state.fire(); }
link.addEventListener('job', ({ detail }) => forPhones[detail]?.()); link.addEventListener('changed', () => state.show && state.sync());
for (const t of ['online', 'offline']) addEventListener(t, () => state.show && state.look().then(() => state.fire()));
state.addEventListener('change', deskSoon); setInterval(desk, 20000);

link.addEventListener('status', () => { const s = link.status; if (s?.song === 'endless') state.findLoops(s.trackId); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); state.findLoud(); state.testFiles(); }); setInterval(() => { state.testFiles(); state.findShapes(); state.findLoud(); state.tidy(); }, 20000);
keepNewest({ busy: () => inUse() || link.relay?.making, on: () => link.on });
addEventListener('beforeunload', e => { if (state.busy && !state.busy.quiet || state.timer || page.editor.changed) { e.preventDefault(); state.save(); } });

page.draw(); await state.load(); new KeepUp(state); startRelay(); page.draw(); document.body.dataset.app = 'laptop';

// On the page that follows another laptop somebody chose to open the projector on this one. The browser wants a click for it, so it asks once the newest show is here. What the other laptop played on meanwhile counts too.
let open = null; try { open = sessionStorage.getItem('open'); sessionStorage.removeItem('open'); } catch { /* then it is opened with its button */ }
if (open) {
  const from = Date.now(); while (!link.relay?.merged && Date.now() - from < 5000) await new Promise(ok => setTimeout(ok, 100));
  if (!link.on && await ask('Open the projector on this laptop?', [['yes', 'Open it', 'go'], ['no', 'Not yet']]) === 'yes') {
    const w = place(), part = w?.plays && w.on && partOf(state.show, w.on.id); if (part) { w.on.at = Math.max(w.on.at, Math.min(partLength(part, state.show.files) - 2, w.on.at + (Date.now() - w.when) / 1000)); w.when = Date.now(); delete w.plays; try { localStorage.setItem('wedding-show-where', JSON.stringify(w)); } catch { /* it goes on from a little before */ } } jobs.open();
  }
}

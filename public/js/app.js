// The laptop page. It shows the whole show and sends orders to the projector window, which plays everything.
import './earlier.js';
import { KeepUp } from './keep-up.js';
import { startKeyboard } from './keyboard.js';
import { Link } from './link.js';
import { timesThen } from './late.js';
import { NOT_HERE, isPick, isPlaceholder, partLength, partOf, runOf } from './logic.js';
import { line, start } from './main.js';
import { idleFor, keepNewest, mayLeave } from './newest.js';
import { Opener, writes } from './opener.js';
import { startRelay } from './relay.js';
import { State } from './state.js';
import { dlJobs } from './tubedl.js';
import { $, ask, esc, icon, put } from './ui.js';

const link = new Link(), state = new State(link), opener = new Opener(link, () => { desk(); page.draw(); }); let told = ''; // why the projector window didn't open
const ctx = { phone: false, keys: true, state, link, own: null, get show() { return state.show; }, get s() { return link.on ? link.status : null; }, get can() { return !!this.s?.ready; }, position() { return this.s?.position ?? 0; }, bedAt() { return this.s?.bg?.at ?? 0; }, say: (order, extra) => !link.on && ['choose', 'cancel'].includes(order) ? stand(extra?.id, extra?.lend) : link.say(order, extra), place, stand };
// Where the show was when the projector window closed. The player wrote it down there, and goes on from the same place.
function place() { try { const w = JSON.parse(localStorage.getItem('where')); return w.show === state.show.id && Date.now() - w.when < 12 * 3600e3 ? w : null; } catch { return null; } }

// An item that is chosen before the projector is on stands ready, and the projector opens there. The place is written down where the player reads it when it opens. on: what was on when the projector closed stays known, so that it can still go on from its second. Without an id: a file that was chosen isn't next any more.
function stand(id, lend = null) {
  const w = place() || { show: state.show.id, run: runOf(state.show).id, on: null, lastId: null, doneIds: [], times: timesThen(state.show.id, null), when: Date.now() }, on = w.on || w.stood || null;
  if (!id) id = w.day || null; else if (isPick(id)) { if (!isPick(w.nextId)) w.day = w.on ? w.on.id : w.nextId; } else delete w.day;
  Object.assign(w, { on: on && (!id || on.id === id) ? on : null, stood: on, nextId: id, plan: id && !isPick(id) ? id : null, lent: [...(w.lent || []).filter(x => x.id !== lend?.id), ...(lend ? [lend] : [])].slice(-10) }); try { localStorage.setItem('where', JSON.stringify(w)); } catch { /* the disk is full: it stays as it was */ } page.draw();
}

// Another laptop has its projector on, and this one hasn't. This page follows it then as a remote device, the way a phone does: at once when it was just opened, and later as soon as nobody is in the middle of something here.
// Somebody who chose this laptop on purpose stays here, until its own projector was on.
const stays = () => { try { return sessionStorage.getItem('here') === 'yes'; } catch { return true; } };
const full = () => { try { return Date.now() < Number(sessionStorage.getItem('full')); } catch { return false; } }; // the page that follows got no connection a moment ago
const sending = () => !!link.relay?.saving || Object.values(state.show?.files || {}).some(f => !f.online && !isPlaceholder(f) && !state.away.has(f.id) && !state.missing.has(f.id)); // files that were added here go online from this page
const follow = async () => {
  if (sending() && await ask('Files from this laptop are still going online', [['yes', 'Follow anyway'], ['no', 'Stay here', 'mint']], [`<li class="warns">${icon('warn')}<span>They stop until this page is open again</span></li>`]) !== 'yes') return;
  try { sessionStorage.removeItem('here'); } catch { /* it asks again */ } mayLeave(true); location.assign('/phone.html');
};
const inUse = () => page.inUse || !!state.busy && !state.busy.quiet || !!state.timer || !!state.saveError || !!dlJobs.size || sending(), opened = performance.now(); let since = 0, beside = 0;
setInterval(() => {
  // Another laptop leads the show now, and the projector window of this one plays along with it (along.js). So this page follows that laptop too.
  if (link.on && link.status.along) { beside ||= performance.now(); if (performance.now() - beside > 800 && !inUse() && mayLeave()) { try { sessionStorage.removeItem('here'); } catch { /* it asks again */ } location.replace('/phone.html'); } return; } beside = 0;
  if (ctx.can && stays()) try { sessionStorage.removeItem('here'); } catch { /* it stays here */ }
  if (!link.relay?.online || !link.relay.other || link.on || stays() || full()) return void (since = 0); const now = performance.now(); since ||= now; const first = since - opened < 4000;
  if (now - since > (first ? 1000 : 3000) && !inUse() && (first || idleFor() > 5000) && mayLeave()) location.replace('/phone.html');
}, 500);

// A projector window from before the update holds the line to the phones and saves the show by its old rules, so this page takes the line from it. The same for another tab of this page that is from before.
const before = s => s.fades !== 2 || !s.stamp; let taken = false; link.addEventListener('status', () => { if (!taken && state.show && (link.on && link.status.ready && before(link.status) || link.relay && !(link.relay.knows >= 7))) { taken = true; startRelay(true); } });

const CLICK = 'Click once on the projector window to allow sound', little = (job, text) => `<button class="little" data-${job}>${text}</button>`;
function warns() {
  const { show, s } = ctx, list = []; if (!show) return [line('Opening the show…', { bad: false, sign: 'clock' })];
  const others = link.relay?.others || [], theirs = x => x.name ? `“${esc(x.name)}”` : 'Another laptop', there = onAlong();
  if (there && !screen.isExtended) list.push(line(`${theirs(there)} has the projector. The sound comes from this laptop.`, { bad: false, sign: 'laptop', more: little('do="handOver"', 'Hand over') }));
  else if (s?.unplugged && !s.twoScreens) list.push(line(`The projector is unplugged. ${others.length ? `${theirs(others[0])} has its projector on.` : 'Check its cable and the projector.'}`, { more: others.length ? little('do="over"', 'Follow it') : '' }));
  else if (s && !s.ready && (opener.drag || !screen.isExtended)) list.push(line(screen.isExtended ? 'Drag the new window to the projector, then press “Fill the projector”.' : 'No second display found. To try it on this laptop, click the small window.', { bad: false, sign: 'laptop' }));
  else if (told && !s) list.push(line(esc(told), { sign: 'laptop' }));
  if (opener.says) list.push(line(opener.says, { sign: 'laptop' })); if (there?.problem || there?.stuck === 'sound') list.push(line(`${theirs(there)}: ${esc(there.problem || CLICK)}`, { sign: 'laptop' }));
  if (s?.alone && !link.relay?.along?.some(x => x.name === s.alone)) list.push(line(`“${esc(s.alone)}” doesn’t answer, so this laptop goes on alone. If it still plays the sound, press there too.`, { sign: 'laptop' }));
  if (s?.ready && before(s)) list.push(line('The projector window is from before the update. Close it and open it again.', { sign: 'laptop' }));
  const loud = s?.ready && (s.state === 'playing' || s.bed) ? others.filter(x => x.plays) : []; if (loud.length) list.push(line(loud.length > 1 ? `${loud.length + 1} projectors are playing: this one, ${loud.map(theirs).join(', ')}` : `${theirs(loud[0])} plays on its own projector at the same time`, { sign: 'laptop' }));
  if (others.length && !s) list.push(line(`${theirs(others[0])} has its projector on`, { bad: false, sign: 'laptop', more: little('do="follow"', 'Follow it') }));
  for (const [text, more] of ctx.ears.lines()) list.push(line(text, { more }));
  if (link.relay?.signedOut && !link.relay.online) list.push(line('<a href="/login">Sign in again</a> to go online'));
  if (state.saveError) list.push(line(esc(state.saveError), { more: little('job="save"', 'Save again') }));
  if (link.relay?.full && !state.saveError) list.push(line('The laptop is full, so changes from the phones can’t be saved here. Delete files that Windows doesn’t need.'));
  const far = navigator.onLine ? [] : state.toDownload, bad = state.problems.filter(x => !far.length || x.text !== NOT_HERE), cut = state.problems.length - bad.length;
  if (cut) list.push(line(`<b>No internet</b>: ${cut === 1 ? '1 item isn’t' : `${cut} items aren’t`} on this laptop, so ${cut === 1 ? 'it' : 'they'} can’t play now`, { more: little('do="files"', `${icon('download')}Offline files`) }));
  if (bad.length) list.push(line(bad.length === 1 ? `<b>${esc(bad[0].part.name)}</b>: ${esc(bad[0].text)}` : `<b>${bad.length} items can’t play</b>: ${esc(bad.slice(0, 3).map(x => x.part.name).join(', '))}${bad.length > 3 ? ' and more' : ''}`, { more: show.lock ? '' : little(`open="${bad[0].part.id}"`, `${icon('pencil')}Open${bad.length > 1 ? ' the first' : ''}`) }));
  return list;
}
// Another laptop plays along with this one, and its projector shows it: the cable is there now.
const onAlong = () => link.on && link.relay?.along?.find(x => x.full) || null;
// The sign is only calm while the projector window fills its screen. That counts with one screen too: at the hall that means the laptop doesn't see the projector.
function projector() {
  const s = ctx.s, b = $('#projector'), good = s?.ready && (s.fullscreen || !!onAlong() && !screen.isExtended), text = !s ? 'Projector <span>off</span>' : s.ready && !good ? 'Put projector <span>back</span>' : 'Projector'; if (s?.ready) told = '';
  const left = state.toDownload.length, k = $('#offlineKey'); put(k, `${icon('download')}<span class="t">Offline <span>files</span></span>${left ? `<small class="tag">${left} left</small>` : ''}`); k.title = left ? `${left} ${left === 1 ? 'file isn’t' : 'files aren’t'} on this laptop yet` : '';
  b.className = `link${good ? '' : ' bad'}`; b.disabled = !!good; b.dataset.do = !s ? 'open' : s.ready ? 'putBack' : 'fill'; b.title = !s ? 'Open the projector' : s.ready ? '' : screen.isExtended ? 'Fill the projector' : 'Show the small window'; put(b, `${icon('laptop')}<span class="t">${text}</span><i class="dot"></i>`);
}

const jobs = {
  follow,
  // The cable went to another laptop that has a show of its own, and this one follows it. Its own projector window closes, and with it the sound of this laptop.
  over: async () => {
    const s = link.status; if (link.on && (s.state === 'playing' || s.bed) && await ask('This laptop is still playing', [['yes', 'Stop it and follow', 'bad'], ['no', 'Cancel']]) !== 'yes') return; closes();
  },
  // The other laptop plays along with this one already, so it simply goes on when the projector window here closes.
  handOver: async () => { const to = onAlong(); if (to && await ask(`Is the speaker cable in ${to.name ? `“${to.name}”` : 'the other laptop'} too?`, [['yes', 'Yes, hand over', 'go'], ['no', 'Not yet']], [...(to.stuck === 'sound' ? [`<li class="warns">${icon('warn')}<span>It has no sound yet. Click once on its projector window first</span></li>`] : []), `<li class="warns">${icon('warn')}<span>The sound of this laptop stops</span></li>`]) === 'yes') closes(); },
  open: async () => { const how = await opener.open(); told = how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.' : ''; page.draw(); },
  useHall: () => ctx.ears.hall(true), keepHall: () => ctx.ears.hall(false), showOuts: () => ctx.ears.names(), noEars: () => ctx.ears.forget(),
  files: () => page.drawers.open('offline'), fill: () => { if (!screen.isExtended) link.find()?.focus(); link.fill(); }, putBack: async () => { if (ctx.s?.unplugged && !ctx.s.twoScreens) { state.failures = [{ name: 'Projector', why: 'No second display found. Check the cable, then choose Extend in Windows (Windows key + P).' }]; return state.fire(); } if (await link.putBack() === false) { state.failures = [{ name: 'Projector', why: 'Click the projector window twice to fill the screen.' }]; state.fire(); } },
};
const closes = async () => { link.say('close'); for (let i = 0; i < 40 && link.on; i++) await new Promise(ok => setTimeout(ok, 100)); if (!link.on) follow(); };
const page = start(ctx, { warns, jobs, after: v => v && projector() });

startKeyboard(ctx, page);

// ---- phones: what this window can do for them ----
const desk = () => link.tell({ to: 'relay', type: 'desk', desk: { folder: state.folder?.name ?? null, folderReady: state.folderReady, busy: state.busy, failures: state.failures, theirs: state.theirs && { changed: state.theirs.changed, parts: state.theirs.parts.length }, checked: state.checked || null, checkedAt: state.checkedAt || 0, stuck: Date.now() < opener.asked ? 'popups' : '', cant: [...state.cant], away: state.toDownload.length, awaySize: state.toDownload.reduce((a, f) => a + f.size, 0) } });
let deskTimer = 0; const deskSoon = () => { deskTimer ||= setTimeout(() => { deskTimer = 0; desk(); }, 300); };
const forPhones = { desk, projector: () => opener.byItself(), typing: () => document.hasFocus() && writes(document.activeElement) && idleFor() < 4000 && link.say('typing'), checks: () => state.checks(), get: () => folderJob(() => state.get()), send: () => folderJob(() => state.send()), theirs: () => state.useTheirs(), download: () => state.busy && !state.busy.quiet || state.download(), mine: () => folderJob(() => state.send(true)), seen: () => { state.failures = []; state.fire(); } };
function folderJob(work) { if (state.folderReady) return work(); state.failures = [{ name: 'The shared folder', why: 'Press “Get new files” in Offline files once on the laptop, so the browser there allows it.' }]; state.fire(); }
link.addEventListener('job', ({ detail }) => forPhones[detail]?.()); link.addEventListener('changed', () => state.show && state.sync());
for (const t of ['online', 'offline']) addEventListener(t, () => state.show && state.look().then(() => state.fire()));
state.addEventListener('change', deskSoon); setInterval(desk, 20000);

link.addEventListener('status', () => { const s = link.status; if (s?.song === 'endless') state.findLoops(s.trackId); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); state.findLoud(); state.testFiles(); }); setInterval(() => { state.testFiles(); state.findShapes(); state.findLoud(); state.tidy(); }, 20000);
keepNewest({ busy: () => inUse() || link.relay?.making, on: () => link.on });
addEventListener('beforeunload', e => { if (state.busy && !state.busy.quiet || state.timer || page.editor.changed) { e.preventDefault(); state.save(); } });

page.draw(); await state.load(); new KeepUp(state); startRelay(); page.draw(); document.body.dataset.app = 'laptop';

// On the page that follows another laptop the projector was wanted on this one. It opens once the newest show is here, or the browser wants a click for it, and then it asks. What the other laptop played on meanwhile counts too.
let open = null; try { open = sessionStorage.getItem('open'); sessionStorage.removeItem('open'); } catch { /* then it is opened with its button */ }
if (open) {
  const from = Date.now(); while (!link.relay?.merged && Date.now() - from < 5000) await new Promise(ok => setTimeout(ok, 100));
  const w = place(), part = w?.plays && w.on && partOf(state.show, w.on.id), catchUp = () => {
    if (!part) return; const now = Date.now(), at = Math.max(w.on.at, Math.min(partLength(part, state.show.files) - 2, w.on.at + (now - w.when) / 1000)); try { localStorage.setItem('where', JSON.stringify({ ...w, on: { ...w.on, at }, when: now, plays: undefined })); } catch { /* it goes on from a little before */ }
  };
  if (!link.on) {
    opener.of = open === 'yes' ? null : open; catchUp(); if (await opener.open() !== 'blocked') opener.fresh = Date.now() + 15000;
    else if (await ask('Open the projector on this laptop?', [['yes', 'Open it', 'go'], ['no', 'Not yet']]) === 'yes') { catchUp(); jobs.open(); } page.draw();
  }
}

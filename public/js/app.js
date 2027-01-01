// The laptop page. It shows the whole show and sends orders to the projector window, which plays everything.
import { KEYS, stepOf } from './keys.js';
import { KeepUp } from './keep-up.js';
import { Link } from './link.js';
import { timesThen } from './late.js';
import { NOT_HERE, isPick, isPlaceholder, runOf, speechMost } from './logic.js';
import { line, start } from './main.js';
import { startRelay } from './relay.js';
import { State } from './state.js';
import { $, ask, esc, icon, put } from './ui.js';

const link = new Link(), state = new State(link); let told = '', drag = false; // why the projector window didn't open, or that it opened on this display
const ctx = { phone: false, state, link, own: null, get show() { return state.show; }, get s() { return link.on ? link.status : null; }, get can() { return !!this.s?.ready; }, position() { return this.s?.position ?? 0; }, bedAt() { return this.s?.bg?.at ?? 0; }, say: (order, extra) => !link.on && ['choose', 'cancel'].includes(order) ? stand(extra?.id, extra?.lend) : link.say(order, extra), place, stand };
// Where the show was when the projector window closed. The player wrote it down there, and goes on from the same place.
function place() { try { const w = JSON.parse(localStorage.getItem('wedding-show-where')); return w.show === state.show.id && Date.now() - w.when < 12 * 3600e3 ? w : null; } catch { return null; } }

// An item that is chosen before the projector is on stands ready, and the projector opens there. The place is written down where the player reads it when it opens. on: what was on when the projector closed stays known, so that it can still go on from its second. Without an id: a file that was chosen isn't next any more.
function stand(id, lend = null) {
  const w = place() || { show: state.show.id, run: runOf(state.show).id, on: null, lastId: null, doneIds: [], times: timesThen(state.show.id, null), when: Date.now() }, on = w.on || w.stood || null;
  if (!id) id = w.day || null; else if (isPick(id)) { if (!isPick(w.nextId)) w.day = w.on ? w.on.id : w.nextId; } else delete w.day;
  Object.assign(w, { on: on && (!id || on.id === id) ? on : null, stood: on, nextId: id, plan: id && !isPick(id) ? id : null, lent: [...(w.lent || []).filter(x => x.id !== lend?.id), ...(lend ? [lend] : [])].slice(-10) }); try { localStorage.setItem('wedding-show-where', JSON.stringify(w)); } catch { /* the disk is full: it stays as it was */ } page.draw();
}

// Another laptop is on the projector. A page that was just opened here follows it then, the way a phone does. Somebody who pressed "Use this laptop" stays here, so that a second laptop can take over.
const stays = () => { try { return sessionStorage.getItem('here') === 'yes'; } catch { return true; } };
const sending = () => !!link.relay?.saving || Object.values(state.show?.files || {}).some(f => !f.online && !isPlaceholder(f) && !state.away.has(f.id) && !state.missing.has(f.id)); // files that were added here go online from this page
const follow = async () => {
  if (sending() && await ask('Files from this laptop are still going online', [['yes', 'Follow anyway'], ['no', 'Stay here', 'mint']], [`<li class="warns">${icon('warn')}<span>They stop until this page is open again</span></li>`]) !== 'yes') return;
  try { sessionStorage.removeItem('here'); } catch { /* it asks again */ } location.assign('/phone.html');
};
// Only the initial answer can choose a different laptop. A later projector gets the manual Follow button.
function startup() {
  if (!link.relay?.online) return;
  link.removeEventListener('status', startup);
  setTimeout(() => {
    if (link.relay?.online && link.relay.other && !link.on && !stays() && !state.busy && !state.timer && !page.editor.mode && !sending()) location.replace('/phone.html');
  }, 1000);
}
link.addEventListener('status', startup);
setTimeout(() => link.removeEventListener('status', startup), 2500);

// A projector window from before the update holds the line to the phones and saves the show by its old rules, so this page takes the line from it. The same for another tab of this page that is from before.
const before = s => s.fades !== 2; let taken = false; link.addEventListener('status', () => { if (!taken && state.show && (link.on && link.status.ready && before(link.status) || link.relay && !(link.relay.knows >= 6))) { taken = true; startRelay(true); } });

const little = (job, text) => `<button class="little" data-${job}>${text}</button>`;
function warns() {
  const { show, s } = ctx, list = []; if (!show) return [line('Opening the show…', { bad: false, sign: 'clock' })];
  if (s?.unplugged && !s.twoScreens) list.push(line('The projector is unplugged. Check its cable and the projector.'));
  else if (s && !s.ready && (drag || !screen.isExtended)) list.push(line(screen.isExtended ? 'Drag the new window to the projector, then press “Fill the projector”.' : 'No second display found. To try it on this laptop, click the small window.', { bad: false, sign: 'laptop' }));
  else if (told && !s) list.push(line(esc(told), { sign: 'laptop' }));
  if (s?.ready && before(s)) list.push(line('The projector window is from before the update. Close it and open it again.', { sign: 'laptop' }));
  if (link.relay?.other && s?.ready) list.push(line('Two laptops have the projector on', { more: little('do="take"', 'Close the other one') }));
  if (link.relay?.other && !s) list.push(line('Another laptop is on the projector', { bad: false, sign: 'laptop', more: little('do="follow"', 'Follow it') }));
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
const jobs = {
  follow,
  // Only one laptop has the projector. When another one has it, it closes there, but only after a yes and when it could be opened here.
  take: () => link.tell({ to: 'relay', type: 'take' }),
  open: async () => {
    const move = link.relay?.other && !link.on; if (move && await ask('Move the projector to this laptop?', [['yes', 'Move it here', 'bad'], ['no', 'Cancel']], [`<li class="warns">${icon('warn')}<span>It closes on the other laptop</span></li>`]) !== 'yes') return;
    const how = await link.open(); if (move && how !== 'blocked') jobs.take(); // the window of this page doesn't hold the line yet, so this still goes out from here
    told = how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.' : ''; drag = how === 'same'; page.draw();
  },
  useHall: () => ctx.ears.hall(true), keepHall: () => ctx.ears.hall(false), showOuts: () => ctx.ears.names(), noEars: () => ctx.ears.forget(),
  files: () => page.drawers.open('offline'), fill: () => { if (!screen.isExtended) link.find()?.focus(); link.fill(); }, putBack: async () => { if (ctx.s?.unplugged && !ctx.s.twoScreens) { state.failures = [{ name: 'Projector', why: 'No second display found. Check the cable, then choose Extend in Windows (Windows key + P).' }]; return state.fire(); } if (await link.putBack() === false) { state.failures = [{ name: 'Projector', why: 'Click the projector window twice to fill the screen.' }]; state.fire(); } },
};
const page = start(ctx, { warns, jobs, after: v => v && projector() });

// ---- the keyboard, and a clicker ----
let wanted = null; const volume = step => { if (!ctx.can) return; if (ctx.s.bed && ctx.s.apart) return page.bedStep(step); if (ctx.s.muted) return step > 0 && page.turnSound(true); const low = ctx.s.quiet && !!ctx.s.master, was = low ? ctx.s.speech : link.status.master; wanted = Math.min(low ? speechMost(ctx.show) : 1, Math.max(0, Math.round((wanted ?? was) * 100 + step) / 100)); low ? page.talk(wanted) : link.say('master', { value: wanted }); clearTimeout(volume.timer); volume.timer = setTimeout(() => { wanted = null; }, 700); };
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !state.show || page.editor.dragging || $('dialog[open]')) return;
  if (e.target.matches?.('input:not([type=range]),textarea,select')) return;
  if (e.target.matches?.('input[type=range],[role=slider]') && /^(Arrow|Home|End|Page)/.test(e.key)) return; // they move the slider
  if (e.key === 'F5' && link.on) return e.preventDefault(); // a clicker's start button. Ctrl+R still opens the page again
  if (e.key === 'Escape' && $('#stage').classList.contains('whole')) return $('#less').click();
  if (page.drawers.on) return page.drawers.key(e); // it lies over the show, so its keys turn its own pages
  if (page.typed(e)) return; if (e.key === 'Escape' && page.escape()) return e.preventDefault();
  if (page.editor.mode === 'edit' && !/^Page/.test(e.key)) { if (e.key === ' ' && !e.target.matches?.('button,a,summary')) e.preventDefault(); return; } // somebody is writing: a key that missed its field never reaches the guests. A clicker still works
  if (['ArrowDown', 'ArrowUp'].includes(e.key) || /^[1-9]$/.test(e.key)) { // these only choose
    e.preventDefault(); const s = ctx.s, all = state.show.parts, parts = all.filter(p => !state.problem(p)).map(p => p.id); if (!s?.ready || !parts.length) return;
    const step = e.key === 'ArrowDown' ? 1 : -1, at = s.state === 'waiting' || s.chosen ? s.nextId : s.currentId, from = parts.indexOf(isPick(at) ? s.nextId : at); let to = from < 0 ? 0 : from + step; if (parts[to] === s.currentId) to += from < 0 ? 1 : step; // the one that plays is passed over
    const id = /^\d$/.test(e.key) ? parts.find(x => x === all[e.key - 1]?.id) : parts[to]; if (id && id !== s.currentId) ctx.say('choose', { id }); return;
  }
  if (['+', '=', '-'].includes(e.key)) { e.preventDefault(); return volume(e.key === '-' ? -stepOf('volume') : stepOf('volume')); }
  if (['<', ',', '>', '.'].includes(e.key)) { e.preventDefault(); return page.jump('<,'.includes(e.key) ? -stepOf('time') : stepOf('time')); }
  if (e.key === 'Enter' && document.activeElement?.matches('button,a,summary')) return; // someone is moving with Tab
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!order) return;
  if (page.v?.fresh && order === 'next') return e.preventDefault(); // somebody else has just chosen, so this press was meant for the same thing
  e.preventDefault(); const s = ctx.s, on = { black: !s?.black, quiet: !s?.quiet }[order]; if (!e.repeat) ctx.say(order, order === 'keep' ? { one: true, how: 'endless', ...(s && before(s) ? { on: !s.song } : {}) } : on === undefined ? {} : { on }); // holding a key down counts once
});
document.addEventListener('keyup', e => { if (e.key === ' ' && !e.target.matches?.('input,textarea') && !$('dialog[open]') && !page.drawers.on && page.editor.mode !== 'edit') e.preventDefault(); });

// ---- phones: what this window can do for them ----
const desk = () => link.tell({ to: 'relay', type: 'desk', desk: { folder: state.folder?.name ?? null, folderReady: state.folderReady, busy: state.busy, failures: state.failures, theirs: state.theirs && { changed: state.theirs.changed, parts: state.theirs.parts.length }, checked: state.checked || null, checkedAt: state.checkedAt || 0, cant: [...state.cant], away: state.toDownload.length, awaySize: state.toDownload.reduce((a, f) => a + f.size, 0) } });
let deskTimer = 0; const deskSoon = () => { deskTimer ||= setTimeout(() => { deskTimer = 0; desk(); }, 300); };
const forPhones = { desk, checks: () => state.checks(), get: () => folderJob(() => state.get()), send: () => folderJob(() => state.send()), theirs: () => state.useTheirs(), download: () => state.busy && !state.busy.quiet || state.download(), mine: () => folderJob(() => state.send(true)), seen: () => { state.failures = []; state.fire(); } };
function folderJob(work) { if (state.folderReady) return work(); state.failures = [{ name: 'The shared folder', why: 'Press “Get new files” in Offline files once on the laptop, so the browser there allows it.' }]; state.fire(); }
link.addEventListener('job', ({ detail }) => forPhones[detail]?.()); link.addEventListener('changed', () => state.show && state.sync());
for (const t of ['online', 'offline']) addEventListener(t, () => state.show && state.look().then(() => state.fire()));
state.addEventListener('change', deskSoon); setInterval(desk, 20000);

link.addEventListener('status', () => { const s = link.status; if (s?.song === 'endless') state.findLoops(s.trackId); }); state.addEventListener('change', () => { state.findLoops(); state.findShapes(); state.findLoud(); state.testFiles(); }); setInterval(() => { state.testFiles(); state.findShapes(); state.findLoud(); state.tidy(); }, 20000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('beforeunload', e => { if (state.busy && !state.busy.quiet || state.timer || page.editor.changed) { e.preventDefault(); state.save(); } });

page.draw(); await state.load(); new KeepUp(state); startRelay(); page.draw(); document.body.dataset.app = 'laptop';

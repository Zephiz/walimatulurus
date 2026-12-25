// The control window. It shows the running order and sends orders to the big screen window, which plays everything.
import { KEYS } from './keys.js';
import { KEYS_MOST, clock, dayTime, partOf } from './logic.js';
import { searchBox } from './lists.js';
import { Link } from './link.js';
import { State } from './state.js';
import { $ } from './ui.js';
import { drawHelp, drawShow, drawTop, openBig, pick, picks } from './show.js';
import { startPrepare } from './prepare.js';
import { drawCheck, openCheck, startCheck } from './check.js';
import { startRelay } from './relay.js';
import { startSettings } from './settings.js';

if (matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 600 && location.search !== '?laptop') location.replace('/phone.html');

const link = new Link(), state = new State(link);
const prepare = startPrepare(state, link); startCheck(state, link); startSettings(state, link);
const view = () => document.body.dataset.view;

function draw() {
  if (!state.show) return;
  drawTop(state, link);
  if (view() === 'show') drawShow(state, link);
  if (view() === 'prepare') prepare.draw();
  if (view() === 'check') drawCheck(state, link);
  drawHelp(link, !$('#help').hidden);
}
export function go(to) {
  document.body.dataset.view = to; if (to !== 'prepare') prepare.stopListening(); $('#where').textContent = { show: 'The show', prepare: 'Prepare the show', check: 'Check the show' }[to];
  for (const b of document.querySelectorAll('.views button')) b.dataset.go === to ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  history.replaceState(null, '', to === 'show' ? '/' + location.search : `${location.search || '/'}#${to}`);
  if (to === 'check') openCheck(state); draw();
}
function help(open = $('#help').hidden) {
  if (open && view() !== 'show') go('show');
  $('#help').hidden = !open; $('#helpKey').setAttribute('aria-expanded', String(open)); draw();
}

// ---- the lists, and the search in them ----
// The keys of the show belong to the show. So the search lets go of them by itself, after 6 seconds.
const finder = searchBox($('#find'), { idle: 6000, change: text => { pick.query = text; draw(); }, enter: () => { const id = picks(state.show).find(x => !state.problem(partOf(state.show, x))); if (id && link.on) link.say('choose', { id }); } }), field = finder.field;
function openList(list) { pick.list = list; pick.query = ''; finder.open(list); $('#lib').scrollTop = 0; if (!$('#help').hidden) help(false); else draw(); }

// ---- volume, with a press that can be held ----
let holding = null, wanted = null;
function volume(step) {
  if (!link.on) return;
  wanted = Math.min(1, Math.max(0, Math.round(((wanted ?? link.status.master) * 100 + step) / 5) * 5 / 100));
  link.say('master', { value: wanted }); clearTimeout(volume.timer); volume.timer = setTimeout(() => { wanted = null; }, 700);
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-volume]'); if (!b || b.disabled) return;
  const step = Number(b.dataset.volume); volume(step); clearInterval(holding);
  const from = Date.now(); holding = setInterval(() => Date.now() - from > 400 && volume(step), 150);
});
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => clearInterval(holding));

const jobs = {
  open: () => openBig(link).then(draw), fill: () => link.fill(),
  putBack: async () => { if (await link.putBack() === false) alertLine('Click the big screen window twice to fill the screen.'); },
};
export function alertLine(text) { state.failures = [{ name: 'Big screen', why: text }]; link.say('hello'); draw(); }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (e.detail) b.blur(); // Space must never press the button that was clicked last
  const d = b.dataset;
  if (d.go) { if (d.list) prepare.list(d.list); go(d.go); }
  else if (d.list && b.closest('#tabs')) openList(d.list);
  else if (d.key && b.closest('#tune')) state.setKey(d.of, Math.max(-KEYS_MOST, Math.min(KEYS_MOST, (state.show.files[d.of]?.key || 0) + Number(d.key))));
  else if (d.help !== undefined) help();
  else if (d.fix) { go('prepare'); prepare.open(d.fix); }
  else if (b.id === 'problem') { const p = state.problems[0]?.part; go('prepare'); if (p) prepare.open(p.id); }
  else if (d.auto) { const on = d.auto === 'on'; link.say('auto', { on }); if (link.status) link.status.autoplay = on; state.edit(show => { show.autoplay = on; }); }
  else if (d.bed) { const on = d.bed === 'on'; link.say('background', { on }); if (link.status) link.status.background = on; state.edit(show => { show.background = on; }); }
  else if (d.do) jobs[d.do]?.();
  else if (d.volume && !e.detail) volume(Number(d.volume));
  else if (d.say) link.say(d.say, d.extra ? JSON.parse(d.extra) : {});
});

document.addEventListener('keydown', e => {
  if (view() !== 'show' || e.ctrlKey || e.altKey || e.metaKey || !state.show || e.target === field) return;
  if (e.target.matches?.('#settings input') && /^(Arrow|Home|End)/.test(e.key)) return; // they move the slider
  if (e.key === 'Escape' && !$('#help').hidden) { help(false); return; }
  if (e.key === 'F5' && link.on) return e.preventDefault(); // a clicker's start button. Ctrl+R still opens the page again
  if (finder.back(e)) return;
  const s = link.on ? link.status : null, all = picks(state.show), parts = all.filter(id => !state.problem(partOf(state.show, id)));
  if (['ArrowDown', 'ArrowUp'].includes(e.key) || /^[1-9]$/.test(e.key)) { // these only choose
    e.preventDefault(); if (!s || !parts.length) return;
    const step = e.key === 'ArrowDown' ? 1 : -1, from = parts.indexOf(s.state === 'waiting' || s.chosen ? s.nextId : s.currentId); let to = from < 0 ? 0 : from + step; if (parts[to] === s.currentId) to += from < 0 ? 1 : step; // the one that plays is passed over
    const id = /^\d$/.test(e.key) ? parts.find(x => x === all[e.key - 1]) : parts[to];
    if (id && id !== s.currentId) link.say('choose', { id });
    return;
  }
  if (['+', '=', '-'].includes(e.key)) { e.preventDefault(); return volume(e.key === '-' ? -5 : 5); }
  if (e.key === 'Enter' && document.activeElement?.matches('button,a')) return; // someone is moving with Tab
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!order) return;
  e.preventDefault(); // holding a key down counts once
  if (!e.repeat) link.say(order);
});
document.addEventListener('keyup', e => { if (e.key === ' ' && view() === 'show') e.preventDefault(); });

// ---- phones: what this window can do for them ----
const desk = () => link.tell({ to: 'relay', type: 'desk', desk: { folder: state.folder?.name ?? null, folderReady: state.folderReady, busy: state.busy, failures: state.failures, theirs: state.theirs && { changed: state.theirs.changed, parts: state.theirs.parts.length }, checked: state.checked || null, cant: [...state.cant], away: state.toDownload.length, awaySize: state.toDownload.reduce((a, f) => a + f.size, 0) } });
let deskTimer = 0; const deskSoon = () => { deskTimer ||= setTimeout(() => { deskTimer = 0; desk(); }, 300); };
const forPhones = { desk, checks: () => state.checks(), get: () => folderJob(() => state.get()), send: () => folderJob(() => state.send()), theirs: () => state.useTheirs(), download: () => state.busy || state.download(), mine: () => folderJob(() => state.send(true)), seen: () => { state.failures = []; state.fire(); } };
function folderJob(work) { if (state.folderReady) return work(); state.failures = [{ name: 'The shared folder', why: 'Press Get new files once on the laptop, so the browser there allows it.' }]; state.fire(); }
link.addEventListener('job', ({ detail }) => forPhones[detail]?.()); link.addEventListener('changed', () => state.show && state.sync());
for (const t of ['online', 'offline']) addEventListener(t, () => state.show && state.look().then(() => state.fire()));
state.addEventListener('change', deskSoon); setInterval(desk, 20000);

state.addEventListener('change', () => state.findLoops()); state.addEventListener('change', () => state.testFiles()); setInterval(() => { state.testFiles(); state.tidy(); }, 20000); state.addEventListener('change', draw); link.addEventListener('status', draw);
link.addEventListener('picture', () => { const i = $('#seen'); i.src = link.picture; i.hidden = false; });
const tick = () => { const now = new Date(); $('#clock').textContent = dayTime(now.toTimeString().slice(0, 5)); if (!now.getSeconds()) draw(); }; tick(); setInterval(tick, 1000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('beforeunload', e => { if (state.busy || state.timer) { e.preventDefault(); state.save(); } });

openList('day'); await state.load(); startRelay();
const first = location.hash.slice(1); go(['prepare', 'check'].includes(first) ? first : state.show.parts.length ? 'show' : 'prepare');
document.body.dataset.app = clock(0);

// The control window. It shows the running order and sends orders to the big screen window, which plays everything.
import { KEYS } from './keys.js';
import { clock } from './logic.js';
import { Link } from './link.js';
import { State } from './state.js';
import { $ } from './ui.js';
import { drawHelp, drawShow, drawTop, openBig } from './show.js';
import { startPrepare } from './prepare.js';
import { drawCheck, startCheck } from './check.js';

if (matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 600 && location.search !== '?laptop') location.replace('/phone.html');

const link = new Link(), state = new State(link);
const prepare = startPrepare(state, link); startCheck(state, link);
const view = () => document.body.dataset.view;

function draw() {
  if (!state.show) return;
  drawTop(state, link);
  if (view() === 'show') drawShow(state, link);
  if (view() === 'prepare') prepare.draw();
  if (view() === 'check') drawCheck(state, link);
  if (!$('#help').hidden) drawHelp(link);
}
export function go(to) {
  document.body.dataset.view = to; if (to !== 'prepare') prepare.stopListening();
  for (const b of document.querySelectorAll('.views button')) b.dataset.go === to ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  history.replaceState(null, '', to === 'show' ? '/' + location.search : `${location.search || '/'}#${to}`);
  if (to === 'check') state.checks(); draw();
}
function help(open = $('#help').hidden) {
  if (open && view() !== 'show') go('show');
  $('#help').hidden = !open; $('#helpKey').setAttribute('aria-expanded', String(open)); draw();
}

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
  if (d.go) go(d.go);
  else if (d.help !== undefined) help();
  else if (d.fix) { go('prepare'); prepare.open(d.fix); }
  else if (b.id === 'problem') { const p = state.problems[0]?.part; go('prepare'); if (p) prepare.open(p.id); }
  else if (d.auto) { const on = d.auto === 'on'; link.say('auto', { on }); state.edit(show => { show.auto = on; }); if (link.status) link.status.auto = on; draw(); }
  else if (d.do) jobs[d.do]?.();
  else if (d.volume && !e.detail) volume(Number(d.volume));
  else if (d.say) link.say(d.say, d.extra ? JSON.parse(d.extra) : {});
});

document.addEventListener('keydown', e => {
  if (view() !== 'show' || e.ctrlKey || e.altKey || e.metaKey || !state.show) return;
  if (e.key === 'Escape' && !$('#help').hidden) { help(false); return; }
  const s = link.on ? link.status : null, parts = state.show.parts.filter(p => !state.problem(p));
  if (['ArrowDown', 'ArrowUp'].includes(e.key) || /^[1-9]$/.test(e.key)) { // these only choose
    e.preventDefault(); if (!s || !parts.length) return;
    let p;
    if (/^\d$/.test(e.key)) p = parts.find(x => x === state.show.parts[e.key - 1]);
    else { const i = parts.findIndex(x => x.id === (s.nextId ?? s.currentId)); p = parts[Math.max(0, Math.min(parts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; }
    if (p && p.id !== s.currentId) link.say('choose', { id: p.id });
    return;
  }
  if (['+', '=', '-'].includes(e.key)) { e.preventDefault(); return volume(e.key === '-' ? -5 : 5); }
  if (e.key === 'Enter' && document.activeElement?.matches('button,a')) return; // someone is moving with Tab
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!order) return;
  e.preventDefault(); // holding a key down counts once
  if (!e.repeat) link.say(order);
});
document.addEventListener('keyup', e => { if (e.key === ' ' && view() === 'show') e.preventDefault(); });

state.addEventListener('change', draw); link.addEventListener('status', draw);
link.addEventListener('picture', () => { const i = $('#seen'); i.src = link.picture; i.hidden = false; });
const tick = () => { $('#clock').textContent = new Date().toTimeString().slice(0, 5); }; tick(); setInterval(tick, 1000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
addEventListener('beforeunload', e => { if (state.busy || state.timer) { e.preventDefault(); state.save(); } });

await state.load();
const first = location.hash.slice(1); go(['prepare', 'check'].includes(first) ? first : state.show.parts.length ? 'show' : 'prepare');
document.body.dataset.app = clock(0);

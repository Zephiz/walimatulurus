// The phone page. It can do what the laptop page can do. The laptop does the playing and keeps the files.
import { askDoor, doorHtml } from './door.js';
import { BACKUP, clock, dayTime, endless, fileSize, partLength, planned, repeats } from './logic.js';
import { PLAN } from './plan.js';
import { startPrepare } from './prepare.js';
import { RemoteLink, RemoteState } from './remote.js';
import { $, esc, icon, put, what, words } from './ui.js';

const link = new RemoteLink(), state = new RemoteState(link), prepare = startPrepare(state, link);
const view = () => document.body.dataset.view;
let wake = null; // the phone stays on while someone is using it
async function keepOn() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* it may go dark */ } }

const lapt = () => !!link.box && link.room.open;
const key = (cls, order, sign, text, small = '', more = '') => `<button class="key ${cls}" data-order="${order}" ${more}>${sign ? icon(sign) : ''}<span>${text}${small ? `<small>${small}</small>` : ''}</span></button>`;

function draw() {
  const { box, status: s } = link, { show } = state, now = Date.now(), sent = link.sent, on = link.room.open || !!show, can = !!box && link.room.open && link.allowed && !!s?.ready;
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 3000 && now - sent.at < 9000), line = $('#line');
  let says = link.signedOut && !link.room.open ? '<a href="/login">Sign in again</a> to control the show.' : !link.room.open ? 'No connection. Trying again. The show on the laptop carries on.'
    : !show ? 'Opening the show…' : !box ? view() === 'prepare' ? '' : 'The laptop isn’t connected. You can still prepare. To play, open this software on the laptop.' : !box.allowed ? 'Phone control is turned off on the laptop.' : lost ? 'The laptop didn’t answer. Press it on the laptop.'
    : s?.problem ? esc(s.problem.text) : s?.unplugged && !s.twoScreens ? 'The big screen is unplugged. Check its cable and the projector.' : view() === 'show' && !s ? 'On the laptop, press “Open the big screen”. Only the laptop can do that.' : view() === 'show' && !s.ready ? 'On the laptop, finish opening the big screen.' : '';
  if (!says && s?.note) says = esc(s.note);
  line.className = says ? 'bad' : ''; put(line, says ? `${icon('warn')} ${says}` : !box ? `${icon('tick')} Saved online. The laptop isn’t connected, and that’s fine here` : `${icon('tick')} Connected to the laptop${link.laptops.size > 1 ? `. ${link.laptops.size} laptops are on, this is the one that plays` : ''}`);
  document.body.classList.toggle('away', !on || !show);
  for (const b of document.querySelectorAll('nav button')) b.dataset.go === view() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  drawNow(s, show, can);
  if (!show || !on) { put($('#rest'), '<p class="foot">Everything shows here as soon as this phone is connected.</p>'); return; }
  if (view() === 'show') drawRest(s, show, can);
  if (view() === 'prepare') prepare.draw();
  if (view() === 'check') drawCheck(s);
}

function drawNow(s, show, can) {
  const box = $('#now'); box.hidden = !s || !show; if (box.hidden) { put($('#main'), ''); return; }
  const get = id => id === BACKUP ? show.backup : show.parts.find(p => p.id === id), live = s.state !== 'waiting', fading = !live && s.fading;
  const part = get(live ? s.currentId : fading ? fading.id : s.nextId ?? s.lastId), next = get(s.nextId), chosen = live && s.chosen, end = !live && !fading && !s.nextId;
  const at = live ? link.position : fading ? fading.position : 0, length = live ? s.length : part ? partLength(part, show.files) : 0;
  box.className = live ? s.state : fading ? 'playing' : 'waiting'; box.style.setProperty('--p', length ? (at / length).toFixed(4) : 0);
  words($('#state'), end ? 'Finished' : fading ? 'Fading out' : { playing: 'Playing now', paused: 'PAUSED', waiting: 'Ready. Not playing yet.' }[s.state]);
  words($('#name'), end ? show.parts.length ? 'That was the last part' : 'No parts yet' : part?.name || ''); words($('#left'), end || !part ? '' : clock(s.endless ? s.played : length - at));
  words($('#then'), s.black ? 'The screen is black for the guests' : s.quiet ? 'Quieter, for a speech' : s.endless ? `Endless. It plays until you go on. ${part?.note || ''}` : s.keep ? 'It repeats until you go on' : [!live && planned(part), part?.note].filter(Boolean).join('. '));
  const dis = x => can && !x ? '' : 'disabled';
  const first = fading ? key('big', 'keepPlaying', 'play', 'Keep playing', '', dis()) : s.state === 'playing' ? key('big', 'pause', 'pause', 'Pause', '', dis()) : s.state === 'paused' ? key('big', 'resume', 'play', 'Play', '', dis())
    : key('big', 'play', 'play', end ? 'Nothing left' : `Play ${esc(part?.name)}`, '', `data-id="${s.nextId}" ${dis(end || s.justEnded)}`);
  put($('#main'), view() !== 'show' ? (live ? first : '') : first + (!live ? '' : chosen ? `<div class="pair">${key('go', 'play', 'play', `Play ${esc(next?.name)}`, 'Guests don’t have it yet', `data-id="${s.nextId}" ${dis()}`)}${key('', 'cancel', '', 'Cancel', '', dis())}</div>`
    : key('', 'choose', '', `Next: ${esc(next?.name || 'nothing')}`, next ? 'Press to choose it' : '', `data-id="${s.nextId}" ${dis(!next)}`)));
}

function drawRest(s, show, can) {
  const live = !!s && s.state !== 'waiting', fading = s && !live && s.fading, dis = x => can && !x ? '' : 'disabled', volume = Math.round((s?.master ?? 0.8) * 100), auto = s ? s.auto : show.auto;
  const undo = s?.undo && !fading && (s.undo.id === BACKUP || state.part(s.undo.id)) ? s.undo : null, current = s?.currentId === BACKUP ? show.backup : state.part(s?.currentId);
  put($('#rest'), `<div class="grid">${key('', 'quiet', '', 'Quieter for speech', '', `aria-pressed="${!!s?.quiet}" ${dis(!live)}`)}${key('', 'backup', 'music', 'Backup music', '', `aria-pressed="${s?.currentId === BACKUP}" ${dis(!show.backup.songs.length || s?.currentId === BACKUP)}`)}
    ${key('', 'fadeOut', 'fade', 'Fade out', 'then stop', dis(!live))}${key('dark', 'black', 'black', s?.black ? 'Show picture' : 'Black screen', '', `aria-pressed="${!!s?.black}" ${dis()}`)}
    ${undo ? `<div class="full">${key('', 'goBack', 'back', `Back to ${esc(undo.name)}`, `at ${clock(undo.at)}`, dis())}</div>` : ''}
    <div class="vol full"><button class="key" data-volume="-5" aria-label="Quieter" ${dis()}>${icon('minus')}</button>Volume ${volume}%<button class="key" data-volume="5" aria-label="Louder" ${dis()}>${icon('plus')}</button></div>
    ${key('', 'keep', 'repeat', current && endless(current) ? 'Endless already' : current && repeats(current) ? 'Repeats already' : 'Keep repeating', '', `aria-pressed="${!!s?.keep}" ${dis(!live || !current || repeats(current))}`)}
    <button class="key" data-auto aria-pressed="${auto}"><span>Automatic ${auto ? 'on' : 'off'}<small>${auto ? 'Parts can follow by themselves' : 'Nothing starts by itself'}</small></span></button></div>
    ${s?.ready ? `<h2>What guests see now</h2><div class="seen">${link.picture ? '<img id="seen" alt="What guests see now">' : ''}</div>` : ''}
    <h2>Parts of the day. Press one to choose it.</h2><ol class="parts">${show.parts.map((p, i) => {
      const on = live && p.id === s.currentId, picked = p.id === s?.nextId && (s.chosen || !live), wrong = state.problem(p), done = s?.doneIds.includes(p.id);
      return `<li><button data-order="choose" data-id="${p.id}" class="${on ? 'on' : picked ? 'chosen' : done ? 'done' : ''}" ${dis(on || wrong)}><i>${i + 1}</i><b>${esc(p.name)}</b><time>${clock(partLength(p, show.files))}</time><small class="${wrong ? 'bad' : ''}">${esc(on ? 'Playing now' : wrong || (picked && live ? 'Chosen. Press Play above.' : done ? 'Played' : [dayTime(p.time), p.note || what(p)].filter(Boolean).join('. ')))}</small></button></li>`;
    }).join('')}</ol><p class="foot">The laptop plays everything. If the phone loses its connection, the show carries on.</p>`);
  const seen = $('#seen'); if (seen && seen.src !== link.picture) seen.src = link.picture;
}

function drawCheck(s) {
  const list = state.checked || [], bad = list.filter(x => !x.ok), playing = s && s.state !== 'waiting';
  put($('#check'), `<h2>Check before the show</h2><p class="verdict">${!list.length ? 'Press Check now to look at the laptop.' : bad.length ? `${bad.length} thing${bad.length > 1 ? 's' : ''} to fix on the laptop` : 'Everything on this list is ready'}</p>
    <ul class="checks">${list.map(x => `<li class="${x.ok ? '' : 'bad'}">${icon(x.ok ? 'tick' : 'warn')}<span>${esc(x.text)}</span></li>`).join('')}</ul>
    <div class="grid"><button class="key go" data-check${lapt() ? '' : ' disabled'}>${icon('tick')}<span>Check now</span></button>${key('', 'testSound', 'music', 'Test sound', '', s?.ready ? '' : 'disabled')}<div class="full">${key('', 'startOver', 'up', 'Start from the top', 'Clears the “Played” marks after a rehearsal', s?.ready && !playing ? '' : 'disabled')}</div></div>
    ${state.desk?.away ? `<h2>Files on the laptop</h2><div class="grid"><button class="key full" data-download>${icon('add')}<span>Download all for offline<small>To the laptop. ${state.desk.away} file${state.desk.away > 1 ? 's' : ''}, ${fileSize(state.desk.awaySize)}</small></span></button><button class="key" data-low="full" aria-pressed="${!state.desk.low}"><span>Stream in full quality</span></button><button class="key" data-low="low" aria-pressed="${!!state.desk.low}"><span>Stream in lower quality</span></button></div>` : ''}
    ${doorHtml('h2', 'key')}
    <p class="foot">Three things need a click on the laptop itself: opening the big screen, choosing the shared folder, and saving to a USB stick. The browser doesn’t allow them from a phone.</p>
    <h2>If something goes wrong</h2>${[PLAN[1], PLAN[0], PLAN[2]].map(g => `<section class="plan"><h3>${g.group}</h3>${g.rows.map(r => `<details><summary>${r.what}</summary><p><b>${r.do}</b> ${r.self}</p></details>`).join('')}</section>`).join('')}`);
}

function go(to) { document.body.dataset.view = to; scrollTo(0, 0); if (to === 'check') askDoor(draw); if (to === 'check' && !state.checked && lapt()) state.checks(); draw(); }
let wanted = null;
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; keepOn(); const d = b.dataset;
  if (d.go) return go(d.go);
  if (d.door !== undefined) return askDoor(draw, true);
  if (d.check !== undefined) return state.checks();
  if (d.auto !== undefined) { const on = !(link.status ? link.status.auto : state.show.auto); link.say('auto', { on }); state.edit(show => { show.auto = on; }); if (link.status) link.status.auto = on; return draw(); }
  if (d.low) { state.desk.low = d.low === 'low'; state.job(d.low); return draw(); }
  if (d.download !== undefined) return state.download();
  if (d.volume) { wanted = Math.min(1, Math.max(0, Math.round(((wanted ?? link.status.master) * 100 + Number(d.volume)) / 5) * 5 / 100)); clearTimeout(go.timer); go.timer = setTimeout(() => { wanted = null; }, 900); link.status.master = wanted; return link.say('master', { value: wanted }); }
  if (d.order) { link.say(d.order, d.id ? { id: d.id } : {}); if (d.order === 'choose') scrollTo({ top: 0, behavior: 'smooth' }); }
});
link.addEventListener('status', draw); state.addEventListener('change', draw); state.addEventListener('change', () => state.findLoops());
const watch = () => { if (document.visibilityState === 'visible' && view() === 'show' && link.status?.ready) link.order('watch'); }; setInterval(watch, 3000);
addEventListener('beforeunload', e => { if (state.busy || state.timer) e.preventDefault(); });
draw(); document.body.dataset.app = 'phone';
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data !== 'new-version') return; const go = () => state.busy || state.making || state.timer || document.activeElement?.matches('input') ? setTimeout(go, 2000) : location.reload(); go(); });
}

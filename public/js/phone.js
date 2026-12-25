// The phone page: it sends presses to the laptop through the internet. The laptop does the playing.
import { BACKUP, clock } from './logic.js';
import { Room } from './room.js';
import { $, esc, icon, put, words } from './ui.js';

const laptops = new Map(); // more than one laptop can be on: the second one is the spare
let room = null, mine = null, sent = null, signedOut = false, quietFor = 0;
const say = (order, extra = {}) => {
  if (!mine || !room.send({ order, laptop: mine, ...extra })) return void (sent = { failed: true, at: Date.now() });
  sent = { at: Date.now() }; navigator.vibrate?.(15); keepOn(); draw();
};
let wake = null; // the phone stays on while someone is using it
async function keepOn() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* it may go dark */ } }

const key = (cls, order, sign, text, small = '', more = '') => `<button class="key ${cls}" data-order="${order}" ${more}>${sign ? icon(sign) : ''}<span>${text}${small ? `<small>${small}</small>` : ''}</span></button>`;

function draw() {
  const now = Date.now(), all = [...laptops].filter(([, x]) => now - x.heard < 7000);
  if (!all.some(([id]) => id === mine)) mine = (all.find(([, x]) => x.status.state === 'playing') || all[0])?.[0] ?? null;
  const box = laptops.get(mine), s = box?.status;
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 2500 && now - sent.at < 9000);
  const line = $('#line');
  const says = signedOut ? '<a href="/login">Sign in again</a> to control the show.' : !room.open ? 'No connection. Trying again. The show on the laptop carries on.' : !s ? 'The laptop isn’t connected. On the laptop, open the big screen and check its internet.'
    : !box.allowed ? 'Phone control is turned off on the laptop.' : !box.ready ? 'The big screen on the laptop isn’t started yet.' : lost ? 'The laptop didn’t answer. Press it on the laptop.' : s.problem ? esc(s.problem.text) : '';
  line.className = says ? 'bad' : ''; put(line, says ? `${icon('warn')} ${says}` : `${icon('tick')} Connected to the laptop${all.length > 1 ? ` (${all.length} laptops are on)` : ''}`);
  const can = !!s && room.open && box.allowed && box.ready;
  $('#now').hidden = !s; if (!s) { put($('#main'), ''); put($('#rest'), `<p class="foot">Pause, black screen and the other buttons show here as soon as the laptop is connected.</p>`); return; }

  const get = id => id === BACKUP ? { id, name: 'Backup music', length: s.length } : box.parts.find(p => p.id === id), live = s.state !== 'waiting', fading = !live && s.fading;
  const part = get(live ? s.currentId : fading ? fading.id : s.nextId ?? s.lastId), next = get(s.nextId), chosen = live && s.chosen;
  const at = live ? Math.min(s.length, s.position + (s.state === 'playing' ? (now - box.heard) / 1000 : 0)) : fading ? fading.position : 0, length = live ? s.length : part?.length || 0;
  const end = !live && !fading && !s.nextId;
  $('#now').className = live ? s.state : fading ? 'playing' : 'waiting'; $('#now').style.setProperty('--p', length ? (at / length).toFixed(4) : 0);
  words($('#state'), end ? 'Finished' : fading ? 'Fading out' : { playing: 'Playing now', paused: 'PAUSED', waiting: 'Ready. Not playing yet.' }[s.state]);
  words($('#name'), end ? 'That was the last part' : part?.name || 'No parts yet'); words($('#left'), end || !part ? '' : clock(length - at));
  words($('#then'), s.black ? 'The screen is black for the guests' : s.quiet ? 'Quieter, for a speech' : part?.note || '');
  const dis = x => can && !x ? '' : 'disabled';
  put($('#main'), (fading ? key('big', 'keepPlaying', 'play', 'Keep playing', '', dis()) : s.state === 'playing' ? key('big', 'pause', 'pause', 'Pause', '', dis()) : s.state === 'paused' ? key('big', 'resume', 'play', 'Play', '', dis())
    : key('big', 'play', 'play', end ? 'Nothing left' : `Play ${esc(part?.name)}`, '', `data-id="${s.nextId}" ${dis(end || s.justEnded)}`))
    + (!live ? '' : chosen ? `<div class="two">${key('go', 'play', 'play', `Play ${esc(next?.name)}`, 'Guests don’t have it yet', `data-id="${s.nextId}" ${dis()}`)}${key('', 'cancel', '', 'Cancel', '', dis())}</div>` : key('', 'choose', '', `Next: ${esc(next?.name || 'nothing')}`, next ? 'Press to choose it' : '', `data-id="${s.nextId}" ${dis(!next)}`)));
  const volume = Math.round(s.master * 100);
  put($('#rest'), `<div class="grid">${key('', 'quiet', '', 'Quieter for speech', '', `aria-pressed="${s.quiet}" ${dis(!live)}`)}${key('', 'backup', 'music', 'Backup music', '', `aria-pressed="${part?.id === BACKUP}" ${dis(!box.backup || part?.id === BACKUP)}`)}
    ${key('', 'fadeOut', 'fade', 'Fade out', 'then stop', dis(!live))}${key('dark', 'black', 'black', s.black ? 'Show picture' : 'Black screen', '', `aria-pressed="${s.black}" ${dis()}`)}
    ${s.undo && !fading && get(s.undo.id) ? `<div style="grid-column:1/-1">${key('', 'goBack', 'back', `Back to ${esc(s.undo.name)}`, `at ${clock(s.undo.at)}`, dis())}</div>` : ''}
    <div class="vol"><button class="key" data-volume="-5" aria-label="Quieter" ${dis()}>${icon('minus')}</button>Volume ${volume}%<button class="key" data-volume="5" aria-label="Louder" ${dis()}>${icon('plus')}</button></div></div>
    <h2>Parts of the day. Press one to choose it.</h2><ol>${box.parts.map((p, i) => {
      const on = live && p.id === s.currentId, picked = p.id === s.nextId && (chosen || !live);
      return `<li><button data-order="choose" data-id="${p.id}" class="${on ? 'on' : picked ? 'chosen' : s.doneIds.includes(p.id) ? 'done' : ''}" ${dis(on || p.problem)}><i>${i + 1}</i><b>${esc(p.name)}</b><time>${clock(p.length)}</time><small class="${p.problem ? 'bad' : ''}">${esc(on ? 'Playing now' : p.problem || (picked ? 'Chosen. Press Play above.' : s.doneIds.includes(p.id) ? 'Played' : p.note || ''))}</small></button></li>`;
    }).join('')}</ol><p class="foot">The videos stay on the laptop. This phone only sends your presses. <a href="/?laptop">Open the laptop page</a></p>`);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.volume) { const s = laptops.get(mine)?.status; if (s) { s.master = Math.min(1, Math.max(0, Math.round((s.master * 100 + Number(b.dataset.volume)) / 5) * 5 / 100)); say('master', { value: s.master }); } return; }
  if (b.dataset.order) say(b.dataset.order, b.dataset.id ? { id: b.dataset.id } : {});
  if (b.dataset.order === 'choose') scrollTo({ top: 0, behavior: 'smooth' });
});
// A lost sign-in and lost internet look the same to the live line, so ask the front door which one it is.
async function why() {
  if (room.open) { signedOut = false; quietFor = 0; return; }
  if (++quietFor % 4 !== 1) return;
  try { signedOut = (await fetch('/files.json', { cache: 'no-store' })).status === 401; } catch { signedOut = false; }
}
room = new Room('phone');
room.addEventListener('change', () => { if (!room.open) laptops.clear(); draw(); });
room.addEventListener('message', ({ detail }) => {
  if (detail.type === 'state') { laptops.set(detail.laptop, { ...detail, heard: Date.now() }); if (sent && !sent.failed) sent = null; }
  if (detail.type === 'gone') laptops.delete(detail.laptop);
  draw();
});
setInterval(() => { why(); draw(); }, 500);
draw(); document.body.dataset.app = 'phone';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

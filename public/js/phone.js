// The phone page. It can do what the laptop page can do. With a laptop on, that one plays for the guests. Without one, the phone plays by itself.
import { askDoor, doorHtml, doorNews, watchDoor } from './door.js';
import { KEYS_MOST, clock, dayTime, endless, fileSize, isPick, keyText, partLength, partOf, planned, repeats, tracksOf } from './logic.js';
import { drawList, drawTabs, nameOf, searchBox } from './lists.js';
import { Own } from './own.js';
import { PLAN } from './plan.js';
import { startPrepare } from './prepare.js';
import { RemoteLink, RemoteState } from './remote.js';
import { startSettings } from './settings.js';
import { $, ending, esc, guestsHave, icon, put, tile, what, words } from './ui.js';

const link = new RemoteLink(), state = new RemoteState(link), own = new Own($('#own'), state), prepare = startPrepare(state, link); startSettings(state, link);
const view = () => document.body.dataset.view;
let wake = null; // the phone stays on while someone is using it
async function keepOn() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* it may go dark */ } }

const pick = { list: 'day', query: '' }, finder = searchBox($('#find'), { change: text => { pick.query = text; draw(); } });
function openList(list) { pick.list = list; pick.query = ''; finder.open(list); draw(); }
const lapt = () => !!link.box && link.room.open;

// ---- who plays: the laptop, or this phone ----
// A phone that has followed a laptop changes over only when somebody asks for it. So a press that was meant for the guests never plays something here.
// It is written down with the place where the laptop was, because a phone often opens the page again by itself.
const KEEP = 6 * 3600e3, opened = Date.now(); let followed = false, last = null, settled = 0, noted = 0, stays = false; // stays: somebody asked for this phone, so only somebody can end it
try { const was = JSON.parse(localStorage.getItem('followed')); if (opened - was.at < KEEP) { followed = true; last = was.last; } } catch { /* it never followed one */ }
function follow() {
  followed = true; const s = link.box?.status; if (!s?.ready || !state.show) return; const on = s.state !== 'waiting' && partOf(state.show, s.currentId);
  last = { on: on ? { id: on.id, at: Math.max(0, link.position - 1), name: on.name } : s.undo, nextId: s.nextId, lastId: on && !isPick(on.id) ? on.id : s.doneIds?.filter(id => !isPick(id)).at(-1) ?? null, doneIds: s.doneIds, master: s.master, when: Date.now(), show: state.show.id };
  if (Date.now() - noted > 1000) { noted = Date.now(); try { localStorage.setItem('followed', JSON.stringify({ at: noted, last })); } catch { /* the phone is full */ } }
}
function change(to, asked = false) {
  stays = to === 'phone' && asked; if (stays && link.laptopReady) own.used = true;
  settled = link.status ? Date.now() + 700 : 0; link.own = to === 'phone' ? own : null; // a press that was on its way to the other one doesn't count
  if (link.own) { followed = false; localStorage.removeItem('followed'); own.start(last); last = null; } else { followed = true; own.stop(); link.order('hello'); } draw();
}
// In the first moments it isn't clear yet who plays. The lists come after that, so they never move away under a finger.
const opening = () => !link.status && !link.signedOut && !followed && Date.now() - opened < 6000, asked = () => link.room.open && Date.now() - link.openedAt > 1000;
function whoPlays() {
  if (!state.show) { if (Date.now() - opened > 3000 && !link.room.open && !link.signedOut) state.load(); return; }
  if (link.own) { const busy = own.busy; if (link.laptopReady && !busy && !(stays && own.used)) change('laptop'); else own.update(); } else if (link.laptopReady) follow(); else if (!followed && (asked() || Date.now() - opened > 2500)) change('phone');
}
const key = (cls, order, sign, text, small = '', more = '') => `<button class="key ${cls}" data-order="${order}" ${more}>${sign ? icon(sign) : ''}<span>${text}${small ? `<small>${small}</small>` : ''}</span></button>`;

function draw() {
  const { box, status: s } = link, mine = !!link.own, show = mine ? own.show : state.show, now = Date.now(), sent = mine ? null : link.sent, on = link.room.open || !!show, can = mine ? !!s : !!box && link.room.open && link.allowed && !!s?.ready;
  const lost = sent && (sent.failed ? now - sent.at < 6000 : now - sent.at > 3000 && now - sent.at < 9000), line = $('#line');
  let says = link.signedOut && !link.room.open ? '<a href="/login">Sign in again</a> to control the show.' : !link.room.open ? 'No connection. Trying again.'
    : !show ? 'Opening the show…' : mine ? s?.problem ? esc(s.problem.text) : '' : !box ? view() === 'prepare' || opening() ? '' : 'The laptop isn’t connected' : !box.allowed ? 'Phone control is turned off on the laptop.' : lost ? 'The laptop didn’t answer. Press it on the laptop.'
    : s && !('background' in s) ? 'The laptop has an older version. In Check there, press “Get the newest version”.' : s?.problem ? esc(s.problem.text) : s?.unplugged && !s.twoScreens ? 'The big screen is unplugged. Check its cable and the projector.' : view() === 'show' && !s ? 'On the laptop, press “Open the big screen”.' : view() === 'show' && !s.ready ? 'On the laptop, finish opening the big screen.' : '';
  if (!says && s?.note) says = esc(s.note);
  const offer = mine && link.laptopReady, take = '<button class="small" data-side="laptop">Control the laptop</button>'; line.className = says ? 'bad' : offer ? 'offer' : ''; put(line, says ? `${icon('warn')} <span>${says}</span>${offer ? take : ''}` : offer ? `${icon('black')} The laptop is on ${take}` : view() === 'show' && opening() ? 'Opening the show…' : mine && view() !== 'prepare' ? !box ? 'The laptop isn’t connected' : !box.allowed ? 'Phone control is turned off on the laptop' : 'The big screen isn’t open on the laptop' : !box || mine ? `${icon('tick')} Saved` : `${icon('tick')} Connected to the laptop${link.laptops.size > 1 ? `. ${link.laptops.size} laptops are on` : ''}${link.others.length ? '<button class="small" data-other>Use the other one</button>' : ''}`);
  document.body.classList.toggle('away', !on || !show);
  for (const b of document.querySelectorAll('nav button')) b.dataset.go === view() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  drawNow(s, show, can);
  const gone = !show || !on || opening(); $('#day').hidden = gone; if (gone) { put($('#rest'), ''); return; }
  if (view() === 'show') drawRest(s, show, can);
  if (view() === 'prepare') prepare.draw();
  if (view() === 'check') drawCheck(s);
}

function drawNow(s, show, can) {
  const box = $('#now'); box.hidden = !s || !show; document.body.classList.toggle('docked', !box.hidden && (view() === 'show' || s.state !== 'waiting')); if (box.hidden) { put($('#main'), ''); return; }
  const get = id => partOf(show, id) || (s.gone && s.gone.id === id ? s.gone : undefined), live = s.state !== 'waiting', fading = !live && s.fading;
  const listed = get(live ? s.currentId : fading ? fading.id : s.nextId ?? s.lastId), part = live && listed && s.shows ? { ...listed, ...s.shows } : listed, next = get(s.nextId), chosen = live && s.chosen, end = !live && !fading && !s.nextId;
  const at = live ? link.position : fading ? fading.position : 0, length = live ? s.length : part ? partLength(part, show.files) : 0, line = live && !s.endless && length, i = show.parts.indexOf(listed), photo = part?.list === 'photos';
  box.className = `panel ${live ? s.state : fading ? 'playing' : 'waiting'}`; document.body.style.setProperty('--p', line ? (at / length).toFixed(4) : 0);
  $('#state').className = `state ${live ? s.state === 'paused' ? 'white' : 'live' : fading ? 'live' : end ? '' : 'ready'}`;
  words($('#state'), end ? 'Finished' : fading ? 'Fading out' : { playing: 'Playing now', paused: 'PAUSED', waiting: 'Ready' }[s.state]);
  words($('#name'), end ? show.parts.length ? 'That was the last part' : 'No parts yet' : part?.name || ''); words($('#left'), end || !part || photo ? '' : clock(s.endless ? s.played : length - at));
  words($('#then'), s.quiet ? 'Quieter, for a speech' : s.endless ? ['Endless', part?.note].filter(Boolean).join(' · ') : s.keep ? 'Repeats' : [i >= 0 ? `Part ${i + 1}` : part && isPick(part.id) && `From ${nameOf(part.list)}`, part && !end && (photo ? 'One photo' : what(part)), !live && planned(part), part?.note].filter(Boolean).join(' · '));
  $('#seek').classList.toggle('none', !line); words($('#nowAt'), line ? clock(at) : ''); words($('#nowLong'), line ? clock(length) : '');
  const dark = !fading && (!s.ready || s.black || !show.restPicture && !s.still && (!live || part?.kind === 'music' && !part.picture)); put($('#blank'), !dark ? '' : icon(s.black || !live ? 'black' : 'music'));
  $('#own').hidden = !link.own; $('#weak').hidden = !s.weak; words($('#cap'), link.own ? 'On this phone' : fading ? 'Fading out for the guests' : !s.ready ? 'Not started yet' : guestsHave(s, part, show));
  words($('#dockName'), live || fading ? part?.name || '' : ''); words($('#dockLeft'), live ? clock(s.endless ? s.played : length - at) : '');
  const dis = x => can && !x ? '' : 'disabled';
  const first = fading ? key('big', 'keepPlaying', 'play', 'Keep playing', '', dis()) : s.state === 'playing' ? key('big', 'pause', 'pause', 'Pause', '', dis()) : s.state === 'paused' ? key('big', 'resume', 'play', 'Play', chosen ? esc(part?.name) : '', dis())
    : key('big', 'play', photo ? 'photos' : 'play', end ? 'Nothing left' : `${photo ? 'Show' : 'Play'} ${esc(part?.name)}`, '', `data-id="${s.nextId}" ${dis(end || s.justEnded)}`);
  put($('#main'), view() !== 'show' ? (live ? first : '') : first + (!live ? '' : chosen ? `${key('go', 'play', next?.list === 'photos' ? 'photos' : 'play', next?.list === 'photos' ? 'Show' : 'Play', esc(next?.name), `data-id="${s.nextId}" ${dis()}`)}<button class="key x" data-order="cancel" aria-label="Cancel, don’t play it" ${dis()}>${icon('close')}</button>`
    : key('', 'choose', '', 'Next', esc(next?.name || 'Nothing after this'), `data-id="${s.nextId}" ${dis(!next)}`)));
  $('#main').className = !live || view() !== 'show' ? 'one' : chosen ? 'three' : 'two-keys';
}

function drawRest(s, show, can) {
  const live = !!s && s.state !== 'waiting', fading = s && !live && s.fading, dis = x => can && !x ? '' : 'disabled', volume = Math.round((s?.master ?? 0.8) * 100), auto = s ? s.autoplay : show.autoplay, soft = s ? s.background : show.background;
  const undo = s?.undo && !fading && partOf(show, s.undo.id) ? s.undo : null, current = partOf(show, s?.currentId) || s?.gone || null, coming = live ? current : partOf(show, s?.nextId), still = s?.still, old = s && !('background' in s), fixed = link.own && own.fixed; // fixed: only the buttons on the side of an iPhone make it louder. old: the laptop doesn't know the new things yet
  const song = coming && !fading && show.files[live ? s.trackId : tracksOf(coming)[0]], tuned = !old && song && (song.type === 'song' && coming.kind === 'music' || song.karaoke || song.key), k = song?.key || 0;
  const controls = !s ? `<section class="panel controls"><div class="grid"><button class="key full" data-side="phone">${icon('phone')}<span>Play on this phone</span></button></div></section>` : `<section class="panel controls" aria-label="Controls"><div class="grid">${undo ? `<div class="full">${key('', 'goBack', 'back', `Back to ${esc(undo.name)}`, `at ${clock(undo.at)}`, dis())}</div>` : ''}${still ? `<div class="full">${key('', 'photoAway', 'close', 'Take the photo away', esc(s.still.name), dis())}</div>` : ''}
    ${tuned ? `<div class="vol full"><button data-key="-1" data-of="${song.id}" aria-label="Lower key" ${dis(k <= -KEYS_MOST)}>${icon('minus')}</button><output>Key ${keyText(k)}<small>${live ? '' : 'for '}${esc(coming.name)}</small></output><button data-key="1" data-of="${song.id}" aria-label="Higher key" ${dis(k >= KEYS_MOST)}>${icon('plus')}</button></div>` : ''}
    ${key('', 'fadeOut', 'fade', 'Fade out', !live && s?.bed ? 'the background music' : 'then stop', dis(!live && !s?.bed))}${key('dark', 'black', 'black', s?.black ? 'Show picture' : 'Black screen', '', `aria-pressed="${!!s?.black}" ${dis()}`)}
    ${fixed ? '' : key('', 'quiet', 'down', 'Quieter for speech', '', `aria-pressed="${!!s?.quiet}" ${dis(!live && !s?.bed)}`)}${key(fixed ? 'full' : '', 'backup', 'music', 'Background music', s?.bed ? 'stop it' : 'play it now', `aria-pressed="${!!s?.bed}" ${dis(!s?.bed && !state.soft.length)}`)}
    ${key('', 'keep', 'repeat', current && endless(current) ? 'Endless already' : current && repeats(current) ? 'Repeats already' : 'Keep repeating', '', `aria-pressed="${!!s?.keep}" ${dis(!live || !current || repeats(current))}`).replace('class="key ', 'class="key full ')}
    <button class="key" data-auto aria-pressed="${!!auto}"${old ? ' disabled' : ''}><span>Autoplay ${auto ? 'on' : 'off'}</span></button>
    <button class="key" data-bed aria-pressed="${!!soft}"${old ? ' disabled' : ''}><span>Background music ${soft ? 'on' : 'off'}<small>${soft && !show.backup.songs.length ? 'no song yet' : 'after each part'}</small></span></button>
    ${fixed ? '' : `<div class="vol full"><button data-volume="-5" aria-label="Quieter" ${dis()}>${icon('minus')}</button><output>Volume ${volume}%</output><button data-volume="5" aria-label="Louder" ${dis()}>${icon('plus')}</button></div>`}</div></section>`;
  put($('#rest'), controls); drawTabs($('#tabs'), show, pick.list); const day = pick.list === 'day'; $('#list').hidden = !day; $('#lib').hidden = $('#find').hidden = day;
  if (day) put($('#list'), show.parts.map((p, i) => {
      const on = live && p.id === s.currentId, picked = p.id === s?.nextId && (s.chosen || !live), white = picked && live, wrong = state.problem(p), done = s?.doneIds.includes(p.id), after = show.parts[i + 1], [, says] = ending(p, auto && after && !after.wait && !state.problem(after) ? after : null);
      const small = on ? '' : wrong ? `${icon('warn')} ${esc(wrong)}` : white ? '<b>Chosen</b>' : '';
      return `<div class="row${on ? ' live' : white ? ' white' : ''}${done && !on && !white ? ' gone' : ''}${wrong ? ' broken' : ''}"${on ? ' aria-current="true"' : ''}><span class="no">${i + 1}</span>${tile(p, show.files)}<span class="words"><button class="pick" data-order="choose" data-id="${p.id}" ${dis(on || wrong)}>${esc(p.name)}</button><small>${small || [p.time ? `<b>${dayTime(p.time)}</b>` : '', auto && p.wait ? '<b class="waits">Waits for you</b>' : '', what(p), esc(says), esc(p.note)].filter(Boolean).join(' · ')}</small></span>
        <span class="end">${on ? `<span class="state live">${s.state === 'paused' ? 'Paused' : 'Now'}</span>` : picked && !live && s?.ready ? '<span class="state ready">Next</span>' : done ? icon('tick') : ''}<time>${clock(partLength(p, show.files))}</time></span></div>`;
    }).join(''));
  else drawList($('#lib'), { show, which: pick.list, query: pick.query, s, wrong: id => state.problem(partOf(show, id)), press: (id, { on, white, bad }) => `data-order="choose" data-id="${id}" ${dis(old || on || white || bad)}`, none: `<button class="plain" data-go="prepare" data-list="${pick.list}">Add in Prepare</button>` });
  const seen = $('#seen'); seen.hidden = !!link.own || !link.picture || !s?.ready; if (link.picture && seen.src !== link.picture) seen.src = link.picture;
}

function drawCheck(s) {
  const list = state.checked || [], bad = list.filter(x => !x.ok), playing = s && s.state !== 'waiting', keys = `<div class="grid">${key('', 'testSound', 'music', 'Test sound', '', s?.ready ? '' : 'disabled')}${key('', 'startOver', 'up', 'Start from the top', '', s?.ready && !playing ? '' : 'disabled')}</div>`;
  put($('#check'), `<section class="panel"><div class="bar"><h2>The laptop</h2><button class="solid" data-check${lapt() ? '' : ' disabled'}>Check now</button></div><div class="inside"><p class="verdict">${!list.length ? 'Not checked yet' : bad.length ? `${bad.length} thing${bad.length > 1 ? 's' : ''} to fix on the laptop` : 'Everything on this list is ready'}</p>
    <ul class="checks">${list.map(x => `<li class="${x.ok ? '' : 'bad'}">${icon(x.ok ? 'tick' : 'warn')}<span>${esc(x.text)}</span></li>`).join('')}</ul>
    ${link.own ? '' : keys}</div></section>
    ${link.own || s?.ready ? `<section class="panel"><div class="bar"><h2>This phone</h2></div><div class="inside">${link.own ? keys : `<div class="grid"><button class="key full" data-side="phone">${icon('phone')}<span>Play on this phone</span></button></div>`}</div></section>` : ''}
    ${state.desk?.away ? `<section class="panel"><div class="bar"><h2>Files on the laptop</h2></div><div class="inside"><p>${state.desk.away} file${state.desk.away > 1 ? 's play' : ' plays'} from the internet there.</p><button class="solid wide" data-download>${icon('add')}Download all, ${fileSize(state.desk.awaySize)}</button></div></section>` : ''}
    ${doorNews() ? `<section class="panel"><div class="bar"><h2>Signing in</h2></div><div class="inside">${doorHtml('')}</div></section>` : ''}
    <section class="panel plan"><div class="bar"><h2>If something goes wrong</h2></div><div class="inside">${[PLAN[1], PLAN[0], PLAN[2]].map(g => `<h3>${g.group}</h3>${g.rows.map(r => `<details><summary>${r.what}</summary><p><b>${r.do}</b> ${r.self}</p></details>`).join('')}`).join('')}</div></section>`);
}

function go(to) { document.body.dataset.view = to; scrollTo(0, 0); if (to !== 'prepare') prepare.stopListening(); if (to === 'check') askDoor(draw); if (to === 'check' && !state.checked && lapt()) state.checks(); draw(); }
let wanted = null; for (const t of ['pointerdown', 'keydown', 'scroll']) addEventListener(t, () => own.touch(), { passive: true });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; keepOn(); const d = b.dataset;
  if (d.go) { if (d.list) prepare.list(d.list); return go(d.go); }
  if (d.list && b.closest('#tabs')) return openList(d.list);
  if (d.other !== undefined) return link.other(); if (d.side) return change(d.side, true);
  if (Date.now() < settled && (d.order || d.key || d.volume)) return;
  if (d.key && b.closest('#rest')) { const value = Math.max(-KEYS_MOST, Math.min(KEYS_MOST, ((link.own || state).show.files[d.of]?.key || 0) + Number(d.key))); return link.own ? link.say('key', { id: d.of, value }) : state.setKey(d.of, value); }
  if (d.door !== undefined) return askDoor(draw, true);
  if (d.check !== undefined) return state.checks();
  if (d.auto !== undefined) { const on = !(link.status ? link.status.autoplay : state.show.autoplay); link.say('auto', { on }); if (link.own) return; if (link.status) link.status.autoplay = on; return state.edit(show => { show.autoplay = on; }); }
  if (d.bed !== undefined) { const on = !(link.status ? link.status.background : state.show.background); link.say('background', { on }); if (link.own) return; if (link.status) link.status.background = on; return state.edit(show => { show.background = on; }); }
  if (d.download !== undefined) return state.job('download');
  if (d.volume) { wanted = Math.min(1, Math.max(0, Math.round(((wanted ?? link.status.master) * 100 + Number(d.volume)) / 5) * 5 / 100)); clearTimeout(go.timer); go.timer = setTimeout(() => { wanted = null; }, 900); link.status.master = wanted; return link.say('master', { value: wanted }); }
  if (d.order) link.say(d.order, d.id ? { id: d.id } : {});
});
link.addEventListener('status', () => { whoPlays(); draw(); }); own.addEventListener('status', draw); state.addEventListener('change', () => { own.update(); draw(); }); state.addEventListener('change', () => state.findLoops());
const watch = () => { if (!link.own && document.visibilityState === 'visible' && view() === 'show' && link.status?.ready) link.order('watch'); }; setInterval(watch, 3000); setInterval(() => state.show && state.tidy(), 20000);
addEventListener('beforeunload', e => { if (state.busy || state.timer) e.preventDefault(); });
new IntersectionObserver(([e]) => document.body.classList.toggle('past', !e.isIntersecting)).observe($('#now .bar')); // the name moves down to the buttons when it has scrolled away
draw(); document.body.dataset.app = 'phone'; watchDoor(() => view() === 'check', draw);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', ({ data }) => { if (data !== 'new-version') return; const go = () => state.busy || state.making || state.timer || own.on && own.busy || document.activeElement?.matches('input') ? setTimeout(go, 2000) : location.reload(); go(); });
}

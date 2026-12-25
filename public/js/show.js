// The Show screen: what guests get now, what is next, and the few buttons that change it.
import { BACKUP, after, clock, dayTime, endAction, endless, newPart, partLength, planned, repeats } from './logic.js';
import { PLAN } from './plan.js';
import { $, ending, esc, guestsHave, icon, kbd, put, tile, what, words } from './ui.js';

const act = (order, extra) => `data-say="${order}"${extra ? ` data-extra="${esc(JSON.stringify(extra))}"` : ''}`;
const lower = t => t[0].toLowerCase() + t.slice(1);
let told = ''; // what happened when the big screen window was opened
let shown = ''; // the row the list last moved to by itself

export function drawShow(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, parts = show.parts, files = show.files;
  const auto = s ? s.auto : show.auto, bad = new Map(state.problems.map(x => [x.part.id, x.text]));
  const get = id => id === BACKUP ? show.backup : parts.find(p => p.id === id) || (s?.gone?.id && s.gone.id === id ? s.gone : id && id === s?.currentId ? { ...newPart('music', 'This part'), id } : null); // gone: it was removed while it plays
  const live = !!s && s.state !== 'waiting', fading = !live && s?.fading || null;
  const good = parts.find(p => !bad.has(p.id));
  const mode = !parts.length ? 'empty' : !s ? 'off' : !s.ready ? 'setup' : live ? s.state : fading ? 'fading' : s.justEnded ? 'ended' : s.nextId ? 'waiting' : 'finished';
  const part = live ? get(s.currentId) : fading ? get(fading.id) : get(s ? s.nextId ?? s.lastId : good?.id) || good || parts[0] || null;
  const chosen = live && s.chosen ? get(s.nextId) : null;
  const next = live ? get(s.nextId) : null;
  // Backup music isn't in the order, so the list stays at the part before it.
  const openAt = part?.id === BACKUP ? parts.findIndex(p => p.id === s.lastId) + 0.5 : parts.indexOf(part);
  const done = new Set(s?.doneIds || []), undo = s && !fading && s.undo && get(s.undo.id) ? s.undo : null;

  // ---- the list ----
  const list = $('#list');
  put(list, parts.map((p, i) => {
    const wrong = bad.get(p.id), on = live && p === part, white = p === chosen, was = done.has(p.id), skipped = !was && !on && !white && i < openAt, [sign, says] = ending(p, parts[i + 1], auto);
    const side = on ? `<span class="state live">${s.state === 'paused' ? 'Paused' : 'Playing now'}</span>` : white ? `<button class="small" ${act('cancel')}>Cancel ${kbd('Esc')}</button>` : wrong ? `<button class="small" data-fix="${p.id}">Fix in Prepare</button>`
      : p === next && !chosen ? '<span class="state ready">Next</span>' : was ? `<span class="state quiet">${icon('tick')}Played</span>` : skipped ? '<span class="state quiet">Not played</span>' : '';
    const small = white ? '<b>Chosen. Guests don’t see or hear it yet.</b>' : wrong ? `${icon('warn')} ${esc(wrong)}` : [p.time ? `<b>${dayTime(p.time)}</b>` : '', what(p), esc(says), esc(p.note)].filter(Boolean).join(' · ');
    return `<div class="row${on ? ' live' : white ? ' white' : ''}${was && !white && !on ? ' gone' : ''}${wrong ? ' broken' : ''}" data-row="${p.id}"${on ? ' aria-current="true"' : ''}><span class="no">${i + 1}</span>${tile(p, files)}
      <span class="words"><button class="pick" ${on || white ? 'disabled' : wrong ? `data-fix="${p.id}"` : act('choose', { id: p.id })} title="${esc(p.name)}">${esc(p.name)}</button><small title="${esc(p.note)}">${small}</small></span>
      <span class="end">${side}<time>${clock(partLength(p, files))}</time></span></div>`;
  }).join(''));
  words($('#tip'), parts.length > 1 && s?.ready ? chosen ? `Press Play ${chosen.name} when it is time.` : 'Press a part to choose it. Guests notice nothing until you press Play.' : '');
  // The list follows the show: the part that matters now stays in view.
  const focusOn = chosen?.id || part?.id || ''; if (focusOn !== shown && $('#help').hidden) { shown = focusOn; const r = focusOn && list.querySelector(`[data-row="${CSS.escape(focusOn)}"]`); if (r) { const h = r.offsetHeight + 3; list.scrollTop = Math.max(r.offsetTop + 2 * h - list.clientHeight, Math.min(list.scrollTop, r.offsetTop - h)); } }

  // ---- the open part ----
  const now = $('#now'), length = part ? (live ? s.length : partLength(part, files)) : 0, at = live ? s.position : fading ? fading.position : 0, left = length - at;
  const listed = parts.includes(part), action = part && endAction(part, { auto, keepRepeating: live && s.keep }), follow = part && part.id !== BACKUP && (listed ? after(parts, part.id) : next);
  const free = live ? s.endless : part && endless(part), then = action === 'repeat' ? 'then it repeats' : action === 'next' && follow && !chosen ? `then ${follow.name} starts` : 'then it stops and waits';
  const almost = live && action !== 'repeat' && left <= 15 && mode === 'playing';
  now.className = `panel ${['off', 'setup', 'empty'].includes(mode) ? 'off' : ['ended', 'finished'].includes(mode) ? 'waiting' : mode}${almost ? ' ending' : ''}`;
  now.style.setProperty('--p', length ? Math.min(1, at / length).toFixed(4) : 0);
  words($('#nowName'), mode === 'empty' ? 'No parts yet' : mode === 'finished' ? 'That was the last part' : part.name);
  $('#nowName').classList.toggle('long', (part?.name.length || 0) > 17 && !['empty', 'finished'].includes(mode));
  const seenLast = link.relay?.last, phone = seenLast && Date.now() - seenLast.at < 20000 ? `<span>${icon('phone')}${esc(seenLast.text)}</span>` : '';
  const [look, says] = { empty: ['', 'Start in Prepare'], off: ['', 'The big screen is off'], setup: ['', 'One more step'], waiting: ['ready', 'Ready. Not playing yet.'], ended: ['', 'Ended'], finished: ['', 'Finished'], playing: ['live', 'Playing now'], paused: ['white', 'PAUSED'], fading: ['live', 'Fading out'] }[mode];
  put($('#nowMeta'), `<b class="state ${look}">${says}</b>${part && mode !== 'finished' ? `<span>${part.id === BACKUP ? '' : listed ? `Part ${parts.indexOf(part) + 1} · ` : 'Not in the list any more · '}${what(part)}${part.time && ['off', 'setup', 'waiting'].includes(mode) ? ` · ${planned(part)}` : ''}</span>` : ''}${phone}`);
  const stuck = s?.problem;
  put($('#nowNote'), stuck ? `<span class="tag">${icon('warn')}${esc(stuck.part !== part?.id && get(stuck.part) ? `${get(stuck.part).name}: ${lower(stuck.text)}` : stuck.text)}</span>`
    : mode === 'fading' ? `In ${Math.max(1, Math.ceil(fading.left))} seconds guests see ${show.restPicture ? 'the resting picture' : 'black'} and hear nothing.`
    : s?.note ? esc(s.note) : mode === 'setup' ? esc(told || 'Click the big screen window once. It has a dark message on it.') : mode === 'off' && told ? esc(told)
    : mode === 'finished' ? 'Backup music (M) can play until everyone has left.' : esc(part?.note || ''));
  $('#nowNote').classList.toggle('long', !stuck && $('#nowNote').textContent.length > 52);
  const big = $('#nowLeft'); const blank = ['finished', 'empty'].includes(mode) || ['setup', 'off'].includes(mode) && told; words(big, part && !blank ? clock(live && free ? s.played : left) : ''); big.classList.toggle('hours', left >= 3600);
  $('#nowName').title = part?.name || '';
  words($('#nowThen'), !part || blank || mode === 'fading' ? '' : almost ? 'Almost done' : free ? live ? 'so far, it has no end' : 'long, then it loops' : `${live ? 'left' : 'long'}, ${then}`.slice(0, 48));

  const line = live && !free && length; $('#seek').classList.toggle('none', !line); words($('#nowAt'), line ? clock(at) : ''); words($('#nowLong'), line ? clock(length) : '');

  // ---- buttons ----
  const on = !!s?.ready, volume = Math.round((s?.master ?? 0.8) * 100), off = x => x ? ' disabled' : '';
  put($('#extras'), `<button class="key" ${act('keep')} aria-pressed="${!!s?.keep}"${off(!live || repeats(part))}><span>${live && repeats(part) ? free ? 'Endless already' : 'Repeats already' : 'Keep repeating'}</span>${kbd('R')}</button>
    <button class="key" ${act('quiet')} aria-pressed="${!!s?.quiet}"${off(!live)}><span>Quieter for speech</span>${kbd('Q')}</button>
    <button class="key" ${act('backup')} aria-pressed="${part?.id === BACKUP}"${off(!on || !show.backup.songs.length || part?.id === BACKUP)} title="${show.backup.songs.length ? 'Soft music for any gap. It repeats until you play the next part.' : 'Add a song for this in Prepare'}"><span>Backup music</span>${kbd('M')}</button>
    <span class="vol"><button data-volume="-5" aria-label="Quieter"${off(!on)}>${icon('minus')}</button><output>Volume ${volume}%</output><button data-volume="5" aria-label="Louder"${off(!on)}>${icon('plus')}</button></span>`);
  const seen = mode !== 'fading' && live && (part.kind !== 'music' || !!part.picture) || !!show.restPicture || mode === 'fading' && part.kind !== 'music';
  const main = (order, sign, text, keys = '', cls = '') => `<button class="key main ${cls}" ${order}>${icon(sign)}<span>${text}</span>${keys}</button>`;
  const first = { empty: main('data-go="prepare"', 'add', 'Add the files in Prepare', '', 'wide'), off: main('data-do="open"', 'black', 'Open the big screen', '', 'wide'),
    setup: screen.isExtended ? main('data-do="fill"', 'black', 'Fill the big screen', '', 'wide') : main('disabled', 'black', 'Click the other window', '', 'wide'),
    ended: main('disabled', 'stop', 'Ended', '', 'wide'), finished: main('disabled', 'tick', 'Nothing left to play', '', 'wide'),
    waiting: main(act('space'), 'play', `Play ${esc(part?.name)}`, kbd('Space') + kbd('→'), 'wide'),
    playing: main(act('pause'), 'pause', 'Pause', kbd('Space')), paused: main(act('resume'), 'play', 'Play', kbd('Space')), fading: main(act('space'), 'stop', 'Stop now', kbd('Space'), 'tight') }[mode];
  const second = mode === 'fading' ? `<button class="key" ${act('keepPlaying')}>${icon('play')}<span>Keep playing</span>${kbd('Esc')}</button>` : !live ? ''
    : chosen ? `<button class="key go" ${act('next')}>${icon('play')}<span>Play<small>${esc(chosen.name)}</small></span>${kbd('→')}</button>`
    : `<button class="key" ${act('next')}${off(!next)}><span>Next<small>${next ? esc(next.name) : 'Nothing after this'}</small></span>${kbd('→')}</button>`;
  put($('#keys'), `${first}${second}<button class="key" ${act('fadeOut')}${off(!live)}>${icon('fade')}<span>Fade out<small>then stop</small></span>${kbd('F')}</button>
    <button class="key dark" ${act('black')} aria-pressed="${!!s?.black}"${off(!on || !seen && !s.black)}>${icon('black')}<span>${s?.black ? 'Show picture' : seen ? 'Black screen' : 'Already black'}</span>${kbd('B')}</button>`);

  // ---- what guests see ----
  const dark = mode !== 'fading' && (!s?.ready || s.black || !seen); put($('#blank'), !dark ? '' : icon(mode === 'empty' ? 'add' : s?.black || !live ? 'black' : 'music'));
  const img = $('#seen'); img.hidden = !s?.ready || !link.picture; if (link.picture && img.src !== link.picture) img.src = link.picture;
  put($('#cap'), mode === 'fading' ? 'Fading out for the guests' : !s ? 'Guests see nothing from this laptop' : !s.ready ? 'Not started yet' : guestsHave(s, part, show));
  put($('#under'), !on ? '' : s.unplugged && !s.twoScreens ? `<p class="warn"><b>${icon('warn')} The big screen is unplugged.</b> Check its cable and the projector.</p>`
    : !s.fullscreen && s.twoScreens ? `<button class="fix" data-do="putBack">${icon('black')}<span>Put it back on the big screen</span></button>`
    : undo ? `<button ${act('goBack')}>${icon('back')}<span>Back to ${esc(undo.name)} at ${clock(undo.at)}</span></button>` : '');
}

export function drawTop(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, auto = s ? s.auto : show.auto, bad = state.problems;
  for (const b of document.querySelectorAll('[data-auto]')) b.setAttribute('aria-pressed', String((b.dataset.auto === 'on') === auto));
  words($('#autoSays'), auto ? 'Automatic' : 'Automatic is off'); $('.auto').title = auto ? 'Parts can follow by themselves' : 'Nothing starts by itself'; $('.auto').classList.toggle('no', !auto);
  $('#problem').hidden = !bad.length;
  if (bad.length) put($('#problem'), `${icon('warn')}<span>${bad.length === 1 ? `${esc(bad[0].part.name)}: ${esc(lower(bad[0].text))}` : `${bad.length} parts have a problem`}</span>`);
  const r = link.relay; $('#phonesNow').hidden = !r?.phones || !r.allowed;
  if (r?.phones) put($('#phonesNow'), `${icon('phone')}${r.phones} phone${r.phones === 1 ? '' : 's'}`);
  const b = $('#bigNow'), full = s?.ready && (s.fullscreen || !s.twoScreens);
  b.className = full ? '' : 'off'; b.disabled = !!full;
  b.dataset.do = !s ? 'open' : !s.ready ? (screen.isExtended ? 'fill' : '') : 'putBack';
  put(b, full ? `${icon('tick')}Big screen` : `${icon('black')}${!s ? 'Big screen is off. Open it' : s.ready ? 'Put the big screen back' : 'Finish the big screen'}`);
  const still = $('#still'), busy = document.body.dataset.view !== 'show' && s && s.state !== 'waiting';
  document.body.classList.toggle('busy', !!busy); still.hidden = !busy;
  if (busy) {
    const p = s.currentId === BACKUP ? show.backup : state.part(s.currentId) || s.gone, paused = s.state === 'paused'; still.className = paused ? 'paused' : '';
    put(still, `<span>${paused ? 'Paused' : 'Guests have this now'}: ${esc(p?.name || 'a part')}</span><b id="stillLeft"></b><button ${act(paused ? 'resume' : 'pause')}>${icon(paused ? 'play' : 'pause')}${paused ? 'Play' : 'Pause'}</button><button class="dark" ${act('black')}>${icon('black')}${s.black ? 'Show picture' : 'Black screen'}</button>`);
    words($('#stillLeft'), clock(s.length - s.position));
  }
}

export function drawHelp(link, open) {
  words($('#dayTitle'), open ? 'If something goes wrong' : 'Parts of the day'); words($('#helpKey'), open ? 'Back to the parts' : 'Something wrong?');
  $('#list').hidden = open; $('#tip').hidden = open; const phones = link.relay?.allowed !== false;
  put($('#phoneSwitch'), !open ? '' : `<span class="auto"><span>Phone control</span><span class="two"><button ${act('phones', { on: true })} aria-pressed="${phones}">On</button><button ${act('phones', { on: false })} aria-pressed="${!phones}">Off</button></span></span>`);
  if (open) put($('#help'), [PLAN[1], PLAN[0], PLAN[2]].map(g => `<section><h3>${g.group}</h3><dl>${g.rows.map(r => `<div><dt>${r.what}</dt><dd><b>${r.do}</b> ${r.self}</dd></div>`).join('')}</dl></section>`).join(''));
}

export async function openBig(link) {
  const how = await link.open();
  told = how === 'other' ? 'It is on the second display now. Press here once more to fill it.' : how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.'
    : screen.isExtended ? 'Drag the new window to the big screen, then press here.' : 'No second display found. To try it on this laptop, click the small window.';
}

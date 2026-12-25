// The Show screen: what guests get now, what is next, and the few buttons that change it.
import { BACKUP, after, clock, dayTime, endAction, endless, partLength, planned, repeats } from './logic.js';
import { PLAN } from './plan.js';
import { $, ending, esc, icon, kbd, put, what, words } from './ui.js';

const act = (order, extra) => `data-say="${order}"${extra ? ` data-extra="${esc(JSON.stringify(extra))}"` : ''}`;
const lower = t => t[0].toLowerCase() + t.slice(1);
let told = ''; // what happened when the big screen window was opened

export function drawShow(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, parts = show.parts, files = show.files;
  const auto = s ? s.auto : show.auto, bad = new Map(state.problems.map(x => [x.part.id, x.text]));
  const get = id => id === BACKUP ? show.backup : parts.find(p => p.id === id) || null;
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
  const row = (p, gone) => {
    const i = parts.indexOf(p), wrong = bad.get(p.id);
    if (p === chosen) return `<li class="line chosen"><span class="no">${i + 1}</span><span class="pick">${esc(p.name)}</span><p><b>Chosen. Guests don’t see or hear it yet.</b> ${esc(p.note)}</p><button class="small" ${act('cancel')}>Cancel ${kbd('Esc')}</button></li>`;
    const [sign, says] = ending(p, parts[i + 1], auto);
    const side = wrong ? `<button class="small" data-fix="${p.id}">Fix in Prepare</button>` : p === next && !chosen ? '<span class="state next">Next</span>'
      : done.has(p.id) ? `<span class="state">${icon('tick')}Played</span>` : gone ? '<span class="state">Not played</span>' : '';
    return `<li class="line${gone || done.has(p.id) ? ' gone' : ''}${wrong ? ' broken' : ''}" data-row="${p.id}"><span class="no">${i + 1}</span>
      <button class="pick" ${wrong ? `data-fix="${p.id}"` : act('choose', { id: p.id })} title="${esc(p.name)}">${esc(p.name)}</button>
      <span class="what">${icon(p.kind)}<span>${what(p)}</span></span><span class="note">${p.time ? `<b>${dayTime(p.time)}</b> ` : ''}${wrong ? `${icon('warn')} ${esc(wrong)}` : esc(p.note)}</span>
      <span class="len">${clock(partLength(p, files))}</span><span class="side"><span class="then">${icon(sign)}<span>${esc(says)}</span></span>${side}</span></li>`;
  };
  const above = parts.filter((p, i) => i < openAt && p !== part), played = above.filter(p => done.has(p.id)), skipped = above.filter(p => !done.has(p.id));
  const last = chosen && played.includes(chosen) ? chosen : played.at(-1), folded = played.filter(p => p !== last);
  put($('#before'), (folded.length ? `<li class="fold">${folded.map(p => `<button ${act('choose', { id: p.id })}><b>${parts.indexOf(p) + 1}</b>${icon('tick')}${esc(p.name)}</button>`).join('')}</li>` : last ? '' : parts.length ? '<li class="head">Parts of the day</li>' : '') + (last ? row(last, true) : ''));
  put($('#after'), parts.filter((p, i) => i > openAt).map(p => row(p)).join('') + (skipped.length ? `<li class="head">Skipped, not played yet</li>${skipped.map(p => row(p)).join('')}` : '')
    + (parts.length > 1 && s?.ready && !chosen ? '<li class="head">Press a part to choose it. Guests notice nothing until you press Play.</li>' : ''));

  // ---- the open part ----
  const now = $('#now'), length = part ? (live ? s.length : partLength(part, files)) : 0, at = live ? s.position : fading ? fading.position : 0, left = length - at;
  const action = part && endAction(part, { auto, keepRepeating: live && s.keep }), follow = part && part.id !== BACKUP && after(parts, part.id);
  const free = live ? s.endless : part && endless(part), then = action === 'repeat' ? 'then it repeats' : action === 'next' && follow && !chosen ? `then ${follow.name} starts` : 'then it stops and waits';
  const almost = live && action !== 'repeat' && left <= 15 && mode === 'playing';
  now.className = `${['off', 'setup', 'empty'].includes(mode) ? 'off' : ['ended', 'finished'].includes(mode) ? 'waiting' : mode}${almost ? ' ending' : ''}`;
  now.style.setProperty('--p', length ? Math.min(1, at / length).toFixed(4) : 0);
  words($('#nowNo'), part ? part.id === BACKUP ? '' : String(openAt + 1) : ''); now.classList.toggle('talk', ['setup', 'off'].includes(mode) && !!told); $('#nowNo').classList.toggle('wide', openAt > 8);
  words($('#nowName'), mode === 'empty' ? 'No parts yet' : mode === 'finished' ? 'That was the last part' : part.name);
  $('#nowName').classList.toggle('long', (part?.name.length || 0) > 17 && !['empty', 'finished'].includes(mode));
  const seenLast = link.relay?.last, phone = seenLast && Date.now() - seenLast.at < 20000 ? `<span>${icon('phone')}${esc(seenLast.text)}</span>` : '';
  put($('#nowMeta'), { empty: '<span>Start in Prepare</span>', off: '<span>The big screen is off</span>', setup: '<span>One more step</span>', waiting: '<span>Ready. Not playing yet.</span>', ended: '<span>Ended</span>', finished: '<span>Finished</span>', playing: '<span>Playing now</span>', paused: '<span>PAUSED</span>', fading: '<span>Fading out</span>' }[mode]
    + (part && mode !== 'finished' ? `<span>${icon(part.kind)}${what(part)}</span>` : '') + (part?.time && ['off', 'setup', 'waiting'].includes(mode) ? `<span>${planned(part)}</span>` : '') + phone);
  const stuck = s?.problem;
  put($('#nowNote'), stuck ? `<span class="tag">${icon('warn')}${esc(stuck.part !== part?.id && get(stuck.part) ? `${get(stuck.part).name}: ${lower(stuck.text)}` : stuck.text)}</span>`
    : mode === 'fading' ? `In ${Math.max(1, Math.ceil(fading.left))} seconds guests see ${show.restPicture ? 'the resting picture' : 'black'} and hear nothing.`
    : mode === 'setup' ? esc(told || 'Click the big screen window once. It has a dark message on it.') : mode === 'off' && told ? esc(told)
    : mode === 'finished' ? 'Backup music (M) can play until everyone has left.' : esc(part?.note || ''));
  $('#nowNote').classList.toggle('long', !stuck && $('#nowNote').textContent.length > 52);
  const big = $('#nowLeft'); const blank = ['finished', 'empty'].includes(mode) || ['setup', 'off'].includes(mode) && told; words(big, part && !blank ? clock(live && free ? s.played : left) : ''); big.classList.toggle('hours', left >= 3600);
  words($('#nowThen'), !part || blank || mode === 'fading' ? '' : almost ? 'Almost done' : free ? live ? 'so far, it has no end' : 'long, then it loops' : `${live ? 'left' : 'long'}, ${then}`.slice(0, 48));

  // ---- buttons ----
  const on = !!s?.ready, volume = Math.round((s?.master ?? 0.8) * 100), off = x => x ? ' disabled' : '';
  put($('#extras'), `<button ${act('keep')} aria-pressed="${!!s?.keep}"${off(!live || repeats(part))}>${live && repeats(part) ? free ? 'Endless already' : 'Repeats already' : 'Keep repeating'} ${kbd('R')}</button>
    <button ${act('quiet')} aria-pressed="${!!s?.quiet}"${off(!live)}>Quieter for speech ${kbd('Q')}</button>
    <button ${act('backup')} aria-pressed="${part?.id === BACKUP}"${off(!on || !show.backup.songs.length || part?.id === BACKUP)} title="${show.backup.songs.length ? 'Soft music for any gap. It repeats until you play the next part.' : 'Add a song for this in Prepare'}">Backup music ${kbd('M')}</button>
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
  const img = $('#seen'); img.hidden = !s || !link.picture; if (link.picture && img.src !== link.picture) img.src = link.picture;
  const sees = !live || part.kind === 'music' && !part.picture ? show.restPicture ? 'the resting picture' : 'a black screen' : part.kind === 'video' ? 'this video' : part.kind === 'photos' ? 'these photos' : 'this picture';
  const hears = mode !== 'playing' || !s.tracks ? 'hear nothing' : volume === 0 ? 'the volume is 0' : `hear ${part.kind === 'video' ? 'its sound' : 'the music'}${s.quiet ? ', quieter' : ''}`;
  put($('#cap'), mode === 'fading' ? 'Fading out for the guests' : !s ? 'Guests see nothing from this laptop' : !s.ready ? 'Not started yet' : `Guests see ${s.black ? 'a black screen' : sees} and ${hears}`);
  put($('#under'), !on ? '' : s.unplugged && !s.twoScreens ? `<p class="warn"><b>${icon('warn')} The big screen is unplugged.</b> Check its cable and the projector.</p>`
    : !s.fullscreen && s.twoScreens ? `<button class="fix" data-do="putBack">${icon('black')}<span>Put it back on the big screen</span></button>`
    : undo ? `<button ${act('goBack')}>${icon('back')}<span>Back to ${esc(undo.name)} at ${clock(undo.at)}</span></button>` : '');
}

export function drawTop(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, auto = s ? s.auto : show.auto, bad = state.problems;
  for (const b of document.querySelectorAll('[data-auto]')) b.setAttribute('aria-pressed', String((b.dataset.auto === 'on') === auto));
  words($('#autoSays'), auto ? '' : 'Nothing starts by itself');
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
    const p = s.currentId === BACKUP ? show.backup : state.part(s.currentId), paused = s.state === 'paused'; still.className = paused ? 'paused' : '';
    put(still, `<span>${paused ? 'Paused' : 'Guests have this now'}: ${esc(p?.name || 'a part')}</span><b id="stillLeft"></b><button ${act(paused ? 'resume' : 'pause')}>${icon(paused ? 'play' : 'pause')}${paused ? 'Play' : 'Pause'}</button><button class="dark" ${act('black')}>${icon('black')}${s.black ? 'Show picture' : 'Black screen'}</button>`);
    words($('#stillLeft'), clock(s.length - s.position));
  }
}

export function drawHelp(link) {
  const phones = link.relay?.allowed !== false;
  put($('#help'), `<header><h2>If something goes wrong</h2><button class="small" data-help>${icon('close')}Close</button>
    <div class="auto"><span>Phone control</span><span class="two"><button ${act('phones', { on: true })} aria-pressed="${phones}">On</button><button ${act('phones', { on: false })} aria-pressed="${!phones}">Off</button></span></div></header>
    ${[PLAN[1], PLAN[0], PLAN[2]].map(g => `<section><h3>${g.group}</h3><dl>${g.rows.map(r => `<dt>${r.what}</dt><dd>${r.do} <span>${r.self}</span></dd>`).join('')}</dl></section>`).join('')}`);
}

export async function openBig(link) {
  const how = await link.open();
  told = how === 'other' ? 'It is on the second display now. Press here once more to fill it.' : how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.'
    : screen.isExtended ? 'Drag the new window to the big screen, then press here.' : 'No second display found. To try it on this laptop, click the small window.';
}

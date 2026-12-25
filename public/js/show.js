// The Show screen: what guests get now, what is next, and the few buttons that change it.
import { clock, dayTime, endAction, endless, follower, isPick, keyText, KEYS_MOST, newPart, partLength, partOf, planned, repeats, tracksOf, waits } from './logic.js';
import { drawList, drawTabs, found, nameOf } from './lists.js';
import { PLAN } from './plan.js';
import { $, ending, esc, guestsHave, icon, kbd, put, tile, what, words } from './ui.js';

const act = (order, extra) => `data-say="${order}"${extra ? ` data-extra="${esc(JSON.stringify(extra))}"` : ''}`;
const lower = t => t[0].toLowerCase() + t.slice(1);
let told = ''; // what happened when the big screen window was opened
let reached = '', shown = ''; // the row the list last moved to by itself
export const pick = { list: 'day', query: '' }; // which list is open, and what was typed in the search
// What the arrow keys go through.
export const picks = show => pick.list === 'day' ? show.parts.map(p => p.id) : found(show, pick.list, pick.query).map(f => `file:${f.id}`);

export function drawShow(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, parts = show.parts, files = show.files;
  const auto = s ? s.autoplay : show.autoplay, bad = new Map(state.problems.map(x => [x.part.id, x.text]));
  const get = id => partOf(show, id) || (s?.gone?.id && s.gone.id === id ? s.gone : id && id === s?.currentId ? { ...newPart('music', 'This part'), id } : null); // gone: it was removed while it plays
  const live = !!s && s.state !== 'waiting', fading = !live && s?.fading || null;
  const good = parts.find(p => !bad.has(p.id));
  const mode = !parts.length ? 'empty' : !s ? 'off' : !s.ready ? 'setup' : live ? s.state : fading ? 'fading' : s.justEnded && s.overId ? 'ended' : s.nextId ? 'waiting' : 'finished';
  const part = live ? get(s.currentId) : fading ? get(fading.id) : mode === 'ended' && get(s.overId) || get(s ? s.nextId ?? s.lastId : good?.id) || good || parts[0] || null;
  const chosen = live && s.chosen ? get(s.nextId) : null;
  const next = live ? get(s.nextId) : null;
  const real = live && part && s.shows ? { ...part, ...s.shows } : part; // what was loaded. The list may say something newer by now
  // Something from a list isn't in the order, so the day stays at the part before it.
  const openAt = isPick(part?.id) ? parts.findIndex(p => p.id === s.nextId) - 0.5 : parts.indexOf(part);
  const done = new Set(s?.doneIds || []), undo = s && !fading && s.undo && get(s.undo.id) ? s.undo : null;

  // ---- the list ----
  const list = $('#list'), day = pick.list === 'day', helping = !$('#help').hidden; drawTabs($('#tabs'), show, pick.list);
  put(list, parts.map((p, i) => {
    const wrong = bad.get(p.id), on = live && p === part, white = p === chosen, was = done.has(p.id), skipped = !was && !on && !white && i < openAt, [, says] = ending(p, auto && parts[i + 1] && !parts[i + 1].wait && !bad.has(parts[i + 1].id) ? parts[i + 1] : null);
    const side = on ? `<span class="state live">${s.state === 'paused' ? 'Paused' : 'Playing now'}</span>` : white ? `<button class="small" ${act('cancel')}>Cancel ${kbd('Esc')}</button>` : wrong ? `<button class="small" data-fix="${p.id}">Fix in Prepare</button>`
      : p === next && !chosen || !live && s?.ready && p.id === s.nextId ? '<span class="state ready">Next</span>' : was ? `<span class="state quiet">${icon('tick')}Played</span>` : skipped ? '<span class="state quiet">Not played</span>' : '';
    const small = white ? '<b>Chosen. Guests don’t see or hear it yet.</b>' : wrong ? `${icon('warn')} ${esc(wrong)}` : [p.time ? `<b>${dayTime(p.time)}</b>` : '', auto && p.wait ? '<b class="waits">Waits for you</b>' : '', what(p), esc(says), esc(p.note)].filter(Boolean).join(' · ');
    return `<div class="row${on ? ' live' : white ? ' white' : ''}${was && !white && !on ? ' gone' : ''}${wrong ? ' broken' : ''}" data-row="${p.id}"${on ? ' aria-current="true"' : ''}><span class="no">${i + 1}</span>${tile(p, files)}
      <span class="words"><button class="pick" ${on || white ? 'disabled' : wrong ? `data-fix="${p.id}"` : act('choose', { id: p.id })} title="${esc(p.name)}">${esc(p.name)}</button><small title="${esc(p.note)}">${small}</small></span>
      <span class="end">${side}<time>${clock(partLength(p, files))}</time></span></div>`;
  }).join(''));
  if (!day && !helping) drawList($('#lib'), { show, which: pick.list, query: pick.query, s, wrong: id => state.problem(get(id)), press: (id, { on, white, bad }) => on || white || bad || !s?.ready ? 'disabled' : act('choose', { id }), none: `<button class="plain" data-go="prepare" data-list="${pick.list}">Add in Prepare</button>` });
  words($('#tip'), s?.ready && (parts.length > 1 || !day) ? chosen ? `Press Play when it is time for ${chosen.name}.` : day ? 'Press a part, then Play. Guests notice nothing before that.' : pick.list === 'photos' ? 'Press a photo, then Show. The music goes on.' : 'Press one, then Play. The order of the day stays as it is.' : '');
  // The list follows the show: the part that matters now stays in view.
  const focusOn = chosen?.id || part?.id || ''; if (focusOn !== shown && !list.hidden) { shown = focusOn; const r = focusOn && list.querySelector(`[data-row="${CSS.escape(focusOn)}"]`); if (r) { const h = r.offsetHeight + 3; list.scrollTop = Math.max(r.offsetTop + 2 * h - list.clientHeight, Math.min(list.scrollTop, r.offsetTop - h)); } }

  const reach = day || helping || !s ? '' : live && !s.chosen ? s.currentId : s.nextId; if (!$('#lib').hidden && reach !== reached) { reached = reach; if (isPick(reach)) $('#lib').querySelector(`[data-file="${CSS.escape(reach.slice(5))}"]`)?.scrollIntoView({ block: 'nearest' }); }

  // ---- the open part ----
  const now = $('#now'), length = part ? (live ? s.length : partLength(part, files)) : 0, at = live ? s.position : fading ? fading.position : 0, left = length - at;
  const listed = parts.includes(part), follows = !part ? null : live ? get(s.then) : auto ? (f => f && !waits(show, f) ? f : null)(follower(show, part.id)) : null, comes = follows && !state.problem(follows) ? follows : null, action = part && endAction(part, { keepRepeating: live && s.keep, next: comes });
  const free = live ? s.endless : part && endless(part), soft = (s ? s.background : show.background) && state.soft.length && part?.atEnd !== 'silence', then = action === 'repeat' ? 'then it repeats' : action === 'next' && !chosen ? `then ${comes.name.length > 24 ? `${comes.name.slice(0, 23).trim()}…` : comes.name} starts` : soft ? 'then background music' : 'then silence';
  const almost = live && action !== 'repeat' && left <= 15 && mode === 'playing';
  now.className = `panel ${['off', 'setup', 'empty'].includes(mode) ? 'off' : ['ended', 'finished'].includes(mode) ? 'waiting' : mode}${almost ? ' ending' : ''}`;
  now.style.setProperty('--p', length ? Math.min(1, at / length).toFixed(4) : 0);
  const photo = part?.list === 'photos';
  words($('#nowName'), mode === 'empty' ? 'No parts yet' : mode === 'finished' ? 'That was the last part' : part.name);
  $('#nowName').classList.toggle('long', (part?.name.length || 0) > 17 && !['empty', 'finished'].includes(mode));
  const seenLast = link.relay?.last, phone = seenLast && Date.now() - seenLast.at < 20000 ? `<span>${icon('phone')}${esc(seenLast.text)}</span>` : '';
  const [look, says] = { empty: ['', 'Start in Prepare'], off: ['', 'The big screen is off'], setup: ['', 'One more step'], waiting: ['ready', 'Ready. Not playing yet.'], ended: ['', 'Ended'], finished: ['', 'Finished'], playing: ['live', 'Playing now'], paused: ['white', 'PAUSED'], fading: ['live', 'Fading out'] }[mode];
  put($('#nowMeta'), `<b class="state ${look}">${says}</b>${part && mode !== 'finished' ? `<span>${listed ? `Part ${parts.indexOf(part) + 1} · ` : isPick(part.id) ? `From ${nameOf(part.list)} · ` : 'Not in the list any more · '}${photo ? 'One photo' : what(real)}${part.time && ['off', 'setup', 'waiting'].includes(mode) ? ` · ${planned(part)}` : ''}</span>` : ''}${phone}`);
  const stuck = s?.problem;
  put($('#nowNote'), stuck ? `<span class="tag">${icon('warn')}${esc(stuck.part !== part?.id && get(stuck.part) ? `${get(stuck.part).name}: ${lower(stuck.text)}` : stuck.text)}</span>`
    : mode === 'fading' ? `In ${Math.max(1, Math.ceil(fading.left))} seconds guests see ${s.black ? 'black' : s.still ? 'the photo' : show.restPicture ? 'the resting picture' : 'black'} and hear ${s.bed ? 'the background music' : 'nothing'}.`
    : s?.note ? esc(s.note) : mode === 'setup' ? esc(told || 'Click the big screen window once. It has a dark message on it.') : mode === 'off' && told ? esc(told)
    : mode === 'finished' ? 'Background music (M) can play until everyone has left.' : mode === 'ended' ? '' : esc(part?.note || (photo ? 'Guests see it until a video or another photo comes.' : '')));
  $('#nowNote').classList.toggle('long', !stuck && $('#nowNote').textContent.length > 52);
  const big = $('#nowLeft'); const blank = ['finished', 'empty', 'ended'].includes(mode) || ['setup', 'off'].includes(mode) && told; words(big, part && !blank && !photo ? clock(live && free ? s.played : left) : ''); big.classList.toggle('hours', left >= 3600);
  $('#nowName').title = part?.name || '';
  words($('#nowThen'), !part || blank || photo || mode === 'fading' ? '' : almost ? 'Almost done' : free ? live ? 'so far, it has no end' : 'long, then it loops' : `${live ? 'left' : 'long'}, ${then}`);

  const line = live && !free && length; $('#seek').classList.toggle('none', !line); words($('#nowAt'), line ? clock(at) : ''); words($('#nowLong'), line ? clock(length) : '');

  // ---- buttons ----
  const on = !!s?.ready, volume = Math.round((s?.master ?? 0.8) * 100), off = x => x ? ' disabled' : '';
  put($('#extras'), `<button class="key" ${act('keep')} aria-pressed="${!!s?.keep}"${off(!live || repeats(part))}><span>${live && repeats(part) ? free ? 'Endless already' : 'Repeats already' : 'Keep repeating'}</span>${kbd('R')}</button>
    <button class="key" ${act('quiet')} aria-pressed="${!!s?.quiet}"${off(!live && !s?.bed)}><span>Quieter for speech</span>${kbd('Q')}</button>
    <button class="key" ${act('backup')} aria-pressed="${!!s?.bed}"${off(!on || !s?.bed && !state.soft.length)} title="${state.soft.length ? 'Soft music for any gap. It goes round until you press Play, or this button again.' : 'Add a song for this in Prepare'}"><span>Background music</span>${kbd('M')}</button>
    <span class="vol"><button data-volume="-5" aria-label="Quieter"${off(!on)}>${icon('minus')}</button><output>Volume ${volume}%</output><button data-volume="5" aria-label="Louder"${off(!on)}>${icon('plus')}</button></span>`);
  const seen = mode !== 'fading' && live && (real.kind !== 'music' || !!real.picture) || !!show.restPicture || !!s?.still || mode === 'fading' && part.kind !== 'music';
  const main = (order, sign, text, keys = '', cls = '') => `<button class="key main ${cls}" ${order}>${icon(sign)}<span>${text}</span>${keys}</button>`;
  const first = { empty: main('data-go="prepare"', 'add', 'Add the files in Prepare', '', 'wide'), off: main('data-do="open"', 'black', 'Open the big screen', '', 'wide'),
    setup: screen.isExtended ? main('data-do="fill"', 'black', 'Fill the big screen', '', 'wide') : main('disabled', 'black', 'Click the other window', '', 'wide'),
    ended: main('disabled', 'stop', 'Ended', '', 'wide'), finished: main('disabled', 'tick', 'Nothing left to play', '', 'wide'),
    waiting: main(s?.justEnded ? 'disabled' : act('space'), photo ? 'photos' : 'play', `${photo ? 'Show' : 'Play'} ${esc(part?.name)}`, kbd('Space') + kbd('→'), 'wide'),
    playing: main(act('pause'), 'pause', 'Pause', kbd('Space')), paused: main(act('resume'), 'play', 'Play', kbd('Space')), fading: main(act('space'), 'stop', 'Stop now', kbd('Space'), 'tight') }[mode];
  const second = mode === 'fading' ? `<button class="key" ${act('keepPlaying')}>${icon('play')}<span>Keep playing</span>${kbd('Esc')}</button>` : !live ? ''
    : chosen ? `<button class="key go" ${act('next')}>${icon(chosen.list === 'photos' ? 'photos' : 'play')}<span>${chosen.list === 'photos' ? 'Show' : 'Play'}<small>${esc(chosen.name)}</small></span>${kbd('→')}</button>`
    : `<button class="key" ${act('next')}${off(!next)}><span>Next<small>${next ? esc(next.name) : 'Nothing after this'}</small></span>${kbd('→')}</button>`;
  put($('#keys'), `${first}${second}<button class="key" ${act('fadeOut')}${off(!live && !s?.bed)}>${icon('fade')}<span>Fade out<small>${!live && s?.bed ? 'the music' : 'then stop'}</small></span>${kbd('F')}</button>
    <button class="key dark" ${act('black')} aria-pressed="${!!s?.black}"${off(!on || !seen && !s.black)}>${icon('black')}<span>${s?.black ? 'Show picture' : seen ? 'Black screen' : 'Already black'}</span>${kbd('B')}</button>`);

  // ---- what guests see ----
  const dark = mode !== 'fading' && (!s?.ready || s.black || !seen); put($('#blank'), !dark ? '' : icon(mode === 'empty' ? 'add' : s?.black || !live ? 'black' : 'music'));
  const img = $('#seen'); img.hidden = !s?.ready || !link.picture; if (link.picture && img.src !== link.picture) img.src = link.picture;
  put($('#cap'), mode === 'fading' ? 'Fading out for the guests' : !s ? 'Guests see nothing from this laptop' : !s.ready ? 'Not started yet' : guestsHave(s, real, show));
  put($('#under'), !on ? '' : s.unplugged && !s.twoScreens ? `<p class="warn"><b>${icon('warn')} The big screen is unplugged.</b> Check its cable and the projector.</p>`
    : !s.fullscreen && s.twoScreens ? `<button class="fix" data-do="putBack">${icon('black')}<span>Put it back on the big screen</span></button>`
    : (s.still ? `<button ${act('photoAway')}>${icon('close')}<span>Take the photo away</span></button>` : '') + (undo ? `<button ${act('goBack')}>${icon('back')}<span class="back">Back to <i>${esc(undo.name)}</i> at ${clock(undo.at)}</span></button>` : ''));
  // The key of the song, for a singer: the song that plays, or the one that is about to.
  const song = part && !['off', 'empty', 'finished', 'fading', 'ended'].includes(mode) && show.files[live ? s.trackId : tracksOf(part)[0]], tuned = song && (song.type === 'song' && part.kind === 'music' || song.karaoke || song.key);
  put($('#tune'), !tuned ? '' : `<span class="tune" title="Half tones up or down. The speed stays the same."><span>Key</span><button data-key="-1" data-of="${song.id}" aria-label="Lower"${off((song.key || 0) <= -KEYS_MOST)}>${icon('minus')}</button><output>${keyText(song.key || 0)}</output><button data-key="1" data-of="${song.id}" aria-label="Higher"${off((song.key || 0) >= KEYS_MOST)}>${icon('plus')}</button></span>`);
}

export function drawTop(state, link) {
  const { show } = state; if (!show) return;
  const s = link.on ? link.status : null, auto = s ? s.autoplay : show.autoplay, soft = s ? s.background : show.background, bad = state.problems;
  for (const b of document.querySelectorAll('[data-auto]')) b.setAttribute('aria-pressed', String((b.dataset.auto === 'on') === !!auto));
  for (const b of document.querySelectorAll('[data-bed]')) b.setAttribute('aria-pressed', String((b.dataset.bed === 'on') === !!soft));
  $('#autoplay').title = auto ? 'When a part ends, the next one starts. Not the ones that wait for you.' : 'Nothing new starts by itself'; $('#bedplay').title = soft && !state.soft.length ? 'It has no song that can play. Choose one in Prepare, under The day.' : soft ? 'Soft music comes by itself after a part, until you press Play' : 'After a part it stays silent';
  $('#problem').hidden = !bad.length; $('#problem').title = bad.map(x => `${x.part.name}: ${lower(x.text)}`).join('\n');
  if (bad.length) put($('#problem'), `${icon('warn')}<span>${bad.length === 1 ? `${esc(bad[0].part.name)}: ${esc(lower(bad[0].text))}` : `${bad.length} parts have a problem`}</span>`);
  const r = link.relay; $('#phonesNow').hidden = !r?.phones || !r.allowed;
  if (r?.phones) put($('#phonesNow'), `${icon('phone')}${r.phones} phone${r.phones === 1 ? '' : 's'}`);
  const b = $('#bigNow'), full = s?.ready && (s.fullscreen || !s.twoScreens);
  b.className = full ? '' : 'off'; b.disabled = !!full;
  b.dataset.do = !s ? 'open' : !s.ready ? (screen.isExtended ? 'fill' : '') : 'putBack';
  put(b, full ? `${icon('tick')}Big screen` : `${icon('black')}${!s ? 'Open the big screen' : s.ready ? 'Put the big screen back' : 'Finish the big screen'}`);
  const still = $('#still'), busy = document.body.dataset.view !== 'show' && s && s.state !== 'waiting';
  document.body.classList.toggle('busy', !!busy); still.hidden = !busy;
  if (busy) {
    const p = partOf(show, s.currentId) || s.gone, paused = s.state === 'paused'; still.className = paused ? 'paused' : '';
    put(still, `<span>${paused ? 'Paused' : 'Guests have this now'}: ${esc(p?.name || 'a part')}</span><b id="stillLeft"></b><button ${act(paused ? 'resume' : 'pause')}>${icon(paused ? 'play' : 'pause')}${paused ? 'Play' : 'Pause'}</button><button class="dark" ${act('black')}>${icon('black')}${s.black ? 'Show picture' : 'Black screen'}</button>`);
    words($('#stillLeft'), s.endless ? `${clock(s.played)} so far` : clock(s.length - s.position));
  }
}

export function drawHelp(link, open) {
  const day = pick.list === 'day'; $('#dayTitle').hidden = !open; $('#tabs').hidden = open; words($('#helpKey'), open ? 'Back to the show' : 'Something wrong?');
  $('#list').hidden = open || !day; $('#lib').hidden = $('#find').hidden = open || day; $('#tip').hidden = open; const phones = link.relay?.allowed !== false;
  put($('#phoneSwitch'), !open ? '' : `<span class="auto"><span>Phone control</span><span class="two"><button ${act('phones', { on: true })} aria-pressed="${phones}">On</button><button ${act('phones', { on: false })} aria-pressed="${!phones}">Off</button></span></span>`);
  if (open) put($('#help'), [PLAN[1], PLAN[0], PLAN[2]].map(g => `<section><h3>${g.group}</h3><dl>${g.rows.map(r => `<div><dt>${r.what}</dt><dd><b>${r.do}</b> ${r.self}</dd></div>`).join('')}</dl></section>`).join(''));
}

export async function openBig(link) {
  const how = await link.open();
  told = how === 'other' ? 'It is on the second display now. Press here once more to fill it.' : how === 'blocked' ? 'The browser blocked the window. Allow pop-ups for this page, then press again.'
    : screen.isExtended ? 'Drag the new window to the big screen, then press here.' : 'No second display found. To try it on this laptop, click the small window.';
}

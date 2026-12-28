// The one screen of the show, for the laptop and for phones: the player, and beside it the day and the lists of files, under one bar.
// ctx says who is looking: { phone, state, link, s, show, can, own, say, position }. s is what the player says, or null when there is none.
import { KEYS_MOST, NOT_HERE, bedAt, bedOf, bedsInOrder, categoriesOf, clock, dayTime, displayName, fileCategories, follower, goesRound, inCategory, isPick, isPlaceholder, isSung, keyText, lists, mainDisplay, newPart, partLength, partOf, pickId, placesOf, runOf, search, searchDay, shapeList, speechMost, tracksOf, tracksToPlay, usedIn, wayOf } from './logic.js';
import { $, $$, bedLine, bedTile, cutSlide, esc, faceOf, fileWords, icon, lasts, lever, put, setLever, setSlide, tile, timeCell, timeLine, two, under, wave, words } from './ui.js';
import { asks, lateWords, timesOf, timesThen } from './late.js';
import { strip } from './ears.js';
import { thumbOf } from './store.js';

export const act = (order, extra) => `data-say="${order}"${extra ? ` data-extra="${esc(JSON.stringify(extra))}"` : ''}`;
const TABS = [['music', 'Music', 'music'], ['videos', 'Videos', 'video'], ['photos', 'Photos', 'photos']];
const NONE = { music: 'No songs yet', videos: 'No videos yet', photos: 'No photos yet' };
const slide = (id, name, more = '') => `<input type="range" id="${id}" min="0" max="100" step="1" value="0" aria-label="${name}" ${more}>`;
const lock = lever('lock', `${icon('unlock')}<span class="wideOnly">Lock for <span>event</span></span>`, false, 'aria-label="Lock for the event"');
const phones = lever('phones', `${icon('phone')}<span class="wideOnly">Remote <span>control</span></span>`, true, 'aria-label="Remote control" title="Remote control"');

// The page itself. It is made once, and after that only what changed is written.
export function build(phone) {
  const page = $('#page'), talk = `<button class="key" id="speech" aria-pressed="false">${icon('mic')}<span>Speech</span></button><button class="key" id="black" aria-pressed="false"></button>`, reps = '<button class="little" id="again"></button><button class="little" id="keep"></button>';
  const late = '<div id="late" role="status" hidden></div>';
  // The background: its switch, what is on, and its lines. On a phone it stands above Play, and everything else about it is in a sheet that opens over the page.
  const lines = `<span class="half" id="bedLine"><span class="n" id="bedAt"></span><span id="bedWave" aria-hidden="true"></span>${slide('bedSeek', 'Where the background song is')}<span class="n" id="bedLong"></span></span>`, loud = `<span class="half" id="bedLoud"><button class="square bare" id="bedMute" aria-label="Mute the background" aria-pressed="false">${icon('volume')}</button>${slide('bedVol', 'How loud the background is')}<output class="n" id="bedSays"></output></span>`;
  const turn = '<button class="sw" id="bed" role="switch" aria-checked="false" aria-label="Background" title="Background"><b><i></i></b></button>', begin = `<button class="mini" id="bedNow" ${act('backup')} aria-label="Start the background now" title="Start the background now">${icon('play')}</button>`, chosen = '<button class="chosen" id="bgNow" aria-haspopup="menu" aria-expanded="false"></button>', skip = `<button class="square bare" id="bgSkip" ${act('setBed', { next: true })} aria-label="Next song of the background" title="Next song of the background" hidden>${icon('skip')}</button>`;
  const bedBar = phone ? `<div id="bedSheet" hidden><div id="bedList"></div><div class="lines"><span class="r">${lines}${skip}</span>${loud}</div></div><div class="bed" id="bedBar">${chosen}${begin}${turn}</div>` : '';
  // What is on, the time that is left, and the buttons that matter most. On a phone it stands at the bottom of the screen, whatever is open above it.
  const dock = `<section id="dock" aria-label="Play and Next" hidden>${phone ? strip + late : ''}${bedBar}${phone ? '<div id="mainSheet" hidden></div>' : ''}<div class="now"><span class="this"><button id="dName" ${phone ? 'aria-haspopup="dialog" aria-expanded="false"' : 'data-look=""'}></button><span class="from" id="dFrom"></span></span><span class="then"><button class="little" id="dCancel" ${act('cancel')} hidden>${icon('close')}Cancel</button><strong id="dLeft"></strong></span></div><div class="presses"><button class="play" id="play"></button>${talk}<button class="key" id="nextKey"></button></div></section>`;
  page.innerHTML = `<header id="top"><div class="name"><p class="eyebrow">Walimatulurus<span class="far"><i>/</i>1 January 2027</span></p><h1><button id="event" disabled aria-haspopup="menu" aria-expanded="false" title="Change the event"><span></span>${icon('down')}</button></h1></div>
    ${phone ? '' : `<div class="tops">${lock}${location.port === '8722' ? '' : phones}<span class="line"></span><button class="link" id="offlineKey" aria-expanded="false">${icon('download')}<span class="t">Offline <span>files</span></span></button><button class="link" id="projector"></button><span class="line"></span>`}
    <span id="clock"></span><button class="square" id="gear" aria-label="Settings, checks and help" aria-expanded="false">${icon('gear')}</button>${phone ? '' : '</div>'}</header>
  ${phone ? `<div id="where"><button class="link a" id="who" aria-haspopup="menu" aria-expanded="false"></button><span class="link" id="projector"></span><button class="link" id="offlineKey" aria-expanded="false" hidden>${icon('download')}<span>Offline files</span></button><span class="gap"></span><span class="link" id="lock" hidden>${icon('lock')}Locked</span></div>` : ''}
  <div id="warn"></div>
  <main id="deck">
    <section class="panel" id="player" aria-label="Player">
      <div class="bar"><button class="square bare" id="pBack" aria-label="Back" hidden>${icon('left')}</button><h2 id="pName"></h2><span class="gap"></span><span class="state" id="pState"></span></div>
      <div class="stage" id="stage"><img id="seen" alt="What guests see now" hidden><video id="film" muted playsinline disablepictureinpicture hidden></video>
        ${phone ? '<div class="screen" id="own" hidden><div class="rest"></div><img class="still" alt=""><img class="still" alt=""><div class="slot"></div><div class="slot"></div><div class="slot"></div><div class="curtain"></div></div>' : ''}
        <div id="card" hidden></div><figure id="tiny" hidden><div><img alt=""></div><figcaption>Projector</figcaption></figure><p class="pill" id="weak" hidden>Weak internet</p><button class="square" id="less" aria-label="Leave full screen">${icon('close')}</button><div id="low"><span class="seg" id="views" role="radiogroup" aria-label="Preview" hidden><button role="radio" data-view="display" aria-checked="true">${icon('display')}<i>Display</i></button><button role="radio" data-view="songs" aria-checked="false">${icon('music')}<span>Songs</span></button></span><span id="nowSong" hidden></span><div id="under"></div><p class="pill" id="ends" hidden></p></div></div>
      <div id="controls"><div class="time"><span class="where">${slide('seek', 'Where it is')}<span class="n" id="pTime"></span><span id="tip" hidden></span></span><button class="square bare" id="skipSong" data-say="moveTo" aria-label="Next song of this item" title="Next song of this item" hidden>${icon('skip')}</button>${phone ? '' : reps}
          <button class="square bare phoneOnly" id="loud" aria-label="Volume" aria-expanded="false">${icon('volume')}</button><span class="vol" id="vol"><button class="square bare" id="mute" aria-label="Mute" aria-pressed="false">${icon('volume')}</button>${slide('master', 'Volume')}<output id="masterSays"></output></span><button class="square bare" id="full" aria-label="Full screen" title="Full screen">${icon('full')}</button>${phone ? `<span id="againRow">${reps}</span>` : ''}</div>
        ${phone ? '' : `${late}<div class="keys"><div class="bed"><span class="r low">${lines}${skip}${loud}</span><span class="r">${chosen}${begin}${turn}</span></div></div>`}</div>${phone ? '' : dock}
    </section>
    <section class="panel" id="run" aria-label="Tentative"><div id="head"><div class="bar" id="runBar"></div><div class="tabs" id="tabs" role="tablist" aria-label="Tentative and files"></div><div id="news"></div>
      <div class="librow" id="findRow"><label class="find" id="find">${icon('search')}<input type="search" id="search" placeholder="Search" aria-label="Search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button type="button" id="noSearch" aria-label="Clear the search" hidden>${icon('close')}</button></label><select class="text" id="cat" aria-label="Show one category"></select><span id="tools"></span></div></div>
      <div class="scroll" id="runBox"><ol class="rows" id="list"></ol><div id="beds"></div><div class="form" id="form" hidden></div></div>
      <div id="lib"><div class="cards" id="cards"></div></div>${phone ? '' : strip}</section>
  </main>${phone ? dock : ''}<input type="file" id="pick" multiple hidden>`;
}

// How far the planned times have moved. While the projector is closed: as it was then.
export const timesNow = ctx => { const times = ctx.s ? ctx.s.times : ctx.place ? timesThen(ctx.show?.id, ctx.place()) : null; return times ? timesOf(times) : null; };

// The song that is on, or the video: 'repeat' or 'endless', until another one is chosen. The same sign as for the item, with a small 1.
export const WAYS = { repeat: 'Repeat song', endless: 'Endless loop' }, waySign = way => icon(way === 'endless' ? 'endless' : 'repeat1');
export const songWays = way => [[null, 'Off'], ...Object.entries(WAYS)].map(([id, name]) => `<button role="menuitemradio" aria-checked="${id === way}" data-way="${id || 'off'}">${id ? waySign(id) : icon('once')}<span>${name}</span>${id === way ? icon('tick') : ''}</button>`).join('');
// One button for what happens at the end. Every press goes one further, and it says where it stands: Endless loop and Repeat song for the song that is on, Repeat item for all of it, then off. A video has no endless loop, and what has only one part needs one repeat.
const TURNS = { ...WAYS, item: 'Repeat item' }, turnSign = way => way === 'item' || !way ? icon('repeat') : waySign(way);
export function turnOf(ctx, v) {
  const { part, real, ways: { song, item } } = v, n = real ? tracksOf(real).length : 0, film = part?.kind === 'video', steps = film || !n ? ['repeat', null] : n > 1 ? ['endless', 'repeat', 'item', null] : ['endless', 'repeat', null], now = song || (item ? n > 1 ? 'item' : 'repeat' : null), of = `${v.live ? ctx.s.currentId : part?.id} ${ctx.s?.trackId}`;
  let to = now; if (ctx.turn) { if (!v.live || ctx.turn.of !== of || ctx.turn.sent && (ctx.turn.to === now || performance.now() - ctx.turn.sent > 2500)) { clearTimeout(ctx.turn.timer); ctx.turn = null; } else to = ctx.turn.to; } // pressed here a moment ago
  return { steps, now, to, of, word: !to ? 'Repeat off' : to === 'repeat' && film ? 'Repeat video' : to === 'repeat' && !n ? 'Repeat item' : TURNS[to] };
}
// The displays to choose from, and the one that guests see now. A projector window from before knows one picture and one video.
// own: the display of the item that is on, when it has one that isn't in Settings.
const ownFace = ({ show, s }) => { const p = s?.currentId && 'face' in s && partOf(show, s.currentId); return p && p.kind === 'video' && p.cover && show.files[p.face] && !show.displays.includes(p.face) ? p.face : null; };
const facesOf = ({ show, s }) => !s || 'face' in s ? [ownFace({ show, s }), ...show.displays].filter(Boolean) : ('second' in s ? [show.display, show.display2] : [show.display]).filter(Boolean), faceNow = ({ show, s }) => !s?.black ? null : 'face' in s ? s.face : s.second ? show.display2 : show.display;
export const faceWays = ctx => {
  const { show: { files } } = ctx, on = faceNow(ctx), black = !!ctx.s?.black, row = (id, is, inTile, says) => `<button role="menuitemradio" aria-checked="${is}" data-face="${id}"${id ? ` title="${esc(fileWords(files[id]).title)}"` : ''}><span class="tile">${inTile}</span>${says}${is ? icon('tick') : ''}</button>`;
  return row('', !black, icon('close'), '<span>Off</span>') + facesOf(ctx).map(id => { const f = files[id]; return row(id, black && id === on, faceOf(f), `<span class="words">${id === ownFace(ctx) ? 'This item' : displayName(ctx.show, id)}<small class="cap">${esc(fileWords(f).title)}</small></span>`); }).join('');
};
// While nothing plays: what the item does by itself. A projector window from before knows only Repeat for the song.
const waysOf = (s, live, part, id) => { const its = { song: part ? wayOf(part, id) : null, item: !!part && goesRound(part) }; return !live ? its : 'song' in s ? { song: s.song, item: s.rounds } : { song: s.loops ? 'repeat' : its.song && s.goes ? its.song : null, item: !its.song && !!(s.rounds ?? s.goes) }; };

let waits = false; // whether an item was Up next at the last look
// What is on, what is next, and what is wrong, worked out once for all parts of the screen.
export function look(ctx) {
  const { state, show, s } = ctx, { parts } = show, get = id => partOf(show, id) || (id && s?.gone?.id === id ? s.gone : id && id === s?.currentId ? { ...newPart('music', 'This item'), id } : null); // gone: it was removed while it plays
  const live = !!s && s.state !== 'waiting', fading = !live && s?.fading || null, bad = new Map(state.problems.map(x => [x.part.id, x.text]));
  const good = parts.find(p => !bad.has(p.id)), others = new Set(Object.values(show.others || {}).flat().map(p => p.id)), mode = !s ? 'off' : !s.ready ? 'setup' : live ? s.state : fading ? 'fading' : s.nextId ? 'waiting' : parts.length ? s.doneIds.some(id => !others.has(id)) ? 'finished' : 'none' : 'empty';
  const was = s ? null : ctx.place?.() || null, held = get(was?.on?.id); // the projector can't be heard: this is where the show was then
  const part = live ? get(s.currentId) : fading ? get(fading.id) : ['finished', 'none', 'empty'].includes(mode) ? null : held || get((s || was)?.nextId) || good || null, real = live && part && s.shows ? { ...part, ...s.shows } : part; // what was loaded. The list may say something newer by now
  const chosen = live && s.chosen ? get(s.nextId) : null, then = live ? get(s.nextId) : fading ? get(s.nextId) : held ? get(was.nextId) : part ? later(ctx, part.id, bad) : null;
  // While an item plays, the preview shows the one that was selected on this device, with its note. A press on the one that plays brings that back. Over the whole screen it is always what guests see.
  if (waits && !chosen || live && ctx.looked === s.currentId) ctx.looked = null; waits = !!chosen; const peek = chosen && ctx.looked && !document.fullscreenElement && !$('#stage').classList.contains('whole') ? chosen : null;
  const stood = held ? was.on.at : mode === 'waiting' && s.from ? s.from.at : 0;
  return { get, live, fading, bad, mode, part, real, chosen, peek, then, parts, held, ways: waysOf(s, live, part, part && sections(real, show.files).findLast(x => x.from <= stood + 0.05)?.id), at: stood, done: ((s || was)?.doneIds || []).filter(id => !others.has(id)), files: show.files };
}
// An item can be chosen while the player is there, and on the laptop also before the projector is on.
const freeNow = ctx => !!ctx.can || !ctx.s && !!ctx.stand;
// The item after this one that can play.
function later({ show }, id, bad) { let p = follower(show, id); for (let n = 0; p && bad.has(p.id) && n < 500; n++) p = follower(show, p.id); return p; }
const numberOf = (v, part) => { const i = v.parts.findIndex(p => p.id === part?.id); return i < 0 ? '' : two(i + 1); };

export function draw(ctx, editor) {
  drawFilter(ctx); const v = look(ctx); drawTop(ctx); drawPlayer(ctx, v); drawDock(ctx, v); drawRun(ctx, v, editor); drawLibrary(ctx, v, editor); return v;
}

// Remote control is kept on this laptop, not in the show.
export const phonesOn = ctx => ctx.link.relay?.allowed ?? localStorage.getItem('phones') !== 'off';
function drawTop(ctx) { const out = !!ctx.link.barred, show = out ? ctx.state.show : ctx.show, el = $('#lock'), event = $('#event'), shut = out || show.lock; words(event.firstElementChild, runOf(show).name); event.disabled = shut; if (ctx.phone) return void (el.hidden = !show.lock); if ($('#phones')) setLever($('#phones'), phonesOn(ctx)); setLever(el, show.lock); if (el.is !== show.lock) { el.is = show.lock; el.firstElementChild.outerHTML = icon(show.lock ? 'lock' : 'unlock'); const t = $('.wideOnly', el); if (t) t.innerHTML = `${show.lock ? 'Locked' : 'Lock'} for <span>event</span>`; } }
export function tick() { const now = new Date(), [t, half] = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }).split(' '); const [h, m, s] = t.split(':'); put($('#clock'), `${h}:${m}<i>:${s}</i><small>${half}</small>`); }

// ---- the player ----
const tuned = new Set(); // songs whose key was changed: the buttons stay, also when the key is back at 0
let sliding = null, bedSliding = null; // the place that a finger is moving to, in the item and in the background
// Display or Songs: what the preview shows of an item that has both. Each device has its own, and guests see the display either way.
let view = 'display'; try { if (localStorage.getItem('preview') === 'songs') view = 'songs'; } catch { /* the first time */ }
// Display or Video: the same for a video while guests see the display. It begins with the video every time, because somebody may read the words of a song from it. filmOf: the item with that switch. guestsOf: the item whose display somebody wants to see here instead.
let filmOf = null, guestsOf = null;
export const viewTo = (to, own) => { if (filmOf) return void (own ? own.face(to === 'display') : guestsOf = to === 'display' ? filmOf : null); if (to === 'video') return void (guestsOf = null); view = to; shownSong = ''; try { localStorage.setItem('preview', to); } catch { /* the device is full: it counts until the page closes */ } };
// The list of songs in the preview goes along with the show, but never under the finger of somebody who looks for a song in it.
let shownSong = '', touchedAt = -9999, songsMoved = -9999; export const touchedSongs = () => { touchedAt = performance.now(); }, choseSong = () => { touchedAt = -1; }, songsStill = () => performance.now() - songsMoved > 400;
let choice = null, theirs = 0; // since when an item stands ready that somebody else chose, on another device
export const slideTo = v => { sliding = v; }, bedSlideTo = v => { bedSliding = v; };
function drawPlayer(ctx, v) {
  const { s, show, can } = ctx, { live, fading, mode, part, real, chosen, peek, held, files } = v, photo = part?.list === 'photos', wall = !!s?.ready, off = !can;
  const at = live ? ctx.position() : fading ? fading.position : v.at, length = live ? s.length : part ? partLength(part, files) : 0, place = sliding ?? at, no = numberOf(v, part), bg = bgOf(ctx, v), heard = ctx.state.heard(bg).length > 0, soft = (s ? s.background : show.background) && (heard || ctx.state.seen(bg));
  const head = peek || part, its = numberOf(v, head); words($('#pName'), head ? `${its ? `${its} · ` : ''}${head.name}` : 'Nothing on'); $('#pName').title = head?.name || ''; $('#pBack').hidden = !(peek || mode === 'waiting' && isPick(s?.nextId) || mode === 'off' && !!ctx.stand && isPick(part?.id)); $('#pBack').disabled = !freeNow(ctx);
  const plays = !!fading || live && s.state === 'playing'; for (const el of [$('.time'), $('#card')]) el.classList.toggle('idle', !plays); // grey while it isn't heard, but it can be moved then too
  const [cls, sign, says] = peek ? ['', 'skip', 'Up next'] : { playing: ['', '', s?.held ? 'Starting' : 'Playing'], paused: ['white', 'pause', 'Paused'], fading: ['', '', 'Fading out'], waiting: v.at && !s?.from?.ready ? ['soft', '', `Stopped at ${clock(v.at)}`] : ['', '', 'Ready'], off: held && !ctx.phone ? ['bad', 'warn', `Stopped at ${clock(v.at)}`] : ['soft', '', ''], setup: ['soft', '', ''], finished: ['soft', 'tick', 'Finished'], none: ['soft', '', ''], empty: ['soft', '', ''] }[mode];
  $('#pState').className = `state ${cls}`; put($('#pState'), says ? `${sign ? icon(sign) : '<i class="dot"></i>'}${says}` : '');
  const { song: way, item: rounds } = v.ways, goes = live && (!!way || rounds), endless = way === 'endless';

  // What is in the middle: what guests see, or a card with the song.
  const big = !!document.fullscreenElement || $('#stage').classList.contains('whole'), both = !!part && (live || mode === 'fading') && !peek && !big && real.kind !== 'video' && real.songs.length > 0 && !!(real.picture || real.photos.length), songsOn = both && view === 'songs';
  // Guests see the display while a video plays: the words of a song, or what somebody plays along with. A phone that plays by itself is its own projector, so there the display really comes over the video.
  const split = live && !peek && real.kind === 'video' && !!files[real.video] && (ctx.own ? !s.still && (!!real.cover || !!s.black) : s.still ? !!real.cover : !!s.black); if (s && guestsOf !== s.currentId) guestsOf = null; filmOf = split ? s.currentId : null;
  const face = split && (ctx.own ? !!s.black : !!guestsOf), other = $('#views').children[1], seg = both || split && !big, shows = split ? face ? 'display' : 'video' : view; $('#views').hidden = !seg; $('#stage').classList.toggle('both', seg); $('#stage').classList.toggle('songsOn', songsOn);
  other.dataset.view = split ? 'video' : 'songs'; put(other, `${icon(split ? 'video' : 'music')}<span>${split ? 'Video' : real?.songs.length > 1 ? 'Songs' : 'Song'}</span>`); for (const b of $('#views').children) b.setAttribute('aria-checked', String(b.dataset.view === shows));
  const picture = !songsOn && !peek && (!!ctx.own && !!s?.black || live && (real.kind !== 'music' || !!real.picture) || !!s?.still && live || mode === 'fading' && part && (part.kind !== 'music' || !!part.picture)), card = !picture, seen = $('#seen');
  // While Display is on, guests see that picture. Here the item stays in view, because somebody may read the words of a song from its video. A small picture shows what guests see.
  const reads = live && real.kind === 'video' && (real.cover || real.fill), under = picture && live && !ctx.own && !face && (s.still ? reads && !!real.cover : !!s.black), film = picture && live && !face && !ctx.own && (!s.still || reads) && real.kind === 'video' && (under || ctx.phone && big) && files[real.video] || null, shot = under && !film ? thumbOf(files[real.photos[s.photo] ?? real.photos[0] ?? real.picture]) : null, sees = shot || ctx.link.picture;
  ctx.mirror?.show(film && { f: film, at: (real.start || 0) + s.position, when: ctx.link.statusAt, plays: s.state === 'playing' && !s.held });
  if (ctx.phone) $('#own').hidden = !ctx.own || card; seen.hidden = !picture || !!ctx.own || !sees || !!film; if (sees && !seen.hidden && seen.src !== sees) seen.src = sees; seen.alt = shot ? 'The item that is on' : 'What guests see now';
  const songs = part ? sections(real, files) : [], heardNow = songs.length > 1 && songs.findLast(x => x.from <= place + 0.05);
  $('#card').hidden = !card; if (card) { put($('#card'), cardOf(ctx, peek ? { ...v, part: peek, real: peek, live: false } : v, length ? place : -1)); if (!peek) followSongs(v, songs, heardNow, place); else if (shownSong !== `peek ${peek.id}`) { shownSong = `peek ${peek.id}`; $('#card').scrollTop = 0; } }
  const tiny = $('#tiny'); tiny.hidden = !card && !film && !shot || !!ctx.own || !wall || !ctx.link.picture; $('#stage').classList.toggle('under', !!film || !!shot); if (!tiny.hidden) { const i = $('img', tiny); if (i.src !== ctx.link.picture) i.src = ctx.link.picture; }
  $('#weak').hidden = !s?.weak;
  // The last half minute, and what comes after it.
  const left = length - at, comes = live && part && part.songs.slice(part.songs.indexOf(s.trackId) + 1).some(id => wayOf(part, id)), last = live && part && !goes && !comes && s.state === 'playing' && length > 40 && left <= 30, ends = $('#ends');
  ends.hidden = !last; if (last) words(ends, `Ends in ${clock(left)}, then ${chosen ? 'it waits for you' : soft && part.atEnd !== 'silence' ? 'the background' : 'silence'}`);

  const song = part && !fading && files[live ? s.trackId : tracksOf(part)[0]], k = song?.key || 0, sung = wall && (k && tuned.add(song.id), tuned.has(song?.id) || show.showKey && (isSung(part, song) || !!song && song.type !== 'photo' && isPick(part.id))), dis = off ? ' disabled' : '';
  const over = !wall ? '' : [s.problem ? `<p class="chip bad">${icon('warn')}<span>${esc(s.problem.part && s.problem.part !== part?.id && v.get(s.problem.part) ? `${v.get(s.problem.part).name}: ${s.problem.text}` : s.problem.text)}</span></p>` : s.note ? `<p class="chip bad">${icon('warn')}<span>${esc(s.note)}</span></p>` : ''].join(''), chips = !wall ? '' : [
    s.bed || s.state === 'paused' && s.bg?.seen ? `<span class="chip sounds">${icon(s.bed ? 'bars' : 'photos')}<span>${esc(bg && !/^background/i.test(bg.name) ? `Background: ${bg.name}` : bg ? bg.name : 'Background')}</span></span>` : '',
    fading ? `<button class="chip go" ${act('keepPlaying')}${dis}>${icon('play')}<span>Keep playing</span></button>` : '',
    sung ? `<span class="chip tune"><span>Key</span><button data-key="-1" data-of="${song.id}" aria-label="Lower key"${off || k <= -KEYS_MOST ? ' disabled' : ''}>${icon('minus')}</button><output>${keyText(k)}</output><button data-key="1" data-of="${song.id}" aria-label="Higher key"${off || k >= KEYS_MOST ? ' disabled' : ''}>${icon('add')}</button></span>` : '',
    s.master ? '' : `<button class="chip off" id="soundOn"${dis}>${icon('muted')}<span>Muted</span></button>`,
    s.still ? `<button class="chip away" ${act('photoAway')}${dis}>${icon('close')}<span>Take the photo away</span></button>` : ''].join('');
  put($('#under'), over + (chips && `<div class="chips">${chips}</div>`));

  const total = live && endless ? icon('endless') : clock(length); put($('#pTime'), part && !photo ? `<b>${peek && no ? `${no} · ` : ''}${clock(place)}</b> <span><i>/ </i>${total}</span>` : ''); // the line is always of the item that plays
  const seek = $('#seek'); seek.disabled = !live || off || photo || !length; setSlide(seek, sliding ?? Math.round(at), Math.max(1, Math.round(length))); seek.setAttribute('aria-valuetext', heardNow ? `${clock(place)}, ${fileWords(files[heardNow.id]).title}` : clock(place)); cutSlide(seek, length ? songs.slice(1).map(x => x.from / length) : []);
  // While a finger moves the line: which song it is there, right above it. It stays inside the player, and its tip points at the place.
  const tip = $('#tip'); tip.hidden = sliding === null || !heardNow || !length; if (!tip.hidden) { put(tip, `<b>${songs.indexOf(heardNow) + 1} · ${esc(fileWords(files[heardNow.id]).title)}</b><small>${clock(place - heardNow.from)} / ${clock(heardNow.long)}</small>`); const line = seek.getBoundingClientRect(), room = $('.time').getBoundingClientRect(), x = 9 + Math.min(1, place / length) * (line.width - 18), w = tip.offsetWidth, left = Math.max(room.left, Math.min(line.left + x - w / 2, room.right - w)) - line.left; tip.style.left = `${left}px`; tip.style.setProperty('--tip', `${Math.max(14, Math.min(x - left, w - 14))}px`); }
  const nowSong = $('#nowSong'); nowSong.hidden = !both || songsOn || !heardNow || !!chips || !!over || last; if (!nowSong.hidden) put(nowSong, `<b>${esc(fileWords(files[heardNow.id]).title)}</b><small>${songs.indexOf(heardNow) + 1} of ${songs.length}</small>`);
  // Back to the beginning, for the item that the player shows. One that is only next, or not begun yet, is there already.
  // In a later song it goes to the beginning of that song, and pressed again to the beginning of the item. Its word says which one comes now.
  const again = $('#again'), later = !!heardNow && songs.indexOf(heardNow) > 0, twice = later && (!live && place - heardNow.from < 0.1 || ctx.backAt?.of === `${part.id} ${heardNow.id}` && performance.now() - ctx.backAt.at < 4000); v.back = later && !twice ? 'song' : 'item'; v.backOf = later ? `${part.id} ${heardNow.id}` : '';
  again.hidden = !part || photo || mode === 'finished'; again.disabled = off || !!peek || !live && !(mode === 'waiting' && v.at > 0); const backTo = !later ? 'Reset' : twice ? 'Reset item' : 'Reset song'; again.title = backTo; again.setAttribute('aria-label', backTo); put(again, `${icon('start')}<span>${backTo}</span>`);
  const keep = $('#keep'), turn = turnOf(ctx, v); keep.hidden = again.hidden; keep.disabled = off || !live; keep.classList.toggle('lit', !!turn.to); keep.setAttribute('aria-pressed', String(!!turn.to)); keep.setAttribute('aria-label', turn.word); keep.title = turn.word; put(keep, `${turnSign(turn.to)}<span>${turn.word}</span>`);
  // To the next song of this item. After the last one it goes round only when the item does.
  const skip = $('#skipSong'), to = live && heardNow ? songs[songs.indexOf(heardNow) + 1] || (rounds ? songs[0] : null) : null; skip.hidden = songs.length < 2 || photo; skip.disabled = off || !to; const extra = JSON.stringify({ at: startOf(to) }); if (skip.dataset.extra !== extra) skip.dataset.extra = extra;
  // During a speech both volume sliders go down, never above 20%, and each remembers its own place.
  const speech = !!s?.quiet, most = speech ? `${Math.round(speechMost(ctx.show) * 100)}%` : '100%', low = speech && !!s.master, loud = Math.round((low ? s.speech : s?.master ?? 0.8) * 100), master = $('#master'); master.disabled = off; master.style.setProperty('--most', low ? most : '100%'); master.setAttribute('aria-label', low ? 'How loud the item is under the speech' : 'Volume'); setSlide(master, loud); words($('#masterSays'), `${master.value}%`); const mute = $('#mute'), silent = !!s && !s.master; mute.disabled = off; mute.setAttribute('aria-pressed', String(silent)); mute.title = silent ? 'Sound on' : 'Mute'; for (const b of [mute, $('#loud')]) { put(b, icon(silent ? 'muted' : low ? 'mic' : 'volume')); b.classList.toggle('off', silent); b.classList.toggle('spoken', low); } $('#vol').hidden = $('#loud').hidden = $('#speech').hidden = $('#bedLoud').hidden = !!ctx.own?.fixed; // only the buttons on the side of an iPhone make it louder or quieter

  // ---- the background ----
  // Its play sign is only there while nothing is heard: before the first item, or with photos that have no song.
  const chip = $('#bgNow'), up = bg && s?.bg?.id === bg.id ? s.bg : null, heardSong = up && files[up.song]; chip.disabled = !show.backgrounds.length && show.lock; chip.classList.toggle('sung', !!heardSong); chip.classList.toggle('on', !!s?.bed); $('#bgSkip').hidden = !(bg?.songs.length > 1); $('#bgSkip').disabled = off || !heardSong;
  put(chip, heardSong ? `<span class="titled"><small>${esc(bg.name)}</small><b>${esc(fileWords(heardSong).title)}</b></span>${icon('down')}` : bg ? `${bedTile(bg, files)}<span>${esc(bg.name)}</span>${icon('down')}` : chip.disabled ? '<span>No background</span>' : `<span>No background yet</span>${icon('down')}`); chip.setAttribute('aria-label', `Background: ${bg?.name || 'none yet'}${heardSong ? `, ${fileWords(heardSong).title}` : ''}`); chip.style.setProperty('--at', heardSong && s.bed && up.long ? `${Math.min(100, ctx.bedAt() / up.long * 100).toFixed(1)}%` : '0%'); chip.title = heardSong ? `${bg.name}: ${fileWords(heardSong).title}` : bg?.name || '';
  $('#bedNow').hidden = !s?.ready || live && (s.tracks > 0 || s.state === 'paused') || !!fading || !!s.bed || !s.background || !heard; $('#bedNow').disabled = off;
  const on = s ? s.background : show.background; setLever($('#bed'), on); put($('#bed i'), icon(on ? 'pause' : 'play')); $('#bed').classList.toggle('under', !s?.bed && live && s.tracks > 0 && s.state === 'playing'); // grey while the item is heard and the background isn't
  const bed = $('#bedVol'), hush = !!s?.bedMuted, value = hush ? 0 : Math.round((speech ? s.bedSpeech ?? s.speech : s?.bedVolume ?? bg?.volume ?? 0.6) * 100); bed.disabled = !bg && !speech; words($('#bedSays'), `${value}%`);
  const quiet = $('#bedMute'); quiet.disabled = off; quiet.setAttribute('aria-pressed', String(hush)); quiet.title = hush ? 'Background sound on' : 'Mute the background'; put(quiet, icon(hush ? 'muted' : speech ? 'mic' : 'volume')); quiet.classList.toggle('off', hush); quiet.classList.toggle('spoken', speech && !hush); for (const el of $$('.bed,#bedSheet')) el.classList.toggle('idle', !s?.bed);
  bed.setAttribute('aria-label', speech ? 'How loud the background is under the speech' : 'How loud the background is'); bed.style.setProperty('--most', most); setSlide(bed, value);
  // The line of the song that is up. It is grey and stands still while nothing is heard, and can be moved then too. A background with only photos has none.
  const inBed = heardSong || bg && (files[bg.songs.find(id => files[id])] || !bg.songs.length && files[bg.video]), long = Math.round(up?.long || inBed?.duration || 0), line = $('#bedSeek'), now = Math.min(long, Math.round(bedSliding ?? ctx.bedAt()));
  // Its line is the wave of the song, so nobody takes it for the line of the item. A plain line only where there is no wave yet.
  $('#bedLine').classList.toggle('waved', !!inBed?.shape); put($('#bedWave'), inBed?.shape ? wave(shapeList(inBed.shape), { bars: 36, p: long ? now / long : 0 }) : '');
  $('#bedLine').hidden = !inBed; line.disabled = off || !long || !(up?.at >= 0); setSlide(line, now, Math.max(1, long)); line.setAttribute('aria-valuetext', `${clock(now)}${inBed ? `, ${fileWords(inBed).title}` : ''}`); words($('#bedAt'), clock(now)); words($('#bedLong'), clock(long));
}

// ---- the bar with Play and Next ----
// The question of a late item: a press that was on its way when it came doesn't answer it, and what lies under it isn't pressed right after it.
let askedAt = -9999; export const askedNow = () => performance.now() - askedAt < 500;
function drawDock(ctx, v) {
  const { s, can } = ctx, { live, fading, mode, part, chosen, then, files } = v, off = !can, photo = part?.list === 'photos', phone = !!ctx.phone; $('#dock').hidden = !v.parts.length && !live && !ctx.ears.on && !ctx.show.backgrounds.some(b => b.songs.length || b.video);
  const last = ctx.link.relay?.last, from = last && Date.now() - last.at < 20000 && last.at > (ctx.saidAt || 0); put($('#dFrom'), from ? `${icon('phone')}<span>${esc(last.text)}</span>` : ''); $('#dFrom').hidden = !from;
  $('#dName').disabled = !phone && !v.peek; put($('#dName'), `${v.peek ? icon(s.state === 'paused' ? 'pause' : 'bars') : ''}<b>${esc(part?.name || (mode === 'finished' ? 'Finished' : 'Nothing on'))}</b>${phone ? icon('down') : ''}`); $('#dCancel').hidden = !chosen; $('#dCancel').disabled = off;
  const { song: way } = v.ways, looped = live && way === 'repeat' && s.tracks > 1 ? sections(v.real, files).findLast(x => x.from <= ctx.position() + 0.05) : null; // with Repeat song on, the time that this song still has
  put($('#dLeft'), !part || photo || fading ? '' : live && way === 'endless' ? icon('endless') : clock(live ? Math.max(0, (looped ? looped.from + looped.long : s.length) - ctx.position()) : Math.max(0, partLength(part, files) - v.at)));
  const play = $('#play'), [text, sign, job] = { playing: ['Pause', 'pause', act('pause')], paused: ['Play', 'play', act('resume')], fading: ['Keep playing', 'play', act('keepPlaying')], waiting: [photo ? 'Show' : 'Play', photo ? 'photos' : 'play', part ? act('play', { id: part.id }) : ''],
    off: phone ? ['Play', 'play', ''] : ['Open the projector', 'laptop', 'data-do="open"'], setup: phone ? ['Play', 'play', ''] : [screen.isExtended ? 'Fill the projector' : 'Show the small window', 'full', 'data-do="fill"'] }[mode] || ['Play', 'play', ''];
  const html = `<button class="play${chosen ? ' rest' : ''}" id="play" ${job}${!job || job.startsWith('data-say') && (off || mode === 'waiting' && s.justEnded) ? ' disabled' : ''}>${icon(sign)}<span>${text}</span></button>`;
  if (play.kept !== html) swap(play, html);
  // The item before it ended by itself just now: Play now stays Play now for a second, so a press meant for it never goes to the item after.
  const n = $('#nextKey'), just = mode === 'waiting' && s.justEnded, up = chosen || (just && s.chosen && part?.id === s.nextId ? part : null), goesTo = up || then, show = up?.list === 'photos'; n.classList.toggle('go', !!up);
  // Two people press Next one after the other. For the second one it has just become Play now, so that press doesn't count.
  if (choice !== (up?.id || null)) { choice = up?.id || null; theirs = up && Date.now() - (ctx.choseAt || 0) > 3000 ? Date.now() : 0; } v.fresh = Date.now() - theirs < 2000; n.disabled = off || !goesTo || !!fading || v.fresh || just && !up;
  put(n, `${icon(!up ? 'skip' : show ? 'photos' : 'play')}<span>${!up ? 'Next' : show ? 'Show now' : 'Play now'}</span><small>${esc(goesTo?.name || 'Last item')}</small>`);
  n.dataset.say = live || up ? 'next' : 'choose'; n.dataset.extra = !goesTo ? '{}' : JSON.stringify({ id: goesTo.id, ...(live || up ? { go: !!up } : {}) });
  const sp = $('#speech'); sp.disabled = off || !live && !s?.bed; sp.setAttribute('aria-pressed', String(!!s?.quiet)); const b = $('#black'), face = faceNow(ctx), several = facesOf(ctx).length > 1; b.disabled = off; b.setAttribute('aria-pressed', String(!!s?.black)); b.classList.toggle('more', several);
  if (several) { for (const a of ['data-say', 'data-extra']) b.removeAttribute(a); b.setAttribute('aria-haspopup', 'menu'); } else { b.dataset.say = 'black'; const [one] = facesOf(ctx); b.dataset.extra = JSON.stringify({ on: !s?.black, ...(s && !('face' in s) && one && one === ctx.show.display2 ? { second: true } : {}) }); b.removeAttribute('aria-haspopup'); }
  put(b, `${icon('display')}<span>${several && face ? displayName(ctx.show, face) : 'Display'}${several ? icon('down') : ''}</span>`);
  // An item that started late or early. The music goes on, and the question waits.
  const times = timesNow(ctx), ask = !off && asks(ctx.show.parts, times), asked = $('#late'), below = !phone && innerWidth < 1024, bar = $('#dock'); if (below !== (asked.parentNode === bar) && !phone) below ? bar.prepend(asked) : $('#controls .keys').before(asked); // in a narrow window only the bar is always in view
  const gone = asked.classList.contains('gone'), about = ask && `${ask.id} ${ask.by}`; if (ask) { if (asked.hidden || gone || asked.about !== about) askedAt = performance.now(); asked.about = about; clearTimeout(asked.timer); asked.classList.remove('gone'); asked.hidden = false; } else if (!asked.hidden && !gone) { asked.classList.add('gone'); asked.timer = setTimeout(() => { asked.classList.remove('gone'); asked.hidden = true; }, 700); } if (ask) put(asked, `<p><b>Started ${lateWords(ask.by)}</b><span>Move the times after it?</span></p><button class="little" ${act('late', { id: ask.id, by: ask.by, move: true })}>Move</button><button class="little" ${act('late', { id: ask.id, by: ask.by, move: false })}>Keep</button>`);
}
// The play button keeps its place in the page, so a finger that is on it is never lost.
function swap(el, html) { if (el.matches(':active')) { setTimeout(() => dispatchEvent(new Event('again')), 200); return; } el.kept = html; const made = document.createElement('div'); made.innerHTML = html; const now = made.firstElementChild; el.innerHTML = now.innerHTML; el.className = now.className; for (const a of ['data-say', 'data-extra', 'data-do', 'aria-label']) if (now.hasAttribute(a)) el.setAttribute(a, now.getAttribute(a)); else el.removeAttribute(a); el.disabled = now.disabled; }

// The song that is on or ready, as a card: its name, its shape and its note.
function cardOf(ctx, v, place) {
  const { part, mode, files, live } = v;
  if (!part) return `<p class="plain">${{ finished: v.parts.some(p => v.bad.has(p.id) && !v.done.includes(p.id)) ? 'No other item can play here' : 'That was the last item', none: 'No item can play here', empty: 'No items yet' }[mode] || ''}</p>`;
  const ids = tracksOf(v.real), f = files[live ? ctx.s.trackId : ids[0]], w = f && fileWords(f), way = live ? null : wayOf(part, ids[0]), kind = way || (!live && goesRound(part) ? 'item' : null), note = part.note ? `<p class="note">${icon('note')}<span>${esc(part.note)}</span></p>` : '', goesOn = !kind ? '' : `<span class="state">${way ? waySign(way) : icon('repeat')}${WAYS[way] || 'Repeat item'}</span>`;
  const picture = part.kind === 'video' ? part.video : part.picture || part.photos[0], photos = part.photos.length, many = photos ? `${photos} photo${photos === 1 ? '' : 's'}` : '';
  const title = `<span class="words" style="flex:1"><span class="cap">${esc(w ? w.title : part.name)}</span><small>${esc(w ? [part.kind === 'video' ? 'Video' : w.more, ids.length > 1 ? `${(live ? ctx.s.track : 0) + 1} of ${ids.length} songs` : '', w.length, many].filter(Boolean).join(' · ') : under(part, files))}</small></span>`;
  const shapes = part.kind === 'video' ? null : shapesOf(v.real, files), list = sections(v.real, files), long = list.reduce((a, x) => a + x.long, 0) || 1, bars = ctx.phone ? 60 : 96, now = live && place >= 0 ? list.findLast(x => x.from <= place + 0.05) : null, ready = ctx.can && (live || mode === 'waiting' && !ctx.s.justEnded);
  // Many songs, or more than one on a phone: a list with their names. A press on one starts it. The one that is on has its wave under it.
  if (part.kind !== 'video' && list.length > (ctx.phone ? 1 : 8)) return `<div class="psongs">${note}${list.map((x, i) => { const t = fileWords(files[x.id]), sign = wayOf(part, x.id), at = startOf(x); return `<div class="psong" data-n="${i}"><button ${live ? act('moveTo', { at, go: true }) : act('play', { id: part.id, at })}${ready ? '' : ' disabled'}><span class="no">${i + 1}</span><span class="tWords"><b>${esc(t.title)}</b>${t.more ? `<small>${esc(t.more)}</small>` : ''}</span>${sign ? waySign(sign) : ''}<span class="n">${clock(x.long)}</span></button></div>`; }).join('')}</div>`;
  // Several songs: each has its own piece of the line with its name under it. A press on either starts that song.
  const line = list.length > 1 && part.kind !== 'video' ? `<div class="parts" style="grid-template-columns:${list.map(x => `minmax(0,${x.long.toFixed(1)}fr)`).join(' ')}">${list.map((x, i) => { const t = fileWords(files[x.id]); return `<div class="part${x === now ? ' on' : ''}${i >= list.length / 2 ? ' late' : ''}"><button ${x === now ? inside(x) : live ? act('moveTo', { at: startOf(x), go: true }) : act('play', { id: part.id, at: startOf(x) })} aria-label="${esc(t.title)}, ${clock(x.long)}"${ready ? '' : ' disabled'}>${shapes ? wave(shapes[i], { bars: Math.max(3, Math.round(bars * x.long / long)), p: now ? (place - x.from) / x.long : -1 }) : ''}<span class="name"><b>${esc(t.title)}</b><small>${clock(x.long)}</small></span></button></div>`; }).join('')}</div>` : shapes ? `<div class="inside" ${now && ready ? inside({ from: 0, long }) : ''}>${wave(shapes.flat(), { bars, p: now ? place / long : -1 })}</div>` : '';
  return `<div class="head">${picture ? thumb(files[picture], part.kind) : ''}${title}${goesOn}</div>${line}${note}`;
}
// A press on the wave of the song that is on goes to that place in it.
const inside = x => `data-from="${x.from}" data-long="${x.long}"`;
// In the list, only the song that is on changes while it plays. So the list itself stays as it is, and no press on it is lost.
function followSongs(v, songs, now, place) {
  const card = $('#card'), list = $('.psongs', card); if (!list) { shownSong = ''; return; }
  const n = songs.indexOf(now), on = list.children.length && $(`.psong[data-n="${n}"]`, list), was = $('.psong.on', list); if (!on) return;
  if (was !== on) { if (was) { was.classList.remove('on'); $('.inside', was)?.remove(); put($('.no', was), String(Number(was.dataset.n) + 1)); $('button', was).removeAttribute('aria-current'); } on.classList.add('on'); put($('.no', on), icon('bars')); $('button', on).setAttribute('aria-current', 'true'); }
  const shapes = shapesOf(v.real, v.files); if (shapes) { let box = $('.inside', on); if (!box) { box = document.createElement('div'); box.className = 'inside'; on.append(box); } if (v.live) Object.assign(box.dataset, { from: now.from, long: now.long }); put(box, wave(shapes[n], { bars: innerWidth < 768 ? 64 : 96, p: v.live || v.at ? (place - now.from) / now.long : -1 })); }
  const key = `${v.part.id} ${n}`; if (key === shownSong) return; const first = !shownSong.startsWith(`${v.part.id} `), looks = !first && touchedAt > 0 && performance.now() - touchedAt < 8000, top = on.offsetTop, end = top + on.offsetHeight + 8, before = card.scrollTop; shownSong = key; if (looks) return;
  if (touchedAt === -1 && !first) { if (end > before + card.clientHeight) card.scrollTop = end - card.clientHeight; } else card.scrollTop = n ? top - 24 : 0; // chosen here just now: it moves no further than it has to
  touchedAt = -9999; if (card.scrollTop !== before) songsMoved = performance.now();
}
const thumb = (f, kind) => `<span class="thumb">${icon(kind)}${f && thumbOf(f) ? `<img src="${esc(thumbOf(f))}" alt="">` : ''}</span>`;
// Where each song of an item begins, and how long it is there.
function sections(part, files) { let from = 0; return tracksToPlay(part, files).map(t => { const x = { id: t.id, from, long: Math.max(0, t.to - t.from) }; from += x.long; return x; }); }
const startOf = x => x?.from ? Math.round(x.from * 100) / 100 + 0.02 : 0;
// The shape of each song of an item, as it will play. Null while one of them isn't known yet.
function shapesOf(part, files) {
  const list = tracksToPlay(part, files); if (!list.length || list.some(t => !files[t.id].shape)) return null; const long = list.reduce((a, t) => a + t.to - t.from, 0) || 1, out = [];
  for (const t of list) { const all = shapeList(files[t.id].shape), full = files[t.id].duration || 1, n = Math.max(1, Math.round((t.to - t.from) / long * 192)); out.push(Array.from({ length: n }, (_, i) => all[Math.min(all.length - 1, Math.floor((t.from + (i + 0.5) / n * (t.to - t.from)) / full * all.length))])); } return out;
}

// ---- the run of show ----
// The background that is on, or comes next.
const bgOf = ({ s, show }, v) => bedOf(show, s?.bg?.id) || (s && 'bg' in s ? null : bedAt(show, v.parts.findIndex(p => p.id === v.part?.id)));
// The backgrounds, after the last item. A press takes that one, like in the menu beside the switch.
function bedRows(ctx, v) {
  const { s, show } = ctx, now = bgOf(ctx, v), on = !!s && !!(s.bed || s.bg?.seen), works = s ? s.background : show.background;
  return `<div class="title"><h3>Backgrounds</h3></div><div class="rows">${bedsInOrder(show).map(({ bed: b, at }) => `<div class="row${b !== now ? '' : on ? ' live' : ' chosen'}" data-row="${b.id}"><span class="no">${b === now && on ? icon('bars') : ''}</span><time></time>${bedTile(b, show.files)}<span class="words"><button class="pick" ${b === now || !ctx.can ? 'disabled' : `data-bg="${b.id}"`} title="${esc(b.name)}">${esc(b.name)}</button><small>From ${two(at + 1)} · ${bedLine(b) || 'Empty'}</small></span><span class="end">${b !== now ? '' : on ? 'Playing' : works ? 'Ready' : 'Off'}</span></div>`).join('')}</div>`;
}
let shown = '', searched = false;
const nothing = q => q ? `Nothing found for “${esc(q)}”${library.cat ? ` in ${esc(library.cat)}` : ''}` : `Nothing in ${esc(library.cat)}`;
function drawRun(ctx, v, editor) {
  const { s, show } = ctx, times = timesNow(ctx), { parts, files, live, part, chosen, held, mode, bad } = v, i = parts.findIndex(p => p.id === part?.id), edits = editor.mode, next = parts.findIndex(p => p.id === (isPick(s?.nextId) ? s.planned : s?.nextId)), last = parts.findIndex(p => p.id === s?.lastId), begun = live || v.done.length > 0, came = i >= 0 ? i : next >= 0 ? next : last >= 0 ? last + 1 : 1 + parts.findLastIndex(p => v.done.includes(p.id)); // came: how far the day is. What stands before it and wasn't played was passed over
  const hits = library.day ? dayHits(show) : null, none = hits && !hits.size; if (searched && !hits) shown = ''; searched = !!hits; // after a search the list goes back to what matters now
  $('#form').hidden = edits !== 'edit'; $('#list').hidden = edits === 'edit'; $('#beds').hidden = edits === 'edit' || !!hits || edits !== 'arrange' && !show.backgrounds.length; $('#beds').classList.toggle('arrange', edits === 'arrange');
  // The pencil stands at the end of the search, and Done in the same place. The bar above the tabs is only there for something that is open.
  put($('#tools'), edits === 'arrange' ? `<span class="adds"><button class="key" data-edit="add">${icon('plus')}To tentative</button><button class="key" id="addFiles">${icon('plus')}Files</button><button class="square" data-edit="undo" aria-label="Cancel the changes" title="Cancel the changes">${icon('close')}</button></span><button class="key go" data-edit="done">Done</button>` : edits || show.lock ? '' : `<button class="square" data-edit="arrange" aria-label="Edit the tentative">${icon('pencil')}</button>`);
  if (edits === 'edit') return; put($('#runBar'), '');
  if (editor.lifting) return; const list = $('#list'), order = edits === 'arrange'; list.classList.toggle('arrange', order); list.classList.toggle('untimed', !order && !parts.some(p => p.time));
  if (none) { const q = library.query.trim(), n = q ? search(show, Object.values(show.files).filter(f => !library.cat || inCategory(fileCategories(show, f), library.cat)), q).length : 0; return put(list, `<li class="empty"><b>${nothing(q)}</b>${n ? `<button class="key" data-do="inFiles">Show ${n} ${n === 1 ? 'file' : 'files'}</button>` : ''}</li>`); }
  if (order) return put(list, editor.rows(v, hits)); put($('#beds'), bedRows(ctx, v)); $('#beds').classList.toggle('untimed', list.classList.contains('untimed'));
  const ready = !live && !v.fading && s?.ready ? part?.id : null, free = freeNow(ctx), first = !s && ctx.stand ? part?.id : null; // first: the projector isn't on, and it opens with this one
  put(list, !parts.length ? `<li class="empty"><b>No items yet</b>${show.lock ? '' : `<button class="key go" data-edit="files">${icon('plus')}Add files</button>`}</li>` : parts.map((p, n) => {
    if (hits && !hits.has(p.id)) return ''; const on = live && p.id === part?.id, up = p.id === chosen?.id || p.id === first && !held, is = p.id === ready, wrong = bad.get(p.id), stop = held?.id === p.id, done = v.done.includes(p.id) && !on && !up && !is && !stop, past = begun && n < came && !done && !on && !up && !is && !stop, long = wrong ? '' : lasts(p, files);
    const end = on ? s.state === 'paused' ? 'Paused' : s.held ? 'Starting' : 'Playing' : stop && !ctx.phone ? 'Stopped' : past ? 'Not played' : (long && `<span class="len">${long}</span>`) + (up ? first ? 'Ready' : 'Up next' : is ? 'Ready' : done ? icon('tick') : '');
    return `<li class="row${on || is ? ' live' : up || stop ? ' chosen' : done || past ? ' gone' : ''}" data-row="${p.id}"${on ? ' aria-current="true"' : ''}><span class="no">${on ? icon(s.state === 'paused' ? 'pause' : 'bars') : is ? icon('play') : two(n + 1)}</span><time>${timeCell(p, times)}</time>${tile(p, files, mainDisplay(show))}
      <span class="words"><button class="pick" ${wrong === NOT_HERE ? 'data-do="files"' : wrong ? show.lock ? 'disabled' : `data-open="${p.id}"` : on && v.peek ? 'data-look=""' : up && !v.peek ? 'data-look="next"' : on || is || up || !free ? 'disabled' : act('choose', { id: p.id })} title="${esc(p.name)}">${esc(p.name)}</button><small>${p.category ? `<b class="phoneOnly a" style="display:inline">${esc(p.category)} · </b>` : ''}${ctx.phone && p.time ? `<b class="phoneOnly" style="display:inline">${timeLine(p, times)} · </b>` : ''}${wrong ? `<span class="bad">${icon('warn')} ${esc(wrong)}</span>` : esc(under(p, files, false))}</small></span>${catTag(p.category)}<span class="end" title="${done ? 'Played' : ''}">${end}</span></li>`;
  }).join(''));
  // The list follows the show: the item that matters now stays in view. On a phone the page itself never moves by itself. It waits while a mouse has just chosen in it.
  const focus = chosen?.id || part?.id || ''; if (focus !== shown && list.offsetParent && Date.now() - (ctx.listAt || 0) > 1500) { shown = focus; const box = $('#runBox'), r = focus && list.querySelector(`[data-row="${CSS.escape(focus)}"]`); if (r && box.scrollHeight > box.clientHeight + 2) { const h = r.offsetHeight, y = r.offsetTop - box.offsetTop; box.scrollTop = Math.max(y + 3 * h - box.clientHeight, Math.min(box.scrollTop, y - 2 * h)); } }
}

// ---- the library ----
// day: the day itself is open, and none of the lists.
export const library = { day: true, which: 'music', query: '', cat: '', choose: false, fresh: null }; // cat: only this category is shown. choose: the songs of an open background are being ticked. fresh: new files that somebody has just asked to see
// The search looks in all lists, and the open one comes first.
export const found = show => { const { which, query, cat } = library, all = Object.fromEntries(Object.entries(lists(show)).map(([k, list]) => [k, list.filter(f => !cat || inCategory(fileCategories(show, f), cat))])), here = all[which] || []; return query.trim() ? search(show, [...here, ...Object.values(all).flatMap(l => l === here ? [] : l)], query) : here; };
// The items that the day shows while somebody searches, or has chosen a category. Null when it shows all of them.
export const dayHits = show => { const { query, cat } = library, hits = searchDay(show, query); return !cat ? hits : new Set(show.parts.filter(p => inCategory(p.category, cat) && (!hits || hits.has(p.id))).map(p => p.id)); };
// The categories that the open list has. A search looks in all lists of files.
export const catsHere = show => { const { day, which, query, choose } = library, all = lists(show), of = choose ? all.music : query.trim() ? Object.values(all).flat() : all[which] || [], has = day && !choose ? show.parts.map(p => p.category) : of.flatMap(f => fileCategories(show, f)); return categoriesOf(show).filter(c => has.some(x => x && inCategory(x, c))); };
export const catTag = c => `<span class="cat${c ? '' : ' none'}" title="${esc(c)}">${esc(c)}</span>`;
export const choices = (all, first, now = null) => `<option value="">${first}</option>${all.map(c => `<option${c === now ? ' selected' : ''}>${esc(c)}</option>`).join('')}`;
// What the menu of an item or a file also has. The filter has none of it.
export const MORE = all => `<option value="+">New category…</option>${all.length ? '<option value="-">Delete a category…</option>' : ''}`;
function drawFilter(ctx) {
  const el = $('#cat'), all = catsHere(ctx.show); if (library.cat) library.cat = all.find(c => inCategory(c, library.cat)) || ''; ctx.state.only = library.cat;
  put(el, choices(all, ctx.phone && !library.cat ? 'Category' : 'All categories')); if (el.value !== library.cat) el.value = library.cat; el.classList.toggle('on', !!library.cat);
}
function drawLibrary(ctx, v, editor) {
  const { s, show, state } = ctx, { which, query } = library, files = found(show), adds = !show.lock && editor.mode, live = v.live, all = categoriesOf(show);
  const open = editor.mode === 'edit' ? [['day', editor.tab, 'pencil'], ...TABS] : [['day', 'Tentative', 'clock'], ...TABS]; document.body.dataset.list = library.day ? 'day' : 'files';
  const have = lists(show), many = id => id === 'day' ? editor.mode === 'edit' && editor.holds : have[id]?.length; // how many files each list has, also while something is searched, and the open item
  put($('#tabs'), open.map(([id, name, sign]) => `<button class="tab" role="tab" data-tab="${id}" aria-selected="${library.day ? id === 'day' : id === which && !query.trim()}">${icon(sign)}<span>${name}${many(id) ? ` <small>${many(id)}</small>` : ''}</span></button>`).join('')); const bare = !library.choose && library.day && !editor.mode && !show.parts.length; $('#findRow').hidden = bare && !!show.lock || !library.choose && library.day && editor.mode === 'edit'; for (const id of ['#find', '#cat']) $(id).hidden = bare; if (library.day) return;
  put($('#cards'), !files.length ? `<p class="nothing">${query.trim() || library.cat ? nothing(query.trim()) : NONE[which]}</p>` : files.map(f => {
    const id = pickId(f.id), fresh = library.fresh?.includes(f.id), on = s?.still?.id === id || live && (s.currentId === id || s.trackId === f.id), up = !on && (s ? s.nextId === id && (s.chosen || s.state === 'waiting') : !!ctx.stand && v.part?.id === id), wrong = state.problem(partOf(show, id)), { title, more, length } = fileWords(f), picture = thumbOf(f), of = fileCategories(show, f), sorts = adds && editor.mode === 'arrange', sort = sorts ? `<span class="sorts"><select class="sort" data-sort-file="${f.id}" aria-label="Category of ${esc(title)}">${choices(all, 'No category', of[0])}${MORE(all)}</select><button class="little swap" data-rename="${f.id}" aria-label="Rename ${esc(title)}">${icon('pencil')}Rename</button><button class="little swap" data-swap="${f.id}" aria-label="Replace ${esc(title)}"${usedIn(show, f.id).length ? '' : ' disabled'}>${icon('swap')}Replace</button><button class="little swap cut" data-erase="${f.id}" aria-label="Delete ${esc(title)}">${icon('bin')}Delete</button></span>` : '';
    const small = wrong ? `<span class="bad">${icon('warn')} ${esc(wrong)}</span>`  : [esc(sorts ? '' : of.join(', ')), isPlaceholder(f) ? '<span class="tag">Placeholder</span>' : '', length, esc(more), f.key ? `Key ${keyText(f.key)}` : ''].filter(Boolean).join(' · ');
    const name = `<b title="${esc(title)}">${esc(title)}</b>`, { short, all: places, other } = placesOf(show, f.id), where = short ? `<small class="used" title="${esc(places.join('\n'))}">${esc(short)}</small>` : other.length ? `<small>Only in ${esc(other.join(', '))}</small>` : '<small>Not in the tentative</small>';
    const k = f.key || 0, keys = adds && isSung(null, f) && (ctx.show.showKey || k) ? `<span class="tune"><button data-key="-1" data-of="${f.id}" aria-label="Lower key of ${esc(title)}"${k <= -KEYS_MOST ? ' disabled' : ''}>${icon('minus')}</button><output>${keyText(k)}</output><button data-key="1" data-of="${f.id}" aria-label="Higher key of ${esc(title)}"${k >= KEYS_MOST ? ' disabled' : ''}>${icon('add')}</button></span>` : '', takes = editor.mode === 'edit' && adds ? editor.takes(f) : adds ? editor.has(f.id) ? 'has' : 'add' : '', its = editor.mode === 'edit' ? editor.what.toLowerCase() : 'tentative', plus = takes === 'has' ? editor.cuts(f) ? `<button class="press in" data-out="${f.id}" aria-label="Take ${esc(title)} out of the ${its}">${icon('tick')}</button>` : `<span class="press">${icon('tick')}</span>` : takes ? `<button class="press add" data-put="${f.id}" aria-label="${takes === 'swap' ? `Replace it with ${esc(title)}` : `Add ${esc(title)} to ${editor.mode === 'edit' ? `the ${its}` : 'a new item'}`}">${icon(takes === 'swap' ? 'swap' : 'plus')}</button>` : '', hears = ctx.ears.on === f.id, soon = !!ctx.phone && !f.online && ctx.state.away.has(f.id), hear = f.type === 'photo' || ctx.own ? '' : `<button class="press hear" data-hear="${f.id}" aria-label="${hears ? 'Stop listening to' : 'Listen to'} ${esc(title)}" aria-pressed="${hears}"${soon ? ' title="Not online yet"' : ''}${wrong || soon ? ' disabled' : ''}>${icon('ears')}</button>`, press = hear + (adds ? keys + plus : on ? `<span class="press">${icon(f.type === 'photo' ? 'tick' : s.state === 'paused' ? 'pause' : 'bars')}</span>` : up && !s ? `<span class="press">${icon('tick')}</span>` : `<button class="press${up ? ' up' : ''}" ${up ? act('next', { id, go: true }) : act('choose', { id })} aria-label="${up ? `Play ${esc(title)} now` : `Choose ${esc(title)}`}"${!freeNow(ctx) || wrong || up && v.fresh ? ' disabled' : ''}>${up ? 'Next' : icon('play')}</button>`);
    return `<div class="card${on ? ' live' : up ? ' chosen' : fresh ? ' fresh' : ''}" data-file="${f.id}"${show.lock ? '' : ' data-lift'}><span class="tile">${icon({ song: 'music', photo: 'photos', video: 'video' }[f.type])}${picture ? `<img src="${esc(picture)}" alt="" loading="lazy" draggable="false">` : ''}</span><span class="words">${adds ? name : `<button class="pick" ${on && v.peek ? 'data-look=""' : up && !v.peek && live ? 'data-look="next"' : on || up || wrong || !freeNow(ctx) ? 'disabled' : act('choose', { id })}>${name}</button>`}${small ? `<small>${small}</small>` : ''}${where}</span>${press}${sort}</div>`;
  }).join(''));
}

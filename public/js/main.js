// What the laptop page and the phone page share: they draw the same screen, and the same presses do the same things.
import { KEYS_MOST, RUNS, bedAt, bedOf, bedsInOrder, dayTime, goesRound, isTube, openRun, partOf, partsOf, pickId, runOf, setWay, speechMost, tracksOf, tubeOf, videoIdFromLink, wayOf, ytAccessHeaders, ytAllowedHere } from './logic.js';
import { startEditor } from './edit.js';
import { startDrawers } from './drawers.js';
import { startEars } from './ears.js';
import { Mirror } from './mirror.js';
import { askedNow, build, dayHits, draw as paint, found, lentOf, library, phonesOn, bedSlideTo, choseSong, slideTo, songsStill, followAgain, touchedSongs, viewTo, faceWays, tick, wentBack } from './screen.js';
import { $, $$, AGAIN, ask, bedLine, bedTile, esc, fileWords, fill, fingerOn, icon, onlyCloses, put, takes, whenFree } from './ui.js';
import { downloadTube, endYtReplace, localFileId, savedFileId } from './tubedl.js';

// ctx: { phone, state, link, show, s, can, own, position(), bedAt(), say() }. warns: lines above the player. after: what else a page draws.
export function start(ctx, { warns, after = () => {}, jobs = {} }) {
  build(ctx.phone); ctx.mirror = new Mirror($('#film'), ctx.state); const { state, link } = ctx, say = ctx.say; let editor = null, drawers = null, v = null;
  ctx.say = (order, extra) => {
    const theirs = turned[order]; if (theirs && Date.now() - theirs.at < 1200 && theirs.by && !(extra && 'which' in extra)) return; // two people press Speech or Display at the same moment: both want it, so the second press doesn't take it back. One that was chosen in the menu of Display is meant as it says
    if (theirs) theirs.mine = Date.now(); if (['next', 'choose', 'pick', 'play'].includes(order)) ctx.choseAt = Date.now(); if (['next', 'choose', 'pick'].includes(order) && extra?.id) ctx.looked = extra.id; if (['next', 'pick', 'play', 'space', 'resume', 'goBack'].includes(order)) ctx.startedAt = Date.now(); if (order !== 'phones') ctx.saidAt = Date.now(); return say(order, extra); // so that this device knows its own presses from those of others
  };
  const turned = { quiet: { at: 0 }, black: { at: 0 } }, notice = s => { for (const [k, x] of Object.entries(turned)) { const on = s ? !!s[k] : undefined; if (x.on !== undefined && on !== undefined && on !== x.on) { x.at = Date.now(); x.by = !(k === 'black' && s.returned) && Date.now() - Math.max(x.mine || 0, ctx.startedAt || 0) > 1500; } x.on = on; } };
  // While somebody looks for something in the list, it doesn't follow the show.
  for (const [type, more] of [['pointerdown', 0], ['pointermove', 2500], ['wheel', 2500]]) $('#runBox').addEventListener(type, () => { ctx.listAt = Date.now() + more; }, { capture: true, passive: true });
  // A warning that comes in moves the lists down. A press that was already on its way would land on something else.
  let moved = -9999, shifted = [], many = false; const begun = performance.now(), warned = () => { if (fingerOn(document.documentElement)) return whenFree(draw); const el = $('#warn'), old = el.offsetHeight; put(el, warns().join('')); if (el.offsetHeight !== old && performance.now() - begun > 3000) moved = performance.now(); }; // while the page opens nobody presses yet
  for (const [id, when] of [['#runBox', () => moved], ['#cards', e => Math.max(moved, shifted[$$('#cards .card').indexOf(e.target.closest('.card'))] ?? -9999)]]) $(id).addEventListener('click', e => { if (e.detail && performance.now() - when(e) < 300) { e.preventDefault(); e.stopPropagation(); } }, true);
  $('#late').addEventListener('click', e => { if (e.detail && askedNow()) { e.preventDefault(); e.stopPropagation(); } }, true);
  // The same when a file comes or goes by itself, or the line above them does: only the places where another file stands now, not one that comes at the end. After a press on another tab the person looks again.
  let cards = [], high = 0, opened = '', told = false, shift = false; const lined = () => { const came = !!state.news.length, late = !!$('#news [data-say=late]'); if (came !== told || late !== shift) { told = came; shift = late; moved = performance.now(); } const now = $$('#cards .card').map(x => x.dataset.file), news = $('#news').offsetHeight, list = `${library.day}|${library.which}|${library.query}|${editor.mode}|${library.tube?.asked}|${library.tube?.busy}`; if (list !== opened) { if (opened.split('|')[0] !== String(library.day) || !came) moved = -9999; shifted = []; } else now.forEach((id, i) => { if (i < cards.length && cards[i] !== id || news !== high) shifted[i] = performance.now(); }); cards = now; high = news; opened = list; };
  function draw() {
    const there = !!ctx.show; $('#deck').hidden = !there || ctx.opening?.(); $('#gear').hidden = !there; for (const x of ctx.phone ? [] : $$('#lock,#phones')) x.hidden = !there; warned(); if (!there) return after(null);
    for (const list of [ctx.s?.lent, !ctx.s && ctx.place?.()?.lent, library.tube?.list?.map(x => lentOf(x, library.which === 'music'))]) if (list) state.borrow(list); state.lendTo(state.show); // videos of YouTube that aren't in the show
    notice(ctx.s); if (ctx.s) loudest(ctx.s); fillScreen(); v = paint(ctx, editor); if (ctx.phone && !!v.many !== many) { many = !!v.many; if (performance.now() - begun > 3000) moved = performance.now(); } sameMenu(); drawWays(); editor.draw(); lined(); ears.draw(); drawers.draw(); after(v); if (ctx.phone) { if (ctx.opening?.()) $('#dock').hidden = true; guard(); }
  }
  const ears = ctx.ears = startEars(ctx, () => draw()); editor = ctx.editor = startEditor(ctx, () => draw()); drawers = startDrawers(ctx, () => draw());

  // ---- switches that count for the whole show ----
  async function lock() {
    const on = !state.show.lock; if (on && !await editor.leave()) return; if (!on && await ask('Unlock the show?', [['yes', 'Unlock', 'go'], ['no', 'Cancel']]) !== 'yes') return;
    state.edit(show => { show.lock = on; }, true);
  }
  // A phone that plays by itself keeps the background for itself.
  function flip(order, field) { const s = ctx.s, on = field === 'background' && !!s?.silent || !(s ? s[field] : state.show[field]); ctx.say(order, { on }); if (ctx.own) return draw(); if (s) { s[field] = on; if (field === 'background') s.silent = false; } state.edit(show => { show[field] = on; }, true); }
  function key(id, by, all) { const value = Math.max(-KEYS_MOST, Math.min(KEYS_MOST, ((all ? state : ctx).show.files[id]?.key || 0) + by)); if (ctx.own && !all) { ctx.say('key', { id, value }); draw(); } else state.setKey(id, value); }

  // ---- sliders. While a finger moves one, the sound follows it a few times a second ----
  const gap = ctx.phone && !ctx.own ? 160 : 60, sent = new Map();
  const soon = (order, extra) => { const x = sent.get(order) || { at: 0 }; sent.set(order, x); clearTimeout(x.timer); const go = () => { x.at = performance.now(); ctx.say(order, extra); }; performance.now() - x.at > gap ? go() : x.timer = setTimeout(go, gap); };
  // The background that belongs to this moment: the one the player has, or the one of the item that is ready.
  const bedNow = show => bedOf(show, ctx.s?.bg?.id) || bedAt(show, show.parts.findIndex(p => p.id === v?.part?.id));
  // The speaker sign: the sound goes off, and comes back as loud as it was.
  // When the slider was pulled down to nothing, it is the level that it stood at before that. An older laptop doesn't tell it, so this page remembers it too.
  let stood = null; const loudest = s => { if (s.master !== stood?.v) stood = { v: s.master, at: Date.now(), was: stood && Date.now() - stood.at > 1000 && stood.v || stood?.was }; };
  function turnSound(on) { const { s } = ctx; if (!ctx.can || on === !!s.master) return; clearTimeout(sent.get('master')?.timer); const to = on ? { value: s.muted ?? s.loud ?? stood?.was ?? 0.8 } : { value: 0, mute: true }; Object.assign(s, { muted: on ? null : s.master, master: to.value }); ctx.say('master', to); draw(); }
  // The same for the background alone. Its volume goes along, for a projector window that doesn't know this yet.
  function muteBed() { const { s } = ctx; if (!ctx.can) return; clearTimeout(sent.get('bedVolume')?.timer); s.bedMuted = !s.bedMuted; ctx.say('bedVolume', { value: s.bedVolume, mute: s.bedMuted }); draw(); }
  let seeking = 0, bedSeeking = 0; const seekDone = () => { clearInterval(seeking); seeking = 0; slideTo(null); draw(); };
  // During a speech the two volume sliders set how loud the item and the background are then, never above 20%. What a slider was for when the finger came down stays, also when the speech ends meanwhile.
  const held = {}, under = id => held[id] ??= !!ctx.s?.quiet && !!ctx.s[id === 'master' ? 'master' : 'bedVolume'], most = (id, v) => { const el = $(`#${id}`), top = Math.round(speechMost(ctx.show) * 100); if (v > top) { v = el.value = top; fill(el); } return v / 100; };
  const talk = (id, order, v) => { const value = most(id, v); if (ctx.s) { ctx.s[order] = value; if (id === 'bedVol') ctx.s.bedMuted = false; } soon(order, { value }); draw(); }, keepTalk = (k, v) => ctx.own || state.edit(show => { show[k] = Math.min(speechMost(show), v / 100); }, true);
  const louder = value => { ctx.say('speech', { value }); keepTalk('quietTo', value * 100); }; // the keys + and -
  let stepped = null; const bedStep = step => { const { s } = ctx; if (s.bedMuted) return step > 0 && muteBed(); const was = stepped?.v ?? (s.quiet ? s.bedSpeech ?? s.speech : s.bedVolume) * 100, v = Math.min(s.quiet ? Math.round(speechMost(ctx.show) * 100) : 100, Math.max(0, Math.round((was + step) / 5) * 5)); clearTimeout(stepped?.timer); stepped = { v, timer: setTimeout(() => { stepped = null; }, 700) }; slides.bedVol.input(v); slides.bedVol.change(v); };
  const slides = {
    seek: { input: v => { clearInterval(seeking); slideTo(v); draw(); }, change: value => { // the line stays under the finger until the player is there. In a preview it sets only where the looked-at item will begin — and only on a player that knows nextAt (an older one would seek what guests hear)
      if (v?.peek) { const id = v.peek.id, s = ctx.s; if (!s || !('nextAt' in s)) { seekDone(); return; } if (value <= 0.05) { ctx.say('moveTo', { at: 0, next: true, id }); s.nextAt = null; seekDone(); return; } ctx.say('moveTo', { at: value, next: true, id }); s.nextAt = { id, at: value }; const from = Date.now(); clearInterval(seeking); seeking = setInterval(() => { const n = ctx.s?.nextAt; if (n?.id === id && Math.abs(n.at - value) < 1.5 || Date.now() - from > 2000) seekDone(); }, 100); draw(); return; }
      ctx.say('moveTo', { at: value }); const from = Date.now(); clearInterval(seeking); seeking = setInterval(() => { if (Math.abs(ctx.position() - value) < 1.5 || Date.now() - from > 2500) seekDone(); }, 100);
    } },
    master: { input: value => { if (under('master')) return talk('master', 'speech', value); if (ctx.s) Object.assign(ctx.s, { master: value / 100, muted: null }); soon('master', { value: value / 100 }); draw(); }, change: value => { const speech = under('master'); delete held.master; if (speech) keepTalk('quietTo', value); } }, // the volume slider is always the hall's volume, also while an item is only previewed
    bedSeek: { input: v => { clearInterval(bedSeeking); bedSlideTo(v); draw(); }, change: v => { ctx.say('bedMoveTo', { at: v, song: ctx.s?.bg?.song }); const from = Date.now(); clearInterval(bedSeeking); bedSeeking = setInterval(() => { if (Math.abs(ctx.bedAt() - v) < 1.5 || Date.now() - from > 2500) { clearInterval(bedSeeking); bedSlideTo(null); draw(); } }, 100); } },
    earSeek: { input: v => ears.seek(v), change: v => ears.seek(v, true) },
    bedVol: { input: v => { if (under('bedVol')) return talk('bedVol', 'bedSpeech', v); if (ctx.s?.quiet) v = most('bedVol', v) * 100; if (ctx.s) { Object.assign(ctx.s, { bedVolume: v / 100, bedMuted: false }); soon('bedVolume', { value: v / 100 }); } draw(); }, change: v => { const speech = under('bedVol'); delete held.bedVol; if (speech) return keepTalk('bedQuiet', v); if (ctx.s?.quiet) v = most('bedVol', v) * 100; if (!ctx.own) state.edit(show => { const b = bedNow(show); if (b) b.volume = v / 100; }, true); } },
  };
  for (const type of ['input', 'change']) $('#page').addEventListener(type, e => slides[e.target.id]?.[type]?.(Number(e.target.value)));

  // ---- the picture over the whole screen ----
  const stage = $('#stage'), whole = on => { if (!on && (filled || fills())) { shuts(filled || fills()); filled = null; } stage.classList.remove('filled'); stage.classList.toggle('whole', on); draw(); };
  // An item can say that its video, with the words of the song, fills the screen of every device that follows the laptop. It goes with the item. Somebody who closes it before that has closed it until the item is over.
  // A photo from the list only changes what guests see. shut: it stays closed over a bad connection and a reload too, until that item is over.
  let filled = null, shut = sessionStorage.getItem('shut'), typedAt = 0; const shuts = id => { shut = id; id ? sessionStorage.setItem('shut', id) : sessionStorage.removeItem('shut'); };
  const fills = () => { const { s, own } = ctx, p = ctx.phone && !own && s?.ready && s.state !== 'waiting' && ctx.show && partOf(ctx.show, s.currentId); return p && p.kind === 'video' && p.fill ? p.id : null; };
  for (const type of ['input', 'focusin']) document.addEventListener(type, e => { if (e.target.matches?.('input:not([type=range]),textarea,select')) typedAt = performance.now(); });
  function fillScreen() {
    const id = fills(); if (shut && shut !== id && ctx.s?.ready && ctx.show) shuts(null); if (filled && filled !== id) { filled = null; stage.classList.remove('whole', 'filled'); }
    if (!id || filled || shut || document.fullscreenElement || stage.classList.contains('whole') || performance.now() - typedAt < 8000 && document.activeElement?.matches?.('input:not([type=range]),textarea,select,option')) return; filled = id; for (let i = 0; i < 2 && $('.menu'); i++) dispatchEvent(new Event('closemenus')); document.activeElement?.blur?.(); viewTo('video'); stage.classList.add('whole', 'filled'); // not while somebody types
  }
  async function full() { if (document.fullscreenElement) return document.exitFullscreen(); if (stage.classList.contains('whole')) return whole(false); if (menu?.id === 'mainSheet') closeMenu(); try { await stage.requestFullscreen({ navigationUI: 'hide' }); } catch { whole(true); } } // an iPhone can't do it, so the picture covers the page there
  document.addEventListener('fullscreenchange', e => { if (e.target === stage && !document.fullscreenElement && fills()) shuts(fills()); draw(); }); // closed there too

  // ---- the day and the lists of files, one of them at a time ----
  // On a phone the page scrolls. A list opens where it was left, and its bar stays where it is.
  const field = $('#search'), left = {}, run = $('#run'), placeOf = () => library.day ? 'day' : library.which;
  function openTab(which, keep = '') { // keep: what was typed in the search
    const y = ctx.phone ? scrollY : 0, top = ctx.phone ? run.getBoundingClientRect().top + y : 0; left[placeOf()] = y > top ? y : 0; library.day = which === 'day'; if (!library.day) library.which = which; library.query = field.value = keep; $('#noSearch').hidden = !keep; library.tube = null; endYtReplace(); closeDlMenu();
    draw(); if (ctx.phone) { if (y > top) scrollTo(0, Math.max(top, left[placeOf()] || 0)); } else if (!library.day) $('#lib').scrollTop = 0;
  }
  ctx.openTab = openTab; ctx.noSearch = () => { if (library.query || library.cat) { library.query = field.value = library.cat = ''; $('#noSearch').hidden = true; draw(); } };

  // ---- another background, by hand ----
  // The backgrounds, and under them the songs of the one that belongs to this moment.
  function inMenu(show, now) {
    const no = ctx.can ? '' : ' disabled', songs = (now?.songs || []).filter(id => show.files[id]), at = ctx.s?.bg?.id === now?.id ? ctx.s?.bg?.song : null; 
    const rows = songs.map(id => { const w = fileWords(show.files[id]), here = id === at; return `<button class="msong" role="menuitemradio" aria-checked="${here}" data-bgsong="${id}"${no}><span class="no">${here ? icon(ctx.s.bed ? 'bars' : 'play') : ''}</span><span class="sWords"><b>${esc(w.title)}</b><small>${esc(w.more)}</small></span><span class="n">${w.length}</span></button>`; }).join('');
    if (ctx.phone) return put($('#bedList'), `<div class="beds">${bedsInOrder(show).map(({ bed: b }) => `<button class="key${b.id === now?.id ? ' on' : ''}" aria-pressed="${b.id === now?.id}" data-bg="${b.id}"${no}>${esc(b.name)}</button>`).join('')}<span class="gap"></span>${state.locked ? '' : `<button class="square" data-edit="beds" aria-label="Edit backgrounds">${icon('pencil')}</button>`}</div><div class="songs">${rows}</div>`);
    put(menu, `<div class="top">${bedsInOrder(show).map(({ bed: b }) => `<button role="menuitemradio" aria-checked="${b.id === now?.id}" data-bg="${b.id}"${no}>${bedTile(b, show.files)}<span class="words"><b>${esc(b.name)}</b><small>${bedLine(b) || 'Empty'}</small></span></button>`).join('')}${songs.length > 1 ? `<h4>Songs of ${esc(now.name)}</h4>${rows}` : ''}</div>${state.locked ? '' : `<button class="foot" data-edit="beds">${icon('pencil')}Edit backgrounds</button>`}`);
  }
  // The song that is on can change while the menu is open.
  function sameMenu() { const list = menu?.id === 'bedSheet' ? $('.songs', menu) : menu?.firstChild; if (!['bgMenu', 'bedSheet'].includes(menu?.id)) return; const { show } = ctx, now = bedNow(show), top = list?.scrollTop; inMenu(show, now); const fresh = menu.id === 'bedSheet' ? $('.songs', menu) : menu.firstChild; if (fresh && fresh !== list) fresh.scrollTop = top; if (menu.id === 'bgMenu') fit(menu, $('#bgNow')); }
  let menu = null; const SHEETS = ['bedSheet', 'mainSheet'], opener = () => $({ eventMenu: '#event', mainSheet: '#dName' }[menu?.id] || '#bgNow'), closeMenu = back => { const b = opener(); if (SHEETS.includes(menu?.id)) { menu.hidden = true; menu.classList.remove('menu'); if (menu.id === 'mainSheet') { $('#controls').prepend($('.time')); setTimeout(longer); } } else menu?.remove(); menu = null; b.setAttribute('aria-expanded', 'false'); if (back === true) b.focus({ preventScroll: true }); };
  // A menu is always exactly as wide as its button, and stands right at it, also when the button gets another size while it is open.
  const fit = (list, b) => { const r = b.getBoundingClientRect(), to = [`${r.width}px`, `${r.left + (list.style.position === 'fixed' ? 0 : scrollX)}px`]; if (!r.width) return; if (list.style.width !== to[0]) [list.style.width] = to; if (list.style.left !== to[1]) [, list.style.left] = to; };
  function backgrounds(b, e) {
    if (menu) { const mine = ['bgMenu', 'bedSheet'].includes(menu.id); closeMenu(); if (mine) return; } const { show } = ctx, now = bedNow(show);
    if (ctx.phone) { menu = $('#bedSheet'); inMenu(show, now); menu.hidden = false; menu.classList.add('menu'); $('#bgNow').setAttribute('aria-expanded', 'true'); $('.msong[aria-checked=true]', menu)?.scrollIntoView({ block: 'center' }); return; }
    menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'bgMenu'; menu.setAttribute('role', 'menu');
    inMenu(show, now);
    // It opens where there is the most room, above or below its button, and is never higher than that room.
    $('#page').append(menu); $('#bgNow').setAttribute('aria-expanded', 'true'); const r = $('#bgNow').getBoundingClientRect(); fit(menu, $('#bgNow')); const dock = $('#dock').getBoundingClientRect(), up = r.top - 14, down = (ctx.phone ? dock.top : innerHeight) - r.bottom - 14, h = menu.offsetHeight, w = menu.offsetWidth, above = up >= h || up >= down, high = Math.min(h, Math.max(96, above ? up : down));
    menu.style.cssText += `;max-height:${high}px;left:${Math.max(8, Math.min(r.left, innerWidth - w - 8)) + scrollX}px;top:${(above ? r.top - 6 - high : r.bottom + 6) + scrollY}px`; const now2 = menu.querySelector('.msong[aria-checked=true]') || menu.querySelector('[aria-checked=true]'); now2?.scrollIntoView({ block: 'nearest' }); if (!e?.detail) (now2 || menu.querySelector('button'))?.focus({ preventScroll: true });
  }
  addEventListener('resize', () => { closeWays(); if (!SHEETS.includes(menu?.id)) closeMenu(); });
  // Which display guests see. It opens at its button.
  let ways = null, gone = null; const closeWays = back => { if (!ways) return; const { by } = ways; ways.remove(); ways = null; by.setAttribute('aria-expanded', 'false'); if (back === true) by.focus({ preventScroll: true }); };
  const inWays = () => faceWays(ctx), waysOf = () => 'faces';
  function drawWays() { if (!ways) return; const { by } = ways; if (by.disabled || !by.checkVisibility() || !by.matches('.more') || ways.of !== waysOf(by)) { const { left, right, top, bottom } = ways.getBoundingClientRect(); gone = { left, right, top, bottom, at: performance.now() }; return closeWays(); } put(ways, inWays(by)); if (ways.classList.contains('slim')) fit(ways, by); }
  // It went away with its song. A press that was already on its way to it would land on the wave of another song.
  addEventListener('click', e => { if (gone && e.detail && performance.now() - gone.at < 400 && e.clientX >= gone.left && e.clientX <= gone.right && e.clientY >= gone.top && e.clientY <= gone.bottom) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  const back = song => { const id = v?.part?.id; ctx.looked = null; if (id) ctx.say('moveTo', { at: 0, reset: id, ...(song ? { song } : {}) }); };
  function openWays(b, e) {
    const mine = ways?.by === b; closeWays(); if (mine) return; if (menu && !SHEETS.includes(menu.id)) closeMenu();
    ways = document.createElement('div'); ways.className = `menu${b.id === 'black' ? ' faces' : ''}`; ways.id = 'ways'; ways.by = b; ways.of = waysOf(b); ways.setAttribute('role', 'menu'); put(ways, inWays(b)); $('#page').append(ways); b.setAttribute('aria-expanded', 'true');
    const r = b.getBoundingClientRect(), fixed = !!b.closest('#dock'); if (b.id === 'black') { ways.style.maxHeight = `${r.top - 14}px`; if (!ctx.phone) { ways.classList.add('slim'); fit(ways, b); } } const h = ways.offsetHeight, w = ways.offsetWidth, end = fixed ? $('#dock .presses').getBoundingClientRect().top : getComputedStyle($('#dock')).position === 'fixed' ? $('#dock').getBoundingClientRect().top : innerHeight, above = r.top - 6 - h, below = r.bottom + 6, beside = above < 8 && below + h > end - 4, under = above < 8 || !!b.closest('.bar') && below + h <= end - 4; // beside it where there is no room, so Pause is never covered
    const top = !beside ? under ? below : above : Math.max(8, Math.min((r.top + r.bottom - h) / 2, end - h - 8)), left = !beside ? Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) : r.left - w - 6 >= 8 ? r.left - w - 6 : r.right + 6;
    ways.style.cssText += `;position:${fixed ? 'fixed' : 'absolute'};left:${left + (fixed ? 0 : scrollX)}px;top:${top + (fixed ? 0 : scrollY)}px`; if (!e?.detail) (ways.querySelector('[aria-checked=true]') || ways.querySelector('button:not(:disabled)')).focus({ preventScroll: true });
  }
  // On a phone the line, repeat and volume of what is on open in the bar at the bottom, right above its name, wherever the page is scrolled to. The background moves up for them.
  function mainSheet() { const mine = menu?.id === 'mainSheet'; if (menu) closeMenu(); if (mine) return; menu = $('#mainSheet'); shorter(true); menu.append($('.time')); menu.hidden = false; menu.classList.add('menu'); $('#dName').setAttribute('aria-expanded', 'true'); }
  // The card ends at its picture meanwhile, so it has no empty place. It gets that place back when no finger is down and the page stands still. What somebody looks at below it stays where it is, and a press that was on its way there doesn't count.
  let spot = null, rolled = -9999; addEventListener('scroll', () => { rolled = performance.now(); }, { passive: true }); // spot: where the page was before, and where it was put
  function shorter(on) {
    const player = $('#player'), root = document.documentElement; if (player.classList.contains('brief') === on) return; const was = scrollY, top = () => $('#run').getBoundingClientRect().top, y = top(), above = stage.getBoundingClientRect().bottom <= 0;
    root.style.overflowAnchor = 'none'; player.classList.toggle('brief', on); const to = !on && spot && Math.abs(spot.at - was) < 2 ? spot.was : above ? was + top() - y : was; if (Math.abs(to - scrollY) >= 1) scrollTo({ top: to, behavior: 'instant' }); spot = on ? { was, at: scrollY } : null; moved = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => { root.style.overflowAnchor = ''; }));
  }
  function longer() { if (menu?.id === 'mainSheet') return; if (fingerOn(document.documentElement)) return whenFree(longer); if (performance.now() - rolled < 150) return void setTimeout(longer, 100); shorter(false); }

  // ---- the event: each has its own run of show, and the files are the same ----
  function events(b, e) {
    if (menu) return closeMenu(); const { show } = state, now = runOf(show).id; menu = document.createElement('div'); menu.className = 'menu'; menu.id = 'eventMenu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = RUNS.map(r => { const parts = partsOf(show, r.id), from = parts.find(p => p.time)?.time; return `<button role="menuitemradio" aria-checked="${r.id === now}" data-event="${r.id}">${icon(r.id === now ? 'tick' : 'clock')}<span>${r.name}<small>${parts.length ? `${parts.length} item${parts.length === 1 ? '' : 's'}${from ? `, from ${dayTime(from)}` : ''}` : 'No items yet'}</small></span></button>`; }).join('');
    $('#top .name').append(menu); b.setAttribute('aria-expanded', 'true'); if (!e?.detail) menu.querySelector('[aria-checked=true]')?.focus({ preventScroll: true });
  }
  async function toEvent(id) { if (id === runOf(state.show).id || !await editor.leave(editor.mode ? 'arrange' : null)) return; ctx.looked = null; ctx.noSearch(); state.edit(show => openRun(show, id)); $('#runBox').scrollTop = 0; }
  document.addEventListener('pointerdown', e => { if (ways) { if (!ways.contains(e.target) && e.target.closest('button') !== ways.by) { closeWays(); onlyCloses(e); } return; } if (menu && !menu.contains(e.target) && e.target.closest('button') !== opener() && !(SHEETS.includes(menu.id) && e.target.closest('#dock'))) { closeMenu(); onlyCloses(e); } }, true); addEventListener('closemenus', () => ways ? closeWays() : menu && closeMenu());
  document.addEventListener('keydown', e => {
    const open = ways || menu; if (!open) return; if (e.key === 'Escape') { e.stopImmediatePropagation(); return ways ? closeWays(true) : closeMenu(true); }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!by) return; e.preventDefault(); e.stopImmediatePropagation(); const all = $$('button:not(:disabled)', open), n = all.indexOf(document.activeElement); all[(n < 0 ? by > 0 ? 0 : all.length - 1 : n + by + all.length) % all.length]?.focus();
  }, true);

  // ---- presses ----
  const pLoopFrom = new Map(); // what a previewed item did at its end before its Loop was pressed here, so unlooping brings it back
  const presses = {
    // Loop and Repeat in a preview prepare the item that is looked at (for when it plays). Nothing is sent to the player, so what guests hear never changes. Like other item edits, never while the show is locked.
    pLoop: () => {
      const id = v?.peek?.id; if (!id || !ctx.can || state.locked) return;
      state.edit(show => {
        const p = partOf(show, id), song = p && tracksOf(p)[0]; if (!p || !song || p.kind === 'video') return;
        const on = !!wayOf(p, song), at = p.atEnd; setWay(p, song, on ? null : 'endless');
        if (on && at === 'endless' && pLoopFrom.has(p.id)) { const back = pLoopFrom.get(p.id); pLoopFrom.delete(p.id); if (back && back !== 'endless') p.atEnd = back; } else if (!on && p.atEnd === 'endless') pLoopFrom.set(p.id, at);
      });
    },
    pRound: () => { const id = v?.peek?.id; if (!id || !ctx.can || state.locked) return; state.edit(show => { const p = partOf(show, id); if (p) p.atEnd = goesRound(p) ? 'stop' : 'repeat'; }); },
    lock, phones: () => { const on = !phonesOn(ctx); ctx.say('phones', { on }); if (ctx.link.relay) ctx.link.relay.allowed = on; draw(); }, keep: () => ctx.say('keep', { on: !v.ways.song, one: true, how: 'endless' }), round: () => { ctx.say('keep', { on: !v.ways.item, one: false }); if (v.ways.item && !v.ways.song && ctx.s?.song) ctx.say('keep', { on: false, one: true }); },  full, less: full, speech: () => ctx.say('quiet', { on: !ctx.s?.quiet }), mute: () => turnSound(!ctx.s?.master), soundOn: () => turnSound(true), bedMute: muteBed, earPlay: ears.press, earClose: ears.stop, earMute: () => ears.mute(), earFull: () => ears.full(), earPrev: () => ears.go(-1), earNext: () => ears.go(1), loud: () => { if (ctx.s?.muted) { turnSound(true); $('#vol').classList.remove('open'); } const on = $('#vol').classList.toggle('open'); $('#loud').setAttribute('aria-expanded', String(on)); },
    // The arrow of the preview. What was looked at isn't next any more, so Next follows the tentative again.
    pBack: () => { ctx.looked = null; draw(); return ctx.say('cancel'); },
    again: () => { wentBack(); back(true); }, againItem: () => back(false), black: openWays,
    bgNow: backgrounds, dName: mainSheet, event: events, bed: () => flip('background', 'background'), gear: () => drawers.open('gear'), offlineKey: () => drawers.open('offline'), noSearch: () => { $('#search').value = ''; library.query = ''; $('#noSearch').hidden = true; $('#search').focus(); draw(); }, ...jobs,
  };
  // The songs in the preview. A press on the wave of the one that is on moves inside it, like the timeline does.
  const card = $('#card'); for (const t of ['pointerdown', 'wheel', 'touchmove']) card.addEventListener(t, () => { if ($('.psongs', card)) touchedSongs(); }, { passive: true });
  function insideSong(e) { const el = e.target.closest('[data-from]'); if (!el || !el.closest('#card')) return false; if (e.detail) el.closest('button')?.blur(); if (e.detail !== 1 || !ctx.can || !songsStill() || ctx.wait?.()) return true; const r = $('.wave', el)?.getBoundingClientRect(); if (!r?.width) return true; const from = Number(el.dataset.from), long = Number(el.dataset.long), at = Math.round(from + Math.min(0.995, Math.max(0, (e.clientX - r.left) / r.width)) * long); slides.seek.input(Math.max(Math.ceil(from), at)); slides.seek.change(Math.max(Math.ceil(from), at)); return true; }
  let picked = -9999; // when a file was chosen in its list
  // Next song and Previous song go along to the row of the new song, and after Pause the whole card can change with Restart song. A second press in the same place means the same button, and never the song or the place in it that lies there now.
  let nexted = null; const sameAs = e => !!nexted && !!e.detail && performance.now() - nexted.at < 3000 && Math.hypot(e.clientX - nexted.x, e.clientY - nexted.y) <= 24, nowAs = (id, e) => { const at = performance.now(); nexted = { id, x: e.clientX, y: e.clientY, at, last: at }; };
  const later = () => { const at = performance.now(), ok = at - nexted.last >= AGAIN; nexted.last = at; return ok; }; // not a nervous one
  takes(e => {
    if (!sameAs(e) || !e.target.closest?.('#stage')) return false; const { id, x, y } = nexted, b = $(`#stage .mine #${id}`); if (!b) return !!e.target.closest('.psongs,.parts');
    const r = b.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return false; // it is still there
    if (later() && !b.disabled && !ctx.wait?.()) { nowAs(id, e); b.click(); } return true;
  });
  $('#page').addEventListener('click', e => {
    if (insideSong(e)) return; const b = e.target.closest('button'); if (!b || b.disabled) return; if (e.detail) b.blur(); const d = b.dataset; // Space must never press the button that was clicked last
    if (ctx.wait?.() && (d.say || d.key || d.face !== undefined || ['mute', 'soundOn', 'loud', 'bedMute'].includes(b.id))) return;
    // A file: the first press chooses it, and the second one in the same place plays it. A double click is one press.
    if (d.say && b.closest('.card')) { if (d.say === 'choose') picked = performance.now(); else if (e.detail && performance.now() - picked < 400) return; }
    if (b.closest('.mine')) { if (e.detail && b.closest('#stage')) { if (b.closest('.psong') && !songsStill() && !(sameAs(e) && nexted.id === b.id && later())) return; if (['again', 'skipSong'].includes(b.id)) nowAs(b.id, e); } followAgain(); } else if (b.closest('.psong')) { if (b.closest('.psong.on') && v.live || e.detail && !songsStill()) return; choseSong(); }
    if (d.view) { viewTo(d.view); return draw(); }
    if (d.say) return ctx.say(d.say, d.extra ? JSON.parse(d.extra) : {}); if (d.do) return jobs[d.do]?.(b); if (d.look !== undefined) { ctx.looked = d.look || null; return draw(); } if (d.hear) return ears.hear(d.hear); if (d.tubedl) { const x = (library.tube?.list || []).find(x => x.video === d.tubedl); if (x) openDlMenu(b, x); return; } if (d.keeps) { const x = (library.tube?.list || []).find(item => lentOf(item, library.which === 'music').id === d.keeps); if (x) openDlMenu(b, x, true); else { state.keepTube(d.keeps); draw(); } return; } if (d.key) return key(d.of, Number(d.key), !!b.closest('.card')); // in the library the key counts for everyone
    if (d.face !== undefined) { closeWays(!e.detail); const { display2 } = ctx.show; return ctx.say('black', { on: !!d.face, which: d.face || null, second: !!d.face && d.face === display2 }); } // second: for a projector window from before
    if (d.bg) { if (!ctx.phone) closeMenu(!e.detail); return ctx.say('setBed', { id: d.bg }); } if (d.bgsong) { if (!ctx.phone) closeMenu(!e.detail); return ctx.say('setBed', { song: d.bgsong }); } if (d.event) { closeMenu(!e.detail); return toEvent(d.event); } if (menu && d.edit) closeMenu();
    if (d.tab) { openTab(d.tab); return library.day ? undefined : listOpened(); } const job = d.press || b.id; if (Object.hasOwn(presses, job)) return presses[job](b, e);
  });

  // ---- the search. The keys of the show belong to the show, so on a laptop the search lets go of them by itself ----
  // Only one category in the day and in the lists. Nothing else changes by it.
  $('#cat').addEventListener('change', e => { library.cat = e.target.value; e.target.blur(); if (!ctx.phone) $('#runBox').scrollTop = $('#lib').scrollTop = 0; draw(); });
  let choosing = 0; $('#cat').addEventListener('focus', e => { clearTimeout(choosing); if (!ctx.phone) choosing = setTimeout(() => e.target.blur(), 15000); });
  $('#cards').addEventListener('change', e => { const id = e.target.dataset.sortFile, v = e.target.value; if (!id) return; e.target.value = e.target.querySelector('[selected]')?.value ?? ''; e.target.blur(); editor.sortFile(id, v); });
  // ---- YouTube, in the place of the files ----
  // Only a press or Enter looks something up, never a letter: a day has 100 searches. The same words again show the same list.
  async function askTube() {
    if (library.day || (library.which !== 'music' && library.which !== 'videos')) return;
    const words = field.value.replace(/\s+/g, ' ').trim(), was = library.tube; if (!words) return field.focus(); if (!ytAllowedHere(ctx.phone, ctx.link)) { library.tube = { asked: words, list: null, busy: false, error: `Only the laptop can use YouTube search right now (${ctx.link?.outWords || 'device access is switched off'}).` }; field.blur(); draw(); return; } if (was && was.asked === words && (was.busy || was.list?.length)) return; const mine = library.tube = { asked: words, list: null, busy: true, error: '' }; field.blur(); if (!was) ears.stop(); draw(); toTop();
    let list = null, error = ''; try {
      const r = await fetch(`/tube?${new URLSearchParams({ q: words })}`, { signal: AbortSignal.timeout(15000), headers: ytAccessHeaders() }), text = await r.text(); if (r.redirected || r.status === 401) error = 'Sign in again to search YouTube'; else if (!r.ok) error = text || 'YouTube doesn’t answer. Try again in a moment'; else list = JSON.parse(text);
    } catch { error = navigator.onLine ? 'YouTube doesn’t answer. Try again in a moment' : 'No internet'; }
    if (library.tube !== mine) return; Object.assign(mine, { list, error, busy: false }); if (error) mine.asked = ''; draw();
  }
  function toTop() { if (!ctx.phone) return void ($('#lib').scrollTop = 0); const top = run.getBoundingClientRect().top; if (top < 0) scrollTo(0, scrollY + top); }
  // Format menu on YouTube rows. keepMode (+): save YouTube in the library as Music or Video (no file download). Otherwise (download arrow): download a real MP3/MP4 file onto this device.
  let dlMenuEl = null, dlMenuOff = null;
  function closeDlMenu() { if (dlMenuOff) dlMenuOff(); if (dlMenuEl) { dlMenuEl.remove(); dlMenuEl = null; } }
  function openDlMenu(btn, x, keepMode = false) {
    const tag = (keepMode ? 'keep:' : 'dl:') + x.video, wasSame = dlMenuEl?.dataset?.for === tag; closeDlMenu(); if (wasSame) return; // second tap on same button closes it
    dispatchEvent(new Event('closemenus'));
    const hasLocal = audio => !keepMode && !!localFileId(x.video, state, audio), realFile = audio => keepMode && !!savedFileId(x.video, state.show, audio), hasLink = audio => keepMode && Object.keys(state.show.files || {}).some(fid => isTube(fid) && tubeOf(fid) === x.video && state.show.files[fid]?.type === (audio ? 'song' : 'video'));
    const mp3Real = realFile(true), mp4Real = realFile(false), mp3Saved = hasLocal(true) || hasLink(true) || mp3Real, mp4Saved = hasLocal(false) || hasLink(false) || mp4Real, el = document.createElement('div');
    el.className = 'menu dlmenu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Choose download format'); el.dataset.for = tag;
    const mp3small = keepMode ? (mp3Real ? (localFileId(x.video, state, true) ? 'Already in your library · downloaded MP3 file' : 'MP3 in your library') : mp3Saved ? 'Already in Music · YouTube link (streams online)' : 'Save YouTube in Music · plays online') : mp3Saved ? 'Already on this device · in Music' : 'Audio only · saved to Music';
    const mp4small = keepMode ? (mp4Real ? (localFileId(x.video, state, false) ? 'Already in your library · downloaded MP4 file' : 'MP4 in your library') : mp4Saved ? 'Already in Videos · YouTube link (streams online)' : 'Save YouTube in Videos · plays online') : mp4Saved ? 'Already on this device · in Videos' : 'Video with sound · saved to Videos';
    el.innerHTML = `<button type="button" class="dlopt" role="menuitem" data-fmt="mp3"${mp3Saved ? ' disabled' : ''}>${icon('music')}<span><b>MP3</b><small>${mp3small}</small></span>${mp3Saved ? icon('tick') : ''}</button><button type="button" class="dlopt" role="menuitem" data-fmt="mp4"${mp4Saved ? ' disabled' : ''}>${icon('video')}<span><b>MP4</b><small>${mp4small}</small></span>${mp4Saved ? icon('tick') : ''}</button>`;
    document.body.append(el); dlMenuEl = el;
    const r = btn.getBoundingClientRect(), mw = Math.max(el.offsetWidth, 215), mh = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw)), top = r.bottom + mh + 10 < window.innerHeight ? r.bottom + 4 : Math.max(8, r.top - mh - 4);
    el.style.cssText += `;position:fixed;left:${left}px;top:${top}px;width:${mw}px;z-index:60;margin:0`;
    el.addEventListener('click', ev => {
      const opt = ev.target.closest('[data-fmt]'); if (!opt || opt.disabled) return; const audio = opt.dataset.fmt === 'mp3'; closeDlMenu();
      if (keepMode) { state.keepTube(lentOf(x, library.which === 'music').id, audio); draw(); return; }
      downloadTube(x, state, draw, audio);
    });
    const onDown = ev => { if (!el.contains(ev.target) && !ev.target.closest('[data-tubedl],[data-keeps]')) closeDlMenu(); };
    const onKey = ev => { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); ev.preventDefault(); closeDlMenu(); btn.isConnected && btn.focus({ preventScroll: true }); } };
    const onClose = () => closeDlMenu(), timer = setTimeout(() => {
      document.addEventListener('pointerdown', onDown, true); document.addEventListener('keydown', onKey, true);
      document.addEventListener('closemenus', onClose); document.addEventListener('scroll', onClose, true); window.addEventListener('resize', onClose);
    }, 0);
    dlMenuOff = () => { clearTimeout(timer); document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('keydown', onKey, true); document.removeEventListener('closemenus', onClose); document.removeEventListener('scroll', onClose, true); window.removeEventListener('resize', onClose); dlMenuOff = null; };
  }
  const tubeOpen = () => !!library.tube && !library.day && (library.which === 'music' || library.which === 'videos'); // Back keeps the words for the search in the files, and x clears them
  function tubeBack(clear = false) { closeDlMenu(); endYtReplace(); library.tube = null; ears.stop(); if (clear === true) { library.query = field.value = ''; $('#noSearch').hidden = true; } draw(); toTop(); }
  Object.assign(jobs, { tube: askTube, tubeGo: askTube, tubeBack: () => tubeBack(), tubeOff: () => tubeBack(true) });
  jobs.inFiles = () => { const q = library.query; openTab(library.which, q); };
  let away = false, timer = 0; const letGo = () => { clearTimeout(timer); if (!ctx.phone) timer = setTimeout(() => { if (document.activeElement === field) { field.blur(); away = true; timer = setTimeout(() => { away = false; }, 5000); } }, 6000); };
  field.addEventListener('input', () => { library.query = field.value; $('#noSearch').hidden = !field.value; letGo(); draw(); if (!library.day && field.value) toTop(); }); field.addEventListener('focus', () => { away = false; letGo(); if (ctx.phone) requestAnimationFrame(() => { const top = run.getBoundingClientRect().top; if (top > 0) scrollTo(0, scrollY + top); }); }); // on a phone the keyboard takes the lower half, so what is found goes above it
  document.addEventListener('pointerdown', () => { away = false; }, true);
    // Enter takes the first one that was found: it comes next, and never starts by itself.
  const linkInBox = () => !library.day && (library.which === 'music' || library.which === 'videos') && !!videoIdFromLink(field.value); // a pasted YouTube link goes straight to that exact video, not local name matches
  const enter = () => { if (tubeOpen() || linkInBox()) return void askTube(); if (!library.query.trim() || editor.mode || !ctx.can) return; if (library.day) { const hits = dayHits(ctx.show), p = ctx.show.parts.find(p => hits.has(p.id) && !state.problem(p)); if (p) ctx.say('choose', { id: p.id }); return; } const hit = found(ctx.show).find(f => !state.problem(partOf(ctx.show, pickId(f.id)))); if (hit) ctx.say('choose', { id: pickId(hit.id) }); };
  field.addEventListener('keydown', e => { if (e.key === 'Enter') { field.blur(); if (!ctx.phone || tubeOpen() || linkInBox()) enter(); } if (e.key === 'Escape') { e.stopPropagation(); if (tubeOpen()) { field.blur(); tubeBack(); } else if (field.value) presses.noSearch(); else field.blur(); } });
  // away: it let go in the middle of a word, or a list was only just opened. So the next letter belongs to it, and never to the show.
  const typed = e => { if (!away) return false; if (e.key === 'Enter' && library.query) { away = false; e.preventDefault(); enter(); return true; } if (e.key.length !== 1 || e.key === ' ' && !library.query.trim()) return false; field.focus(); return true; };
  function listOpened() { clearTimeout(timer); if (ctx.phone) return; away = true; timer = setTimeout(() => { away = false; }, 10000); }

  // Esc closes or clears what is open. Only when there is nothing of that kind it belongs to the show.
  function escape() { if (ears.on) { ears.stop(); return true; } if (tubeOpen()) { tubeBack(); return true; } if (editor.escape()) return true; if (!library.query) return false; presses.noSearch(); field.blur(); away = false; return true; }

  // ---- the Back of a phone closes what is open, and only then leaves the page ----
  let spare = false;
  const layer = () => $('dialog[open]') || $('.menu') || ears.large || stage.classList.contains('whole') || drawers.on || tubeOpen() || editor.mode;
  function guard() { if (!spare && layer()) { spare = true; history.pushState({ spare: true }, ''); } }
  async function goBack() {
    spare = false; const box = $('dialog[open]'); if (box) box.close(); else if ($('.menu')) dispatchEvent(new Event('closemenus')); else if (ears.large) ears.stop(); else if (stage.classList.contains('whole')) whole(false); else if (drawers.on) drawers.close(); else if (tubeOpen()) { tubeBack(); guard(); } else if (library.choose || editor.aims) { editor.escape(); guard(); } else if (editor.mode === 'edit') await editor.leave('arrange'); else if (editor.mode) await editor.leave(null); draw();
  }
  if (ctx.phone) { history.scrollRestoration = 'manual'; addEventListener('popstate', goBack); document.addEventListener('click', () => setTimeout(guard)); new ResizeObserver(([x]) => document.documentElement.style.setProperty('--dock', `${Math.round(x.target.offsetHeight)}px`)).observe($('#dock')); } // --dock: how high the bar is, so nothing hides behind it

  state.addEventListener('change', draw); link.addEventListener('status', draw); link.addEventListener('picture', draw); addEventListener('again', draw); tick(); setInterval(tick, 1000);
  return { draw, editor, drawers, ears, typed, turnSound, bedStep, talk: louder, escape, key, get v() { return v; } };
}
export const line = (text, { bad = true, more = '', sign = 'warn' } = {}) => `<div class="says${bad ? ' bad' : ''}">${icon(sign)}<p>${text}</p>${more}</div>`;
export { $, $$, partOf };

// The Prepare screen: adding files, the order of the day, and the settings of each part.
import { LoopMedia, decodeSong } from './loop-player.js';
import { smooth } from './loop.js';
import { BACKUP, KEYS_MOST, LONG_SONG, canLoop, clock, dayTime, endless, fadesOf, fileSize, isPlaceholder, keyText, partLength, photoTime, readClock, songsOf, tracksOf } from './logic.js';
import { drawList, drawTabs, searchBox } from './lists.js';
import { Tuner, isLed } from './key.js';
import { ahead } from './net.js';
import { HERE, getFile, mediaUrl, onlinePart, thumbOf } from './store.js';
import { $, $$, ending, esc, fingerOn, icon, put, tile, what, whenFree } from './ui.js';

export function startPrepare(state, link) {
  let openId = null, which = 'day', query = '', choose = null, confirmFor = null, confirmAt = 0; // choose: what the file picker is for
  const box = $('#edit'), picker = $('#pick'), part = () => openId === BACKUP ? state.show.backup : state.part(openId);
  const file = id => state.show.files[id], gone = id => !file(id) || state.missing.has(id);
  const change = fn => state.edit(show => fn(openId === BACKUP ? show.backup : show.parts.find(p => p.id === openId)));

  // ---- listening on this laptop, before the show ----
  const song = new Audio(); let ear = null, url = null; // ear: { el, id, index }
  let tuner = null; // the key can be heard here too
  async function tune(el, id) {
    const steps = file(id)?.key || 0; if (!steps && !isLed(el)) return;
    try { tuner ||= new Tuner(); await tuner.ready(); tuner.lead(el); tuner.set(file(id)?.key || 0); } catch (error) { console.warn(error); }
  }
  // On a phone that plays by itself, the two would be heard at once.
  const hush = () => { const s = link.own && link.status; if (s?.state === 'playing') link.say('pause'); else if (s?.bed) link.say('fadeOut', { seconds: 1 }); };
  // A video that is watched here changes its quality by itself, like on the big screen.
  const film = () => { const el = $('#edit video'); return el?.dataset.far ? el : null; }; let stood = 0; state.net.spare.push(() => { const el = film(); return !el || el.paused || ahead(el) > 8; });
  setInterval(() => { const el = film(), f = el && file(el.dataset.id); if (!f || el.paused || el.readyState > 2 || el.seeking && el.readyState > 1) { if (stood && f && Date.now() - stood > 700) state.net.stopped(f); stood = 0; return; } stood ||= Date.now(); if (Date.now() - stood > 2500) state.net.slow(f); }, 250);
  state.net.addEventListener('change', async () => {
    const el = film(), f = el && file(el.dataset.id); drawWeak(); if (!f?.small) return; const from = await state.source(f.id); if (el !== film() || !from || el.getAttribute('src') === from) return;
    const at = el.currentTime, on = !el.paused; el.src = from; el.currentTime = at; if (on) el.play().catch(() => {});
  });
  function drawWeak() { const w = $('.film .weak', box), el = film(); if (w) w.hidden = !(state.net.weak && el); }
  let join = null, joinTurn = 0; // hearing how an endless song goes on and on
  function stopJoin() { if (!join) return; clearInterval(join.timer); const m = join.media; join = null; if (m) { m.volume = 0; setTimeout(() => m.close(), 120); } drawJoin(); drawListen(); }
  async function hearJoin() {
    const p = part(), id = p.songs[0], mine = { id: openId }; stopListening(); hush(); stopJoin(); join = mine; drawJoin();
    try {
      const song = await decodeSong(await state.bytes(id)); if (join !== mine) return;
      const media = new LoopMedia(song, file(id).loop, { from: p.start, to: p.end ?? song.duration }), all = media.jumps, jump = all[joinTurn++ % all.length]; media.jumps = [jump]; media.volume = p.volume; media.currentTime = Math.max(p.start, jump[0] - 4); Object.assign(mine, { media, song: id, from: p.start, to: p.end });
      await tune(media, id); await media.play(); if (join !== mine) return; media.jumps = all; // it starts just before a jump, and then goes on like in the show, until Stop
      mine.timer = setInterval(() => {
        const now = part(); if (now?.songs[0] !== id || !endless(now)) return stopJoin();
        if (media.volume !== now.volume) media.volume = now.volume;
        if (!sliding && (now.start !== mine.from || now.end !== mine.to)) { const at = media.currentTime; Object.assign(mine, { from: now.start, to: now.end }); media.from = now.start; media.to = now.end ?? song.duration; media.setJumps(file(id).loop); media.currentTime = at >= media.from && at < media.to - 1 ? at : media.from; }
        drawListen();
      }, 200);
    } catch { if (join === mine) stopJoin(); }
    drawJoin();
  }
  function drawJoin() { const b = $('#join'); if (b) put(b, join ? `${icon('stop')}Stop` : confirmFor === `${openId}join` ? 'Guests will hear this. Play it anyway' : `${icon('play')}Hear how it loops`); }
  function stopListening() { stopJoin(); if (!ear) return void $('#edit video')?.pause(); ear.el.pause(); clearInterval(ear.timer); ear = null; confirmFor = null; drawListen(); }
  // Looks after what is heard: its end, its volume, and a Start that is moved past it.
  function follow(el, nth, next) {
    const tracks = () => { const p = part(); return p ? tracksOf(p) : []; }; let list = tracks(), index = nth, begin = part().start; ear = { el, id: openId, index };
    ear.timer = setInterval(() => {
      if (!ear) return; const fresh = tracks(); if (fresh[index] !== list[index]) return stopListening(); list = fresh; const now = part(), end = index === list.length - 1 && now.end ? now.end : Infinity;
      el.volume = now.volume; if (!index && !sliding && now.start !== begin) { begin = now.start; if (el.currentTime < begin) el.currentTime = begin; }
      if (el.ended || el.currentTime >= end) { if (index < list.length - 1) { ear.index = ++index; next(index); } else stopListening(); }
      drawListen();
    }, 200);
  }
  async function listen(from, nth = 0) {
    const p = part(); if (!p) return;
    const start = async (index, at) => {
      const mine = ear, id = tracksOf(p)[index], from = await state.source(id); if (ear !== mine) return; if (!from) return stopListening();
      const { el } = mine; if (el === song) { if (url) URL.revokeObjectURL(url); url = from; } if (el === song || !el.src) el.src = from;
      el.currentTime = at; el.volume = p.volume; mine.starting = true; await tune(el, id); if (ear === mine) await el.play().catch(() => ear === mine && stopListening()); mine.starting = false;
    };
    stopListening(); hush(); follow($('#edit video') || song, nth, index => start(index, 0)); ear.starting = true; drawListen(); await start(nth, from ?? p.start);
  }
  function drawListen() {
    const b = $('#listen'), at = $('.wave .at'), ask = confirmFor === openId && !ear;
    if (b) b.classList.toggle('ask', ask); if (b) put(b, ear ? `${icon('stop')}Stop` : ask ? 'Guests will hear this. Play it anyway' : `${icon('play')}${part()?.kind === 'video' ? 'Watch' : 'Listen'}`);
    if (at) { const { spans, total } = lineOf(part()), media = ear ? ear.el : join?.media, now = media && spans[ear ? ear.index : 0]; at.hidden = !now; if (now) at.style.left = `${(now.at + Math.min(now.d, media.currentTime)) / total * 100}%`; }
  }

  // ---- the shape of the sound ----
  const shapes = new Map();
  // The songs of a part after each other: where each one begins, and how long all of them are.
  function lineOf(p) {
    let at = 0; const spans = (p.kind === 'video' ? [p.video] : p.songs).map(id => { const s = { id, at, d: file(id)?.duration || 0 }; at += s.d; return s; }); return { spans, total: at || 1, last: spans.at(-1) };
  }
  // One song after the other, so that a long list doesn't fill the memory or use up the internet.
  let shaping = false;
  async function findShapes() {
    if (shaping) return; shaping = true;
    try { for (;;) { const p = part(), spans = p && $('.wave', box) ? lineOf(p).spans : []; let far = 0; const next = spans.slice(0, 20).find((s, i) => { far += state.away.has(s.id) ? file(s.id)?.size || 0 : 0; return !shapes.has(s.id) && (!i || far < 3e7); }); if (!next) break; if (await shapeOf(next.id)) drawWave(); } } finally { shaping = false; }
  }
  async function shapeOf(id) {
    if (shapes.has(id)) return shapes.get(id);
    const f = file(id); shapes.set(id, null);
    if (!f || f.duration > 2400 || f.size > (state.away.has(id) ? 15e6 : 12e7)) return null; // very large files show the timeline without it
    try {
      const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(await (await getFile(f) || await fetch(mediaUrl(f))).arrayBuffer());
      const data = sound.getChannelData(0), bars = 250, step = Math.floor(data.length / bars), out = [];
      for (let i = 0; i < bars; i++) { let top = 0; for (let k = i * step; k < (i + 1) * step; k += 4) top = Math.max(top, Math.abs(data[k])); out.push(top); }
      const most = Math.max(...out) || 1; shapes.set(id, out.map(v => v / most));
    } catch { /* a video without sound */ }
    return shapes.get(id);
  }
  function drawWave() {
    const w = $('.wave', box), p = part(); if (!w || !p) return;
    const { spans, total, last } = lineOf(p), many = spans.length > 1, end = last.at + (p.end ?? last.d), [fadeIn, fadeOut] = fadesOf(p, state.show.files), x = s => s / total * 1000, y = 100 - p.volume * 92;
    const area = `${x(p.start)},100 ${x(Math.min(end, p.start + fadeIn))},${y} ${x(Math.max(p.start, end - fadeOut))},${y} ${x(end)},100`;
    for (const el of $$('polygon', w)) el.setAttribute('points', area);
    const d = spans.map(s => { const bars = shapes.get(s.id), n = Math.max(1, Math.round(250 * s.d / total)); return !bars ? '' : Array.from({ length: n }, (_, i) => `M${x(s.at + (i + 0.5) / n * s.d).toFixed(1)} 100V${(98 - Math.max(...bars.slice(Math.floor(i / n * bars.length), Math.max(Math.floor(i / n * bars.length) + 1, Math.floor((i + 1) / n * bars.length)))) * p.volume * 84).toFixed(1)}`).join(''); }).join('');
    for (const el of $$('path', w)) el.setAttribute('d', d);
    for (const h of $$('.handle', w)) { const start = h.dataset.handle === 'start', v = start ? p.start : p.end ?? last.d; h.style.left = `${(start ? v : end) / total * 100}%`; h.firstElementChild.textContent = `${start ? 'Start' : 'End'} ${clock(v)}`; h.setAttribute('aria-valuetext', clock(v)); } // with more songs: the time in the first one, and in the last one
    flags(w); const gap = [2, 5, 10, 15, 30, 60, 300, 600, 900].find(g => total / g <= 9) || 1800; let t = '';
    if (many) t = spans.map((s, i) => `${i ? `<i style="left:${s.at / total * 100}%"></i>` : ''}${i % Math.ceil(spans.length / 12) ? '' : `<b style="left:${s.at / total * 100}%">${i + 1}</b>`}`).join('');
    else for (let s = 0; s < total - gap / 3; s += gap) t += `<span style="left:${s / total * 100}%">${clock(s)}</span>`;
    put($('.ticks', w), t);
    if (spans.some(s => !shapes.has(s.id))) findShapes();
  }
  // The words Start and End stand side by side when the two lines are close, never on top of each other.
  function flags(w) {
    const wide = w.clientWidth, two = $$('.handle', w), [a, b] = two.map(h => h.firstElementChild), [from, to] = two.map(h => parseFloat(h.style.left) / 100 * wide), la = a.offsetWidth, lb = b.offsetWidth, gap = 3, close = from + la + gap > to - lb;
    const left = close ? Math.max(0, Math.min(wide - la - lb - gap, (from + to - gap) / 2 - la)) : from; a.style.transform = close ? `translateX(${(left - from).toFixed(1)}px)` : ''; b.style.transform = close ? `translateX(${(left + la + gap - to + lb).toFixed(1)}px)` : '';
  }
  function limit(p) {
    const first = p.kind === 'video' ? p.video : p.songs[0], last = p.kind === 'video' ? p.video : p.songs.at(-1);
    const a = file(first)?.duration || 0, b = file(last)?.duration || 0, one = p.kind === 'video' || p.songs.length === 1;
    p.start = Math.max(0, Math.min(p.start, Math.max(0, a - 1)));
    if (p.end !== null) { p.end = Math.max(one ? p.start + 1 : 1, Math.min(b, p.end)); if (p.end >= b - 0.05) p.end = null; }
    p.fadeIn = Math.max(0, Math.min(15, p.fadeIn)); p.fadeOut = Math.max(0, Math.min(15, p.fadeOut));
  }

  // ---- the open part ----
  const step = (key, label, value) => `<div><label class="lab" for="s-${key}">${label}</label><div class="step"><button data-step="${key}" data-by="-1" data-k="${key}-" aria-label="${label}: less">${icon('minus')}</button><input id="s-${key}" data-k="${key}" data-time="${key}" value="${value}" autocomplete="off"><button data-step="${key}" data-by="1" data-k="${key}+" aria-label="${label}: more">${icon('plus')}</button></div></div>`;
  const seg = (key, label, list, on) => `<div role="group" aria-label="${label}"><span class="lab">${label}</span><div class="seg">${list.map(([v, text, sign]) => `<button data-set="${key}" data-value="${v}" data-k="${key}${v}" aria-pressed="${v === on}">${sign ? icon(sign) : ''}${text}</button>`).join('')}</div></div>`;
  function editor(p) {
    const files = state.show.files, i = state.show.parts.indexOf(p), n = state.show.parts.length, back = p.id === BACKUP;
    const tracks = p.kind === 'video' ? [p.video].filter(Boolean) : p.songs, lost = tracks.filter(gone), one = tracks.length === 1 && !lost.length, sung = tracks.length > 0 && !lost.length;
    const songs = p.kind === 'video' ? '' : `<div><span class="lab">${p.songs.length > 1 ? 'Songs' : 'Song'}</span><div class="strip" data-list="songs">${p.songs.map((id, k) => `<div class="chip${gone(id) ? ' bad' : ''}" draggable="true" data-item="${k}">${gone(id) ? icon('warn') : ''}<span>${p.songs.length > 1 ? `<b>${k + 1}</b> ` : ''}${esc(file(id)?.name || 'A song')}${gone(id) ? ' is missing' : `, ${clock(file(id).duration)}`}</span>${p.songs.length > 1 && !back && file(id)?.key ? `<b class="keyed">Key ${keyText(file(id).key)}</b>` : ''}<button data-drop="songs" data-at="${k}" aria-label="Remove this song">${icon('close')}</button></div>`).join('')}<button class="plain" data-add="audio/*,.mp3,.m4a,.wav,.ogg,.flac">${icon('plus')}${p.songs.length ? 'Add another song' : 'Add a song'}</button></div></div>`;
    const photos = p.kind !== 'photos' ? '' : `<div><span class="lab">${p.photos.length} photo${p.photos.length === 1 ? "" : "s"}</span><div class="strip" data-list="photos">${p.photos.map((id, k) => gone(id) ? `<div class="photo bad" draggable="true" data-item="${k}">Missing<button class="x" data-drop="photos" data-at="${k}" aria-label="Remove">${icon('close')}</button></div>` : `<div class="photo" draggable="true" data-item="${k}"><img src="${thumbOf(file(id))}" alt="" draggable="false"><button class="x" data-drop="photos" data-at="${k}" aria-label="Remove this photo">${icon('close')}</button><button class="l" data-shift="-1" data-at="${k}" aria-label="Earlier">${icon('left')}</button><button class="r" data-shift="1" data-at="${k}" aria-label="Later">${icon('right')}</button></div>`).join('')}<button class="plain" data-add="image/*">${icon('plus')}Add photos</button></div></div>`;
    const wave = sung && !back ? `<div class="media">${p.kind === 'video' ? `<div class="film"><video playsinline preload="metadata"${state.remote ? ` controls poster="${thumbOf(file(p.video))}"` : ''}></video><p class="pill weak" hidden>Weak internet</p></div>` : ''}<div class="wave"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="heard"><polygon/></clipPath></defs><path stroke="#4c666f" stroke-width="2" fill="none"/><polygon fill="#91eed9" fill-opacity=".22"/><path stroke="#91eed9" stroke-width="2" fill="none" clip-path="url(#heard)"/></svg><div class="handle" data-handle="start" tabindex="0" role="slider" aria-label="Start"><span></span></div><div class="handle end" data-handle="end" tabindex="0" role="slider" aria-label="End"><span></span></div><div class="ticks"></div><div class="at" hidden></div></div></div>` : '';
    const missing = lost.length || p.kind === 'video' && !p.video ? `<div class="lost">${icon('warn')}<p>${p.video || lost.length ? `“${esc(file(lost[0])?.name || 'The file')}” is not on this laptop. Drop it here, choose it, or get it from the shared folder.` : 'No video yet.'}</p><button class="solid" data-add="${p.kind === 'video' ? 'video/*,.mp4,.mkv' : 'audio/*'}">Find the file</button></div>` : '';
    const last = file(tracks.at(-1))?.duration || 0, picture = p.kind === 'photos' ? 'photos' : p.picture ? 'one' : 'none';
    const key = back || p.kind !== 'music' || !one ? '' : `<div><span class="lab">Key, for a singer</span><div class="step">${keyButtons(file(tracks[0]))}</div></div>`;
    return `<div class="bar">${back ? '' : `<div class="order"><button data-move="-1" data-k="up" aria-label="Move up"${i ? '' : ' disabled'}>${icon('up')}</button><b>${i + 1}</b><button data-move="1" data-k="down" aria-label="Move down"${i < n - 1 ? '' : ' disabled'}>${icon('down')}</button></div>`}
        ${back ? '<h2>Background music</h2>' : `<input id="eName" data-k="name" data-text="name" aria-label="Name of the part" maxlength="80" autocomplete="off" spellcheck="false" value="${esc(p.name)}">`}<button class="plain" data-close>Close</button></div>
      <div class="inside"><div class="kindline">${icon(p.kind)}<span>${p.kind === 'video' ? 'Video with its own sound' : what(p)}</span>
        <span class="buttons">${tracks.length && !lost.length && !(state.remote && p.kind === 'video') ? '<button class="solid listen" id="listen" data-k="listen"></button>' : ''}<button class="plain" data-replace="${p.id}">Replace</button>${back ? '' : '<button class="plain danger" data-remove>Remove</button>'}</span></div>
      ${missing}${endless(p) ? `<div class="looped">${songs}<div>${loopLine(p)}</div></div>` : songs}${wave}${photos}
      <div class="r3">${tracks.length && !back ? step('start', tracks.length > 1 ? 'Start the first song at' : 'Start at', clock(p.start)) + step('end', tracks.length > 1 ? 'End the last song at' : 'End at', clock(p.end ?? last)) + step('fadeIn', 'Fade in, seconds', p.fadeIn) + step('fadeOut', 'Fade out, seconds', p.fadeOut) + key : ''}
        ${p.kind === 'photos' ? step('photoSeconds', `Each photo, seconds${p.photoSeconds ? '' : ' (fits the music)'}`, Math.round(photoTime(p, files))) : ''}
        </div>
      <div class="r3"><div class="grow"><label class="lab" for="eVol">Volume</label><div class="range"><input type="range" id="eVol" data-k="vol" min="0" max="100" step="5" value="${Math.round(p.volume * 100)}"><output>${Math.round(p.volume * 100)}%</output></div></div>${back ? '' : `<div><label class="lab" for="eTime">Planned time</label><input class="text" id="eTime" data-k="time" type="time" value="${p.time || ''}"></div>`}</div>
      ${back ? '' : `<div class="r3">${seg('atEnd', 'When it ends', [['stop', 'Background music', 'music'], ['silence', 'Silence', 'stop'], ['repeat', 'Repeat', 'repeat'], ...(canLoop(p) ? [['endless', 'Endless', 'endless']] : [])], p.atEnd === 'endless' && !canLoop(p) ? 'repeat' : p.atEnd)}
        ${seg('wait', 'With Autoplay', [['no', 'Starts by itself'], ['yes', 'Always waits for me']], p.wait ? 'yes' : 'no')}
        ${p.kind === 'video' ? '' : `<div class="with">${seg('screen', 'Big screen shows', [['none', state.show.restPicture ? 'Resting picture' : 'Black'], ['one', 'A picture'], ['photos', 'Slideshow']], picture)}${p.picture && p.kind === 'music' && thumbOf(file(p.picture)) ? `<img class="thumb" src="${thumbOf(file(p.picture))}" alt="">` : ''}</div>`}
        <div class="grow"><label class="lab" for="eNote">Note</label><input class="text" id="eNote" data-k="note" data-text="note" maxlength="200" autocomplete="off" placeholder="For example: wait for the MC" value="${esc(p.note)}"></div></div>`}</div>`;
  }

  const keyButtons = f => `<button data-key="-1" data-of="${f.id}" data-k="key-" aria-label="Lower key"${(f.key || 0) <= -KEYS_MOST ? ' disabled' : ''}>${icon('minus')}</button><output>${keyText(f.key || 0)}</output><button data-key="1" data-of="${f.id}" data-k="key+" aria-label="Higher key"${(f.key || 0) >= KEYS_MOST ? ' disabled' : ''}>${icon('plus')}</button>`;
  // What was found in an endless song, in words, and a button to hear it.
  function loopLine(p) {
    if (!endless(p)) return ''; const id = p.songs[0], loop = file(id)?.loop, n = smooth(loop?.filter(j => j[1] >= p.start && j[0] + j[2] <= (p.end ?? Infinity)));
    if (gone(id)) return '';
    if (file(id).duration > LONG_SONG) return '<p class="loop">Longer than 15 minutes, so it starts again at its end.</p>';
    if (!loop) return `<p class="loop">${state.deaf.has(id) ? 'It can’t loop without a gap, so it repeats from the start.' : 'Looking for places to loop…'}</p>`;
    return `<p class="loop">${n ? `${n === 1 ? '1 place' : `${n} places`} found to loop` : 'Its end blends into its start'}</p><button class="plain" id="join" data-k="join"></button>`;
  }

  // ---- the whole screen ----
  function row(p, i) {
    const wrong = state.problem(p), playing = link.on && link.status.state !== 'waiting' && link.status.currentId === p.id, follow = state.show.parts[i + 1], [, says] = ending(p, state.show.autoplay && follow && !follow.wait && !state.problem(follow) ? follow : null);
    const small = wrong ? `${icon('warn')} ${esc(wrong)}` : [placed(p) ? '<span class="tag">Placeholder</span>' : '', p.time ? `<b>${dayTime(p.time)}</b>` : '', p.wait ? '<b class="waits">Waits for you</b>' : '', what(p), esc(says), esc(p.note)].filter(Boolean).join(' · ');
    const streams = !state.remote && used(p).some(id => state.away.has(id)), sideWord = wrong ? '' : playing ? `<span class="state live">${state.remote ? 'Now' : 'Playing now'}</span>` : streams ? '<span class="state quiet">Streams</span>' : `<span class="state quiet">${icon('tick')}Ready</span>`;
    return `<li class="row${wrong ? ' broken' : ''}${playing ? ' live' : ''}${p.id === openId ? ' white' : ''}" draggable="true" data-row="${p.id}"><span class="no"><span class="grip" title="Drag to move">${icon('grip')}</span>${i + 1}</span>${tile(p, state.show.files)}
      <span class="words"><button class="pick" data-open="${p.id}" title="${esc(p.name)}">${esc(p.name)}</button><small title="${esc(p.note)}">${small}</small></span>
      <span class="end">${sideWord}<time>${clock(partLength(p, state.show.files))}</time>${wrong || placed(p) ? `<button class="small" data-replace="${p.id}">Replace</button>` : ''}</span></li>`; // with the real file in, Replace is only in the open part
  }
  const used = p => [p.video, p.picture, ...p.songs, ...p.photos].filter(Boolean), placed = p => used(p).some(id => isPlaceholder(file(id)));
  let kept = '', shown = 0, pressed = 0, sliding = false, slid = false; // sliding: a finger moves Start or End
  const ADDS = { music: 'songs', videos: 'videos', photos: 'photos', karaoke: 'karaoke videos' }, KINDS = { day: 'MP4, MP3 or JPG', music: 'MP3', videos: 'MP4', photos: 'JPG', karaoke: 'MP4' };
  const finder = searchBox($('#pFind'), { change: text => { query = text; draw(); } });
  function list(to) { which = to; query = ''; finder.open(to); if (to !== 'day' && openId) open(null); draw(); }
  function drawLib() {
    const day = which === 'day'; drawTabs($('#pTabs'), state.show, which); $('#pDay').hidden = !day; $('#pLibBox').hidden = $('#pFind').hidden = day; if (day) return;
    const parts = f => state.show.parts.find(p => p.video === f.id || p.songs.includes(f.id) || p.photos.includes(f.id) || p.picture === f.id);
    drawList($('#pLib'), { show: state.show, which, query, s: link.on ? { ...link.status, nextId: null, doneIds: [] } : null, wrong: id => gone(id.slice(5)) ? 'The file is missing' : state.cant.has(id.slice(5)) ? `This ${HERE} can’t play it` : null,
      press: (id, { f }) => parts(f) ? `data-open="${parts(f).id}"` : 'disabled', more: f => (['music', 'karaoke'].includes(which) || f.key ? `<span class="tune" title="For a singer, in half tones. The speed stays the same."><span>Key</span>${keyButtons(f)}</span>` : '') + getButton(f) });
  }
  // Each file can be downloaded by itself.
  function getButton(f) {
    if (!onlinePart) return ''; const g = state.getting, part = Math.floor((state.begun.get(f.id) || 0) / f.size * 100);
    if (!state.away.has(f.id)) return state.toDownload.length ? `<span class="got">${icon('tick')}On this ${HERE}</span>` : ''; if (!f.online) return '';
    if (g?.now === f.id) return `<span class="got">Downloading, ${part}%</span>`; if (g?.list.includes(f.id) && !g.over.has(f.id)) return '<span class="got">Waiting</span>';
    return `<button class="small get" data-get="${f.id}" aria-label="${part ? 'Continue the download of' : 'Download'} ${esc(f.name)}"${state.busy && !g ? ' disabled' : ''}>${icon('add')}${part ? `Continue, ${part}%` : `<span><span class="w">Download, </span>${fileSize(f.size)}</span>`}</button>`;
  }
  let heard = null; // the part that guests hear, or that this phone plays by itself
  function draw() {
    const now = link.on && link.status?.state === 'playing' && (!state.remote || link.own) ? link.status.currentId : null; if (now && now !== heard) stopListening(); heard = now; // the show starts, so listening here stops: both come out of the same speakers
    drawLib();
    const { show } = state, parts = show.parts; if (openId && !part()) openId = null;
    put($('#drop'), state.remote ? `<button class="solid" data-add="">${icon('plus')}${which === 'day' ? 'Add videos, music or photos' : `Add ${ADDS[which]}`}</button>` : `${icon('add')}<p>${which === 'day' ? 'Drop files here' : `Drop ${ADDS[which]} here`}<em>${KINDS[which]}</em></p><button class="solid" data-add="">Choose files</button>`);
    const f = state.folder, far = state.toDownload, r = link.relay, inFolder = state.notInFolder.length, left = Object.values(show.files).filter(x => !x.online).length, late = Object.values(show.files).filter(x => !x.online && state.away.has(x.id)).length, size = fileSize(far.reduce((a, x) => a + x.size - (state.begun.get(x.id) || 0), 0));
    const all = off => !far.length || state.getting ? '' : `<button class="${state.remote ? 'plain' : 'solid'}" data-job="download"${off ? ' disabled' : ''}>${icon('add')}${state.continues ? `Continue download, ${far.length} left` : 'Download all'}, ${size}</button>`;
    put($('#folder'), state.remote ? all(state.busy) || (far.length || !Object.keys(show.files).length ? '' : late ? `<p>${icon('warn')} ${late === 1 ? '1 file isn’t' : `${late} files aren’t`} online yet, so not on this phone</p>` : `<p>${icon('tick')} All files are on this phone</p>`) : !onlinePart ? !f ? '<p>Folder or USB stick</p><button class="solid" data-job="connect">Connect it</button>'
      : `<p title="${esc(f.name)}">${esc(f.name)}</p><button class="solid" data-job="get">Get new files</button><button class="plain" data-job="send">Send the order</button><button class="plain" data-job="connect" title="Choose another folder">Change</button>`
      : `${all(state.busy || !r?.online)}<p>${r?.signedOut ? '<a href="/login">Sign in again</a> to save online' : !r?.online ? 'No internet' : r.saving ? `Saving online: ${esc(r.saving.name)}, ${Math.round(r.saving.done * 100)}%` : left ? `${left} file${left > 1 ? 's' : ''} still to save online` : far.length ? `${far.length} file${far.length > 1 ? 's' : ''} only online${f ? `. Folder: “${esc(f.name)}”` : ''}` : r.making ? `Making a smaller copy: ${esc(r.making.name)}, ${Math.round(r.making.done * 100)}%` : show.parts.length ? `${icon('tick')} On this laptop${f && state.folderReady && !inFolder ? ',' : ' and'} online${f && state.folderReady && !inFolder ? ` and in “${esc(f.name)}”` : ''}` : ''}</p>${!far.length && f && inFolder ? `<button class="solid" data-job="toFolder">Save ${inFolder} to “${esc(f.name)}”</button>` : ''}<button class="plain" data-job="${f ? 'get' : 'connect'}" title="Copies new files from the shared Google Drive folder into the show">${f ? 'Get new files' : 'Choose folder'}</button>${f && !far.length && !inFolder ? '<button class="plain" data-job="connect" title="Choose another folder">Change</button>' : ''}`);
    const fresh = state.unused, says = [], desk = state.remote && !state.busy ? state.desk : null, busy = state.busy || desk?.busy, failures = state.failures.length ? state.failures : desk?.failures || [], theirs = state.theirs || desk?.theirs;
    if (busy) says.push(`<div class="says"><p>${esc(busy.text)}${state.remote && state.busy ? '. Keep this page open.' : ''}</p><span class="bar"><i style="width:${Math.round(busy.done * 100)}%"></i></span>${state.busy?.canStop ? '<button class="plain" data-job="stop">Stop</button>' : ''}</div>`);
    if (state.making) says.push(`<div class="says"><p>Making a smaller copy of ${esc(state.making.name)}${state.making.left ? ` (${state.making.left} more)` : ''}. Keep this page open.</p><span class="bar"><i style="width:${Math.round(state.making.done * 100)}%"></i></span></div>`);
    if (link.relay?.full && !state.saveError) says.push(`<div class="says bad">${icon('warn')}<p>The laptop is full, so changes from the phones can’t be saved here. Delete files that Windows doesn’t need.</p></div>`);
    if (state.saveError) says.push(`<div class="says bad">${icon('warn')}<p>${esc(state.saveError)}</p><button class="solid" data-job="save">Save again</button></div>`);
    if (failures.length) says.push(`<div class="says bad">${icon('warn')}<p>${failures.slice(0, 4).map(x => `<b>${esc(x.name)}</b>: ${esc(x.why)}`).join('<br>')}${failures.length > 4 ? `<br>and ${failures.length - 4} more` : ''}</p><button class="plain" data-job="seen">OK</button></div>`);
    if (theirs) says.push(`<div class="says"><p>Someone else changed the order in the shared folder${theirs.changed ? ` (${new Date(theirs.changed).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}, ${(theirs.parts.length ?? theirs.parts)} parts)` : ''}.</p><button class="solid" data-job="theirs">Use that order</button><button class="plain" data-job="mine">Keep mine and send it</button></div>`);
    if (state.filled?.length) says.push(`<div class="says"><p>Placeholders replaced: ${state.filled.map(x => `“${esc(x.name)}” in ${esc(x.names.join(' and '))}`).join(', ')}.</p><button class="plain" data-job="forgetFilled">OK</button></div>`);
    if (state.added?.length) says.push(`<div class="says"><p>Added ${state.added.length === 1 ? '1 part' : `${state.added.length} parts`} to the end of the day.</p><button class="plain" data-job="unAdd">Take ${state.added.length === 1 ? 'it' : 'them'} out again</button><button class="plain" data-job="forgetAdded">OK</button></div>`);
    if (state.removed) says.push(`<div class="says"><p>Removed “${esc(state.removed.part.name)}”.</p><button class="plain" data-job="undo">Put it back</button><button class="plain" data-job="forgetRemoved">OK</button></div>`);
    if (fresh.length && !busy && which === 'day') says.push(`<div class="says"><p>${fresh.length === 1 ? `“${esc(fresh[0].name)}” is in the lists, but not in the day` : `${fresh.length} files are in the lists, but not in the day: ${esc(fresh.slice(0, 3).map(x => x.name).join(', '))}${fresh.length > 3 ? ' and more' : ''}`}. ${fileSize(fresh.reduce((a, x) => a + x.size, 0))}</p><button class="plain" data-job="addAll">Add ${fresh.length === 1 ? 'it' : 'them'} to the end</button><button class="plain" data-job="deleteAll">${confirmFor === 'delete' ? `Press again to delete ${fresh.length === 1 ? 'it' : `${fresh.length} files`}${onlinePart ? ' here and online' : ''}` : 'Delete'}</button></div>`);
    put($('#news'), says.join(''));

    const at = parts.findIndex(p => p.id === openId), split = at < 0 || !state.remote ? parts.length : at;
    put($('#pBefore'), parts.length ? parts.slice(0, split).map((p, i) => row(p, i)).join('') : state.remote ? '<li class="empty"><h2>No parts yet</h2></li>' : '<li class="empty"><h2>No parts yet</h2></li>');
    put($('#pAfter'), at < 0 || !state.remote ? '' : parts.slice(at + 1).map((p, i) => row(p, at + 1 + i)).join(''));
    const rest = file(show.restPicture), b = show.backup;
    put($('#always'), !parts.length ? '' : `<p class="head">Always ready</p><ol class="rows"><li class="row${openId === BACKUP ? ' white' : ''}${b.songs.some(gone) || !b.songs.length ? ' broken' : ''}"><span class="no"></span><span class="tile">${icon('music')}</span><span class="words"><button class="pick" data-open="${BACKUP}">Background music</button><small>${b.songs.some(gone) ? `${icon('warn')} A song is missing` : b.songs.length ? `${b.songs.length} song${b.songs.length > 1 ? 's' : ''}, ${clock(partLength(b, show.files))}` : `${icon('warn')} No song yet`}</small></span><span class="end"><button class="small" data-open="${BACKUP}">${b.songs.length ? 'Change' : 'Add songs'}</button></span></li>
      <li class="row"><span class="no"></span><span class="tile">${icon('black')}${rest && thumbOf(rest) ? `<img src="${esc(thumbOf(rest))}" alt="">` : ''}</span><span class="words"><b class="pick">When nothing plays</b><small>${rest ? esc(rest.name) : 'Black screen'}</small></span><span class="end">${rest ? '<button class="small" data-job="noRest">Use black</button>' : ''}<button class="small" data-job="rest">Choose a picture</button></span></li></ol>`);

    // The open part is drawn again only when its shape changes, so typing is never disturbed.
    const p = part(); box.hidden = !p;
    if (!state.remote) $('#files').hidden = !!p; else { const above = which === 'day' && openId === BACKUP ? $('#always') : $('#pBefore'); if (above.nextElementSibling !== box) above.after(box); } // only when it has to move: a piece of the page that is put back loses the clock, the keyboard and the finger that are on it
    const key = p ? JSON.stringify([p.id, at, parts.length, p.kind, p.video, p.songs, p.photos, p.picture, p.start, p.end, p.fadeIn, p.fadeOut, p.atEnd, endless(p) && [file(p.songs[0])?.loop?.length, state.deaf.has(p.songs[0])], p.photoSeconds, p.wait, p.songs.map(id => file(id)?.key), show.restPicture, [...state.missing]]) : '';
    if (sliding && p) return; if (key !== kept && fingerOn(box)) return void whenFree(draw); if (key === kept) { const vol = p && $('#eVol'); if (vol && vol !== document.activeElement && Number(vol.value) !== Math.round(p.volume * 100)) { vol.value = Math.round(p.volume * 100); vol.nextElementSibling.textContent = `${vol.value}%`; } if (p) { drawListen(); drawJoin(); } return; }
    const had = document.activeElement?.dataset?.k, same = kept.startsWith(`["${p?.id}"`); if (same && ['name', 'note', 'time'].includes(had) && box.contains(document.activeElement) && performance.now() - pressed > 1000) return; kept = key; // somebody is typing, so news from another device waits until they are done
    if (!p) { box.innerHTML = ''; if (ear || join) stopListening(); return; }
    if (ear && ear.id !== p.id || join && join.id !== p.id) stopListening();
    const old = same && $('.media', box), film = p.kind === 'video' ? p.video : null, made = document.createElement('div'); made.innerHTML = editor(p); const next = $('.media', made);
    if (old && next && ($('video', old)?.dataset.id ?? null) === film) { // the video and the bar stay where they are, so nothing stops while something else changes
      const around = old.parentElement, all = [...next.parentElement.childNodes], i = all.indexOf(next); for (const n of [...around.childNodes]) if (n !== old) n.remove(); old.before(...all.slice(0, i)); old.after(...all.slice(i + 1)); $('.bar', box).replaceWith($('.bar', made));
      const el = $('video', old); if (el && el.paused && !ear && el.readyState && p.start !== shown) el.currentTime = p.start; // the picture at the new start
    } else { box.replaceChildren(...made.childNodes); if ($('video', box)) showVideo($('video', box), film); }
    shown = p.start;
    drawWave(); drawListen(); drawJoin(); if (had && same) $(`[data-k="${had}"]`, box)?.focus({ preventScroll: true });
  }
  async function showVideo(el, id) { el.dataset.id = id; if (state.remote) ownButtons(el); const from = await state.source(id); if (from) { if (from.startsWith('/')) el.dataset.far = 'yes'; el.src = from; el.currentTime = part()?.start || 0; } drawWeak(); }
  // On a phone the video has the buttons of the phone. Play goes from Start to End there too.
  function ownButtons(el) {
    el.addEventListener('play', () => { const p = part(); if (ear?.el === el || !p) return; hush(); if (el.currentTime < p.start - 0.3 || el.currentTime >= (p.end ?? el.duration) - 0.3) el.currentTime = p.start; follow(el, 0); });
    el.addEventListener('pause', () => { if (ear?.el !== el || ear.starting) return; clearInterval(ear.timer); ear = null; drawListen(); });
  }
  function open(id) { stopListening(); if (id && which !== 'day') { which = 'day'; } openId = id; draw(); box.scrollIntoView({ block: 'nearest' }); }

  // ---- presses ----
  const ask = (accept, then) => { choose = then; picker.accept = accept; picker.click(); };
  picker.addEventListener('change', async () => { const files = [...picker.files]; picker.value = ''; if (files.length) await take(files, choose); });
  async function take(files, to) {
    const into = to ? null : which, ids = await state.addFiles(files, into); if (!ids.length) return;
    if (into && into !== 'day') return state.intoList(ids, into);
    if (to === 'rest') { const id = ids.find(x => file(x).type === 'photo'); if (id) state.edit(show => { show.restPicture = id; }); }
    else if (typeof to === 'object' && to) state.replace(to.replace, ids); // a part's id is text, and text has a "replace" of its own
    else if (to) state.assign(to, ids);
    else { const rest = state.fill(ids); if (!rest.length) return; const made = state.makeParts(rest); if (made.length === 1) open(made[0].id); }
  }
  const tried = work => Promise.resolve(work).catch(error => { if (error.name !== 'AbortError') { state.busy = null; state.failures = [{ name: 'The shared folder', why: error.message }]; state.fire(); } });
  const jobs = {
    connect: () => tried(state.connectFolder().then(ok => ok && state.get())), get: () => tried(state.get()), send: () => tried(state.send()),
    save: () => state.save(), seen: () => { state.failures = []; if (state.remote) state.job('seen'); }, stop: () => state.stop(), download: () => tried(state.download()), toFolder: () => tried(state.needFolder().then(ok => ok && state.toFolder())), theirs: () => { openId = null; return state.useTheirs(); }, mine: () => tried(state.send(true)),
    undo: () => { const id = state.putBack(); if (id) open(id); }, forgetRemoved: () => { state.removed = null; }, forgetFilled: () => { state.filled = null; },
    addAll: () => { state.added = state.makeParts(state.unused.map(f => f.id)).map(p => p.id); }, forgetAdded: () => { state.added = null; },
    unAdd: () => { const on = link.on && link.status.state !== 'waiting' ? link.status.currentId : null, out = new Set(state.added); state.added = null; state.edit(show => { show.parts = show.parts.filter(p => !out.has(p.id) || p.id === on); }); },
    deleteAll: async () => { if (confirmFor !== 'delete') { confirmFor = 'delete'; confirmAt = Date.now(); setTimeout(() => { if (confirmFor === 'delete') { confirmFor = null; draw(); } }, 5000); return; } if (Date.now() - confirmAt < 1000) return; confirmFor = null; for (const f of state.unused) await state.forget(f.id); },
    rest: () => ask('image/*', 'rest'), noRest: () => state.edit(show => { show.restPicture = null; }),
  };
  $('#prepare').addEventListener('click', async e => {
    const bar = e.target.closest('.wave svg') || e.target.matches('.wave .handle') && !slid && e.target.parentElement; // also between two lines that are close together
    if (bar) { const r = bar.getBoundingClientRect(), p = part(), id = p.kind === 'video' ? p.video : p.songs[0]; if (!id || loud()) return; const { spans, total } = lineOf(p), t = Math.max(0, (e.clientX - r.left) / r.width * total), nth = Math.max(0, spans.findLastIndex(s => s.at <= t)); return void listen(t - spans[nth].at, nth); }
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.list && b.closest('#pTabs')) return list(d.list);
    if (d.key) { state.setKey(d.of, Math.max(-KEYS_MOST, Math.min(KEYS_MOST, (file(d.of)?.key || 0) + Number(d.key)))); if (ear) tune(ear.el, d.of); else if (join?.song === d.of) tune(join.media, d.of); return; }
    if (d.open) return d.open === openId ? open(null) : open(d.open);
    if (d.job) { await jobs[d.job](); return draw(); }
    if (d.replace) return ask('', { replace: d.replace });
    if (d.get) return void tried(state.download([d.get]));
    if (d.add !== undefined) return ask(d.add || { music: 'audio/*,.mp3,.m4a,.wav,.ogg,.flac', videos: 'video/*,.mp4,.mkv', karaoke: 'video/*,.mp4,.mkv', photos: 'image/*' }[which] || '', b.closest('#edit') ? openId : null);
    if (d.close !== undefined) return open(null);
    if (d.remove !== undefined) { stopListening(); return state.remove(openId); }
    if (d.move) return state.move(openId, state.show.parts.indexOf(part()) + Number(d.move));
    if (d.step) return change(p => { const list = p.kind === 'video' ? [p.video] : p.songs; if (d.step === 'end') p.end ??= file(list.at(-1)).duration; if (d.step === 'photoSeconds') p.photoSeconds ??= Math.round(photoTime(p, state.show.files)); p[d.step] += Number(d.by); if (d.step === 'photoSeconds') p.photoSeconds = Math.max(2, Math.min(120, p.photoSeconds)); limit(p); });
    if (d.set === 'wait') return change(p => { p.wait = d.value === 'yes'; });
    if (d.set === 'atEnd') return change(p => { p.atEnd = d.value; });
    if (d.set === 'screen') return setScreen(d.value);
    if (d.drop) return change(p => d.drop === 'songs' ? songsOf(p, list => list.splice(Number(d.at), 1)) : p[d.drop].splice(Number(d.at), 1));
    if (d.shift) return change(p => swap(p.photos, Number(d.at), Number(d.at) + Number(d.shift)));
    if (b.id === 'join') { if (join) return stopJoin(); if (!loud(`${openId}join`)) hearJoin(); return; }
    if (b.id === 'listen') { if (ear) return stopListening(); if (!loud()) listen(); }
  });
  // While the big screen is on, the speakers are the guests' speakers. Ask once.
  function loud(what = openId) {
    if (confirmFor === what && Date.now() - confirmAt < 1000) return true; // a double press is one press
    if (state.remote || !link.on || !link.status.ready || confirmFor === what) { confirmFor = null; return false; }
    confirmFor = what; confirmAt = Date.now(); drawListen(); drawJoin(); setTimeout(() => { if (confirmFor === what) { confirmFor = null; drawListen(); drawJoin(); } }, 5000); return true;
  }
  const swap = (list, a, b) => { if (b >= 0 && b < list.length) [list[a], list[b]] = [list[b], list[a]]; };
  function setScreen(to) {
    if (to === 'one') return ask('image/*', openId === BACKUP ? null : openId), change(p => { p.kind = 'music'; });
    change(p => { p.kind = to === 'photos' ? 'photos' : 'music'; p.picture = null; });
    if (to === 'photos' && !part().photos.length) ask('image/*', openId);
  }
  box.addEventListener('pointerdown', e => { if (e.target !== document.activeElement) pressed = performance.now(); }, true); box.addEventListener('focusout', () => setTimeout(draw));
  box.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.text) change(p => { p[t.dataset.text] = t.value; });
    if (t.id === 'eTime') change(p => { p.time = t.value || null; });
    if (t.id === 'eVol') { change(p => { p.volume = t.value / 100; }); t.nextElementSibling.textContent = `${t.value}%`; drawWave(); }
  });
  box.addEventListener('change', e => { // typed times: 75, 1:15 or 1:02:03
    const key = e.target.dataset.time; if (!key) return; const v = readClock(e.target.value);
    kept += ' '; if (v === null) return draw();
    change(p => { p[key] = key === 'photoSeconds' ? Math.max(2, Math.min(120, v)) : v; limit(p); });
  });
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('input')) e.target.blur();
    const h = e.target.closest('.handle'); if (!h || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); const key = h.dataset.handle, by = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 5 : 0.5);
    change(p => { p[key] = (p[key] ?? lineOf(p).last.d) + by; limit(p); }); $(`.handle[data-handle=${key}]`, box)?.focus();
  });
  box.addEventListener('pointerdown', e => {
    let h = e.target.closest('.handle'); if (!h) return; e.preventDefault(); const far = x => { const r = x.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - e.clientX); }; if (e.target === h) h = $$('.handle', box).sort((x, y) => far(x) - far(y))[0]; // two lines close together: the nearest one
    h.setPointerCapture(e.pointerId); sliding = true; slid = false;
    const r = $('.wave', box).getBoundingClientRect(), id = openId, key = h.dataset.handle;
    h.onpointermove = m => { const p = part(); if (!p || openId !== id || !slid && Math.abs(m.clientX - e.clientX) < 4) return; slid = true; const { total, last } = lineOf(p); p[key] = Math.round((Math.max(0, Math.min(1, (m.clientX - r.left) / r.width)) * total - (key === 'end' ? last.at : 0)) * 10) / 10; limit(p); drawWave(); };
    h.onpointerup = h.onpointercancel = () => { sliding = false; h.onpointermove = h.onpointerup = h.onpointercancel = null; if (slid && part() && openId === id) change(() => {}); };
  });

  // ---- dragging: rows, songs and photos to another place, and files from the laptop ----
  // A file from the laptop lands on a row only when that row still waits for one. A finished part is never changed by a drop.
  const waits = r => { const p = r && state.part(r.dataset.row); return p && (state.problem(p) || placed(p)) ? used(p).length > 1 && p.kind !== 'video' ? p.id : { replace: p.id } : null; };
  let held = null; const clear = () => $$('.target,.over').forEach(x => x.classList.remove('target', 'over'));
  const root = $('#prepare'), isFile = e => e.dataTransfer?.types.includes('Files');
  root.addEventListener('dragstart', e => { const item = e.target.closest('[data-item]'), r = e.target.closest('[data-row]'); held = item ? { list: item.parentElement.dataset.list, at: Number(item.dataset.item) } : r ? { row: r.dataset.row } : null; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
  addEventListener('dragover', e => {
    if (isFile(e)) { e.preventDefault(); if (document.body.dataset.view !== 'prepare') return; clear(); const r = e.target.closest?.('[data-row]'); (e.target.closest?.('#edit') || (waits(r) ? r : $('#drop'))).classList.add('over'); return; }
    const t = held && e.target.closest?.(held.list ? `[data-list=${held.list}] [data-item]` : '[data-row],#edit'); if (!t) return; e.preventDefault(); clear(); t.classList.add('target');
  });
  addEventListener('drop', e => {
    clear(); if (isFile(e)) {
      e.preventDefault(); if (document.body.dataset.view !== 'prepare') return;
      const r = e.target.closest?.('[data-row]'), to = e.target.closest?.('#edit') ? openId : waits(r); return void take([...e.dataTransfer.files], to);
    }
    if (!held) return; e.preventDefault();
    const item = e.target.closest?.('[data-item]'), r = e.target.closest?.('[data-row]');
    if (held.list && item) { const to = Number(item.dataset.item), { list, at } = held; change(p => { const move = l => { const [x] = l.splice(at, 1); l.splice(to, 0, x); }; if (list === 'songs') songsOf(p, move); else move(p[list]); }); }
    if (held.row && r) { const parts = state.show.parts, from = parts.findIndex(p => p.id === held.row), to = parts.findIndex(p => p.id === r.dataset.row); state.move(held.row, to > from ? to - 1 : to); }
    if (held.row && e.target.closest?.('#always,#drop')) state.move(held.row, state.show.parts.length);
    held = null;
  });
  addEventListener('dragend', () => { held = null; clear(); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) clear(); });
  return { draw, open, list, stopListening };
}

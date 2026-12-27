// The simple event screen, as a sample to press. Nothing is loaded, saved, sent or heard: the items are examples and the time is counted here.
const $ = q => document.querySelector(q), all = q => [...document.querySelectorAll(q)], icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const put = (el, html) => { if (el.was !== html) { el.innerHTML = html; el.was = html; } }, clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const item = (at, name, type, length, wait, sign, repeat = false) => ({ at, name, type, length, wait, sign, repeat, sub: repeat ? 'Playlist' : { music: 'Song', video: 'Video' }[type] });
const parts = [
  item('7:15', 'Ketibaan tetamu', 'music', 180, 'The doors open', 'clock', true), item('7:30', 'Video intro', 'video', 60, 'The guests are seated', 'clock'), item('8:05', 'Dulang masuk', 'music', 95, 'The MC calls the dulang', 'mic'),
  item('8:10', 'Keluarga masuk', 'music', 120, 'Both families are at the door', 'clock'), item('8:15', 'Video pre-wed', 'video', 112, 'The lights are down', 'clock'), item('8:18', 'Pengantin masuk', 'music', 150, 'The MC announces the couple', 'mic'),
  item('8:30', 'Renjis mawar', 'music', 140, 'The doa ends', 'mic'), item('8:45', 'Potong kek', 'music', 50, 'The couple stand at the cake', 'clock'), item('9:00', 'Video akad', 'video', 90, 'The lights are down', 'clock'),
  item('9:05', 'Makan malam', 'music', 200, 'The food is served', 'clock', true), item('9:15', 'Nyanyian', 'music', 160, 'The singer is on the stage', 'mic'), item('9:40', 'Video montaj', 'video', 100, 'The lights are down', 'clock'), item('10:45', 'Tarian', 'music', 130, 'The dancers are ready', 'mic')];
const files = [...Array.from({ length: 12 }, (_, n) => ({ name: `Song ${n + 1}`, type: 'music', length: 90 + n * 11, sub: 'Song' })), ...Array.from({ length: 4 }, (_, n) => ({ name: `Video ${n + 1}`, type: 'video', length: 60 + n * 20, sub: 'Video' })), ...Array.from({ length: 6 }, (_, n) => ({ name: `Photo ${n + 1}`, type: 'photos', length: 0, sub: 'Photo' }))];
const QUIET = 20; // the loudest anything gets during a speech
const s = { now: parts[0], last: 0, pick: null, state: 'ready', from: 0, since: 0, vol: 80, bedVol: 70, low: QUIET, bedLow: QUIET, muted: false, speech: false, display: false, bed: true, played: new Set() }, back = [];
let sliding = null, open = false, tab = 'day', calm = 0, still = 0, said;

const time = () => performance.now() / 1000, playing = () => s.state === 'playing';
function place() { const p = s.from + (playing() ? time() - s.since : 0), n = s.now.length; return !n ? p : s.now.repeat ? p % n : Math.min(p, n); }
const setPlace = p => { s.from = p; s.since = time(); };
const follow = it => { const n = parts.indexOf(it); return n < 0 ? s.last + 1 : n + 1; }, upNext = () => s.pick ?? parts[s.last + 1] ?? null;
const volume = () => s.muted ? 0 : s.speech ? Math.min(s.vol, s.low) : s.vol, bedVolume = () => s.speech ? Math.min(s.bedVol, s.bedLow) : s.bedVol, heard = () => s.bed && !playing();
const did = (words, undo) => { back.push({ words, undo }); if (back.length > 30) back.shift(); };
function say(words) { const el = $('#say'); el.textContent = words; el.hidden = false; clearTimeout(said); said = setTimeout(() => { el.hidden = true; }, 2600); }

function play() {
  const was = { state: s.state, display: s.display }, at = place();
  if (playing()) { setPlace(at); s.state = 'paused'; did('Pause', () => { setPlace(place()); s.state = 'playing'; }); }
  else { setPlace(s.state === 'ended' ? 0 : at); s.state = 'playing'; s.display = false; s.played.add(s.now); did('Play', () => { setPlace(was.state === 'ended' ? s.now.length : place()); s.state = was.state; s.display = was.display; }); }
}
function next() {
  const it = upNext(); if (!it) return;
  const was = { now: s.now, last: s.last, pick: s.pick, state: s.state, display: s.display, at: place(), played: new Set(s.played) };
  s.now = it; s.pick = null; if (parts.includes(it)) s.last = parts.indexOf(it); s.state = 'playing'; s.display = false; setPlace(0); s.played.add(it); calm = time() + 0.6; // a second press right after it doesn't skip an item
  did('Next', () => { Object.assign(s, was); setPlace(was.at); });
}
function choose(it) { if (it === s.now) return; const was = s.pick; s.pick = it === parts[s.last + 1] ? null : it; if (was !== s.pick) did('Up next', () => { s.pick = was; }); }
const flip = (key, words) => { s[key] = !s[key]; const on = s[key]; did(`${words} ${on ? 'on' : 'off'}`, () => { s[key] = !on; }); };

const tile = it => `<span class="art ${it.type}">${icon(it.type)}</span>`;
function draw() {
  if (playing() && s.now.length && !s.now.repeat && place() >= s.now.length) { setPlace(s.now.length); s.state = 'ended'; }
  const it = s.now, up = upNext(), at = sliding ?? place(), ended = s.state === 'ended';
  const art = (el, x, shown) => { el.className = `art ${shown ? 'shown' : x?.type ?? ''}`; put(el, x ? icon(shown ? 'display' : x.type) : ''); };
  art($('#nowArt'), it, s.display); put($('#nowLab'), { ready: 'Ready', playing: 'Now', paused: 'Paused', ended: 'Finished' }[s.state]); put($('#nowName'), it.name); put($('#nowSub'), it.sub);
  put($('#left'), clock(it.length ? Math.ceil(it.length - at) : at)); put($('#of'), it.repeat ? `left of ${clock(it.length)}, then it repeats` : it.length ? `left of ${clock(it.length)}` : 'on the projector');
  const range = (el, v, max) => { if (+el.value !== Math.round(v)) el.value = v; el.style.setProperty('--p', `${v / max * 100}%`); };
  if (sliding === null) range($('#seek'), it.length ? at / it.length * 1000 : 0, 1000); $('#seek').disabled = !it.length; range($('#vol'), volume(), 100); range($('#bedVol'), bedVolume(), 100); put($('#mute'), icon(volume() ? 'volume' : 'muted')); $('#mute').setAttribute('aria-pressed', s.muted);
  art($('#nextArt'), up); put($('#nextName'), up?.name ?? 'Nothing more'); put($('#nextSub'), up?.sub ?? ''); put($('#nextAt'), up?.at ? `${up.at} PM` : ''); $('#wait').hidden = !up?.wait; if (up?.wait) put($('#wait'), `${icon(up.sign)}<div><small>WAIT FOR</small><strong>${up.wait}</strong></div>`);
  const n = up ? follow(up) : parts.length; put($('#then'), parts.slice(n, n + 3).map(x => `<button data-part="${parts.indexOf(x)}">${tile(x)}<span><strong>${x.name}</strong><small>${x.wait}</small></span></button>`).join(''));
  put($('#play'), `${icon(playing() ? 'pause' : 'play')}<span>${playing() ? 'Pause' : ended ? 'Play again' : 'Play'}</span>`); $('#play').classList.toggle('go', !ended || !up); $('#next').classList.toggle('go', ended && !!up); $('#next').disabled = !up; put($('#nextSay'), up?.name ?? 'Nothing more');
  for (const key of ['speech', 'display']) $(`#${key}`).setAttribute('aria-pressed', s[key]);
  all('[data-bed]').forEach(el => { el.setAttribute('aria-checked', s.bed); put(el.firstElementChild, icon(s.bed ? 'pause' : 'play')); el.parentElement.classList.toggle('under', !heard() && playing()); }); all('[data-bedsay]').forEach(el => put(el, heard() ? 'Playing' : s.bed ? 'Waiting' : 'Off'));
  $('#undo').disabled = !back.length; put($('#undoSay'), back.at(-1)?.words ?? '');
  const d = new Date(), h = d.getHours(); put($('#clock'), `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} <small>${h < 12 ? 'AM' : 'PM'}</small>`);
  if (open) drawList(up);
}
const TABS = { day: ['Tentative', 'clock'], music: ['Music', 'music'], video: ['Videos', 'video'], photos: ['Photos', 'photos'] };
function drawList(up) {
  const q = $('#q').value.trim().toLowerCase(), found = q ? [...parts, ...files].filter(x => `${x.name} ${x.wait ?? ''}`.toLowerCase().includes(q)) : tab === 'day' ? parts : files.filter(f => f.type === tab);
  put($('#tabs'), Object.entries(TABS).map(([id, [name, sign]]) => `<button role="tab" data-tab="${id}" aria-selected="${!q && id === tab}">${icon(sign)}${name}</button>`).join(''));
  put($('#list'), found.map(x => { const on = x === s.now, is = x === up, p = parts.indexOf(x), done = !on && !is && s.played.has(x);
    return `<li class="${on ? 'on' : is ? 'up' : done ? 'done' : ''}"><button ${p < 0 ? `data-file="${files.indexOf(x)}"` : `data-part="${p}"`}>${tile(x)}<span><strong>${x.name}</strong><small>${x.wait ?? x.sub}</small></span><em>${on ? 'Now' : is ? 'Next' : done ? 'Played' : x.at ?? (x.length ? clock(x.length) : '')}</em></button></li>`; }).join('') || '<li class="none">Nothing found</li>');
}
function show(on) {
  if (open === on) return; open = on; still = time() + 0.35; // what appears under the finger isn't pressed by the same touch
  document.body.classList.toggle('open', on); $('#sheet').hidden = !on; $('#up').setAttribute('aria-expanded', on); $('#q').value = ''; tab = 'day'; draw();
  if (on) { $('#list').scrollTop = 0; $('#list .on')?.scrollIntoView({ block: 'nearest' }); if (matchMedia('(min-width:60rem) and (hover:hover)').matches) $('#q').focus(); } else if (matchMedia('(min-width:60rem)').matches) $('#find').focus({ preventScroll: true });
}

const press = (q, fn) => $(q).addEventListener('click', e => { fn(e); draw(); });
press('#play', () => time() > calm && play()); press('#next', () => time() > calm && next()); press('#speech', () => { s.low = s.bedLow = QUIET; flip('speech', 'Speech'); }); press('#display', () => flip('display', 'Display')); press('#undo', () => back.pop()?.undo());
all('[data-bed]').forEach(el => el.addEventListener('click', () => { flip('bed', 'Background'); draw(); }));
press('#mute', () => { s.muted = !s.muted; }); press('#find', () => show(!open)); press('#up', () => show(true)); press('#hand', () => show(false)); press('#close', () => show(false));
press('#phones', e => { const el = e.currentTarget; el.setAttribute('aria-checked', el.getAttribute('aria-checked') !== 'true'); }); press('#lock', () => say('This sample only has the event screen'));
const pull = (q, way, fn) => { let y = null; $(q).addEventListener('pointerdown', e => { y = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }); $(q).addEventListener('pointerup', e => { if (y !== null && (e.clientY - y) * way > 24) fn(); y = null; }); $(q).addEventListener('pointercancel', () => { y = null; }); };
pull('#up', -1, () => show(true)); pull('#hand', 1, () => show(false));
$('#seek').addEventListener('input', e => { sliding = e.target.value / 1000 * s.now.length; e.target.style.setProperty('--p', `${e.target.value / 10}%`); draw(); });
$('#seek').addEventListener('change', () => { if (sliding === null) return; const was = place(), it = s.now, state = s.state, to = sliding; sliding = null; setPlace(to); if (state === 'ended' && to < it.length) s.state = 'paused'; did('Jump', () => { if (s.now === it) { setPlace(was); s.state = state; } }); draw(); });
$('#vol').addEventListener('input', e => { const v = +e.target.value; s.muted = false; if (s.speech) s.low = Math.min(v, QUIET); else s.vol = v; draw(); });
$('#bedVol').addEventListener('input', e => { const v = +e.target.value; if (s.speech) s.bedLow = Math.min(v, QUIET); else s.bedVol = v; draw(); });
$('#q').addEventListener('input', draw); $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; $('#q').value = ''; $('#list').scrollTop = 0; draw(); } });
const picked = e => { const b = e.target.closest('[data-part],[data-file]'); if (!b || time() < still) return; choose(b.dataset.part ? parts[b.dataset.part] : files[b.dataset.file]); show(false); draw(); };
$('#list').addEventListener('click', picked); $('#then').addEventListener('click', picked);
addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.preventDefault(); show(false); } if (e.key === ' ' && e.target === document.body && !e.repeat) { e.preventDefault(); if (time() > calm) play(); draw(); } });
draw(); setInterval(draw, 250);

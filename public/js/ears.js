// Checking a song, a video or a photo while the show goes on: in headphones on the laptop, or on the remote device itself. Guests hear nothing of it. A song stands in a strip, a video and a photo are seen in full size.
// It never plays before it is sure where the sound comes out. Without headphones it asks first, because then it comes out of the guests' speakers.
import { clock, isTube, keyText } from './logic.js';
import { inKey } from './key.js';
import { besides, canChoose, find, hallOf, isKept, keep, kept, outputs, ready, realOnes, route, through, usual } from './out.js';
import { thumbOf, tubeThumb } from './store.js';
import { Tube } from './tube.js';
import { $, ask, esc, fileWords, icon, put, setSlide, words } from './ui.js';

const wait = ms => new Promise(ok => setTimeout(ok, ms)), LOUD = 0.8;
export const strip = '<section id="ear" aria-label="Listen before it plays" hidden><div class="tile" id="earPic"></div><p class="words"><b><span id="earSign"></span><span id="earName"></span></b><small id="earSays"></small></p><button class="square bare" id="earPlay"></button><button class="square bare" id="earMute" aria-label="Mute" hidden></button><button class="square bare" id="earFull" aria-label="Full screen" title="Full screen" hidden></button><button class="square bare" id="earClose" aria-label="Close"></button><div class="r"><input type="range" id="earSeek" min="0" max="100" step="1" value="0" aria-label="Where it is"><span class="n" id="earTime"></span></div><button class="square go" id="earPrev" aria-label="Photo before" hidden></button><button class="square go" id="earNext" aria-label="Next photo" hidden></button></section>';

export function startEars(ctx, redraw) {
  const { state, phone } = ctx, apart = phone && ctx.keys, song = through(new Audio()), film = through(document.createElement('video')); film.playsInline = true; song.preload = film.preload = 'auto';
  const web = document.createElement('div'); web.className = 'tube'; // the place for a video of YouTube. It is never moved while one is in it, because that would open it again
  let now = null, alone = false, sure = false, heard = null, url = null, sliding = null, list = []; // now: { id, el }, or { id, photo, src }. A video can be mute here. alone: only the person here hears it. sure: somebody said that guests may hear it. list: the outputs of this laptop
  const tuning = {}, file = id => state.show?.files[id], warns = text => `<li class="warns">${icon('warn')}<span>${esc(text)}</span></li>`;
  // near: what the projector window of this laptop says. here: it has one, so guests may hear this laptop. On a laptop that follows another one that window plays along.
  const near = () => phone ? ctx.beside : ctx.s, here = () => !phone || !!ctx.beside; let beside = false;
  const quiet = () => !here() ? !ctx.own : alone && !now?.web, isFilm = () => !!now?.el && now.el !== song;

  // ---- where it comes out ----
  // apart: another laptop that follows. Without a projector window guests don't hear it, so what is listened to comes out of that laptop when there are no headphones.
  const look = async () => { list = await outputs(); return list; };
  const named = l => realOnes(l).length > 0, granted = () => navigator.permissions?.query({ name: 'microphone' }).then(p => p.state, () => 'prompt');
  // The browser tells which headphones there are once it was allowed the microphone. It is turned off again at once.
  async function names() {
    if (named(await look())) return true;
    try { for (const t of (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks()) t.stop(); } catch (error) {
      await ask(error.name === 'NotAllowedError' ? 'The browser blocked it' : 'The headphones can’t be found', [['no', 'OK', 'go']], [`<li>${error.name === 'NotAllowedError' ? 'Press the sign beside the address at the top, allow the microphone, and try again' : 'Windows finds no microphone, and without one the browser doesn’t show the headphones'}</li>`]); return false;
    }
    localStorage.setItem('wedding-show-sound-at', Date.now()); return named(await look()); // the projector window looks again too
  }
  // The headphones are there, and the guests hear something else. The projector window changes over first, if it has to.
  async function connect() {
    const was = kept(); if (!was.ears || !canChoose) return alone = false; await look(); if (!named(list) && !await names()) return alone = false; const mine = find(list, was.ears); if (!mine || !hallOf(list, was).id) return alone = false;
    const clash = () => { const s = near(); if (!s) return false; const at = s.out || (s.out === null ? null : usual(list)?.name); return !at || at === mine.name; }; // by name, because the browser may call the same output something else in another window
    for (let i = 0; i < 25 && clash(); i++) await wait(100); if (clash()) return alone = false;
    if (alone = await route(mine.id)) sure = false; return alone;
  }
  async function choose() {
    if (!canChoose) return false; for (;;) {
      if (!await names()) return false; const real = realOnes(list), def = usual(list), title = 'Which ones are your headphones?';
      if (real.length < 2) { if (await ask('No headphones found', [['again', 'Look again', 'go'], ['no', 'Cancel']], [`<li>${here() ? 'Guests hear the only sound output of this laptop' : 'This laptop has only one sound output'}. Connect headphones with USB or Bluetooth.</li>`]) === 'again') continue; return false; }
      const pick = (title, some, more = []) => ask(title, [...some.map(d => [d.id, d.name, 'wide']), ['no', 'Cancel', 'wide']], more).then(id => some.find(d => d.id === id) || null), ears = await pick(title, real, def ? [`<li>Windows uses “${esc(def.name)}” now</li>`] : []); if (!ears) return false;
      // A laptop that follows may get the projector later. Then it knows already which ones are for the guests.
      const others = besides(list, ears), last = others.length === 1 ? others[0] : others.length ? await pick(here() ? 'Which ones do guests hear?' : 'Which ones do guests hear when this laptop has the projector?', [...others].sort((a, b) => (b === def) - (a === def))) : null; if (!last && (others.length || here())) { if (others.length) return false; if (await ask('Guests need speakers', [['again', 'Look again', 'go'], ['no', 'Cancel']], [`<li>Only “${esc(ears.name)}” is connected. Connect the speakers too</li>`]) === 'again') continue; return false; }
      keep({ ears: { id: ears.id, name: ears.name }, ...(last ? { last: { id: last.id, name: last.name }, beside: others.filter(d => d !== last).map(d => d.name) } : {}) }); stop(); const ok = here() ? await connect() : (await own(), true); redraw(); return ok;
    }
  }
  const own = async () => { await look(); await route(named(list) && find(list, kept().ears)?.id || ''); };
  async function forget() {
    await look(); if (!here()) { stop(); ctx.editor?.stopListening(); keep({}); await route(''); return redraw(); } const { ears } = kept(), mine = find(list, ears); // then guests hear what Windows uses, and that may be these headphones
    if (near() && mine && usual(list)?.id === mine.id && await ask('Guests will hear nothing', [['yes', 'Don’t use them'], ['no', 'Cancel', 'go']], [`<li>Windows uses “${esc(mine.name)}” now. Choose the speakers in Windows first</li>`]) !== 'yes') return;
    stop(); ctx.editor?.stopListening(); keep({}); alone = false; route(''); redraw();
  }
  // Above the player: the guests' sound doesn't go where somebody wanted it. What the projector window says is what counts.
  function lines() {
    const own = phone && ctx.beside?.hall?.why ? ctx.beside.hall : null, h = own || ctx.s?.hall; if (!h) return []; const key = (job, text) => phone && !own ? '' : `<button class="little" data-do="${job}">${text}</button>`, q = name => `<b>${esc(name)}</b>`, off = key('noEars', 'Don’t use headphones');
    return { moved: [[`Guests hear ${q(h.name)}. Windows uses ${q(h.want)} now`, key('useHall', `Use ${esc(h.want)}`) + key('keepHall', `Keep ${esc(h.name)}`)]], gone: [[`${q(h.last)} isn’t connected. Guests hear ${q(h.name)}`, key('useHall', `Keep ${esc(h.name)}`)]],
      none: [['Guests hear nothing. Connect the speakers', off]], web: [[`YouTube plays in ${q(h.want)}, not in ${q(h.name)}. Choose ${q(h.name)} in Windows`, '']], names: [['Guests may hear nothing. The browser doesn’t show the speakers', key('showOuts', 'Allow the microphone') + off]] }[h.why] || [];
  }
  // The answer to that. use: guests get the speakers that Windows uses, or the ones they hear now. Otherwise they keep theirs.
  async function hall(use) { await look(); const h = near()?.hall, was = kept(); if (!h || !was.ears) return; const one = use && realOnes(list).find(d => d.name === h.want); if (use && !one) return; keep({ ears: was.ears, last: one ? { id: one.id, name: one.name } : was.last, beside: besides(list, find(list, was.ears)).map(d => d.name).filter(x => x !== (one || was.last)?.name) }); redraw(); }
  // The question before anything is heard. While the projector is on, the speakers of the laptop are the guests' speakers.
  async function may(film, tube) {
    if (!here()) { if (apart && canChoose) await own(); return true; } if (tube) { // its sound goes where Windows wants it, and never into the headphones that were chosen here
      if (!near()?.ready || sure) return true; const said = await ask('Guests will hear this too', [['silent', 'Without sound', 'go'], ['yes', 'Play it'], ['no', 'Cancel']], kept().ears ? [warns('YouTube can’t play in the headphones')] : []); if (said === 'yes') sure = true; return said === 'silent' ? said : said === 'yes';
    }
    const { ears } = kept(), was = alone; if (ears && await connect()) return true; if (was) { stop(); ctx.editor?.stopListening(); } await route(''); if (!near()?.ready || sure) return true;
    const gone = ears && named(list) && !find(list, ears), lines = [...(gone ? [warns(`“${ears.name}” isn’t connected`)] : []), ...(canChoose && !ears && await granted() !== 'granted' ? ['<li>For headphones, press Allow when the browser asks for the microphone</li>'] : [])];
    const said = await ask('Guests will hear this too', [...(canChoose ? [['choose', 'Choose headphones', 'go'], ['yes', 'Play it']] : [['yes', 'Play it', 'go']]), ...(film ? [['silent', 'Without sound']] : []), ['no', 'Cancel']], lines);
    if (said === 'silent') return said; if (said === 'choose') return choose(); sure = said === 'yes'; return sure;
  }
  if ((!phone || apart) && canChoose) {
    look(); navigator.mediaDevices.addEventListener('devicechange', async () => { await look(); if ((here() ? alone : now?.el && kept().ears) && !find(list, kept().ears)) { stop(); if (here()) { ctx.editor.stopListening(); alone = false; route(''); } } redraw(); }); // pulled out: it never goes on in the guests' speakers
    addEventListener('storage', e => isKept(e) && look().then(redraw));
  }

  // ---- what is being listened to ----
  const lost = () => { stop(); ask('Nothing can be heard there now', [['no', 'OK', 'go']], [alone ? '<li>Connect the headphones again, then press once more</li>' : '<li>Press once more</li>']); };
  function stop() { if (!now) return; const { el } = now; clearInterval(now.timer); now = null; sliding = null; if (el?.web) el.close(); else if (el) { el.pause(); el.removeAttribute('src'); el.load(); } if (url) URL.revokeObjectURL(url); url = null; draw(); }
  async function hear(id) {
    if (now?.id === id) return stop(); const f = file(id); if (!f) return; if (f.type === 'photo') return see(id); const tube = isTube(id), said = await may(f.type === 'video', tube); if (!said) return; stop(); ctx.editor.stopListening(); const mine = now = { id, web: tube, el: tube ? new Tube(web, true) : f.type === 'video' ? film : song, busy: true }, { el } = mine; if (tube) web.style.backgroundImage = `url("${tubeThumb(f, true)}")`; el.muted = said === 'silent'; redraw(); if (tube) $('#ear').scrollIntoView({ block: 'nearest' });
    const at = await state.source(id); if (now !== mine) { if (at?.startsWith('blob:')) URL.revokeObjectURL(at); return; } if (!at) return stop();
    url = at.startsWith('blob:') ? at : null; el.src = at; el.volume = loud(); const right = await inKey(tuning, el, f.key || 0); if (now !== mine) return; if (!right) return lost(); await play(); if (now !== mine) return;
    mine.timer = setInterval(() => { el.volume = loud(); draw(); }, 200);
  }
  // A photo makes no sound, so nothing is asked and nothing stops it.
  async function see(id) { stop(); const mine = now = { id, photo: true }; redraw(); const at = await state.source(id); if (now !== mine) { if (at?.startsWith('blob:')) URL.revokeObjectURL(at); return; } url = at?.startsWith('blob:') ? at : null; mine.src = at; draw(); }
  const photos = () => [...document.querySelectorAll('#cards [data-hear]')].map(b => b.dataset.hear), go = by => { const all = photos(), i = all.indexOf(now?.id); if (now?.photo && all.length > 1) see(all[(Math.max(0, i) + by + all.length) % all.length]); };
  async function mute() { const mine = now; if (!mine?.el) return; if (mine.el.muted && !quiet()) { const said = await may(true, mine.web); if (!said || said === 'silent' || now !== mine) return; } mine.el.muted = !mine.el.muted; draw(); }
  function full() { const box = $('#ear'); if (document.fullscreenElement) return document.exitFullscreen(); if (box.classList.contains('whole')) return box.classList.remove('whole'); return box.requestFullscreen({ navigationUI: 'hide' }).catch(() => box.classList.add('whole')); }
  const loud = () => !here() ? 1 : alone ? LOUD : near()?.muted ?? near()?.master ?? LOUD;
  async function play() { const mine = now; if (!mine) return; if (!await ready(mine.el) || now !== mine) return mine === now ? lost() : undefined; if (mine.el.ended) mine.el.currentTime = 0; await mine.el.play().catch(error => { if (now !== mine || mine.web && error.name === 'NotAllowedError') return; /* an iPhone wants a touch on the picture itself first */ stop(); if (error.says) ask(error.says, [['no', 'OK', 'go']]); }); mine.busy = false; draw(); }
  async function press() {
    const mine = now; if (!mine?.el) return; if (!mine.el.paused) { mine.el.pause(); return draw(); }
    if (!quiet() && !mine.el.muted) { const said = await may(mine.el !== song, mine.web); if (!said) return; if (now !== mine) return now ? undefined : hear(mine.id); if (said === 'silent') mine.el.muted = true; } play(); // the headphones may have been chosen just now, or the show has begun meanwhile
  }
  const seek = (at, done) => { if (!now?.el) return; sliding = done ? null : at; if (done) now.el.currentTime = at; draw(); };

  // ---- on the screen ----
  function draw() {
    if (phone && here() !== beside) { beside = here(); if (beside) connect().then(ok => { if (ok) return; ctx.editor?.stopListening(); if (now?.el) if (isFilm()) now.el.muted = true; else stop(); }); else alone = false; } // the projector window of this laptop has just come, so from now on guests may hear it
    const box = $('#ear'), f = now && file(now.id), playing = ctx.s?.state === 'playing' ? ctx.s.currentId : ctx.s?.bed ? 'background' : null;
    if (playing && playing !== heard) { sure = false; if (!quiet() && now?.el) if (isFilm()) now.el.muted = true; else stop(); } heard = playing; if (!near()?.ready) sure = false; // the show starts, so listening over the guests' speakers stops. A video is still seen, without its sound
    if (now && (!f || phone && ctx.own && !now.photo)) return stop(); if (!box) return; const large = !!now && now.el !== song; box.classList.toggle('fullview', large); if (!large) { box.classList.remove('whole'); if (document.fullscreenElement === box) document.exitFullscreen(); } box.hidden = !now; if (!now) { put($('#earPic'), ''); return; }
    for (const [id, sign, on] of [['earClose', 'close', true], ['earFull', 'full', large && !phone], ['earMute', now.el?.muted ? 'muted' : 'volume', isFilm()], ['earPrev', 'left', now.photo && photos().length > 1], ['earNext', 'left', now.photo && photos().length > 1]]) { put($(`#${id}`), icon(sign)); $(`#${id}`).hidden = !on; } $('#earMute').setAttribute('aria-pressed', !!now.el?.muted); $('#earPlay').hidden = $('#ear > .r').hidden = !now.el;
    if (now.photo) { const all = photos(), n = all.indexOf(now.id) + 1; box.classList.remove('film'); words($('#earName'), fileWords(f).title); put($('#earSign'), ''); put($('#earSays'), n && all.length > 1 ? `${n} of ${all.length}` : ''); return put($('#earPic'), `${thumbOf(f) ? `<img src="${esc(thumbOf(f))}" alt="">` : ''}${now.src ? `<img src="${esc(now.src)}" alt="">` : ''}`); }
    const { el } = now, w = fileWords(f), length = f.duration || el.duration || 0, at = sliding ?? Math.min(el.currentTime, length), pic = $('#earPic'); box.classList.toggle('film', el !== song);
    if (now.web) { if (web.parentElement !== pic) { pic.kept = null; pic.replaceChildren(web); } } else if (el === film) { if (film.parentElement !== pic) { pic.kept = null; pic.replaceChildren(film); film.poster = thumbOf(f) || ''; } } else put(pic, icon('music')); words($('#earName'), w.title);
    const aloud = here() && !quiet() && near()?.ready && !el.muted; put($('#earSign'), large ? '' : icon(aloud ? 'volume' : 'ears')); put($('#earSays'), [aloud ? '<span class="tag">Guests hear this</span>' : '', esc(w.more), f.key ? `Key ${keyText(f.key)}` : ''].filter(Boolean).join(' · '));
    put($('#earPlay'), icon(el.paused && !now.busy ? 'play' : 'pause')); $('#earPlay').setAttribute('aria-label', el.paused && !now.busy ? 'Play' : 'Pause'); setSlide($('#earSeek'), Math.round(at), Math.max(1, Math.round(length))); $('#earSeek').setAttribute('aria-valuetext', clock(at)); put($('#earTime'), `${clock(at)} <span>/ ${clock(length)}</span>`);
  }
  // In Settings: the headphones, and what guests hear.
  function settings() {
    if (phone && !apart || ctx.link.barred || !canChoose) return ''; const { ears, last } = kept(), known = named(list), there = find(list, ears), hall = ears && known && hallOf(list, { ears, last }), key = (job, text, sign = '') => `<button class="key" data-gear="${job}">${sign ? icon(sign) : ''}<span>${text}</span></button>`;
    return `<section><h3>Headphones for listening</h3><p>${ears ? esc(ears.name) : 'None chosen'}</p>${ears && known && !there ? `<p class="tag">${icon('warn')} Not connected</p>` : ''}${!here() ? '' : hall?.id ? `<p>Guests hear “${esc(near()?.out || hall.name)}”</p>` : ears && known && there ? `<p class="tag">${icon('warn')} Guests hear them too. Connect the speakers</p>` : ''}<div class="pair">${key('ears', ears ? 'Change' : 'Choose headphones', 'ears')}${ears ? key('noEars', 'Don’t use them') : ''}</div></section>`;
  }
  return { may, lines, hall, names, hear, stop, press, mute, full, go, seek, draw, choose, forget, settings, ready, get on() { return now?.id ?? null; }, get large() { return !!now && now.el !== song; }, get alone() { return quiet(); }, get loud() { return loud(); } };
}

// Checking a song or a video while the show goes on: in headphones on the laptop, or on the phone itself. Guests hear nothing of it.
// It never plays before it is sure where the sound comes out. Without headphones it asks first, because then it comes out of the guests' speakers.
import { clock, keyText } from './logic.js';
import { sound } from './loop-player.js';
import { Tuner, isLed } from './key.js';
import { canChoose, find, hallOf, isKept, keep, kept, outputs, ready, realOnes, route, through, usual } from './out.js';
import { thumbOf } from './store.js';
import { $, ask, esc, fileWords, icon, put, setSlide, words } from './ui.js';

const wait = ms => new Promise(ok => setTimeout(ok, ms)), LOUD = 0.8;
export const strip = '<section id="ear" aria-label="Listen before it plays" hidden><div class="tile" id="earPic"></div><p class="words"><b><span id="earSign"></span><span id="earName"></span></b><small id="earSays"></small></p><button class="square bare" id="earPlay"></button><button class="square bare" id="earClose" aria-label="Stop listening"></button><div class="r"><input type="range" id="earSeek" min="0" max="100" step="1" value="0" aria-label="Where it is"><span class="n" id="earTime"></span></div></section>';

export function startEars(ctx, redraw) {
  const { state, phone } = ctx, song = through(new Audio()), film = through(document.createElement('video')); film.playsInline = true; song.preload = film.preload = 'auto';
  let now = null, alone = false, sure = false, heard = null, tuner = null, url = null, sliding = null, list = []; // now: { id, el }. alone: only the person here hears it. sure: somebody said that guests may hear it. list: the outputs of this laptop
  const file = id => state.show?.files[id], warns = text => `<li class="warns">${icon('warn')}<span>${esc(text)}</span></li>`;
  const quiet = () => phone ? !ctx.own : alone;

  // ---- where it comes out ----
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
    const was = kept(); if (!was.ears || !canChoose) return alone = false; await look(); if (!named(list) && !await names()) return alone = false; const mine = find(list, was.ears); if (!mine || !hallOf(list, was)) return alone = false;
    const clash = () => { const { s } = ctx; if (!s) return false; const at = s.out || usual(list)?.name; return !at || at === mine.name; }; // by name, because the browser may call the same output something else in another window
    for (let i = 0; i < 25 && clash(); i++) await wait(100); if (clash()) return alone = false;
    return alone = await route(mine.id);
  }
  async function choose() {
    if (!canChoose) return false; for (;;) {
      if (!await names()) return false; const real = realOnes(list), def = usual(list), title = 'Which ones are your headphones?';
      if (real.length < 2) { if (await ask('No headphones found', [['again', 'Look again', 'go'], ['no', 'Cancel']], ['<li>Guests hear the only sound output of this laptop. Connect headphones with USB or Bluetooth.</li>']) === 'again') continue; return false; }
      const pick = (title, some, more = []) => ask(title, [...some.map(d => [d.id, d.name, 'wide']), ['no', 'Cancel', 'wide']], more).then(id => some.find(d => d.id === id) || null), ears = await pick(title, real, def ? [`<li>Windows uses “${esc(def.name)}” now</li>`] : []); if (!ears) return false;
      const others = real.filter(d => d !== ears), last = def && def !== ears ? def : others.length === 1 ? others[0] : await pick('Which ones do guests hear?', others); if (!last) return false;
      keep({ ears: { id: ears.id, name: ears.name }, last: { id: last.id, name: last.name } }); stop(); const ok = await connect(); redraw(); return ok;
    }
  }
  function forget() { stop(); ctx.editor?.stopListening(); keep({}); alone = false; route(''); redraw(); }
  // The question before anything is heard. While the projector is on, the speakers of the laptop are the guests' speakers.
  async function may() {
    if (phone) return true; const { ears } = kept(); if (ears && await connect()) return true; await route(''); if (!ctx.s?.ready || sure) return true;
    const gone = ears && named(list) && !find(list, ears), lines = [...(gone ? [warns(`“${ears.name}” isn’t connected`)] : []), ...(canChoose && !ears && await granted() !== 'granted' ? ['<li>For headphones, press Allow when the browser asks for the microphone</li>'] : [])];
    const said = await ask('Guests will hear this too', canChoose ? [['choose', 'Choose headphones', 'go'], ['yes', 'Play it'], ['no', 'Cancel']] : [['yes', 'Play it', 'go'], ['no', 'Cancel']], lines);
    if (said === 'choose') return choose(); sure = said === 'yes'; return sure;
  }
  if (!phone && canChoose) {
    look(); navigator.mediaDevices.addEventListener('devicechange', async () => { await look(); if (alone && !find(list, kept().ears)) { stop(); ctx.editor.stopListening(); alone = false; route(''); } redraw(); }); // pulled out: it never goes on in the guests' speakers
    addEventListener('storage', e => isKept(e) && look().then(redraw));
  }

  // ---- what is being listened to ----
  async function tune(el, id) { const steps = file(id)?.key || 0; if (!steps && !isLed(el)) return; try { tuner ||= new Tuner(); await tuner.ready(); await ready(sound()); tuner.lead(el); tuner.set(steps); } catch (error) { console.warn(error); } }
  function stop() { if (!now) return; const { el } = now; clearInterval(now.timer); now = null; sliding = null; el.pause(); el.removeAttribute('src'); el.load(); if (url) URL.revokeObjectURL(url); url = null; draw(); }
  async function hear(id) {
    if (now?.id === id) return stop(); const f = file(id); if (!f || !await may()) return; stop(); ctx.editor.stopListening(); const mine = now = { id, el: f.type === 'video' ? film : song, busy: true }, { el } = mine; redraw();
    const at = await state.source(id); if (now !== mine) { if (at?.startsWith('blob:')) URL.revokeObjectURL(at); return; } if (!at) return stop();
    url = at.startsWith('blob:') ? at : null; el.src = at; el.volume = loud(); await tune(el, id); if (now !== mine) return; await play();
    mine.timer = setInterval(() => { el.volume = loud(); draw(); }, 200);
  }
  const loud = () => phone ? 1 : alone ? LOUD : ctx.s?.muted ?? ctx.s?.master ?? LOUD;
  async function play() { const mine = now; if (!mine) return; if (!await ready(mine.el) || now !== mine) return mine === now ? stop() : undefined; if (mine.el.ended) mine.el.currentTime = 0; await mine.el.play().catch(() => now === mine && stop()); mine.busy = false; draw(); }
  function press() { if (now) if (now.el.paused) play(); else { now.el.pause(); draw(); } }
  const seek = (at, done) => { if (!now) return; sliding = done ? null : at; if (done) now.el.currentTime = at; draw(); };

  // ---- on the screen ----
  function draw() {
    const box = $('#ear'), f = now && file(now.id), playing = ctx.s?.state === 'playing' ? ctx.s.currentId : null;
    if (playing && playing !== heard) { sure = false; if (!quiet()) stop(); } heard = playing; if (!ctx.s?.ready) sure = false; // the show starts, so listening over the guests' speakers stops
    if (now && (!f || phone && ctx.own)) return stop(); if (!box) return; box.hidden = !now; if (!now) { put($('#earPic'), ''); return; }
    const { el } = now, w = fileWords(f), length = f.duration || el.duration || 0, at = sliding ?? Math.min(el.currentTime, length), pic = $('#earPic'); box.classList.toggle('film', el === film);
    if (el === film) { if (film.parentElement !== pic) { pic.kept = null; pic.replaceChildren(film); film.poster = thumbOf(f) || ''; } } else put(pic, icon('music')); words($('#earName'), w.title);
    const aloud = !phone && !quiet() && ctx.s?.ready; put($('#earSign'), icon(aloud ? 'volume' : 'ears')); put($('#earSays'), [aloud ? '<span class="tag">Guests hear this</span>' : '', esc(w.more), f.key ? `Key ${keyText(f.key)}` : ''].filter(Boolean).join(' · '));
    put($('#earPlay'), icon(el.paused && !now.busy ? 'play' : 'pause')); $('#earPlay').setAttribute('aria-label', el.paused && !now.busy ? 'Play' : 'Pause'); put($('#earClose'), icon('close')); setSlide($('#earSeek'), Math.round(at), Math.max(1, Math.round(length))); $('#earSeek').setAttribute('aria-valuetext', clock(at)); put($('#earTime'), `${clock(at)} <span>/ ${clock(length)}</span>`);
  }
  // In Settings: the headphones, and what guests hear.
  function settings() {
    if (phone || !canChoose) return ''; const { ears, last } = kept(), known = named(list), there = find(list, ears), hall = ears && known && realOnes(list).find(d => d.id === hallOf(list, { ears, last })), key = (job, text, sign = '') => `<button class="key" data-gear="${job}">${sign ? icon(sign) : ''}<span>${text}</span></button>`;
    return `<section><h3>Headphones for listening</h3><p>${ears ? esc(ears.name) : 'None chosen'}</p>${ears && known && !there ? `<p class="tag">${icon('warn')} Not connected</p>` : ''}${hall ? `<p>Guests hear “${esc(hall.name)}”</p>` : ears && known && there ? `<p class="tag">${icon('warn')} Guests hear them too. Connect the speakers</p>` : ''}<div class="pair">${key('ears', ears ? 'Change' : 'Choose headphones', 'ears')}${ears ? key('noEars', 'Don’t use them') : ''}</div></section>`;
  }
  return { may, hear, stop, press, seek, draw, choose, forget, settings, ready, get on() { return now?.id ?? null; }, get alone() { return quiet(); }, get loud() { return loud(); } };
}

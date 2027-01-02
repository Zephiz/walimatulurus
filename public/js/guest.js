// The big screen window. Guests see only pictures here. Everything the team reads goes to the control window.
import { Along } from './along.js';
import { every } from './beat.js';
import { Player } from './player.js';
import { KEYS } from './keys.js';
import { wakeSound } from './loop-player.js';
import { mediaKeys, ordersOf } from './orders.js';
import { cleanShow, isTube, tracksOf } from './logic.js';
import { me } from './me.js';
import { hallOf, kept, outputs, route, routed, usual } from './out.js';
import { timesThen } from './late.js';
import { startRelay } from './relay.js';
import { addressOf, contentOf, heavy, lacking, loadCopy, loadShow, missingFiles, tubeThumb } from './store.js';

const stage = document.getElementById('stage'), setup = document.getElementById('setup');
const line = new BroadcastChannel('wedding-show');
const player = new Player({ stage, source: addressOf, bytes: contentOf, light: heavy }); // a big video that isn't on this laptop yet streams as its lighter copy, like on every other device. Once it is here it plays in full
player.blank = new URLSearchParams(location.search).has('along');
let ready = false, wake = null, preview = 0, unplugged = false, closing = false;
const pause = ms => new Promise(ok => setTimeout(ok, ms)), filled = () => !!document.fullscreenElement || matchMedia('(display-mode:fullscreen)').matches;

const send = message => line.postMessage({ to: 'control', ...message });

let turn = 0, got = 0;
async function reload() {
  const mine = ++turn, show = held ? structuredClone(held) : await loadShow(), away = await missingFiles(show);
  if (mine < got) return; got = mine; // on a busy laptop an older copy can come in after a newer one
  await player.setShow(show, lacking(show, away), away);
}

// The sound of YouTube always goes where Windows wants it. aside: that is another output than the one of the guests.
function aside(s) {
  if (!windows || !hall.name) return false;
  if (isTube(s.trackId)) return true;
  if (s.bed && isTube(s.bg?.song)) return true; // a YouTube song in the background on now
  const next = player.part(s.nextId);
  return !!next && tracksOf(next).some(isTube);
}
// How many pictures of a video this laptop couldn't show in time, of each hundred in the last seconds. Then nothing else may play a video on it.
let shown = []; function drops() {
  const v = player.on && !player.on.tube && player.on.video, q = v && !v.paused && v.getVideoPlaybackQuality?.(), now = performance.now(); if (!q) { shown = []; return 0; }
  if (shown.length && q.totalVideoFrames < shown.at(-1).all) shown = []; if (!shown.length || now - shown.at(-1).now > 450) shown = [...shown, { now, all: q.totalVideoFrames, lost: q.droppedVideoFrames }].slice(-8);
  const all = q.totalVideoFrames - shown[0].all; return all < 30 ? 0 : Math.round((q.droppedVideoFrames - shown[0].lost) / all * 100);
}
function tell() {
  const s = player.status(), now = Date.now(); if (one && now - toldAt > SLEPT) one.n = -1; toldAt = now;
  send({ type: 'status', status: { ...s, one, along: along && { id: along.leader, name: along.name }, alone: now < alone?.till ? alone.name : '', stamp: now, drops: drops(), ready, fullscreen: filled(), stuck, awake: !!wake, unplugged, twoScreens: !!screen.isExtended, out, hall: hall.why ? { why: hall.why, name: hall.name, want: hall.want, last: kept().last?.name || '' } : aside(s) ? { why: 'web', name: hall.name, want: windows, last: '' } : null, size: [innerWidth, innerHeight] } }); along?.tell();
}

// ---- alone, or one show together with another laptop ----
// one: the show that this laptop leads. of: its mark. id: this laptop. n: how often something was pressed in it. took: how often another laptop went on with it, and split: n at that moment. before: the show that it played along with until then, when it is a show of its own now. along: this window plays along with another laptop, and that one leads.
// held: the newest show from the internet, until it is saved on this laptop. alone: the laptop that led before this one, and doesn't answer any more.
const SLEPT = 4000; // milliseconds. A laptop that was asleep for so long never takes the lead back: its show stood still meanwhile
let along = null, one = null, held = null, alone = null, endRelay = null, toldAt = Date.now();
function lead(was = null, gone = '', before = null) {
  along?.end(); along = null; one = { of: was?.of || crypto.randomUUID().slice(0, 12), id: me.id, n: was?.n || 0, took: was ? was.took + 1 : 0, split: was?.split ?? was?.n ?? 0, ...(before && !was ? { before } : {}) }; alone = gone ? { name: gone, till: Date.now() + 120000 } : null;
  history.replaceState(null, '', location.pathname); endRelay = startRelay(true, held); tell();
  if (player.silently && deaf === null) heard().then(ok => { if (ok && deaf === null) aloud(); }); // nobody has filled this window yet, and now it is the one that guests hear
}
function follow(leader, of = null) { // of: the show it leads, in case it is never heard here
  endRelay?.(); endRelay = one = alone = null; history.replaceState(null, '', `?${new URLSearchParams({ along: leader, ...(of ? { of } : {}) })}`); player.silently = deaf !== false;
  along = new Along(player, leader, { look: () => ({ full: filled() && !unplugged, out: unplugged && !screen.isExtended, stuck }), putBack, show: show => { held = cleanShow(show); reload(); }, leads: (was, gone, before) => { player.blank = false; if (!along.was) { recall(); was = of && { of, n: 0, took: 0 }; } lead(was, gone, before); } }); tell(); // it never heard the other laptop, so the place from before counts, and not that of this empty window
}
// Where the show was when this window, or the laptop that this one followed, was there last.
function recall() { let own = null; try { own = JSON.parse(localStorage.getItem(player.where)); } catch { /* the first time */ } player.recall(); player.times = timesThen(player.show?.id, { when: own?.when, times: player.times }); }

const orders = {
  ...ordersOf(player), hello: tell, reload: () => { if (!along) held = null; return reload(); }, // what came from the internet is saved by now
  preview: () => { preview = performance.now(); },
  close: () => { closing = true; window.close(); }, // somebody chose it on the laptop, so nothing asks again here
  putBack: () => { putBack(); }, typing: () => { typing = true; },
  yield: ({ laptop }) => { if (!along && laptop) follow(laptop); }, lead: () => { along?.takes('', 1); }, // somebody chose this laptop on purpose, so it counts as a press
};
// What somebody presses on this laptop. While it plays along, that goes to the laptop that leads.
const SOFT = new Set(['master', 'bedVolume', 'speech', 'bedSpeech']), HERE = new Set(['hello', 'reload', 'preview', 'close', 'putBack', 'typing', 'yield', 'lead', 'played']), does = Object.fromEntries(Object.keys(orders).map(k => [k, ({ to, order, ...data } = {}) => { if (HERE.has(k)) return orders[k](data); if (along) return along.press(k, data); if (one) one.n += SOFT.has(k) ? 0.0001 : 1; return orders[k](data); }]));

// Somebody pressed Projector on a remote device: this window fills the projector again, or goes back onto it. Nobody clicked on this laptop then, so it goes as far as the browser allows it.
// deaf: nobody clicked on this window yet, so it has no sound. null: that isn't known yet. stuck: what is missing then. soon: nothing, it fills again by itself in a moment. display: Windows has no second display. drag: the browser doesn't tell where it is. typing: somebody writes on the laptop page. press: one click or key on this laptop. sound: one click on this window.
let stuck = '', stuckFor = 0, putting = false, hush = 0, typing = false, left = -9999, deaf = null; const lacks = (why, long = false) => { stuck = why || (deaf ? 'sound' : ''); clearTimeout(stuckFor); if (why && !long) stuckFor = setTimeout(() => lacks(''), 120000); tell(); };
// The display of the projector isn't the one of the laptop itself. Where Windows can't tell which one that is, it isn't the main one.
const beamer = ({ screens, currentScreen }) => { const far = screens.filter(s => screens.some(x => x.isInternal) ? !s.isInternal : !s.isPrimary); return far.includes(currentScreen) ? currentScreen : far[0] || null; };
const allowed = () => navigator.permissions.query({ name: 'fullscreen', allowWithoutGesture: true }).then(p => p.state === 'granted', () => false); // this laptop was set up for it, see setup.js
// A window that fills a screen takes the keys of the laptop to itself. What somebody is writing on the laptop page would become orders for the show, so it waits for that.
async function quiet(rounds = 8) { for (let i = 0; i < rounds; i++) { typing = false; send({ type: 'job', job: 'typing' }); await pause(200); if (!typing) return true; await pause(600); } return false; }
async function fillOn(place) { hush = performance.now() + 3000; await document.documentElement.requestFullscreen({ navigationUI: 'hide', screen: place }).catch(() => {}); return filled(); }
async function putBack() {
  if (putting) return; putting = true; lacks('');
  try {
    if (!filled()) {
      if (screen.isExtended === false) return lacks('display'); const all = await window.getScreenDetails?.().catch(() => null), place = all && beamer(all); if (!place) return lacks('drag'); if (!await quiet()) return lacks('typing');
      moveTo(place.availLeft, place.availTop); resizeTo(place.availWidth, place.availHeight); // first onto it, so that it stays there when it leaves the full screen again
      if (!await allowed() || !await fillOn(place) && (await pause(5300), !await fillOn(place))) return lacks('press'); // after a window has left the full screen, the browser refuses it for 5 seconds
    }
    if (!ready) await begin();
  } finally { putting = false; tell(); }
}
// It left the full screen, and nobody wanted that: the browser does it each time the laptop page asks for a file or a folder. It goes back with the next click there, or by itself where this laptop was set up for it.
async function fillAgain() {
  const self = await allowed(); if (filled()) return; lacks(self ? 'soon' : 'press', true); if (!self) return;
  for (let i = 0; i < 60 && stuck === 'soon' && !filled(); i++) { await pause(5300); if (putting || filled() || !screen.isExtended || !await quiet(1)) continue; const all = await window.getScreenDetails?.().catch(() => null), place = all && beamer(all); if (place) await fillOn(place); }
  if (stuck === 'soon') lacks('press', true);
}
// A window that nobody has clicked, and that the browser opened without a click, may be silent. It begins all the same, and says what it needs.
async function begin() { deaf = !await heard(); if (along || player.silently) player.silently = deaf; await enter(); }
setInterval(async () => { if (deaf && await heard()) aloud(); }, 10000); // it was allowed meanwhile, or the laptop was only too busy to answer
async function heard() { try { const a = new AudioContext(); await Promise.race([a.resume(), pause(800)]); const ok = a.state === 'running'; a.close(); return ok; } catch { return false; } }

async function enter() {
  wakeSound(); ready = true; setup.hidden = true; stage.classList.add('hide-pointer');
  if (!document.fullscreenElement && screen.isExtended !== false) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  await stayAwake(); player.blocked = false; player.problem = null; lacks('');
}
// Somebody clicked this window, so from now on the browser allows its sound.
function aloud() { wakeSound(); player.silently = deaf = false; if (stuck === 'sound') lacks(''); }
async function stayAwake() {
  if (wake || document.visibilityState !== 'visible') return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
}

// What guests really see now, drawn small for the control window.
const W = 640, H = 360, canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d');
const fit = (el, w, h) => {
  if (!w || !h) return;
  const s = Math.min(W / w, H / h);
  ctx.drawImage(el, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s);
};
// The picture of YouTube can't be read by any other page. So the control window shows the one that belongs to the video, and says where it is from.
const covers = new Map();
function tubePicture(id) {
  let img = covers.get(id); if (!img) { covers.set(id, img = new Image()); img.src = tubeThumb({ id }, true); if (covers.size > 20) covers.delete(covers.keys().next().value); } if (img.complete && img.naturalWidth) fit(img, img.naturalWidth, img.naturalHeight);
  ctx.save(); ctx.globalAlpha *= 0.8; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.roundRect(W - 116, 12, 104, 32, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '600 20px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('YouTube', W - 64, 29); ctx.restore();
}
const seen = el => parseFloat(getComputedStyle(el).opacity) || 0;
let drawing = false;
async function drawPreview() {
  if (drawing || performance.now() - preview > 3000) return; // nobody is looking
  drawing = true;
  try {
    const [display] = player.displays, shown = () => display.complete && display.naturalWidth && fit(display, display.naturalWidth, display.naturalHeight), order = beds => [...beds].sort((a, b) => a.box.style.zIndex - b.box.style.zIndex);
    const behind = ({ box, video, images }, over = 1) => {
      const a = seen(box) * over; if (!a) return; ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H); if (video.readyState >= 2) fit(video, video.videoWidth, video.videoHeight);
      for (const img of images) { const b = img.complete && img.naturalWidth ? seen(img) : 0; if (b) { ctx.globalAlpha = a * b; fit(img, img.naturalWidth, img.naturalHeight); } }
    };
    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); shown();
    for (const b of [...order(player.under.beds), ...order(player.beds)]) behind(b);
    for (const img of [...player.stills].sort((a, b) => a.style.zIndex - b.style.zIndex)) { const a = img.getAttribute('src') ? seen(img) : 0; if (a) { ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H); if (img.complete) fit(img, img.naturalWidth, img.naturalHeight); } }
    const slots = player.slots.map(s => ({ s, a: seen(s.box), z: Number(s.box.style.zIndex) || 0 })).filter(x => x.a > 0).sort((a, b) => a.z - b.z);
    for (const { s, a } of slots) {
      ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H);
      if (s.tube) tubePicture(s.part.video); else if (!s.frozen.hidden) fit(s.frozen, s.frozen.width, s.frozen.height); else if (s.video.readyState >= 2) fit(s.video, s.video.videoWidth, s.video.videoHeight);
      for (const img of s.images) { const b = img.complete && img.naturalWidth ? seen(img) : 0; if (b) { ctx.globalAlpha = a * b; fit(img, img.naturalWidth, img.naturalHeight); } }
    }
    const front = seen(player.curtain); ctx.globalAlpha = front; if (front) { ctx.fillRect(0, 0, W, H); shown(); for (const b of [...order(player.front.beds), ...order(player.films.beds)]) behind(b, front); }
    ctx.globalAlpha = 1;
    send({ type: 'picture', picture: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 }) });
  } catch { /* the preview is only a help */ } finally { drawing = false; }
}

let early = []; // early: what a phone played by itself, told before this window remembered where the show was. It counts after that
let theirs = null; // when the control window or a phone chose the next item
line.onmessage = ({ data }) => {
  if (data?.to !== 'guest' || !orders[data.order]) return; if (early && data.order === 'played') return void early.push(data);
  if (data.lend) player.lend(data.lend); const was = player.chosenAt; Promise.resolve(does[data.order](data)).then(() => { if (player.chosenAt !== was) theirs = player.chosenAt; tell(); }, error => console.error(error));
};
// The control window lends its click, so this window can fill the big screen without being touched.
addEventListener('message', event => {
  if (event.origin === location.origin && event.data === 'fill-the-screen') document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => ready || begin(), () => {});
});
// When the cable to the big screen comes out, Windows moves this window on top of the controls.
// So it leaves full screen and gets small. The music keeps playing.
let two = !!screen.isExtended;
screen.addEventListener?.('change', () => {
  const now = !!screen.isExtended;
  if (two && !now) { unplugged = true; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}).then(() => resizeTo(480, 320)); else resizeTo(480, 320); }
  if (!two && now && unplugged && ready) setTimeout(async () => { if (unplugged && await allowed()) putBack(); }, 1500); // the cable is back, and so is this window, where the laptop was set up for it
  two = now; tell();
});
player.addEventListener('status', tell);
setup.addEventListener('click', () => { aloud(); enter(); }); setup.disabled = false; // a click before this point would be lost
stage.addEventListener('dblclick', () => document.documentElement.requestFullscreen().catch(() => {}));
stage.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', stayAwake);
// Esc means "cancel" here. Without this the browser would leave the full screen in front of everyone. Holding it down still does. On a laptop with one screen the controls are under this window, so there Esc brings them back.
// left: when somebody last did something here that ends the full screen: a key, or the mouse at the top of the screen.
addEventListener('keydown', e => { if (['Escape', 'F11'].includes(e.key)) left = performance.now(); aloud(); }, true); addEventListener('pointermove', () => { left = performance.now(); }, { passive: true }); addEventListener('pointerdown', aloud, true);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && ready && !closing && !putting && screen.isExtended && performance.now() - left > 3000) fillAgain(); if (document.fullscreenElement) { unplugged = false; if (ready) lacks(''); if (screen.isExtended) navigator.keyboard?.lock?.(['Escape']).catch(() => {}); } tell(); });
// Keys and clickers also work when this window has the focus.
addEventListener('keydown', e => {
  if (!ready || e.ctrlKey || e.altKey || e.metaKey || ['F11', 'F12'].includes(e.key)) return;
  e.preventDefault(); if (e.repeat) return; // also F5, which many clickers send with their start button: it would open this page again in front of the guests
  if (performance.now() < hush && e.key.length === 1) return; // this window has just come to the front by itself, and somebody was typing on the laptop page
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!along && order === 'next' && player.chosen && player.chosenAt === theirs && performance.now() - theirs < 2000) return; // somebody else has just pressed Next, so this press was meant for the same thing
  if (order) Promise.resolve(does[order]()).then(tell);
});
// The guests' sound stays in the guests' speakers, also when headphones are plugged in and Windows changes over to them.
// With headphones chosen the media keys do nothing here: many headphones press Pause by themselves when they are taken off.
// Speakers that are only gone for a moment are never forgotten: the sound goes back to them by itself. The laptop page asks when Windows wants something else.
let out = '', hall = {}, windows = '', asked = 0; // out: the name of the output that the guests’ sound is led to. Nothing: the one of Windows. null: nobody knows
async function speakers(round = 0) {
  const mine = ++asked, was = kept(), list = was.ears ? await outputs() : []; if (mine !== asked) return; mediaKeys(was.ears ? {} : does);
  let to = hallOf(list, was); if (to.why === 'names' && out && routed() && await new Audio().setSinkId(routed()).then(() => true, () => false)) to = { ...hall, id: routed(), name: out }; // the names went away, but the sound still goes the right way
  if (mine !== asked) return; const ok = await route(to.id); if (mine !== asked) return; hall = to; out = ok ? to.name : null; const own = usual(list); windows = to.id && own && own.id !== to.id ? own.name : ''; tell();
  if (!ok && round < 8) setTimeout(() => mine === asked && speakers(round + 1), 1000);
}
navigator.mediaDevices?.addEventListener('devicechange', () => speakers()); addEventListener('storage', e => e.key?.startsWith('wedding-show-sound') && speakers());
for (const t of ['online', 'offline']) addEventListener(t, () => reload().then(tell));
addEventListener('beforeunload', e => { if (player.state === 'playing' && !closing) e.preventDefault(); player.remember(); });

navigator.locks.request('wedding-big-screen', { ifAvailable: true }, async lock => {
  if (!lock) {
    line.close(); player.stopBeat();
    setup.disabled = true; setup.querySelector('strong').textContent = 'The projector window is already open. Close this one.';
    return;
  }
  const about = new URLSearchParams(location.search), leader = about.get('along'), of = about.get('of')?.slice(0, 40); if (leader) held = await loadCopy().catch(() => null); await speakers(); await reload(); const was = early; early = null;
  if (leader) follow(leader, of); else { recall(); for (const x of was) orders.played(x); lead(of ? { of, n: 0, took: 0 } : null); }
  every(200, drawPreview);
  await new Promise(() => {}); // keeps the lock while this window is open
});

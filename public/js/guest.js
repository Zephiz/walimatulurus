// The big screen window. Guests see only pictures here. Everything the team reads goes to the control window.
import { Player } from './player.js';
import { BACKUP, partLength, partProblem } from './logic.js';
import { KEYS } from './keys.js';
import { Room } from './room.js';
import { getFile, loadShow, missingFiles } from './store.js';

const stage = document.getElementById('stage'), setup = document.getElementById('setup');
const line = new BroadcastChannel('wedding-show');
const player = new Player({ stage, getFile });
let ready = false, wake = null, preview = 0, unplugged = false;

const send = message => line.postMessage({ to: 'control', ...message });

async function reload() {
  const show = await loadShow();
  await player.setShow(show, await missingFiles(show));
}

function tell() {
  tellPhones();
  send({ type: 'status', status: { ...player.status(), ready, phones, phonesAllowed, online: !!room?.open, last, fullscreen: !!document.fullscreenElement, awake: !!wake, unplugged, twoScreens: !!screen.isExtended, size: [innerWidth, innerHeight] } });
}

// ---- phones ----
const offlineVersion = location.port === '8722'; // the localhost version has no internet part
let room = null, phones = 0, phonesAllowed = localStorage.getItem('phones') !== 'off', last = null, sentPhones = 0, sentKey = '';
const SAID = { pause: 'Paused', resume: 'Continued', play: 'Part started', choose: 'Next part chosen', cancel: 'Choice cancelled', keepPlaying: 'Kept playing', fadeOut: 'Faded out', goBack: 'Went back', black: 'Black screen changed', quiet: 'Quieter changed', backup: 'Backup music started', keep: 'Keep repeating changed', master: 'Volume changed' };
function tellPhones(force = false) {
  if (!phones || !room?.open) return;
  const s = player.status();
  const key = JSON.stringify([s.state, s.currentId, s.nextId, s.black, s.quiet, s.keep, s.auto, s.master, s.problem, s.undo?.id, s.doneIds, !!s.fading, phonesAllowed, player.show?.changed]);
  if (!force && key === sentKey && performance.now() - sentPhones < 2000) return;
  sentKey = key; sentPhones = performance.now();
  const files = player.show?.files || {};
  room.send({ status: { ...s, missing: undefined }, ready, allowed: phonesAllowed, backup: !!player.show?.backup.songs.length,
    parts: (player.show?.parts || []).map(p => ({ id: p.id, name: p.name, kind: p.kind, note: p.note, length: partLength(p, files), problem: partProblem(p, files, player.missing) })) });
}
function joinRoom() {
  if (offlineVersion || room) return;
  room = new Room('laptop');
  room.addEventListener('change', tell);
  room.addEventListener('message', ({ detail }) => {
    if (detail.type === 'phones') { phones = detail.count; if (detail.hello) tellPhones(true); tell(); }
    if (detail.type !== 'order' || !ready || !Object.hasOwn(orders, detail.order)) return;
    if (!phonesAllowed) return tellPhones(true);
    last = { text: `${SAID[detail.order] || 'Changed'} from a phone`, at: Date.now() };
    Promise.resolve(orders[detail.order](detail)).then(tell, error => console.error(error));
  });
}

const orders = {
  phones: ({ on }) => { phonesAllowed = !!on; localStorage.setItem('phones', on ? 'on' : 'off'); tellPhones(true); },
  hello: tell,
  reload,
  choose: ({ id }) => player.choose(id),
  play: ({ id, at }) => { player.setBlack(false); return player.play(id, at); },
  space: () => player.space(),
  next: () => player.next(),
  enter: () => player.enter(),
  cancel: () => player.unchoose(),
  keepPlaying: () => player.keepPlaying(),
  pause: () => player.pause(),
  resume: () => player.resume(),
  fadeOut: ({ seconds }) => player.fadeOut(seconds),
  goBack: () => { player.setBlack(false); player.goBack(); },
  black: ({ on }) => player.setBlack(on ?? !player.black),
  keep: ({ on }) => player.setKeep(on ?? !player.keep),
  quiet: ({ on }) => player.setQuiet(on ?? !player.quiet),
  backup: () => { player.setBlack(false); return player.play(BACKUP); },
  auto: ({ on }) => player.setAuto(on),
  master: ({ value }) => player.setMaster(value),
  jump: ({ seconds }) => player.jump(seconds),
  moveTo: ({ at }) => player.moveTo(at),
  startOver: () => player.startOver(),
  preview: () => { preview = performance.now(); },
  testSound: () => { const a = new Audio('/test-sound.mp3'); a.volume = player.master; return a.play(); },
  close: () => window.close(),
};

async function enter() {
  ready = true; setup.hidden = true; stage.classList.add('hide-pointer');
  if (!document.fullscreenElement && screen.isExtended !== false) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  await stayAwake(); player.blocked = false; player.problem = null; tell();
}
async function stayAwake() {
  if (wake || document.visibilityState !== 'visible') return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
}

// What guests really see now, drawn small for the control window.
const canvas = new OffscreenCanvas(480, 270), ctx = canvas.getContext('2d');
const restPicture = new Image();
const fit = (el, w, h) => {
  if (!w || !h) return;
  const s = Math.min(480 / w, 270 / h);
  ctx.drawImage(el, (480 - w * s) / 2, (270 - h * s) / 2, w * s, h * s);
};
const seen = el => parseFloat(getComputedStyle(el).opacity) || 0;
let drawing = false;
async function drawPreview() {
  if (drawing || performance.now() - preview > 3000) return; // nobody is looking
  drawing = true;
  try {
    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 480, 270);
    if (player.restUrl) { if (restPicture.src !== player.restUrl) restPicture.src = player.restUrl; if (restPicture.complete) fit(restPicture, restPicture.naturalWidth, restPicture.naturalHeight); }
    const slots = player.slots.map(s => ({ s, a: seen(s.box), z: Number(s.box.style.zIndex) || 0 })).filter(x => x.a > 0).sort((a, b) => a.z - b.z);
    for (const { s, a } of slots) {
      ctx.globalAlpha = a; ctx.fillRect(0, 0, 480, 270);
      if (s.video.readyState >= 2) fit(s.video, s.video.videoWidth, s.video.videoHeight);
      for (const img of s.images) { const b = img.complete && img.naturalWidth ? seen(img) : 0; if (b) { ctx.globalAlpha = a * b; fit(img, img.naturalWidth, img.naturalHeight); } }
    }
    ctx.globalAlpha = seen(player.curtain); if (ctx.globalAlpha) ctx.fillRect(0, 0, 480, 270);
    ctx.globalAlpha = 1;
    send({ type: 'picture', picture: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 }) });
  } catch { /* the preview is only a help */ } finally { drawing = false; }
}

line.onmessage = ({ data }) => {
  if (data?.to !== 'guest' || !orders[data.order]) return;
  Promise.resolve(orders[data.order](data)).then(tell, error => console.error(error));
};
// The control window lends its click, so this window can fill the big screen without being touched.
addEventListener('message', event => {
  if (event.origin === location.origin && event.data === 'fill-the-screen') document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => ready || enter(), () => {});
});
// When the cable to the big screen comes out, Windows moves this window on top of the controls.
// So it leaves full screen and gets small. The music keeps playing.
let two = !!screen.isExtended;
screen.addEventListener?.('change', () => {
  const now = !!screen.isExtended;
  if (two && !now) { unplugged = true; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}).then(() => resizeTo(480, 320)); else resizeTo(480, 320); }
  two = now; tell();
});
player.addEventListener('status', tell);
setup.addEventListener('click', enter);
stage.addEventListener('dblclick', () => document.documentElement.requestFullscreen().catch(() => {}));
stage.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', stayAwake);
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) unplugged = false; tell(); });
// Keys and clickers also work when this window has the focus.
addEventListener('keydown', e => {
  if (!ready || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (order) { e.preventDefault(); Promise.resolve(orders[order]({})).then(tell); }
});
// Media keys on the keyboard go through the same controls instead of stopping the music on their own.
if (navigator.mediaSession) for (const [key, order] of [['play', 'space'], ['pause', 'space'], ['nexttrack', 'next'], ['stop', 'fadeOut'], ['previoustrack', null], ['seekbackward', null], ['seekforward', null], ['seekto', null]])
  try { navigator.mediaSession.setActionHandler(key, () => order && orders[order]({})); } catch { /* not supported */ }
addEventListener('beforeunload', e => { if (player.state === 'playing') e.preventDefault(); player.remember(); });

navigator.locks.request('wedding-big-screen', { ifAvailable: true }, async lock => {
  if (!lock) {
    line.close(); clearInterval(player.timer);
    setup.disabled = true; setup.querySelector('strong').textContent = 'The big screen is already open';
    setup.querySelector('span').textContent = 'You can close this window.';
    return;
  }
  await reload(); player.recall(); joinRoom(); tell();
  setInterval(drawPreview, 200);
  await new Promise(() => {}); // keeps the lock while this window is open
});

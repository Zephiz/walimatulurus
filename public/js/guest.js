// The big screen window. Guests see only pictures here. Everything the team reads goes to the control window.
import { every } from './beat.js';
import { Player } from './player.js';
import { KEYS } from './keys.js';
import { wakeSound } from './loop-player.js';
import { startRelay } from './relay.js';
import { getFile, lacking, loadShow, lowQuality, missingFiles, onlinePart, setLowQuality, streamUrl } from './store.js';

const stage = document.getElementById('stage'), setup = document.getElementById('setup');
const line = new BroadcastChannel('wedding-show');
// The copy on this laptop first. Only a file that isn't here is streamed.
const source = async (f, low) => { const blob = await getFile(f); return blob ? URL.createObjectURL(blob) : f.online && onlinePart ? streamUrl(f, low) : null; };
const bytes = async f => { const blob = await getFile(f); if (blob) return blob.arrayBuffer(); const r = await fetch(streamUrl(f, false)); if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); };
const player = new Player({ stage, source, bytes }); player.low = lowQuality();
let ready = false, wake = null, preview = 0, unplugged = false;

const send = message => line.postMessage({ to: 'control', ...message });

async function reload() {
  const show = await loadShow();
  const away = await missingFiles(show);
  await player.setShow(show, lacking(show, away), away);
}

function tell() {
  send({ type: 'status', status: { ...player.status(), ready, fullscreen: !!document.fullscreenElement, awake: !!wake, unplugged, twoScreens: !!screen.isExtended, size: [innerWidth, innerHeight] } });
}

const orders = {
  hello: tell,
  reload,
  choose: ({ id }) => player.choose(id),
  play: ({ id, at }) => player.play(id, at),
  space: () => player.space(),
  next: () => player.next(),
  enter: () => player.enter(),
  cancel: () => player.unchoose(),
  keepPlaying: () => player.keepPlaying(),
  pause: () => player.pause(),
  resume: () => player.resume(),
  fadeOut: ({ seconds }) => player.fadeOut(seconds),
  goBack: () => player.goBack(),
  black: ({ on }) => player.setBlack(on ?? !player.black),
  keep: ({ on }) => player.setKeep(on ?? !player.keep),
  quiet: ({ on }) => player.setQuiet(on ?? !player.quiet),
  backup: () => player.toBackground(),
  auto: ({ on }) => player.setAuto(on),
  background: ({ on }) => player.setBackground(on),
  key: ({ id, value }) => player.setKey(id, value),
  photoAway: () => player.dropStill(),
  master: ({ value }) => player.setMaster(value),
  jump: ({ seconds }) => player.jump(seconds),
  moveTo: ({ at }) => player.moveTo(at),
  startOver: () => player.startOver(),
  quality: ({ low }) => { setLowQuality(low); player.setLow(low); },
  preview: () => { preview = performance.now(); },
  testSound: () => { const a = new Audio('/test-sound.mp3'); a.volume = player.master; return a.play(); },
  close: () => window.close(),
};

async function enter() {
  wakeSound(); ready = true; setup.hidden = true; stage.classList.add('hide-pointer');
  if (!document.fullscreenElement && screen.isExtended !== false) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  await stayAwake(); player.blocked = false; player.problem = null; tell();
}
async function stayAwake() {
  if (wake || document.visibilityState !== 'visible') return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; }
}

// What guests really see now, drawn small for the control window.
const W = 640, H = 360, canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d');
const restPicture = new Image();
const fit = (el, w, h) => {
  if (!w || !h) return;
  const s = Math.min(W / w, H / h);
  ctx.drawImage(el, (W - w * s) / 2, (H - h * s) / 2, w * s, h * s);
};
const seen = el => parseFloat(getComputedStyle(el).opacity) || 0;
let drawing = false;
async function drawPreview() {
  if (drawing || performance.now() - preview > 3000) return; // nobody is looking
  drawing = true;
  try {
    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (player.restUrl) { if (restPicture.src !== player.restUrl) restPicture.src = player.restUrl; if (restPicture.complete) fit(restPicture, restPicture.naturalWidth, restPicture.naturalHeight); }
    for (const img of [...player.stills].sort((a, b) => a.style.zIndex - b.style.zIndex)) { const a = img.getAttribute('src') ? seen(img) : 0; if (a) { ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H); if (img.complete) fit(img, img.naturalWidth, img.naturalHeight); } }
    const slots = player.slots.map(s => ({ s, a: seen(s.box), z: Number(s.box.style.zIndex) || 0 })).filter(x => x.a > 0).sort((a, b) => a.z - b.z);
    for (const { s, a } of slots) {
      ctx.globalAlpha = a; ctx.fillRect(0, 0, W, H);
      if (s.video.readyState >= 2) fit(s.video, s.video.videoWidth, s.video.videoHeight);
      for (const img of s.images) { const b = img.complete && img.naturalWidth ? seen(img) : 0; if (b) { ctx.globalAlpha = a * b; fit(img, img.naturalWidth, img.naturalHeight); } }
    }
    ctx.globalAlpha = seen(player.curtain); if (ctx.globalAlpha) ctx.fillRect(0, 0, W, H);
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
setup.addEventListener('click', enter); setup.disabled = false; // a click before this point would be lost
stage.addEventListener('dblclick', () => document.documentElement.requestFullscreen().catch(() => {}));
stage.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', stayAwake);
// Esc means "cancel" here. Without this the browser would leave the full screen in front of everyone. Holding it down still does.
document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) { unplugged = false; navigator.keyboard?.lock?.(['Escape']).catch(() => {}); } tell(); });
// Keys and clickers also work when this window has the focus.
addEventListener('keydown', e => {
  if (!ready || e.ctrlKey || e.altKey || e.metaKey || ['F11', 'F12'].includes(e.key)) return;
  e.preventDefault(); if (e.repeat) return; // also F5, which many clickers send with their start button: it would open this page again in front of the guests
  const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (order) Promise.resolve(orders[order]({})).then(tell);
});
// Media keys on the keyboard go through the same controls instead of stopping the music on their own.
if (navigator.mediaSession) for (const [key, order] of [['play', 'space'], ['pause', 'space'], ['nexttrack', 'next'], ['stop', 'fadeOut'], ['previoustrack', null], ['seekbackward', null], ['seekforward', null], ['seekto', null]])
  try { navigator.mediaSession.setActionHandler(key, () => order && orders[order]({})); } catch { /* not supported */ }
for (const t of ['online', 'offline']) addEventListener(t, () => reload().then(tell));
addEventListener('beforeunload', e => { if (player.state === 'playing') e.preventDefault(); player.remember(); });

navigator.locks.request('wedding-big-screen', { ifAvailable: true }, async lock => {
  if (!lock) {
    line.close(); player.stopBeat();
    setup.disabled = true; setup.querySelector('strong').textContent = 'The big screen is already open';
    setup.querySelector('span').textContent = 'You can close this window.';
    return;
  }
  await reload(); player.recall(); startRelay(true); tell();
  every(200, drawPreview);
  await new Promise(() => {}); // keeps the lock while this window is open
});

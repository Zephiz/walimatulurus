// Shared by the tests with slow internet: one line with a speed that every file shares, three long films with a smaller copy, and the projector.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeMedia, media, start } from './help.mjs';

const dir = new URL('./media/Long/', import.meta.url).pathname;
export const film = 'aaaaaaaaaaaaaaaa', other = 'bbbbbbbbbbbbbbbb', third = 'cccccccccccccccc'; // each test takes its own film, because a browser keeps what it has loaded
function makeLong() {
  makeMedia(); if (existsSync(join(dir, 'small.mp4'))) return; mkdirSync(dir, { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir }), film = (name, size, rate) => ff('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=25:d=70`, '-f', 'lavfi', '-i', 'sine=f=330:d=70', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '50', '-b:v', rate, '-minrate', rate, '-maxrate', rate, '-bufsize', rate, '-x264opts', 'nal-hrd=cbr', '-c:a', 'aac', '-movflags', '+faststart', name);
  film('film.mp4', '1280x720', '2400k'); film('small.mp4', '640x360', '400k');
}
// One line of internet with a speed, in bytes a second. Everything shares it.
// most: how many pieces of downloads came at the same time.
// far: so many milliseconds until an answer begins. each: the most that one answer gets, in bytes a second. breaks: an answer stops after so many bytes (a function, asked for each answer).
// cut: every answer stops there. down: nothing comes through. hang: this kind of file gets no answer any more, but no error either.
export const net = { rate: Infinity, far: 0, each: Infinity, breaks: null, now: 0, most: 0, cut: 0, down: false, hang: null, gone: new Set(), files: {}, asked: [] }; let free = 0;
const first = (req, res) => {
  const [, kind, file] = req.url.match(/^\/(media|small)\/(\w+)\./) || []; if (!file) return false; const data = net.files[`${kind}/${file}`];
  if (!data || net.gone.has(file)) { res.writeHead(404); res.end(); return true; } if (net.down) { req.socket.destroy(); return true; }
  const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity); net.asked.push({ kind, file, from, to });
  res.writeHead(206, { 'Content-Type': /[a-g]/.test(file) ? 'video/mp4' : 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Range': `bytes ${from}-${to}/${data.length}`, 'Content-Length': to - from + 1 }); let at = from; const begun = Date.now(), last = net.breaks ? from + net.breaks() : Infinity; if (b) { net.most = Math.max(net.most, ++net.now); res.on('close', () => { net.now--; }); } // a download says where its piece ends, a player doesn’t
  const send = () => { if (res.destroyed) return; if (net.down || at >= last || net.cut && at >= net.cut) return void res.destroy(); if (net.hang === kind) return void setTimeout(send, 200); const piece = data.subarray(at, Math.min(to + 1, at + 16000)); at += piece.length; const next = () => at > to ? res.end() : wait(); if (res.write(piece)) next(); else res.once('drain', next); };
  const wait = () => { const early = net.each === Infinity ? 0 : (at - from) / net.each * 1000 - (Date.now() - begun - net.far); if (early > 1) return void setTimeout(send, early); if (net.rate === Infinity) return setImmediate(send); const now = Date.now(); free = Math.max(free, now) + 16000 / net.rate * 1000; setTimeout(send, free - now); }; net.far ? setTimeout(send, net.far) : send(); return true;
};
// more: four more films.
export async function go(port, more = false) {
  makeLong(); const app = await start(port, { first }), { page } = app, id = film; net.files[`media/${id}`] = readFileSync(join(dir, 'film.mp4')); net.files[`small/${id}`] = readFileSync(join(dir, 'small.mp4')); for (const x of [other, third, ...(more ? ['d', 'e', 'f', 'g'].map(c => c.repeat(16)) : [])]) for (const k of ['media', 'small']) net.files[`${k}/${x}`] = net.files[`${k}/${id}`];
  for (const n of [1, 2, 3, 4]) net.files[`media/${String(n).repeat(16)}`] = readFileSync(join(media, `Music/Song ${n}.mp3`));
  await page.evaluate(async sizes => {
    window.S = await import('/js/store.js'); const L = await import('/js/logic.js'), show = L.emptyShow(); const file = (id, type, name, ext, duration, more) => { show.files[id] = { id, type, name, ext, duration, size: sizes[`media/${id}`], online: true, resized: false, small: 0, ...more }; };
    for (const [x, n] of [['a', 'Film'], ['b', 'Other'], ['c', 'Third'], ['d', 'Fourth'], ['e', 'Fifth'], ['f', 'Sixth'], ['g', 'Seventh']]) if (sizes[`media/${x.repeat(16)}`]) file(x.repeat(16), 'video', `${n}.mp4`, 'mp4', 70, { small: sizes[`small/${x.repeat(16)}`], width: 1280, height: 720 }); for (const [n, d] of [[1, 12], [2, 8], [3, 5], [4, 30]]) file(String(n).repeat(16), 'song', `Song ${n}.mp3`, 'mp3', d);
    show.parts = [Object.assign(L.newPart('video', 'Film'), { video: 'cccccccccccccccc', fadeIn: 0 }), Object.assign(L.newPart('music', 'Song'), { songs: ['1111111111111111'] })]; show.background = false; await S.saveShow(show); new BroadcastChannel('wedding-show').postMessage({ to: 'control', type: 'changed' });
    window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; };
  }, Object.fromEntries(Object.entries(net.files).map(([k, v]) => [k, v.length])));
  const [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
  const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms);
  const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  // Every 20 ms: what guests see and hear.
  await big.evaluate(() => { window.seen = []; setInterval(() => { const on = [...document.querySelectorAll('.slot.on')].sort((a, b) => b.style.zIndex - a.style.zIndex)[0], v = on?.querySelector('video'); if (v) seen.push({ at: v.currentTime, wide: v.videoWidth, data: v.readyState, show: Number(getComputedStyle(on).opacity), loud: [...document.querySelectorAll('video')].filter(x => !x.paused && x.readyState > 2).reduce((a, x) => a + x.volume, 0), t: performance.now() }); }, 20); });
  // Downloads files with a page of its own, and tells what is left and what was said.
  const run = (ids, name = 'dl') => page.evaluate(async ([ids, name]) => { const { State } = await import('/js/state.js'); const s = window[name] = new State({ say() {}, tell() {}, on: false, status: null }); await s.load(); s.toFolder = async () => {}; await s.download(ids); return { left: s.toDownload.map(f => f.name), said: s.failures.map(f => `${f.name}: ${f.why}`), begun: Object.fromEntries(s.begun), continues: s.continues }; }, [ids, name]);
  return { app, page, big, say, status, wait, until, run };
}

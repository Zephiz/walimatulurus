// Weak internet: a video starts in full quality, goes to the smaller copy by itself, and back again. Downloads go on from where they stopped.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeMedia, media, start } from './help.mjs';

const dir = new URL('./media/Long/', import.meta.url).pathname; let app, page, big, id, film; const other = 'bbbbbbbbbbbbbbbb', third = 'cccccccccccccccc';
function makeLong() {
  makeMedia(); if (existsSync(join(dir, 'small.mp4'))) return; mkdirSync(dir, { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir }), film = (name, size, rate) => ff('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=25:d=70`, '-f', 'lavfi', '-i', 'sine=f=330:d=70', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '50', '-b:v', rate, '-minrate', rate, '-maxrate', rate, '-bufsize', rate, '-x264opts', 'nal-hrd=cbr', '-c:a', 'aac', '-movflags', '+faststart', name);
  film('film.mp4', '1280x720', '2400k'); film('small.mp4', '640x360', '400k');
}
// One line of internet with a speed, in bytes a second. Everything shares it.
const net = { rate: Infinity, cut: 0, down: false, gone: new Set(), files: {}, asked: [] }; let free = 0;
const first = (req, res) => {
  const [, kind, file] = req.url.match(/^\/(media|small)\/(\w+)\./) || []; if (!file) return false; const data = net.files[`${kind}/${file}`];
  if (!data || net.gone.has(file)) { res.writeHead(404); res.end(); return true; } if (net.down) { req.socket.destroy(); return true; }
  const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity); net.asked.push({ kind, file, from, to });
  res.writeHead(206, { 'Content-Type': /[abc]/.test(file) ? 'video/mp4' : 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Range': `bytes ${from}-${to}/${data.length}`, 'Content-Length': to - from + 1 }); let at = from;
  const send = () => { if (res.destroyed) return; if (net.down || net.cut && at >= net.cut) return void res.destroy(); const piece = data.subarray(at, Math.min(to + 1, at + 16000)); at += piece.length; const next = () => at > to ? res.end() : wait(); if (res.write(piece)) next(); else res.once('drain', next); };
  const wait = () => { if (net.rate === Infinity) return setImmediate(send); const now = Date.now(); free = Math.max(free, now) + 16000 / net.rate * 1000; setTimeout(send, free - now); }; send(); return true;
};
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms);
const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };

before(async () => {
  makeLong(); app = await start(8767, { first }); page = app.page; id = 'aaaaaaaaaaaaaaaa'; net.files[`media/${id}`] = readFileSync(join(dir, 'film.mp4')); net.files[`small/${id}`] = readFileSync(join(dir, 'small.mp4')); for (const x of [other, third]) for (const k of ['media', 'small']) net.files[`${k}/${x}`] = net.files[`${k}/${id}`];
  for (const n of [1, 2, 3, 4]) net.files[`media/${String(n).repeat(16)}`] = readFileSync(join(media, `Music/Song ${n}.mp3`));
  await page.evaluate(async sizes => {
    window.S = await import('/js/store.js'); const L = await import('/js/logic.js'), show = L.emptyShow(); const file = (id, type, name, ext, duration, more) => { show.files[id] = { id, type, name, ext, duration, size: sizes[`media/${id}`], online: true, resized: false, small: 0, ...more }; };
    for (const [x, n] of [['a', 'Film'], ['b', 'Other'], ['c', 'Third']]) file(x.repeat(16), 'video', `${n}.mp4`, 'mp4', 70, { small: sizes[`small/${x.repeat(16)}`], width: 1280, height: 720 }); for (const [n, d] of [[1, 12], [2, 8], [3, 5], [4, 30]]) file(String(n).repeat(16), 'song', `Song ${n}.mp3`, 'mp3', d);
    show.parts = [Object.assign(L.newPart('video', 'Film'), { video: 'cccccccccccccccc', fadeIn: 0 }), Object.assign(L.newPart('music', 'Song'), { songs: ['1111111111111111'] })]; show.background = false; await S.saveShow(show); window.filmPart = show.parts[0].id; new BroadcastChannel('wedding-show').postMessage({ to: 'control', type: 'changed' });
    window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; };
  }, Object.fromEntries(Object.entries(net.files).map(([k, v]) => [k, v.length])));
  film = await page.evaluate(() => filmPart); net.rate = 150000; await page.click('[data-go=show]'); // half of what the film needs
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  // Every 20 ms: what guests see and hear.
  await big.evaluate(() => { window.seen = []; setInterval(() => { const on = [...document.querySelectorAll('.slot.on')].sort((a, b) => b.style.zIndex - a.style.zIndex)[0], v = on?.querySelector('video'); if (v) seen.push({ at: v.currentTime, wide: v.videoWidth, data: v.readyState, show: Number(getComputedStyle(on).opacity), loud: [...document.querySelectorAll('video')].filter(x => !x.paused && x.readyState > 2).reduce((a, x) => a + x.volume, 0), t: performance.now() }); }, 20); });
});
after(() => app?.stop());

test('a film that can’t start in full starts in the smaller copy', async () => {
  net.rate = 25000; await say('play', { id: `file:${other}`, at: 30 }); await until(s => s.weak, 'weak'); net.rate = 150000; const s = await until(s => s.state === 'playing' && s.position > 30.3, 'it plays', 20000);
  assert.equal(s.low, true); assert.equal(s.currentId, `file:${other}`); net.rate = Infinity; await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.weak, 'strong again', 25000); net.rate = 150000;
});
test('it starts in full, changes to the smaller copy by itself when it stops, and says so', async () => {
  net.rate = 150000; await say('play', { id: `file:${id}` });
  let s = await until(s => s.weak, 'weak', 15000); const at = s.position; s = await until(s => s.low && s.state === 'playing' && s.position > at + 0.5, 'the smaller copy plays', 15000);
  assert.ok(Math.abs(s.position - at) < 6, `the same place: ${at}, ${s.position}`); assert.equal(await page.isVisible('#weak'), true); assert.equal(s.problem, null);
  const wide = await big.evaluate(() => seen.map(x => x.wide)); assert.ok(wide.at(-1) === 640, 'the smaller one');
});
test('it stays low while the internet is only a little better', async () => {
  net.rate = 330000; await wait(9000); const s = await status(); assert.equal(s.low, true); assert.equal(s.weak, true); assert.equal(s.state, 'playing');
});
test('strong for a while: back to full in the middle, without a gap', async () => {
  net.rate = 6e6; await big.evaluate(() => { seen.length = 0; }); const from = Date.now(); await wait(6000); assert.equal((await status()).weak, true, 'not at once');
  await until(s => !s.weak && !s.low, 'full again', 25000); assert.ok(Date.now() - from > 9000); await wait(1200);
  const all = await big.evaluate(() => seen), i = all.findIndex(x => x.wide === 1280); assert.ok(i > 0, 'the full film is seen'); const around = all.slice(Math.max(0, i - 15), i + 15);
  assert.ok(around.every(x => x.show === 1 && x.data >= 2), `always a picture: ${JSON.stringify(around.slice(10, 20))}`); assert.ok(around.every(x => x.loud > 0.5 && x.loud < 1.3), `the sound goes on: ${around.map(x => x.loud.toFixed(2))}`);
  const jump = (all[i + 5].at - all[i - 5].at) - (all[i + 5].t - all[i - 5].t) / 1000; assert.ok(Math.abs(jump) < 0.25, `the same second: ${jump}`); assert.equal(await page.isVisible('#weak'), false);
});
test('Pause, moving and Fade out work right after a change', async () => {
  await say('pause'); await until(s => s.state === 'paused', 'paused'); await wait(500); assert.equal(await big.evaluate(() => [...document.querySelectorAll('video')].filter(v => !v.paused).length), 0); await wait(300);
  await say('resume'); await until(s => s.state === 'playing', 'on again'); await say('moveTo', { at: 5 }); await until(s => s.position > 5.2 && s.position < 9, 'moved'); await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading, 'gone');
});
// ---- downloads ----
const run = (ids, name = 'dl') => page.evaluate(async ([ids, name]) => { const { State } = await import('/js/state.js'); const s = window[name] = new State({ say() {}, tell() {}, on: false, status: null }); await s.load(); s.toFolder = async () => {}; await s.download(ids); return { left: s.toDownload.map(f => f.name), said: s.failures.map(f => `${f.name}: ${f.why}`), begun: Object.fromEntries(s.begun), continues: s.continues }; }, [ids, name]);
test('one file that fails doesn’t stop the others, and the next press gets only that one', async () => {
  net.gone.add('2222222222222222'); let r = await run(['1111111111111111', '2222222222222222', '3333333333333333']);
  assert.deepEqual(r.left, ['Film.mp4', 'Other.mp4', 'Third.mp4', 'Song 2.mp3', 'Song 4.mp3'].filter(n => r.left.includes(n))); assert.equal(r.left.length, 5); assert.match(r.said[0], /Song 2.*online/); net.gone.clear(); net.asked.length = 0;
  r = await run(['1111111111111111', '2222222222222222']); assert.deepEqual(r.said, []); assert.deepEqual([...new Set(net.asked.map(a => a.file).filter(f => /\d/.test(f)))], ['2222222222222222']);
});
test('a big file goes on from the place where it stopped, and the whole file is right', async () => {
  net.rate = Infinity; const size = net.files[`media/${id}`].length; net.cut = 9.3e6; net.asked.length = 0; 
  const going = run([id], 'dl'); await page.waitForFunction(() => window.dl?.busy?.text.includes('Waiting'), null, { timeout: 25000 }); await page.evaluate(() => dl.stop()); let r = await going;
  assert.ok(r.left.includes('Film.mp4')); assert.ok(r.begun[id] > 8.5e6, `kept ${r.begun[id]}`); assert.equal(r.continues, true); assert.equal(await page.evaluate(id => S.getFile({ id, ext: 'mp4', size: 1 }), id), null, 'a half file never plays');
  net.cut = 0; net.asked.length = 0; r = await run([id]); assert.deepEqual(r.said, []); assert.ok(!net.asked.some(a => a.file === id && a.from < 7.5e6), 'the first part isn’t asked for again');
  const same = await page.evaluate(async id => { const f = await S.getFile({ id, ext: 'mp4', size: 0 }), h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer()); return [f.size, [...new Uint8Array(h)].join()]; }, id), { createHash } = await import('node:crypto');
  assert.deepEqual(same, [size, [...createHash('sha256').update(net.files[`media/${id}`]).digest()].join()]);
});
test('the film that was downloaded plays in full from the laptop, also on weak internet', async () => {
  await say('reload'); await wait(700); net.rate = 5000; await say('play', { id: `file:${id}` }); const s = await until(s => s.state === 'playing' && s.position > 0.5, 'it plays', 4000); assert.equal(s.low, false); assert.ok(await big.evaluate(() => [...document.querySelectorAll('.slot.on video')].some(v => v.src.startsWith('blob:') && v.videoWidth === 1280)));
  net.rate = Infinity;
});
test('Download on a single file, in Prepare', async () => {
  await page.reload(); await page.waitForSelector('body[data-app]'); await page.click('[data-go=prepare]'); await page.click('#pTabs [data-list=music]'); assert.equal(await page.locator('#pLib [data-get]').count(), 1); assert.match(await page.textContent('#pLib [data-get]'), /Download/);
  await page.click('#pLib [data-get]'); await page.waitForFunction(() => !document.querySelector('#pLib [data-get]')); await page.waitForTimeout(400); assert.equal(await page.locator('#quality, [data-quality]').count(), 0);
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416)/.test(e)), []);
});

// What goes wrong on the day: bad internet, late or double presses, a clicker's other keys, and files that are changed while they play.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeOdd, media, seed, start } from './help.mjs';

let app, page, big, ids, files, keep; const odd = makeOdd();
// The online copies, over a connection that can be slow, fail once, or break in the middle.
const net = { files: {}, wait: 0, failNext: 0, down: false, cutAt: Infinity, asked: [] };
const first = (req, res) => {
  const id = req.url.match(/^\/media\/(\w+)\./)?.[1]; if (!id || !net.files[id]) return false;
  const data = net.files[id], [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity); net.asked.push(id);
  if (net.down || net.failNext > 0) { net.failNext--; req.socket.destroy(); return true; }
  setTimeout(() => {
    res.writeHead(206, { 'Content-Type': [net.film, files['Thank you.mp4']].includes(id) ? 'video/mp4' : 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Range': `bytes ${from}-${to}/${data.length}`, 'Content-Length': to - from + 1 }); if (req.method === 'HEAD') return res.end();
    let at = from; const send = () => { if (res.destroyed) return; if (net.down || at >= net.cutAt) return void res.destroy(); const piece = data.subarray(at, Math.min(to + 1, at + 40000)); at += piece.length; res.write(piece); if (at > to) res.end(); else setTimeout(send, net.pace || 0); }; send();
  }, net.wait); return true;
};
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms);
const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async (name, ms) => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05, `${name} plays`, ms); };
const change = async fn => { await page.evaluate(`(async () => { const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), part = name => show.parts.find(p => p.name === name); await (${fn})(show, part, L); await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); window.wants = show.changed; })()`); await page.waitForFunction(() => window.st?.changedShow === window.wants); };
// Every change of the sound in the projector window, from the press on.
const listen = () => big.evaluate(() => { window.loud = []; clearInterval(window.ear); window.ear = setInterval(() => loud.push([...document.querySelectorAll('video'), ...(window.songs || [])].filter(m => !m.paused).reduce((a, m) => a + m.volume, 0)), 40); });
const heard = () => big.evaluate(() => loud);

before(async () => {
  app = await start(8749, { first }); page = app.page; ids = await seed(page);
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await page.evaluate(async () => { const S = await import('/js/store.js'); window.kept = await S.loadShow(); }); keep = await page.evaluate(() => JSON.stringify(kept));
  files = Object.fromEntries(Object.values(JSON.parse(keep).files).map(f => [f.name, f.id]));
  for (const n of [1, 2, 3, 4]) net.files[files[`Song ${n}.mp3`]] = readFileSync(join(media, `Music/Song ${n}.mp3`)); net.film = files['Our story.mp4']; net.files[net.film] = readFileSync(join(odd, 'whole.mp4')); net.files[files['Thank you.mp4']] = readFileSync(join(media, 'Videos/Thank you.mp4'));
  await app.context.addInitScript(() => { const A = window.Audio; window.songs = []; window.Audio = function (...a) { const x = new A(...a); songs.push(x); return x; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
});
after(() => app?.stop());
const reset = async () => { Object.assign(net, { wait: 0, failNext: 0, down: false, cutAt: Infinity, pace: 0 }); await say('fadeOut', { seconds: 1 }); await say('black', { on: false }); await until(s => s.state === 'waiting' && !s.fading, 'quiet'); await change(`show => { const was = ${keep}; show.parts = was.parts; show.files = was.files; show.autoplay = false; }`); await say('startOver'); await wait(1100); };
// Takes a file off the laptop, so it plays from the internet.
const onlyOnline = names => change(`async show => { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); for (const id of ${JSON.stringify(names.map(n => files[n]))}) { const f = show.files[id]; f.online = true; f.size = ${JSON.stringify(Object.fromEntries(Object.entries(net.files).map(([k, v]) => [k, v.length])))}[id]; await dir.removeEntry(f.id + '.' + f.ext).catch(() => {}); } }`);

test('a clicker’s F5 and Esc never touch what guests see', async () => {
  await play('Our story'); await big.evaluate(() => { window.same = true; }); await big.bringToFront();
  for (const key of ['F5', 'Escape', 'F5', 'Tab', '.']) await big.keyboard.press(key); await wait(700);
  assert.equal(await big.evaluate(() => window.same), true); const s = await status(); assert.equal(s.state, 'playing'); assert.equal(s.currentId, ids['Our story']); await page.bringToFront();
});
test('a press meant for “Stop now” never starts the next item', async () => {
  await say('fadeOut', { seconds: 1 }); await until(s => s.fading, 'fading'); await until(s => !s.fading, 'gone'); await say('space'); await wait(400); assert.equal((await status()).state, 'waiting');
  await reset(); await play('Our story'); await say('fadeOut', { seconds: 3 }); await wait(400); await say('space'); await wait(120); await say('space'); await wait(500); assert.equal((await status()).state, 'waiting');
});
test('the second press counts when the item ends between the two', async () => {
  await reset(); await play('Cake'); await wait(1100); await say('moveTo', { at: 2.1 }); await say('next'); await until(s => s.state === 'waiting', 'ended'); await say('next'); await until(s => s.currentId === ids['Photo slideshow'], 'it starts', 1500);
});
test('Back pressed twice is one press', async () => {
  await reset(); await play('Our story'); await wait(300); await play('First dance'); await say('goBack'); await wait(350); await say('goBack'); await wait(900); assert.equal((await status()).currentId, ids['Our story']);
});
test('a file that is replaced while it plays is heard to its end', async () => {
  await reset(); await play('First dance'); await wait(1200); await change(`(show, part) => { part('First dance').songs = ['${files['Song 2.mp3']}']; part('Last song').songs = ['${files['Song 2.mp3']}']; delete show.files['${files['Song 4.mp3']}']; }`);
  await wait(500); const s = await status(); assert.equal(s.state, 'playing'); assert.ok(s.sound > 0.7, `sound ${s.sound}`); assert.ok(s.length > 29); assert.ok(s.using.includes(files['Song 4.mp3']));
});
test('removing the item that plays keeps the screen right, and the one after it follows', async () => {
  await reset(); await change(`show => { show.autoplay = true; }`); await play('Cake'); await page.waitForFunction(() => document.querySelector('#pName').textContent === '03 · Cake'); await change(`(show, part) => { show.parts = show.parts.filter(p => p.name !== 'Cake'); }`);
  await page.waitForFunction(() => document.querySelector('#pName').textContent === 'Cake' && /Playing/.test(document.querySelector('#pState').textContent) && !document.querySelector('#list .row.live') && !/Cake/.test(document.querySelector('#list').textContent)); // no number any more, because it isn't in the list
  await say('moveTo', { at: 2.4 }); await until(s => s.currentId === ids['Photo slideshow'], 'the next one');
});
test('Speech stays quiet: during a fade out, and when an item follows by itself', async () => {
  await reset(); await play('First dance'); await wait(1100); await say('quiet', { on: true }); await until(s => s.sound < 0.205, 'quiet'); await listen(); await say('fadeOut', { seconds: 1.5 }); await wait(1700); assert.ok(Math.max(...await heard()) < 0.21, `${await heard()}`);
  await reset(); await change(`show => { show.autoplay = true; }`); await play('Cake'); await say('quiet', { on: true }); await until(s => s.sound < 0.205, 'quiet'); await say('moveTo', { at: 2.2 }); const s = await until(s => s.currentId === ids['Photo slideshow'], 'follows'); await wait(300); assert.equal(s.quiet, true); assert.ok((await status()).sound < 0.21);
});
test('after Black a song never shows the hidden picture again', async () => {
  await reset(); await play('Our story'); await say('black', { on: true }); await wait(500); await say('play', { id: ids['Last song'] }); await until(s => s.currentId === ids['Last song'], 'song'); await wait(60);
  assert.equal(await big.evaluate(() => Math.max(...[...document.querySelectorAll('.slot')].map(s => parseFloat(getComputedStyle(s).opacity)))), 0); assert.equal((await status()).black, false);
});
test('the volume of an item is heard at once', async () => {
  await reset(); await play('First dance'); await wait(1200); await change(`(show, part) => { part('First dance').volume = 0.3; }`); await until(s => Math.abs(s.sound - 0.24) < 0.02, 'lower', 800);
});
// Chrome keeps what it has streamed once, so each of these uses another file.
test('the internet stops in the middle: the film goes on from the same second when it is back', async () => {
  await reset(); await onlyOnline(['Our story.mp4']); net.pace = 60; net.cutAt = net.files[net.film].length * 0.3; await play('Our story'); const s = await until(s => s.problem?.stuck, 'it says so', 15000); assert.match(s.problem.text, /internet/); assert.equal(s.currentId, ids['Our story']); const at = s.position; assert.ok(at > 1, `at ${at}`);
  await wait(1500); net.cutAt = Infinity; net.pace = 0; const b = await until(s => !s.problem && s.position > at + 0.3, 'it goes on', 12000); assert.ok(b.position < at + 4, `${at} to ${b.position}`); assert.equal(b.state, 'playing');
});
test('one failed request doesn’t block the next item', async () => {
  await reset(); await onlyOnline(['Thank you.mp4']); net.down = true; await say('choose', { id: ids['Thank you'] }); await wait(1200); net.down = false; await play('Thank you'); assert.equal((await status()).problem, null);
});
test('pressing Play again while it loads doesn’t start the loading over', async () => {
  await reset(); await onlyOnline(['Song 4.mp3']); await say('choose', { id: ids.Cake }); await wait(300); net.wait = 1500; for (let i = 0; i < 4; i++) { await say('play', { id: ids['First dance'] }); await wait(700); }
  await until(s => s.currentId === ids['First dance'] && s.position > 0, 'it plays', 7000);
});
test('one song that can’t load doesn’t end the music', async () => {
  await reset(); await change(`(show, part) => { Object.assign(part('Guests arrive'), { songs: ['${files['Song 3.mp3']}', '${files['Song 1.mp3']}', '${files['Song 2.mp3']}'], atEnd: 'repeat' }); }`); await onlyOnline(['Song 1.mp3']); net.down = true;
  await play('Guests arrive'); await say('moveTo', { at: 4.2 }); const s = await until(s => s.track === 2 && s.sound > 0, 'the third song', 8000); assert.equal(s.state, 'playing'); assert.match(s.note, /Song 1.*another song/);
});
test('a song over 15 minutes is never kept in memory as a whole', async () => {
  await reset(); await change(`(show, part) => { part('Cake').atEnd = 'endless'; show.files['${files['Song 3.mp3']}'].duration = 1000; }`); await play('Cake'); assert.equal((await status()).endless, false);
});
test('the sound comes up also when the browser slows this window’s timers down', async () => {
  await reset(); await big.close(); await app.context.addInitScript(() => { if (location.pathname === '/guest.html') { const plain = window.setInterval; window.setInterval = (f, ms, ...a) => plain(f, Math.max(60000, ms), ...a); } });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.st = null; window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup'); await until(s => s?.ready, 'ready'); await play('Cake'); await until(s => s.sound > 0.7, 'full sound', 2500);
});
test('no errors along the way', () => assert.deepEqual(app.errors.filter(e => !/ERR_|decodeAudioData|status of 404/.test(e)), []));

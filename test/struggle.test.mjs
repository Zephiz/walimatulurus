// What goes wrong in a real hall: slow internet in the middle of a video, presses at the wrong moment, a full disk.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { go, net } from './slow.mjs';

const id = c => c.repeat(16), play = c => say('play', { id: `file:${id(c)}` }); let app, page, big, say, status, wait, until, run;
before(async () => { ({ app, page, big, say, status, wait, until, run } = await go(8770, true)); });
after(() => app?.stop());
beforeEach(async () => { net.rate = 330000; net.hang = null; net.down = false; await page.evaluate(() => { st = null; }); await big.reload(); await big.click('#setup'); await until(s => s.ready && !s.weak, 'the projector is ready'); });
const runs = async c => { await play(c); await until(s => s.state === 'playing' && s.currentId === `file:${id(c)}` && s.position > 1.5, 'it plays', 9000); assert.equal((await status()).low, false); };

test('internet with little more than the smaller copy needs: it comes within seconds', async () => {
  await runs('a'); net.rate = 90000; await say('moveTo', { at: 30 }); await until(s => s.weak, 'weak', 9000); const from = Date.now(); await until(s => s.low && s.state === 'playing' && s.position > 30.5 + 1, 'the smaller copy plays', 20000); assert.ok(Date.now() - from < 11000, `after ${Date.now() - from} ms`);
});
test('Next is not lost when the next video starts slowly', async () => {
  await runs('b'); net.rate = 25000; await play('g'); await until(s => s.weak, 'weak', 9000); net.rate = 120000; const s = await until(s => s.currentId === `file:${id('g')}` && s.position > 0.5, 'the next one plays', 15000); assert.equal(s.low, true); assert.equal(s.problem, null);
});
test('Pause and Play while nothing comes: the smaller copy still takes over, with sound', async () => {
  await runs('d'); net.hang = 'media'; await say('moveTo', { at: 40 }); await wait(1200); await say('pause'); await until(s => s.state === 'paused', 'paused'); await wait(800); await say('resume'); await until(s => s.state === 'playing', 'Play counts at once', 1000);
  await until(s => s.low && s.position > 40.5 && s.sound > 0.5, 'seen and heard', 12000);
});
test('Pause and Play while the smaller copy is on its way: the sound comes back', async () => {
  await runs('e'); net.hang = 'media'; net.rate = 40000; await say('moveTo', { at: 40 }); await until(s => s.weak, 'weak', 9000); await wait(500); await say('pause'); await wait(800); await say('resume'); await wait(300); net.rate = 200000; await until(s => s.low && s.position > 40.5 && s.state === 'playing' && s.sound > 0.5, 'seen and heard', 15000);
});
test('a film that arrived on the laptop while it streams goes on from there when the internet stops', async () => {
  await runs('f'); await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'zz'; i.hidden = true; document.body.append(i); }); await page.setInputFiles('#zz', new URL('./media/Long/film.mp4', import.meta.url).pathname);
  await page.evaluate(async id => { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files', { create: true }), w = await (await dir.getFileHandle(`${id}.mp4`, { create: true })).createWritable(); await w.write(document.querySelector('#zz').files[0]); await w.close(); }, id('f'));
  await say('reload'); await wait(500); net.down = true; await say('moveTo', { at: 50 }); await until(s => s.state === 'playing' && s.position > 51 && !s.problem, 'it goes on', 12000); assert.ok(await big.evaluate(() => [...document.querySelectorAll('.slot.on video')].some(v => v.src.startsWith('blob:') && !v.paused)));
});
test('a full laptop: only the big film doesn’t come, and it leaves the room to the others', async () => {
  const cdp = await app.context.newCDPSession(page), used = () => page.evaluate(async () => (await navigator.storage.estimate()).usage); net.rate = 4e6; const was = await used(), going = run([id('b'), id('1'), id('3')], 'full'); await page.waitForFunction(id => window.full?.begun?.get(id) > 2e6, id('b'));
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: app.at, quotaSize: was + 8e6 }); const r = await going; await cdp.send('Storage.overrideQuotaForOrigin', { origin: app.at });
  assert.equal(r.said.length, 1, r.said.join()); assert.match(r.said[0], /Other.*space/); assert.ok(!r.left.includes('Song 1.mp3') && !r.left.includes('Song 3.mp3'), r.left.join()); assert.deepEqual(r.begun, {});
});
test('a full laptop with an old film that isn’t in the show any more: that one goes, and the new film comes', async () => {
  const cdp = await app.context.newCDPSession(page), old = '9999999999999999'; await page.setInputFiles('#zz', new URL('./media/Long/film.mp4', import.meta.url).pathname);
  const on = () => page.evaluate(async () => { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); return Array.fromAsync(dir.keys()); });
  await page.evaluate(async id => { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'), w = await (await dir.getFileHandle(`${id}.mp4`, { create: true })).createWritable(); await w.write(document.querySelector('#zz').files[0]); await w.close(); }, old); assert.ok((await on()).includes(`${old}.mp4`));
  net.rate = 2e7; await cdp.send('Storage.overrideQuotaForOrigin', { origin: app.at, quotaSize: await page.evaluate(async () => (await navigator.storage.estimate()).usage) + 8e6 }); const r = await run([id('b')], 'room'); await cdp.send('Storage.overrideQuotaForOrigin', { origin: app.at });
  assert.deepEqual(r.said, []); assert.ok(!r.left.includes('Other.mp4')); assert.ok(!(await on()).includes(`${old}.mp4`));
});
test('Stop works at once, also while the internet hangs, and keeps what is here', async () => {
  net.rate = 3e6; const going = run([id('c')], 'halt'); await page.waitForFunction(id => window.halt?.begun?.get(id) > 2e6, id('c')); net.hang = 'media'; await wait(400); const from = Date.now(); await page.evaluate(() => halt.stop()); const r = await going; assert.ok(Date.now() - from < 2500, `after ${Date.now() - from} ms`); assert.ok(r.begun[id('c')] > 0, 'the beginning is kept'); // two pieces of 4 MB come at once, and only what has no hole before it stays assert.deepEqual(r.said, []);
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (400|404|416)/.test(e)), []); // 400: the made-up names of the files here have no thumbnails
});

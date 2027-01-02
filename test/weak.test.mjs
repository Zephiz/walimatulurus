// Weak internet: a video starts in full quality, goes to the smaller copy by itself, and back again. Downloads go on from where they stopped.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { shots } from './help.mjs';
import { film as id, go, net, other, third } from './slow.mjs';

let app, page, big, say, status, wait, until, run;
before(async () => { ({ app, page, big, say, status, wait, until, run } = await go(8767)); });
after(() => app?.stop());

test('a film that can’t start in full starts in the smaller copy', async () => {
  net.rate = 25000; await say('play', { id: `file:${other}`, at: 30 }); await until(s => s.weak, 'weak'); net.rate = 150000; const s = await until(s => s.state === 'playing' && s.position > 30.3, 'it plays', 20000);
  assert.equal(s.low, true); assert.equal(s.currentId, `file:${other}`); net.rate = Infinity; await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.weak, 'strong again', 25000); net.rate = 150000;
});
test('it starts in full, changes to the smaller copy by itself when it stops, and says so', async () => {
  net.rate = 150000; await big.evaluate(() => { seen.length = 0; }); await say('play', { id: `file:${id}` });
  let s = await until(s => s.weak, 'weak', 15000); const at = s.position; s = await until(s => s.low && s.state === 'playing' && s.position > at + 0.5, 'the smaller copy plays', 15000);
  assert.ok(Math.abs(s.position - at) < 6, `the same place: ${at}, ${s.position}`); assert.equal(await page.isVisible('#weak'), true); assert.equal(s.problem, null);
  await big.waitForFunction(() => seen.at(-1).wide === 640, null, { timeout: 500 }); const all = await big.evaluate(() => seen), i = all.findLastIndex(x => x.wide === 1280), change = all.slice(i, i + 2); assert.ok(i >= 0, 'in full at first'); assert.ok(change[1].wide === 640 && change[1].show === 1 && change[1].t - change[0].t < 250, `the smaller one takes its place at once: ${JSON.stringify(change)}`);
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
  await say('pause'); const { position: at } = await until(s => s.state === 'paused', 'paused'); assert.ok(await big.evaluate(() => [...document.querySelectorAll('.slot.on canvas')].some(c => !c.hidden)), 'the picture stands still at once'); await until(s => s.sound > 0 && s.sound < 0.5, 'softer and softer', 3000);
  await big.waitForFunction(() => [...document.querySelectorAll('video')].every(v => v.paused), null, { timeout: 4000 }); await wait(300); await say('resume'); const s = await until(s => s.state === 'playing', 'on again'); assert.ok(Math.abs(s.position - at) < 1, `the same second: ${at}, ${s.position}`); await big.waitForFunction(() => [...document.querySelectorAll('.slot canvas')].every(c => c.hidden), null, { timeout: 2000 }); await say('moveTo', { at: 5 }); await until(s => s.position > 5.2 && s.position < 9, 'moved'); await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading, 'gone');
});
// ---- downloads ----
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
test('a video that is too big to stream starts as its smaller copy on the projector laptop, and goes over to the full one when it is downloaded', async () => {
  const lasts = d => page.evaluate(async ([id, d]) => { const show = await S.loadShow(); show.files[id].duration = d; await S.saveShow(show); }, [other, d]); // shorter means more for each second, so it counts as a big one
  assert.equal(await page.evaluate(id => S.getFile({ id, ext: 'mp4', size: 1 }), other), null, 'it isn’t on this laptop'); net.rate = 5e6; await lasts(22); await say('reload'); await wait(700); net.asked.length = 0; await say('play', { id: `file:${other}` });
  let s = await until(s => s.state === 'playing' && s.currentId === `file:${other}` && s.position > 0.5, 'it plays', 15000); assert.deepEqual([s.low, !!s.weak, s.problem], [true, false, null]); assert.ok(net.asked.length && net.asked.every(a => a.file !== other || a.kind === 'small'), 'the big one isn’t asked for');
  await big.evaluate(() => { seen.length = 0; }); const r = await run([other]); assert.deepEqual(r.said, []); await say('reload'); s = await until(s => !s.low && s.state === 'playing' && s.currentId === `file:${other}`, 'in full', 15000); await wait(400);
  assert.ok(await big.evaluate(() => [...document.querySelectorAll('.slot.on video')].some(v => v.src.startsWith('blob:') && v.videoWidth === 1280 && !v.paused)), 'from this laptop'); const all = await big.evaluate(() => seen), i = all.findIndex(x => x.wide === 1280); assert.ok(i > 0 && all[i].show === 1 && all[i].t - all[i - 1].t < 250 && Math.abs(all[i].at - all[i - 1].at) < 0.5, `from the same second: ${JSON.stringify(all.slice(Math.max(0, i - 1), i + 1))}`);
  await say('fadeOut', { seconds: 0.3 }); await until(s => s.state !== 'playing', 'it ends'); await lasts(70); await say('reload'); net.rate = Infinity;
});
test('a display, and the picture of songs, go over to the full video while guests see them', async () => {
  const set = (id, more) => page.evaluate(async ([id, more]) => { const show = await S.loadShow(); await S.dropFile(show.files[id]); show.files[id].duration = more.long; show.displays = more.display ? [id] : []; show.current = more.display ? id : null; show.parts.find(p => p.name === 'Song').picture = more.display ? null : id; await S.saveShow(show); }, [id, more]);
  // Every 20 ms: the video that is in front there, and whether guests see it.
  const look = box => big.evaluate(box => { clearInterval(window.eye); window.saw = []; window.eye = setInterval(() => { const b = document.querySelector(box), v = b && [...b.querySelectorAll('video[src]')].at(-1); if (v) saw.push({ at: v.currentTime, wide: v.videoWidth, show: Number(getComputedStyle(b).opacity), data: v.readyState, t: performance.now(), here: v.src.startsWith('blob:') }); }, 20); }, box);
  const over = async (id, what) => {
    await big.waitForFunction(() => saw.at(-1)?.wide === 640 && saw.at(-1).show === 1 && saw.at(-1).at > 1, null, { timeout: 9000 }); const r = await run([id]); assert.deepEqual(r.said, []); await say('reload'); await big.waitForFunction(() => saw.at(-1)?.here && saw.at(-1).wide === 1280, null, { timeout: 20000 }); await wait(500);
    const all = await big.evaluate(() => saw), i = all.findIndex(x => x.here); assert.ok(all.slice(i - 10, i + 15).every(x => x.show === 1 && x.data >= 2), `${what}: always a picture: ${JSON.stringify(all.slice(i - 3, i + 4))}`); assert.ok(Math.abs(all[i].at - all[i - 1].at) < 0.5, `${what}: the same second: ${JSON.stringify(all.slice(i - 1, i + 1))}`); assert.ok(all.at(-1).at > all[i].at, `${what}: it moves`);
    assert.equal(await big.evaluate(() => [...document.querySelectorAll('video[src]')].filter(v => v.src.includes('/small/')).length), 0, 'nothing of the smaller one is left');
  };
  net.rate = 5e6; await set(other, { long: 22, display: true }); await say('reload'); await look('.rest .layers .behind.on'); await over(other, 'the display');
  await set(third, { long: 22 }); await say('reload'); await wait(700); await say('play', { id: await page.evaluate(async () => (await S.loadShow()).parts.find(p => p.name === 'Song').id) }); await until(s => s.state === 'playing' && s.position > 0.5, 'the song'); await say('keep', { on: true, one: true, how: 'endless' }); await look('.slot.on'); await over(third, 'the picture'); const s = await status(); assert.deepEqual([s.state, s.problem], ['playing', null]);
  await say('fadeOut', { seconds: 0.3 }); await until(s => s.state !== 'playing', 'it ends'); await page.evaluate(async () => { const show = await S.loadShow(); show.displays = []; show.current = null; for (const f of Object.values(show.files)) if (f.type === 'video') f.duration = 70; show.parts.find(p => p.name === 'Song').picture = null; await S.saveShow(show); }); await say('reload'); net.rate = Infinity;
});
test('Download on a single file, in Offline files', async () => {
  await page.reload(); await page.waitForSelector('body[data-app]'); await page.click('#offlineKey'); const song = page.locator('.drawer .files li', { has: page.locator('use[href="#i-music"]') }).locator('[data-get]'); await song.first().waitFor(); assert.equal(await song.count(), 1); assert.match(await song.getAttribute('aria-label'), /^Download Song 4$/); await page.screenshot({ path: join(shots, 'weak-offline.png') });
  await song.click(); await page.waitForFunction(() => ![...document.querySelectorAll('.drawer [data-get]')].some(b => /Song 4/.test(b.ariaLabel))); await page.waitForTimeout(400); assert.equal(await song.count(), 0); assert.equal(await page.locator('.drawer .files li:has-text("Song 4") use[href="#i-tick"]').count(), 1); assert.equal(await page.locator('#quality, [data-quality]').count(), 0);
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416)/.test(e)), []);
});

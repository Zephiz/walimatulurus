// A slow line: the video that plays gets it first. Loading the next item ahead, and measuring how fast the internet is, only take what is left over.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { go, net } from './slow.mjs';

const id = c => c.repeat(16); let app, page, big, say, status, wait, until;
before(async () => { ({ app, page, big, say, status, wait, until } = await go(8792)); });
after(() => app?.stop());
beforeEach(async () => { net.rate = 330000; net.hang = null; await page.evaluate(() => { st = null; }); await big.reload(); await big.click('#setup'); await until(s => s.ready && !s.weak, 'the projector is ready'); });

// A big video streams as its smaller copy. Here the films count as big ones, because they say that they are shorter.
const heavy = (c, on) => page.evaluate(async ([id, on]) => { const show = await S.loadShow(); show.files[id].duration = on ? 26 : 70; await S.saveShow(show); }, [id(c), on]), of = (c, kind) => net.asked.filter(a => a.file === id(c) && (!kind || a.kind === kind)).length, begin = () => say('play', { id: `file:${id('b')}`, at: 0 }), holds = c => big.evaluate(id => [...document.querySelectorAll('.slot video[src]')].some(v => v.src.includes(id)), id(c));
test('on a slow line the video that plays gets the internet first, and the next item is loaded when there is enough of it', async () => {
  await heavy('b', true); await say('reload'); await wait(700); net.rate = 95000; net.asked.length = 0; await begin(); await until(s => s.state === 'playing' && s.low && s.position > 0.3, 'it plays', 15000); assert.equal((await status()).nextId, await page.evaluate(async () => (await S.loadShow()).parts[0].id));
  const from = Date.now(), at = (await status()).position; await wait(4000); let s = await status(); assert.equal(of('c'), 0, 'the next one waits'); assert.equal(await holds('c'), false); assert.ok(s.position - at > (Date.now() - from) / 1000 - 0.5, `it never stops: ${at}, ${s.position}`);
  net.rate = 1e6; const end = Date.now() + 9000; while (!of('c') && Date.now() < end) await wait(100); assert.ok(of('c'), 'now the next one comes'); await wait(300); assert.equal(await holds('c'), true);
});
test('the next item gives the internet back when the video that plays runs short', async () => {
  net.rate = 2e5; await begin(); let s = await until(s => s.state === 'playing' && s.low && s.position > 0.3, 'it plays', 20000); const loaded = held => big.waitForFunction(([id, held]) => [...document.querySelectorAll('.slot video[src]')].some(v => v.src.includes(id)) === held, [id('c'), held], { timeout: 20000 });
  await loaded(true); net.rate = 50000; await loaded(false); net.rate = 95000; await wait(300);
  const { position: at } = await status(), from = Date.now(); await wait(3000); s = await status(); assert.ok(s.position - at > (Date.now() - from) / 1000 - 0.6, `it has the whole line: ${at}, ${s.position}`);
});
test('a big video that stopped isn’t measured with pieces of the full file, not while it is paused either, and says Weak internet only until it goes well again', async () => {
  net.rate = 95000; await begin(); await until(s => s.state === 'playing' && s.low && s.position > 0.3, 'it plays', 15000); net.hang = 'small'; await until(s => s.weak, 'weak', 20000); net.asked.length = 0; await say('pause'); await until(s => s.state === 'paused', 'paused'); await wait(11500); assert.equal(of('b', 'media'), 0, 'while it is paused'); assert.equal((await status()).weak, true);
  net.hang = null; net.rate = 5e5; await say('resume'); await until(s => s.state === 'playing' && !s.weak, 'it goes well again', 30000); const s = await status(); assert.deepEqual([s.low, s.problem, of('b', 'media')], [true, null, 0]);
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (400|404|416)/.test(e)), []);
});

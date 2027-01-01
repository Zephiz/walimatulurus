// "No background music": the background stays off while that item is on, paused and over, until another item begins. Then the switch is where it was.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeMedia, openItem, saveItem, seed, shots } from './help.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const port = 9960 + Math.floor(Math.random() * 100) + (+process.env.PORT_ADD || 0), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, desk, tablet, phone, ids; const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const shot = (p, name) => p.screenshot({ path: join(shots, `silence-${name}.png`) });
const signIn = async p => { await p.goto(at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app]'); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {});
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05; }); };

const sw = p => p.getAttribute('#bed', 'aria-checked'), chip = async p => (await p.innerText('#bgNow small')).toLowerCase().replace(/\s+/g, ' '), quiet = async (ms, why) => { const end = Date.now() + ms; while (Date.now() < end) { assert.equal((await status()).bed, null, why); await wait(200); } };
const saved = name => desk.evaluate(async id => { const S = await import('/js/store.js'), p = (await S.loadShow()).parts.find(p => p.id === id); return { silent: p.silent, atEnd: p.atEnd }; }, ids[name]);
const open = async name => { await desk.bringToFront(); await desk.click('#tabs [data-tab=day]'); await openItem(desk, name); await desk.waitForSelector('#fQuiet'); };

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); const touch = { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' };
  const boxes = await Promise.all([{ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 }, { ...touch, viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 }].map(o => browser.newContext(o)));
  for (const c of boxes) { c.setDefaultTimeout(6000); c.on('page', p => p.on('pageerror', e => errors.push(e.message))); }
  desk = await boxes[0].newPage(); await signIn(desk); ids = await seed(desk);
  await desk.evaluate(async () => { const S = await import('/js/store.js'); const show = await S.loadShow(), p = show.parts.find(p => p.name === 'First dance'); p.atEnd = 'endless'; await S.saveShow(show); });
  await desk.reload(); await desk.waitForSelector('#list .row'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  const [big] = await Promise.all([boxes[0].waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready);
  phone = await boxes[1].newPage(); await signIn(phone); await until('it follows', async () => /Projector on/.test(await phone.innerText('#where')) && phone.isEnabled('#play'), 40000); await desk.bringToFront();
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('an endless song and one that repeats can have the switch too, and it is kept', async () => {
  for (const [name, end] of [['First dance', 'endless'], ['Guests arrive', 'repeat']]) {
    await open(name); assert.equal(await desk.getAttribute('#fQuiet', 'aria-checked'), 'false'); await desk.click('#fQuiet'); assert.equal(await desk.getAttribute('#fQuiet', 'aria-checked'), 'true'); await desk.locator('#fQuiet').scrollIntoViewIfNeeded(); await shot(desk, `form-${end}`);
    await saveItem(desk); await until('saved', async () => (await saved(name)).silent === true); assert.equal((await saved(name)).atEnd, end);
  }
  const there = () => phone.evaluate(async () => { const ws = new WebSocket(`ws://${location.host}/room?as=phone`), s = await new Promise(ok => { ws.onmessage = e => { if (typeof e.data === 'string' && JSON.parse(e.data).type === 'show') ok(JSON.parse(e.data).show); }; setTimeout(ok, 3000); }); ws.close(); return s?.parts.filter(p => p.silent).map(p => `${p.name} ${p.atEnd}`).join(); });
  await until('the other devices get it', async () => await there() === 'Guests arrive repeat,First dance endless', 6000).catch(async e => { throw new Error(`${e.message}: ${await there()}`); });
});
test('Pause keeps the background off, and the switch says so', async () => {
  await play('First dance'); await until('the switch is off', async () => await sw(desk) === 'false' && await sw(phone) === 'false'); assert.equal((await status()).background, true); await wait(500); await shot(desk, 'plays');
  await say('pause'); await until('paused', async () => (await status()).state === 'paused'); await quiet(5000, 'the background came after Pause'); assert.match(await chip(desk), /silent until the next item/); for (const p of [desk, phone]) assert.equal(await p.innerText('#pHush'), 'No BGM'); await shot(desk, 'paused'); await shot(phone, 'phone-paused'); assert.equal(await sw(phone), 'false');
  // With a long name everything still stands inside the bar, also on a small phone.
  for (const [p, w] of [[phone, 360], [desk, 1366]]) { if (p === phone) await phone.setViewportSize({ width: w, height: 760 }); const r = await p.evaluate(() => { const h = document.querySelector('#pName'); h.textContent = '14 · Nyanyian: Make You Feel My Love'; const box = e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.height)]; }; return { bar: box(h.parentElement), name: box(h), sign: box(document.querySelector('#pHush')), state: box(document.querySelector('#pState')) }; }); await p.screenshot({ path: join(shots, `silence-long-${w}.png`), clip: { x: r.bar[0], y: 0, width: r.bar[1] - r.bar[0], height: 250 } }); console.log(JSON.stringify(r)); assert.ok(r.name[1] <= r.sign[0] && r.sign[1] <= r.state[0] && r.state[1] <= r.bar[1] && r.name[1] - r.name[0] >= 90, JSON.stringify(r)); }
  await phone.setViewportSize({ width: 400, height: 860 });
});
test('the next item without it puts the switch back, and the background goes on where it was', async () => {
  await play('Cake'); await until('the switch is on', async () => await sw(desk) === 'true' && await sw(phone) === 'true'); for (const p of [desk, phone]) await until('no sign any more', async () => !await p.isVisible('#pHush')); await say('pause'); await until('the background', async () => (await status()).bed, 8000); await wait(1500); const at = (await status()).bg.at; await shot(desk, 'next-item');
  await play('Guests arrive'); await until('off', async () => await sw(desk) === 'false'); await say('pause'); await quiet(4500, 'it repeats'); await play('Cake'); await say('pause'); const now = await until('again', async () => (await status()).bed && (await status()).bg.at, 8000); assert.ok(now >= at - 0.5 && now < at + 5, `${now} after ${at}`);
});
test('a press on the switch brings the background all the same, and only this time', async () => {
  await play('First dance'); await new Promise(ok => setTimeout(ok, 700)); await say('pause'); await until('paused', async () => (await status()).state === 'paused'); await quiet(3500, 'silent'); await desk.click('#bed'); await until('it comes', async () => (await status()).bed && await sw(desk) === 'true', 6000); assert.equal((await status()).silent, false);
  await play('Cake'); await play('First dance'); await until('silent again', async () => (await status()).silent && await sw(desk) === 'false');
});
test('an item that ends by itself, and the switch turned off by hand', async () => {
  await play('Our story'); await open('Cake'); await desk.click('#fQuiet'); await saveItem(desk); await until('saved', async () => (await saved('Cake')).atEnd === 'silence'); await wait(400);
  await play('Cake'); await until('it is over', async () => (await status()).state === 'waiting', 9000); await quiet(3000, 'after the end'); assert.equal(await sw(desk), 'false');
  await play('Thank you'); await until('on', async () => await sw(desk) === 'true'); await desk.click('#bed'); await until('off', async () => (await status()).background === false); await play('First dance'); await play('Thank you'); await wait(600); assert.equal(await sw(desk), 'false');
});
test('nothing failed on the way', () => assert.deepEqual(errors, []));

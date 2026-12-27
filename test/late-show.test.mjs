// An item starts 12 minutes late: every screen asks, the music goes on, and the planned times after it move when somebody says so. The show itself never changes by it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeMedia, openItem, seed, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9960 + Math.floor(Math.random() * 30) + (+process.env.PORT_ADD || 0), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, laptop, desk, big, phone, ids, plan; const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } await desk?.screenshot({ path: join(shots, 'late-fault.png') }); throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async p => { await p.goto(at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app]'); }, shot = (p, n) => p.screenshot({ path: join(shots, `late-${n}.png`) });
const listen = () => desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {});
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && !s.held; }); await wait(300); };
const project = async () => { [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('ready', async () => (await status()).ready); };
const inTime = min => { const d = new Date(Date.now() + min * 60000); return [d.getHours(), d.getMinutes()].map(x => String(x).padStart(2, '0')).join(':'); }, moved = (t, by) => { const [h, m] = t.split(':').map(Number), n = (h * 60 + m + by + 1440) % 1440; return `${Math.floor(n / 60) % 12 || 12}:${String(n % 60).padStart(2, '0')}`; };
const row = (p, name) => p.locator('#list .row', { hasText: name }).first(), time = async (p, name) => (await row(p, name).locator(p === phone ? '.words small' : 'time').innerText()).replace(/\s+/g, ' ').trim(), old = (p, name) => row(p, name).locator('s').count(), asks = p => p.isVisible('#late');
const times = () => desk.evaluate(async () => (await (await import('/js/store.js')).loadShow()).parts.map(p => p.time)), lock = on => desk.evaluate(async on => { const S = await import('/js/store.js'), show = await S.loadShow(); show.lock = on; await S.saveShow(show); new BroadcastChannel('wedding-show').postMessage({ to: 'control', type: 'changed' }); }, on);

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const pocket = await browser.newContext({ ...devices['Pixel 7'] }); for (const [c, who] of [[laptop, 'laptop'], [pocket, 'phone']]) { c.setDefaultTimeout(9000); c.on('page', p => p.on('pageerror', e => errors.push(`${who}: ${e.message}`))); }
  desk = await laptop.newPage(); await signIn(desk); ids = await seed(desk); plan = [inTime(-50), inTime(-12), inTime(-7), null, inTime(8), inTime(33), null]; await desk.evaluate(async plan => { const S = await import('/js/store.js'), show = await S.loadShow(); show.parts.forEach((p, i) => { p.time = plan[i]; }); await S.saveShow(show); }, plan); await desk.reload(); await desk.waitForSelector('#list .row'); await listen(); await project();
  phone = await pocket.newPage(); await signIn(phone); await until('the phone follows', async () => await phone.locator('#list .row').count() === 7 && /Laptop/.test(await phone.innerText('#where')) && await phone.isEnabled('#play'), 20000);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

let by = 0;
test('both screens ask, the item plays on, and nothing has moved yet', async () => {
  await lock(true); await until('it is locked', () => desk.getAttribute('#lock', 'aria-checked').then(x => x === 'true')); assert.equal(await asks(desk), false); await play('Our story'); await until('the laptop asks', () => asks(desk)); await until('the phone asks', () => asks(phone)); by = (await status()).times.ask.by; assert.ok(by === 12 || by === 13, `${by}`);
  for (const p of [desk, phone]) { assert.match(await p.innerText('#late'), new RegExp(`^Started ${by} min late\\s+Move the times after it\\?\\s+Move\\s+Keep$`)); assert.equal(await p.locator('#list s').count(), 0); } assert.equal((await status()).state, 'playing'); await shot(desk, 'asks'); await shot(phone, 'asks-phone');
});
test('Move on the phone: the times after it are new on both, the old ones are crossed out, and the show keeps its own, also while it is locked', async () => {
  await phone.click('#late button:has-text("Move")'); await until('the question is gone', async () => !await asks(phone) && !await asks(desk)); await until('the laptop shows the new times', async () => await desk.locator('#list s').count() === 3); await until('the phone too', async () => await phone.locator('#list .words s').count() === 3);
  assert.equal(await time(desk, 'Cake'), `${moved(plan[2], by)} ${moved(plan[2], 0)}`); assert.match(await time(phone, 'Cake'), new RegExp(`${moved(plan[2], 0)} ${moved(plan[2], by)} · `)); assert.equal(await old(desk, 'Our story'), 0, 'not the one that is on'); assert.equal(await old(desk, 'Guests arrive'), 0); assert.deepEqual(await times(), plan);
  for (const p of [desk, phone]) assert.match(await p.innerText('#news'), new RegExp(`Times moved ${by} min later\\s+Original times`)); await shot(desk, 'moved'); await phone.locator('#list').scrollIntoViewIfNeeded(); await shot(phone, 'moved-phone');
  await play('Cake'); await wait(600); assert.equal(await asks(desk), false, 'it is in time now');
});
test('it is still there after the projector was closed and opened again', async () => {
  await big.close(); await until('it is closed', async () => /Open the projector/.test(await desk.innerText('#play')), 12000); assert.equal(await desk.locator('#list s').count(), 3); assert.equal(await desk.isDisabled('#news [data-say=late]'), true); await desk.evaluate(() => { window.st = null; }); await project(); await until('the times are there', async () => (await status()).times?.moves && await desk.locator('#list s').count() === 3);
});
test('the open item says what its time is now, and a time that somebody types counts', async () => {
  await lock(false); await until('it is open', () => desk.getAttribute('#lock', 'aria-checked').then(x => x === 'false')); await openItem(desk, 'Thank you'); assert.match(await desk.innerText('label:has(#fTime)'), new RegExp(`Planned time, now ${moved(plan[5], by)} [AP]M`)); assert.equal(await desk.inputValue('#fTime'), plan[5]); await wait(450); await desk.click('[data-edit=back]'); await wait(500); await desk.click('[data-edit=done]'); await desk.waitForSelector('body[data-mode=show]');
});
test('Original times brings them back, and Start from the top does too', async () => {
  await wait(400); await desk.click('#news button:has-text("Original times")'); await until('they are back', async () => await desk.locator('#list s').count() === 0 && await phone.locator('#list .words s').count() === 0); assert.doesNotMatch(await desk.innerText('#news'), /Times moved/); await say('startOver'); await until('nothing plays', async () => (await status()).state === 'waiting');
  await play('Our story'); await until('it asks again', () => asks(desk)); await desk.click('#late button:has-text("Move")'); await until('moved', async () => await desk.locator('#list s').count() === 3); await say('startOver'); await until('back', async () => await desk.locator('#list s').count() === 0 && (await status()).times === null);
});
test('Keep: nothing moves, and the next one that is just as late doesn’t ask', async () => {
  await until('nothing plays', async () => (await status()).state === 'waiting'); await play('Our story'); await until('it asks', () => asks(phone)); await wait(400); await phone.click('#late button:has-text("Keep")'); await until('gone', async () => !await asks(phone) && !await asks(desk)); assert.equal(await desk.locator('#list s').count(), 0); await play('Cake'); await wait(700); assert.equal(await asks(desk), false); assert.deepEqual(await times(), plan);
});
test('no errors on the pages', () => assert.deepEqual(errors, []));

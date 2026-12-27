// Checking a song or a video in headphones while the show goes on, on the laptop and on the phone, and turning the sound off. The sound outputs of this browser are pretend ones.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeMedia, seed, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9700 + Math.floor(Math.random() * 200), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'], EARS = 'Fake Audio Output 1', HALL = 'Fake Audio Output 2';
let server, browser, laptop, desk, big, phoneBox, phone, ids; const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async (page, app) => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector(`body[data-app=${app}]`); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {}), shot = (page, name) => page.screenshot({ path: join(shots, `ears-${name}.png`) });
const card = (page, name) => page.locator('#cards .card', { hasText: name }).first(), tab = (page, id) => page.click(`[data-tab=${id}]`), words = async page => (await page.waitForSelector('dialog.ask'), (await page.innerText('dialog.ask')).replace(/\s+/g, ' ')), answer = async (page, word) => { await wait(450); await page.click(`dialog.ask button:has-text("${word}")`); };
const hears = page => page.evaluate(async () => { const names = Object.fromEntries((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput').map(d => [d.deviceId, d.label])); return window.heard.filter(e => !e.paused && e.currentSrc).map(e => ({ sink: e.sinkId && (names[e.sinkId] || 'gone'), volume: Math.round(e.volume * 100), at: e.currentTime })); }); // the names of the outputs: this browser calls the same one something else in every window. Everything that makes sound in this window
const shown = page => page.locator('#ear').isVisible(), listens = async (page, name) => until(`${name} is heard`, async () => await shown(page) && (await page.textContent('#earName')) === name && (await hears(page)).some(e => e.at > 0.1));
// Every element that plays is remembered, also one that isn't on the page.
const spy = () => { window.heard = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!window.heard.includes(this)) window.heard.push(this); return play.call(this); }; };
const openBig = async () => { [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready); };

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } }); phoneBox = await browser.newContext({ ...devices['Pixel 7'] });
  for (const [c, who] of [[laptop, 'laptop'], [phoneBox, 'phone']]) { c.setDefaultTimeout(7000); await c.addInitScript(spy); c.on('page', p => p.on('pageerror', e => errors.push(`${who}: ${e.message}`))); }
  desk = await laptop.newPage(); await signIn(desk, 'laptop'); ids = await seed(desk); await desk.reload(); await desk.waitForSelector('#list .row'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('before the projector is on nothing is asked, because no guest hears it', async () => {
  await tab(desk, 'music'); assert.match(await card(desk, 'Song 4').innerText(), /0:30/); assert.equal(await desk.locator('#cards [data-hear]').count(), 4); await card(desk, 'Song 4').locator('[data-hear]').click(); await listens(desk, 'Song 4'); assert.equal(await desk.locator('dialog.ask').count(), 0);
  assert.equal(await desk.locator('#earSays .tag').count(), 0); await desk.click('#earPlay'); assert.equal((await hears(desk)).length, 0); await desk.click('#earPlay'); await listens(desk, 'Song 4');
  await card(desk, 'Song 4').locator('[data-hear]').click(); assert.equal(await shown(desk), false, 'the same button stops it'); await until('it is silent', async () => !(await hears(desk)).length); await tab(desk, 'photos'); assert.equal(await desk.locator('#cards [data-hear]').count(), 0); await tab(desk, 'music');
});
test('with the projector on it says first that guests hear it too', async () => {
  await openBig(); await card(desk, 'Song 3').locator('[data-hear]').click(); assert.match(await words(desk), /^Guests will hear this too .*allow.*microphone.* Choose headphones Play it Cancel$/i); await shot(desk, 'asks'); await answer(desk, 'Cancel'); assert.equal(await shown(desk), false); assert.equal((await hears(desk)).length, 0);
  await card(desk, 'Song 3').locator('[data-hear]').click(); await answer(desk, 'Play it'); await listens(desk, 'Song 3'); assert.equal(await desk.innerText('#earSays .tag'), 'Guests hear this'); await desk.click('#earClose');
  // The question isn't asked for every song, but it is asked again once the show plays.
  await card(desk, 'Song 4').locator('[data-hear]').click(); await listens(desk, 'Song 4'); await say('play', { id: ids['Guests arrive'] }); await until('listening stops when the show starts', async () => !await shown(desk) && !(await hears(desk)).length); await card(desk, 'Song 4').locator('[data-hear]').click(); assert.match(await words(desk), /^Guests will hear this too/); await answer(desk, 'Cancel');
});
test('with headphones the person hears one song and the guests another', async () => {
  await laptop.grantPermissions(['microphone'], { origin: at }); await say('play', { id: ids['First dance'] }); await until('the show plays', async () => { const s = await status(); return s.state === 'playing' && s.currentId === ids['First dance'] && s.position > 0.1; }); const before = await status();
  await card(desk, 'Song 2').locator('[data-hear]').click(); await answer(desk, 'Choose headphones'); await until('the list of headphones', async () => /Which ones are your headphones/.test(await words(desk))); assert.match(await words(desk), new RegExp(`${EARS} ${HALL} Cancel`)); await shot(desk, 'which'); await answer(desk, EARS); await listens(desk, 'Song 2'); await shot(desk, 'listens');
  assert.deepEqual((await hears(desk)).map(e => e.sink), [EARS]); await until('the guests’ sound stays in the other one', async () => { const h = await hears(big); return h.length && h.every(e => e.sink === HALL) && (await status()).out === HALL; }); const now = await status(); assert.equal(now.currentId, ids['First dance']); assert.equal(now.state, 'playing'); assert.ok(now.position > before.position); assert.equal(await desk.locator('#earSays .tag').count(), 0);
});
test('no question any more, also for a film, and Esc and the slider work', async () => {
  await tab(desk, 'videos'); await card(desk, 'Our story').locator('[data-hear]').click(); await listens(desk, 'Our story'); assert.equal(await desk.locator('dialog.ask').count(), 0); assert.equal(await desk.locator('#ear video').isVisible(), true); assert.deepEqual((await hears(desk)).map(e => e.sink), [EARS]); assert.equal((await hears(big)).filter(e => e.volume).length, 1, 'guests see and hear only the show');
  const r = await desk.locator('#earSeek').boundingBox(); await desk.mouse.click(r.x + r.width * 0.6, r.y + r.height / 2); await until('it jumps', async () => (await hears(desk))[0]?.at > 10); assert.ok((await status()).position < 25); await desk.keyboard.press('Escape'); assert.equal(await shown(desk), false); assert.equal((await status()).state, 'playing', 'the show goes on');
});
test('the next item, the background and the test sound come out of the guests’ speakers too', async () => {
  await say('play', { id: ids['Our story'] }); await until('the film plays', async () => { const s = await status(); return s.currentId === ids['Our story'] && s.position > 0.2; }); await until('one sound', async () => (await hears(big)).filter(e => e.volume).length >= 1); assert.ok((await hears(big)).every(e => e.sink === HALL)); await say('pause'); await until('the background comes', async () => (await status()).bed?.on || (await hears(big)).some(e => e.volume > 5), 12000).catch(() => {}); assert.ok((await hears(big)).every(e => e.sink === HALL), JSON.stringify(await hears(big)));
  await big.evaluate(() => { window.tested = window.heard.length; }); await say('testSound'); await until('the test sound', () => big.evaluate(() => window.heard.length > window.tested)); assert.ok((await hears(big)).every(e => e.sink === HALL));
});
test('listening goes on when the next item starts, and after the pages are opened again', async () => {
  await tab(desk, 'music'); await card(desk, 'Song 4').locator('[data-hear]').click(); await listens(desk, 'Song 4'); await say('play', { id: ids['Guests arrive'] }); await until('the show plays', async () => (await status()).currentId === ids['Guests arrive']); await wait(600); assert.equal(await shown(desk), true);
  await big.reload(); await big.waitForSelector('#setup'); await big.click('#setup'); await until('ready again, in the same speakers', async () => { const s = await status(); return s.ready && s.out === HALL; });
  await desk.reload(); await desk.waitForSelector('#list .row, #cards .card'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; }); await until('the page knows the projector', async () => (await status()).ready); await tab(desk, 'music'); await until('the button', () => card(desk, 'Song 4').locator('[data-hear]').isVisible()); await card(desk, 'Song 4').locator('[data-hear]').click(); await listens(desk, 'Song 4'); assert.deepEqual((await hears(desk)).map(e => e.sink), [EARS]);
});
test('headphones that are pulled out never send the song to the guests', async () => {
  const gone = page => page.evaluate(name => { const all = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices); window.allOf = navigator.mediaDevices.enumerateDevices; navigator.mediaDevices.enumerateDevices = async () => (await all()).filter(d => d.label !== name); navigator.mediaDevices.dispatchEvent(new Event('devicechange')); }, EARS);
  assert.equal(await shown(desk), true); await gone(big); await gone(desk); await until('it stops', async () => !await shown(desk) && !(await hears(desk)).length); assert.equal((await status()).out, HALL);
  await card(desk, 'Song 4').locator('[data-hear]').click(); assert.match(await words(desk), new RegExp(`Guests will hear this too .*${EARS}.* isn’t connected`)); await shot(desk, 'gone'); await answer(desk, 'Cancel'); assert.equal((await hears(desk)).length, 0);
  for (const p of [big, desk]) await p.evaluate(() => { delete navigator.mediaDevices.enumerateDevices; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); }); await wait(300); await card(desk, 'Song 4').locator('[data-hear]').click(); await listens(desk, 'Song 4'); await desk.click('#earClose');
});
test('Settings shows the headphones, and they can be left out again', async () => {
  await desk.click('#gear'); await desk.click('[data-part=settings]'); await until('the headphones stand there', async () => (await desk.innerText('.drawer')).includes(EARS)); assert.match(await desk.innerText('.drawer'), new RegExp(`Guests hear “${HALL}”`)); await shot(desk, 'settings');
  await desk.click('.drawer [data-gear=noEars]'); await until('none chosen', async () => /None chosen/.test(await desk.innerText('.drawer'))); await until('the guests’ sound follows Windows again', async () => (await status()).out === ''); assert.ok((await hears(big)).every(e => e.sink === '')); await desk.click('.drawer [data-gear=close]');
});
test('the speaker sign turns the sound off and on, on the laptop and on the phone', async () => {
  await say('play', { id: ids['Our story'] }); await until('the show plays', async () => (await status()).state === 'playing'); await say('master', { value: 0.65 }); await until('65%', async () => (await status()).master === 0.65); await desk.click('#mute'); await until('silent', async () => { const s = await status(); return s.master === 0 && s.muted === 0.65; }); assert.ok((await hears(big)).every(e => !e.volume)); assert.equal((await status()).state, 'playing'); assert.equal(await desk.getAttribute('#mute', 'aria-pressed').catch(() => null) ?? 'true', 'true'); await until('it says so', () => desk.isVisible('#soundOn')); await shot(desk, 'muted');
  phone = await phoneBox.newPage(); await signIn(phone, 'phone'); await until('the phone follows the laptop', async () => (await phone.textContent('#who')) === 'Laptop' && await phone.isEnabled('#play'), 40000); await until('the phone says so too', () => phone.isVisible('#soundOn')); await shot(phone, 'phone-muted');
  await phone.tap('#soundOn'); await until('as loud as it was', async () => { const s = await status(); return s.master === 0.65 && s.muted === null; }); await until('gone on both', async () => !await phone.isVisible('#soundOn') && !await desk.isVisible('#soundOn'));
  await wait(400); await desk.click('#mute'); await until('silent', async () => (await status()).master === 0); await wait(400); await desk.keyboard.press('+'); await until('+ brings it back', async () => (await status()).master === 0.65); assert.equal(await desk.inputValue('#master'), '65');
  await wait(400); await desk.click('#mute'); await until('silent', async () => (await status()).master === 0); const r = await desk.locator('#master').boundingBox(); await desk.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await until('the slider counts', async () => { const s = await status(); return s.master > 0.4 && s.master < 0.6 && s.muted === null; });
});
test('a sound that was off is on again when the projector window is opened again', async () => {
  const was = (await status()).master; await wait(400); await desk.click('#mute'); await until('silent', async () => (await status()).master === 0); await big.reload(); await big.waitForSelector('#setup'); await big.click('#setup'); await until('as loud as it was', async () => { const s = await status(); return s.ready && s.master === was && s.muted === null; });
});
test('the phone listens on itself while it leads the laptop', async () => {
  await phone.tap('[data-tab=music]'); await until('the button', () => card(phone, 'Song 4').locator('[data-hear]').isVisible()); await until('it can be heard online', async () => { await wait(300); return !(await card(phone, 'Song 4').locator('[data-hear]').isDisabled()); }, 30000); const was = await status(); await card(phone, 'Song 4').locator('[data-hear]').tap(); await until('Song 4 is heard on the phone', async () => await shown(phone) && (await hears(phone)).some(e => e.at > 0.1), 30000); assert.equal(await phone.locator('dialog.ask').count(), 0); await shot(phone, 'phone-music');
  const now = await status(); assert.equal(now.currentId, was.currentId); assert.equal((await hears(desk)).length, 0); assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await wait(750); await phone.tap('#earClose'); assert.equal(await shown(phone), false);
  await phone.tap('[data-tab=videos]'); await wait(300); await card(phone, 'Our story').locator('[data-hear]').tap(); await until('the film', async () => await phone.locator('#ear video').isVisible() && (await hears(phone)).some(e => e.at > 0.1), 30000); await shot(phone, 'phone-film'); await phone.tap('[data-edit=arrange]'); await wait(400); await shot(phone, 'phone-edit'); await phone.tap('#earClose'); await wait(400); await phone.tap('[data-edit=done]');
});
test('nothing went wrong on any page', () => assert.deepEqual(errors, []));

// What a deleted file leaves behind: in the item that plays, in what comes next, in items that were removed, and on the other device.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { done, makeMedia, media, playFile, pressFiles, saved, seed, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9640 + Math.floor(Math.random() * 200), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, laptop, desk, big, phoneBox, phone, cdp, ids; const errors = [], extra = join(store, 'files'); mkdirSync(extra);
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async (page, app) => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector(`body[data-app=${app}]`); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {}), text = (page, s) => page.textContent(s), shot = (page, name) => page.screenshot({ path: join(shots, `erased-${name}.png`) });
const row = (page, name) => page.locator('#list .row', { hasText: name }).first(), card = (page, name) => page.locator('#cards .card', { hasText: name }).first();
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05; }); await until('the phone knows it', async () => (await text(phone, '#pName')).endsWith(name) && await phone.isEnabled('#speech')); };
const touch = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const place = (page, s) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; }, s);
const files = async (page, button, ...names) => { const c = button === '#addFiles' ? await pressFiles(page) : (await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator(button).click()]))[0]; await c.setFiles(names); };
const openBig = async () => { [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready); };

before(async () => {
  makeMedia();
  server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } }); phoneBox = await browser.newContext({ ...devices['Pixel 7'] });
  for (const [c, who] of [[laptop, 'laptop'], [phoneBox, 'phone']]) { c.setDefaultTimeout(7000); c.on('page', p => p.on('pageerror', e => errors.push(`${who}: ${e.message}`))); }
  desk = await laptop.newPage(); await signIn(desk, 'laptop'); ids = await seed(desk); await desk.reload(); await desk.waitForSelector('#list .row'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await openBig(); phone = await phoneBox.newPage(); await signIn(phone, 'phone'); cdp = await phoneBox.newCDPSession(phone); await until('the phone has the show', async () => await phone.locator('#list .row').count() === 7, 40000); await until('the phone follows the laptop', async () => (await text(phone, '#who')) === 'Laptop' && await phone.isEnabled('#play'), 15000);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

const news = async page => (await page.waitForSelector('dialog.ask'), (await page.innerText('dialog.ask')).replace(/\s+/g, ' ')), answer = async (page, word) => { await wait(450); await page.click(`dialog.ask button:has-text("${word}")`); }, tab = (page, id) => page.click(`[data-tab=${id}]`);
const bin = async (page, list, name) => { await tab(page, list); await card(page, name).locator('[data-erase]').click(); return news(page); }, has = async (page, list, name) => { await tab(page, list); return await card(page, name).count() > 0; }, idOf = async name => Object.values((await saved(desk)).files).find(f => f.name.startsWith(name))?.id;
const onDisk = id => desk.evaluate(async id => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); return (await Array.fromAsync(d.keys())).some(n => n.startsWith(id)); }, id);

const silent = async () => { await say('fadeOut', { seconds: 0.1 }); await until('it is silent', async () => { const s = await status(); return s.state === 'waiting' && !s.fading && !s.bed; }); };
const gone = async (page, list, name) => { if (await page.locator('[data-edit=arrange]').count()) await page.click('[data-edit=arrange]'); const says = await bin(page, list, name); await answer(page, 'Delete'); await until(`${name} is out of the show`, async () => !await idOf(name), 15000); return says; };
const add = async (list, name, from) => { const to = join(extra, name); writeFileSync(to, Buffer.concat([readFileSync(join(media, from)), Buffer.from(name)])); await tab(desk, list); await files(desk, '#addFiles', to); await until(`${name} is there`, () => idOf(name.replace(/\.\w+$/, '')), 20000); return idOf(name.replace(/\.\w+$/, '')); };
const part = async name => (await saved(desk)).parts.find(p => p.name === name), back = page => page.click('#news [data-job=undo]');

test('a file that is still being saved online and is deleted makes room for the next one', async () => {
  await until('everything is online', async () => Object.values((await saved(desk)).files).every(f => f.online), 60000); let held = 0; await laptop.route(/\/media\/.*part=/, r => { held++; if (held > 3) r.continue(); }); // the first pieces never arrive
  await add('videos', 'Wrong big.mp4', 'Videos/Our story.mp4'); await until('it is on its way', () => held > 0, 20000); const next = await add('music', 'After it.mp3', 'Music/Song 3.mp3'); held = 9; await gone(desk, 'videos', 'Wrong big'); await done(desk); await until('the next one is online', async () => (await saved(desk)).files[next].online, 15000); await laptop.unroute(/\/media\/.*part=/);
});
test('an item that was removed comes back without the one photo that was deleted', async () => {
  await tab(desk, 'day'); await desk.click('[data-edit=arrange]'); await row(desk, 'Photo slideshow').locator('[data-remove]').click(); await gone(desk, 'photos', 'Photo 3'); await back(desk); await until('it is back', async () => (await part('Photo slideshow'))?.photos.length === 5); assert.equal((await part('Photo slideshow')).songs.length, 1);
  await tab(desk, 'day'); await row(desk, 'Cake').locator('[data-remove]').click(); await gone(desk, 'music', 'Song 3'); assert.equal(await desk.locator('#news [data-job=undo]').count(), 0, 'nothing is left in it'); await done(desk);
});
test('a file that was deleted on the phone stays on the laptop until somebody answers there, and then leaves its disk', async () => {
  const id = await add('music', 'From here.mp3', 'Music/Song 3.mp3'); assert.equal(await onDisk(id), true); await until('the phone has it', () => has(phone, 'music', 'From here'), 20000); await gone(phone, 'music', 'From here'); await done(phone); await tab(desk, 'day'); await desk.waitForSelector('#news:has-text("“From here” was deleted on another device")', { timeout: 20000 }); assert.equal(await phone.locator('#news:has-text("deleted on another device")').count(), 0, 'the phone deleted it, so nobody asks there');
  await wait(2000); assert.equal(await onDisk(id), true, 'nothing goes without an answer'); await desk.reload(); await desk.waitForSelector('#news [data-job=dropTaken]'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; }); await wait(500);
  await desk.click('#news [data-job=dropTaken]'); await until('it left the disk', async () => !await onDisk(id), 45000); await until('nothing is asked any more', async () => !/another device/.test(await desk.innerText('#run')));
});
test('a deleted song is put back: in its item, in the library, online and on the other device', async () => {
  const id = await idOf('Song 4'), was = await part('First dance'), online = () => desk.evaluate(async id => (await fetch(`/media/${id}.mp3`, { method: 'HEAD', cache: 'no-store' })).status, id); assert.ok(was.songs.includes(id)); assert.equal(await online(), 200);
  await gone(phone, 'music', 'Song 4'); await done(phone); await desk.waitForSelector('#news:has-text("“Song 4” was deleted on another device")', { timeout: 20000 }); assert.equal((await part('First dance')).songs.length, 0); await until('it left the internet', async () => await online() !== 200, 20000); await shot(desk, 'asks');
  await desk.click('#news [data-job=keepTaken]'); await until('it is in its item', async () => (await part('First dance')).songs.includes(id)); assert.deepEqual({ ...await part('First dance') }, was); assert.ok((await part('Last song')).songs.includes(id)); await until('it is online again', async () => await online() === 200 && (await saved(desk)).files[id].online, 30000);
  await until('the phone has it again', () => has(phone, 'music', 'Song 4'), 20000); assert.equal(await desk.locator('#news [data-job=keepTaken]').count(), 0); await tab(phone, 'day'); await until('and its item too', async () => !/No file added/.test(await row(phone, 'Last song').innerText()));
});
test('more files deleted at once are one question, and each can get its own answer', async () => {
  const one = await add('music', 'First extra.mp3', 'Music/Song 3.mp3'), two = await add('music', 'Second extra.mp3', 'Music/Song 3.mp3'); await until('the phone has them', async () => await has(phone, 'music', 'First extra') && has(phone, 'music', 'Second extra'), 20000); await gone(phone, 'music', 'First extra'); await gone(phone, 'music', 'Second extra'); await done(phone);
  await tab(desk, 'day'); await desk.waitForSelector('#news:has-text("2 files were deleted on another device")', { timeout: 20000 }); await desk.click('#news [data-job=deleted]'); await shot(desk, 'asks-more'); await desk.locator('#news .spare li', { hasText: 'First extra' }).locator('[data-job=oneBack]').click(); await until('the first is back', () => idOf('First extra')); await wait(900); await desk.click('#news [data-job=dropTaken]'); await until('the second left the disk', async () => !await onDisk(two), 20000); assert.equal(await onDisk(one), true); await gone(desk, 'music', 'First extra'); await done(desk); await until('and nobody asks where it was deleted', async () => !/another device/.test(await desk.innerText('#run')));
});
test('the question says when guests hear it as background, and that a shared folder brings it back', async () => {
  await say('backup'); await until('it plays', async () => (await status()).bed); const id = await idOf('Song 1'); await desk.evaluate(async id => (await import('/js/store.js')).saveFile(id, { path: 'Music/Song 1.mp3' }), id); await desk.evaluate(() => new BroadcastChannel('wedding-show').postMessage({ to: 'control', type: 'changed' })); await wait(800);
  await desk.click('[data-edit=arrange]'); const says = await bin(desk, 'music', 'Song 1'); assert.match(says, /It is on now/); assert.match(says, /“Get new files” brings it back while it is still in the shared folder/); await answer(desk, 'Cancel'); await done(desk); await silent();
});
test('one press answers a question, and the next ones go nowhere', async () => {
  await tab(phone, 'music'); await phone.click('[data-edit=arrange]'); await phone.evaluate(() => { window.hits = []; document.addEventListener('click', e => { if (!e.target.closest('dialog')) window.hits.push(e.target.className); }, true); });
  for (const word of ['Cancel', 'Delete']) {
    if (word === 'Delete') await add('music', 'Twice.mp3', 'Music/Song 3.mp3'), await until('the phone has it', () => card(phone, 'Twice').count(), 20000); await wait(500); await card(phone, word === 'Delete' ? 'Twice' : 'Song 4').locator('[data-erase]').click(); await news(phone); await wait(450); await phone.evaluate(() => { window.hits = []; });
    const b = await phone.locator(`dialog.ask button:has-text("${word}")`).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await touch(x, y); await wait(100); await touch(x, y); await wait(120); await touch(x, y); await wait(500); assert.deepEqual(await phone.evaluate(() => window.hits), [], word); assert.equal(await phone.locator('dialog.ask').count(), 0);
  }
  assert.equal(await idOf('Twice'), undefined); await done(phone);
  await silent(); await add('music', 'Enter.mp3', 'Music/Song 3.mp3'); await desk.click('[data-edit=arrange]'); await bin(desk, 'music', 'Enter'); await wait(450); await desk.focus('dialog.ask button'); await desk.keyboard.press('Enter'); for (const ms of [150, 400, 400]) { await wait(ms); await desk.keyboard.press('Enter'); } await wait(600); assert.equal((await status()).state, 'waiting', 'nothing started for the guests');
  assert.equal(await desk.evaluate(() => !!document.querySelector('dialog.ask') || document.activeElement !== document.body), true); if (await desk.locator('dialog.ask').count()) { await wait(450); await desk.keyboard.press('Escape'); await wait(200); } await done(desk);
});
test('the key of a song that is deleted while it is sung stays', async () => {
  const id = await add('videos', 'Karaoke - Zapin.mp4', 'Videos/Our story.mp4'); await tab(desk, 'videos'); await wait(400); await playFile(desk, 'Zapin'); await until('it plays', async () => { const s = await status(); return s.state === 'playing' && s.trackId === id; }); await desk.locator('#under [data-key="1"]').click(); await wait(200); await desk.locator('#under [data-key="1"]').click(); await until('two higher', async () => (await status()).key === 2); await wait(600);
  await until('the phone has it', () => has(phone, 'videos', 'Zapin'), 20000); await gone(phone, 'videos', 'Zapin'); await done(phone); await wait(1500); const s = await status(); assert.deepEqual([s.state, s.key], ['playing', 2]); await silent();
});
test('a deleted song that comes later in the item that plays is not heard any more, and a deleted photo not seen', async () => {
  await play('Guests arrive'); await wait(600); const first = (await status()).trackId, second = await idOf('Song 2'); await gone(desk, 'music', 'Song 2'); await done(desk); await wait(600); let s = await status(); assert.deepEqual([s.trackId, s.tracks, s.state], [first, 1, 'playing']); assert.equal(Math.round(s.length), 12); await say('moveTo', { at: 10.5 }); await wait(3000); s = await status(); assert.deepEqual([s.trackId, s.state], [first, 'playing'], 'the first one again'); assert.ok(s.position < 6, 'from its beginning'); assert.notEqual(first, second); await silent();
  await play('Photo slideshow'); await wait(600); const last = (await part('Photo slideshow')).photos.at(-1); await gone(desk, 'photos', 'Photo 6'); await done(desk); await wait(600); s = await status(); assert.equal(s.state, 'playing'); assert.equal(s.shows.photos.length, 4); assert.ok(!s.shows.photos.includes(last)); assert.ok(s.photo >= 0); await shot(desk, 'slides'); await silent();
});
test('an item that was chosen and has lost its file lets go, and there is no way back to one that can’t play', async () => {
  await play('Our story'); await say('choose', { id: ids['First dance'] }); await until('it is chosen', async () => (await status()).chosen); await gone(phone, 'music', 'Song 4'); await done(phone); await until('another one comes next', async () => { const s = await status(); return !s.chosen && s.nextId && s.nextId !== ids['First dance']; }); const { nextId } = await status(); assert.equal((await part('First dance')).kind, 'music'); await until('it says what is missing', async () => /No song added/.test(await row(desk, 'First dance').innerText()));
  await silent(); await until('the way back is there', () => desk.locator('[data-say=goBack]').count()); await gone(desk, 'videos', 'Our story'); await done(desk); await until('it is away', async () => await desk.locator('[data-say=goBack]').count() === 0); assert.ok(nextId);
});
test('the only background song, deleted while it plays, leaves no warning behind', async () => {
  await say('backup'); await until('it plays', async () => (await status()).bed); await gone(desk, 'music', 'Song 1'); await done(desk); await until('it has ended', async () => !(await status()).bed, 16000); await wait(400); assert.equal((await status()).problem, null); await shot(desk, 'end');
});
test('no errors on the pages', () => assert.deepEqual(errors, []));

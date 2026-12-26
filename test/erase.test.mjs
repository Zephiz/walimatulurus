// Delete on a single file in the lists: on the laptop, on the phone, while it is used and while it plays.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { done, makeMedia, media, openItem, pressFiles, saveItem, saved, seed, shots, slide } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9400 + Math.floor(Math.random() * 200), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, laptop, desk, big, phoneBox, phone, cdp, ids; const errors = [], extra = join(store, 'files'); mkdirSync(extra);
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async (page, app) => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector(`body[data-app=${app}]`); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {}), text = (page, s) => page.textContent(s), shot = (page, name) => page.screenshot({ path: join(shots, `erase-${name}.png`) });
const row = (page, name) => page.locator('#list .row', { hasText: name }).first(), card = (page, name) => page.locator('#cards .card', { hasText: name }).first();
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05; }); await until('the phone knows it', async () => (await text(phone, '#pName')).endsWith(name) && await phone.isEnabled('#speech')); };
const touch = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const place = (page, s) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; }, s);
const files = async (page, button, ...names) => { const c = button === '#addFiles' ? await pressFiles(page) : (await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator(button).click()]))[0]; await c.setFiles(names); };
const openBig = async () => { [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready); };

before(async () => {
  makeMedia(); copyFileSync(join(media, 'Videos/Thank you.mp4'), join(extra, 'Karaoke - Zapin.mp4')); copyFileSync(join(media, 'Music/Song 4.mp3'), join(extra, 'Long song.mp3'));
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

test('the button is only there while the list is being changed, and never while the show is locked', async () => {
  for (const p of [desk, phone]) { await tab(p, 'music'); assert.equal(await p.locator('[data-erase]').count(), 0); await p.click('[data-edit=arrange]'); assert.equal(await p.locator('[data-erase]').count(), 4); await shot(p, p === desk ? 'laptop' : 'phone'); await tab(p, 'day'); await p.locator('#list .row [data-open]').last().click(); await p.waitForSelector('body[data-mode=edit]'); await tab(p, 'music'); assert.equal(await card(p, 'Song 1').isVisible(), true); assert.equal(await p.locator('[data-erase]').count(), 0, 'not in an open item'); await p.click('[data-edit=back]'); await done(p); }
  await desk.click('#lock'); await until('it is locked on the phone', async () => !await phone.isVisible('[data-edit=arrange]')); assert.equal(await desk.locator('[data-erase]').count(), 0); await desk.click('#lock'); await answer(desk, 'Unlock'); await until('unlocked', () => phone.isVisible('[data-edit=arrange]'));
});
test('a file that nothing uses: Cancel keeps it, Delete takes it away on both devices and from the disk', async () => {
  copyFileSync(join(media, 'Music/Song 1.mp3'), join(extra, 'Wrong song.mp3')); await tab(desk, 'photos'); const { appendFileSync } = await import('node:fs'); appendFileSync(join(extra, 'Wrong song.mp3'), 'x'); await files(desk, '#addFiles', join(extra, 'Wrong song.mp3')); await until('it is on the phone', () => has(phone, 'music', 'Wrong song'), 20000); const id = await idOf('Wrong song'); assert.equal(await onDisk(id), true);
  await desk.click('[data-edit=arrange]'); const says = await bin(desk, 'music', 'Wrong song'); assert.match(says, /Delete “Wrong song\.mp3”\?/); assert.match(says, /Here, online and on every device/); assert.doesNotMatch(says, /used in|on now/); await shot(desk, 'ask'); await answer(desk, 'Cancel'); assert.equal(await has(desk, 'music', 'Wrong song'), true);
  await bin(desk, 'music', 'Wrong song'); await answer(desk, 'Delete'); await until('it is away', async () => !await has(desk, 'music', 'Wrong song')); await until('also on the phone', async () => !await has(phone, 'music', 'Wrong song'), 15000); await until('and from the disk', async () => !await onDisk(id)); assert.equal((await saved(desk)).parts.length, 7); await done(desk);
});
test('a file that an item uses: it says where, the item stays and says what it misses', async () => {
  await phone.click('[data-edit=arrange]'); const says = await bin(phone, 'music', 'Song 3'); assert.match(says, /Still used in “Cake”/); await shot(phone, 'used'); await answer(phone, 'Delete'); await done(phone); for (const p of [phone, desk]) await tab(p, 'day'), await until('the item says it', async () => /No file added/.test(await row(p, 'Cake').innerText()), 15000); await shot(phone, 'after');
  await say('play', { id: ids['Our story'] }); await until('it plays', async () => (await status()).currentId === ids['Our story']); await until('Next passes the empty item over', async () => (await status()).nextId === ids['Photo slideshow']);
});
test('one photo of a slideshow, and a song with a picture', async () => {
  await desk.click('[data-edit=arrange]'); assert.match(await bin(desk, 'photos', 'Photo 1'), /Still used in “Photo slideshow”, “First dance”/); await answer(desk, 'Delete'); await until('both changed', async () => { const { parts } = await saved(desk), p = n => parts.find(x => x.name === n); return p('Photo slideshow').photos.length === 5 && !p('First dance').picture && p('First dance').songs.length === 1; }); await done(desk);
});
test('the file that plays: it says so, the guests hear it to the end, and only then it leaves the disk', async () => {
  await play('Photo slideshow'); const id = await idOf('Song 2'); await desk.click('[data-edit=arrange]'); assert.match(await bin(desk, 'music', 'Song 2'), /It is on now.*Still used in “Guests arrive”, “Photo slideshow”/); await answer(desk, 'Delete'); await wait(1500); let s = await status(); assert.equal(s.state, 'playing'); const { position } = s; await wait(1200); s = await status(); assert.ok(s.position > position + 0.8, 'it goes on'); assert.equal(await onDisk(id), true);
  await shot(desk, 'playing-gone'); await shot(phone, 'playing-gone-phone'); await done(desk); await say('fadeOut', { seconds: 0.2 }); await until('it is over', async () => (await status()).state === 'waiting' && !(await status()).fading); await play('Last song'); await until('the file is gone from the disk', async () => { await desk.evaluate(() => 0); return !await onDisk(id); }, 45000);
  const { parts } = await saved(desk), p = parts.find(x => x.name === 'Photo slideshow'); assert.deepEqual([p.kind, p.photos.length, p.songs.length], ['photos', 5, 0]);
});
test('a video of the lists that plays, deleted on the phone, and the video of an item', async () => {
  await say('fadeOut', { seconds: 0.1 }); await until('it is silent', async () => { const s = await status(); return s.state === 'waiting' && !s.fading && !s.justEnded; }); await tab(desk, 'videos'); await card(desk, 'Our story').locator('.press:not(.hear)').click(); await until('it plays', async () => { const s = await status(); return s.state === 'playing' && s.currentId.startsWith('file:'); }); await phone.click('[data-edit=arrange]'); const says = await bin(phone, 'videos', 'Our story'); assert.match(says, /It is on now/); await answer(phone, 'Delete'); await done(phone); await wait(1500);
  const s = await status(); assert.equal(s.state, 'playing'); await shot(desk, 'pick-gone'); await shot(phone, 'pick-gone-phone'); await say('fadeOut', { seconds: 0.1 }); await tab(desk, 'day'); await until('the item says it', async () => /No file added/.test(await row(desk, 'Our story').innerText()), 15000); assert.equal((await saved(desk)).parts.length, 7);
});
test('the only song of the background', async () => {
  await desk.click('[data-edit=arrange]'); assert.match(await bin(desk, 'music', 'Song 1'), /Still used in “Guests arrive”, “Background 1”/); await answer(desk, 'Delete'); await until('it is out of both', async () => { const s = await saved(desk); return !s.backgrounds[0].songs.length && !s.parts[0].songs.length; }); await done(desk); await wait(1000); await shot(desk, 'end');
});
test('no errors on the pages', () => assert.deepEqual(errors, []));

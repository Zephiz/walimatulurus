// What the laptop does by itself: files that came online on a phone are copied onto it, and new files in the shared folder come into the lists. A folder inside the browser stands in for Google Drive.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { done, makeMedia, media, saved, seed, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9100 + Math.floor(Math.random() * 200), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, laptop, desk, phoneBox, phone; const errors = [], extra = join(store, 'files'); mkdirSync(extra);
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(100); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async (page, app) => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector(`body[data-app=${app}]`); };
const tab = (page, id) => page.click(`[data-tab=${id}]`), card = (page, name) => page.locator('#cards .card', { hasText: name }).first(), pick = async (page, button, ...names) => { const [c] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator(button).click()]); await c.setFiles(names); };
const fileOf = async name => Object.values((await saved(desk)).files).find(f => f.name.startsWith(name)), has = async (page, list, name) => { if (await page.getAttribute('body', 'data-list') !== 'files' || await page.getAttribute(`[data-tab=${list}]`, 'aria-selected') !== 'true') await tab(page, list); return await card(page, name).count() > 0; };
const onDisk = id => desk.evaluate(async id => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); return (await Array.fromAsync(d.keys())).some(n => n.startsWith(`${id}.`) && !n.endsWith('.part')); }, id), here = async name => { const f = await fileOf(name); return !!f && await onDisk(f.id); };
const drive = () => desk.evaluate(async () => { const out = [], walk = async (d, before) => { for await (const [name, h] of d.entries()) if (h.kind === 'directory') await walk(h, `${before}${name}/`); else out.push(before + name); }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('drive', { create: true }), ''); return out.sort(); });
const put = async (path, from, part = 1) => { const b = readFileSync(from.startsWith('/') ? from : join(media, from)); await desk.evaluate(async ([path, data]) => { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('drive', { create: true }); for (const step of path.split('/').slice(0, -1)) d = await d.getDirectoryHandle(step, { create: true }); const w = await (await d.getFileHandle(path.split('/').at(-1), { create: true })).createWritable(); await w.write(Uint8Array.from(atob(data), c => c.charCodeAt(0))); await w.close(); }, [path, b.subarray(0, Math.round(b.length * part)).toString('base64')]); };
const nudge = () => desk.evaluate(() => dispatchEvent(new Event('focus'))), soon = async (what, fn, ms = 25000) => until(what, async () => { await nudge(); await wait(900); return fn(); }, ms), later = minutes => desk.evaluate(ms => { const real = Date.now; Date.now = () => real() + ms; }, minutes * 60000); // somebody comes back to the window, so it looks at once
const spoken = () => desk.evaluate(() => [document.querySelector('#news')?.innerText || '', document.querySelector('#warn')?.innerText || ''].join(' ').trim());

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } }); phoneBox = await browser.newContext({ ...devices['Pixel 7'] });
  for (const [c, who] of [[laptop, 'laptop'], [phoneBox, 'phone']]) { c.setDefaultTimeout(7000); c.on('page', p => p.on('pageerror', e => errors.push(`${who}: ${e.message}`))); }
  await laptop.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('drive', { create: true }); });
  // The show is made on another laptop, so everything is online and nothing is on this one.
  const other = await browser.newContext({ viewport: { width: 1366, height: 768 } }), first = await other.newPage(); await signIn(first, 'laptop'); await seed(first); await first.reload(); await first.waitForSelector('#list .row'); await until('everything is online', async () => { const f = Object.values((await saved(first)).files); return f.length > 11 && f.every(x => x.online); }, 60000); await wait(1500); await other.close();
  phone = await phoneBox.newPage(); await signIn(phone, 'phone'); desk = await laptop.newPage(); await signIn(desk, 'laptop'); await until('both have the show', async () => await phone.locator('#list .row').count() === 7 && await desk.locator('#list .row').count() === 7, 40000);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('a laptop that never downloaded the show copies nothing by itself', async () => {
  await wait(6500); assert.equal(await here('Song 1'), false); assert.deepEqual(await drive(), []);
});
test('“Download all” puts everything on the laptop and in the folder', async () => {
  await desk.click('#offlineKey'); await desk.click('.drawer [data-gear=download]'); await until('everything is here', async () => (await Promise.all(['Song 1', 'Song 4', 'Our story', 'Photo 6'].map(here))).every(Boolean) && (await drive()).length >= 12, 60000); await desk.click('.drawer [data-gear=close]'); await until('it is quiet', async () => !/Downloading|Saving/.test(await spoken()));
});
test('after that a song that a phone adds is on the laptop and in the folder a moment later, and nothing is said', async () => {
  await tab(phone, 'music'); const b = readFileSync(join(media, 'Music/Song 2.mp3')); writeFileSync(join(extra, 'New one.mp3'), Buffer.concat([b, b.subarray(2000)])); await pick(phone, '#addFiles', join(extra, 'New one.mp3')); let said = ''; await until('it is on the laptop', async () => { said ||= (await spoken()).match(/.*New one.*/)?.[0] || ''; return here('New one'); }, 30000); await until('and in the folder', async () => (await drive()).includes('Music/New one.mp3'), 15000); assert.equal(said, '', 'nobody is told about it'); assert.equal(await has(desk, 'music', 'New one'), true); assert.match(await card(desk, 'New one').innerText(), /Not in the day/);
});
test('a file that somebody puts in the folder comes into its list, on the phone too', async () => {
  const b = readFileSync(join(media, 'Music/Song 1.mp3')); writeFileSync(join(extra, 'Drive song.mp3'), Buffer.concat([b, b.subarray(3000)])); await nudge(); await wait(1200);
  await put('Music/Drive song.mp3', join(extra, 'Drive song.mp3')); await soon('it is in Music', () => has(desk, 'music', 'Drive song')); const f = await fileOf('Drive song'); assert.equal(f.path, 'Music/Drive song.mp3'); assert.equal(await here('Drive song'), true); assert.equal((await saved(desk)).parts.length, 7, 'it stands in the list, not in the day'); await until('on the phone', () => has(phone, 'music', 'Drive song'), 20000); await desk.screenshot({ path: join(shots, 'keep-up-list.png') });
  await put('Karaoke/Sing along.mp4', 'Videos/Thank you.mp4').then(() => put('Karaoke/Sing along.mp4', 'Videos/Thank you.mp4')); // the same film as one of the show: it isn't there twice
  const film = join(extra, 'Zapin.mp4'); writeFileSync(film, Buffer.concat([readFileSync(join(media, 'Videos/Thank you.mp4')), Buffer.from([0, 0, 0, 12, 0x66, 0x72, 0x65, 0x65, 1, 2, 3, 4])])); await put('Karaoke/Zapin.mp4', film); await soon('a video in the folder Karaoke is karaoke', () => has(desk, 'karaoke', 'Zapin'));
});
test('a file that is still on its way into the folder is only taken when it is whole', async () => {
  const b = readFileSync(join(media, 'Music/Song 4.mp3')), whole = join(extra, 'Long song.mp3'); writeFileSync(whole, Buffer.concat([b, b.subarray(1000)])); for (const part of [0.3, 0.5, 0.7]) { await put('Music/Long song.mp3', whole, part); await nudge(); await wait(1500); assert.equal(await fileOf('Long song'), undefined); }
  await put('Music/Long song.mp3', whole); await soon('it is there', () => fileOf('Long song')); assert.equal((await fileOf('Long song')).size, readFileSync(whole).length); assert.doesNotMatch(await spoken(), /Long song/);
});
test('a file that was deleted from the show doesn’t come back by itself', async () => {
  await tab(desk, 'music'); await desk.click('[data-edit=arrange]'); await card(desk, 'Drive song').locator('[data-erase]').click(); await desk.waitForSelector('dialog.ask'); await wait(450); await desk.locator('dialog.ask button').first().click(); await until('it is gone', async () => !await fileOf('Drive song')); await done(desk); assert.ok((await drive()).includes('Music/Drive song.mp3'), 'it stays in the folder'); for (let i = 0; i < 4; i++) { await nudge(); await wait(1500); } assert.equal(await fileOf('Drive song'), undefined);
  await desk.reload(); await desk.waitForSelector('body[data-app=laptop]'); for (let i = 0; i < 4; i++) { await wait(1500); await nudge(); } assert.equal(await fileOf('Drive song'), undefined, 'also after the page was opened again');
});
test('while the show is locked files are copied, but nothing new comes into the lists', async () => {
  const b = readFileSync(join(media, 'Music/Song 1.mp3')); writeFileSync(join(extra, 'Late song.mp3'), Buffer.concat([b, b.subarray(5000)])); await desk.click('#lock'); await until('locked', async () => (await saved(desk)).lock); await put('Music/Late song.mp3', join(extra, 'Late song.mp3')); for (let i = 0; i < 5; i++) { await nudge(); await wait(1200); } assert.equal(await fileOf('Late song'), undefined);
  await desk.click('#lock'); await desk.waitForSelector('dialog.ask'); await wait(450); await desk.click('dialog.ask button:has-text("Unlock")'); await until('unlocked', async () => !(await saved(desk)).lock); await soon('now it comes', () => fileOf('Late song'));
});
test('a broken file in the folder is told once, with its reason, and stops nothing', async () => {
  const b = readFileSync(join(media, 'Videos/Our story.mp4')); writeFileSync(join(extra, 'Broken film.mp4'), b.subarray(0, b.length / 3)); await put('Videos/Broken film.mp4', join(extra, 'Broken film.mp4')); for (let i = 0; i < 5; i++) { await nudge(); await wait(1200); } assert.doesNotMatch(await spoken(), /Broken film/, 'it may still be on its way');
  await later(4); await soon('it is told', async () => /Broken film/.test(await spoken())); await desk.screenshot({ path: join(shots, 'keep-up-broken.png') }); const ok = desk.locator('#news [data-job=seen], #news button').last(); await ok.click(); await until('it is read', async () => !/Broken film/.test(await spoken())); await later(8); for (let i = 0; i < 3; i++) { await nudge(); await wait(1200); } assert.doesNotMatch(await spoken(), /Broken film/, 'not a second time');
});
test('when the browser asks for the folder again, Checks says that new files don’t come in', async () => {
  await laptop.addInitScript(() => { FileSystemDirectoryHandle.prototype.queryPermission = async () => 'prompt'; }); await desk.reload(); await desk.waitForSelector('body[data-app=laptop]'); await desk.click('#gear'); await until('it stands there', async () => /New files in “drive” don’t come in yet/.test(await desk.innerText('.drawer')), 15000); await desk.click('.drawer [data-gear=close]');
  await put('Music/Not yet.mp3', join(extra, 'New one.mp3')); for (let i = 0; i < 4; i++) { await nudge(); await wait(1000); } assert.equal(await fileOf('Not yet'), undefined);
});
test('nothing went wrong on any page', () => assert.deepEqual(errors, []));

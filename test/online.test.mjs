// The online version with a real phone page and a real laptop page, against the local copy of the Cloudflare part.
// Run it with: npm run test:online (it starts "wrangler dev" by itself, with its own empty storage).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeMedia, media, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 8800 + Math.floor(Math.random() * 900), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-'));
const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, phone, desk, big, laptop, phoneBox; const errors = [];
const until = async (what, fn, ms = 15000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 150)); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const watchErrors = (context, who) => context.on('page', p => { p.on('pageerror', e => errors.push(`${who}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/status of 40[134]|net::ERR_|WebSocket/.test(m.text())) errors.push(`${who}: ${m.text()}`); }); });
const signIn = async page => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector('body[data-app]'); };
const status = () => desk.evaluate(() => window.st || {}), say = (order, extra = {}) => desk.evaluate(([order, extra]) => window.line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const listen = () => desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
const shot = (page, name) => page.screenshot({ path: join(shots, `${name}.png`) });

before(async () => {
  makeMedia();
  server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', store], { stdio: 'ignore', detached: true });
  await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
  phoneBox = await browser.newContext({ ...devices['Pixel 7'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  for (const [c, who] of [[phoneBox, 'phone'], [laptop, 'laptop']]) { c.setDefaultTimeout(8000); watchErrors(c, who); }
  phone = await phoneBox.newPage(); await signIn(phone);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('a phone alone adds a video, songs and photos, and they are saved online', async () => {
  assert.equal(await phone.evaluate(() => document.body.dataset.app), 'phone');
  await phone.click('[data-go=prepare]');
  await phone.setInputFiles('#pick', ['Videos/Our story.mp4', 'Music/Song 1.mp3', 'Music/Song 3.mp3', 'Photos/Photo 1.jpg', 'Photos/Photo 2.jpg'].map(f => join(media, f)));
  await until('the parts are there', async () => await phone.locator('#pBefore [data-row], #pAfter [data-row]').count() === 4);
  await until('nothing is still sending', () => phone.evaluate(() => !document.querySelector('#news').textContent.includes('Uploading')));
  await shot(phone, 'phone-prepare');
  assert.match(await phone.textContent('#prepare'), /Ready/);
});

test('the phone watches a video that is only online', async () => {
  await phone.locator('[data-row] [data-open]', { hasText: 'Our story' }).click(); await phone.waitForTimeout(600);
  const video = phone.locator('#edit video'); await video.evaluate(v => { v.muted = true; return v.play(); });
  await until('it plays', () => video.evaluate(v => v.currentTime > 0.5 && v.videoWidth === 1280));
  await shot(phone, 'phone-edit'); await phone.click('#edit [data-close]');
});

test('without a laptop the phone plays the show itself', async () => {
  await phone.click('nav [data-go=show]'); await until('it can play', () => phone.locator('#main .big').isEnabled()); assert.equal(await phone.textContent('#cap'), 'On this phone'); assert.match(await phone.textContent('#line'), /The laptop isn’t connected/);
  await phone.locator('#list .pick', { hasText: 'Our story' }).click(); await until('Our story', async () => /Our story/.test(await phone.textContent('#main .big'))); await phone.click('#main .big');
  await until('the film is seen on the phone', () => phone.evaluate(() => [...document.querySelectorAll('#own .slot.on video')].some(v => !v.paused && v.currentTime > 0.5))); await phone.click('[data-auto]'); await shot(phone, 'phone-alone');
});

test('the laptop gets everything by itself and streams it', async () => {
  desk = await laptop.newPage(); await signIn(desk);
  await until('four parts on the laptop', async () => await desk.locator('#pBefore [data-row], #pAfter [data-row]').count() === 4 || (await desk.click('[data-go=prepare]'), false));
  await until('the button to download', () => desk.locator('[data-job=download]').isEnabled());
  await shot(desk, 'laptop-streams');
  await desk.click('[data-go=show]'); await listen();
  [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('.key.main')]); await big.waitForSelector('#setup'); await big.click('#setup');
  await until('the big screen is ready', async () => (await status()).ready);
});

test('the phone presses Play and Pause, and the big screen follows', async () => {
  await phone.click('[data-go=show]'); 
  // It played by itself until now, so it changes over only when somebody asks for it.
  await until('it says that the laptop is on', () => phone.locator('#line [data-side=laptop]').count()); assert.equal((await status()).state, 'waiting'); assert.equal((await status()).autoplay, false); await phone.click('#line [data-side=laptop]');
  await until('the phone follows the laptop', async () => !/On this phone/.test(await phone.textContent('#cap'))); await phone.waitForTimeout(1500); assert.equal(await phone.evaluate(() => [...document.querySelectorAll('#own video')].filter(v => !v.paused).length), 0); assert.equal(await phone.getAttribute('[data-auto]', 'aria-pressed'), 'false');
  await until('Play can be pressed', () => phone.locator('#main .big').isEnabled()); await phone.click('#main .big');
  await until('it plays from the internet', async () => { const s = await status(); return s.state === 'playing' && s.position > 0.7; });
  await until('the phone says Pause', async () => /Pause/.test(await phone.textContent('#main .big')));
  await until('the phone shows the guests’ picture', () => phone.locator('#seen').count()); await shot(phone, 'phone-playing');
  await phone.click('#main .big'); await until('paused', async () => (await status()).state === 'paused'); await shot(phone, 'phone-paused'); await new Promise(ok => setTimeout(ok, 700)); // a double press counts as one
  await phone.click('#main .big'); await until('playing', async () => (await status()).state === 'playing');
  await phone.click('[data-order=fadeOut]'); await until('stopped', async () => (await status()).state === 'waiting');
});

test('Download all puts every file on the laptop, and it plays without internet', async () => {
  await desk.click('[data-go=prepare]'); await desk.click('[data-job=download]');
  await until('all on the laptop', async () => /On this laptop and online/.test(await desk.textContent('#folder')), 30000); await shot(desk, 'laptop-downloaded');
  await until('the app is ready without internet', () => desk.evaluate(async () => !!navigator.serviceWorker.controller && !!await (await caches.open('wedding-show-version')).match('/__now')));
  await laptop.setOffline(true); await desk.reload(); await desk.waitForSelector('body[data-app]'); await listen();
  await say('play', { id: await desk.evaluate(async () => (await (await import('/js/store.js')).loadShow()).parts[0].id) });
  await until('it plays without internet', async () => { const s = await status(); return s.state === 'playing' && s.position > 0.7; });
  assert.ok(await big.evaluate(() => [...document.querySelectorAll('video,audio')].some(m => m.src.startsWith('blob:') && !m.paused)));
});

test('changes made on both while the laptop was offline are kept', async () => {
  await desk.click('[data-go=prepare]'); await desk.locator('[data-row] [data-open]').first().click(); await desk.fill('#eNote', 'Lights down first'); await desk.waitForTimeout(500);
  await phone.click('[data-go=prepare]'); await phone.setInputFiles('#pick', [join(media, 'Music/Song 4.mp3')]); await phone.click('#edit [data-close]'); // one new file opens by itself
  await until('five parts on the phone', async () => await phone.locator('#pBefore [data-row], #pAfter [data-row]').count() === 5);
  await laptop.setOffline(false);
  await until('five parts on the laptop', async () => (await desk.evaluate(async () => (await (await import('/js/store.js')).loadShow()).parts.length)) === 5, 30000);
  await until('the note is on the phone', async () => /Lights down first/.test(await phone.textContent('#prepare')));
  assert.ok(await desk.evaluate(async () => (await (await import('/js/store.js')).loadShow()).parts.some(p => p.note === 'Lights down first')));
});

test('a file added on the laptop goes online by itself', async () => {
  await desk.click('[data-go=show]'); await until('waiting', async () => { if ((await status()).state !== 'waiting') await desk.keyboard.press('f'); return (await status()).state === 'waiting'; });
  await desk.click('[data-go=prepare]'); await desk.setInputFiles('#pick', [join(media, 'Videos/Thank you.mp4')]);
  await until('the phone sees it, saved online', async () => { const row = phone.locator('[data-row]', { hasText: 'Thank you' }); return await row.count() && /Ready/.test(await row.first().textContent()); }, 30000);
  assert.deepEqual(errors, []);
});

test('the phone adds a song to a part that is there already, and the laptop gets it', async () => {
  const row = phone.locator('[data-row]', { hasText: 'Photo slideshow' }).first(); await row.locator('[data-open]').click();
  const [pick] = await Promise.all([phone.waitForEvent('filechooser', { timeout: 5000 }), phone.locator('[data-add^="audio"]').first().click()]); await pick.setFiles([join(media, 'Music/Song 2.mp3')]);
  await until('the song is in the slideshow on the laptop', async () => desk.evaluate(async () => { const s = await (await import('/js/store.js')).loadShow(); return s.parts.some(p => p.kind === 'photos' && p.songs.some(id => s.files[id]?.name === 'Song 2.mp3')); }), 30000);
  assert.deepEqual(errors, []);
});

test('a second song on the phone: the bar stays, and the buttons below work', async () => {
  await phone.click('#edit [data-close]'); await phone.locator('[data-row]', { hasText: 'Song 3' }).first().locator('[data-open]').click(); await phone.waitForSelector('#edit .wave'); const [pick] = await Promise.all([phone.waitForEvent('filechooser', { timeout: 5000 }), phone.locator('#edit [data-add^="audio"]').first().click()]); await pick.setFiles([join(media, 'Music/Song 4.mp3')]);
  await until('two songs on the bar', async () => await phone.locator('#edit .wave .ticks b').count() === 2); await phone.click('#edit [data-step=end][data-by="-1"]'); await phone.click('#edit [data-step=start][data-by="1"]'); await phone.click('#edit [data-step=fadeOut][data-by="1"]'); await until('the laptop has it', async () => desk.evaluate(async () => { const s = await (await import('/js/store.js')).loadShow(); return s.parts.some(p => p.songs.length === 2 && p.start === 1 && Math.round(p.end) === 29 && p.fadeOut === 4); }), 20000); await phone.click('#edit [data-drop=songs][data-at="1"]'); await until('one song again', async () => await phone.locator('#edit .chip').count() === 1); await phone.click('#edit [data-step=start][data-by="-1"]'); await phone.click('#edit [data-step=fadeOut][data-by="-1"]'); assert.deepEqual(errors, []);
});

// ---- the lists, the switches and the key, from the phone ----
const saved = () => desk.evaluate(async () => (await import('/js/store.js')).loadShow());
test('a karaoke video added on the phone comes in the Karaoke list of both, and not in the day', async () => {
  if (await phone.locator('#edit [data-close]').isVisible()) await phone.click('#edit [data-close]');
  await phone.click('#pTabs [data-list=karaoke]'); const parts = (await saved()).parts.length, film = readFileSync(join(media, 'Videos/Thank you.mp4'));
  const [chooser] = await Promise.all([phone.waitForEvent('filechooser'), phone.click('#drop [data-add]')]); await chooser.setFiles([{ name: 'Dia karaoke.mp4', mimeType: 'video/mp4', buffer: Buffer.concat([film, Buffer.from('words')]) }]);
  await until('it is in the list on the phone', async () => await phone.locator('#pLib .card').count() === 1); await until('the laptop has it as karaoke', async () => { const s = await saved(); return s.parts.length === parts && Object.values(s.files).some(f => f.karaoke && f.name === 'Dia karaoke.mp4'); }, 30000);
  await phone.waitForTimeout(1500); assert.equal(await phone.locator('#pLib .card').count(), 1, 'it stays there');
});
test('the phone searches a song, plays it, changes its key, and shows a photo over it', async () => {
  await desk.click('[data-go=show]'); await phone.click('nav [data-go=show]'); await phone.click('#tabs [data-list=music]'); await phone.fill('#find input', 'song 4'); await until('one song is left', async () => await phone.locator('#lib .row').count() === 1); await phone.click('#lib .pick');
  await until('it is chosen', async () => (await status()).nextId?.startsWith('file:')); await phone.click('#main .big'); await until('it plays', async () => { const s = await status(); return s.state === 'playing' && s.currentId.startsWith('file:') && s.position > 0.2; }); const song = (await status()).currentId;
  await phone.click('[data-key="1"]'); await phone.click('[data-key="1"]'); await until('two higher', async () => (await status()).key === 2); await until('and remembered', async () => (await saved()).files[song.slice(5)].key === 2);
  await phone.click('#tabs [data-list=photos]'); await phone.click('#lib .pick >> nth=0'); await until('the photo can be shown', () => phone.locator('#main .go').isEnabled()); await phone.click('#main .go'); await until('guests see the photo and hear the song', async () => { const s = await status(); return s.still && s.currentId === song && s.state === 'playing'; });
  await phone.click('[data-order=photoAway]'); await until('the photo is away', async () => !(await status()).still);
});
test('Autoplay and Background music can be switched on the phone, and the laptop keeps it', async () => {
  await phone.click('[data-auto]'); await until('Autoplay is on', async () => (await status()).autoplay && (await saved()).autoplay); await phone.click('[data-bed]'); await until('Background music is off', async () => !(await status()).background && !(await saved()).background);
  await phone.click('[data-auto]'); await phone.click('[data-bed]'); await until('both as before', async () => { const s = await status(), k = await saved(); return !s.autoplay && s.background && !k.autoplay && k.background; }); await phone.click('[data-order=fadeOut]'); assert.deepEqual(errors, []);
});
test('Settings on the phone are heard on the laptop, and both show the same', async () => {
  await until('all is still', async () => (await status()).state === 'waiting' && !(await status()).fading); await phone.click('#tabs [data-list=day]'); await phone.locator('#list .row:not(.live) .pick', { hasText: 'Song 1' }).first().click(); await phone.click('#main .big'); await until('it plays', async () => (await status()).state === 'playing'); await phone.waitForTimeout(2200); const loud = (await status()).sound;
  await phone.click('[data-order=quiet]'); await until('quieter', async () => Math.abs((await status()).sound - loud * 0.2) < 0.03); await phone.click('#gear'); await phone.focus('#set-quietTo'); for (let i = 0; i < 6; i++) await phone.keyboard.press('ArrowRight'); await until('half as loud', async () => Math.abs((await status()).sound - loud * 0.5) < 0.03); assert.equal((await saved()).quietTo, 0.5);
  await desk.click('#gear'); assert.match(await desk.textContent('#settings'), /Music at 50%/); await desk.focus('#set-fade'); await desk.keyboard.press('ArrowRight'); await until('the phone shows it too', async () => /4 seconds/.test(await phone.textContent('#settings'))); await desk.click('#settings [data-close]'); await phone.click('#settings [data-close]'); await phone.click('[data-order=fadeOut]'); await until('silent', async () => (await status()).state === 'waiting' && !(await status()).fading); assert.deepEqual(errors, []);
});
test('a switch or key that is quickly put back on the phone stays put back everywhere', async () => {
  const at = await saved(), song = Object.values(at.files).find(f => f.type === 'song' && !f.key);
  await phone.click('[data-auto]'); await phone.waitForTimeout(400); await phone.click('[data-auto]'); await phone.waitForTimeout(5000); assert.equal((await saved()).autoplay, false); assert.equal((await status()).autoplay, false); assert.equal(await phone.getAttribute('[data-auto]', 'aria-pressed'), 'false');
  await phone.click('nav [data-go=prepare]'); await phone.click('#pTabs [data-list=music]'); const key = n => phone.locator(`#pLib [data-file="${song.id}"] [data-key="${n}"]`); await key(1).click(); await until('one press is one step', async () => (await saved()).files[song.id].key === 1); await phone.waitForTimeout(1000); assert.equal((await saved()).files[song.id].key, 1);
  await key(-1).click(); await until('back again', async () => !(await saved()).files[song.id].key); await phone.waitForTimeout(3000); assert.equal((await saved()).files[song.id].key, 0); assert.deepEqual(errors, []);
});
test('when the laptop goes away, the phone asks before it plays by itself, and knows where the laptop was', async () => {
  await phone.click('nav [data-go=show]'); await phone.click('#tabs [data-list=day]'); await until('Our story can be chosen', async () => { await phone.locator('#list .pick', { hasText: 'Our story' }).click(); return /Our story/.test(await phone.textContent('#main .big')); }); await phone.click('#main .big'); await until('it plays on the laptop', async () => { const s = await status(); return s.state === 'playing' && s.position > 3; });
  await phone.waitForTimeout(1200); await desk.close({ runBeforeUnload: false }); await big.close({ runBeforeUnload: false }); const asks = async () => !await phone.locator('#main .key').count() && await phone.locator('#rest [data-side=phone]').count();
  await until('nothing to press by mistake', asks); assert.match(await phone.textContent('#line'), /The laptop isn’t connected/); await shot(phone, 'phone-lost'); await phone.reload(); await phone.waitForSelector('body[data-app=phone]'); await until('it still asks after opening the page again', asks); await phone.waitForTimeout(3500); assert.ok(await asks());
  await phone.click('#rest [data-side=phone]'); await until('it can play', async () => /On this phone/.test(await phone.textContent('#cap')) && await phone.locator('#main .big').isEnabled()); assert.match(await phone.textContent('#rest'), /Back to Our story\s*at 0:0[2-9]/); assert.doesNotMatch(await phone.textContent('#main .big'), /Our story/); await phone.click('[data-order=goBack]'); await until('it goes on', async () => /Our story/.test(await phone.textContent('#name')) && /Pause/.test(await phone.textContent('#main .big')));
});
test('a laptop that comes back: the phone is silent as soon as it controls the laptop, also in the middle of a fade', async () => {
  desk = await laptop.newPage(); await desk.goto(at); await desk.waitForSelector('body[data-app]'); await desk.click('[data-go=show]'); await listen(); [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('.key.main')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the big screen is ready', async () => (await status()).ready);
  await until('the way back', () => phone.locator('#line [data-side=laptop]').count()); await phone.click('[data-order=fadeOut]'); await phone.waitForTimeout(600); await phone.click('#line [data-side=laptop]'); await phone.waitForTimeout(1700); const now = () => phone.evaluate(() => [...document.querySelectorAll('#own video')].map(v => v.paused ? 'silent' : v.currentTime)); assert.ok((await now()).every(x => x === 'silent'), String(await now()));
  await until('it follows the laptop', async () => !/On this phone/.test(await phone.textContent('#cap'))); assert.deepEqual(errors, []);
});

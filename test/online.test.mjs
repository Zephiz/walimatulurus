// The online version with a real phone page and a real laptop page, against the local copy of the Cloudflare part.
// Run it with: npm run test:online (it starts "wrangler dev" by itself, with its own empty storage).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { done, fromDevice, makeMedia, media, openItem, playFile, pressFiles, putNew, saved as savedOn, saveItem, shots, showKey } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 8800 + Math.floor(Math.random() * 900), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-'));
const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, phone, desk, big, laptop, phoneBox; const errors = [];
const until = async (what, fn, ms = 15000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 150)); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const watchErrors = (context, who) => context.on('page', p => { p.on('pageerror', e => errors.push(`${who}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/status of 40[134]|net::ERR_|WebSocket/.test(m.text())) errors.push(`${who}: ${m.text()}`); }); });
const signIn = async page => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector('body[data-app]'); };
const status = () => desk.evaluate(() => window.st || {}), say = (order, extra = {}) => desk.evaluate(([order, extra]) => window.line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const listen = () => desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const shot = (page, name) => page.screenshot({ path: join(shots, `${name}.png`) });
const saved = () => savedOn(desk), row = (page, name) => page.locator('#list .row', { hasText: name }).first(), card = (page, name) => page.locator('#cards .card', { hasText: name }).first(), rows = page => page.locator('#list .row').count();
const choose = async (page, button, files) => { const chooser = button === '#addFiles' ? await pressFiles(page) : await fromDevice(page, button); await chooser.setFiles(files); };
// Chooses an item in the run of show, until the player has it ready.
const ready = (page, name) => until(`${name} is ready`, async () => { if ((await page.textContent('#pName')).includes(name)) return true; await row(page, name).locator('.pick').click({ timeout: 2000 }); });
// Opens the day, or one of the lists. Lets what is on play to its end: the line of the time goes to its last second.
const tab = (page, id) => page.click(`#tabs [data-tab=${id}]`), silent = () => until('silent', async () => { const s = await status(); return s.state === 'waiting' && !s.fading; });
const toEnd = async page => { if ((await status()).state !== 'waiting') { await page.focus('#seek'); await page.keyboard.press('End'); } await silent(); };
const type = async (page, id, text) => { await page.fill(id, text); await page.press(id, 'Enter'); };
// Offline files on the phone. It is in the menu of Laptop and This phone.
const offline = async () => { await phone.click('#who'); await phone.click('#whoMenu [data-do=files]'); };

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
  await choose(phone, '#list [data-edit=files]', ['Videos/Our story.mp4', 'Music/Song 1.mp3', 'Music/Song 3.mp3', 'Photos/Photo 1.jpg', 'Photos/Photo 2.jpg'].map(f => join(media, f)));
  await until('the items are there', async () => await rows(phone) === 4);
  await until('nothing is still sending', () => phone.evaluate(() => !document.querySelector('#news').textContent.includes('Uploading')));
  await phone.screenshot({ path: join(shots, 'phone-prepare.png'), fullPage: true });
  assert.equal(await phone.locator('#deck .bad').filter({ visible: true }).count(), 0, 'every item can play'); await offline(); assert.match(await phone.textContent('.drawer .in'), /5 files not on this phone yet/); assert.equal(await phone.locator('.drawer [data-get]').count(), 5, 'all five are online'); await shot(phone, 'phone-offline-files'); await phone.click('[data-gear=close]');
});

test('the phone watches a video that is only online', async () => {
  await openItem(phone, 'Our story'); await phone.click('#listen');
  const video = phone.locator('#fFilm video');
  await until('it plays', () => video.evaluate(v => !v.paused && v.currentTime > 0.5 && v.videoWidth === 1280));
  await shot(phone, 'phone-edit'); await phone.click('[data-edit=back]'); await done(phone);
});

test('without a laptop the phone plays the show itself', async () => {
  await until('it can play', () => phone.locator('#play').isEnabled()); assert.equal(await phone.textContent('#who'), 'This phone'); await phone.click('#who'); const laptopKey = phone.locator('#whoMenu [data-do=laptop]'); assert.match(await laptopKey.textContent(), /Not connected/); assert.equal(await laptopKey.isDisabled(), true); await shot(phone, 'phone-who'); await phone.click('#who');
  await ready(phone, 'Song 3'); await ready(phone, 'Our story'); await phone.click('#play');
  await until('the film is seen on the phone', () => phone.evaluate(() => !document.querySelector('#own').hidden && [...document.querySelectorAll('#own .slot.on video')].some(v => !v.paused && v.currentTime > 0.5))); await shot(phone, 'phone-alone');
});

test('the laptop gets everything by itself and streams it', async () => {
  desk = await laptop.newPage(); await signIn(desk);
  await until('four items on the laptop', async () => await rows(desk) === 4);
  await desk.click('#offlineKey'); await until('the button to download', () => desk.locator('[data-gear=download]').isEnabled());
  await shot(desk, 'laptop-streams');
  await desk.click('[data-gear=close]'); await listen();
  [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup');
  await until('the projector is ready', async () => (await status()).ready);
});

test('a thumbnail that the phone chooses from a playing video comes on the laptop too', async () => {
  const src = page => page.locator(`#list .row:has-text("Our story") .tile img`).first().evaluate(i => i.naturalWidth ? i.src : ''), bytes = (page, url) => page.evaluate(async url => [...new Uint8Array(await (await fetch(url)).arrayBuffer())].reduce((a, b) => (a * 31 + b) % 1e9, 7), url), before = await src(desk), was = await bytes(desk, before);
  await wait(1500); await openItem(phone, 'Our story'); const video = phone.locator('#fFilm video'); await wait(800); await phone.click('#listen'); if (await phone.locator('dialog.ask').count()) await phone.click('dialog.ask .go'); await until('it plays', () => video.evaluate(v => !v.paused && v.currentTime > 1.5)); await phone.click('#fThumb'); await until('kept', async () => await phone.evaluate(() => document.querySelector('#fThumb use').getAttribute('href') === '#i-tick')); assert.equal(await video.evaluate(v => v.paused), false, 'it plays on'); await phone.click('#listen'); await phone.locator('#fThumb').scrollIntoViewIfNeeded(); await shot(phone, 'phone-thumbnail'); await phone.click('[data-edit=back]'); await done(phone);
  await until('on the laptop', async () => /\?at=\d/.test(await src(desk))); assert.notEqual(await bytes(desk, await src(desk)), was); const f = Object.values((await saved()).files).find(f => f.name === 'Our story.mp4'); assert.ok(f.thumbAt > 1 && f.thumbAt < 6, String(f.thumbAt)); await phone.reload(); await until('and after a new start of the phone', async () => /\?at=\d|^data:/.test(await src(phone)));
});

test('the phone presses Play and Pause, and the projector follows', async () => {
  // It played by itself until now, so it changes over only when somebody asks for it.
  await until('it says that the laptop is on', () => phone.locator('#warn [data-do=laptop]').count()); assert.equal((await status()).state, 'waiting'); await phone.click('#warn [data-do=laptop]');
  await until('the phone follows the laptop', async () => await phone.textContent('#who') === 'Laptop' && /Projector on/.test(await phone.textContent('#projector'))); await phone.waitForTimeout(1500); assert.equal(await phone.evaluate(() => [...document.querySelectorAll('#own video')].filter(v => !v.paused).length), 0);
  await until('Play can be pressed', () => phone.locator('#play').isEnabled()); await phone.click('#play');
  await until('it plays from the internet', async () => { const s = await status(); return s.state === 'playing' && s.position > 0.7; });
  await until('the phone says Pause', async () => await phone.textContent('#play') === 'Pause' && /Playing/.test(await phone.textContent('#pState')));
  await until('the phone shows the guests’ picture', () => phone.evaluate(() => { const i = document.querySelector('#seen'); return !i.hidden && i.naturalWidth > 0; })); await shot(phone, 'phone-playing');
  await phone.click('#play'); await until('paused', async () => (await status()).state === 'paused'); await until('the phone says so', async () => /Paused/.test(await phone.textContent('#pState'))); await shot(phone, 'phone-paused'); await new Promise(ok => setTimeout(ok, 700)); // a double press counts as one
  await phone.click('#play'); await until('playing', async () => (await status()).state === 'playing');
  const loud = (await status()).sound; await phone.waitForTimeout(500); await phone.click('#play'); await until('paused again', async () => (await status()).state === 'paused'); const at = (await status()).position;
  await until('it gets quieter, and isn’t cut off', async () => { const { sound } = await status(); return sound > 0 && sound < loud * 0.9; }, 2500); await until('silent after the 3 seconds from Settings', async () => !(await status()).sound, 4000); assert.equal((await status()).position, at, 'the place is kept');
  await phone.click('#play'); await until('it goes on from the same second', async () => { const s = await status(); return s.state === 'playing' && s.position > at && s.position < at + 3; });
  const id = (await status()).currentId; await until('further on', async () => (await status()).position > 2); await phone.locator('#againItem').click(); await until('Reset media on the phone: it begins again on the laptop', async () => { const s = await status(); return s.state === 'playing' && s.currentId === id && s.position > 0.05 && s.position < 1.5; }); await phone.waitForTimeout(700); await phone.click('#play'); await until('paused', async () => (await status()).state === 'paused'); await phone.waitForTimeout(600); await phone.locator('#againItem').click(); await until('and a paused one waits there', async () => { const s = await status(); return s.state === 'waiting' && s.nextId === id && !s.doneIds.includes(id); }); await until('both say so', async () => { for (const p of [phone, desk]) if (!/Ready/.test(await p.textContent('#pState')) || !/^0:00/.test(await p.textContent('#pTime')) || !await p.isDisabled('#againItem')) return false; return true; }); await phone.waitForTimeout(1500);
  await phone.click('#play'); await until('and it begins again', async () => { const s = await status(); return s.state === 'playing' && s.currentId === id && s.position > 0.1 && s.position < 3; }); await toEnd(phone);
});

test('Download all puts every file on the laptop, and it plays without internet', async () => {
  await desk.click('#offlineKey'); await desk.click('[data-gear=download]');
  await until('all on the laptop', async () => { const text = await desk.textContent('.drawer .in'); return /All files are on this laptop/.test(text) && /All files are saved online/.test(text); }, 30000); await shot(desk, 'laptop-downloaded'); await desk.click('[data-gear=close]');
  await until('the app is ready without internet', () => desk.evaluate(async () => !!navigator.serviceWorker.controller && !!await (await caches.open('wedding-show-version')).match('/__now')));
  await laptop.setOffline(true); await desk.reload(); await desk.waitForSelector('body[data-app]'); await listen();
  await say('play', { id: (await saved()).parts[0].id });
  await until('it plays without internet', async () => { const s = await status(); return s.state === 'playing' && s.position > 0.7; });
  assert.ok(await big.evaluate(() => [...document.querySelectorAll('video,audio')].some(m => m.src.startsWith('blob:') && !m.paused)));
});

test('changes made on both while the laptop was offline are kept', async () => {
  await openItem(desk, 'Our story'); await desk.fill('#fNote', 'Lights down first'); await saveItem(desk); await done(desk); await desk.waitForTimeout(500);
  await phone.click('[data-edit=arrange]'); await phone.click('[data-edit=add]'); await choose(phone, '[data-add=songs]', [join(media, 'Music/Song 4.mp3')]); await until('the song is in the new item', async () => await phone.locator('.track').count() === 1); await saveItem(phone); await done(phone);
  await until('five items on the phone', async () => await rows(phone) === 5);
  await laptop.setOffline(false);
  await until('five items on the laptop', async () => (await saved()).parts.length === 5, 30000);
  await until('the note is on the phone', async () => /Lights down first/.test(await phone.textContent('#list')));
  assert.ok((await saved()).parts.some(p => p.note === 'Lights down first')); assert.ok((await saved()).parts.some(p => p.name === 'Song 4'), 'it is named after its song');
});

test('a file added on the laptop goes online by itself', async () => {
  await toEnd(desk);
  await tab(desk, 'videos'); await choose(desk, '#addFiles', [join(media, 'Videos/Thank you.mp4')]); await tab(phone, 'videos'); await until('the phone sees it in the library', () => card(phone, 'Thank you').isVisible(), 30000);
  await offline(); const line = phone.locator('.drawer .files li', { hasText: 'Thank you' }); await until('it is saved online', async () => await line.locator('[data-get]').count() === 1 && !/Not online/.test(await line.textContent()), 30000); await phone.click('[data-gear=close]');
  await desk.click('[data-edit=arrange]'); await putNew(desk, card(desk, 'Thank you')); await done(desk); await until('the phone sees it in the run of show', async () => await row(phone, 'Thank you').count() && !await row(phone, 'Thank you').locator('.bad').count(), 30000);
  assert.deepEqual(errors, []);
});

test('the phone adds a song to an item that is there already, and the laptop gets it', async () => {
  await tab(phone, 'day'); await openItem(phone, 'Photo slideshow'); await choose(phone, '[data-add=songs]', [join(media, 'Music/Song 2.mp3')]); await until('the song is in the item', async () => await phone.locator('.track').count() === 1); await saveItem(phone); await done(phone);
  await until('the song is in the slideshow on the laptop', async () => { const s = await saved(); return s.parts.some(p => p.kind === 'photos' && p.songs.some(id => s.files[id]?.name === 'Song 2.mp3')); }, 30000);
  assert.deepEqual(errors, []);
});

test('a second song on the phone: the bar stays, and Start, End and Fade out work', async () => {
  await openItem(phone, 'Song 3'); await until('the bar', () => phone.isVisible('#fWave')); await choose(phone, '[data-add=songs]', [join(media, 'Music/Song 4.mp3')]); await until('two songs on the bar', async () => await phone.locator('.track').count() === 2 && await phone.isVisible('#fWave') && /\/ 0:35/.test(await phone.textContent('#fAt')));
  await type(phone, '#e-end', '29'); await type(phone, '#e-start', '1'); await type(phone, '#e-fadeOut', '4'); await phone.screenshot({ path: join(shots, 'phone-two-songs.png'), fullPage: true }); await saveItem(phone);
  await until('the laptop has it', async () => (await saved()).parts.some(p => p.songs.length === 2 && p.start === 1 && Math.round(p.end) === 29 && p.fadeOut === 4), 20000);
  await openItem(phone, 'Song 3'); await phone.click('[data-more="1"]'); await phone.click('.menu [data-act=out]'); await until('one song again', async () => await phone.locator('.track').count() === 1); await type(phone, '#e-start', '0'); await type(phone, '#e-fadeOut', '3'); await saveItem(phone); await done(phone);
  await until('the laptop has one song too', async () => (await saved()).parts.some(p => p.name === 'Song 3' && p.songs.length === 1 && p.start === 0 && p.fadeOut === 3), 20000); assert.deepEqual(errors, []);
});

// ---- the library, the switches and the key, from the phone ----
test('a karaoke video added on the phone comes under Videos on both, and not in the tentative', async () => {
  await phone.click('#tabs [data-tab=music]'); const items = (await saved()).parts.length, film = readFileSync(join(media, 'Videos/Thank you.mp4'));
  await choose(phone, '#addFiles', [{ name: 'Dia karaoke.mp4', mimeType: 'video/mp4', buffer: Buffer.concat([film, Buffer.from('words')]) }]);
  await until('it is in the library on the phone', () => card(phone, 'Dia').isVisible()); await until('the laptop has it', async () => { const s = await saved(); return s.parts.length === items && Object.values(s.files).some(f => f.name === 'Dia karaoke.mp4'); }, 30000);
  await desk.click('#tabs [data-tab=videos]'); await until('the laptop shows it there', () => card(desk, 'Dia').isVisible()); await phone.waitForTimeout(1500); assert.ok(await card(phone, 'Dia').isVisible(), 'it stays there'); assert.equal(await phone.getAttribute('#tabs [data-tab=videos]', 'aria-selected'), 'true');
});
test('the phone searches a song, plays it, and changes its key', async () => {
  await phone.click('#tabs [data-tab=music]'); await phone.fill('#search', 'song 4'); await until('one song is left', async () => await phone.locator('#cards .card').count() === 1); await playFile(phone, 'Song 4');
  await until('the second press plays it', async () => { const s = await status(); return s.state === 'playing' && s.currentId.startsWith('file:') && s.position > 0.2; }); const song = (await status()).currentId;
  assert.equal(await phone.locator('#under [data-key]').count(), 0, 'no key before the switch'); await showKey(phone); await until('the laptop knows the switch', async () => (await saved()).showKey === true); await phone.waitForTimeout(400); await until('the key of the song that plays can be changed', async () => await phone.locator('#under [data-key]').count() === 2, 4000); await phone.click('#under [data-key="1"]'); await phone.click('#under [data-key="1"]'); await until('two higher', async () => (await status()).key === 2); await until('and remembered', async () => (await saved()).files[song.slice(5)].key === 2);
});
test('the phone shows a photo over the song that plays, and takes it away', async () => {
  const song = (await status()).currentId; assert.ok(song?.startsWith('file:'), 'the song still plays'); await phone.click('#tabs [data-tab=photos]'); await phone.click('#cards .press:not(.hear) >> nth=0'); await until('it is up next', async () => { const s = await status(); return s.chosen && s.nextId.startsWith('file:') && s.currentId === song; });
  await until('the photo can be shown', async () => /Show now/.test(await phone.textContent('#nextKey')) && await phone.locator('#nextKey').isEnabled()); await phone.waitForTimeout(700); // Next and Show now are one button, so a double press counts as one
  await phone.click('#nextKey'); await until('guests see the photo and hear the song', async () => { const s = await status(); return s.still && s.currentId === song && s.state === 'playing'; }, 8000);
  await shot(phone, 'phone-photo-over-song'); await phone.click('#under [data-say=photoAway]'); await until('the photo is away', async () => !(await status()).still);
});
test('Autoplay and Background can be switched on the phone, and the laptop keeps it', async () => {
  await phone.click('#bed b'); await until('Background is off', async () => !(await status()).background && !(await saved()).background);
  await phone.click('#bed b'); await until('as before', async () => (await status()).background && (await saved()).background); await toEnd(phone); await tab(phone, 'day'); assert.deepEqual(errors, []);
});
test('Speech and the settings on the phone are heard on the laptop, and both show the same', async () => {
  await until('all is still', async () => (await status()).state === 'waiting' && !(await status()).fading); await ready(phone, 'Song 1'); await phone.click('#play'); await until('it plays', async () => (await status()).state === 'playing'); await phone.waitForTimeout(2200);
  await phone.click('#speech'); await until('quieter', async () => Math.abs((await status()).sound - 0.2) < 0.03); await until('its slider sets the speech now', async () => await phone.inputValue('#master') === '20'); await phone.click('#loud'); await phone.focus('#master'); for (let i = 0; i < 10; i++) await phone.keyboard.press('ArrowLeft'); await until('half of that', async () => Math.abs((await status()).sound - 0.1) < 0.015); await until('remembered', async () => (await saved()).quietTo === 0.1); await until('the laptop shows it too', async () => await desk.inputValue('#master') === '10');
  await desk.click('#gear'); await desk.click('[data-part=settings]'); await desk.focus('#fade-all'); for (let i = 0; i < 2; i++) await desk.keyboard.press('ArrowRight'); await phone.click('#gear'); await phone.click('[data-part=settings]'); await until('the phone shows it too', async () => await phone.textContent('#fade-all + output') === '4 s'); await shot(phone, 'phone-settings'); await desk.click('[data-gear=close]'); await phone.click('[data-gear=close]'); await toEnd(phone); assert.deepEqual(errors, []);
});
test('a switch or key that is quickly put back on the phone stays put back everywhere', async () => {
  const at = await saved(), item = at.parts.find(p => p.kind === 'music' && p.songs.length && !at.files[p.songs[0]].key), [song] = item.songs;
  const was = (await saved()).background; await phone.click('#bed b'); await phone.waitForTimeout(400); await phone.click('#bed b'); await phone.waitForTimeout(5000); assert.equal((await saved()).background, was); assert.equal((await status()).background, was); assert.equal(await phone.getAttribute('#bed', 'aria-checked'), String(was));
  await openItem(phone, item.name); await phone.fill('#fNote', 'Aunt Siti sings this'); await saveItem(phone); await done(phone); // the key is in the player for a song that is sung
  await ready(phone, item.name); const key = n => phone.locator(`#under [data-of="${song}"][data-key="${n}"]`); await key(1).click(); await until('one press is one step', async () => (await saved()).files[song].key === 1); await phone.waitForTimeout(1000); assert.equal((await saved()).files[song].key, 1);
  await key(-1).click(); await until('back again', async () => !(await saved()).files[song].key); await phone.waitForTimeout(3000); assert.equal((await saved()).files[song].key, 0); assert.deepEqual(errors, []);
});
test('the lock for the event, pressed on the laptop, holds on every device, and the server refuses one that ignores it', async () => {
  const names = async () => (await saved()).parts.map(p => p.name), before = await names(), gone = (await saved()).parts.at(-1), file = Object.values((await saved()).files).find(f => f.online), change = '[data-edit=arrange],[data-edit=files],#addFiles', shown = p => p.locator(change).evaluateAll(all => all.filter(b => b.checkVisibility()).length);
  await tab(phone, 'music'); for (const p of [phone, desk]) assert.equal(await shown(p), 1, 'the pencil'); assert.equal(await phone.isVisible('#lock'), false); await desk.click('#lock'); for (const [p, who] of [[phone, 'phone'], [desk, 'laptop']]) await until(`locked on the ${who}`, async () => (p === desk ? await p.getAttribute('#lock', 'aria-checked') === 'true' : await p.textContent('#lock') === 'Locked' && await p.isVisible('#lock')) && await shown(p) === 0); await shot(phone, 'phone-locked'); await shot(desk, 'laptop-locked');
  // An older version doesn't know the lock: it sends its change all the same, and asks to delete a file.
  await phone.evaluate(([id, name]) => new Promise(ok => { const ws = new WebSocket(`ws://${location.host}/room?as=phone`); ws.onopen = () => { ws.send(JSON.stringify({ order: 'edit', n: 'x1', diff: { top: { name: 'Another name' }, parts: {}, gone: [id], files: {}, noFiles: [], marks: {} } })); setTimeout(() => { ws.close(); ok(); }, 1500); }; }), [gone.id]);
  assert.equal(await phone.evaluate(async u => { await fetch(u, { method: 'DELETE' }); return (await fetch(u, { method: 'HEAD', cache: 'no-store' })).status; }, `/media/${file.id}.${file.ext}`), 200, 'the file is still there'); assert.deepEqual(await names(), before);
  await tab(phone, 'day'); await ready(phone, 'Song 1'); await phone.click('#play'); await until('playing still works', async () => (await status()).state === 'playing'); await phone.tap('#bgNow'); await phone.focus('#bedVol'); await phone.keyboard.press('ArrowLeft'); await until('and the volume', async () => Math.abs((await saved()).backgrounds[0].volume - (await phone.inputValue('#bedVol')) / 100) < 0.001); await phone.tap('#bgNow'); await toEnd(phone);
  const answer = async v => { await desk.waitForTimeout(500); await desk.click(`dialog.ask [value=${v}]`); }; await desk.click('#lock'); await answer('no'); await desk.waitForTimeout(600); assert.equal((await saved()).lock, true); await desk.click('#lock'); await answer('yes'); for (const p of [phone, desk]) await until('open again', async () => (p === desk ? await p.getAttribute('#lock', 'aria-checked') === 'false' : !await p.isVisible('#lock')) && await shown(p) > 0); assert.deepEqual(errors, []);
});
test('the phones on the laptop: the name from the sign-in, a switch for each, and a phone that is off only watches', async () => {
  const box = await browser.newContext({ ...devices['Pixel 7'] }); box.setDefaultTimeout(8000); watchErrors(box, 'second phone'); const two = await box.newPage(); await two.goto(at); await two.fill('input[name=name]', '  Aina <b> '); await two.fill('input[name=password]', 'wrong'); await two.click('button'); assert.equal(await two.inputValue('input[name=name]'), 'Aina <b>', 'a wrong password keeps the name'); await two.fill('input[name=password]', 'try it here'); await two.click('button'); await two.waitForSelector('body[data-app]');
  await desk.click('#gear'); await desk.click('[data-part=settings]'); const list = '.drawer .phones li', one = name => desk.locator(list, { hasText: name }); await until('both are there', async () => await one('Aina <b>').count() === 1 && await desk.locator(`${list}:has-text("Connected")`).count() === 2); assert.match(await desk.textContent('.drawer'), /2 devices connected/); await shot(desk, 'phones');
  const settings = async () => { await two.click('#gear'); await two.click('[data-part=settings]'); }; await settings(); await two.click('[data-gear=mine]'); await wait(500); await two.fill('#askText', 'Aina'); await shot(two, 'phone-name'); await two.press('#askText', 'Enter'); await until('the new name', async () => await one('Aina <b>').count() === 0 && await one('Aina').count() === 1); await two.click('[data-gear=close]');
  await one('Aina').locator('[data-called]').click(); await wait(500); await desk.fill('#askText', 'Kak Aina'); await desk.click('dialog.ask button:has-text("Save")'); await until('it is changed on the phone too', async () => await two.evaluate(async () => (await import('/js/me.js')).me.name) === 'Kak Aina'); await wait(600);
  await say('cancel'); await until('the second phone can press', () => two.isEnabled('#play')); await two.click('#black'); await until('Display is on', async () => (await status()).black); await until('it says who it was', async () => /Kak Aina: display pressed/.test(await desk.textContent('#dFrom'))); await two.click('#black'); await until('and off', async () => !(await status()).black);
  await one('Kak Aina').locator('[data-one]').click(); await until('it knows', async () => /This phone is switched off on the laptop/.test(await two.textContent('#warn')) && await two.isDisabled('#play')); await shot(two, 'phone-off'); assert.equal(await two.locator('button#lock,#lock button').count(), 0); assert.equal(await two.locator('#tools [data-edit=arrange]').count(), 0); assert.ok(await two.locator('#list .row').count() > 0, 'it still sees the day');
  await wait(1300); assert.equal(await phone.isEnabled('#black'), true, 'the other phone goes on'); await phone.click('#black'); await until('it works', async () => (await status()).black); await phone.click('#black'); await until('off again', async () => !(await status()).black);
  await two.reload(); await until('a reload doesn’t switch it on', async () => /switched off on the laptop/.test(await two.textContent('#warn'))); await one('Kak Aina').locator('[data-one]').click(); await until('on again', async () => await two.isEnabled('#play') && !/switched off/.test(await two.textContent('#warn')));
  // It has left, and still has its switch. So it can be switched off before it comes again.
  await box.close(); await until('it isn’t connected', async () => /Last here/.test(await one('Kak Aina').innerText())); assert.equal(await one('Kak Aina').locator('[data-called]').count(), 0, 'its name is kept on the phone'); await shot(desk, 'phone-left');
  const off = () => desk.evaluate(() => JSON.parse(localStorage.getItem('phonesOff'))); await one('Kak Aina').locator('[data-one]').click(); await until('off', async () => (await off()).length === 1); await one('Kak Aina').locator('[data-one]').click(); await until('on', async () => (await off()).length === 0);
  // With New devices off a phone that was never here only watches, and one that was here goes on.
  await desk.click('#phonesNew'); await until('new ones are off', () => desk.evaluate(() => localStorage.getItem('phonesNew') === 'off')); const late = await browser.newContext({ ...devices['Pixel 7'] }); late.setDefaultTimeout(8000); watchErrors(late, 'third phone'); const three = await late.newPage(); await three.goto(at); await three.fill('input[name=name]', 'Budi'); await three.fill('input[name=password]', 'try it here'); await three.click('button'); await three.waitForSelector('body[data-app]');
  await until('it only watches', async () => /This phone is switched off on the laptop/.test(await three.textContent('#warn')) && await three.isDisabled('#play')); assert.equal(await phone.isEnabled('#black'), true); assert.equal(await one('Budi').locator('[data-one]').getAttribute('aria-checked'), 'false'); await one('Budi').locator('[data-one]').click(); await until('it may press now', async () => await three.isEnabled('#play'));
  await desk.click('#phonesNew'); await late.close(); for (const name of ['Budi', 'Kak Aina']) { await until(`${name} can be removed`, () => one(name).locator('[data-forget]').count()); await one(name).locator('[data-forget]').click(); await until('gone', async () => await one(name).count() === 0); }
  await wait(1300); assert.equal(await desk.locator(`${list}:has([data-one])`).count(), 1); await desk.click('[data-gear=close]');
  // The switch for all of them, beside the lock. Off, they still see what plays, and change nothing.
  assert.equal(await desk.getAttribute('#phones', 'aria-checked'), 'true'); await desk.click('#phones'); await until('off on the phone', async () => /View only/.test(await phone.textContent('#projector')) && await phone.isDisabled('#play')); assert.equal(await desk.getAttribute('#phones', 'aria-checked'), 'false');
  assert.match(await phone.textContent('#warn'), /Remote control is off on the laptop/); assert.equal(await phone.locator('#tools [data-edit=arrange]').count(), 0); await phone.click('#gear'); await phone.click('.drawer [data-part=settings]'); await until('Settings say it too, and nothing in them can be moved', async () => /Remote control is off on the laptop/.test(await phone.textContent('.drawer')) && await phone.isDisabled('#speechMost') && await phone.isDisabled('#fade-all') && await phone.isDisabled('#keyOn') && await phone.isDisabled('.drawer [data-gear=face]')); await shot(phone, 'phone-settings-off'); await phone.click('.drawer [data-gear=close]'); const seen = () => phone.evaluate(() => { const i = document.querySelector('#seen'); return !i.hidden && i.naturalWidth > 0 && i.src; }), film = (await saved()).parts.find(p => p.name === 'Our story').id;
  await say('play', { id: film }); await until('the phone sees that it plays', async () => /Our story/.test(await phone.textContent('#pName')) && /Playing/.test(await phone.textContent('#pState'))); const first = await until('the picture of the projector', seen); await until('and the next one', async () => { const x = await seen(); return x && x !== first; }); await shot(phone, 'phone-views');
  // What an older page, or a phone that comes back, would send.
  const other = (await saved()).parts.find(p => p.name === 'Thank you').id; await say('startOver'); await say('play', { id: film }); await until('it plays, without ticks', async () => { const s = await status(); return s.state === 'playing' && !s.doneIds.includes(other); });
  await phone.evaluate(id => new Promise(ok => { const w = new WebSocket(`ws://${location.host}/room?as=phone`); w.onopen = () => { for (const m of [{ order: 'pause' }, { order: 'hello', who: { id: 'old', name: 'Old', kind: 'Phone' }, played: [id] }, { order: 'pause' }, { order: 'speech', value: 0.1 }]) w.send(JSON.stringify(m)); setTimeout(() => { w.close(); ok(); }, 1200); }; }), other);
  { const s = await status(); assert.equal(s.state, 'playing', 'a press is refused'); assert.ok(!s.doneIds.includes(other), 'no ticks either'); } await toEnd(desk); await desk.click('#phones'); await until('on again', async () => await phone.isEnabled('#black') && await desk.getAttribute('#phones', 'aria-checked') === 'true');
});
test('when the laptop goes away, the phone asks before it plays by itself, and knows where the laptop was', async () => {
  await say('startOver'); await until('no ticks', async () => !(await status()).doneIds.length); await ready(phone, 'Our story'); await phone.click('#play'); await until('it plays on the laptop', async () => { const s = await status(); return s.state === 'playing' && s.position > 3; });
  await phone.waitForTimeout(1200); await desk.close({ runBeforeUnload: false }); await big.close({ runBeforeUnload: false }); const asks = () => phone.evaluate(() => !!document.querySelector('#warn [data-do=phone]') && ![...document.querySelectorAll('#deck [data-say],#dock .presses button,#seek,#master,#keep')].some(b => !b.disabled && b.checkVisibility()));
  await until('nothing to press by mistake', asks); assert.match(await phone.textContent('#warn'), /The laptop isn’t connected/); await shot(phone, 'phone-lost'); await phone.reload(); await phone.waitForSelector('body[data-app=phone]'); await until('it still asks after opening the page again', asks); await phone.waitForTimeout(3500); assert.ok(await asks());
  await phone.click('#warn [data-do=phone]'); await until('it can play', async () => await phone.textContent('#who') === 'This phone' && await phone.locator('#play').isEnabled()); assert.match(await phone.textContent('#pState'), /Stopped at 0:0[2-9]/); assert.match(await phone.textContent('#pName'), /Our story/, 'what was on stands ready'); await phone.click('#play'); await until('it goes on', async () => /Our story/.test(await phone.textContent('#pName')) && await phone.textContent('#play') === 'Pause');
});
test('a laptop that comes back: the phone is silent as soon as it controls the laptop, also in the middle of a fade', async () => {
  desk = await laptop.newPage(); await desk.goto(at); await desk.waitForSelector('body[data-app]'); await listen(); [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready);
  // Guests hear the next item from the phone meanwhile. The laptop ticks it when it takes over again.
  const song = (await saved()).parts.find(p => p.name === 'Song 1').id; await until('the way back', () => phone.locator('#warn [data-do=laptop]').count()); await phone.waitForTimeout(1200); await phone.click('#nextKey'); await phone.waitForTimeout(800); await phone.click('#nextKey'); await until('the song on the phone', async () => /Song 1/.test(await phone.textContent('#pName')) && await phone.textContent('#play') === 'Pause'); await until('it is over', async () => !/Song 1/.test(await phone.textContent('#pName')), 18000); await phone.waitForTimeout(1200); await phone.click('#play'); await until('the one after it', async () => await phone.textContent('#play') === 'Pause'); assert.equal((await status()).doneIds.includes(song), false);
  // It may have started just now, and in the first half second a press doesn't pause it.
  await phone.waitForTimeout(600); await phone.click('#play'); await until('it is paused', async () => await phone.textContent('#play') === 'Play'); await phone.waitForTimeout(600); await phone.click('#warn [data-do=laptop]'); await phone.waitForTimeout(1700); const now = () => phone.evaluate(() => [...document.querySelectorAll('#own video')].map(v => v.paused ? 'silent' : v.currentTime)); assert.ok((await now()).every(x => x === 'silent'), String(await now()));
  await until('it follows the laptop', async () => await phone.textContent('#who') === 'Laptop'); await until('the laptop knows what was played', async () => (await status()).doneIds.includes(song)); assert.deepEqual(errors, []);
});
test('a phone that takes over keeps what was ready, also when an earlier item had been played again', async () => {
  await say('startOver'); await until('no ticks', async () => !(await status()).doneIds.length); const { parts } = await saved(), at = parts.findIndex(p => p.name === 'Song 1'), first = parts[at], later = parts.findLast((p, i) => i > at + 1), plays = async id => { await say('play', { id }); await until('it plays', async () => { const s = await status(); return s.currentId === id && s.state === 'playing' && s.position > 0.1; }); await desk.waitForTimeout(1200); };
  await plays(first.id); await plays(later.id); await plays(first.id); await say('fadeOut', { seconds: 0.5 }); await silent(); const next = parts.find(p => p.id === parts[at + 1].id); assert.equal((await status()).nextId, next.id); await until('the phone shows it', async () => (await phone.textContent('#pName')).includes(next.name)); await phone.waitForTimeout(1200);
  await desk.close({ runBeforeUnload: false }); await big.close({ runBeforeUnload: false }); await phone.waitForSelector('#warn [data-do=phone]'); await phone.waitForTimeout(500); await phone.click('#warn [data-do=phone]'); await until('it can play', async () => await phone.textContent('#who') === 'This phone' && await phone.locator('#play').isEnabled());
  for (let i = 0; i < 2; i++) { await phone.click('#bed b'); await phone.waitForTimeout(700); assert.ok((await phone.textContent('#pName')).includes(next.name), `${next.name} stays ready: ${await phone.textContent('#pName')}`); } assert.deepEqual(errors, []);
});

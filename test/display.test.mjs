// The Display: the picture that guests see whenever there is nothing else to see, and when somebody presses Display. And the categories, with their filter.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { done, media, openItem, saved, saveItem, seed, shots, start } from './help.mjs';

let app, page, big, ids, photos; const wait = ms => page.waitForTimeout(ms), shot = (n, p = page) => p.screenshot({ path: join(shots, `display-${n}.png`) });
const status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 7000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s && { state: s.state, bed: s.bed, bg: s.bg, position: s.position, currentId: s.currentId, black: s.black })}`); };
const eventually = async (what, fn, ms = 7000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn().catch(e => e.message); if (last === true) return; await wait(50); } assert.fail(`Never happened: ${what} (${last})`); };
const play = async name => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && s.position > 0.2, `${name} plays`); };
// The colour in the middle of what guests see now, and of the small picture of it on the laptop. The two pictures for the Display are green and blue.
const colour = async (p, buffer) => p.evaluate(async b64 => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = new OffscreenCanvas(9, 9), x = c.getContext('2d'); x.drawImage(i, i.width / 2 - 4, i.height / 2 - 4, 9, 9, 0, 0, 9, 9); const [r, g, b] = x.getImageData(4, 4, 1, 1).data; return g > 120 && r < 90 && b < 90 ? 'green' : b > 120 && r < 90 && g < 90 ? 'blue' : r + g + b < 60 ? 'black' : 'something'; }, buffer.toString('base64'));
const guests = async () => colour(page, await big.screenshot()), small = async () => { const src = await page.evaluate(() => { const i = document.querySelector('#seen:not([hidden])') || document.querySelector('#tiny:not([hidden]) img'); return i?.src || ''; }); return !src ? 'nothing' : page.evaluate(async src => { const i = new Image(); i.src = src; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); const [r, g, b] = x.getImageData(i.width / 2, i.height / 2, 1, 1).data; return g > 110 && r < 100 && b < 100 ? 'green' : b > 110 && r < 100 && g < 100 ? 'blue' : r + g + b < 60 ? 'black' : 'something'; }, src); };

before(async () => {
  app = await start(8793); ({ page } = app); ids = await seed(page);
  photos = await page.evaluate(async () => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), out = {};
    for (const [name, c] of [['Green', '#1a9a30'], ['Blue', '#2030c0']]) { const cv = new OffscreenCanvas(1920, 1080), x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1920, 1080); const r = await S.addFile(new File([await cv.convertToBlob({ type: 'image/jpeg' })], `${name}.jpg`, { type: 'image/jpeg' })); show.files[r.id] = r; out[name] = r.id; }
    show.display = out.Green; show.fade = 1; show.backgrounds[0].songs = [Object.values(show.files).find(f => f.name === 'Song 4.mp3').id]; const cats = { Cake: 'Cake Cutting', 'Guests arrive': 'Entrance', 'Our story': 'Video' }; for (const p of show.parts) p.category = cats[p.name] || ''; await S.saveShow(show); return out;
  });
  await page.reload(); await page.waitForSelector('#list .row'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('body'); await until(s => s.ready, 'the projector is ready');
});
after(() => app?.stop());

test('before the first item guests see the Display, and with a song that has no picture too', async () => {
  await eventually('the Display', async () => await guests() === 'green'); await play('Cake'); await wait(700); assert.equal(await guests(), 'green'); await eventually('small on the laptop', async () => await small() === 'green');
});
test('in the day every song without a picture of its own shows the Display, and the open item says so', async () => {
  const lent = () => page.evaluate(() => [...document.querySelectorAll('#list .row')].map(r => [r.querySelector('.pick').textContent, !!r.querySelector('.tile.lent img')])), day = Object.fromEntries(await lent()); assert.equal(day.Cake, true); assert.equal(day['Our story'], false, 'a video shows itself'); assert.equal(day['First dance'], false, 'it has its own'); const { parts, files, display } = await saved(page); for (const p of parts) assert.equal(day[p.name], p.kind === 'music' && !p.picture, p.name); assert.ok(files[display]);
  await openItem(page, 'Cake'); assert.equal(await page.textContent('#fPics .lent'), 'Display'); assert.equal(await page.locator('#fPics [data-drop]').count(), 0); await page.click('[data-edit=back]'); await page.waitForSelector('body[data-mode=arrange]'); assert.equal(Object.fromEntries(await lent()).Cake, true); await done(page);
});
test('a press on Display puts it over a video and the sound goes on. Pressed again, the video is there', async () => {
  await play('Our story'); await eventually('the video', async () => await guests() !== 'green'); assert.equal(await page.textContent('#black'), 'Display'); await page.click('#black'); await until(s => s.black, 'pressed'); await eventually('the Display over the video', async () => await guests() === 'green'); await eventually('small on the laptop', async () => await small() === 'green');
  const a = await status(); await wait(600); const b = await status(); assert.ok(b.position > a.position + 0.3 && b.sound > 0.2, 'the sound goes on'); assert.equal(await page.getAttribute('#black', 'aria-pressed'), 'true'); await shot('over-video'); await page.click('#black'); await eventually('the video again', async () => await guests() !== 'green');
});
test('after an item, with the background on and off, it is the Display and never black', async () => {
  await say('fadeOut', { seconds: 0.5 }); await until(s => s.state === 'waiting', 'stopped'); await eventually('the Display', async () => await guests() === 'green'); await say('background', { on: false }); await wait(1500); assert.equal(await guests(), 'green'); await say('background', { on: true });
  await play('Our story'); await say('play', { id: ids.Cake }); await until(s => s.currentId === ids.Cake && s.state === 'playing', 'a song after a video'); await eventually('the Display with the song', async () => await guests() === 'green');
});
test('another picture is chosen in Settings, while something plays, and one can be added there', async () => {
  await play('Cake'); await page.click('#gear'); await page.click('[data-part=settings]'); assert.equal(await page.getAttribute(`[data-display="${photos.Green}"]`, 'aria-pressed'), 'true'); await page.click(`[data-display="${photos.Blue}"]`); await eventually('blue for the guests', async () => await guests() === 'blue'); await shot('settings');
  assert.equal((await saved(page)).display, photos.Blue); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-gear=picture]')]); await pick.setFiles({ name: 'New one.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await page.evaluate(async () => { const c = new OffscreenCanvas(1600, 900), x = c.getContext('2d'); x.fillStyle = '#1a9a31'; x.fillRect(0, 0, 1600, 900); return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer())]; })) });
  await eventually('the new one', async () => await guests() === 'green'); const s = await saved(page); assert.equal(s.files[s.display].name, 'New one.jpg'); assert.equal((await status()).state === 'playing' || (await status()).doneIds.includes(ids.Cake), true); await page.click('[data-gear=close]');
});
test('a picture that is the Display says so in its list. When it is deleted, nothing breaks', async () => {
  await page.click('#tabs [data-tab=photos]'); assert.match(await page.locator('.card', { hasText: 'New one' }).textContent(), /Display/); await page.click('[data-edit=arrange]'); const { display } = await saved(page); await page.click(`[data-erase="${display}"]`); await page.waitForSelector('dialog.ask'); assert.match(await page.textContent('dialog.ask'), /Still used in “Display”/); await wait(450); await page.click('dialog.ask [value=yes]');
  await eventually('gone', async () => (await saved(page)).display === null); await eventually('black, because there is no picture', async () => await guests() === 'black'); await done(page); await play('Our story'); await eventually('the video plays', async () => await guests() !== 'black'); await page.click('#gear'); await page.click('[data-part=settings]'); await page.click(`[data-display="${photos.Green}"]`); await page.click('[data-gear=close]'); await page.click('#black'); await eventually('there again', async () => await guests() === 'green'); await page.click('#black'); await page.click('#tabs [data-tab=day]');
});

test('the filter shows one category in the day and in the lists, and leaves what plays alone', async () => {
  await play('Our story'); const rows = () => page.locator('#list .row .pick').allTextContents(), all = await rows(), before = await saved(page); await page.selectOption('#cat', 'Entrance'); await eventually('one item', async () => JSON.stringify(await rows()) === '["Guests arrive"]'); assert.equal(await page.locator('#list .row .no').textContent(), '01'); assert.equal((await status()).currentId, ids['Our story']);
  await page.click('#tabs [data-tab=music]'); assert.deepEqual((await page.locator('#cards .card .words b').allTextContents()).sort(), ['Song 1', 'Song 2'], 'songs without a category have the one of their item'); await page.selectOption('#cat', 'Video'); await page.click('#tabs [data-tab=videos]'); assert.equal(await page.locator('#cards .card').count(), 2, 'videos are in Video by themselves');
  await page.selectOption('#cat', 'Jamuan'); assert.match(await page.textContent('#cards'), /Nothing in Jamuan/); await page.click('#tabs [data-tab=day]'); assert.match(await page.textContent('#list'), /Nothing in Jamuan/); await page.selectOption('#cat', ''); assert.deepEqual(await rows(), all); const now = await saved(page); assert.deepEqual(now.parts, before.parts); await page.keyboard.press('q'); await until(s => s.quiet, 'the keys belong to the show again'); await page.keyboard.press('q');
});
test('an item gets a category, also a new one, and a new item takes the one that is shown', async () => {
  await openItem(page, 'Cake'); assert.equal(await page.inputValue('#fCat'), 'Cake Cutting'); await page.selectOption('#fCat', '+'); await page.keyboard.type('speech  time'); await page.click('[data-edit=save]'); await page.waitForSelector('body[data-mode=arrange]'); await eventually('saved', async () => (await saved(page)).parts.find(p => p.name === 'Cake').category === 'speech time'); assert.ok((await page.locator('#cat option').allTextContents()).includes('speech time'));
  await openItem(page, 'Cake'); await page.selectOption('#fCat', '+'); await page.keyboard.type('JAMUAN'); await page.keyboard.press('Enter'); assert.equal(await page.inputValue('#fCat'), 'Jamuan', 'one that is there already'); await saveItem(page); await eventually('the other one has gone', async () => !(await page.locator('#cat option').allTextContents()).includes('speech time'));
  await openItem(page, 'Cake'); await page.selectOption('#fCat', '+'); await page.keyboard.press('Enter'); assert.equal(await page.inputValue('#fCat'), 'Jamuan', 'nothing typed changes nothing'); await page.click('[data-edit=back]'); await page.waitForSelector('body[data-mode=arrange]');
  await page.selectOption('#cat', 'Jamuan'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('#addFiles')]); await pick.setFiles({ name: 'Dinner song.mp3', mimeType: 'audio/mpeg', buffer: readFileSync(join(media, 'Music/Song 3.mp3')) });
  await eventually('the new item', async () => (await saved(page)).parts.find(p => p.name === 'Dinner song')?.category === 'Jamuan'); assert.equal(await page.locator('#list .row').count(), 2); await page.selectOption('#cat', '');
  await page.click('#tabs [data-tab=music]'); await page.locator('.card', { hasText: 'Song 4' }).locator('select').selectOption('Playlist'); await eventually('a file', async () => Object.values((await saved(page)).files).find(f => f.name === 'Song 4.mp3').category === 'Playlist'); await done(page); await page.click('#tabs [data-tab=day]');
});
test('nothing went wrong on the way', () => assert.deepEqual(app.errors, []));

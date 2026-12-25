// Every way to put files into one part, pressed the way a person does it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed, start } from './help.mjs';

const media = (...f) => f.map(x => join(dirname(fileURLToPath(import.meta.url)), 'media', x));
let app, page, ids;
before(async () => { app = await start(8747); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await page.click('[data-go=prepare]'); });
after(() => app?.stop());
const show = () => page.evaluate(async () => (await import('/js/store.js')).loadShow());
const part = async id => { const s = await show(), p = id === 'backupmusic' ? s.backup : s.parts.find(x => x.id === id), names = l => l.map(x => s.files[x].name); return { kind: p.kind, songs: names(p.songs), photos: names(p.photos || []), picture: p.picture && s.files[p.picture].name, video: p.video && s.files[p.video].name }; };
const until = async (id, good) => { let p; for (let i = 0; i < 60; i++) { p = await part(id); if (good(p)) return p; await page.waitForTimeout(80); } assert.fail(JSON.stringify(p)); };
const press = async (button, ...files) => { const [pick] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click(button)]); await pick.setFiles(media(...files)); };
const open = async id => { if (await page.locator('#edit [data-close]').count()) await page.click('#edit [data-close]'); await page.click(`[data-open="${id}"]`); await page.waitForSelector('#edit [data-close]'); };

test('one photo gets a song, and stays for the whole song', async () => {
  const before = (await show()).parts.map(p => p.id); await press('#drop [data-add]', 'Photos/Photo 1.jpg'); await page.waitForSelector('#edit [data-close]');
  let id; for (let i = 0; i < 50 && !id; i++) { id = (await show()).parts.map(p => p.id).find(x => !before.includes(x)); await page.waitForTimeout(80); }
  assert.match(await page.innerText('#edit'), /\b1 photo\b/);
  await press('#edit [data-add^="audio"]', 'Music/Song 1.mp3'); const p = await until(id, x => x.songs.length); assert.deepEqual(p, { kind: 'photos', songs: ['Song 1.mp3'], photos: ['Photo 1.jpg'], picture: null, video: null });
  const [each, long] = await page.evaluate(async id => { const s = await (await import('/js/store.js')).loadShow(), l = await import('/js/logic.js'), p = s.parts.find(x => x.id === id); return [l.photoTime(p, s.files), s.files[p.songs[0]].duration]; }, id); assert.ok(Math.abs(each - long) < 0.1, `${each} of ${long}`);
  await press('#edit [data-add^="audio"]', 'Music/Song 3.mp3'); assert.deepEqual((await until(id, x => x.songs.length === 2)).songs, ['Song 1.mp3', 'Song 3.mp3']);
  await press('#edit [data-add="image/*"]', 'Photos/Photo 2.jpg', 'Photos/Photo 3.jpg'); assert.equal((await until(id, x => x.photos.length === 3)).photos.length, 3);
});
test('a song gets one picture on the big screen', async () => {
  await open(ids['Last song']); await press('#edit [data-set=screen][data-value=one]', 'Photos/Photo 4.jpg'); const p = await until(ids['Last song'], x => x.picture); assert.equal(p.picture, 'Photo 4.jpg'); assert.equal(p.kind, 'music'); assert.equal(p.songs.length, 1);
  await page.click('#edit [data-set=screen][data-value=none]'); await until(ids['Last song'], x => !x.picture);
});
test('a song becomes a slideshow', async () => { await press('#edit [data-set=screen][data-value=photos]', 'Photos/Photo 1.jpg', 'Photos/Photo 2.jpg'); const p = await until(ids['Last song'], x => x.photos.length === 2); assert.equal(p.kind, 'photos'); assert.equal(p.songs.length, 1); });
test('the backup music gets another song', async () => { const was = (await part('backupmusic')).songs.length; await open('backupmusic'); await press('#edit [data-add^="audio"]', 'Music/Song 4.mp3'); await until('backupmusic', x => x.songs.length === was + 1); });
test('Replace puts one file in the place of the other', async () => { await open(ids['Thank you']); await press('#edit [data-replace]', 'Videos/Our story.mp4'); assert.equal((await until(ids['Thank you'], x => x.video === 'Our story.mp4')).kind, 'video'); });
test('in the list, Replace is only on a placeholder, and goes away once the real file is in', async () => {
  await page.click('#edit [data-close]'); assert.equal(await page.locator('.rows [data-replace]').count(), 0, 'every part has its real file'); const before = (await show()).parts.map(p => p.id);
  const [pick] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('#drop [data-add]')]); await pick.setFiles({ name: 'Placeholder Cake.mp3', mimeType: 'audio/mpeg', buffer: readFileSync(media('Music/Song 2.mp3')[0]) });
  let id; for (let i = 0; i < 50 && !id; i++) { id = (await show()).parts.map(p => p.id).find(x => !before.includes(x)); await page.waitForTimeout(80); } const button = `.row [data-replace="${id}"]`; await page.waitForSelector(button); if (await page.locator('#edit [data-close]').count()) await page.click('#edit [data-close]'); assert.equal(await page.locator('.rows .row [data-replace]').count(), 1);
  await press(button, 'Music/Song 4.mp3'); await until(id, p => p.songs[0] === 'Song 4.mp3'); await page.waitForFunction(() => !document.querySelector('.rows .row [data-replace]')); await open(id); await press('#edit [data-replace]', 'Music/Song 3.mp3'); await until(id, p => p.songs.length === 1 && p.songs[0] === 'Song 3.mp3');
});
test('nothing is left over, and there are no errors', async () => { assert.deepEqual(app.errors, []); });

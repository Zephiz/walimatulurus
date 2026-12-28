// Every way to put files into one item, pressed the way a person does it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { done, saveItem, saved, seed, start } from './help.mjs';

const media = (...f) => f.map(x => join(dirname(fileURLToPath(import.meta.url)), 'media', x));
let app, page, ids;
before(async () => { app = await start(8747); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await page.click('[data-edit=arrange]'); });
after(() => app?.stop());
const show = () => saved(page), order = async () => (await show()).parts.map(p => p.id);
const part = async id => { const s = await show(), p = [...s.parts, ...s.backgrounds].find(x => x.id === id), names = l => l.map(x => s.files[x].name); return { kind: p.kind, songs: names(p.songs), photos: names(p.photos || []), picture: p.picture && s.files[p.picture].name, video: p.video && s.files[p.video].name }; };
const until = async (id, good) => { let p; for (let i = 0; i < 60; i++) { p = await part(id); if (good(p)) return p; await page.waitForTimeout(80); } assert.fail(JSON.stringify(p)); };
const press = async (button, ...files) => { if (button.includes('data-add=still') && await page.locator('#form [data-add=still]').count()) { await page.click('#form [data-add=still]'); button = '#fFaces [data-add=faceFile]'; } const [pick] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click(button)]); await pick.setFiles(files[0]?.buffer ? files : media(...files)); };
const open = async id => { await page.click(`#run .square[data-open="${id}"]`); await page.waitForSelector('body[data-mode=edit]'); };
const replace = async file => { await page.click('.track [data-more]'); await press('.menu [data-act=replace]', file); };
const holds = (what, n, text = '') => page.waitForFunction(([what, n, text]) => { const all = [...document.querySelectorAll(`#form ${what}`)]; return all.length === n && all.some(x => x.textContent.includes(text)) || !n && !all.length; }, [what, n, text]); // what the open item shows
const fresh = async before => { let id; for (let i = 0; i < 50 && !id; i++) { id = (await order()).find(x => !before.includes(x)); await page.waitForTimeout(80); } return id; };

test('one photo gets a song, and stays for the whole song', async () => {
  const before = await order(); await page.click('[data-edit=add]'); await press('#form :is([data-add=photos], [data-add=still])', 'Photos/Photo 1.jpg'); await holds('.photo', 1); assert.deepEqual(await order(), before, 'not in the show before Save'); await saveItem(page); const id = await fresh(before);
  assert.match(await page.innerText(`#list [data-row="${id}"]`), /\b1 photo\b/); await open(id);
  await press('#form [data-add=songs]', 'Music/Song 1.mp3'); await holds('.track', 1, 'Song 1'); await saveItem(page); const p = await until(id, x => x.songs.length); assert.deepEqual(p, { kind: 'photos', songs: ['Song 1.mp3'], photos: ['Photo 1.jpg'], picture: null, video: null });
  const [each, long] = await page.evaluate(async id => { const s = await (await import('/js/store.js')).loadShow(), l = await import('/js/logic.js'), p = s.parts.find(x => x.id === id); return [l.photoTime(p, s.files), s.files[p.songs[0]].duration]; }, id); assert.ok(Math.abs(each - long) < 0.1, `${each} of ${long}`);
  await open(id); await press('#form [data-add=songs]', 'Music/Song 3.mp3'); await holds('.track', 2, 'Song 3'); await press('#form :is([data-add=photos], [data-add=still])', 'Photos/Photo 2.jpg', 'Photos/Photo 3.jpg'); await holds('.photo', 3); await saveItem(page);
  const now = await until(id, x => x.songs.length === 2); assert.deepEqual(now.songs, ['Song 1.mp3', 'Song 3.mp3']); assert.deepEqual(now.photos, ['Photo 1.jpg', 'Photo 2.jpg', 'Photo 3.jpg']);
});
test('a song gets one picture on the projector, and it can be taken out', async () => {
  const id = ids['Last song']; await open(id); await press('#form :is([data-add=photos], [data-add=still])', 'Photos/Photo 4.jpg'); await holds('.photo', 1); await saveItem(page); const p = await until(id, x => x.picture); assert.equal(p.picture, 'Photo 4.jpg'); assert.equal(p.kind, 'music'); assert.equal(p.songs.length, 1);
  await open(id); await page.click('#form [data-drop="0"]'); await holds('.photo', 0); await saveItem(page); const q = await until(id, x => !x.picture); assert.equal(q.kind, 'music'); assert.equal(q.songs.length, 1);
});
test('a song becomes a slideshow', async () => { const id = ids['Last song']; await open(id); await press('#form :is([data-add=photos], [data-add=still])', 'Photos/Photo 1.jpg', 'Photos/Photo 2.jpg'); await holds('.photo', 2); await saveItem(page); const p = await until(id, x => x.photos.length === 2); assert.equal(p.kind, 'photos'); assert.equal(p.songs.length, 1); });
test('the background music gets another song', async () => { const was = (await part('backupmusic')).songs.length; await open('backupmusic'); await page.click('[data-songs=open]'); await press('#addFiles', 'Music/Song 4.mp3'); await page.waitForSelector('.sRow.on:has-text("Song 4")'); await page.click('[data-songs=done]'); await page.waitForFunction(n => document.querySelectorAll('#sRows .sRow').length === n, was + 1); await saveItem(page); await until('backupmusic', x => x.songs.length === was + 1); });
test('Replace puts one file in the place of the other', async () => { const id = ids['Thank you']; await open(id); await replace('Videos/Our story.mp4'); await holds('.track', 1, 'Our story'); assert.equal((await part(id)).video, 'Thank you.mp4', 'not before Save'); await saveItem(page); assert.equal((await until(id, x => x.video === 'Our story.mp4')).kind, 'video'); });
test('in the list, only a placeholder is marked and takes a file that is dropped on it, and it is an item like the others once the real file is in', async () => {
  assert.equal(await page.locator('#list .tag').count(), 0, 'every item has its real file'); const before = await order(), card = page.locator('.card:has-text("Song 4") .tile');
  await page.click('[data-edit=add]'); await press('#form [data-add=songs]', { name: 'Placeholder Cake.mp3', mimeType: 'audio/mpeg', buffer: readFileSync(media('Music/Song 2.mp3')[0]) }); await holds('.track', 1, 'Placeholder'); await saveItem(page);
  const id = await fresh(before), row = page.locator(`#list [data-row="${id}"]`); await row.locator('.tag').waitFor(); assert.equal(await page.locator('#list .tag').count(), 1);
  const over = async to => { let r = null, was; do { was = r?.y; r = await to.boundingBox(); await page.mouse.move(r.x + 150, r.y + r.height / 2, { steps: 8 }); await page.waitForTimeout(150); } while (r.y !== was); }; // near its edge the list scrolls by itself, so follow the row until it stands still
  const day = page.locator('#tabs [data-tab=day]'), drop = async to => { await page.click('#tabs [data-tab=music]'); await card.scrollIntoViewIfNeeded(); const a = await card.boundingBox(), d = await day.boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 8 }); await to.waitFor(); await over(to); await page.mouse.up(); }; // held over The day, the card opens it
  await drop(row); await until(id, p => p.songs[0] === 'Song 4.mp3'); await page.waitForFunction(() => !document.querySelector('#list .tag')); assert.equal((await order()).length, before.length + 1, 'it went into the item, not beside it');
  await drop(row); const after = await fresh([...before, id]); assert.deepEqual((await part(id)).songs, ['Song 4.mp3'], 'a finished item is never changed by a drop'); await page.click(`#list [data-remove="${after}"]`);
  await open(id); await replace('Music/Song 3.mp3'); await holds('.track', 1, 'Song 3'); await saveItem(page); await until(id, p => p.songs.length === 1 && p.songs[0] === 'Song 3.mp3');
});
test('nothing is left over, and there are no errors', async () => { await done(page); assert.deepEqual(app.errors, []); });

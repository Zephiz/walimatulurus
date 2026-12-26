// Dragging on the laptop, with everything in one panel: a file of a list over the tab "The day" into the day, and files from Windows to a place in the day, into a list, or onto a background.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { done, media, openItem, saved, seed, shots, start } from './help.mjs';

let app, page, ids; const wait = ms => page.waitForTimeout(ms), shot = n => page.screenshot({ path: join(shots, `drag-${n}.png`) });
const until = async (what, fn, ms = 6000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(50); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const names = async () => (await saved(page)).parts.map(p => p.name), tab = which => page.locator(`#tabs [data-tab=${which}]`), row = name => page.locator('#list .row', { hasText: name }).first(), card = name => page.locator('#cards .card', { hasText: name }).first(), middle = async at => { const b = await at.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const opened = which => until(`${which} is open`, async () => await tab(which).getAttribute('aria-selected') === 'true'), above = async name => { const b = await row(name).boundingBox(); return { x: b.x + b.width / 2, y: b.y + 3 }; };
// A card is lifted, and held over the tab until the day opens.
const lift = async name => { const c = await middle(card(name).locator('.tile')); await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 12, c.y + 12, { steps: 3 }); };
const over = async p => page.mouse.move(p.x, p.y, { steps: 6 });
// Files that come from Windows, held somewhere (over) or let go there (drop).
const bring = (kind, at, files) => page.evaluate(([kind, at, files]) => { const d = new DataTransfer(); for (const [name, type, b] of files) d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name, { type })); const el = document.elementFromPoint(at.x, at.y); return el.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: d, clientX: at.x, clientY: at.y })); }, [kind, at, files]);
const file = (path, name) => [name, /mp3$/.test(path) ? 'audio/mpeg' : /mp4$/.test(path) ? 'video/mp4' : 'image/jpeg', readFileSync(join(media, path)).toString('base64')], inShow = async name => Object.values((await saved(page)).files).find(f => f.name === name);

before(async () => { app = await start(8743); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('#list .row'); });
after(() => app?.stop());

test('a song of the list Music goes between two items', async () => {
  const before = await names(); await tab('music').click(); await opened('music'); await lift('Song 2'); await over(await middle(tab('day'))); await opened('day'); for (let i = 0; i < 3; i++) await over(await above('Photo slideshow')); await until('a line shows the place', () => page.isVisible('#list .drop')); await shot('between'); await page.mouse.up();
  await until('it is there', async () => (await names())[3] === 'Song 2'); assert.equal((await names()).length, before.length + 1); await opened('day'); await page.click('[data-job=unAdd]'); await until('taken out again', async () => (await names()).join() === before.join());
});
test('let go on the tab itself, it goes to the end', async () => {
  const before = await names(); await tab('videos').click(); await opened('videos'); await lift('Our story'); await over(await middle(tab('day'))); await wait(100); await page.mouse.up(); await until('at the end', async () => (await names()).length === before.length + 1 && (await names()).at(-1) === 'Our story'); await page.click('[data-job=unAdd]'); await until('taken out again', async () => (await names()).join() === before.join());
});
test('let go anywhere else, or with Esc, nothing happens and the list is back where it was', async () => {
  const before = await names(); await tab('music').click(); await page.fill('#search', 'song'); await lift('Song 3'); await over(await middle(tab('day'))); await opened('day'); await over({ x: 300, y: 300 }); await page.mouse.up(); await until('the list is back', () => card('Song 3').isVisible()); assert.equal(await page.inputValue('#search'), 'song'); assert.equal(await page.locator('.ghost').count(), 0);
  await lift('Song 3'); await over(await middle(tab('day'))); await opened('day'); await page.keyboard.press('Escape'); await page.mouse.up(); await until('the list is back', () => card('Song 3').isVisible()); assert.deepEqual(await names(), before); assert.equal(await page.locator('.ghost, #tabs .target, #list .drop').count(), 0); await page.fill('#search', '');
});
test('a file of a list goes into the open item', async () => {
  await openItem(page, 'Last song'); await tab('music').click(); await opened('music'); await lift('Song 2'); await over(await middle(tab('day'))); await until('the item is open', () => page.isVisible('#form')); await over(await middle(page.locator('#runBox'))); await page.mouse.up(); await until('two songs', async () => await page.locator('.track').count() === 2); await page.click('[data-edit=back]'); await wait(450); await page.click('dialog.ask button:has-text("Don’t save")'); await page.waitForSelector('body[data-mode=arrange]'); await done(page);
});
test('files from Windows between two items stand there, in their order', async () => {
  const before = await names(), files = [file('Music/Song 3.mp3', 'First.mp3'), file('Photos/Photo 2.jpg', 'Second.jpg')], at = await above('Our story'); await bring('dragover', at, files); await until('a line shows the place', () => page.isVisible('#list .drop')); await bring('drop', at, files);
  await until('both are there', async () => { const { parts, files } = await saved(page), of = p => [...p.songs, ...p.photos].map(id => files[id].name).join(); return of(parts[1]) === 'First.mp3' && of(parts[2]) === 'Second.jpg'; }); assert.equal((await names()).length, before.length + 2); assert.equal(await page.locator('#list .drop').count(), 0);
});
test('dropped in a list, they only go into the lists', async () => {
  const before = await names(); await tab('photos').click(); await opened('photos'); const files = [file('Photos/Photo 3.jpg', 'Only here.jpg')], at = await middle(page.locator('#lib')); await bring('dragover', at, files); await shot('into-list'); await bring('drop', at, files); await until('in the list', () => card('Only here').isVisible()); await until('saved', () => inShow('Only here.jpg')); assert.deepEqual(await names(), before);
});
test('held over a tab, that list opens, and there the file goes only into the list', async () => {
  const before = await names(), files = [file('Music/Song 3.mp3', 'To music.mp3')], at = await middle(tab('music')); await bring('dragover', at, files); await opened('music'); const lib = await middle(page.locator('#lib')); await bring('dragover', lib, files); await bring('drop', lib, files); await until('in the list', () => card('To music').isVisible()); assert.deepEqual(await names(), before);
  const day = await middle(tab('day')); await bring('dragover', day, files); await opened('day'); await bring('dragleave', day, files); assert.equal(await page.locator('#tabs .target').count() <= 1, true);
});
test('dropped on a background, a photo belongs to that background', async () => {
  await tab('day').click(); await page.click('[data-edit=arrange]'); await page.locator('#beds .row').first().scrollIntoViewIfNeeded(); const before = await names(), files = [file('Photos/Photo 4.jpg', 'Behind.jpg')], at = await middle(page.locator('#beds .row').first()); await bring('dragover', at, files); assert.equal(await page.locator('#beds .row.target').count(), 1); await shot('onto-background'); await bring('drop', at, files);
  const f = await until('saved', () => inShow('Behind.jpg')); await until('in the background', async () => (await saved(page)).backgrounds[0].photos.includes(f.id)); assert.deepEqual(await names(), before); await done(page);
});
test('locked for the event, nothing can be dragged in', async () => {
  const before = await names(); await page.click('#lock'); await until('locked', async () => (await saved(page)).lock); await tab('music').click(); await lift('Song 2'); await over(await middle(tab('day'))); await wait(700); assert.equal(await page.locator('.ghost').count(), 0); await page.mouse.up(); const files = [file('Photos/Photo 5.jpg', 'Locked.jpg')], at = await middle(page.locator('#runBox, #lib').filter({ visible: true }).first()); await bring('dragover', at, files); await bring('drop', at, files); await wait(500); assert.equal(await inShow('Locked.jpg'), undefined); assert.deepEqual(await names(), before);
});
test('no errors along the way', () => assert.deepEqual(app.errors, []));

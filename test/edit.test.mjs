// Changing the show on the laptop: an open item with Save, dragging, new files, and the lock for the event.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { done, media, openItem, saveItem, saved, seed, shots, slide, start } from './help.mjs';

let app, page, big, ids; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => st), near = (a, b, by = 0.02) => Math.abs(a - b) < by;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && await good(s)) return s; await wait(40); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'edit-fault.png') }); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && s.position > 0.05, `${id} plays`); }, names = async () => (await saved(page)).parts.map(p => p.name), part = async name => (await saved(page)).parts.find(p => p.name === name);
const quiet = async () => { await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading, 'nothing plays'); await wait(1100); }, answer = async text => { await wait(450); await page.click(`dialog.ask button:has-text("${text}")`); };
const eventually = async (fn, what, ms = 4000) => { const end = Date.now() + ms; let last; do { last = await fn(); if (last) return last; await wait(60); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'edit-fault.png') }); assert.fail(what); };
const hold = async (from, to, steps = 12) => { await from.scrollIntoViewIfNeeded(); const a = await from.boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await wait(120); await page.mouse.up(); }, row = name => page.locator('#list .row', { hasText: name }).first();
const above = async name => { const r = await row(name).boundingBox(); return { x: r.x + 150, y: r.y + 4 }; };

before(async () => {
  app = await start(8791, { height: 1000 }); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready'); await wait(300);
});
after(() => app?.stop());

test('an open item counts only after Save', async () => {
  await openItem(page, 'Cake'); assert.equal(await page.isDisabled('[data-edit=save]'), true); await page.fill('#fName', 'Cutting the cake'); await page.click('[data-end=repeat]'); await page.fill('#e-start', '1.5'); await page.press('#e-start', 'Enter'); await wait(600); assert.ok(await part('Cake'), 'nothing is saved yet'); assert.equal((await part('Cake')).atEnd, 'stop');
  await page.click('[data-edit=back]'); await answer('Keep editing'); assert.equal(await page.inputValue('#fName'), 'Cutting the cake'); await page.click('[data-edit=back]'); await answer('Don’t save'); await wait(500); assert.equal((await part('Cake')).atEnd, 'stop');
  await openItem(page, 'Cake'); await page.fill('#fName', 'Cutting the cake'); await page.fill('#fTime', '20:45'); await page.click('[data-end=repeat]'); await page.fill('#e-fadeOut', '2'); await page.press('#e-fadeOut', 'Enter'); await page.click('#fWait'); await page.fill('#fNote', 'After the speech'); await page.screenshot({ path: join(shots, 'screen-edit.png') }); await saveItem(page);
  const p = await eventually(() => part('Cutting the cake'), 'saved'); assert.deepEqual([p.time, p.atEnd, p.fadeOut, p.wait, p.note, p.start], ['20:45', 'repeat', 2, true, 'After the speech', 1]); await done(page);
});
test('Start and End can be pulled on the shape of the song, and it can be heard', async () => {
  await openItem(page, 'Last song'); await eventually(() => page.isVisible('#fWave .p, #fWave rect'), 'the shape'); const w = await page.locator('#fWave').boundingBox(); await hold(page.locator('[data-handle=start]'), { x: w.x + w.width * 0.2, y: w.y + 20 }); await hold(page.locator('[data-handle=end]'), { x: w.x + w.width * 0.8, y: w.y + 20 }); assert.match(await page.inputValue('#e-start'), /^0:0[5-7]\.\d$/); assert.match(await page.inputValue('#e-end'), /^0:2[3-5]\.\d$/);
  await quiet(); await page.click('#listen'); await answer('Play it'); await eventually(async () => /0:0[7-9]/.test(await page.textContent('#fAt')), 'it is heard from its start'); await page.click('#listen'); await saveItem(page); const p = await eventually(async () => { const x = await part('Last song'); return x.start > 5 && x; }, 'saved'); assert.ok(p.end > 22 && p.end < 26, String(p.end)); await done(page);
});
test('items are dragged to another place, taken out and put back', async () => {
  await page.click('[data-edit=arrange]'); const before = await names(); await hold(row('Last song').locator('.grip'), await above('Our story')); await eventually(async () => (await names())[1] === 'Last song', 'second now'); await hold(row('Last song').locator('.grip'), { ...await above('Thank you'), y: (await row('Thank you').boundingBox()).y + 50 }); await eventually(async () => (await names()).join() === before.join(), 'and back');
  await page.locator('#list .row', { hasText: 'Thank you' }).locator('[data-remove]').click(); await eventually(async () => !(await names()).includes('Thank you'), 'gone'); await page.click('[data-job=undo]'); await eventually(async () => (await names()).join() === before.join(), 'back in its place');
  await page.keyboard.press('Escape'); await done(page);
});
test('a file from the library is dragged into the run of show, or added with +, and Undo takes it out', async () => {
  const n = (await names()).length; await hold(page.locator('.card:has-text("Song 2") .tile'), await above('Photo slideshow')); await eventually(async () => (await names())[3] === 'Song 2', 'before the photos'); await page.click('[data-job=unAdd]'); await eventually(async () => (await names()).length === n, 'out again');
  await page.click('[data-edit=arrange]'); await page.click('.card:has-text("Song 3") [data-put]'); await eventually(async () => (await names()).at(-1) === 'Song 3', 'at the end'); await page.click('[data-job=unAdd]'); await eventually(async () => (await names()).length === n, 'out again'); await done(page);
});
test('songs and pictures in an open item: added from the library, put in another order, taken out', async () => {
  await openItem(page, 'Last song'); await page.click('.card:has-text("Song 2") [data-put]'); await eventually(async () => await page.locator('.track').count() === 2, 'two songs'); await hold(page.locator('.track >> nth=1 >> .grip'), await page.locator('.track >> nth=0').boundingBox().then(r => ({ x: r.x + 20, y: r.y + 2 }))); await eventually(async () => /Song 2/.test(await page.textContent('.track >> nth=0')), 'the other order');
  await page.click('.track >> nth=0 >> [data-more]'); await page.click('.menu [data-act=out]'); assert.equal(await page.locator('.track').count(), 1); await page.click('#tabs [data-tab=photos]'); await page.click('.card:has-text("Photo 2") [data-put]'); await page.click('.card:has-text("Photo 3") [data-put]'); await eventually(async () => await page.locator('.photo').count() === 2, 'two pictures'); await page.click('[data-drop="0"]'); assert.equal(await page.locator('.photo').count(), 1);
  await page.click('.track [data-more]'); await page.click('.menu [data-act=higher]'); assert.match(await page.textContent('.menu output'), /\+1/); await page.click('#runBar h2'); await page.click('[data-edit=back]'); await answer('Don’t save'); await wait(300); const s = await saved(page); assert.equal(s.parts.at(-1).songs.length, 1); assert.ok(!Object.values(s.files).some(f => f.key)); await page.click('#tabs [data-tab=music]'); await done(page);
});
test('a new item, with a file from the computer', async () => {
  await page.click('[data-edit=arrange]'); await page.click('[data-edit=add]'); await page.fill('#fName', 'Speech film'); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-add=video]')]); await chooser.setFiles(join(media, 'Videos/Thank you.mp4')); await eventually(() => page.isVisible('#fFilm video'), 'the film'); await saveItem(page); await eventually(async () => (await names()).at(-1) === 'Speech film', 'saved at the end'); assert.equal((await part('Speech film')).kind, 'video');
  await page.locator('#list .row', { hasText: 'Speech film' }).locator('[data-remove]').click(); await eventually(async () => !(await names()).includes('Speech film'), 'out'); await page.click('[data-job=forgetRemoved]'); await done(page);
});
test('locked for the event: nothing can be changed, and the show still runs', async () => {
  await page.click('#lock'); await eventually(async () => (await saved(page)).lock, 'locked'); for (const s of ['[data-edit=arrange]', '#addFiles', '[data-lift]']) assert.equal(await page.locator(s).filter({ visible: true }).count(), 0, s); const before = await names();
  await play(ids['First dance']); await wait(400); await page.click('#speech'); await until(s => s.quiet, 'Speech works'); await page.click('#speech'); await until(s => !s.quiet, 'and off'); await page.click('#auto'); await until(s => s.autoplay, 'Autoplay works'); await page.click('#auto'); await until(s => !s.autoplay, 'and off'); await row('Our story').locator('.pick').click(); await until(s => s.chosen, 'choosing works'); await page.keyboard.press('Escape');
  await hold(page.locator('.card:has-text("Song 2") .tile'), await above('Photo slideshow')); await page.setInputFiles('#pick', join(media, 'Photos/Photo 1.jpg')); await wait(500); assert.deepEqual(await names(), before); await page.click('#gear'); await page.click('[data-part=settings]'); assert.equal(await page.isDisabled('#fadeFor'), true); assert.equal(await page.isDisabled('[data-gear=default]'), true); await page.screenshot({ path: join(shots, 'screen-locked.png') }); await page.click('[data-gear=close]');
  await page.click('#lock'); await answer('Cancel'); assert.equal((await saved(page)).lock, true); await page.click('#lock'); await answer('Unlock'); await eventually(async () => !(await saved(page)).lock, 'unlocked'); await eventually(() => page.isVisible('[data-edit=arrange]'), 'the pencil is back');
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

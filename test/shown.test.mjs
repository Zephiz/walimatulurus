// What the lists say: how long each item is, where a file is used and what was passed over. A new item goes to its place by its time. And the sound can be turned off and on.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { done, openItem, saveItem, saved, seed, shots, start } from './help.mjs';

let app, page, big, ids; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => window.st || {}), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (what, fn, ms = 6000) => { const end = Date.now() + ms; let last; do { last = await fn(); if (last) return last; await wait(50); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'shown-fault.png') }); assert.fail(`${what}: ${JSON.stringify(last)}`); };
const row = name => page.locator('#list .row', { hasText: name }).first(), end = async name => (await row(name).locator('.end').innerText()).replace(/\s+/g, ' ').trim(), under = async name => (await row(name).locator('.words small').innerText()).trim(), signs = name => row(name).locator('.end svg').count(), plays = id => until('it plays', async () => { const s = await status(); return s.currentId === id && s.state === 'playing' && s.position > 0.05; }), names = async () => (await saved(page)).parts.map(p => p.name);
const card = name => page.locator('#cards .card', { hasText: name }).first(), used = async name => (await card(name).locator('.words small').last().innerText()).trim(), tab = id => page.click(`[data-tab=${id}]`), watch = () => page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });

before(async () => {
  app = await start(8797, { height: 1000 }); page = app.page; ids = await seed(page);
  await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), p = show.parts; p[0].time = '19:30'; p[1].time = '20:00'; p[2].time = '20:30'; p[4].atEnd = 'endless'; p[5].time = '22:00'; p[6].wait = true; await S.saveShow(show); }); await page.reload(); await page.waitForSelector('#list .row'); await watch();
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('ready', async () => (await status()).ready); await wait(300);
});
after(() => app?.stop());

test('each item says how long it is, and one that goes on shows its sign', async () => {
  assert.equal(await end('Our story'), '0:20'); assert.equal(await end('Cake'), '0:03', 'only the part between Start and End'); assert.equal(await end('Thank you'), '0:06'); assert.match(await end('Last song'), /^0:30/); assert.equal(await signs('Last song'), 1, 'and the hand of Manual'); assert.equal(await end('First dance'), ''); assert.equal(await signs('First dance'), 1, 'the sign of endless'); assert.match(await end('Guests arrive'), /Ready/);
  assert.equal(await under('Our story'), 'Lights down first'); assert.equal(await under('Thank you'), 'Video', 'the length isn’t said twice'); await page.click('[data-edit=arrange]'); await until('also while the list is changed', async () => /^0:03 · Song 3$/.test(await under('Cake'))); await done(page);
});
test('a file says where it is used', async () => {
  await tab('music'); assert.equal(await used('Song 1'), '01 · Background 1'); assert.equal(await used('Song 2'), '01, 04'); assert.equal(await used('Song 3'), '03 Cake'); assert.match(await card('Song 3').innerText(), /0:05/); await tab('videos'); assert.equal(await used('Our story'), '02 Our story'); await tab('photos'); assert.match(await used('Photo 1'), /^04, 05$/); assert.equal(await used('Photo 2'), '04 Photo slideshow'); assert.equal((await page.locator('#cards [data-hear]').count()), 0);
  await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(); show.parts.splice(5, 1); await S.saveShow(show); }); await page.reload(); await page.waitForSelector('#tabs'); await watch(); await until('ready', async () => (await status()).ready); await tab('videos'); assert.equal(await used('Thank you'), 'Not in the day'); await page.screenshot({ path: join(shots, 'shown-videos.png') }); await tab('day');
});
test('an item that was passed over says so, and a played one has its tick', async () => {
  assert.equal(await page.locator('text=Not played').count(), 0); await say('play', { id: ids['Guests arrive'] }); await plays(ids['Guests arrive']); assert.equal(await page.locator('text=Not played').count(), 0); await say('play', { id: ids['Photo slideshow'] }); await plays(ids['Photo slideshow']);
  await until('both are marked', async () => await end('Our story') === 'Not played' && await end('Cake') === 'Not played'); assert.match(await row('Guests arrive').locator('.end').getAttribute('title'), /Played/); assert.equal(await page.locator('text=Not played').count(), 2, 'nothing after it'); await page.screenshot({ path: join(shots, 'shown-day.png') });
  await say('play', { id: ids.Cake }); await plays(ids.Cake); await until('one is made up for', async () => await page.locator('text=Not played').count() === 1); assert.equal(await end('Our story'), 'Not played');
  await until('Cake is over', async () => (await status()).state === 'waiting'); await tab('music'); await page.click('.card:has-text("Song 4") .press:not(.hear)'); await until('a song of the list plays', async () => (await status()).currentId?.startsWith('file:')); await tab('day'); assert.equal(await page.locator('text=Not played').count(), 1, 'a song of the lists changes nothing'); await say('fadeOut', { seconds: 0.3 }); await until('nothing plays', async () => (await status()).state === 'waiting');
});
test('a new item with a time goes to its place in the day, and without one to the end', async () => {
  const add = async (name, time) => { if (await page.locator('[data-edit=arrange]').count()) await page.click('[data-edit=arrange]'); await page.click('[data-edit=new], #runBar button:has-text("Item")'); await page.waitForSelector('#fName'); await page.fill('#fName', name); if (time) await page.fill('#fTime', time); await saveItem(page); await until(`${name} is saved`, async () => (await names()).includes(name)); };
  await add('Speech of the MC', '20:15'); assert.deepEqual((await names()).slice(0, 4), ['Guests arrive', 'Our story', 'Speech of the MC', 'Cake']); await add('Group photo', ''); assert.equal((await names()).at(-1), 'Group photo'); await add('Doors open', '19:00'); assert.equal((await names())[0], 'Doors open'); await page.screenshot({ path: join(shots, 'shown-new.png') });
  await done(page); await openItem(page, 'Doors open'); await page.fill('#fTime', '21:00'); await saveItem(page); await wait(400); assert.equal((await names())[0], 'Doors open', 'an item that is there already stays where somebody put it'); await done(page);
});
test('the speaker sign and the word Muted turn the sound off and on, and the keys do too', async () => {
  await say('play', { id: ids['Last song'] }); await plays(ids['Last song']); const loud = async v => until(`${v}`, async () => { const s = await status(); return Math.abs(s.master - v) < 0.001 && Math.abs(s.sound - v) < 0.02; }); await say('master', { value: 0.6 }); await loud(0.6); assert.equal(await page.isVisible('#soundOn'), false);
  await page.click('#mute'); await loud(0); assert.equal(await page.getAttribute('#mute', 'aria-pressed'), 'true'); assert.equal((await status()).state, 'playing', 'it only makes no sound'); assert.equal(await page.inputValue('#master'), '0'); await wait(350); await page.click('#mute'); await loud(0.6); await wait(350); await page.click('#mute'); await loud(0); await wait(350); await page.click('#soundOn'); await loud(0.6); await until('the word is gone', async () => !await page.isVisible('#soundOn'));
  await wait(350); await page.click('#mute'); await loud(0); await page.locator('body').press('-'); await wait(300); await loud(0); await page.keyboard.press('+'); await loud(0.6); await wait(350); await page.dblclick('#mute'); await wait(500); await loud(0); await page.click('#mute'); await loud(0.6);
  // Down to nothing with the slider is a volume that somebody chose. The sign still brings sound back.
  await page.focus('#master'); await page.keyboard.press('Home'); await loud(0); await until('it says so', () => page.isVisible('#soundOn')); await wait(350); await page.click('#mute'); await until('it can be heard again', async () => (await status()).master >= 0.5);
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

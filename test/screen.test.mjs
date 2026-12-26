// The one screen on the laptop: the player, Speech, repeat now, the background, and playing from the lists.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { done, media, openItem, saveItem, saved, seed, shots, slide, start } from './help.mjs';

let app, page, big, ids; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => st), near = (a, b, by = 0.02) => Math.abs(a - b) < by;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && await good(s)) return s; await wait(40); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'screen-fault.png') }); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && s.position > 0.05, `${id} plays`); }, names = async () => (await saved(page)).parts.map(p => p.name), part = async name => (await saved(page)).parts.find(p => p.name === name);
const quiet = async () => { await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading, 'nothing plays'); await wait(1100); }, answer = async text => { await wait(450); await page.click(`dialog.ask button:has-text("${text}")`); };
const eventually = async (fn, what, ms = 4000) => { const end = Date.now() + ms; let last; do { last = await fn(); if (last) return last; await wait(60); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'screen-fault.png') }); assert.fail(what); };
const hold = async (from, to, steps = 12) => { await from.scrollIntoViewIfNeeded(); const a = await from.boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps }); await wait(120); await page.mouse.up(); }, row = name => page.locator('#list .row', { hasText: name }).first();
const above = async name => { const r = await row(name).boundingBox(); return { x: r.x + 150, y: r.y + 4 }; };

before(async () => {
  app = await start(8790, { height: 1000 }); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready'); await wait(300);
});
after(() => app?.stop());

test('the projector sign says how it is, and the first item is ready', async () => {
  assert.match(await page.textContent('#projector'), /^Projector$/); assert.equal(await page.textContent('#pName'), '01 · Guests arrive'); assert.equal(await page.textContent('#play'), 'Play'); assert.match(await page.textContent('#list .row.live'), /Ready/); assert.match(await page.textContent('#nextKey'), /^Next\s*Our story$/); assert.equal(await page.textContent('#dName'), 'Guests arrive'); assert.equal(await page.isVisible('#dCancel'), false);
});
test('Play, the place in the song, and the volume', async () => {
  await page.click('#play'); await until(s => s.state === 'playing' && s.position > 0.3, 'it plays'); await slide(page, '#seek', 0.5); await until(s => near(s.position, 10, 1.6), 'in the middle'); await slide(page, '#master', 0.5); await until(s => near(s.master, 0.5, 0.03), 'half as loud'); await slide(page, '#master', 0.8); await wait(700);
  const from = (await status()).currentId; await page.keyboard.press('ArrowRight'); await until(s => s.chosen && s.currentId === from, 'after a slider was used, the arrow key belongs to the show again'); await page.keyboard.press('Escape'); await until(s => !s.chosen, 'and Esc takes it back');
});
test('Next chooses, Play now plays, and Cancel takes it back', async () => {
  await wait(600); await page.click('#nextKey'); await until(s => s.chosen, 'chosen'); await eventually(async () => /^Play now\s*Our story$/.test(await page.textContent('#nextKey')), 'the button says what it plays'); assert.match(await row('Our story').textContent(), /Up next/); await page.click('#dCancel'); await until(s => !s.chosen, 'taken back'); await eventually(async () => /^Next\s*Our story$/.test(await page.textContent('#nextKey')) && !await page.isVisible('#dCancel'), 'Next again'); await wait(600);
  await page.click('#nextKey'); await until(s => s.chosen, 'chosen again'); await wait(900); await page.click('#nextKey'); await until(s => s.currentId === ids['Our story'] && s.position > 0.3, 'it plays'); assert.equal(await page.isVisible('#seen'), true); assert.match(await page.textContent('#under'), /Back to Guests arrive/); await page.click('#under [data-say=goBack]'); await until(s => s.currentId === ids['Guests arrive'], 'back');
});
test('repeat now: on and off for a normal song, and a repeating song can stop at its end', async () => {
  await play(ids.Cake); assert.equal(await page.getAttribute('#keep', 'aria-pressed'), 'false'); await page.click('#keep'); await until(s => s.goes, 'goes on'); await eventually(async () => await page.getAttribute('#keep', 'aria-pressed') === 'true', 'lit'); await wait(3500); assert.equal((await status()).currentId, ids.Cake, 'it began again'); await wait(500); await page.click('#keep'); await until(s => !s.goes, 'off again'); await until(s => s.state === 'waiting', 'and it ends', 5000);
  await play(ids['Guests arrive']); await eventually(async () => await page.getAttribute('#keep', 'aria-pressed') === 'true', 'an item that repeats is lit'); await page.click('#keep'); await until(s => !s.goes, 'not this time'); await say('moveTo', { at: 18.5 }); await until(s => s.state === 'waiting', 'it ends', 6000); assert.equal((await part('Guests arrive')).atEnd, 'repeat', 'the item itself didn’t change');
  await play(ids['Guests arrive']); await until(s => s.goes, 'the next time it repeats again');
});
test('Speech: down to 20%, the slider goes only to 20%, and its place is remembered', async () => {
  await play(ids['First dance']); await until(s => near(s.sound, s.master), 'loud'); const volume = async () => Number(await page.inputValue('#bedVol')), before = await volume(); await page.click('#speech'); await until(s => near(s.sound, s.master * 0.2), 'at 20%'); await eventually(async () => await volume() === 20, 'the slider says 20'); assert.equal(await page.isVisible('#bedMic'), true); await slide(page, '#bedVol', 1); await wait(300); assert.equal(await volume(), 20, 'it stops at 20'); assert.ok((await status()).speech <= 0.2);
  await slide(page, '#bedVol', 0.5); await until(s => near(s.sound, s.master * 0.1), 'at 10%, the middle of its line'); await eventually(async () => near((await saved(page)).quietTo, 0.1, 0.011), 'remembered'); await wait(800); await page.click('#speech'); await until(s => near(s.sound, s.master), 'loud again'); await eventually(async () => await volume() === before, 'the music slider is back where it was');
  await wait(700); await page.click('#speech'); await until(s => near(s.sound, s.master * 0.1), 'the next speech is at 10%'); await say('speech', { value: 0.9 }); await until(s => near(s.sound, s.master * 0.2), 'never above 20%'); await wait(600); await page.click('#speech'); await until(s => !s.quiet, 'off');
});
test('the background: its own play button, its switch, and Speech', async () => {
  await quiet(); await page.click('#bedNow'); await until(s => s.bed && near(s.bed.sound, 0.6 * s.master), 'it plays'); assert.equal(await page.isVisible('#bedNow'), false, 'it plays already'); await slide(page, '#bedVol', 0.3); await until(s => near(s.bed.sound, 0.3 * s.master, 0.03), 'quieter'); await eventually(async () => near((await saved(page)).backgrounds[0].volume, 0.3, 0.021), 'saved'); await page.click('#speech'); await until(s => near(s.bed.sound, 0.2 * s.master, 0.03), 'for a speech'); await page.click('#speech'); await until(s => near(s.bed.sound, 0.3 * s.master, 0.03), 'as before');
  await page.click('#bed b'); await until(s => !s.bed && !s.background, 'off'); await eventually(async () => (await saved(page)).background === false, 'saved'); await wait(1600); await page.click('#bed b'); await until(s => s.bed && s.background, 'switched on, it begins at once'); await wait(1100); await page.keyboard.press('m'); await until(s => !s.bed && s.background, 'stopped, but still on'); await eventually(() => page.isVisible('#bedNow'), 'and it can be started again');
});
test('the lists: a press starts at once when nothing plays, and goes to Up next when something does', async () => {
  await quiet(); await page.click('#tabs [data-tab=music]'); await page.click('.card:has-text("Song 3") .press:not(.hear)'); await until(s => s.currentId?.startsWith('file:') && s.state === 'playing', 'at once'); await play(ids['First dance']); await wait(300); await page.click('.card:has-text("Song 2") .press:not(.hear)'); const s = await until(s => s.chosen && s.nextId?.startsWith('file:'), 'up next'); assert.equal(s.currentId, ids['First dance']); await eventually(async () => /^Play now\s*Song 2$/.test(await page.textContent('#nextKey')), 'on the button'); assert.match(await page.textContent('.card.chosen'), /Song 2.*Next/); await page.keyboard.press('Escape'); await until(s => !s.chosen, 'taken back');
  await page.fill('#search', 'song 4'); await eventually(async () => await page.locator('#cards .card').count() === 1, 'found'); await page.keyboard.press('b'); await wait(300); assert.equal((await status()).black, false, 'a letter in the search is only a letter'); await page.click('#noSearch'); await eventually(async () => await page.locator('#cards .card').count() === 4, 'all again'); await page.locator('#search').blur();
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

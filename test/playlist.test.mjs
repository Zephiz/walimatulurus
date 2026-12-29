// A background with many songs: chosen with ticks, the song that is on, and another one at once, next, or when the background comes back.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { saved, seed, shots, slide, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, page, big, ids, song; const wait = ms => page.waitForTimeout(ms), shot = n => page.screenshot({ path: join(shots, `playlist-${n}.png`) });
const status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 8000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s && { state: s.state, bed: s.bed, bg: s.bg, currentId: s.currentId, background: s.background })}`); };
const play = async name => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.2, `${name} plays`); };
const heard = n => until(s => s.bed?.id === song[n] && s.bed.sound > 0.2 && s.bg.song === song[n], `song ${n} is heard`), chip = () => page.textContent('#bgNow'), pick = async n => { await page.click('#bgNow'); await page.click(`[data-bgsong="${song[n]}"]`); };
// Every sound of the projector window that is on now. There must never be two songs of a background at the same time.
const sounds = () => big.evaluate(() => window.all.filter(a => !a.paused && a.volume > 0.01).length);

before(async () => {
  app = await start(8759); ({ page } = app); ids = await seed(page); await app.context.addInitScript(() => { const A = window.Audio; window.all = []; window.Audio = function (...a) { const x = new A(...a); all.push(x); return x; }; });
  song = await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), by = {}; for (const f of Object.values(show.files)) { const n = f.name.match(/^Song (\d)/)?.[1]; if (n) { by[n] = f.id; f.category = n === '3' ? 'Jamuan' : 'Playlist'; } } show.fade = show.fadePause = 1; Object.assign(show.backgrounds[0], { name: 'Quiet songs', songs: [], photos: [], video: null }); await S.saveShow(show); return by; });
  await page.reload(); await page.waitForSelector('#list .row'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
});
after(() => app?.stop());

// The next song of the background stands directly left of its Play.
const inOrder = p => p.evaluate(() => { const all = ['#bgNow', '#bgSkip', '#bedNow', '#bed'].map(q => document.querySelector(q)).filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect()); return all.length > 2 && all.every((r, i) => !i || all[i - 1].right <= r.left + 1 && Math.abs(all[i - 1].top - r.top) < 8); });
test('songs are ticked in one list with the category Playlist, the search and Tick all. Only Save changes the show', async () => {
  await page.click('[data-edit=arrange]'); await page.locator('#beds [data-open]').first().click(); await page.waitForSelector('#sBox'); await page.click('[data-songs=open]'); assert.equal(await page.inputValue('#cat'), 'Playlist'); const names = () => page.locator('#sRows b').allTextContents(); assert.deepEqual(await names(), ['Song 1', 'Song 2', 'Song 4']);
  await page.click(`[data-tick="${song[2]}"]`); await page.click(`[data-tick="${song[4]}"]`); await page.click(`[data-tick="${song[2]}"]`); assert.match(await page.textContent('#sHead'), /1 song/); await page.click('[data-songs=all]'); assert.match(await page.textContent('#sHead'), /3 songs/); assert.equal(await page.getAttribute('.tickall', 'aria-checked'), 'true');
  await page.selectOption('#cat', ''); assert.equal((await names()).length, 4); await page.fill('#search', '3'); assert.deepEqual(await names(), ['Song 3']); await page.click(`[data-tick="${song[3]}"]`); await shot('choose'); await page.click('[data-songs=done]'); assert.equal(await page.inputValue('#cat'), ''); assert.deepEqual(await names(), ['Song 4', 'Song 1', 'Song 2', 'Song 3']);
  assert.deepEqual((await saved(page)).backgrounds[0].songs, []); await page.locator('[data-cutsong="0"]').click(); assert.deepEqual(await names(), ['Song 1', 'Song 2', 'Song 3']);
  const a = await page.locator('#sRows [data-item="0"] .grip').boundingBox(), b = await page.locator('#sRows [data-item="2"]').boundingBox(); await page.mouse.move(a.x + 9, a.y + 9); await page.mouse.down(); await page.mouse.move(b.x + 9, b.y + b.height + 24, { steps: 10 }); await page.mouse.up(); await wait(400); assert.deepEqual(await names(), ['Song 2', 'Song 3', 'Song 1']);
  await page.click('[data-songs=open]'); await page.keyboard.press('Escape'); assert.equal(await page.locator('body[data-choose]').count(), 0, 'Esc goes back to the background, not out of it'); assert.equal(await page.locator('body[data-mode=edit]').count(), 1); await page.click('[data-edit=save]'); await page.waitForSelector('body[data-mode=arrange]'); await wait(300); assert.deepEqual((await saved(page)).backgrounds[0].songs, [2, 3, 1].map(n => song[n])); await page.waitForTimeout(420); await page.click('[data-edit=done]'); await page.waitForTimeout(420);
});
test('the button says which song is on, and Next song goes to the one after it, softly and never two at once', async () => {
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('body'); await until(s => s.ready, 'the projector is ready'); assert.match(await chip(), /Quiet songs.*Song 2/s, 'the first one is known before it plays'); assert.equal((await status()).bed, null);
  assert.ok(await inOrder(page), 'list, next song, Play');
  await page.click('#bgSkip'); await until(s => s.bg.song === song[3], 'only the next one is another'); assert.equal((await status()).bed, null, 'and nothing is heard yet'); await page.click('#bedNow'); await heard(3); assert.match(await chip(), /Song 3/); await shot('during');
  await page.click('#bgSkip'); for (let i = 0; i < 14; i++) { assert.ok(await sounds() <= 1); await wait(60); } await heard(1); await page.click('#bgSkip'); await page.click('#bgSkip'); await heard(3); // 2, and then 3
});
test('a song in the menu begins at once. It is still there with its sign', async () => {
  await pick(1); await heard(1); await page.click('#bgNow'); assert.equal(await page.getAttribute(`[data-bgsong="${song[1]}"]`, 'aria-checked'), 'true'); const wide = async id => (await page.locator(id).boundingBox()).width; assert.ok(Math.abs(await wide('#bgMenu') - Math.max(240, await wide('#bgNow'))) <= 1, 'as wide as its button'); const lefts = await page.evaluate(() => ['#bedSeek', '#bedMute', '#bedVol', '#bgNow', '#bgSkip', '#bed'].map(id => document.querySelector(id).getBoundingClientRect().left)); assert.deepEqual(lefts, [...lefts].sort((a, b) => a - b), 'its line first, Play and Pause at the right'); await page.waitForFunction(() => document.querySelectorAll('#bedLine.waved #bedWave rect').length === 36 && document.querySelector('#bedWave rect.p'), null, { timeout: 9000 }); await shot('menu'); await page.keyboard.press('Escape'); assert.equal(await page.locator('#bgMenu').count(), 0);
});
test('while an item plays, a song and Next song only say what comes when the background is back', async () => {
  await play('Our story'); await until(s => !s.bed, 'the background is gone'); await pick(2); await wait(900); let s = await status(); assert.equal(s.bed, null); assert.equal(s.currentId, ids['Our story']); assert.equal(s.state, 'playing'); assert.equal(s.bg.song, song[2]); await page.click('#bgSkip'); await until(s => s.bg.song === song[3], 'the one after it');
  assert.ok((await status()).sound > 0.2, 'the film is still heard'); await say('pause'); s = await until(s => s.bed, 'the background on Pause'); await heard(3); await pick(1); await heard(1); assert.equal((await status()).state, 'paused'); await say('resume'); await until(s => s.state === 'playing' && !s.bed, 'the film again'); assert.ok(await sounds() <= 1);
});
test('stopped in the middle of a change, and started again: the song that was chosen comes', async () => {
  await say('fadeOut', { seconds: 0.4 }); await until(s => s.state === 'waiting', 'stopped'); await wait(1100); await say('backup'); await until(s => s.bed, 'on'); await wait(1100); await say('setBed', { song: song[3] }); await wait(80); await say('backup'); await until(s => !s.bed, 'off'); await wait(2400); assert.equal(await sounds(), 0); assert.equal((await status()).bg.song, song[3]); await say('backup'); await heard(3);
});
test('the line of the background song: its time, and another second of it, also before it is heard', async () => {
  const text = id => page.textContent(id), grey = () => page.evaluate(() => !!document.querySelector('#bedSeek').closest('.idle')), from = (a, b) => s => s.bg.at >= a && s.bg.at <= b, back = async () => { await say('fadeOut', { seconds: 0.2 }); await until(s => s.state === 'waiting', 'stopped'); await wait(1100); await say('backup'); };
  await pick(1); await heard(1); assert.equal(await text('#bedLong'), '0:12'); await until(from(1, 5), 'it goes on'); assert.match(await text('#bedAt'), /^0:0[0-5]$/); assert.equal(await grey(), false);
  await slide(page, '#bedSeek', 0.6); let s = await until(from(6.5, 9), 'another second'); assert.equal(s.bed.id, song[1]); assert.equal(await sounds(), 1); await wait(900); assert.ok(Math.abs(Number(await page.inputValue('#bedSeek')) - (await status()).bg.at) < 1.6, 'the line goes on from there'); await shot('line');
  await play('Our story'); await until(s => !s.bed, 'the background is gone'); await wait(1800); const stands = (await status()).bg.at; await wait(600); s = await status(); assert.equal(s.bg.at, stands, 'it stands still'); assert.equal(await grey(), true);
  await slide(page, '#bedSeek', 0.25); await until(from(2.4, 3.6), 'moved while an item plays'); const now = await status(); assert.equal(now.bed, null); assert.equal(now.currentId, ids['Our story']); assert.ok(now.sound > 0.2 && now.position > s.position, 'the item goes on'); await back(); await until(s => s.bed && from(2.4, 6)(s), 'it is heard from there');
  await play('Our story'); await until(s => !s.bed, 'gone again'); await pick(2); await until(s => s.bg.song === song[2] && s.bg.at === 0, 'one that was never heard'); assert.equal(await text('#bedLong'), '0:08'); await slide(page, '#bedSeek', 0.5); await until(from(3.4, 4.6), 'where it begins'); await back(); await until(s => s.bed?.id === song[2] && from(3.4, 7)(s), 'it begins there');
  await play('Our story'); await until(s => !s.bed, 'gone'); await pick(1); await slide(page, '#bedSeek', 0.5); await until(from(5, 7), 'song 1 in the middle'); await pick(3); await until(s => s.bg.song === song[3] && s.bg.at === 0, 'another one begins at its beginning'); await back(); await heard(3);
});
test('a song of the list that goes on is changed in the edit screen: what is on plays to its end', async () => {
  await page.evaluate(async id => { const S = await import('/js/store.js'); await navigator.locks.request('wedding-save', async () => { const show = await S.loadShow(); show.backgrounds[0].songs = show.backgrounds[0].songs.filter(x => x !== id); await S.saveShow(show); }); }, song[1]); assert.ok((await status()).bed);
  await page.click('#bgSkip'); await until(s => s.bed && s.bg.song !== song[3], 'the next one'); assert.ok(await sounds() <= 1);
});
test('a phone does the same, and so does a phone by itself', async () => {
  const c = await page.context().browser().newContext({ ...devices['Pixel 7'] }), p = await c.newPage(); p.on('pageerror', e => app.errors.push(e.message)); await p.goto(app.at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app=phone]'); const by = await seed(p); assert.ok(by);
  const own = await p.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), by = {}; for (const f of Object.values(show.files)) { f.online = true; const n = f.name.match(/^Song (\d)/)?.[1]; if (n) by[n] = f.id; } show.backgrounds[0].songs = [by[1], by[2], by[4]]; await S.saveCopy(show); return by; });
  await p.reload(); await p.waitForSelector('#bedNow:not([hidden]):not(:disabled)'); const says = async (n, on) => { await p.waitForFunction(([t, on]) => { const e = document.querySelector('#bgNow'); return e.textContent.includes(t) && e.classList.contains('on') === on; }, [`Song ${n}`, on], { timeout: 8000 }); };
  await says(1, false); assert.ok(await inOrder(p), 'list, next song, Play'); await p.tap('#bgNow'); await p.tap('#bgSkip'); await says(2, false); await p.tap(`[data-bgsong="${own[4]}"]`); await says(4, true); assert.equal(await p.textContent('#bedLong'), '0:30'); await p.locator('#bedSeek').evaluate(e => { e.value = 20; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await p.waitForTimeout(3200); const line = Number(await p.inputValue('#bedSeek')); assert.ok(line >= 21 && line <= 26, `the line goes on from 20: ${line}`); await p.tap('#bgSkip'); await says(1, true); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the screen'); await p.screenshot({ path: join(shots, 'playlist-phone.png') }); await c.close();
});
test('nothing went wrong on the way', () => assert.deepEqual(app.errors.filter(e => !/404/.test(e)), []));

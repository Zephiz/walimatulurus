import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { seed, start } from './help.mjs';

let app, page, big, ids;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st);
const wait = ms => page.waitForTimeout(ms);
const until = async (good, what, ms = 4000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(60); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };

before(async () => {
  app = await start(8741); page = app.page; ids = await seed(page);
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
});
after(() => app?.stop());
const play = async name => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05, `${name} plays`); };

test('Next needs two presses, and a nervous double press only chooses', async () => {
  await play('Our story'); await wait(1300);
  await say('next'); await wait(200); await say('next'); await wait(400);
  const s = await status(); assert.equal(s.currentId, ids['Our story']); assert.equal(s.nextId, ids.Cake); assert.equal(s.chosen, true);
  await wait(300); await say('next'); await until(s => s.currentId === ids.Cake, 'the second press starts it');
});
test('Go back returns to the same second', async () => {
  await play('Our story'); await say('moveTo', { at: 9 }); await until(s => s.position > 9, 'moved');
  await play('First dance'); await say('goBack');
  const s = await until(s => s.currentId === ids['Our story'], 'back'); assert.ok(Math.abs(s.position - 9.5) < 1.2, `at ${s.position}`);
});
test('Fade out: the sound falls, a second press is silent at once, and Go back still works', async () => {
  await play('Our story'); await say('fadeOut', { seconds: 3 }); await until(s => s.fading, 'fading'); await wait(300);
  await say('space'); const s = await until(s => !s.fading && !s.leaving, 'silent', 800);
  assert.equal(s.state, 'waiting'); assert.equal(s.undo.name, 'Our story');
});
test('Fade out while paused stays silent', async () => {
  await play('Our story'); await wait(1100); await say('pause'); await until(s => s.state === 'paused' && s.level === 0, 'paused');
  await say('fadeOut', { seconds: 3 }); for (let i = 0; i < 5; i++) { assert.equal(await big.evaluate(() => [...document.querySelectorAll('video')].some(v => v.src && !v.paused && v.volume > 0)), false); await wait(80); }
});
test('Pause in the last moment, then Play: the item is over, and doesn’t begin again in silence', async () => {
  await play('Our story'); await wait(1100); await say('moveTo', { at: 19 }); await until(s => s.position > 19.05, 'near the end'); await page.evaluate(() => new Promise(ok => setTimeout(() => { line.postMessage({ to: 'guest', order: 'pause' }); ok(); }, (19.78 - st.position) * 1000))); await wait(900);
  if ((await status()).state === 'paused') await say('resume'); const s = await until(s => s.state === 'waiting', 'it is over', 1500); assert.equal(s.currentId, null); await wait(1100);
});
test('a late Space after the end does not start the next item', async () => {
  await play('Cake'); await say('moveTo', { at: 2.4 }); await until(s => s.state === 'waiting', 'ended'); await say('space'); await wait(500);
  assert.equal((await status()).state, 'waiting'); await wait(1100); await say('space'); await until(s => s.currentId === ids['Photo slideshow'], 'then it starts');
});
test('with Autoplay on, the next item follows', async () => {
  await say('auto', { on: true }); await play('Cake'); await say('moveTo', { at: 2.4 }); await until(s => s.currentId === ids['Photo slideshow'], 'next started');
});
test('an item chosen by hand comes next by itself with Autoplay on, and waits for Play without it', async () => {
  await play('Cake'); await say('choose', { id: ids['First dance'] }); await say('moveTo', { at: 2.4 }); await until(s => s.currentId === ids['First dance'], 'the chosen one starts');
  await say('auto', { on: false }); await play('Cake'); await say('choose', { id: ids['First dance'] }); await say('moveTo', { at: 2.4 }); const s = await until(s => s.state === 'waiting', 'waits'); assert.equal(s.nextId, ids['First dance']); await wait(1100);
});
test('Next starts the next item with one press when Autoplay is on, and a second press just after it does nothing', async () => {
  await say('auto', { on: true }); await play('Our story'); await wait(2200); await say('next', { id: ids.Cake, go: false }); await until(s => s.currentId === ids.Cake, 'it starts'); await wait(500);
  await say('next', { id: ids['Photo slideshow'], go: false }); await wait(600); const s = await status(); assert.equal(s.currentId, ids.Cake); assert.equal(s.chosen, false); await say('auto', { on: false });
});
test('repeat now holds the item, and only for this time', async () => {
  await play('Cake'); await say('keep', { on: true }); await say('moveTo', { at: 2.5 }); await wait(1300);
  const s = await status(); assert.equal(s.currentId, ids.Cake); assert.ok(s.position < 2); assert.deepEqual([s.keep, s.goes], [true, true]);
  await play('Our story'); const t = await status(); assert.deepEqual([t.keep, t.goes], [false, false]);
});
test('Speech lowers the sound and the next item is normal again', async () => {
  await play('First dance'); await wait(1200);
  await say('quiet', { on: true }); await until(s => s.quiet && s.sound < 0.21, 'quiet'); await say('quiet', { on: false }); await until(s => s.sound > 0.75, 'loud again');
  await say('quiet', { on: true }); await play('Last song'); await until(s => !s.quiet && s.sound > 0.75, 'normal');
});
test('Background music starts at once and leaves the plan as it was', async () => {
  await play('Our story'); await say('backup'); await wait(700); let s = await status(); assert.equal(s.state, 'playing', 'it never cuts off an item'); assert.equal(s.bed, null); await say('fadeOut', { seconds: 0.2 }); await until(s => s.state === 'waiting' && !s.fading, 'the item is over');
  if (!(await status()).bed) await say('backup'); s = await until(s => s.bed?.sound > 0.2, 'background'); assert.equal(s.state, 'waiting'); assert.equal(s.nextId, ids.Cake); assert.equal(s.undo.name, 'Our story'); await say('goBack'); await until(s => s.currentId === ids['Our story'] && !s.bed, 'back again');
});
test('an item with a missing file never reaches guests', async () => {
  await play('Our story');
  await page.evaluate(async id => { const S = await import('/js/store.js'); const show = await S.loadShow(); const f = show.files[show.parts.find(p => p.id === id).video]; const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); await d.removeEntry(`${f.id}.${f.ext}`); }, ids['Thank you']);
  await say('reload'); await wait(300); await say('play', { id: ids['Thank you'] }); const s = await until(s => s.problem, 'problem said');
  assert.match(s.problem.text, /missing/); assert.equal(s.currentId, ids['Our story']); assert.equal(s.state, 'playing');
});
test('the projector shows nothing but the show', async () => {
  assert.equal((await big.evaluate(() => document.body.innerText)).trim(), ''); assert.equal(await big.evaluate(() => getComputedStyle(document.getElementById('stage')).cursor), 'none');
});
test('no errors along the way', () => assert.deepEqual(app.errors, []));

test('a change that arrives while an item is starting does not stop it from starting', async () => {
  await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading, 'quiet', 6000); await wait(1100);
  await say('choose', { id: ids['First dance'] }); await wait(300);
  await say('play', { id: ids.Cake }); await say('reload'); await say('reload'); await until(s => s.currentId === ids.Cake && s.state === 'playing', 'it starts anyway');
});
test('only one thing is heard at a time: the first one fades out all the way before the next one begins, also the background', async () => {
  await app.page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(); show.fade = 1; show.background = true; show.backgrounds[0].songs = [Object.values(show.files).find(f => f.type === 'song').id]; await S.saveShow(show); window.line.postMessage({ to: 'guest', order: 'reload' }); }); await wait(500);
  await big.evaluate(() => { window.both = 0; const all = () => [...document.querySelectorAll('video,audio')]; const made = new Set(all()), play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { made.add(this); return play.call(this); }; setInterval(() => { const n = [...made].filter(m => !m.paused && !m.ended && !m.muted && m.volume > 0.03).length; if (n > 1) window.both++; }, 30); });
  const none = async what => { assert.equal(await big.evaluate(() => window.both), 0, what); }; await play('Our story'); await wait(900); await say('play', { id: ids.Cake }); let s = await until(s => s.currentId === ids.Cake, 'Cake is on'); assert.equal(s.held, true); assert.ok(s.position < 0.1, `it waits at its beginning: ${s.position}`); s = await until(s => !s.held && s.position > 0.3, 'and begins'); await none('a song after a video'); assert.ok(s.position < 1.2, 'from its beginning');
  await wait(600); await say('pause'); await until(s => s.bed && s.bed.sound > 0.1, 'the background', 8000); await say('play', { id: ids['Our story'] }); await until(s => s.currentId === ids['Our story'] && !s.held && s.position > 0.3, 'a video after the background'); await none('the background too');
  await wait(800); await say('play', { id: ids.Cake }); await until(s => s.held, 'it waits'); await wait(600); await say('pause'); await until(s => s.state === 'paused', 'Pause while it waits'); await wait(1500); await say('resume'); await until(s => s.state === 'playing' && !s.held && s.position > 0.2, 'then it begins', 6000);
  await wait(700); await say('play', { id: ids['Our story'] }); await until(s => s.held, 'it waits again'); await say('fadeOut', { seconds: 1 }); s = await until(s => s.state === 'waiting' && !s.fading, 'stopped before it began'); assert.equal(s.doneIds.filter(id => id === ids['Our story']).length <= 1, true); await none('at no moment');
});

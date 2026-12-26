// Any song, video or photo at any time, Autoplay and the items that wait, the background music, the key for a singer, and karaoke.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { media, saved, seed, start } from './help.mjs';

let app, page, big, ids, files;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms), pick = name => `file:${files[name]}`;
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && !s.held && s.position > 0.05, `${id} plays`); };
const change = async fn => { await page.evaluate(`(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), part = name => show.parts.find(p => p.name === name); await (${fn})(show, part); await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); window.wants = show.changed; })()`); await page.waitForFunction(() => window.st?.changedShow === window.wants); };
const auto = on => change(`show => { show.autoplay = ${on}; show.background = true; }`);
const reset = async () => { await auto(false); await say('fadeOut', { seconds: 1 }); await say('photoAway'); await until(s => s.state === 'waiting' && !s.fading && !s.bed, 'quiet'); await say('startOver'); await wait(1100); };
const film = readFileSync(join(media, 'Videos/Thank you.mp4')), karaoke = name => ({ name: `${name}.mp4`, mimeType: 'video/mp4', buffer: Buffer.concat([film, Buffer.from(name)]) });

before(async () => {
  app = await start(8755); page = app.page; ids = await seed(page);
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await page.reload(); await page.waitForSelector('body[data-app]'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  // What the projector really plays through the tool that changes the key can be listened to here.
  await app.context.addInitScript(() => { const go = AudioNode.prototype.connect; window.ears = []; AudioNode.prototype.connect = function (to, ...a) { if (to instanceof AudioDestinationNode) { const an = this.context.createAnalyser(); an.fftSize = 32768; an.smoothingTimeConstant = 0; go.call(this, an); window.ears.push(an); } return go.call(this, to, ...a); }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  files = await page.evaluate(async () => { const s = await (await import('/js/store.js')).loadShow(); return Object.fromEntries(Object.values(s.files).map(f => [f.name.replace(/\.\w+$/, ''), f.id])); });
});
after(() => app?.stop());

test('nothing is heard before the first item', async () => { await wait(1500); const s = await status(); assert.equal(s.state, 'waiting'); assert.equal(s.bed, null); assert.equal(s.nextId, ids['Guests arrive']); });
test('Autoplay off: an item ends, soft music comes, and Play stops it', async () => {
  await play(ids.Cake); await say('moveTo', { at: 2.4 }); const s = await until(s => s.bed, 'background music', 4000); assert.equal(s.state, 'waiting'); assert.equal(s.nextId, ids['Photo slideshow']);
  await until(s => s.bed?.sound > 0.2, 'it is heard'); await say('space'); await until(s => s.currentId === ids['Photo slideshow'] && !s.bed, 'the next item');
});
test('after Fade out it stays silent', async () => { await reset(); await play(ids.Cake); await say('fadeOut', { seconds: 1 }); await wait(3300); const s = await status(); assert.equal(s.state, 'waiting'); assert.equal(s.bed, null); });
test('an item that says silence, and the switch off, both keep it silent', async () => {
  await reset(); await change(`(show, part) => { part('Cake').atEnd = 'silence'; }`); await play(ids.Cake); await say('moveTo', { at: 2.4 }); await until(s => s.state === 'waiting', 'ended'); await wait(1800); assert.equal((await status()).bed, null);
  await change(`(show, part) => { part('Cake').atEnd = 'stop'; }`); await say('background', { on: false }); await play(ids.Cake); await say('moveTo', { at: 2.4 }); await until(s => s.state === 'waiting', 'ended'); await wait(1800); assert.equal((await status()).bed, null);
  await say('background', { on: true }); await until(s => s.bed, 'turned on again in the gap'); await say('background', { on: false }); await until(s => !s.bed, 'and off');
});
test('the button starts and stops it, and a double press is one press', async () => {
  const twice = async () => { await say('backup'); await wait(120); await say('backup'); await wait(500); const s = await status(); return !!s.bed && s.background; }, stops = async () => { await wait(900); if ((await status()).bed) await say('backup'); await until(s => !s.bed, 'stopped'); await wait(1100); }, plays = {};
  await say('background', { on: true }); await until(s => s.bed, 'on'); await reset(); plays.on = await twice(); await stops(); assert.equal((await status()).background, true, 'the switch stays on');
  await say('background', { on: false }); await until(s => !s.background, 'the switch is off'); plays.off = await twice(); await stops();
  await say('background', { on: true }); await play(ids['Our story']); await wait(700); await say('pause'); await until(s => s.state === 'paused' && !s.bed, 'paused'); await wait(500); plays.paused = await twice(); assert.deepEqual(plays, { on: true, off: true, paused: true });
});
test('Autoplay goes from item to item, and stops at one that waits', async () => {
  await reset(); await change(`(show, part) => { part('First dance').wait = true; part('Photo slideshow').songs = []; part('Photo slideshow').photoSeconds = 1; part('Photo slideshow').photos.length = 3; }`); await auto(true);
  await play(ids.Cake); await say('moveTo', { at: 2.4 }); await until(s => s.currentId === ids['Photo slideshow'], 'follows by itself'); const s = await until(s => s.bed, 'the background music while it waits', 8000); assert.equal(s.state, 'waiting'); assert.equal(s.nextId, ids['First dance']);
  await wait(800); await say('space'); await until(s => s.currentId === ids['First dance'], 'a press starts it');
});
test('Autoplay: Endless is switched off for this time, somebody moves to the end, and the next item starts, unless it has the hand', async () => {
  await reset(); await change(`(show, part) => { part('Cake').atEnd = 'endless'; part('Cake').start = part('Cake').end = null; part('Photo slideshow').wait = false; part('First dance').wait = false; }`); await auto(true);
  const skip = async () => { await play(ids.Cake); await until(s => s.endless, 'endless'); await wait(1200); await say('keep', { on: false }); await until(s => !s.endless && !s.goes, 'not endless this time'); await say('moveTo', { at: (await status()).length - 1.5 }); };
  await skip(); await until(s => s.currentId === ids['Photo slideshow'], 'the next one starts'); await change(`(show, part) => { part('Photo slideshow').wait = true; }`);
  await skip(); let s = await until(s => s.state === 'waiting', 'it waits at the hand'); assert.equal(s.nextId, ids['Photo slideshow']); await wait(1100);
  await play(ids.Cake); await wait(2200); await say('next', { id: ids['Photo slideshow'], go: false }); await until(s => s.chosen, 'Next gets an item with the hand ready'); assert.equal((await status()).currentId, ids.Cake);
  await change(`(show, part) => { part('Cake').atEnd = 'stop'; part('Photo slideshow').wait = false; part('First dance').wait = true; }`); await auto(false);
});
test('a song from the library leaves the order as it was, and Autoplay plays the next song in the library', async () => {
  await reset(); await play(ids['Our story']); await play(pick('Song 3')); let s = await status(); assert.equal(s.nextId, ids.Cake); assert.equal(s.undo.name, 'Our story'); await auto(true); assert.equal((await status()).then, null);
  await say('moveTo', { at: 2.4 }); s = await until(s => s.currentId === pick('Song 4') || s.state === 'waiting', 'ended', 5000);
  assert.equal(s.state, 'waiting', 'Song 4 belongs to First dance, which waits'); await change(`(show, part) => { part('First dance').wait = false; }`);
  await play(pick('Song 3')); assert.equal((await status()).then, pick('Song 4')); await say('moveTo', { at: 2.4 }); s = await until(s => s.currentId === pick('Song 4'), 'the next song'); assert.equal(s.nextId, ids.Cake); await say('fadeOut', { seconds: 1 }); await until(s => s.state === 'waiting' && !s.fading && !s.justEnded, 'gone, and a press counts again'); await say('space'); await until(s => s.currentId === ids.Cake, 'and the show goes on');
});
test('a photo over music: the music carries on, and a video brings its own picture', async () => {
  await reset(); await play(ids['Last song']); await wait(500); await say('play', { id: pick('Photo 2') }); let s = await until(s => s.still, 'the photo'); assert.equal(s.currentId, ids['Last song']); assert.equal(s.state, 'playing'); assert.equal(s.still.name, 'Photo 2');
  await until(async () => await big.evaluate(() => [...document.querySelectorAll('.still')].some(i => i.classList.contains('on') && i.naturalWidth > 0)), 'on the projector'); await say('photoAway'); s = await until(s => !s.still, 'away'); assert.equal(s.state, 'playing');
  await say('play', { id: pick('Photo 3') }); await until(s => s.still, 'another one'); await play(ids['Our story']); await until(s => !s.still, 'the video has the screen');
});
test('a photo takes the place of a video, which can come back', async () => {
  await reset(); await play(ids['Our story']); await wait(900); await say('play', { id: pick('Photo 1') }); let s = await until(s => s.still && s.state === 'waiting', 'the photo'); assert.equal(s.undo.name, 'Our story'); await until(s => s.bed, 'with soft music'); await say('goBack'); s = await until(s => s.currentId === ids['Our story'], 'back'); await until(s => !s.still && !s.bed, 'as before');
});
test('the key goes up and down, is heard, and the speed stays the same', async () => {
  await reset(); const id = ids['Last song'], hz = () => big.evaluate(() => { let best = [0, -200]; for (const an of ears) { const d = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(d); d.forEach((v, i) => { if (v > best[1]) best = [i * an.context.sampleRate / an.fftSize, v]; }); } return best[0]; });
  await play(id); await wait(300); assert.equal(await page.locator('#under [data-key]').count(), 0, 'only a song that is sung has its key here'); await change(`(show, part) => { part('Last song').note = 'Aida sings'; }`); for (let i = 0; i < 2; i++) await page.click('#under [data-key="1"]'); await until(s => s.key === 2, 'two higher'); await wait(1500); assert.ok(Math.abs(await hz() - 349 * 2 ** (2 / 12)) < 4, `up: ${await hz()}`);
  const a = await status(), t = Date.now(); await wait(1500); const b = await status(), ran = (Date.now() - t) / 1000; assert.ok(Math.abs(b.position - a.position - ran) < 0.35, `${b.position - a.position} in ${ran}`);
  for (let i = 0; i < 5; i++) await page.click('#under [data-key="-1"]'); await until(s => s.key === -3, 'three lower'); await wait(1500); assert.ok(Math.abs(await hz() - 349 * 2 ** (-3 / 12)) < 4, `down: ${await hz()}`);
  await wait(600); assert.equal((await saved(page)).files[files['Song 4']].key, -3, 'it is remembered'); await play(pick('Song 4')); assert.equal((await status()).key, -3, 'also when it is played from the library'); await play(ids['First dance']); assert.equal((await status()).key, -3, 'and in the other item that uses the song'); for (let i = 0; i < 3; i++) await page.click('#under [data-key="1"]'); await until(s => s.key === 0, 'its own key again');
});
test('Karaoke has its own list, stays out of the run of show, and nothing follows it by itself', async () => {
  await reset(); await page.click('#tabs [data-tab=karaoke]'); const { length } = (await saved(page)).parts;
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#addFiles')]); await chooser.setFiles([karaoke('Dia'), karaoke('Endless Love')]); await page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 2); assert.equal(await page.getAttribute('#tabs [data-tab=karaoke]', 'aria-selected'), 'true');
  await page.click('[data-edit=arrange]'); await page.click('.card:has-text("Dia") [data-key="1"]'); await page.click('[data-edit=done]'); await page.click('#tabs [data-tab=videos]'); assert.equal(await page.locator('#cards .card').count(), 2, 'the two videos of the show'); await page.waitForFunction(n => import('/js/store.js').then(S => S.loadShow()).then(s => s.parts.length === n && Object.values(s.files).filter(f => f.karaoke).length === 2 && Object.values(s.files).some(f => f.karaoke && f.key === 1)), length);
  // It is chosen while another song plays. Then it waits, and the key can still be changed before it starts.
  await auto(true); await play(pick('Song 3')); await page.click('#tabs [data-tab=karaoke]'); await page.click('.card:has-text("Dia") .press:not(.hear)'); let s = await until(s => s.chosen && s.nextId?.startsWith('file:') && s.currentId === pick('Song 3'), 'chosen'); const dia = s.nextId; await say('moveTo', { at: 2.4 }); await until(s => s.state === 'waiting' && !s.justEnded, 'the song ended, and the video waits for Play');
  await page.click('#under [data-key="1"]'); await page.waitForFunction(id => import('/js/store.js').then(S => S.loadShow()).then(s => s.files[id].key === 2), dia.slice(5)); await page.click('#play'); s = await until(s => s.state === 'playing' && s.currentId === dia, 'karaoke plays'); assert.equal(s.then, null); assert.equal(s.key, 2);
  await say('moveTo', { at: 5 }); s = await until(s => s.state === 'waiting', 'ended'); await until(s => s.bed, 'then soft music'); assert.equal(s.nextId, ids['Guests arrive']);
  await wait(1100); await page.click('.card:has-text("Endless Love") .press:not(.hear)'); s = await until(s => s.state === 'playing' && s.currentId?.startsWith('file:'), 'when nothing plays, a press starts it at once'); assert.notEqual(s.currentId, dia); assert.equal(s.then, null); assert.equal(s.key, 0, 'each video has its own key');
});
test('search on the laptop: type, Enter chooses, and the show’s keys work again after it', async () => {
  const one = () => page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 1);
  await reset(); await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'song 4'); await one(); await page.press('#search', 'Enter'); await until(s => s.nextId === pick('Song 4'), 'chosen'); await wait(300); assert.equal((await status()).state, 'waiting', 'Enter never starts it');
  await page.waitForFunction(() => document.activeElement?.tagName !== 'INPUT'); await page.keyboard.press(' '); await until(s => s.currentId === pick('Song 4') && s.state === 'playing' && s.position > 0.7, 'Space plays it'); await page.fill('#search', 'zzz'); await page.waitForFunction(() => !document.querySelector('#cards .card') && /Nothing found/.test(document.querySelector('#cards').textContent));
  await page.keyboard.type(' bq'); await wait(200); const t = await status(); assert.deepEqual([t.state, t.black, t.quiet], ['playing', false, false], 'letters in the search are only letters'); await page.fill('#search', 'song 3'); await one(); await page.press('#search', 'Enter'); const s = await until(s => s.chosen && s.nextId === pick('Song 3'), 'up next'); assert.equal(s.currentId, pick('Song 4'), 'what plays goes on');
  await page.click('#noSearch'); await page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 4); await page.locator('#search').blur(); await page.keyboard.press(' '); await until(s => s.state === 'paused', 'Space belongs to the show');
});
test('no errors along the way', () => assert.deepEqual(app.errors, []));

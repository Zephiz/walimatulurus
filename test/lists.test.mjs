// Any song, video or photo at any time, Autoplay and the items that wait, the background music, the key for a singer, and karaoke.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { done, media, playFile, pressFiles, saved, seed, shots, start } from './help.mjs';

let app, page, big, ids, files;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms), pick = name => `file:${files[name]}`;
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && !s.held && s.position > 0.05, `${id} plays`); };
const change = async fn => { await page.evaluate(`(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), part = name => show.parts.find(p => p.name === name); await (${fn})(show, part); await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); window.wants = show.changed; })()`); await page.waitForFunction(() => window.st?.changedShow === window.wants); };
const reset = async () => { await change(`show => { show.background = true; }`); await say('fadeOut', { seconds: 1 }); await say('photoAway'); await until(s => s.state === 'waiting' && !s.fading && !s.bed, 'quiet'); await say('startOver'); await wait(1100); };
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
test('an item that ended waits with the background, and a press starts the next one', async () => {
  await reset(); await change(`(show, part) => { part('First dance').wait = true; }`); await play(ids.Cake); await say('moveTo', { at: 2.4 }); const s = await until(s => s.bed, 'the background music while it waits', 8000); assert.equal(s.state, 'waiting'); assert.equal(s.nextId, ids['Photo slideshow']);
  await wait(1100); await say('space'); await until(s => s.currentId === ids['Photo slideshow'], 'a press starts it');
});
test('a song from the library leaves the order as it was, and the show goes on after it', async () => {
  await reset(); await play(ids['Our story']); await play(pick('Song 3')); let s = await status(); assert.equal(s.nextId, ids.Cake); assert.equal(s.undo.name, 'Our story');
  await say('moveTo', { at: 2.4 }); s = await until(s => s.state === 'waiting' && !s.justEnded, 'ended, and a press counts again', 5000); assert.equal(s.nextId, ids.Cake); await say('space'); await until(s => s.currentId === ids.Cake, 'and the show goes on');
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
test('a karaoke video stands under Videos with a key of its own, and what is chosen waits for Play', async () => {
  await reset(); await page.click('#tabs [data-tab=music]'); const { length } = (await saved(page)).parts;
  await (await pressFiles(page)).setFiles([karaoke('Dia karaoke'), karaoke('Endless Love karaoke')]); await page.waitForSelector('#tabs [data-tab=videos][aria-selected=true]'); await page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 4);
  await page.click('[data-edit=arrange]'); assert.equal(await page.locator('.card:has-text("Our story") [data-key]').count(), 0); await page.click('.card:has-text("Dia") [data-key="1"]'); await page.waitForTimeout(420); await page.click('[data-edit=done]'); await page.waitForTimeout(420); await page.waitForFunction(n => import('/js/store.js').then(S => S.loadShow()).then(s => s.parts.length === n && Object.values(s.files).some(f => /^Dia/.test(f.name) && f.key === 1)), length);
  // It is chosen while another song plays. Then it waits, and the key can still be changed before it starts.
  await play(pick('Song 3')); await wait(450); await page.click('.card:has-text("Dia") .press:not(.hear)'); let s = await until(s => s.chosen && s.nextId?.startsWith('file:') && s.currentId === pick('Song 3'), 'chosen'); const dia = s.nextId; await say('moveTo', { at: 2.4 }); await until(s => s.state === 'waiting' && !s.justEnded, 'the song ended, and the video waits for Play');
  await page.click('#under [data-key="1"]'); await page.waitForFunction(id => import('/js/store.js').then(S => S.loadShow()).then(s => s.files[id].key === 2), dia.slice(5)); await page.click('#play'); s = await until(s => s.state === 'playing' && s.currentId === dia, 'karaoke plays'); assert.equal(s.key, 2);
  await say('moveTo', { at: 5 }); s = await until(s => s.state === 'waiting', 'ended'); await until(s => s.bed, 'then soft music'); assert.equal(s.nextId, ids['Guests arrive']);
  await wait(1100); await playFile(page, 'Endless Love'); s = await until(s => s.state === 'playing' && s.currentId?.startsWith('file:'), 'when nothing plays, the second press starts it'); assert.notEqual(s.currentId, dia); assert.equal(s.key, 0, 'each video has its own key');
});
test('search on the laptop: type, Enter chooses, and the show’s keys work again after it', async () => {
  const one = () => page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 1);
  await reset(); await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'song 4'); await one(); await page.press('#search', 'Enter'); await until(s => s.nextId === pick('Song 4'), 'chosen'); await wait(1000); assert.equal((await status()).state, 'waiting', 'Enter never starts it');
  await page.waitForFunction(() => document.activeElement?.tagName !== 'INPUT'); await page.keyboard.press(' '); await until(s => s.currentId === pick('Song 4') && s.state === 'playing' && s.position > 0.7, 'Space plays it'); await page.fill('#search', 'zzz'); await page.waitForFunction(() => !document.querySelector('#cards .card') && /Nothing found/.test(document.querySelector('#cards').textContent));
  await page.keyboard.type(' bq'); await wait(200); const t = await status(); assert.deepEqual([t.state, t.black, t.quiet], ['playing', false, false], 'letters in the search are only letters'); await page.fill('#search', 'song 3'); await one(); await page.press('#search', 'Enter'); const s = await until(s => s.chosen && s.nextId === pick('Song 3'), 'up next'); assert.equal(s.currentId, pick('Song 4'), 'what plays goes on');
  await page.click('#noSearch'); await page.waitForFunction(() => document.querySelectorAll('#cards .card').length === 4); await page.locator('#search').blur(); await page.keyboard.press(' '); await until(s => s.state === 'paused', 'Space belongs to the show');
});
test('Replace puts another file everywhere the old one was, from the list or a new one. A placeholder goes, a real file stays', async () => {
  await change(`async show => { const f = Object.values(show.files).find(f => f.name.startsWith('Our story')); show.files.held000000000001 = { ...f, id: 'held000000000001', name: 'Placeholder Video montaj.mp4', path: null }; const p = structuredClone(show.parts.find(p => p.video)); show.others = { ...show.others, akad: [{ ...p, id: 'akadfilm', name: 'Montaj', video: 'held000000000001', start: 1, end: 2 }] }; show.parts.push({ ...p, id: 'dayfilm1', name: 'Video montaj', video: 'held000000000001', start: 1, end: 2 }); show.backgrounds.push({ ...show.backgrounds[0], id: 'bedfilm1', name: 'Film', songs: [], photos: [], video: 'held000000000001', from: 'dayfilm1' }); }`);
  const show = () => saved(page), box = page.locator('dialog.ask'), swap = async name => { await page.locator('#cards .card', { hasText: name }).first().locator('[data-swap]').click(); await box.waitFor(); await wait(450); }, shot = name => page.screenshot({ path: join(shots, `${name}.png`) }), shut = () => box.waitFor({ state: 'detached' });
  await page.click('#tabs [data-tab=videos]'); await page.click('[data-edit=arrange]'); const story = files['Our story'], thanks = files['Thank you']; await shot('replace-list'); await swap('Video montaj'); const says = await box.innerText(); for (const x of [/Replace “Video montaj”/, /“Video montaj”/, /“Montaj \(/, /“Background Film”/, /Our story/, /Thank you/]) assert.match(says, x); assert.equal(await box.locator('[value=yes]').isDisabled(), true);
  await box.locator('label', { hasText: 'Thank you' }).click(); await shot('replace-choose'); await box.locator('[value=yes]').click(); await shut(); let s = await show(); await page.waitForFunction(() => /“Video montaj” replaced by “Thank you” in/.test(document.querySelector('#news').textContent)); for (let i = 0; i < 40 && s.files.held000000000001; i++) { await wait(100); s = await show(); }
  const film = s.parts.find(p => p.id === 'dayfilm1'), other = s.others.akad.find(p => p.id === 'akadfilm'); assert.deepEqual([film.video, film.name, film.start, film.end, other.video, other.start, s.backgrounds.find(b => b.id === 'bedfilm1').video, !!s.files.held000000000001], [thanks, 'Video montaj', 0, null, thanks, 0, thanks, false]); await shot('replace-done'); await page.click('#news [data-job=forgetFilled]'); await wait(800);
  await swap('Thank you'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), box.locator('[value=new]').click()]); await pick.setFiles([karaoke('Zz the right film')]); await page.waitForFunction(() => /“Thank you” replaced by “Zz the right film” in/.test(document.querySelector('#news').textContent)); await wait(600); s = await show(); const right = Object.values(s.files).find(f => f.name.startsWith('Zz the right')).id;
  assert.deepEqual([s.parts.find(p => p.id === 'dayfilm1').video, s.others.akad[0].video, s.backgrounds.find(b => b.id === 'bedfilm1').video, !!s.files[thanks], s.parts.some(p => p.video === thanks)], [right, right, right, true, false]); assert.equal(await page.locator('#cards .card', { hasText: 'Thank you' }).locator('[data-swap]').isDisabled(), true, 'nothing uses it now'); await page.click('#news [data-job=forgetFilled]'); await wait(800);
  await swap('Zz the right film'); await box.locator('[value=no]').click(); await shut(); assert.equal((await show()).parts.find(p => p.id === 'dayfilm1').video, right); await swap('Zz the right film'); await box.locator('label', { hasText: 'Thank you' }).click(); await box.locator('[value=yes]').click(); await shut(); await done(page); await wait(400); assert.equal((await show()).parts.find(p => p.id === 'dayfilm1').video, thanks);
  await page.click('#tabs [data-tab=day]'); await page.click('[data-edit=arrange]'); await page.locator('#list .row', { hasText: 'Video montaj' }).locator('[data-remove]').click(); await page.click('#tabs [data-tab=videos]'); await wait(500); await swap('Thank you'); await box.locator('label', { hasText: 'Our story' }).click(); await box.locator('[value=yes]').click(); await shut(); await page.click('[data-edit=undo]'); await wait(700);
  s = await show(); assert.deepEqual([s.parts.find(p => p.id === 'dayfilm1')?.video, s.others.akad[0].video], [story, story], 'an item that was removed before comes back with the new file, and Replace itself stays');
});
test('Rename gives a file another title, and the item that uses it keeps its own name', async () => {
  const box = page.locator('dialog.ask'), id = files['Song 3'], name = async () => (await saved(page)).files[id].name, press = async () => { await page.locator(`[data-file="${id}"] [data-rename]`).click(); await box.waitFor(); await wait(450); }, uses = async () => (await saved(page)).parts.filter(p => p.songs.includes(id)).map(p => p.name), was = await uses(); assert.ok(was.length);
  await page.click('#tabs [data-tab=music]'); await page.click('[data-edit=arrange]'); await wait(500); await press(); assert.equal(await box.locator('#askText').inputValue(), 'Song 3'); await page.screenshot({ path: join(shots, 'rename.png') }); await page.keyboard.type('Lagu untuk potong kek'); await page.keyboard.press('Enter'); await box.waitFor({ state: 'detached' }); await page.waitForFunction(id => document.querySelector(`[data-file="${id}"] b`).textContent === 'Lagu untuk potong kek', id); await wait(400); assert.equal(await name(), 'Lagu untuk potong kek.mp3'); assert.deepEqual(await uses(), was);
  await press(); await box.locator('#askText').fill(''); await box.locator('[value=yes]').click(); await box.waitFor({ state: 'detached' }); await press(); await box.locator('#askText').fill('Nothing'); await box.locator('[value=no]').click(); await box.waitFor({ state: 'detached' }); await wait(400); assert.equal(await name(), 'Lagu untuk potong kek.mp3', 'an empty name or Cancel changes nothing');
  await press(); await box.locator('#askText').fill('Song 3'); await box.locator('[value=yes]').click(); await box.waitFor({ state: 'detached' }); await done(page); await wait(400); assert.equal(await name(), 'Song 3.mp3');
});
test('a file that is added stands at the top of its list, and is seen at once', async () => {
  await change(`async show => { const L = await import('/js/logic.js'), f = Object.values(show.files).find(f => f.name.startsWith('Song 1')); for (let i = 1; i <= 25; i++) { const id = 'many' + String(i).padStart(12, '0'); show.files[id] = { ...f, id, name: 'Many ' + i + '.mp3', path: null }; } show.def = L.snapshot(show); }`);
  await page.click('#tabs [data-tab=music]'); await page.waitForFunction(() => document.querySelectorAll('#cards .card').length > 25); const last = () => page.evaluate(() => document.querySelector('#cards .card:last-child').scrollIntoView());
  const song = n => ({ name: `Zz new ${n}.mp3`, mimeType: 'audio/mpeg', buffer: Buffer.concat([readFileSync(join(media, 'Music/Song 2.mp3')), Buffer.from(`new ${n}`)]) }), top = name => page.waitForFunction(name => { const c = document.querySelector('#cards .card'), r = c.getBoundingClientRect(), box = document.querySelector('#lib').getBoundingClientRect(); return c.textContent.includes(name) && r.top >= box.top - 1 && r.bottom <= Math.min(box.bottom, innerHeight) + 1; }, name);
  await last(); await (await pressFiles(page)).setFiles([song(1)]); await top('Zz new 1'); await last(); await (await pressFiles(page)).setFiles([song(2)]); await top('Zz new 2'); assert.match(await page.locator('#cards .card').nth(1).innerText(), /Zz new 1/);
});
test('no errors along the way', () => assert.deepEqual(app.errors, []));

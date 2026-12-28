// Every song and video sounds about equally loud: how loud a file is gets measured once, and a loud one is played softer.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/js/logic.js';
import { Loudness } from '../public/js/loudness.js';
import { saved, seed, start } from './help.mjs';

const tone = (high, secs, rate = 48000) => Float32Array.from({ length: secs * rate }, (_, i) => high * Math.sin(2 * Math.PI * 997 * i / rate)), measure = (channels, rate = 48000) => { const l = new Loudness(rate), step = 1152; for (let i = 0; i < channels[0].length; i += step) l.add(channels.map(c => c.subarray(i, i + step))); return l.value; };
const near = (a, b, by = 0.06) => Math.abs(a - b) <= by, softer = lufs => 10 ** ((-16 - lufs) / 20);

test('the measure is the one of the standard: a full tone in one of two channels is -3 LUFS', () => {
  const full = tone(1, 3), none = new Float32Array(full.length); assert.ok(near(measure([full, none]), -3.01)); assert.ok(near(measure([full, full]), 0)); assert.ok(near(measure([full]), 0), 'one channel is heard from both speakers'); assert.ok(near(measure([tone(0.1, 3, 44100)], 44100), -20)); assert.equal(measure([none]), -70);
  const late = new Float32Array(48000 * 9); late.set(tone(0.5, 3), 48000 * 6); assert.ok(near(measure([late]), -6.02, 0.5), 'silence at the beginning doesn’t count');
});
test('a loud file is played softer, and a soft one or one that nobody measured stays as it is', () => {
  assert.equal(L.evenOf({ loud: null }), 1); assert.equal(L.evenOf(undefined), 1); assert.equal(L.evenOf({ loud: -19 }), 1); assert.equal(L.evenOf({ loud: -16 }), 1); assert.ok(near(L.evenOf({ loud: -6 }), 0.316, 0.001));
});
test('what was measured is kept with the file, for every device, also by a page that doesn’t know it', () => {
  const file = { id: 'aaaaaaaa', type: 'song', name: 'A.mp3', ext: 'mp3', duration: 60, size: 5 }, one = L.cleanShow({ ...L.emptyShow(), files: { aaaaaaaa: file } }); assert.equal(one.files.aaaaaaaa.loud, null); const two = structuredClone(one); two.files.aaaaaaaa.loud = -9.24; const d = L.diffShow(one, two); assert.ok(L.onlyFound(d, one), 'nobody has to save that');
  const now = L.cleanShow(L.applyDiff(one, d)); assert.equal(now.files.aaaaaaaa.loud, -9.2); const { loud: _, ...old } = file; assert.equal(L.applyDiff(now, { v: 2, top: {}, parts: {}, gone: [], files: { aaaaaaaa: { ...old, online: true } }, noFiles: [], marks: {} }).files.aaaaaaaa.loud, -9.2);
});

let app, page, big, ids, song; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 9000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s && { state: s.state, sound: s.sound, bed: s.bed, master: s.master, currentId: s.currentId })}`); };
before(async () => { app = await start(8763); ({ page } = app); ids = await seed(page); });
after(() => app?.stop());

test('a laptop measures its songs and videos by itself', async () => {
  await page.reload(); await page.waitForSelector('#list .row');
  let files; for (let i = 0; i < 80; i++) { files = Object.values((await saved(page)).files); if (files.every(f => f.type === 'photo' || f.loud !== null)) break; await wait(500); }
  for (const f of files) if (f.type === 'photo') assert.equal(f.loud, null); else assert.ok(f.loud < -10 && f.loud > -30, `${f.name}: ${f.loud}`);
});
test('the projector plays a loud song, a loud video and a loud background softer', async () => {
  song = await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), by = {}; for (const f of Object.values(show.files)) { if (f.type === 'video') f.loud = -10; const n = f.name.match(/^Song (\d)/)?.[1]; if (n) { by[n] = f.id; f.loud = { 1: -6, 2: -19, 3: -12, 4: -22 }[n]; } } Object.assign(show.backgrounds[0], { songs: [by[1], by[2]], photos: [], video: null, volume: 0.6 }); show.fade = show.fadePause = 0.5; await S.saveShow(show); return by; });
  await page.reload(); await page.waitForSelector('#list .row'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('body'); await until(s => s.ready, 'the projector is ready');
  const show = await saved(page), video = show.parts.find(p => p.id === ids['Our story']); await say('play', { id: video.id }); await until(s => s.currentId === video.id && near(s.sound, video.volume * s.master * softer(-10), 0.01), 'a loud video');
  for (const p of show.parts.filter(p => p.kind === 'music' && p.songs.length)) { await say('play', { id: p.id }); await until(s => s.currentId === p.id && near(s.sound, p.volume * s.master * L.evenOf(show.files[s.trackId]), 0.01), p.name); await wait(1100); }
  await say('fadeOut', { seconds: 0.4 }); await until(s => s.state === 'waiting' && !s.fading, 'stopped'); await wait(1100); if (!(await status()).bed) await say('backup'); await say('setBed', { song: song[1] }); await until(s => s.bed?.id === song[1] && near(s.bed.sound, 0.6 * s.master * softer(-6), 0.01), 'a loud song of the background');
  await say('setBed', { song: song[2] }); await until(s => s.bed?.id === song[2] && near(s.bed.sound, 0.6 * s.master, 0.01), 'a soft one stays as it is');
});
test('an item with several songs has a piece of the line for each of them. A press on a name goes to that song', async () => {
  await say('play', { id: ids['Guests arrive'] }); await until(s => s.currentId === ids['Guests arrive'] && s.position > 0.3, 'it plays'); const names = page.locator('.part button b'), cuts = () => page.evaluate(() => (document.querySelector('#seek').style.getPropertyValue('--cuts').match(/linear-gradient/g) || []).length);
  assert.deepEqual(await names.allTextContents(), ['Song 1', 'Song 2']); assert.equal(await cuts(), 1); assert.equal(await page.locator('.part.on b').textContent(), 'Song 1'); assert.equal(await page.locator('.part.on button').getAttribute('data-from'), '0', 'a press on the song that plays goes to that place in it'); assert.equal(await page.locator('.part.on button').getAttribute('data-say'), null);
  await page.locator('.part button').nth(1).click(); await until(s => s.track === 1 && s.position < 14, 'the second song'); await page.waitForFunction(() => document.querySelector('.part.on b')?.textContent === 'Song 2'); assert.match(await page.getAttribute('#seek', 'aria-valuetext'), /Song 2/);
  await page.click('#skipSong'); await until(s => s.track === 0 && s.position < 3 && s.state === 'playing', 'this item goes round, so after its last song the first one'); await page.click('#skipSong'); await until(s => s.track === 1, 'the next song'); await page.click('#keep'); await page.click('[data-way=repeat]'); await until(s => s.loops, 'Repeat song holds this one'); await page.click('#skipSong'); await until(s => s.track === 0 && !s.loops, 'until somebody goes to the next one');
  await say('play', { id: ids['Last song'] }); await until(s => s.currentId === ids['Last song'], 'one song'); await page.waitForFunction(() => !document.querySelector('.part')); assert.equal(await cuts(), 0); assert.ok(await page.locator('#skipSong').isHidden());
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

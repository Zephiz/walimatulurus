// The phone without a laptop: it plays the show itself, and nothing that is pressed there changes the show.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { media, shots, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, phone, context; const net = { files: {}, gone: new Set(), asked: [] }, ids = { film: 'aaaaaaaaaaaaaaaa', thanks: 'bbbbbbbbbbbbbbbb', photo: 'cccccccccccccccc' }, song = n => String(n).repeat(16);
const first = (req, res) => {
  const file = req.url.match(/^\/media\/(\w+)\./)?.[1]; if (!file) return false; const data = net.files[file]; net.asked.push(file); if (!data || net.gone.has(file)) { res.writeHead(404); res.end(); return true; }
  const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity);
  res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': { a: 'video/mp4', b: 'video/mp4', c: 'image/jpeg' }[file[0]] || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${data.length}` } : {}), 'Content-Length': to - from + 1 }); res.end(data.subarray(from, to + 1)); return true;
};
const until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 60)); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const text = s => phone.textContent(s), film = () => phone.evaluate(() => { const v = [...document.querySelectorAll('#own .slot.on video')].find(x => x.src); return v && { at: v.currentTime, on: !v.paused, src: v.src, show: Number(getComputedStyle(v.closest('.slot')).opacity) }; });
const kept = () => phone.evaluate(async () => { const s = await (await import('/js/store.js')).loadCopy(); return JSON.stringify([s.parts, s.files, s.autoplay, s.background, s.backup]); }), shot = n => phone.screenshot({ path: join(shots, `alone-${n}.png`) });

before(async () => {
  app = await start(8769, { first }); net.files = { [ids.film]: readFileSync(join(media, 'Videos/Our story.mp4')), [ids.thanks]: readFileSync(join(media, 'Videos/Thank you.mp4')), [ids.photo]: readFileSync(join(media, 'Photos/Photo 1.jpg')), ...Object.fromEntries([1, 2, 3, 4].map(n => [song(n), readFileSync(join(media, `Music/Song ${n}.mp3`))])) };
  context = await app.page.context().browser().newContext({ ...devices['Pixel 7'] }); context.setDefaultTimeout(6000); context.on('page', p => p.on('pageerror', e => app.errors.push(e.message))); await context.addInitScript(() => { const A = window.Audio; window.songs = []; window.Audio = function (...a) { const x = new A(...a); songs.push(x); return x; }; });
  phone = await context.newPage(); await phone.goto(app.at); await phone.fill('input[name=password]', 'try it here'); await phone.click('button'); await phone.waitForSelector('body[data-app=phone]');
  await phone.evaluate(async ([ids, sizes]) => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = L.emptyShow(), file = (id, type, name, ext, duration) => { show.files[id] = { id, type, name, ext, duration, size: sizes[id], online: true, small: 0, width: 1280, height: 720 }; }, song = n => String(n).repeat(16);
    file(ids.film, 'video', 'Our story.mp4', 'mp4', 20); file(ids.thanks, 'video', 'Thank you.mp4', 'mp4', 6); file(ids.photo, 'photo', 'Photo 1.jpg', 'jpg', 0); for (const [n, d] of [[1, 12], [2, 8], [3, 5], [4, 30]]) file(song(n), 'song', `Song ${n}.mp3`, 'mp3', d);
    const part = (kind, name, more) => Object.assign(L.newPart(kind, name), more); show.parts = [part('music', 'Guests arrive', { songs: [song(1)] }), part('video', 'Our story', { video: ids.film }), part('music', 'Cake', { songs: [song(3)], fadeIn: 0.2 }), part('video', 'Thank you', { video: ids.thanks })]; show.backup.songs = [song(2)];
    await S.saveCopy(show);
  }, [ids, Object.fromEntries(Object.entries(net.files).map(([k, v]) => [k, v.length]))]);
  await phone.reload();
});
after(() => app?.stop());

test('without a laptop the whole Show screen is there', async () => {
  await until('it is ready', () => phone.locator('#main .big').isEnabled()); assert.match(await text('#main .big'), /Play Guests arrive/); assert.equal(await text('#cap'), 'On this phone'); assert.equal(await phone.locator('#rest .key').count() > 6, true); await shot('ready');
});
test('Play, Pause, choosing and Fade out work, with picture and sound', async () => {
  const before = await kept(); await phone.click('#main .big'); await until('the song is heard', () => phone.evaluate(() => songs.some(a => !a.paused && a.currentTime > 0.3 && a.volume > 0.1))); assert.match(await text('#main .big'), /Pause/);
  await phone.locator('#list .pick', { hasText: 'Our story' }).click(); await until('chosen', () => phone.locator('#main .go').isEnabled()); await phone.click('#main .go'); const v = await until('the film is seen', async () => { const v = await film(); return v?.on && v.at > 1.3 && v.show === 1 && v; }); assert.match(v.src, /\/media\//); await shot('film');
  await phone.click('#main .big'); await until('paused', async () => (await film())?.on === false && /PAUSED/.test(await text('#state'))); await phone.waitForTimeout(700); await phone.click('#main .big'); await until('on again', async () => (await film())?.on);
  await phone.click('[data-order=black]'); await until('black', () => phone.evaluate(() => document.querySelector('#own .curtain').classList.contains('on'))); await phone.click('[data-order=black]');
  await phone.click('[data-order=fadeOut]'); await until('silent', async () => /Ready/.test(await text('#state')) && await phone.evaluate(() => [...document.querySelectorAll('#own video')].every(v => v.paused)), 9000); assert.equal(await kept(), before);
});
test('Autoplay, Background music, Volume and the key work, and stay on this phone', async () => {
  const before = await kept(); await phone.click('[data-auto]'); await until('on', () => phone.locator('[data-auto][aria-pressed=true]').count()); await phone.click('[data-bed]'); await until('off', () => phone.locator('[data-bed][aria-pressed=false]').count()); await phone.click('[data-bed]'); await phone.click('[data-volume="5"]'); await until('louder', async () => /85%/.test(await text('#rest')));
  await phone.click('#tabs [data-list=music]'); await phone.locator('#lib .pick', { hasText: 'Song 4' }).click(); await until('it can start', async () => /Song 4/.test(await text('#main .big'))); await phone.click('#main .big'); await until('Pause', async () => /Pause/.test(await text('#main .big')));
  await phone.click('#rest [data-key="1"]'); await until('one higher', async () => /Key \+1/.test(await text('#rest'))); await phone.waitForTimeout(1200); assert.match(await text('#rest'), /Key \+1/); await phone.click('[data-auto]'); await phone.click('[data-order=fadeOut]'); await until('ended', async () => /Ready/.test(await text('#state')), 9000);
  await phone.click('#tabs [data-list=day]'); await phone.click('[data-order=backup]'); await until('soft music', () => phone.locator('[data-order=backup][aria-pressed=true]').count()); await phone.waitForTimeout(1200); await phone.click('[data-order=backup]'); await until('silent', () => phone.locator('[data-order=backup][aria-pressed=false]').count()); assert.equal(await kept(), before); assert.equal(await phone.locator('#line.bad').count(), 1); assert.match(await text('#line'), /No connection/);
});
test('after opening the page again it knows where it was', async () => {
  await phone.locator('#list .pick', { hasText: 'Cake' }).click(); await until('Cake', async () => /Cake/.test(await text('#main .big'))); await phone.click('#main .big'); await phone.waitForTimeout(2300); await phone.reload(); await until('back to it', async () => /Back to Cake/.test(await text('#rest'))); assert.equal(await phone.locator('#list .row.gone').count() > 0, true);
});
test('Download all on the phone: one file fails, the others come, and the rest comes later', async () => {
  net.gone.add(ids.thanks); await phone.click('nav [data-go=prepare]'); assert.match(await text('#folder'), /Download all, /); assert.equal(await phone.locator('[data-quality], [data-low]').count(), 0); await shot('prepare'); await phone.click('#folder [data-job=download]');
  await until('one left', async () => /Continue download, 1 left/.test(await text('#folder')), 20000); assert.match(await text('#news'), /Thank you\.mp4.*online/); await phone.click('#pTabs [data-list=videos]'); assert.equal(await phone.locator('#pLib [data-get]').count(), 1); assert.match(await text('#pLib'), /On this phone/); await shot('one-left');
  net.gone.clear(); net.asked.length = 0; await phone.click('#pLib [data-get]'); await until('all here', async () => /All files are on this phone/.test(await text('#folder'))); assert.deepEqual([...new Set(net.asked)], [ids.thanks]); await shot('all-here');
});
test('one that isn’t online yet is never called “on this phone”', async () => {
  const was = await phone.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadCopy(), was = JSON.stringify(show); show.files.dddddddddddddddd = { id: 'dddddddddddddddd', type: 'video', name: 'Still uploading.mp4', ext: 'mp4', duration: 9, size: 5e6, online: false, small: 0 }; await S.saveCopy(show); return was; });
  await phone.reload(); await phone.click('nav [data-go=prepare]'); await until('said', async () => /1 file isn’t online yet/.test(await text('#folder'))); await phone.evaluate(async was => (await import('/js/store.js')).saveCopy(JSON.parse(was)), was); await phone.reload(); await until('it is ready', () => phone.locator('#main .big').isEnabled());
});
test('the phone plays its own copy, also without internet', async () => {
  net.asked.length = 0; await context.setOffline(true); await phone.click('nav [data-go=show]'); await phone.locator('#list .pick', { hasText: 'Our story' }).click(); await until('Our story', async () => /Our story/.test(await text('#main .big'))); await phone.click('#main .big');
  const v = await until('it plays', async () => { const v = await film(); return v?.on && v.at > 0.5 && v; }); assert.match(v.src, /^blob:/); assert.deepEqual(net.asked, []); await phone.click('nav [data-go=prepare]'); await until('the button under the thumb', async () => /Pause/.test(await text('#main'))); await phone.click('nav [data-go=show]'); await phone.click('[data-order=fadeOut]');
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416|503)|WebSocket/.test(e)), []);
});

// ---- which laptop, when there are two ----
test('with two laptops the phone takes the one with the big screen, and stays with it', async () => {
  const r = await phone.evaluate(async () => {
    const { RemoteLink } = await import('/js/remote.js'), link = new RemoteLink(), out = [], state = (laptop, ready, playing = false) => { link.take({ type: 'state', laptop, allowed: true, status: ready === null ? null : { ready, state: playing ? 'playing' : 'waiting' } }); out.push(link.mine); }; link.room.send = () => true;
    state('spare', null); state('show', true); state('other', true); state('show', true); state('show', null); state('other', true); state('show', true, true); state('other', null);
    link.laptops.clear(); link.openedAt = Date.now(); state('spare', true); state('show', true, true); link.other(); out.push(link.mine); state('show', true, true); return out; // both with a big screen, and the one that waits answers first
  });
  assert.deepEqual(r, ['spare', 'show', 'show', 'show', 'other', 'other', 'other', 'show', 'spare', 'show', 'spare', 'spare']);
});
// ---- an iPhone ----
test('on an iPhone, where a page can’t change how loud it is: Fade out is silent at once, and the buttons that can’t work aren’t there', async () => {
  const box = await app.page.context().browser().newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined }), p = await box.newPage(); box.setDefaultTimeout(6000); p.on('pageerror', e => app.errors.push(e.message));
  await box.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get: () => 1, set() {} }); const A = window.Audio; window.songs = []; window.Audio = function (...a) { const x = new A(...a); songs.push(x); return x; }; });
  const show = await phone.evaluate(async () => JSON.stringify(await (await import('/js/store.js')).loadCopy())); await p.goto(app.at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app=phone]'); await p.evaluate(async show => (await import('/js/store.js')).saveCopy(JSON.parse(show)), show); await p.reload();
  const heard = () => p.evaluate(() => [...songs, ...document.querySelectorAll('#own video')].filter(a => !a.paused && !a.muted && a.currentTime > 0.1).length), big = () => p.textContent('#main .big');
  await until('it is ready', () => p.locator('#main .big').isEnabled()); assert.equal(await p.locator('[data-order=quiet], [data-volume]').count(), 0); await p.locator('#list .pick', { hasText: 'Guests arrive' }).click(); await until('Guests arrive', async () => /Guests arrive/.test(await big())); await p.click('#main .big'); await until('one song', async () => await heard() === 1);
  await p.waitForTimeout(1100); await p.locator('#list .pick', { hasText: 'Our story' }).click(); await until('chosen', () => p.locator('#main .go').isEnabled()); await p.waitForTimeout(700); await p.click('#main .go'); await until('Our story plays', async () => /Our story/.test(await p.textContent('#name'))); await p.waitForTimeout(300); assert.equal(await heard(), 1, 'never two at once'); await p.screenshot({ path: join(shots, 'iphone.png') });
  await p.waitForTimeout(1000); await p.click('#main .big'); await until('paused', async () => await heard() === 0); await p.waitForTimeout(700); await p.click('#main .big'); await until('heard again', async () => await heard() === 1); await p.click('[data-order=fadeOut]'); await p.waitForTimeout(400); assert.equal(await heard(), 0, 'silent at once');
  await until('Ready', async () => /Ready/.test(await p.textContent('#state'))); await p.waitForTimeout(1100); await p.locator('#list .pick', { hasText: 'Cake' }).click(); await until('Cake', async () => /Cake/.test(await big())); await p.click('#main .big'); await until('Cake is heard', async () => await heard() === 1); await p.waitForTimeout(2600); assert.equal(await heard(), 1, 'the last seconds are heard'); await p.click('[data-order=fadeOut]'); await p.waitForTimeout(300); assert.equal(await heard(), 0, 'also silent at once in the last seconds'); await box.close();
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416|503)|WebSocket/.test(e)), []);
});

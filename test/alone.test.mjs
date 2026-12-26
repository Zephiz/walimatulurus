// The phone without a laptop: it plays the show itself, and nothing that is pressed there changes the show.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { media, shots, slide, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, phone, context; const net = { files: {}, gone: new Set(), asked: [] }, ids = { film: 'aaaaaaaaaaaaaaaa', thanks: 'bbbbbbbbbbbbbbbb', photo: 'cccccccccccccccc' }, song = n => String(n).repeat(16);
const first = (req, res) => {
  const file = req.url.match(/^\/media\/(\w+)\./)?.[1]; if (!file) return false; const data = net.files[file]; net.asked.push(file); if (!data || net.gone.has(file)) { res.writeHead(404); res.end(); return true; }
  const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity);
  res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': { a: 'video/mp4', b: 'video/mp4', c: 'image/jpeg' }[file[0]] || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${data.length}` } : {}), 'Content-Length': to - from + 1 }); res.end(data.subarray(from, to + 1)); return true;
};
const until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 60)); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const text = s => phone.textContent(s), film = () => phone.evaluate(() => { const v = [...document.querySelectorAll('#own .slot.on video')].find(x => x.src); return v && { at: v.currentTime, on: !v.paused, src: v.src, show: Number(getComputedStyle(v.closest('.slot')).opacity) }; });
const kept = () => phone.evaluate(async () => { const s = await (await import('/js/store.js')).loadCopy(); return JSON.stringify([s.parts, s.files, s.autoplay, s.background, s.backgrounds, s.backup]); }), shot = n => phone.screenshot({ path: join(shots, `alone-${n}.png`) }), row = name => phone.locator('#list .pick', { hasText: name }), ready = () => until('it is ready', async () => /Ready/.test(await text('#pState')) && phone.isEnabled('#play'));
// The bar with Play lies over the bottom of the screen, so what is pressed is brought to the middle first, the way a thumb does it.
const middle = s => (typeof s === 'string' ? phone.locator(s) : s).evaluate(e => e.scrollIntoView({ block: 'center' })), press = async s => { await middle(s); await (typeof s === 'string' ? phone.locator(s) : s).click(); };
const heard = n => phone.evaluate(id => songs.some(a => !a.paused && a.src.includes(id) && a.currentTime > 0.2 && a.volume > 0.05), song(n)), silent = () => phone.evaluate(() => [...songs, ...document.querySelectorAll('#own video')].every(a => a.paused)), toEnd = async () => { await middle('#seek'); await slide(phone, '#seek', 0.97); await until('it ended', async () => /Ready/.test(await text('#pState')), 9000); };
const wide = async (p = phone) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the screen');

before(async () => {
  app = await start(8769, { first }); net.files = { [ids.film]: readFileSync(join(media, 'Videos/Our story.mp4')), [ids.thanks]: readFileSync(join(media, 'Videos/Thank you.mp4')), [ids.photo]: readFileSync(join(media, 'Photos/Photo 1.jpg')), ...Object.fromEntries([1, 2, 3, 4].map(n => [song(n), readFileSync(join(media, `Music/Song ${n}.mp3`))])) };
  context = await app.page.context().browser().newContext({ ...devices['Pixel 7'] }); context.setDefaultTimeout(6000); context.on('page', p => p.on('pageerror', e => app.errors.push(e.message))); await context.addInitScript(() => { const A = window.Audio; window.songs = []; window.Audio = function (...a) { const x = new A(...a); songs.push(x); return x; }; });
  phone = await context.newPage(); await phone.goto(app.at); await phone.fill('input[name=password]', 'try it here'); await phone.click('button'); await phone.waitForSelector('body[data-app=phone]');
  await phone.evaluate(async ([ids, sizes]) => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = Object.assign(L.emptyShow(), { showKey: true }), file = (id, type, name, ext, duration) => { show.files[id] = { id, type, name, ext, duration, size: sizes[id], online: true, small: 0, width: 1280, height: 720 }; }, song = n => String(n).repeat(16);
    file(ids.film, 'video', 'Our story.mp4', 'mp4', 20); file(ids.thanks, 'video', 'Thank you.mp4', 'mp4', 6); file(ids.photo, 'photo', 'Photo 1.jpg', 'jpg', 0); for (const [n, d] of [[1, 12], [2, 8], [3, 5], [4, 30]]) file(song(n), 'song', `Song ${n}${n === 4 ? ' (sing along)' : ''}.mp3`, 'mp3', d); // the key can be changed for a song that somebody sings to
    const part = (kind, name, more) => Object.assign(L.newPart(kind, name), more); show.parts = [part('music', 'Guests arrive', { songs: [song(1)] }), part('video', 'Our story', { video: ids.film }), part('music', 'Cake', { songs: [song(3)], fadeIn: 0.2 }), part('video', 'Thank you', { video: ids.thanks })]; show.backgrounds[0].songs = [song(2)];
    await S.saveCopy(show);
  }, [ids, Object.fromEntries(Object.entries(net.files).map(([k, v]) => [k, v.length]))]);
  await phone.reload();
});
after(() => app?.stop());

test('without a laptop the whole screen is there', async () => {
  await ready(); assert.equal(await text('#pName'), '01 · Guests arrive'); assert.equal(await text('#play'), 'Play'); assert.match(await text('#nextKey'), /^Next\s*Our story$/); assert.equal(await text('#who'), 'This phone'); assert.match(await text('#list .row.live'), /Guests arrive.*Ready/s);
  for (const x of ['#dock', '#nextKey', '#speech', '#black', '#bedNow', '#bed', '#bgNow', '#bedVol', '#loud', '#auto', '#seek', '#tabs', '#list', '#offlineKey', '#gear', '#lock']) assert.equal(await phone.isVisible(x), true, x); assert.equal(await phone.isVisible('#projector'), false); await wide(); await shot('ready');
});
test('the background before the first item, Play, the soft Pause and choosing work, with picture and sound', async () => {
  const before = await kept(); await press('#bedNow'); await until('the background is heard', () => heard(2)); assert.match(await text('#under .sounds'), /Background/); assert.equal(await phone.isVisible('#bedNow'), false);
  await phone.click('#play'); await until('the song is heard', () => heard(1)); assert.equal(await text('#play'), 'Pause'); await until('only the song', () => phone.evaluate(() => songs.filter(a => !a.paused).length === 1));
  await press(row('Our story')); await until('chosen', async () => /^Play now\s*Our story$/.test(await text('#nextKey')) && phone.isEnabled('#nextKey')); assert.match(await text('#list .row.chosen'), /Our story.*Up next/s); await phone.waitForTimeout(650); await phone.click('#nextKey'); const v = await until('the film is seen', async () => { const v = await film(); return v?.on && v.at > 1.3 && v.show === 1 && v; }); assert.match(v.src, /\/media\//); assert.equal(await phone.isVisible('#own'), true); await wide(); await phone.evaluate(() => scrollTo(0, 0)); await shot('film');
  const { at } = await film(), loud = () => phone.evaluate(() => [...document.querySelectorAll('#own .slot.on video')].find(x => x.src && !x.paused)?.volume); await phone.click('#play'); await until('Paused, and softer and softer', async () => { const now = await loud(); return /Paused/.test(await text('#pState')) && now > 0.05 && now < 0.6; }); await until('paused', async () => (await film())?.on === false && await text('#play') === 'Play');
  const stood = (await film()).at; assert.ok(stood - at < 1.5, `where Pause was pressed: ${at}, ${stood}`); await until('the background comes in', () => heard(2)); await phone.click('#play'); const again = await until('on again', async () => { const v = await film(); return v?.on && v; }); assert.ok(again.at - stood < 1.5 && again.at >= stood - 0.1, `the same second: ${stood}, ${again.at}`); await until('the background is gone', () => phone.evaluate(() => songs.every(a => a.paused))); assert.ok(await loud() > 0.6, 'as loud as before');
  await phone.click('#black'); await until('black', () => phone.evaluate(() => document.querySelector('#own .curtain').classList.contains('on'))); assert.equal(await phone.getAttribute('#black', 'aria-pressed'), 'true'); await phone.click('#black'); await until('not black', () => phone.evaluate(() => !document.querySelector('#own .curtain').classList.contains('on')));
  await toEnd(); await until('the film is silent', () => phone.evaluate(() => [...document.querySelectorAll('#own video')].every(v => v.paused))); await until('the background comes by itself', () => heard(2)); assert.equal(await kept(), before);
});
test('Autoplay, Background, Volume and the key work, and stay on this phone', async () => {
  const before = await kept(), on = (id, is) => async () => await phone.getAttribute(id, 'aria-checked') === String(is); await press('#auto'); await until('on', on('#auto', true)); await press('#bed b'); await until('off', on('#bed', false)); await until('nothing is heard', silent); await press('#bed b'); await until('on again', on('#bed', true)); await until('heard again', () => heard(2));
  assert.equal(await phone.isVisible('#master'), false); await press('#loud'); await middle('#master'); await slide(phone, '#master', 0.95); await until('louder', async () => /^9[4-6]%$/.test(await text('#masterSays'))); await shot('volume'); await press('#loud'); assert.equal(await phone.isVisible('#master'), false);
  await press('#tabs [data-tab=music]'); await press(phone.locator('#cards .card', { hasText: 'Song 4' }).locator('.press:not(.hear)')); await until('it starts at once', async () => await text('#pName') === 'Song 4 (sing along)' && await text('#play') === 'Pause'); await until('as loud as the slider says', () => phone.evaluate(id => songs.some(a => !a.paused && a.src.includes(id) && Math.abs(a.volume - 0.95) < 0.02), song(4)));
  await press('#under [data-key="1"]'); await until('one higher', async () => /Key\+1/.test(await text('#under .tune'))); await phone.waitForTimeout(1200); assert.match(await text('#under .tune'), /Key\+1/); await wide(); await shot('song'); await press('#auto'); await until('Autoplay off', on('#auto', false)); await toEnd(); await press('#tabs [data-tab=day]');
  await until('the background comes back', () => heard(2)); await press('#bed b'); await until('nothing is heard', silent); await press('#bed b'); await until('it is heard', () => heard(2));
  assert.equal(await kept(), before); assert.equal(await phone.locator('#warn .says.bad').count(), 1); assert.match(await text('#warn'), /No connection\. Trying again\.$/);
});
test('how loud the background is, also stays on this phone', async () => {
  const before = await kept(), that = () => phone.evaluate(id => songs.some(a => !a.paused && a.src.includes(id) && Math.abs(a.volume - 0.3 * 0.95) < 0.02), song(2)); await middle('#bedVol'); await slide(phone, '#bedVol', 0.3); await until('quieter', async () => /^(29|30|31)%$/.test(await text('#bedSays'))); await phone.waitForTimeout(700); assert.doesNotMatch(await text('#warn'), /isn’t saved yet/, 'nothing waits to be sent to the show');
  await until('heard that loud', that); await press('#bed b'); await until('silent', silent); await press('#bed b'); await until('that loud again', that); assert.equal(await kept(), before);
});
test('after opening the page again it knows where it was', async () => {
  await until('Cake is ready, as the one after Our story', async () => /Cake/.test(await text('#pName')) && phone.isEnabled('#play')); await phone.click('#play'); await phone.waitForTimeout(2300); await phone.reload(); await until('it stands ready where it was', async () => /Cake/.test(await text('#pName')) && /Stopped at 0:0[1-3]/.test(await text('#pState')) && await phone.isEnabled('#play')); assert.equal(await phone.locator('#list .row.gone').count() > 0, true);
});
test('Download all on the phone: one file fails, the others come, and the rest comes later', async () => {
  net.gone.add(ids.thanks); await phone.click('#offlineKey'); assert.match(await text('.drawer'), /7 files not on this phone yet/); assert.match(await text('.drawer [data-gear=download]'), /Download all, /); assert.equal(await phone.locator('[data-quality], [data-low]').count(), 0); await wide(); await shot('offline'); await phone.click('.drawer [data-gear=download]');
  await until('one left', async () => /1 file not on this phone yet/.test(await text('.drawer .in')) && /Continue download, /.test(await text('.drawer [data-gear=download]')), 20000); assert.match(await text('.drawer .says.bad'), /Thank you\.mp4.*online/); assert.equal(await phone.locator('.drawer [data-get]').count(), 1); assert.equal(await phone.locator('.drawer .files use[href="#i-tick"]').count(), 6); await wide(); await shot('one-left');
  net.gone.clear(); net.asked.length = 0; await phone.click('.drawer [data-get]'); await until('all here', async () => /All files are on this phone/.test(await text('.drawer .in'))); assert.deepEqual([...new Set(net.asked)], [ids.thanks]); await shot('all-here'); await phone.click('.drawer [data-gear=close]');
});
test('one that isn’t online yet is never called “on this phone”', async () => {
  const was = await phone.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadCopy(), was = JSON.stringify(show); show.files.dddddddddddddddd = { id: 'dddddddddddddddd', type: 'video', name: 'Still uploading.mp4', ext: 'mp4', duration: 9, size: 5e6, online: false, small: 0 }; await S.saveCopy(show); return was; });
  await phone.reload(); await phone.click('#offlineKey'); await until('said', async () => /1 file isn’t online yet/.test(await text('.drawer .in'))); const late = phone.locator('.drawer .files li', { hasText: 'Still uploading' }); assert.match(await late.textContent(), /Not online yet/); assert.equal(await late.locator('use[href="#i-tick"]').count(), 0); assert.doesNotMatch(await text('.drawer .in'), /All files are on/);
  await phone.evaluate(async was => (await import('/js/store.js')).saveCopy(JSON.parse(was)), was); await phone.reload(); await ready();
});
test('the phone plays its own copy, also without internet', async () => {
  net.asked.length = 0; await context.setOffline(true); await press(row('Our story')); await until('Our story', async () => /Our story/.test(await text('#pName'))); await phone.click('#play');
  const v = await until('it plays', async () => { const v = await film(); return v?.on && v.at > 0.5 && v; }); assert.match(v.src, /^blob:/); assert.deepEqual(net.asked, []); const thumb = () => phone.evaluate(() => { const r = document.querySelector('#play').getBoundingClientRect(); return Math.abs(document.querySelector('#dock').getBoundingClientRect().bottom - innerHeight) < 2 && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#play'); });
  await phone.evaluate(() => scrollTo(0, document.body.scrollHeight)); await until('Pause is under the thumb', async () => await thumb() && await text('#play') === 'Pause'); assert.match(await text('#dock'), /Our story/); assert.ok(await phone.evaluate(() => document.querySelector('#list .row:last-child').getBoundingClientRect().bottom <= document.querySelector('#dock').getBoundingClientRect().top), 'the bar hides no item'); await wide(); await shot('dock'); await phone.evaluate(() => scrollTo(0, 0)); await until('also at the top', thumb); await phone.click('#play'); await until('the film stops', async () => (await film())?.on === false);
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416|503)|WebSocket/.test(e)), []);
});

// ---- which laptop, when there are two ----
test('with two laptops the phone takes the one with the projector, and stays with it', async () => {
  const r = await phone.evaluate(async () => {
    const { RemoteLink } = await import('/js/remote.js'), link = new RemoteLink(), out = [], state = (laptop, ready, playing = false) => { link.take({ type: 'state', laptop, allowed: true, status: ready === null ? null : { ready, state: playing ? 'playing' : 'waiting' } }); out.push(link.mine); }; link.room.send = () => true;
    state('spare', null); state('show', true); state('other', true); state('show', true); state('show', null); state('other', true); state('show', true, true); state('other', null);
    link.laptops.clear(); link.openedAt = Date.now(); state('spare', true); state('show', true, true); link.other(); out.push(link.mine); state('show', true, true); return out; // both with a projector, and the one that waits answers first
  });
  assert.deepEqual(r, ['spare', 'show', 'show', 'show', 'other', 'other', 'other', 'show', 'spare', 'show', 'spare', 'spare']);
});
// ---- an iPhone ----
test('on an iPhone, where a page can’t change how loud it is: Pause is silent at once, and the buttons that can’t work aren’t there', async () => {
  const box = await app.page.context().browser().newContext({ ...devices['iPhone 14'], defaultBrowserType: undefined }), p = await box.newPage(); box.setDefaultTimeout(6000); p.on('pageerror', e => app.errors.push(e.message));
  await box.addInitScript(() => { Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get: () => 1, set() {} }); const A = window.Audio; window.songs = []; window.Audio = function (...a) { const x = new A(...a); songs.push(x); return x; }; });
  const show = await phone.evaluate(async () => JSON.stringify(await (await import('/js/store.js')).loadCopy())); await p.goto(app.at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app=phone]'); await p.evaluate(async show => (await import('/js/store.js')).saveCopy(JSON.parse(show)), show); await p.reload();
  const heard = () => p.evaluate(() => [...songs, ...document.querySelectorAll('#own video')].filter(a => !a.paused && !a.muted && a.currentTime > 0.1).length), called = () => p.textContent('#pName'), pick = async name => { const x = p.locator('#list .pick', { hasText: name }); await x.evaluate(e => e.scrollIntoView({ block: 'center' })); await x.click(); }, playNow = async name => { await pick(name); await until('chosen', async () => new RegExp(`^Play now\\s*${name}$`).test(await p.textContent('#nextKey')) && p.isEnabled('#nextKey')); await p.waitForTimeout(700); await p.click('#nextKey'); await until(`${name} plays`, async () => (await called()).includes(name)); };
  await until('it is ready', async () => /Guests arrive/.test(await called()) && p.isEnabled('#play')); await wide(p); await p.screenshot({ path: join(shots, 'iphone-ready.png') }); for (const x of ['#loud', '#vol', '#master']) assert.equal(await p.isVisible(x), false, x); await p.click('#play'); await until('one song', async () => await heard() === 1);
  await p.waitForTimeout(1100); await playNow('Our story'); await p.waitForTimeout(300); assert.equal(await heard(), 1, 'never two at once'); await p.screenshot({ path: join(shots, 'iphone.png') });
  await p.waitForTimeout(1000); await p.click('#play'); await p.waitForTimeout(400); assert.equal(await heard(), 0, 'silent at once'); assert.match(await p.textContent('#pState'), /Paused/); await until('then the background', async () => await heard() === 1 && /Background/.test(await p.textContent('#under .sounds'))); await p.click('#play'); await until('the film is heard again', () => p.evaluate(() => [...document.querySelectorAll('#own video')].some(v => !v.paused && !v.muted))); await p.waitForTimeout(300); assert.equal(await heard(), 1, 'and only the film');
  await p.waitForTimeout(1100); await playNow('Cake'); await until('Cake is heard', async () => await heard() === 1); await p.waitForTimeout(2600); assert.equal(await heard(), 1, 'the last seconds are heard'); await p.click('#play'); await p.waitForTimeout(400); assert.equal(await heard(), 0, 'also silent in the last seconds');
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await until('the buttons under the thumb', () => p.isVisible('#dock')); const there = []; for (const x of ['#speech', '#bedVol', '#loud', '#master']) if (await p.isVisible(x)) there.push(x); await p.screenshot({ path: join(shots, 'iphone-dock.png') }); assert.deepEqual(there, [], 'they can’t make anything quieter here'); await box.close();
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416|503)|WebSocket/.test(e)), []);
});

// Real fingers. The other tests press the middle of a button by its name. People touch a picture, the end of a row or an edge, hold a moment, and slip a little.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { media, shots, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, phone, context, cdp; const files = {}, ids = { film: 'aaaaaaaaaaaaaaaa', thanks: 'bbbbbbbbbbbbbbbb', photo: 'cccccccccccccccc', sing: 'dddddddddddddddd' }, song = n => String(n).repeat(16); let slow = 0;
const first = (req, res) => {
  const file = req.url.match(/^\/media\/(\w+)\./)?.[1]; if (!file) return false; const data = files[file]; if (!data) { res.writeHead(404); res.end(); return true; }
  const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity);
  res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': { a: 'video/mp4', b: 'video/mp4', c: 'image/jpeg', d: 'video/mp4' }[file[0]] || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${data.length}` } : {}), 'Content-Length': to - from + 1 });
  if (!slow) { res.end(data.subarray(from, to + 1)); return true; } let at = from; const send = () => { if (res.destroyed) return; if (at > to) return res.end(); res.write(data.subarray(at, Math.min(to + 1, at + slow / 20))); at += slow / 20; setTimeout(send, 50); }; send(); return true;
};
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(60); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const text = s => phone.textContent(s), shot = n => phone.screenshot({ path: join(shots, `touch-${n}.png`) });
const touch = async (x, y, { ms = 80, slip = 0 } = {}) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(ms); if (slip) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + slip, y: y + slip }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
// Touches a place inside something, as parts of its width and height.
const at = async (where, fx = 0.5, fy = 0.5, how) => { const box = await phone.locator(where).first().evaluate(async e => { e.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 80)); const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); await touch(box[0] + box[2] * fx, box[1] + box[3] * fy, how); };

// Every place on this screen that shows a button has to give its press to that button. The presses themselves do nothing here.
async function sweep(page, press) {
  await page.evaluate(() => { window.got = []; window.catcher = e => { e.stopImmediatePropagation(); e.preventDefault(); got.push(e.target.closest('button,a,summary')); }; addEventListener('click', catcher, true); });
  const spots = await page.evaluate(async () => {
    const all = [...document.querySelectorAll('button:not([disabled]),a[href],summary')].filter(b => b.offsetParent || getComputedStyle(b).position === 'fixed'); window.spots = []; const list = [];
    const areas = b => { const box = b.matches('.pick') && b.closest('.row,.card') || b, r = box.getBoundingClientRect(); return [[.5, .5], [.06, .5], [.94, .5], [.5, .12], [.5, .88], [.3, .3], [.75, .75]].map(([x, y]) => [r.x + r.width * x, r.y + r.height * y]); };
    all.forEach((b, i) => { spots.push(b); list.push(i); }); window.placeOf = i => { const b = spots[i]; if (!b.isConnected || b.disabled) return []; b.scrollIntoView({ block: 'center' }); return areas(b).map(([x, y]) => { const under = document.elementFromPoint(x, y)?.closest('button,a,summary'); return under && !under.disabled ? [x, y] : null; }).filter(Boolean); };
    return list;
  });
  const lost = []; let n = 0;
  for (const i of spots) for (const [x, y] of await page.evaluate(i => placeOf(i), i)) {
    const under = await page.evaluate(([x, y]) => { got.length = 0; window.under = document.elementFromPoint(x, y)?.closest('button,a,summary'); return under && (under.getAttribute('title') || under.getAttribute('aria-label') || under.textContent).trim().slice(0, 40); }, [x, y]); if (!under) continue;
    await press(x, y); n++; if (!await page.evaluate(async () => { for (let i = 0; i < 100 && !got.length; i++) await new Promise(r => setTimeout(r, 5)); return got.length > 0; })) lost.push(`${under}: nothing`); else if (!await page.evaluate(() => got[0] === under || got[0]?.outerHTML === under.outerHTML)) lost.push(`${under}: another one`);
  }
  await page.evaluate(() => removeEventListener('click', catcher, true)); return { n, lost };
}

before(async () => {
  app = await start(8771, { first }); Object.assign(files, { [ids.film]: readFileSync(join(media, 'Videos/Our story.mp4')), [ids.thanks]: readFileSync(join(media, 'Videos/Thank you.mp4')), [ids.sing]: readFileSync(join(media, 'Videos/Thank you.mp4')), [ids.photo]: readFileSync(join(media, 'Photos/Photo 1.jpg')) }, Object.fromEntries([1, 2, 3, 4].map(n => [song(n), readFileSync(join(media, `Music/Song ${n}.mp3`))])));
  context = await app.page.context().browser().newContext({ ...devices['Pixel 7'] }); context.setDefaultTimeout(6000); context.on('page', p => p.on('pageerror', e => app.errors.push(e.message)));
  phone = await context.newPage(); cdp = await context.newCDPSession(phone); await phone.goto(app.at); await phone.fill('input[name=password]', 'try it here'); await phone.click('button'); await phone.waitForSelector('body[data-app=phone]');
  await phone.evaluate(async ([ids, sizes]) => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = L.emptyShow(), file = (id, type, name, ext, duration, more) => { show.files[id] = { id, type, name, ext, duration, size: sizes[id], online: true, small: 0, width: 1280, height: 720, ...more }; }, song = n => String(n).repeat(16);
    file(ids.film, 'video', 'Our story.mp4', 'mp4', 20); file(ids.thanks, 'video', 'Thank you.mp4', 'mp4', 6); file(ids.sing, 'video', 'Sing along.mp4', 'mp4', 6, { karaoke: true }); file(ids.photo, 'photo', 'Photo 1.jpg', 'jpg', 0); for (const [n, d] of [[1, 12], [2, 8], [3, 5], [4, 30]]) file(song(n), 'song', `Song ${n}.mp3`, 'mp3', d);
    const part = (kind, name, more) => Object.assign(L.newPart(kind, name), more); show.parts = [part('music', 'Guests arrive', { songs: [song(1)] }), part('video', 'Our story', { video: ids.film }), part('music', 'Cake', { songs: [song(3)], fadeIn: 0.2 }), part('video', 'Thank you', { video: ids.thanks })]; show.backup.songs = [song(2)];
    await S.saveCopy(show);
  }, [ids, Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.length]))]);
  await phone.reload();
});
after(() => app?.stop());

test('the lists come when they can be used, and then they don’t move away under a finger', async () => {
  await phone.waitForSelector('#list .row'); assert.equal(await phone.locator('#list .pick').first().isEnabled(), true); const top = () => phone.evaluate(() => Math.round(document.querySelector('#day').getBoundingClientRect().top + scrollY)), was = await top(); await wait(2500); assert.equal(await top(), was); await shot('open');
});
test('a touch on the picture, beside the name or at the end of the row chooses it, also when the finger slips or rests', async () => {
  await phone.click('#tabs [data-list=videos]'); for (const [n, name, x, y] of [[0, 'Our story', 0.5, 0.3], [1, 'Thank you', 0.9, 0.1], [0, 'Our story', 0.8, 0.95]]) { await at(`#lib .card >> nth=${n}`, x, y); await until(`${name} is chosen`, async () => (await text('#main .big')).includes(`Play ${name}`), 1500); }
  await phone.click('#tabs [data-list=music]'); for (const [n, x, how] of [[0, 0.95, {}], [1, 0.5, { slip: 5 }], [2, 0.7, { ms: 450 }], [3, 0.1, {}]]) { const name = await text(`#lib .row >> nth=${n} >> .pick`); await at(`#lib .row >> nth=${n}`, x, 0.5, how); await until(`${name} is chosen`, async () => (await text('#main .big')).includes(`Play ${name}`), 1500); }
  await phone.click('#tabs [data-list=day]'); await at('#list .row >> nth=2', 0.08); await until('Cake is chosen', async () => /Play Cake/.test(await text('#main .big')), 1500);
});
test('with a paused song, a touch on a video and then on Play starts the video', async () => {
  await at('#main .big'); await until('it plays', async () => /Pause/.test(await text('#main .big'))); await wait(600); await at('#main .big'); await until('it is paused', async () => /PAUSED/.test(await text('#state')));
  await phone.click('#tabs [data-list=videos]'); await at('#lib .card >> nth=0', 0.5, 0.3); await until('chosen', () => phone.locator('#main .go').isEnabled()); await shot('paused-chosen'); await at('#main .go'); await until('the video plays', () => phone.evaluate(() => [...document.querySelectorAll('#own .slot.on video')].some(v => !v.paused && v.currentTime > 0.5)));
});
test('every button on every screen of the phone gets the touch that lands on it', async () => {
  const seen = []; const look = async name => { const r = await sweep(phone, (x, y) => touch(x, y, { ms: 25 })); seen.push([name, r.n]); assert.deepEqual(r.lost, [], name); };
  for (const l of ['day', 'videos']) { await phone.click(`#tabs [data-list=${l}]`); await look(`Show, ${l}, while a video plays`); }
  await phone.click('nav [data-go=prepare]'); await wait(300); await look('Prepare'); await phone.click('#pTabs [data-list=karaoke]'); await look('Prepare, karaoke'); await phone.click('nav [data-go=check]'); await wait(300); await look('Check'); assert.ok(seen.every(([, n]) => n > 10), JSON.stringify(seen));
});
test('a press on a button that is drawn again all the time isn’t lost', async () => {
  await phone.click('nav [data-go=prepare]'); slow = 100000; await phone.click('#folder [data-job=download]'); await until('it loads', () => phone.locator('#news button').count()); await wait(600); await at('#news button', 0.5, 0.5, { ms: 400 }); await until('it stopped', async () => await phone.locator('#news button', { hasText: 'Stop' }).count() === 0, 2500); assert.match(await text('#folder'), /Continue download/); slow = 0;
});
test('the box about signing in is there only after a wrong password, and goes away', async () => {
  await phone.click('nav [data-go=check]'); await wait(400); assert.doesNotMatch(await text('#check'), /Signing in|password/); const wrong = () => app.page.evaluate(() => fetch('/login', { method: 'POST', body: new URLSearchParams({ password: 'wrong' }) }).then(r => r.status));
  assert.equal(await wrong(), 401); assert.equal(await wrong(), 401); await phone.click('nav [data-go=show]'); await phone.click('nav [data-go=check]'); await until('told', async () => /2 wrong passwords today/.test(await text('#check'))); await phone.locator('[data-door]').evaluate(e => e.scrollIntoView({ block: 'center' })); await shot('door');
  await app.page.click('[data-go=check]'); await until('told on the laptop', async () => /2 wrong passwords today/.test(await app.page.textContent('#check'))); await at('[data-door]'); await until('they can', async () => /They can try again now/.test(await text('#check'))); await until('gone', async () => !/Signing in/.test(await text('#check')), 6000); await until('gone on the laptop', async () => !/wrong password/.test(await app.page.textContent('#check')), 17000);
});
test('every button on the laptop gets the press that lands on it', async () => {
  const { page } = app; await page.click('[data-go=show]'); const press = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await wait(20); await page.mouse.up(); };
  await page.setInputFiles('#pick', []).catch(() => {}); for (const v of ['show', 'prepare', 'check']) { await page.click(`[data-go=${v}]`); await wait(300); const r = await sweep(page, press); assert.deepEqual(r.lost, [], v); assert.ok(r.n > 10, `${v} ${r.n}`); }
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

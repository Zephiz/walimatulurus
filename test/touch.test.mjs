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
test('in Prepare the clock, the keyboard and a finger stay on the open part', async () => {
  await phone.click('nav [data-go=prepare]'); await phone.click('#pTabs [data-list=day]'); await at('#pBefore .row >> nth=2', 0.4); await until('Cake is open', async () => await phone.inputValue('#eName') === 'Cake'); const focus = () => phone.evaluate(() => document.activeElement?.id);
  const r = await sweep(phone, (x, y) => touch(x, y, { ms: 25 })); assert.deepEqual(r.lost, []); assert.ok(r.n > 60, String(r.n)); await shot('open-part');
  for (const [id, keys, want] of [['eName', 'x', 'Cakex'], ['eNote', 'Wait for the MC', 'Wait for the MC']]) { await at(`#${id}`, 0.9); await until(id, async () => await focus() === id); await wait(700); for (const k of keys) { await phone.keyboard.type(k); await wait(60); } await wait(1300); assert.equal(await focus(), id, `${id} keeps the keyboard`); assert.equal(await phone.inputValue(`#${id}`), want); }
  await at('#eTime', 0.2); await until('the time', async () => await focus() === 'eTime'); await phone.evaluate(() => { window.left = 0; document.querySelector('#eTime').addEventListener('blur', () => { left++; }); }); await wait(2600); assert.equal(await phone.evaluate(() => left), 0, 'the clock stays open'); await phone.fill('#eTime', '20:35'); await wait(700); const cake = () => phone.evaluate(async () => (await (await import('/js/store.js')).loadCopy()).parts[2]); assert.equal(await phone.inputValue('#eTime'), '20:35'); await phone.evaluate(() => document.activeElement.blur());
  const drag = async (where, fx, to) => { const b = await phone.locator(where).evaluate(async e => { e.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 100)); const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }), y = b[1] + b[3] / 2, x = b[0] + b[2] * fx; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 12; i++) { await wait(100); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + to * i / 12, y }] }); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  await drag('#eVol', 0.97, -160); const v = Number(await phone.inputValue('#eVol')); assert.ok(v < 75 && v > 20, `volume ${v}`); await drag('.wave .handle[data-handle=end]', 0.5, -120); await wait(400); assert.match(await text('.wave .handle[data-handle=end]'), /End 0:0[34]/); assert.ok(cake); await shot('open-part-changed');
  await phone.click('#edit [data-close]'); await at('#pBefore .row >> nth=1', 0.4); await phone.waitForSelector('#edit video'); await phone.evaluate(() => { const v = document.querySelector('#edit video'); v.muted = true; return v.play(); }); await wait(2500); assert.ok(await phone.evaluate(() => { const v = document.querySelector('#edit video'); return !v.paused && v.currentTime > 1.5; }), 'the video plays on'); await phone.click('#edit [data-close]');
});
test('a press on a button that is drawn again all the time isn’t lost', async () => {
  await phone.click('nav [data-go=prepare]'); slow = 100000; await phone.click('#folder [data-job=download]'); await until('it loads', () => phone.locator('#news button').count()); await wait(600); await at('#news button', 0.5, 0.5, { ms: 400 }); await until('it stopped', async () => await phone.locator('#news button', { hasText: 'Stop' }).count() === 0, 2500); assert.match(await text('#folder'), /Continue download/); slow = 0;
});
test('with more songs in one part the bar stays, and every button below it works while files are loading', async () => {
  await phone.evaluate(async song => { const S = await import('/js/store.js'), show = await S.loadCopy(); Object.assign(show.parts[2], { songs: [song + '', '1'.repeat(16), '2'.repeat(16)], start: 0, end: null, fadeIn: 1, fadeOut: 3, name: 'Three songs' }); await S.saveCopy(show); }, song(3)); await phone.reload(); await phone.waitForSelector('#list .row'); await phone.click('nav [data-go=prepare]');
  await at('#pBefore .row >> nth=2', 0.4); await until('it is open', async () => await phone.inputValue('#eName') === 'Three songs'); await until('all three have their shape', () => phone.evaluate(() => { const xs = [...(document.querySelector('.wave path').getAttribute('d') || '').matchAll(/M([\d.]+)/g)].map(m => Number(m[1])); return xs.length > 200 && xs[0] < 20 && xs.at(-1) > 980; })); assert.equal(await phone.locator('.wave .ticks b').count(), 3); assert.equal(await phone.locator('.wave .ticks i').count(), 2);
  slow = 60000; const busy = await phone.locator('#folder [data-job=download]').count(); if (busy) { await phone.click('#folder [data-job=download]'); await until('it loads', () => phone.locator('#news button').count()); }
  const field = k => phone.inputValue(`#s-${k}`), step = async (k, by, want) => { await at(`#edit [data-step=${k}][data-by="${by}"]`, 0.5, 0.5, { ms: 120 }); await until(`${k} ${by} gives ${want}`, async () => await field(k) === want, 1500); };
  await step('start', 1, '0:01'); await step('start', 1, '0:02'); await step('start', -1, '0:01'); await step('end', -1, '0:07'); await step('end', -1, '0:06'); await step('end', 1, '0:07'); await step('fadeIn', 1, '2'); await step('fadeOut', -1, '2'); assert.match(await text('.wave .handle.end'), /End 0:07/); assert.match(await text('.wave .handle[data-handle=start]'), /Start 0:01/);
  for (const [k, v] of [['atEnd', 'silence'], ['atEnd', 'repeat'], ['atEnd', 'stop'], ['wait', 'yes'], ['wait', 'no']]) { await at(`#edit [data-set=${k}][data-value=${v}]`); await until(`${k} ${v}`, () => phone.locator(`#edit [data-set=${k}][data-value=${v}][aria-pressed=true]`).count(), 1500); }
  const grab = async (which, to) => { const b = await phone.locator(`.wave .handle[data-handle=${which}]`).evaluate(async e => { e.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 100)); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b[0], y: b[1] }] }); for (let i = 1; i <= 10; i++) { await wait(70); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b[0] + to * i / 10, y: b[1] }] }); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(300); };
  await grab('end', -40); assert.match(await text('.wave .handle.end'), /End 0:0[34]/); await grab('end', -250); assert.match(await text('.wave .handle.end'), /End 0:01/, 'End stays in the last song'); await grab('start', 200); assert.match(await text('.wave .handle[data-handle=start]'), /Start 0:04/, 'Start stays in the first song'); await shot('three-songs');
  await at('#edit [data-drop=songs][data-at="2"]'); await until('two songs', async () => await phone.locator('.wave .ticks b').count() === 2); assert.equal(await field('end'), '0:12'); assert.equal(await field('start'), '0:04'); await at('#listen'); await until('it plays', async () => /Stop/.test(await text('#listen'))); await until('the line runs on into the second song', () => phone.evaluate(() => parseFloat(document.querySelector('.wave .at').style.left) > 32), 9000); await at('#listen'); slow = 0;
  if (await phone.locator('#news button', { hasText: 'Stop' }).count()) await phone.locator('#news button', { hasText: 'Stop' }).click(); await phone.click('#edit [data-close]');
});
test('an endless song on the phone: Hear how it loops goes on with its line, and Play in the show ends it', async () => {
  await phone.evaluate(async song => { const S = await import('/js/store.js'), show = await S.loadCopy(); Object.assign(show.parts[2], { songs: [song], start: 3, end: 6, fadeIn: 0, fadeOut: 0, atEnd: 'endless', name: 'Endless song' }); await S.saveCopy(show); }, '1'.repeat(16)); await phone.reload(); await phone.waitForSelector('#list .row'); await at('#main .big'); await until('it plays', async () => /Pause/.test(await text('#main .big'))); await phone.click('nav [data-go=prepare]');
  await at('#pBefore .row >> nth=2', 0.4); await until('it is open', async () => await phone.inputValue('#eName') === 'Endless song'); await until('the button is there', () => phone.locator('#join').count()); await at('#join'); const seen = []; for (let i = 0; i < 60; i++) { await wait(200); seen.push(await phone.evaluate(() => { const l = document.querySelector('.wave .at'); return l.hidden ? null : parseFloat(l.style.left); })); } await shot('endless');
  const on = seen.filter(v => v !== null); assert.ok(on.length > 45 && on.filter((v, i) => i && v < on[i - 1] - 8).length >= 3, `${on.map(v => v.toFixed(0))}`); assert.match(await text('#join'), /Stop/); const boxes = await phone.evaluate(() => [...document.querySelectorAll('.wave .handle span')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; })); assert.ok(boxes[0][1] <= boxes[1][0], JSON.stringify(boxes));
  await at('#main .big'); await until('the show plays', () => phone.evaluate(() => /Pause/.test(document.querySelector('#dock').textContent))); await until('listening has stopped', async () => /Hear how it loops/.test(await text('#join'))); assert.equal(await phone.locator('.wave .at').isHidden(), true); await wait(600); await at('#main .big'); await until('it is paused', () => phone.evaluate(() => !/Pause/.test(document.querySelector('#dock').textContent))); await phone.click('#edit [data-close]');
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

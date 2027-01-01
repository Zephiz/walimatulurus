// While an item plays, looking at another item's preview shows that item's own line and buttons (like its Ready card),
// never the playing item's line or buttons, and never seeks or moves the item guests are hearing.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { makeMedia, media, seed, shots, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, page, big, ids, phone, phoneIds = {};
const net = {}, song = n => String(n).repeat(16);
const first = (req, res) => {
  const id = req.url.match(/^\/(?:media|small)\/(\w+)\./)?.[1], data = net[id]; if (!data) return false; const [, a, b] = /bytes=(\d+)-(\d*)/.exec(req.headers.range || 'bytes=0-'), from = Number(a), to = Math.min(data.length - 1, b ? Number(b) : Infinity);
  res.writeHead(req.headers.range ? 206 : 200, { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', ...(req.headers.range ? { 'Content-Range': `bytes ${from}-${to}/${data.length}` } : {}), 'Content-Length': to - from + 1 }); res.end(data.subarray(from, to + 1)); return true;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, ms = 10000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(70); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const status = () => page.evaluate(() => st);
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);

before(async () => {
  makeMedia(); for (const n of [1, 2, 3, 4]) net[song(n)] = readFileSync(join(media, `Music/Song ${n}.mp3`));
  app = await start(8837, { height: 1000, first });
  // Laptop show: Cake gets Loop song and a 3s trim (start 1, end 4).
  page = app.page; ids = await seed(page);
  await page.evaluate(async () => { const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), p = show.parts.find(x => x.name === 'Cake'); L.setWay(p, p.songs[0], 'endless'); await S.saveShow(show); });
  await page.reload(); await page.waitForSelector('body[data-app]'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('#setup'); await until('projector ready', async () => (await status())?.ready);

  // Standalone phone with a multi-song playlist item and a single-song Loop item with a 5s trim.
  const ctx = await app.page.context().browser().newContext({ ...devices['Pixel 7'] }); ctx.setDefaultTimeout(7000); ctx.on('page', p => p.on('pageerror', e => app.errors.push(e.message))); ctx.on('page', p => p.on('console', m => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) app.errors.push(m.text()); }));
  await ctx.addInitScript(() => { const A = window.Audio; window.__aud = []; window.Audio = function (...a) { const x = new A(...a); __aud.push(x); return x; }; });
  phone = await ctx.newPage(); await phone.goto(app.at); await phone.fill('input[name=password]', 'try it here'); await phone.click('button'); await phone.waitForSelector('body[data-app=phone]');
  phoneIds = await phone.evaluate(async sizes => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = L.emptyShow();
    for (const n of [1, 2, 3, 4]) { const id = String(n).repeat(16); show.files[id] = { id, type: 'song', name: `Song ${n}.mp3`, ext: 'mp3', duration: [0, 12, 8, 5, 30][n], size: sizes[id], online: true, small: 0 }; }
    show.parts = [
      Object.assign(L.newPart('music', 'Playlist start'), { songs: [String(4).repeat(16), String(1).repeat(16), String(2).repeat(16), String(3).repeat(16)] }),
      Object.assign(L.newPart('music', 'Dulang'), { songs: [String(4).repeat(16)], start: 0, end: 5, fadeIn: 0 }),
    ];
    L.setWay(show.parts[1], show.parts[1].songs[0], 'endless');
    await S.saveCopy(show); return { list: show.parts[0].id, dulang: show.parts[1].id };
  }, Object.fromEntries(Object.entries(net).map(([k, v]) => [k, v.length])));
  await phone.reload();
});

after(() => app?.stop());

test('laptop preview shows the looked-at item’s line and buttons exactly like its Ready view, while the live item plays on', async () => {
  // Cake standing Ready first: capture its real line and buttons.
  await say('choose', { id: ids.Cake }); await until('Cake Ready', async () => /Ready/.test(await page.textContent('#pState')) && /^0:00/.test(await page.textContent('#pTime')));
  const readyHtml = await page.locator('#ofItem').innerHTML(), readyTime = (await page.textContent('#pTime')).replace(/\s+/g, ' ').trim();
  assert.match(readyTime, /^0:00 \/ 0:03$/);

  // Now Guests arrive plays, and Cake is previewed from the list.
  await say('play', { id: ids['Guests arrive'] }); await until('Guests arrive playing', async () => { const s = await status(); return s.currentId === ids['Guests arrive'] && s.state === 'playing' && s.position > 1; });
  const before = await status();
  await page.locator('#list .row', { hasText: 'Cake' }).locator('.pick').first().click();
  await until('Cake previewed (Up next)', async () => /Up next/.test(await page.textContent('#pState')));

  assert.equal((await page.textContent('#pTime')).replace(/\s+/g, ' ').trim(), readyTime, 'preview line matches item’s own Ready line');
  assert.equal(await page.locator('#ofItem').innerHTML(), readyHtml, 'preview buttons match item’s own Ready buttons');
  assert.equal(await page.locator('#ofItem button').evaluateAll(bs => bs.every(b => b.disabled)), true);
  assert.equal(await page.locator('#keep').first().getAttribute('aria-pressed'), 'true', 'Loop song carried over');
  assert.equal(await page.isDisabled('#seek'), true); assert.equal(await page.evaluate(() => document.querySelector('.time').classList.contains('idle')), true);

  // Touching preview buttons or trying to seek cannot touch the live item.
  await page.evaluate(() => { for (const b of document.querySelectorAll('#ofItem button')) b.click(); });
  await wait(500);
  const after = await status(); assert.equal(after.currentId, ids['Guests arrive']); assert.equal(after.state, 'playing'); assert.equal(after.song, before.song, 'live loop setting untouched'); assert.ok(after.position > before.position, 'live position kept advancing, never sought to 0');

  // Back to the playing item via its own row restores its own timeline and controls.
  await page.locator('#list .row', { hasText: 'Guests arrive' }).locator('.pick').first().click();
  await until('playing item back on card', async () => /Playing/.test(await page.textContent('#pState')));
  assert.match(await page.textContent('#pTime'), /^\d+:\d\d/); assert.equal(await page.isDisabled('#seek'), false);
});

const tapRow = async name => { const loc = phone.locator('#list .row', { hasText: name }).locator('.pick'); await loc.evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(450); await loc.tap(); };

test('phone preview while a playlist plays shows the single Loop item’s line and buttons, not the playlist’s', async () => {
  await until('phone Ready', async () => phone.isEnabled('#play') && /Ready/.test(await phone.textContent('#pState')));
  // Dulang standing Ready: its own line and buttons.
  await tapRow('Dulang');
  await until('Dulang chosen Ready', async () => /Ready/.test(await phone.textContent('#pState')) && /^0:00/.test(await phone.textContent('#pTime')));
  const readyHtml = await phone.locator('#ofItem').innerHTML(), readyTime = (await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim();
  assert.match(readyTime, /^0:00 \/ 0:05$/);
  const labels = await phone.locator('#ofItem button').allInnerTexts(); assert.deepEqual(labels, ['Restart song', 'Repeat song', 'Loop song']);

  // Now start the playlist (item 1) playing, and preview Dulang (item 2).
  await tapRow('Playlist start');
  let lastInfo = ''; try { await until('playlist Ready before play press', async () => { const a = await phone.textContent('#pName'), b = await phone.textContent('#pState'), c = await phone.textContent('#play'), dis = await phone.isDisabled('#play'); lastInfo = JSON.stringify({ a, b, c, dis }); return a.includes('Playlist start') && /Ready/.test(b) && /Play/.test(c) && !dis; }); } catch (e) { throw new Error(e.message + ' INFO: ' + lastInfo); }
  await wait(350); await phone.locator('#play').tap();
  await until('playlist playing on phone', async () => /Playing/.test(await phone.textContent('#pState')) && (await phone.textContent('#pName')).includes('Playlist start') && await phone.evaluate(() => [...__aud, ...document.querySelectorAll('audio')].some(a => !a.paused && a.volume > 0.05)));
  await wait(400);
  await tapRow('Dulang');
  await until('phone preview Up next', async () => /Up next/.test(await phone.textContent('#pState')));

  assert.equal((await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim(), readyTime, 'phone preview line is 0:00 / 0:05, not playlist line');
  assert.equal(await phone.locator('#ofItem').innerHTML(), readyHtml, 'phone preview buttons are Dulang’s own (Restart/Repeat/Loop with Loop lit)');
  assert.equal(await phone.isDisabled('#seek'), true);
  assert.equal(await phone.locator('#sheetSong').isVisible(), false, 'no playing playlist song row in preview');
  assert.ok((await phone.textContent('#dName')).includes('Playlist start'), 'dock still names the playing playlist');
  await phone.screenshot({ path: join(shots, 'preview-item-phone.png') });

  // The playing playlist is still heard and advancing underneath the preview.
  assert.equal(await phone.evaluate(() => [...__aud, ...document.querySelectorAll('audio')].some(a => !a.paused && a.volume > 0.05)), true, 'playlist audio still audible');
  await phone.evaluate(() => dispatchEvent(new Event('closemenus')));
  await phone.locator('#dCancel').evaluate(b => { b.scrollIntoView({ block: 'center' }); b.click(); });
  await until('preview cancelled, playlist still playing', async () => !/Up next/.test(await phone.textContent('#pState')) && /Playing/.test(await phone.textContent('#pState')));
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of 40[13]|WebSocket/.test(e)), []);
});

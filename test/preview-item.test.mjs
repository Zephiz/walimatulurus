// While an item plays, looking at another item's preview shows that item's own line and buttons (like its Ready card),
// never the playing item's line or buttons, and never seeks or moves the item guests are hearing.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { makeMedia, media, saved, seed, shots, start } from './help.mjs';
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

test('laptop preview prepares the looked-at item’s loop, repeat and timeline, keeps hall volume on the slider, and Play now uses them', async () => {
  // Cake standing Ready first: capture its own line and button labels (Loop lit).
  await say('choose', { id: ids.Cake }); await until('Cake Ready', async () => /Ready/.test(await page.textContent('#pState')) && /^0:00/.test(await page.textContent('#pTime')));
  const readyLabels = await page.locator('#ofItem button').allInnerTexts(), readyTime = (await page.textContent('#pTime')).replace(/\s+/g, ' ').trim();
  assert.match(readyTime, /^0:00 \/ 0:03$/); assert.deepEqual(readyLabels, ['Restart song', 'Repeat song', 'Loop song']);

  // Now Guests arrive plays, and Cake is previewed from the list.
  await say('play', { id: ids['Guests arrive'] }); await until('Guests arrive playing', async () => { const s = await status(); return s.currentId === ids['Guests arrive'] && s.state === 'playing' && s.position > 1; });
  const before = await status();
  await page.locator('#list .row', { hasText: 'Cake' }).locator('.pick').first().click();
  await until('Cake previewed (Up next)', async () => /Up next/.test(await page.textContent('#pState')));

  assert.equal((await page.textContent('#pTime')).replace(/\s+/g, ' ').trim(), readyTime, 'preview line matches item’s own Ready line');
  assert.deepEqual(await page.locator('#ofItem button').allInnerTexts(), readyLabels, 'preview buttons name the looked-at item’s actions');
  assert.deepEqual(await page.locator('#ofItem button').evaluateAll(bs => bs.map(b => b.disabled)), [true, false, false], 'Restart stays info only; Repeat and Loop pressable');
  assert.equal(await page.locator('[data-press="pLoop"]').getAttribute('aria-pressed'), 'true', 'Cake’s own Loop carried over');
  assert.equal(Math.round(Number(await page.locator('#master').inputValue())), Math.round(before.master * 100), 'volume slider still shows live hall master volume');
  assert.equal(await page.isDisabled('#seek'), false); assert.equal(await page.evaluate(() => document.querySelector('.time').classList.contains('idle')), false);

  const cakeInStore = async () => page.evaluate(async id => { const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), p = show.parts.find(x => x.id === id); return { atEnd: p.atEnd, loop: L.wayOf(p, p.songs[0]), volume: p.volume }; }, ids.Cake), cakeVol0 = (await cakeInStore()).volume ?? 1;

  // Unloop Cake and switch Repeat on: prepares Cake for later, not the live player.
  await page.locator('[data-press="pLoop"]').click();
  await until('Cake loop off in store', async () => !(await cakeInStore()).loop && await page.locator('[data-press="pLoop"]').getAttribute('aria-pressed') === 'false');
  await page.locator('[data-press="pRound"]').click();
  await until('Cake repeat on in store', async () => (await cakeInStore()).atEnd === 'repeat' && await page.locator('[data-press="pRound"]').getAttribute('aria-pressed') === 'true');

  // Volume slider during preview turns the hall down (and back up), never saving the item's volume.
  await page.locator('#master').evaluate(el => { el.value = '45'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await until('hall master lowered to 0.45 while preview open', async () => Math.abs((await status()).master - 0.45) < 0.005);
  assert.equal(await page.locator('#masterSays').textContent(), '45%'); assert.ok(Math.abs(((await cakeInStore()).volume ?? 1) - cakeVol0) < 0.001, 'Cake item volume untouched');
  await page.locator('#master').evaluate((el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, Math.round(before.master * 100));
  await until('hall master restored', async () => Math.abs((await status()).master - before.master) < 0.005);

  // Set a 1s start on Cake's own timeline — what plays now never moves.
  const posBefore = (await status()).position;
  await page.locator('#seek').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await until('nextAt set on player', async () => (await status()).nextAt?.id === ids.Cake && (await status()).nextAt.at === 1);
  await wait(500);
  const during = await status();
  assert.equal((await page.textContent('#pTime')).replace(/\s+/g, ' ').trim(), '0:01 / 0:03'); assert.equal(Number(await page.locator('#seek').inputValue()), 1);
  assert.equal(during.currentId, ids['Guests arrive']); assert.equal(during.state, 'playing'); assert.equal(during.song, before.song, 'live loop untouched'); assert.equal(during.rounds, before.rounds, 'live repeat untouched'); assert.equal(during.master, before.master, 'live master volume back where it was');
  assert.ok(during.position > posBefore && during.position > 2, `live item kept playing without seeking (${posBefore} -> ${during.position})`);

  // Play now: Cake begins from the prepared 1s, with its prepared Repeat and its own item volume.
  await page.locator('#nextKey').click();
  await until('Cake playing from prepared place', async () => { const s = await status(); return s.currentId === ids.Cake && s.state === 'playing'; });
  const firstPos = (await status()).position;
  assert.ok(firstPos >= 0.8 && firstPos < 2.8, `Cake started at the prepared 1s, not 0 (${firstPos})`);
  await until('Cake playing with its own item volume and without Loop', async () => { const s = await status(); return s.level > 0.95 && Math.abs(s.sound / (s.loud * s.level) - cakeVol0) < 0.06 && !s.song; });
  assert.equal((await status()).nextAt, null, 'prepared start was used up');
});

const tapRow = async name => { const loc = phone.locator('#list .row', { hasText: name }).locator('.pick'); await loc.evaluate(e => e.scrollIntoView({ block: 'center' })); await wait(450); await loc.tap(); };

test('phone preview while a playlist plays prepares Dulang’s loop, volume and timeline without touching the playlist, and Play now uses them', async () => {
  await until('phone Ready', async () => phone.isEnabled('#play') && /Ready/.test(await phone.textContent('#pState')));
  // Dulang standing Ready: its own line and buttons.
  await tapRow('Dulang');
  await until('Dulang chosen Ready', async () => /Ready/.test(await phone.textContent('#pState')) && /^0:00/.test(await phone.textContent('#pTime')));
  const readyTime = (await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim();
  assert.match(readyTime, /^0:00 \/ 0:05$/);
  assert.deepEqual(await phone.locator('#ofItem button').allInnerTexts(), ['Restart song', 'Repeat song', 'Loop song']);

  // Now start the playlist (item 1) playing, and preview Dulang (item 2).
  await tapRow('Playlist start');
  let lastInfo = ''; try { await until('playlist Ready before play press', async () => { const a = await phone.textContent('#pName'), b = await phone.textContent('#pState'), c = await phone.textContent('#play'), dis = await phone.isDisabled('#play'); lastInfo = JSON.stringify({ a, b, c, dis }); return a.includes('Playlist start') && /Ready/.test(b) && /Play/.test(c) && !dis; }); } catch (e) { throw new Error(e.message + ' INFO: ' + lastInfo); }
  await wait(350); await phone.locator('#play').tap();
  await until('playlist playing on phone', async () => /Playing/.test(await phone.textContent('#pState')) && (await phone.textContent('#pName')).includes('Playlist start') && await phone.evaluate(() => [...__aud, ...document.querySelectorAll('audio')].some(a => !a.paused && a.volume > 0.05)));
  await wait(400);
  const masterBefore = Number(await phone.locator('#master').inputValue());
  await tapRow('Dulang');
  await until('phone preview Up next', async () => /Up next/.test(await phone.textContent('#pState')));

  assert.equal((await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim(), readyTime, 'phone preview line is 0:00 / 0:05, not playlist line');
  assert.deepEqual(await phone.locator('#ofItem button').allInnerTexts(), ['Restart song', 'Repeat song', 'Loop song']);
  assert.deepEqual(await phone.locator('#ofItem button').evaluateAll(bs => bs.map(b => b.disabled)), [true, false, false], 'Restart info only; Repeat and Loop pressable on phone');
  assert.equal(await phone.locator('[data-press="pLoop"]').getAttribute('aria-pressed'), 'true', 'Dulang Loop lit in preview');
  assert.equal(Math.round(Number(await phone.locator('#master').inputValue())), masterBefore, 'preview slider still shows live hall master on phone');
  assert.equal(await phone.isDisabled('#seek'), false, 'preview timeline movable on phone');
  assert.equal(await phone.locator('#sheetSong').isVisible(), false, 'no playing playlist song row in preview');
  assert.ok((await phone.textContent('#dName')).includes('Playlist start'), 'dock still names the playing playlist');

  const posBefore = await phone.evaluate(() => { const els = [...__aud, ...document.querySelectorAll('audio')].filter(a => !a.paused && a.volume > 0.05); return els.map(a => a.currentTime); });
  // Unloop Dulang and set its start place to 2s. The volume slider turns the hall (playlist) down, never Dulang's item volume.
  await phone.locator('[data-press="pLoop"]').evaluate(b => b.click());
  await until('Dulang Loop off in preview', async () => await phone.locator('[data-press="pLoop"]').getAttribute('aria-pressed') === 'false');
  await phone.locator('#master').evaluate(el => { el.value = '40'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.equal(await phone.locator('#masterSays').textContent(), '40%');
  await until('hall volume really lowered on phone while preview open', async () => phone.evaluate(() => { const vols = [...__aud, ...document.querySelectorAll('audio')].filter(a => !a.paused && !a.muted).map(a => a.volume); return vols.length && Math.max(...vols) < 0.48; }));
  await phone.locator('#master').evaluate((el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, masterBefore);
  await phone.locator('#seek').evaluate(el => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await until('phone timeline holds 2s for Dulang', async () => (await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim() === '0:02 / 0:05' && Number(await phone.locator('#seek').inputValue()) === 2);
  await phone.screenshot({ path: join(shots, 'preview-item-phone.png') });

  // The playing playlist was never sought, and its item settings were never touched.
  assert.equal(await phone.evaluate(() => [...__aud, ...document.querySelectorAll('audio')].some(a => !a.paused && a.volume > 0.05)), true, 'playlist audio still audible');
  const posAfter = await phone.evaluate(() => [...__aud, ...document.querySelectorAll('audio')].filter(a => !a.paused && a.volume > 0.05).map(a => a.currentTime));
  assert.ok(posAfter.some((t, i) => i < posBefore.length && t > posBefore[i]), `playlist kept advancing (${posBefore} -> ${posAfter}), never sought to 2`);

  // Play now on the phone: Dulang starts at its prepared 2s at its own full item volume, with live master volume back where it was.
  await phone.locator('#nextKey').evaluate(b => b.click());
  await until('Dulang playing on phone', async () => (await phone.textContent('#pName')).includes('Dulang') && /Playing/.test(await phone.textContent('#pState')));
  const startedAt = (await phone.textContent('#pTime')).replace(/\s+/g, ' ').trim();
  assert.match(startedAt, /^0:0[23]\b/, `Dulang began at its prepared 2s, not 0:00 (${startedAt})`);
  await until('phone master slider at live master', async () => Math.round(Number(await phone.locator('#master').inputValue())) === Math.round(masterBefore));
  await until('Dulang heard at its own full item volume', async () => phone.evaluate(want => { const loud = [...__aud, ...document.querySelectorAll('audio')].filter(a => !a.paused).map(a => a.volume); return loud.length && Math.abs(Math.max(...loud) - want) < 0.14; }, masterBefore / 100));
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of 40[13]|WebSocket/.test(e)), []);
});

test('a player without nextAt in its status gets no preview start-place orders, even if the line is forced', async () => {
  await say('play', { id: ids['Guests arrive'] }); await until('Guests arrive playing', async () => { const s = await status(); return s.currentId === ids['Guests arrive'] && s.state === 'playing' && s.position > 1; });
  // Pretend the projector is an older version whose status has no nextAt field.
  await big.evaluate(() => { window.noNextAt = true; const post = BroadcastChannel.prototype.postMessage; window.stripPost = post; BroadcastChannel.prototype.postMessage = function (m) { if (window.noNextAt && m?.type === 'status' && m.status) { const { nextAt, ...rest } = m.status; m = { ...m, status: rest }; } return post.call(this, m); }; });
  try {
    await say('hello'); await until('laptop sees status without nextAt', async () => page.evaluate(() => window.st && !('nextAt' in window.st)));
    if (await page.isVisible('#dCancel')) await page.click('#dCancel'); await until('no choice pending before preview', async () => !(await status()).chosen);
    await page.locator('#list .row', { hasText: 'Cake' }).locator('.pick').first().click();
    await until('Cake previewed while player lacks nextAt', async () => /Up next/.test(await page.textContent('#pState')));
    assert.equal(await page.isDisabled('#seek'), true, 'preview line disabled against an older player');

    await page.evaluate(() => { window.moveOrders = []; window.moveSpy = new BroadcastChannel('wedding-show'); moveSpy.onmessage = e => { if (e.data?.to === 'guest' && e.data.order === 'moveTo') window.moveOrders.push(e.data); }; });
    const posBefore = (await status()).position;
    await page.locator('#seek').evaluate(el => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await wait(800);
    assert.deepEqual(await page.evaluate(() => window.moveOrders), [], 'no moveTo order was sent to the older player');
    const posAfter = (await status()).position; assert.ok(posAfter > posBefore && posAfter - posBefore < 4, `live item kept playing without jumping (${posBefore} -> ${posAfter})`);
    assert.equal((await status()).nextAt, undefined, 'nothing prepared on player');
  } finally {
    await big.evaluate(() => { window.noNextAt = false; if (window.stripPost) { BroadcastChannel.prototype.postMessage = window.stripPost; delete window.stripPost; } });
    await page.evaluate(() => window.moveSpy?.close());
  }
  await page.evaluate(() => document.querySelector('#pBack')?.click()); await say('hello');
  await until('new player status with nextAt flows again', async () => page.evaluate(() => window.st && 'nextAt' in window.st));
});

test('a locked show disables preview Loop and Repeat and never changes item settings, while the start place still works and is not saved', async () => {
  await say('play', { id: ids['Guests arrive'] }); await until('Guests arrive playing', async () => { const s = await status(); return s.currentId === ids['Guests arrive'] && s.state === 'playing'; });
  await page.click('#lock'); await until('show locked in store', async () => (await saved(page)).lock === true);
  try {
    if (await page.isVisible('#dCancel')) await page.click('#dCancel'); await wait(300);
    await page.locator('#list .row', { hasText: 'Cake' }).locator('.pick').first().click();
    await until('Cake previewed while locked', async () => /Up next/.test(await page.textContent('#pState')));
    assert.equal(await page.locator('[data-press="pLoop"]').isDisabled(), true, 'preview Loop disabled in lock');
    assert.equal(await page.locator('[data-press="pRound"]').isDisabled(), true, 'preview Repeat disabled in lock');
    assert.equal(await page.isDisabled('#againItem'), true);
    assert.equal(await page.isDisabled('#seek'), false, 'start-place line still usable (not saved in show)');

    const cakeSaved = async () => page.evaluate(async id => { const S = await import('/js/store.js'), show = await S.loadShow(), p = show.parts.find(x => x.id === id); return { atEnd: p.atEnd, ways: JSON.stringify(p.ways || {}), volume: p.volume ?? 1 }; }, ids.Cake), before = await cakeSaved(), loopPressed = await page.locator('[data-press="pLoop"]').getAttribute('aria-pressed');
    // Even if someone force-enables the buttons, neither the handler nor state.edit writes to a locked show.
    await page.evaluate(() => { for (const id of ['pLoop', 'pRound']) { const b = document.querySelector(`[data-press="${id}"]`); b.disabled = false; b.click(); } });
    await wait(700);
    assert.deepEqual(await cakeSaved(), before, 'Cake settings unchanged in saved show');
    assert.equal(await page.locator('[data-press="pLoop"]').getAttribute('aria-pressed'), loopPressed, 'local show did not diverge either');
    assert.equal((await saved(page)).lock, true);

    // Start place is not part of the show: setting it works and saves no item edit.
    await page.locator('#seek').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await until('start place prepared on locked show player', async () => (await status()).nextAt?.id === ids.Cake && (await status()).nextAt.at === 1);
    assert.deepEqual(await cakeSaved(), before, 'prepared start place saved nothing in the item');
    await page.locator('#seek').evaluate(el => { el.value = '0'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  } finally {
    await page.evaluate(() => document.querySelector('#dCancel')?.click()); await wait(300);
    await page.click('#lock'); await page.waitForSelector('dialog.ask'); await wait(450); await page.click('dialog.ask button:has-text("Unlock")');
    await until('show unlocked again', async () => !(await saved(page)).lock);
  }
  assert.deepEqual(app.errors.filter(e => !/ERR_|status of 40[13]|WebSocket/.test(e)), []);
});

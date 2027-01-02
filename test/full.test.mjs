// The preview over the whole screen: the switch, the list of songs, Pause and Next, on the laptop of the projector and on what follows it, also when that may only look.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeMedia, media, seed, shots } from './help.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const port = 9960 + Math.floor(Math.random() * 100) + (+process.env.PORT_ADD || 0), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, desk, tablet, phone, ids; const errors = [];
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const shot = (p, name) => p.screenshot({ path: join(shots, `full-${name}.png`) });
const signIn = async p => { await p.goto(at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app]'); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {});
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.05; }); };
const whole = p => p.evaluate(() => document.querySelector('#stage').matches(':fullscreen,.whole'));
const large = async p => { await p.click('#full'); await until('the whole screen', () => whole(p)); await wait(500); }, small = async p => { await p.click('#less'); await until('the page again', async () => !await whole(p)); await wait(300); };
const views = p => p.evaluate(() => { const e = document.querySelector('#views'); return e.checkVisibility() ? [...e.querySelectorAll('button')].map(b => b.textContent.trim() + (b.getAttribute('aria-checked') === 'true' ? ' *' : '')).join() : 'none'; });
// What can be pressed in the bar lies inside the screen, nothing covers it, and the picture and the list end above it.
const bar = async (p, want) => {
  const got = await p.evaluate(() => {
    const seen = [...document.querySelectorAll('#views button,#fullKeys button,#less')].filter(b => b.checkVisibility()).map(b => { const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { id: b.id || b.dataset.view, left: r.left, right: r.right, top: r.top, bottom: r.bottom, free: b === hit || b.contains(hit) }; });
    const over = [...document.querySelectorAll('#seen,#film,#own,#card')].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect().bottom); return { seen, over, w: innerWidth, h: innerHeight };
  });
  assert.deepEqual(got.seen.map(b => b.id).sort(), [...want].sort()); for (const [i, b] of got.seen.entries()) { assert.ok(b.free && b.left >= 0 && b.right <= got.w && b.bottom <= got.h, JSON.stringify(b)); for (const c of got.seen.slice(i + 1)) assert.ok(b.right <= c.left + 0.5 || c.right <= b.left + 0.5, `${b.id} and ${c.id}`); }
  assert.ok(got.over.length && Math.max(...got.over) <= Math.min(...got.seen.map(b => b.top)), JSON.stringify(got));
};

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); const touch = { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' };
  const boxes = await Promise.all([{ viewport: { width: 1280, height: 720 } }, { ...touch, viewport: { width: 1112, height: 834 } }, { ...touch, viewport: { width: 360, height: 740 } }].map(o => browser.newContext(o)));
  for (const c of boxes) { c.setDefaultTimeout(9000); c.on('page', p => p.on('pageerror', e => errors.push(e.message))); }
  desk = await boxes[0].newPage(); await signIn(desk); ids = await seed(desk);
  // An evening of 18 songs under one photo.
  await desk.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'more'; i.hidden = true; document.body.append(i); });
  await desk.setInputFiles('#more', Array.from({ length: 18 }, (_, i) => ({ name: `Playlist song ${i + 1}.mp3`, mimeType: 'audio/mpeg', buffer: Buffer.concat([readFileSync(join(media, 'Music/Song 4.mp3')), Buffer.from(String(i))]) })));
  await desk.evaluate(async id => { const S = await import('/js/store.js'); await navigator.locks.request('wedding-save', async () => { const show = await S.loadShow(), p = show.parts.find(p => p.id === id); p.songs = []; for (const f of document.querySelector('#more').files) { const r = await S.addFile(f); show.files[r.id] = r; p.songs.push(r.id); } p.picture = show.display = Object.values(show.files).find(f => f.name === 'Photo 2.jpg').id; await S.saveShow(show); }); }, ids['Guests arrive']);
  await desk.reload(); await desk.waitForSelector('#list .row'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  const [big] = await Promise.all([boxes[0].waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready);
  tablet = await boxes[1].newPage(); phone = await boxes[2].newPage(); for (const p of [tablet, phone]) { await signIn(p); await until('it follows', async () => /Projector on|Put projector/.test(await p.innerText('#where')) && p.isEnabled('#play'), 40000); }
  await play('Guests arrive'); await desk.bringToFront(); await until('the laptop shows it', async () => await views(desk) !== 'none');
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('on the laptop the switch stays over the whole screen, and all 18 songs stand there without scrolling', async () => {
  await desk.click('#views [data-view=songs]'); await wait(700); await shot(desk, 'laptop-before'); await large(desk); assert.equal(await views(desk), 'Display,Songs *'); await bar(desk, ['display', 'songs', 'fullPlay', 'fullNext', 'less']); await shot(desk, 'laptop-songs');
  assert.deepEqual(await desk.evaluate(() => { const c = document.querySelector('#card').getBoundingClientRect(); return [...document.querySelectorAll('.psong')].filter(x => { const r = x.getBoundingClientRect(); return r.height && r.top >= c.top && r.bottom <= c.bottom + 1; }).length; }), 18);
  await desk.click('#views [data-view=display]'); await until('the photo', () => desk.isVisible('#seen')); assert.equal(await whole(desk), true); await bar(desk, ['display', 'songs', 'fullPlay', 'fullNext', 'less']); await shot(desk, 'laptop-display'); await desk.click('#views [data-view=songs]');
});
test('Pause, Play and Next do there what they do on the page, and a press on a song starts it', async () => {
  assert.equal(await desk.innerText('#fullPlay'), 'Pause'); await desk.click('#fullPlay'); await until('paused', async () => (await status()).state === 'paused'); await until('Play', async () => await desk.innerText('#fullPlay') === 'Play'); await wait(900); await desk.click('#fullPlay'); await until('on again', async () => (await status()).state === 'playing');
  await wait(600); await desk.click('.psong[data-n="12"] button'); await until('song 13', async () => (await status()).track === 12); assert.equal(await whole(desk), true); await until('it is the marked one', () => desk.isVisible('.psong.on[data-n="12"]'));
  const next = await desk.innerText('#nextKey b'); assert.equal(await desk.innerText('#fullNext'), `Next: ${next}`); await desk.click('#fullNext'); await until('it is chosen, like on the page', async () => await desk.innerText('#fullNext') === `Play now: ${next}`); assert.equal((await status()).currentId, ids['Guests arrive']); await shot(desk, 'laptop-chosen'); await wait(900); await desk.click('#fullNext'); await until('the next item', async () => { const s = await status(); return s.currentId !== ids['Guests arrive'] && s.state === 'playing'; }, 15000); assert.equal(await whole(desk), true); await until('the item after it', async () => await desk.innerText('#nextKey b') !== next); assert.equal(await desk.innerText('#fullNext'), `Next: ${await desk.innerText('#nextKey b')}`); await wait(600); await bar(desk, (await views(desk)) === 'none' ? ['fullPlay', 'fullNext', 'less'] : ['display', 'songs', 'fullPlay', 'fullNext', 'less']); await shot(desk, 'laptop-next');
  await small(desk); assert.equal(await desk.isVisible('#fullKeys'), false); await play('Guests arrive');
});
test('a sign stands above the bar, and the last song can still be read', async () => {
  await tablet.bringToFront(); await until('the songs', async () => /Songs/.test(await views(tablet))); await tablet.click('#views [data-view=songs]'); await tablet.setViewportSize({ width: 1112, height: 420 }); await large(tablet); await say('master', { value: 0 }); await until('Muted', () => tablet.isVisible('#soundOn')); await wait(400); await bar(tablet, ['display', 'songs', 'fullPlay', 'fullNext', 'less']);
  const got = await tablet.evaluate(() => { const c = document.querySelector('#card'), r = q => document.querySelector(q).getBoundingClientRect(); c.scrollTop = 9999; return { sign: r('#soundOn').top, bottom: r('#soundOn').bottom, foot: r('#low').top, songs: Math.max(...[...document.querySelectorAll('.psong')].map(x => x.getBoundingClientRect().bottom)) }; }); await shot(tablet, 'sign'); assert.ok(got.songs <= got.sign && got.bottom <= got.foot, JSON.stringify(got));
  await say('master', { value: 1 }); await small(tablet); await tablet.setViewportSize({ width: 1112, height: 834 }); await desk.bringToFront();
});
test('a video that plays under Display has the same bar', async () => {
  await play('Our story'); await say('black', { on: true }); await until('the switch', async () => /Video/.test(await views(desk))); await large(desk); await bar(desk, ['display', 'video', 'fullPlay', 'fullNext', 'less']); await shot(desk, 'laptop-video'); await desk.click('#views [data-view=display]'); await until('what guests see', () => desk.isVisible('#seen')); await desk.click('#views [data-view=video]'); await small(desk); await say('black', { on: false }); await play('Guests arrive');
});
test('on a tablet and on a phone it is the same, and everything fits', async () => {
  for (const [p, name] of [[tablet, 'tablet'], [phone, 'phone']]) { await p.bringToFront(); await until('the songs', async () => /Songs/.test(await views(p))); await p.click('#views [data-view=songs]'); await wait(500); if (name === 'phone' && !await p.isVisible('#full')) await p.click('#dName'); await large(p); await bar(p, ['display', 'songs', 'fullPlay', 'fullNext', 'less']); await shot(p, name); await p.click('#views [data-view=display]'); await until('the photo', () => p.isVisible('#seen')); await wait(400); await shot(p, `${name}-display`); await p.click('#views [data-view=songs]'); }
  await tablet.click('#fullPlay'); await until('paused by the tablet', async () => (await status()).state === 'paused'); await wait(900); await tablet.click('#fullPlay'); await until('on again', async () => (await status()).state === 'playing');
  const again = async (width, height) => { await small(phone); await phone.setViewportSize({ width, height }); await wait(600); if (!await phone.isVisible('#full')) await phone.click('#dName'); await large(phone); }; await again(740, 360); await bar(phone, ['display', 'songs', 'fullPlay', 'fullNext', 'less']); await shot(phone, 'phone-lying'); await again(360, 740);
});
test('where it is view only the switch works, Pause and Next are gone, and no song can be pressed', async () => {
  await desk.bringToFront(); await desk.click('#phones'); await until('view only', async () => !await tablet.isVisible('#fullKeys') && !await phone.isVisible('#fullKeys'));
  for (const [p, name] of [[tablet, 'tablet'], [phone, 'phone']]) { assert.equal(await whole(p), true); await bar(p, ['display', 'songs', 'less']); assert.equal(await p.locator('.psong button:not([disabled])').count(), 0); await shot(p, `${name}-view-only`); await p.click('#views [data-view=display]'); await until('the photo', () => p.isVisible('#seen')); await p.click('#views [data-view=songs]'); await until('the songs', () => p.isVisible('.psongs')); }
  await tablet.locator('.psong[data-n="3"]').click({ position: { x: 40, y: 12 } }); await wait(500); const s = await status(); assert.deepEqual([s.state, s.track], ['playing', 0]);
  await desk.click('#phones'); await until('Pause is there again', async () => await tablet.isVisible('#fullPlay') && await phone.isVisible('#fullPlay')); await small(tablet); await small(phone);
});
test('no page had an error', () => assert.deepEqual(errors, []));

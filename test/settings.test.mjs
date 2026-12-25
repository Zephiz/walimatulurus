// Settings, at the top right: what is heard on the big screen when they change, on the laptop and on a phone by itself.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as L from '../public/js/logic.js';
import { seed, shots, start } from './help.mjs';
const { devices } = createRequire(import.meta.url)('playwright');

let app, page, big, ids; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && s.position > 0.05, `${id} plays`); }, saved = () => page.evaluate(async () => (await import('/js/store.js')).loadShow());
const press = async (what, by, times = 1) => { await page.focus(`#set-${what}`); for (let i = 0; i < times; i++) await page.keyboard.press(by > 0 ? 'ArrowRight' : 'ArrowLeft'); }, at = what => page.$eval(`#set-${what}`, e => [Number(e.value), e.value === e.min]), near = (a, b) => Math.abs(a - b) < 0.02;

before(async () => {
  app = await start(8772); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; }); await page.click('[data-go=show]');
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]); await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
});
after(() => app?.stop());

test('an older show gets the usual settings, and strange values are put right', () => {
  const old = L.emptyShow(); delete old.quietTo; delete old.fade; const s = L.cleanShow(old); assert.equal(s.quietTo, 0.2); assert.equal(s.fade, 3); assert.equal(L.cleanShow({ ...old, quietTo: 7, fade: -4 }).quietTo, 0.9); assert.equal(L.cleanShow({ ...old, quietTo: 7, fade: -4 }).fade, 1);
  const a = L.emptyShow(), b = structuredClone(a), c = structuredClone(a); b.quietTo = 0.35; c.fade = 8; const both = L.applyDiff(L.applyDiff(a, L.diffShow(a, b)), L.diffShow(a, c)); assert.equal(both.quietTo, 0.35); assert.equal(both.fade, 8);
});
test('Quieter for speech: the change is heard while someone speaks', async () => {
  await play(ids['First dance']); const loud = (await until(s => near(s.sound, s.master), 'loud')).sound; await say('quiet', { on: true }); await until(s => near(s.sound, loud * 0.2), 'at 20%'); await page.click('#gear'); assert.match(await page.textContent('#settings'), /Music at 20%/); await page.screenshot({ path: join(shots, 'settings-laptop.png') });
  await press('quietTo', 1, 4); await until(s => near(s.sound, loud * 0.4), 'at 40%'); assert.match(await page.textContent('#settings'), /Music at 40%/); assert.equal((await status()).state, 'playing'); await say('quiet', { on: false }); await until(s => near(s.sound, loud), 'loud again'); await until(() => true, ''); assert.equal((await saved()).quietTo, 0.4);
  await press('quietTo', -1, 8); assert.match(await page.textContent('#settings'), /No music/); assert.deepEqual(await at('quietTo'), [0, true]); await say('quiet', { on: true }); await until(s => s.sound === 0 && s.state === 'playing', 'nothing is heard'); await say('quiet', { on: false }); await press('quietTo', 1, 4);
  assert.equal((await status()).currentId, ids['First dance'], 'the arrows only move the slider'); await page.keyboard.press(' '); await until(s => s.state === 'paused', 'Space still pauses'); await wait(700); await page.keyboard.press(' '); await until(s => s.state === 'playing', 'and goes on'); assert.deepEqual(await at('quietTo'), [20, false]);
});
test('Fade out: takes as long as it says, and a part with its own time keeps that', async () => {
  const time = async id => { await play(id); await wait(1200); const at = Date.now(); await page.keyboard.press('f'); await until(s => s.fading, 'it fades'); await until(s => !s.fading, 'it is silent', 9000); return (Date.now() - at) / 1000; };
  await press('fade', 1, 2); assert.match(await page.textContent('#settings'), /5 seconds/); await wait(700); const long = await time(ids['First dance']); assert.ok(long > 4.5 && long < 5.8, String(long)); assert.match(await page.textContent('#settings'), /1 part has its own time/); await wait(600); const own = await time(ids.Cake); assert.ok(own < 1.8, String(own)); // it has half a second
  await press('fade', -1, 4); assert.deepEqual(await at('fade'), [1, true]); assert.match(await page.textContent('#settings'), /1 second(?!s)/); await wait(700); const video = await time(ids['Our story']); assert.ok(video < 1.8, String(video)); await press('fade', 1, 2);
});
test('Background music: the volume changes while it plays, and Prepare shows it', async () => {
  await say('backup'); const was = (await until(s => near(s.bed?.sound, 0.6 * s.master), 'background music')).bed.sound; await press('backup', -1, 6); await until(s => s.bed && near(s.bed.sound, was / 2), 'half as loud'); await say('quiet', { on: true }); await until(s => s.bed && near(s.bed.sound, was / 2 * 0.2), 'quieter for a speech'); await say('backup'); await until(s => !s.bed, 'off');
  await page.click('[data-go=prepare]'); await page.click('#always [data-open]'); assert.equal(await page.inputValue('#eVol'), '30'); await press('backup', 1, 6); assert.equal(await page.inputValue('#eVol'), '60'); await page.click('#edit [data-close]'); await page.click('[data-go=show]');
});
test('it closes with Escape, with Close and with the button, and Escape does nothing else', async () => {
  const shown = () => page.locator('#settings').isVisible(); assert.equal(await shown(), true); await play(ids['First dance']); await wait(700); await page.keyboard.press('Escape'); assert.equal(await shown(), false); await page.click('#gear'); await page.click('#settings [data-close]'); assert.equal(await shown(), false); await page.click('#gear'); await page.click('#gear'); assert.equal(await shown(), false); await page.keyboard.press(' '); await until(s => s.state === 'paused', 'Space still pauses');
});
test('the top fits on small laptops, also with a warning', async () => {
  for (const [width, height] of [[1280, 720], [1366, 768], [1024, 768]]) { await page.setViewportSize({ width, height }); await wait(150); const r = await page.evaluate(() => [document.querySelector('#gear').getBoundingClientRect().right, innerWidth, document.documentElement.scrollWidth]); assert.ok(r[0] <= r[1] && r[2] <= r[1], `${width}: ${r}`); } await page.setViewportSize({ width: 1366, height: 768 });
});
test('on a phone by itself: the button is at the top right on every screen, and the change is heard', async () => {
  const c = await app.context.browser().newContext({ ...devices['Pixel 7'] }); c.on('page', p => p.on('pageerror', e => app.errors.push(e.message))); const phone = await c.newPage(); await phone.goto(app.at); await phone.fill('input[name=password]', 'try it here'); await phone.click('button'); await phone.waitForSelector('body[data-app=phone]');
  const show = await saved(); await phone.evaluate(async show => { show.quietTo = 0.2; await (await import('/js/store.js')).saveCopy(show); }, show); await phone.reload(); await phone.waitForSelector('#list .row'); const own = () => phone.evaluate(async () => (await import('/js/store.js')).loadCopy());
  for (const v of ['prepare', 'check', 'show']) { await phone.tap(`nav [data-go=${v}]`); const r = await phone.locator('#gear').boundingBox(); assert.ok(r.x + r.width > 380 && r.x + r.width <= 412 && r.y < 60 && r.width >= 40, JSON.stringify(r)); }
  await phone.tap('#gear'); await phone.waitForTimeout(200); await phone.screenshot({ path: join(shots, 'settings-phone.png') }); const r = await phone.locator('#set-quietTo').boundingBox(); await phone.touchscreen.tap(r.x + r.width * 0.75, r.y + r.height / 2); await phone.waitForTimeout(200); const says = await phone.locator('#settings output').first().textContent(); assert.match(says, /Music at (65|70)%/); await phone.tap('#settings [data-close]'); assert.equal(await phone.locator('#settings').isVisible(), false);
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); assert.equal((await own()).id, show.id); await c.close();
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

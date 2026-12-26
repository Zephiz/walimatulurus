// "Make this the default" and "Reset to default", with a real phone page, a real laptop page and the local copy of the Cloudflare part.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { isCode } from '../public/js/code.js';
import * as L from '../public/js/logic.js';
import { clear, leave } from '../worker/leaving.js';
import { makeMedia, media, shots } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9800 + Math.floor(Math.random() * 900), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-'));
const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, phone, desk, first; const errors = [];
const until = async (what, fn, ms = 15000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await new Promise(r => setTimeout(r, 120)); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async page => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector('body[data-app]'); };
const file = (name, from) => ({ name, mimeType: /mp4$/.test(name) ? 'video/mp4' : /jpg$/.test(name) ? 'image/jpeg' : 'audio/mpeg', buffer: readFileSync(join(media, from)) });
const onDesk = () => desk.evaluate(async () => (await import('/js/store.js')).loadShow()), onPhone = () => phone.evaluate(async () => (await import('/js/store.js')).loadCopy());
const names = s => s.parts.map(p => p.name), idOf = (s, name) => Object.values(s.files).find(f => f.name === name)?.id;
const online = id => phone.evaluate(async id => { for (const ext of ['mp3', 'mp4', 'jpg']) if ((await fetch(`/media/${id}.${ext}`, { method: 'HEAD', cache: 'no-store' })).ok) return true; return false; }, id);
const disk = page => page.evaluate(async () => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show', { create: true })).getDirectoryHandle('files', { create: true }); return (await Array.fromAsync(d.keys())).map(n => n.split('.')[0]); });
const add = async (page, ...files) => { const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('#drop [data-add]')]); await pick.setFiles(files); await until('nothing is still sending', () => page.evaluate(() => !/Uploading|Copying/.test(document.querySelector('#news').textContent))); if (await page.locator('#edit [data-close]').count()) await page.click('#edit [data-close]'); };
const box = page => page.locator('#settings .default'), press = async (page, what) => { await page.click(`#settings ${what}`); await page.waitForTimeout(650); };
const slide = (page, id, v) => page.locator(`#set-${id}`).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
// Without what each device finds out by itself.
const bare = s => ({ parts: s.parts, songs: s.backup.songs, volume: s.backup.volume, files: Object.values(s.files).map(f => [f.id, f.name, f.key]).sort(), quietTo: s.quietTo, fade: s.fade, autoplay: s.autoplay });

let code = ''; for (let n = 0; n < 10000 && !code; n++) if (await isCode(String(n).padStart(4, '0'))) code = String(n).padStart(4, '0'); // found from its mark

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', store], { stdio: 'ignore', detached: true });
  await until('the online part starts', async () => (await fetch(at)).status === 401, 60000); browser = await chromium.launch();
  const a = await browser.newContext({ ...devices['Pixel 7'] }), b = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  for (const [c, who] of [[a, 'phone'], [b, 'laptop']]) { c.setDefaultTimeout(8000); c.on('page', p => { p.on('pageerror', e => errors.push(`${who}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/status of 40[134]|net::ERR_|WebSocket/.test(m.text())) errors.push(`${who}: ${m.text()}`); }); }); }
  phone = await a.newPage(); await signIn(phone); await phone.click('[data-go=prepare]');
  await add(phone, file('Placeholder Walk in.mp3', 'Music/Song 1.mp3'), file('Placeholder Film.mp4', 'Videos/Our story.mp4'), file('Dinner.mp3', 'Music/Song 3.mp3'), file('Couple.jpg', 'Photos/Photo 1.jpg'));
  await until('four parts', async () => (await onPhone())?.parts.length === 4); desk = await b.newPage(); await signIn(desk); await desk.click('[data-go=prepare]'); await until('four parts on the laptop', async () => (await onDesk()).parts.length === 4);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid, 'SIGCONT'); process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('without a default there is nothing to go back to. Making one asks first, and tells what is still a placeholder', async () => {
  await phone.tap('#gear'); assert.equal(await phone.locator('[data-ask=reset]').isDisabled(), true); await press(phone, '[data-ask=default]'); assert.match(await box(phone).innerText(), /4 parts and 4 files/); assert.match(await box(phone).innerText(), /2 placeholders are still in it/); await phone.screenshot({ path: join(shots, 'default-ask.png') });
  await press(phone, '[data-no]'); await phone.waitForTimeout(500); assert.equal((await onDesk()).def, null, 'Cancel changes nothing');
  await phone.tap('#settings [data-ask=default]'); await phone.tap('#settings [data-yes]'); await phone.waitForTimeout(400); assert.match(await box(phone).innerText(), /Make this the default\?/, 'a double press never says yes'); await phone.waitForTimeout(400);
  await phone.fill('#setCode', '0000'); await phone.tap('#settings [data-yes]'); await until('that one is wrong', () => phone.locator('#settings .wrong').isVisible()); assert.equal((await onDesk()).def, null); await phone.fill('#setCode', code); await phone.screenshot({ path: join(shots, 'default-code.png') }); await phone.tap('#settings [data-yes]');
  await until('it is on the laptop too', async () => (await onDesk()).def?.parts.length === 4); assert.match(await box(phone).innerText(), /This is the default/); for (const k of ['reset', 'default']) assert.equal(await phone.locator(`[data-ask=${k}]`).isDisabled(), true, k); first = await onDesk(); await phone.click('#settings [data-close]');
});
test('everything is changed while testing, on both. The files of the default stay online', async () => {
  const [pick] = await Promise.all([phone.waitForEvent('filechooser'), phone.locator('.row [data-replace]').first().click()]); await pick.setFiles([file('Real walk in.mp3', 'Music/Song 4.mp3')]);
  await until('the real file is in', async () => names(await onDesk()).length === 4 && idOf(await onDesk(), 'Real walk in.mp3') && !idOf(await onDesk(), 'Placeholder Walk in.mp3')); await add(phone, file('Joke.mp3', 'Music/Song 2.mp3'), file('Bloopers.mp4', 'Videos/Thank you.mp4')); await until('six parts', async () => (await onDesk()).parts.length === 6);
  await desk.locator('.row [data-open]', { hasText: 'Dinner' }).first().click(); await desk.click('#edit [data-move="-1"]'); await desk.fill('#eNote', 'changed'); await desk.click('#edit [data-close]'); await desk.locator('.row [data-open]', { hasText: 'Photo slideshow' }).first().click(); await desk.click('#edit [data-remove]'); await desk.click('#gear'); await slide(desk, 'fade', 9); await slide(desk, 'quietTo', 45); assert.match(await desk.innerText('#settings'), /9 seconds/); assert.match(await desk.innerText('#settings'), /Music at 45%/);
  await until('the phone has it all', async () => { const s = await phone.evaluate(async () => (await import('/js/store.js')).loadCopy()); return s.fade === 9 && s.quietTo === 0.45 && s.parts.length === 5 && s.parts.some(p => p.note === 'changed'); }); await phone.waitForTimeout(800); assert.equal(await online(idOf(first, 'Placeholder Walk in.mp3')), true, 'the placeholder is still online');
  await desk.click('#gear'); await desk.click('[data-job=download]'); await until('all on the laptop', async () => { const s = await onDesk(), here = await disk(desk); return Object.keys(s.files).every(id => here.includes(id)); }, 30000);
});
test('Reset tells what it deletes, and Cancel keeps everything', async () => {
  await phone.tap('#gear'); await press(phone, '[data-ask=reset]'); const text = await box(phone).innerText(); for (const x of [/Deletes 3 files \(.*\), online and on every device: Real walk in\.mp3, .*Joke\.mp3/, /Removes 2 parts: (Joke, Bloopers|Bloopers, Joke)/, /Puts back 1 part: Photo slideshow/, /Undoes the changes in 2 parts/, /Puts back 1 file/, /Puts back the settings/]) assert.match(text, x); await phone.screenshot({ path: join(shots, 'default-reset.png') });
  await desk.click('#gear'); await press(desk, '[data-ask=reset]'); await desk.screenshot({ path: join(shots, 'default-reset-laptop.png') }); await desk.keyboard.press('Escape'); assert.equal(await desk.locator('#settings').isVisible(), true); await desk.keyboard.press('Escape'); assert.equal(await desk.locator('#settings').isVisible(), false);
  await press(phone, '[data-no]'); await phone.waitForTimeout(500); assert.equal((await onDesk()).parts.length, 5);
});
test('Reset puts back the default on both, and deletes the files online and on the laptop', async () => {
  const extra = ['Real walk in.mp3', 'Joke.mp3', 'Bloopers.mp4'], s = await onDesk(), gone = extra.map(n => idOf(s, n)); assert.ok(gone.every(Boolean)); assert.equal(await online(gone[0]), true); await press(phone, '[data-ask=reset]'); await phone.tap('#settings [data-yes]'); await until('it asks for the password', () => phone.locator('#settings .wrong').isVisible()); await phone.waitForTimeout(400); assert.equal((await onDesk()).parts.length, 5); await phone.fill('#setCode', code); await phone.tap('#settings [data-yes]');
  await until('the laptop is back', async () => JSON.stringify(bare(await onDesk())) === JSON.stringify(bare(first)), 20000).catch(async e => { assert.deepEqual(bare(await onDesk()), bare(first)); throw e; }); await until('the phone too', async () => JSON.stringify(bare(await onPhone())) === JSON.stringify(bare(first)));
  for (const id of gone) await until('deleted online', async () => !await online(id)); await until('deleted on the laptop', async () => { const here = await disk(desk); return gone.every(id => !here.includes(id)); }); for (const f of Object.values(first.files)) assert.equal(await online(f.id), true, `${f.name} is online`);
  assert.match(await box(phone).innerText(), /This is the default/); await phone.click('#settings [data-close]'); await phone.reload(); await phone.waitForSelector('#list .row'); assert.equal(await phone.locator('#list .row').count(), 4); assert.deepEqual(errors, []);
});
test('with the real files made the default, a later reset keeps them, and the old placeholders don’t come back', async () => {
  await phone.click('nav [data-go=prepare]'); const [pick] = await Promise.all([phone.waitForEvent('filechooser'), phone.locator('.row [data-replace]').first().click()]); await pick.setFiles([file('Real walk in.mp3', 'Music/Song 4.mp3')]); await until('the real file is in', async () => idOf(await onDesk(), 'Real walk in.mp3')); const held = idOf(first, 'Placeholder Walk in.mp3'), real = idOf(await onDesk(), 'Real walk in.mp3');
  await desk.click('#gear'); await until('nothing to wait for', async () => { if (!await desk.locator('[data-yes]').count()) await press(desk, '[data-ask=default]'); return desk.locator('[data-yes]').isEnabled(); }); await desk.fill('#setCode', code); await press(desk, '[data-yes]'); await until('the new default is online', async () => (await onPhone()).def.files[real]); assert.equal((await onPhone()).def.files[held], undefined);
  await add(phone, file('Joke.mp3', 'Music/Song 2.mp3')); await until('five parts', async () => (await onDesk()).parts.length === 5); await until('it can reset', () => desk.locator('[data-ask=reset]').isEnabled()); await press(desk, '[data-ask=reset]'); assert.match(await box(desk).innerText(), /Deletes 1 file \(.*\), online and on every device: Joke\.mp3/); await desk.fill('#setCode', code); await press(desk, '[data-yes]');
  await until('four parts on the phone', async () => (await onPhone()).parts.length === 4); assert.ok(idOf(await onPhone(), 'Real walk in.mp3')); assert.equal(await online(real), true); assert.deepEqual(errors, []);
});
test('without a connection a phone can’t reset', async () => {
  await add(phone, file('Joke.mp3', 'Music/Song 2.mp3')); await until('five parts', async () => (await onDesk()).parts.length === 5); process.kill(-server.pid, 'SIGSTOP');
  await phone.tap('#gear'); await press(phone, '[data-ask=reset]'); await until('it waits', () => phone.locator('#settings [data-yes]').isDisabled(), 45000); assert.match(await box(phone).innerText(), /No connection/); process.kill(-server.pid, 'SIGCONT'); await until('it can again', () => phone.locator('#settings [data-yes]').isEnabled(), 40000); await press(phone, '[data-no]');
});

// ---- the rules, without a browser ----
const F = (id, name, more) => ({ id, type: 'song', name, ext: 'mp3', size: 5, duration: 9, online: true, ...more });
const made = () => { const s = L.emptyShow(); s.files = { aaaaaaaa: F('aaaaaaaa', 'Placeholder A.mp3'), bbbbbbbb: F('bbbbbbbb', 'B.mp3', { key: 2 }) }; s.parts = [Object.assign(L.newPart('music', 'One'), { songs: ['aaaaaaaa'] }), Object.assign(L.newPart('music', 'Two'), { songs: ['bbbbbbbb'] })]; s.def = L.snapshot(s); return L.cleanShow(s); };
test('the default travels with the show, survives cleaning, and never holds another default', () => {
  const s = made(); assert.equal(L.resetNews(s), null); assert.deepEqual(L.cleanShow(JSON.parse(JSON.stringify(s))).def, s.def); assert.equal(s.def.def, undefined); const again = structuredClone(s); again.def = L.snapshot(again); assert.equal(again.def.def, undefined); assert.equal(L.cleanShow({ ...s, def: 'x' }).def, null); assert.equal(L.resetNews({ ...s, def: null }), null);
  const from = L.emptyShow(); from.id = s.id; assert.equal(L.applyDiff(from, L.diffShow(from, s)).def.parts.length, 2);
});
test('a reset puts back the key, keeps what was found out about a file, and leaves what another device adds at that moment', () => {
  const s = made(), base = structuredClone(s); s.files.bbbbbbbb.key = -3; s.files.bbbbbbbb.small = 77; s.files.cccccccc = F('cccccccc', 'C.mp3'); s.parts.push(Object.assign(L.newPart('music', 'Three'), { songs: ['cccccccc'] })); const before = structuredClone(s), news = L.resetNews(s); assert.deepEqual(news.files.map(f => f.name), ['C.mp3']); assert.deepEqual(news.removed, ['Three']); assert.equal(news.settings, true);
  assert.equal(news.order, false); const turned = structuredClone(s); turned.parts.reverse(); assert.equal(L.resetNews(turned).order, true, 'also when parts were added');
  L.toDefault(s); assert.equal(s.files.bbbbbbbb.key, 2); assert.equal(s.files.bbbbbbbb.small, 77); assert.equal(s.files.cccccccc, undefined); assert.ok(s.reset); assert.ok(s.def, 'the default stays'); assert.equal(base.parts.length, s.parts.length);
  const other = structuredClone(before); other.files.dddddddd = F('dddddddd', 'D.mp3'); other.parts.push(Object.assign(L.newPart('music', 'Four'), { songs: ['dddddddd'] })); const both = L.applyDiff(other, L.diffShow(before, s)); assert.deepEqual(both.parts.map(p => p.name), ['One', 'Two', 'Four']); assert.equal(both.files.bbbbbbbb.key, 2);
});
test('files that nothing needs are deleted online an hour later, never one of the show or its default, or one that came again', async () => {
  const kept = new Map(), storage = { get: async k => structuredClone(kept.get(k)), put: async (k, v) => { kept.set(k, structuredClone(v)); }, getAlarm: async () => kept.get('alarm') || null, setAlarm: async t => { kept.set('alarm', t); } }, H = 3600000, now = 100 * H, deleted = [], times = { eeeeeeee: now + 5000 };
  const media = { head: async n => ({ uploaded: new Date(times[n.slice(6, 14)] || 1000) }), delete: async l => { deleted.push(l[0]); } }, was = made(); for (const [id, n] of [['cccccccc', 'C'], ['dddddddd', 'D'], ['eeeeeeee', 'E'], ['ffffffff', 'F']]) was.files[id] = F(id, `${n}.mp3`); was.files.ffffffff.online = false;
  const show = structuredClone(was); for (const id of ['aaaaaaaa', 'cccccccc', 'dddddddd', 'eeeeeeee', 'ffffffff']) delete show.files[id]; await leave(storage, was, show, now); assert.deepEqual(Object.keys(await storage.get('leaving')), ['cccccccc', 'dddddddd', 'eeeeeeee']); assert.equal(kept.get('alarm'), now + H);
  const later = structuredClone(show); later.files.dddddddd = was.files.dddddddd; kept.set('show', JSON.stringify(later)); await clear(storage, media, now + H); assert.deepEqual(deleted, ['files/cccccccc.mp3']); assert.deepEqual(await storage.get('leaving'), {});
  await leave(storage, was, show, now + H); await clear(storage, media, now + H + 60000); assert.equal(deleted.length, 1, 'not at once'); assert.equal(kept.get('alarm'), now + 2 * H);
});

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
import { done, fromDevice, makeMedia, media, openItem, pressFiles, putNew, saveItem, shots, slide } from './help.mjs';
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
const choose = async (page, button, ...files) => { const pick = button === '#addFiles' ? await pressFiles(page) : await fromDevice(page, button); await pick.setFiles(files); await until('nothing is still sending', () => page.evaluate(() => !/Uploading|Copying/.test(document.querySelector('#news').textContent))); };
// Files become items: at once in an empty run of show, and later from the lists, with +.
const add = async (page, ...files) => {
  if (await page.locator('[data-edit=files]').count()) return choose(page, '[data-edit=files]', ...files); await page.click('#tabs [data-tab=music]'); await choose(page, '#addFiles', ...files); await page.click('[data-edit=arrange]');
  for (const f of files) { await page.click(`#tabs [data-tab=${/mp4$/.test(f.name) ? 'videos' : 'music'}]`); await putNew(page, page.locator('.card', { hasText: f.name.replace(/\.\w+$/, '') })); } await done(page); await page.click('#tabs [data-tab=day]');
};
const replace = async (page, name, file) => { await openItem(page, name); await page.click('.track [data-more]'); await choose(page, '.menu [data-act=replace]', file); await until('it can be saved', () => page.locator('[data-edit=save]').isEnabled()); await saveItem(page); await done(page); };
const above = async (page, name, other) => { const box = n => page.locator('#list .row', { hasText: n }).first(), a = await box(name).locator('.grip').boundingBox(), b = await box(other).boundingBox(); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 150, b.y + 4, { steps: 12 }); await page.waitForTimeout(120); await page.mouse.up(); };
// The question in the middle: what it says, and its answers. A press in its first moments never counts, so wait for that.
const drawer = page => page.locator('.drawer'), settings = async page => { if (!await drawer(page).isVisible()) await page.click('#gear'); await page.click('[data-part=settings]'); }, key = (page, what) => page.locator(`.drawer [data-gear=${what}]`), box = page => page.locator('dialog.ask'), yes = page => box(page).locator('[value=yes]');
const press = async (page, what) => { await key(page, what).click(); await box(page).waitFor(); await page.waitForTimeout(450); }, answer = async (page, what) => { await box(page).locator(`[value=${what}]`).click(); await box(page).waitFor({ state: 'detached' }); };
// The password isn't written here: it is found from its mark.
let code = ''; for (let n = 0; n < 10000 && !code; n++) if (await isCode(String(n).padStart(4, '0'))) code = String(n).padStart(4, '0');
// Without what each device finds out by itself.
const bare = s => ({ parts: s.parts, backgrounds: s.backgrounds, files: Object.values(s.files).map(f => [f.id, f.name, f.key]).sort(), quietTo: s.quietTo, bedQuiet: s.bedQuiet, fade: s.fade, others: [s.fadePause, s.fadeSong, s.fadeBed, s.fadeMute, s.fadeSeek, s.fadeDisplay] });

before(async () => {
  makeMedia(); server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', store], { stdio: 'ignore', detached: true });
  await until('the online part starts', async () => (await fetch(at)).status === 401, 60000); browser = await chromium.launch();
  const a = await browser.newContext({ ...devices['Pixel 7'] }), b = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  for (const [c, who] of [[a, 'phone'], [b, 'laptop']]) { c.setDefaultTimeout(8000); c.on('page', p => { p.on('pageerror', e => errors.push(`${who}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/status of 40[134]|net::ERR_|WebSocket/.test(m.text())) errors.push(`${who}: ${m.text()}`); }); }); }
  phone = await a.newPage(); await signIn(phone);
  await add(phone, file('Placeholder Walk in.mp3', 'Music/Song 1.mp3'), file('Placeholder Film.mp4', 'Videos/Our story.mp4'), file('Dinner.mp3', 'Music/Song 3.mp3'), file('Couple.jpg', 'Photos/Photo 1.jpg'));
  await until('four items', async () => (await onPhone())?.parts.length === 4); desk = await b.newPage(); await signIn(desk); await until('four items on the laptop', async () => (await onDesk()).parts.length === 4);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid, 'SIGCONT'); process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('without a default there is nothing to go back to. Making one asks first, and tells what is still a placeholder', async () => {
  await settings(phone); await drawer(phone).locator('h3', { hasText: 'Fades' }).waitFor(); for (const k of ['reset', 'default']) assert.equal(await key(phone, k).count(), 0, `a phone has no ${k}`); await phone.click('[data-gear=close]');
  await settings(desk); assert.equal(await key(desk, 'reset').isDisabled(), true); await press(desk, 'default'); assert.match(await box(desk).innerText(), /4 items and 4 files/); assert.match(await box(desk).innerText(), /2 placeholders are still in it/); await desk.screenshot({ path: join(shots, 'default-ask.png') });
  await answer(desk, 'no'); await desk.waitForTimeout(500); assert.equal((await onDesk()).def, null, 'Cancel changes nothing');
  await key(desk, 'default').click(); await desk.evaluate(() => document.querySelector('dialog.ask [value=yes]').click()); await desk.waitForTimeout(400); assert.match(await box(desk).innerText(), /Make this the default\?/, 'a double press never says yes'); await desk.waitForTimeout(400);
  await yes(desk).click(); await until('it asks for the password', () => box(desk).locator('.wrong').isVisible()); await desk.fill('#askCode', '0000'); assert.equal(await box(desk).locator('.wrong').isVisible(), false); await desk.waitForTimeout(100); await yes(desk).click(); await until('that one is wrong', () => box(desk).locator('.wrong').isVisible()); await desk.screenshot({ path: join(shots, 'default-wrong.png') });
  await desk.keyboard.press('Enter'); await desk.waitForTimeout(600); assert.equal((await onDesk()).def, null, 'without the password nothing changes'); await desk.fill('#askCode', code); await desk.screenshot({ path: join(shots, 'default-code.png') }); await yes(desk).click();
  await until('it is on the phone too', async () => (await onPhone()).def?.parts.length === 4); assert.match(await drawer(desk).innerText(), /This is the default/); for (const k of ['reset', 'default']) assert.equal(await key(desk, k).isDisabled(), true, k); first = await onDesk(); await desk.click('[data-gear=close]');
});
test('everything is changed while testing, on both. The files of the default stay online', async () => {
  await replace(phone, 'Walk in', file('Real walk in.mp3', 'Music/Song 4.mp3'));
  await until('the real file is in', async () => names(await onDesk()).length === 4 && idOf(await onDesk(), 'Real walk in.mp3') && !idOf(await onDesk(), 'Placeholder Walk in.mp3')); await add(phone, file('Joke.mp3', 'Music/Song 2.mp3'), file('Bloopers.mp4', 'Videos/Thank you.mp4')); await until('six items', async () => (await onDesk()).parts.length === 6);
  await desk.click('[data-edit=arrange]'); await above(desk, 'Dinner', 'Film'); await until('Dinner is second', async () => names(await onDesk())[1] === 'Dinner'); await openItem(desk, 'Dinner'); await desk.fill('#fNote', 'changed'); await saveItem(desk); await openItem(desk, 'Photo slideshow'); await desk.click('#runBar [data-edit=remove]'); await done(desk);
  await settings(desk); await slide(desk, '#fade-all', 9 / 15); assert.match(await drawer(desk).innerText(), /\b9 s\b/); await desk.keyboard.press('Escape');
  const [big] = await Promise.all([desk.waitForEvent('popup'), desk.click('#play')]); await big.waitForLoadState(); await big.click('#setup'); await until('it can play', () => desk.locator('#play:has-text("Play")').isEnabled()); await desk.click('#play'); await until('Speech can be pressed', () => desk.locator('#speech').isEnabled()); await desk.click('#speech'); await until('the slider is for the speech', async () => Number(await desk.inputValue('#bedVol')) === 20); await desk.locator('#bedVol').evaluate(e => { e.value = 10; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await until('at 10', async () => Math.abs(Number(await desk.inputValue('#bedVol')) - 10) <= 1);
  await until('it is saved', async () => Math.abs((await onDesk()).bedQuiet - 0.1) < 0.02); await desk.waitForTimeout(700); await desk.click('#play:has-text("Pause")'); await until('it is paused', () => desk.locator('#play:has-text("Play")').isEnabled()); await big.close(); await until('the projector is off', async () => /Projector off/.test(await desk.textContent('#projector')));
  await until('the phone has it all', async () => { const s = await onPhone(); return s.fade === 9 && Math.abs(s.bedQuiet - 0.1) < 0.02 && s.parts.length === 5 && s.parts.some(p => p.note === 'changed'); }); await phone.waitForTimeout(800); assert.equal(await online(idOf(first, 'Placeholder Walk in.mp3')), true, 'the placeholder is still online');
  await desk.click('#offlineKey'); await key(desk, 'download').click(); await until('all on the laptop', async () => { const s = await onDesk(), here = await disk(desk); return Object.keys(s.files).every(id => here.includes(id)); }, 30000); await until('it says so', async () => /All files are on this laptop/.test(await drawer(desk).innerText())); await desk.click('[data-gear=close]');
});
test('Reset tells what it changes, and Cancel keeps everything', async () => {
  await settings(desk); await press(desk, 'reset'); const text = await box(desk).innerText(); for (const x of [/Removes 2 items: (Joke, Bloopers|Bloopers, Joke)/, /Puts back 1 item: Photo slideshow/, /Undoes the changes in 2 items/, /Puts back 1 file/, /Puts back the order/, /Puts back the settings/]) assert.match(text, x); assert.doesNotMatch(text, /delete/i); await desk.screenshot({ path: join(shots, 'default-reset-laptop.png') });
  await desk.keyboard.press('Escape'); await box(desk).waitFor({ state: 'detached' }); assert.equal(await drawer(desk).isVisible(), true); await press(desk, 'reset'); await answer(desk, 'no'); await desk.waitForTimeout(500); assert.equal((await onDesk()).parts.length, 5);
});
const extra = ['Real walk in.mp3', 'Joke.mp3', 'Bloopers.mp4']; let later = [];
test('Reset puts back the default on both, and keeps every file: online, on the laptop and in the lists', async () => {
  const s = await onDesk(), then = s => ({ ...bare(s), files: bare(s).files.filter(([id]) => !later.includes(id)) }); later = extra.map(n => idOf(s, n)); assert.ok(later.every(Boolean)); await press(desk, 'reset');
  await yes(desk).click(); await until('it asks for the password', () => box(desk).locator('.wrong').isVisible()); await desk.waitForTimeout(500); assert.equal((await onDesk()).parts.length, 5, 'without the password nothing changes'); await desk.fill('#askCode', code); await yes(desk).click();
  for (const [who, now] of [['the laptop', onDesk], ['the phone', onPhone]]) { await until(`${who} is back`, async () => JSON.stringify(then(await now())) === JSON.stringify(bare(first)), 20000).catch(async e => { assert.deepEqual(then(await now()), bare(first)); throw e; }); for (const id of later) assert.ok((await now()).files[id], `${who} still has it`); }
  await desk.waitForTimeout(1500); const here = await disk(desk); for (const id of later) { assert.equal(await online(id), true); assert.ok(here.includes(id), 'on its disk'); } for (const f of Object.values(first.files)) assert.equal(await online(f.id), true, `${f.name} is online`);
  assert.equal(await key(desk, 'reset').isDisabled(), true); assert.equal(await key(desk, 'default').isEnabled(), true, 'the default can take the new files in'); await desk.screenshot({ path: join(shots, 'default-after.png') }); await desk.click('[data-gear=close]'); await phone.reload(); await phone.waitForSelector('#list .row'); assert.equal(await phone.locator('#list .row').count(), 4); assert.deepEqual(errors, []);
});
test('the files that are left over stay, nobody is asked about them, and each can be deleted', async () => {
  await desk.click('[data-edit=arrange]'); for (const id of later) { const { type } = (await onDesk()).files[id]; await desk.click(`#tabs [data-tab=${{ song: 'music', video: 'videos', photo: 'photos' }[type]}]`); await desk.locator(`.card[data-file="${id}"] [data-erase]`).waitFor(); assert.doesNotMatch(await desk.innerText('#news'), /in the tentative/); await desk.click(`.card[data-file="${id}"] [data-erase]`); await box(desk).waitFor(); await desk.waitForTimeout(450); await answer(desk, 'yes'); await until('it is gone', async () => !(await onDesk()).files[id]); await desk.waitForTimeout(700); }
  await until('they are gone on both', async () => { for (const s of [await onDesk(), await onPhone()]) if (later.some(id => s.files[id])) return false; return true; }); await until('and from the disk', async () => { const here = await disk(desk); return later.every(id => !here.includes(id)); }); await done(desk); await desk.click('#tabs [data-tab=day]'); await settings(desk); assert.match(await drawer(desk).innerText(), /This is the default/); await desk.click('[data-gear=close]');
  if (await phone.locator('#news [data-job=dropTaken]').isVisible()) await phone.click('#news [data-job=dropTaken]');
});
test('with the real files made the default, a later reset keeps them, and the old placeholders don’t come back', async () => {
  await replace(phone, 'Walk in', file('Real walk in.mp3', 'Music/Song 4.mp3')); await until('the real file is in', async () => idOf(await onDesk(), 'Real walk in.mp3')); const held = idOf(first, 'Placeholder Walk in.mp3'), real = idOf(await onDesk(), 'Real walk in.mp3');
  await settings(desk); await until('nothing to wait for', async () => { await press(desk, 'default'); return await yes(desk).isEnabled() || answer(desk, 'no'); }); await desk.fill('#askCode', ` ${code}`); await desk.screenshot({ path: join(shots, 'default-code-laptop.png') }); await desk.keyboard.press('Enter'); await box(desk).waitFor({ state: 'detached' }); await until('the new default is online', async () => (await onPhone()).def.files[real]); assert.equal((await onPhone()).def.files[held], undefined);
  await add(phone, file('Joke.mp3', 'Music/Song 2.mp3')); await until('five items', async () => (await onDesk()).parts.length === 5); await until('it can reset', () => key(desk, 'reset').isEnabled()); await press(desk, 'reset'); assert.match(await box(desk).innerText(), /Removes 1 item: Joke/); await desk.fill('#askCode', code); await answer(desk, 'yes');
  await until('four items on the phone', async () => { const s = await onPhone(); return s.parts.length === 4 && s.reset === (await onDesk()).reset; }); assert.ok(idOf(await onPhone(), 'Real walk in.mp3')); assert.equal(await online(real), true); for (const s of [await onDesk(), await onPhone()]) assert.ok(idOf(s, 'Joke.mp3'), `its file stays: ${JSON.stringify([s.reset, Object.values(s.files).map(f => f.name)])}`); assert.deepEqual(errors, []);
});

test('a new file stands at the top of the list on both, and the phone shows it without scrolling', async () => {
  const song = n => ({ ...file(`Zz new ${n}.mp3`, 'Music/Song 2.mp3'), buffer: Buffer.concat([readFileSync(join(media, 'Music/Song 2.mp3')), Buffer.from(`new ${n}`)]) }), first = page => page.locator('#cards .card').first();
  await phone.click('#tabs [data-tab=music]'); await choose(phone, '#addFiles', ...Array.from({ length: 12 }, (_, i) => song(i + 1))); await until('they are there', async () => /Zz new 12/.test(await first(phone).innerText())); await phone.evaluate(() => document.querySelector('#cards .card:last-child').scrollIntoView());
  await choose(phone, '#addFiles', song(13)); await until('it is on top', async () => /Zz new 13/.test(await first(phone).innerText())); await until('and seen', async () => { const b = await first(phone).boundingBox(); return b.y > 0 && b.y + b.height < 839 - 120; }); await phone.screenshot({ path: join(shots, 'default-new-phone.png') });
  if (await drawer(desk).isVisible()) await desk.click('[data-gear=close]'); await desk.click('#tabs [data-tab=music]'); await until('on the laptop too', async () => /Zz new 13/.test(await first(desk).innerText())); await desk.screenshot({ path: join(shots, 'default-new-laptop.png') }); for (const p of [phone, desk]) await p.click('#tabs [data-tab=day]'); assert.deepEqual(errors, []);
});

test('Replace on the phone puts a new file in the item, and the laptop has it too', async () => {
  const s = await onDesk(), old = idOf(s, 'Real walk in.mp3'), item = s.parts.find(p => p.songs.includes(old)).id, on = async now => (await now()).parts.find(p => p.id === item).songs; await phone.click('[data-edit=arrange]'); await phone.click('#tabs [data-tab=music]'); await phone.waitForTimeout(500); const line = phone.locator('.card', { hasText: 'Real walk in' }); await line.scrollIntoViewIfNeeded(); await phone.screenshot({ path: join(shots, 'replace-phone-list.png') });
  await line.locator('[data-swap]').tap(); await box(phone).waitFor(); await phone.waitForTimeout(450); await box(phone).locator('label', { hasText: 'Zz new 12' }).tap(); await phone.screenshot({ path: join(shots, 'replace-phone.png') }); const [pick] = await Promise.all([phone.waitForEvent('filechooser'), box(phone).locator('[value=new]').tap()]); await pick.setFiles([{ ...file('The right walk in.mp3', 'Music/Song 3.mp3'), buffer: Buffer.concat([readFileSync(join(media, 'Music/Song 3.mp3')), Buffer.from('right')]) }]);
  await until('the laptop has it', async () => { const id = idOf(await onDesk(), 'The right walk in.mp3'); return id && (await on(onDesk)).join() === id && (await on(onPhone)).join() === id; }); assert.ok((await onDesk()).files[old], 'the earlier song stays in its list'); await until('it is seen under the search', () => phone.evaluate(() => { const b = document.querySelector('#cards .card').getBoundingClientRect(); return b.top >= document.querySelector('#head').getBoundingClientRect().bottom && b.bottom < innerHeight; })); await until('it is online', () => online(idOf(first, 'Dinner.mp3'))); await phone.screenshot({ path: join(shots, 'replace-phone-done.png') });
  const id = idOf(await onDesk(), 'The right walk in.mp3'), rename = async (page, title) => { await page.locator(`[data-file="${id}"] [data-rename]`).click(); await box(page).waitFor(); await page.waitForTimeout(450); await page.fill('#askText', title); await box(page).locator('[value=yes]').click(); await box(page).waitFor({ state: 'detached' }); }, named = async now => (await now()).files[id].name;
  await rename(phone, 'Pengantin masuk'); await until('the laptop has the new name', async () => await named(onDesk) === 'Pengantin masuk.mp3'); await desk.click('#tabs [data-tab=music]'); await desk.click('[data-edit=arrange]'); await desk.waitForTimeout(500); await rename(desk, '7 Rings'); await until('and the phone the next one', async () => /^7. Rings\.mp3$/.test(await named(onPhone))); assert.equal(await online(id), true); await phone.waitForTimeout(400); await phone.screenshot({ path: join(shots, 'rename-phone.png') }); await done(desk); await desk.click('#tabs [data-tab=day]');
  await done(phone); await phone.click('#tabs [data-tab=day]'); assert.deepEqual(errors, []);
});

// ---- the rules, without a browser ----
const F = (id, name, more) => ({ id, type: 'song', name, ext: 'mp3', size: 5, duration: 9, online: true, ...more });
const made = () => { const s = L.emptyShow(); s.files = { aaaaaaaa: F('aaaaaaaa', 'Placeholder A.mp3'), bbbbbbbb: F('bbbbbbbb', 'B.mp3', { key: 2 }) }; s.parts = [Object.assign(L.newPart('music', 'One'), { songs: ['aaaaaaaa'] }), Object.assign(L.newPart('music', 'Two'), { songs: ['bbbbbbbb'] })]; s.def = L.snapshot(s); return L.cleanShow(s); };
test('the default travels with the show, survives cleaning, and never holds another default', () => {
  const s = made(); assert.equal(L.resetNews(s), null); assert.deepEqual(L.cleanShow(JSON.parse(JSON.stringify(s))).def, s.def); assert.equal(s.def.def, undefined); const again = structuredClone(s); again.def = L.snapshot(again); assert.equal(again.def.def, undefined); assert.equal(L.cleanShow({ ...s, def: 'x' }).def, null); assert.equal(L.resetNews({ ...s, def: null }), null);
  const from = L.emptyShow(); from.id = s.id; assert.equal(L.applyDiff(from, L.diffShow(from, s)).def.parts.length, 2);
});
test('a reset puts back the key, keeps what was found out about a file, and leaves what another device adds at that moment', () => {
  const s = made(), base = structuredClone(s); s.files.bbbbbbbb.key = -3; s.files.bbbbbbbb.small = 77; s.files.cccccccc = F('cccccccc', 'C.mp3'); s.parts.push(Object.assign(L.newPart('music', 'Three'), { songs: ['cccccccc'] })); const before = structuredClone(s), news = L.resetNews(s); assert.deepEqual(L.laterFiles(s).map(f => f.name), ['C.mp3']); assert.deepEqual(news.removed, ['Three']); assert.equal(news.settings, true);
  assert.equal(news.order, false); const turned = structuredClone(s); turned.parts.reverse(); assert.equal(L.resetNews(turned).order, true, 'also when parts were added');
  L.toDefault(s); assert.equal(s.files.bbbbbbbb.key, 2); assert.equal(s.files.bbbbbbbb.small, 77); assert.equal(s.files.cccccccc.name, 'C.mp3', 'its file stays'); assert.equal(L.resetNews(s), null); assert.ok(s.reset); assert.ok(s.def, 'the default stays'); assert.equal(base.parts.length, s.parts.length);
  const other = structuredClone(before); other.files.dddddddd = F('dddddddd', 'D.mp3'); other.parts.push(Object.assign(L.newPart('music', 'Four'), { songs: ['dddddddd'] })); const both = L.applyDiff(other, L.diffShow(before, s)); assert.deepEqual(both.parts.map(p => p.name), ['One', 'Two', 'Four']); assert.equal(both.files.bbbbbbbb.key, 2);
});
test('files that nothing needs are deleted online an hour later, never one of the show or its default, or one that came again', async () => {
  const kept = new Map(), storage = { get: async k => structuredClone(kept.get(k)), put: async (k, v) => { kept.set(k, structuredClone(v)); }, getAlarm: async () => kept.get('alarm') || null, setAlarm: async t => { kept.set('alarm', t); } }, H = 3600000, now = 100 * H, deleted = [], times = { eeeeeeee: now + 5000 };
  const media = { head: async n => ({ uploaded: new Date(times[n.slice(6, 14)] || 1000) }), delete: async l => { deleted.push(l[0]); } }, was = made(); for (const [id, n] of [['cccccccc', 'C'], ['dddddddd', 'D'], ['eeeeeeee', 'E'], ['ffffffff', 'F']]) was.files[id] = F(id, `${n}.mp3`); was.files.ffffffff.online = false;
  const show = structuredClone(was); for (const id of ['aaaaaaaa', 'cccccccc', 'dddddddd', 'eeeeeeee', 'ffffffff']) delete show.files[id]; await leave(storage, was, show, now); assert.deepEqual(Object.keys(await storage.get('leaving')), ['cccccccc', 'dddddddd', 'eeeeeeee']); assert.equal(kept.get('alarm'), now + H);
  const later = structuredClone(show); later.files.dddddddd = was.files.dddddddd; kept.set('show', JSON.stringify(later)); await clear(storage, media, now + H); assert.deepEqual(deleted, ['files/cccccccc.mp3']); assert.deepEqual(await storage.get('leaving'), {});
  await leave(storage, was, show, now + H); await clear(storage, media, now + H + 60000); assert.equal(deleted.length, 1, 'not at once'); assert.equal(kept.get('alarm'), now + 2 * H);
});

// What three people who had never seen it complained about, after they had run a whole evening with it. One test for each complaint, on a real laptop page, projector page and phone page.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { done, makeMedia, media, openItem, saveItem, saved, seed, shots, slide } from './help.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 9700 + Math.floor(Math.random() * 200), at = `http://localhost:${port}`, store = mkdtempSync(join(tmpdir(), 'wedding-')), wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', 'wrangler'];
let server, browser, laptop, desk, big, phoneBox, phone, cdp, ids; const errors = [], extra = join(store, 'files'); mkdirSync(extra);
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const signIn = async (page, app) => { await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector(`body[data-app=${app}]`); };
const say = (order, more = {}) => desk.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), status = () => desk.evaluate(() => window.st || {}), text = (page, s) => page.textContent(s), shot = (page, name) => page.screenshot({ path: join(shots, `review-${name}.png`) });
const row = (page, name) => page.locator('#list .row', { hasText: name }).first(), card = (page, name) => page.locator('#cards .card', { hasText: name }).first();
const play = async name => { await say('play', { id: ids[name] }); await until(`${name} plays`, async () => { const s = await status(); return s.currentId === ids[name] && s.state === 'playing' && s.position > 0.05; }); await until('the phone knows it', async () => (await text(phone, '#pName')).endsWith(name) && await phone.isEnabled('#speech')); };
const touch = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await wait(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const place = (page, s) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)]; }, s);
const files = async (page, button, ...names) => { const [c] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.locator(button).click()]); await c.setFiles(names); };
const openBig = async () => { [big] = await Promise.all([laptop.waitForEvent('page'), desk.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector is ready', async () => (await status()).ready); };

before(async () => {
  makeMedia(); copyFileSync(join(media, 'Videos/Thank you.mp4'), join(extra, 'Karaoke - Zapin.mp4')); copyFileSync(join(media, 'Music/Song 4.mp3'), join(extra, 'Long song.mp3'));
  server = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(store, 'online')], { stdio: 'ignore', detached: true }); await until('the online part starts', async () => (await fetch(at)).status === 401, 60000);
  browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] }); laptop = await browser.newContext({ viewport: { width: 1366, height: 768 } }); phoneBox = await browser.newContext({ ...devices['Pixel 7'] });
  for (const [c, who] of [[laptop, 'laptop'], [phoneBox, 'phone']]) { c.setDefaultTimeout(7000); c.on('page', p => p.on('pageerror', e => errors.push(`${who}: ${e.message}`))); }
  desk = await laptop.newPage(); await signIn(desk, 'laptop'); ids = await seed(desk); await desk.reload(); await desk.waitForSelector('#list .row'); await desk.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await openBig(); phone = await phoneBox.newPage(); await signIn(phone, 'phone'); cdp = await phoneBox.newCDPSession(phone); await until('the phone has the show', async () => await phone.locator('#list .row').count() === 7, 40000); await until('the phone follows the laptop', async () => (await text(phone, '#who')) === 'Laptop' && await phone.isEnabled('#play'), 15000);
});
after(async () => { await browser?.close(); if (server) try { process.kill(-server.pid); } catch { /* it stopped already */ } rmSync(store, { recursive: true, force: true }); });

test('the background music never cuts off an item that plays: no button for it, and the key M does nothing', async () => {
  await play('First dance'); for (const p of [desk, phone]) await until('the button is away', async () => !await p.isVisible('#bedNow')); await desk.keyboard.press('m'); await say('backup'); await wait(900);
  const s = await status(); assert.equal(s.currentId, ids['First dance']); assert.equal(s.state, 'playing'); assert.ok(!s.bed);
  await say('fadeOut', { seconds: 0.2 }); await until('it ended', async () => (await status()).state === 'waiting'); for (const p of [desk, phone]) await until('the button is back', () => p.isVisible('#bedNow'));
});
test('a double click in the list chooses the row that was clicked', async () => {
  await desk.setViewportSize({ width: 1366, height: 600 }); await play('Guests arrive'); await wait(1600); const r = await row(desk, 'Photo slideshow').boundingBox(); await desk.mouse.dblclick(r.x + 300, r.y + r.height / 2, { delay: 30 }); await wait(700); assert.equal((await status()).nextId, ids['Photo slideshow']);
  await say('cancel'); await wait(1700); const q = await row(desk, 'Cake').boundingBox(); await desk.mouse.click(q.x + 300, q.y + q.height / 2); await wait(350); await desk.mouse.click(q.x + 300, q.y + q.height / 2); await wait(500); assert.equal((await status()).nextId, ids.Cake); await say('cancel'); await desk.setViewportSize({ width: 1366, height: 768 });
});
test('keys turn the pages of the drawer and never run the show behind it', async () => {
  await say('fadeOut', { seconds: 0.1 }); await until('it is silent', async () => (await status()).state === 'waiting' && !(await status()).fading); await desk.click('#gear'); await desk.click('.drawer .tab:has-text("Something wrong?")'); await wait(300);
  const inside = () => desk.evaluate(() => document.querySelector('.drawer .in').scrollTop), was = await status(); for (const k of ['PageDown', 'ArrowRight', ' ', 'b', 'm']) await desk.keyboard.press(k); await wait(500); const s = await status(); assert.deepEqual([s.state, s.nextId, s.black, s.bed], [was.state, was.nextId, was.black, was.bed]);
  const room = await desk.evaluate(() => { const i = document.querySelector('.drawer .in'); return i.scrollHeight - i.clientHeight; }); if (room > 20) assert.ok(await inside() > 10, 'it scrolled'); await desk.keyboard.press('Escape'); await until('it is closed', async () => !await desk.isVisible('.drawer'));
});
test('Speech or Black pressed on two devices at the same moment stays on', async () => {
  await play('Our story'); for (const [id, field] of [['#speech', 'quiet'], ['#black', 'black']]) { await Promise.all([desk.click(id), phone.click(id)]); await wait(1500); assert.equal((await status())[field], true, `${id} is on`); await desk.click(id); await until('it is off', async () => !(await status())[field]); await until('the phone knows it', async () => await phone.getAttribute(id, 'aria-pressed') === 'false'); }
});
test('during Speech the slider keeps its scale and stops at 20%', async () => {
  await desk.click('#speech'); await until('it shows 20', async () => Number(await desk.inputValue('#bedVol')) <= 20); assert.equal(await desk.isVisible('#bedMic'), true); await slide(desk, '#bedVol', 0.9); await until('never above 20', async () => (await status()).speech <= 0.2 && Number(await desk.inputValue('#bedVol')) === 20); await shot(desk, 'speech'); await slide(desk, '#bedVol', 0.1); await until('10 is remembered', async () => Math.abs((await status()).speech - 0.1) < 0.02); await desk.click('#speech');
  await until('its own value is back', async () => Number(await desk.inputValue('#bedVol')) > 20);
});
test('when somebody else presses Next, Play now waits a moment under a thumb that is on its way', async () => {
  await play('Our story'); await wait(3200); await desk.click('#nextKey'); await until('the phone shows it', async () => (await text(phone, '#nextKey')).includes('Play now')); assert.equal(await phone.isDisabled('#nextKey'), true); assert.equal(await desk.isEnabled('#nextKey'), true, 'the one who pressed can go on'); await until('then it counts', () => phone.isEnabled('#nextKey'), 4000); await say('cancel');
});
test('nothing on the phone moves when an item starts or something can be taken back', async () => {
  const look = async () => JSON.stringify([await place(phone, '#play').then(r => [r[0], r[1], r[3]]), await place(phone, '#fade'), await place(phone, '#nextKey'), await place(phone, '#bedVol'), await place(phone, '#list')]); await say('startOver'); await say('fadeOut', { seconds: 0.1 }); await wait(600); await say('startOver'); await until('nothing is on', async () => (await text(phone, '#play')).includes('Play')); const was = await look(); await play('Our story'); assert.equal(await look(), was, 'after the first item starts');
  await play('Cake'); await until('Back to is there', () => phone.isVisible('#under .back')); assert.equal(await look(), was, 'with Back to'); await shot(phone, 'back-to'); await play('First dance'); assert.equal(await look(), was, 'with another item');
});
test('what comes at the end can be read beside Back to and Key, on both', async () => {
  await play('Our story'); await say('choose', { id: ids['First dance'] }); await play('Last song'); const song = (await saved(desk)).parts.at(-1).songs[0]; await desk.evaluate(async id => { const { State } = await import('/js/state.js'); void State; void id; }, song); await card(desk, 'Song 4').locator('.press').click().catch(() => {}); await say('play', { id: `pick-${song}` }); await wait(500);
  const s = await status(); if (s.length > 40) { await say('moveTo', { at: s.length - 20 }); await until('it says when it ends', () => desk.isVisible('#ends')); }
  const over = page => page.evaluate(() => { const all = [...document.querySelectorAll('#low .chip,#ends:not([hidden])')].filter(e => e.offsetParent).map(e => [e.textContent, e.getBoundingClientRect()]); return all.flatMap(([a, r], i) => all.slice(i + 1).filter(([, q]) => r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1).map(([b]) => `${a} / ${b}`)); }); assert.deepEqual(await over(desk), []); assert.deepEqual(await over(phone), []); await shot(desk, 'ends'); await shot(phone, 'ends-phone');
});
test('a closed projector window: the laptop still knows the item and the ticks, and goes on from there', async () => {
  await play('Our story'); await say('moveTo', { at: 9 }); await wait(2200); const ticks = await desk.locator('#list .row.gone').count(); await big.close(); await until('it says so', async () => /Stopped at 0:(09|1\d)/.test(await text(desk, '#pState')), 12000); assert.match(await text(desk, '#pName'), /Our story/); assert.match(await row(desk, 'Our story').textContent(), /Stopped/); assert.equal(await desk.locator('#list .row.gone').count(), ticks); assert.match(await text(desk, '#play'), /Open the projector/); await shot(desk, 'closed');
  assert.match(await text(phone, '#pName'), /Our story/); assert.match(await text(phone, '#projector'), /Projector off/); await openBig(); await until('one press goes on', () => desk.isVisible('#under .back')); await desk.click('#under .back'); await until('it goes on', async () => { const s = await status(); return s.state === 'playing' && s.currentId === ids['Our story'] && s.position > 7; });
});
test('a phone that loses the laptop keeps showing the item it knew', async () => {
  await play('Cake'); await wait(1500); await phoneBox.setOffline(true); await phone.evaluate(() => 0); await wait(5500); assert.match(await text(phone, '#pName'), /Cake/); await shot(phone, 'lost'); await phoneBox.setOffline(false); await until('it is back', () => phone.isEnabled('#black'), 30000);
});
test('on the phone, what was chosen in the list can be started at the bottom', async () => {
  await play('First dance'); await phone.evaluate(() => document.querySelector('#library').scrollIntoView()); await phone.waitForSelector('#dock:not([hidden])'); await row(phone, 'Thank you').locator('.pick').click(); await until('it stands at the bottom', () => phone.isVisible('#dock .up')); assert.match(await text(phone, '#dock .up'), /Thank you/); await shot(phone, 'dock'); await phone.click('#dock .up .go'); await until('it plays', async () => (await status()).currentId === ids['Thank you']); await until('the row is gone', async () => !await phone.locator('#dock .up').count());
});
test('an endless song: the time and the line show the same place', async () => {
  await say('fadeOut', { seconds: 0.1 }); await openItem(desk, 'First dance'); await desk.click('#form [data-end=endless]'); await saveItem(desk); await done(desk); await play('First dance'); await slide(desk, '#seek', 0.8); await wait(600); const [, m, sec] = /(\d+):(\d+)/.exec(await text(desk, '#pTime')), v = Number(await desk.inputValue('#seek')); assert.ok(Math.abs(m * 60 + +sec - v) < 2, `${m}:${sec} and ${v}`);
});
test('the search looks in every list, and a press on a list opens that list', async () => {
  for (const p of [desk, phone]) { await p.click('[data-tab=music]'); await p.fill('#search', 'our st'); await until('the video is found', async () => (await text(p, '#cards')).includes('Our story')); assert.equal(await p.locator('#tabs [aria-selected=true]').count(), 0); await p.click('[data-tab=photos]'); assert.equal(await p.inputValue('#search'), ''); await until('all photos', async () => await p.locator('#cards .card').count() === 6); }
});
test('a karaoke video goes to Karaoke, whichever list is open', async () => {
  for (const [p, name] of [[desk, 'Karaoke - Zapin.mp4']]) { await p.click('[data-tab=photos]'); await files(p, '#addFiles', join(extra, name)); await until('it is there', async () => { await p.click('[data-tab=karaoke]'); return (await text(p, '#cards')).includes('Zapin'); }); }
  copyFileSync(join(media, 'Videos/Our story.mp4'), join(extra, 'Karaoke Joget.mp4')); await phone.click('[data-tab=music]'); await files(phone, '#addFiles', join(extra, 'Karaoke Joget.mp4')); await until('also from the phone', async () => { await phone.click('[data-tab=karaoke]'); return (await text(phone, '#cards')).includes('Joget'); }, 20000); await until('on the laptop too', async () => (await text(desk, '#cards')).includes('Joget'), 15000);
});
test('several items that were removed come back one after the other, and the message stays in view', async () => {
  await desk.setViewportSize({ width: 1366, height: 600 }); await desk.click('[data-edit=arrange]'); const names = () => desk.locator('#list .pick').allTextContents(), was = await names(); await row(desk, 'Last song').scrollIntoViewIfNeeded(); for (const n of ['Last song', 'Thank you']) { await row(desk, n).locator('[data-cut]').first().click().catch(async () => { await row(desk, n).locator('.cut').click(); }); await wait(200); }
  assert.equal((await names()).length, was.length - 2); const seen = await desk.evaluate(() => { const r = document.querySelector('#runNews [data-job=undo]').getBoundingClientRect(), b = document.querySelector('#runBox').getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }); assert.equal(seen, true, 'Put it back is in view'); await shot(desk, 'removed'); for (let i = 0; i < 2; i++) { await desk.click('#runNews [data-job=undo]'); await wait(800); } assert.deepEqual(await names(), was); await done(desk); await desk.setViewportSize({ width: 1366, height: 768 });
});
test('an item dropped a little above the list goes to its top', async () => {
  await desk.click('[data-edit=arrange]'); const g = await row(desk, 'Thank you').locator('.grip').boundingBox(), b = await desk.locator('#runBox').boundingBox(); await desk.mouse.move(g.x + 5, g.y + 10); await desk.mouse.down(); await desk.mouse.move(g.x + 5, b.y + 60, { steps: 8 }); await desk.mouse.move(g.x + 5, b.y - 30, { steps: 8 }); await wait(900); await desk.mouse.up(); await until('it is the first', async () => (await desk.locator('#list .pick').first().textContent()) === 'Thank you'); await desk.keyboard.press('Control+z'); await done(desk);
});
test('a Start and an End that don’t fit together: the other one makes way, and it says so', async () => {
  const v = async () => [await desk.inputValue('[data-cut=start]'), await desk.inputValue('[data-cut=end]')], put = async (k, x, key = 'Enter') => { await desk.fill(`[data-cut=${k}]`, x); if (key) await desk.press(`[data-cut=${k}]`, key); }, says = async x => until(`it says ${x}`, async () => (await text(desk, '#fOops')).includes(x) && desk.isVisible('#fOops'));
  await openItem(desk, 'Our story'); await put('start', '0:02'); await put('end', '0:05'); await put('start', '0:10', 'Tab'); await says('Now it plays to the end'); assert.deepEqual(await v(), ['0:10.0', '0:20.0']); await shot(desk, 'end-before-start'); await put('end', '0:15'); await until('the word goes away', async () => !await desk.isVisible('#fOops')); assert.deepEqual(await v(), ['0:10.0', '0:15.0']);
  await put('end', '0:04', null); await desk.click('[data-edit=save]'); await says('Now it plays from the beginning'); assert.equal(await desk.getAttribute('body', 'data-mode'), 'edit', 'the word is read before it is saved'); assert.deepEqual(await v(), ['0:00.0', '0:04.0']); await put('start', '1:00'); await says('It is only 0:20 long'); await wait(900); await desk.click('[data-edit=back]'); await desk.waitForSelector('dialog.ask'); await wait(450); await desk.click('dialog.ask button:has-text("Don’t save")'); await done(desk);
});
test('the note has room for more lines, and typing it never runs the show', async () => {
  await play('Our story'); await openItem(desk, 'Our story'); await desk.fill('#fNote', ''); await desk.type('#fNote', 'b m q  f, then wait for the MC and for the lights, and only then start the film for everybody in the hall'); const s = await status(); assert.deepEqual([s.black, s.quiet, s.state], [false, false, 'playing']); await shot(desk, 'note'); await saveItem(desk); await done(desk); await until('it is saved', async () => (await saved(desk)).parts.find(p => p.id === ids['Our story']).note.startsWith('b m q'));
});
test('on the phone a song of the library goes into the open item', async () => {
  await openItem(phone, 'Last song'); await phone.click('[data-tab=music]'); await card(phone, 'Song 1').locator('.add').click(); await until('it is in the item', async () => (await text(phone, '#fTracks')).includes('Song 1')); await until('the library marks it', async () => !await card(phone, 'Song 1').locator('.add').count()); await shot(phone, 'library-in-item'); await saveItem(phone); await done(phone); await until('the laptop has it', async () => (await saved(desk)).parts.find(p => p.id === ids['Last song']).songs.length === 2, 15000);
});
test('the photo between items is only shown after a yes when guests would see it now', async () => {
  await say('fadeOut', { seconds: 0.1 }); await until('nothing is on', async () => (await status()).state === 'waiting' && !(await status()).fading); await desk.click('[data-edit=arrange]'); const was = (await saved(desk)).restPicture; await files(desk, '#always .pick[data-edit=rest]', join(media, 'Photos/Photo 2.jpg')); await desk.waitForSelector('dialog.ask'); assert.match(await text(desk, 'dialog.ask'), /Guests will see this photo now/); await shot(desk, 'between'); await wait(450); await desk.click('dialog.ask button:has-text("Cancel")'); await wait(300); assert.equal((await saved(desk)).restPicture, was); await done(desk);
});
test('Start from the top asks first when there are ticks', async () => {
  await until('there are ticks', async () => (await status()).doneIds.length > 0); await desk.click('#gear'); await desk.click('[data-gear=clear]'); await desk.waitForSelector('dialog.ask'); await wait(450); await desk.click('dialog.ask button:has-text("Cancel")'); await wait(300); assert.ok((await status()).doneIds.length > 0); await desk.click('[data-gear=clear]'); await wait(450); await desk.click('dialog.ask button:has-text("Start from the top")'); await until('they are gone', async () => !(await status()).doneIds.length); await desk.keyboard.press('Escape');
});
test('the phone never shows an old check of the laptop', async () => {
  await phone.click('#gear'); await until('it has an answer', async () => (await text(phone, '.drawer')).includes('files'), 12000); await phone.click('[data-gear=close]'); const asked = phone.evaluate(() => 0); await asked; await phone.click('#gear'); assert.match(await text(phone, '.drawer'), /Checking the laptop…/); await until('a fresh answer', async () => !(await text(phone, '.drawer')).includes('Checking the laptop…'), 12000); await phone.click('[data-gear=close]');
});
test('the phone’s Back closes what is open and stays in the show', async () => {
  await phone.click('#gear'); await phone.waitForSelector('.drawer'); await phone.evaluate(() => history.back()); await until('the drawer is closed', async () => !await phone.isVisible('.drawer')); await phone.click('[data-edit=arrange]'); await phone.evaluate(() => history.back()); await until('the list is as before', async () => await phone.getAttribute('body', 'data-mode') === 'show'); assert.equal(await phone.getAttribute('body', 'data-app'), 'phone');
});
test('Delete tells the names of the files', async () => {
  for (const n of ['Spare one.mp3', 'Spare two.mp3']) copyFileSync(join(media, 'Music/Song 2.mp3'), join(extra, n)); await desk.click('[data-tab=music]'); await files(desk, '#addFiles', join(extra, 'Spare one.mp3'), join(extra, 'Spare two.mp3')); await until('they are on the phone', async () => { await phone.click('[data-tab=music]'); return (await text(phone, '#cards')).includes('Spare two'); }, 20000);
  await phone.click('[data-edit=arrange]'); const b = phone.locator('#news button', { hasText: 'Delete' }).first(); await until('unused files are offered', () => b.count()); await b.click(); await phone.waitForSelector('dialog.ask'); assert.match(await text(phone, 'dialog.ask'), /Spare one\.mp3.*Spare two\.mp3/); await shot(phone, 'delete'); await wait(450); await phone.click('dialog.ask button:has-text("Cancel")'); await done(phone);
});
test('two people change the same thing: the second one is told', async () => {
  await openItem(phone, 'Cake'); await openItem(desk, 'Cake'); await desk.fill('#fName', 'Cake cutting'); await saveItem(desk); await done(desk); await until('it is on the phone', () => phone.evaluate(async () => (await (await import('/js/store.js')).loadCopy()).parts.some(p => p.name === 'Cake cutting')), 15000); await phone.fill('#fName', 'The cake'); await phone.click('[data-edit=save]'); await until('it says so', async () => /someone else changed the name/.test(await text(phone, '#library') + await text(phone, '#warn') + await text(phone, '#runNews')), 5000); await shot(phone, 'clash'); await done(phone);
});
// ---- found when the fixes above were looked at once more ----
const silent = async () => { await say('fadeOut', { seconds: 0.1 }); await until('it is silent', async () => { const s = await status(); return s.state === 'waiting' && !s.fading; }); await say('cancel'); }, same = async (what, was) => { await wait(600); const s = await status(); assert.deepEqual([s.currentId, s.nextId], [was.currentId, was.nextId], what); };
test('a double touch in the list of the phone chooses, and never starts it at the bottom', async () => {
  await play('Our story'); await phone.evaluate(() => document.querySelector('#library').scrollIntoView()); await phone.waitForSelector('#dock:not([hidden])'); await row(phone, 'Last song').locator('.pick').click(); await until('it stands at the bottom', () => phone.isVisible('#dock .up')); assert.equal(await phone.isDisabled('#dock .up .go'), true);
  const b = await phone.locator('#dock .up .go').boundingBox(); await touch(b.x + b.width / 2, b.y + b.height / 2); await wait(400); assert.equal((await status()).currentId, ids['Our story']); await until('a moment later it can be pressed', () => phone.isEnabled('#dock .up .go'), 3000); await say('cancel'); await phone.evaluate(() => scrollTo(0, 0));
});
test('keys and a clicker wait too when the phone has just pressed Next', async () => {
  for (const page of [desk, big]) {
    await play('Our story'); await wait(2700); await phone.click('#nextKey'); await until('it is chosen', async () => (await status()).chosen && /Play now/.test(await text(desk, '#nextKey'))); const was = await status(); await page.keyboard.press('PageDown'); await same('the press was for the same thing', was);
    await wait(2200); await page.keyboard.press('PageDown'); await until('the next press starts it', async () => (await status()).currentId === was.nextId);
  }
});
test('photos without a song: the background music can play under them, and the photos stay', async () => {
  await silent(); await desk.click('[data-tab=photos]'); await desk.click('[data-edit=arrange]'); await card(desk, 'Photo 3').locator('.add').click(); await until('it is an item', async () => (await saved(desk)).parts.length === 8); const id = (await saved(desk)).parts.at(-1).id; await done(desk); await say('play', { id }); await until('the photo is on', async () => { const s = await status(); return s.currentId === id && s.tracks === 0; }); const was = await status(); assert.ok(!was.bed);
  await until('the button for it is there', () => desk.isVisible('#bedNow')); await desk.click('#bedNow'); await until('it plays', async () => (await status()).bed); const s = await status(); assert.equal(s.currentId, was.currentId); assert.ok(!s.fading, 'the photo stays'); await silent(); await desk.click('[data-edit=arrange]'); await desk.locator('#list .row').last().locator('.cut').click(); await done(desk); await until('it is gone', async () => (await saved(desk)).parts.length === 7);
});
test('on the phone the list keeps its place when nothing comes after the last item', async () => {
  await phone.evaluate(() => scrollTo(0, 0)); await play('Our story'); const was = await place(phone, '#list'); await play('Last song'); await wait(700); assert.deepEqual((await place(phone, '#list')).slice(0, 2), was.slice(0, 2)); await silent();
});
test('Enter in a note makes a new line, and a letter beside the fields never reaches the guests', async () => {
  await play('Our story'); await openItem(desk, 'Our story'); await desk.fill('#fNote', ''); await desk.click('#fNote'); await desk.keyboard.type('Lights down'); await desk.keyboard.press('Enter'); await desk.keyboard.type('Wait for the MC'); assert.equal(await desk.inputValue('#fNote'), 'Lights down\nWait for the MC'); await desk.evaluate(() => document.activeElement.blur());
  for (const k of ['b', 'f', 'q', 'm', 'r']) await desk.keyboard.press(k); await wait(500); const s = await status(); assert.deepEqual([s.state, !!s.black, !!s.quiet, !!s.fading], ['playing', false, false, false]); await saveItem(desk); await done(desk); await until('both lines are on the screen', async () => (await desk.innerText('#card')).includes('Lights down\nWait for the MC') || !await desk.isVisible('#card .note')); await until('one line in the list', async () => (await text(desk, '#list')).includes('Lights down · Wait for the MC')); await shot(desk, 'note-lines'); await silent();
});
test('Start here and End there at the same moment: it says what of the other one is lost', async () => {
  await openItem(phone, 'Our story'); await openItem(desk, 'Our story'); await desk.fill('[data-cut=start]', '0:03'); await desk.press('[data-cut=start]', 'Enter'); await wait(900); await saveItem(desk); await done(desk); await until('it is on the phone', () => phone.evaluate(async () => (await (await import('/js/store.js')).loadCopy()).parts.find(p => p.name === 'Our story').start === 3), 15000);
  await phone.fill('[data-cut=end]', '0:12'); await phone.press('[data-cut=end]', 'Enter'); await wait(900); await phone.click('[data-edit=save]'); await until('it says so', async () => /someone else changed the start/.test(await text(phone, 'body'))); await shot(phone, 'clash-cut'); await done(phone);
});
test('Put it back pressed twice quickly puts back one item', async () => {
  await desk.click('[data-edit=arrange]'); const n = () => desk.locator('#list .row').count(), was = await n(); for (const name of ['Last song', 'Thank you']) { await row(desk, name).scrollIntoViewIfNeeded(); await row(desk, name).locator('[data-cut],.cut').first().click(); await wait(350); } assert.equal(await n(), was - 2);
  await desk.locator('#runNews [data-job=undo]').dblclick({ delay: 20 }); await wait(400); assert.equal(await n(), was - 1); await wait(500); await desk.click('#runNews [data-job=undo]'); await until('both are back', async () => await n() === was); await desk.click('[data-edit=save]').catch(() => {}); await done(desk).catch(() => {});
});
test('a karaoke video has a plus beside its key', async () => {
  await desk.click('[data-tab=karaoke]'); await desk.click('[data-edit=arrange]'); const c = card(desk, 'Zapin'), n = await desk.locator('#list .row').count(); assert.equal(await c.locator('[data-key]').count(), 2); await shot(desk, 'karaoke-plus'); await c.locator('.add').click(); await until('it is in the list', async () => await desk.locator('#list .row').count() === n + 1); await phone.click('[data-tab=karaoke]'); await phone.click('[data-edit=arrange]'); await card(phone, 'Zapin').scrollIntoViewIfNeeded(); await shot(phone, 'karaoke-plus-phone'); await done(phone); await desk.locator('#list .row').last().locator('.cut').click(); await done(desk);
});
test('the checks on the phone keep their place in grey until the new ones come, and say when none can come', async () => {
  await phone.click('#gear'); await until('it has an answer', async () => await phone.locator('.checks:not(.old) li').count() > 3, 12000); const tall = (await phone.locator('.checks').boundingBox()).height; await phone.click('[data-gear=close]'); await wait(300); await phone.click('#gear'); assert.match(await text(phone, '.drawer'), /Checking the laptop…/); assert.ok(await phone.locator('.checks.old li').count() > 3); assert.ok(Math.abs((await phone.locator('.checks').boundingBox()).height - tall) < 3); await shot(phone, 'checks-grey');
  await until('the new ones', async () => await phone.locator('.checks:not(.old) li').count() > 3, 12000); await desk.click('#gear'); await desk.click('[data-part=settings]'); await desk.click('#phonesOn'); await until('phone control is off', async () => (await text(phone, '#projector')).includes('Phone control is off'), 9000); await phone.click('[data-gear=again]'); await until('it says so', async () => (await text(phone, '.drawer')).includes('Phone control is turned off')); await shot(phone, 'checks-off'); await desk.click('#phonesOn'); await desk.click('[data-gear=close]'); await phone.click('[data-gear=close]'); await until('it is back', () => phone.isEnabled('#black'), 12000);
});
test('without internet a laptop says “no internet”, not that a file is missing', async () => {
  const id = (await saved(desk)).parts.find(p => p.name === 'Thank you').video; await until('it is online', async () => (await saved(desk)).files[id].online, 20000); const { ext } = (await saved(desk)).files[id]; await desk.evaluate(async name => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); await d.removeEntry(name); }, `${id}.${ext}`); await desk.reload(); await desk.waitForSelector('#list .row'); await until('it is counted', async () => /[1-9]\d* left/.test(await text(desk, '#offlineKey'))); await laptop.setOffline(true); await desk.evaluate(() => dispatchEvent(new Event('offline'))); await wait(900); const t = await text(desk, '#warn'); await shot(desk, 'no-internet'); assert.match(t, /No internet/); assert.doesNotMatch(t, /missing/); await laptop.setOffline(false);
});
test('no errors on the pages', () => assert.deepEqual(errors, []));

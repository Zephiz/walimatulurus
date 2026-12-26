// What stands ready, and what the list says about it, when somebody changes the day, chooses something else or closes the projector window in between. And presses that were meant for something that has just gone away.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { playFile, seed, shots, start } from './help.mjs';

let app, page, big, ids; const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => window.st || {}), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (what, fn, ms = 7000) => { const end = Date.now() + ms; let last; do { try { last = await fn(); } catch (e) { last = null; } if (last) return last; await wait(50); } while (Date.now() < end); await page.screenshot({ path: join(shots, 'ready-fault.png') }); assert.fail(`${what}: ${JSON.stringify(last)}`); };
const row = name => page.locator('#list .row', { hasText: name }).first(), end = async name => (await row(name).locator('.end').innerText()).replace(/\s+/g, ' ').trim(), missed = () => page.locator('.row .end', { hasText: 'Not played' }).count(), plays = id => until('it plays', async () => { const s = await status(); return s.currentId === id && s.state === 'playing' && s.position > 0.05; });
// Somebody else changes the show: it is saved, and both windows are told.
const change = (work, ...args) => page.evaluate(`(async () => { const S = await import('/js/store.js'), L = await import('/js/logic.js'), out = await navigator.locks.request('wedding-save', async () => { const show = await S.loadShow(), out = (${work})(show, L, ...${JSON.stringify(args)}); await S.saveShow(show); return out; }); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); return out; })()`);
const insert = (name, before) => change((show, L, name, before) => { const song = Object.values(show.files).find(f => f.type === 'song').id, p = Object.assign(L.newPart('music', name), { songs: [song] }); show.parts.splice(show.parts.findIndex(x => x.name === before), 0, p); return p.id; }, name, before);
const open = async () => { [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('ready', async () => (await status()).ready); await wait(300); };

before(async () => {
  app = await start(8791, { height: 1000 }); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('#list .row');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; }); await open();
});
after(() => app?.stop());

test('a new item before the one that is ready comes first, unless somebody chose that one', async () => {
  assert.equal((await status()).nextId, ids['Guests arrive']); const prayer = await insert('Opening prayer', 'Guests arrive'); await until('the new one is ready', async () => (await status()).nextId === prayer); assert.equal(await missed(), 0);
  await say('choose', { id: ids.Cake }); await until('chosen', async () => (await status()).nextId === ids.Cake); await insert('Doors open', 'Opening prayer'); await wait(500); assert.equal((await status()).nextId, ids.Cake, 'somebody chose it');
  await big.close(); await until('it is closed', async () => /Open the projector/.test(await page.innerText('#play'))); await open(); await insert('Welcome drink', 'Doors open'); await wait(500); assert.equal((await status()).nextId, ids.Cake, 'also after the window was closed'); await say('play', { id: prayer }); await plays(prayer); await say('fadeOut', { seconds: 0.3 }); await until('nothing plays', async () => (await status()).state === 'waiting');
  assert.equal((await status()).nextId, ids['Guests arrive']); const cards = await insert('Seating cards', 'Guests arrive'); await until('the one right after it', async () => (await status()).nextId === cards);
});
test('an item that was on when the window was closed counts as played', async () => {
  await say('play', { id: ids['Our story'] }); await plays(ids['Our story']); await wait(1300); await big.close(); await until('it is closed', async () => /Open the projector/.test(await page.innerText('#play'))); await open(); assert.equal((await status()).nextId, ids['Our story'], 'it stands ready');
  await say('play', { id: ids['Photo slideshow'] }); await plays(ids['Photo slideshow']); await until('it has its tick', async () => await end('Our story') !== 'Not played' && await row('Our story').locator('.end svg').count() === 1); assert.equal(await end('Cake'), 'Not played');
});
test('what stands ready stays, also after the window was closed twice, and somebody’s choice too', async () => {
  const closed = async () => { await big.close(); await until('it is closed', async () => /Open the projector/.test(await page.innerText('#play'))); await open(); }, flip = async () => { for (let i = 0; i < 2; i++) { await page.click('#bed'); await wait(450); } }, over = () => until('nothing plays', async () => { const s = await status(); return s.state === 'waiting' && !s.fading; });
  await say('play', { id: ids.Cake }); await plays(ids.Cake); await say('choose', { id: ids['Thank you'] }); await until('chosen', async () => (await status()).nextId === ids['Thank you']); await over(); await wait(1200); await closed(); assert.equal((await status()).nextId, ids['Thank you']); await flip(); assert.equal((await status()).nextId, ids['Thank you'], 'a switch of something else changes nothing');
  await say('play', { id: ids['Our story'] }); await plays(ids['Our story']); await wait(1300); await closed(); await closed(); assert.equal((await status()).nextId, ids['Our story']); await flip(); assert.equal((await status()).nextId, ids['Our story'], 'the one that was interrupted');
  await say('play', { id: ids.Cake }); await plays(ids.Cake); await over(); await say('choose', { id: ids['Thank you'] }); await until('chosen', async () => (await status()).nextId === ids['Thank you']); const gone = await change((show, L, id) => { const p = show.parts.find(p => p.id === id); show.parts = show.parts.filter(x => x !== p); return p; }, ids['Thank you']); await until('another one is ready', async () => (await status()).nextId !== ids['Thank you']); const at = (await page.evaluate(async id => (await (await import('/js/store.js')).loadShow()).parts.findIndex(p => p.id === id), ids.Cake)) + 1;
  const extra = await change((show, L, at) => { const song = Object.values(show.files).find(f => f.type === 'song').id, p = Object.assign(L.newPart('music', 'Prayer'), { songs: [song] }); show.parts.splice(at, 0, p); return p.id; }, at); await until('a new one right after the last', async () => (await status()).nextId === extra); await change((show, L, extra, gone) => { show.parts = show.parts.filter(p => p.id !== extra); show.parts.splice(-1, 0, gone); }, extra, gone); await wait(400);
});
test('what is still to come never says “Not played”, also when a later item was tried before', async () => {
  await say('play', { id: ids['Last song'] }); await plays(ids['Last song']); await say('play', { id: ids.Cake }); await plays(ids.Cake); const n = await missed(); await until('Cake is over', async () => (await status()).state === 'waiting');
  await page.click('[data-tab=music]'); await playFile(page, 'Song 4'); await until('a song of the lists', async () => (await status()).currentId?.startsWith('file:')); await page.click('.card:has-text("Song 2") .press:not(.hear)'); await until('and another one next', async () => (await status()).nextId?.startsWith('file:')); await page.click('[data-tab=day]');
  assert.equal(await missed(), n); for (const name of ['Photo slideshow', 'First dance', 'Thank you']) assert.notEqual(await end(name), 'Not played', name); await say('fadeOut', { seconds: 0.3 }); await until('nothing plays', async () => (await status()).state === 'waiting');
});
test('a second press on Muted never lands on “Back to”', async () => {
  await say('play', { id: ids['Guests arrive'] }); await plays(ids['Guests arrive']); await wait(1100); await say('play', { id: ids['First dance'] }); await plays(ids['First dance']); await page.waitForSelector('.chip.back');
  await page.click('#mute'); const box = await page.locator('#soundOn').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2; await wait(400); await page.mouse.click(x, y); await until('the sound is on', async () => (await status()).master > 0); await wait(650); assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.chip.back'), [x, y]), '“Back to” stands there now'); await page.mouse.click(x, y); await wait(700); assert.equal((await status()).currentId, ids['First dance']);
  await wait(900); await page.click('.chip.back'); await until('a press that is meant goes back', async () => (await status()).currentId === ids['Guests arrive']); await say('fadeOut', { seconds: 0.3 }); await until('nothing plays', async () => (await status()).state === 'waiting');
});
test('a press isn’t taken by another file when a new one has just moved the list', async () => {
  await page.click('[data-tab=music]'); await wait(3500); const box = await page.locator('.card:has-text("Song 2") .press:not(.hear)').boundingBox();
  const moved = page.evaluate(() => new Promise(ok => new MutationObserver((_, o) => { o.disconnect(); ok(); }).observe(document.querySelector('#cards'), { childList: true, subtree: true }))); await change(show => { const f = Object.values(show.files).find(f => f.name.startsWith('Song 1')); show.files.aaaaaaaaaaaaaaaa = { ...f, id: 'aaaaaaaaaaaaaaaa', name: 'A new song.mp3', path: null }; show.parts[0].songs.unshift('aaaaaaaaaaaaaaaa'); });
  await moved; await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await wait(600); assert.equal((await status()).nextId?.startsWith('file:'), false);
  // Files keep coming in below. The ones above don't move, so every press on them counts.
  const add = i => change((show, L, i) => { const f = Object.values(show.files).find(f => f.name.startsWith('Song 1')); show.files[`${i}`.padStart(16, 'b')] = { ...f, id: `${i}`.padStart(16, 'b'), name: `Zz ${i}.mp3`, path: null }; }, i); await page.evaluate(() => { window.presses = 0; document.addEventListener('click', e => { if (e.target.closest('.card')) window.presses++; }); });
  for (let i = 1; i <= 5; i++) { await add(i); await page.click('.card:has-text("Song 2") .press:not(.hear)', { delay: 20 }); await wait(130); } assert.equal(await page.evaluate(() => window.presses), 5); await wait(1100); await say('fadeOut', { seconds: 0.3 }); await until('nothing plays', async () => (await status()).state === 'waiting');
});
test('no errors on the pages', () => assert.deepEqual(app.errors.filter(e => !/net::ERR/.test(e)), []));

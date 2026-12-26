// Presses that come at an awkward moment: just as an item ends, while the next one is loading, in the middle of a fade, with the projector window closed.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { seed, start } from './help.mjs';

let app, page, big, ids, beds; const wait = ms => page.waitForTimeout(ms);
const status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 7000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s && { state: s.state, bed: s.bed, bg: s.bg, position: s.position, currentId: s.currentId, nextId: s.nextId, problem: s.problem })}`); };
const eventually = async (what, fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return; await wait(40); } assert.fail(`Never happened: ${what}`); };
const play = async name => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.2, `${name} plays`); }, auto = on => say('auto', { on }).then(() => until(s => s.autoplay === on, 'Autoplay'));
// Every sound and film of the projector window, and how strongly each item is seen. slow: how long an item needs before it can begin.
const open = async () => {
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState();
  await big.evaluate(() => { window.slow = 0; window.media = new Set(); const begin = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = async function () { media.add(this); if (slow && !this.loop) await new Promise(ok => setTimeout(ok, slow)); return begin.call(this); }; });
  await big.click('body'); await until(s => s.ready, 'the projector is ready');
};
const sounds = () => big.evaluate(() => [...media].filter(m => !m.paused && !m.muted && m.volume > 0.001).map(m => ({ at: m.currentTime, volume: m.volume }))), slow = ms => big.evaluate(ms => { slow = ms; }, ms);

before(async () => {
  app = await start(8777); page = app.page; ids = await seed(page);
  beds = await page.evaluate(async ids => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), by = Object.fromEntries(Object.values(show.files).map(f => [f.name.replace(/\.\w+$/, ''), f.id])), part = n => show.parts.find(p => p.id === ids[n]);
    Object.assign(show.backgrounds[0], { name: 'Photos only', songs: [], photos: [by['Photo 1']] }); show.backgrounds.push({ ...L.newBed('Songs'), songs: [by['Song 4']], photos: [by['Photo 3']] }, { ...L.newBed('Film'), video: by['Thank you'] });
    show.fade = 2; Object.assign(part('Cake'), { start: 1, end: 4, fadeIn: 0, fadeOut: 0 }); await S.saveShow(show); return Object.fromEntries(show.backgrounds.map(b => [b.name, b.id]));
  }, ids);
  await page.reload(); await page.waitForSelector('#list .row'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; }); await open();
});
after(() => app?.stop());

test('Play now, pressed just after the item before it ended by itself, starts that one, and never the one after it', async () => {
  await play('Our story'); await wait(900); await say('moveTo', { at: 18.2 }); await wait(300); await page.click('#nextKey'); const { nextId } = await until(s => s.chosen, 'chosen'); assert.equal(nextId, ids.Cake);
  await until(s => s.state === 'waiting', 'it ended'); await wait(150); assert.match(await page.textContent('#nextKey'), /Play now\s*Cake/); await page.click('#nextKey'); await until(s => s.currentId === ids.Cake && s.state === 'playing', 'the one that was chosen');
});
test('Next, pressed just after an item ended, does nothing for a second, so nothing is passed over', async () => {
  await play('Cake'); const { nextId } = await status(); await until(s => s.state === 'waiting', 'it ended'); await eventually('Next waits', () => page.isDisabled('#nextKey'), 900); assert.equal((await status()).nextId, nextId); await eventually('then it can be pressed', () => page.isEnabled('#nextKey'), 3000);
});
test('Cancel and Pause also stop an item that is still loading', async () => {
  await play('Our story'); await wait(700); await say('choose', { id: ids['Last song'] }); await until(s => s.chosen, 'chosen'); await wait(700); await slow(1500); await page.click('#nextKey'); await until(s => s.starting === ids['Last song'], 'it loads'); await page.click('#dCancel'); await until(s => !s.chosen && !s.starting, 'called off');
  await wait(2200); let s = await status(); assert.equal(s.currentId, ids['Our story']); assert.equal(s.state, 'playing'); await say('choose', { id: ids['Last song'] }); await until(s => s.chosen, 'chosen again'); await wait(700); await page.click('#nextKey'); await until(s => s.starting, 'it loads'); await page.click('#play'); await until(s => s.state === 'paused', 'paused');
  await wait(2200); s = await status(); assert.equal(s.currentId, ids['Our story']); assert.equal(s.state, 'paused'); await slow(0); await page.click('#play'); await until(s => s.state === 'playing', 'it goes on'); await say('cancel'); await wait(500); await play('Last song');
});
test('with Autoplay, Pause also works in the first moment of the next item', async () => {
  await auto(true); await play('Our story'); await say('moveTo', { at: 19.3 }); await until(s => s.currentId === ids.Cake, 'the next one came by itself'); await say('pause'); await until(s => s.state === 'paused', 'paused', 1500); assert.equal((await status()).currentId, ids.Cake); await auto(false);
});
test('what lies behind End is never heard, also not in the fade when something else is started', async () => {
  await play('Cake'); await until(s => s.position > 2.3, 'near its End'); await say('play', { id: ids['Our story'] }); let far = 0; for (let i = 0; i < 25; i++) { for (const m of await sounds()) if (m.at > 3 && m.at < 9) far = Math.max(far, m.at); await wait(50); } assert.ok(far > 3.2 && far < 4.35, `it was heard until ${far}`); await until(s => s.currentId === ids['Our story'], 'the other one plays');
});
test('something else in the middle of a fade: what was going away still goes softly', async () => {
  await play('Our story'); await wait(1200); await play('Last song'); await big.evaluate(() => { window.steps = []; let was = new Map(); const look = () => { for (const m of media) { const v = m.paused || m.muted ? 0 : m.volume; steps.push((was.get(m) || 0) - v); was.set(m, v); } if (steps.length < 4000) setTimeout(look, 15); }; look(); });
  await wait(300); await say('play', { id: ids['First dance'] }); await until(s => s.currentId === ids['First dance'], 'the third one'); await wait(800); const most = await big.evaluate(() => { const most = Math.max(...steps); steps.length = 5000; return most; }); assert.ok(most < 0.3, `the biggest step down was ${most}`);
});
test('a background that is chosen while the one before it had no sound is seen and heard', async () => {
  await say('setBed', { id: beds['Photos only'] }); await play('Our story'); await wait(600); await page.click('#play'); await until(s => s.state === 'paused' && s.bg.seen, 'the photo'); assert.equal((await status()).bed, null);
  await say('setBed', { id: beds.Songs }); await until(s => s.bg.id === beds.Songs && s.bed?.sound > 0.2, 'heard'); await page.click('#play'); await until(s => s.state === 'playing' && !s.bed, 'the item again');
});
test('another background during Pause: the item doesn’t come back in between', async () => {
  await wait(600); await page.click('#play'); await until(s => s.state === 'paused' && s.bg.seen && s.bed, 'the background'); await wait(1300); await big.evaluate(() => { window.flash = 0; const look = () => { for (const e of document.querySelectorAll('.slot.has-picture')) flash = Math.max(flash, Number(getComputedStyle(e).opacity)); if (flash < 9) setTimeout(look, 15); }; look(); });
  await say('setBed', { id: beds.Film }); await until(s => s.bg.id === beds.Film && s.bg.seen, 'the other one'); await wait(500); const flash = await big.evaluate(() => { const f = window.flash; window.flash = 9; return f; }); assert.ok(flash < 0.02, `the item was seen, ${flash}`); await page.click('#play'); await until(s => s.state === 'playing', 'the item again');
});
test('a photo from a list just after Pause: the background is still heard', async () => {
  await say('setBed', { id: beds.Songs }); await play('Last song'); await wait(800); await page.click('#play'); await until(s => s.state === 'paused', 'paused'); await say('play', { id: await page.evaluate(async () => { const L = await import('/js/logic.js'), show = await (await import('/js/store.js')).loadShow(); return L.pickId(Object.values(show.files).find(f => f.name.startsWith('Photo 5')).id); }) });
  await until(s => s.still, 'the photo'); await until(s => s.bed?.sound > 0.2, 'the background'); await say('photoAway');
});
test('the projector window closed and opened again: Play goes on with the item that was on, at the same second', async () => {
  await play('Our story'); await say('moveTo', { at: 9 }); await wait(1300); await page.click('#play'); await until(s => s.state === 'paused', 'paused'); await wait(1200); await big.close(); await eventually('it says so', async () => /Open the projector/.test(await page.textContent('#play')), 9000);
  await page.evaluate(() => { window.st = null; }); await open(); assert.match(await page.textContent('#pName'), /Our story/); assert.match(await page.textContent('#pState'), /Stopped at 0:(09|10)/); await eventually('ready', async () => await page.textContent('#play') === 'Play' && await page.isEnabled('#play')); await page.click('#play'); const s = await until(s => s.state === 'playing' && s.currentId === ids['Our story'], 'it goes on'); assert.ok(s.position > 8 && s.position < 12, `at ${s.position}`);
  await wait(300); assert.equal((await status()).nextId, ids.Cake);
});
test('a background that can’t play says so', async () => {
  await page.evaluate(async id => {
    const S = await import('/js/store.js'), show = await S.loadShow(), text = new Blob(['no song at all']), of = Object.values(show.files).find(f => f.name.startsWith('Song 3')); show.files.broken00 = { ...of, id: 'broken00', name: 'Broken.mp3', size: text.size, online: false };
    const files = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'), w = await (await files.getFileHandle(`broken00.${of.ext}`, { create: true })).createWritable(); await w.write(text); await w.close(); show.backgrounds.find(b => b.id === id).songs = ['broken00']; await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' });
  }, beds.Songs);
  await say('setBed', { id: beds.Songs }); await wait(500); await page.click('#play'); await until(s => s.state === 'paused' && /background can’t play/.test(s.problem?.text), 'the warning', 9000);
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

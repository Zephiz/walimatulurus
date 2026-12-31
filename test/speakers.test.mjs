// Which speakers the guests' sound comes out of, when headphones were chosen and somebody pulls a cable, and what happens when a sound output stops. The list of outputs is a pretend one, so that Windows' changes can be tried.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { seed, shots, slide, start } from './help.mjs';
import { pickId, tubeIdOf } from '../public/js/logic.js';
import { youtube } from './youtube.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const OWN = 'Speakers (Realtek)', MIXER = 'Mixer (USB Audio)', EARS = 'Headphones (Buds Stereo)', CALLS = 'Headset (Buds Hands-Free AG Audio)', NEW = 'Hall (HDMI Audio)';
// vd in the page's storage: which outputs there are, which one Windows uses, and whether the browser tells their names.
const pretend = () => {
  const vd = () => JSON.parse(localStorage.getItem('vd') || '{"named":true,"def":"Speakers (Realtek)","outs":["Speakers (Realtek)"]}'), id = n => `id-${n.replace(/\W/g, '')}`;
  const list = () => { const v = vd(); return v.named ? [{ kind: 'audiooutput', deviceId: 'default', label: `Default - ${v.def}`, groupId: `g${id(v.def)}` }, ...v.outs.map(n => ({ kind: 'audiooutput', deviceId: id(n), label: n, groupId: `g${id(n)}` }))] : [{ kind: 'audiooutput', deviceId: '', label: '', groupId: '' }]; };
  navigator.mediaDevices.enumerateDevices = async () => list(); navigator.mediaDevices.getUserMedia = async () => { localStorage.setItem('vd', JSON.stringify({ ...vd(), named: true })); return { getTracks: () => [] }; };
  const sinks = new WeakMap(), all = window.all = [];
  for (const P of [HTMLMediaElement.prototype, AudioContext.prototype]) { Object.defineProperty(P, 'sinkId', { configurable: true, get() { return sinks.get(this) || ''; } }); P.setSinkId = async function (x) { await 0; if (window.failSinks) throw new DOMException('aborted', 'AbortError'); if (x && !vd().outs.some(n => id(n) === x)) throw new DOMException('gone', 'NotFoundError'); sinks.set(this, x); }; }
  const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!all.includes(this)) all.push(this); if (!window.dead) return play.call(this); setTimeout(() => stop(this), 5); return new Promise(() => {}); }; // dead: no output at all. Then Chrome never answers play(), it only tells the error
  window.heard = () => { const v = vd(); return all.filter(e => !e.paused && !e.muted && e.currentSrc && e.volume).map(e => e.sinkId ? v.outs.find(n => id(n) === e.sinkId) || 'gone' : v.def); };
  // What Chrome does when an output stops: the file stands still with an error, until it is loaded again.
  const stop = e => { Object.defineProperty(e, 'error', { configurable: true, get: () => ({ code: 3, message: 'AUDIO_RENDERER_ERROR: audio render error' }) }); e.addEventListener('emptied', () => { delete e.error; }, { once: true }); e.pause(); e.dispatchEvent(new Event('error')); };
  window.breakIt = (away = 0) => { window.dead = away > 0; if (away) setTimeout(() => { window.dead = false; }, away); for (const e of all.filter(e => !e.paused && e.currentSrc)) stop(e); };
  const ctxs = window.ctxs = [], C = window.AudioContext; window.AudioContext = class extends C { constructor(...a) { super(...a); ctxs.push(this); } };
};
let x, page, big, ids;
const status = () => page.evaluate(() => window.st || {}), say = (order, more = {}) => page.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]), guests = () => big.evaluate(() => window.heard()), warned = async () => (await page.innerText('#warn')).replace(/\s+/g, ' ');
const windows = async (def, outs, more = {}) => { await page.evaluate(v => localStorage.setItem('vd', JSON.stringify(v)), { named: true, def, outs, ...more }); for (const p of [big, page]) await p.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange'))); };
const answer = async word => { await page.waitForSelector('dialog.ask'); await wait(450); await page.locator('dialog.ask button', { hasText: word }).last().click(); await page.waitForSelector('dialog.ask', { state: 'detached' }); };
before(async () => {
  x = await start(4930); page = x.page; await x.context.addInitScript(pretend); ids = await seed(page); await page.reload(); await page.waitForSelector('#list .row');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([x.context.waitForEvent('page'), page.click('#play')]); await big.waitForSelector('#setup'); await big.click('#setup'); await until('the projector', async () => (await status()).ready);
});
after(() => x?.stop());

test('the speakers for the guests are asked for, and the sound stays in them when Windows goes somewhere else', async () => {
  await windows(EARS, [OWN, MIXER, EARS, CALLS]); await say('play', { id: ids['First dance'] }); await until('it plays', async () => (await status()).state === 'playing');
  await page.click('#gear'); await page.click('[data-part=settings]'); await page.click('[data-gear=ears]'); await page.waitForSelector('dialog.ask'); await wait(450); await page.click(`dialog.ask button:has-text("${EARS}")`);
  await until('the second question', async () => (await page.innerText('dialog.ask h2')) === 'Which ones do guests hear?'); assert.ok(!(await page.innerText('dialog.ask')).includes('Hands-Free'), 'the same headphones are no speakers'); await answer(MIXER);
  await page.click('[data-gear=close]'); await until('guests hear the mixer', async () => (await guests()).join() === MIXER); assert.equal((await status()).out, MIXER); assert.equal(await warned(), '');
  await windows(OWN, [OWN, MIXER]); await wait(900); assert.deepEqual(await guests(), [MIXER], 'the headphones were pulled out'); assert.equal(await warned(), '', 'these speakers were there before, and nobody chose them');
});
test('speakers that are gone for a moment get the sound back', async () => {
  await windows(OWN, [OWN, EARS]); await until('the laptop itself', async () => (await guests()).join() === OWN); await until('it is said', async () => (await warned()).includes(`${MIXER} isn’t connected. Guests hear ${OWN}`)); await page.screenshot({ path: join(shots, 'speakers-gone.png') });
  await windows(OWN, [OWN, EARS, MIXER]); await until('back to the mixer', async () => (await guests()).join() === MIXER); await until('nothing more to say', async () => await warned() === '');
});
test('new speakers that Windows goes over to are offered, and stay when they are taken', async () => {
  await windows(NEW, [OWN, EARS, MIXER, NEW]); await until('it is said', async () => (await warned()).includes(`Guests hear ${MIXER}. Windows uses ${NEW} now`)); assert.deepEqual(await guests(), [MIXER]);
  await page.click('[data-do=keepHall]'); await until('kept', async () => await warned() === ''); assert.deepEqual(await guests(), [MIXER]);
  await page.evaluate(() => { const k = JSON.parse(localStorage.getItem('wedding-show-sound')); delete k.beside; localStorage.setItem('wedding-show-sound', JSON.stringify(k)); }); await windows(NEW, [OWN, EARS, MIXER, NEW]);
  await page.click('[data-do=useHall]'); await until('the new ones', async () => (await guests()).join() === NEW); await until('nothing more to say', async () => await warned() === '');
  await windows(OWN, [OWN, EARS, NEW]); await wait(700); assert.deepEqual(await guests(), [NEW]);
});
test('only the headphones are left, or the browser hides the outputs: it says so', async () => {
  await windows(EARS, [EARS]); await until('no speakers', async () => (await warned()).includes('Guests hear nothing. Connect the speakers'));
  await windows(OWN, [OWN, EARS, NEW]); await until('they are back', async () => await warned() === '' && (await guests()).join() === NEW);
  await windows(OWN, [OWN, EARS, NEW], { named: false }); await wait(700); assert.deepEqual(await guests(), [NEW], 'the sound still goes the right way'); assert.equal(await warned(), '');
  await windows(OWN, [OWN, EARS], { named: false }); await until('nobody knows', async () => (await warned()).includes('Guests may hear nothing')); await page.click('[data-do=showOuts]'); await until('the names are back', async () => (await warned()).includes(`Guests hear ${OWN}`));
  await windows(OWN, [OWN, EARS, NEW]); await until('all is well', async () => await warned() === '' && (await guests()).join() === NEW);
});
test('YouTube goes where Windows wants it, so it is said when that isn’t where guests listen', async () => {
  await youtube(x.context); await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.locator('#cards .card[data-file]', { hasText: 'Piano for a wedding' }).locator('.press').last().click(); await until('it is said', async () => (await warned()).includes(`YouTube plays in ${OWN}, not in ${NEW}. Choose ${NEW} in Windows`));
  const queued = await status();
  assert.equal(queued.currentId, ids['First dance'], 'the warning appears before the YouTube song starts');
  assert.equal(queued.nextId, pickId(tubeIdOf('pianopiano1', true)));
  await page.screenshot({ path: join(shots, 'speakers-youtube.png') });
  await windows(NEW, [OWN, EARS, NEW]); await until('nothing more to say', async () => await warned() === ''); await windows(OWN, [OWN, EARS, NEW]); await until('again', async () => (await warned()).includes('YouTube plays in')); await page.click('#tubeBar [data-do=tubeOff]'); await say('choose', { id: ids.Cake }); await until('a file goes to the guests', async () => await warned() === ''); await page.click('#tabs [data-tab=day]');
});
test('an output that doesn’t answer at once is tried again', async () => {
  await big.evaluate(() => { window.failSinks = true; }); await windows(OWN, [OWN, EARS]); await until('nobody knows where', async () => (await status()).out === null); await big.evaluate(() => { window.failSinks = false; });
  await until('it is tried again', async () => (await status()).out === OWN && (await guests()).join() === OWN); await windows(OWN, [OWN, EARS, NEW]); await until('back', async () => (await status()).out === NEW);
});
test('without headphones guests hear what Windows uses, so it asks first when that is the headphones', async () => {
  await windows(EARS, [OWN, EARS, NEW]); await page.click('#gear'); await page.click('[data-part=settings]'); await page.click('[data-gear=noEars]'); await page.waitForSelector('dialog.ask'); assert.match(await page.innerText('dialog.ask'), /Guests will hear nothing/); await answer('Cancel'); assert.equal((await status()).out, NEW);
  await windows(OWN, [OWN, EARS, NEW]); await page.click('[data-gear=noEars]'); await until('Windows decides', async () => (await status()).out === '' && (await guests()).join() === OWN); assert.equal(await page.locator('dialog.ask').count(), 0); await page.click('[data-gear=close]');
});
test('when an output stops, the song, the film and the background go on from the same second', async () => {
  for (const name of ['First dance', 'Our story']) {
    await say('play', { id: ids[name] }); await until(name, async () => { const s = await status(); return s.state === 'playing' && s.currentId === ids[name] && s.position > 1.5; }); const { position } = await status(); await big.evaluate(() => window.breakIt());
    await until('it goes on', async () => (await guests()).length > 0 && (await status()).position > position + 0.5); const s = await status(); assert.equal(s.currentId, ids[name]); assert.equal(s.problem, null); assert.ok(s.position < position + 6);
  }
  await say('fadeOut', { seconds: 0.5 }); await until('nothing on', async () => (await status()).state === 'waiting'); await wait(1100); await say('backup'); await until('the background', async () => (await status()).bed && (await guests()).length > 0); await wait(800);
  const was = (await status()).bed.id; await big.evaluate(() => window.breakIt()); await until('it goes on', async () => (await guests()).length > 0); const s = await status(); assert.equal(s.bed?.id, was, 'the same song'); assert.equal(s.problem, null);
});
const chip = async () => (await page.locator('.chip.bad').allInnerTexts()).join(' ');
test('speakers that stay away longer: it is said, and the item goes on when they are back', async () => {
  await say('backup'); await wait(1100); const now = () => until('it plays', async () => { const s = await status(); return s.state === 'playing' && s.position > 1.2 && (await guests()).length > 0; }), goes = async (from, what) => until(what, async () => { const s = await status(); return (await guests()).length > 0 && s.position > from + 0.4 && s.position < from + 5 && !s.problem; }, 12000);
  await say('play', { id: ids['First dance'] }); await now(); let { position } = await status(); await big.evaluate(() => window.breakIt(3500)); await until('it is said', async () => /The speakers stopped. Check their cable/.test(await chip()), 4000); await goes(position, 'the song goes on by itself');
  // Reset while they are away counts: it goes on from the beginning.
  await say('moveTo', { at: 9 }); await wait(700); await big.evaluate(() => window.breakIt(3500)); await wait(900); await say('moveTo', { at: 0, reset: ids['First dance'] }); await until('from its beginning', async () => { const s = await status(); return !s.problem && (await guests()).length > 0 && s.position > 0.3 && s.position < 4; }, 9000);
  // Stop and then Keep playing, while it is still being tried.
  ({ position } = await status()); await big.evaluate(() => window.breakIt(2000)); await wait(500); await say('fadeOut', { seconds: 3 }); await wait(500); await say('keepPlaying'); await goes(position, 'after Keep playing');
  // A film that was paused, and the speakers fail at the moment of Play: the still picture goes away again.
  await wait(1100); await say('play', { id: ids['Our story'] }); await until('the film', async () => { const s = await status(); return s.currentId === ids['Our story'] && s.position > 1.5; }); await say('pause'); await until('paused', async () => (await status()).state === 'paused'); await wait(1200); ({ position } = await status()); await big.evaluate(() => { window.dead = true; setTimeout(() => { window.dead = false; }, 700); }); await say('resume'); await goes(position, 'the film goes on'); await until('it is seen', () => big.evaluate(() => { const c = document.querySelector('.slot.on canvas'); return !c || c.hidden || !c.offsetWidth; }));
  // Away before it starts: guests keep what they have, and it is told why.
  await say('fadeOut', { seconds: 0.4 }); await until('nothing on', async () => (await status()).state === 'waiting'); await wait(1100); await big.evaluate(() => { window.dead = true; }); await say('play', { id: ids.Cake }); await until('it is told', async () => /The speakers don’t answer. Check their cable, then press Play again/.test(await chip()), 6000); await big.evaluate(() => { window.dead = false; }); await say('play', { id: ids.Cake }); await until('then it plays', async () => (await status()).currentId === ids.Cake); await until('no warning', async () => await chip() === '');
});
test('a song in another key goes on too: the clock of the sound card is woken', async () => {
  await say('play', { id: ids['First dance'] }); await until('it plays', async () => { const s = await status(); return s.currentId === ids['First dance'] && s.position > 0.5; }); await say('key', { value: 2, id: (await status()).trackId }); await until('two up', async () => (await status()).key === 2); await until('through the clock', () => big.evaluate(() => window.ctxs.some(c => c.state === 'running'))); await wait(1500);
  const { position } = await status(); await big.evaluate(() => Promise.all(window.ctxs.map(c => c.suspend()))); await until('it goes on', async () => (await status()).position > position + 1.5 && big.evaluate(() => window.ctxs.some(c => c.state === 'running')), 8000); await say('key', { value: 0, id: (await status()).trackId }); await say('fadeOut', { seconds: 0.4 }); await until('nothing on', async () => (await status()).state === 'waiting'); await wait(1100); await say('backup'); await until('the background', async () => (await status()).bed); await wait(1100);
});
test('somebody who listened over the guests’ speakers is asked again when the background has begun', async () => {
  await say('backup'); await until('silence', async () => !(await status()).bed); await wait(1100); await page.click('[data-tab=music]'); await page.click('[data-hear]'); await answer('Play it'); await until('it is heard here', async () => (await page.evaluate(() => window.heard())).length > 0);
  await say('backup'); await until('the background is on', async () => (await status()).bed); await until('it stops here', async () => !(await page.evaluate(() => window.heard())).length); await page.click('[data-hear]'); await page.waitForSelector('dialog.ask'); await answer('Cancel'); await say('backup');
});
test('after the slider went down to nothing, the speaker sign brings back the level from before', async () => {
  await slide(page, '#master', 0.35); await until('35%', async () => Math.abs((await status()).master - 0.35) < 0.03); await wait(1300); const was = (await status()).master; await slide(page, '#master', 0); await until('nothing', async () => (await status()).master === 0); assert.equal((await status()).muted, null);
  await page.click('#mute'); await until('as it was', async () => (await status()).master === was); assert.deepEqual(x.errors, []);
});

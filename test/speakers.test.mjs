// Which speakers the guests' sound comes out of, when headphones were chosen and somebody pulls a cable, and what happens when a sound output stops. The list of outputs is a pretend one, so that Windows' changes can be tried.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { seed, shots, slide, start } from './help.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (what, fn, ms = 9000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(80); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const OWN = 'Speakers (Realtek)', MIXER = 'Mixer (USB Audio)', EARS = 'Headphones (Buds Stereo)', CALLS = 'Headset (Buds Hands-Free AG Audio)', NEW = 'Hall (HDMI Audio)';
// vd in the page's storage: which outputs there are, which one Windows uses, and whether the browser tells their names.
const pretend = () => {
  const vd = () => JSON.parse(localStorage.getItem('vd') || '{"named":true,"def":"Speakers (Realtek)","outs":["Speakers (Realtek)"]}'), id = n => `id-${n.replace(/\W/g, '')}`;
  const list = () => { const v = vd(); return v.named ? [{ kind: 'audiooutput', deviceId: 'default', label: `Default - ${v.def}`, groupId: `g${id(v.def)}` }, ...v.outs.map(n => ({ kind: 'audiooutput', deviceId: id(n), label: n, groupId: `g${id(n)}` }))] : [{ kind: 'audiooutput', deviceId: '', label: '', groupId: '' }]; };
  navigator.mediaDevices.enumerateDevices = async () => list(); navigator.mediaDevices.getUserMedia = async () => { localStorage.setItem('vd', JSON.stringify({ ...vd(), named: true })); return { getTracks: () => [] }; };
  const sinks = new WeakMap(), all = window.all = [];
  for (const P of [HTMLMediaElement.prototype, AudioContext.prototype]) { Object.defineProperty(P, 'sinkId', { configurable: true, get() { return sinks.get(this) || ''; } }); P.setSinkId = async function (x) { await 0; if (window.failSinks) throw new DOMException('aborted', 'AbortError'); if (x && !vd().outs.some(n => id(n) === x)) throw new DOMException('gone', 'NotFoundError'); sinks.set(this, x); }; }
  const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!all.includes(this)) all.push(this); return play.call(this); };
  window.heard = () => { const v = vd(); return all.filter(e => !e.paused && !e.muted && e.currentSrc && e.volume).map(e => e.sinkId ? v.outs.find(n => id(n) === e.sinkId) || 'gone' : v.def); };
  // What Chrome does when an output stops: the file stands still with an error, until it is loaded again.
  window.breakIt = () => { for (const e of all.filter(e => !e.paused && e.currentSrc)) { Object.defineProperty(e, 'error', { configurable: true, get: () => ({ code: 3, message: 'AUDIO_RENDERER_ERROR: audio render error' }) }); e.addEventListener('emptied', () => { delete e.error; }, { once: true }); e.pause(); e.dispatchEvent(new Event('error')); } };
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
test('somebody who listened over the guests’ speakers is asked again when the background has begun', async () => {
  await say('backup'); await until('silence', async () => !(await status()).bed); await wait(1100); await page.click('[data-tab=music]'); await page.click('[data-hear]'); await answer('Play it'); await until('it is heard here', async () => (await page.evaluate(() => window.heard())).length > 0);
  await say('backup'); await until('the background is on', async () => (await status()).bed); await until('it stops here', async () => !(await page.evaluate(() => window.heard())).length); await page.click('[data-hear]'); await page.waitForSelector('dialog.ask'); await answer('Cancel'); await say('backup');
});
test('after the slider went down to nothing, the speaker sign brings back the level from before', async () => {
  await slide(page, '#master', 0.35); await until('35%', async () => Math.abs((await status()).master - 0.35) < 0.03); await wait(1300); const was = (await status()).master; await slide(page, '#master', 0); await until('nothing', async () => (await status()).master === 0); assert.equal((await status()).muted, null);
  await page.click('#mute'); await until('as it was', async () => (await status()).master === was); assert.deepEqual(x.errors, []);
});

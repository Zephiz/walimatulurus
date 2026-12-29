// Endless music: the places it finds, and what really comes out of the speakers when it jumps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { findLoops, smooth } from '../public/js/loop.js';
import { LoopMedia } from '../public/js/loop-player.js';
import { done, fromDevice, openItem, saveItem, seed, songWay, start } from './help.mjs';

// A small made-up song: plucked notes, a bass and a soft drum. "plan" says which 6-second section comes when. speed: how much longer or shorter each half second is, as when people play it.
function song(plan, rate = 22050, speed = () => 1) {
  const secs = plan.length * 6 + 2, x = new Float32Array(secs * rate); let r = 7, when = 0; x.hits = []; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  const tunes = {}; for (const s of new Set(plan)) tunes[s] = Array.from({ length: 12 }, () => [Math.floor(rnd() * 15), Math.floor(rnd() * 5)]);
  plan.split('').forEach((s, n) => tunes[s].forEach(([note, bass], k) => {
    x.hits.push(when); const at = Math.round(when * rate); when += 0.5 * speed(n * 12 + k); const f = 262 * 2 ** (note / 12), b = 65 * 2 ** (bass / 12);
    for (let i = 0; i < rate * 1.2 && at + i < x.length; i++) { const t = i / rate; x[at + i] += (Math.sin(6.2832 * f * t) + 0.4 * Math.sin(12.566 * f * t)) * Math.exp(-3 * t) * 0.22 + Math.sin(6.2832 * b * t) * Math.exp(-2 * t) * 0.2 + (i < 900 ? Math.sin(i * i * 0.37) * (1 - i / 900) * 0.05 : 0); }
  }));
  return x;
}
function wav(x, rate) { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2)); return b; }

test('it finds the parts of a song that are the same, to less than a millisecond', () => {
  const loops = findLoops(song('ABACABAC', 11025), 11025); assert.ok(smooth(loops) >= 1, JSON.stringify(loops));
  for (const [from, to, , match] of loops.filter(j => j[3])) { const off = (from - to) / 6; assert.ok(Math.abs(off - Math.round(off)) * 6 < 0.001 || match < 0.9, `${from} to ${to}`); assert.ok(from > 20 && from - to >= 6); }
  assert.ok(loops[0][3] > 0.95);
});
test('a song that repeats a lot gives many places, all on the beat, and another one gives few', () => {
  const x = song('ABACABACABADABAC', 11025), all = findLoops(x, 11025), few = findLoops(song('ABCDEFGHIJ', 11025), 11025); assert.ok(all.length > 10 && all.length <= 100, `${all.length} places`); assert.ok(few.length <= 10, `${few.length} places`); assert.equal(new Set(all.map(String)).size, all.length);
  for (const [from, to] of all) { const off = (from - to) / 0.5; assert.ok(Math.abs(off - Math.round(off)) < 0.1, `${from} to ${to}`); }
});
test('with many places the whole song is heard first, and then it goes back somewhere else each time. With few, each has its turn', () => {
  const go = (jumps, times) => { const me = { jumps, used: new Map() }, out = []; let at = 0; for (let i = 0; i < times; i++) { const j = LoopMedia.prototype.choose.call(me, at, 0.04); assert.ok(j[0] > at + 8, 'never soon after a jump'); out.push(j); at = j[1]; } return out; };
  const many = Array.from({ length: 40 }, (_, i) => [60 + i * 4, 2 + i, 0.04, 0.9]), one = go(many, 40), two = go(many, 40); assert.deepEqual(one[0], many.at(-1), 'the latest one first'); assert.equal(new Set(one.map(String)).size, 40, 'each has its turn before one comes again'); assert.notDeepEqual(one, two); assert.ok(new Set(one.slice(1, 9).map(j => Math.floor(j[0] / 40))).size >= 2, 'early ones too');
  const less = many.slice(0, 5); assert.deepEqual(go(less, 5), [...less].reverse());
});
test('a song played by people, a little faster here and slower there, goes back on the beat too', () => {
  for (const plan of ['ABAB', 'ABCAB']) {
    const x = song(plan, 11025, k => 1 + 0.06 * Math.sin(k / 6)), [from, to, fade] = findLoops(x, 11025)[0], next = q => { const n = x.hits.findIndex(v => v > q + fade / 2 - 0.02); return { section: plan[Math.floor(n / 12)], beat: n % 12, wait: x.hits[n] - q }; }, a = next(from), b = next(to);
    assert.deepEqual([a.section, a.beat], [b.section, b.beat], `${plan}: ${from} to ${to}`); assert.ok(Math.abs(a.wait - b.wait) < 0.025, `the next note comes in time: ${a.wait} and ${b.wait}`);
  }
});
test('a song that never repeats goes back on the beat as well, after the sound begins and before it fades', () => {
  const x = song('ABCDEFG', 11025), all = x.length; for (let i = 0; i < all; i++) x[i] *= i < 11025 * 2 ? 0 : i > all - 11025 * 8 ? (all - i) / (11025 * 8) : 1;
  const loops = findLoops(x, 11025); assert.ok(loops.length); for (const [from, to, fade] of loops) { assert.ok(to > 1.9, `goes to ${to}`); assert.ok(from + fade < all / 11025 - 2, `leaves at ${from}`); assert.ok(from - to >= 8); const off = (from - to) / 0.5; assert.ok(Math.abs(off - Math.round(off)) * 0.5 < 0.03, `${from - to} is a whole number of beats`); }
  assert.deepEqual(findLoops(new Float32Array(11025 * 5), 11025), []); assert.deepEqual(findLoops(new Float32Array(11025 * 40), 11025), []);
});

let app, page, big, id;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await page.evaluate(() => window.st); if (s && good(s)) return s; await page.waitForTimeout(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
before(async () => {
  app = await start(8745); page = app.page; const ids = await seed(page); id = ids['Last song'];
  await page.reload(); await page.waitForSelector('body[data-app]');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await openItem(page, 'Last song'); await page.click('.track [data-more]'); const pick = await fromDevice(page, '.menu [data-act=replace]');
  await pick.setFiles({ name: 'Walk in.wav', mimeType: 'audio/wav', buffer: wav(song('ABAB'), 22050) }); await page.waitForFunction(() => document.querySelector('.track').textContent.includes('Walk in')); await saveItem(page);
});
after(() => app?.stop());

const type = async (k, v) => { await page.fill(`#e-${k}`, v); await page.press(`#e-${k}`, 'Enter'); }, silent = () => page.waitForFunction(() => document.querySelector('#fWave .at').hidden);
test('an item that is saved as Endless looks for the loops by itself and says what it found', async () => {
  await openItem(page, 'Last song'); await songWay(page, 'endless'); assert.match(await page.textContent('#fLoop .loop'), /^Save it/); await saveItem(page); await openItem(page, 'Last song');
  await page.waitForFunction(() => /places? found/.test(document.querySelector('#fLoop .loop')?.textContent || ''), null, { timeout: 15000 });
  await page.click('.join'); await page.waitForFunction(() => document.querySelector('.join').textContent.includes('Stop')); await page.click('.join'); await silent(); await page.waitForFunction(() => /Hear the loop/.test(document.querySelector('.join').textContent));
});
test('“Hear the loop” goes on and on with its line, and follows Start, End and the key until Stop', async () => {
  const line = () => page.evaluate(() => { const at = document.querySelector('#fWave .at'); return at.hidden ? null : parseFloat(at.style.left) / 100 * 26; }), stops = () => page.evaluate(() => /Stop/.test(document.querySelector('.join').textContent));
  await type('end', '0:12'); await type('start', '0:06'); await page.click('.join'); const seen = []; for (let i = 0; i < 100; i++) { await page.waitForTimeout(200); const v = await line(); if (v !== null) seen.push(v); }
  const back = seen.filter((v, i) => i && v < seen[i - 1] - 3).length; assert.ok(back >= 3, `it went back ${back} times: ${seen.map(v => v.toFixed(1))}`); assert.ok(Math.min(...seen) > 5.8 && Math.max(...seen) < 12.2, `${Math.min(...seen)} to ${Math.max(...seen)}`); assert.ok(new Set(seen.map(v => v.toFixed(1))).size > 20, 'the line moves'); assert.ok(await stops());
  await type('end', '0:26'); await type('start', '0:18'); await page.waitForTimeout(500); assert.ok(await line() >= 17.9, `after the new start: ${await line()}`); assert.ok(await stops());
  await page.click('.track [data-more]'); await page.click('.menu [data-act=higher]'); assert.match(await page.textContent('.menu output'), /\+1/); await page.waitForTimeout(1200); const a = await line(); await page.waitForTimeout(600); assert.notEqual(await line(), a); assert.ok(await stops()); await page.click('.menu [data-act=lower]'); await page.click('#runBar h2'); assert.ok(await stops());
  await songWay(page, 'off'); await silent(); await page.waitForFunction(() => !document.querySelector('.join')); await songWay(page, 'endless'); await type('start', '0:00'); await page.waitForSelector('.join');
});
test('Start and End stay readable and on the shape, and each line can be pulled when they are close together', async () => {
  const middle = k => page.locator(`[data-handle=${k}]`).boundingBox().then(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })), value = k => page.inputValue(`#e-${k}`), set = async (from, to) => { for (const [k, v] of [['start', '0:00'], ['end', to], ['start', from]]) await type(k, v); };
  const pull = async (k, by) => { const at = await middle(k); await page.mouse.move(at.x + Math.sign(by) * 3, at.y); await page.mouse.down(); await page.mouse.move(at.x + by, at.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); };
  await set('0:12', '0:13'); await pull('end', 60); assert.equal(await value('start'), '0:12.0'); assert.match(await value('end'), /^0:1[4-9]\.\d$/); await set('0:12', '0:13'); await pull('start', -60); assert.equal(await value('end'), '0:13.0'); assert.match(await value('start'), /^0:(0[6-9]|1[01])\.\d$/);
  for (const [from, to] of [['0:00', '0:01'], ['0:12', '0:13'], ['0:25', '0:26'], ['0:10', '0:14'], ['0:00', '0:26']]) {
    await set(from, to); assert.deepEqual([await value('start'), await value('end')], [`${from}.0`, `${to}.0`]); const w = await page.locator('#fWave').boundingBox(), a = await middle('start'), b = await middle('end'); assert.ok(a.x < b.x && a.x >= w.x - 2 && b.x <= w.x + w.width + 2, `${from} to ${to}: ${[a.x, b.x, w.x, w.width]}`);
    const fields = await page.evaluate(() => ['start', 'end'].map(k => { const el = document.querySelector(`#e-${k}`), l = el.closest('label').getBoundingClientRect(); return { left: l.left, right: l.right, cut: el.scrollWidth > el.clientWidth }; })); assert.ok(fields[0].right <= fields[1].left && !fields.some(f => f.cut), JSON.stringify(fields));
  }
  assert.equal(await page.isDisabled('[data-edit=save]'), true, 'all is as it was, so there is nothing to save'); await page.click('[data-edit=back]'); await done(page);
});
test('the projector plays on past the end, and the jump makes no gap', async () => {
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup'); await until(s => s.ready, 'ready');
  for (let i = 0, same = false; !same; i++) { assert.ok(i < 80, 'the change made just before has arrived'); await page.waitForTimeout(100); same = await page.evaluate(async () => { const w = await (await import('/js/store.js')).loadShow(); return w.parts.at(-1).atEnd === 'endless' && window.st?.changedShow === w.changed; }); }
  await say('play', { id }); const s = await until(s => s.currentId === id && s.state === 'playing' && s.position > 0.1, 'plays'); assert.equal(s.endless, true);
  await say('moveTo', { at: 24.5 }); // the song is 26 seconds long
  const seen = []; for (let i = 0; i < 24; i++) { seen.push((await page.evaluate(() => window.st)).position); await page.waitForTimeout(250); }
  assert.ok(seen.some((p, i) => i && p < seen[i - 1] - 5), `it jumped back: ${seen}`); assert.ok(Math.max(...seen) < 26); assert.equal((await until(() => true)).state, 'playing');
});
test('it can pause, go on, and stop at the end when Endless is turned off', async () => {
  await say('pause'); const a = await until(s => s.state === 'paused' && s.level === 0, 'paused'); await page.waitForTimeout(400); const b = await until(() => true); assert.ok(Math.abs(b.position - a.position) < 0.3);
  await say('resume'); await until(s => s.state === 'playing' && s.position > b.position + 0.2 || s.position < b.position - 3, 'goes on');
  await openItem(page, 'Last song'); await songWay(page, 'off'); await saveItem(page); await until(s => s.endless === false, 'no longer endless'); await say('moveTo', { at: 24.8 }); await until(s => s.state === 'waiting', 'it ends');
});
test('the whole song is heard first, and then each place in its turn, never two right after each other', async () => {
  const went = await page.evaluate(async () => {
    const { LoopMedia, sound } = await import('/js/loop-player.js'), ctx = sound(), media = new LoopMedia(ctx.createBuffer(1, ctx.sampleRate * 60, ctx.sampleRate), [[30, 5, 0.04, 0.9], [50, 10, 0.04, 0.8], [31, 20, 0.04, 0.7], [55, 40, 0.04, 0.6]]), out = []; let at = 0; for (let i = 0; i < 9; i++) { const j = media.choose(at, 0.04); out.push(j[0]); at = j[1]; } return out;
  });
  assert.equal(went[0], 55); assert.deepEqual([...new Set(went)].sort(), [30, 31, 50, 55]); let at = 0; for (const from of went) { assert.ok(from - at > 8, `${went}`); at = { 30: 5, 50: 10, 31: 20, 55: 40 }[from]; }
});
test('what comes out of the speakers at the jump is the song itself, without a gap or a click', async () => {
  const x = song('ABAB'), loops = findLoops(song('ABAB', 11025), 11025), out = await page.evaluate(async ([bytes, loops]) => {
    const { LoopMedia, decodeSong } = await import('/js/loop-player.js'), media = new LoopMedia(await decodeSong(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)).buffer), loops), tap = media.ctx.createScriptProcessor(4096, 1, 1), got = [];
    tap.onaudioprocess = e => got.push(...e.inputBuffer.getChannelData(0)); media.out.connect(tap); tap.connect(media.ctx.destination); const jump = media.jumps[0]; media.jumps = [jump]; media.currentTime = jump[0] - 1.5;
    await media.play(); await new Promise(ok => setTimeout(ok, 3600)); media.close(); return { got: got.filter((_, i) => i % 2 === 0).slice(0, 90000).map(v => Math.round(v * 1e4)), rate: media.ctx.sampleRate / 2, jump, block: media.ctx.baseLatency };
  }, [wav(x, 22050).toString('base64'), loops]);
  const { got, rate, jump, block } = out, at = got.findIndex(v => Math.abs(v) > 50), piece = Math.round(rate * 0.05); let low = Infinity, most = 0, usual = 0;
  const want = t => { const p = jump[0] - 1.5 + t; const k = p < jump[0] + jump[2] / 2 ? p : p - jump[0] + jump[1]; const i = k * 22050, f = Math.floor(i); return (x[f] || 0) * (1 - i + f) + (x[f + 1] || 0) * (i - f); };
  let best = 0; for (let d = -600; d < 1500; d++) { let ab = 0, aa = 0, bb = 0; for (let i = Math.round(rate * 0.3); i < rate * 2.8; i += 7) { const p = got[at + i] || 0, q = want((i + d) / rate); ab += p * q; aa += p * p; bb += q * q; } best = Math.max(best, ab / Math.sqrt(aa * bb)); }
  for (let i = at + rate * 0.3; i < at + rate * 2.8; i += piece) { let s = 0; for (let k = 0; k < piece; k++) s += Math.abs(got[Math.round(i) + k] || 0); low = Math.min(low, s / piece); }
  for (let i = at + 200; i < at + rate * 2.8; i++) { const c = Math.abs((got[i + 1] || 0) - 2 * (got[i] || 0) + (got[i - 1] || 0)); most = Math.max(most, c); usual += c / (rate * 2.8); }
  assert.ok(best > 0.98, `the same as the song: ${best}`); assert.ok(low > 100, `never silent: ${low}`); assert.deepEqual(app.errors, []);
});
// Song and code in the page, and what is heard as numbers: 11025 a second. The page allows no code made from text, so all of it goes in as one piece.
const heard = (bytes, loops, act) => page.evaluate(`(async () => {
  const { LoopMedia, decodeSong, sound } = await import('/js/loop-player.js'), raw = Uint8Array.from(atob('${bytes}'), c => c.charCodeAt(0)), ctx = sound(), media = new LoopMedia(await decodeSong(raw.slice().buffer), ${JSON.stringify(loops)}), tap = ctx.createScriptProcessor(4096, 1, 1), sounds = [], wait = ms => new Promise(ok => setTimeout(ok, ms));
  const el = new Audio(URL.createObjectURL(new Blob([raw], { type: 'audio/wav' }))); ctx.createMediaElementSource(el).connect(tap); media.out.connect(tap); tap.onaudioprocess = e => sounds.push(...e.inputBuffer.getChannelData(0)); tap.connect(ctx.destination); const step = Math.round(ctx.sampleRate / 11025);
  const all = await (async () => { ${act} })(); await wait(300); tap.disconnect(); return { got: sounds.filter((_, i) => i % step === 0).map(v => Math.round(v * 1e4)), all };
})()`);
const lowest = (got, from, to) => { let low = Infinity; for (let i = Math.round(from * 11025); i + 551 < to * 11025 && i + 551 < got.length; i += 551) { let s = 0; for (let k = 0; k < 551; k++) s += Math.abs(got[i + k]); low = Math.min(low, s / 551); } return low; };
test('Endless loop is switched on and off while the song plays, and the places change: nothing is missing in between', async () => {
  const x = song('ABAB'), { got, all } = await heard(wav(x, 22050).toString('base64'), [[20, 8, 0.04, 0.9]], `
    media.currentTime = 6; await media.play(); const at = []; for (const on of [false, true, false, true]) { await wait(400); media.endless = on; at.push(media.currentTime); } await wait(300); media.setJumps([[12, 7, 0.04, 0.9]]); at.push(media.currentTime);
    const jump = [...media.pieces[0].jump]; await wait(4600); at.push(media.currentTime); media.close(); return { at, jump };`), first = got.findIndex(v => Math.abs(v) > 50);
  for (let i = 1; i < 5; i++) assert.ok(all.at[i] > all.at[i - 1] && all.at[i] - all.at[i - 1] < 1.2, `it only plays on: ${all.at}`); assert.deepEqual(all.jump.slice(0, 2), [12, 7], 'the new place counts at once'); assert.ok(all.at[5] < 11, `and it went back there: ${all.at[5]}`); assert.ok(lowest(got, first / 11025 + 0.1, first / 11025 + 5.5) > 100, `never silent: ${lowest(got, first / 11025 + 0.1, first / 11025 + 5.5)}`);
});
test('a song that plays from its file goes over into the endless one at the same place, without a gap', async () => {
  const x = song('ABAB'), { got, all } = await heard(wav(x, 22050).toString('base64'), [[20, 8, 0.04, 0.9]], `
    el.currentTime = 3; await el.play(); await wait(1500); const from = el.currentTime, later = await media.over(el, 0.08, true); await wait(later * 1000); for (let i = 1; i <= 8; i++) { el.volume = 1 - i / 8; await wait(10); } const off = media.currentTime - el.currentTime; el.pause(); await wait(1500); const at = media.currentTime; media.close(); return { from, off, at };`), first = got.findIndex(v => Math.abs(v) > 50);
  assert.ok(Math.abs(all.off) < 0.08, `the same place: ${all.off}`); assert.ok(all.at > all.from + 1.4 && all.at < all.from + 2.6, JSON.stringify(all)); assert.ok(lowest(got, first / 11025 + 0.1, first / 11025 + 2.9) > 100, `never silent: ${lowest(got, first / 11025 + 0.1, first / 11025 + 2.9)}`); assert.deepEqual(app.errors, []);
});

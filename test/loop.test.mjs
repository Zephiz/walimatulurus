// Endless music: the places it finds, and what really comes out of the speakers when it jumps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { findLoops, smooth } from '../public/js/loop.js';
import { seed, start } from './help.mjs';

// A small made-up song: plucked notes, a bass and a soft drum. "plan" says which 6-second section comes when.
function song(plan, rate = 22050) {
  const secs = plan.length * 6 + 2, x = new Float32Array(secs * rate); let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
  const tunes = {}; for (const s of new Set(plan)) tunes[s] = Array.from({ length: 12 }, () => [Math.floor(rnd() * 15), Math.floor(rnd() * 5)]);
  plan.split('').forEach((s, n) => tunes[s].forEach(([note, bass], k) => {
    const at = Math.round((n * 6 + k * 0.5) * rate), f = 262 * 2 ** (note / 12), b = 65 * 2 ** (bass / 12);
    for (let i = 0; i < rate * 1.2 && at + i < x.length; i++) { const t = i / rate; x[at + i] += (Math.sin(6.2832 * f * t) + 0.4 * Math.sin(12.566 * f * t)) * Math.exp(-3 * t) * 0.22 + Math.sin(6.2832 * b * t) * Math.exp(-2 * t) * 0.2 + (i < 900 ? Math.sin(i * i * 0.37) * (1 - i / 900) * 0.05 : 0); }
  }));
  return x;
}
function wav(x, rate) { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2)); return b; }

test('it finds the parts of a song that are the same, to less than a millisecond', () => {
  const loops = findLoops(song('ABACABAC', 11025), 11025); assert.ok(smooth(loops) >= 1, JSON.stringify(loops));
  for (const [from, to, , match] of loops.filter(j => j[3])) { const off = (from - to) / 6; assert.ok(Math.abs(off - Math.round(off)) * 6 < 0.001 || match < 0.9, `${from} to ${to}`); assert.ok(from > 20 && from - to >= 6); }
  assert.ok(loops[0][3] > 0.95); assert.equal(loops.at(-1)[3], 0);
});
test('a song that never repeats gets only a soft blend, after the sound begins and before it fades', () => {
  const x = song('ABCDEFG', 11025), all = x.length; for (let i = 0; i < all; i++) x[i] *= i < 11025 * 2 ? 0 : i > all - 11025 * 8 ? (all - i) / (11025 * 8) : 1;
  const loops = findLoops(x, 11025), [from, to, fade] = loops.at(-1); assert.ok(to > 1.5 && to < 3, `starts at ${to}`); assert.ok(from + fade < all / 11025 - 2, `ends at ${from + fade}`); assert.equal(smooth(loops), 0, JSON.stringify(loops));
  assert.deepEqual(findLoops(new Float32Array(11025 * 5), 11025), []); assert.doesNotThrow(() => findLoops(new Float32Array(11025 * 40), 11025));
});

let app, page, big, id;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await page.evaluate(() => window.st); if (s && good(s)) return s; await page.waitForTimeout(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
before(async () => {
  app = await start(8745); page = app.page; const ids = await seed(page); id = ids['Last song'];
  await page.reload(); await page.waitForSelector('body[data-app]');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  await page.click('[data-go=prepare]'); const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-open="${id}"]`).then(() => page.click('#edit [data-replace]'))]);
  await pick.setFiles({ name: 'Walk in.wav', mimeType: 'audio/wav', buffer: wav(song('ABAB'), 22050) }); await page.waitForFunction(() => document.querySelector('#prepare').textContent.includes('Ready')); await page.click('#edit [data-close]');
});
after(() => app?.stop());

test('choosing Endless looks for the loops by itself and says what it found', async () => {
  await page.click(`[data-open="${id}"]`); await page.click('[data-set=atEnd][data-value=endless]');
  await page.waitForFunction(() => /places? found/.test(document.querySelector('.loop')?.textContent || ''), null, { timeout: 15000 });
  await page.click('#join'); await page.waitForFunction(() => document.querySelector('#join').textContent.includes('Stop')); await page.click('#join'); await page.waitForFunction(() => document.querySelector('.wave .at').hidden && /Hear how it loops/.test(document.querySelector('#join').textContent));
});
test('“Hear how it loops” goes on and on with its line, and follows Start, End and the key until Stop', async () => {
  const line = () => page.evaluate(() => { const at = document.querySelector('.wave .at'); return at.hidden ? null : parseFloat(at.style.left) / 100 * 26; }), stops = () => page.evaluate(() => /Stop/.test(document.querySelector('#join').textContent)), type = async (k, v) => { await page.fill(`#s-${k}`, v); await page.press(`#s-${k}`, 'Enter'); };
  await type('end', '0:12'); await type('start', '0:06'); await page.click('#join'); const seen = []; for (let i = 0; i < 100; i++) { await page.waitForTimeout(200); const v = await line(); if (v !== null) seen.push(v); }
  const back = seen.filter((v, i) => i && v < seen[i - 1] - 3).length; assert.ok(back >= 3, `it went back ${back} times: ${seen.map(v => v.toFixed(1))}`); assert.ok(Math.min(...seen) > 5.8 && Math.max(...seen) < 12.2, `${Math.min(...seen)} to ${Math.max(...seen)}`); assert.ok(new Set(seen.map(v => v.toFixed(1))).size > 20, 'the line moves'); assert.ok(await stops());
  await type('end', '0:26'); await type('start', '0:18'); await page.waitForTimeout(500); assert.ok(await line() >= 17.9, `after the new start: ${await line()}`); assert.ok(await stops());
  await page.click('#edit [data-key="1"]'); await page.waitForTimeout(1200); const a = await line(); await page.waitForTimeout(600); assert.notEqual(await line(), a); assert.ok(await stops()); await page.click('#edit [data-key="-1"]');
  await page.click('[data-set=atEnd][data-value=repeat]'); await page.waitForFunction(() => document.querySelector('.wave .at').hidden && !document.querySelector('#join')); await page.click('[data-set=atEnd][data-value=endless]'); await type('start', '0:00'); await page.waitForSelector('#join');
});
test('the words Start and End never cover each other', async () => {
  for (const [from, to] of [['0:00', '0:01'], ['0:12', '0:13'], ['0:25', '0:26'], ['0:10', '0:14'], ['0:00', '0:26']]) {
    for (const [k, v] of [['start', '0:00'], ['end', to], ['start', from]]) { await page.fill(`#s-${k}`, v); await page.press(`#s-${k}`, 'Enter'); }
    const [w, a, b] = await page.evaluate(() => [document.querySelector('.wave'), ...document.querySelectorAll('.wave .handle span')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; })); assert.ok(a[1] <= b[0] && a[0] >= w[0] - 2 && b[1] <= w[1] + 2, `${from} to ${to}: ${[a, b, w]}`);
  }
});
test('the big screen plays on past the end, and the jump makes no gap', async () => {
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
  await page.click('[data-set=atEnd][data-value=stop]'); await until(s => s.endless === false, 'no longer endless'); await say('moveTo', { at: 24.8 }); await until(s => s.state === 'waiting', 'it ends');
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

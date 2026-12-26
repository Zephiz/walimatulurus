// Downloads: several pieces and several files at once on fast internet, few on slow internet, and always the right file.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { film as id, go, net, other, third } from './slow.mjs';

let app, page, run; const song = n => String(n).repeat(16), songs = [1, 2, 3, 4].map(song);
before(async () => { ({ app, page, run } = await go(8905)); });
after(() => app?.stop());
const right = async (list, ext = 'mp4') => { for (const x of list) { const same = await page.evaluate(async ([id, ext]) => { const f = await S.getFile({ id, ext, size: 0 }); if (!f) return null; const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer()); return [f.size, ...new Uint8Array(h)].join(); }, [x, ext]); assert.equal(same, [net.files[`media/${x}`].length, ...createHash('sha256').update(net.files[`media/${x}`]).digest()].join(), x); } };
const calm = () => Object.assign(net, { rate: Infinity, far: 0, each: Infinity, breaks: null, cut: 0, down: false, most: 0 }), drop = list => page.evaluate(async list => { for (const [id, ext] of list) await S.dropFile({ id, ext }); }, list);

test('a big file far away comes in several pieces at once, much faster than one after the other', async () => {
  Object.assign(net, { far: 250, each: 3e6, most: 0 }); net.asked.length = 0; const size = net.files[`media/${id}`].length, t = Date.now(), r = await run([id]), took = (Date.now() - t) / 1000, alone = size / 3e6; assert.deepEqual(r.said, []); await right([id]);
  console.log(`# ${(size / 1e6).toFixed(1)} MB: ${took.toFixed(1)} s, one after the other at least ${alone.toFixed(1)} s, at most ${net.most} at once`); assert.ok(net.most >= 4 && net.most <= 6, `${net.most} at once`); assert.ok(took < alone * 0.65, `${took} s, not ${alone} s`);
});
test('several songs come at once, in the order of the list', async () => {
  calm(); Object.assign(net, { far: 400 }); net.asked.length = 0; const t = Date.now(), r = await run(songs), took = Date.now() - t; assert.deepEqual(r.said, []); await right(songs, 'mp3'); assert.deepEqual(net.asked.map(a => a.file), songs); assert.ok(net.most >= 2, `${net.most} at once`); console.log(`# 4 songs: ${took} ms`);
});
test('on slow internet at most two pieces at once, so that little is lost when it stops', async () => {
  calm(); await page.waitForTimeout(3100); net.rate = 400e3; net.asked.length = 0; const going = run([other], 'slow'); await page.waitForTimeout(6000); assert.ok(net.most <= 2, `${net.most} at once`); const here = await page.evaluate(id => slow.begun.get(id), other); await page.evaluate(() => slow.stop()); const r = await going; assert.ok(r.begun[other] > 0.4 * here, `kept ${r.begun[other]} of ${here}`); calm();
});
test('answers that break anywhere still give the right files', async () => {
  calm(); net.far = 20; let n = 7; net.breaks = () => { n = n * 48271 % 2147483647; return 200e3 + n % 3e6; }; const r = await run([other, third]); assert.deepEqual(r.said, []); assert.deepEqual(r.left.filter(x => /Other|Third/.test(x)), []); await right([other, third]); calm();
});
test('stopped in the middle, what is on the disk has no hole, and it goes on from there', async () => {
  await drop([[id, 'mp4']]); Object.assign(net, { far: 100, each: 1e6 }); const going = run([id], 'mid'); await page.waitForTimeout(3000); await page.evaluate(() => mid.stop()); const r = await going, kept = r.begun[id]; assert.ok(kept > 1e6, `kept ${kept}`); assert.deepEqual(r.said, []);
  const same = await page.evaluate(async id => { const d = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('wedding-show')).getDirectoryHandle('files'); for await (const [name, h] of d) if (name.startsWith(id) && name.endsWith('.part')) { const f = await h.getFile(); return [f.size, ...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].join(); } return null; }, id);
  assert.equal(same, [kept, ...createHash('sha256').update(net.files[`media/${id}`].subarray(0, kept)).digest()].join()); calm(); net.asked.length = 0; const again = await run([id]); assert.deepEqual(again.said, []); const early = net.asked.filter(a => a.file === id && a.from < kept - 1024 * 1024); assert.deepEqual(early, [], `only the rest, after ${kept}`); await right([id]);
});
test('a file that is gone doesn’t stop the ones beside it', async () => {
  await drop([[songs[0], 'mp3'], [songs[1], 'mp3'], [songs[2], 'mp3']]); net.far = 200; net.gone.add(songs[1]); const r = await run(songs.slice(0, 3)); net.gone.clear(); assert.equal(r.said.length, 1); assert.match(r.said[0], /Song 2.*online/); await right([songs[0], songs[2]], 'mp3'); calm();
});
test('no errors along the way', () => assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416)/.test(e)), []));

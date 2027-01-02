// Two laptops play one show together, and something goes wrong: no internet, a laptop that sleeps, a film that loads, a window that somebody closes. In all of this the picture on the projector never jumps and nothing stops.
// A: the laptop that began, with the speakers. B: the one that has the cable of the projector now. P: a phone. They run in a small world of their own, see world/world.mjs.
import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { test } from 'node:test'; import vm from 'node:vm';
if (!vm.SourceTextModule) process.exit(spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', import.meta.filename], { stdio: 'inherit' }).status ?? 1);
const { diffShow, emptyShow } = await import('../public/js/logic.js'), { Machine, errors, fill, guest, now, page, putRoom, remote, roomHas, run, sounds, world } = await import('./world/world.mjs'), { jumps: places, makeShow } = await import('./world/show.mjs'), { apart, watch } = await import('./world/watch.mjs');

// A plays, the cable goes from A to B, and the window of B opens and plays along. off: Remote control is off. filled: somebody clicked, or B was set up for it.
async function two({ item = 'itemfilm', plays = 15000, off = false, filled = true, show = makeShow(), sound = true } = {}) {
  const all = Object.keys(show.files), log = []; await world(); putRoom(show); const A = new Machine('laptopA', { files: all }), B = new Machine('laptopB', { files: all, offset: 1730, sound }), P = new Machine('phoneP', { agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', offset: -900 }); for (const m of [A, B]) m.show = m.onlineShow = structuredClone(show); B.copy = structuredClone(show); A.extended = true; if (off) A.local.set('phones', 'off');
  await page(A); const a = await guest(A), p = await remote(P); await run(500); fill(a); await run(1500); watch(a, log, { quiet: true }); A.order('play', { id: item }); await run(plays); A.plug(false); await run(1500); B.extended = true; const pb = await remote(B); await run(1500); const b = await guest(B, 'along=dev-laptopA'); await run(400); if (filled) fill(b); await run(300); watch(b, log, { quiet: true }); await run(6000);
  const w = { A, B, a, b, p, pb, log, say: (order, more) => p.link.say(order, more), jumps: (x, from = 0) => log.filter(l => l.win === x.name && l.t > from && /^JUMP/.test(l.text)).map(l => l.text), get phone() { return p.link.box?.who?.name || null; } }; return w;
}
// What one of them shows now.
const is = x => { const w = x.peek(), s = w.player.on; return { does: w.along ? 'along' : 'leads', state: w.player.state, item: s?.part.id ?? null, at: w.player.position(), volume: w.player.master, moves: !!s && !s.media.paused && s.media.playbackRate > 0.9 }; };
const heard = x => sounds(x).map(s => s.id), together = (w, most = 0.05) => { const d = apart(w.a, w.b); assert.ok(typeof d === 'number' && Math.abs(d) <= most, `apart: ${d}`); }, fine = () => assert.deepEqual(errors, []);

test('an online room without a show gets the whole one from the first laptop, and never only a piece of it', async () => {
  const show = makeShow(), all = Object.keys(show.files), A = new Machine('laptopA', { files: all }), P = new Machine('phoneP'); await world(); A.show = structuredClone(show); A.onlineShow = structuredClone(show); // this laptop has seen an online copy before
  const p = await remote(P); await run(1500); p.link.room.send({ order: 'edit', n: 'x', id: show.id, diff: { top: {}, parts: { [show.parts[0].id]: { ...show.parts[0], name: 'Only this one' } }, gone: [], files: {}, noFiles: [], marks: {} } }); await run(1500); assert.equal(roomHas(), null);
  await page(A); await run(4000); const there = roomHas(); assert.deepEqual(there.parts.map(x => x.name), show.parts.map(x => x.name)); assert.deepEqual(Object.keys(there.files).sort(), all.sort()); assert.equal(A.show.parts.length, show.parts.length); fine();
});
test('a new device that begins a show in an empty room takes nothing away from a laptop that has one', async () => {
  const show = makeShow(), all = Object.keys(show.files), A = new Machine('laptopA', { files: all }), P = new Machine('phoneP'); await world(); A.show = structuredClone(show); A.onlineShow = structuredClone(show); const p = await remote(P); await run(1500);
  const begin = (n, change) => { const was = emptyShow(), is = structuredClone(was); change(is); p.link.room.send({ order: 'edit', n, id: was.id, diff: diffShow(was, is), whole: true }); }; begin('x', s => { s.lock = true; }); await run(1500); assert.equal(roomHas(), null, 'a press on Lock is no show');
  begin('y', s => s.parts.push({ ...structuredClone(show.parts[0]), id: 'itemnew', name: 'From the new phone' })); await run(1500); assert.equal(roomHas().parts.length, 1); await page(A); await run(4000);
  for (const s of [roomHas(), A.show]) { assert.deepEqual(s.parts.map(x => x.name).sort(), [...show.parts.map(x => x.name), 'From the new phone'].sort()); assert.deepEqual(Object.keys(s.files).sort(), all.sort()); } fine();
});
test('the cable moves while a film is on: both are in time, and when the first laptop closes, the other one goes on without a jump', async () => {
  const w = await two(), from = now(); together(w); assert.equal(w.phone, 'laptopA'); w.a.close(); await run(8000); const b = is(w.b); assert.deepEqual([b.does, b.state, b.item, b.moves], ['leads', 'playing', 'itemfilm', true]); assert.deepEqual(w.jumps(w.b, from), []); assert.equal(w.phone, 'laptopB'); fine();
});
test('a window that takes a moment to close says goodbye once, so the other laptop leads at once and nobody thinks that the first one is lost', async () => {
  for (const takes of [0, 20, 300, 900]) { const w = await two(), from = now(); w.a.close(takes); await run(1000); assert.deepEqual([is(w.b).does, w.b.peek().alone, is(w.b).moves], ['leads', null, true], `${takes} ms`); await run(6000); assert.deepEqual([w.phone, w.b.peek().alone], ['laptopB', null]); assert.deepEqual(w.jumps(w.b, from), []); fine(); }
});
test('without internet on the first laptop, what was pressed for the projector stays, whatever somebody presses on the other one', async () => {
  const w = await two(); w.A.offline(); await run(13000); w.say('play', { id: 'itemfil2' }); await run(5000); w.A.order('pause'); await run(1000); for (let i = 15; i >= 0; i--) { w.A.order('master', { value: i * 0.05 }); await run(60); }
  await run(20000); const from = now(); w.A.back(); await run(10000); const b = is(w.b); assert.deepEqual([b.does, b.state, b.item, b.volume], ['leads', 'playing', 'itemfil2', 0.8]); assert.deepEqual(w.jumps(w.b, from), []); assert.equal(is(w.a).item, 'itemfil2'); together(w); fine();
});
test('a step of the volume on the phone doesn’t outweigh the next film that somebody started on the first laptop', async () => {
  const w = await two(); w.A.offline(); await run(13000); w.say('master', { value: 0.6 }); await run(6000); w.A.order('play', { id: 'itemfil2' }); await run(9000); w.A.back(); await run(8000); assert.equal(is(w.a).does, 'leads'); assert.deepEqual([is(w.a).item, is(w.b).item], ['itemfil2', 'itemfil2']); assert.deepEqual(w.jumps(w.a), []); together(w); fine();
});
test('a projector that was opened on the second laptop meanwhile keeps its film when the first one is back', async () => {
  const show = makeShow(), all = Object.keys(show.files); await world(); putRoom(show); const A = new Machine('laptopA', { files: all }), B = new Machine('laptopB', { files: all, offset: 1730 }); for (const m of [A, B]) m.show = m.onlineShow = structuredClone(show); A.extended = B.extended = true;
  await page(A); const a = await guest(A), pb = await remote(B); await run(500); fill(a); await run(1500); for (const id of ['itemsong', 'itemtwo1', 'itemfilm']) { A.order('play', { id }); await run(6000); } const { of } = pb.link.status.one; A.offline(); await run(12000);
  const b = await guest(B, `of=${of}`); await run(500); fill(b); await run(1500); B.order('play', { id: 'itemfil2' }); await run(20000); A.back(); await run(8000); assert.deepEqual([is(b).does, is(b).item], ['leads', 'itemfil2']); assert.ok(is(b).at > 24); assert.deepEqual([is(a).does, is(a).item], ['along', 'itemfil2']); fine();
});
test('with Remote control off, two laptops come together again after a gap, unless somebody used the second one', async () => {
  for (const how of ['silent', 'cut']) { const w = await two({ off: true, item: 'itemsong' }); w.A.offline(how); await run(how === 'cut' ? 5000 : 15000); assert.equal(is(w.b).does, 'leads'); w.B.order('master', { value: 0.7 }); w.A.back(); await run(15000); assert.deepEqual([is(w.a).does, is(w.b).does], ['leads', 'along']); together(w); fine(); }
  const w = await two({ off: true }); w.A.offline(); await run(12000); w.B.order('play', { id: 'itemfil2' }); await run(3000); w.A.back(); await run(12000); assert.deepEqual([is(w.a).item, is(w.b).item], ['itemfilm', 'itemfil2']);
});
test('a window that never heard the first laptop begins where the show was, also when it was closed once more in between', async () => {
  const show = makeShow(), all = Object.keys(show.files); await world(); putRoom(show); const B = new Machine('laptopB', { files: all }); B.show = B.onlineShow = structuredClone(show); B.copy = structuredClone(show); B.extended = true;
  B.local.set('where', JSON.stringify({ on: { id: 'itemfilm', at: 36, name: 'x' }, nextId: 'itemsong', plan: null, run: 'reception', lasts: {}, lastId: 'itemtwo1', doneIds: ['itemshrt', 'itemtwo1'], times: null, master: 0.6, lent: [], when: Date.UTC(2027, 0, 2, 11, 59, 50), show: show.id }));
  const one = await guest(B, 'along=dev-laptopA'); await run(400); fill(one); await run(4000); one.events.dispatchEvent(new Event('beforeunload')); one.close(); await run(1000); const b = await guest(B, 'along=dev-laptopA&of=the-show'); await run(400); fill(b); await run(14000);
  const w = b.peek(), s = w.player.status(); assert.ok(!w.along, 'it goes on alone'); assert.equal(w.one.of, 'the-show', 'the phones go along'); assert.deepEqual([s.nextId, s.from?.at, `${s.doneIds}`, s.master], ['itemfilm', 36, 'itemshrt,itemtwo1', 0.6]); fine();
});
test('the first laptop sleeps for a while: the film on the projector goes on and never jumps', async () => {
  for (const [ms, how] of [[3500, 'cut'], [5000, 'cut'], [5000, null], [12000, null], [20000, null]]) { const w = await two(), from = now(); w.A.sleep(); if (how) w.A.offline(how); await run(ms); if (how) w.A.back(); w.A.wake(); await run(9000); assert.deepEqual(w.jumps(w.b, from), [], `${ms} ms ${how}`); assert.equal(is(w.b).does, 'leads'); together(w); fine(); }
});
test('a film that somebody moved back on the first laptop during a gap is no sleep: both are there', async () => {
  const w = await two(); w.A.offline(); await run(3000); w.A.order('moveTo', { at: 10 }); await run(3000); w.A.back(); await run(8000); assert.equal(is(w.a).does, 'leads'); assert.ok(is(w.a).at < 25); assert.deepEqual(w.jumps(w.a).length, 1); together(w); fine();
});
test('an endless song that goes back during a gap is no sleep either: the laptop with the speakers never jumps', async () => {
  const show = makeShow(); show.files.loopa1.jumps = [[60, 20, 0.5, 0.9]]; const w = await two({ show, item: 'itemloop', plays: 30000 }); while (is(w.a).at < 57.5) await run(100); const from = now(); w.A.offline(); await run(5000); w.A.back(); await run(8000); assert.equal(is(w.a).does, 'leads'); assert.equal(w.jumps(w.a, from).length, 1, 'only the song itself'); together(w, 0.3); fine();
});
test('an endless song goes back at the same places on both laptops', async () => {
  const show = makeShow(); show.files.loopa1.jumps = places(20); const w = await two({ show, item: 'itemloop' }), from = now(); await run(300000); const [a, b] = [w.jumps(w.a, from), w.jumps(w.b, from)]; assert.ok(a.length > 2); assert.equal(b.length, a.length); together(w, 0.3); fine();
});
test('a film that loads on the first laptop waits on the other one, and goes on with it or without it', async () => {
  const stall = w => { const m = w.a.peek().player.on.media; m.base(); m.runs = false; return () => { m.from = w.A.awake; m.go(); }; };
  for (const ms of [2000, 5000, 12000]) { const w = await two(), from = now(), on = stall(w); await run(ms); if (ms > 3000) assert.equal(is(w.b).moves, false, 'it waits'); on(); await run(6000); assert.deepEqual(w.jumps(w.b, from), [], `${ms} ms`); assert.equal(is(w.b).moves, true); together(w); fine(); }
  for (const gone of [w => w.a.close(), w => w.A.offline('cut'), w => w.A.offline()]) { const w = await two(); stall(w); await run(5000); const { at } = is(w.b); gone(w); await run(15000); const b = is(w.b); assert.deepEqual([b.does, b.state, b.moves], ['leads', 'playing', true]); assert.ok(b.at > at + 3); fine(); }
});
test('what is paused on the first laptop is neither seen nor heard when the cable comes', async () => {
  const show = makeShow(), all = Object.keys(show.files); await world(); putRoom(show); const A = new Machine('laptopA', { files: all }), B = new Machine('laptopB', { files: all, offset: 1730 }); for (const m of [A, B]) m.show = m.onlineShow = structuredClone(show); B.copy = structuredClone(show); A.extended = true;
  await page(A); const a = await guest(A); await remote(B); await run(500); fill(a); await run(1500); A.order('play', { id: 'itemfilm' }); await run(9000); A.order('pause'); await run(8000); assert.equal(a.peek().player.black, true); A.plug(false); await run(300); B.extended = true; const b = await guest(B, 'along=dev-laptopA'); let loud = 0, seen = false;
  for (let i = 0; i < 300; i++) { await run(20); if (i === 20) fill(b); const p = b.peek()?.player, s = p?.on; if (!s) continue; if (heard(b).includes('filma1')) loud++; if (s.box.classList.contains('on') && !p.black) seen = true; } assert.equal(loud, 0); assert.equal(seen, false); assert.equal(is(b).state, 'paused'); assert.ok(Math.abs(is(a).at - is(b).at) < 0.3); fine();
});
test('the cable is back in the first laptop: its window can be closed and opened again, and the small one on the other laptop does nothing by itself', async () => {
  for (const gap of [300, 1000, 4000, 0]) {
    const w = await two({ item: 'itemsong' }); w.B.plug(false); await run(400); w.A.plug(true); await run(300); fill(w.a); await run(4000); w.a.close(); await run(gap || 10000); if (!gap) { assert.deepEqual(heard(w.b), []); assert.equal(is(w.b).does, 'along'); continue; }
    w.a = await guest(w.A); await run(300); fill(w.a); await run(6000); assert.deepEqual([is(w.a).does, is(w.b).does, w.phone], ['leads', 'along', 'laptopA'], `${gap} ms`); w.say('play', { id: 'itemfilm' }); await run(4000); assert.equal(is(w.a).item, 'itemfilm'); fine();
  }
});
test('the first laptop is closed before anybody has clicked on the other one: it is heard as soon as its browser allows it, and says what is missing until then', async () => {
  const w = await two({ item: 'itemsong', filled: false }); assert.deepEqual(heard(w.b), []); w.a.close(); await run(6000); assert.deepEqual([is(w.b).does, heard(w.b)], ['leads', ['songa1']]); fill(w.b); await run(3000); w.B.order('play', { id: 'itemfilm' }); await run(6000); assert.deepEqual(heard(w.b), ['filma1']); fine();
  const x = await two({ item: 'itemsong', filled: false, sound: false }); x.a.close(); await run(6000); fill(x.b); await run(3000); x.B.order('play', { id: 'itemfilm' }); await run(6000); assert.deepEqual([is(x.b).item, is(x.b).moves, heard(x.b), x.b.peek().stuck], ['itemfilm', true, [], 'sound']); x.b.soundOn = true; x.b.events.dispatchEvent(new Event('pointerdown')); await run(3000); assert.deepEqual([heard(x.b), x.b.peek().stuck], [['filma1'], '']); fine();
});

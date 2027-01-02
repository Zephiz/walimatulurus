// The line of a remote device to the laptops: which one it controls, what it may do, and what happens with a press while the show goes over to another laptop.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

const kept = new Map(); Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile', maxTouchPoints: 5 }, configurable: true });
Object.assign(globalThis, { addEventListener() {}, location: new URL('https://show.test/'), screen: { width: 360, height: 760 }, document: { addEventListener() {}, visibilityState: 'visible', cookie: '' }, localStorage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }, WebSocket: class { readyState = 0; send() {} close() {} } });
const { RemoteLink } = await import('../public/js/remote-link.js'), { RemoteState } = await import('../public/js/remote.js'), { Along } = await import('../public/js/along.js'), { calm, emptyShow, leads, newPart } = await import('../public/js/logic.js'), { me } = await import('../public/js/me.js'), wait = ms => new Promise(ok => setTimeout(ok, ms)), links = []; after(() => links.forEach(x => x.end()));
// A phone. sent: what it sent to which laptop.
function phone() {
  const link = new RemoteLink(false), sent = []; links.push(link); Object.assign(link.room, { open: true, heard: Date.now(), send: m => { if (!link.room.open) return false; if (!['hello', 'watch'].includes(m.order)) sent.push(`${m.order} ${m.laptop}`); return true; } }); const turns = () => link.room.dispatchEvent(new Event('change')); turns();
  const says = (laptop, name, state, more = {}) => link.take({ type: 'state', laptop, who: { id: `mark of ${name}`, name }, status: state && { ready: true, state, currentId: 'x', position: 1, length: 90, one: { of: `show of ${name}`, id: name, n: 0, took: 0 }, ...more.status }, allowed: more.allowed ?? true, off: more.off || [], along: more.along || [], stamp: Date.now() });
  return { link, sent, says, turns, away: on => { link.room.open = !on; turns(); }, get name() { return link.box?.who.name ?? null; } };
}

test('it begins with the laptop that plays. A moment without its line changes nothing later, also when another one plays then', async () => {
  const p = phone(); p.says('1', 'A', 'waiting'); p.says('2', 'B', 'playing'); assert.equal(p.name, 'B'); p.link.choose('1'); assert.equal(p.name, 'A'); p.link.pressedAt = 0; await wait(5);
  p.away(true); await wait(20); p.away(false); p.says('2', 'B', 'playing'); p.says('1', 'A', 'waiting'); assert.equal(p.name, 'A');
  p.link.take({ type: 'gone', laptop: '1' }); assert.equal(p.name, null, 'a press that was meant for one projector never reaches another one'); p.says('7', 'A', 'waiting'); assert.equal(p.name, 'A', 'it came back with another number');
});
test('a phone that is switched off stays switched off while its laptop is away, also while it plays by itself, until somebody chooses another one', async () => {
  const p = phone(); p.says('1', 'A', 'playing', { off: [me.id] }); p.says('2', 'B', 'waiting'); assert.equal(p.link.barred, true); p.link.take({ type: 'gone', laptop: '1' }); assert.equal(p.name, null); assert.equal(p.link.barred, true); assert.match(p.link.outWords, /switched off/);
  p.link.own = {}; assert.equal(p.link.barred, true); p.link.own = null; p.link.choose('2'); assert.equal(p.link.barred, false); p.says('1', 'A', 'playing', { off: [me.id] }); assert.equal(p.name, 'B'); p.link.choose('1'); assert.equal(p.link.barred, true);
});
test('what is pressed while the show goes over to another laptop arrives there, in the same order', async () => {
  const p = phone(), one = { of: 'the show', id: 'A', n: 0, took: 0 }; p.says('1', 'A', 'playing', { status: { one }, along: [{ id: 'mark of B', name: 'B', full: true }] }); p.link.say('pause'); assert.deepEqual(p.sent, ['pause 1']); p.says('1', 'A', 'paused', { status: { one }, along: [{ id: 'mark of B', name: 'B', full: true }] });
  p.link.take({ type: 'gone', laptop: '1' }); assert.equal(p.name, 'A', 'for a moment everything stays as it was'); p.link.say('resume'); p.link.say('master'); assert.equal(p.sent.length, 1); assert.equal(p.link.sent.failed, false);
  p.says('2', 'B', 'paused', { status: { one: { ...one, id: 'B', took: 5 } } }); assert.equal(p.name, 'B'); assert.deepEqual(p.sent, ['pause 1', 'resume 2', 'master 2']);
});
test('when nobody goes on with it, the phone says that the press didn’t arrive', async () => {
  const p = phone(), one = { of: 'the show', id: 'A', n: 0, took: 0 }; p.says('1', 'A', 'playing', { status: { one }, along: [{ id: 'mark of B', name: 'B', full: true }] }); p.link.take({ type: 'gone', laptop: '1' }); p.link.say('pause'); p.link.box.moves -= 5000; p.link.pick(); assert.equal(p.name, null); assert.equal(p.link.sent.failed, true); assert.deepEqual(p.sent, []);
});
test('a phone that plays by itself goes back to no laptop that it followed before', async () => {
  const p = phone(); p.says('1', 'A', 'waiting'); p.link.own = {}; p.link.follows = p.link.of = null; p.says('1', 'A', 'waiting'); assert.equal(p.link.follows, null); p.link.take({ type: 'gone', laptop: '1' }); p.says('2', 'B', 'playing'); assert.equal(p.name, 'B');
});
// What the window of a laptop that plays along sends to the one that leads, when somebody presses a key or a clicker there.
const along = status => { const sent = [], a = Object.assign(Object.create(Along.prototype), { link: { status, position: 0, statusAt: 0, order: (order, extra) => { sent.push(JSON.stringify([order, extra])); } }, player: { lent: new Map() }, was: null, chose: -9999, theirs: -9999 }); return { a, sent, hears: s => { a.link.status = { state: 'playing', currentId: '1', position: 1, lent: [], doneIds: [], lasts: {}, ...s }; a.hears(a.link.status); } }; };
test('Next on the laptop that plays along means the same as on the other one: first it chooses, then it plays, and one that somebody else has just chosen stays', () => {
  const x = along(null); x.hears({ nextId: '2', chosen: false }); x.a.press('next'); assert.equal(x.sent.pop(), '["next",{"id":"2","go":false}]'); x.hears({ nextId: '2', chosen: true }); x.a.press('next'); assert.equal(x.sent.pop(), '["next",{"id":"2","go":true}]');
  const y = along(null); y.hears({ nextId: '2', chosen: false }); y.hears({ nextId: '2', chosen: true }); y.a.press('next'); assert.deepEqual(y.sent, [], 'pressed on a phone a moment ago'); y.a.theirs -= 2500; y.hears({ nextId: '4', chosen: true }); y.a.press('next'); assert.deepEqual(y.sent, [], 'and then somebody took another one'); y.a.theirs -= 2500; y.a.press('next'); assert.equal(y.sent.pop(), '["next",{"id":"4","go":true}]');
});
test('while nothing is on, Next starts what stands ready there, and a late Space does nothing', () => {
  const x = along(null); x.hears({ state: 'waiting', nextId: '3', chosen: false, justEnded: true }); x.a.press('space'); assert.deepEqual(x.sent, []); x.a.press('next'); assert.equal(x.sent.pop(), '["next",{}]', 'the laptop that leads knows itself whether it is too early'); x.hears({ state: 'waiting', nextId: '3', chosen: false }); x.a.press('space'); assert.equal(x.sent.pop(), '["play",{"id":"3"}]');
});
test('a change that went into a dead line counts as not saved, and says so as soon as the line is known to be gone', () => {
  const p = phone(), state = new RemoteState(p.link), show = emptyShow(); state.look = async () => {}; state.arrive(show); clearTimeout(state.copying); assert.equal(state.unsaved, false); state.show.autoplay = true; state.save(); assert.equal(state.saveError, null, 'it was sent'); assert.equal(state.unsaved, true);
  p.away(true); assert.match(state.saveError, /isn’t saved yet/); p.away(false); assert.equal(state.saveError, null); const now = structuredClone(state.show); state.arrive(now, 1); clearTimeout(state.copying); assert.equal(state.unsaved, false); clearTimeout(state.timer);
});
test('while nothing is online, a change on a phone that knows the show waits for a laptop, and a phone that begins a new show sends it', () => {
  const p = phone(), state = new RemoteState(p.link), show = emptyShow(); show.parts = [newPart('music', 'One')]; state.look = async () => {}; state.base = structuredClone(show); state.show = structuredClone(show); state.arrive(null); clearTimeout(state.copying); state.show.parts[0].name = 'Two'; state.save(); assert.match(state.saveError, /isn’t saved yet/); assert.deepEqual(p.sent, []);
  state.arrive(structuredClone(show)); clearTimeout(state.copying); assert.equal(state.show.parts[0].name, 'Two'); state.save(); assert.equal(state.saveError, null); assert.equal(p.sent.length, 1); clearTimeout(state.timer);
  const q = phone(), fresh = new RemoteState(q.link); fresh.look = async () => {}; fresh.arrive(null); clearTimeout(fresh.copying); fresh.show.parts.push(newPart('music', 'First')); fresh.save(); assert.equal(fresh.saveError, null); assert.equal(q.sent.length, 1); clearTimeout(fresh.timer);
});
test('two laptops that both lead the same show after a gap: the one that took it over keeps it only when it was used since then, or when the other one was asleep', () => {
  const was = { of: 'x', id: 'A', n: 5, took: 0, split: 0 }, took = { of: 'x', id: 'B', n: 5, took: 1, split: 5 }, who = (a, b) => { assert.notEqual(leads(a, b), leads(b, a), 'both come to the same answer'); return leads(a, b) ? a.id : b.id; };
  assert.equal(who(was, took), 'A', 'nobody pressed anything'); assert.equal(who({ ...was, n: 9 }, took), 'A', 'only there'); assert.equal(who({ ...was, n: 30 }, { ...took, n: 6 }), 'B', 'guests saw what was pressed here'); assert.equal(who({ ...was, n: -1 }, took), 'B', 'it was asleep');
  assert.equal(who(was, { of: 'x', id: 'B', n: 0, took: 1, split: 0 }), 'A'); assert.equal(who(was, { of: 'x', id: 'B', n: 1, took: 1, split: 0 }), 'B', 'a projector that was opened meanwhile'); assert.equal(who({ ...took, id: 'C' }, took), 'B', 'two that took it over together');
  assert.equal(who({ ...was, n: 6 }, { ...took, n: 5.0003 }), 'A', 'a step of the volume counts less than anything else'); assert.equal(who({ ...was, n: 5.0016 }, { ...took, n: 6 }), 'B'); assert.equal(who(was, { ...took, n: 5.0001 }), 'B', 'but more than nothing');
  assert.equal(calm(was, took), true); assert.equal(calm({ ...was, n: 5.0016 }, took), true); assert.equal(calm({ ...was, n: 6 }, { ...took, n: 6 }), false); assert.equal(calm({ ...was, n: -1 }, took), true);
});

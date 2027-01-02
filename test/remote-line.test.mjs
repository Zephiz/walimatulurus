// The line of a remote device to the laptops: which one it controls, what it may do, and what happens with a press while the show goes over to another laptop.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

const kept = new Map(); Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 (Linux; Android 15) Mobile', maxTouchPoints: 5 }, configurable: true });
Object.assign(globalThis, { addEventListener() {}, location: new URL('https://show.test/'), screen: { width: 360, height: 760 }, document: { addEventListener() {}, visibilityState: 'visible', cookie: '' }, localStorage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }, WebSocket: class { readyState = 0; send() {} close() {} } });
const { RemoteLink } = await import('../public/js/remote-link.js'), { me } = await import('../public/js/me.js'), wait = ms => new Promise(ok => setTimeout(ok, ms)), links = []; after(() => links.forEach(x => x.end()));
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
test('a phone that is switched off stays switched off while its laptop is away, until somebody chooses another one or lets it play by itself', async () => {
  const p = phone(); p.says('1', 'A', 'playing', { off: [me.id] }); p.says('2', 'B', 'waiting'); assert.equal(p.link.barred, true); p.link.take({ type: 'gone', laptop: '1' }); assert.equal(p.name, null); assert.equal(p.link.barred, true); assert.match(p.link.outWords, /switched off/);
  p.link.own = {}; assert.equal(p.link.barred, false); p.link.own = null; p.link.choose('2'); assert.equal(p.link.barred, false); p.says('1', 'A', 'playing', { off: [me.id] }); assert.equal(p.name, 'B'); p.link.choose('1'); assert.equal(p.link.barred, true);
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

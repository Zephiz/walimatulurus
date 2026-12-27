// An item starts late or early, and the planned times after it move along when somebody says so. No browser is needed for this part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answered, asks, elsewhere, forgotten, lateBy, lateWords, moved, original, started, timeNow, timesOf } from '../public/js/late.js';

const at = (h, m, day = 1) => new Date(2027, 0, day, h, m, 30), parts = [['a', '19:15'], ['b', '20:00'], ['x', null], ['c', '20:05'], ['d', '20:20'], ['e', '20:45']].map(([id, time]) => ({ id, time }));
const play = (t, id, h, m, day, list = parts) => started(list, t, id, at(h, m, day)), say = (t, move, now = at(20, 13), list = parts) => answered(list, t, { ...t.ask, move }, now), times = t => parts.map(p => timeNow(p, t));

test('more than 10 minutes late asks, 10 minutes or less doesn’t', () => {
  let t = play(null, 'a', 19, 15); assert.equal(t.ask, null); t = play(t, 'b', 20, 10); assert.equal(t.ask, null);
  t = play(play(null, 'a', 19, 15), 'b', 20, 11); assert.deepEqual(t.ask, { id: 'b', by: 11, from: '20:00' }); assert.equal(asks(parts, t).by, 11); assert.equal(lateWords(11), '11 min late'); assert.deepEqual(times(t), ['19:15', '20:00', null, '20:05', '20:20', '20:45'], 'nothing moves by itself');
});
test('Move: every time after it moves by the same, and the one that is on stays', () => {
  const t = say(play(play(null, 'a', 19, 15), 'b', 20, 12), true); assert.deepEqual(times(t), ['19:15', '20:00', null, '20:17', '20:32', '20:57']); assert.equal(t.ask, null); assert.equal(moved(parts, t), '12 min later');
  assert.equal(play(t, 'c', 20, 17).ask, null, 'the next one is in time now'); assert.equal(play(t, 'b', 20, 24).ask, null, 'the same one from the beginning asks nothing');
  const u = say(play(t, 'c', 20, 30), true, at(20, 31)); assert.deepEqual(times(u), ['19:15', '20:00', null, '20:17', '20:45', '21:10']); assert.equal(moved(parts, u), '25 min later');
  const o = original(u, at(20, 32)); assert.deepEqual(times(o), parts.map(p => p.time)); assert.equal(moved(parts, o), ''); assert.ok(play(o, 'd', 20, 40).ask, 'and later it asks again');
});
test('Keep: it asks again only when it gets more than 10 minutes worse', () => {
  let t = say(play(play(null, 'a', 19, 15), 'b', 20, 12), false); assert.equal(t.ask, null); assert.deepEqual(times(t), parts.map(p => p.time)); t = play(t, 'c', 20, 18); assert.equal(t.ask, null); t = play(t, 'd', 20, 43); assert.equal(t.ask.by, 23);
  t = say(play(play(null, 'a', 19, 15), 'b', 20, 12), false); t = play(t, 'c', 20, 6); t = play(t, 'd', 20, 32); assert.equal(t.ask.by, 12, 'in time in between, so it is new again');
  t = say(play(play(null, 'a', 19, 15), 'b', 20, 40), false); t = play(t, 'c', 20, 20); assert.equal(t.ask, null, 'better than it was'); assert.equal(play(t, 'd', 20, 50).ask.by, 30, 'and worse again');
});
test('early works the same way, but only for the one whose turn it is', () => {
  let t = play(play(null, 'a', 19, 15), 'b', 19, 45); assert.equal(t.ask.by, -15); assert.equal(lateWords(-15), '15 min early'); t = say(t, true, at(19, 46)); assert.deepEqual(times(t), ['19:15', '20:00', null, '19:50', '20:05', '20:30']); assert.equal(moved(parts, t), '15 min earlier');
  assert.equal(play(t, 'b', 19, 48).ask, null, 'the same one again: it has moved already');
  t = play(play(null, 'a', 19, 15), 'd', 19, 40); assert.equal(t.ask, null, 'somebody jumped ahead'); assert.equal(play(play(null, 'a', 19, 15), 'd', 20, 35).ask.by, 15, 'items were left out, and this one is late');
});
test('going back to an earlier item asks nothing', () => {
  let t = play(play(play(null, 'a', 19, 15), 'b', 20, 0), 'd', 20, 20); t = play(t, 'b', 20, 40); assert.equal(t.ask, null); t = play(t, 'c', 20, 50); assert.equal(t.ask.by, 45, 'and the one after it is judged by its own time');
  t = play(play(play(null, 'a', 19, 15), 'b', 20, 0), 'd', 20, 20); assert.equal(play(t, 'c', 20, 30).ask, null, 'one that was left out before');
});
test('a try-out long before doesn’t count: more than an hour away, or a sound check', () => {
  let t = null; for (const id of ['a', 'b', 'c', 'd', 'e']) t = play(t, id, 15, 0); assert.equal(t.ask, null); assert.deepEqual(t.began, {}); assert.equal(play(t, 'b', 20, 12).ask.by, 12);
  t = play(play(play(null, 'a', 19, 15), 'b', 19, 40), 'c', 19, 41); assert.ok(t.ask); t = play(t, 'b', 20, 12); assert.equal(t.ask.by, 12, 'the real start after a sound check');
  assert.equal(play(play(null, 'a', 19, 15), 'b', 21, 0).ask.by, 60); assert.equal(play(play(null, 'a', 19, 15), 'b', 21, 1).ask, null);
});
test('the last item, one without a time, and something from a list ask nothing', () => { const t = play(null, 'a', 19, 15); assert.equal(play(t, 'e', 21, 5).ask, null); for (const id of ['x', 'file:1']) assert.deepEqual(play(t, id, 20, 30), t); assert.equal(play(play(t, 'b', 20, 12), 'x', 20, 14).ask.by, 12, 'the question waits on'); });
test('a time that somebody types counts as it stands', () => { const t = say(play(play(null, 'a', 19, 15), 'b', 20, 12), true), list = parts.map(p => p.id === 'd' ? { ...p, time: '20:40' } : p); assert.equal(timeNow(list[4], t), '20:40'); assert.equal(timeNow(list[5], t), '20:57'); const q = play(play(null, 'a', 19, 15), 'b', 20, 12); assert.equal(asks(parts.map(p => p.id === 'b' ? { ...p, time: '20:10' } : p), q), null, 'the question goes with it'); });
test('an answer counts once, and only for the question that was on the screen', () => { const q = play(play(null, 'a', 19, 15), 'b', 20, 12), old = { ...q.ask, move: true }, t = answered(parts, q, old, at(20, 13)); assert.deepEqual(answered(parts, t, old, at(20, 13)), t); const r = play(t, 'c', 20, 30); assert.deepEqual(answered(parts, r, old, at(20, 31)), r); });
test('after a sound check that somebody answered, the real start is judged by its own time', () => {
  let t = say(play(null, 'a', 18, 45), false, at(18, 46)); t = play(t, 'b', 19, 2); assert.equal(t.ask.by, -58); t = play(t, 'a', 19, 35); assert.equal(t.ask.by, 20, 'the one that was only tried has no say now');
  t = original(say(play(play(null, 'a', 19, 15), 'b', 19, 40), true, at(19, 41)), at(19, 42)); assert.equal(play(t, 'b', 20, 15).ask.by, 15, 'tried, moved and put back'); t = say(play(play(null, 'a', 19, 15), 'b', 19, 40), true, at(19, 41)); t = say(play(t, 'b', 20, 15), true, at(20, 16)); assert.equal(moved(parts, t), '15 min later', 'or not put back');
  t = play(play(null, 'b', 19, 45), 'c', 19, 48); t = play(t, 'b', 20, 0); assert.equal(t.ask, null, 'in time');
});
test('early, and really the next one, although an earlier one was on once more in between', () => { let t = play(play(play(null, 'a', 19, 15), 'b', 20, 0), 'a', 20, 1); assert.equal(play(t, 'c', 19, 50).ask.by, -15); assert.equal(play(t, 'e', 20, 20).ask, null, 'two still have to come'); });
test('moved later and then earlier by the same: nothing is said any more', () => { let t = say(play(play(null, 'a', 19, 15), 'b', 20, 15), true); t = say(play(t, 'c', 20, 5), true, at(20, 6)); assert.deepEqual(times(t).slice(4), ['20:20', '20:45']); assert.equal(moved(parts, t), ''); });
test('one that is taken back counts as not played, but its times don’t move twice', () => {
  const t = play(play(null, 'a', 19, 15), 'b', 20, 12), u = forgotten(t, 'b'); assert.equal(u.ask, null); assert.equal(play(u, 'b', 20, 30).ask.by, 30); assert.equal(u.last, 'a'); assert.equal(forgotten(null, 'b'), null);
  const m = forgotten(say(t, true), 'b'); assert.equal(moved(parts, m), '12 min later', 'the times stay as they moved'); assert.equal(play(m, 'b', 20, 14).ask, null); const n = play(m, 'b', 20, 35); assert.equal(n.ask.by, 35); const o = say(n, true, at(20, 36)); assert.deepEqual(times(o), ['19:15', '20:00', null, '20:40', '20:55', '21:20'], '35 in all, not 47');
  let w = forgotten(play(play(play(null, 'a', 19, 15), 'b', 20, 0), 'd', 20, 12), 'd'); assert.equal(play(w, 'c', 20, 25).ask.by, 20, 'the wrong one was taken back, so this one is in its turn'); w = play(play(w, 'c', 20, 10), 'd', 20, 40); assert.equal(w.ask.by, 20);
  assert.equal(elsewhere(parts, t, 'a').ask, null, 'another one is on'); assert.equal(elsewhere(parts, t, 'b').ask.by, 12); assert.equal(elsewhere(parts, t, 'x').ask.by, 12, 'one without a time changes nothing');
});
test('the other event starts afresh', () => { const other = [['k', '20:10'], ['l', '21:00']].map(([id, time]) => ({ id, time })); let t = say(play(play(null, 'a', 19, 15), 'b', 20, 15), false); t = play(t, 'k', 20, 22, 1, other); assert.equal(t.ask.by, 12); });
test('after midnight, and on the next day', () => {
  const late = [['a', '23:30'], ['b', '23:55'], ['c', '00:10']].map(([id, time]) => ({ id, time })), t = say(play(play(null, 'a', 23, 30, 1, late), 'b', 0, 8, 2, late), true, at(0, 9, 2), late); assert.equal(timeNow(late[2], t), '00:23'); assert.equal(lateBy('23:55', at(0, 8)), 13); assert.equal(lateBy('00:10', at(23, 50)), -20);
  assert.equal(timeNow(late[2], timesOf(t, at(4, 59, 2))), '00:23'); assert.equal(timeNow(late[2], timesOf(t, at(5, 0, 2))), '00:10', 'a new day has its own times');
});

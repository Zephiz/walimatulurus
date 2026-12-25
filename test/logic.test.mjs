import test from 'node:test';
import assert from 'node:assert/strict';
import { after, cleanShow, clock, endAction, newPart, partLength, partProblem, photoAt, photoTime, readClock, tracksToPlay } from '../public/js/logic.js';

const files = { aaaaaa1: { duration: 100 }, aaaaaa2: { duration: 50 }, aaaaaa3: { duration: 0 } };
const music = o => ({ ...newPart('music', 'Cake'), songs: ['aaaaaa1', 'aaaaaa2'], ...o });

test('start applies to the first song and end to the last one', () => {
  assert.deepEqual(tracksToPlay(music({ start: 12, end: 30 }), files), [{ id: 'aaaaaa1', from: 12, to: 100 }, { id: 'aaaaaa2', from: 0, to: 30 }]);
  assert.equal(partLength(music({ start: 12, end: 30 }), files), 118);
});
test('a start after the end of the song still leaves something to play', () => {
  const [t] = tracksToPlay(music({ songs: ['aaaaaa2'], start: 500 }), files);
  assert.ok(t.from < t.to);
});
test('photos are spread over the music, or stay for the chosen time', () => {
  const show = { ...newPart('photos', 'Slideshow'), songs: ['aaaaaa1'], photos: ['p1', 'p2', 'p3', 'p4'] };
  assert.equal(photoTime(show, files), 25);
  assert.equal(photoAt(show, files, 0), 0); assert.equal(photoAt(show, files, 26), 1); assert.equal(photoAt(show, files, 100), 0);
  assert.equal(photoTime({ ...show, photoSeconds: 7 }, files), 7);
  assert.equal(partLength({ ...show, songs: [] }, files), 20);
});
test('with automatic timing off, nothing new starts by itself', () => {
  const next = music({ atEnd: 'next' });
  assert.equal(endAction(next, { auto: true, keepRepeating: false }), 'next');
  assert.equal(endAction(next, { auto: false, keepRepeating: false }), 'stop');
  assert.equal(endAction(next, { auto: false, keepRepeating: true }), 'repeat');
  assert.equal(endAction(music({ atEnd: 'repeat' }), { auto: false, keepRepeating: false }), 'repeat');
});
test('the part after the last one is nothing', () => {
  const parts = [{ id: 'a' }, { id: 'b' }];
  assert.equal(after(parts, 'a').id, 'b'); assert.equal(after(parts, 'b'), null); assert.equal(after([], 'a'), null);
});
test('problems are said in words', () => {
  assert.equal(partProblem(newPart('video', 'x'), files), 'No video added');
  assert.equal(partProblem(music({}), files), null);
  assert.equal(partProblem(music({}), files, new Set(['aaaaaa1'])), 'A song file is missing');
  assert.equal(partProblem(newPart('photos', 'x'), files), 'No photos added');
});
test('times are read and written the way people type them', () => {
  assert.equal(clock(165), '2:45'); assert.equal(clock(3661), '1:01:01'); assert.equal(clock(-4), '0:00');
  assert.equal(readClock('1:15'), 75); assert.equal(readClock('75'), 75); assert.equal(readClock('1:02:03'), 3723);
  assert.equal(readClock('1:75'), null); assert.equal(readClock('soon'), null);
});
test('a damaged or hostile saved show can not break the software', () => {
  for (const bad of [null, 5, [], { parts: 'x' }, { parts: [null, 3, { kind: 'laser' }] }]) assert.deepEqual(cleanShow(bad).parts, []);
  const show = cleanShow({ parts: [{ kind: 'music', id: 'same00', songs: ['gone00', 5], start: -4, end: 'x', volume: 9, atEnd: 'explode' }, { kind: 'music', id: 'same00' }], files: { '../../x': { type: 'song' }, okokok: { type: 'photo', thumb: 'javascript:1', mime: 'text/html', ext: '../a' } } });
  assert.deepEqual(show.parts[0].songs, []); assert.equal(show.parts[0].volume, 1); assert.equal(show.parts[0].start, 0); assert.equal(show.parts[0].atEnd, 'stop');
  assert.notEqual(show.parts[0].id, show.parts[1].id);
  assert.deepEqual(Object.keys(show.files), ['okokok']); assert.equal(show.files.okokok.thumb, null); assert.equal(show.files.okokok.mime, ''); assert.equal(show.files.okokok.ext, 'bin');
});

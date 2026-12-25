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

// ---- two devices, placeholders and planned times ----
import * as L from '../public/js/logic.js';
const F = (id, type, name) => ({ id, type, name, ext: type === 'video' ? 'mp4' : 'mp3', size: 9, duration: 60 }), P = (kind, name, more) => Object.assign(L.newPart(kind, name), more);
const base = () => { const s = L.emptyShow(); s.files = { aaaaaaaa: F('aaaaaaaa', 'song', 'Placeholder Turning Page.mp3'), bbbbbbbb: F('bbbbbbbb', 'video', 'Placeholder Video pre-wed.mp4'), cccccccc: F('cccccccc', 'song', 'Placeholder Dia.mp3') }; s.parts = [P('music', 'One', { songs: ['aaaaaaaa'] }), P('video', 'Two', { video: 'bbbbbbbb' }), P('music', 'Three', { songs: ['aaaaaaaa'], start: 5 })]; return L.cleanShow(s); };
test('changes from two devices are both kept', () => {
  const start = base(), phone = structuredClone(start), desk = structuredClone(start);
  phone.parts[0].note = 'from the phone'; phone.parts.push(P('music', 'New')); desk.parts.reverse(); desk.parts.find(p => p.name === 'Two').volume = 0.4;
  const both = L.applyDiff(L.applyDiff(start, L.diffShow(start, desk)), L.diffShow(start, phone));
  assert.deepEqual(both.parts.map(p => p.name).sort(), ['New', 'One', 'Three', 'Two']); assert.equal(both.parts.find(p => p.name === 'One').note, 'from the phone'); assert.equal(both.parts.find(p => p.name === 'Two').volume, 0.4);
  assert.ok(L.noChange(L.diffShow(start, structuredClone(start))));
});
test('a removed part stays removed when the other device changed something else', () => {
  const start = base(), a = structuredClone(start), b = structuredClone(start); a.parts.splice(1, 1); b.parts[0].note = 'x';
  assert.deepEqual(L.applyDiff(L.applyDiff(start, L.diffShow(start, a)), L.diffShow(start, b)).parts.map(p => p.name), ['One', 'Three']);
});
test('a real file finds its placeholder by name, and only with a clear match', () => {
  const { files } = base(), of = (name, type = 'song') => L.placeholderFor({ name, type }, files);
  assert.equal(of('Turning Page - Sleeping At Last (Official Audio).mp3'), 'aaaaaaaa'); assert.equal(of('PREWED FINAL v3.mp4', 'video'), 'bbbbbbbb'); assert.equal(of('Dia - A Singer.mp3'), 'cccccccc');
  assert.equal(of('Media player.mp3'), null); assert.equal(of('Turning Page.mp4', 'video'), null); assert.equal(of('Sempurna.mp3'), null);
});
test('one file replaces its placeholder everywhere', () => {
  const s = base(); s.files.dddddddd = F('dddddddd', 'song', 'Turning Page.mp3');
  assert.deepEqual(L.swapFile(s, 'aaaaaaaa', 'dddddddd'), ['One', 'Three']); assert.equal(s.parts[2].songs[0], 'dddddddd'); assert.equal(s.parts[2].start, 0);
});
test('Replace changes the kind of a part when the file needs it, and keeps its name', () => {
  const s = base(), files = { ...s.files, eeeeeeee: F('eeeeeeee', 'video', 'Real.mp4') }, p = s.parts[0]; p.note = 'keep';
  assert.deepEqual(L.replaceIn(p, files, ['eeeeeeee']), []); assert.equal(p.kind, 'video'); assert.equal(p.video, 'eeeeeeee'); assert.deepEqual(p.songs, []); assert.equal(p.name, 'One'); assert.equal(p.note, 'keep');
  L.replaceIn(p, files, ['cccccccc']); assert.equal(p.kind, 'music'); assert.equal(p.video, null); assert.deepEqual(p.songs, ['cccccccc']);
});
test('planned times say how late it is, and are only a guide', () => {
  const at = (h, m) => new Date(2027, 0, 1, h, m);
  assert.equal(L.planned({ time: '20:15' }, at(20, 20)), 'Planned 8:15 PM, 5 min late'); assert.equal(L.planned({ time: '20:15' }, at(19, 0)), 'Planned 8:15 PM, in 1 h 15 min'); assert.equal(L.planned({ time: '20:15' }, at(9, 0)), 'Planned 8:15 PM'); assert.equal(L.planned({ time: null }), '');
  assert.equal(L.cleanShow({ parts: [{ kind: 'music', name: 'x', time: '25:99' }] }).parts[0].time, null);
});
test('Endless needs one song, and the loops that were found travel with the song', () => {
  const s = base(); s.parts[0].atEnd = 'endless'; s.parts[2].atEnd = 'endless'; s.parts[2].songs = ['aaaaaaaa', 'cccccccc'];
  assert.equal(L.endless(s.parts[0]), true); assert.equal(L.endless(s.parts[2]), false); assert.equal(L.endAction(s.parts[2], { auto: false }), 'repeat'); assert.deepEqual(L.toLoop(s), ['aaaaaaaa']);
  const found = structuredClone(s); found.files.aaaaaaaa.loop = [[40, 10, 0.04, 0.9], [50, 0, 4, 0]]; const got = L.applyDiff(s, L.diffShow(s, found)); assert.deepEqual(got.files.aaaaaaaa.loop, found.files.aaaaaaaa.loop); assert.deepEqual(L.toLoop(got), []);
  const bad = structuredClone(found); bad.files.aaaaaaaa.loop.push([5, 9, 1, 1], ['x'], null, [9, 1, 99, 1]); assert.equal(L.cleanShow(bad).files.aaaaaaaa.loop.length, 2);
});

test('a new note on one device never undoes a new file from the other', () => {
  const start = base(), phone = structuredClone(start), desk = structuredClone(start); phone.files.dddddddd = F('dddddddd', 'video', 'Real film.mp4'); phone.parts[1].video = 'dddddddd'; delete phone.files.bbbbbbbb; desk.parts[1].note = 'Lights down'; desk.parts[1].start = 4;
  for (const [a, b] of [[phone, desk], [desk, phone]]) { const both = L.applyDiff(L.applyDiff(start, L.diffShow(start, a)), L.diffShow(start, b)), p = both.parts[1]; assert.equal(p.video, 'dddddddd'); assert.equal(p.note, 'Lights down'); assert.equal(p.start, 0); } // the cut was made for the other film
  assert.deepEqual(Object.keys(L.diffShow(start, desk).parts[start.parts[1].id]).sort(), ['end', 'id', 'note', 'of', 'start']);
});
test('a part that was removed there doesn’t come back in pieces, and two copies of the software settle', () => {
  const start = base(), a = structuredClone(start), b = structuredClone(start); const [gone] = a.parts.splice(0, 1); b.parts[0].volume = 0.2; const both = L.applyDiff(L.applyDiff(start, L.diffShow(start, a)), L.diffShow(start, b)); assert.ok(!both.parts.some(p => p.id === gone.id)); assert.equal(both.parts.length, 2);
  const newer = structuredClone(start); newer.parts[0].laser = 5; newer.files.aaaaaaaa.colour = 'red'; assert.ok(L.noChange(L.diffShow(L.cleanShow(newer), L.cleanShow(structuredClone(newer))))); // settings of a newer version aren't sent back and forth
});
test('names of files fit in a Windows folder', () => {
  assert.equal(L.folderName({ name: 'Where are you?.mp3', ext: 'mp3' }), 'Where are you.mp3'); assert.equal(L.folderName({ name: 'A: B/C.mp4', ext: 'mp4' }, 2), 'A B C (2).mp4'); assert.equal(L.folderName({ name: 'IMG_1.HEIC', ext: 'jpg', resized: true }), 'IMG_1.jpg');
});

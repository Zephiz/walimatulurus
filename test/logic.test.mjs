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
test('what happens when a part ends', () => {
  const next = music({});
  assert.equal(endAction(music({}), { next }), 'next');
  assert.equal(endAction(music({}), { next: null }), 'stop');
  assert.equal(endAction(music({ atEnd: 'repeat' }), { next }), 'repeat');
  // goes: what somebody pressed for this time only
  assert.equal(endAction(music({}), { goes: true, next }), 'repeat');
  assert.equal(endAction(music({ atEnd: 'repeat' }), { goes: false, next }), 'next'); assert.equal(endAction(music({ atEnd: 'endless' }), { goes: false, next: null }), 'stop');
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

// ---- the lists, the key and a show that was saved before there were lists ----
const lib = () => {
  const f = (id, type, name, more) => ({ id, type, name, ext: { video: 'mp4', song: 'mp3', photo: 'jpg' }[type], size: 9, duration: type === 'photo' ? 0 : 60, ...more });
  const s = L.emptyShow(); s.files = Object.fromEntries([f('song0001', 'song', 'Placeholder Turning Page.mp3'), f('song0002', 'song', 'Janji Suci.mp3'), f('song0003', 'song', 'Áwan Nano.mp3'), f('song0004', 'song', 'Dia.mp3'), f('film0001', 'video', 'Our story.mp4'), f('film0002', 'video', 'Montaj.mp4'), f('sing0001', 'video', 'Dia (karaoke).mp4', { karaoke: true, key: -2 }), f('foto0001', 'photo', 'Couple.jpg')].map(x => [x.id, x]));
  s.parts = [P('music', 'Family walks in', { songs: ['song0002'], start: 5, volume: 0.4 }), P('video', 'Pre-wed', { video: 'film0002', wait: true }), P('music', 'Cake', { songs: ['song0001'], note: 'Violinist plays along' })]; return L.cleanShow(s);
};
test('each list holds its own kind, first in the order of the day, then by name', () => {
  const s = lib(), names = Object.fromEntries(Object.entries(L.lists(s)).map(([k, v]) => [k, v.map(L.titleOf)]));
  assert.deepEqual(names, { music: ['Janji Suci', 'Turning Page', 'Áwan Nano', 'Dia'], videos: ['Montaj', 'Our story'], photos: ['Couple'], karaoke: ['Dia (karaoke)'] });
});
test('the search finds a file by its name, by its part and by the note, without accents', () => {
  const s = lib(), find = q => L.search(s, L.lists(s).music, q).map(L.titleOf);
  assert.deepEqual(find('awan'), ['Áwan Nano']); assert.deepEqual(find('CAKE'), ['Turning Page']); assert.deepEqual(find('violin page'), ['Turning Page']); assert.deepEqual(find('nothing like it'), []); assert.equal(find('  ').length, 4); assert.deepEqual(find('3'), [], 'the 3 of mp3 is not a name');
});
test('something from a list plays with the cut and volume of its part, and Autoplay follows that list', () => {
  const s = lib(), song = L.partOf(s, L.pickId('song0002')); assert.equal(song.start, 5); assert.equal(song.volume, 0.4); assert.equal(song.name, 'Janji Suci'); assert.equal(song.list, 'music');
  assert.equal(L.follower(s, L.pickId('song0002')).name, 'Turning Page'); assert.equal(L.follower(s, L.pickId('song0004')), null); assert.equal(L.follower(s, s.parts[0].id).name, 'Pre-wed');
  assert.equal(L.follower(s, L.pickId('sing0001')), null); assert.equal(L.follower(s, L.pickId('foto0001')), null); assert.equal(L.partOf(s, L.pickId('gone')), null);
  assert.equal(L.waits(s, L.partOf(s, L.pickId('film0002'))), true); assert.equal(L.waits(s, L.partOf(s, L.pickId('film0001'))), false);
});
test('the key and the karaoke mark reach the other device, also when two changes are sent one after the other', () => {
  const start = lib(), here = structuredClone(start); here.files.song0004.key = 3; let there = L.applyDiff(start, L.diffShow(start, here)); assert.equal(there.files.song0004.key, 3);
  const old = structuredClone(start); old.files.song0004.online = true; there = L.applyDiff(there, L.diffShow(start, old)); assert.equal(there.files.song0004.key, 3, 'a file that is saved online later does not bring the old key back');
  const added = structuredClone(start); added.files.sing0002 = F('sing0002', 'video', 'New.mp4'); const first = L.diffShow(start, added), marked = structuredClone(added); marked.files.sing0002.karaoke = true; const second = L.diffShow(start, marked); // the first answer isn't back yet
  assert.equal(L.applyDiff(L.applyDiff(start, first), second).files.sing0002.karaoke, true);
  const less = structuredClone(there); less.files.song0004.key = 0; assert.equal(L.applyDiff(there, L.diffShow(there, less)).files.song0004.key, 0);
});
test('a show from before the lists opens as it should', () => {
  const s = L.cleanShow({ auto: true, parts: [{ kind: 'music', id: 'aaaa0001', atEnd: 'next' }, { kind: 'music', id: 'aaaa0002', atEnd: 'silence', wait: true }], files: { song0009: { type: 'song', name: 'x.mp3', ext: 'mp3', key: 99, karaoke: true } } });
  assert.equal(s.autoplay, false); assert.equal(s.background, true); assert.equal(s.parts[0].atEnd, 'stop'); assert.equal(s.parts[0].wait, false); assert.equal(s.parts[1].atEnd, 'silence'); assert.equal(s.parts[1].wait, true);
  assert.equal(s.files.song0009.key, L.KEYS_MOST); assert.equal(s.files.song0009.karaoke, false);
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
test('fades that are longer than the piece get shorter, and still reach the volume', () => {
  const s = base(), song = s.parts[0].songs[0]; s.files[song].duration = 60; const p = Object.assign(L.newPart('music', 'Short'), { songs: [song], start: 27, end: 34, fadeIn: 6, fadeOut: 6 }); const [a, b] = L.fadesOf(p, s.files); assert.equal(a, 3.5); assert.equal(b, 3.5); p.end = null; assert.deepEqual(L.fadesOf(p, s.files), [6, 6]); p.fadeOut = 0; p.end = 28; assert.deepEqual(L.fadesOf(p, s.files), [1, 0]);
});
test('with more songs, Start belongs to the first and End to the last, and they go with that song', () => {
  const s = base(); s.files.ggggggg1 = F('ggggggg1', 'song', 'Three.mp3'); const songs = Object.values(s.files).filter(f => f.type === 'song').map(f => f.id).slice(0, 2); assert.equal(songs.length, 2); const p = Object.assign(L.newPart('music', 'Two'), { songs: [...songs], start: 9, end: 4 }); s.parts.push(p); const kept = L.cleanShow(structuredClone(s)).parts.at(-1); assert.equal(kept.start, 9); assert.equal(kept.end, 4);
  L.songsOf(p, l => l.push('ggggggg1')); assert.equal(p.start, 9); assert.equal(p.end, null); p.end = 3; L.songsOf(p, l => l.splice(1, 1)); assert.equal(p.end, 3); L.songsOf(p, l => l.splice(0, 1)); assert.equal(p.start, 0); assert.equal(p.end, 3); const one = Object.assign(L.newPart('music', 'One'), { songs: [songs[0]], start: 9, end: 4 }); s.parts = [one]; assert.equal(L.cleanShow(s).parts[0].end, null);
});
test('names of files fit in a Windows folder', () => {
  assert.equal(L.folderName({ name: 'Where are you?.mp3', ext: 'mp3' }), 'Where are you.mp3'); assert.equal(L.folderName({ name: 'A: B/C.mp4', ext: 'mp4' }, 2), 'A B C (2).mp4'); assert.equal(L.folderName({ name: 'IMG_1.HEIC', ext: 'jpg', resized: true }), 'IMG_1.jpg');
});
test('a file that is deleted goes out of every item, and the items stay', () => {
  const f = (id, type) => ({ id, type, name: `${id}.x`, ext: 'x' }), s = L.cleanShow({ files: Object.fromEntries([f('song0001', 'song'), f('song0002', 'song'), f('film0001', 'video'), f('phot0001', 'photo'), f('phot0002', 'photo')].map(x => [x.id, x])), backup: { songs: ['song0001', 'song0002'] }, restPicture: 'phot0001', parts: [
    { id: 'aaaa0001', kind: 'music', name: 'Two', songs: ['song0001', 'song0002'], start: 5, end: 9 }, { id: 'aaaa0002', kind: 'video', name: 'Film', video: 'film0001', start: 3, note: 'Lights down', time: '20:15' },
    { id: 'aaaa0003', kind: 'photos', name: 'Slides', photos: ['phot0001', 'phot0002'], songs: ['song0001'] }, { id: 'aaaa0004', kind: 'music', name: 'One', songs: ['song0001'], picture: 'phot0001' }] });
  assert.deepEqual(L.usedIn(s, 'song0001'), ['Two', 'Slides', 'One', 'Background music']); assert.deepEqual(L.usedIn(s, 'phot0001'), ['Slides', 'One', 'Between items']); assert.deepEqual(L.usedIn(s, 'film0001'), ['Film']);
  const now = structuredClone(s); for (const id of ['song0001', 'film0001', 'phot0001']) { L.takeOut(now, id); delete now.files[id]; assert.deepEqual(L.usedIn(now, id), []); } const [two, film, slides, one] = now.parts;
  assert.deepEqual([two.songs, two.start, two.end], [['song0002'], 0, 9]); assert.deepEqual([film.kind, film.video, film.note, film.time, film.start], ['music', null, 'Lights down', '20:15', 0]); assert.deepEqual([slides.kind, slides.photos, slides.picture, slides.songs], ['photos', ['phot0002'], null, []]); assert.deepEqual([one.songs, one.picture], [[], null]); assert.equal(now.restPicture, null); assert.deepEqual(now.backup.songs, ['song0002']);
  assert.deepEqual(L.cleanShow(now).parts, now.parts, 'nothing is left that points at it'); const merged = L.applyDiff(s, L.diffShow(s, now)); assert.deepEqual(merged.parts, now.parts); assert.deepEqual(Object.keys(merged.files).sort(), ['phot0002', 'song0002']);
});
test('deleting a file on one device leaves what was changed in the same items on another', () => {
  const f = (id, type) => ({ id, type, name: `${id}.x`, ext: 'x' }), s = L.cleanShow({ files: Object.fromEntries([f('song0001', 'song'), f('film0001', 'video'), f('film0002', 'video'), f('phot0001', 'photo'), f('phot0002', 'photo'), f('phot0003', 'photo'), f('song0002', 'song')].map(x => [x.id, x])), backup: { songs: ['song0001'] }, restPicture: 'phot0001', parts: [
    { id: 'aaaa0001', kind: 'video', name: 'Film', video: 'film0001' }, { id: 'aaaa0002', kind: 'photos', name: 'Slides', photos: ['phot0001', 'phot0002'], songs: ['song0001'] }, { id: 'aaaa0003', kind: 'music', name: 'One', songs: ['song0002'] }] });
  const here = structuredClone(s); for (const id of ['song0001', 'film0001', 'phot0001']) { L.takeOut(here, id); delete here.files[id]; } const d = L.diffShow(s, here); assert.deepEqual([d.parts, d.top, d.noFiles], [{}, {}, ['song0001', 'film0001', 'phot0001']], 'only the files are sent');
  const there = structuredClone(s); there.parts[0].video = 'film0002'; there.parts[1].photos.push('phot0003'); there.parts[2].songs.push('song0001'); there.backup.songs.push('song0002'); there.restPicture = 'phot0002';
  const now = L.applyDiff(there, d); assert.equal(now.parts[0].video, 'film0002'); assert.equal(now.parts[0].kind, 'video'); assert.deepEqual([now.parts[1].photos, now.parts[1].songs], [['phot0002', 'phot0003'], []]); assert.deepEqual(now.parts[2].songs, ['song0002']); assert.deepEqual(now.backup.songs, ['song0002']); assert.equal(now.restPicture, 'phot0002');
  const swap = structuredClone(s); L.swapFile(swap, 'film0001', 'film0002'); delete swap.files.film0001; assert.equal(L.applyDiff(s, L.diffShow(s, swap)).parts[0].video, 'film0002', 'a file that took the place of another arrives');
  const both = structuredClone(here); both.parts[1].photos = ['phot0003']; assert.deepEqual(L.applyDiff(there, L.diffShow(s, both)).parts[1].photos, ['phot0003'], 'what was changed by hand as well still counts');
});
test('a picture that loses its song stays and says so, and Autoplay knows what follows a deleted song', () => {
  const f = (id, type, name = id) => ({ id, type, name: `${name}.x`, ext: 'x' }), s = L.cleanShow({ files: Object.fromEntries([f('song0001', 'song', 'A'), f('song0002', 'song', 'B'), f('song0003', 'song', 'C'), f('phot0001', 'photo')].map(x => [x.id, x])), parts: [{ id: 'aaaa0001', kind: 'music', name: 'Dance', songs: ['song0001'], picture: 'phot0001' }] });
  const now = structuredClone(s); L.takeOut(now, 'song0001'); delete now.files.song0001; assert.deepEqual([now.parts[0].kind, now.parts[0].picture, L.partProblem(now.parts[0], now.files)], ['music', 'phot0001', 'No song added']);
  assert.equal(L.heir(s, now, L.pickId('song0001')), L.pickId('song0002')); const less = structuredClone(now); delete less.files.song0002; assert.equal(L.heir(s, less, L.pickId('song0001')), L.pickId('song0003')); delete less.files.song0003; assert.equal(L.heir(s, less, L.pickId('song0001')), null);
});

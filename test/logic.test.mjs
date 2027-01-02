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
  assert.equal(endAction(music({})), 'stop');
  assert.equal(endAction(music({ atEnd: 'repeat' })), 'repeat');
  // goes: what somebody pressed for this time only
  assert.equal(endAction(music({}), true), 'repeat');
  assert.equal(endAction(music({ atEnd: 'repeat' }), false), 'stop'); assert.equal(endAction(music({ atEnd: 'endless' }), false), 'stop');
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
  const s = L.emptyShow(); s.files = Object.fromEntries([f('song0001', 'song', 'Placeholder Turning Page.mp3'), f('song0002', 'song', 'Janji Suci.mp3'), f('song0003', 'song', 'Áwan Nano.mp3'), f('song0004', 'song', 'Dia.mp3'), f('film0001', 'video', 'Our story.mp4'), f('film0002', 'video', 'Montaj.mp4'), f('sing0001', 'video', 'Dia (karaoke).mp4', { key: -2 }), f('foto0001', 'photo', 'Couple.jpg')].map(x => [x.id, x]));
  s.parts = [P('music', 'Family walks in', { songs: ['song0002'], start: 5, volume: 0.4 }), P('video', 'Pre-wed', { video: 'film0002', wait: true }), P('music', 'Cake', { songs: ['song0001'], note: 'Violinist plays along' })]; return L.cleanShow(s);
};
test('each list holds its own kind, first in the order of the day, then by name', () => {
  const s = lib(), names = Object.fromEntries(Object.entries(L.lists(s)).map(([k, v]) => [k, v.map(L.titleOf)]));
  assert.deepEqual(names, { music: ['Janji Suci', 'Turning Page', 'Áwan Nano', 'Dia'], videos: ['Montaj', 'Dia (karaoke)', 'Our story'], photos: ['Couple'] });
});
test('files that came after the default was made stand at the top, the newest first, until there is a new default', () => {
  const s = lib(), song = (id, name) => { s.files[id] = { ...s.files.song0004, id, name }; }; s.def = L.snapshot(s); song('newer001', 'Zapin.mp3'); song('newer002', 'Bermuara.mp3'); s.files.film0009 = { ...s.files.film0001, id: 'film0009', name: 'Intro.mp4' }; const names = show => Object.values(L.lists(show)).map(l => l.map(L.titleOf).join());
  const now = ['Bermuara,Zapin,Janji Suci,Turning Page,Áwan Nano,Dia', 'Intro,Montaj,Dia (karaoke),Our story', 'Couple']; assert.deepEqual(names(s), now); assert.deepEqual(names(L.cleanShow(JSON.parse(JSON.stringify(s)))), now, 'also after it was saved'); s.parts[0].songs.push('newer001'); assert.deepEqual(names(s), now, 'also when one of them is used');
  const there = L.applyDiff(Object.assign(lib(), { def: s.def }), L.diffShow(Object.assign(lib(), { def: s.def }), s)); assert.deepEqual(names(there), now, 'and on the other device'); s.def = L.snapshot(s); assert.deepEqual(names(s), ['Janji Suci,Zapin,Turning Page,Áwan Nano,Bermuara,Dia', 'Montaj,Dia (karaoke),Intro,Our story', 'Couple']);
});
test('a file gets the title that was typed, keeps its ending and stays a placeholder, and the new name goes to every device', () => {
  const f = (name, ext = 'mp3') => ({ id: 'song0009', type: 'song', name, ext }), as = (name, title) => { const to = L.renamed(f(name), title); return [to, L.titleOf(f(to)).replace(/\u2060/g, '')]; };
  assert.deepEqual(as('YTSave.to_YouTube_Media_x.mp3', '  Turning   Page '), ['Turning Page.mp3', 'Turning Page']); assert.deepEqual(as('Placeholder Video montaj.mp4', 'Montaj'), ['Placeholder Montaj.mp4', 'Montaj']); assert.deepEqual(as('a.mp3', '  '), ['a.mp3', 'a']); assert.deepEqual(as('a.mp3', 'a'), ['a.mp3', 'a']); assert.equal(as('a.mp3', '7 Rings')[1], '7 Rings'); assert.equal(as(as('a.mp3', '7 Rings')[0], '7 Rings')[0], as('a.mp3', '7 Rings')[0]); assert.equal(as('a.mp3', '10,000 Reasons (feat. X)')[1], '10,000 Reasons (feat. X)'); assert.deepEqual(as('no ending', 'Other'), ['Other.mp3', 'Other']); assert.equal(as('a.mp3', 'x'.repeat(300))[1].length, 130);
  const pair = (name, details) => { const [, title] = as('a.mp3', L.nameWith(name, details)); return [title, ...L.nameParts(title)]; }; assert.deepEqual(pair('Dia', ' karaoke,  Sheila [Majid] '), ['Dia (karaoke, Sheila Majid)', 'Dia', 'Karaoke, Sheila Majid']); assert.deepEqual(pair('Dia', '  '), ['Dia', 'Dia', '']); assert.deepEqual(pair('N'.repeat(60), 'D'.repeat(60)).slice(1), ['N'.repeat(60), 'D'.repeat(60)]);
  const base = lib(), mine = structuredClone(base), other = structuredClone(base); mine.files.song0003.name = 'Lagu 1.mp3'; other.files.song0003.loud = -9; other.files.song0004.key = 2; const d = L.diffShow(base, mine); assert.deepEqual(Object.keys(d.files), ['song0003']); assert.equal(L.noChange(d), false); assert.equal(L.onlyFound(d, base), false); const both = L.applyDiff(other, d); assert.deepEqual([both.files.song0003.name, both.files.song0003.loud, both.files.song0004.key], ['Lagu 1.mp3', -9, 2]); assert.equal(L.noChange(L.diffShow(both, L.cleanShow(both))), true);
});
test('the search finds a file by its name, by its part and by the note, without accents', () => {
  const s = lib(), find = q => L.search(s, L.lists(s).music, q).map(L.titleOf);
  assert.deepEqual(find('awan'), ['Áwan Nano']); assert.deepEqual(find('CAKE'), ['Turning Page']); assert.deepEqual(find('violin page'), ['Turning Page']); assert.deepEqual(find('nothing like it'), []); assert.equal(find('  ').length, 4); assert.deepEqual(find('3'), [], 'the 3 of mp3 is not a name');
});
test('something from a list plays with the cut and volume of its part, and what follows it is the next one of that list', () => {
  const s = lib(), song = L.partOf(s, L.pickId('song0002')); assert.equal(song.start, 5); assert.equal(song.volume, 0.4); assert.equal(song.name, 'Janji Suci'); assert.equal(song.list, 'music');
  assert.equal(L.follower(s, L.pickId('song0002')).name, 'Turning Page'); assert.equal(L.follower(s, L.pickId('song0004')), null); assert.equal(L.follower(s, s.parts[0].id).name, 'Pre-wed');
  assert.equal(L.follower(s, L.pickId('sing0001')).name, 'Our story'); assert.equal(L.follower(s, L.pickId('foto0001')), null); assert.equal(L.partOf(s, L.pickId('gone')), null);
 
});
test('the key and the category reach the other device, also when two changes are sent one after the other', () => {
  const start = lib(), here = structuredClone(start); here.files.song0004.key = 3; let there = L.applyDiff(start, L.diffShow(start, here)); assert.equal(there.files.song0004.key, 3);
  const old = structuredClone(start); old.files.song0004.online = true; there = L.applyDiff(there, L.diffShow(start, old)); assert.equal(there.files.song0004.key, 3, 'a file that is saved online later does not bring the old key back');
  const added = structuredClone(start); added.files.sing0002 = F('sing0002', 'video', 'New.mp4'); const first = L.diffShow(start, added), marked = structuredClone(added); marked.files.sing0002.category = 'Karaoke'; const second = L.diffShow(start, marked); // the first answer isn't back yet
  assert.equal(L.applyDiff(L.applyDiff(start, first), second).files.sing0002.category, 'Karaoke');
  const less = structuredClone(there); less.files.song0004.key = 0; assert.equal(L.applyDiff(there, L.diffShow(there, less)).files.song0004.key, 0);
});
test('a show from before the lists opens as it should', () => {
  const s = L.cleanShow({ auto: true, parts: [{ kind: 'music', id: 'aaaa0001', atEnd: 'next' }, { kind: 'music', id: 'aaaa0002', atEnd: 'silence', wait: true }], files: { song0009: { type: 'song', name: 'x.mp3', ext: 'mp3', key: 99, karaoke: true } } });
  assert.equal(s.autoplay, false); assert.equal(s.background, true); assert.equal(s.parts[0].atEnd, 'stop'); assert.equal(s.parts[0].wait, false); assert.equal(s.parts[1].atEnd, 'silence'); assert.equal(s.parts[1].wait, true);
  assert.equal(s.files.song0009.key, L.KEYS_MOST); assert.equal('karaoke' in s.files.song0009, false);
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
  assert.equal(L.endless(s.parts[0]), true); assert.equal(L.endless(s.parts[2]), false); assert.equal(L.endAction(s.parts[2]), 'repeat'); assert.deepEqual(L.toLoop(s), ['aaaaaaaa']);
  const found = structuredClone(s); found.files.aaaaaaaa.jumps = [[40, 10, 0.04, 0.9], [50, 0, 4, 0]]; const got = L.applyDiff(s, L.diffShow(s, found)); assert.deepEqual(got.files.aaaaaaaa.jumps, found.files.aaaaaaaa.jumps); assert.deepEqual(L.toLoop(got), []);
  const bad = structuredClone(found); bad.files.aaaaaaaa.jumps.push([5, 9, 1, 1], ['x'], null, [9, 1, 99, 1]); assert.equal(L.cleanShow(bad).files.aaaaaaaa.jumps.length, 2);
  const old = structuredClone(s); old.files.aaaaaaaa.loop = [[40, 10, 0.04, 0.9]]; assert.deepEqual(L.toLoop(L.cleanShow(old)), ['aaaaaaaa'], 'what the old version found is looked for again'); assert.equal(L.cleanShow(old).files.aaaaaaaa.loop.length, 1, 'and stays for a device that still has it');
});

test('return to Display defaults on and survives saving, reset and older controllers', () => {
  const on = L.cleanShow(base()), off = { ...on, returnDisplay: false };
  assert.equal(L.emptyShow().returnDisplay, true);
  assert.equal(L.cleanShow({ ...off, returnDisplay: undefined }).returnDisplay, true);
  const change = L.diffShow(on, off);
  assert.equal(L.applyDiff(on, change).returnDisplay, false);
  assert.equal(L.applyDiff(on, L.underLock({ ...on, lock: true }, change)).returnDisplay, true);
  const old = L.snapshot(on); delete old.returnDisplay;
  const saved = L.applyDiff(off, { v: 7, top: { def: old } });
  assert.equal(L.usualFades(saved).returnDisplay, false);
  saved.returnDisplay = true;
  L.toDefault(saved);
  assert.equal(saved.returnDisplay, false);
  assert.equal(L.applyDiff({ ...saved, returnDisplay: true }, { v: 7, top: { reset: old.at } }).returnDisplay, false);
});

test('an endless song uses the best places, up to the number in Settings, and an older page takes neither away', () => {
  const s = base(), jumps = Array.from({ length: 130 }, (_, i) => [200 - i, 20 + (i % 9), 0.04, 0.9]), turns = jumps.slice(0, 10); s.files.aaaaaaaa.turns = turns; assert.equal(L.loopMost(L.cleanShow(base())), 40); assert.deepEqual([7, 55, 400, 'x'].map(loopMost => L.cleanShow({ ...base(), loopMost }).loopMost), [10, 55, 100, 40]);
  assert.deepEqual(L.jumpsOf(s.files.aaaaaaaa, s), turns, 'the shorter list counts until the long one is there'); s.parts[0].atEnd = 'endless'; assert.deepEqual(L.toLoop(s), ['aaaaaaaa'], 'so it is looked for again');
  const found = structuredClone(s); found.files.aaaaaaaa.jumps = jumps; const now = L.applyDiff(s, L.diffShow(s, found)), file = now.files.aaaaaaaa; assert.equal(file.jumps.length, 100); assert.deepEqual(L.jumpsOf(file, now), jumps.slice(0, 40)); assert.deepEqual(L.jumpsOf(file, { ...now, loopMost: 70 }), jumps.slice(0, 70)); assert.deepEqual(L.jumpsOf(file, { ...now, loopMost: 10 }, { from: 25, to: 180 }), jumps.filter(([a, b]) => b >= 25 && a + 0.04 <= 180).slice(0, 10), 'only inside its Start and End');
  const more = structuredClone(now); more.loopMost = 80; const set = L.applyDiff(now, L.diffShow(now, more)); assert.equal(set.loopMost, 80); assert.equal(L.toDefault(set), undefined); assert.equal(L.snapshot(set).loopMost, 80); assert.equal(L.underLock({ ...set, lock: true }, { v: 7, top: { loopMost: 20 } }).top.loopMost, undefined);
  const { jumps: _, ...plain } = file, left = L.applyDiff(set, { v: 6, top: { def: (({ loopMost, ...x }) => ({ ...x, at: '2026-12-29T00:00:00Z' }))(set) }, files: { aaaaaaaa: { ...plain, name: 'Other.mp3' } } }); assert.deepEqual([left.loopMost, left.def.loopMost, left.files.aaaaaaaa.name, left.files.aaaaaaaa.jumps.length], [80, 80, 'Other.mp3', 100]);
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
  assert.deepEqual(L.usedIn(s, 'song0001'), ['Two', 'Slides', 'One', 'Background 1']); assert.deepEqual(L.usedIn(s, 'phot0001'), ['Slides', 'One', 'Background 1']); assert.deepEqual(L.usedIn(s, 'film0001'), ['Film']);
  const now = structuredClone(s); for (const id of ['song0001', 'film0001', 'phot0001']) { L.takeOut(now, id); delete now.files[id]; assert.deepEqual(L.usedIn(now, id), []); } const [two, film, slides, one] = now.parts;
  assert.deepEqual([two.songs, two.start, two.end], [['song0002'], 0, 9]); assert.deepEqual([film.kind, film.video, film.note, film.time, film.start], ['music', null, 'Lights down', '20:15', 0]); assert.deepEqual([slides.kind, slides.photos, slides.picture, slides.songs], ['photos', ['phot0002'], null, []]); assert.deepEqual([one.songs, one.picture], [[], null]); assert.deepEqual([now.backgrounds[0].photos, now.backgrounds[0].songs], [[], ['song0002']]);
  assert.deepEqual(L.cleanShow(now).parts, now.parts, 'nothing is left that points at it'); const merged = L.applyDiff(s, L.diffShow(s, now)); assert.deepEqual(merged.parts, now.parts); assert.deepEqual(Object.keys(merged.files).sort(), ['phot0002', 'song0002']);
});
test('deleting a file on one device leaves what was changed in the same items on another', () => {
  const f = (id, type) => ({ id, type, name: `${id}.x`, ext: 'x' }), s = L.cleanShow({ files: Object.fromEntries([f('song0001', 'song'), f('film0001', 'video'), f('film0002', 'video'), f('phot0001', 'photo'), f('phot0002', 'photo'), f('phot0003', 'photo'), f('song0002', 'song')].map(x => [x.id, x])), backup: { songs: ['song0001'] }, restPicture: 'phot0001', parts: [
    { id: 'aaaa0001', kind: 'video', name: 'Film', video: 'film0001' }, { id: 'aaaa0002', kind: 'photos', name: 'Slides', photos: ['phot0001', 'phot0002'], songs: ['song0001'] }, { id: 'aaaa0003', kind: 'music', name: 'One', songs: ['song0002'] }] });
  const here = structuredClone(s); for (const id of ['song0001', 'film0001', 'phot0001']) { L.takeOut(here, id); delete here.files[id]; } const d = L.diffShow(s, here); assert.deepEqual([d.parts, d.top, d.noFiles], [{}, {}, ['song0001', 'film0001', 'phot0001']], 'only the files are sent');
  const there = structuredClone(s); there.parts[0].video = 'film0002'; there.parts[1].photos.push('phot0003'); there.parts[2].songs.push('song0001'); there.backgrounds[0].songs.push('song0002'); there.backgrounds[0].photos.push('phot0002');
  const now = L.applyDiff(there, d); assert.equal(now.parts[0].video, 'film0002'); assert.equal(now.parts[0].kind, 'video'); assert.deepEqual([now.parts[1].photos, now.parts[1].songs], [['phot0002', 'phot0003'], []]); assert.deepEqual(now.parts[2].songs, ['song0002']); assert.deepEqual([now.backgrounds[0].songs, now.backgrounds[0].photos], [['song0002'], ['phot0002']]);
  const swap = structuredClone(s); L.swapFile(swap, 'film0001', 'film0002'); delete swap.files.film0001; assert.equal(L.applyDiff(s, L.diffShow(s, swap)).parts[0].video, 'film0002', 'a file that took the place of another arrives');
  const both = structuredClone(here); both.parts[1].photos = ['phot0003']; assert.deepEqual(L.applyDiff(there, L.diffShow(s, both)).parts[1].photos, ['phot0003'], 'what was changed by hand as well still counts');
});
test('a picture that loses its song stays and says so', () => {
  const f = (id, type, name = id) => ({ id, type, name: `${name}.x`, ext: 'x' }), s = L.cleanShow({ files: Object.fromEntries([f('song0001', 'song', 'A'), f('song0002', 'song', 'B'), f('song0003', 'song', 'C'), f('phot0001', 'photo')].map(x => [x.id, x])), parts: [{ id: 'aaaa0001', kind: 'music', name: 'Dance', songs: ['song0001'], picture: 'phot0001' }] });
  const now = structuredClone(s); L.takeOut(now, 'song0001'); delete now.files.song0001; assert.deepEqual([now.parts[0].kind, now.parts[0].picture, L.partProblem(now.parts[0], now.files)], ['music', 'phot0001', 'No song added']);
});
// ---- backgrounds ----
const bedShow = (more = {}) => { const f = (id, type) => [id, { id, type, name: `${id}.x`, ext: 'x' }]; return L.cleanShow({ files: Object.fromEntries([f('song0001', 'song'), f('song0002', 'song'), f('song0003', 'song'), f('film0001', 'video'), f('phot0001', 'photo'), f('phot0002', 'photo')]), parts: [1, 2, 3, 4].map(n => ({ id: `aaaa000${n}`, kind: 'music', name: `Item ${n}`, songs: ['song0001'] })), ...more }); };
const two = () => bedShow({ backgrounds: [{ id: 'backup', name: 'Arrival', songs: ['song0001', 'song0002'], volume: 0.5 }, { id: 'bed00002', name: 'Dinner', from: 'aaaa0003', songs: ['song0003'], photos: ['phot0001', 'phot0002'] }] });
test('the music and the picture of the older version are the first background, and it can still read them', () => {
  const old = bedShow({ backup: { songs: ['song0001'], volume: 0.4 }, restPicture: 'phot0001' }); assert.equal(old.backgrounds.length, 1); const [b] = old.backgrounds; assert.deepEqual([b.name, b.from, b.songs, b.photos, b.volume], ['Background 1', null, ['song0001'], ['phot0001'], 0.4]);
  const s = two(); assert.deepEqual([s.backup.songs, s.backup.volume, s.restPicture], [['song0001', 'song0002'], 0.5, null]); assert.deepEqual(L.cleanShow(s).backgrounds, s.backgrounds);
  // What the older version sends: only the music, or only the picture.
  const { top } = { top: { backup: { ...s.backup, songs: ['song0002'], volume: 0.3 }, restPicture: 'phot0002' } }, now = L.applyDiff(s, { top, parts: {}, gone: [], order: null, files: {}, noFiles: [] });
  assert.deepEqual([now.backgrounds[0].songs, now.backgrounds[0].volume, now.backgrounds[0].photos, now.backgrounds[0].name], [['song0002'], 0.3, ['phot0002'], 'Arrival']); assert.deepEqual(now.backgrounds[1], s.backgrounds[1], 'the other one stays'); assert.deepEqual([now.backup.songs, now.restPicture], [['song0002'], 'phot0002']);
});
test('a damaged background can’t break the show', () => {
  const s = bedShow({ backgrounds: [null, 5, { id: '<b>' }, { id: 'bed00001', name: '  ', from: 'nothere1', songs: ['film0001', 'song0001', 'song0001'], photos: 'x', video: 'song0001', volume: 9 }, { id: 'bed00001' }, { id: 'bed00002', name: 'x'.repeat(90), video: 'film0001', photos: ['phot0001'] }] });
  assert.deepEqual(s.backgrounds, [{ id: 'bed00001', name: 'Background', from: null, songs: ['song0001'], photos: [], video: null, volume: 1 }, { id: 'bed00002', name: 'x'.repeat(40), from: null, songs: [], photos: [], video: 'film0001', volume: 0.6 }]);
  const none = bedShow({ backgrounds: [] }); assert.deepEqual([none.backgrounds, L.bedAt(none, 2), none.restPicture], [[], null, null]); assert.equal(L.cleanShow({}).backgrounds.length, 1);
});
test('the background that started last belongs to a place in the day', () => {
  const s = two(); assert.deepEqual([-1, 0, 1, 2, 3].map(i => L.bedAt(s, i).name), ['Arrival', 'Arrival', 'Arrival', 'Dinner', 'Dinner']); assert.deepEqual(L.bedsInOrder(s).map(x => [x.bed.name, x.at]), [['Arrival', 0], ['Dinner', 2]]);
  s.backgrounds.reverse(); assert.deepEqual([0, 2].map(i => L.bedAt(s, i).name), ['Arrival', 'Dinner']); s.parts.reverse(); assert.deepEqual([0, 1, 2].map(i => L.bedAt(s, i).name), ['Arrival', 'Dinner', 'Dinner'], 'it goes along with its item');
});
test('two devices change backgrounds at once, and both changes stay', () => {
  const s = two(), a = structuredClone(s), b = structuredClone(s); a.backgrounds[0].songs.push('song0003'); a.backgrounds.push({ id: 'bed00003', name: 'Dance', from: 'aaaa0004', songs: ['song0002'], photos: [], video: null, volume: 0.6 }); b.backgrounds[0].volume = 0.2; b.backgrounds[1].from = 'aaaa0002'; b.backgrounds.push({ id: 'bed00004', name: 'Goodbye', from: null, songs: [], photos: ['phot0001'], video: null, volume: 0.6 });
  const da = L.diffShow(s, a), db = L.diffShow(s, b); assert.deepEqual([da.top, da.beds.set.backup], [{}, { songs: ['song0001', 'song0002', 'song0003'], id: 'backup' }]);
  for (const now of [L.applyDiff(L.applyDiff(s, da), db), L.applyDiff(L.applyDiff(s, db), da)]) { const by = Object.fromEntries(now.backgrounds.map(x => [x.name, x])); assert.deepEqual(Object.keys(by).sort(), ['Arrival', 'Dance', 'Dinner', 'Goodbye']); assert.deepEqual([by.Arrival.songs.length, by.Arrival.volume, by.Dinner.from], [3, 0.2, 'aaaa0002']); }
  const less = structuredClone(s); less.backgrounds.splice(1, 1); const quiet = structuredClone(s); quiet.backgrounds[1].volume = 0.1; assert.equal(L.applyDiff(L.applyDiff(s, L.diffShow(s, less)), L.diffShow(s, quiet)).backgrounds.length, 1, 'a small change doesn’t bring back one that was removed');
  assert.ok(L.noChange(L.diffShow(s, structuredClone(s)))); assert.ok(!L.noChange(da)); assert.ok(!L.onlyFound(da, s));
});
test('while Changes is off only the volume of a background goes through', () => {
  const s = two(); s.lock = true; const a = structuredClone(s); a.backgrounds[0].volume = 0.25; a.backgrounds[0].songs = []; a.backgrounds[1].name = 'Other'; a.backgrounds.push({ id: 'bed00003', name: 'New', from: null, songs: [], photos: [], video: null, volume: 0.6 });
  const now = L.applyDiff(s, L.underLock(s, L.diffShow(s, a))); assert.deepEqual(now.backgrounds, [{ ...s.backgrounds[0], volume: 0.25 }, s.backgrounds[1]]);
  assert.deepEqual(L.applyDiff(s, L.underLock(s, { top: { backup: { songs: [], volume: 0.7 }, restPicture: 'phot0001' }, parts: {}, gone: [], files: {}, noFiles: [] })).backgrounds[0], { ...s.backgrounds[0], volume: 0.7 });
});
test('a background keeps its place in the day when its first item is removed', () => {
  const s = two(), cut = (...ids) => { const now = structuredClone(s); now.parts = now.parts.filter(p => !ids.includes(p.id)); return L.applyDiff(s, L.diffShow(s, now)).backgrounds[1].from; };
  assert.equal(cut('aaaa0003'), 'aaaa0004'); assert.equal(cut('aaaa0003', 'aaaa0004'), 'aaaa0002'); assert.equal(cut('aaaa0001', 'aaaa0002', 'aaaa0003'), null, 'the first item left is the beginning of the day');
});
test('files go into a background by their kind, and it shows photos or one video', () => {
  const s = two(), [a, d] = s.backgrounds, none = new Set(); assert.equal(L.putInBed(a, s.files, ['song0003', 'phot0001', 'song0003'], none), null); assert.deepEqual([a.songs, a.photos], [['song0001', 'song0002', 'song0003'], ['phot0001']]);
  assert.equal(L.putInBed(a, s.files, ['film0001'], none), 'photos'); assert.deepEqual([a.video, a.photos, L.soundsOf(a)], ['film0001', [], ['song0001', 'song0002', 'song0003']]); assert.equal(L.putInBed(a, s.files, ['phot0002'], none), 'video'); assert.deepEqual([a.video, a.photos], [null, ['phot0002']]);
  assert.deepEqual(L.soundsOf({ ...d, songs: [], video: 'film0001' }), ['film0001']); L.swapFile(s, 'phot0002', 'phot0001'); assert.deepEqual([a.photos, d.photos], [['phot0001'], ['phot0001']]);
});
const toDef = show => { const s = L.cleanShow(show); L.toDefault(s); return s; };
test('a reset puts the backgrounds back too', () => {
  const s = two(); s.def = L.snapshot(s); const now = structuredClone(s); now.backgrounds[1].name = 'Changed'; now.backgrounds.splice(0, 1); const back = toDef(now); assert.deepEqual(back.backgrounds, s.backgrounds); assert.equal(L.resetNews(now).beds, true); assert.equal(L.resetNews(s), null);
  // A default that the older version made knows the first one only.
  const old = structuredClone(s); delete old.def.backgrounds; assert.equal(toDef(old).backgrounds.length, 1);
});
test('the show remembers which files were deleted, until they are added again', () => {
  const s = two(), f = Object.assign(s.files.song0001, { path: 'Music/Wrong one.mp3', size: 1234 }), now = structuredClone(s); delete now.files.song0001; for (const p of now.parts) L.takeOut(now, 'song0001');
  const there = L.applyDiff(s, L.diffShow(s, now)); assert.deepEqual(there.deleted, [{ id: 'song0001', name: 'Wrong one.mp3', first: f.name, size: 1234 }]); assert.equal(L.noChange(L.diffShow(there, now)), true, 'only the side that keeps the show writes it down'); assert.deepEqual(L.cleanShow(JSON.parse(JSON.stringify(there))).deleted, there.deleted);
  const again = structuredClone(there); again.files.song0001 = structuredClone(f); assert.deepEqual(L.applyDiff(there, L.diffShow(there, again)).deleted, []); assert.deepEqual(L.cleanShow({ deleted: [{ id: 'x' }, null, { id: 'song0009', name: 'a.mp3', size: 5, more: 1 }] }).deleted, [{ id: 'song0009', name: 'a.mp3', first: 'a.mp3', size: 5 }]);
  const locked = { ...s, lock: true }; assert.deepEqual(L.applyDiff(locked, L.underLock(locked, L.diffShow(s, now))).deleted, [], 'and nothing while the show is locked');
  const kept = structuredClone(s); delete kept.files.song0001; for (const p of kept.parts) L.takeOut(kept, 'song0001'); s.def = L.snapshot(kept); L.toDefault(s); assert.ok(s.files.song0001); assert.deepEqual(s.deleted, [], 'a reset deletes no file');
});
test('a new item with a time goes to its place in the day', () => {
  const at = (...times) => times.map((time, i) => ({ id: `p${i}`, time })), place = (time, ...times) => L.placeByTime(at(...times), time);
  assert.equal(place('20:15', '19:30', '20:00', '20:30', '21:00'), 2); assert.equal(place('19:00', '19:30', '20:00'), 0); assert.equal(place('22:00', '19:30', '20:00'), 2);
  assert.equal(place('20:00', '19:30', '20:00', '20:30'), 2, 'after the one with the same time'); assert.equal(place('20:15', '19:30', '', '', '20:30'), 3, 'items without a time stay with the one before them');
  assert.equal(place('20:00'), 0, 'an empty day'); assert.equal(place('20:00', '', ''), 2, 'nobody has a time: at the end'); assert.equal(place('20:00', '19:00', '', ''), 3);
  assert.equal(place('00:30', '19:30', '23:45'), 2, 'after midnight is still the same evening'); assert.equal(place('23:00', '19:30', '00:15'), 1); assert.equal(place('20:15', '19:30', '22:00', '20:00', '20:30'), 3, 'one item out of order doesn’t pull the new one along');
});
test('a file says where it is used', () => {
  const s = two(), names = id => L.placesOf(s, id), numbers = s.parts.map((p, i) => `${String(i + 1).padStart(2, '0')} ${p.name}`);
  assert.deepEqual(names('nowhere1'), { short: '', all: [], other: [] }); s.backgrounds.forEach(b => Object.assign(b, { songs: [], photos: [], video: null })); for (const p of s.parts) Object.assign(p, { songs: [], photos: [], picture: null, video: null });
  s.parts[2].songs = ['song0001']; assert.deepEqual(names('song0001'), { short: numbers[2], all: [numbers[2]], other: [] }); s.parts[0].songs = ['song0001', 'song0001']; assert.deepEqual(names('song0001'), { short: '01, 03', all: [numbers[0], numbers[2]], other: [] }, 'one item counts once');
  s.backgrounds[0].songs = ['song0001']; assert.equal(names('song0001').short, `01, 03 · Background ${s.backgrounds[0].name}`); s.parts[1].picture = 'phot0001'; assert.equal(names('phot0001').short, numbers[1], 'the picture of a song too');
});
test('Show key is off at first, counts for every device, and can also be switched while the show is locked', () => {
  const s = L.cleanShow({ ...L.emptyShow(), lock: true }), on = { ...structuredClone(s), showKey: true }; assert.equal(s.showKey, false); assert.equal(L.applyDiff(s, L.diffShow(s, on)).showKey, true); assert.equal(L.cleanShow(on).showKey, true);
  const older = structuredClone(on); delete older.showKey; const changed = { ...structuredClone(older), quietTo: 0.1 }; const after = L.applyDiff(on, L.diffShow(older, changed)); assert.equal(after.showKey, true, 'a page of the older version leaves it as it is'); assert.equal(after.quietTo, 0.1);
});

test('categories: the seven names, others while they are used, and a file has the one of its item', () => {
  const show = L.emptyShow(); show.files = { song0001: { id: 'song0001', type: 'song', name: 'A.mp3' }, film0001: { id: 'film0001', type: 'video', name: 'B.mp4' }, song0002: { id: 'song0002', type: 'song', name: 'C.mp3', category: 'Playlist' } };
  show.parts = L.partsFrom(show.files, ['song0001', 'film0001', 'song0002']); assert.deepEqual(show.parts.map(p => p.category), ['', 'Video', 'Playlist']); show.parts[0].category = 'Speech'; const s = L.cleanShow(show);
  assert.deepEqual(L.categoriesOf(s), ['Entrance', 'Cake Cutting', 'Renjis Mawar & Nasi Temuan', 'Salam Restu', 'Jamuan', 'Playlist', 'Video', 'Speech']); assert.deepEqual(L.fileCategories(s, s.files.song0001), ['Speech']); assert.equal(L.categoryNamed(s, ' salam  restu '), 'Salam Restu'); assert.equal(L.categoryNamed(s, 'Doa'), 'Doa');
  assert.deepEqual(['01 Entrance/x.mp3', 'Songs/Cake Cutting/x.mp3', 'Music/x.mp3', 'x.mp3', null].map(L.folderCategory), ['Entrance', 'Cake Cutting', '', '', '']);
});
test('a deleted category is gone on every device, its items and files stay, and it is back when something uses it', () => {
  const show = L.emptyShow(); show.files = { song0001: { id: 'song0001', type: 'song', name: 'A.mp3', category: 'Playlist' }, film0001: { id: 'film0001', type: 'video', name: 'B.mp4' } }; show.parts = L.partsFrom(show.files, ['song0001', 'film0001']); show.parts[0].category = 'Speech';
  const s = L.cleanShow(show), now = structuredClone(s); for (const c of ['playlist', 'Speech', 'Video', 'Jamuan']) L.dropCategory(now, c); const there = L.cleanShow(L.applyDiff(s, L.diffShow(s, now)));
  assert.deepEqual(L.categoriesOf(there), ['Entrance', 'Cake Cutting', 'Renjis Mawar & Nasi Temuan', 'Salam Restu']); assert.deepEqual([there.parts.length, Object.keys(there.files).length], [2, 2]); assert.deepEqual(Object.values(there.files).flatMap(f => L.fileCategories(there, f)), []);
  there.parts[0].category = 'Jamuan'; assert.ok(L.categoriesOf(L.cleanShow(there)).includes('Jamuan')); assert.equal(L.categoriesOf(L.applyDiff(L.cleanShow({ ...show, lock: true }), L.underLock({ ...s, lock: true }, L.diffShow(s, now)))).length, 8, 'not while it is locked');
});
test('a category and the Display travel on their own between two devices, and go with a deleted file', () => {
  const show = L.emptyShow(); show.files = { song0001: { id: 'song0001', type: 'song', name: 'A.mp3' }, pict0001: { id: 'pict0001', type: 'photo', name: 'P.jpg' }, pict0002: { id: 'pict0002', type: 'photo', name: 'Q.jpg' } }; show.parts = [{ ...newPart('music', 'One'), songs: ['song0001'] }]; const base = L.cleanShow(show), a = structuredClone(base), b = structuredClone(base);
  a.parts[0].category = 'Entrance'; a.files.song0001.category = 'Playlist'; a.display = 'pict0001'; b.parts[0].note = 'Wait'; b.files.song0001.key = 2; const now = L.applyDiff(L.applyDiff(base, L.diffShow(base, a)), L.diffShow(base, b));
  assert.deepEqual([now.parts[0].category, now.parts[0].note, now.files.song0001.category, now.files.song0001.key, now.display], ['Entrance', 'Wait', 'Playlist', 2, 'pict0001']); assert.deepEqual(L.usedIn(now, 'pict0001'), ['Display']);
  const gone = structuredClone(now); L.takeOut(gone, 'pict0001'); delete gone.files.pict0001; assert.equal(L.applyDiff(now, L.diffShow(now, gone)).display, null); const locked = { ...now, lock: true }, d = L.diffShow(now, { ...now, display: 'pict0002' }); assert.equal(L.applyDiff(locked, L.underLock(locked, d)).display, 'pict0001');
  now.def = L.snapshot(now); const later = structuredClone(now); later.display = 'pict0002'; later.files.song0001.category = ''; L.toDefault(later); assert.deepEqual([later.display, later.files.song0001.category], ['pict0001', 'Playlist']);
});

// ---- the two events ----
const events = () => { const s = two(), akad = L.newPart('music', 'Salam'); Object.assign(akad, { id: 'akad0001', songs: ['song0001'], category: 'Salam Restu' }); s.others = { akad: [akad] }; return L.cleanShow(s); };
const order = (s, run) => L.partsOf(s, run).map(p => p.name).join();
test('two events: each has its own items, the files are the same, and a show from before is the reception', () => {
  const old = two(); delete old.run; delete old.others; const was = L.cleanShow(old); assert.equal(L.runOf(was).name, 'Wedding reception'); assert.equal(order(was, 'akad'), ''); assert.equal(order(was, 'reception'), old.parts.map(p => p.name).join());
  const s = events(), day = order(s, 'reception'); L.openRun(s, 'akad'); assert.equal(s.run, 'akad'); assert.equal(s.parts.map(p => p.name).join(), 'Salam'); assert.equal(order(s, 'reception'), day); L.openRun(s, 'nowhere'); assert.equal(s.run, 'akad'); L.openRun(s, 'reception'); assert.equal(order(s, 'reception'), day); assert.equal(order(s, 'akad'), 'Salam');
  const bad = L.cleanShow({ ...structuredClone(s), run: 'party', others: { akad: [null, { kind: 'music', name: 'Twice', id: s.parts[0].id }, { kind: 'x' }], party: s.parts } }); assert.equal(bad.run, 'reception'); assert.equal(order(bad, 'akad'), '', 'an item is only in one of them'); assert.deepEqual(Object.keys(bad.others), ['akad']);
});
test('another event is opened on one device while somebody changes both on another, and nothing is lost', () => {
  const s = events(), mine = structuredClone(s), theirs = structuredClone(s), first = s.parts[0].id; L.openRun(mine, 'akad'); mine.parts[0].note = 'slow'; mine.parts.push(Object.assign(L.newPart('music', 'Renjis'), { id: 'akad0002' }));
  theirs.parts[0].note = 'loud'; theirs.parts.push(Object.assign(L.newPart('music', 'Late'), { id: 'late0001' })); theirs.parts.reverse(); theirs.others.akad[0].time = '15:30';
  const a = L.diffShow(s, mine), b = L.diffShow(s, theirs); assert.equal(a.run, 'akad'); assert.equal(L.noChange(a), false); assert.equal(b.run, undefined);
  for (const now of [L.applyDiff(L.applyDiff(s, a), b), L.applyDiff(L.applyDiff(s, b), a)]) { assert.equal(now.run, 'akad'); assert.equal(now.parts.map(p => p.name).join(), 'Salam,Renjis'); assert.equal(now.parts[0].note, 'slow'); assert.equal(now.parts[0].time, '15:30'); const day = L.partsOf(now, 'reception'); assert.equal(day[0].name, 'Late'); assert.equal(day.find(p => p.id === first).note, 'loud'); assert.ok(L.noChange(L.diffShow(now, L.cleanShow(now)))); }
  const only = structuredClone(s); L.openRun(only, 'akad'); assert.equal(L.noChange(L.diffShow(s, only)), false); assert.equal(L.onlyFound(L.diffShow(s, only), s), false); assert.deepEqual(L.diffShow(s, only).gone, []); assert.deepEqual(L.diffShow(s, only).parts, {});
});
test('a page that knows one event changes only that one', () => {
  const s = events(), page = () => { const p = structuredClone(s); delete p.run; delete p.others; return p; }, send = change => { const was = page(), now = page(); change(now); const d = L.diffShow(was, now); delete d.in; delete d.run; return d; };
  const later = structuredClone(s); L.openRun(later, 'akad'); const gone = s.parts[0].id, d = send(p => { p.parts.shift(); p.parts.reverse(); p.parts[0].note = 'x'; }), names = s.parts.slice(1).reverse().map(p => p.name).join();
  for (const at of [s, later]) { const now = L.applyDiff(at, d); assert.equal(now.run, at.run); assert.equal(order(now, 'akad'), 'Salam'); assert.equal(order(now, 'reception'), names); assert.ok(!L.allParts(now).some(p => p.id === gone)); }
  const kept = L.applyDiff(s, send(p => { p.def = L.snapshot(p); delete p.def.run; delete p.def.others; })); assert.equal(kept.def.others.akad[0].name, 'Salam', 'its default has the other event too');
});
test('while the show is locked nobody opens another event', () => {
  const s = events(); s.lock = true; const now = structuredClone(s); L.openRun(now, 'akad'); now.parts[0].name = 'New'; const d = L.underLock(s, L.diffShow(s, now)); assert.ok(L.noChange(L.diffShow(s, L.applyDiff(s, d))));
});
test('files count for both events: where they are used, replaced, deleted, searched and looped', () => {
  const s = events(); s.parts.forEach(p => { p.songs = p.songs.filter(x => x !== 'song0001'); }); s.backgrounds.forEach(b => { b.songs = []; }); assert.deepEqual(L.placesOf(s, 'song0001'), { short: '', all: [], other: ['Akad nikah'] }); assert.deepEqual(L.usedIn(s, 'song0001'), ['Salam (Akad nikah)']); assert.ok(L.categoriesOf(s).includes('Salam Restu')); assert.deepEqual(L.fileCategories(s, s.files.song0001), ['Salam Restu']);
  s.others.akad[0].atEnd = 'endless'; s.files.song0001.turns = null; s.files.song0001.duration = 100; assert.ok(L.toLoop(s).includes('song0001'));
  const a = structuredClone(s); delete a.files.song0001; const now = L.applyDiff(s, L.diffShow(s, a)); assert.deepEqual(L.partsOf(now, 'akad')[0].songs, []); assert.equal(order(now, 'akad'), 'Salam');
  const b = structuredClone(s); b.files.song0009 = { ...b.files.song0001, id: 'song0009' }; assert.deepEqual(L.swapFile(b, 'song0001', 'song0009'), ['Salam (Akad nikah)']); assert.deepEqual(b.others.akad[0].songs, ['song0009']);
});
test('the default holds both events, and a reset leaves the one open that is open', () => {
  const s = events(); s.def = L.snapshot(s); const day = order(s, 'reception'); L.openRun(s, 'akad'); s.parts[0].name = 'Other'; s.parts.push(Object.assign(L.newPart('music', 'More'), { id: 'akad0002' })); s.others.reception.shift(); const news = L.resetNews(s); assert.deepEqual(news.removed, ['More']); assert.equal(news.back.length, 1); assert.deepEqual(news.changed, ['Other']);
  L.toDefault(s); assert.equal(s.run, 'akad'); assert.equal(s.parts.map(p => p.name).join(), 'Salam'); assert.equal(order(s, 'reception'), day); assert.equal(L.resetNews(L.cleanShow(s)), null);
});
test('a background that starts at an item of one event has no place in the other', () => {
  const s = events(), last = s.parts.at(-1).id; s.backgrounds = [L.newBed('All', 'bed00001'), { ...L.newBed('Late', 'bed00002'), from: last }]; const c = L.cleanShow(s); assert.equal(c.backgrounds[1].from, last); assert.equal(L.bedsInOrder(c).length, 2); L.openRun(c, 'akad'); assert.equal(L.cleanShow(c).backgrounds[1].from, last); assert.deepEqual(L.bedsInOrder(c).map(x => x.bed.name), ['All']); assert.equal(L.bedAt(c, 0).name, 'All');
  const now = structuredClone(c); now.others.reception.pop(); const out = L.applyDiff(c, L.diffShow(c, now)); assert.ok(out.backgrounds[1].from !== last && out.others.reception.some(p => p.id === out.backgrounds[1].from), 'the item before it in the same event');
});

test('Display 2 and the pictures that move: they stay in the list, travel to the other devices, and a file that goes leaves them', () => {
  const F = (id, type, name) => ({ id, type, name, size: 1, duration: 9 }), show = L.cleanShow({ ...L.emptyShow(), display: 'phot0001', display2: 'film0001', files: Object.fromEntries([F('phot0001', 'photo', 'A.jpg'), F('film0001', 'video', 'B.mp4'), F('film0002', 'video', 'C.mp4'), F('song0001', 'song', 'D.mp3')].map(f => [f.id, f])),
    parts: [{ ...newPart('music', 'Cake'), songs: ['song0001'], picture: 'film0002' }, { ...newPart('video', 'Words'), video: 'film0001', cover: true }, { ...newPart('photos', 'Photos'), photos: ['phot0001'] }] });
  assert.deepEqual([show.display2, show.parts[0].picture, show.parts[1].cover, show.parts[0].cover], ['film0001', 'film0002', true, false]); assert.equal(L.filmIn(show.parts[0], show.files), 'film0002'); assert.equal(L.filmIn(show.parts[1], show.files), null);
  assert.deepEqual(show.displays, ['phot0001', 'film0001'], 'what the version before calls Display and Display 2'); assert.deepEqual(L.cleanShow({ ...show, displays: ['film0001', 'song0001', 'phot0001', 'film0001', 'none0001'] }).displays, ['film0001', 'phot0001'], 'pictures and videos, each once'); assert.equal(L.cleanShow({ ...show, parts: [{ ...show.parts[1], picture: 'film0002' }] }).parts[0].picture, null, 'only songs have a video as their picture');
  const now = structuredClone(show); now.displays = ['film0002', 'phot0001']; now.parts[1].cover = false; const d = L.diffShow(show, now), there = L.applyDiff(show, d); assert.deepEqual([there.displays, there.display, there.display2, there.parts[1].cover], [['film0002', 'phot0001'], 'phot0001', 'film0002', false]);
  assert.deepEqual(L.usedIn(show, 'film0001'), ['Words', 'Display 2']); const gone = structuredClone(show), at = L.usesOf(gone, 'film0002'), two = L.usesOf(gone, 'film0001'); L.takeOut(gone, 'film0002'); L.takeOut(gone, 'film0001'); assert.deepEqual([gone.parts[0].picture, gone.display2, gone.parts[0].songs], [null, null, ['song0001']]); L.putAgain(gone, 'film0002', at); L.putAgain(gone, 'film0001', two); assert.deepEqual([gone.parts[0].picture, gone.display2, gone.displays], ['film0002', 'film0001', ['phot0001', 'film0001']], 'Undo brings both back');
  const first = structuredClone(show), was = L.usesOf(first, 'phot0001'); L.takeOut(first, 'phot0001'); assert.deepEqual([first.displays, L.usedIn(first, 'film0001')], [['film0001'], ['Words', 'Display']], 'the only one has no number'); L.putAgain(first, 'phot0001', was); assert.deepEqual(first.displays, ['phot0001', 'film0001'], 'at its old place'); assert.ok(L.swapFile(first, 'film0001', 'film0002').includes('Display 2')); assert.deepEqual(first.displays, ['phot0001', 'film0002']);
  show.def = L.snapshot(show); const later = structuredClone(show); later.displays = ['phot0001']; later.parts[0].picture = null; L.toDefault(later); assert.deepEqual([later.displays, later.display2, later.parts[0].picture], [['phot0001', 'film0001'], 'film0001', 'film0002']);
});
test('a page with the version before never takes away what it can’t show', () => {
  const F = (id, type) => ({ id, type, name: `${id}.${type === 'video' ? 'mp4' : type === 'photo' ? 'jpg' : 'mp3'}`, size: 1, duration: 9 }), show = L.cleanShow({ ...L.emptyShow(), display2: 'film0001', files: Object.fromEntries([F('phot0001', 'photo'), F('film0001', 'video'), F('film0002', 'video'), F('film0003', 'video'), F('song0001', 'song'), F('song0002', 'song')].map(f => [f.id, f])),
    parts: [{ ...newPart('music', 'Cake'), songs: ['song0001'], picture: 'film0002' }, { ...newPart('video', 'Words'), video: 'film0003', cover: true }] });
  // What the page before makes of the same list: it leaves out what it doesn't know, and says that it is version 2.
  const before = s => { const x = structuredClone(s); delete x.display2; for (const p of L.allParts(x)) { delete p.cover; if (p.kind === 'music' && x.files[p.picture]?.type === 'video') p.picture = null; } return x; }, sends = change => { const was = before(show), now = structuredClone(was); change(now); const d = L.diffShow({ ...L.emptyShow(), ...was }, { ...L.emptyShow(), ...now }); d.v = 2; delete d.top.display2; return d; }, has = s => [s.display2, s.parts[0].picture, s.parts[1].cover];
  const all = ['film0001', 'film0002', true]; let now = L.applyDiff(show, sends(s => { s.parts[0].songs.push('song0002'); s.parts[1].note = 'Now'; })); assert.deepEqual([has(now), now.parts[0].songs, now.parts[1].note], [all, ['song0001', 'song0002'], 'Now']);
  now = L.applyDiff(show, sends(s => { delete s.files.film0001; delete s.files.film0002; delete s.files.phot0001; })); assert.deepEqual([has(now), !!now.files.film0001, !!now.files.film0002, !!now.files.phot0001], [all, true, true, false], 'files that it believes to be unused');
  now = L.applyDiff(show, sends(s => { s.parts[0].picture = 'phot0001'; })); assert.equal(now.parts[0].picture, 'phot0001', 'a picture that was chosen there counts'); now = L.applyDiff(show, sends(s => { s.def = L.snapshot({ ...L.emptyShow(), ...before(show) }); })); assert.deepEqual(has(now.def), all, 'also in a default that was made there');
  // This version can take all of it away.
  const mine = structuredClone(show); mine.displays = []; L.tellDisplays(mine); mine.parts[0].picture = null; mine.parts[1].cover = false; delete mine.files.film0001; now = L.applyDiff(show, L.diffShow(show, mine)); assert.deepEqual([has(now), !!now.files.film0001], [[null, null, false], false]); assert.deepEqual(has(L.keepUnseen(before(show), show)), all);
});
test('a page that knows one picture and one video for Display changes only those, and takes away none of the others', () => {
  const F = (id, type) => ({ id, type, name: `${id}.${type === 'video' ? 'mp4' : 'jpg'}`, size: 1, duration: 9 }), files = Object.fromEntries([F('phot0001', 'photo'), F('phot0002', 'photo'), F('phot0003', 'photo'), F('film0001', 'video'), F('film0002', 'video'), F('film0003', 'video')].map(f => [f.id, f])), show = L.cleanShow({ ...L.emptyShow(), files, displays: ['film0001', 'phot0001', 'phot0002', 'film0002'] });
  assert.deepEqual([show.display, show.display2], ['phot0001', 'film0001']);
  // What that page makes of the same list, and what it sends.
  const page = s => { const x = structuredClone(s); delete x.displays; return x; }, sends = (from, change) => { const was = page(from), now = structuredClone(was); change(now); const d = L.diffShow(was, now); d.v = 3; delete d.top.displays; return d; }, after = (change, from = show) => L.applyDiff(from, sends(from, change)).displays;
  assert.deepEqual(after(s => { s.showKey = true; }), show.displays); assert.deepEqual(after(s => { s.display = 'phot0003'; }), ['film0001', 'phot0003', 'phot0002', 'film0002'], 'in the place of its picture'); assert.deepEqual(after(s => { s.display2 = null; }), ['phot0001', 'phot0002', 'film0002']); assert.deepEqual(after(s => { s.display = 'phot0002'; }), ['film0001', 'phot0002', 'film0002'], 'never twice');
  assert.deepEqual(after(s => { delete s.files.phot0002; delete s.files.film0002; delete s.files.phot0001; s.display = null; }), ['film0001', 'phot0002', 'film0002'], 'it believes that nobody uses them'); const one = L.cleanShow({ ...show, displays: ['phot0001'] }); assert.deepEqual(after(s => { s.display2 = 'film0003'; }, one), ['phot0001', 'film0003']);
  const kept = L.applyDiff(show, sends(show, s => { s.def = L.snapshot({ ...L.emptyShow(), ...s }); delete s.def.displays; })); assert.deepEqual(kept.def?.displays ?? kept.displays, show.displays, 'also in a default that was made there'); L.toDefault(kept); assert.deepEqual(kept.displays, show.displays);
  assert.deepEqual(L.keepUnseen(L.cleanShow(page(show)), show).displays.toSorted(), show.displays.toSorted(), 'also when it saves everything');
});
test('a video that is added to an item: with songs it is their picture, alone it is the video, and photos leave it over', () => {
  const files = { v: { id: 'v', type: 'video' }, s: { id: 's', type: 'song' }, p: { id: 'p', type: 'photo' }, q: { id: 'q', type: 'photo' } }, songs = { ...newPart('music', 'A'), songs: ['s'] }; assert.deepEqual(L.putIn(songs, files, ['v']), []); assert.deepEqual([songs.kind, songs.picture, songs.songs, songs.video], ['music', 'v', ['s'], null]);
  assert.deepEqual(L.putIn(songs, files, ['p']), []); assert.deepEqual([songs.kind, songs.picture], ['music', 'p'], 'a picture takes its place'); L.putIn(songs, files, ['q']); assert.equal(songs.kind, 'photos'); L.putIn(songs, files, ['v']); assert.deepEqual([songs.kind, songs.picture, songs.photos], ['music', 'v', []]);
  const none = newPart('music', 'B'); L.putIn(none, files, ['v']); assert.deepEqual([none.kind, none.video], ['video', 'v']); const photos = { ...newPart('photos', 'C'), photos: ['p'] }; assert.deepEqual(L.putIn(photos, files, ['v']), ['v']); assert.equal(photos.kind, 'photos');
});
test('a file that was deleted goes back to where it was, and an item that got something else keeps that', () => {
  const s = L.emptyShow(), file = (id, type) => { s.files[id] = { id, type, name: `${id}.x`, ext: 'x', size: 9, duration: 30 }; return id; }, [a, b, film, p1, p2] = [file('songaaaa', 'song'), file('songbbbb', 'song'), file('filmaaaa', 'video'), file('photaaaa', 'photo'), file('photbbbb', 'photo')], part = (kind, more) => Object.assign(L.newPart(kind, kind), more);
  s.parts = [part('music', { songs: [a, b], start: 2, end: 9 }), part('music', { songs: [a], start: 3, end: 8 }), part('video', { video: film, start: 1, end: 5, fadeIn: 0 }), part('photos', { photos: [p1, p2], songs: [b], photoSeconds: 7 }), part('music', { songs: [b], picture: p1 })]; s.backgrounds[0].songs = [b, a]; s.backgrounds[0].photos = [p1]; s.display = p2;
  for (const id of [a, b, film, p1, p2]) { const now = structuredClone(s), at = L.usesOf(now, id); L.takeOut(now, id); assert.deepEqual(L.usedIn(now, id), []); L.putAgain(now, id, at); const want = structuredClone(s); if (id === a) want.parts[0].start = 0; if (id === b) want.parts[0].end = null; assert.deepEqual([now.parts, now.backgrounds, now.display], [want.parts, want.backgrounds, want.display], id); }
  const other = structuredClone(s), at = L.usesOf(other, film); L.takeOut(other, film); other.parts[2].songs = [a]; other.parts.splice(1, 1); L.putAgain(other, film, at); assert.deepEqual([other.parts[1].kind, other.parts[1].video, other.parts[1].songs], ['music', null, [a]]);
});
test('each song of an item has its own way to end, and it goes along when the songs change', async () => {
  const L = await import('../public/js/logic.js'), F = id => ({ id, type: 'song', name: `${id}.mp3`, size: 1, duration: 90 }), files = Object.fromEntries(['song0001', 'song0002', 'song0003'].map(id => [id, F(id)])), show = L.cleanShow({ ...L.emptyShow(), files, parts: [{ ...newPart('music', 'Three'), songs: Object.keys(files), ways: { song0002: 'endless', song0003: 'repeat', none0001: 'repeat', song0001: 'sideways' } }] }), [p] = show.parts;
  assert.deepEqual(p.ways, { song0002: 'endless', song0003: 'repeat' }); assert.deepEqual(['song0001', 'song0002', 'song0003'].map(id => L.wayOf(p, id)), [null, 'endless', 'repeat']); assert.deepEqual(L.toLoop(show), ['song0002'], 'its places to loop are looked for'); assert.equal(partLength(p, files), 270, 'once through');
  L.setWay(p, 'song0003', null); assert.deepEqual(p.ways, { song0002: 'endless' }); L.songsOf(p, l => { l.splice(0, 1); l.splice(1, 1); }); assert.deepEqual([p.ways, p.atEnd, L.wayOf(p, 'song0002')], [{}, 'endless', 'endless'], 'alone it is endless in the words of every version'); L.songsOf(p, l => l.push('song0001')); assert.deepEqual([p.ways, p.atEnd], [{ song0002: 'endless' }, 'stop']);
  L.setWay(p, 'song0001', 'repeat'); L.songsOf(p, l => l.splice(0, 1)); assert.deepEqual([p.ways, p.atEnd], [{ song0001: 'repeat' }, 'stop']); L.setWay(p, 'song0001', 'endless'); assert.deepEqual([p.ways, L.endless(p)], [{}, true]); L.setWay(p, 'song0001', null); assert.deepEqual([p.ways, p.atEnd, L.wayOf(p, 'song0001')], [{}, 'stop', null]);
  p.atEnd = 'repeat'; L.setWay(p, 'song0001', 'repeat'); assert.equal(p.atEnd, 'repeat', 'Repeat item is a switch of its own');
  // Replace gives the new song the same way, and Undo brings it back with the song.
  const swap = structuredClone(show), q = swap.parts[0]; Object.assign(q, { songs: ['song0001', 'song0002'], ways: { song0002: 'repeat' }, atEnd: 'stop' }); L.swapFile(swap, 'song0002', 'song0003'); assert.deepEqual([q.songs, q.ways], [['song0001', 'song0003'], { song0003: 'repeat' }]); const was = L.usesOf(swap, 'song0003'); L.takeOut(swap, 'song0003'); assert.deepEqual(q.ways, {}); L.putAgain(swap, 'song0003', was); assert.deepEqual([q.songs, q.ways], [['song0001', 'song0003'], { song0003: 'repeat' }]);
});
test('a video has its own display and can fill the other screens, and a page from before takes none of that away', async () => {
  const L = await import('../public/js/logic.js'), F = (id, type) => ({ id, type, name: `${id}.x`, size: 1, duration: 90 }), files = Object.fromEntries([F('film0001', 'video'), F('film0002', 'video'), F('phot0001', 'photo'), F('phot0002', 'photo'), F('song0001', 'song'), F('song0002', 'song')].map(f => [f.id, f])), video = o => ({ ...newPart('video', 'Karaoke'), video: 'film0001', ...o }), clean = o => L.cleanShow({ ...L.emptyShow(), files, displays: ['phot0001'], parts: [video(o)] }).parts[0];
  assert.deepEqual([clean({ cover: true, face: 'phot0002' }).face, clean({ cover: true, face: 'film0002' }).face, clean({ cover: true, face: 'film0001' }).face, clean({ cover: true, face: 'song0001' }).face, clean({ face: 'phot0002' }).face, clean({ fill: true }).fill, clean({}).fill], ['phot0002', 'film0002', null, null, null, true, false]);
  const show = L.cleanShow({ ...L.emptyShow(), files, displays: ['phot0001', 'phot0002'], current: 'phot0002', parts: [video({ id: 'item0001', cover: true, face: 'film0002', fill: true }), { ...newPart('music', 'Songs'), id: 'item0002', songs: ['song0001', 'song0002'], ways: { song0001: 'endless' } }] }), its = s => [s.parts[0].cover, s.parts[0].face, s.parts[0].fill, s.parts[1].ways, s.displays, s.current], all = its(show); assert.deepEqual(all, [true, 'film0002', true, { song0001: 'endless' }, ['phot0001', 'phot0002'], 'phot0002']); assert.equal(show.display, 'phot0002', 'the picture that a page from before shows');
  assert.ok(L.usedIn(show, 'film0002').includes('Karaoke')); const gone = structuredClone(show), was = L.usesOf(gone, 'film0002'); L.takeOut(gone, 'film0002'); assert.deepEqual([gone.parts[0].cover, gone.parts[0].face], [true, null], 'guests see the usual display then, never the words'); L.putAgain(gone, 'film0002', was); assert.equal(gone.parts[0].face, 'film0002');
  // The version before knows cover, and nothing else of it.
  const page = s => { const x = structuredClone(s); for (const k of ['displays', 'current']) delete x[k]; for (const p of x.parts) for (const k of ['face', 'fill', 'ways']) delete p[k]; return x; }, sends = change => { const a = page(show), b = structuredClone(a); change(b); const d = L.diffShow(a, b); d.v = 3; for (const k of ['displays', 'current']) delete d.top[k]; return d; }, then = change => its(L.applyDiff(show, sends(change)));
  assert.deepEqual(then(s => { s.parts[0].note = 'x'; s.parts[1].name = 'Y'; s.parts.reverse(); }).slice(4), all.slice(4)); assert.deepEqual(then(s => { s.parts[0].note = 'x'; s.parts[1].name = 'Y'; }), all); assert.deepEqual(then(s => { s.parts[0].cover = false; }).slice(0, 2), [false, null]);
  const d = L.applyDiff(show, sends(s => { s.def = L.snapshot({ ...L.emptyShow(), ...s }); for (const k of ['displays', 'current']) delete s.def[k]; })); L.toDefault(d); assert.deepEqual(its(d).slice(0, 5), all.slice(0, 5), 'also after a reset to a default that was made there');
  assert.deepEqual(its(L.keepUnseen(L.cleanShow(page(show)), show)), all);
});
test('two devices that change the displays or the songs of an item at the same time keep both changes', async () => {
  const L = await import('../public/js/logic.js'), F = (id, type) => ({ id, type, name: `${id}.x`, size: 1, duration: 90 }), files = Object.fromEntries([F('film0001', 'video'), F('phot0001', 'photo'), F('phot0002', 'photo'), F('phot0003', 'photo'), F('song0001', 'song'), F('song0002', 'song')].map(f => [f.id, f]));
  const base = L.cleanShow({ ...L.emptyShow(), files, displays: ['phot0001', 'phot0002'], parts: [{ ...newPart('music', 'Two'), songs: ['song0001', 'song0002'] }] }), ed = f => { const n = structuredClone(base); f(n); L.tellDisplays(n); return n; };
  const both = (a, b) => L.applyDiff(L.applyDiff(base, L.diffShow(base, a)), L.diffShow(base, b));
  const film = ed(s => s.displays.push('film0001')), third = ed(s => s.displays.push('phot0003')), less = ed(s => { s.displays = ['phot0002']; }), other = ed(s => { L.swapFile(s, 'phot0001', 'phot0003'); });
  assert.deepEqual(both(film, third).displays, ['phot0001', 'phot0002', 'film0001', 'phot0003']); assert.deepEqual(both(third, film).displays, ['phot0001', 'phot0002', 'phot0003', 'film0001']);
  assert.deepEqual(both(film, less).displays, ['phot0002', 'film0001']); assert.deepEqual(both(less, film).displays, ['phot0002', 'film0001']); assert.deepEqual(both(film, other).displays, ['phot0003', 'phot0002', 'film0001'], 'the new one takes the place of the old one');
  const one = ed(s => L.setWay(s.parts[0], 'song0001', 'endless')), two = ed(s => L.setWay(s.parts[0], 'song0002', 'repeat')), all = both(one, two); assert.deepEqual(all.parts[0].ways, { song0001: 'endless', song0002: 'repeat' });
  assert.deepEqual(L.mergePart(base.parts[0], two.parts[0], one.parts[0], files).ways, { song0001: 'endless', song0002: 'repeat' }, 'also when the item was open');
  const off = structuredClone(one); L.setWay(off.parts[0], 'song0001', null); assert.deepEqual(L.applyDiff(all, L.diffShow(one, off)).parts[0].ways, { song0002: 'repeat' });
});
test('a file that comes back gets its displays back, and the answer of an older version counts as it was meant', async () => {
  const L = await import('../public/js/logic.js'), F = (id, type) => ({ id, type, name: `${id}.x`, size: 1, duration: 90 }), files = Object.fromEntries([F('film0001', 'video'), F('film0002', 'video'), F('phot0001', 'photo'), F('phot0002', 'photo'), F('phot0003', 'photo'), F('song0001', 'song'), F('song0002', 'song')].map(f => [f.id, f]));
  const make = o => L.cleanShow({ ...L.emptyShow(), files, displays: ['phot0001', 'phot0002'], ...o }), away = (s, id) => { const n = structuredClone(s), was = L.usesOf(n, id); delete n.files[id]; L.takeOut(n, id); const now = L.cleanShow(n); return { now, was, back(more = {}) { const b = structuredClone(now); b.files[id] = files[id]; Object.assign(b, more); L.putAgain(b, id, was); return L.cleanShow(b); } }; };
  const video = { ...newPart('video', 'Karaoke'), video: 'film0001', cover: true, face: 'phot0003', fill: true }, v = away(make({ parts: [video] }), 'film0001'); assert.equal(v.now.parts[0].video, null); const [p] = v.back().parts; assert.equal(p.video, 'film0001'); assert.equal(p.face, 'phot0003'); assert.equal(p.fill, true);
  const d = away(make({ current: 'phot0002' }), 'phot0002'); assert.equal(d.back().current, 'phot0002'); const chosen = d.back({ displays: ['phot0001', 'phot0003'], current: 'phot0003' }); assert.deepEqual(chosen.displays, ['phot0001', 'phot0002', 'phot0003']); assert.equal(chosen.current, 'phot0003', 'the one that was chosen meanwhile stays');
  const old = make(); L.putAgain(old, 'phot0003', { parts: [], beds: [], display: false, display2: false }); assert.deepEqual(old.displays, ['phot0001', 'phot0002']); L.putAgain(old, 'film0002', { parts: [], beds: [], display: false, display2: true }); assert.deepEqual(old.displays, ['phot0001', 'phot0002', 'film0002']); L.putAgain(old, 'phot0003', { parts: [], beds: [], display: true, display2: false }); assert.equal(L.mainDisplay(old), 'phot0001');
  const e = away(make({ parts: [{ ...newPart('music', 'One'), songs: ['song0001'], atEnd: 'endless' }] }), 'song0001'); L.songsOf(e.now.parts[0], l => l.push('song0002')); assert.equal(L.wayOf(e.now.parts[0], 'song0002'), 'endless', 'an endless item stays endless with the right song');
});
test('a page with the version before deletes no display of an item, and an item that it brings back is whole again', async () => {
  const L = await import('../public/js/logic.js'), F = (id, type) => ({ id, type, name: `${id}.x`, size: 1, duration: 90 }), files = Object.fromEntries([F('film0001', 'video'), F('film0002', 'video'), F('film0003', 'video'), F('phot0001', 'photo'), F('phot0003', 'photo')].map(f => [f.id, f]));
  const item = { ...newPart('video', 'Karaoke'), video: 'film0001', cover: true, face: 'phot0003', fill: true }, s = L.cleanShow({ ...L.emptyShow(), files, displays: ['phot0001', 'film0002'], current: 'film0002', parts: [item] }); s.def = L.snapshot(s);
  const none = { v: 3, in: 'reception', top: {}, parts: {}, gone: [], files: {}, noFiles: [], marks: {} }, kept = L.applyDiff(s, { ...none, noFiles: ['phot0003'] }); assert.ok(kept.files.phot0003); assert.equal(kept.parts[0].face, 'phot0003');
  const without = L.applyDiff(s, { ...none, gone: [s.parts[0].id], order: [] }); assert.equal(without.parts.length, 0); const { face, fill, ways, ...known } = s.parts[0], again = L.applyDiff(without, { ...none, parts: { [known.id]: known }, order: [known.id] }); assert.equal(again.parts[0].face, 'phot0003'); assert.equal(again.parts[0].fill, true);
  assert.equal(L.applyDiff(s, { ...none, top: { display2: 'film0003' } }).current, 'film0003', 'the new video takes the place of the current one');
  const off = structuredClone(s); Object.assign(off, { displays: ['phot0001'], current: null, display2: null }); off.parts[0].cover = false; off.parts[0].face = null; const read = L.keepUnseen(off, s, false); assert.deepEqual(read.displays, ['phot0001']); assert.equal(read.parts[0].cover, false, 'what that version does know stays as it saved it');
});
test('No background music goes with an item that loops or repeats, and an older page can still turn it off', () => {
  const part = more => L.cleanShow({ parts: [{ kind: 'music', id: 'aaaa0001', songs: ['song0001'], ...more }], files: { song0001: { id: 'song0001', type: 'song', name: 'a.mp3', ext: 'mp3' } } }).parts[0];
  for (const [more, silent] of [[{ atEnd: 'silence' }, true], [{ atEnd: 'endless', silent: true }, true], [{ atEnd: 'repeat', silent: true }, true], [{ atEnd: 'stop', silent: true }, false], [{ atEnd: 'endless' }, false]]) assert.equal(part(more).silent, silent, JSON.stringify(more));
  const p = part({ atEnd: 'endless', silent: true }); L.setWay(p, p.songs[0], null); assert.equal(p.atEnd, 'silence'); L.setWay(p, p.songs[0], 'endless'); assert.deepEqual([p.atEnd, p.silent], ['endless', true]); L.setSilent(p, false); assert.equal(p.atEnd, 'endless'); L.setWay(p, p.songs[0], null); assert.equal(p.atEnd, 'stop');
});

test('a chosen thumbnail travels with the file: another device drops its own old picture, and an older page doesn’t take the choice away', () => {
  const show = L.emptyShow(), id = 'a'.repeat(16), old = 'data:image/jpeg;base64,AAAA', fresh = 'data:image/jpeg;base64,BBBB'; show.files[id] = { id, type: 'video', name: 'A.mp4', ext: 'mp4', size: 5, duration: 60, online: true, thumb: old };
  const a = L.cleanShow(show), b = structuredClone(a); Object.assign(b.files[id], { thumbAt: 12.3, thumb: fresh }); const d = L.diffShow(a, b); assert.deepEqual([d.marks[id], d.files], [{ thumbAt: 12.3 }, {}]);
  const there = L.applyDiff(a, d).files[id]; assert.deepEqual([there.thumbAt, there.thumb], [12.3, null]); assert.equal(L.cleanShow(L.applyDiff(a, d)).files[id].thumbAt, 12.3);
  const { thumbAt, ...older } = { ...b.files[id], name: 'B.mp4' }; assert.equal(L.applyDiff(b, { v: 7, parts: {}, files: { [id]: older }, marks: {} }).files[id].thumbAt, 12.3);
  a.files[id].online = b.files[id].online = false; assert.equal(L.applyDiff(a, L.diffShow(a, b)).files[id].thumb, fresh, 'one that is only here keeps its new picture');
});

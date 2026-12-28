// Nothing cuts off or begins at full loudness: another song, a step on the timeline, Repeat, Reset, Mute and the background go away softly first, and only then the new one comes in. How long is in Settings.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { saved, seed, start } from './help.mjs';

let app, page, big, ids, list;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms);
const until = async (good, what, ms = 5000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
// Changes the show the way another page of this laptop does.
const change = how => page.evaluate(async how => { const S = await import('/js/store.js'); await navigator.locks.request('wedding-save', async () => { const show = await S.loadShow(); Object.assign(show, how.show); for (const [id, more] of Object.entries(how.parts || {})) Object.assign(show.parts.find(p => p.id === id), more); await S.saveShow(show); }); line.postMessage({ to: 'guest', order: 'reload' }); }, how);
const play = async (name, at = 0) => { await say('play', { id: ids[name], at }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.level === 1, `${name} plays`, 12000); };
// From its first second, also when it is on already.
const begin = async name => { await play(name); await say('moveTo', { at: 0 }); await wait(400); await until(s => s.track === 0 && s.position > 1.5 && s.position < 6 && s.level === 1, 'in its beginning'); };
// What really comes out of the big window, each time after the player looked at its fades: of the item, of the background, and where the song is.
const listen = () => big.evaluate(() => { window.heard = []; window.ear = () => { const p = window.show.player, s = p.on, out = m => !m || m.paused || m.ended || m.muted ? 0 : m.volume; heard.push({ t: performance.now(), item: s?.tracks.length ? out(s.media) : 0, other: Math.max(0, ...p.slots.filter(x => x !== s && x.part && x.tracks.length).map(x => out(x.media))), bed: Math.max(0, ...p.beds.map(b => out(b.media))), at: s?.media?.currentTime ?? 0, song: s?.tracks[s.track]?.id, bedAt: p.bed.media.currentTime, bedSong: p.bed.up }); }; });
const stop = () => big.evaluate(() => { window.ear = null; return heard; });
// How long the sound was going down, was silent and came up again, in seconds.
const shape = (h, of = 'item') => { const top = h[0][of], low = h.findIndex(x => x[of] < 0.02 * top), down = h.findIndex(x => x[of] < 0.97 * top), up = h.findIndex((x, n) => n > low && x[of] > 0.05 * top), full = h.findIndex((x, n) => n > up && x[of] > 0.97 * top), s = (a, b) => (h[b].t - h[a].t) / 1000; assert.ok(low > 0 && up > low && full > up, `down ${down}, silent ${low}, up ${up}, full ${full} of ${h.length}, from ${top}`); return { down: s(down, low), silent: s(low, up), up: s(up, full), low, up1: up }; };
// For a message: when, how loud, and where in which song.
const tell = (h, of = 'item') => h.map(v => `${Math.round(v.t - h[0].t)}:${v[of].toFixed(2)}@${v.at.toFixed(1)}/${String(v.song).slice(0, 2)}`).join(' ');
const near = (v, a, b, what) => assert.ok(v >= a && v <= b, `${what}: ${v}`);
// No sound jumps: from one look to the next it moves only a little.
const smooth = (h, of, most, what) => h.slice(1).forEach((x, n) => { const gap = Math.max(1, (x.t - h[n].t) / 50); assert.ok(Math.abs(x[of] - h[n][of]) <= most * gap + 0.02, `${what}: from ${h[n][of]} to ${x[of]} in ${Math.round(x.t - h[n].t)} ms`); });

before(async () => {
  app = await start(8819); page = app.page; ids = await seed(page); list = Object.values((await saved(page)).files);
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  const song = n => list.find(f => f.name === `Song ${n}.mp3`).id, songs = (await saved(page)).backgrounds; songs[0].songs = [song(1), song(4)];
  await change({ show: { fade: 1, fadePause: 1, backgrounds: songs, background: false }, parts: { [ids['Guests arrive']]: { songs: [song(1), song(4)], volume: 1 } } }); await wait(600);
  await big.evaluate(async () => { const { Player } = await import('/js/player.js'), { tick } = Player.prototype; Player.prototype.tick = function () { window.show = { player: this }; tick.call(this); window.ear?.(); }; }); await wait(300); assert.ok(await big.evaluate(() => !!window.show?.player), 'the player can be looked at');
});
after(() => app?.stop());

test('another song of the same item: the old one goes away for a second, then the new one comes in', async () => {
  await begin('Guests arrive'); const was = await status(); await listen(); await wait(200); await say('moveTo', { at: 20 }); await wait(200); const s = await status();
  assert.deepEqual([s.track, s.position > 19.9 && s.position < 21, s.state], [1, true, 'playing'], 'the pages show the new song at once'); await wait(2600); const h = await stop(), x = shape(h);
  near(x.down, 0.7, 1.3, 'down'); near(x.silent, 0, 0.7, 'silent'); near(x.up, 0.7, 1.3, 'up'); smooth(h, 'item', 0.09, 'the song'); assert.equal(h[x.low - 3].song, was.trackId, 'the old song until it is silent'); assert.ok(h.every(v => v.other === 0)); assert.equal((await status()).track, 1);
});
test('a step inside a song is a short dip, and the song goes on from there', async () => {
  await begin('First dance'); await listen(); await wait(200); await say('moveTo', { at: 15 }); await wait(1200); const h = await stop(), x = shape(h);
  near(x.down, 0.15, 0.5, 'down'); near(x.silent, 0, 0.5, 'silent'); near(x.up, 0.15, 0.5, 'up'); assert.ok(h.at(-1).at > 15.2 && h.at(-1).at < 17, `at ${h.at(-1).at}`); assert.ok(h.filter(v => v.item > 0.02).every(v => v.at < 5 || v.at > 14.9), 'nothing in between is heard');
});
test('two steps right after each other: only the last place comes', async () => {
  await begin('First dance'); await listen(); await page.evaluate(() => { line.postMessage({ to: 'guest', order: 'moveTo', at: 10 }); setTimeout(() => line.postMessage({ to: 'guest', order: 'moveTo', at: 20 }), 60); }); await wait(1200); const h = await stop();
  assert.ok(h.filter(v => v.item > 0.02).every(v => v.at < 5 || v.at > 19.9), `the first place is never heard: ${tell(h)}`); assert.ok((await status()).position > 20.4); assert.equal((await status()).level, 1);
});
test('Pause during the change to another song: it is silent, and Play goes on with the chosen song', async () => {
  await begin('Guests arrive'); await listen(); await say('moveTo', { at: 20 }); await wait(400); await say('pause'); await wait(1900); const h = await stop(); assert.equal(h.at(-1).item, 0); smooth(h, 'item', 0.09, 'the song');
  const s = await status(); assert.deepEqual([s.state, s.track], ['paused', 1]); near(s.position, 19.9, 20.6, 'it stands at the chosen place');
  await say('resume'); const n = await until(s => s.state === 'playing' && s.level === 1, 'on again'); near(n.position, 20, 22.5, 'from the chosen place'); assert.equal(n.track, 1);
});
test('another item during the change to another song: only the item comes', async () => {
  await begin('Guests arrive'); await listen(); await say('moveTo', { at: 20 }); await wait(400); await say('play', { id: ids['Our story'] }); await until(s => s.currentId === ids['Our story'] && s.state === 'playing' && s.level === 1 && !s.held, 'the film', 8000); await wait(900); const h = await stop();
  assert.ok(h.filter(v => v.song === list.find(f => f.name === 'Song 4.mp3').id).every(v => v.item === 0), `the song that was chosen before is never heard: ${tell(h)}`); const s = await status(); assert.deepEqual([s.currentId, s.state], [ids['Our story'], 'playing']);
});
test('an item that is stopped says “Fading out” from the first message on, and Cancel just after it brings nothing back', async () => {
  await begin('First dance'); const told = await page.evaluate(() => new Promise(done => { const all = [], c = new BroadcastChannel('wedding-show'); c.onmessage = e => { if (e.data.type !== 'status') return; const { state, fading } = e.data.status; if (state !== 'waiting') return; all.push(!!fading); if (!fading) { line.postMessage({ to: 'guest', order: 'cancel' }); c.close(); done(all); } }; line.postMessage({ to: 'guest', order: 'fadeOut', seconds: 1 }); }));
  assert.equal(told[0], true, `${told}`); assert.ok(told.length > 2, `${told}`); await wait(900); const s = await status(); assert.deepEqual([s.state, s.currentId], ['waiting', null]);
  await play('First dance'); await say('fadeOut', { seconds: 2 }); await until(s => s.fading, 'on its way'); await wait(500); await say('cancel'); await until(s => s.state === 'playing' && s.currentId === ids['First dance'] && s.level === 1, 'Cancel during the fade keeps it');
});
test('Repeat of a song and of an item goes away before the end, and begins again softly', async () => {
  await play('Cake'); await say('keep', { on: true, one: false }); await until(s => s.rounds, 'Repeat item is on'); await listen(); await until(s => s.position > 2, 'near its end'); await until(s => s.position < 1, 'again'); await wait(900); let h = await stop(); smooth(h, 'item', 0.35, 'the item'); assert.equal((await status()).state, 'playing'); assert.ok(Math.min(...h.map(v => v.item)) < 0.05, 'it was silent in between');
  await say('keep', { on: false, one: false }); await play('First dance'); await say('keep', { on: true, one: true }); await until(s => s.song === 'repeat', 'Repeat song is on'); await say('moveTo', { at: 25.5 }); await until(s => s.position > 25.6 && s.level === 1, 'near its end'); await listen(); await until(s => s.position < 1.5, 'again', 9000); await wait(1200); h = await stop(); assert.ok(Math.min(...h.map(v => v.item)) < 0.05); smooth(h, 'item', 0.35, 'the song'); assert.equal((await status()).level, 1); await say('keep', { on: false, one: true });
});
test('Mute goes away softly and comes back softly, to where it was', async () => {
  await play('First dance'); await say('master', { value: 0.8 }); await wait(500); await listen(); await wait(200); await say('master', { value: 0, mute: true }); await wait(1000); assert.equal((await status()).master, 0); await say('master', { value: 0.8 }); await wait(1000); const h = await stop(), x = shape(h); near(x.down, 0.3, 0.7, 'down'); near(x.up, 0.3, 0.7, 'up'); smooth(h, 'item', 0.14, 'the song'); assert.equal((await status()).state, 'playing');
  await listen(); await say('master', { value: 0, mute: true }); await wait(200); await say('master', { value: 0.8 }); await wait(900); const y = await stop(); smooth(y, 'item', 0.14, 'Mute off again in the middle'); near(y.at(-1).item / h[0].item, 0.97, 1.03, 'as loud as before'); await say('master', { value: 1 }); await wait(300);
});
test('the background: another song, a step inside a song and its own Mute are soft too', async () => {
  await say('pause'); await until(s => s.state === 'paused', 'paused'); await say('background', { on: true }); await until(s => s.bed?.sound > 0.1, 'the background plays', 9000); await wait(2600);
  await listen(); await wait(200); await say('setBed', { next: true }); await wait(4600); let h = await stop(); let x = shape(h, 'bed'); near(x.down, 0.7, 1.3, 'down'); near(x.up, 0.7, 1.3, 'up'); smooth(h, 'bed', 0.09, 'the next song'); assert.notEqual(h[0].bedSong, h.at(-1).bedSong);
  await listen(); await wait(200); await say('bedMoveTo', { at: 15 }); await wait(1300); h = await stop(); x = shape(h, 'bed'); near(x.down, 0.05, 0.4, 'a short dip'); near(h.at(-1).bedAt, 15.3, 17.5, 'the new place');
  await listen(); await wait(200); await say('bedVolume', { mute: true }); await wait(1000); assert.equal((await status()).bedMuted, true); await say('bedVolume', { mute: false }); await wait(1000); h = await stop(); x = shape(h, 'bed'); near(x.down, 0.3, 0.7, 'its Mute'); smooth(h, 'bed', 0.14, 'its Mute');
  await say('background', { on: false }); await until(s => !s.bed || s.bed.sound < 0.01, 'gone'); await wait(2300);
});
test('Reset while something plays: it goes back softly and plays on', async () => {
  await play('Guests arrive', 20); await until(s => s.track === 1 && s.level === 1, 'the second song', 9000); await listen(); await wait(200); await say('moveTo', { at: 0, reset: ids['Guests arrive'] }); await wait(2900); let h = await stop(); shape(h); smooth(h, 'item', 0.21, 'the item'); let s = await status(); assert.deepEqual([s.state, s.track, s.level], ['playing', 0, 1]); near(s.position, 0.8, 3.2, 'from its beginning');
  await say('moveTo', { at: 24 }); await until(s => s.track === 1 && s.level === 1 && s.position > 24, 'in the second song'); await listen(); await wait(200); await say('moveTo', { at: 0, reset: ids['Guests arrive'], song: true }); await wait(1300); h = await stop(); shape(h); s = await status(); assert.deepEqual([s.state, s.track, s.level], ['playing', 1, 1]); near(s.position, 12.2, 14.2, 'from the beginning of its song');
});
test('a place in the last seconds is heard too, and then it goes away; so is a short last song', async () => {
  await begin('First dance'); await listen(); await wait(200); await say('moveTo', { at: 27.9 }); await wait(1900); const h = await stop(); assert.ok(Math.max(...h.filter(v => v.at > 27.8).map(v => v.item)) > 0.9 * h[0].item, 'heard as loud as always first'); await until(s => s.state === 'waiting', 'its end');
  const short = list.find(f => f.name === 'Song 3.mp3').id, long = list.find(f => f.name === 'Song 4.mp3').id; await change({ parts: { [ids['Last song']]: { songs: [long, short], fadeOut: 8 } } }); await wait(400); await play('Last song'); await say('moveTo', { at: 30 }); await listen(); await until(s => s.position > 32.5, 'in the short song'); const x = await stop(); assert.ok(Math.max(...x.filter(v => v.song === short).map(v => v.item)) > 0.5, `the short one is heard: ${tell(x)}`); await until(s => s.state === 'waiting', 'the end', 8000);
});
test('a step back in the last moment of a song: it plays on from there', async () => {
  await change({ parts: { [ids['Last song']]: { songs: [list.find(f => f.name === 'Song 3.mp3').id], fadeOut: 0 } } }); await wait(400); await play('Last song'); await say('moveTo', { at: 3.6 }); await until(s => s.position > 3.7, 'near its end'); await big.evaluate(() => new Promise(ok => { const p = window.show.player, i = setInterval(() => { const m = p.on?.media; if (m && m.duration - m.currentTime < 0.19) { clearInterval(i); p.moveTo(1); ok(); } }, 5); }));
  await wait(700); const s = await status(); assert.equal(s.state, 'playing'); near(s.position, 1.05, 1.9, 'it goes on at once'); await say('fadeOut', { seconds: 0.3 }); await until(s => s.state === 'waiting', 'off');
});
test('Reset twice, and Reset after a song was taken out of the item that plays', async () => {
  const song = n => list.find(f => f.name === `Song ${n}.mp3`).id; await change({ parts: { [ids['Guests arrive']]: { songs: [song(1), song(4), song(2)] } } }); await wait(400); await begin('Guests arrive'); await say('moveTo', { at: 20 }); await until(s => s.track === 1 && s.position > 20.5 && s.level === 1, 'in the second song');
  await say('moveTo', { at: 0, reset: ids['Guests arrive'] }); await wait(300); await say('moveTo', { at: 0, reset: ids['Guests arrive'] }); await until(s => s.track === 0 && s.position > 0.3 && s.level === 1, 'from the beginning'); near((await status()).undo.at, 20.4, 22, 'the place before the first press is kept'); await say('goBack'); await until(s => s.track === 1 && s.position > 20 && s.level === 1, 'and comes back');
  await wait(1100); await change({ parts: { [ids['Guests arrive']]: { songs: [song(4), song(2)] } } }); await wait(500); await say('moveTo', { at: 0, reset: ids['Guests arrive'], song: true }); await wait(1300); let s = await status(); assert.deepEqual([s.trackId, s.state], [song(4), 'playing'], 'the same song'); near(await big.evaluate(() => window.show.player.on.media.currentTime), 0.3, 2.5, 'from its beginning');
  await say('moveTo', { at: 0, reset: ids['Guests arrive'] }); s = await until(s => s.state === 'playing' && !s.held && s.tracks === 2 && s.track === 0 && s.position > 0.5 && s.level === 1, 'the item as it is now', 9000); assert.equal(s.trackId, song(4)); assert.equal(s.currentId, ids['Guests arrive']); await change({ parts: { [ids['Guests arrive']]: { songs: [song(1), song(4)] } } }); await say('fadeOut', { seconds: 0.3 }); await until(s => s.state === 'waiting', 'off'); await wait(600);
});
test('Play after Pause, Speech and Reset take as long as Settings says', async () => {
  await change({ show: { fadePause: 2, fadeMute: 1.5, fadeSeek: 1 } }); await wait(500); await begin('First dance'); await listen(); await say('pause'); await wait(2600); await say('resume'); await wait(2600); let h = await stop(), x = shape(h); near(x.down, 1.6, 2.3, 'Pause'); near(x.up, 1.6, 2.3, 'Play'); smooth(h, 'item', 0.06, 'Pause and Play');
  // Into a speech and out of it. The slider is followed at once meanwhile.
  await say('master', { value: 1 }); await until(s => s.level === 1 && s.sound > 0.9, 'loud'); const way = (h, from, to) => { const a = h.findIndex(v => Math.abs(v.item - from) > 0.03), b = h.findIndex((v, n) => n > a && Math.abs(v.item - to) < 0.03); assert.ok(a > 0 && b > a, tell(h)); return (h[b].t - h[a].t) / 1000; }, top = (await status()).sound;
  await listen(); await wait(150); await say('quiet', { on: true }); await wait(1900); h = await stop(); const low = h.at(-1).item; near(low / h[0].item, 0.18, 0.22, 'a fifth'); near(way(h, h[0].item, low), 1.1, 1.7, 'into the speech'); smooth(h, 'item', 0.06, 'into the speech');
  await listen(); await wait(150); await say('quiet', { on: false }); await wait(1900); h = await stop(); near(h.at(-1).item, h[0].item * 4.5, h[0].item * 5.5, 'as loud as before'); near(way(h, h[0].item, h.at(-1).item), 1.1, 1.7, 'out of the speech'); near((await status()).sound, top - 0.02, top + 0.02, 'loud again');
  await listen(); await wait(150); await say('moveTo', { at: 0, reset: ids['First dance'] }); await wait(2700); h = await stop(); x = shape(h); near(x.down, 0.7, 1.3, 'Reset, down'); near(x.up, 0.7, 1.3, 'Reset, up'); assert.equal((await status()).level, 1);
});
// How much of it guests see, from one look to the next.
const watch = (what, ms) => big.evaluate(([what, ms]) => new Promise(ok => { const out = [], from = performance.now(), look = () => { out.push([performance.now() - from, ...[...document.querySelectorAll(what)].map(e => Number(getComputedStyle(e).opacity))]); performance.now() - from < ms ? requestAnimationFrame(look) : ok(out); }; look(); }), [what, ms]);
// How long it was on its way, in seconds, for one of them.
const took = (seen, n = 1) => { const a = seen.findIndex(v => Math.abs(v[n] - seen[0][n]) > 0.03), b = seen.findIndex((v, i) => i > a && Math.abs(v[n] - seen.at(-1)[n]) < 0.03); assert.ok(a > 0 && b > a, `from ${seen[0][n]} to ${seen.at(-1)[n]}`); return (seen[b][0] - seen[a][0]) / 1000; };
test('Display and photos take as long as Settings says, and nobody sees an item behind its Display before that lies over it', async () => {
  await change({ show: { fadeDisplay: 2 } }); await wait(500); await play('Our story'); let look = watch('.curtain', 2800); await wait(200); await say('black', { on: true }); near(took(await look), 1.6, 2.2, 'Display comes'); look = watch('.curtain', 2800); await wait(200); await say('black', { on: false }); near(took(await look), 1.6, 2.2, 'and goes'); await wait(400);
  await change({ parts: { [ids['Our story']]: { cover: true } } }); await wait(400); await play('First dance'); await wait(500); look = watch('.curtain,.slot', 4500); await wait(200); await say('play', { id: ids['Our story'] }); const seen = await look, film = 1 + await big.evaluate(() => [...document.querySelectorAll('.curtain,.slot')].findIndex(e => window.show.player.on.box === e)), before = seen.filter(v => v.at(-1) < 0.99); assert.ok(seen.at(-1).at(-1) > 0.99, 'the Display is there'); assert.ok(before.length > 20 && before.every(v => v[film] < 0.02), 'the film stays hidden until then'); assert.ok(seen.at(-1)[film] > 0.9, 'and is behind it after that'); await change({ parts: { [ids['Our story']]: { cover: false } } }); await wait(2800);
  const photo = list.find(f => f.name === 'Photo 1.jpg').id, other = list.find(f => f.name === 'Photo 2.jpg').id; await say('play', { id: `file:${photo}` }); await wait(2600); look = watch('.still', 3000); await wait(200); await say('play', { id: `file:${other}` }); const both = await look, up = both[0][1] < 0.5 ? 1 : 2; near(took(both, up), 1.6, 2.2, 'another photo'); await say('photoAway'); await wait(2300); await change({ show: { fadeDisplay: 0.8, fadePause: 1, fadeMute: 0.5, fadeSeek: 0.3 } }); await wait(400);
});
test('with every fade at 0 it is the old way: at once', async () => {
  await change({ show: { fade: 0, fadePause: 0, fadeSong: 0, fadeBed: 0, fadeMute: 0, fadeSeek: 0, fadeDisplay: 0 } }); await wait(500); await say('play', { id: ids['Guests arrive'] }); await until(s => s.currentId === ids['Guests arrive'] && s.state === 'playing' && s.position > 0.6, 'plays');
  await listen(); await wait(200); await say('master', { value: 0, mute: true }); await wait(400); await say('master', { value: 1 }); await wait(400); let h = await stop(), x = shape(h); near(x.down, 0, 0.09, 'Mute'); near(x.up, 0, 0.09, 'sound again');
  await say('moveTo', { at: 20 }); await until(s => s.track === 1 && s.position > 20.2 && s.level === 1, 'the other song'); await listen(); await say('pause'); await wait(500); h = await stop(); assert.equal(h.at(-1).item, 0); assert.ok(h.filter(v => v.item > 0).length < 12, `${h.filter(v => v.item > 0).length} looks until it is silent`); await say('resume'); await until(s => s.state === 'playing' && s.level === 1, 'on again');
  await listen(); await wait(150); await say('quiet', { on: true }); await wait(400); h = await stop(); near(h.at(-1).item / h[0].item, 0.18, 0.22, 'a fifth'); assert.ok(h.filter(v => v.item > 0.25 * h[0].item && v.item < 0.95 * h[0].item).length < 2, 'Speech, at once'); await say('quiet', { on: false }); await wait(300);
  const look = watch('.curtain', 900); await wait(200); await say('black', { on: true }); const seen = await look; assert.ok(seen.at(-1)[1] === 1 && seen.every(v => v[1] === 0 || v[1] === 1), 'Display, at once'); await say('black', { on: false });
  await change({ show: { fade: 3, fadePause: 3, fadeSong: 1, fadeBed: 2, fadeMute: 0.5, fadeSeek: 0.3, fadeDisplay: 0.8 } }); await wait(400); assert.deepEqual(app.errors, []);
});

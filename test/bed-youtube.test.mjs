// YouTube songs in a background: they play through YouTube's own player of sound only, with fades, Speech, the right second and no overlap with items.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { seed, start } from './help.mjs';
import { youtube } from './youtube.mjs';

const ytId = (video, audio = true) => `yt${[...video].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}${audio ? 'a' : ''}`;
const YT = { piano: ytId('pianopiano1'), ad: ytId('adfirstadf1'), refused: ytId('refusedref1') };
const OWN = 'Speakers (Realtek)', EARS = 'Headphones (Buds Stereo)', NEW = 'Hall (HDMI Audio)';
const sinkIdOf = n => `id-${n.replace(/\W/g, '')}`;
// The same pretend Windows outputs as speakers.test.mjs: hall HDMI chosen for guests, Realtek left as Windows' own output.
const pretend = () => {
  const vd = () => JSON.parse(localStorage.getItem('vd') || '{"named":true,"def":"Speakers (Realtek)","outs":["Speakers (Realtek)"]}'), id = n => `id-${n.replace(/\W/g, '')}`;
  const list = () => { const v = vd(); return v.named ? [{ kind: 'audiooutput', deviceId: 'default', label: `Default - ${v.def}`, groupId: `g${id(v.def)}` }, ...v.outs.map(n => ({ kind: 'audiooutput', deviceId: id(n), label: n, groupId: `g${id(n)}` }))] : [{ kind: 'audiooutput', deviceId: '', label: '', groupId: '' }]; };
  navigator.mediaDevices.enumerateDevices = async () => list(); navigator.mediaDevices.getUserMedia = async () => { localStorage.setItem('vd', JSON.stringify({ ...vd(), named: true })); return { getTracks: () => [] }; };
  const sinks = new WeakMap();
  for (const P of [HTMLMediaElement.prototype, AudioContext.prototype]) { Object.defineProperty(P, 'sinkId', { configurable: true, get() { return sinks.get(this) || ''; } }); P.setSinkId = async function (x) { await 0; if (x && !vd().outs.some(n => id(n) === x)) throw new DOMException('gone', 'NotFoundError'); sinks.set(this, x); }; }
};
const trackMedia = () => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { (window.__media ||= []).push(this); return play.apply(this, a); };
};

let app, page, big, ids, mp3 = {}, yt;
const wait = ms => new Promise(r => setTimeout(r, ms));
const status = () => page.evaluate(() => window.st || {});
const say = (order, more = {}) => page.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]);
const until = async (what, fn, ms = 12000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(70); } throw new Error(`Never happened: ${what} (${JSON.stringify(last)})`); };
const untilS = async (what, good, ms = 12000) => until(what, async () => { const s = await status(); return good(s) ? s : false; }, ms);

// Fresh player and background(s) for each story, so nothing leaks from one story into the next.
async function resetBeds(beds, firstSongs = []) {
  await page.evaluate(async ([beds, firstSongs]) => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), by = {};
    for (const f of Object.values(show.files)) by[f.name.replace(/\.\w+$/, '')] = f.id;
    for (const b of beds) for (const s of b.yts || []) show.files[s.id] = L.tubeFile({ id: s.id, name: s.name, duration: s.duration || 60, type: 'song' });
    show.backgrounds = beds.map(b => Object.assign(L.newBed(b.name), { name: b.name, songs: b.songs, photos: b.photos || [], video: b.video || null }));
    Object.assign(show, { background: true, fade: 1, fadePause: 1, fadeBed: 0.8 });
    await S.saveShow(show);
  }, [beds, firstSongs]);
  await page.reload(); await page.waitForSelector('body[data-app]');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  if (!big || big.isClosed()) [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]);
  else { await big.reload(); }
  await big.waitForSelector('#setup'); await big.click('#setup');
  await untilS('the projector is ready and listening', s => s.ready && s.state === 'waiting', 15000);
  await wait(350);
}

const probe = () => big.evaluate(() => ({
  tubes: (window.tubes || []).map(t => ({ id: t.id, gone: !!t.gone, state: t.state, quiet: !!t.quiet, vol: t.vol, at: t.getCurrentTime() })),
  audible: (window.tubes || []).filter(t => !t.gone && t.state === 1 && !t.quiet && t.vol > 0.5).map(t => ({ id: t.id, vol: t.vol, at: t.getCurrentTime() })),
  liveFrames: [...document.querySelectorAll('.tubeSong iframe')].length,
  tubeOpacity: [...document.querySelectorAll('.tubeSong')].map(e => +getComputedStyle(e).opacity),
  files: (window.__media || []).filter(el => el.tagName === 'AUDIO').map(el => ({ src: el.getAttribute('src') || '', paused: el.paused, vol: el.volume, muted: el.muted, at: el.currentTime })),
}));
const playingFiles = async () => (await probe()).files.filter(f => !f.paused && !f.muted && f.vol > 0.005 && f.src);

before(async () => {
  app = await start(8791);
  await app.context.addInitScript(pretend); await app.context.addInitScript(trackMedia);
  yt = await youtube(app.context);
  page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('#list .row');
  mp3 = await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), m = {}; for (const f of Object.values(show.files)) m[f.name.replace(/\.\w+$/, '')] = f.id; return m; });
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
});
after(() => app?.stop());

test('a YouTube background song with a pre-roll plays only when its music starts, then fades in', async () => {
  await resetBeds([{ name: 'Songs from YouTube', songs: [YT.ad], yts: [{ id: YT.ad, name: 'With something before it', duration: 40 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  const samples = []; const t0 = Date.now();
  // Watch across the 4.5s fallback timer and the ~5.5s ad in the pretend YouTube.
  while (Date.now() - t0 < 9500) {
    const p = await probe(), ytTube = p.tubes.find(t => t.id === 'adfirstadf1');
    samples.push({ ms: Date.now() - t0, state: ytTube?.state, quiet: ytTube?.quiet, vol: ytTube?.vol || 0, audible: p.audible.length, sound: (await status()).bed?.sound ?? 0 });
    if (samples.at(-1).audible && samples.at(-1).vol > 0.2) break;
    await wait(250);
  }
  // Never a single moment of ad sound while YouTube is not in state 1 (playing the music).
  assert.ok(samples.length > 8, JSON.stringify(samples.slice(0, 4)));
  for (const x of samples) if (x.state !== 1) assert.ok(x.quiet !== false || x.vol === 0, `no ad sound during state ${x.state}: ${JSON.stringify(x)}`);
  const afterTimer = samples.filter(x => x.ms > 4550 && x.ms < 5300 && x.state !== 1);
  for (const x of afterTimer) assert.equal(x.vol, 0, `still silent after the fallback timer while music has not begun: ${JSON.stringify(x)}`);
  const s = await untilS('the YouTube background song fades up to its volume', s => s.bed && s.bg?.song === YT.ad && s.bed.sound > 0.3, 8000);
  assert.equal(s.background, true); assert.equal(s.problem, null);
  const p = await probe(); assert.equal(p.audible.some(t => t.id === 'adfirstadf1'), true, JSON.stringify(p));
  // Its picture never covers the background: the container for its frame is transparent everywhere.
  assert.ok(p.tubeOpacity.length && p.tubeOpacity.every(o => o === 0), `tube boxes invisible: ${p.tubeOpacity}`);
  // The item before it never had a file playing for this song: only its own <audio> stays quiet.
  assert.equal(p.files.filter(f => !f.paused && f.vol > 0.01).length, 0, 'no file element of the background is playing sound alongside YouTube');
});

test('an MP3 song can follow a YouTube song and the other way round, with only one heard', async () => {
  await resetBeds([{ name: 'Mixed', songs: [mp3['Song 4'], YT.piano, mp3['Song 1']], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }], photos: [mp3['Photo 1']] }]);
  // First: YouTube from the start (second in list — choose it directly).
  await say('setBed', { song: YT.piano }); await say('background', { on: true });
  await untilS('YouTube song heard in background', s => s.bed && s.bg?.song === YT.piano && s.bed.sound > 0.3);
  let p = await until('audible YouTube in probe', async () => { const x = await probe(); return x.audible.some(t => t.id === 'pianopiano1') ? x : false; });
  assert.equal(p.files.filter(f => !f.paused && f.vol > 0.01).length, 0, 'no background MP3 audible under YouTube');

  // Now a file song takes over: YouTube must go quiet and its frame go away.
  await say('setBed', { song: mp3['Song 4'] });
  await untilS('MP3 follows YouTube', s => s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.3, 9000);
  await until('only the MP3 is heard', async () => { const x = await probe(); return !x.audible.length && x.files.some(f => !f.paused && !f.muted && f.vol > 0.05) && x.liveFrames === 0; }, 9000);

  // And a YouTube song again after that file: file pauses, YouTube plays.
  await say('setBed', { song: YT.piano });
  await untilS('YouTube after MP3', s => s.bg?.song === YT.piano && s.bed?.sound > 0.3, 9000);
  await until('YouTube alone heard again', async () => { const x = await probe(); return x.audible.some(t => t.id === 'pianopiano1') && !x.files.some(f => !f.paused && !f.muted && f.vol > 0.005 && f.src); }, 9000);
});

test('a YouTube background song goes on from where it was after an item, and is silent under the item', async () => {
  await resetBeds([{ name: 'One YouTube', songs: [YT.piano], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  const s0 = await untilS('YouTube playing and audible', s => s.bg?.song === YT.piano && s.bed?.sound > 0.3 && s.bg.at > 1, 10000);
  // Seek it to a clear second so a restart from 0 would be obvious.
  await say('bedMoveTo', { at: 23 }); await untilS('moved to 23s', s => (s.bg?.at ?? 0) > 22 && s.bed?.sound > 0.2, 9000);
  await wait(1200); const before = (await status()).bg.at; assert.ok(before > 23 && before < 27, `before the item: ${before}`);

  await say('play', { id: ids['Our story'] });
  await untilS('item playing', s => s.state === 'playing' && s.currentId === ids['Our story'] && s.position > 0.5);
  assert.equal((await status()).bed, null, 'no background marked on under the item');
  // Once its fade has passed, YouTube's player itself stands still (not just turned down).
  await until('YouTube iframe is paused under the item', async () => { const p = await probe(); const y = p.tubes.find(t => t.id === 'pianopiano1'); return p.audible.length === 0 && (y.gone || y.state === 2); }, 9000);
  const heldAt = await big.evaluate(() => window.tubes.find(t => t.id === 'pianopiano1' && !t.gone)?.getCurrentTime() ?? 0);

  // Pause the item: the background comes back after its pause delay, on the same YouTube song, not at 0.
  await page.click('#play'); await untilS('item paused', s => s.state === 'paused');
  const s1 = await untilS('background returns after Pause', s => s.bed?.sound > 0.3 && s.bg?.song === YT.piano, 12000);
  assert.ok(s1.bg.at > 20, `goes on where it was rather than starting again: ${s1.bg.at} (stopped around ${heldAt})`);
  assert.ok(Math.abs(s1.bg.at - Math.max(heldAt, before)) < 4, `near where it stopped: ${s1.bg.at} vs ${heldAt}`);
  await until('the same YouTube song is heard again', async () => { const p = await probe(); return p.audible.some(t => t.id === 'pianopiano1' && t.at > 20); }, 8000);
  const again = await probe(); assert.equal(again.audible.length, 1, 'one background stream heard');
});

test('a YouTube background song fades, goes down with Speech, and respects background Mute and volume', async () => {
  await resetBeds([{ name: 'Speech check', songs: [YT.piano], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  await untilS('playing and up to volume', s => s.bed?.sound > 0.35 && s.bg?.song === YT.piano, 10000);
  const baseVol = (await probe()).audible.find(t => t.id === 'pianopiano1')?.vol || 0; assert.ok(baseVol > 0);

  await say('quiet', { on: true });
  await until('Speech makes the YouTube background softer', async () => { const v = (await probe()).audible.find(t => t.id === 'pianopiano1')?.vol || 0; return v > 0 && v < baseVol * 0.6; }, 7000);
  await say('quiet', { on: false });
  await until('Speech off brings the volume back', async () => { const v = (await probe()).audible.find(t => t.id === 'pianopiano1')?.vol || 0; return v >= baseVol * 0.85; }, 7000);

  await say('bedVolume', { mute: true });
  await until('background Mute silences it without stopping YouTube', async () => { const p = await probe(), y = p.tubes.find(t => t.id === 'pianopiano1'); return p.audible.length === 0 && y && !y.gone && y.state === 1; }, 7000);
  await say('bedVolume', { mute: false });
  await until('un-mute brings it back', async () => (await probe()).audible.some(t => t.id === 'pianopiano1' && t.vol >= baseVol * 0.8), 7000);

  await say('fadeOut', { seconds: 0.4 }); await say('background', { on: false });
  await until('switched off: silent and stopped', async () => { const p = await probe(); const y = p.tubes.find(t => t.id === 'pianopiano1'); return !p.audible.length && (!y || y.gone || y.state === 2); }, 7000);
});

test('a YouTube song that fails goes to the next background song; if none can play, it says so plainly', async () => {
  await resetBeds([{ name: 'Refused then MP3', songs: [YT.refused, mp3['Song 4']], yts: [{ id: YT.refused, name: 'Not outside YouTube', duration: 200 }] }]);
  await say('background', { on: true }); // starts on its first song: the refused YouTube link
  await untilS('refused YouTube skipped to the MP3', s => s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.25, 12000);
  await until('MP3 playing and failed YouTube closed', async () => { const p = await probe(); return p.files.some(f => !f.paused && f.vol > 0.05) && !p.audible.length && p.tubes.every(t => t.gone); }, 9000);

  // Nothing but the refused link: background turns off with a readable warning.
  await resetBeds([{ name: 'Only refused', songs: [YT.refused], yts: [{ id: YT.refused, name: 'Not outside YouTube', duration: 200 }] }]);
  await say('background', { on: true });
  const s = await untilS('a clear problem is shown', s => !!s.problem?.text, 15000);
  assert.match(s.problem.text, /YouTube/); assert.equal(s.bed, null, 'not pretending to play');
  await until('warning chip visible on the screen', async () => (await page.innerText('#player')).includes(s.problem.text), 8000);
});

test('when the internet drops mid-song it says so, recovers when back, and moves on to an MP3 when it stays off', async () => {
  await resetBeds([{ name: 'Net check', songs: [YT.piano, mp3['Song 4']], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }] }]);
  await say('background', { on: true });
  await untilS('YouTube heard first', s => s.bg?.song === YT.piano && s.bed?.sound > 0.3 && s.bg.at > 1.5, 10000);

  // Buffering stall without an error event: says something after ~6s, then goes on by itself when playback returns.
  await big.evaluate(() => { const y = window.tubes.find(t => t.id === 'pianopiano1' && !t.gone); y.turn(3); });
  await untilS('a waiting message while stalled', s => /YouTube background song is waiting/.test(s.problem?.text || ''), 10000);
  await big.evaluate(() => { const y = window.tubes.find(t => t.id === 'pianopiano1' && !t.gone); y.turn(1); });
  await untilS('stall clears and music goes on', s => s.problem === null && s.bed?.sound > 0.2, 8000);
  await until('YouTube is audible again', async () => (await probe()).audible.some(t => t.id === 'pianopiano1'), 8000);

  // Now the connection really goes away: YouTube buffers (no error event) and after the offline grace the local MP3 takes over.
  await app.context.setOffline(true); await big.evaluate(() => { dispatchEvent(new Event('offline')); const y = window.tubes.find(t => t.id === 'pianopiano1' && !t.gone); y?.turn(3); });
  await until('local MP3 takes over and plays from its local file without internet', async () => { const p = await probe(), s = await status(); return s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.2 && p.files.some(f => !f.paused && !f.muted && f.vol > 0.2 && f.src.startsWith('blob:')); }, 25000);
  await app.context.setOffline(false); await big.evaluate(() => dispatchEvent(new Event('online')));
});

test('the wrong-speaker warning includes a YouTube background song and goes when a file song plays', async () => {
  await resetBeds([{ name: 'Speaker check', songs: [YT.piano, mp3['Song 4']], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }] }]);
  await big.evaluate(([o, e, n]) => {
    localStorage.setItem('vd', JSON.stringify({ named: true, def: o, outs: [o, e, n] }));
    const id = x => `id-${x.replace(/\W/g, '')}`; localStorage.setItem('wedding-show-sound', JSON.stringify({ ears: { id: id(e), name: e }, last: { id: id(n), name: n }, beside: [o] }));
  }, [OWN, EARS, NEW]);
  await big.reload(); await big.waitForSelector('#setup'); await big.click('#setup');
  await untilS('projector back with speakers chosen', s => s.ready, 12000);
  await say('background', { on: true });
  await untilS('YouTube heard', s => s.bg?.song === YT.piano && s.bed?.sound > 0.25, 10000);
  const want = `YouTube plays in ${OWN}, not in ${NEW}. Choose ${NEW} in Windows`;
  await until('wrong-speaker warning for background YouTube', async () => (await page.innerText('#warn')).replace(/\s+/g, ' ').includes(want), 8000);
  await say('setBed', { song: mp3['Song 4'] });
  await untilS('MP3 playing instead', s => s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.2, 10000);
  await until('speaker warning clears for MP3', async () => !(await page.innerText('#warn')).includes('YouTube plays in'), 8000);
  // Clean storage back for anything after.
  await big.evaluate(() => localStorage.removeItem('wedding-show-sound'));
});

// Watches a YouTube song that was started by something else (not by our own start/skip fade) while its pre-roll ad runs.
// Guests must hear nothing until the music itself is in state 1, even after YouTube's 4.5s answer timer.
async function watchAdUntilMusic(label, adVideoId, nextSongId, adMs = 13000) {
  await big.evaluate(ms => { window.__adMs = ms; }, adMs);
  const t0 = Date.now(), samples = []; let musicAt = null;
  while (Date.now() - t0 < adMs + 9000) {
    const x = await big.evaluate(id => {
      const yt = (window.tubes || []).find(t => t.id === id && !t.gone);
      const mp3s = (window.__media || []).filter(el => el.tagName === 'AUDIO' && !el.paused && !el.muted && el.volume > 0.01 && el.getAttribute('src')).length;
      return yt ? { state: yt.state, quiet: yt.quiet, vol: yt.vol, mp3s } : { state: null, mp3s };
    }, adVideoId);
    const ms = Date.now() - t0;
    if (x.state === 1) { musicAt = musicAt ?? ms; }
    if (musicAt === null) samples.push({ ms, ...x });
    if (musicAt !== null && ms > musicAt + 800) break;
    await wait(120);
  }
  assert.ok(musicAt !== null, `${label}: music never began after the ad: ${JSON.stringify(samples.slice(-5))}`);
  // YouTube only sounds while playing or buffering an ad (states 1 and 3); state -1 is unstarted before playVideo has even been sent.
  const forGuests = samples.filter(s => (s.state === 3 || s.state === 1) && !(s.quiet === true || s.vol === 0));
  assert.equal(forGuests.length, 0, `${label}: ad was audible to guests on ${forGuests.length} samples (first: ${JSON.stringify(forGuests[0])})`);
  // Specifically past the 4.5s fallback timer where play() answers early: hard mute and zero volume, and no MP3 sounding alongside.
  const late = samples.filter(s => s.ms > 5000);
  assert.ok(late.length >= 10, `${label}: expected samples past the 4.5s timer while ad still on: ${late.length}`);
  for (const s of late) {
    assert.equal(s.quiet, true, `${label}: not muted during ad after 5s: ${JSON.stringify(s)}`);
    assert.equal(s.vol, 0, `${label}: YouTube volume not 0 during ad after 5s: ${JSON.stringify(s)}`);
  }
  for (const s of samples) if (s.state !== null) assert.equal(s.mp3s, 0, `${label}: an MP3 element is sounding over YouTube load: ${JSON.stringify(s)}`);
  // Once the song itself begins, it must rise to normal background volume.
  await untilS(`${label}: song fades up after ad`, s => s.bed && s.bg?.song === nextSongId && s.bed.sound > 0.25, 10000);
  await until(`${label}: YouTube song audible after ad`, async () => (await probe()).audible.some(t => t.id === adVideoId && t.vol > 0.2), 8000);
  return samples;
}

test('natural end: an MP3 ending by itself into a YouTube song never lets guests hear the pre-roll ad', async () => {
  await resetBeds([{ name: 'MP3 ends into YouTube ad', songs: [mp3['Song 4'], YT.ad], yts: [{ id: YT.ad, name: 'With something before it', duration: 40 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  await untilS('MP3 playing at full background volume', s => s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.25, 10000);
  await until('MP3 element audible', async () => (await playingFiles()).length > 0, 5000);

  // Set the 13s ad before the song ends, then let the MP3 finish by itself near its end (real ended event, no synthetic dispatch).
  await big.evaluate(() => { window.__adMs = 13000; });
  await big.evaluate(() => { const a = (window.__media || []).filter(el => el.tagName === 'AUDIO' && !el.paused && el.getAttribute('src')).at(-1); a.currentTime = a.duration - 0.5; });
  await until('background moved on to the YouTube song by itself', async () => (await probe()).tubes.some(t => t.id === 'adfirstadf1' && !t.gone), 6000);

  const samples = await watchAdUntilMusic('MP3 natural end', 'adfirstadf1', YT.ad, 13000);
  assert.ok(samples.length > 20, 'watched across the ad');
  assert.equal(await playingFiles().then(l => l.length), 0, 'no background MP3 playing alongside YouTube music');
});

test('natural end: a YouTube song ending by itself into another YouTube song never lets guests hear the pre-roll ad', async () => {
  await resetBeds([{ name: 'YT ends into YT ad', songs: [YT.piano, YT.ad], yts: [{ id: YT.piano, name: 'Piano for a wedding', duration: 60 }, { id: YT.ad, name: 'With something before it', duration: 40 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  await untilS('first YouTube song playing at full background volume', s => s.bg?.song === YT.piano && s.bed?.sound > 0.25, 10000);
  await until('first YouTube song audible', async () => (await probe()).audible.some(t => t.id === 'pianopiano1'), 8000);

  // Let the first YouTube video reach its end by itself: Tube's own tick sees the end of its duration and fires ended -> next().
  await big.evaluate(() => { window.__adMs = 13000; const t = window.tubes.find(x => x.id === 'pianopiano1' && !x.gone); t.at = t.about.duration - 0.32; t.since = performance.now(); });
  await until('next YouTube song loaded by itself', async () => (await probe()).tubes.some(t => t.id === 'adfirstadf1' && !t.gone), 6000);

  const samples = await watchAdUntilMusic('YouTube natural end', 'adfirstadf1', YT.ad, 13000);
  assert.ok(samples.length > 20, 'watched across the ad');
});

test('natural end: if YouTube ad slot itself un-mutes and raises its own volume mid-ad, the background silences it again', async () => {
  await resetBeds([{ name: 'Ad slot resets sound', songs: [mp3['Song 4'], YT.ad], yts: [{ id: YT.ad, name: 'With something before it', duration: 40 }], photos: [mp3['Photo 1']] }]);
  await say('background', { on: true });
  await untilS('MP3 playing before it', s => s.bg?.song === mp3['Song 4'] && s.bed?.sound > 0.25, 10000);
  await big.evaluate(() => { window.__adMs = 13000; const a = (window.__media || []).filter(el => el.tagName === 'AUDIO' && !el.paused && el.getAttribute('src')).at(-1); a.currentTime = a.duration - 0.5; });
  await until('ad playing in state 3', async () => (await probe()).tubes.some(t => t.id === 'adfirstadf1' && t.state === 3 && !t.gone), 8000);
  // Well past the 4.5s answer timer, while still inside the 13s pre-roll ad: YouTube's ad engine unmutes itself without asking the page.
  await wait(5200);
  await big.evaluate(() => { const t = window.tubes.find(x => x.id === 'adfirstadf1' && !x.gone); t.quiet = false; t.vol = 100; });
  await until('background silences YouTube again by itself', async () => (await probe()).tubes.some(t => t.id === 'adfirstadf1' && !t.gone && t.quiet === true && t.vol === 0), 1600);
  // Still no leak afterwards either.
  const p = await probe(), yt = p.tubes.find(t => t.id === 'adfirstadf1' && !t.gone);
  assert.ok(yt && yt.state !== 1 && yt.quiet === true && yt.vol === 0, JSON.stringify(yt));
});

test('nothing went wrong on the way', () => assert.deepEqual(app.errors.filter(e => !/ERR_|status of (404|416|503)|WebSocket|Failed to load resource/.test(e)), []));

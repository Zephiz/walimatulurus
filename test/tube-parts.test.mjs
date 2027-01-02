// Quick tests of the parts for YouTube: how such a video stands in the show, and what the server asks Google. Nothing here goes to the internet.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/js/logic.js';
import worker from '../worker/worker.js';
import { forget, secondsOf, tube } from '../worker/tube.js';
import { beginYtReplace, dlJobs, downloadTube, endYtReplace, localFileId, ytReplace, nameFromHeaders, readStream } from '../public/js/tubedl.js';
import { doorHere } from '../scripts/serve.mjs';

const real = globalThis.fetch, KEY = 'the-secret-key', at = 'https://show.test'; let asked = [];
afterEach(() => { globalThis.fetch = real; asked = []; forget(); });
// Google, as it answers. how: what to answer instead.
const google = (how = {}) => { globalThis.fetch = async (url, init) => {
  const u = new URL(url); asked.push({ u, key: init?.headers?.['X-Goog-Api-Key'] }); if (u.hostname === 'i.ytimg.com') return how.noBig && u.pathname.includes('hq720') ? new Response('', { status: 404 }) : new Response('jpg'); if (how.throws) throw new Error(`no way, ${KEY}`); if (how.status) return Response.json({ error: { errors: [{ reason: how.reason }] } }, { status: how.status });
  if (how.none) return Response.json({ items: [] }); const ids = ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee', 'fffffffffff']; if (u.pathname.endsWith('/search')) return Response.json({ items: ids.map(videoId => ({ id: { videoId } })) });
  const one = (id, more = {}, long = 'PT3M5S') => ({ id, snippet: { title: `Title ${id[0]}`, channelTitle: 'Channel' }, status: { embeddable: true, ...more.status }, contentDetails: { duration: long, ...more.contentDetails } });
  return Response.json({ items: [one('bbbbbbbbbbb'), one('aaaaaaaaaaa'), one('ccccccccccc', { status: { embeddable: false } }), one('ddddddddddd', { contentDetails: { regionRestriction: { blocked: ['MY'] } } }), one('eeeeeeeeeee', { contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } }), one('fffffffffff', {}, 'P0D')] });
}; };
const ask = (path, { env = { YOUTUBE_KEY: KEY }, now, ...init } = {}) => tube(new Request(at + path, init), env, new URL(at + path), now);

test('the search answers only what can be played here, in the order of YouTube, and the key stays on the server', async () => {
  google(); const r = await ask('/tube?q=wedding%20piano'), text = await r.text(); assert.equal(r.status, 200); assert.deepEqual(JSON.parse(text), [{ video: 'aaaaaaaaaaa', name: 'Title a', by: 'Channel', duration: 185 }, { video: 'bbbbbbbbbbb', name: 'Title b', by: 'Channel', duration: 185 }]);
  assert.equal(asked.length, 2); assert.ok(asked.every(a => a.key === KEY && !a.u.href.includes(KEY)), 'it is in no address'); assert.ok(!text.includes(KEY) && ![...r.headers].flat().join().includes(KEY)); const p = asked[0].u.searchParams; assert.equal(p.get('videoEmbeddable'), 'true'); assert.equal(p.get('type'), 'video'); assert.equal(p.get('q'), 'wedding piano');
});
test('the same words cost one search in six hours, and a failure is not remembered', async () => {
  google(); const now = 1e12; await ask('/tube?q=Wedding', { now }); await ask('/tube?q=%20wedding%20%20', { now: now + 1000 }); assert.equal(asked.length, 2); await ask('/tube?q=wedding', { now: now + 7 * 3600e3 }); assert.equal(asked.length, 4);
  google({ throws: true }); assert.equal((await ask('/tube?q=violin', { now })).status, 502); google(); assert.equal((await ask('/tube?q=violin', { now })).status, 200);
  google({ none: true }); const r = await ask('/tube?q=cello', { now }); assert.deepEqual(await r.json(), []); assert.equal(r.headers.get('Cache-Control'), 'no-store'); google(); assert.deepEqual(await (await ask('/tube?q=cello', { now: now + 5000 })).json(), []); assert.equal((await (await ask('/tube?q=cello', { now: now + 61000 })).json()).length, 2, 'an empty answer is only kept for a minute');
});
test('every trouble has its own words, and none of them tells the key', async () => {
  for (const [how, env, status, words] of [[{ status: 403, reason: 'quotaExceeded' }, {}, 429, /used up/], [{ status: 400, reason: 'badRequest' }, {}, 502, /doesn’t answer/], [{ throws: true }, {}, 502, /doesn’t answer/], [{}, { env: {} }, 503, /isn’t set up/]]) { google(how); const r = await ask('/tube?q=x', env), text = await r.text(); assert.equal(r.status, status); assert.match(text, words); assert.ok(!text.includes(KEY)); assert.equal(r.headers.get('Cache-Control'), 'no-store'); forget(); asked = []; }
  google(); assert.deepEqual(await (await ask('/tube?q=%20')).json(), []); assert.equal(asked.length, 0); assert.equal((await ask('/tube?q=x', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403); assert.equal((await ask('/tube?q=x', { method: 'POST' })).status, 405); assert.equal(asked.length, 0);
});
test('pictures come from YouTube only, and only by the id of a video', async () => {
  google({ noBig: true }); assert.equal((await ask('/tube/aaaaaaaaaaa.jpg?big')).status, 200); assert.deepEqual(asked.map(a => a.u.href), ['https://i.ytimg.com/vi/aaaaaaaaaaa/hq720.jpg', 'https://i.ytimg.com/vi/aaaaaaaaaaa/mqdefault.jpg']); assert.ok(asked.every(a => !a.key)); for (const bad of ['/tube/..%2f..%2fx.jpg', '/tube/short.jpg', '/tube/aaaaaaaaaaa.png', '/tube/aaaaaaaaaaaa.jpg']) assert.equal((await ask(bad)).status, 404, bad); assert.equal(asked.length, 2);
});
test('nobody searches without the password', async () => {
  google(); const env = { PASSWORD: 'four quiet words here', SESSION_KEY: 'k', DOOR: doorHere(), YOUTUBE_KEY: KEY, ROOM: { idFromName: n => n, get: () => ({ keeps: async () => false }) }, ASSETS: { fetch: async () => new Response('the app') } }, get = (path, Cookie) => worker.fetch(new Request(at + path, { headers: Cookie ? { Cookie } : {} }), env);
  assert.equal((await get('/tube?q=x')).status, 401); assert.equal((await get('/tube/aaaaaaaaaaa.jpg')).status, 401); assert.equal(asked.length, 0); const r = await worker.fetch(new Request(`${at}/login`, { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password: env.PASSWORD }) }), env), cookie = r.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await get('/tube?q=x', cookie)).status, 200); assert.match((await get('/', cookie)).headers.get('Content-Security-Policy'), /frame-src https:\/\/www\.youtube\.com;/);
});
test('lengths', () => { for (const [text, s] of [['PT1H2M3S', 3723], ['PT45S', 45], ['P1DT1S', 86401], ['PT10M', 600], ['P0D', 0], ['', 0], [undefined, 0]]) assert.equal(secondsOf(text), s); });

test('a video of YouTube is a video of the show, with an id that every version accepts', () => {
  const id = L.tubeIdOf('aqz-KE-bpKQ'), f = L.tubeFile({ id, name: '  Big   Buck Bunny ', duration: 635 }); assert.match(id, /^[\w]{24}$/); assert.equal(L.tubeOf(id), 'aqz-KE-bpKQ'); assert.ok(L.isTube(f) && L.isTube(id)); assert.equal(L.titleOf(f), 'Big Buck Bunny'); assert.equal(f.type, 'video');
  for (const bad of ['', null, 'short', 'aqz-KE-bpK', '<script>abc', 'aqz-KE-bpKQQ']) assert.equal(L.tubeIdOf(bad), null); const aId = L.tubeIdOf('aqz-KE-bpKQ', true); assert.equal(aId.length, 25); assert.equal(L.tubeOf(aId), 'aqz-KE-bpKQ'); assert.ok(L.isTube(aId)); assert.equal(L.tubeFile({ id: aId, type: 'song' }).type, 'song'); assert.notEqual(aId, id); assert.equal(L.isTube('0123456789abcdef'), false); assert.equal(L.tubeFile({ id: 'yt00' }), null);
});
test('a video that is only lent is found by its id, and never listed or saved', () => {
  const show = L.emptyShow(), f = L.tubeFile({ id: L.tubeIdOf('aqz-KE-bpKQ'), name: 'Bunny', duration: 60 }); L.lend(show, f); assert.equal(show.files[f.id], f); assert.equal(L.keeps(show, f.id), false); assert.deepEqual(Object.keys(show.files), []); assert.equal(JSON.stringify(show.files), '{}'); assert.deepEqual(Object.keys(structuredClone(show).files), []); assert.equal(L.partOf(show, L.pickId(f.id))?.video, f.id, 'it can be played by its id');
  L.keepTube(show, f); assert.ok(L.keeps(show, f.id)); assert.deepEqual(Object.keys(show.files), [f.id]); L.keepTube(show, f); assert.equal(Object.keys(show.files).length, 1);
});
test('once it is kept, it comes through the check and the changes of the show unharmed', () => {
  const was = L.emptyShow(), show = structuredClone(was), f = L.tubeFile({ id: L.tubeIdOf('aqz-KE-bpKQ'), name: 'Bunny', duration: 60 }); L.keepTube(show, f); const p = Object.assign(L.newPart('video', 'Bunny'), { video: f.id }); show.parts.push(p); const diff = L.diffShow(was, show), next = L.cleanShow(L.applyDiff(was, JSON.parse(JSON.stringify(diff)))); assert.ok(L.isTube(next.files[f.id])); assert.equal(next.files[f.id].duration, 60); assert.equal(next.parts.at(-1).video, f.id); assert.equal(next.files[f.id].loud, -14);
});

test('the download proxy asks only the home helper, streams the answer, and keeps the helper key on the server', async () => {
  const secret = 'the-home-helper-secret'; let gotUrl = '', gotSignal = false;
  globalThis.fetch = async (url, init) => {
    gotUrl = String(url); gotSignal = !!init?.signal; const half = new Uint8Array([1, 2, 3, 4]), tail = new Uint8Array([5, 6, 7, 8]);
    const stream = new ReadableStream({ start(c) { c.enqueue(half); c.enqueue(tail); c.close(); } });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '8', 'Content-Disposition': 'attachment; filename="Song.mp4"' } });
  };
  const env = { TUBE_DL_URL: 'https://dl.helper-home.test/', TUBE_DL_KEY: secret };
  assert.equal((await ask('/tube/save?id=aaaaaaaaaaa', { env: {} })).status, 503); assert.equal(gotUrl, '', 'no helper set: never called');
  assert.equal((await ask('/tube/save?id=short', { env })).status, 400); assert.equal(gotUrl, '');
  assert.equal((await ask('/tube/save?id=aaaaaaaaaaa', { env, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403); assert.equal(gotUrl, '');
  const r = await ask('/tube/save?id=aaaaaaaaaaa', { env }), buf = new Uint8Array(await r.arrayBuffer());
  assert.equal(r.status, 200); assert.deepEqual([...buf], [1, 2, 3, 4, 5, 6, 7, 8]); assert.equal(r.headers.get('Content-Length'), '8'); assert.equal(r.headers.get('Content-Type'), 'video/mp4'); assert.match(r.headers.get('Content-Disposition'), /Song\.mp4/);
  assert.ok(gotUrl.startsWith('https://dl.helper-home.test/api/download?') && gotSignal); assert.equal(new URL(gotUrl).searchParams.get('id'), 'aaaaaaaaaaa'); assert.equal(new URL(gotUrl).searchParams.get('key'), secret);
  assert.ok(![...r.headers].flat().join().includes(secret) && !buf.toString().includes(secret), 'the helper key never reaches the page');

  globalThis.fetch = async () => Response.json({ error: 'extract failed: bot check' }, { status: 422 });
  const bad = await ask('/tube/save?id=aaaaaaaaaaa', { env }); assert.equal(bad.status, 422); assert.deepEqual(await bad.json(), { error: 'extract failed: bot check' });
  globalThis.fetch = async () => { throw new Error('tunnel down'); };
  const down = await ask('/tube/save?id=aaaaaaaaaaa', { env }); assert.equal(down.status, 422); assert.match((await down.json()).error, /download helper didn’t answer/);
});
test('cloud helper goes first, audio=1 is forwarded for MP3, and home helper is the fallback', async () => {
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    if (String(url).startsWith('https://cloud.helper.test/')) return Response.json({ error: 'cloud busy' }, { status: 422 });
    return new Response('mp3bytes', { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Disposition': 'attachment; filename="Song.mp3"' } });
  };
  const env = { TUBE_CLOUD_URL: 'https://cloud.helper.test/', TUBE_CLOUD_KEY: 'ck', TUBE_DL_URL: 'https://home.helper.test', TUBE_DL_KEY: 'hk' };
  const r = await ask('/tube/save?id=aaaaaaaaaaa&audio=1', { env });
  assert.equal(r.status, 200); assert.equal(r.headers.get('Content-Type'), 'audio/mpeg'); assert.match(r.headers.get('Content-Disposition'), /Song\.mp3/); assert.equal(await r.text(), 'mp3bytes');
  assert.equal(seen.length, 2); assert.ok(seen[0].startsWith('https://cloud.helper.test/api/download?') && seen[1].startsWith('https://home.helper.test/api/download?'));
  const u0 = new URL(seen[0]), u1 = new URL(seen[1]);
  assert.equal(u0.searchParams.get('audio'), '1'); assert.equal(u0.searchParams.get('key'), 'ck'); assert.equal(u1.searchParams.get('audio'), '1'); assert.equal(u1.searchParams.get('key'), 'hk');
  assert.ok(![...r.headers].flat().join().includes('ck'));

  globalThis.fetch = async (url) => { seen.push(String(url)); return new Response('mp4bytes', { status: 200, headers: { 'Content-Type': 'video/mp4' } }); };
  seen.length = 0;
  const r2 = await ask('/tube/save?id=aaaaaaaaaaa', { env });
  assert.equal(r2.status, 200); assert.equal(r2.headers.get('Content-Type'), 'video/mp4'); assert.equal(seen.length, 1, 'cloud succeeded so home helper is not called');
  assert.equal(new URL(seen[0]).searchParams.get('audio'), null); assert.match(r2.headers.get('Content-Disposition'), /\.mp4/);
});
test('savedFileId remembers MP3 and MP4 of the same YouTube video separately', async () => {
  const store = { getItem: k => (store.data[k] ?? null), setItem: (k, v) => { store.data[k] = v; }, data: {} };
  globalThis.localStorage = store;
  const { savedFileId } = await import('../public/js/tubedl.js');
  store.data['tube-saved-files'] = JSON.stringify({ aaaaaaaaaaa: 'vid0001', 'aaaaaaaaaaa:v': 'vid0001', 'aaaaaaaaaaa:a': 'snd0001' });
  const show = { files: { vid0001: { id: 'vid0001', type: 'video' }, snd0001: { id: 'snd0001', type: 'song' } } };
  assert.equal(savedFileId('aaaaaaaaaaa', show, false), 'vid0001');
  assert.equal(savedFileId('aaaaaaaaaaa', show, true), 'snd0001');
  store.data['tube-saved-files'] = JSON.stringify({ aaaaaaaaaaa: 'vid0001' }); // saved before MP3 existed
  assert.equal(savedFileId('aaaaaaaaaaa', show, false), 'vid0001');
  assert.equal(savedFileId('aaaaaaaaaaa', show, true), null);
  const state = { show, away: new Set(['vid0001']) };
  assert.equal(localFileId('aaaaaaaaaaa', state, false), null, 'library entry alone is not a local file');
  state.away.clear();
  state.missing = new Set(['vid0001']);
  assert.equal(localFileId('aaaaaaaaaaa', state, false), null);
  state.missing.clear();
  assert.equal(localFileId('aaaaaaaaaaa', state, false), 'vid0001');
  delete globalThis.localStorage;
});

test('replacing a link with the same recording preserves both events, playlist trims and Background', () => {
  const s = L.emptyShow(), old = L.tubeIdOf('pianopiano1', true), id = 'local01';
  s.files[old] = L.tubeFile({ id: old, type: 'song', duration: 15 });
  s.files[id] = { id, type: 'song', duration: 7 };
  s.parts = [Object.assign(L.newPart('music'), { songs: [old], start: 2, end: 8 })];
  s.others = { other: [Object.assign(L.newPart('music'), { songs: ['song001', old], start: 3, end: 5 })] };
  s.backgrounds[0].songs = [old];
  L.swapFile(s, old, id, { sameRecording: true });
  assert.deepEqual(L.tracksToPlay(s.parts[0], s.files), [{ id, from: 2, to: 7 }]);
  assert.deepEqual(L.allParts(s).map(p => [p.start, p.end]), [[2, 8], [3, 5]]);
  assert.deepEqual(s.others.other[0].songs, ['song001', id]);
  assert.deepEqual(s.backgrounds[0].songs, [id]);
  L.swapFile(s, id, 'another');
  assert.deepEqual([s.parts[0].start, s.parts[0].end], [0, null], 'different song still gets a fresh start');
});

test('a cancelled replacement cannot change the show even if a late save succeeds', async () => {
  const state = { show: { files: { oldsong: { type: 'song' } } }, away: new Set(), failures: [] };
  let finish, swaps = 0;
  const saving = new Promise(resolve => { state.addFiles = async () => { resolve(); return new Promise(done => { finish = done; }); }; });
  state.swap = () => swaps++;
  globalThis.fetch = async () => new Response('tone', { headers: { 'Content-Type': 'audio/mpeg' } });
  beginYtReplace('oldsong', true, 'Old');
  const result = downloadTube({ video: 'pianopiano1' }, state, () => {}, true, { replace: ytReplace.token, signal: ytReplace.controller.signal });
  await saving;
  endYtReplace();
  beginYtReplace('oldsong', true, 'New');
  finish(['sound01']);
  assert.equal(await result, null);
  assert.equal(swaps, 0);
  assert.equal(state.failures.length, 0);
  assert.equal(dlJobs.size, 0);
  endYtReplace();
});

test('nobody downloads a YouTube video without the app password', async () => {
  let called = false; globalThis.fetch = async () => { called = true; return new Response('mp4'); };
  const env = { PASSWORD: 'four quiet words here', SESSION_KEY: 'k', DOOR: doorHere(), TUBE_DL_URL: 'https://dl.helper-home.test', TUBE_DL_KEY: 'x', ROOM: { idFromName: n => n, get: () => ({ keeps: async () => false }) }, ASSETS: { fetch: async () => new Response('the app') } };
  assert.equal((await worker.fetch(new Request(at + '/tube/save?id=aaaaaaaaaaa'), env)).status, 401); assert.equal(called, false);
});
test('the page stream reader counts bytes to 100% and names files from headers safely', async () => {
  const chunks = [new Uint8Array(40), new Uint8Array(40), new Uint8Array(20)], seen = [];
  const res = new Response(new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(x); c.close(); } }), { headers: { 'Content-Length': '100', 'Content-Type': 'video/mp4' } });
  const { blob, size } = await readStream(res, (got, total) => seen.push([got, total]));
  assert.equal(size, 100); assert.equal(blob.size, 100); assert.equal(blob.type, 'video/mp4'); assert.deepEqual(seen.at(-1), [100, 100]); assert.equal(seen.length, 3);
  assert.equal(nameFromHeaders(new Headers({ 'Content-Disposition': `attachment; filename="plain.mp4"; filename*=UTF-8''Anugerah%20Terindah.mp4` })), 'Anugerah Terindah.mp4');
  assert.equal(nameFromHeaders(new Headers({ 'Content-Disposition': 'attachment; filename="A:B/C?.mp4"' })), 'ABC.mp4');
  assert.equal(nameFromHeaders(new Headers(), 'fallback.mp4'), 'fallback.mp4');
});

test('a new-route retry passes avoided ports to the helper and returns its failed ports to the phone', async () => {
  let gotUrl = '';
  globalThis.fetch = async url => { gotUrl = String(url); return Response.json({ error: 'busy', ports: [13005, 11001] }, { status: 422 }); };
  const env = { TUBE_CLOUD_URL: 'https://cloud.helper.test', TUBE_CLOUD_KEY: 'ck' };
  const r = await ask('/tube/save?id=aaaaaaaaaaa&audio=1&avoid=10001,12002,999', { env });
  assert.equal(r.status, 422);
  assert.equal(new URL(gotUrl).searchParams.get('avoid'), '10001,12002', 'only valid sticky ports are forwarded');
  assert.deepEqual(await r.json(), { error: 'busy', ports: [13005, 11001] }, 'failed ports come back for the next retry');
  globalThis.fetch = async () => Response.json({ error: 'busy again' }, { status: 422 });
  const r2 = await ask('/tube/save?id=aaaaaaaaaaa&avoid=10001', { env });
  assert.deepEqual(await r2.json(), { error: 'busy again' }, 'no empty ports field when helper sends none');
});

test('downloadTube remembers failed routes on the error entry and merges them into the next retry', async () => {
  const urls = [], st = { show: { files: {} }, failures: [], fire() {} };
  globalThis.fetch = async url => { urls.push(String(url)); return Response.json({ error: 'Routes were busy', ports: [12000] }, { status: 422 }); };
  assert.equal(await downloadTube({ video: 'aaaaaaaaaaa', name: 'Song' }, st, () => {}, true), null);
  assert.equal(st.failures.length, 1); assert.deepEqual(st.failures[0].tubeRetry, { video: 'aaaaaaaaaaa', name: 'Song', audio: true, avoid: [12000] });
  globalThis.fetch = async url => { urls.push(String(url)); return Response.json({ error: 'Routes were busy', ports: [12001] }, { status: 422 }); };
  assert.equal(await downloadTube({ video: 'aaaaaaaaaaa', name: 'Song' }, st, () => {}, true, st.failures[0].tubeRetry), null);
  assert.equal(st.failures.length, 1, 'replaced the old banner line for the same format');
  assert.deepEqual(st.failures[0].tubeRetry.avoid, [12000, 12001]);
  assert.equal(new URL(urls[0], 'https://show.test').searchParams.get('avoid'), null); assert.equal(new URL(urls[1], 'https://show.test').searchParams.get('avoid'), '12000'); assert.equal(dlJobs.size, 0, 'job slot freed after failure');

});

test('the last hex digit of a video ID is not an audio suffix', () => {
  assert.equal(L.tubeFile({ id: L.tubeIdOf('abcdefghijj') }).type, 'video');
  assert.equal(L.tubeFile({ id: L.tubeIdOf('abcdefghijj', true) }).type, 'song');
});

test('converting the middle song leaves the first and last song trims alone', () => {
  const show = L.emptyShow(), id = L.tubeIdOf('pianopiano1', true);
  L.keepTube(show, L.tubeFile({ id, name: 'Middle', duration: 7 }));
  show.files.local = { id: 'local', type: 'song', duration: 7 };
  const p = Object.assign(L.newPart('music', 'Playlist'), { songs: ['first', id, 'last'], start: 12, end: 5 });
  show.parts.push(p);
  assert.ok(L.swapLinkKeepTrim(show, id, 'local'));
  assert.deepEqual([p.songs, p.start, p.end], [['first', 'local', 'last'], 12, 5]);
});

test('swapping a YouTube link for its downloaded file keeps start and end trims and removes only that link', () => {
  const show = L.emptyShow(), lid = L.tubeIdOf('pianopiano1', true), vidLid = L.tubeIdOf('pianopiano1'), realId = 'abc123def456';
  L.keepTube(show, L.tubeFile({ id: lid, name: 'Song link', duration: 60, type: 'song' }));
  L.keepTube(show, L.tubeFile({ id: vidLid, name: 'Video link', duration: 60, type: 'video' }));
  show.files[realId] = { id: realId, type: 'song', name: 'Song.mp3', duration: 60, size: 5000, online: true };
  const p = Object.assign(L.newPart('music', 'Walk in'), { songs: [lid], start: 12, end: 25 }); show.parts.push(p);
  assert.ok(L.swapLinkKeepTrim(show, lid, realId));
  assert.equal(show.files[lid], undefined); assert.equal(p.songs[0], realId); assert.equal(p.start, 12); assert.equal(p.end, 25);
  assert.ok(L.keeps(show, vidLid), 'video link of another type untouched'); assert.equal(show.files[vidLid].type, 'video');
  const s2 = L.emptyShow(); L.keepTube(s2, L.tubeFile({ id: lid, name: 'Song link', duration: 60, type: 'song' })); s2.parts.push(Object.assign(L.newPart('music', 'Trimmed'), { songs: [lid], start: 7, end: 19 })); const picked = L.partOf(s2, L.pickId(lid)); assert.equal(picked.kind, 'music'); assert.equal(picked.start, 7); assert.equal(picked.end, 19, 'library search pick carries the saved item trim');
});

test('a pasted YouTube link finds its exact video by id (never a text search), stripping WhatsApp and YouTube tracking tails', async () => {
  const good = [
    ['https://youtu.be/DTQkNL70VzY', 'DTQkNL70VzY'],
    ['https://youtu.be/DTQkNL70VzY?is=AoqiZxWQAn4httbe', 'DTQkNL70VzY'],
    ['https://youtu.be/DTQkNL70VzY?si=SOHNT50GNinjF7tl', 'DTQkNL70VzY'],
    ['https://www.youtube.com/watch?v=DTQkNL70VzY&feature=share', 'DTQkNL70VzY'],
    ['https://www.youtube.com/watch?feature=share&v=DTQkNL70VzY', 'DTQkNL70VzY'],
    ['https://www.youtube.com/shorts/DTQkNL70VzY?feature=share', 'DTQkNL70VzY'],
    ['https://www.youtube.com/live/DTQkNL70VzY?si=abc', 'DTQkNL70VzY'],
    ['music.youtube.com/watch?v=DTQkNL70VzY', 'DTQkNL70VzY'],
    ['youtu.be/DTQkNL70VzY', 'DTQkNL70VzY'],
    ['Adele karaoke https://youtu.be/DTQkNL70VzY?is=abc123 please download', 'DTQkNL70VzY'],
    ['https://youtu.be/DTQkNL70VzY)', 'DTQkNL70VzY'],
    ['DTQkNL70VzY', 'DTQkNL70VzY'],
  ];
  for (const [text, id] of good) assert.equal(L.videoIdFromLink(text), id, text);
  for (const bad of ['', 'Sempurna Waktu', 'Make You Feel My Love', 'https://youtu.be/short', 'https://www.youtube.com/playlist?list=PL123456789', 'abcdefghijk', 'https://www.youtube.com/watch?v=DTQkNL70VzYextra']) assert.equal(L.videoIdFromLink(bad), null, bad);

  const calls = [];
  globalThis.fetch = async url => {
    const u = new URL(url); calls.push(u);
    assert.ok(u.pathname.endsWith('/videos'), `expected videos.list, got ${u.pathname}`);
    assert.equal(u.searchParams.get('id'), 'DTQkNL70VzY'); assert.equal(u.searchParams.get('part'), 'snippet,contentDetails,status');
    return Response.json({ items: [{ id: 'DTQkNL70VzY', snippet: { title: 'Adele - MAKE YOU FEEL MY LOVE | Smooth Jazz KARAOKE', channelTitle: 'Kopa Kopi Karaoke' }, status: { embeddable: true }, contentDetails: { duration: 'PT4M20S' } }] });
  };
  const r = await ask('/tube?q=' + encodeURIComponent('https://youtu.be/DTQkNL70VzY?is=AoqiZxWQAn4httbe'));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), [{ video: 'DTQkNL70VzY', name: 'Adele - MAKE YOU FEEL MY LOVE | Smooth Jazz KARAOKE', by: 'Kopa Kopi Karaoke', duration: 260 }]);
  assert.equal(calls.length, 1, 'one cheap videos.list call, no 100-unit text search');
});

test('an unplayable or private YouTube link gets a clear plain reason, and ordinary words still use normal text search', async () => {
  const bodies = [
    { items: [] },
    { items: [{ id: 'aaaaaaaaaaa', snippet: { title: 'x', channelTitle: 'y' }, status: { embeddable: false }, contentDetails: { duration: 'PT3M5S' } }] },
    { items: [{ id: 'aaaaaaaaaaa', snippet: { title: 'x', channelTitle: 'y' }, status: { embeddable: true }, contentDetails: { duration: 'PT3M5S', contentRating: { ytRating: 'ytAgeRestricted' } } }] },
  ];
  for (const body of bodies) {
    globalThis.fetch = async () => Response.json(body);
    const r = await ask('/tube?q=' + encodeURIComponent('https://youtu.be/aaaaaaaaaaa?si=xyz'));
    assert.equal(r.status, 422); assert.match(await r.text(), /can’t play here/); forget();
  }
  google(); const r = await ask('/tube?q=' + encodeURIComponent('Make You Feel My Love karaoke'));
  assert.equal(r.status, 200); assert.ok(asked.some(a => a.u.pathname.endsWith('/search')), 'ordinary words still go to search.list');
});

test('YouTube gate reuses existing Remote control access switches (no new toggles) on real Room methods and Worker', async () => {
  // Pure helper mirrors remote.js barred: laptop always allowed, phone allowed iff !barred
  assert.equal(L.ytAllowedHere(false, { barred: true }), true);
  assert.equal(L.ytAllowedHere(true, { barred: true }), false);
  assert.equal(L.ytAllowedHere(true, { barred: false }), true);

  // Load real Room class without cloudflare:workers binding
  const { readFileSync, writeFileSync, unlinkSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), { pathToFileURL } = await import('node:url');
  const root = new URL('../', import.meta.url), srcPath = new URL('worker/room.js', root).pathname;
  const abs = spec => spec.startsWith('.') ? new URL(spec, new URL('worker/', root)).href : spec;
  let code = readFileSync(srcPath, 'utf8').replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject {}');
  code = code.replace(/from\s+['"](\.\.?\/[^'"]+)['"]/g, (_, sp) => `from '${abs(sp)}'`);
  const tmp = join(tmpdir(), `room-gate-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(tmp, code);
  let Room;
  try { ({ Room } = await import(pathToFileURL(tmp).href)); } finally { unlinkSync(tmp); }

  const store = new Map(), phoneMsgs = [];
  const laptopSock = { deserializeAttachment: () => ({ as: 'laptop', id: 'L1', key: 'lk-laptop-1' }), send() {} };
  const phoneSock = { deserializeAttachment: () => ({ as: 'phone', id: 'P1' }), send: m => phoneMsgs.push(JSON.parse(m)) };
  const ctx = { storage: { async get(k) { return store.get(k); }, async put(k, v) { store.set(k, v); }, async getAlarm() { return null; } }, getWebSockets: tag => tag === 'laptop' ? [laptopSock] : tag === 'phone' ? [phoneSock] : [] };
  const r = Object.create(Room.prototype); r.ctx = ctx; r.env = {};

  // Before laptop reports switches: open for all (nobody locked out early)
  assert.equal(await r.youtubeAllowed('', 'dev-a'), true);

  // Laptop's normal state broadcast carries its existing per-device levers; Room records them and still forwards to phones
  await r.webSocketMessage(laptopSock, JSON.stringify({ type: 'state', status: {}, allowed: true, off: ['dev-off'] }));
  const kept = Object.values(store.get('switches')); assert.equal(kept.length, 1); assert.equal(kept[0].allowed, true); assert.deepEqual(kept[0].off, ['dev-off']);
  assert.ok(phoneMsgs.some(m => m.type === 'state' && m.allowed === true), 'state relay to phones unchanged');
  assert.equal(await r.youtubeAllowed('', 'dev-off'), false, 'switched-off remote device is blocked');
  assert.equal(await r.youtubeAllowed('', 'dev-ok'), true, 'other remote device still allowed');

  // Master Remote control off: all remotes blocked, projector laptop with live private key still allowed
  await r.webSocketMessage(laptopSock, JSON.stringify({ type: 'state', status: {}, allowed: false, off: [] }));
  assert.equal(await r.youtubeAllowed('', 'dev-ok'), false); assert.equal(await r.youtubeAllowed('', ''), false);
  assert.equal(await r.youtubeAllowed('lk-laptop-1', ''), true); assert.equal(await r.youtubeAllowed('wrong-key', ''), false);

  // Full Worker HTTP gate with mock Room that enforces the exact rule above
  const env = { PASSWORD: 'four quiet words here', SESSION_KEY: 'k', DOOR: doorHere(), YOUTUBE_KEY: KEY, TUBE_CLOUD_URL: 'https://cloud.helper.test', TUBE_CLOUD_KEY: 'ck',
    ROOM: { idFromName: n => n, get: () => ({ keeps: async () => false, youtubeAllowed: (key, deviceId) => r.youtubeAllowed(key, deviceId) }) }, ASSETS: { fetch: async () => new Response('the app') } };
  const net = [];
  globalThis.fetch = async url => {
    const u = new URL(url); net.push(u.href);
    if (u.pathname === '/api/download') return new Response(new Uint8Array(2048), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Disposition': 'attachment; filename="a.mp3"' } });
    if (u.hostname === 'i.ytimg.com') return new Response('jpg');
    if (u.pathname.endsWith('/search')) return Response.json({ items: [{ id: { videoId: 'aaaaaaaaaaa' } }] });
    return Response.json({ items: [{ id: 'aaaaaaaaaaa', snippet: { title: 'T', channelTitle: 'C' }, status: { embeddable: true }, contentDetails: { duration: 'PT2M' } }] });
  };
  const loginR = await worker.fetch(new Request(`${at}/login`, { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password: env.PASSWORD }) }), env);
  const cookie = loginR.headers.get('Set-Cookie').split(';')[0];
  const call = (path, headers = {}) => worker.fetch(new Request(at + path, { headers: { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin', ...headers } }), env);

  // Set back to allowed: true with dev-off individually switched off: dev-off blocked on search and download with zero external calls
  await r.webSocketMessage(laptopSock, JSON.stringify({ type: 'state', status: {}, allowed: true, off: ['dev-off'] }));
  net.length = 0;
  const b1 = await call('/tube?q=violin', { 'X-Device-Id': 'dev-off' }); assert.equal(b1.status, 403); assert.match(await b1.text(), /Remote control/);
  const b2 = await call('/tube/save?id=aaaaaaaaaaa&audio=1', { 'X-Device-Id': 'dev-off' }); assert.equal(b2.status, 403);
  assert.equal(net.length, 0, 'no Google or helper calls for switched-off device');
  assert.equal((await call('/tube?q=violin', { 'X-Device-Id': 'dev-ok' })).status, 200);
  assert.equal((await call('/tube/save?id=aaaaaaaaaaa&audio=1', { 'X-Device-Id': 'dev-off', 'X-Laptop-Key': 'lk-laptop-1' })).status, 200, 'laptop key overrides per-device off');
  assert.equal((await call('/tube/aaaaaaaaaaa.jpg')).status, 200, 'thumbnails still load for barred phones');
  // Master allowed:false blocks dev-ok too, laptop still works
  await r.webSocketMessage(laptopSock, JSON.stringify({ type: 'state', status: {}, allowed: false, off: [] }));
  assert.equal((await call('/tube?q=violin', { 'X-Device-Id': 'dev-ok' })).status, 403);
  assert.equal((await call('/tube?q=violin', { 'X-Laptop-Key': 'lk-laptop-1' })).status, 200);
});

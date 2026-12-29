// Quick tests of the parts for YouTube: how such a video stands in the show, and what the server asks Google. Nothing here goes to the internet.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/js/logic.js';
import worker from '../worker/worker.js';
import { forget, secondsOf, tube } from '../worker/tube.js';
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
  for (const bad of ['', null, 'short', 'aqz-KE-bpK', '<script>abc', 'aqz-KE-bpKQQ']) assert.equal(L.tubeIdOf(bad), null); assert.equal(L.isTube('0123456789abcdef'), false); assert.equal(L.tubeFile({ id: 'yt00' }), null);
});
test('a video that is only lent is found by its id, and never listed or saved', () => {
  const show = L.emptyShow(), f = L.tubeFile({ id: L.tubeIdOf('aqz-KE-bpKQ'), name: 'Bunny', duration: 60 }); L.lend(show, f); assert.equal(show.files[f.id], f); assert.equal(L.keeps(show, f.id), false); assert.deepEqual(Object.keys(show.files), []); assert.equal(JSON.stringify(show.files), '{}'); assert.deepEqual(Object.keys(structuredClone(show).files), []); assert.equal(L.partOf(show, L.pickId(f.id))?.video, f.id, 'it can be played by its id');
  L.keepTube(show, f); assert.ok(L.keeps(show, f.id)); assert.deepEqual(Object.keys(show.files), [f.id]); L.keepTube(show, f); assert.equal(Object.keys(show.files).length, 1);
});
test('once it is kept, it comes through the check and the changes of the show unharmed', () => {
  const was = L.emptyShow(), show = structuredClone(was), f = L.tubeFile({ id: L.tubeIdOf('aqz-KE-bpKQ'), name: 'Bunny', duration: 60 }); L.keepTube(show, f); const p = Object.assign(L.newPart('video', 'Bunny'), { video: f.id }); show.parts.push(p); const diff = L.diffShow(was, show), next = L.cleanShow(L.applyDiff(was, JSON.parse(JSON.stringify(diff)))); assert.ok(L.isTube(next.files[f.id])); assert.equal(next.files[f.id].duration, 60); assert.equal(next.parts.at(-1).video, f.id); assert.equal(next.files[f.id].loud, -14);
});

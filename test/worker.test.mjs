import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/worker.js';
import { doorHere } from '../scripts/serve.mjs';

const env = { PASSWORD: 'four quiet words here', SESSION_KEY: 'k', DOOR: doorHere(), ROOM: { idFromName: n => n, get: () => ({ keeps: async id => id === 'dddddddddddddddd' }) }, ASSETS: { fetch: async () => new Response('the app') } };
const at = 'https://show.test';
const get = (path, cookie, more = {}) => worker.fetch(new Request(at + path, { headers: { ...(cookie && { Cookie: cookie }), ...more } }), { ...env, ...more.env });
const enter = (password, extra = {}, e = env) => worker.fetch(new Request(`${at}/login`, { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/x-www-form-urlencoded', ...extra }, body: new URLSearchParams({ password }) }), e);

test('nothing of the app is sent without the password', async () => {
  for (const path of ['/', '/js/player.js', '/files.json', '/offline.zip', '/guest.html', '/sw.js']) {
    const r = await get(path); assert.equal(r.status, 401); assert.ok(!(await r.text()).includes('the app'));
  }
});
test('the right password opens it, and the cookie is locked down', async () => {
  const r = await enter(' four quiet words here '); assert.equal(r.status, 303);
  const cookie = r.headers.get('Set-Cookie'); assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
  assert.equal(await (await get('/js/player.js', cookie.split(';')[0])).text(), 'the app');
});
test('a wrong password, another website and a changed cookie are refused', async () => {
  assert.equal((await enter('nope')).status, 401);
  assert.equal((await enter(env.PASSWORD, { Origin: 'https://evil.test' })).status, 403);
  const good = (await enter(env.PASSWORD)).headers.get('Set-Cookie').split(';')[0];
  const [name, value] = good.split('='), [until, mark] = value.split('.');
  assert.equal((await get('/', `${name}=${Number(until) + 1000}.${mark}`)).status, 401);
  assert.equal((await get('/', `${name}=${until}.${'0'.repeat(64)}`)).status, 401);
  assert.equal((await worker.fetch(new Request(at, { headers: { Cookie: good } }), { ...env, PASSWORD: 'a new one' })).status, 401);
});
test('a sign-in from before its cookie had the name of today still counts, and the browser gets that name. Nothing else does', async () => {
  const first = (await enter(env.PASSWORD)).headers.getSetCookie().map(c => c.split(';')[0]), value = first[0].split('=')[1], device = first[1].split('=')[1], old = `earlier_show=${value}; earlier_name=Tablet%20one`;
  const r = await get('/files.json', old), set = r.headers.getSetCookie(); assert.equal(r.status, 200); assert.equal((await get('/room', old)).status, 426, 'the line to the other devices too');
  const today = set.find(c => c.startsWith(`signed_in=${value}; Path=/; Max-Age=`)); assert.match(today, /HttpOnly; Secure; SameSite=Lax$/); const left = Number(/Max-Age=(\d+)/.exec(today)[1]); assert.ok(left > 29 * 86400 && left <= 30 * 86400, `${left} seconds are left`);
  assert.ok(set.some(c => c.startsWith('earlier_show=; Path=/; Max-Age=0'))); assert.ok(set.some(c => c.startsWith('name=Tablet%20one; Path=/; Max-Age=34560000;'))); assert.equal(set.length, 3, 'the name of the device stays under its earlier name too, for a page from before that is still open');
  assert.deepEqual((await get('/', `${first[0]}; name=Tablet%20one`)).headers.getSetCookie(), []); assert.deepEqual((await get('/', `${first[0]}; ${old}`)).headers.getSetCookie().map(c => c.split(';')[0]), ['earlier_show=', 'name=Tablet%20one'], 'the sign-in with the name of today stays as it is');
  assert.deepEqual((await get('/files.json', `${first[0]}; name=Tablet%20one`)).headers.getSetCookie().map(c => c.split('; Secure')[0]), ['name=Tablet%20one; Path=/; Max-Age=34560000'], 'a name from the settings lasts longer than a week in Safari'); assert.deepEqual((await get('/files.json', first[0])).headers.getSetCookie(), []);
  const form = await get('/login', 'earlier_name=Tablet%20one'); assert.match(await form.text(), /name="name"[^>]* value="Tablet one"/); const again = await worker.fetch(new Request(`${at}/login`, { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: 'earlier_name=Tablet%20one' }, body: new URLSearchParams({ password: env.PASSWORD, name: 'Tablet 1' }) }), env); assert.deepEqual(again.headers.getSetCookie().slice(2).map(c => c.split('; Secure')[0]), ['name=Tablet%201; Path=/; Max-Age=34560000', 'earlier_name=; Path=/; Max-Age=0']);
  const [until, mark] = value.split('.'); for (const bad of [`earlier_show=${Number(until) + 1000}.${mark}`, `earlier_show=${until}.${'0'.repeat(64)}`, `earlier_show=${device}`, `signed_in=${device}`, `earlier_show=${until}`]) assert.equal((await get('/', bad)).status, 401, bad);
  assert.equal((await worker.fetch(new Request(at, { headers: { Cookie: old } }), { ...env, PASSWORD: 'a new one' })).status, 401);
});
test('a sender that hides the length of a huge form is stopped early', async () => {
  let sent = 0; const body = new ReadableStream({ pull(c) { if (++sent > 500) return c.close(); c.enqueue(new Uint8Array(65536)); } });
  const r = await worker.fetch(new Request(`${at}/login`, { method: 'POST', duplex: 'half', body, headers: { Origin: at, 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '9.9.9.9' } }), env);
  assert.equal(r.status, 413); assert.ok(sent < 10);
});
test('a very fast sender only stops the address it comes from, and addresses are never passed on as they are', async () => {
  const keys = []; let stop; const busy = { ...env, LIMIT: { limit: async ({ key }) => { keys.push(key); stop ??= key; return { success: key !== stop }; } } };
  assert.equal((await enter(env.PASSWORD, { 'CF-Connecting-IP': '1.1.1.1' }, busy)).status, 429);
  assert.equal((await enter(env.PASSWORD, { 'CF-Connecting-IP': '2.2.2.2' }, busy)).status, 303); assert.ok(keys.every(k => !k.includes('.')));
});
test('it stays closed when it is not set up', async () => {
  assert.equal((await worker.fetch(new Request(at), { ASSETS: env.ASSETS })).status, 503);
});

// ---- files ----
const bucket = () => { const kept = new Map(); return { kept, head: async k => kept.has(k) ? { size: kept.get(k).length } : null, get: async (k, o) => { const d = kept.get(k); if (!d) return null; const r = o?.range?.get('Range')?.match(/bytes=(\d+)-(\d*)/), end = r && (r[2] ? +r[2] + 1 : d.length); return r ? { size: d.length, range: { offset: +r[1], length: end - +r[1] }, body: d.slice(+r[1], end) } : { size: d.length, body: d }; },
  put: async (k, v) => { kept.set(k, new Uint8Array(await new Response(v).arrayBuffer())); }, delete: async k => { for (const x of [k].flat()) kept.delete(x); },
  createMultipartUpload: async () => ({ uploadId: 'u1' }), resumeMultipartUpload: k => ({ uploadPart: async (n, b) => { const d = new Uint8Array(await new Response(b).arrayBuffer()); kept.set(`${k}#${n}`, d); return { partNumber: n, etag: 'e' }; }, complete: async parts => { const all = parts.flatMap(p => [...kept.get(`${k}#${p.partNumber}`)]); kept.set(k, new Uint8Array(all)); return { size: all.length }; } }) }; };
test('files need the password, and only this site can change them', async () => {
  const MEDIA = bucket(), e = { ...env, MEDIA }, url = `${at}/media/0123456789abcdef.mp4`, body = new TextEncoder().encode('hello');
  assert.equal((await worker.fetch(new Request(url), e)).status, 401);
  const form = new URLSearchParams({ password: env.PASSWORD }), signed = await worker.fetch(new Request(`${at}/login`, { method: 'POST', body: form, headers: { Origin: new URL(at).origin, 'Content-Type': 'application/x-www-form-urlencoded' } }), e), Cookie = signed.headers.get('Set-Cookie').split(';')[0], Origin = new URL(at).origin;
  const ask = (path, o = {}) => worker.fetch(new Request(path, { ...o, headers: { Cookie, Origin, ...(o.body ? { 'Content-Length': String(o.body.length) } : {}), ...o.headers } }), e);
  assert.equal((await ask(`${url}?start`, { method: 'POST', headers: { Origin: 'https://other.example' } })).status, 403);
  assert.equal((await ask(`${at}/media/0123456789abcdef.exe?start`, { method: 'POST' })).status, 400); assert.equal((await ask(`${at}/media/../secret.mp4`)).status === 200 && MEDIA.kept.size > 0, false);
  const { upload } = await (await ask(`${url}?start`, { method: 'POST' })).json(), part = await (await ask(`${url}?upload=${upload}&part=1`, { method: 'PUT', body })).json();
  assert.equal((await ask(`${url}?finish=${upload}`, { method: 'POST', body: JSON.stringify({ size: 9, parts: [part] }) })).status, 400); assert.equal(MEDIA.kept.has('files/0123456789abcdef.mp4'), false); // cut short: not kept
  assert.equal((await ask(`${url}?finish=${upload}`, { method: 'POST', body: JSON.stringify({ size: 5, parts: [part] }) })).status, 200);
  const some = await ask(url, { headers: { Range: 'bytes=1-3' } }); assert.equal(some.status, 206); assert.equal(some.headers.get('Content-Range'), 'bytes 1-3/5'); assert.equal(await some.text(), 'ell'); assert.equal(some.headers.get('Content-Type'), 'video/mp4');
  assert.equal((await ask(url, { method: 'DELETE' })).status, 204); assert.equal((await ask(url)).status, 404);
});

// ---- guessing the password ----
const place = ip => ({ 'CF-Connecting-IP': ip });
test('guessing gets slower and slower, even with many tries at once', async () => {
  let now = 1e12; const e = { ...env, PASSWORD: '0101', DOOR: doorHere(() => now) }, guess = async (n, ip = '9.9.9.9') => (await Promise.all(Array.from({ length: n }, (_, i) => enter(String(2000 + i), place(ip), e)))).filter(r => r.status === 401).length;
  assert.equal(await guess(50), 5); assert.equal((await enter('0101', place('9.9.9.9'), e)).status, 429); // the right one has to wait too, or waiting would mean nothing
  let tries = 0; for (let m = 0; m < 24 * 60; m++) { now += 60e3; tries += await guess(3); } assert.ok(tries < 110, `${tries} tries in a day from one place`);
  const text = await (await enter('0101', place('9.9.9.9'), e)).text(); assert.match(text, /Wait \d+ minutes?, or ask someone who is signed in/);
});
test('guessing from many places at once has a limit for all of them together, long addresses count by block', async () => {
  let now = 1e12; const e = { ...env, PASSWORD: '0101', DOOR: doorHere(() => now) }; let tries = 0; for (let i = 0; i < 400; i++) if ((await enter('9999', place(`10.0.${i >> 8}.${i & 255}`), e)).status === 401) tries++; assert.equal(tries, 120);
  const f = { ...env, DOOR: doorHere(() => now) }; let six = 0; for (let i = 0; i < 30; i++) if ((await enter('x', place(`2001:db8:1:2::${i + 1}`), f)).status === 401) six++; assert.equal(six, 5); assert.equal((await enter('x', place('2001:db8:1:3::1'), f)).status, 401);
});
test('someone guessing on the same Wi-Fi never shuts out a device that was signed in before, also after a new password', async () => {
  const e = { ...env, DOOR: doorHere() }, first = await enter(env.PASSWORD, place('7.7.7.7'), e), device = first.headers.getSetCookie().find(c => c.startsWith('device=')); assert.match(device, /HttpOnly; Secure; SameSite=Lax/);
  for (let i = 0; i < 200; i++) await enter('guess', place(`7.7.${i >> 6}.7`), e); const now = { ...e, PASSWORD: '0101' }, Cookie = device.split(';')[0];
  assert.equal((await enter('0101', place('7.7.0.7'), now)).status, 429); assert.equal((await enter('0101', { ...place('7.7.0.7'), Cookie }, now)).status, 303); assert.equal((await enter('0101', { ...place('7.7.0.7'), Cookie: `${Cookie}0` }, now)).status, 429);
  const old = await enter('0101', { ...place('7.7.0.7'), Cookie: `earlier_${Cookie}` }, now); assert.equal(old.status, 303, 'also when its cookie had another name'); assert.ok(old.headers.getSetCookie().some(c => c.startsWith('earlier_device=; Path=/login; Max-Age=0')));
  let own = 0; for (let i = 0; i < 20; i++) if ((await enter('wrong', { ...place('7.7.0.7'), Cookie }, now)).status === 401) own++; assert.equal(own, 5); // a lost phone can't be used to guess either
});
test('someone who is signed in can let new devices in again, and nobody else can', async () => {
  const e = { ...env, DOOR: doorHere() }; for (let i = 0; i < 9; i++) await enter('guess', place('8.8.8.8'), e); assert.equal((await enter(env.PASSWORD, place('8.8.8.8'), e)).status, 429);
  const door = (Cookie, o = {}) => worker.fetch(new Request(`${at}/door`, { method: 'POST', headers: { Origin: at, ...(Cookie && { Cookie }), ...o } }), e); assert.equal((await door()).status, 401);
  const Cookie = (await enter(env.PASSWORD, place('6.6.6.6'), e)).headers.getSetCookie()[0].split(';')[0]; assert.equal((await worker.fetch(new Request(`${at}/door`, { headers: { Cookie } }), e)).status, 200); assert.equal((await door(Cookie, { Origin: 'https://evil.test' })).status, 403);
  assert.deepEqual(await (await door(Cookie)).json(), { wrong: 0 }); assert.equal((await enter(env.PASSWORD, place('8.8.8.8'), e)).status, 303);
});
test('right passwords cost nothing, however many people share one address', async () => { const e = { ...env, DOOR: doorHere() }; for (let i = 0; i < 40; i++) assert.equal((await enter(env.PASSWORD, place('5.5.5.5'), e)).status, 303); });
test('Chrome and Edge get an open video 3 MB at a time, so one that stands still leaves room for the downloads', async () => {
  const MEDIA = bucket(), e = { ...env, MEDIA }, url = `${at}/media/0123456789abcdef.mp4`, MB = 1024 * 1024, size = 7 * MB + 5; MEDIA.kept.set('files/0123456789abcdef.mp4', new Uint8Array(size)); const Cookie = (await enter(env.PASSWORD)).headers.get('Set-Cookie').split(';')[0];
  const ask = async (Range, agent) => { const r = await worker.fetch(new Request(url, { headers: { Cookie, 'User-Agent': agent, ...(Range && { Range }) } }), e), got = (await r.arrayBuffer()).byteLength; assert.equal(Number(r.headers.get('Content-Length')), got); return [r.status, r.headers.get('Content-Range'), got]; };
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', safari = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  assert.deepEqual(await ask('bytes=0-', chrome), [206, `bytes 0-${3 * MB - 1}/${size}`, 3 * MB]); assert.deepEqual(await ask(`bytes=${6 * MB}-`, chrome), [206, `bytes ${6 * MB}-${size - 1}/${size}`, MB + 5], 'the last part ends with the file');
  assert.deepEqual(await ask('bytes=0-', safari), [206, `bytes 0-${size - 1}/${size}`, size], 'other browsers get the rest in one go'); assert.deepEqual(await ask(`bytes=0-${4 * MB - 1}`, chrome), [206, `bytes 0-${4 * MB - 1}/${size}`, 4 * MB], 'a download gets the part it asks for'); assert.deepEqual(await ask('', chrome), [200, null, size]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/worker.js';

const env = { PASSWORD: 'four quiet words here', SESSION_KEY: 'k', ASSETS: { fetch: async () => new Response('the app') } };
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
test('too many tries only stops the address that made them', async () => {
  const busy = { ...env, LIMIT: { limit: async ({ key }) => ({ success: key !== '1.1.1.1' }) } };
  assert.equal((await enter(env.PASSWORD, { 'CF-Connecting-IP': '1.1.1.1' }, busy)).status, 429);
  assert.equal((await enter(env.PASSWORD, { 'CF-Connecting-IP': '2.2.2.2' }, busy)).status, 303);
});
test('it stays closed when it is not set up', async () => {
  assert.equal((await worker.fetch(new Request(at), { ASSETS: env.ASSETS })).status, 503);
});

// ---- files ----
const bucket = () => { const kept = new Map(); return { kept, head: async k => kept.has(k) ? { size: kept.get(k).length } : null, get: async (k, o) => { const d = kept.get(k); if (!d) return null; const r = o?.range?.get('Range')?.match(/bytes=(\d+)-(\d+)/); return r ? { size: d.length, range: { offset: +r[1], length: +r[2] - +r[1] + 1 }, body: d.slice(+r[1], +r[2] + 1) } : { size: d.length, body: d }; },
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

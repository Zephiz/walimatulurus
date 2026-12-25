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

// The addresses on Pages: what somebody gets who opens one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const code = name => readFileSync(new URL(`../pages/${name}`, import.meta.url), 'utf8'), load = async text => (await import(`data:text/javascript,${encodeURIComponent(text)}`)).default;
const GREETING = '<!doctype html><title>Congratulations</title>', withPage = text => { const t = text.replace('const PAGE = null;', () => `const PAGE = ${JSON.stringify(GREETING)};`); assert.notEqual(t, text); return t; };
const env = { SHOW: { fetch: request => new Response(`the app: ${new URL(request.url).pathname}`) } }, ask = (page, path, { method = 'GET', ...headers } = {}) => page.fetch(new Request(`https://here.example${path}`, { method, headers }), env), browser = { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };

test('the address hands everything to the app', async () => {
  const page = await load(code('_worker.js')); for (const path of ['/', '/login', '/js/app.js']) assert.equal(await (await ask(page, path, browser)).text(), `the app: ${path}`);
});
test('an address that is turned off opens the new one, or only shows its page', async () => {
  const moved = await ask(await load(code('moved.js')), '/', browser); assert.equal(moved.status, 302); assert.match(moved.headers.get('Location'), /^https:\/\/[a-z]+\.pages\.dev\/$/); assert.equal((await ask(await load(code('moved.js')), '/room', browser)).status, 410);
  const off = await load(code('stopped.js')); assert.equal((await ask(off, '/', browser)).status, 410); const shown = await load(withPage(code('stopped.js'))); for (const path of ['/', '/login', '/files.json']) assert.equal(await (await ask(shown, path, browser)).text(), GREETING); assert.match(await (await ask(shown, '/sw.js')).text(), /unregister/);
});

// Publishes the address (pages/_worker.js). Needed once, and again only if that file changes. The app itself is published with "wrangler deploy".
// Usage: node scripts/address.mjs [name of the worker] [address] [moved or stopped]. Without an address it gets the name of the worker. An address that is there already goes over to this worker.
// With "moved" as the third word the address is turned off: it only opens the new one (pages/moved.js). With "stopped" it only says that it isn't used any more (pages/stopped.js), or shows the page whose file is the fourth word. Without it, the address works again.
// Pages gets no files of its own, so nothing can be read there without the password.
import { readFileSync } from 'node:fs';
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env, worker = process.argv[2] || 'wedding-show', name = process.argv[3] || worker, page = { moved: 'moved.js', stopped: 'stopped.js' }[process.argv[4]] || '_worker.js';
const ask = async (path, options = {}) => { const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } }), a = await r.json(); if (!a.success && r.status !== 404) throw new Error(JSON.stringify(a.errors)); return a.result; };
const setup = { compatibility_date: '2026-12-01', services: { SHOW: { service: worker } } }, configs = { deployment_configs: { production: setup, preview: setup } }, send = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
if (await ask(`/${name}`)) await ask(`/${name}`, send('PATCH', configs)); else await ask('', send('POST', { name, production_branch: 'main', ...configs }));
const greeting = process.argv[5], code = readFileSync(new URL(`../pages/${page}`, import.meta.url), 'utf8').replace('const PAGE = null;', () => greeting ? `const PAGE = ${JSON.stringify(readFileSync(greeting, 'utf8'))};` : 'const PAGE = null;');
const form = new FormData(); form.append('manifest', '{}'); form.append('branch', 'main'); form.append('_worker.js', new Blob([code], { type: 'application/javascript' }), '_worker.js');
const made = await ask(`/${name}/deployments`, { method: 'POST', body: form }); console.log('https://' + (await ask(`/${name}`)).subdomain, made.latest_stage?.name, made.latest_stage?.status);

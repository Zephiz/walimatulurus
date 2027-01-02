// Publishes an address (Cloudflare Pages). Needed once for each address, and again only when a file in pages/ changes. The app itself is published with "npx wrangler deploy".
// Usage: node scripts/address.mjs <worker> <address> [moved or stopped] [html file]
//   Without the third word, the address asks for the password and opens the app (pages/_worker.js).
//   moved: the address is turned off and only opens the new one (pages/moved.js).
//   stopped: it only says that it isn't used any more, or shows the page in the html file (pages/stopped.js). That file stays out of this public repository, because it can have names in it.
// An address that is there already goes over to this worker. Pages gets no files of its own, so nothing can be read there without the password.
import { readFileSync } from 'node:fs';
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env, [worker, name, how, greeting] = process.argv.slice(2), page = { undefined: '_worker.js', moved: 'moved.js', stopped: 'stopped.js' }[how];
if (!worker || !name || !page) { console.error('Usage: node scripts/address.mjs <worker> <address> [moved or stopped] [html file]'); process.exit(1); }
const ask = async (path, options = {}) => { const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } }), a = await r.json(); if (!a.success && r.status !== 404) throw new Error(JSON.stringify(a.errors)); return a.result; };
const setup = { compatibility_date: '2026-12-01', services: { SHOW: { service: worker } } }, configs = { deployment_configs: { production: setup, preview: setup } }, send = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
if (await ask(`/${name}`)) await ask(`/${name}`, send('PATCH', configs)); else await ask('', send('POST', { name, production_branch: 'main', ...configs }));
const code = readFileSync(new URL(`../pages/${page}`, import.meta.url), 'utf8').replace('const PAGE = null;', () => greeting ? `const PAGE = ${JSON.stringify(readFileSync(greeting, 'utf8'))};` : 'const PAGE = null;');
const form = new FormData(); form.append('manifest', '{}'); form.append('branch', 'main'); form.append('_worker.js', new Blob([code], { type: 'application/javascript' }), '_worker.js');
const made = await ask(`/${name}/deployments`, { method: 'POST', body: form }); console.log('https://' + (await ask(`/${name}`)).subdomain, made.latest_stage?.name, made.latest_stage?.status);

// The front door. Nothing of the app is sent before the password is right.
// Videos, music, photos and the running order never come here: they stay on the team's laptops and in their shared folder.
const COOKIE = 'wedding_show', DAYS = 30;
const enc = new TextEncoder();
const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

async function sign(text, env) {
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
// Compares hashes of equal length without stopping early, so timing gives nothing away.
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async t => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)))));
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
export async function signedIn(request, env, now = Date.now()) {
  const value = (request.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [until, mark] = (value || '').split('.');
  if (!/^\d{10,16}$/.test(until || '') || !mark || Number(until) < now) return false;
  return same(mark, await sign(`v1.${until}.${env.PASSWORD}`, env)); // a new password signs everyone out
}

const SAFE = {
  'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const withSafe = (response, extra = {}) => {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...SAFE, ...extra })) r.headers.set(k, v);
  return r;
};

const page = message => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sign in</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#102765;color:#eef2ff;font:400 17px/1.5 "Segoe UI",system-ui,sans-serif}form{width:min(360px,88vw);display:grid;gap:12px}h1{font-size:28px;line-height:1.2;margin:0 0 8px;font-weight:600}label{font-weight:600}input,button{font:inherit;padding:12px 14px;width:100%}input{border:0;background:#fff;color:#0b1a4a}button{border:0;background:#eef2ff;color:#0b1a4a;font-weight:600;cursor:pointer}input:focus-visible,button:focus-visible{outline:3px solid #fff;outline-offset:2px}p{margin:0;color:#ffd84a}</style></head>
<body><form method="post" action="/login"><h1>Wedding show</h1><label for="p">Team password</label><input id="p" name="password" type="password" autocomplete="current-password" autofocus required>${message ? `<p role="alert">${message}</p>` : ''}<button>Open</button></form></body></html>`;
const login = (status, message = '') => withSafe(new Response(page(message), { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.PASSWORD || !env.SESSION_KEY) return withSafe(new Response('Not set up yet.', { status: 503 }));
    if (url.pathname === '/login') {
      if (request.method !== 'POST') return await signedIn(request, env) ? withSafe(new Response(null, { status: 303, headers: { Location: '/' } })) : login(200);
      if (request.headers.get('Origin') !== url.origin) return login(403, 'Open the page again and retry.');
      if (env.LIMIT) { // per address, so one person's mistakes never lock out the others
        const { success } = await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'none' });
        if (!success) return login(429, 'Too many tries. Wait one minute, then try again.');
      }
      if (Number(request.headers.get('Content-Length') || 0) > 2000) return login(413, 'That password is too long.');
      const given = String((await request.formData().catch(() => new FormData())).get('password') || '').trim();
      if (!await same(given, env.PASSWORD)) return login(401, 'That password isn’t right. Try again.');
      const until = String(Date.now() + DAYS * 864e5);
      return withSafe(new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=${until}.${await sign(`v1.${until}.${env.PASSWORD}`, env)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } }));
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return withSafe(new Response(null, { status: 405 }));
    if (!await signedIn(request, env)) return request.headers.get('Sec-Fetch-Dest') === 'document' || url.pathname === '/' ? login(401) : withSafe(new Response(null, { status: 401, headers: { 'Cache-Control': 'no-store' } }));
    if (url.pathname === '/room') { // phone control
      if (request.headers.get('Upgrade') !== 'websocket') return withSafe(new Response(null, { status: 426 }));
      if (request.headers.get('Origin') !== url.origin) return withSafe(new Response(null, { status: 403 })); // another website can't use a team member's sign-in
      return env.ROOM.get(env.ROOM.idFromName('the-wedding')).fetch(request);
    }
    return withSafe(await env.ASSETS.fetch(request), { 'Cache-Control': 'private, no-cache' });
  },
};

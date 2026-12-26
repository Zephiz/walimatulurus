// The front door. Nothing of the app is sent before the password is right.
// Videos, music and photos are kept in the private storage of this account, and only someone with the password can reach them.
import { waitText } from './door-rules.js';
import { roomOf } from './place.js';

const COOKIE = 'wedding_show', DEVICE = 'wedding_device', NAME = 'wedding_name', DAYS = 30;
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
const cookie = (request, name) => (request.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);
export async function signedIn(request, env, now = Date.now()) {
  const value = cookie(request, COOKIE);
  const [until, mark] = (value || '').split('.');
  if (!/^\d{10,16}$/.test(until || '') || !mark || Number(until) < now) return false;
  return same(mark, await sign(`v1.${until}.${env.PASSWORD}`, env)); // a new password signs everyone out
}
// Who is trying: a device that was signed in before, or an address. Neither is kept as it is, only a mark made from it.
async function whoTries(request, env) {
  const [id, mark] = (cookie(request, DEVICE) || '').split('.');
  if (/^[a-f0-9]{32}$/.test(id || '') && mark && await same(mark, await sign(`device.${id}`, env))) return { key: `d${id}`, id, known: true };
  const from = request.headers.get('CF-Connecting-IP') || 'none', net = from.includes(':') ? full(from).slice(0, 4).join(':') : from; // one home or phone has a whole block of the long addresses
  return { key: `a${(await sign(`address.${net}`, env)).slice(0, 32)}`, known: false };
}
const full = ip => { const [a, b = ''] = ip.split('::'), x = a.split(':').filter(Boolean), y = b.split(':').filter(Boolean); return [...x, ...Array(Math.max(0, 8 - x.length - y.length)).fill('0'), ...y].map(p => p.toLowerCase().replace(/^0+(?=.)/, '')); };

const SAFE = {
  'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
};
const withSafe = (response, extra = {}) => {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...SAFE, ...extra })) r.headers.set(k, v);
  return r;
};

const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
const PIECE = 10 * 1024 * 1024, say = (text, status = 400) => new Response(text, { status });

// One file: watched in pieces, saved in pieces of 10 MB, or removed.
async function media(request, env, url) {
  const [, kind, id, ext] = url.pathname.match(/^\/(media|small|thumb)\/([a-f0-9]{16})(?:\.([a-z0-9]{1,5}))?$/) || [];
  if (!id || (kind === 'media' ? !TYPES[ext] : kind === 'small' ? ext !== 'mp4' : ext)) return say('This kind of file can’t be saved.');
  const key = { media: `files/${id}.${ext}`, small: `small/${id}.mp4`, thumb: `thumbs/${id}.jpg` }[kind], type = kind === 'thumb' ? 'image/jpeg' : TYPES[ext], q = url.searchParams, length = Number(request.headers.get('Content-Length'));
  if (request.method === 'GET' || request.method === 'HEAD') {
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=2592000, immutable' };
    if (request.method === 'HEAD') { const o = await env.MEDIA.head(key); return o ? new Response(null, { headers: { ...headers, 'Content-Length': String(o.size), 'Cache-Control': 'no-store' } }) : say('', 404); }
    let o; try { o = await env.MEDIA.get(key, { range: request.headers }); } catch { return say('', 416); }
    if (!o) return new Response('', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    const r = request.headers.has('Range') && o.range; if (!r) return new Response(o.body, { headers: { ...headers, 'Content-Length': String(o.size) } });
    const from = r.offset ?? o.size - r.suffix, size = r.length ?? o.size - from;
    return new Response(o.body, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${from}-${from + size - 1}/${o.size}`, 'Content-Length': String(size) } });
  }
  if (request.headers.get('Origin') !== url.origin) return say('', 403); // another website can't use a team member's sign-in
  if (request.method === 'DELETE') { if (await roomOf(env).keeps(id)) return new Response(null, { status: 204 }); await env.MEDIA.delete(kind === 'media' ? [key, `small/${id}.mp4`, `thumbs/${id}.jpg`] : key); return new Response(null, { status: 204 }); }
  if (kind === 'thumb') { if (request.method !== 'PUT' || !(length > 0 && length < 300000)) return say('', 413); await env.MEDIA.put(key, request.body); return new Response(null, { status: 204 }); }
  if (request.method === 'POST' && q.has('start')) return Response.json({ upload: (await env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: type } })).uploadId });
  const part = Number(q.get('part'));
  if (request.method === 'PUT' && q.has('upload') && part >= 1 && part <= 1000) { if (!(length > 0 && length <= PIECE)) return say('', 413); return Response.json(await env.MEDIA.resumeMultipartUpload(key, q.get('upload')).uploadPart(part, request.body)); }
  if (request.method === 'POST' && q.has('finish')) {
    const { parts, size } = await request.json(), o = await env.MEDIA.resumeMultipartUpload(key, q.get('finish')).complete(parts);
    if (o.size !== size) { await env.MEDIA.delete(key); return say('This file didn’t arrive completely. Add it again.'); }
    return Response.json({ size: o.size });
  }
  return say('', 405);
}

// The name is optional. It says who a phone belongs to, and opens nothing.
const tidy = name => String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30), named = request => { try { return tidy(decodeURIComponent(cookie(request, NAME) || '')); } catch { return ''; } }, safe = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = (message, name) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#231a14"><title>Sign in</title>
<style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:18px;background:linear-gradient(#231a1400,#231a14 26rem),url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='%23e3bf72' stroke-opacity='0.2' stroke-width='1.1'%3E%3Crect x='14' y='14' width='28' height='28'/%3E%3Crect x='14' y='14' width='28' height='28' transform='rotate(45 28 28)'/%3E%3Cpath d='M28 0v8.200M28 47.800V56M0 28h8.200M47.800 28H56M14 14 0 0M42 14 56 0M14 42 0 56M42 42l14 14'/%3E%3Crect x='-6' y='-6' width='12' height='12' transform='rotate(45)'/%3E%3Crect x='-6' y='-6' width='12' height='12' transform='translate(56 0) rotate(45)'/%3E%3Crect x='-6' y='-6' width='12' height='12' transform='translate(0 56) rotate(45)'/%3E%3Crect x='-6' y='-6' width='12' height='12' transform='translate(56 56) rotate(45)'/%3E%3C/g%3E%3C/svg%3E") center top/3.5rem,#231a14;color:#fbf3e4;font:16px/1.5 "Segoe UI",system-ui,sans-serif}form{width:min(100%,429px);border:1px solid #c9a35a;box-shadow:0 0 0 3px #231a14,0 0 0 4px #c9a35a99;background:#ebe3d3;color:#2b2018;color-scheme:light;border-radius:20px;padding:clamp(22px,6.5vw,36px)}header{display:flex;align-items:center;gap:9px;color:#644608;font-size:18px;font-weight:650;letter-spacing:-.03em}svg{flex:none;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linecap:round;stroke-linejoin:round}h1{font-size:clamp(26px,6.5vw,32px);font-weight:650;letter-spacing:-.04em;line-height:1.22;margin:27px 0 20px}p{margin:7px 0 24px;color:#514333;font-size:15px}label{display:block;font-weight:600;font-size:14px;margin:0 0 8px}input,button{font:inherit;min-height:50px;width:100%;border-radius:10px;border:1px solid #ad9870;background:#f5efe3;color:inherit;padding:0 14px}button{margin-top:17px;border:0;background:linear-gradient(#e6c57c,#c2933c);color:#2a1c08;font-weight:650;cursor:pointer}button:hover{background:linear-gradient(#f1d694,#d0a34c)}:focus-visible{outline:2px solid #1a6b70;outline-offset:2px}.wrong{margin:10px 0 0;color:#96360c;font-size:14px}label span{font-weight:400;color:#514333}label:nth-of-type(2){margin-top:18px}</style></head>
<body><form method="post" action="/login"><header><svg width="29" height="29" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="17" rx="3"/><path d="M11 27.500h10M13.500 10v7l6-3.500z"/></svg>Walimatulurus</header><h1>Team sign-in</h1><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" autofocus required${message ? ' aria-describedby="m"' : ''}>${message ? `<p class="wrong" id="m" role="alert">${message}</p>` : ''}<label for="n">Your name <span>(optional)</span></label><input id="n" name="name" maxlength="30" autocomplete="given-name" autocapitalize="words" spellcheck="false" enterkeyhint="go" value="${safe(name)}"><button>Open the show</button></form></body></html>`;
const loginFor = first => (status, message = '', name = first) => withSafe(new Response(page(message, name), { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }));

// The sender may leave out the length, so stop reading as soon as it is too much.
async function shortText(request, most) {
  let text = '', size = 0; const words = new TextDecoder();
  try { for await (const piece of request.body || []) { size += piece.length; if (size > most) return null; text += words.decode(piece, { stream: true }); } } catch { return ''; }
  return text + words.decode();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), login = loginFor(named(request));
    if (!env.PASSWORD || !env.SESSION_KEY || !env.DOOR) return withSafe(new Response('Not set up yet.', { status: 503 }));
    if (url.pathname === '/login') {
      if (request.method !== 'POST') return await signedIn(request, env) ? withSafe(new Response(null, { status: 303, headers: { Location: '/' } })) : login(200);
      if (request.headers.get('Origin') !== url.origin) return login(403, 'Open the page again and retry.');
      if (Number(request.headers.get('Content-Length') || 0) > 2000) return login(413, 'That password is too long.');
      const who = await whoTries(request, env), door = env.DOOR.get(env.DOOR.idFromName('the-door'));
      if (env.LIMIT && !(await env.LIMIT.limit({ key: who.key })).success) return login(429, 'Too many tries. Wait one minute, then try again.');
      const form = await shortText(request, 2000); if (form === null) return login(413, 'That password is too long.');
      const typed = new URLSearchParams(form), given = (typed.get('password') || '').trim(), name = tidy(typed.get('name'));
      let wait; try { wait = await door.knock(who.key, who.known); } catch (error) { console.error(error); return login(503, 'Something went wrong here. Try again in a moment.'); }
      if (wait) return login(429, `Too many wrong passwords. Wait ${waitText(wait)}, or ask someone who is signed in to press “Let them try again” in the checks.`, name);
      if (!await same(given, env.PASSWORD)) return login(401, 'That password isn’t right. Try again.', name);
      await door.welcome(who.key, who.known).catch(error => console.error(error));
      const until = String(Date.now() + DAYS * 864e5);
      const id = who.id || crypto.randomUUID().replaceAll('-', ''), answer = withSafe(new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=${until}.${await sign(`v1.${until}.${env.PASSWORD}`, env)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } }));
      answer.headers.append('Set-Cookie', `${DEVICE}=${id}.${await sign(`device.${id}`, env)}; Path=/login; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Lax`);
      if (typed.has('name')) answer.headers.append('Set-Cookie', `${NAME}=${encodeURIComponent(name)}; Path=/; Max-Age=${name ? 400 * 86400 : 0}; Secure; SameSite=Lax`); // the app reads it, so it isn't HttpOnly
      return answer;
    }
    if (!await signedIn(request, env)) return request.headers.get('Sec-Fetch-Dest') === 'document' || url.pathname === '/' ? login(401) : withSafe(new Response(null, { status: 401, headers: { 'Cache-Control': 'no-store' } }));
    if (/^\/(media|small|thumb)\//.test(url.pathname)) return withSafe(await media(request, env, url).catch(error => { console.error(error); return say('', 502); }));
    if (url.pathname === '/door') { // wrong passwords today, and letting new devices try again
      const door = env.DOOR.get(env.DOOR.idFromName('the-door'));
      if (request.method === 'POST') { if (request.headers.get('Origin') !== url.origin) return withSafe(new Response(null, { status: 403 })); await door.letIn(); }
      return withSafe(Response.json({ wrong: await door.wrongToday() }), { 'Cache-Control': 'no-store' });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return withSafe(new Response(null, { status: 405 }));
    if (url.pathname === '/room') { // phone control
      if (request.headers.get('Upgrade') !== 'websocket') return withSafe(new Response(null, { status: 426 }));
      if (request.headers.get('Origin') !== url.origin) return withSafe(new Response(null, { status: 403 })); // another website can't use a team member's sign-in
      return roomOf(env).fetch(request);
    }
    if (url.pathname === '/') request = new Request(new URL('/index.html', url), request); // the storage of the app doesn't add this name by itself
    return withSafe(await env.ASSETS.fetch(request), { 'Cache-Control': 'private, no-cache' });
  },
};

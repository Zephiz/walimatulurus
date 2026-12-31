import { videoIdFromLink } from '../public/js/logic.js';
// Looks for videos on YouTube, for people who are signed in. The key for it stays here: no page ever gets it.
// Google allows 100 searches a day with one key. So the same words are not looked up twice in a while, and nothing is looked up while somebody still types.
const API = 'https://www.googleapis.com/youtube/v3', PICTURES = 'https://i.ytimg.com/vi', MOST = 20, KEEP = 6 * 3600e3, HERE = 'MY';
const say = (text, status) => new Response(text, { status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' } });
const found = new Map(); // what was found lately, by the words that were typed

const plain = q => String(q || '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 100);
// PT1H2M3S is 3723 seconds. A video that is still live has no length.
export function secondsOf(text) { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(text || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; }
const barred = r => !!r && (r.blocked?.includes(HERE) || r.allowed && !r.allowed.includes(HERE));

async function ask(what, params, env) {
  const r = await fetch(`${API}/${what}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': env.YOUTUBE_KEY }, signal: AbortSignal.timeout(6000) }), body = await r.json().catch(() => null);
  if (r.ok && body) return body.items || []; const why = body?.error?.errors?.[0]?.reason || body?.error?.status || '';
  throw Object.assign(new Error(`YouTube ${r.status} ${why}`), { over: r.status === 429 || /quota|rateLimit|RESOURCE_EXHAUSTED/i.test(why) });
}
// Only videos that YouTube lets other pages play, and that can be seen here.
async function search(q, env) {
  const hits = await ask('search', { part: 'id', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', regionCode: HERE, safeSearch: 'moderate', maxResults: MOST, q }, env), ids = hits.map(x => x.id?.videoId).filter(x => /^[\w-]{11}$/.test(x)); if (!ids.length) return [];
  const all = await ask('videos', { part: 'snippet,contentDetails,status', id: ids.join(',') }, env), by = new Map(all.map(v => [v.id, v]));
  return ids.map(id => by.get(id)).filter(v => v && v.status?.embeddable !== false && !barred(v.contentDetails?.regionRestriction) && v.contentDetails?.contentRating?.ytRating !== 'ytAgeRestricted' && secondsOf(v.contentDetails?.duration) > 0)
    .map(v => ({ video: v.id, name: v.snippet.title, by: v.snippet.channelTitle, duration: secondsOf(v.contentDetails.duration) }));
}
// One exact video by its id from a pasted link. videos.list costs 1 unit of the daily quota (a text search costs 100), and never returns a different video.
async function linkResult(vid, env) {
  const all = await ask('videos', { part: 'snippet,contentDetails,status', id: vid }, env), v = all.find(x => x?.id === vid);
  if (!v || v.status?.embeddable === false || barred(v.contentDetails?.regionRestriction) || v.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted' || !(secondsOf(v.contentDetails?.duration) > 0)) return null;
  return { video: v.id, name: v.snippet?.title || v.id, by: v.snippet?.channelTitle || '', duration: secondsOf(v.contentDetails.duration) };
}
async function picture(id, big) {
  for (const name of big ? ['hq720', 'mqdefault'] : ['mqdefault']) { const r = await fetch(`${PICTURES}/${id}/${name}.jpg`, { signal: AbortSignal.timeout(8000) }).catch(() => null); if (r?.ok) return new Response(r.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=604800' } }); }
  return say('', 404);
}

// Streams a YouTube video from the home PC helper (Cloudflare Tunnel -> server.py) to the app. The helper's address and key stay here.
function helpersFor(env) {
  const list = [];
  const add = (base, key) => { const clean = String(base || '').trim().replace(/\/+$/, ''); if (!clean || list.some(h => h.base === clean)) return; try { new URL(clean); } catch { return; } list.push({ base: clean, key: key || '' }); };
  add(env.TUBE_CLOUD_URL, env.TUBE_CLOUD_KEY);
  add(env.TUBE_DL_URL, env.TUBE_DL_KEY); // optional home-PC helper kept as a fallback
  return list;
}
async function fetchHelper(h, vid, audio, ms, avoid = []) {
  const target = new URL(h.base + '/api/download');
  target.searchParams.set('id', vid); if (audio) target.searchParams.set('audio', '1'); if (h.key) target.searchParams.set('key', h.key); if (avoid.length) target.searchParams.set('avoid', avoid.join(','));
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms); // limits only the wait for the first answer; the file stream itself can run longer
  let r; try { r = await fetch(target.href, { signal: ctl.signal }); } catch (err) { const late = err?.name === 'TimeoutError' || err?.name === 'AbortError'; return { ok: false, error: late ? 'The download helper didn’t answer in time (long videos can take a little longer). Press Download once more to try again.' : 'The download helper didn’t answer (network connection). Try again in a moment.' }; } finally { clearTimeout(timer); }
  if (r.ok) return { ok: true, r };
  const raw = await r.text().catch(() => ''); let msg = '', ports = [];
  try { const j = JSON.parse(raw); msg = j.error || ''; if (Array.isArray(j.ports)) ports = j.ports.filter(n => Number.isInteger(n)); } catch { msg = raw && raw.length < 400 ? raw : ''; }
  try { await r.body?.cancel(); } catch { /* already closed */ }
  return { ok: false, error: msg || `The download helper answered ${r.status}.`, ports };
}
async function download(url, env) {
  const vid = url.searchParams.get('id') || ''; if (!/^[\w-]{11}$/.test(vid)) return Response.json({ error: 'Which video? Give its 11-letter id.' }, { status: 400 });
  const audio = url.searchParams.get('audio') === '1', helpers = helpersFor(env); // audio=1 asks for MP3 (Music tab); otherwise MP4 (Videos tab)
  const avoid = (url.searchParams.get('avoid') || '').split(',').map(Number).filter(n => Number.isInteger(n) && n >= 10000 && n <= 19999).slice(0, 60);
  if (!helpers.length) return Response.json({ error: 'The download helper isn’t set up yet.' }, { status: 503 });
  let lastError = '', lastPorts = [];
  for (const h of helpers) {
    const got = await fetchHelper(h, vid, audio, 190e3, avoid);
    if (got.ok) {
      const r = got.r, headers = { 'Content-Type': r.headers.get('Content-Type') || (audio ? 'audio/mpeg' : 'video/mp4'), 'Cache-Control': 'no-store', 'Content-Disposition': r.headers.get('Content-Disposition') || `attachment; filename="${vid}.${audio ? 'mp3' : 'mp4'}"` };
      if (r.headers.get('Content-Length')) headers['Content-Length'] = r.headers.get('Content-Length');
      return new Response(r.body, { status: 200, headers });
    }
    lastError = got.error; lastPorts = got.ports || [];
  }
  // 422 rather than 502: Cloudflare swaps origin 502 pages for its own HTML page and hides our reason
  return Response.json({ error: lastError || 'The download helper couldn’t fetch this one. Try again in a moment.', ...(lastPorts.length ? { ports: lastPorts } : {}) }, { status: 422 });
}

export async function tube(request, env, url, now = Date.now()) {
  if (request.method !== 'GET') return say('', 405); const [, id] = /^\/tube\/([\w-]{11})\.jpg$/.exec(url.pathname) || []; if (id) return picture(id, url.searchParams.has('big'));
  if (url.pathname === '/tube/save') { if (request.headers.get('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin') return say('', 403); return download(url, env); }
  if (url.pathname !== '/tube') return say('', 404); const q = plain(url.searchParams.get('q')), key = q.toLowerCase(); if (!q) return Response.json([]);
  if (request.headers.get('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin') return say('', 403); // another website can't use up the searches of a day
  if (!env.YOUTUBE_KEY) return say('The YouTube search isn’t set up yet', 503);
  const linkId = videoIdFromLink(String(url.searchParams.get('q') || '').slice(0, 400));
  if (linkId) {
    try {
      const one = await linkResult(linkId, env);
      if (!one) return say('That YouTube link can’t play here (it may be private, age-restricted, not allowed outside YouTube, or blocked in this country).', 422);
      return Response.json([one], { headers: { 'Cache-Control': 'private, max-age=3600' } });
    } catch (error) { console.error(error.message); return error.over ? say('The 100 YouTube searches of today are used up. It works again at 4 PM', 429) : say('YouTube doesn’t answer. Try again in a moment', 502); }
  }
  let had = found.get(key); if (!had || had.at < now - (had.list.length ? KEEP : 60e3)) {
    try { had = { at: now, list: await search(q, env) }; } catch (error) { console.error(error.message); return error.over ? say('The 100 YouTube searches of today are used up. It works again at 4 PM', 429) : say('YouTube doesn’t answer. Try again in a moment', 502); }
    found.delete(key); found.set(key, had); if (found.size > 60) found.delete(found.keys().next().value);
  }
  return Response.json(had.list, { headers: { 'Cache-Control': had.list.length ? 'private, max-age=3600' : 'no-store' } });
}
export const forget = () => found.clear();

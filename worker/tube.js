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
async function picture(id, big) {
  for (const name of big ? ['hq720', 'mqdefault'] : ['mqdefault']) { const r = await fetch(`${PICTURES}/${id}/${name}.jpg`, { signal: AbortSignal.timeout(8000) }).catch(() => null); if (r?.ok) return new Response(r.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=604800' } }); }
  return say('', 404);
}

export async function tube(request, env, url, now = Date.now()) {
  if (request.method !== 'GET') return say('', 405); const [, id] = /^\/tube\/([\w-]{11})\.jpg$/.exec(url.pathname) || []; if (id) return picture(id, url.searchParams.has('big'));
  if (url.pathname !== '/tube') return say('', 404); const q = plain(url.searchParams.get('q')), key = q.toLowerCase(); if (!q) return Response.json([]);
  if (request.headers.get('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site') !== 'same-origin') return say('', 403); // another website can't use up the searches of a day
  if (!env.YOUTUBE_KEY) return say('The YouTube search isn’t set up yet', 503);
  let had = found.get(key); if (!had || had.at < now - (had.list.length ? KEEP : 60e3)) {
    try { had = { at: now, list: await search(q, env) }; } catch (error) { console.error(error.message); return error.over ? say('The 100 YouTube searches of today are used up. It works again at 4 PM', 429) : say('YouTube doesn’t answer. Try again in a moment', 502); }
    found.delete(key); found.set(key, had); if (found.size > 60) found.delete(found.keys().next().value);
  }
  return Response.json(had.list, { headers: { 'Cache-Control': had.list.length ? 'private, max-age=3600' : 'no-store' } });
}
export const forget = () => found.clear();

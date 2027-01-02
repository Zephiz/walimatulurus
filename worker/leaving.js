// Files online that nothing needs any more: not the show, and not its default.
// The device that takes a file out also removes it online, but it may lose its connection on the way. So each one is looked at again an hour later.
import { cleanShow, needs } from '../public/js/logic.js';

const HOUR = 3600000;
export async function leave(storage, was, show, now = Date.now()) {
  const gone = [...Object.values(was.files), ...Object.values(was.def?.files || {})].filter(f => f.online && !needs(show, f.id)); if (!gone.length) return;
  const list = await storage.get('leaving') || {}; for (const f of gone) list[f.id] = { ext: f.ext, at: now }; await storage.put('leaving', list);
  if (!await storage.getAlarm()) await storage.setAlarm(now + HOUR);
}
export async function clear(storage, media, now = Date.now()) {
  const list = await storage.get('leaving') || {}, kept = await storage.get('show'); if (!kept) return;
  const show = cleanShow(JSON.parse(kept)); let later = 0;
  for (const [id, { ext, at }] of Object.entries(list)) {
    if (at > now - HOUR / 2) { later = Math.max(later, at + HOUR); continue; } // taken out only just now
    const name = `files/${id}.${ext}`, kept = needs(show, id), there = kept ? null : await media.head(name);
    if (!kept && !(there?.uploaded.getTime() >= at)) await media.delete([name, `small/${id}.mp4`, `thumbs/${id}.jpg`]); // one that was added again after that stays
    delete list[id];
  }
  await storage.put('leaving', list); if (later) await storage.setAlarm(later);
}

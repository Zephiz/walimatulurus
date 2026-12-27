// An item starts late or early, and the planned times after it can move along when somebody says so.
// The show keeps its own times. What moved is kept by the player, for one evening, so it also works while the show is locked and never gets into the default.
export const LATE_LEAST = 10, LATE_MOST = 60; // minutes. More than the first it asks. More than the second, somebody only tries an item at another time of the day
const DAY = 1440, inDay = n => ((n % DAY) + DAY) % DAY, minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const written = n => [Math.floor(inDay(n) / 60), inDay(n) % 60].map(x => String(x).padStart(2, '0')).join(':');
// An evening goes on after midnight. The next one begins at 5 in the morning.
const evening = now => { const d = new Date(now.getTime() - 5 * 3600e3); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };

// moves: how many minutes an item has moved, and the planned time that was meant. began: how late each item was when it started. kept: how late it may be without being asked again. ask: the question that waits.
export const timesOf = (times, now = new Date()) => times?.day === evening(now) ? { moves: {}, began: {}, kept: 0, last: null, ask: null, ...times } : { day: evening(now), moves: {}, began: {}, kept: 0, last: null, ask: null };
const moveOf = (part, times) => { const m = part?.time && times?.moves?.[part.id]; return m && m.from === part.time ? m.by : 0; }; // somebody typed another time since then: that one counts
export const timeNow = (part, times) => { const by = moveOf(part, times); return by ? written(minutes(part.time) + by) : part?.time || null; };
export const lateBy = (time, now = new Date()) => inDay(now.getHours() * 60 + now.getMinutes() - minutes(time) + DAY / 2) - DAY / 2;

// This item starts now. Only one that is in its turn asks.
export function started(parts, times, id, now = new Date()) {
  const t = timesOf(times, now), timed = parts.filter(p => p.time), i = timed.findIndex(p => p.id === id); if (i < 0) return t;
  const by = lateBy(timeNow(timed[i], t), now); if (Math.abs(by) > LATE_MOST) return t;
  const last = timed.findIndex(p => p.id === t.last), tried = x => x !== undefined && x < -LATE_LEAST, before = t.began[id]; // tried: long before its time, so that was a sound check
  if (before !== undefined && !tried(before)) return { ...t, last: id }; // it was on already, and begins again
  const next = { ...t, last: id, began: { ...t.began, [id]: by } };
  if (i < last && !tried(t.began[t.last]) || by < 0 && i !== last && i !== last + 1) return next; // out of its turn
  if (Math.abs(by) <= LATE_LEAST) return { ...next, kept: 0, ask: null };
  return { ...next, kept: last < 0 ? 0 : t.kept, ask: Math.abs(by - (last < 0 ? 0 : t.kept)) > LATE_LEAST && i < timed.length - 1 ? { id, by, from: timed[i].time } : null };
}
// The answer. One that was meant for an earlier question doesn't count.
export function answered(parts, times, { id, by, move }, now = new Date()) {
  const t = timesOf(times, now), i = parts.findIndex(p => p.id === id); if (!t.ask || t.ask.id !== id || t.ask.by !== by) return t;
  const done = { ...t, ask: null, began: { ...t.began, [id]: 0 } }; if (!move || i < 0) return { ...done, kept: by };
  return { ...done, kept: 0, moves: { ...t.moves, ...Object.fromEntries(parts.slice(i + 1).filter(p => p.time).map(p => [p.id, { by: moveOf(p, t) + by, from: p.time }])) } };
}
export const original = (times, now = new Date()) => ({ ...timesOf(times, now), moves: {}, kept: 0, ask: null });

// ---- what the screens show ----
const long = n => { const h = Math.floor(n / 60), m = n % 60; return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' '); };
export const lateWords = by => `${long(Math.abs(by))} ${by < 0 ? 'early' : 'late'}`;
export const asks = (parts, times) => { const { ask } = times || {}; return ask && parts.some(p => p.id === ask.id && p.time === ask.from) ? ask : null; };
// How far the times have moved: as far as those of the last items, which moved each time.
export const moved = (parts, times) => { const by = moveOf(parts.findLast(p => moveOf(p, times)), times); return by ? `${long(Math.abs(by))} ${by < 0 ? 'earlier' : 'later'}` : ''; };

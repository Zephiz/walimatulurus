// An item starts late or early, and the planned times after it can move along when somebody says so.
// The show keeps its own times. What moved is kept by the player, for one evening, so it also works while the show is locked and never gets into the default.
export const LATE_LEAST = 10, LATE_MOST = 60; // minutes. More than the first it asks. More than the second, somebody only tries an item at another time of the day
const DAY = 1440, inDay = n => ((n % DAY) + DAY) % DAY, minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const written = n => [Math.floor(inDay(n) / 60), inDay(n) % 60].map(x => String(x).padStart(2, '0')).join(':');
// An evening goes on after midnight. The next one begins at 5 in the morning.
const evening = now => { const d = new Date(now.getTime() - 5 * 3600e3); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };

// moves: how many minutes an item has moved, and the planned time that was meant. began: how late each item was when it started. gave: how far an item has moved the ones after it. kept: how late it may be without being asked again. last, was: the item that started last, and the one before it. ask: the question that waits.
const none = () => ({ moves: {}, began: {}, gave: {}, kept: 0, last: null, was: null, ask: null });
export const timesOf = (times, now = new Date()) => times?.day === evening(now) ? { ...none(), ...times } : { ...none(), day: evening(now) };
const moveOf = (part, times) => { const m = part?.time && times?.moves?.[part.id]; return m && m.from === part.time ? m.by : 0; }; // somebody typed another time since then: that one counts
export const timeNow = (part, times) => { const by = moveOf(part, times); return by ? written(minutes(part.time) + by) : part?.time || null; };
export const lateBy = (time, now = new Date()) => inDay(now.getHours() * 60 + now.getMinutes() - minutes(time) + DAY / 2) - DAY / 2;

// Another item is on now, so the question about the one before it has lost its meaning.
export const elsewhere = (parts, times, id) => times?.ask && times.ask.id !== id && parts.some(p => p.id === id && p.time) ? { ...times, ask: null } : times;
// This item starts now. Only one that is in its turn asks.
export function started(parts, times, id, now = new Date()) {
  const t = elsewhere(parts, timesOf(times, now), id), timed = parts.filter(p => p.time), i = timed.findIndex(p => p.id === id); if (i < 0) return t;
  const by = lateBy(timeNow(timed[i], t), now); if (Math.abs(by) > LATE_MOST) return t;
  const last = timed.findIndex(p => p.id === t.last), tried = x => x !== undefined && x < -LATE_LEAST, before = t.began[id], turn = t.last === id ? {} : { last: id, was: t.last }; // tried: long before its time, so that was a sound check
  if (before !== undefined && !tried(before)) return { ...t, ...turn }; // it was on already, and begins again
  const next = { ...t, ...turn, began: { ...t.began, [id]: by } };
  if (i < last && !tried(t.began[t.last]) || by < 0 && i !== last && i !== last + 1 && timed.slice(0, i).some(p => !(p.id in t.began))) return next; // out of its turn: one before it still has to come
  if (Math.abs(by) <= LATE_LEAST) return { ...next, kept: 0, ask: null };
  const kept = last < 0 ? 0 : t.kept, same = kept * by > 0, worse = !same || Math.abs(by) - Math.abs(kept) > LATE_LEAST, more = Math.abs(by - (t.gave[id] || 0)) > LATE_LEAST; // worse: after Keep, only when it gets worse than it was then. more: the times have moved for it before, and that isn't enough now
  return { ...next, kept: same && Math.abs(by) < Math.abs(kept) ? by : kept, ask: worse && more && i < timed.length - 1 ? { id, by, from: timed[i].time } : null };
}
// The answer. One that was meant for an earlier question doesn't count.
export function answered(parts, times, { id, by, move }, now = new Date()) {
  const t = timesOf(times, now), i = parts.findIndex(p => p.id === id); if (!t.ask || t.ask.id !== id || t.ask.by !== by) return t;
  if (!move || i < 0) return { ...t, ask: null, kept: by }; const more = by - (t.gave[id] || 0);
  return { ...t, ask: null, kept: 0, gave: { ...t.gave, [id]: by }, moves: { ...t.moves, ...Object.fromEntries(parts.slice(i + 1).filter(p => p.time).map(p => [p.id, { by: moveOf(p, t) + more, from: p.time }])) } };
}
// This item is taken back, as if it had not been on yet. The times that moved for it stay, and never move twice for it.
export const forgotten = (times, id) => { if (!times?.began || !(id in times.began)) return times; const { [id]: _, ...began } = times.began; return { ...times, began, ...(times.last === id ? { last: times.was ?? null, was: null } : {}), ask: times.ask?.id === id ? null : times.ask }; };
export const original = (times, now = new Date()) => ({ ...timesOf(times, now), moves: {}, gave: {}, kept: 0, ask: null });

// Where the times stood when the projector was open last: here, or on the laptop that this one followed after that.
export function timesThen(show, own) { let heard = null; try { heard = JSON.parse(localStorage.getItem('followed'))?.last; } catch { /* it never followed one */ } return heard?.show === show && heard.when > (own?.when || 0) ? heard.times ?? null : own?.times ?? null; }

// ---- what the screens show ----
const long = n => { const h = Math.floor(n / 60), m = n % 60; return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' '); };
export const lateWords = by => `${long(Math.abs(by))} ${by < 0 ? 'early' : 'late'}`;
export const asks = (parts, times) => { const { ask } = times || {}; return ask && parts.some(p => p.id === ask.id && p.time === ask.from) ? ask : null; };
// How far the times have moved: as far as those of the last items, which moved each time. Late and then early by the same is no move.
export const moved = (parts, times) => { const by = moveOf(parts.findLast(p => p.time && times?.moves?.[p.id]?.from === p.time), times); return by ? `${long(Math.abs(by))} ${by < 0 ? 'earlier' : 'later'}` : ''; };

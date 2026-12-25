// Pure rules for the show. No browser calls here, so every rule can be tested.

export const KINDS = { video: 'Video', music: 'Music only', photos: 'Photos with music' };
export const AT_END = { stop: 'Stop and wait', next: 'Play the next one', repeat: 'Repeat', endless: 'Endless' };

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function newPart(kind, name) {
  return {
    id: newId(), kind, name, note: '',
    video: null, songs: [], photos: [], picture: null,
    start: 0, end: null, volume: 1,
    fadeIn: kind === 'music' ? 1 : 0, fadeOut: kind === 'video' ? 1 : 3,
    atEnd: 'stop', photoSeconds: null, time: null,
  };
}

// Soft music for any gap: a late guest of honour, a file that fails, a long wait. It is not part of the running order.
export const BACKUP = 'backupmusic';
export const newBackup = () => ({ ...newPart('music', 'Backup music'), id: BACKUP, volume: 0.6, fadeIn: 1.5, atEnd: 'repeat' });

export function emptyShow() {
  return { format: 1, id: newId(), name: 'Wedding show', parts: [], backup: newBackup(), files: {}, auto: true, restPicture: null, changed: null };
}

const num = (v, min, max, fallback) => {
  const n = Number(v);
  return v === null || v === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
};

// Where a song can jump back without a gap: [from, to, fade, how alike]. null means nobody looked yet.
const cleanLoop = list => Array.isArray(list) ? list.filter(j => Array.isArray(j) && j.length === 4 && j.every(n => Number.isFinite(n) && n >= 0 && n < 1e6) && j[0] > j[1] && j[2] > 0 && j[2] <= 10).slice(0, 12).map(j => j.map(Number)) : null;

// Makes any saved or copied show safe to use. Unknown or broken values fall back instead of stopping the show.
export function cleanShow(raw) {
  const show = emptyShow();
  if (!raw || typeof raw !== 'object') return show;
  if (typeof raw.id === 'string' && /^[a-z0-9]{6,40}$/.test(raw.id)) show.id = raw.id;
  if (typeof raw.name === 'string') show.name = raw.name.slice(0, 80);
  show.auto = raw.auto !== false;
  show.unsent = raw.unsent === true;
  show.changed = typeof raw.changed === 'string' ? raw.changed : null;
  for (const [id, f] of Object.entries(raw.files && typeof raw.files === 'object' ? raw.files : {})) {
    if (!/^[a-z0-9]{6,40}$/.test(id) || !f || !['video', 'song', 'photo'].includes(f.type)) continue;
    show.files[id] = {
      id, type: f.type, name: String(f.name || 'File').slice(0, 200), ext: /^[a-z0-9]{1,5}$/.test(f.ext) ? f.ext : 'bin',
      mime: /^(video|audio|image)\/[\w.+-]+$/.test(f.mime) ? f.mime : '',
      path: typeof f.path === 'string' ? f.path.slice(0, 500) : null, resized: f.resized === true, online: f.online === true, small: num(f.small, 0, 1e12, 0),
      size: num(f.size, 0, 1e13, 0), duration: num(f.duration, 0, 1e6, 0),
      loop: cleanLoop(f.loop), width: num(f.width, 0, 1e5, 0), height: num(f.height, 0, 1e5, 0),
      thumb: typeof f.thumb === 'string' && f.thumb.startsWith('data:image/jpeg;base64,') ? f.thumb : null,
    };
  }
  const has = (id, type) => typeof id === 'string' && show.files[id]?.type === type;
  const back = raw.backup && typeof raw.backup === 'object' ? raw.backup : {};
  show.backup.songs = (Array.isArray(back.songs) ? back.songs : []).filter(id => has(id, 'song'));
  show.backup.volume = num(back.volume, 0, 1, 0.6);
  const seen = new Set([BACKUP]);
  for (const p of Array.isArray(raw.parts) ? raw.parts : []) {
    if (!p || !KINDS[p.kind]) continue;
    const base = newPart(p.kind, String(p.name || KINDS[p.kind]).slice(0, 80));
    if (typeof p.id === 'string' && /^[a-z0-9]{6,40}$/.test(p.id) && !seen.has(p.id)) base.id = p.id;
    seen.add(base.id);
    base.note = String(p.note || '').slice(0, 200);
    base.video = has(p.video, 'video') ? p.video : null;
    base.songs = (Array.isArray(p.songs) ? p.songs : []).filter(id => has(id, 'song'));
    base.photos = (Array.isArray(p.photos) ? p.photos : []).filter(id => has(id, 'photo'));
    base.picture = has(p.picture, 'photo') ? p.picture : null;
    base.start = num(p.start, 0, 1e6, 0);
    base.end = num(p.end, 0, 1e6, null);
    if (base.end !== null && base.end <= base.start) base.end = null;
    base.volume = num(p.volume, 0, 1, 1);
    base.fadeIn = num(p.fadeIn, 0, 30, base.fadeIn);
    base.fadeOut = num(p.fadeOut, 0, 30, base.fadeOut);
    base.atEnd = AT_END[p.atEnd] ? p.atEnd : 'stop';
    base.photoSeconds = num(p.photoSeconds, 2, 120, null);
    base.time = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : null;
    show.parts.push(base);
  }
  if (has(raw.restPicture, 'photo')) show.restPicture = raw.restPicture;
  return show;
}

export const tracksOf = part => part.kind === 'video' ? (part.video ? [part.video] : []) : part.songs;

// The start and end of each track that will really play. "Start" applies to the first track and "end" to the last one.
export function tracksToPlay(part, files) {
  const ids = tracksOf(part).filter(id => files[id]);
  return ids.map((id, i) => {
    const full = files[id].duration || 0;
    const from = i === 0 ? Math.min(part.start, Math.max(0, full - 0.5)) : 0;
    const to = i === ids.length - 1 && part.end !== null && part.end > from ? (full ? Math.min(part.end, full) : part.end) : full;
    return { id, from, to };
  });
}

export function partLength(part, files) {
  const tracks = tracksToPlay(part, files);
  if (tracks.length) return tracks.reduce((sum, t) => sum + Math.max(0, t.to - t.from), 0);
  if (part.kind === 'photos') return part.photos.length * (part.photoSeconds || 5);
  return 0;
}

// Seconds each photo stays. Without a chosen time, the photos are spread over the music.
export function photoTime(part, files) {
  if (!part.photos.length) return 0;
  if (part.photoSeconds) return part.photoSeconds;
  const length = partLength(part, files);
  return tracksOf(part).length && length ? Math.max(2, length / part.photos.length) : 5;
}

export function photoAt(part, files, seconds) {
  const each = photoTime(part, files);
  return each ? Math.floor(Math.max(0, seconds) / each) % part.photos.length : -1;
}

// Why a part can't play, in words for the operator. null means it is ready.
export function partProblem(part, files, missing = new Set()) {
  const gone = id => !files[id] || missing.has(id);
  if (part.kind === 'video') {
    if (!part.video) return 'No video added';
    if (gone(part.video)) return 'The video file is missing';
  } else {
    if (part.kind === 'music' && !part.songs.length) return 'No song added';
    if (part.kind === 'photos' && !part.photos.length) return 'No photos added';
    const lost = part.songs.filter(gone).length;
    if (lost) return lost === 1 ? 'A song file is missing' : `${lost} song files are missing`;
    const lostPhotos = part.photos.filter(gone).length;
    if (lostPhotos) return lostPhotos === 1 ? 'A photo is missing' : `${lostPhotos} photos are missing`;
  }
  return null;
}

// Found by opening each file once on the laptop that will play it.
export const cantPlay = (part, cant) => tracksOf(part).some(id => cant.has(id)) ? `The laptop can’t play it. Replace it with ${part.kind === 'video' ? 'an MP4 (H.264)' : 'an MP3'}` : null;

export function after(parts, id) {
  const i = parts.findIndex(p => p.id === id);
  return i < 0 ? parts[0] || null : parts[i + 1] || null;
}

// Endless needs exactly one song. Anything else with that choice repeats from the start.
export const canLoop = part => part.kind === 'music' && part.songs.length === 1;
export const endless = part => part.atEnd === 'endless' && canLoop(part);
export const repeats = part => part.atEnd === 'repeat' || part.atEnd === 'endless';
// An endless song is kept in memory in full. A longer one would take gigabytes, so it starts again at its end instead.
export const LONG_SONG = 900;
// Songs that should play without an end, and nobody looked for their loops yet.
export const toLoop = show => [...new Set(show.parts.filter(endless).map(p => p.songs[0]))].filter(id => show.files[id] && !show.files[id].loop && show.files[id].duration <= LONG_SONG);

// What happens when a part reaches its end. With automatic off, nothing new starts by itself.
export function endAction(part, { auto, keepRepeating }) {
  if (keepRepeating || repeats(part)) return 'repeat';
  return part.atEnd === 'next' && auto ? 'next' : 'stop';
}

export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

// The planned time is only a guide. Nothing starts because of it.
export function dayTime(t) { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
export function planned(part, now = new Date()) {
  if (!part?.time) return ''; const [h, m] = part.time.split(':').map(Number), late = now.getHours() * 60 + now.getMinutes() - h * 60 - m, says = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
  return `Planned ${dayTime(part.time)}${Math.abs(late) > 240 ? '' : !late ? ', now' : late > 0 ? `, ${says(late)} late` : `, in ${says(-late)}`}`;
}

// Accepts 75, 1:15 and 1:02:03. Returns null when it isn't a time.
export function readClock(text) {
  const t = String(text ?? '').trim();
  if (!/^\d+(:[0-5]?\d){0,2}(\.\d+)?$/.test(t)) return null;
  return t.split(':').reduce((sum, x) => sum * 60 + Number(x), 0);
}

export function fileSize(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
  return bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

// Windows refuses some signs in the name of a file.
const safe = s => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim() || 'Part';
// The name a file gets in a folder: "Where are you?.mp3" becomes "Where are you.mp3", and a second "IMG_1.jpg" becomes "IMG_1 (2).jpg".
export function folderName(file, n = 1) {
  const cut = file.name.lastIndexOf('.'), name = cut > 0 ? file.name.slice(0, cut) : file.name, end = file.resized || cut <= 0 ? file.ext : file.name.slice(cut + 1);
  return `${safe(name).slice(0, 120)}${n > 1 ? ` (${n})` : ''}.${safe(end)}`;
}
// A name any other player can show in the right order, such as "03 Our story.mp4".
export function copyName(position, part, file, index, count) {
  return `${String(position).padStart(2, '0')} ${safe(part.name).slice(0, 60)}${count > 1 ? ` ${String(index + 1).padStart(2, '0')}` : ''}.${file.ext}`;
}

// ---- changes made on two devices at the same time ----
const text = JSON.stringify;
const TOP = ['name', 'auto', 'restPicture', 'backup'], WHAT = ['kind', 'video', 'songs', 'photos', 'picture'], CUT = ['start', 'end'];
// Only what is different, so a new note on one device never undoes a new video from another. A new part is sent whole.
function changedIn(was, p) {
  if (!was) return p; const d = {};
  for (const keys of [WHAT, CUT, ...Object.keys(p).filter(k => ![...WHAT, ...CUT].includes(k)).map(k => [k])]) if (keys.some(k => text(was[k]) !== text(p[k]))) for (const k of keys) d[k] = p[k];
  if (!Object.keys(d).length) return null;
  if ('kind' in d && text(tracksOf(was)) !== text(tracksOf(p))) for (const k of CUT) d[k] = p[k]; // another file starts with its own cut
  if ('start' in d) d.of = tracksOf(p); // the cut belongs to this song or video
  return { ...d, id: p.id };
}
// What changed between two versions of the show, part by part, so a phone and the laptop never overwrite each other's work.
export function diffShow(before, now) {
  const was = new Map(before.parts.map(p => [p.id, p])), is = new Map(now.parts.map(p => [p.id, p])), d = { top: {}, parts: {}, gone: [], files: {}, noFiles: [] };
  for (const k of TOP) if (text(before[k]) !== text(now[k])) d.top[k] = now[k];
  for (const [id, p] of is) { const c = changedIn(was.get(id), p); if (c) d.parts[id] = c; }
  for (const id of was.keys()) if (!is.has(id)) d.gone.push(id);
  if (text([...was.keys()]) !== text([...is.keys()])) d.order = [...is.keys()];
  for (const [id, f] of Object.entries(now.files)) if (!before.files[id] || before.files[id].path !== f.path || f.online && !before.files[id].online || f.small && !before.files[id].small || f.loop && !before.files[id].loop) d.files[id] = f;
  for (const id of Object.keys(before.files)) if (!now.files[id]) d.noFiles.push(id);
  return d;
}
export const noChange = d => !Object.keys(d.top).length && !Object.keys(d.parts).length && !d.gone.length && !d.order && !Object.keys(d.files).length && !d.noFiles.length;
// One changed part on top of the same part here.
function blend(old, { of, ...p }, files) {
  if (!old) return p.kind ? p : null; // it was removed here, and the other side only changed something in it
  const out = { ...old, ...p }, gone = id => id && !files[id], lost = list => list?.length && list.every(gone);
  if ('kind' in p && (gone(p.video) || lost(p.songs) || lost(p.photos))) for (const k of [...WHAT, ...CUT]) out[k] = old[k]; // its file was replaced here: keep the new one
  else if (of && text(of) !== text(tracksOf(out))) for (const k of CUT) out[k] = old[k];
  return out;
}
export function applyDiff(show, d) {
  const out = structuredClone(show);
  for (const k of TOP) if (d?.top && Object.hasOwn(d.top, k)) out[k] = d.top[k];
  for (const [id, f] of Object.entries(d?.files || {})) out.files[id] = { ...f, online: f?.online === true || out.files[id]?.online === true, small: f?.small || out.files[id]?.small || 0, loop: f?.loop || out.files[id]?.loop || null, thumb: f?.thumb || out.files[id]?.thumb || null };
  for (const id of d?.noFiles || []) delete out.files[id];
  const parts = new Map(out.parts.map(p => [p.id, p])), gone = new Set(d?.gone || []), fresh = [];
  for (const p of Object.values(d?.parts || {})) { const now = p && blend(parts.get(p.id), p, out.files); if (!now) continue; if (!parts.has(p.id)) fresh.push(p); parts.set(p.id, now); }
  let ids = d?.order ? [...d.order.filter(id => parts.has(id)), ...out.parts.map(p => p.id).filter(id => !d.order.includes(id))] : [...out.parts.map(p => p.id), ...fresh.map(p => p.id)];
  out.parts = [...new Set(ids)].filter(id => !gone.has(id)).map(id => parts.get(id));
  return cleanShow({ ...out, unsent: true });
}

// Files that only hold a place until the real ones arrive. Their names say so.
export const isPlaceholder = f => /^placeholder\b/i.test(f?.name || '');

const wordsOf = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || [], COMMON = new Set(['video', 'lagu', 'song', 'music', 'instrumental', 'piano']);
// "Turning Page - Sleeping At Last.mp3" belongs where "Placeholder Turning Page.mp3" is. Only a clear match counts.
export function placeholderFor(file, files) {
  const have = wordsOf(niceName(file.name)), run = have.join(''); let best = null, most = 0;
  for (const f of Object.values(files)) {
    if (!isPlaceholder(f) || f.type !== file.type) continue;
    const need = wordsOf(niceName(f.name).replace(/\(.*?\)/g, ' ')).slice(1).filter(w => !COMMON.has(w)), all = need.join('');
    if (need.length && (need.every(w => have.includes(w)) || all.length > 4 && run.includes(all)) && all.length > most) { best = f.id; most = all.length; }
  }
  return best;
}
// Puts one file everywhere another one was used.
export function swapFile(show, from, to) {
  const names = [], sw = id => id === from ? to : id;
  for (const p of [...show.parts, show.backup]) {
    if (![p.video, p.picture, ...p.songs, ...p.photos].includes(from)) continue; names.push(p.name);
    if (p.video === from || p.songs.includes(from)) { p.start = 0; p.end = null; }
    p.video = sw(p.video); p.picture = sw(p.picture); p.songs = [...new Set(p.songs.map(sw))]; p.photos = [...new Set(p.photos.map(sw))];
  }
  show.restPicture = sw(show.restPicture); return names;
}
// Puts other files in a part. The part keeps its name, note and place, and becomes a video, a song or a slideshow, as the files need.
// Returns the files that didn't fit in it.
export function replaceIn(part, files, ids) {
  const of = type => ids.filter(id => files[id]?.type === type), [video, ...videos] = of('video'), songs = of('song'), photos = of('photo'), backup = part.id === BACKUP;
  if (video && !backup) { Object.assign(part, { kind: 'video', video, songs: [], photos: [], picture: null, start: 0, end: null, fadeIn: 0 }); return [...videos, ...songs, ...photos]; }
  if (songs.length) Object.assign(part, { songs, start: 0, end: null }, part.kind === 'video' ? { kind: 'music', video: null, fadeIn: 1, fadeOut: 3 } : {});
  if (photos.length && !backup) { if (songs.length || part.kind === 'photos' || part.kind === 'video') Object.assign(part, { kind: 'photos', photos, picture: null, photoSeconds: null }, part.kind === 'video' ? { video: null, start: 0, end: null } : {}); else part.picture = photos[0]; }
  return backup ? [...of('video'), ...photos] : [];
}

// ---- turning files into parts ----
export const niceName = name => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/^\s*\d{1,3}\s*[-. ]+\s*(?=\S)/, '').trim().slice(0, 80) || 'New part';
// One part for each video and each song. All photos added together make one slideshow.
export function partsFrom(files, ids) {
  const made = [];
  for (const id of ids) {
    if (files[id]?.type === 'video') made.push(Object.assign(newPart('video', niceName(files[id].name)), { video: id }));
    if (files[id]?.type === 'song') made.push(Object.assign(newPart('music', niceName(files[id].name)), { songs: [id] }));
  }
  const photos = ids.filter(id => files[id]?.type === 'photo');
  if (photos.length) made.push(Object.assign(newPart('photos', 'Photo slideshow'), { photos }));
  return made;
}

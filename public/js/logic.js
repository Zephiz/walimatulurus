// Pure rules for the show. No browser calls here, so every rule can be tested.

export const KINDS = { video: 'Video', music: 'Music only', photos: 'Photos with music' };
export const AT_END = { stop: 'Stop and wait', next: 'Play the next one', repeat: 'Repeat' };

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function newPart(kind, name) {
  return {
    id: newId(), kind, name, note: '',
    video: null, songs: [], photos: [], picture: null,
    start: 0, end: null, volume: 1,
    fadeIn: kind === 'music' ? 1 : 0, fadeOut: kind === 'video' ? 1 : 3,
    atEnd: 'stop', photoSeconds: null,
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
      path: typeof f.path === 'string' ? f.path.slice(0, 500) : null, resized: f.resized === true,
      size: num(f.size, 0, 1e13, 0), duration: num(f.duration, 0, 1e6, 0),
      width: num(f.width, 0, 1e5, 0), height: num(f.height, 0, 1e5, 0),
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

export function after(parts, id) {
  const i = parts.findIndex(p => p.id === id);
  return i < 0 ? parts[0] || null : parts[i + 1] || null;
}

// What happens when a part reaches its end. With automatic off, nothing new starts by itself.
export function endAction(part, { auto, keepRepeating }) {
  if (keepRepeating || part.atEnd === 'repeat') return 'repeat';
  return part.atEnd === 'next' && auto ? 'next' : 'stop';
}

export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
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

// A name any other player can show in the right order, such as "03 Our story.mp4".
export function copyName(position, part, file, index, count) {
  const safe = s => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim() || 'Part';
  return `${String(position).padStart(2, '0')} ${safe(part.name).slice(0, 60)}${count > 1 ? ` ${String(index + 1).padStart(2, '0')}` : ''}.${file.ext}`;
}

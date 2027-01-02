// Keeps the show and its files on this laptop, in the browser's own storage, so the show runs without internet.
import { NAME, RUNS, allParts, applyDiff, bedName, categoryNamed, cleanShow, copyName, diffShow, emptyShow, filesOfBed, folderCategory, folderName, isTube, keepFades, keepUnseen, needs, partsOf, runOf, soundsOf, tracksOf, tubeOf } from './logic.js';
import { tubeUrl } from './tube.js';

const FOLDER = 'show';
const MAX_PHOTO = 2560;

const has = (dir, name) => dir.getFileHandle(name).then(() => true, () => false), holds = (dir, name) => dir.getDirectoryHandle(name).then(() => true, () => false);
const own = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
// Under an earlier name of this app, its folder had another name too. Everything in it comes over, so nothing has to be downloaded again. The files only change their place, which takes a moment.
let over = null; const root = async () => { await (over ||= takeOver().catch(error => console.warn(error))); return own(); };
async function takeOver() {
  const top = await navigator.storage.getDirectory(), before = async () => { const list = []; for (const x of await Array.fromAsync(top.values())) if (x.kind === 'directory' && x.name !== FOLDER && (await holds(x, 'files') || await has(x, 'show.json'))) list.push(x); return list; };
  if ((await before()).length) await navigator.locks.request('take-over', async () => { for (const x of await before()) if (await carry(x, await own())) await top.removeEntry(x.name, { recursive: true }); });
}
// True when nothing had to stay. What is here already is newer, and counts.
async function carry(from, to) { let all = true; for (const x of await Array.fromAsync(from.values())) { if (x.kind === 'directory') all = await carry(x, await to.getDirectoryHandle(x.name, { create: true })) && all; else if (!await has(to, x.name)) await x.move(to, x.name).catch(() => { all = false; }); } return all; }
const mediaDir = async () => (await root()).getDirectoryHandle('files', { create: true });
const diskName = f => `${f.id}.${f.ext}`;

async function writeTo(dir, name, data, onBytes, signal) {
  const before = await dir.getFileHandle(name).then(() => true, () => false); // a full disk must not cost the copy that was there
  const handle = await dir.getFileHandle(name, { create: true });
  const out = await handle.createWritable();
  try {
    if (data instanceof Blob && onBytes) {
      let done = 0;
      const count = new TransformStream({ transform(chunk, c) { done += chunk.byteLength; onBytes(done); c.enqueue(chunk); } });
      await data.stream().pipeThrough(count).pipeTo(out, { signal });
    } else { await out.write(data); await out.close(); }
  } catch (error) {
    await out.abort().catch(() => {});
    if (!before) await dir.removeEntry(name).catch(() => {});
    throw error;
  }
}

async function readJson(dir, name) {
  try { return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()); } catch { return null; }
}

// Two copies are kept, so a power cut in the middle of saving can't lose the show.
export async function loadShow() {
  const dir = await root();
  const [a, b] = [await readJson(dir, 'show.json'), await readJson(dir, 'show-before.json')];
  const kept = a?.parts ? a : b?.parts ? b : null, show = cleanShow(kept || emptyShow()); if (!kept || kept.knows >= 7) return show;
  const seen = await loadOnline(); if (seen?.id !== show.id) return show; const five = kept.knows >= 4, six = kept.knows >= 5, seven = kept.knows >= 6; keepFades(show, seen, five, six, seven); if (show.def && seen.def) keepFades(show.def, seen.def, five, six, seven); return kept.knows >= 3 ? show : keepUnseen(show, seen, kept.knows !== 2); // another tab that is still open here has the version before, and saved it
}

let saving = Promise.resolve();
export function saveShow(show) {
  show.changed = new Date().toISOString();
  const text = JSON.stringify({ ...show, knows: 7 }, null, 1); // knows: an older version leaves this out, or writes a lower number
  saving = saving.catch(() => {}).then(async () => {
    const dir = await root();
    const last = await readJson(dir, 'show.json');
    if (last?.parts) await writeTo(dir, 'show-before.json', JSON.stringify(last, null, 1));
    await writeTo(dir, 'show.json', text);
  });
  return saving;
}

// Saves on top of what another window or a phone saved in the meantime.
export const saveMerged = (base, show) => navigator.locks.request('save', async () => {
  const kept = await loadShow();
  const now = base && kept.changed !== base.changed ? applyDiff(kept, diffShow(base, show)) : show;
  await saveShow(now); return now;
});
// A change that arrives from a phone.
export const saveDiff = diff => navigator.locks.request('save', async () => {
  const now = applyDiff(await loadShow(), diff); await saveShow(now); return now;
});

// Changes only what is new about one file, for example that it is online now. A file that was removed meanwhile stays removed.
export const saveFile = (id, news) => navigator.locks.request('save', async () => {
  const show = await loadShow(); if (!show.files[id]) return null; Object.assign(show.files[id], news); await saveShow(show); return show;
});

// What the online copy looked like the last time this laptop saw it. Changes made without internet are the difference.
export const loadOnline = async () => { const raw = await readJson(await root(), 'show-online.json'); return raw?.parts ? cleanShow(raw) : null; };
export const saveOnline = async show => writeTo(await root(), 'show-online.json', JSON.stringify(show));

// The localhost version has no internet part.
export const onlinePart = location.port !== '8722';
export const mediaUrl = f => `/media/${f.id}.${f.ext}`;
export const tubeThumb = (f, big = false) => `/tube/${tubeOf(f.id)}.jpg${big ? '?big' : ''}`; // the picture of a video on YouTube
export const smallUrl = f => `/small/${f.id}.mp4`; // the smaller copy of a video, for slow internet
export const heavy = f => f?.type === 'video' && f.duration > 0 && f.size * 8 / f.duration > 6e6; // more than many devices can stream without stopping. The smaller copy plays then, also on the projector, as long as the file isn't on the device itself
export const streamUrl = (f, low) => low && f.small ? smallUrl(f) : mediaUrl(f);
export const HERE = location.pathname === '/phone.html' || globalThis.document?.body?.classList.contains('phone') ? 'phone' : 'laptop';
export const thumbOf = f => isTube(f) ? onlinePart ? tubeThumb(f) : '' : f?.thumb || (f?.online && f.type !== 'song' ? `/thumb/${f.id}${f.thumbAt ? `?at=${f.thumbAt}` : ''}` : ''); // at: browsers keep a thumbnail for a month, so another one needs another address
// Files that can't play now: not on this laptop, and not online either.
// A video of YouTube is never on a device, so it needs the internet every time.
export const lacking = (show, away) => new Set([...[...away].filter(id => !(show.files[id]?.online && onlinePart && navigator.onLine)), ...(navigator.onLine ? [] : Object.keys(show.files).filter(isTube))]);

// Null also when it is only half here, so that the big screen streams it instead.
const whole = (f, real) => real.size > 0 && (!f.size || f.resized || real.size === f.size);
export async function getFile(file) {
  try { const real = await (await (await mediaDir()).getFileHandle(diskName(file))).getFile(); return whole(file, real) ? real : null; } catch { return null; }
}

// Where a file plays from: the copy on this device first. Only a file that isn't here is streamed.
export async function addressOf(f, low = false) { if (isTube(f)) return tubeUrl(f.id); const blob = await getFile(f); return blob ? URL.createObjectURL(blob) : f.online && onlinePart ? streamUrl(f, low) : null; }
export async function contentOf(f) { const blob = await getFile(f); if (blob) return blob.arrayBuffer(); const r = await fetch(mediaUrl(f)).catch(() => null); if (!r?.ok) throw new Error('away'); return r.arrayBuffer(); }

// The order as a phone saw it last, so that it can also be opened without internet.
export const loadCopy = async () => { const raw = await readJson(await root(), 'phone-show.json'); const show = raw?.parts ? cleanShow(raw) : null; return show && allParts(show).length ? show : null; };
export const saveCopy = async show => writeTo(await root(), 'phone-show.json', JSON.stringify(show));

// Files that were deleted on another device while this one has them. They stay here until somebody says what to do with them.
export const loadTaken = async () => { const list = await readJson(await root(), 'taken.json'); return Array.isArray(list) ? list.filter(x => x?.f?.id && x.uses) : []; };
export const saveTaken = change => navigator.locks.request('taken', async () => { const list = change(await loadTaken()); await writeTo(await root(), 'taken.json', JSON.stringify(list)); return list; });

// Files the show needs that aren't on this device, or are cut short.
export async function missingFiles(show) {
  const missing = new Set();
  const dir = await mediaDir();
  await Promise.all(Object.values(show.files).filter(f => !isTube(f)).map(async f => {
    try {
      const real = await (await dir.getFileHandle(diskName(f))).getFile();
      if (!whole(f, real)) missing.add(f.id);
    } catch { missing.add(f.id); }
  }));
  return missing;
}

export const usedFiles = show => new Set([...show.displays, ...show.backgrounds.flatMap(filesOfBed), ...allParts(show).flatMap(p => [p.video, p.picture, p.face, ...p.songs, ...p.photos])].filter(Boolean));

export const dropFile = async f => { const dir = await mediaDir(); for (const name of [diskName(f), partName(f)]) await dir.removeEntry(name).catch(() => {}); };
// Removes files that the show doesn't know any more. Never one that is needed or on now. True when there was one.
async function clean(using, known) {
  const show = known || await loadShow(), dir = await mediaDir(); let any = false; if (!allParts(show).length) return any;
  for (const name of await Array.fromAsync(dir.keys())) { const id = name.split('.')[0]; if (!needs(show, id) && !busyIds.has(id) && !using.includes(id)) await dir.removeEntry(name).then(() => { any = true; }, () => {}); } return any;
}
// After a reset. False while a file that was deleted is still on for the guests: then it goes later.
// asked: files that wait for an answer.
export async function sweep(show, using, asked = []) { await clean(using, show); const dir = await mediaDir(); for (const name of await Array.fromAsync(dir.keys())) { const id = name.split('.')[0]; if (!needs(show, id) && !asked.includes(id)) return false; } return true; }
const noRoom = () => Object.assign(new Error(`There isn’t enough free space on this ${HERE} for this file.`), { full: true }), isFull = e => e.full || e.name === 'QuotaExceededError';
// Chrome doesn't tell how much room there really is. So when a write fails because the device is full, old files go and it is tried once more.
async function withRoom(work, using, known = null) {
  try { return await work(); } catch (error) { if (!isFull(error)) throw error; if (!await clean(using, known)) throw error.full ? error : noRoom(); }
  try { return await work(); } catch (error) { throw !error.full && isFull(error) ? noRoom() : error; }
}
async function makeRoom(need, using = [], known = null) {
  const free = async () => { const { quota = Infinity, usage = 0 } = await navigator.storage.estimate(); return quota - usage; };
  if (await free() > need) return; await clean(using, known); if (await free() < need) throw noRoom();
}
const busyIds = new Set(); // being copied now

const NOT_READ = 'It can’t be read now. If it is in Google Drive, check the internet and try again.';
const limit = (work, ms, why) => { let t; return Promise.race([work, new Promise((_, no) => { t = setTimeout(() => no(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };
// 16 small samples of what is in the file. Two versions with the same name and size are still two files.
async function samples(blob) {
  const PIECE = 8192, at = blob.size <= PIECE * 16 ? [[0, blob.size]] : Array.from({ length: 16 }, (_, i) => { const from = Math.floor((blob.size - PIECE) * i / 15); return [from, from + PIECE]; });
  try { return await limit(new Blob(await Promise.all(at.map(([a, b]) => blob.slice(a, b).arrayBuffer()))).arrayBuffer(), 60000, NOT_READ); } catch { throw new Error(NOT_READ); }
}
const hex = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
// The same file gets the same id on every device, so an order made on one laptop fits the files on another.
const idFor = async (name, size, some) => hex(await new Blob([`${name.toLowerCase()}|${size}|`, some]).arrayBuffer());
export const idOf = async file => idFor(file.name, file.size, await samples(file));
const alike = async (a, b) => a.size === b.size && await hex(await samples(a)) === await hex(await samples(b));

export function kindOf(file) {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv|mpe?g|3gp)$/.test(name)) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac|opus|mpga|m4b)$/.test(name)) return 'song';
  if (file.type.startsWith('image/') || /\.(jpe?g|jfif|jpe|png|webp|gif|avif|heic|heif)$/.test(name)) return 'photo';
  throw new Error('This isn’t a video, song or photo.');
}
// Endings that every place knows. WhatsApp and Windows also use others for the same files.
const ENDS = { video: ['mp4', 'm4v', 'mov', 'webm', 'mkv'], song: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac'], photo: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }, SAME = { mp4: 'm4a', m4b: 'm4a', '3gp': 'm4a', webm: 'ogg' };
const endOf = (name, type) => { const e = name.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1]; return ENDS[type].includes(e) ? e : type === 'song' && SAME[e] || ENDS[type][0]; };

const wait = (target, good, ms) => new Promise((ok, fail) => {
  const timer = setTimeout(() => done(fail, new Error('time')), ms);
  const yes = () => done(ok), no = () => done(fail, target.error || new Error('media'));
  function done(f, v) { clearTimeout(timer); target.removeEventListener(good, yes); target.removeEventListener('error', no); f(v); }
  target.addEventListener(good, yes); target.addEventListener('error', no);
});

export async function smallPicture(source, width, height) {
  const scale = Math.min(1, 320 / width);
  const c = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  return new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
}

// Opens a video or song the same way the big screen will, so a file that can't play is found today and not at the wedding.
export async function inspectMedia(blob, type, strict = true, thumbAt = 0) {
  const url = typeof blob === 'string' ? blob : URL.createObjectURL(blob);
  const el = document.createElement(type === 'video' ? 'video' : 'audio');
  el.muted = true; el.playsInline = true; el.preload = 'auto';
  try {
    const ready = wait(el, strict ? 'loadeddata' : 'loadedmetadata', 20000); // a phone may wait with the picture until someone presses play
    el.src = url; el.load();
    await ready;
    if (!Number.isFinite(el.duration)) { // some downloads have no length written in them
      const moved = wait(el, 'durationchange', 8000);
      el.currentTime = 1e7;
      await moved.catch(() => {});
    }
    const info = { duration: Number.isFinite(el.duration) ? el.duration : 0, width: el.videoWidth || 0, height: el.videoHeight || 0, thumb: null };
    const real = typeof blob === 'string' ? null : await counted(blob); if (real && !real.written) info.duration = real.length;
    if (!info.duration) throw new Error('length');
    if (real?.written && real.length < info.duration - Math.max(1.5, info.duration * 0.02)) throw new Error('short'); // it opens well, and stops in the middle
    if (type === 'video') {
      if (!info.width) throw new Error('picture');
      const at = thumbAt && thumbAt < info.duration ? thumbAt : Math.min(info.duration * 0.2, 20);
      try { const seeked = wait(el, 'seeked', 10000); el.currentTime = at; await seeked; info.thumb = await smallPicture(el, info.width, info.height); } catch (error) { if (strict) throw error; }
    }
    if (strict && info.duration > 2 && real?.written !== false) {
      const last = wait(el, 'seeked', 10000); el.currentTime = info.duration - 0.5;
      await last.catch(error => { if (error.message !== 'time') throw new Error('short'); });
    }
    return info;
  } catch (error) {
    const sure = { short: 'This file is cut short: its end is missing. Copy or download it again.', time: 'It took too long to open. Try again. If it is in Google Drive, check the internet.' }[error.message];
    if (sure) throw Object.assign(new Error(sure), { sure: true, late: error.message === 'time' });
    throw new Error(type === 'video'
      ? 'This video can’t play here. Download it again as MP4 (H.264).'
      : 'This song can’t play here. Download it again as MP3.');
  } finally { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); }
}

async function inspectPhoto(blob, heic, keep = false) {
  let picture;
  try { picture = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch { throw new Error(heic ? 'This is an iPhone HEIC photo, which can’t be opened here. Add it from the iPhone, or save it as JPG first.' : 'This photo can’t be opened. Save it as JPG and add it again.'); }
  const { width, height } = picture;
  const thumb = await smallPicture(picture, width, height);
  let data = blob;
  const scale = Math.min(1, MAX_PHOTO / Math.max(width, height));
  if (!keep && (scale < 1 || heic)) { // Windows can't show HEIC, and very large phone photos can make a slideshow stutter
    const c = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    data = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }
  picture.close();
  return { data, resized: scale < 1 || heic, info: { duration: 0, width: Math.round(width * scale), height: Math.round(height * scale), thumb } };
}

async function lookIn(file, work, otherwise) {
  try { const M = await import('./lib/mediabunny.js'), input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS }); try { return await limit(work(input), 30000, 'time'); } finally { input.dispose?.(); } } catch { return otherwise; }
}
const hasPicture = file => lookIn(file, async input => !!await input.getPrimaryVideoTrack(), true);
// Counts how long the sound and picture in a file really are. written: the file says itself how long it should be.
// Some MP3 files don't, and then the browser guesses, sometimes by half.
const counted = file => lookIn(file, async input => {
  const length = await input.computeDuration(), written = !/^(mp3|adts)/i.test((await input.getFormat()).name) || /Xing|Info|VBRI/.test(new TextDecoder('latin1').decode(await file.slice(0, 2e6).arrayBuffer()));
  return length > 0.2 && Number.isFinite(length) ? { length, written } : null;
}, null);
// Checks one file and describes it before a local save or upload.
// as: what another laptop already wrote down about this file. Then it is only checked, and never made smaller a second time.
export async function inspect(file, { path = null, strict = true, as = null, id = null, thumbAt = 0 } = {}) {
  id ||= as?.id || await idOf(file); // reads a little of it first, so a file that can't be read isn't called broken
  let type = as?.type || kindOf(file), data = file, info, resized = false;
  if (type === 'photo') { ({ data, info, resized } = await inspectPhoto(file, /\.(heic|heif)$/i.test(file.name) || /hei[cf]/.test(file.type), !!as)); if (as) return { data: file, record: { ...as, path, thumb: info.thumb } }; }
  else try { info = await inspectMedia(file, type, strict, thumbAt); } catch (error) { // WhatsApp calls some songs .mpeg or .mp4
    if (as || type === 'song' || error.sure || await hasPicture(file)) throw error;
    type = 'song'; info = await inspectMedia(new Blob([file]), type, strict);
  }
  if (as) return { data, record: { ...as, path, thumb: info.thumb } };
  const ext = resized ? 'jpg' : endOf(file.name, type);
  return { data, record: { id, type, name: file.name, path, ext, mime: resized ? 'image/jpeg' : file.type, size: data.size, resized, online: false, small: 0, loop: null, turns: null, jumps: null, loud: null, ...info } };
}
// What this device knew about a file stays: that it is online, its smaller copy, its loops. A photo made smaller by another device keeps the size of the online copy.
export const joined = (record, was) => was ? { ...record, name: was.name || record.name, path: record.path ?? was.path ?? null, online: !!was.online, small: was.small || 0, loop: was.loop || null, turns: was.turns || null, jumps: was.jumps || null, loud: was.loud ?? null, key: was.key || 0, category: was.category || record.category || '', thumbAt: was.thumbAt || 0, size: was.online && was.size ? was.size : record.size, ext: was.online ? was.ext : record.ext, resized: was.online ? was.resized || record.size !== was.size : record.resized } : record;
// Checks one file, then copies it into the app. Returns its record for show.files.
export async function addFile(file, { path = null, onProgress = () => {}, signal, as = null, id = null, using = [], was = null } = {}) {
  const { data, record: made } = await inspect(file, { path, as, id, thumbAt: (was || as)?.thumbAt }), record = joined(made, was);
  return saveLocal(record, data, { onProgress, signal, using });
}

// A phone can keep the same bytes it inspected for upload, without fetching them again.
export async function saveLocal(record, data, { onProgress = () => {}, signal, using = [], show = null } = {}) {
  busyIds.add(record.id);
  try {
    await makeRoom(data.size, using, show);
    const dir = await mediaDir(); await withRoom(() => writeTo(dir, diskName(record), data, bytes => onProgress(data.size ? bytes / data.size : 1), signal), using, show);
    if ((await (await dir.getFileHandle(diskName(record))).getFile()).size !== data.size) throw new Error('This file wasn’t saved completely. Add it again.');
  } finally { busyIds.delete(record.id); }
  if (record.type !== 'photo') played(record.id, true); return record;
}

// Which files this laptop can play. It is written down here, because another laptop or a phone can be different.
export const playsHere = () => { try { return JSON.parse(localStorage.getItem('plays')) || {}; } catch { return {}; } };
export const cantPlay = () => Object.entries(playsHere()).filter(([, ok]) => !ok).map(([id]) => id);
const played = (id, ok) => localStorage.setItem('plays', JSON.stringify({ ...playsHere(), [id]: ok ? 1 : 0 }));
// True, false, or null when it can't be said now. One that is only online gets a second try: when the internet fails for a moment, the browser says the same as about a file that it can't play.
export async function testFile(f) {
  const here = await getFile(f); if (!here && !(f.online && onlinePart && navigator.onLine)) return null;
  for (let again = !here; ; again = false) try { await inspectMedia(here || mediaUrl(f), f.type, !!here); played(f.id, true); return true; }
  catch (error) { if (error.late || !here && !(await fetch(mediaUrl(f), { method: 'HEAD', cache: 'no-store' }).catch(() => null))?.ok) return null; if (!again) { played(f.id, false); return false; } await pause(2000); }
}

const pause = ms => new Promise(ok => setTimeout(ok, ms));
// ---- downloads: a file that is online comes onto this device ----
const partName = f => `${diskName(f)}.part`; // a download that isn't finished
// How much of each file is here already, from downloads that were stopped.
export async function begun(files) {
  const out = new Map(); let dir; try { dir = await mediaDir(); } catch { return out; }
  await Promise.all(files.map(async f => { try { const { size } = await (await dir.getFileHandle(partName(f))).getFile(); if (size) out.set(f.id, Math.min(size, f.size)); } catch { /* not begun */ } })); return out;
}
// The file that is being written. Another window that writes the same one is told so.
async function openPart(f) {
  const worker = new Worker('/js/disk-worker.js'), ask = (message, move = []) => new Promise((ok, no) => {
    worker.onerror = () => no(new Error('It can’t be saved here.'));
    worker.onmessage = ({ data }) => data.error ? no(Object.assign(new Error({ QuotaExceededError: `There isn’t enough free space on this ${HERE} for this file.`, NoModificationAllowedError: 'It is being downloaded in another window.' }[data.error] || 'It can’t be saved here.'), { full: data.error !== 'NoModificationAllowedError', twice: data.error === 'NoModificationAllowedError' })) : ok(data);
    worker.postMessage(message, move);
  });
  try { const { size } = await ask({ open: partName(f), most: f.size }); return { size, write: (data, at) => ask({ data, at }, [data]), close: () => ask({ close: true }).catch(() => {}).finally(() => worker.terminate()) }; } catch (error) { worker.terminate(); throw error; }
}
const PIECE = 4 * 1024 * 1024, WRITE = 1024 * 1024, MOST = 6;
// All downloads of this page share this line. On fast internet up to six pieces come at once, because a single one mostly waits. On slow internet one or two, so that little is lost when it stops.
const line = { on: 0, speed: 0, got: 0, since: 0, wake: [], owes: new Map() };
const places = gentle => Math.min(gentle ? 2 : MOST, line.speed && performance.now() - line.since < 3000 ? Math.max(1, Math.round(line.speed * 8 / PIECE) + 1) : 2); // after a rest it is measured again
const wake = () => { for (const go of line.wake.splice(0)) go(); }, turn = () => new Promise(ok => { line.wake.push(ok); setTimeout(ok, 200); });
function measure(bytes) { // bytes a second, of all pieces together
  const now = performance.now(), ms = now - line.since; if (ms > 3000) { line.since = now; line.got = bytes; line.speed = 0; return; }
  line.got += bytes; if (ms >= 700) { line.speed = line.got / ms * 1000; line.since = now; line.got = 0; wake(); }
}
const offline = () => Object.assign(new Error('The internet stopped.'), { net: true });
// Brings one file here, in pieces. When it stops in the middle, the next download goes on from there. net: only the internet was the reason, so it can be tried again.
// gentle: whether something else needs the internet more. onAsked: every piece of this file is here or on its way, so the next file can begin.
export async function download(f, { onProgress = () => {}, onAsked = () => {}, stopped = () => false, gentle = () => false, using = [], show = null } = {}) {
  busyIds.add(f.id); const dir = await mediaDir(), halt = new AbortController(), asks = setInterval(() => stopped() && halt.abort(), 300); let part = null;
  try {
    const before = (await begun([f])).get(f.id) || 0, others = [...line.owes.values()].reduce((a, left) => a + left(), 0); let at = before; line.owes.set(f.id, () => f.size - at);
    await makeRoom(f.size - before + others, using, show); part = await withRoom(() => openPart(f), using, show); at = Math.max(0, part.size - WRITE); // the last piece may not have reached the disk
    // pieces: the ones that are on their way, in the order of the file. Only the first is written, so what is on the disk never has a hole. The others wait for it.
    const pieces = [], going = new Set(); let next = at, came = at, failed = null, saving = null, all = false; const fail = error => { failed ||= error; halt.abort(); };
    const write = async () => {
      for (let p; (p = pieces[0]);) {
        if (p.size >= WRITE || p.size && (p.done || all)) { const piece = new Blob(p.held), n = p.size; p.held = []; p.size = 0; await withRoom(async () => part.write(await piece.arrayBuffer(), at), using, show); at += n; }
        else if (p.done) { pieces.shift(); wake(); } else break;
      }
    }, save = () => saving ||= write().catch(fail).finally(() => { saving = null; });
    const bring = async p => {
      for (let tries = 0, seen = came; p.got < p.long;) {
        const stop = new AbortController(), end = () => stop.abort(); let timer = 0; const alive = () => { clearTimeout(timer); timer = setTimeout(end, 20000); }; halt.signal.addEventListener('abort', end);
        try {
          if (halt.signal.aborted) throw new Error('stopped'); alive(); const from = p.from + p.got, got = await fetch(mediaUrl(f), { headers: { Range: `bytes=${from}-${p.from + p.long - 1}` }, cache: 'no-store', signal: stop.signal }).catch(() => { throw offline(); });
          if (got.status === 401) throw Object.assign(new Error('Sign in again, then download.'), { signIn: true });
          if (got.status === 404) throw new Error('It isn’t online any more.');
          if (got.status > 401 && got.status < 500 && ![408, 429].includes(got.status) || got.status === 400) throw new Error('It can’t be downloaded.');
          if (!got.ok || !got.body || got.status !== 206 && (from || p.long < f.size)) throw offline(); // the whole file instead of the piece would land in the wrong place
          const reader = got.body.getReader(), had = p.got;
          try { while (p.got < p.long) { const { done, value } = await reader.read().catch(() => { throw offline(); }); if (done) break; alive(); const data = value.length > p.long - p.got ? value.slice(0, p.long - p.got) : value; p.held.push(data); p.size += data.length; p.got += data.length; came += data.length; measure(data.length); onProgress(came / f.size); if (p === pieces[0]) save(); } } finally { reader.cancel().catch(() => {}); }
          if (p.got === had) throw offline();
        } catch (error) {
          if (halt.signal.aborted) throw new Error('stopped'); if (came > seen) tries = 0; seen = came; if (!error.net || ++tries > 3) throw error; for (let ms = 500 * 2 ** tries; ms > 0 && !halt.signal.aborted; ms -= 200) await pause(200);
        } finally { clearTimeout(timer); halt.signal.removeEventListener('abort', end); }
      }
      p.done = true; save();
    };
    while (next < f.size && !halt.signal.aborted) {
      if (pieces.length < MOST + 4 && line.on < places(gentle())) { const p = { from: next, long: Math.min(PIECE, f.size - next), got: 0, held: [], size: 0, done: false }; next += p.long; pieces.push(p); line.on++; const work = bring(p).catch(fail).finally(() => { line.on--; going.delete(work); wake(); }); going.add(work); }
      else await turn();
    }
    onAsked(); await Promise.all(going); all = true; while (saving) await saving; await save(); if (failed || at < f.size) throw failed || new Error('stopped');
    await part.close(); part = null; await finished(dir, f);
  } catch (error) { // half a file that can't be finished would take the room of the others
    if (error.full) { await part?.close(); part = null; await dir.removeEntry(partName(f)).catch(() => {}); } throw error;
  } finally { clearInterval(asks); line.owes.delete(f.id); await part?.close(); busyIds.delete(f.id); }
  const kept = await getFile(f); if (kept?.size !== f.size) { await dropFile(f); throw new Error('This file wasn’t saved completely. Press download again.'); }
  return f.type === 'photo' ? { thumb: (await inspectPhoto(kept)).info.thumb } : { thumb: await inspectMedia(kept, f.type, HERE === 'laptop', f.thumbAt).then(info => { played(f.id, true); return info.thumb; }, error => { if (!error.late) played(f.id, false); throw error; }) }; // also proves that this device can play it
}
// Only a whole file gets its real name.
async function finished(dir, f) {
  const from = await dir.getFileHandle(partName(f)), to = diskName(f), blob = await from.getFile(); await dir.removeEntry(to).catch(() => {});
  try { if (!from.move) throw new Error('old'); await from.move(to); } catch { await writeTo(dir, to, blob); await dir.removeEntry(partName(f)).catch(() => {}); }
}


// ---- The shared folder (Google Drive on this laptop, or a USB stick) ----
const ORDER = 'Show order.json', BOX = `${NAME} backup`, PLAIN = 'Play these in order if the software fails';
const homeOf = f => ({ video: 'Videos', song: 'Music', photo: 'Photos' }[f.type]);

const db = () => new Promise((ok, fail) => {
  const open = indexedDB.open('show', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('keep');
  open.onsuccess = () => ok(open.result); open.onerror = () => fail(open.error);
});
async function keep(key, value) {
  const base = await db();
  return new Promise((ok, fail) => {
    const store = base.transaction('keep', value === undefined ? 'readonly' : 'readwrite').objectStore('keep');
    const ask = value === undefined ? store.get(key) : store.put(value, key);
    ask.onsuccess = () => ok(ask.result); ask.onerror = () => fail(ask.error);
  });
}

export const savedFolder = () => keep('folder').catch(() => null);
// What was in the folder already. Null for a folder that nobody looked in yet.
export async function seenIn(dir) { const was = await keep('seen').catch(() => null); return was && await dir.isSameEntry(was.dir).catch(() => false) ? was.keys : null; }
export const saveSeen = (dir, keys) => keep('seen', { dir, keys });
export async function chooseFolder() {
  const picked = await window.showDirectoryPicker({ id: 'show', mode: 'readwrite' }), dir = await inBackup(picked);
  await keep('folder', dir);
  return dir;
}
// On a USB stick the show is one folder deeper. Choosing the stick itself is fine too. The folder may have any name: somebody can have changed it, or it is from before this app had its name.
const isBackup = async dir => await has(dir, ORDER) && (dir.name === BOX || await holds(dir, PLAIN));
async function backupIn(dir) { const list = (await Array.fromAsync(dir.values())).filter(x => x.kind === 'directory'); for (const x of [...list.filter(x => x.name === BOX), ...list.filter(x => x.name !== BOX)]) if (await isBackup(x).catch(() => false)) return x; return null; }
export const inBackup = async dir => await has(dir, ORDER) ? dir : await backupIn(dir) || dir;
export async function allowFolder(dir, ask = false) {
  if (!dir.queryPermission) return true;
  if (await dir.queryPermission({ mode: 'readwrite' }) === 'granted') return true;
  return ask ? await dir.requestPermission({ mode: 'readwrite' }) === 'granted' : false;
}

// Every video, song and photo in the folder. The Software folder, a backup of the show and hidden files are skipped.
export async function listFolder(dir, before = '', depth = 0) {
  const found = [];
  for await (const [name, handle] of dir.entries()) {
    if (name.startsWith('.') || name.startsWith('~') || name === 'Software' || name === PLAIN || name === BOX) continue;
    if (handle.kind === 'directory') { if (depth < 3 && !await isBackup(handle)) found.push(...await listFolder(handle, `${before}${name}/`, depth + 1)); continue; }
    try { kindOf({ name, type: '' }); found.push({ path: before + name, name, handle }); } catch { /* not a video, song or photo */ }
  }
  return found.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

// One file as it lies in the folder now. When it is changed there it gets another key.
export const keyOf = (path, file) => `${path}|${file.size}|${file.lastModified}`;
const nameIn = f => f.path?.split('/').pop() || f.name, kindIs = (file, type) => { try { return kindOf(file) === type; } catch { return true; } };
// The file of the show that this one really is, although it has another name or lies somewhere else: somebody tidied up in Google Drive, or another laptop put it there too.
async function twinOf(files, file, paths) {
  let some = null; for (const f of files) {
    if ((f.size === file.size || f.resized) && kindIs(file, f.type)) { const mine = await getFile(f); if (mine && await alike(mine, file)) return f; }
    if (f.resized && kindIs(file, 'photo') && (await idFor(f.name, file.size, some ||= await samples(file)) === f.id || await idFor(nameIn(f), file.size, some) === f.id)) return f; // only the big one lies there, and here is a smaller copy
  } return null;
}
// Somebody deleted it from the show. It may have another name by now, or lie in another folder.
async function wasDeleted(list, file) {
  let some = null; for (const x of list) { if (x.size === file.size && kindIs(file, 'photo') && x.name.split('.').pop().toLowerCase() === file.name.split('.').pop().toLowerCase()) return true; for (const n of new Set([x.name, x.first || x.name])) if (await idFor(n, file.size, some ||= await samples(file)) === x.id) return true; } return false;
}
// Copies every new file onto this laptop. One bad file never stops the others.
// show: a function, because the show can change while the copying goes on. onRecord gets each file's record at once, for the same reason.
// only: the paths of a few files. left: those that weren't looked at any more, because it was stopped. keys: those that were looked at.
export async function getFromFolder(show, dir, { onFile = () => {}, onProgress = () => {}, onRecord = () => {}, using = [], only = null, signal } = {}) {
  const all = await listFolder(dir), list = only ? all.filter(x => only.has(x.path)) : all, paths = new Set(all.map(x => x.path)), missing = await missingFiles(show()), order = await folderOrder(dir).catch(() => null);
  const moved = (f, path) => { const c = categoryNamed(show(), folderCategory(path)); return c && (!f.category || f.category === categoryNamed(show(), folderCategory(f.path))) ? c : f.category; }; // a file that was moved to another folder goes to that category, but not when somebody chose another one here
  const known = new Map(Object.values(order?.files || {}).filter(f => f.path).map(f => [f.path, f])), result = { added: [], same: 0, failed: [], left: new Set(), keys: [] };
  for (const [i, item] of list.entries()) {
    if (signal?.aborted) { result.left.add(item.path); continue; }
    onFile({ index: i + 1, count: list.length, name: item.name }); let key = null;
    try {
      const file = await item.handle.getFile(); key = keyOf(item.path, file); const here = () => Object.values(show().files).filter(f => !missing.has(f.id)), had = here().find(f => f.path === item.path && f.size === file.size), mine = had && await getFile(had);
      if (mine && (had.resized || await alike(mine, file).catch(() => true))) { result.same++; result.keys.push(key); continue; }
      const theirs = known.get(item.path), as = theirs?.size === file.size ? theirs : null, id = as?.id || await idOf(file);
      const f = missing.has(id) ? null : show().files[id] || await twinOf(here(), file, paths); if (f) { if (!paths.has(f.path)) onRecord({ ...f, path: item.path, category: moved(f, item.path) }); result.same++; result.keys.push(key); continue; }
      if (only && !show().files[id] && await wasDeleted(show().deleted || [], file)) { result.keys.push(key); continue; }
      const record = await addFile(file, { path: item.path, onProgress, signal, as, id, was: show().files[id], using });
      if (!show().files[id]) { record.online = false; record.small = 0; record.key = as?.key || 0; record.category = as?.category || categoryNamed(show(), folderCategory(item.path)); }
      onRecord(record); result.added.push(id); result.keys.push(key);
    } catch (error) {
      if (signal?.aborted) { result.left.add(item.path); continue; } const why = error?.name === 'NotFoundError' || error?.name === 'NotReadableError' ? NOT_READ : error.message;
      result.failed.push({ name: item.name, path: item.path, why, soon: why === NOT_READ }); if (key && why !== NOT_READ) result.keys.push(key);
    }
  }
  return result;
}

export async function folderOrder(dir) {
  const raw = await readJson(dir, ORDER);
  return raw?.parts ? { ...cleanShow(raw), ...(Array.isArray(raw.backgrounds) ? {} : { bare: true }) } : null;
}

// Where one file belongs in a folder. A file with that name and another size is somebody else's, or a newer one, and is never written over.
async function placeFor(dir, f, taken) {
  const open = async (path, create) => { let at = dir; for (const step of path.split('/').slice(0, -1)) at = await at.getDirectoryHandle(step, { create }); return at; };
  const there = async path => { try { const real = await (await (await open(path)).getFileHandle(path.split('/').pop())).getFile(); return real.size ? real : null; } catch { return null; } }, mine = f.path ? null : await getFile(f);
  if (f.path) { const real = await there(f.path), ok = !real || f.resized || real.size === f.size; taken.set(f.path.toLowerCase(), f.id); return { path: f.path, have: !!real, other: !ok, open: () => open(f.path, true) }; }
  for (let n = 1; ; n++) {
    const path = `${homeOf(f)}/${folderName(f, n)}`; if (taken.has(path.toLowerCase())) continue;
    const real = await there(path); if (real && !(mine ? await alike(mine, real).catch(() => false) : real.size === f.size)) continue;
    taken.set(path.toLowerCase(), f.id); return { path, have: !!real, other: false, open: () => open(path, true) };
  }
}
const pathsOf = files => new Map(files.filter(f => f.path).map(f => [f.path.toLowerCase(), f.id]));
// Puts every file that isn't there yet in the shared folder. One that can't be saved doesn't stop the others. only: the ids of a few files.
export async function putFiles(show, dir, onProgress = () => {}, stopped = () => false, only = null) {
  const list = Object.values(show.files).filter(f => !isTube(f) && (!only || only.has(f.id))), all = list.reduce((a, f) => a + f.size, 0) || 1, taken = pathsOf(Object.values(show.files)); let lies = null;
  // It may lie there already, with another name or in another folder.
  const twin = async (f, blob) => { lies ||= (await Promise.all((await listFolder(dir)).map(x => x.handle.getFile().then(file => ({ path: x.path, file }), () => null)))).filter(Boolean); for (const { path, file } of lies) if (file.size === blob.size && !taken.has(path.toLowerCase()) && await alike(blob, file).catch(() => false)) return path; return null; };
  const out = { copied: 0, paths: {}, newer: [], failed: [] }; let before = 0;
  for (const f of list) {
    if (stopped()) break;
    try {
      const place = await placeFor(dir, f, taken);
      if (place.other) { if (!Object.values(show.files).some(x => x !== f && x.path === f.path)) out.newer.push(f.name); }
      else if (!place.have) { const blob = await getFile(f); if (!blob) { before += f.size; continue; } const there = await twin(f, blob); if (there) { taken.delete(place.path.toLowerCase()); taken.set(there.toLowerCase(), f.id); out.paths[f.id] = there; before += f.size; continue; } await writeTo(await place.open(), place.path.split('/').pop(), blob, b => onProgress(f.name, (before + b) / all)); out.copied++; }
      out.paths[f.id] = place.path;
    } catch (error) { if (error.name === 'NotFoundError') throw error; out.failed.push({ id: f.id, name: f.name, why: `It couldn’t be saved in the folder. ${error.message}` }); }
    before += f.size;
  }
  return out;
}
export const writeOrder = (show, dir) => writeTo(dir, ORDER, JSON.stringify(show, null, 1));
// Everything a second laptop needs, plus plain numbered files that any player can open if the software itself fails.
export async function saveBackup(show, folder, onProgress = () => {}, onStart = () => {}) {
  const used = usedFiles(show), copy = structuredClone(show), taken = new Map(), paths = {}, jobs = [], lines = [], skipped = [];
  for (const f of Object.values(copy.files)) {
    if (isTube(f)) continue; const here = await getFile(f); if (!here && !used.has(f.id)) { delete copy.files[f.id]; skipped.push(f); continue; } // only in a list, and not on this laptop
    if (!here) throw new Error(`“${f.name}” isn’t on this laptop yet. ${f.online ? 'Press “Download all” in Offline files first.' : 'Add it again.'} The backup that was on the stick is still there.`);
    let n = 1, path; do path = `${homeOf(f)}/${folderName(f, n++)}`; while (taken.has(path.toLowerCase())); taken.set(path.toLowerCase(), f.id); paths[f.id] = path;
    jobs.push({ f, home: homeOf(f), name: path.split('/').pop() });
  }
  // With more than one event, the name of the event stands first, and each begins at 01.
  const runs = RUNS.filter(r => partsOf(show, r.id).length), named = runs.length > 1 ? r => `${r.name} ` : () => '', beds = show.backgrounds.map((b, n) => ({ name: bedName(b), sounds: soundsOf(b), i: runs.length > 1 ? n : show.parts.length + n, event: runs.length > 1 ? 'Background ' : '' }));
  for (const { part, i, event, head } of [...(runs.length ? runs : [runOf(show)]).flatMap(r => partsOf(show, r.id).map((part, i) => ({ part, i, event: named(r), head: !i && runs.length > 1 ? r.name : null }))), ...beds.map(b => ({ part: b, i: b.i, event: b.event, head: b === beds[0] && runs.length > 1 ? 'Background' : null }))]) {
    if (head) lines.push(...(lines.length ? [''] : []), head);
    const ids = (part.sounds || tracksOf(part)).filter(id => show.files[id] && !isTube(id));
    ids.forEach((id, n) => jobs.push({ f: show.files[id], plain: true, name: event + copyName(i + 1, part, show.files[id], n, ids.length) }));
    if (!part.sounds || ids.length) lines.push(`${String(i + 1).padStart(2, '0')}  ${part.name}${part.note ? `  (${part.note.replace(/\s*\n\s*/g, ' / ')})` : ''}`);
  }
  onStart();
  const dir = await isBackup(folder) ? folder : await folder.getDirectoryHandle(BOX).catch(() => null) || await backupIn(folder) || await folder.getDirectoryHandle(BOX, { create: true }), plain = await dir.getDirectoryHandle(PLAIN, { create: true });
  const total = jobs.reduce((s, j) => s + j.f.size, 0) || 1; let before = 0;
  for (const j of jobs) {
    const blob = await getFile(j.f);
    if (!blob) throw new Error(`“${j.f.name}” is missing on this laptop, so the backup isn’t complete.`);
    const to = j.plain ? plain : await dir.getDirectoryHandle(j.home, { create: true });
    await writeTo(to, j.name, blob, b => onProgress(j.name, (before + b) / total));
    if ((await (await to.getFileHandle(j.name)).getFile()).size !== blob.size) throw new Error(`“${j.f.name}” wasn’t copied completely.`);
    before += j.f.size;
  }
  const keepNames = new Set(['00 Running order.txt', ...jobs.filter(j => j.plain).map(j => j.name)]);
  for (const name of await Array.fromAsync(plain.keys())) if (!keepNames.has(name)) await plain.removeEntry(name); // this folder's own old copies, only now that the new ones are there
  await writeTo(plain, '00 Running order.txt', `${NAME}\r\n\r\n${lines.join('\r\n')}\r\n`);
  for (const f of Object.values(copy.files)) f.path = paths[f.id] || null;
  await writeOrder(copy, dir); // last, so a half-made backup is never opened
  return { files: jobs.length, bytes: before, skipped };
}
export const lastShared = () => keep('sent').catch(() => null);
export const markShared = when => keep('sent', when);

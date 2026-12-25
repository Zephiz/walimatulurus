// Keeps the show and its files on this laptop, in the browser's own storage, so the show runs without internet.
import { applyDiff, cleanShow, copyName, diffShow, emptyShow, tracksOf } from './logic.js';

const FOLDER = 'wedding-show';
const MAX_PHOTO = 2560;

const root = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
const mediaDir = async () => (await root()).getDirectoryHandle('files', { create: true });
const diskName = f => `${f.id}.${f.ext}`;

async function writeTo(dir, name, data, onBytes, signal) {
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
    await dir.removeEntry(name).catch(() => {});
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
  return cleanShow(a?.parts ? a : b?.parts ? b : emptyShow());
}

let saving = Promise.resolve();
export function saveShow(show) {
  show.changed = new Date().toISOString();
  const text = JSON.stringify(show, null, 1);
  saving = saving.catch(() => {}).then(async () => {
    const dir = await root();
    const last = await readJson(dir, 'show.json');
    if (last?.parts) await writeTo(dir, 'show-before.json', JSON.stringify(last, null, 1));
    await writeTo(dir, 'show.json', text);
  });
  return saving;
}

// Saves on top of what another window or a phone saved in the meantime.
export const saveMerged = (base, show) => navigator.locks.request('wedding-save', async () => {
  const kept = await loadShow();
  const now = base && kept.changed !== base.changed ? applyDiff(kept, diffShow(base, show)) : show;
  await saveShow(now); return now;
});
// A change that arrives from a phone.
export const saveDiff = diff => navigator.locks.request('wedding-save', async () => {
  const now = applyDiff(await loadShow(), diff); await saveShow(now); return now;
});

// What the online copy looked like the last time this laptop saw it. Changes made without internet are the difference.
export const loadOnline = async () => { const raw = await readJson(await root(), 'show-online.json'); return raw?.parts ? cleanShow(raw) : null; };
export const saveOnline = async show => writeTo(await root(), 'show-online.json', JSON.stringify(show));

// The localhost version has no internet part.
export const onlinePart = location.port !== '8722';
export const mediaUrl = f => `/media/${f.id}.${f.ext}`;
export const smallUrl = f => `/small/${f.id}.mp4`; // the smaller copy of a video, for slow internet
export const streamUrl = (f, low) => low && f.small ? smallUrl(f) : mediaUrl(f);
// Each device remembers its own choice.
export const lowQuality = () => localStorage.getItem('quality') === 'low';
export const setLowQuality = low => localStorage.setItem('quality', low ? 'low' : 'full');
export const thumbOf = f => f?.thumb || (f?.online && f.type !== 'song' ? `/thumb/${f.id}` : '');
// Files that can't play now: not on this laptop, and not online either.
export const lacking = (show, away) => new Set([...away].filter(id => !(show.files[id]?.online && onlinePart && navigator.onLine)));

export async function getFile(file) {
  try { return await (await (await mediaDir()).getFileHandle(diskName(file))).getFile(); } catch { return null; }
}

// Files the show needs that aren't on this laptop, or are cut short.
export async function missingFiles(show) {
  const missing = new Set();
  const dir = await mediaDir();
  await Promise.all(Object.values(show.files).map(async f => {
    try {
      const real = await (await dir.getFileHandle(diskName(f))).getFile();
      if (!real.size || (f.size && !f.resized && real.size !== f.size)) missing.add(f.id);
    } catch { missing.add(f.id); }
  }));
  return missing;
}

export const usedFiles = show => new Set([show.restPicture, ...show.backup.songs, ...show.parts.flatMap(p => [p.video, p.picture, ...p.songs, ...p.photos])].filter(Boolean));

export async function deleteFile(show, id) {
  const f = show.files[id];
  delete show.files[id];
  if (f) await (await mediaDir()).removeEntry(diskName(f)).catch(() => {});
}

// The same file gets the same id on every laptop, so an order made on one laptop fits the files on another.
export async function idFor(name, size) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${name.toLowerCase()}|${size}`));
  return [...new Uint8Array(hash)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function kindOf(file) {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv)$/.test(name)) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/.test(name)) return 'song';
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|heic|heif)$/.test(name)) return 'photo';
  throw new Error('This isn’t a video, song or photo.');
}

const wait = (target, good, ms) => new Promise((ok, fail) => {
  const timer = setTimeout(() => done(fail, new Error('time')), ms);
  const yes = () => done(ok), no = () => done(fail, target.error || new Error('media'));
  function done(f, v) { clearTimeout(timer); target.removeEventListener(good, yes); target.removeEventListener('error', no); f(v); }
  target.addEventListener(good, yes); target.addEventListener('error', no);
});

async function smallPicture(source, width, height) {
  const scale = Math.min(1, 320 / width);
  const c = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  return new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
}

// Opens a video or song the same way the big screen will, so a file that can't play is found today and not at the wedding.
export async function inspectMedia(blob, type, strict = true) {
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
    if (!info.duration) throw new Error('length');
    if (type === 'video') {
      if (!info.width) throw new Error('picture');
      const at = Math.min(info.duration * 0.2, 20);
      try { const seeked = wait(el, 'seeked', 10000); el.currentTime = at; await seeked; info.thumb = await smallPicture(el, info.width, info.height); } catch (error) { if (strict) throw error; }
    }
    return info;
  } catch {
    throw new Error(type === 'video'
      ? 'This video can’t play here. Download it again as MP4 (H.264).'
      : 'This song can’t play here. Download it again as MP3.');
  } finally { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); }
}

async function inspectPhoto(blob, heic) {
  let picture;
  try { picture = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch { throw new Error(heic ? 'This is an iPhone HEIC photo, which can’t be opened here. Add it from the iPhone, or save it as JPG first.' : 'This photo can’t be opened. Save it as JPG and add it again.'); }
  const { width, height } = picture;
  const thumb = await smallPicture(picture, width, height);
  let data = blob;
  const scale = Math.min(1, MAX_PHOTO / Math.max(width, height));
  if (scale < 1 || heic) { // Windows can't show HEIC, and very large phone photos can make a slideshow stutter
    const c = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    data = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }
  picture.close();
  return { data, resized: scale < 1 || heic, info: { duration: 0, width: Math.round(width * scale), height: Math.round(height * scale), thumb } };
}

// Checks one file and describes it. The phone uses only this part, because it sends the file away instead of keeping it.
export async function inspect(file, { path = null, strict = true } = {}) {
  const type = kindOf(file);
  let data = file, info, resized = false;
  if (type === 'photo') ({ data, info, resized } = await inspectPhoto(file, /\.(heic|heif)$/i.test(file.name) || /hei[cf]/.test(file.type)));
  else info = await inspectMedia(file, type, strict);
  const ext = resized ? 'jpg' : (file.name.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1] || (type === 'video' ? 'mp4' : type === 'song' ? 'mp3' : 'jpg'));
  return { data, record: { id: await idFor(file.name, file.size), type, name: file.name, path, ext, mime: resized ? 'image/jpeg' : file.type, size: data.size, resized, online: false, small: 0, loop: null, ...info } };
}
// Checks one file, then copies it into the app. Returns its record for show.files.
export async function addFile(file, { path = null, onProgress = () => {}, signal } = {}) {
  const { data, record } = await inspect(file, { path });
  const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
  if (data.size > quota - usage) throw new Error('There isn’t enough free space on this laptop for this file.');
  const dir = await mediaDir();
  await writeTo(dir, diskName(record), data, bytes => onProgress(data.size ? bytes / data.size : 1), signal);
  const stored = await getFile(record);
  if (!stored || stored.size !== data.size) throw new Error('This file wasn’t saved completely. Add it again.');
  return record;
}


const pause = ms => new Promise(ok => setTimeout(ok, ms));
// For "Download all for offline": brings one online file onto this laptop, in pieces, so a bad connection only repeats the last piece.
export async function download(f, onProgress = () => {}, stopped = () => false) {
  const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
  if (f.size > quota - usage) throw new Error('There isn’t enough free space on this laptop for this file.');
  const dir = await mediaDir(), out = await (await dir.getFileHandle(diskName(f), { create: true })).createWritable(), PIECE = 8 * 1024 * 1024;
  try {
    for (let at = 0, tries = 0; at < f.size;) {
      if (stopped()) throw new Error('stopped');
      try {
        const got = await fetch(mediaUrl(f), { headers: { Range: `bytes=${at}-${Math.min(f.size, at + PIECE) - 1}` }, cache: 'no-store' });
        if (got.status === 401) throw Object.assign(new Error('Sign in again, then download.'), { final: true });
        if (got.status === 404) throw Object.assign(new Error('It isn’t online any more.'), { final: true });
        if (!got.ok) throw new Error('answer');
        const data = await got.arrayBuffer(); if (!data.byteLength) throw new Error('empty');
        await out.write(data); at += data.byteLength; tries = 0; onProgress(at / f.size);
      } catch (error) { if (error.final) throw error; if (++tries > 6) throw new Error('The internet stopped. Press download again to carry on.'); await pause(500 * 2 ** tries); }
    }
    await out.close();
  } catch (error) { await out.abort().catch(() => {}); await dir.removeEntry(diskName(f)).catch(() => {}); throw error; }
  const kept = await getFile(f); if (kept?.size !== f.size) { await dir.removeEntry(diskName(f)).catch(() => {}); throw new Error('This file wasn’t saved completely. Press download again.'); }
  return f.type === 'photo' ? { thumb: (await inspectPhoto(kept)).info.thumb } : { thumb: (await inspectMedia(kept, f.type)).thumb }; // also proves that this laptop can play it
}


// ---- The shared folder (Google Drive on this laptop, or a USB stick) ----
const ORDER = 'Show order.json';
const HOME = { video: 'Videos', song: 'Music', photo: 'Photos' };

const db = () => new Promise((ok, fail) => {
  const open = indexedDB.open('wedding-show', 1);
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
export async function chooseFolder() {
  const dir = await window.showDirectoryPicker({ id: 'wedding-show', mode: 'readwrite' });
  await keep('folder', dir);
  return dir;
}
export async function allowFolder(dir, ask = false) {
  if (!dir.queryPermission) return true;
  if (await dir.queryPermission({ mode: 'readwrite' }) === 'granted') return true;
  return ask ? await dir.requestPermission({ mode: 'readwrite' }) === 'granted' : false;
}

// Every video, song and photo in the folder. The Software folder and hidden files are skipped.
export async function listFolder(dir, before = '', depth = 0) {
  const found = [];
  for await (const [name, handle] of dir.entries()) {
    if (name.startsWith('.') || name.startsWith('~') || name === 'Software') continue;
    if (handle.kind === 'directory') { if (depth < 3) found.push(...await listFolder(handle, `${before}${name}/`, depth + 1)); continue; }
    if (/\.(mp4|m4v|mov|webm|mkv|mp3|m4a|aac|wav|ogg|flac|opus|jpe?g|png|webp|gif|avif|heic|heif)$/i.test(name)) found.push({ path: before + name, name, handle });
  }
  return found.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

// Copies every new file onto this laptop. One bad file never stops the others.
export async function getFromFolder(show, dir, { onFile = () => {}, onProgress = () => {} } = {}) {
  const list = await listFolder(dir), missing = await missingFiles(show);
  const result = { added: [], same: 0, failed: [] };
  for (const [i, item] of list.entries()) {
    onFile({ index: i + 1, count: list.length, name: item.name });
    try {
      const file = await item.handle.getFile();
      const id = await idFor(file.name, file.size);
      if (show.files[id] && !missing.has(id)) { show.files[id].path = item.path; result.same++; continue; }
      if (Object.values(show.files).some(f => f.path === item.path && f.size === file.size && !missing.has(f.id))) { result.same++; continue; } // a photo this software made smaller itself
      const was = show.files[id]; show.files[id] = Object.assign(await addFile(file, { path: item.path, onProgress }), { online: !!was?.online, small: was?.small || 0, loop: was?.loop || null });
      result.added.push(id);
    } catch (error) {
      result.failed.push({ name: item.name, why: error?.name === 'NotFoundError' || error?.name === 'NotReadableError' ? 'It can’t be read. If it is in Google Drive, check the internet.' : error.message });
    }
  }
  return result;
}

export async function folderOrder(dir) {
  const raw = await readJson(dir, ORDER);
  return raw?.parts ? cleanShow(raw) : null;
}

// "Download all for offline" also puts every original file in the shared folder. A file that is there already stays as it is.
const nameIn = f => f.resized ? `${f.name.replace(/\.[^.]+$/, '')}.${f.ext}` : f.name;
export async function saveToFolder(show, dir, onProgress = () => {}, stopped = () => false) {
  const list = Object.values(show.files), all = list.reduce((a, f) => a + f.size, 0) || 1, paths = {}; let before = 0, copied = 0;
  for (const f of list) {
    if (stopped()) break;
    const cut = f.path?.lastIndexOf('/') ?? -1, folder = f.path ? f.path.slice(0, Math.max(0, cut)) : HOME[f.type], name = f.path ? f.path.slice(cut + 1) : nameIn(f);
    let home = dir; for (const step of folder.split('/').filter(Boolean)) home = await home.getDirectoryHandle(step, { create: true });
    const there = await home.getFileHandle(name).then(h => h.getFile(), () => null);
    if (!there || there.size !== f.size && !f.resized) {
      const blob = await getFile(f); if (!blob) { before += f.size; continue; }
      await writeTo(home, name, blob, b => onProgress(name, (before + b) / all)); copied++;
    }
    paths[f.id] = folder ? `${folder}/${name}` : name; before += f.size;
  }
  await writeTo(dir, ORDER, JSON.stringify({ ...show, files: Object.fromEntries(list.map(f => [f.id, { ...f, path: paths[f.id] ?? f.path }])) }, null, 1));
  return { copied, paths };
}

// Puts the running order in the folder, with any file that was added only on this laptop.
export async function sendToFolder(show, dir, onProgress = () => {}) {
  for (const f of Object.values(show.files)) {
    if (f.path) continue;
    const blob = await getFile(f); if (!blob) continue;
    const home = await dir.getDirectoryHandle(HOME[f.type], { create: true });
    await writeTo(home, f.name, blob, b => onProgress(f.name, b / (f.size || 1)));
    f.path = `${HOME[f.type]}/${f.name}`;
  }
  show.unsent = false;
  await saveShow(show);
  await writeTo(dir, ORDER, JSON.stringify(show, null, 1));
  await keep('sent', show.changed);
}
// Everything a second laptop needs, plus plain numbered files that any player can open if the software itself fails.
export async function saveBackup(show, folder, onProgress = () => {}) {
  const dir = await folder.getDirectoryHandle('Wedding show backup', { create: true });
  const plain = await dir.getDirectoryHandle('Play these in order if the software fails', { create: true });
  for await (const name of plain.keys()) await plain.removeEntry(name); // only this folder's own old copies
  const jobs = [], used = usedFiles(show), copy = structuredClone(show);
  for (const f of Object.values(copy.files)) {
    if (!used.has(f.id)) { delete copy.files[f.id]; continue; }
    f.path = `${HOME[f.type]}/${f.name}`; jobs.push({ f, home: HOME[f.type], name: f.name });
  }
  const lines = [];
  for (const [i, part] of [...show.parts, show.backup].entries()) {
    const ids = tracksOf(part).filter(id => show.files[id]);
    ids.forEach((id, n) => jobs.push({ f: show.files[id], plain: true, name: copyName(i + 1, part, show.files[id], n, ids.length) }));
    if (part !== show.backup || ids.length) lines.push(`${String(i + 1).padStart(2, '0')}  ${part.name}${part.note ? `  (${part.note})` : ''}`);
  }
  const total = jobs.reduce((s, j) => s + j.f.size, 0) || 1; let before = 0;
  for (const j of jobs) {
    const blob = await getFile(j.f);
    if (!blob) throw new Error(`“${j.f.name}” is missing on this laptop, so the backup isn’t complete.`);
    const to = j.plain ? plain : await dir.getDirectoryHandle(j.home, { create: true });
    await writeTo(to, j.name, blob, b => onProgress(j.name, (before + b) / total));
    if ((await (await to.getFileHandle(j.name)).getFile()).size !== blob.size) throw new Error(`“${j.f.name}” wasn’t copied completely.`);
    before += j.f.size;
  }
  await writeTo(plain, '00 Running order.txt', `${show.name}\r\n\r\n${lines.join('\r\n')}\r\n`);
  await writeTo(dir, ORDER, JSON.stringify(copy, null, 1)); // last, so a half-made backup is never opened
  return { files: jobs.length, bytes: before };
}
export const lastShared = () => keep('sent').catch(() => null);
export const markShared = when => keep('sent', when);

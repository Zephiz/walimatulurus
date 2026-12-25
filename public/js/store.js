// Keeps the show and its files on this laptop, in the browser's own storage. Nothing is uploaded.
import { cleanShow, copyName, emptyShow, tracksOf } from './logic.js';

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
  if (/\.(heic|heif)$/.test(name)) throw new Error('This is an iPhone HEIC photo, which Chrome and Edge can’t show. Save it as JPG first.');
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv)$/.test(name)) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac|opus)$/.test(name)) return 'song';
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif)$/.test(name)) return 'photo';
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
async function inspectMedia(blob, type) {
  const url = URL.createObjectURL(blob);
  const el = document.createElement(type === 'video' ? 'video' : 'audio');
  el.muted = true; el.preload = 'auto';
  try {
    const ready = wait(el, 'loadeddata', 20000);
    el.src = url;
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
      const seeked = wait(el, 'seeked', 10000);
      el.currentTime = at;
      await seeked;
      info.thumb = await smallPicture(el, info.width, info.height);
    }
    return info;
  } catch {
    throw new Error(type === 'video'
      ? 'Chrome can’t play this video. Download it again as MP4 (H.264).'
      : 'Chrome can’t play this song. Download it again as MP3.');
  } finally { el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); }
}

async function inspectPhoto(blob) {
  let picture;
  try { picture = await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch { throw new Error('This photo can’t be opened. Save it as JPG and add it again.'); }
  const { width, height } = picture;
  const thumb = await smallPicture(picture, width, height);
  let data = blob;
  const scale = Math.min(1, MAX_PHOTO / Math.max(width, height));
  if (scale < 1) { // very large phone photos can make a slideshow stutter
    const c = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    c.getContext('2d').drawImage(picture, 0, 0, c.width, c.height);
    data = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }
  picture.close();
  return { data, resized: scale < 1, info: { duration: 0, width: Math.round(width * scale), height: Math.round(height * scale), thumb } };
}

// Checks one file, then copies it into the app. Returns its record for show.files.
export async function addFile(file, { path = null, onProgress = () => {}, signal } = {}) {
  const type = kindOf(file);
  let data = file, info, resized = false;
  if (type === 'photo') ({ data, info, resized } = await inspectPhoto(file));
  else info = await inspectMedia(file, type);
  const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
  if (data.size > quota - usage) throw new Error('There isn’t enough free space on this laptop for this file.');
  const ext = resized ? 'jpg' : (file.name.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1] || (type === 'video' ? 'mp4' : type === 'song' ? 'mp3' : 'jpg'));
  const record = { id: await idFor(file.name, file.size), type, name: file.name, path, ext, mime: resized ? 'image/jpeg' : file.type, size: data.size, resized, ...info };
  const dir = await mediaDir();
  await writeTo(dir, diskName(record), data, bytes => onProgress(data.size ? bytes / data.size : 1), signal);
  const stored = await getFile(record);
  if (!stored || stored.size !== data.size) throw new Error('This file wasn’t saved completely. Add it again.');
  return record;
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
      show.files[id] = await addFile(file, { path: item.path, onProgress });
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

// Pure rules for the show. No browser calls here, so every rule can be tested.

export const NAME = 'Walimatulurus'; // what this app is called. The names under which a browser keeps its files and settings have no name of an app in them, so they stay when this one changes
export const KINDS = { video: 'Video', music: 'Music only', photos: 'Photos with music' };
// What comes when a part has ended and nothing follows by itself: the background music, or silence. Or it never ends.
export const AT_END = { stop: 'Background', silence: 'Silence', repeat: 'Repeat', endless: 'Endless' };

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function newPart(kind, name) {
  return {
    id: newId(), kind, name, note: '', category: '',
    video: null, songs: [], photos: [], picture: null,
    start: 0, end: null, volume: 1,
    fadeIn: kind === 'music' ? 1 : 0, fadeOut: kind === 'video' ? 1 : 3,
    atEnd: 'stop', photoSeconds: null, time: null,
    cover: false, fill: false, face: null, // cover: guests see a display while this video plays, and only the team watches the video. face: which picture or video that is. null: the one that is chosen in Settings
    silent: false, // the background stays off while this item is on, when it is paused, and after it, until another item begins
    ways: {}, // what a song does at its end, by its id: 'repeat' or 'endless'. The only song of an item is endless by atEnd
    wait: false, // only the earlier version, which has Autoplay, uses this and show.autoplay
  };
}

// ---- the events: each has a run of its own, and all of them use the same files ----
// run: the event that is open. Its items are in parts. others: the items of the events that aren't open.
export const RUNS = [{ id: 'akad', name: 'Akad nikah' }, { id: 'reception', name: 'Wedding reception' }];
export const runOf = show => RUNS.find(r => r.id === show?.run) || RUNS.at(-1);
export const partsOf = (show, run) => run === runOf(show).id ? show.parts : show.others?.[run] || [];
export const allParts = show => [...show.parts, ...Object.values(show.others || {}).flat()], isBlank = show => !show || !allParts(show).length && !Object.keys(show.files).length;
// The event in which an item is.
export const runWith = (show, id) => RUNS.find(r => partsOf(show, r.id).some(p => p.id === id))?.id || null;
export function openRun(show, run) {
  const now = runOf(show).id; if (run === now || !RUNS.some(r => r.id === run)) return;
  const { [run]: parts = [], ...rest } = show.others || {}; show.others = { ...rest, [now]: show.parts }; show.parts = parts; show.run = run;
}
function setParts(show, run, list) { if (run === runOf(show).id) show.parts = list; else if (list.length || show.others?.[run]) show.others = { ...show.others, [run]: list }; }

// Soft music for any gap: after a part that ended, a late guest of honour, a file that fails. It is not part of the running order.
export const BACKUP = 'backupmusic';
export const newBackup = () => ({ ...newPart('music', 'Background'), id: BACKUP, volume: 0.6, fadeIn: 3, atEnd: 'repeat' });

// What guests hear and see when no item is on, and after Pause: songs, and photos or one video. There can be several.
// from: the item it starts at. Null is the beginning of the day.
export const newBed = (name, id = newId()) => ({ id, name, from: null, songs: [], photos: [], video: null, volume: 0.6 });
export const startOf = (show, bed) => bed.from ? show.parts.findIndex(p => p.id === bed.from) : 0;
// The background that belongs to a place in the day: the one that started last. One that starts at an item of another event has no place in this one.
export function bedAt(show, place) { let found = null, most = 0; for (const b of show.backgrounds) { const at = startOf(show, b); if (at >= most && at <= Math.max(0, place)) { found = b; most = at; } } return found; }
export const bedOf = (show, id) => show?.backgrounds.find(b => b.id === id) || null;
// The files that are heard: the songs, or else the video itself.
export const soundsOf = bed => bed.songs.length ? bed.songs : bed.video ? [bed.video] : [];
export const filesOfBed = bed => [bed.video, ...bed.songs, ...bed.photos].filter(Boolean);
// In the order of the day. One that belongs to another event isn't here.
export const bedsInOrder = show => show.backgrounds.filter(b => startOf(show, b) >= 0 || !runWith(show, b.from)).map((bed, i) => ({ bed, i, at: Math.max(0, startOf(show, bed)) })).sort((a, b) => a.at - b.at || a.i - b.i);

// How many half tones a song can go up or down for a singer. Further than this it sounds strange.
export const KEYS_MOST = 6;
export const keyText = n => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';

// Music under a speech is never louder than the limit in Settings, which begins as SPEECH_MOST. Quieter is remembered.
export const SPEECH_MOST = 0.2, speechMost = show => show?.speechMost ?? SPEECH_MOST;
export const speechOf = show => Math.min(speechMost(show), show?.quietTo ?? 1);
// The limit moves. What stands at the limit goes along with it, and what was made quieter stays there while the limit is above it. from: how it was before somebody took hold of the slider.
export function limitSpeech(show, to, from) { const was = speechMost(from); for (const k of ['quietTo', 'bedQuiet']) { const v = from[k] ?? was; show[k] = v >= was ? to : Math.min(v, to); } show.speechMost = to; }
// In how many places an endless song may go back, at most. It takes the best ones, and fewer when no more of them sound good. That is a setting too.
export const LOOPS = { least: 10, most: 100, first: 40 }, loopMost = show => show?.loopMost ?? LOOPS.first;
// The background has a level of its own.
export const bedSpeechOf = show => Math.min(speechMost(show), show?.bedQuiet ?? speechOf(show));

// ---- categories: an item or a file can belong to one ----
// The names to begin with are the folders of the team, and one for the videos. Any other name that is used in the show is one too, and it goes when nothing uses it any more.
// noCats: those of the first names that somebody deleted. One comes back when something uses it again.
const CATEGORIES = ['Entrance', 'Cake Cutting', 'Renjis Mawar & Nasi Temuan', 'Salam Restu', 'Jamuan', 'Playlist', 'Video'], FILMS = 'Video';
const cleanCategory = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
const everything = show => [...allParts(show), ...Object.values(show.files)], hasName = (show, c) => !show.noCats?.includes(c) || everything(show).some(x => inCategory(x.category, c) && x.category);
export function categoriesOf(show) {
  const all = new Map(CATEGORIES.filter(c => hasName(show, c)).map(c => [c.toLowerCase(), c])); for (const x of everything(show)) if (x.category && !all.has(x.category.toLowerCase())) all.set(x.category.toLowerCase(), x.category);
  return [...all.values()];
}
// A name that was typed, or read from a folder, as it is written already: "jamuan" is "Jamuan".
export function categoryNamed(show, text) { const c = cleanCategory(text); return categoriesOf(show).find(x => x.toLowerCase() === c.toLowerCase()) || c; }
export const inCategory = (names, c) => !c || [names].flat().some(x => x?.toLowerCase() === c.toLowerCase());
// A file without a category of its own has the one of the items that use it.
export function fileCategories(show, f) { if (f.category) return [f.category]; const of = [...new Set(partsWith(show, f.id).map(p => p.category).filter(Boolean))]; return of.length ? of : f.type === 'video' && hasName(show, FILMS) ? [FILMS] : []; }
// Takes a category off everything that has it. The items and files stay.
export function dropCategory(show, c) { for (const x of everything(show)) if (x.category && inCategory(x.category, c)) x.category = ''; const first = CATEGORIES.find(x => inCategory(x, c)); if (first) show.noCats = [...new Set([...show.noCats || [], first])]; }
// A new item has the category of its first file, and a video has its own one.
export const categoryFor = f => f?.category || (f?.type === 'video' ? FILMS : '');
// The folders that this software makes itself say nothing about a file.
const OWN_FOLDERS = ['videos', 'songs', 'photos', 'music'];
export function folderCategory(path) { const at = path?.split('/').slice(0, -1).at(-1) || ''; return OWN_FOLDERS.includes(at.toLowerCase()) ? '' : cleanCategory(at.replace(/^\s*\d{1,3}\s*[-. ]+\s*(?=\S)/, '')); }

// displays: pictures and videos, in their order. Each can be chosen when somebody presses Display. current: the one that guests see whenever there is nothing else to see, such as with a song that has no picture. null: the first one. A video goes round without its sound. display and display2: the same in the words of the version before, which knows one picture and one video.
// The seconds of each fade, all in Settings. fade: from one item to another. The others: Pause, another song of the same item, the background, and Mute. 0: at once.
// Pause is also for Play after it, and Mute for the way into a speech and out of it. BRIEF: another place on the timeline or Reset, and Display or another photo.
const BRIEF = { fadeSeek: 0.3, fadeDisplay: 0.8 }, SOFT = { fadePause: 3, fadeSong: 1, fadeBed: 2, fadeMute: 0.5, ...BRIEF };
export const FADES = ['fade', ...Object.keys(SOFT)], FADE_MOST = 15, mostFade = k => k in BRIEF ? 5 : FADE_MOST;
// The fades as they are in the default that was saved, or as a new show has them.
export const usualFades = show => ({ ...Object.fromEntries(FADES.map(k => [k, show.def?.[k] ?? { fade: 3, ...SOFT }[k]])), returnDisplay: show.def?.returnDisplay ?? true });
// One slider for all of them: it stands at the longest, and the others move along in proportion, so Mute stays short. One that is off stays off, unless all are.
export const longestFade = show => Math.max(...FADES.map(k => show[k]));
export function allFades(was, to) { const from = longestFade(was) ? was : { fade: 3, ...SOFT }, most = longestFade(from); return Object.fromEntries(FADES.map(k => [k, to && from[k] ? Math.min(mostFade(k), Math.round(from[k] * to / most * 1000) / 1000) : 0])); }
export function emptyShow() {
  return { format: 1, id: newId(), name: NAME, run: RUNS.at(-1).id, parts: [], others: {}, backup: newBackup(), backgrounds: [newBed('Background 1', BACKUP)], files: {}, autoplay: false, background: true, restPicture: null, displays: [], current: null, display: null, display2: null, quietTo: SPEECH_MOST, bedQuiet: SPEECH_MOST, speechMost: SPEECH_MOST, loopMost: LOOPS.first, fade: 3, ...SOFT, returnDisplay: true, showKey: false, noCats: [], lock: false, def: null, reset: null, deleted: [], changed: null };
}

const num = (v, min, max, fallback) => {
  const n = Number(v);
  return v === null || v === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
};

// Where a song can jump back without a gap: [from, to, fade, how alike]. null means nobody looked yet. loop: found by the old version of this app, which may still be open somewhere. turns: found by the next one, which follows the beat, at most 10. jumps: every one that sounds good, the best ones first.
const cleanLoop = (list, most = 12) => Array.isArray(list) ? list.filter(j => Array.isArray(j) && j.length === 4 && j.every(n => Number.isFinite(n) && n >= 0 && n < 1e6) && j[0] > j[1] && j[2] > 0 && j[2] <= 10).slice(0, most).map(j => j.map(Number)) : null;

// How loud a song is from its beginning to its end, as one letter or number for each piece of it: 0 is silent, z is its loudest.
const SHAPE = /^[0-9a-z]{20,400}$/;
export const shapeText = list => list.map(v => Math.round(Math.max(0, Math.min(1, v)) * 35).toString(36)).join('');
export const shapeList = text => text ? [...text].map(c => parseInt(c, 36) / 35) : null;

// Makes any saved or copied show safe to use. Unknown or broken values fall back instead of stopping the show.
export function cleanShow(raw) {
  const show = emptyShow();
  if (!raw || typeof raw !== 'object') return show;
  if (typeof raw.id === 'string' && /^[a-z0-9]{6,40}$/.test(raw.id)) show.id = raw.id;
  show.autoplay = raw.autoplay === true; show.background = raw.background !== false;
  show.returnDisplay = raw.returnDisplay !== false;
  show.speechMost = num(raw.speechMost, 0, 1, SPEECH_MOST); show.loopMost = Math.round(num(raw.loopMost, LOOPS.least, LOOPS.most, LOOPS.first)); show.quietTo = num(raw.quietTo, 0, 1, SPEECH_MOST); show.bedQuiet = num(raw.bedQuiet, 0, 1, show.quietTo); show.fade = num(raw.fade, 0, FADE_MOST, 3); for (const k in SOFT) show[k] = num(raw[k], 0, mostFade(k), k === 'fadePause' ? show.fade : SOFT[k]); // how loud music stays during a speech, and the fades. Pause had the same one as another item before
  show.noCats = CATEGORIES.filter(c => Array.isArray(raw.noCats) && raw.noCats.includes(c));
  show.showKey = raw.showKey === true; // the buttons that make a karaoke song higher or lower
  show.lock = raw.lock === true; // locked for the event: files and items stay as they are
  show.unsent = raw.unsent === true;
  show.changed = typeof raw.changed === 'string' ? raw.changed : null;
  for (const [id, f] of Object.entries(raw.files && typeof raw.files === 'object' ? raw.files : {})) {
    if (!/^[a-z0-9]{6,40}$/.test(id) || !f || !['video', 'song', 'photo'].includes(f.type)) continue;
    show.files[id] = {
      id, type: f.type, name: String(f.name || 'File').slice(0, 200), ext: /^[a-z0-9]{1,5}$/.test(f.ext) ? f.ext : 'bin',
      mime: /^(video|audio|image)\/[\w.+-]+$/.test(f.mime) ? f.mime : '',
      path: typeof f.path === 'string' ? f.path.slice(0, 500) : null, resized: f.resized === true, online: f.online === true, small: num(f.small, 0, 1e12, 0),
      size: num(f.size, 0, 1e13, 0), duration: num(f.duration, 0, 1e6, 0),
      key: Math.round(num(f.key, -KEYS_MOST, KEYS_MOST, 0)), category: cleanCategory(f.category),
      loop: cleanLoop(f.loop), turns: cleanLoop(f.turns), jumps: cleanLoop(f.jumps, LOOPS.most), shape: SHAPE.test(f.shape) ? f.shape : null, loud: Number.isFinite(f.loud) ? Math.round(num(f.loud, -70, 10, 0) * 10) / 10 : null, width: num(f.width, 0, 1e5, 0), height: num(f.height, 0, 1e5, 0),
      thumbAt: f.type === 'video' ? num(f.thumbAt, 0, 1e6, 0) : 0, // the second of the video that somebody chose as its thumbnail
      thumb: typeof f.thumb === 'string' && f.thumb.startsWith('data:image/jpeg;base64,') ? f.thumb : null,
    };
  }
  const has = (id, type) => typeof id === 'string' && show.files[id]?.type === type;
  const back = raw.backup && typeof raw.backup === 'object' ? raw.backup : {};
  show.backup.songs = (Array.isArray(back.songs) ? back.songs : []).filter(id => has(id, 'song'));
  show.backup.volume = num(back.volume, 0, 1, 0.6);
  const seen = new Set([BACKUP]), clean = (list, into, twice) => { for (const p of Array.isArray(list) ? list : []) {
    if (!p || !KINDS[p.kind] || !twice && seen.has(p.id)) continue;
    const base = newPart(p.kind, String(p.name || KINDS[p.kind]).slice(0, 80));
    if (typeof p.id === 'string' && /^[a-z0-9]{6,40}$/.test(p.id) && !seen.has(p.id)) base.id = p.id;
    seen.add(base.id);
    base.note = String(p.note || '').slice(0, 200);
    base.video = has(p.video, 'video') ? p.video : null;
    base.songs = (Array.isArray(p.songs) ? p.songs : []).filter(id => has(id, 'song'));
    base.photos = (Array.isArray(p.photos) ? p.photos : []).filter(id => has(id, 'photo'));
    base.picture = has(p.picture, 'photo') || base.kind === 'music' && has(p.picture, 'video') ? p.picture : null; // a video there goes round without its sound while the songs play
    base.start = num(p.start, 0, 1e6, 0);
    base.end = num(p.end, 0, 1e6, null);
    if (base.end !== null && base.end <= base.start && (base.kind === 'video' || base.songs.length < 2)) base.end = null; // with more songs, start belongs to the first one and end to the last one
    base.volume = num(p.volume, 0, 1, 1);
    base.fadeIn = num(p.fadeIn, 0, 30, base.fadeIn);
    base.fadeOut = num(p.fadeOut, 0, 30, base.fadeOut);
    base.atEnd = AT_END[p.atEnd] ? p.atEnd : 'stop';
    base.photoSeconds = num(p.photoSeconds, 2, 120, null);
    base.time = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ? p.time : null;
    base.silent = base.atEnd === 'silence' || p.silent === true && base.atEnd !== 'stop'; base.wait = p.wait === true; base.cover = p.cover === true; base.fill = p.fill === true; base.face = base.cover && base.kind === 'video' && p.face !== base.video && (has(p.face, 'photo') || has(p.face, 'video')) ? p.face : null; base.ways = Object.fromEntries(Object.entries(p.ways && typeof p.ways === 'object' ? p.ways : {}).filter(([, way]) => WAYS.includes(way))); tidyWays(base); base.category = cleanCategory(p.category);
    into.push(base);
  } return into; };
  if (RUNS.some(r => r.id === raw.run)) show.run = raw.run; clean(raw.parts, show.parts, true);
  for (const { id } of RUNS) if (id !== show.run && Array.isArray(raw.others?.[id])) show.others[id] = clean(raw.others[id], [], false);
  if (has(raw.restPicture, 'photo')) show.restPicture = raw.restPicture; const face = id => has(id, 'photo') || has(id, 'video'); show.displays = [...new Set((Array.isArray(raw.displays) && raw.displays.length ? raw.displays : [has(raw.display, 'photo') && raw.display, has(raw.display2, 'video') && raw.display2]).filter(face))].slice(0, 30); show.current = show.displays.includes(raw.current) ? raw.current : null; tellDisplays(show);
  // An older version knows one background only: its music, and one picture. That is the first one here.
  if (!Array.isArray(raw.backgrounds)) Object.assign(show.backgrounds[0], { songs: show.backup.songs, volume: show.backup.volume, photos: show.restPicture ? [show.restPicture] : [] });
  else {
    const ids = new Set(); show.backgrounds = [];
    for (const b of raw.backgrounds) {
      if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !/^[a-z0-9]{6,40}$/.test(b.id) || ids.has(b.id)) continue; ids.add(b.id); const one = newBed(String(b.name || '').trim().slice(0, 40) || 'Background', b.id);
      for (const [k, type] of [['songs', 'song'], ['photos', 'photo']]) one[k] = [...new Set((Array.isArray(b[k]) ? b[k] : []).filter(id => has(id, type)))];
      one.video = has(b.video, 'video') ? b.video : null; if (one.video) one.photos = []; one.volume = num(b.volume, 0, 1, 0.6); one.from = allParts(show).some(p => p.id === b.from) ? b.from : null; show.backgrounds.push(one);
    }
  }
  mirror(show);
  if (Array.isArray(raw.def?.parts)) show.def = snapshot(cleanShow({ ...raw.def, def: null }), typeof raw.def.at === 'string' ? raw.def.at : null);
  show.reset = typeof raw.reset === 'string' ? raw.reset : null;
  show.deleted = (Array.isArray(raw.deleted) ? raw.deleted : []).filter(x => typeof x?.id === 'string' && /^[a-z0-9]{6,40}$/.test(x.id) && typeof x.name === 'string' && x.size > 0 && !show.files[x.id]).slice(-300).map(({ id, name, first, size }) => ({ id, name: name.slice(0, 200), first: String(first || name).slice(0, 200), size }));
  return show;
}

// The first background, in the words of the older version.
function mirror(show) { const [first] = show.backgrounds; show.backup.songs = [...first?.songs || []]; show.backup.volume = first?.volume ?? 0.6; show.restPicture = first?.photos[0] || null; }

// The displays, in the words of the version before. And what a page of that version changed in them.
export function tellDisplays(show) { const main = mainDisplay(show), first = type => show.files[main]?.type === type ? main : show.displays?.find(id => show.files[id]?.type === type) || null; if (!show.displays?.includes(show.current)) show.current = null; show.display = first('photo'); show.display2 = first('video'); }
function olderDisplays(show, top) {
  const list = [...show.displays || []]; for (const k of ['display', 'display2']) if (Object.hasOwn(top, k) && top[k] !== show[k]) { const to = top[k], was = list.indexOf(to); if (was >= 0) list.splice(was, 1); const i = list.indexOf(show[k]); if (i >= 0) list.splice(i, 1, ...(to ? [to] : [])); else if (to) k === 'display' ? list.unshift(to) : list.push(to); } return list;
}
// The list of displays was changed on two devices at the same time: what came in there comes in here too, and what went away there goes. was: the list before they changed it there.
function bothDisplays(here, was, there) {
  if (!Array.isArray(was) || text(was) === text(here)) return there; const swapped = new Map(was.map((id, i) => [id, there[i]]).filter(([id, to]) => to && !there.includes(id) && !was.includes(to)));
  return [...new Set([...here.map(id => swapped.get(id) || id), ...there.filter(id => !was.includes(id))])].filter(id => there.includes(id) || !was.includes(id));
}
// Which one it is, in words: with only one there is no number.
// The one that guests see whenever there is nothing else to see.
export const mainDisplay = show => show.displays?.includes(show.current) ? show.current : show.displays?.[0] ?? null;
export const displayName = (show, id) => show.displays.length > 1 && show.displays.includes(id) ? `Display ${show.displays.indexOf(id) + 1}` : 'Display';

// A file that was deleted from the show may still lie in the shared folder. It is remembered here, so that no laptop brings it back by itself. name: how it is called there. first: how it was called when it came, because its id is made of that.
export function markDeleted(show, f) { if (f) show.deleted = [...(show.deleted || []).filter(x => x.id !== f.id), { id: f.id, name: f.path?.split('/').pop() || f.name, first: f.name, size: f.size }]; }

// ---- the default: how the show was when somebody pressed "Make this the default" ----
const KEEPS = ['run', 'parts', 'others', 'backup', 'backgrounds', 'files', 'autoplay', 'background', 'restPicture', 'displays', 'current', 'display', 'display2', 'quietTo', 'bedQuiet', 'speechMost', 'loopMost', ...FADES, 'returnDisplay'];
export function snapshot(show, at = new Date().toISOString()) { const s = structuredClone(Object.fromEntries(KEEPS.map(k => [k, show[k]]))); for (const f of Object.values(s.files)) f.thumb = null; mirror(s); return { at, ...s }; }
// Needed by the show or by its default, so it is never deleted.
export const needs = (show, id) => !!(show.files[id] || show.def?.files[id]);
export function toDefault(show, at = new Date().toISOString()) {
  if (!show.def) return; const { at: _, ...was } = structuredClone(show.def); openRun(was, runOf(show).id); // the event that is open stays open
  for (const [id, f] of Object.entries(was.files)) if (show.files[id]) was.files[id] = { ...show.files[id], key: f.key, category: f.category }; // what was found out about a file since then stays
  for (const [id, f] of Object.entries(show.files)) was.files[id] ??= f; // no file is deleted: the ones that came later stay in the lists
  Object.assign(show, was, { reset: at });
}
// Files that came after the default was made.
export const laterFiles = show => Object.values(show.files).filter(f => show.def && !show.def.files[f.id]);
// What a reset would do. Null when nothing is different.
export function resetNews(show) {
  if (!show.def) return null; const after = structuredClone(show); toDefault(after, show.reset); const d = diffShow(show, after); if (noChange(d)) return null;
  const all = allParts(show), then = allParts(after), was = new Set(all.map(p => p.id)), names = ids => ids.map(id => (all.find(p => p.id === id) || then.find(p => p.id === id)).name), both = Object.keys(d.parts), back = both.filter(id => !was.has(id)), stay = s => text(RUNS.map(r => partsOf(s, r.id).map(p => p.id).filter(id => was.has(id) && then.some(p => p.id === id))));
  return { again: Object.keys(d.files).filter(id => !show.files[id]).length, removed: names(d.gone), back: names(back), changed: names(both.filter(id => was.has(id))), order: stay(show) !== stay(after), beds: !!d.beds, settings: !!(Object.keys(d.top).length || Object.keys(d.marks).length) };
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
export const NOT_HERE = 'Not on this device, and there is no internet';
export function partProblem(part, files, missing = new Set()) {
  const gone = id => !files[id] || missing.has(id), lost = [...tracksOf(part), ...(part.kind === 'photos' ? part.photos : [])].filter(gone); if (lost.length && lost.every(id => files[id]?.online)) return NOT_HERE;
  if (part.kind === 'video') {
    if (!part.video) return 'No video added';
    if (gone(part.video)) return 'The video file is missing';
  } else {
    if (part.kind === 'music' && !part.songs.length) return part.picture ? 'No song added' : 'No file added';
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
// Changes the songs of a part. Start belongs to the first song and End to the last one, so they go when that song goes.
export function songsOf(part, change) {
  const was = [...part.songs], only = endless(part) ? was[0] : null; change(part.songs); if (was[0] !== part.songs[0]) part.start = 0; if (was.at(-1) !== part.songs.at(-1)) part.end = null;
  if (was.length === part.songs.length) was.forEach((id, i) => { const to = part.songs[i]; if (part.ways?.[id] && !part.songs.includes(id) && !was.includes(to)) part.ways = { ...part.ways, [to]: part.ways[id] }; }); // another song in its place ends in the same way
  if (only && part.songs.length && !canLoop(part)) { part.ways = { ...part.ways, [only]: 'endless' }; part.atEnd = ending(part); } tidyWays(part); // with a second song, the first one stays endless
}
// What each song of an item does at its end, until somebody presses next: 'repeat', 'endless' or null.
const WAYS = ['repeat', 'endless'];
export const wayOf = (part, id) => part?.kind === 'video' ? null : part?.ways?.[id] || (part && endless(part) && part.songs[0] === id ? 'endless' : null);
export function setWay(part, id, way) { if (endless(part)) part.atEnd = ending(part); const { [id]: _, ...ways } = part.ways || {}; part.ways = way ? { ...ways, [id]: way } : ways; tidyWays(part); }
// Only songs that are still in it. And the only song of an item is endless in the words that every version knows.
function tidyWays(part) { part.ways = part.kind === 'video' ? {} : Object.fromEntries(part.songs.filter(id => part.ways?.[id]).map(id => [id, part.ways[id]])); if (canLoop(part) && part.ways[part.songs[0]] === 'endless') { part.ways = {}; part.atEnd = 'endless'; } }
export const endless = part => part.atEnd === 'endless' && canLoop(part);
// The whole item begins again after its last song. An endless song never gets there.
// "No background music". An item that ends says it in atEnd too, the word that older pages know, so what they change there counts. Photos without a song only keep the background from coming after them.
export const silent = part => !!part && (!!part.silent || part.atEnd === 'silence');
export const holdsBed = part => silent(part) && tracksOf(part).length > 0;
const ending = part => part.silent ? 'silence' : 'stop';
export function setSilent(part, on) { part.silent = on; sameEnd(part); }
export function sameEnd(part) { if (['stop', 'silence'].includes(part.atEnd)) part.atEnd = ending(part); }
export const goesRound = part => repeats(part) && !endless(part);
export const repeats = part => part.atEnd === 'repeat' || part.atEnd === 'endless';
// An endless song is kept in memory in full. A longer one would take gigabytes, so it starts again at its end instead.
export const LONG_SONG = 900;
// The places where a song jumps back, the best ones first and no more than the setting allows. from, to: the part of the song that plays. Those that an older version found count until the new ones are there.
export const jumpsOf = (file, show, { from = 0, to = null } = {}) => file?.jumps?.filter(([a, b, fade]) => b >= from && a + fade <= (to ?? Infinity)).slice(0, loopMost(show)) || file?.turns || file?.loop || null;
// Songs that should play without an end, and nobody looked for their loops yet.
export const toLoop = show => [...new Set(allParts(show).flatMap(p => p.songs.filter(id => wayOf(p, id) === 'endless')))].filter(id => show.files[id] && !show.files[id].jumps && show.files[id].duration <= LONG_SONG);

// What happens when a part reaches its end. No item starts by itself after another one.
// goes: somebody pressed the repeat sign, on or off, for this time only.
export function endAction(part, goes = null) { return (goes ?? repeats(part)) ? 'repeat' : 'stop'; }

// ---- videos of YouTube ----
// They are videos like any other in the lists and in the tentative, but their picture and sound come out of YouTube's own player. No file of them is ever on a device or online, so there is nothing to download and no size.
// The id holds the one that YouTube uses, as numbers and letters that every version accepts: a page from before shows it too, only it can't play it.
const TUBE = /^yt([0-9a-f]{22})a?$/;
export const isTube = f => TUBE.test(typeof f === 'string' ? f : f?.id || '');
// Is this file seen somewhere without its sound: as a display, in a background or as the picture of songs? A video of YouTube can't take its place there, because it can only be played as it is.
export const isShown = (show, id) => !!show.displays?.includes(id) || show.backgrounds.some(b => filesOfBed(b).includes(id)) || allParts(show).some(p => p.picture === id || p.face === id || p.photos.includes(id));
export const tubeOf = id => { const m = TUBE.exec(id || ''); return m && String.fromCharCode(...m[1].match(/../g).map(x => parseInt(x, 16))); };
export const tubeIdOf = (video, audio = false) => /^[\w-]{11}$/.test(video) ? `yt${[...video].map(c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}${audio ? 'a' : ''}` : null;
// A YouTube link pasted from WhatsApp, Safari or YouTube: youtu.be/<id> (with ?si=/?is= extras), watch?v=<id> (in any parameter order), shorts/<id>, live/<id>, embed/<id>, or a bare 11-letter id with a digit and a letter. Returns the 11-letter id, or null for ordinary words.
export function videoIdFromLink(text) {
  const s = String(text || '').trim(); if (!s) return null;
  if (/^(?=.*\d)(?=.*[A-Za-z])[\w-]{11}$/.test(s)) return s;
  const m = /(?:https?:\/\/)?(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"'`]+/i.exec(s); if (!m) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(m[0]) ? m[0] : `https://${m[0]}`), exact = seg => seg?.match(/^([\w-]{11})(?![\w-])/)?.[1] || null;
    if (u.hostname === 'youtu.be' || u.hostname.endsWith('.youtu.be')) return exact(u.pathname.split('/').filter(Boolean)[0]);
    if (u.hostname === 'youtube.com' || u.hostname.endsWith('.youtube.com')) {
      const v = exact(u.searchParams.get('v')); if (v) return v;
      const p = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/); return p ? exact(p[1]) : null;
    }
  } catch { return null; }
  return null;
}
// loud: YouTube makes everything about equally loud by itself, at -14. Here it goes down to the level of the other files.
export const tubeFile = ({ id, name, duration, type } = {}) => /^[\w-]{11}$/.test(tubeOf(id) || '') ? { id, type: (type || (id.length === 25 ? 'song' : 'video')) === 'song' ? 'song' : 'video', name: `${String(name || '').replace(/\.yt$/, '').replace(/\s+/g, ' ').trim().slice(0, 190) || 'YouTube video'}.yt`, ext: 'yt', mime: '', path: null, resized: false, online: true, small: 0, size: 0, duration: Math.min(1e6, Math.max(0, Number(duration) || 0)), key: 0, category: '', loop: null, turns: null, jumps: null, shape: null, loud: -14, width: 1920, height: 1080, thumb: null } : null;
// A video that is played straight from the search isn't in the show, and that stays so: it can be found by its id, but it is in no list, and it is never saved.
export function lend(show, f) { if (f && show && !Object.hasOwn(show.files, f.id)) Object.defineProperty(show.files, f.id, { value: f, enumerable: false, configurable: true, writable: true }); }
// Is it really in the show?
export const keeps = (show, id) => Object.prototype.propertyIsEnumerable.call(show.files, id);
// Now it is.
export function keepTube(show, f) { if (keeps(show, f.id)) return; delete show.files[f.id]; show.files[f.id] = f; }

// ---- the lists: any song, video or photo can be played at any time, outside the order of the day ----
const PICK = 'file:';
export const isPick = id => typeof id === 'string' && id.startsWith(PICK);
export const pickId = fileId => PICK + fileId;
export const fileOf = id => isPick(id) ? id.slice(PICK.length) : null;
// The name of a file as people say it: "Placeholder Turning Page.mp3" is "Turning Page".
export const titleOf = f => niceName(f.name, 130).replace(/^placeholder\b[\s:,-]*/i, '') || niceName(f.name);
// "A Thousand Years (instrumental)" is "A Thousand Years", and under it "Instrumental".
export function nameParts(title) { const m = title.match(/^(.+?)\s*[([]([^()[\]]+)[)\]]\s*$/); return m ? [m[1], m[2][0].toUpperCase() + m[2].slice(1)] : [title, '']; }
// The other way round, for somebody who writes both.
export const nameWith = (name, details) => { const d = details.replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim(); return d ? `${name} (${d})` : name; };
// Is a song sung at the event? Then its key can be changed while it plays.
export const isSung = (part, file) => !!file && !isTube(file) && (!!file.key || /\b(nyanyi|nyanyian|sing|sings|singer|singing|sung|karaoke|duet)\b/i.test(`${file.name} ${file.category || ''} ${part ? `${part.name} ${part.note}` : ''}`));
export const partsWith = (show, id) => allParts(show).filter(p => p.video === id || p.songs.includes(id) || p.photos.includes(id) || p.picture === id);
const listOf = f => f.type === 'song' ? 'music' : f.type === 'photo' ? 'photos' : 'videos';
// First the files that are used in the day, in that order. Then the others by name.
export function lists(show) {
  const out = { music: [], videos: [], photos: [] }, seen = new Set();
  const add = id => { const f = show.files[id]; if (f && !seen.has(id)) { seen.add(id); out[listOf(f)].push(f); } };
  laterFiles(show).reverse().forEach(f => add(f.id)); // what came after the default was made is new: it stands at the top, the newest first
  for (const p of show.parts) for (const id of [p.video, ...p.songs, p.picture, ...p.photos]) if (id) add(id);
  Object.values(show.files).sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: 'base' })).forEach(f => add(f.id));
  return out;
}
// Every word that was typed must be somewhere in the name of the file, or in a part that uses it.
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), typedWords = query => plain(query).split(/\s+/).filter(Boolean);
export function search(show, list, query) {
  const need = typedWords(query); if (!need.length) return list;
  return list.filter(f => { const all = plain([niceName(f.name), f.category, ...partsWith(show, f.id).map(p => `${p.name} ${p.note} ${p.category}`)].join(' ')); return need.every(w => all.includes(w)); });
}
// The same for the day: the number, the name, the note, the video and the songs of an item. Null when nothing is typed.
export function searchDay(show, query) {
  const need = typedWords(query); if (!need.length) return null;
  return new Set(show.parts.filter((p, i) => { const all = plain([p.name, p.note, p.category, ...[p.video, ...p.songs].map(id => show.files[id]).filter(Boolean).map(f => niceName(f.name))].join(' ')); return need.length === 1 && Number(need[0]) === i + 1 || need.every(w => all.includes(w)); }).map(p => p.id));
}
// One file from a list, as something to play. It gets the volume and the cut of the part that uses it.
function pickPart(show, fileId) {
  const f = show.files[fileId]; if (!f) return null;
  const part = Object.assign(newPart({ video: 'video', song: 'music', photo: 'photos' }[f.type], titleOf(f)), { id: pickId(f.id), list: listOf(f) });
  if (f.type === 'photo') return Object.assign(part, { photos: [f.id], atEnd: 'silence' });
  if (f.type === 'video') part.video = f.id; else part.songs = [f.id];
  const same = show.parts.find(p => tracksOf(p).length === 1 && tracksOf(p)[0] === f.id); if (same) for (const k of ['start', 'end', 'volume', 'fadeIn', 'fadeOut', 'picture', 'cover', 'face', 'fill']) part[k] = same[k];
  return part;
}
// A part of the day, the background music, or a file from a list.
export const partOf = (show, id) => !show || !id ? null : id === BACKUP ? show.backup : isPick(id) ? pickPart(show, fileOf(id)) : show.parts.find(p => p.id === id) || null;
// The next one in the list it is in. Photos have no next one.
export function follower(show, id) {
  if (!isPick(id)) return after(show.parts, id);
  const f = show.files[fileOf(id)], which = f && listOf(f); if (!['music', 'videos'].includes(which)) return null;
  const list = lists(show)[which], at = list.indexOf(f), next = at < 0 ? null : list[at + 1]; return next ? pickPart(show, next.id) : null; // one that is only lent has no place in the list
}

// One show on two laptops: one leads, and the other plays along (along.js). When the line between them was gone for a while, both may lead. took: how often it was taken over, n: how often something was pressed (a step of a volume counts almost nothing), and split: how much that was when it was taken over.
// The one that took it over keeps it when somebody pressed something for it since then, or when the other one was asleep (then n is below zero). Else the one that had it before leads again.
const before = (a, b) => a.n !== b.n ? a.n > b.n : a.id < b.id;
export function leads(a, b) { if (a.took === b.took) return before(a, b); const [late, old] = a.took > b.took ? [a, b] : [b, a], from = late.split ?? 0, here = late.n - from; return (late === a) === (here > 0.5 || here > 0 && old.n - from < 0.5 || old.n < from); }
// Was nothing pressed on either of them since then?
export const calm = (a, b) => { const from = (a.took > b.took ? a : b).split ?? 0; return a.n - from < 0.5 && b.n - from < 0.5; };
// Does the place in the item that is on move now? Not while it waits for the one before to fade, and not while it goes to another second.
export const runsNow = s => s?.runs ?? (s?.state === 'playing' && !s.held);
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
// The seconds of the fade in and the fade out as they are heard. In a short piece both get shorter, so the sound still reaches its volume.
export function fadesOf(part, files) {
  const list = tracksToPlay(part, files), long = list.map(t => t.to - t.from), { fadeIn, fadeOut } = part; if (!list.length) return [fadeIn, fadeOut];
  if (list.length > 1) return [Math.min(fadeIn, long[0]), Math.min(fadeOut, long.at(-1))];
  const both = fadeIn + fadeOut; return both > long[0] && long[0] > 0 ? [long[0] * fadeIn / both, long[0] * fadeOut / both] : [fadeIn, fadeOut];
}

// A name any other player can show in the right order, such as "03 Our story.mp4".
export function copyName(position, part, file, index, count) {
  return `${String(position).padStart(2, '0')} ${safe(part.name).slice(0, 60)}${count > 1 ? ` ${String(index + 1).padStart(2, '0')}` : ''}.${file.ext}`;
}

// ---- changes made on two devices at the same time ----
const text = JSON.stringify;
const TOP = ['autoplay', 'background', 'quietTo', 'bedQuiet', 'speechMost', 'loopMost', ...FADES, 'returnDisplay', 'showKey', 'noCats', 'lock', 'def', 'reset', 'displays', 'current', 'display', 'display2'], MARKS = ['key', 'category', 'thumbAt'], WHAT = ['kind', 'video', 'songs', 'photos', 'picture'], CUT = ['start', 'end'], FACE = ['cover', 'face'];
// Only what is different, so a new note on one device never undoes a new video from another. A new part is sent whole.
function changedIn(was, p) {
  if (!was) return p; const d = {}, other = k => k === 'ways' ? Object.keys({ ...was.ways, ...p.ways }).some(id => was.ways?.[id] !== p.ways?.[id]) : text(was[k]) !== text(p[k]);
  for (const keys of [WHAT, CUT, FACE, ...Object.keys(p).filter(k => ![...WHAT, ...CUT, ...FACE].includes(k)).map(k => [k])]) if (keys.some(other)) for (const k of keys) d[k] = p[k];
  if (!Object.keys(d).length) return null;
  if ('kind' in d && text(tracksOf(was)) !== text(tracksOf(p))) for (const k of CUT) d[k] = p[k]; // another file starts with its own cut
  if ('start' in d) d.of = tracksOf(p); // the cut belongs to this song or video
  if ('ways' in d) d.turned = Object.fromEntries([...new Set([...Object.keys(was.ways || {}), ...Object.keys(p.ways)])].filter(id => was.ways?.[id] !== p.ways[id]).map(id => [id, p.ways[id] || null])); // two devices may each set another song
  return { ...d, id: p.id };
}
// The backgrounds, each on its own. Only what is different in it goes along. A new one is sent whole.
function diffBeds(before, now) {
  const was = new Map(before.map(b => [b.id, b])), set = {}, gone = before.filter(b => !now.some(x => x.id === b.id)).map(b => b.id), ids = l => text(l.map(b => b.id));
  for (const b of now) { const old = was.get(b.id), c = old ? Object.fromEntries(Object.entries(b).filter(([k, v]) => text(v) !== text(old[k]))) : b; if (Object.keys(c).length) set[b.id] = { ...c, id: b.id }; }
  return Object.keys(set).length || gone.length || ids(before) !== ids(now) ? { set, gone, order: now.map(b => b.id) } : null;
}
function applyBeds(show, d) {
  const all = new Map(show.backgrounds.map(b => [b.id, b])), order = Array.isArray(d.order) ? d.order : [];
  for (const [id, b] of Object.entries(d.set || {})) { const old = all.get(id); if (old) all.set(id, { ...old, ...b, id }); else if (b?.songs && 'name' in b) all.set(id, { ...b, id }); } // one that was removed here doesn't come back because of a small change
  for (const id of d.gone || []) all.delete(id);
  show.backgrounds = [...order.filter(id => all.has(id)).map(id => all.get(id)), ...[...all.values()].filter(b => !order.includes(b.id))];
}
// The older version changes the music, or the picture between items.
function olderBed(show, top) {
  if (!show.backgrounds.length) show.backgrounds.push(newBed('Background 1', BACKUP)); const [first] = show.backgrounds;
  if (top.backup) Object.assign(first, { songs: Array.isArray(top.backup.songs) ? top.backup.songs : first.songs, volume: top.backup.volume ?? first.volume });
  if ('restPicture' in top) { first.photos = [...new Set([...(top.restPicture ? [top.restPicture] : []), ...first.photos.slice(1)])]; if (top.restPicture) first.video = null; } // it only ever saw the first photo
}
// A background whose first item was removed starts at the one that came after it, or before it when it was the last.
// lists: the items as they were, one list for each event.
export function keepStarts(show, ...lists) {
  const here = new Set(allParts(show).map(p => p.id));
  for (const b of show.backgrounds || []) if (b.from && !here.has(b.from)) { const ids = lists.map(l => l.map(p => p.id)).find(l => l.includes(b.from)) || [], i = ids.indexOf(b.from); b.from = i < 0 ? null : ids.slice(i).find(id => here.has(id)) || ids.slice(0, i).findLast(id => here.has(id)) || null; if (b.from && RUNS.some(r => partsOf(show, r.id)[0]?.id === b.from)) b.from = null; }
}
// What changed between two versions of the show, part by part, so a phone and the laptop never overwrite each other's work.
export function diffShow(before, now) {
  [before, now] = [before, now].map(s => ({ ...s, files: { ...s.files } })); // without what is only lent
  const noFiles = Object.keys(before.files).filter(id => !now.files[id]); if (noFiles.length) { before = structuredClone(before); for (const id of noFiles) takeOut(before, id); } // the other side takes a deleted file out itself, of the items as they are there
  const open = runOf(now).id, d = { v: 8, in: open, top: {}, parts: {}, gone: [], files: {}, noFiles, marks: {} }; // v: 2 is written by a page that knows all backgrounds, 3 by one that also knows Display 2, videos over songs and items that guests don't see, 4 by one that knows more than two displays, 5 by one that knows five fades, 6 by one that knows seven, and the limit for a speech, 7 by one that knows how many places of a loop count, 8 by one that knows when to return to Display. in: the event that was open, to which the order belongs
  if (runOf(before).id !== open) d.run = open;
  for (const k of TOP) if (text(before[k]) !== text(now[k])) d.top[k] = now[k]; if (d.top.displays) d.had = before.displays || [];
  const beds = diffBeds(before.backgrounds, now.backgrounds); if (beds) d.beds = beds;
  for (const { id: run } of RUNS) {
    const was = new Map(partsOf(before, run).map(p => [p.id, p])), is = new Map(partsOf(now, run).map(p => [p.id, p]));
    for (const [id, p] of is) { const c = changedIn(was.get(id), p); if (c) d.parts[id] = was.has(id) || run === open ? c : { ...c, day: run }; }
    for (const id of was.keys()) if (!is.has(id)) d.gone.push(id);
    if (text([...was.keys()]) !== text([...is.keys()])) if (run === open) d.order = [...is.keys()]; else (d.orders ||= {})[run] = [...is.keys()];
  }
  for (const [id, f] of Object.entries(now.files)) if (!before.files[id] || before.files[id].path !== f.path || before.files[id].name !== f.name || f.online && !before.files[id].online || f.small && !before.files[id].small || f.loop && !before.files[id].loop || f.turns && !before.files[id].turns || f.jumps && !before.files[id].jumps || f.shape && !before.files[id].shape || hasLoud(f) && !hasLoud(before.files[id]) || !f.online && f.thumb && (f.thumbAt || 0) !== (before.files[id].thumbAt || 0)) d.files[id] = f;
  for (const [id, f] of Object.entries(now.files)) for (const k of MARKS) if ((before.files[id]?.[k] || 0) !== (f[k] || 0)) (d.marks[id] ||= {})[k] = f[k] || 0;
  return d;
}
export const noChange = d => !d.run && !d.orders && !d.beds && !Object.keys(d.top).length && !Object.keys(d.parts).length && !d.gone.length && !d.order && !Object.keys(d.files).length && !d.noFiles.length && !Object.keys(d.marks || {}).length;
// What the x in the list takes back: the items, their order, the backgrounds and the categories. Files, volumes and settings stay.
export function listOnly(d) {
  const set = Object.fromEntries(Object.entries(d.beds?.set || {}).map(([id, { volume, ...b }]) => [id, 'name' in b && 'songs' in b ? { ...b, volume } : b])), marks = Object.fromEntries(Object.entries(d.marks).filter(([, m]) => 'category' in m).map(([id, m]) => [id, { category: m.category }])), { run: _, ...rest } = d;
  return { ...rest, top: 'noCats' in d.top ? { noCats: d.top.noCats } : {}, ...(d.beds ? { beds: { ...d.beds, set } } : {}), files: {}, noFiles: [], marks };
}
// One changed part on top of the same part here.
function blend(old, { of, day, turned, ...p }, files) {
  if (!old) return p.kind ? p : null; // it was removed here, and the other side only changed something in it
  const out = { ...old, ...p, ...(turned ? { ways: Object.fromEntries(Object.entries({ ...old.ways, ...turned }).filter(([, way]) => way)) } : {}) }, gone = id => id && !files[id], lost = list => list?.length && list.every(gone);
  if ('kind' in p && (gone(p.video) || lost(p.songs) || lost(p.photos))) for (const k of [...WHAT, ...CUT]) out[k] = old[k]; // its file was replaced here: keep the new one
  else if (of && text(of) !== text(tracksOf(out))) for (const k of CUT) out[k] = old[k];
  if (out.atEnd === 'endless' && out.songs?.length && !canLoop(out) && (endless(old) || old.atEnd !== 'endless')) { out.ways = { ...out.ways, [out.songs.includes(old.songs[0]) ? old.songs[0] : out.songs[0]]: 'endless' }; out.atEnd = endless(old) ? ending(out) : old.atEnd; } // Loop here, and a second song from another device at the same time: the first song keeps its Loop
  return out;
}
// While the show is locked for the event only this still counts: the lock itself, the switches, the volumes and the key for a singer. And facts that a device found out about a file that is already here.
export function underLock(show, d) {
  if (!show.lock || d?.top?.lock === false) return d; const top = {}, { backup } = d?.top || {}; for (const k of ['lock', 'autoplay', 'background', 'quietTo', 'bedQuiet', 'speechMost', 'showKey']) if (d?.top && k in d.top) top[k] = d.top[k];
  if (backup) top.backup = { ...show.backup, volume: backup.volume }; const set = Object.fromEntries(Object.entries(d?.beds?.set || {}).filter(([id, b]) => bedOf(show, id) && b && 'volume' in b).map(([id, b]) => [id, { id, volume: b.volume }]));
  return { v: d?.v, top, ...(Object.keys(set).length ? { beds: { set, gone: [], order: show.backgrounds.map(b => b.id) } } : {}), parts: {}, gone: [], files: Object.fromEntries(Object.entries(d?.files || {}).filter(([id]) => show.files[id])), noFiles: [], marks: Object.fromEntries(Object.entries(d?.marks || {}).filter(([id, m]) => show.files[id] && m && 'key' in m).map(([id, m]) => [id, { key: m.key }])) };
}
// Only what a device found out by itself about files that are here already, such as the shape of a song. Nobody has to know when that isn't saved yet.
export const onlyFound = (d, base) => !d.run && !d.orders && !d.beds && !Object.keys(d.top || {}).length && !Object.keys(d.parts).length && !d.gone.length && !d.order && !d.noFiles.length && !Object.keys(d.marks || {}).length && Object.values(d.files).every(f => { const b = base.files[f.id]; return b && b.path === f.path && b.name === f.name && b.online === f.online && b.small === f.small; });
// One item that was open on a device: only what was changed there goes on top of the item as it is now.
export const mergePart = (was, mine, now, files) => { const c = changedIn(was, mine); return !now ? mine : c ? blend(now, c, files) : now; };
// Display 2, a video as the picture of songs and "Guests see Display": a page that doesn't know them leaves them out of what it saves. was: the show in which they still are.
export function keepUnseen(show, was, all = true) {
  if (all && !show.display2 && was.display2 && show.files[was.display2]) show.display2 = was.display2; if (show.displays && was.displays) { if (!show.current && show.display === was.display) ({ current: show.current } = was); for (const id of was.displays) if (show.files[id] && !show.displays.includes(id) && id !== was.display && (all || id !== was.display2)) show.displays.push(id); if (show.display === was.display) show.displays = [...was.displays.filter(id => show.displays.includes(id)), ...show.displays.filter(id => !was.displays.includes(id))]; tellDisplays(show); } const before = new Map(allParts(was).map(p => [p.id, p]));
  for (const p of allParts(show)) { const old = before.get(p.id); if (!old) continue; if (all && p.kind === 'music' && p.songs?.length && !p.picture && was.files[old.picture]?.type === 'video' && old.kind === 'music' && show.files[old.picture]) p.picture = old.picture; if (all && p.kind === 'video' && old.cover && old.video === p.video) p.cover = true; if (p.kind === 'video' && old.fill && old.video === p.video) p.fill = true; if (p.cover && !p.face) p.face = show.files[old.face] ? old.face : null; if (old.ways && !Object.keys(p.ways || {}).length) { p.ways = { ...old.ways }; tidyWays(p); } }
  return show;
}
// A page from before knows only the seconds for another item. What it leaves out stays as it was.
export function keepFades(show, was, five = false, six = false, seven = false) {
  if (typeof was?.returnDisplay === 'boolean') show.returnDisplay = was.returnDisplay;
  if (!seven) for (const k of ['loopMost', ...(six ? [] : ['speechMost', ...Object.keys(five ? BRIEF : SOFT)])]) if (typeof was?.[k] === 'number') show[k] = was[k];
  return show;
}
export function applyDiff(show, d) {
  const out = structuredClone(show), old = allParts(show), older = !(d?.v >= 2), blind = !(d?.v >= 3); // blind: from a page that doesn't know what keepUnseen keeps. older: from a page that knows one background only. It never takes away what it can't show
  const two = !(d?.v >= 4), faces = two && d?.top ? olderDisplays(out, d.top) : null; // two: from a page that knows one picture and one video for Display
  for (const k of TOP) if (d?.top && Object.hasOwn(d.top, k)) out[k] = d.top[k];
  if (d?.had && Array.isArray(d.top?.displays)) out.displays = bothDisplays((show.displays || []).filter(id => !d.noFiles?.includes(id)), d.had, d.top.displays);
  if (faces) { out.displays = faces; if (d.top.display && d.top.display !== show.display) out.current = d.top.display; else if (d.top.display2 && show.current && show.current === show.display2) out.current = d.top.display2; } if (two && d?.top?.def?.parts && out.def) out.def = { ...structuredClone(out.def), displays: [...out.displays], current: out.current, files: { ...out.def.files, ...Object.fromEntries(out.displays.filter(id => out.files[id] && !out.def.files?.[id]).map(id => [id, out.files[id]])) } };
  if (d?.beds) applyBeds(out, d.beds); else if (d?.top && (d.top.backup || 'restPicture' in d.top)) olderBed(out, d.top);
  if (older && d?.top?.reset && Array.isArray(out.def?.backgrounds)) out.backgrounds = structuredClone(out.def.backgrounds);
  for (const [id, f] of Object.entries(d?.files || {})) out.files[id] = { ...f, online: f?.online === true || out.files[id]?.online === true, small: f?.small || out.files[id]?.small || 0, loop: f?.loop || out.files[id]?.loop || null, turns: f?.turns || out.files[id]?.turns || null, jumps: f?.jumps || out.files[id]?.jumps || null, shape: f?.shape || out.files[id]?.shape || null, loud: hasLoud(f) ? f.loud : out.files[id]?.loud ?? null, thumb: f?.thumb || out.files[id]?.thumb || null, ...(out.files[id] ? { key: out.files[id].key, category: out.files[id].category, thumbAt: out.files[id].thumbAt || 0 } : {}) };
  for (const [id, m] of Object.entries(d?.marks || {})) if (out.files[id]) for (const k of MARKS) if (Object.hasOwn(m, k)) { if (k === 'thumbAt' && (out.files[id].thumbAt || 0) !== m.thumbAt) out.files[id].thumb = d.files?.[id]?.thumbAt === m.thumbAt && d.files[id].thumb || null; out.files[id][k] = k === 'category' ? m[k] || '' : m[k]; } // the key of a song and the category travel on their own, so a file that was saved somewhere else never brings an old key back
  for (const id of d?.noFiles || []) {
    if (blind && (out.display2 === id || out.files[id]?.type === 'video' && allParts(out).some(p => p.kind === 'music' && p.picture === id))) continue; // that page believes that nobody uses it
    if (two && (out.displays.includes(id) && ![show.display, show.display2].includes(id) || allParts(out).some(p => p.face === id))) continue; // the same
    if (older && out.backgrounds.some(b => filesOfBed(b).includes(id))) { const f = out.files[id], real = isPlaceholder(f) && Object.values(out.files).find(x => x.type === f.type && !isPlaceholder(x) && placeholderFor(x, { [id]: f })); if (!real) continue; swapFile({ parts: [], backgrounds: out.backgrounds }, id, real.id); }
    markDeleted(out, out.files[id]); takeOut(out, id); delete out.files[id];
  }
  // Each item stays in its event. A new one goes into the event that was open where it was made. An older page doesn't say which that was, so its order tells.
  const gone = new Set(d?.gone || []), here = RUNS.some(r => r.id === d?.in) ? d.in : (d?.order || []).map(id => runWith(show, id)).find(Boolean) || runOf(out).id, where = p => runWith(show, p.id) || (RUNS.some(r => r.id === p.day) ? p.day : here), sent = Object.values(d?.parts || {}).filter(p => p?.id);
  for (const { id: run } of RUNS) {
    const list = partsOf(out, run), parts = new Map(list.map(p => [p.id, p])), order = run === here ? d?.order : d?.orders?.[run], fresh = [];
    for (const p of sent) { if (where(p) !== run) continue; const now = blend(parts.get(p.id), p, out.files); if (!now) continue; if (!parts.has(p.id)) fresh.push(p.id); parts.set(p.id, now); }
    const ids = Array.isArray(order) ? [...order.filter(id => parts.has(id)), ...list.map(p => p.id).filter(id => !order.includes(id))] : [...list.map(p => p.id), ...fresh];
    setParts(out, run, [...new Set(ids)].filter(id => !gone.has(id)).map(id => parts.get(id)));
  }
  if (d?.run) openRun(out, d.run);
  // A background that was moved to an item which somebody else has just removed keeps the place that it had here.
  for (const b of out.backgrounds) if (b.from && !allParts(out).some(p => p.id === b.from) && !old.some(p => p.id === b.from)) b.from = bedOf(show, b.id)?.from ?? null;
  keepStarts(out, ...RUNS.map(r => partsOf(show, r.id))); if (!d?.in && d?.top?.def) out.def = { ...structuredClone(d.top.def), run: runOf(out).id, others: structuredClone(out.others) }; // a page that knows one event only
  if (older && d?.top?.def && !Array.isArray(d.top.def.backgrounds)) out.def = { ...structuredClone(out.def), backgrounds: structuredClone(out.backgrounds), files: { ...out.files, ...d.top.def.files } };
  if (blind) keepUnseen(out, show); if (two && show.def?.parts) { const back = allParts(out).filter(p => !old.some(o => o.id === p.id)); if (back.length) keepUnseen({ parts: back, files: out.files }, { parts: allParts(show.def), files: { ...show.def.files, ...out.files } }, blind); } // it came back there, by Undo or Reset
  if (two && d?.top?.def?.parts && out.def?.parts) out.def = keepUnseen(structuredClone(out.def), out, blind);
  if (!(d?.v >= 8)) { const five = d?.v >= 5, six = d?.v >= 6, seven = d?.v >= 7; if (d?.top?.def?.parts && out.def?.parts) out.def = keepFades(structuredClone(out.def), out, five, six, seven); if (d?.top?.reset && out.def) keepFades(out, out.def, five, six, seven); }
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
// The same name, apart from words like "video" and what stands in brackets.
export const sameName = (a, b) => { const bare = f => wordsOf(titleOf(f).replace(/\(.*?\)/g, ' ')).filter(w => !COMMON.has(w)).join(' '); return !!bare(a) && bare(a) === bare(b); };
const displaysOf = (show, id) => show.displays?.includes(id) ? [displayName(show, id)] : [];
// Puts one file everywhere another one was used.
export function swapFile(show, from, to, { sameRecording = false } = {}) {
  const names = [], sw = id => id === from ? to : id; if (show.displays?.includes(from)) { names.push(displayName(show, from)); show.displays = [...new Set(show.displays.map(sw))]; if (show.current) show.current = sw(show.current); tellDisplays(show); }
  for (const b of show.backgrounds || []) if (filesOfBed(b).includes(from)) { names.push(bedName(b)); b.video = sw(b.video); b.songs = [...new Set(b.songs.map(sw))]; b.photos = [...new Set(b.photos.map(sw))]; }
  for (const p of allParts(show)) {
    if (!uses(p, from)) continue; names.push(calledIn(show, p));
    if (!sameRecording && (p.video === from || p.songs.includes(from))) { p.start = 0; p.end = null; }
    p.video = sw(p.video); p.picture = sw(p.picture); if (p.face) p.face = sw(p.face); if (p.ways?.[from]) p.ways = Object.fromEntries(Object.entries(p.ways).map(([id, way]) => [sw(id), way])); p.songs = [...new Set(p.songs.map(sw))]; p.photos = [...new Set(p.photos.map(sw))];
  }
  return names;
}
// The same recording, only its YouTube link swapped for its downloaded file (or one link id into another of the same type):
// keeps each item's start and end times, puts any link in the same place, and removes the old link from the library.
export function swapLinkKeepTrim(show, from, to) {
  const old = show.files[from], now = show.files[to]; if (!old || !now || from === to || old.type !== now.type) return false;
  // Playlist bounds can belong to two different songs. tracksToPlay limits each to the actual track.
  swapFile(show, from, to, { sameRecording: true });
  if (old.category) now.category ||= old.category;
  delete show.files[from]; return true;
}
// Where a file is used, by name. And taking it out everywhere: the items stay, and those that have nothing else say what they miss.
export const bedName = bed => /^background/i.test(bed.name) ? bed.name : `Background ${bed.name}`;
const uses = (p, id) => [p.video, p.picture, p.face, ...p.songs, ...p.photos].includes(id);
// An item of an event that isn't open says which one that is.
export function calledIn(show, p) { const run = show.parts.includes(p) ? null : RUNS.find(r => show.others?.[r.id]?.includes(p)); return run ? `${p.name} (${run.name})` : p.name; }
export const usedIn = (show, id) => [...allParts(show).filter(p => uses(p, id)).map(p => calledIn(show, p)), ...show.backgrounds.filter(b => filesOfBed(b).includes(id)).map(bedName), ...displaysOf(show, id)];
// The same for a list of files, in a few words: "05 Dulang masuk" for one place, and "01, 05" for more.
// Every song and every video sounds about equally loud: a loud one is played softer, down to EVEN. One that is softer than that stays as it is, because a file can't be played louder than it was made. loud: how loud the whole file is, in LUFS.
const EVEN = -16, hasLoud = f => Number.isFinite(f?.loud);
export const evenOf = f => hasLoud(f) ? Math.min(1, 10 ** ((EVEN - f.loud) / 20)) : 1;
const numbered = i => String(i + 1).padStart(2, '0');
export function placesOf(show, id) {
  const at = show.parts.flatMap((p, i) => uses(p, id) ? [i] : []), beds = [...show.backgrounds.filter(b => filesOfBed(b).includes(id)).map(bedName), ...displaysOf(show, id)], all = [...at.map(i => `${numbered(i)} ${show.parts[i].name}`), ...beds];
  return { short: all.length === 1 ? all[0] : [at.map(numbered).join(', '), beds.join(', ')].filter(Boolean).join(' · '), all, other: all.length ? [] : RUNS.filter(r => (show.others?.[r.id] || []).some(p => uses(p, id))).map(r => r.name) }; // other: the events that use it, when this one doesn't
}
// Where a new item with a planned time belongs: the place with the fewest items on the wrong side of it, and there right before the next later one.
// The hours before 5 in the morning still belong to the evening.
const late = time => { const [h, m] = time.split(':').map(Number); return (h < 5 ? h + 24 : h) * 60 + m; };
export function placeByTime(parts, time) {
  const t = late(time); let wrong = parts.filter(p => p.time && late(p.time) <= t).length, least = wrong, place = 0;
  parts.forEach((p, i) => { if (p.time) wrong += late(p.time) <= t ? -1 : 1; if (wrong <= least) { least = wrong; place = i + 1; } }); return place;
}
export function takeOut(show, id) {
  if (show.displays?.includes(id)) { show.displays = show.displays.filter(x => x !== id); tellDisplays(show); }
  for (const b of show.backgrounds || []) { if (b.video === id) b.video = null; for (const k of ['songs', 'photos']) if (b[k].includes(id)) b[k] = b[k].filter(x => x !== id); }
  for (const p of allParts(show)) if (uses(p, id)) {
    if (p.face === id) p.face = null; // guests see the usual display then, and never the video
    if (p.video === id) Object.assign(p, { kind: 'music', video: null, start: 0, end: null, fadeIn: 1, fadeOut: 3 });
    songsOf(p, list => list.splice(0, list.length, ...list.filter(x => x !== id)));
    if (p.kind === 'photos') picturesOf(p, p.photos.filter(x => x !== id)); else if (p.picture === id) p.picture = null; // a picture that has lost its song stays, and says so
  }
}
// Where a file is used, so that it can go back there after somebody deleted it.
export function usesOf(show, id) {
  const at = l => l.indexOf(id), parts = allParts(show).filter(p => uses(p, id)).map(p => ({ id: p.id, video: p.video === id, song: at(p.songs), photo: p.picture === id ? 0 : at(p.photos), face: p.face === id, own: p.video === id ? p.face : null, way: wayOf(p, id), start: p.start, end: p.end, fadeIn: p.fadeIn, fadeOut: p.fadeOut, photoSeconds: p.photoSeconds }));
  return { parts, beds: show.backgrounds.filter(b => filesOfBed(b).includes(id)).map(b => ({ id: b.id, video: b.video === id, song: at(b.songs), photo: at(b.photos) })), display: show.displays.indexOf(id), current: show.current === id };
}
// An item that got something else meanwhile keeps that.
export function putAgain(show, id, { parts, beds, ...was }) {
  const into = (list, i) => { if (i >= 0 && !list.includes(id)) list.splice(Math.min(i, list.length), 0, id); };
  for (const u of parts) {
    const p = allParts(show).find(p => p.id === u.id); if (p && u.face && p.cover && !p.face && p.video !== id && show.files[id]) p.face = id; if (!p || p.video) continue; const empty = !p.songs.length, still = p.kind === 'photos' ? p.photos : p.picture ? [p.picture] : [];
    if (u.photo >= 0 && show.files[id]?.type === 'video') { if (!still.length) p.picture = id; continue; } if (u.photo >= 0 && filmIn(p, show.files)) continue;
    if (u.video) { if (empty && !still.length) Object.assign(p, { kind: 'video', video: id, start: u.start, end: u.end, fadeIn: u.fadeIn, fadeOut: u.fadeOut, face: p.cover && show.files[u.own] ? u.own : null }); continue; }
    if (u.song >= 0) { songsOf(p, l => into(l, u.song)); if (u.way && !wayOf(p, id) && p.songs.includes(id)) setWay(p, id, u.way); if (empty) Object.assign(p, { start: u.start, end: u.end }); }
    if (u.photo >= 0) { const all = [...still], secs = p.photoSeconds; into(all, u.photo); picturesOf(p, all); if (p.kind === 'photos') p.photoSeconds = secs ?? u.photoSeconds; }
  }
  for (const u of beds) { const b = show.backgrounds.find(b => b.id === u.id); if (!b) continue; if (u.video) { if (!b.video && !b.photos.length) b.video = id; } else { into(b.songs, u.song); if (!b.video) into(b.photos, u.photo); } }
  const place = Number.isInteger(was.display) ? was.display : was.display && !show.display ? 0 : was.display || was.display2 ? show.displays.length : -1; // the version before said yes or no
  if (place >= 0 && show.files[id]) { into(show.displays, place); if (was.current && !show.current) show.current = id; tellDisplays(show); }
}
// Puts other files in a part. The part keeps its name, note and place, and becomes a video, a song or a slideshow, as the files need.
// Returns the files that didn't fit in it.
export function replaceIn(part, files, ids) {
  const of = type => ids.filter(id => files[id]?.type === type), [video, ...videos] = of('video'), songs = of('song'), photos = of('photo');
  if (video) { Object.assign(part, { category: part.category || categoryFor(files[video]), kind: 'video', video, songs: [], photos: [], picture: null, start: 0, end: null, fadeIn: 0 }); return [...videos, ...songs, ...photos]; }
  if (songs.length) { const way = part.songs.length === 1 && songs.length === 1 ? wayOf(part, part.songs[0]) : null; Object.assign(part, { songs, start: 0, end: null }, part.kind === 'video' ? { kind: 'music', video: null, fadeIn: 1, fadeOut: 3 } : {}); if (way) setWay(part, songs[0], way); }
  if (photos.length) { if (songs.length || part.kind === 'photos' || part.kind === 'video') Object.assign(part, { kind: 'photos', photos, picture: null, photoSeconds: null }, part.kind === 'video' ? { video: null, start: 0, end: null } : {}); else picturesOf(part, photos); }
  return [];
}

// A file that is only online, and not on this laptop yet, isn't lost.
const goneIn = (files, missing) => id => !files[id] || missing.has(id) && !files[id].online || isPlaceholder(files[id]);
// Adds files to a part: first where one is missing or only holds a place, then as more songs or photos. Returns the ones that don't fit in it.
export function putIn(part, files, ids, missing = new Set()) {
  const extra = [], gone = goneIn(files, missing), put = (list, id) => { const i = list.findIndex(gone); if (i >= 0) list[i] = id; else if (!list.includes(id)) list.push(id); };
  for (const id of ids) {
    const type = files[id]?.type;
    if (type === 'video' && (part.kind === 'video' || !part.songs.length && !part.photos.length)) Object.assign(part, { category: part.category || categoryFor(files[id]), kind: 'video', video: id, start: 0, end: null }, part.kind === 'video' ? {} : { fadeIn: 0, fadeOut: 1, picture: null });
    else if (type === 'song' && part.kind !== 'video') { if (!part.songs.length || part.songs.some(x => isPlaceholder(files[x]))) { part.start = 0; part.end = null; } songsOf(part, list => put(list, id)); }
    else if (type === 'video' && part.songs.length && !isTube(id)) Object.assign(part, { kind: 'music', photos: [], picture: id, photoSeconds: null }); // songs are in it already: the video goes round without its sound while they play
    else if (type === 'photo' && part.kind !== 'video') { const all = part.kind === 'photos' ? part.photos : part.picture && !filmIn(part, files) ? [part.picture] : []; put(all, id); picturesOf(part, all); }
    else extra.push(id);
  }
  return extra;
}
// Files for a background. It shows photos or one video, never both: the newest kind stays. Returns what had to make way.
export function putInBed(bed, files, ids, missing = new Set()) {
  let out = null; const gone = goneIn(files, missing), put = (list, id) => { if (list.includes(id)) return; const i = list.findIndex(gone); if (i >= 0) list[i] = id; else list.push(id); };
  for (const id of ids) { const type = files[id]?.type;
    if (type === 'song') put(bed.songs, id); else if (type === 'photo') { if (bed.video) out = 'video'; bed.video = null; put(bed.photos, id); } else if (type === 'video' && !isTube(id)) { if (bed.photos.length) out = 'photos'; bed.photos = []; bed.video = id; } }
  return out;
}
// The video that goes round without its sound while the songs of an item play.
export const filmIn = (part, files) => part?.kind === 'music' && files[part.picture]?.type === 'video' ? part.picture : null;
// What the projector shows with a song: nothing, one picture, or a slideshow of more.
export function picturesOf(part, list) {
  const only = endless(part) ? part.songs[0] : null, show = list.length > 1 || !part.songs.length && list.length; if (show) Object.assign(part, { kind: 'photos', photos: list, picture: null }); else Object.assign(part, { kind: 'music', photos: [], picture: list[0] || null, photoSeconds: null });
  if (only && !canLoop(part)) { part.ways = { ...part.ways, [only]: 'endless' }; part.atEnd = ending(part); } tidyWays(part); // the song goes on without an end, also with more photos
}

// ---- turning files into parts ----
export const niceName = (name, most = 80) => /\.yt$/.test(name) ? name.slice(0, -3).trim().slice(0, most) || 'YouTube video' : name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/^\s*\d{1,3}\s*[-. ]+\s*(?=\S)/, '').trim().slice(0, most) || 'New item';
// The name of a file after somebody typed another title. A placeholder stays one, and the ending stays. A number at the beginning would be taken for the place in a folder, so a mark that nobody sees stands behind it.
export function renamed(f, title) {
  const t = title.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim().slice(0, 130); if (!t || t === titleOf(f).replace(/\u2060/g, '')) return f.name;
  return isTube(f) ? `${t}.yt` : `${isPlaceholder(f) ? 'Placeholder ' : ''}${t.replace(/^(\d{1,3})(?=[-. ])/, '$1\u2060')}${f.name.match(/\.[^.\s]{1,5}$/)?.[0] || `.${f.ext}`}`;
}
// One part for each video and each song. All photos added together make one slideshow.
export function partsFrom(files, ids) {
  const made = [];
  for (const id of ids) {
    if (files[id]?.type === 'video') made.push(Object.assign(newPart('video', niceName(files[id].name)), { video: id, category: categoryFor(files[id]) }));
    if (files[id]?.type === 'song') made.push(Object.assign(newPart('music', niceName(files[id].name)), { songs: [id], category: categoryFor(files[id]) }));
  }
  const photos = ids.filter(id => files[id]?.type === 'photo');
  if (photos.length) made.push(Object.assign(newPart('photos', 'Photo slideshow'), { photos, category: categoryFor(files[photos[0]]) }));
  return made;
}

// YouTube requests carry a private laptop-socket key (only laptop tabs get one) and this device's id (the same 'phone' localStorage key as me.js) so Room reuses the existing per-device access switches.
export const ytAccessHeaders = () => {
  const h = {}; try { const k = sessionStorage.getItem('laptopKey'); if (k) h['X-Laptop-Key'] = k; } catch { /* none */ }
  try { const id = localStorage.getItem('phone'); if (id) h['X-Device-Id'] = id; } catch { /* none */ }
  return h;
};
// On a laptop YouTube is always allowed; on a phone it follows the existing Remote control access switch (link.barred from remote-link.js).
export const ytAllowedHere = (phone, link) => !phone || !link?.barred;

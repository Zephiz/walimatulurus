// Changing the show: the order of the run of show, one open item or background with its Save button, and files that come in.
import { LoopMedia, decodeSong, sound } from './loop-player.js';
import { smooth } from './loop.js';
import { allParts, bedOf, bedsInOrder, categoriesOf, categoryFor, categoryNamed, clock, dayTime, displayName, dropCategory, endless, fileCategories, fileSize, filesOfBed, filmIn, goesRound, inCategory, isPlaceholder, isShown, isSung, isTube, jumpsOf, KEYS_MOST, keyText, lists as listsOf, LONG_SONG, mainDisplay, nameParts, nameWith, newBed, newPart, partOf, photoTime, pickId, picturesOf, putIn, putInBed, readClock, runOf, runWith, sameEnd, search, setSilent, setWay, shapeList, silent, songsOf, startOf, titleOf, tracksOf, usedIn, wayOf } from './logic.js';
import { drags, placeIn } from './drag.js';
import { inKey } from './key.js';
import { ahead } from './net.js';
import { ready, through } from './out.js';
import { moved, timeNow } from './late.js';
import { MORE, act, catTag, choices, library, timesNow, waySign } from './screen.js';
import { HERE, onlinePart, thumbOf, tubeThumb } from './store.js';
import { Tube } from './tube.js';
import { dlJobs, downloadTube, ytReplace, beginYtReplace, endYtReplace } from './tubedl.js';
import { $, $$, FACES, ask, askText, bedLine, bedTile, esc, faceFiles, faceOf, fileWords, icon, itemWords, lasts, lever, put, setLever, setSlide, tile, timeCell, timeLine, two, under, wave, words } from './ui.js';

const FILES = { songs: 'audio/*,.mp3,.m4a,.wav,.ogg,.flac', video: 'video/*,.mp4,.mkv', photos: 'image/*', still: 'image/*,video/*,.mp4,.mkv' }; // still: what guests see while songs play
const exact = v => { const t = Math.round(Math.max(0, v) * 10), m = Math.floor(t / 600), s = t % 600; return `${m}:${String(Math.floor(s / 10)).padStart(2, '0')}.${s % 10}`; }; // 4:42.0

export function startEditor(ctx, redraw) {
  const { state, link } = ctx, picker = $('#pick'), form = $('#form');
  let mode = null, was = null, draft = null, keys = {}, choose = null, menu = null, lifting = false, deleting = 0; // draft: the open item, as it will be after Save. keys: the key of a song, changed in it
  const file = id => state.show.files[id], gone = id => !file(id) || state.missing.has(id), back = () => !!draft && 'from' in draft, setMode = to => { mode = to; document.body.dataset.mode = to || 'show'; if (to === 'arrange') state.begin(); if (!to) state.end(); };
  const changed = () => !!draft && (JSON.stringify(draft) !== JSON.stringify(was) || Object.entries(keys).some(([id, k]) => file(id) && k !== (file(id).key || 0)));
  const at = () => state.show.parts.findIndex(p => p.id === draft?.id);
  // A background is changed in the same form as an item. Its songs stand where the songs of an item stand, and so does its video when there are none.
  const asItem = b => heads({ ...newPart('music', b.name), ...structuredClone(b) }), heads = p => Object.assign(p, { kind: p.video && !p.songs.length ? 'video' : 'music' }), asBed = p => ({ id: p.id, name: p.name, from: p.from, songs: p.songs, photos: p.photos, video: p.video, volume: p.volume });
  // A new one begins at the item after the last one that has a background of its own.
  function another() { const { parts, backgrounds } = state.show, b = newBed(''), taken = new Set(backgrounds.map(x => x.name)); let n = backgrounds.length + 1; while (taken.has(`Background ${n}`)) n++; b.name = `Background ${n}`; b.from = backgrounds.length ? parts[(bedsInOrder(state.show).at(-1)?.at ?? -1) + 1]?.id ?? null : null; return b; }
  let home = null; // the event in which the open item is
  let putBackAt = 0; // a double press puts back one item, not the one before it too
  let naming = null; // the category that the open item had, while a new one is typed
  let facing = false; // the pictures and videos to choose a display from are open
  // A file for the open item is chosen in the lists. goal: which kinds it can be, and the song or video that it takes the place of.
  let goal = null; const LIST = { song: 'music', video: 'videos', photo: 'photos' }, swaps = () => goal?.replace !== undefined;
  function fromLists(types, replace) { stopListening(); facing = false; goal = { types, replace, cat: library.cat }; library.cat = ''; ctx.openTab(LIST[types[0]]); }
  function toItem() { if (library.day) return; ctx.openTab('day'); }
  function goalOff() { if (!goal) return; library.cat = goal.cat; goal = null; }
  // What a press on a file in the lists does for the open item: take the place of another one, go into it, or nothing when it is there already.
  const has = id => mode === 'edit' && !!draft && used(draft).includes(id), takes = f => has(f.id) ? 'has' : isTube(f) && !webs() ? '' : !swaps() ? draft.video && !back() && f.type === 'video' ? 'swap' : 'add' : goal.types.includes(f.type) ? 'swap' : ''; // an item holds many songs or one video
  // Can a video of YouTube go into what is open? It needs an item of its own.
  const webs = () => mode !== 'edit' || !back() && (swaps() ? goal.types.includes('video') : !draft.songs.length && !draft.photos.length);
  let hint = null; // { at, text }: one line inside the open item, at the place where it belongs

  // ---- going in and out ----
  // first: the file on which + was pressed. A new item opens with it, and nothing is in the tentative before Save.
  async function open(id, first = null) {
    const stood = mode; if (state.locked || !await leave()) return; const bed = id === 'bed' ? another() : bedOf(state.show, id), part = bed ? asItem(bed) : id ? state.part(id) : { ...newPart('music', ''), category: first && categoryFor(file(first)) || library.cat }; if (!part) return; naming = null; facing = false; home = runOf(state.show).id;
    if (stood !== 'edit') from = scrollY; library.day = true; was = structuredClone(part); draft = structuredClone(part); cuts = { start: {}, end: {} }; loopedFrom = null; if (first) { putThem(draft, [first], 'draft', false); early = performance.now() + 400; } keys = {}; cut.last = ''; hint = null; setMode('edit'); build(); redraw(); $('#runBox').scrollTop = 0; if (ctx.phone) scrollTo(0, 0); if (!id && !first) $('#fName').focus();
  }
  // False when somebody wants to stay. Nothing that was typed is ever lost without a question.
  async function leave(to = null) {
    if (mode !== 'edit') { setMode(to); return true; }
    document.activeElement?.blur?.(); if (changed() && state.locked) { if (await ask('The show is locked, so this can’t be saved', [['no', 'Leave without saving'], ['stay', 'Keep it open']]) !== 'no') return false; } else if (changed()) { const said = await ask(`Save ${draft.name ? `“${draft.name}”` : 'this item'}?`, [['save', 'Save', 'go'], ['no', 'Don’t save'], ['stay', 'Keep editing']]); if (said === 'save') return save(to); if (said !== 'no') return false; }
    close(to); return true;
  }
  let from = 0, early = 0; // from: where the page of a phone was. early: a double press on + is one press, so the second one does nothing in the form
  function close(to) { endYtReplace(); if (goal && !library.day) { library.day = true; library.query = $('#search').value = ''; $('#noSearch').hidden = true; } goalOff(); stopListening(); closeMenu(); choosing(false); noWeb(); const id = draft?.id; draft = was = null; form.innerHTML = ''; setMode(to); redraw(); if (ctx.phone && to) scrollTo(0, from); if (to && id) show(id); }
  function save(to = 'arrange') {
    if (state.locked) return false; if (hint?.at === 'fOops' && !hint.read && Date.now() - hint.made < 800) { hint.read = true; return false; } // this very press changed a time in another way than it was typed: that is read first
    for (const c of coming) if (c.draft === draft) c.saved = draft.id; // a file for it is still coming in, and goes into it then
    if (back()) { draft.name = draft.name.trim() || 'Background'; const { id } = draft, now = () => { const b = bedOf(state.show, id); return b && asItem(b); }, theirs = now(); state.quietly(() => state.saveBed(asBed(was), asBed(draft))); state.clash = clash(theirs, now()); close(to); show(id); return true; }
    draft.name = draft.name.trim() || autoName(draft); draft.note = draft.note?.trim() ?? draft.note; limit(draft); const theirs = structuredClone(state.part(draft.id)); const old = !!runWith(state.show, draft.id); state.quietly(() => state.savePart(was, draft, home, timesNow(ctx))); if (!old && state.part(draft.id)) state.noteAdded([state.part(draft.id)]); state.clash = clash(theirs, state.part(draft.id)); for (const [id, k] of Object.entries(keys)) if (file(id) && k !== (file(id).key || 0)) state.setKey(id, k); const { id } = draft; close(to); show(id); return true;
  }
  // What two people changed in the same item. Some things go together, such as a song and its Start and End, so what was lost is what isn't in the item now.
  const NAMES = { name: 'the name', note: 'the note', category: 'the category', time: 'the planned time', songs: 'the songs', video: 'the video', photos: 'the photos', picture: 'the picture', start: 'the start', end: 'the end', volume: 'the volume', fadeIn: 'the fade in', fadeOut: 'the fade out', atEnd: 'the ending', silent: 'the switch “No background music”', ways: 'Loop', cover: 'the display', face: 'the display', fill: 'the switch “Lyrics fill the other screens”', from: 'where it starts' };
  const clash = (theirs, now) => {
    if (!theirs || !now) return null; const s = JSON.stringify, all = Object.keys(NAMES), names = keys => { const l = [...new Set(keys.map(k => NAMES[k]))]; return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]; };
    const changed = all.filter(k => s(theirs[k]) !== s(was[k])); if (!changed.length) return null; const missing = (of, k) => k === 'ways' ? Object.keys({ ...was.ways, ...of.ways }).some(id => of.ways?.[id] !== was.ways?.[id] && now.ways?.[id] !== of.ways?.[id]) : s(now[k]) !== s(of[k]), lost = changed.filter(k => missing(theirs, k)), mine = all.filter(k => s(draft[k]) !== s(was[k]) && missing(draft, k)); // each song has its own way
    return mine.length ? `<b>${esc(draft.name)}</b>: someone else put another file in it at the same time, so your change of ${names(mine)} isn’t saved.` : lost.length ? `<b>${esc(draft.name)}</b>: someone else changed ${names(lost)} at the same time. Yours is saved.` : null;
  };
  const autoName = p => { const f = file(tracksOf(p)[0]); return f ? fileWords(f).title : p.photos.length ? 'Photos' : 'New item'; };
  function show(id) { const at = () => $('#runBox').querySelector(`[data-row="${CSS.escape(id)}"]`); requestAnimationFrame(() => { if (!at() && library.day) ctx.noSearch(); at()?.scrollIntoView({ block: 'nearest' }); }); } // a new item isn't among the ones that were searched
  async function arrange() { if (await leave('arrange')) redraw(); }

  // ---- the list, while it is being changed ----
  function rows(v, hits) {
    const { files, parts, bad, live } = v, times = timesNow(ctx); drawBeds();
    return parts.map((p, i) => { if (hits && !hits.has(p.id)) return ''; const wrong = bad.get(p.id), on = live && ctx.s.currentId === p.id;
      return `<li class="row${on ? ' live' : ''}" data-row="${p.id}"><span class="grip" title="Drag to move">${icon('grip')}</span><span class="no">${on ? icon('bars') : two(i + 1)}</span>${tile(p, files, mainDisplay(state.show))}<span class="words"><button class="pick" data-open="${p.id}">${esc(p.name)}</button><small><b class="phoneOnly" style="display:inline">${two(i + 1)} · ${p.category ? `<span class="a">${esc(p.category)}</span> · ` : ''}${p.time ? `${timeLine(p, times, true)} · ` : ''}</b>${wrong ? `<span class="bad">${icon('warn')} ${esc(wrong)}</span>` : `${[lasts(p, files), placed(p) ? '<span class="tag">Placeholder</span>' : '', esc(under(p, files, false))].filter(Boolean).join(' · ')}`}</small></span>${catTag(p.category)}<time>${timeCell(p, times)}</time><button class="square bare" data-open="${p.id}" aria-label="Edit ${esc(p.name)}">${icon('pencil')}</button><button class="square bare cut" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}">${icon('bin')}</button></li>`; }).join('') || '<li class="empty"><b>No items yet</b></li>';
  }
  const used = p => [p.video, p.picture, p.kind === 'video' && p.face, ...p.songs, ...p.photos].filter(Boolean), placed = p => used(p).some(id => isPlaceholder(file(id)));
  function drawBeds() {
    const { show } = state, all = bedsInOrder(show); put($('#beds'), `<div class="title"><h3>Backgrounds</h3><button class="little" data-edit="addBed">${icon('plus')}Background</button></div><div class="rows">${all.map(({ bed: b, at }) => { const lost = filesOfBed(b).some(gone), same = all.find(x => x.at === at && x.bed !== b)?.bed;
      return `<div class="row fixed" data-row="${b.id}">${bedTile(b, show.files)}<span class="words"><button class="pick" data-open="${b.id}">${esc(b.name)}</button><small>From ${two(at + 1)} · ${lost ? `<span class="bad">${icon('warn')} A file is missing</span>` : same ? `<span class="bad">${icon('warn')} “${esc(same.name)}” starts there too</span>` : bedLine(b) || `<span class="bad">${icon('warn')} Empty</span>`}</small></span><span></span><button class="square bare" data-open="${b.id}" aria-label="Edit ${esc(b.name)}">${icon('pencil')}</button></div>`; }).join('')}</div>`);
  }

  // ---- the songs of a background ----
  // They stand in short lines, because there can be many. They are chosen in one list of all songs, with a tick, and that list has the search and the categories of the lists.
  let before = ''; const PLAYLIST = 'Playlist';
  function choosing(on) {
    if (!!on === library.choose) return; library.choose = !!on; document.body.toggleAttribute('data-choose', !!on); library.query = $('#search').value = ''; $('#noSearch').hidden = true;
    if (on) { stopListening(); before = library.cat; library.cat = songsIn(PLAYLIST).length ? PLAYLIST : ''; } else library.cat = before;
    if (mode === 'edit') { redraw(); $('#runBox').scrollTop = 0; if (ctx.phone) scrollTo(0, Math.min(scrollY, $('#run').getBoundingClientRect().top + scrollY)); }
  }
  const songsIn = cat => listsOf(state.show).music.filter(f => !cat || inCategory(fileCategories(state.show, f), cat)), byName = (a, b) => fileWords(a).title.localeCompare(fileWords(b).title, undefined, { numeric: true, sensitivity: 'base' });
  const shown = () => { const all = songsIn(library.cat), q = library.query.trim(); return (q ? search(state.show, all, q) : all).toSorted(byName); };
  const songLine = f => { const w = fileWords(f); return `<span class="sWords"><b>${esc(w.title)}</b><small>${isPlaceholder(f) ? '<span class="tag">Placeholder</span>' : esc(w.more)}</small></span><span class="n">${w.length}</span>`; }, tickBox = on => `<span class="box${on ? ' on' : ''}">${icon('tick')}</span>`;
  function drawSongs(p) {
    const n = p.songs.length, min = Math.max(1, Math.round(p.songs.reduce((a, id) => a + (file(id)?.duration || 0), 0) / 60)), count = n ? `<b>${n} ${n === 1 ? 'song' : 'songs'}</b><small>${min} min</small>` : `<b>${library.choose ? 'No song yet' : 'Songs'}</b>`;
    if (!library.choose) { put($('#sHead'), `${count}<span class="gap"></span><button class="key mint" data-songs="open">${icon('plus')}Choose songs</button>`); return put($('#sRows'), p.songs.map((id, k) => `<div class="sRow${gone(id) ? ' bad' : ''}" data-item="${k}">${n > 1 ? `<span class="grip" title="Drag to move">${icon('grip')}</span>` : ''}${file(id) ? songLine(file(id)) : '<span class="sWords"><b>The file</b></span>'}${gone(id) ? `<span class="bad">${icon('warn')} Missing</span>` : ''}<button class="square bare" data-cutsong="${k}" aria-label="Remove ${esc(file(id) ? fileWords(file(id)).title : 'this file')}">${icon('close')}</button></div>`).join('')); }
    const list = shown(), q = library.query.trim(), every = list.length > 0 && list.every(f => p.songs.includes(f.id));
    put($('#runBar'), `<h2>Choose songs</h2><span class="gap"></span><button class="key" id="addFiles">${icon('plus')}Files</button><button class="key go" data-songs="done">Done</button>`);
    put($('#sHead'), `${count}<span class="gap"></span>${list.length ? `<button class="tickall" data-songs="${every ? 'none' : 'all'}" role="checkbox" aria-checked="${every}">Tick all${tickBox(every)}</button>` : ''}`);
    put($('#sRows'), list.map(f => { const on = p.songs.includes(f.id); return `<button class="sRow${on ? ' on' : ''}" role="checkbox" aria-checked="${on}" data-tick="${f.id}">${songLine(f)}${tickBox(on)}</button>`; }).join('') || `<p class="nothing">${q ? `Nothing found for “${esc(q)}”` : library.cat ? `Nothing in ${esc(library.cat)}` : 'No music yet'}</p>`);
  }
  function songPress(what) {
    if (what === 'open' || what === 'done') return choosing(what === 'open'); const ids = shown().map(f => f.id); change(p => { p.songs = what === 'all' ? [...new Set([...p.songs, ...ids])] : p.songs.filter(id => !ids.includes(id)); });
  }

  // ---- one open item ----
  const field = (id, name, value, more = '') => `<label><span class="lab">${name}</span><input class="text" id="${id}" value="${esc(value)}" autocomplete="off" ${more}></label>`;
  function build() {
    noWeb(); const b = back(); form.innerHTML = `<div class="${b ? 'two' : 'trio'}">${field('fName', b ? 'Name' : 'Item name', draft.name, `maxlength="${b ? 40 : 80}" spellcheck="false" enterkeyhint="done"`)}${b ? `<label><span class="lab">Starts at item</span><select class="text" id="fFrom"></select></label>` : `<label id="fCatBox"></label>` + field('fTime', 'Planned time', draft.time || '', 'type="time"')}</div><p class="hint" id="fTwice" hidden></p>
      <div id="fTop"><div class="pics" id="fPics" data-sort="photos"></div><div id="fAdd"></div></div>${b ? '' : `<div class="shots pick" id="fFaces" hidden></div>${lever('fFill', `${icon('full')}<span>Lyrics fill the other screens</span>`, draft.fill)}`}${b ? '<div class="songs" id="sBox"><div class="songsHead" id="sHead"></div><div id="sRows" data-sort="songs"></div></div>' : ''}<div class="song" id="fSong"><div class="film" id="fFilm" hidden></div><div id="fTracks" data-sort="songs"></div><div class="waves" id="fWave" hidden><div id="fShape"></div>${b ? '' : ['start', 'end'].map(k => `<div class="handle" data-handle="${k}" tabindex="0" role="slider" aria-label="${k === 'start' ? 'Start' : 'End'}"></div>`).join('')}<div class="at" hidden></div></div>
        <div class="across wrap" id="fPlay" hidden><button class="play" id="listen"></button><span class="n" id="fAt"></span>${b ? '' : `<button class="key" id="fThumb" hidden>${icon('photos')}<span>Use as thumbnail</span></button>`}</div>${b ? '' : '<div id="fLoop"></div>'}</div><p class="hint" id="fSwap" hidden></p>
      ${b ? '' : '<div class="four" id="fCut"></div><p class="hint" id="fOops" hidden></p>'}<div class="across" id="fVol"><b>Volume</b><input type="range" id="eVol" min="0" max="100" step="1" aria-label="Volume of this ${b ? 'background' : 'item'}"><output id="fLoud"></output></div>${b ? '' : `
      ${lever('fRepeat', '', goesRound(draft))}${lever('fQuiet', `${icon('muted')}<span>No background music</span>`, silent(draft))}<label><span class="lab">Note</span><textarea class="text" id="fNote" rows="2" maxlength="200" autocomplete="off">${esc(draft.note)}</textarea></label>`}`;
    fill();
  }
  // Only the pieces that changed are written again, so nobody loses a field while typing, and a video keeps playing.
  function fill() {
    if (mode !== 'edit') return; if (goal && library.day) goalOff(); const p = draft, files = state.show.files, tracks = tracksOf(p), lost = tracks.some(gone), ready = tracks.length > 0 && !lost, i = at(), video = p.kind === 'video', b = back(), there = b ? !!bedOf(state.show, p.id) : i >= 0;
    if (swaps()) put($('#runBar'), `<h2>Replace “${esc(file(tracksOf(p)[goal.replace]) ? fileWords(file(tracksOf(p)[goal.replace])).title : 'the file')}”</h2><span class="gap"></span><button class="square bare" data-edit="noSwap" aria-label="Back without replacing">${icon('close')}</button>`); else put($('#runBar'), `<h2>${b ? there ? 'Background' : 'New background' : i < 0 ? runWith(state.show, p.id) ? 'Edit item' : 'New item' : `Edit item ${two(i + 1)}`}</h2><span class="gap"></span>${!there ? '' : `<button class="square bare" data-edit="remove" aria-label="Remove this ${b ? 'background' : 'item'}">${icon('bin')}</button>`}<button class="square bare" data-edit="back" aria-label="Close without saving">${icon('close')}</button><button class="key go" data-edit="save"${(changed() || !there && b) && !state.locked ? '' : ' disabled'}>Save</button>`);
    if (b) { drawSongs(p); if (library.choose) return drawNews(); }
    $('#fSong').hidden = !tracks.length || b && !video; put($('#fTracks'), tracks.map((id, k) => { const f = files[id], w = f && fileWords(f), n = keyFor(id);
      return `<div class="track${gone(id) ? ' bad' : ''}" data-item="${k}">${tracks.length > 1 ? `<span class="grip" title="Drag to move">${icon('grip')}</span>` : ''}<span class="tile">${icon(gone(id) ? 'warn' : video ? 'video' : 'music')}${video && f && thumbOf(f) ? `<img src="${esc(thumbOf(f))}" alt="">` : ''}</span><span class="words"><b>${esc(w ? w.title : 'The file')}</b><small>${gone(id) ? 'Missing' : [isPlaceholder(f) ? '<span class="tag">Placeholder</span>' : '', esc(w.more), tracks.length > 1 ? w.length : '', n ? `Key ${keyText(n)}` : ''].filter(Boolean).join(' · ')}</small></span>${video || b || gone(id) ? '' : wayKey(k, wayOf(p, id), w.title)}<button class="square bare" data-more="${k}" aria-label="More for ${esc(w?.title || 'this file')}" aria-haspopup="menu">${icon('dots')}</button></div>`; }).join(''));
    drawFilm(video && ready ? p.video : null); $('#fWave').hidden = !ready || b && !shape(); $('#fPlay').hidden = !ready; drawWave(); drawListen(); if (!b) { $('#fThumb').hidden = !video || isTube(p.video); $('#fThumb').disabled = state.locked; }
    if (!b) {
      const ever = endless(p), round = goesRound(p), loops = ready ? p.songs.filter(id => wayOf(p, id) === 'endless') : []; put($('#fLoop'), loops.map(id => loopLine(p, id)).join('')); $('#fLoop').hidden = !loops.length;
      $('#fName').placeholder = tracks.length || p.photos.length ? autoName(p) : ''; const again = $('#fRepeat'); again.hidden = ever || !tracks.length; setLever(again, round); if (tracks.length) { const word = itemWords(p, tracks.length)[1]; if (again.word !== word) { again.word = word; again.innerHTML = `${icon('repeat')}<span>${word}</span><b></b>`; } } setLever($('#fQuiet'), silent(p)); $('#fFill').hidden = !video; setLever($('#fFill'), p.fill);
      sorts(p); $('#fCut').hidden = !ready && !p.photos.length; cut(p, tracks, ready); $('#fVol').hidden = !tracks.length;
    } else starts(p);
    setSlide($('#eVol'), Math.round(p.volume * 100)); words($('#fLoud'), `${$('#eVol').value}%`);
    const main = mainDisplay(state.show), pics = video && !b ? p.cover && (p.face || main) ? [p.face || main] : [] : video ? [] : b ? [p.video, ...p.photos].filter(Boolean) : p.kind === 'photos' ? p.photos : p.picture ? [p.picture] : [], lent = !b && !video && !pics.length && tracks.length && file(main), named = id => b || !state.show.displays.includes(id) ? '' : `<span>${video && !p.face ? 'Display' : displayName(state.show, id)}</span>`; const dark = video && !b && p.cover && !pics.length; $('#fPics').hidden = !pics.length && !lent && !dark; $('#fTop').classList.toggle('many', pics.length > 1);
    put($('#fPics'), lent ? `<div class="photo lent"><img src="${esc(thumbOf(lent))}" alt="" draggable="false"><span>Display</span></div>` : dark ? `<div class="photo lent"><span>Guests see black</span><button data-drop="0" aria-label="Show guests the video">${icon('close')}</button></div>` : pics.map((id, k) => `<div class="photo${named(id) ? ' lent' : ''}" data-item="${k}">${gone(id) ? 'Missing' : `<img src="${esc(thumbOf(file(id)))}" alt="" draggable="false">`}${named(id)}${file(id)?.type === 'video' ? icon('video') : ''}${pics.length > 1 ? `<span class="grip" title="Drag to move">${icon('grip')}</span>` : ''}<button data-drop="${k}" aria-label="Remove this ${file(id)?.type === 'video' ? 'video' : 'picture'}">${icon('close')}</button></div>`).join(''));
    for (const el of $$('.hint', form)) { el.hidden = hint?.at !== el.id; if (el.hidden) continue; put(el, `${icon('warn')}<span>${esc(hint.text)}</span>`); if (!hint.seen) { hint.seen = true; requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); } }
    const none = !tracks.length && !pics.length, key = (kind, name) => `<button class="key" data-add="${kind}" aria-haspopup="menu">${icon('plus')}${name}</button>`;
    put($('#fAdd'), b ? key('photos', 'Photo') + key('video', 'Video') : `${video ? '' : key('songs', 'Song')}${none ? key('video', 'Video') : ''}${tracks.length ? `<button class="key" data-add="still" aria-expanded="${facing}">${icon(facing ? 'close' : 'plus')}Display</button>` : key('photos', 'Picture')}`); $('#fAdd').className = none && !b ? 'three' : video && !b ? 'one' : 'two'; if (!b) faces(p, tracks.length ? [p.video, ...pics] : null); drawNews();
  }
  // What the display of this item can be: a file, one of those in Settings, or a picture or a video from the library. out: what isn't offered
  const faceable = out => ({ mine: state.show.displays.filter(id => !out.includes(id)), files: faceFiles(state.show, [...state.show.displays, ...out]) });
  function faces(p, out) {
    const el = $('#fFaces'), { mine, files } = faceable(out || []), open = facing && !!out; el.dataset.any = mine.length + files.length ? 'yes' : 'no'; el.hidden = !open; if (!open) return put(el, ''); const one = (f, name) => `<button class="shot" data-asface="${f.id}" title="${esc(titleOf(f))}">${faceOf(f)}<small>${esc(name)}</small></button>`;
    put(el, `<button class="shot add" data-add="faceFile">${icon('plus')}<small>File</small></button>${mine.map(id => one(file(id), displayName(state.show, id))).join('')}${files.map(f => one(f, titleOf(f))).join('')}`);
  }
  // Loop: this song goes on until somebody presses next. The same as the button under the line, but it counts every time.
  const wayKey = (k, way, title) => `<button class="square way${way ? ' lit' : ''}" data-songway="${k}" aria-pressed="${!!way}" aria-label="${esc(`Loop: ${title}`)}" title="Loop">${waySign(way)}</button>`;
  // The item at which a background begins. The list stays as it is while somebody is choosing in it.
  function starts(p) {
    const el = $('#fFrom'), { parts, backgrounds } = state.show, html = parts.map((x, i) => `<option value="${i ? x.id : ''}">${two(i + 1)} · ${esc(x.name)}</option>`).join('') || '<option value="">The beginning</option>'; if (el.contains(document.activeElement)) return; put(el, html); const at = b => Math.max(0, startOf(state.show, b)); el.value = at(p) ? p.from : '';
    const same = backgrounds.find(b => b.id !== p.id && at(b) === at(p)), t = $('#fTwice'); if (same && (!hint || hint.at === 'fTwice')) hint = { at: 'fTwice', seen: true, text: `“${same.name}” starts there too. Only one of them comes by itself.` }; else if (!same && hint?.at === 'fTwice') { hint = null; t.hidden = true; }
  }
  // The category, and a field for the name of a new one.
  function sorts(p) {
    const box = $('#fCatBox'); if (naming !== null) { if (!$('#fNew')) { box.kept = null; box.innerHTML = '<span class="lab">Category</span><input class="text" id="fNew" maxlength="40" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="New category">'; $('#fNew').focus(); } return; }
    if ($('#fCat')?.contains(document.activeElement)) return; const all = categoriesOf(state.show); if (p.category && !all.includes(p.category)) all.push(p.category); put(box, `<span class="lab">Category</span><select class="text" id="fCat">${choices(all, 'None')}${MORE(all)}</select>`); $('#fCat').value = p.category;
  }
  // Start, End and the fades. A field that somebody is typing in stays as it is.
  function cut(p, tracks, ready) {
    const several = tracks.length > 1, list = [...(ready ? [['start', several ? 'Start, first song' : 'Start', exact(p.start)], ['end', several ? 'End, last song' : 'End', exact(p.end ?? file(tracks.at(-1)).duration)], ['fadeIn', 'Fade in', `${p.fadeIn} s`], ['fadeOut', 'Fade out', `${p.fadeOut} s`]] : []), ...(p.photos.length > 1 ? [['photoSeconds', p.photoSeconds ? 'Each photo' : 'Each photo, fits the music', `${Math.round(photoTime(p, state.show.files))} s`]] : [])], html = list.map(([k, name]) => k + name).join();
    if (html !== cut.last) { cut.last = html; $('#fCut').innerHTML = list.map(([k, name, v]) => field(`e-${k}`, name, v, `data-cut="${k}" enterkeyhint="done"`)).join(''); } for (const [k, , v] of list) { const el = $(`#e-${k}`); if (el !== document.activeElement && el.value !== v) el.value = v; }
  }
  const keyFor = id => keys[id] ?? (file(id)?.key || 0);
  // What was found in an endless song, in words, and a button to hear it. Start belongs to the first song and End to the last one.
  const spanOf = (p, id) => ({ from: p.songs[0] === id ? p.start : 0, to: p.songs.at(-1) === id ? p.end : null });
  function loopLine(p, id) {
    const { from, to } = spanOf(p, id), loop = (file(id).jumps || file(id).turns) && jumpsOf(file(id), state.show, { from, to }), n = smooth(loop?.filter(j => j[1] >= from && j[0] + j[2] <= (to ?? Infinity))), name = p.songs.length > 1 ? `${esc(fileWords(file(id)).title)}: ` : '', line = (text, more = '') => `<div class="across wrap"><span class="loop">${name}${text}</span>${more}</div>`;
    if (file(id).duration > LONG_SONG) return line(`${name ? 'longer' : 'Longer'} than 15 minutes, so it starts again at its end`); if (!loop) return line(state.deaf.has(id) ? 'It can’t loop without a gap, so it repeats' : changed() && !state.show.parts.some(x => x.id === p.id && wayOf(x, id) === 'endless') ? 'Save it, then the places to loop are found' : 'Looking for places to loop…');
    return line(n ? `${n === 1 ? '1 place' : `${n} places`} found to loop` : 'Its end blends into its start', `<button class="little join" data-join="${id}">${join?.id === id ? `${icon('stop')}Stop` : `${icon('endless')}Hear the loop`}</button>`);
  }
  function limit(p) {
    const list = tracksOf(p), a = file(list[0])?.duration || 0, b = file(list.at(-1))?.duration || 0, one = list.length === 1; p.start = Math.max(0, Math.min(p.start, Math.max(0, a - 1)));
    if (p.end !== null) { p.end = Math.max(one ? p.start + 1 : 1, Math.min(b, p.end)); if (p.end >= b - 0.05) p.end = null; } p.fadeIn = Math.max(0, Math.min(15, p.fadeIn)); p.fadeOut = Math.max(0, Math.min(15, p.fadeOut)); if (p.photoSeconds) p.photoSeconds = Math.max(2, Math.min(120, p.photoSeconds));
  }
  // A song that comes back to its place in the open item gets its Start or End again. cuts: those that went with it. loopedFrom: what an item with one song did at its end before its Loop was pressed.
  let cuts = { start: {}, end: {} }, loopedFrom = null; const ends = p => [p.songs[0], p.songs.at(-1)];
  const change = fn => { if (!draft) return; hint = null; const { start, end } = draft, [first, last] = ends(draft); fn(draft); if (!back()) sameEnd(draft); if (back()) heads(draft); else if (draft.kind !== 'video') {
    const [a, z] = ends(draft); if (a !== first) { if (first) cuts.start[first] = start; if (cuts.start[a] && !draft.start) draft.start = cuts.start[a]; } if (z !== last) { if (last) cuts.end[last] = end; if (cuts.end[z] && !draft.end) draft.end = cuts.end[z]; }
    if (draft.songs.length === 1 && draft.end && draft.end < draft.start + 1) { if (draft.end !== end) draft.end = null; else draft.start = 0; } // the other one was changed meanwhile
  } fill(); };

  // ---- the shape of the sound, with Start and End on it ----
  function lineOf(p) { let sum = 0; const spans = tracksOf(p).map(id => { const s = { id, at: sum, d: file(id)?.duration || 0 }; sum += s.d; return s; }); return { spans, total: sum || 1, last: spans.at(-1) }; }
  function shape() { const { spans, total } = lineOf(draft), out = []; for (const s of spans) { const all = shapeList(file(s.id)?.shape), n = Math.max(1, Math.round(s.d / total * 192)); if (!all) state.findShapes(s.id); for (let i = 0; i < n; i++) out.push(all ? all[Math.floor(i / n * all.length)] : 0); } return spans.some(s => file(s.id)?.shape) ? out : null; }
  function drawWave() {
    const w = $('#fWave'); if (!w || w.hidden) return; const p = draft, { spans, total, last } = lineOf(p), from = p.start / total, to = (last.at + (p.end ?? last.d)) / total, media = ear?.el || join?.media, now = media && spans[(ear || join).index], place = now ? (now.at + Math.min(now.d, media.currentTime)) / total : -1;
    put($('#fShape'), wave(shape() || Array(192).fill(0), { bars: ctx.phone ? 56 : 96, p: place, from, to })); for (const h of $$('.handle', w)) { const start = h.dataset.handle === 'start'; h.style.left = `${(start ? from : to) * 100}%`; h.setAttribute('aria-valuetext', exact(start ? p.start : p.end ?? last.d)); }
    const line = $('.at', w); line.hidden = place < 0; line.style.left = `${place * 100}%`;
  }

  // ---- listening here, before the show ----
  const song = through(new Audio()), { ears } = ctx, allowed = async () => { const tube = draft?.kind === 'video' && isTube(draft.video), said = await ears.may(tube, tube); hushed = said === 'silent'; return said; }; let hushed = false, ear = null, url = null, join = null, joinTurn = 0; // ear: { el, index }
  const tuning = {}, tune = (el, id) => inKey(tuning, el, keyFor(id));
  // On a phone that plays by itself, the two would be heard at once.
  const hush = () => { if (ctx.own && ctx.s) ctx.say('park'); };
  const loud = p => p.volume * ('from' in p && ctx.s && !ears.alone ? 1 : ears.loud); // in the guests' speakers as loud as it will be in the show, where the top slider doesn't count for a background
  function stopJoin() { if (!join) return; clearInterval(join.timer); const m = join.media; join = null; if (m) { m.volume = 0; setTimeout(() => m.close(), 120); } }
  function stopListening() { stopJoin(); if (ear) { ear.el.pause(); clearInterval(ear.timer); ear = null; } if (mode === 'edit') { drawListen(); drawWave(); } }
  async function hearLoop(id) {
    const p = draft, mine = { id, index: p.songs.indexOf(id) }, now = () => spanOf(p, id), first = now(); stopListening(); ears.stop(); hush(); join = mine; fill();
    try {
      const heard = await decodeSong(await state.bytes(id)); if (join !== mine) return; const media = new LoopMedia(heard, jumpsOf(file(id), state.show, first), { from: first.from, to: first.to ?? heard.duration }), all = media.jumps, jump = all[joinTurn++ % all.length]; media.jumps = [jump]; media.volume = loud(p); media.currentTime = Math.max(first.from, jump[0] - 4); Object.assign(mine, { media, ...first });
      if (!await tune(media, id) || !await ready(sound())) throw new Error('No sound output'); await media.play(); if (join !== mine) return; media.jumps = all; // it starts just before a jump, and then goes on like in the show, until Stop
      mine.timer = setInterval(() => { if (draft !== p || p.songs[mine.index] !== id || wayOf(p, id) !== 'endless') return stopListening(); const { from, to } = now(); if (media.volume !== loud(p)) media.volume = loud(p); if (!held && (from !== mine.from || to !== mine.to)) { const sec = media.currentTime; Object.assign(mine, { from, to }); media.from = from; media.to = to ?? heard.duration; media.setJumps(jumpsOf(file(id), state.show, { from, to })); media.currentTime = sec >= media.from && sec < media.to - 1 ? sec : media.from; } drawWave(); drawListen(); }, 200);
    } catch (error) { console.warn(error); if (join === mine) stopJoin(); } if (mode === 'edit') fill();
  }
  async function listen(from = draft.start, nth = 0) {
    const p = draft; stopListening(); ears.stop(); hush(); const el = p.kind === 'video' ? web || $('#fFilm video') : song; if (!el) return; if (el === web) web.muted = hushed; const mine = ear = { el, index: nth, list: [...tracksOf(p)], busy: true };
    const start = async (index, sec) => {
      mine.index = index; mine.busy = true; const id = mine.list[index]; if (el === song || !el.src) { if (el.held !== id) { const at = await state.source(id); if (ear !== mine) return; if (!at) return stopListening(); if (el === song) { if (url) URL.revokeObjectURL(url); url = at; } el.src = at; el.held = id; } }
      el.currentTime = sec; el.volume = loud(p); if (!await tune(el, id) || !await ready(el)) return ear === mine && stopListening(); if (ear === mine) await el.play().catch(error => { if (ear !== mine) return; stopListening(); if (el === web && el.error) noWeb(); if (error.says) { hint = { at: 'fSwap', text: error.says }; fill(); } }); mine.busy = false;
    };
    let begin = p.start; mine.timer = setInterval(() => {
      if (ear !== mine) return; const list = tracksOf(p); if (draft !== p || list[mine.index] !== mine.list[mine.index]) return stopListening(); const lastOne = mine.index === list.length - 1, end = lastOne && p.end ? p.end : Infinity; el.volume = loud(p); if (!mine.index && !held && p.start !== begin) { begin = p.start; if (el.currentTime < begin) el.currentTime = begin; }
      if (!mine.busy && (el.ended || el.currentTime >= end)) { if (wayOf(p, mine.list[mine.index])) start(mine.index, mine.index ? 0 : p.start); else if (!lastOne) { mine.list = [...list]; start(mine.index + 1, 0); } else if (goesRound(p)) start(0, p.start); else stopListening(); } drawWave(); drawListen();
    }, 200); drawListen(); await start(nth, from);
  }
  // The picture that the video shows here now. It is saved at once, for every place where this video is used.
  async function useThumb() {
    const b = $('#fThumb'), el = $('#fFilm video'), id = el?.held; if (!id || b.busy) return; b.busy = true;
    try {
      if (el.readyState < 2 || el.seeking) await new Promise((ok, fail) => { const end = setTimeout(() => fail(new Error('late')), 10000), go = () => { if (el.readyState < 2 || el.seeking) return; clearTimeout(end); ok(); }; for (const k of ['loadeddata', 'seeked', 'canplay']) el.addEventListener(k, go); el.preload = 'auto'; if (!el.seeking) el.currentTime += 0.01; }); // a phone may wait with the picture
      await state.setThumb(id, el); if (hint?.at === 'fSwap') hint = null; b.firstElementChild.outerHTML = icon('tick'); setTimeout(() => { if (b.isConnected) b.firstElementChild.outerHTML = icon('photos'); }, 2000);
    } catch (error) { console.warn(error); hint = { at: 'fSwap', text: 'The thumbnail wasn’t changed. Check the internet and try again.' }; }
    b.busy = false; if (mode === 'edit') fill();
  }
  function drawListen() {
    const b = $('#listen'); if (!b || !draft) return; const media = ear?.el || join?.media, { spans, total, last } = lineOf(draft), now = media && spans[(ear || join).index]; put(b, icon(media ? 'pause' : 'play')); b.setAttribute('aria-label', media ? 'Stop' : 'Listen');
    put($('#fAt'), `${clock(now ? now.at + Math.min(now.d, media.currentTime) : draft.start)} <span>/ ${clock(last ? last.at + (draft.end ?? last.d) : total)}</span>`);
  }
  // A video that is watched here changes its quality by itself, like on the projector.
  const film = () => { const el = $('#fFilm video'); return el?.dataset.far ? el : null; }; let stood = 0; state.net.spare.push(() => { const el = film(); return !el || el.paused || ahead(el) > 8; }); state.net.runs.push(f => { const el = film(); return !!el && !el.paused && el.held === f.id; });
  setInterval(() => { const el = film(), f = el && file(el.held); if (!f || el.paused || el.readyState > 2 || el.seeking && el.readyState > 1) { if (stood && f && Date.now() - stood > 700) state.net.stopped(f); stood = 0; return; } stood ||= Date.now(); if (Date.now() - stood > 2500) state.net.slow(f); }, 250);
  state.net.addEventListener('change', async () => { const el = film(), f = el && file(el.held); weak(); if (!f?.small) return; const from = await state.source(f.id); if (el !== film() || !from || el.getAttribute('src') === from) return; const sec = el.currentTime, on = !el.paused; el.src = from; el.currentTime = sec; if (on) el.play().catch(() => {}); });
  const weak = () => { const w = $('#fFilm .pill'); if (w) w.hidden = !(state.net.weak && film()); };
  // web: a video of YouTube in the open item. It is fetched when somebody listens to it, and until then its picture is there.
  let web = null; const noWeb = () => { web?.close(); web = null; };
  function drawFilm(id) {
    if (web && web.of !== id) { noWeb(); $('#fFilm').innerHTML = ''; } if (web) return;
    if (isTube(id)) { const box = $('#fFilm'); box.hidden = false; box.innerHTML = '<div class="tube"></div>'; box.firstChild.style.backgroundImage = `url("${tubeThumb(file(id), true)}")`; web = new Tube(box.firstChild, true); web.of = id; box.firstChild.addEventListener('click', () => $('#listen').click()); return; }
    const box = $('#fFilm'), el = $('video', box); box.hidden = !id; if (!id) { if (el) box.innerHTML = ''; return; } if (el?.held === id) { if (el.paused && !ear && el.readyState && el.from !== draft.start) { el.from = draft.start; el.currentTime = draft.start; } return; }
    box.innerHTML = `<video playsinline preload="metadata" poster="${esc(thumbOf(file(id)))}"></video><p class="pill weak" hidden>Weak internet</p>`; const v = through($('video', box)); v.held = id; v.from = draft.start; state.source(id).then(from => { if (!from || v !== $('#fFilm video')) return; if (from.startsWith('/')) v.dataset.far = 'yes'; v.src = from; v.currentTime = v.from; weak(); }); v.addEventListener('click', () => $('#listen').click());
  }

  // ---- files ----
  const KINDS = { song: FILES.songs, video: FILES.video, photo: FILES.photos }, pick = (accept, to) => { choose = to; picker.accept = accept; picker.click(); }; picker.addEventListener('change', () => { const files = [...picker.files]; picker.value = ''; if (files.length) take(files, choose); });
  // to: 'draft', { replace: a song or video in the open item }, { swap: a file in the lists, which it replaces everywhere }, { row }, { at: a place in the run of show }, or nothing for the lists.
  // coming: files for an open item that aren't here yet. When it was saved meanwhile they go into the saved item, and when it wasn't they are only in the lists.
  const coming = new Set(); let going = 0, together = false;
  const tabNow = () => library.day ? 'day' : library.which;
  async function take(files, to) {
    const which = tabNow(), c = { draft, saved: null }, inside = to === 'draft' || to?.replace !== undefined || !!to?.face, after = typeof to?.at !== 'number' ? null : state.show.parts[to.at]?.id ?? ''; if (inside) coming.add(c); if (going++) together = true;
    const ids = await state.addFiles(files); coming.delete(c); going--; try {
    if (!ids.length) return; if (after !== null) { const i = state.show.parts.findIndex(p => p.id === after); to = { ...to, at: !after ? state.show.parts.length : i < 0 ? Math.min(to.at, state.show.parts.length) : i }; } // the day may have changed meanwhile
    if (inside && draft !== c.draft) { if (!c.saved) to = null; else if (draft?.id !== c.saved) return later(c.saved, ids, to); }
    if (!to) { state.intoList(ids); const f = ids.map(file).find(Boolean); if (f && !(mode === 'edit' && library.day)) { const list = { song: 'music', photo: 'photos', video: 'videos' }[f.type]; if (which === tabNow() && (list !== which || library.query || library.day)) ctx.openTab(list); if (which === tabNow() || !library.day && library.which === list) seen(ids.at(-1)); } return redraw(); }
    if (to.swap) { const old = file(to.swap), now = ids.find(id => file(id)?.type === old?.type); if (now) swapped(to.swap, now); else if (old) state.failures.push({ name: file(ids[0])?.name || 'The file', why: `It can’t replace a ${old.type}. It is in the lists.` }); return redraw(); }
    use(ids, to); } finally { if (!going) together = false; }
  }
  const seen = id => requestAnimationFrame(() => {
    const card = $(`#cards [data-file="${id}"]`); if (!card) return; card.scrollIntoView({ block: 'center' }); const over = $('#head').getBoundingClientRect().bottom + 8 - card.getBoundingClientRect().top; if (ctx.phone && over > 0) scrollBy(0, -over); // on a phone the tabs and the search stand over the list
  }), swapped = (from, to) => { state.swap(from, to); seen(to); };
  // Into an item that was saved while its file was still coming in.
  function later(id, ids, to) {
    const bed = bedOf(state.show, id), now = bed ? asItem(bed) : allParts(state.show).find(p => p.id === id); if (!now || state.locked) return redraw(); const p = structuredClone(now), { left } = putThem(p, ids, to, !!bed);
    if (bed) state.saveBed(asBed(now), asBed(p)); else state.savePart(structuredClone(now), p); if (left?.length) tooMany(left, p); redraw();
  }
  // Puts files into an item. left: what didn't fit. out: what had to make way in a background.
  function putThem(p, ids, to, bed) {
    const files = state.show.files, type = p.kind === 'video' ? 'video' : 'song'; if (to.face && p.kind !== 'video') { if (p.kind === 'music' && ids.some(x => FACES.includes(files[x]?.type))) p.picture = null; to = 'draft'; } if (to.face) { const id = ids.find(x => ['photo', 'video'].includes(files[x]?.type) && x !== p.video); if (id) Object.assign(p, { cover: true, face: id }); return { left: id ? [] : ids }; } if (to === 'draft') return bed ? { out: putInBed(p, files, ids, state.missing) } : { left: putIn(p, files, ids, state.missing) };
    const id = ids.find(x => files[x]?.type === type), other = !bed && ids.find(x => ['video', 'song'].includes(files[x]?.type));
    if (id && p.kind === 'video') Object.assign(p, { video: id, start: 0, end: null }); else if (id) { songsOf(p, list => { list[to.replace] = id; }); p.songs = [...new Set(p.songs)]; }
    else if (other && tracksOf(p).length === 1) Object.assign(p, files[other].type === 'video' ? { kind: 'video', video: other, songs: [], photos: [], picture: null, start: 0, end: null, fadeIn: 0 } : { kind: 'music', video: null, songs: [other], start: 0, end: null }); return {};
  }
  function tooMany(left, p) { state.failures.push(...left.map(id => ({ name: file(id).name, why: isTube(id) ? 'A video of YouTube needs an item of its own. It is in Videos.' : p.kind === 'video' ? 'This item has a video. An item holds many songs or one video.' : 'It doesn’t fit in this item. It is in the lists.' }))); state.fire(); }
  const swapWords = out => out === 'video' ? 'The photos take the place of the video' : 'The video takes the place of the photos';
  // Files that are in the library already, or have just come in, go where they were put.
  async function use(ids, to) {
    if (state.locked) return; const own = to?.face; if (own) facing = false; if (own && draft?.kind !== 'video') to = 'draft'; else if (to === 'draft' && draft?.kind === 'video' && !back() && ids.every(id => file(id)?.type === 'photo')) to = { face: true }; if (to === 'draft' && back()) { stopListening(); const said = library.day || hint?.at !== 'fSwap' ? null : hint; let out; change(p => { ({ out } = putThem(p, ids, to, true)); }); hint = out ? { at: 'fSwap', text: swapWords(out) } : said; if (hint) fill(); }
    else if (to === 'draft') { stopListening(); let left; const before = tracksOf(draft), stills = p => p.kind === 'photos' ? p.photos : p.picture ? [p.picture] : [], seen = stills(draft); change(p => { ({ left } = putThem(p, ids, own ? { face: true } : to)); }); const now = stills(draft), film = file(seen[0])?.type === 'video'; if (seen.length && now.length && !now.includes(seen[0]) && (film || filmIn(draft, state.show.files))) { hint = { at: 'fSwap', text: !filmIn(draft, state.show.files) ? 'The picture takes the place of the video' : seen.length > 1 ? swapWords('photos') : film ? 'It takes the place of the other video' : 'The video takes the place of the picture' }; fill(); } if (!own && !seen.length && draft.songs.length && file(now[0])?.type === 'video') { hint = { at: 'fSwap', text: `“${fileWords(file(now[0])).title}” is the display while the songs play, without its sound` }; fill(); } const out = before.find(id => !tracksOf(draft).includes(id) && isPlaceholder(file(id))), came = tracksOf(draft).find(id => ids.includes(id)); if (out && came) { hint = { at: 'fSwap', text: `It takes the place of the placeholder “${fileWords(file(out)).title}”` }; fill(); } if (left.length) tooMany(left, draft); }
    else if (to.face) { let left; change(p => { ({ left } = putThem(p, ids, to, false)); }); if (!own && ids.includes(draft.face)) { hint = { at: 'fSwap', text: `Guests see “${fileWords(file(draft.face)).title}” and only hear the video` }; fill(); } if (left?.length) tooMany(left, draft); }
    else if (to.replace !== undefined) { stopListening(); change(p => putThem(p, ids, to, back())); }
    else if (bedOf(state.show, to.row)) { const { name, photos, video } = structuredClone(bedOf(state.show, to.row)); let out; state.edit(show => { out = putInBed(bedOf(show, to.row), show.files, ids, state.missing); }); if (out) { state.madeWay = { id: to.row, name, photos, video, text: swapWords(out) }; drawNews(); } }
    else if (to.row) state[state.part(to.row).photos.length || state.part(to.row).songs.length > 1 ? 'assign' : 'replace'](to.row, ids);
    else { const rest = to.found ? ids : state.fill(ids); if (rest.length) { const made = state.makeParts(rest, to.at); state.noteAdded(made, together); if (made.length) show(made[0].id); } redraw(); }
  }

  let freshEnds = 0, deleted = false; // whether the names of the files that another device deleted are shown

  // ---- what is going on, and what needs an answer ----
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  // The planned time of an open item that has moved this evening.
  const timeWord = () => { const f = $('#fTime'), now = f && draft && timeNow(draft, timesNow(ctx)); if (f) put(f.previousElementSibling, now && now !== draft.time ? `Planned, now ${dayTime(now)}` : 'Planned time'); };
  function drawNews() {
    timeWord();
    const { show } = state, desk = ctx.phone && !state.busy ? state.desk : null, busy = [state.busy, desk?.busy].find(b => b && !b.quiet), failures = state.failures.length ? state.failures : desk?.failures || [], theirs = state.theirs || desk?.theirs, says = [], here = [], shift = library.day && mode !== 'edit' ? moved(show.parts, timesNow(ctx)) : '';
    if (shift) says.push(`<div class="says"><p>Times moved <b>${shift}</b></p><button class="little" ${act('late', { original: true })}${ctx.can ? '' : ' disabled'}>Original times</button></div>`);
    if (busy) says.push(`<div class="says"><p>${esc(busy.text)}</p><span class="load"><i style="width:${Math.round(busy.done * 100)}%"></i></span>${state.busy?.canStop ? '<button class="little" data-job="stop">Stop</button>' : ''}</div>`);
    if (state.making) says.push(`<div class="says"><p>Making a smaller copy of ${esc(state.making.name)}${state.making.left ? ` (${state.making.left} more)` : ''}. Keep this page open.</p><span class="load"><i style="width:${Math.round(state.making.done * 100)}%"></i></span></div>`);
    if (failures.length) { const retryBtns = state.failures.length ? state.failures.slice(0, 4).map(x => x.tubeRetry && (!x.tubeRetry.replace || x.tubeRetry.replace === ytReplace.token) && !dlJobs.size ? `<button class="little dlRetry" data-job="retryTube" data-taken="${esc(`${x.tubeRetry.video}|${x.tubeRetry.audio ? '1' : '0'}`)}">${icon('download')}Retry ${x.tubeRetry.audio ? 'MP3' : 'MP4'} · new route</button>` : '').join('') : ''; says.push(`<div class="says bad">${icon('warn')}<p>${failures.slice(0, 4).map(x => `<b>${esc(x.name)}</b>: ${esc(x.why)}`).join('<br>')}${failures.length > 4 ? `<br>and ${failures.length - 4} more` : ''}</p>${retryBtns}<button class="little" data-job="seen">OK</button></div>`); }
    if (theirs) says.push(`<div class="says"><p>Someone else changed the order in the shared folder${theirs.changed ? ` (${new Date(theirs.changed).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}, ${count(theirs.parts.length ?? theirs.parts, 'item')})` : ''}</p><button class="little" data-job="theirs">Use that order</button><button class="little" data-job="mine">Keep mine and send it</button></div>`);
    if (state.filled?.length) says.push(`<div class="says"><p>${state.filled[0].was ? `“${esc(state.filled[0].was)}” replaced by ` : 'Placeholders replaced: '}${state.filled.map(x => `“${esc(x.name)}” in ${esc(joined(x.names))}`).join(', ')}</p><button class="little" data-job="forgetFilled">OK</button></div>`);
    if (state.madeWay) here.push(`<div class="says"><p><b>${esc(state.madeWay.name)}</b>: ${state.madeWay.text}</p><button class="little" data-job="wayBack">Undo</button><button class="little" data-job="forgetWay">OK</button></div>`);
    const fresh = show.lock ? [] : state.news.map(file).filter(Boolean); if (fresh.length) says.push(`<div class="says">${icon({ song: 'music', photo: 'photos', video: 'video' }[fresh.at(-1).type])}<p>${fresh.length > 1 ? `<b>${fresh.length} new files</b>` : `New: <b>${esc(fileWords(fresh[0]).title)}</b>`}</p><button class="little" data-job="showNew">Show ${fresh.length > 1 ? 'them' : 'it'}</button><button class="little" data-job="forgetNew">OK</button></div>`);
    if (mode === 'edit' && !library.day && hint?.at === 'fSwap') says.push(`<div class="says">${icon('warn')}<p>${esc(hint.text)}</p></div>`);
    if (state.clash) here.push(`<div class="says bad">${icon('warn')}<p>${state.clash}</p><button class="little" data-job="forgetClash">OK</button></div>`);
    const { added } = state, last = added.at(-1); // the message keeps its height, so Undo stays under the finger
    if (last) here.push(`<div class="says adds"><p><span>${last.length > 1 ? count(last.length, 'item') : `“${esc(state.part(last[0].id).name)}”`} added</span>${added.length > 1 ? `<small>${added.flat().length} in all</small>` : ''}</p><button class="little" data-job="unAdd">Undo</button><button class="little" data-job="forgetAdded">OK</button></div>`);
    const { asks } = state, one = asks.length === 1; if (asks.length) here.push(`<div class="says">${icon('bin')}<p>${one ? `“${esc(fileWords(asks[0].f).title)}” was` : `${asks.length} files were`} deleted on another device</p>${one ? '' : `<button class="little" data-job="deleted" aria-expanded="${deleted}">${deleted ? 'Hide' : 'Show'} them</button>`}<button class="little" data-job="keepTaken">Put ${one ? 'it' : 'them'} back</button><button class="little" data-job="dropTaken">Delete here too</button>${deleted && !one ? `<ul class="spare">${asks.map(({ f }) => { const w = fileWords(f); return `<li><span class="tile">${icon({ song: 'music', photo: 'photos', video: 'video' }[f.type])}${f.thumb ? `<img src="${esc(f.thumb)}" alt="">` : ''}</span><span class="words"><b>${esc(w.title)}</b><small>${esc([w.more, fileSize(f.size)].filter(Boolean).join(' · '))}</small></span><button class="square bare" data-taken="${f.id}" data-job="oneBack" aria-label="Put ${esc(w.title)} back">${icon('back')}</button><button class="square bare" data-taken="${f.id}" data-job="oneGone" aria-label="Delete ${esc(w.title)} here too">${icon('bin')}</button></li>`; }).join('')}</ul>` : ''}</div>`);
    if (state.undone) here.push('<div class="says"><p>Changes cancelled</p><button class="little" data-job="goForth">Put them back</button><button class="little" data-job="forgetUndone">OK</button></div>');
    if (state.removed) here.push(`<div class="says"><p>Removed “${esc((state.removed.part || state.removed.bed).name)}”${state.back.length > 1 ? ` and ${state.back.length - 1} more` : ''}</p><button class="little" data-job="undo">Put it back</button><button class="little" data-job="forgetRemoved">OK</button></div>`);
    put($('#news'), [...(mode === 'edit' || show.lock ? [] : here), ...says].join(''));
  }
  const tried = work => Promise.resolve(work).catch(error => { if (error.name !== 'AbortError') { state.busy = null; state.failures = [{ name: 'The shared folder', why: error.message }]; state.fire(); } });
  // Where they will be gone. A file of the default comes back with a reset.
  const warns = text => `<li class="warns">${icon('warn')}<span>${esc(text)}</span></li>`;
  const where = list => { const kept = list.filter(f => state.show.def?.files[f.id]).length; return [...(onlinePart && list.some(f => f.path) ? [warns(`“Get new files” brings ${list.length > 1 ? 'them' : 'it'} back while ${list.length > 1 ? 'they are' : 'it is'} still in the shared folder`)] : []), ...(kept < list.length ? [warns(onlinePart ? 'Here and online' : `From this ${HERE}`)] : []), ...(kept ? [warns(`A reset to the default brings ${kept < list.length ? `${kept} of them` : list.length > 1 ? 'them' : 'it'} back`)] : [])]; };
  // The items and files stay. The same name can be typed again later.
  async function dropped() {
    if (state.locked) return; const { show } = state, all = categoriesOf(show), many = c => { const i = show.parts.filter(p => inCategory(p.category, c)).length, f = Object.values(show.files).filter(f => inCategory(fileCategories(show, f), c)).length; return [i && `${i} item${i === 1 ? '' : 's'}`, f && `${f} file${f === 1 ? '' : 's'}`].filter(Boolean).join(', '); };
    const said = await ask('Delete which category?', [...all.map((c, i) => [`c${i}`, `${c}${many(c) ? ` (${many(c)})` : ''}`, 'wide']), ['no', 'Cancel', 'wide']]), c = /^c\d+$/.test(said || '') && all[said.slice(1)]; if (!c) return;
    if (many(c) && await ask(`Delete “${c}”?`, [['yes', 'Delete', 'bad'], ['no', 'Cancel']], [`<li>Takes it off ${many(c)}. Nothing else is deleted</li>`]) !== 'yes') return;
    if (state.locked) return; state.edit(s => dropCategory(s, c)); if (mode === 'edit' && draft && inCategory(draft.category || null, c)) change(p => { p.category = ''; }); redraw();
  }
  // The menu of a song, video or photo in its list.
  async function sortFile(id, v) {
    if (v === '-') return dropped(); if (v === '+') { v = await askText('New category', ''); if (!v?.trim()) return; v = categoryNamed(state.show, v); }
    if (!state.locked) state.edit(show => { if (show.files[id]) show.files[id].category = v; }); redraw();
  }
  const isOn = id => { const { s } = ctx, b = bedOf(state.show, s?.bg?.id); return !!s && (s.state !== 'waiting' && s.trackId === id || s.still?.id === pickId(id) || s.bed?.id === id || !!s.bg?.seen && [b?.video, ...b?.photos || []].includes(id)); };
  const joined = l => l.length > 4 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : [l.slice(0, -1).join(', '), l.at(-1)].filter(Boolean).join(' and ');
  const some = used => `${used.slice(0, 6).map(n => `“${n}”`).join(', ')}${used.length > 6 ? ` and ${used.length - 6} more` : ''}`;
  // Replace was pressed for one file: with another one from its list, or with a new one.
  async function swapOut(id) {
    const f = file(id), used = usedIn(state.show, id); if (!f || state.locked) return; const type = { song: 'music', photo: 'photos', video: 'videos' }[f.type], others = listsOf(state.show)[type].filter(x => x.id !== id && !isPlaceholder(x) && !gone(x.id) && !(isTube(x) && isShown(state.show, id)));
    const ytBtn = f.type !== 'photo' ? [['yt', 'YouTube', others.length ? '' : 'go']] : [];
    const asked = ask(`Replace “${fileWords(f).title}”`, [...(others.length ? [['yes', 'Replace', 'go', true]] : []), ['new', 'New file', others.length ? '' : 'go'], ...ytBtn, ['no', 'Cancel']], [...(isOn(id) ? [warns('It is on now')] : []), `${used.length ? `<li>In ${esc(some(used))}</li>` : '<li>Not used in a list yet</li>'}`, ...(others.length ? [`<li class="others" role="radiogroup" aria-label="Files">${others.map(x => { const w = fileWords(x), t = thumbOf(x); return `<label><input type="radio" name="other" value="${x.id}"><span class="tile">${icon({ song: 'music', photo: 'photos', video: 'video' }[x.type])}${t ? `<img src="${esc(t)}" alt="" loading="lazy">` : ''}</span><span class="words"><b>${esc(w.title)}</b><small>${esc([w.length, w.more].filter(Boolean).join(' · '))}</small></span></label>`; }).join('')}</li>`] : [])]), box = $('dialog.ask:last-of-type');
    box.classList.add('swaps'); box.addEventListener('change', () => { box.querySelector('[value=yes]').disabled = false; }); const said = await asked, to = box.querySelector('[name=other]:checked')?.value;
    if (said === 'yt') return startYtReplace(f);
    if (said === 'new') pick({ song: FILES.songs, video: FILES.video, photo: FILES.photos }[f.type], { swap: id }); else if (said === 'yes' && to) { swapped(id, to); redraw(); }
  }
  // Replace from YouTube: open YouTube search with the song's name typed in, and swap the downloaded file in everywhere.
  function startYtReplace(f) {
    const audio = f.type === 'song', q = fileWords(f).title || titleOf(f) || '';
    ctx.openTab(LIST[f.type], q); beginYtReplace(f.id, audio, q);
    const { controller, token } = ytReplace;
    controller.signal.addEventListener('abort', () => {
      state.failures = state.failures.filter(failure => failure.tubeRetry?.replace !== token);
    }, { once: true });
    redraw();
    setTimeout(() => { const b = $('#toTube button') || $('#tubeBar button[data-do=tubeGo]'); if (b && !b.disabled) b.click(); }, 60);
  }
  async function ytFromTube(video, retry) {
    const { oldId, audio, title, token, controller } = ytReplace;
    if (!oldId || state.locked || (retry && retry.replace !== token) || dlJobs.size) return;
    const old = file(oldId); if (!old) { endYtReplace(); return redraw(); }
    const x = (library.tube?.list || []).find(x => x.video === video) || { video, name: retry?.name || title };
    const id = await downloadTube(x, state, redraw, audio, { avoid: retry?.avoid, replace: token, signal: controller.signal });
    if (!id || token !== ytReplace.token) return;
    endYtReplace();
    library.tube = null; library.query = $('#search').value = ''; $('#noSearch').hidden = true;
    const list = LIST[old.type]; if (list && (library.day || library.which !== list)) ctx.openTab(list);
    seen(id); redraw();
  }
  // The name, and the small line under it: an artist, who sings, or anything else.
  async function rename(id) { const f = file(id); if (!f || state.locked) return; const [name, details] = nameParts(titleOf(f).replace(/\u2060/g, '')), said = await askText(`Rename “${name}”`, name, { most: 60, names: ['Name', 'Details'], second: details, hint: f.type === 'photo' ? '' : 'Artist, singer or version' }); if (said) { state.rename(id, nameWith(said[0].trim() || name, said[1])); redraw(); } }
  async function erase(id) {
    const f = file(id); if (!f || state.locked) return; const used = usedIn(state.show, id), on = isOn(id), n = binAt(id);
    if (await ask(`Delete “${f.name}”?`, [['yes', 'Delete', 'bad'], ['no', 'Cancel']], [...(on ? [warns('It is on now')] : []), ...(used.length ? [warns(`Still used in ${some(used)}`)] : []), ...where([f])]) === 'yes') { await state.erase(id); refocus(n); }
  }
  // The button that was pressed has gone. The one that took its place has the focus then, so a second Enter never goes to the show.
  const binAt = id => $$('[data-erase]').findIndex(b => b.dataset.erase === id), refocus = n => setTimeout(() => { if (document.activeElement === document.body) { const all = $$('[data-erase]'); (all[n] || all.at(-1) || $('#addFiles'))?.focus({ preventScroll: true }); } }, 500);
  const jobs = {
    stop: () => state.stop(), seen: () => { state.failures = []; if (ctx.phone) state.job('seen'); }, retryTube: async taken => {
      const [vid, a] = String(taken || '').split('|'), audio = a === '1', i = (state.failures || []).findIndex(x => x.tubeRetry?.video === vid && x.tubeRetry.audio === audio), r = i >= 0 ? state.failures[i].tubeRetry : null;
      if (!r || dlJobs.size || state.locked) return;
      state.failures.splice(i, 1); state.fire?.(); redraw();
      if (r.replace) return ytFromTube(r.video, r);
      await downloadTube({ video: r.video, name: r.name }, state, redraw, r.audio, r);
    }, theirs: () => state.useTheirs(), mine: () => tried(state.send(true)), save: () => state.save(),
    undo: () => { if (Date.now() - putBackAt < 700) return; putBackAt = Date.now(); const on = state.removed?.on, id = state.putBack(); if (id) show(id); if (on && ctx.s && ctx.s.state !== 'playing') { ctx.say('setBed', { id }); ctx.say('backup'); } }, forgetRemoved: () => { state.removed = null; }, goForth: () => state.goForth(), forgetUndone: () => { state.undone = null; }, forgetClash: () => { state.clash = null; }, forgetFilled: () => { state.filled = null; }, forgetAdded: () => { state.adds = []; },
    forgetWay: () => { state.madeWay = null; }, wayBack: () => { const { id, photos, video } = state.madeWay; state.madeWay = null; state.edit(show => { const b = bedOf(show, id); if (b) Object.assign(b, { photos, video }); }); },
    deleted: () => { deleted = !deleted; }, keepTaken: () => state.keepTaken(), dropTaken: () => state.dropTaken(), oneBack: id => state.keepTaken(state.asks.filter(x => x.f.id === id)), oneGone: id => state.dropTaken(state.asks.filter(x => x.f.id === id)),
    forgetNew: () => { state.news = []; },
    // Opens the list in which the newest one is. A single file is selected there too, the same as by a press on it. Files of another kind stay in the message.
    showNew: () => {
      const all = state.news.map(file).filter(Boolean), last = all.at(-1); if (!last) return; if (library.choose) choosing(false); const mine = all.filter(f => f.type === last.type), id = last.id; state.news = all.filter(f => f.type !== last.type).map(f => f.id);
      const list = { song: 'music', photo: 'photos', video: 'videos' }[last.type]; ctx.noSearch(); library.fresh = mine.map(f => f.id); ctx.openTab(list); seen(id); clearTimeout(freshEnds); freshEnds = setTimeout(() => { library.fresh = null; redraw(); }, 8000);
      if (mine.length === 1 && !mode && ctx.can && !state.problem(partOf(state.show, pickId(id))) && ctx.s.trackId !== id) ctx.say('choose', { id: pickId(id) });
    },
    unAdd: () => state.takeBack(ctx.s && ctx.s.state !== 'waiting' ? ctx.s.currentId : null),
  };

  // ---- the small menu of a song ----
  function closeMenu() { menu?.remove(); menu = null; }
  function openMenu(b, k) {
    if (menu) return closeMenu(); const list = tracksOf(draft), id = list[k]; menu = document.createElement('div'); menu.className = 'menu'; menu.setAttribute('role', 'menu'); const keyed = (state.show.showKey || !!keyFor(id)) && !back() && !gone(id) && (draft.kind === 'music' || isSung(draft, file(id)));
    const inside = () => { put(menu, `<button data-act="replace">${icon('swap')}Replace</button>${keyed ? `<span class="tune"><span>Key</span><span><button data-act="lower" aria-label="Lower key"${keyFor(id) <= -KEYS_MOST ? ' disabled' : ''}>${icon('minus')}</button><output>${keyText(keyFor(id))}</output><button data-act="higher" aria-label="Higher key"${keyFor(id) >= KEYS_MOST ? ' disabled' : ''}>${icon('add')}</button></span></span>` : ''}${k > 0 ? `<button data-act="up">${icon('up')}Earlier</button>` : ''}${k < list.length - 1 ? `<button data-act="down">${icon('down')}Later</button>` : ''}<button data-act="out">${icon('bin')}Remove</button>`); };
    inside(); b.parentElement.append(menu); menu.style.cssText = 'right:0;top:100%'; menu.scrollIntoView({ block: 'nearest' }); menu.addEventListener('click', e => {
      const a = e.target.closest('button')?.dataset.act; if (!a) return; if (a === 'replace') return from2(menu, draft.kind === 'video' ? ['video'] : tracksOf(draft).length > 1 || back() ? ['song'] : ['song', 'video'], k); if (['lower', 'higher'].includes(a)) { keys[id] = Math.max(-KEYS_MOST, Math.min(KEYS_MOST, keyFor(id) + (a === 'lower' ? -1 : 1))); const on = ear?.el || join?.media; if (on) tune(on, id).then(ok => ok || stopListening()); inside(); fill.late = true; return bar(); } closeMenu(); stopListening();
      const swap = to => change(p => songsOf(p, l => { [l[k], l[to]] = [l[to], l[k]]; }));
      if (a === 'up') swap(k - 1); if (a === 'down') swap(k + 1); if (a === 'out') change(p => { if (p.kind === 'video') Object.assign(p, { kind: 'music', video: null }, back() ? {} : { start: 0, end: null, fadeIn: 1, fadeOut: 3 }); else cutSong(p, k); });
    });
  }
  // An item without songs that has a picture is a slideshow.
  function cutSong(p, k) { songsOf(p, l => l.splice(k, 1)); if (!back() && (p.kind === 'photos' || p.picture && !filmIn(p, state.show.files))) picturesOf(p, p.kind === 'photos' ? p.photos : [p.picture]); }
  // Where a new file comes from: what is in the lists already, or this device. replace: which one makes way for it.
  function from2(box, types, replace) {
    const all = listsOf(state.show), any = types.some(t => all[LIST[t]].some(f => !has(f.id))); put(box, `<button data-from="media"${any ? '' : ' disabled'}>${icon({ song: 'music', video: 'video', photo: 'photos' }[types[0]])}From media</button><button data-from="device">${icon(ctx.phone ? 'phone' : 'laptop')}From device</button>`); box.scrollIntoView({ block: 'nearest' });
    box.addEventListener('click', e => { const from = e.target.closest('button')?.dataset.from; if (!from) return; e.stopPropagation(); closeMenu(); if (from === 'media') fromLists(types, replace); else pick(types.map(t => KINDS[t]).join(','), replace === undefined ? 'draft' : { replace }); });
  }
  function openFrom(b, type) { if (menu) return closeMenu(); menu = document.createElement('div'); menu.className = 'menu'; menu.setAttribute('role', 'menu'); b.parentElement.append(menu); const { parentElement: p } = b; from2(menu, [type]); menu.style.cssText = `left:${Math.max(0, Math.min(b.offsetLeft, p.clientWidth - menu.offsetWidth))}px;top:calc(100% + .375rem)`; menu.scrollIntoView({ block: 'nearest' }); }
  const escape = () => { if (menu) shut(); else if (library.choose) choosing(false); else if (goal && !library.day) toItem(); else if (mode === 'edit') leave('arrange').then(redraw); return !!mode; };
  const bar = () => { const b = $('#runBar [data-edit=save]'); if (b) b.disabled = !changed() && !(back() && !bedOf(state.show, draft.id)) || state.locked; };
  const shut = () => { closeMenu(); if (fill.late) { fill.late = false; fill(); } };
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('[data-more],[data-add]:not([data-add=still],[data-add=faceFile])')) shut(); }, true); addEventListener('closemenus', () => menu && shut());

  // ---- presses ----
  let turn = -9999; const turned = () => performance.now() - turn > 400 && !!(turn = performance.now()); // the pencil and Done stand in the same place: a double click is one press
  const edits = {
    arrange: () => turned() && arrange(), noSwap: () => toItem(), done: () => { if (!turned()) return; setMode(null); state.adds = []; redraw(); }, undo: () => { if (!turned()) return; state.goBack(); setMode(null); redraw(); }, add: () => open(null), back: () => goal && !library.day ? toItem() : leave('arrange').then(redraw), save: () => save(), remove: async () => { const { id, name } = draft, bed = back(), on = bed && ctx.s?.bg?.id === id && !!(ctx.s.bed || ctx.s.bg.seen), mine = draft; if (on && await ask(`Remove “${name}”?`, [['yes', 'Remove', 'bad'], ['no', 'Cancel']], [warns('It is on now')]) !== 'yes' || draft !== mine) return; close('arrange'); if (bed) { state.removeBed(id); if (on && state.removed) state.removed.on = true; } else state.remove(id); redraw(); if (ctx.phone) scrollTo(0, from); },
    ytSwapOff: () => { endYtReplace(); redraw(); },
    addBed: () => open('bed'), beds: async () => { library.day = true; ctx.noSearch(); if (!await leave('arrange')) return; redraw(); requestAnimationFrame(() => $('#beds').scrollIntoView({ block: ctx.phone ? 'center' : 'nearest' })); }, files: () => pick('', { at: 0 }),
  };
  // A message that was answered goes, and something else moves into its place. Presses that go on there, such as one Undo too many, were meant for the message.
  let answered = null; $('#page').addEventListener('click', e => {
    if (!e.detail || !answered || performance.now() - answered.at > 700 || Math.hypot(e.clientX - answered.x, e.clientY - answered.y) > 40 || e.target.closest('button')?.dataset.job === answered.job) return; answered.at = performance.now(); e.preventDefault(); e.stopPropagation();
  }, true);
  $('#page').addEventListener('click', async e => {
    if (performance.now() < early) return; const b = e.target.closest('button'); if (!b || b.disabled) return void (e.target.closest('#fWave') && hearAt(e)); // also a touch on a line that isn't moved: two lines close together cover what is between them
    const d = b.dataset;
    if (d.edit) return edits[d.edit](); if (d.open) return open(d.open); if (d.remove) return state.remove(d.remove); if (d.job && jobs[d.job]) { if (e.detail) answered = { x: e.clientX, y: e.clientY, at: performance.now(), job: d.job }; await jobs[d.job](d.taken); return redraw(); }
    if (d.erase) return erase(d.erase); if (d.swap) return swapOut(d.swap); if (d.tubeswap) return ytFromTube(d.tubeswap); if (d.rename) return rename(d.rename); if (d.put && isTube(d.put)) state.keepTube(d.put, file(d.put)?.type === 'song'); if (d.put && swaps()) { const { replace } = goal; if (turned()) { use([d.put], { replace }); toItem(); } return; } if (d.put) return mode === 'edit' ? use([d.put], 'draft').then(redraw) : open(null, d.put);
    if (b.id === 'addFiles') return library.choose ? pick(FILES.songs, 'draft') : pick('', null);
    if (mode !== 'edit') return; if (d.songs) return songPress(d.songs); if (d.tick) return change(p => { p.songs = p.songs.includes(d.tick) ? p.songs.filter(id => id !== d.tick) : [...p.songs, d.tick]; }); if (d.cutsong) return change(p => { p.songs.splice(Number(d.cutsong), 1); }); if (d.more) return openMenu(b, Number(d.more)); if (d.songway) return change(p => { const id = tracksOf(p)[Number(d.songway)], on = wayOf(p, id), at = p.atEnd; setWay(p, id, on ? null : 'endless'); if (on && at === 'endless' && loopedFrom) p.atEnd = loopedFrom; else if (!on && p.atEnd === 'endless') loopedFrom = at; }); if (d.asface) { facing = false; return use([d.asface], { face: true }); } if (d.add === 'still' && (facing || $('#fFaces').dataset.any === 'yes')) { facing = !facing; fill(); return facing && $('#fFaces').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } if (d.add === 'still' || d.add === 'faceFile') return pick(FILES.still, { face: true }); if (d.out) return change(p => { stopListening(); if (p.songs.includes(d.out)) cutSong(p, p.songs.indexOf(d.out)); }); if (d.add) return openFrom(b, { songs: 'song', video: 'video', photos: 'photo' }[d.add]); if (d.drop && back()) return change(p => { if (p.video) p.video = null; else p.photos.splice(Number(d.drop), 1); }); if (d.drop && draft.kind === 'video') return change(p => { p.cover = false; p.face = null; }); if (d.drop) return change(p => picturesOf(p, (p.kind === 'photos' ? [...p.photos] : [p.picture]).filter((_, i) => i !== Number(d.drop))));
    if (b.id === 'fRepeat') return change(p => { p.atEnd = goesRound(p) ? 'stop' : 'repeat'; }); if (b.id === 'fQuiet') return change(p => setSilent(p, !silent(p))); if (b.id === 'fFill') return change(p => { p.fill = !p.fill; });
    if (b.id === 'fThumb') return useThumb(); if (b.id === 'listen') { if (ear || join) { const again = join; stopListening(); if (again) fill(); return; } return await allowed() && listen(); } if (d.join) { if (join?.id === d.join) { stopListening(); return fill(); } return await allowed() && hearLoop(d.join); }
  });
  async function hearAt(e) { if (slid) return; const r = $('#fWave').getBoundingClientRect(), { spans, total } = lineOf(draft), at = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total, t = e.target.closest('.handle') ? Math.max(draft.start, at) : at, nth = Math.max(0, spans.findLastIndex(s => s.at <= t)); if (await allowed()) listen(t - spans[nth].at, nth); }
  form.addEventListener('input', e => { const { id, value } = e.target; if (id === 'fName') draft.name = value; if (id === 'fNote') draft.note = value; if (id === 'fTime') { draft.time = value || null; timeWord(); } if (id === 'fNew') draft.category = categoryNamed(state.show, value) || naming; if (id === 'eVol') { draft.volume = value / 100; words($('#fLoud'), `${value}%`); } bar(); });
  form.addEventListener('focusout', e => { if (e.target.id === 'fNew' && naming !== null) { naming = null; if (draft) fill(); } });
  form.addEventListener('change', e => { if (e.target.id === 'fNew') return; if (e.target.id === 'fCat') { const v = e.target.value; e.target.blur(); if (v === '-') { e.target.value = draft.category; return void dropped(); } if (v === '+') { naming = draft.category; return fill(); } return change(p => { p.category = v; }); }
    if (e.target.id === 'fFrom') { const v = e.target.value || null; e.target.blur(); return change(p => { p.from = v; }); } // typed times: 75, 1:15, 1:02:03 or 1.5 s
    const k = e.target.dataset.cut; if (!k) return; const v = readClock(e.target.value.replace(',', '.').replace(/\s*(s|sec|seconds?)\s*$/i, '')); e.target.value = ''; hint = null; if (v !== null) { const one = tracksOf(draft).length === 1, last = file(tracksOf(draft).at(-1))?.duration || 0; let says = null;
    // Start and End are typed one after the other. When the new one is on the wrong side of the other, that one makes way, and it says so.
    if (one && k === 'start' && last && v > last - 1) says = `It is only ${clock(last)} long`; else { draft[k] = v; if (one && k === 'start' && draft.end !== null && v > draft.end - 1) { draft.end = null; says = 'The end was before it. Now it plays to the end.'; } else if (one && k === 'end' && v < draft.start + 1) { draft.start = 0; says = 'The start was after it. Now it plays from the beginning.'; } limit(draft); }
    if (says) hint = { at: 'fOops', text: says, made: Date.now() }; } fill();
  });
  form.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); return e.target.blur(); } const k = e.target.dataset.handle || e.target.dataset.cut; if (!k) return; const by = { ArrowLeft: -1, ArrowRight: 1, ...(e.target.dataset.cut ? { ArrowLeft: 0, ArrowRight: 0, ArrowUp: 1, ArrowDown: -1 } : {}) }[e.key]; if (!by) return;
    e.preventDefault(); const { last } = lineOf(draft); change(p => { p[k] = (p[k] ?? (k === 'photoSeconds' ? Math.round(photoTime(p, state.show.files)) : last.d)) + by * (e.shiftKey ? 5 : 0.5) * (k === 'photoSeconds' ? 2 : 1); limit(p); }); if (e.target.dataset.cut) e.target.value = k === 'start' ? exact(draft.start) : k === 'end' ? exact(draft.end ?? last.d) : `${draft[k]} s`;
  });
  // Start and End on the shape of the sound.
  let held = false, slid = false; form.addEventListener('pointerdown', e => {
    let h = e.target.closest('.handle'); if (!h) return; e.preventDefault(); const far = x => { const r = x.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - e.clientX); }; h = $$('.handle', form).sort((x, y) => far(x) - far(y))[0]; // two lines close together: the nearest one
    h.setPointerCapture(e.pointerId); held = true; slid = false; const r = $('#fWave').getBoundingClientRect(), k = h.dataset.handle, mine = draft;
    h.onpointermove = m => { if (draft !== mine || !slid && Math.abs(m.clientX - e.clientX) < 4) return; slid = true; const { total, last } = lineOf(mine); mine[k] = Math.round((Math.max(0, Math.min(1, (m.clientX - r.left) / r.width)) * total - (k === 'end' ? last.at : 0)) * 10) / 10; limit(mine); drawWave(); cut(mine, tracksOf(mine), true); bar(); };
    h.onpointerup = h.onpointercancel = () => { held = false; h.onpointermove = h.onpointerup = h.onpointercancel = null; setTimeout(() => { slid = false; }, 50); if (draft === mine) fill(); };
  });

  // ---- dragging ----
  const list = $('#list'), line = document.createElement('li'); line.className = 'drop'; const box = $('#run'), lists = $('#lib'), inside = (el, x, y) => { const r = el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const rowsNow = skip => $$('.row[data-row]', list).filter(r => r.dataset.row !== skip); let spot = null, over = null;
  // While somebody searches, not all rows are there. at: the place in the whole day.
  const wholePlace = (all, i, skip) => { const ids = state.show.parts.map(p => p.id).filter(id => id !== skip), next = all[i]?.dataset.row, last = all.at(-1)?.dataset.row; return next ? ids.indexOf(next) : last ? ids.indexOf(last) + 1 : ids.length; };
  // A row that still waits for its file takes it. A finished item is never changed by a drop. A background always takes it.
  const waits = (x, y) => {
    if (!inside($('#runBox'), x, y)) return null; const bed = mode === 'arrange' && $$('#beds .row[data-row]').find(el => inside(el, x, y)); if (bed) return bed;
    const r = rowsNow().find(el => inside(el, x, y)); if (!r) return null; const b = r.getBoundingClientRect(), p = state.part(r.dataset.row); return p && y > b.top + b.height * 0.25 && y < b.bottom - b.height * 0.25 && (state.problem(p) || placed(p)) ? r : null;
  };
  const target = r => { if (over === r) return; over?.classList.remove('target'); over = r; over?.classList.add('target'); };
  function aim(x, y, skip, fits = true) {
    target(fits && !skip && waits(x, y) || null); if (over) { spot = null; line.remove(); return; }
    const b = $('#runBox').getBoundingClientRect(), near = skip ? 160 : 0; if (x < b.left - near / 4 || x > b.right + near / 4 || y < b.top - (skip && ctx.phone ? 1e5 : near) || y > b.bottom + near) { spot = null; line.remove(); return; } y = Math.max(b.top + 1, Math.min(b.bottom - 1, y)); const all = rowsNow(skip), i = placeIn(all, x, y), at = wholePlace(all, i, skip); if (spot !== at || !line.isConnected) { spot = at; const next = all[i]; if (next) next.before(line); else list.append(line); }
  }
  // Held over a tab, something that is being dragged opens it after a moment. Let go on the tab "The day" itself, it goes to the end of the day.
  let tab = null, tabTimer = 0; const tabAt = (x, y) => $$('#tabs .tab').find(b => inside(b, x, y)) || null;
  function overTab(x, y, wait, only = null) {
    const b = tabAt(x, y), which = b?.dataset.tab ?? null; if (which === tab) return !!b; clearTimeout(tabTimer); for (const t of $$('#tabs .target')) t.classList.remove('target'); tab = which; if (!b || only && which !== only) return !!b;
    b.classList.add('target'); if ((library.day ? 'day' : library.which) !== which || library.query) tabTimer = setTimeout(() => { ctx.openTab(which); $(`#tabs [data-tab=${which}]`)?.classList.add('target'); }, wait); return true;
  }
  const clear = () => { target(null); for (const el of [box, lists]) el.classList.remove('over'); clearTimeout(tabTimer); for (const t of $$('#tabs .target')) t.classList.remove('target'); tab = null; line.remove(); spot = null; lifting = false; };
  // Where it would go now: 'draft' (the open item), { row }, { at } a place in the day, 'list', or null for nowhere.
  function placeNow(x, y) {
    if (tab) return tab !== 'day' ? 'list' : mode === 'edit' ? 'draft' : { at: state.show.parts.length }; if (!inside(box, x, y)) return null; if (!library.day) return 'list'; if (mode === 'edit') return 'draft';
    return over ? { row: over.dataset.row } : spot !== null ? { at: spot } : null;
  }
  const dragging = drags((el, finger) => {
    if (state.locked || el.closest('input,textarea,select,.handle')) return null; const grip = el.closest('.grip'), row = mode === 'arrange' && el.closest('#list .row'), item = mode === 'edit' && el.closest('[data-item]'), card = !finger && el.closest('[data-lift]');
    if (row && (grip || !finger && !el.closest('.square'))) { const id = row.dataset.row; return { el: row, begin: () => { lifting = true; row.classList.add('lifted'); }, over: (x, y) => aim(x, y, id), drop: () => { if (spot !== null) { const to = spot; clear(); row.classList.remove('lifted'); state.move(id, to); } }, end: () => { row.classList.remove('lifted'); clear(); redraw(); } }; }
    if (item && grip) { const all = item.parentElement, k = Number(item.dataset.item), photos = all.dataset.sort === 'photos', mark = document.createElement('div'); mark.className = photos ? 'photo drop' : 'drop'; let to = null; return { el: item, begin: () => item.classList.add('lifted'), over: (x, y) => { const rest = $$('[data-item]', all).filter(i => i !== item); to = placeIn(rest, x, y, photos); if (rest[to]) rest[to].before(mark); else all.append(mark); }, drop: () => { mark.remove(); if (to === null) return; const move = l => { const [x] = l.splice(k, 1); l.splice(to, 0, x); }; stopListening(); change(p => photos ? move(p.photos) : songsOf(p, move)); }, end: () => { mark.remove(); item.classList.remove('lifted'); all.kept = null; fill(); } }; }
    // A file from a list goes into the day, or into the open item, over the first tab. Let go anywhere else, the list comes back.
    if (card) { const id = card.dataset.file, was = library.which, { query } = library, y0 = lists.scrollTop; let last = null, done = false; return { el: card, near: true, begin: () => { lifting = true; },
      over: (x, y) => { last = [x, y]; if (overTab(x, y, 500, 'day')) { target(null); spot = null; line.remove(); } else if (library.day && mode !== 'edit') aim(x, y, null); box.classList.toggle('over', library.day && mode === 'edit' && !tab && inside(box, x, y)); },
      drop: () => { const to = placeNow(...last); clear(); if (!to || to === 'list') return; done = true; if (!library.day) ctx.openTab('day'); use([id], to !== 'draft' && 'at' in to ? { at: to.at, found: true } : to); },
      end: () => { clear(); if (!done && library.day) { ctx.openTab(was); library.query = $('#search').value = query; $('#noSearch').hidden = !query; redraw(); lists.scrollTop = y0; } redraw(); } }; }
    return null;
  });
  // Files from the computer. In the day they land between two items, in a list they only go into the lists.
  const isFile = e => e.dataTransfer?.types.includes('Files'), onTop = e => $('dialog[open]') || e.target.closest?.('.drawer');
  addEventListener('dragover', e => {
    if (!isFile(e)) return; e.preventDefault(); if (state.locked || onTop(e)) { e.dataTransfer.dropEffect = 'none'; if (tab || over || spot !== null) clear(); return; } const { clientX: x, clientY: y } = e, on = inside(box, x, y); lifting = mode !== 'edit';
    if (overTab(x, y, 300)) { target(null); spot = null; line.remove(); } else if (library.day && mode !== 'edit') aim(x, y, null); box.classList.toggle('over', library.day && mode === 'edit' && on && !tab); lists.classList.toggle('over', !library.day && !tab);
  });
  addEventListener('dragleave', e => { if (!e.relatedTarget && isFile(e)) { clear(); redraw(); } });
  addEventListener('drop', e => { if (!isFile(e)) return; e.preventDefault(); if (onTop(e)) { clear(); return redraw(); } const folders = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(x => x?.isDirectory).map(x => x.name), files = [...e.dataTransfer.files].filter(f => !folders.includes(f.name)), x = e.clientX, y = e.clientY, on = inside(box, x, y), kind = tab, to = placeNow(x, y); clear(); if (state.locked) return redraw(); if (kind && (library.day ? 'day' : library.which) !== kind) ctx.openTab(kind); if (folders.length && !state.busy) state.failures = []; if (files.length) take(files, !to && on && library.day && mode !== 'edit' ? { at: state.show.parts.length } : to === 'list' ? null : to); state.failures.push(...folders.map(name => ({ name, why: 'This is a folder. Open it and drag the files in it.' }))); redraw(); });

  let heard = null; // what guests hear, or what this phone plays by itself
  return {
    sortFile, ytFromTube, clearYtSwap: () => { if (ytReplace.oldId) { endYtReplace(); redraw(); } },
    get mode() { return mode; }, get lifting() { return lifting; }, get dragging() { return dragging.on; }, get changed() { return changed(); }, get what() { return back() ? 'Background' : 'Item'; }, get tab() { return back() ? 'Background' : at() < 0 && !runWith(state.show, draft.id) ? 'New item' : 'Item'; }, get holds() { return draft ? draft.songs.length + draft.photos.length + !!draft.video + !!draft.picture : 0; }, has, rows, open, arrange, leave, escape, take, stopListening, takes, get aims() { return !!goal && !library.day; }, get webs() { return webs(); }, cuts: f => mode === 'edit' && !swaps() && f.type === 'song' && !!draft?.songs.includes(f.id),
    draw() {
      const now = ctx.s?.state === 'playing' && (!ctx.phone || ctx.own || ctx.beside) ? ctx.s.currentId : null; if (now && now !== heard && (!ears.alone || ear && ear.el === web)) stopListening(); heard = now; // the show starts, so listening here stops: both come out of the same speakers. In headphones it goes on
      if (state.locked && mode === 'arrange') { setMode(null); } if (mode === 'edit' && !menu && !held) fill(); else drawNews();
    },
  };
}

// The two drawers at the side: Offline files, and what is behind the gear: the checks, help when something is wrong, and the settings.
import { THIS, THERE, There } from './device.js';
import { isSetUp, onWindows, saveSetup } from './setup.js';
import { askDoor, doorNews, letThemIn, watchDoor, wrongToday } from './door.js';
import { FADES, LOOPS, allFades, allParts, displayName, fileSize, isPlaceholder, isTube, laterFiles, limitSpeech, longestFade, loopMost, mainDisplay, mostFade, partOf, resetNews, speechMost, tellDisplays, titleOf, tubeOf, usualFades } from './logic.js';
import { dlJobs, dlKey, downloadTube } from './tubedl.js';
import { NAME_MOST, clean, me } from './me.js';
import { PLAN } from './plan.js';
import { THEMES, theme } from './theme.js';
import { STEPS, setStep, stepOf } from './keys.js';
import { onlinePart, thumbOf } from './store.js';
import { isCode } from './code.js';
import { $, $$, FACES, ask, askCode, askText, esc, faceFiles, faceOf, fileWords, icon, lever, put, setSlide, words } from './ui.js';

const offlineVersion = location.port === '8722', count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, some = (list, n = 5) => `${list.slice(0, n).map(esc).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`;
const day = at => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`, warns = text => `<li class="warns">${icon('warn')}<span>${text}</span></li>`;
const key = (job, text, { sign = '', off = false, cls = '' } = {}) => `<button class="key ${cls}" data-gear="${job}"${off ? ' disabled' : ''}>${sign ? icon(sign) : ''}<span>${text}</span></button>`;
const TABS = [['settings', 'Settings', 'gear'], ['checks', 'Checks', 'check'], ['help', 'Something wrong?', 'help']];

export function startDrawers(ctx, redraw) {
  const { state, link, phone } = ctx, box = document.createElement('aside'); box.className = 'drawer'; box.hidden = true; $('#page').append(box); let which = null, tab = 'settings', version = '', note = '', updating = false, cleared = false, from = null;
  box.innerHTML = `<div class="bar"><h2></h2><span class="gap"></span><button class="square bare" data-gear="close" aria-label="Close">${icon('close')}</button></div><div class="tabs" role="tablist">${TABS.map(([id, name, sign]) => `<button class="tab" role="tab" data-part="${id}">${icon(sign)}${name}</button>`).join('')}</div><div class="in"></div>`;
  const inside = $('.in', box), here = THIS, says = () => ctx.s, hasLaptop = () => !!link.box && link.room?.open;
  // Every page is the newest one when it is opened. But the laptop keeps its version while the projector is on, and a page can stay open for days. So both look by themselves whether there is a newer one, and say so. ahead: that one. looked: there was an answer. note: what is said about it, ready for the page.
  let ahead = '', looked = false; const online = () => fetch('/files.json', { cache: 'no-store', signal: AbortSignal.timeout?.(20000) }).then(r => r.ok ? r.json() : { error: r.status === 401 ? 'signed-out' : 'offline' }).catch(() => ({ error: 'offline' }));
  const ownVersion = async () => { version ||= await caches?.open('version').then(c => c.match('/__now')).then(r => r?.text()).catch(() => '') || ''; return version; };
  const peek = async () => { if (!await ownVersion() || offlineVersion || updating || document.visibilityState === 'hidden') return; const { version: there } = await online(); if (!there || updating) return; looked = true; ahead = there === version ? '' : there; if (ahead) note = ''; redraw(); };
  ownVersion().then(redraw).then(peek); setInterval(peek, 300000); addEventListener('online', peek); document.addEventListener('visibilitychange', peek);

  let free = null; // whether this laptop is set up to open and fill its projector without a click
  function open(what, at = null) {
    if (which === what && !at) return close(); which = what; tab = at || 'settings'; box.hidden = false; from = document.activeElement; $('h2', box).textContent = what === 'gear' ? 'Settings and checks' : 'Offline files'; $('.tabs', box).hidden = what !== 'gear'; inside.scrollTop = 0; inside.kept = null; picking = false; trouble = '';
    for (const [id, x] of [['#gear', 'gear'], ['#offlineKey', 'offline']]) $(id)?.setAttribute('aria-expanded', String(x === what)); if (what === 'gear') { look(); peek(); if (ctx.keys) isSetUp().then(x => { free = x; redraw(); }); } redraw(); if (from && from !== document.body) $('[data-gear=close]', box).focus({ preventScroll: true }); // opened with the keyboard
  }
  function close() { if (!which) return; which = null; box.hidden = true; for (const id of ['#gear', '#offlineKey']) $(id)?.setAttribute('aria-expanded', 'false'); from?.focus?.({ preventScroll: true }); from?.blur?.(); }
  // The checks are made again each time they are opened, and while they are looked at. So a phone never shows an old tick.
  // On a phone the last answer stays, in grey, until the new one is there. seen: which answer that was. An older version of the laptop doesn't number them.
  let old = null, seen = 0, askedAt = 0; const fresh = () => !phone || !!state.checked && (seen === undefined || state.desk?.checkedAt !== seen);
  const look = () => { if (onlinePart) askDoor(redraw); if (phone && hasLaptop()) { old = state.checked || old; seen = state.desk?.checkedAt; if (seen === undefined) state.checked = null; askedAt = Date.now(); } return check(); };
  const check = () => !phone ? state.checks() : hasLaptop() ? link.order('job', { job: 'checks' }) : null; setInterval(() => { if (which === 'gear' && tab === 'checks' && document.visibilityState === 'visible') check(); }, 8000);
  // The keys of the show rest while a drawer lies over it. They turn its pages.
  function turn(e) {
    if (e.target.matches?.('button,a,summary') && ['Enter', ' '].includes(e.key)) return; const by = { PageDown: 0.85, ' ': 0.85, PageUp: -0.85, ArrowDown: 0.12, ArrowUp: -0.12, Home: -99, End: 99 }[e.key]; if (!by) return;
    e.preventDefault(); inside.scrollBy({ top: inside.clientHeight * by });
  }
  if (onlinePart) watchDoor(() => which === 'gear', redraw);

  function draw() {
    const news = !!ahead && !state.show?.lock, gear = $('#gear'); if (gear.classList.contains('news') !== news) { gear.classList.toggle('news', news); gear.setAttribute('aria-label', `Settings, checks and help${news ? '. New update available' : ''}`); gear.title = news ? 'New update available' : ''; } // not while it is locked for the event
    if (!which || !state.show) return; for (const b of $$('.tab', box)) b.setAttribute('aria-selected', String(b.dataset.part === tab));
    if (which === 'offline') return put(inside, offline()); const html = { checks, help, settings }[tab](); put(inside, html); for (const el of inside.querySelectorAll('[data-fade]')) { const v = el.dataset.fade === 'all' ? longestFade(state.show) : state.show[el.dataset.fade]; setSlide(el, v); words(el.nextElementSibling, `${v && Math.max(0.1, Math.round(v * 10) / 10)} s`); } const limit = $('#speechMost', inside); if (limit) { const v = Math.round(speechMost(state.show) * 100); setSlide(limit, v); words(limit.nextElementSibling, `${v}%`); const loops = $('#loopMost', inside); setSlide(loops, loopMost(state.show)); words(loops.nextElementSibling, `${loopMost(state.show)}`); }
    const info = $('[data-gear=limitSays]', inside);
    if (info && !info.onclick) speechHelp(info);
  }

  // ---- Checks ----
  function checks() {
    const now = fresh(), off = phone && !!link.barred, list = (now ? state.checked : off ? null : old) || [], s = says(), bad = list.filter(x => !x.ok);
    return `${phone && !hasLaptop() ? '' : `<section><div class="r"><h3>${phone ? now ? There : off ? link.outWords : Date.now() - askedAt > 6000 ? `${There} didn’t answer` : `Checking ${THERE}…` : !list.length ? 'Checking…' : bad.length ? count(bad.length, 'thing to fix', 'things to fix') : 'All ready'}</h3><span class="gap"></span><button class="little" data-gear="again">Check again</button></div>
      <ul class="checks${now || off ? '' : ' old'}">${[...bad, ...list.filter(x => x.ok)].map(x => `<li class="${x.ok || !now ? '' : 'bad'}">${icon(!now ? 'clock' : x.ok ? 'tick' : 'warn')}<span>${esc(x.text)}</span></li>`).join('')}</ul></section>`}
    <section><div class="pair">${key('sound', 'Play a test sound', { sign: 'volume', off: !ctx.can })}${key('clear', cleared ? 'Cleared' : 'Start from the top', { sign: cleared ? 'tick' : 'up', off: !ctx.can })}</div></section>
    ${!version ? '' : `<section><h3>Version ${esc(version)}</h3>${ahead ? `<p class="tag">${icon('download')} New update available</p>` : looked ? '<p>You have the newest version</p>' : ''}</section>`}
    ${onlinePart && doorNews() ? `<section><h3>Signing in</h3><p>${wrongToday() ? `${count(wrongToday(), 'wrong password')} today` : 'They can try again now'}</p>${wrongToday() ? `<div class="pair">${key('door', 'Let them try again')}</div>` : ''}</section>` : ''}
    <section><h3>If the laptop fails</h3><div class="pair"><a class="key" href="/backup-plan.html" target="_blank">${icon('note')}<span>Open and print the backup plan</span></a></div></section>`;
  }

  // ---- Something wrong? ----
  // Which phones may press. The switch for all of them is at the top of the page.
  const signFor = kind => /tablet|iPad/.test(kind) ? 'tablet' : /^Laptop/.test(kind) ? 'laptop' : 'phone';
  const onePhone = x => `<li>${icon(signFor(x.kind))}<span class="words"><b>${esc(x.name || x.kind)}</b><small>${[x.here ? 'Connected' : `Last here ${day(x.seen)}`, x.name && esc(x.kind)].filter(Boolean).join(' · ')}</small></span><button class="square bare" ${x.here ? 'data-called' : 'data-forget'}="${esc(x.id)}" aria-label="${x.here ? 'Change the name of' : 'Remove'} ${esc(x.name || x.kind)}">${icon(x.here ? 'pencil' : 'bin')}</button>${lever('', '', x.on, `data-one="${esc(x.id)}" aria-label="${esc(x.name || x.kind)}"`)}</li>`;
  const phones = () => { const r = link.relay, n = r ? r.list.filter(x => x.here).length + r.late || r.phones : 0; return phone || offlineVersion ? '' : `<section><div class="r"><h3>Remote control</h3><small>${r?.allowed === false ? 'Off · ' : ''}${n ? `${count(n, 'device')} connected` : r?.online ? 'No other device connected' : 'No internet'}</small></div><ul class="files phones">${(r?.list || []).map(onePhone).join('')}<li>${icon('phone')}<span class="words"><b>New devices</b></span>${lever('phonesNew', '', r?.fresh !== false, 'aria-label="New devices"')}</li></ul>${r?.late ? `<p class="tag">${icon('warn')} ${r.late === 1 ? 'One device has' : `${r.late} devices have`} an older version. Open the page there again</p>` : ''}</section>`; };
  // The name of this device, the way the others show it. With two laptops it says which projector is which.
  const mine = () => (phone || onlinePart) && !offlineVersion ? `<section><div class="r"><h3>Name of ${THIS}</h3><small>${esc(me.name || 'None')}</small><span class="gap"></span><button class="little" data-gear="mine">${me.name ? 'Change' : 'Add'}</button></div></section>` : '';
  const help = () => `<section>${[PLAN[1], PLAN[0], PLAN[2]].map(g => `<h3>${g.group}</h3><div>${g.rows.map(r => `<details><summary>${r.what}</summary><p><b>${r.do}</b> ${r.self}</p></details>`).join('')}</div>`).join('')}</section>`;

  // ---- Settings ----
  // The displays, in their order, and + for one more: a picture or a video from the library, or a file. With only one there is nothing to take out.
  let picking = false, adding = '', trouble = ''; const file = Object.assign(document.createElement('input'), { type: 'file', hidden: true, accept: 'image/*,video/*,.mp4,.mkv' }); box.append(file);
  const choices = show => faceFiles(show, show.displays);
  function displays(show) {
    const off = state.locked || adding ? ' disabled' : '', main = mainDisplay(show), several = show.displays.length > 1, open = picking && !off;
    const mine = show.displays.map(id => { const f = show.files[id], name = displayName(show, id); return `<div class="shot${several && id === main ? ' on' : ''}" title="${esc(titleOf(f))}">${several ? `<button class="take" data-current="${id}" aria-pressed="${id === main}"${off}>${faceOf(f)}<small>${name}${id === main ? ' · Current' : ''}</small></button>` : faceOf(f)}${several ? `<button class="square" data-unface="${id}" aria-label="Take out ${name}" title="Take out ${name}"${off}>${icon('close')}</button>` : ''}</div>`; }).join('');
    const more = open ? `<div class="shots pick"><button class="shot add" data-gear="faceFile">${icon('plus')}<small>File</small></button>${choices(show).map(f => `<button class="shot" data-face="${f.id}" title="${esc(titleOf(f))}">${faceOf(f)}<small>${esc(titleOf(f))}</small></button>`).join('')}</div>` : '';
    return `<section><h3>Display</h3><div class="shots">${mine}<button class="shot add" data-gear="face" aria-label="Add a picture or a video" title="Add a picture or a video" aria-expanded="${!!open}"${off}>${icon(open ? 'close' : 'plus')}</button></div>${more}${adding ? `<p>${esc(adding)}</p>` : trouble ? `<p class="tag">${icon('warn')} ${esc(trouble)}</p>` : ''}</section>`;
  }
  const faces = change => { picking = false; trouble = ''; state.edit(show => { change(show); show.displays = show.displays.filter(id => FACES.includes(show.files[id]?.type)); tellDisplays(show); }); };
  file.addEventListener('change', async () => {
    const [f] = file.files; file.value = ''; if (!f || state.locked) return; adding = `Adding ${f.name}`; picking = false; trouble = ''; redraw(); const { only } = state; state.only = ''; const ids = await state.addFiles([f]).catch(() => []); state.only ||= only; adding = '';
    const id = ids.find(x => FACES.includes(state.show.files[x]?.type)); if (id) faces(show => { if (!show.displays.includes(id)) show.displays.push(id); }); else trouble = state.failures.at(-1)?.why || 'That isn’t a picture or a video'; redraw();
  });
  const FADE_NAMES = { fade: ['Change item', 'Fade when you change the item'], fadeSong: ['Change song', 'Fade when you change the song inside an item'], fadePause: ['Pause and Play', 'Fade when you press Pause, and when you press Play after it'], fadeSeek: ['Timeline and Restart', 'Fade when you go to another place on the timeline, or press Restart'], fadeMute: ['Mute and Speech', 'Fade when you press Mute or Speech'], fadeBed: ['Background', 'Fade when the background comes and goes'], fadeDisplay: ['Display and photos', 'Fade when you press Display, and from one photo to the next'] };
  // shape: how the fades were before the slider for all of them moved, and what it made of them. So they keep their proportions, however often it moves.
  let fades = false, shape = null;
  function speechHelp(button) {
    const note = $('#speechHelp', inside);
    const show = on => {
      note.hidden = !on;
      button.setAttribute('aria-expanded', String(on));
      if (on) note.classList.toggle('below', note.parentElement.getBoundingClientRect().top - inside.getBoundingClientRect().top < note.offsetHeight);
    };
    let hovering = false;
    button.onpointerenter = e => { if (e.pointerType === 'mouse') { hovering = true; show(true); } };
    button.onpointerleave = e => { if (e.pointerType === 'mouse') { hovering = false; show(button.matches(':focus-visible')); } };
    button.onfocus = () => { if (button.matches(':focus-visible')) show(true); };
    button.onblur = () => show(hovering);
    note.onclick = () => show(false);
    button.onclick = e => { e.stopPropagation(); if (!hovering) show(note.hidden); };
  }
   const fader = (k, says) => `<input type="range" id="fade-${k}" data-fade="${k}" min="0" max="${mostFade(k)}" step="${mostFade(k) > 5 ? 0.5 : 0.1}" aria-label="${says}, seconds"${state.locked ? ' disabled' : ''}><output></output>`;
  function settings() {
    const { show } = state, usb = JSON.parse(localStorage.getItem('usb') || 'null'), news = resetNews(show), later = laterFiles(show).length, hand = ctx.keys && !link.barred; // hand: a laptop, also one that follows, when it may control the show
    // In the order of how often they are needed and how much depends on them: first what is used at the event, then what is done before it, last what is set once.
    return `${!ahead ? '' : `<section id="newer"><h3>New update available</h3>${note ? `<p>${note}</p>` : ''}${!phone && link.on ? `<p class="tag">${icon('warn')} The projector closes, and has to be opened again</p>` : ''}<div class="pair">${key('update', 'Get the newest version', { sign: 'download', off: updating, cls: 'go' })}</div></section>`}
    ${link.barred ? `<section><p class="tag">${icon('warn')} ${esc(link.outWords)}</p></section>` : ''}
    ${displays(show)}
    <section id="limit"><div class="fader"><h3><label for="speechMost">Speech sound limit</label><button class="about" data-gear="limitSays" aria-label="What is the speech sound limit?" aria-controls="speechHelp" aria-describedby="speechHelp" aria-expanded="false">${icon('info')}</button></h3><input type="range" id="speechMost" min="0" max="100" step="5" aria-label="The loudest that music can be during a speech, percent"${link.barred ? ' disabled' : ''}><output></output></div><p id="speechHelp" role="tooltip" hidden>Limits music during Speech and restores normal volume afterward. Changes are saved for the next speech.</p></section>
    ${!hand ? '' : `<section id="keySteps"><h3>Keys</h3>${[['volume', 'Volume with + and −', '%'], ['time', 'Timeline with &lt; and &gt;', ' s']].map(([k, name, unit]) => `<div class="r"><span>${name}</span><span class="gap"></span><div class="seg" role="radiogroup" aria-label="${name}">${STEPS[k].map(v => `<button role="radio" aria-checked="${stepOf(k) === v}" data-step="${k}" data-by="${v}">${v}${unit}</button>`).join('')}</div></div>`).join('')}</section>`}
    <section id="fades"><div class="fader"><h3><button class="opens" data-gear="fades" aria-expanded="${fades}">Fades${icon('down')}</button></h3>${fader('all', 'All fades together')}</div>${fades ? `<div>${Object.entries(FADE_NAMES).map(([k, [name, says]]) => `<label class="fader"><span>${name}</span>${fader(k, says)}</label>`).join('')}</div>${lever('returnDisplay', 'Return to Display on pause or stop', show.returnDisplay, state.locked ? 'disabled' : '')}<div class="pair">${key('fadesBack', 'Reset to default', { sign: 'back', off: state.locked || Object.entries(usualFades(show)).every(([k, v]) => show[k] === v) })}</div>` : ''}</section>
    <section id="loops"><div class="fader"><h3><label for="loopMost">Best loops up to</label></h3><input type="range" id="loopMost" min="${LOOPS.least}" max="${LOOPS.most}" step="10" aria-label="The most places where an endless song goes back"${state.locked ? ' disabled' : ''}><output></output></div></section>
    ${phones()}
    ${!ctx.keys || offlineVersion || !onlinePart || !onWindows || free === null ? '' : `<section id="afar"><h3>Projector without a click</h3>${free ? '' : '<p>Open this file once on this laptop, then restart the browser. If Windows blocks it: right click it, Properties, tick Unblock.</p>'}<div class="pair">${key(free ? 'unsetup' : 'setup', free ? 'Get the undo file' : 'Get the setup file', { sign: 'download' })}</div></section>`}
    ${ctx.ears.settings()}
    ${link.barred ? '' : `<section><h3>Default</h3>${show.def ? `<p>${news || later ? `Saved ${day(show.def.at)}` : 'This is the default'}</p>` : ''}<div class="pair">${key('reset', 'Reset to default', { sign: 'back', off: !news || show.lock })}${key('default', 'Make this the default', { sign: 'tick', off: show.lock || show.def && !news && !later || !show.parts.length })}</div>${show.lock ? `<small>${icon('lock')} Locked for the event</small>` : ''}</section>`}
    ${onlinePart ? `<section><div class="r"><h3>Sync files automatically</h3><span class="gap"></span>${lever('autoSync', '', state.autoSync, 'aria-label="Sync files automatically"')}</div></section>` : ''}
    ${!hand ? '' : `<section><h3>USB stick</h3><p>${usb ? `Saved ${day(usb.when)}, ${count(usb.files, 'file')}, ${fileSize(usb.bytes)}` : 'Not saved yet'}</p>${usb && usb.changed !== show.changed ? `<p class="tag">${icon('warn')} The show has changed since then</p>` : ''}<div class="pair">${key('usb', 'Save to a USB stick', { sign: 'download', off: !show.parts.length || state.busy && !state.busy.quiet || !('showDirectoryPicker' in window) })}</div></section>${offlineVersion ? '' : `<section><h3>For a laptop without internet</h3><p>Save a USB stick first. Then right click this zip, choose Extract All and open “Start Walimatulurus”.</p><div class="pair"><a class="key" href="/offline.zip" download>${icon('download')}<span>Download the software</span></a></div></section>`}`}
    ${mine()}
    <section><h3>Theme</h3><div class="seg" role="radiogroup" aria-label="Theme" id="themes">${Object.entries(THEMES).map(([id, name]) => `<button role="radio" aria-checked="${theme.now === id}" data-theme="${id}">${name}</button>`).join('')}</div></section>
    <section><div class="r"><h3>Show key for karaoke</h3><span class="gap"></span>${lever('keyOn', '', show.showKey, `aria-label="Show key for karaoke"${link.barred ? ' disabled' : ''}`)}</div></section>`;
  }
  const waits = () => state.busy && !state.busy.quiet ? 'Files are still being copied' : '';
  // For every device that may control the show. What a reset takes out and puts back is told first, by name. It deletes no file.
  async function reset() {
    const news = resetNews(state.show); if (!news) return; const { removed, back, changed } = news, lines = [
      removed.length && `<li>Removes ${count(removed.length, 'item')}: ${some(removed)}</li>`, back.length && `<li>Puts back ${count(back.length, 'item')}: ${some(back)}</li>`,
      changed.length && `<li>Undoes the changes in ${count(changed.length, 'item')}: ${some(changed)}</li>`, news.again && `<li>Puts back ${count(news.again, 'file')}</li>`, news.order && '<li>Puts back the order</li>', news.beds && '<li>Puts back the backgrounds</li>', news.settings && '<li>Puts back the settings</li>',
      says() && says().state !== 'waiting' && warns(ctx.own ? 'An item is on now' : 'Guests see or hear an item now')].filter(Boolean);
    if (await askCode('Reset to default?', [['yes', 'Reset', 'go'], ['no', 'Cancel']], lines, waits, isCode) === 'yes') await state.reset();
  }
  async function keep() {
    const { show } = state, held = Object.values(show.files).filter(isPlaceholder).length, stop = () => waits() || (state.notOnline ? `${count(state.notOnline, 'file isn’t', 'files aren’t')} online yet` : '');
    if (await askCode('Make this the default?', [['yes', 'Make this the default', 'go'], ['no', 'Cancel']], [`<li>A reset then goes back to these ${count(allParts(show).length, 'item')} and ${count(Object.keys(show.files).length, 'file')}</li>`, ...(held ? [warns(`${count(held, 'placeholder is', 'placeholders are')} still in it`)] : [])], stop, isCode) === 'yes') await state.keepDefault();
  }

  // ---- Offline files ----
  let batch = null, batchLabel = '';
  const linksOf = () => Object.values(state.show.files).filter(isTube);
  function downloadLink(id, signal) {
    const file = state.show.files[id];
    if (!isTube(file) || state.locked || dlJobs.size || phone && link.barred) return;
    const video = tubeOf(id), name = titleOf(file).replace(/\.yt$/, '');
    return downloadTube({ video, name }, state, redraw, file.type === 'song', { signal, linkId: id });
  }
  async function downloadAll() {
    if (batch || dlJobs.size) return;
    const ids = state.locked ? [] : linksOf().map(f => f.id);
    if (!ids.length) return state.download();
    const showId = state.show.id;
    batch = new AbortController();
    redraw();
    try {
      await state.makeWay();
      if (state.toDownload.length) await state.download();
      for (const [i, id] of ids.entries()) {
        if (batch.signal.aborted || state.locked || state.show.id !== showId || !navigator.onLine) break;
        batchLabel = `YouTube · ${i + 1} of ${ids.length}`;
        await downloadLink(id, batch.signal);
      }
    } finally {
      batch = null; batchLabel = '';
      redraw();
    }
  }
  function offline() {
    const { show } = state, ytLinks = linksOf(), all = Object.values(show.files).filter(f => !isTube(f)), far = state.toDownload, size = fileSize(far.reduce((a, f) => a + f.size - (state.begun.get(f.id) || 0), 0)), late = all.filter(f => !f.online && state.away.has(f.id)).length, f = state.folder, r = link.relay, now = state.busy, busy = !!now && !now.quiet, net = navigator.onLine, unsaved = phone ? 0 : state.notOnline, inFolder = state.notInFolder?.length || 0;
    const going = now && `<div class="says"><p>${esc(now.text)}</p><span class="load"><i style="width:${Math.round(now.done * 100)}%"></i></span>${now.canStop ? '<button class="little" data-gear="stop">Stop</button>' : ''}</div>`, failed = state.failures.length ? `<div class="says bad">${icon('warn')}<p>${state.failures.slice(0, 4).map(x => `<b>${esc(x.name)}</b>: ${esc(x.why)}`).join('<br>')}</p><button class="little" data-gear="seen">OK</button></div>` : '';
    if (!onlinePart) return `<section><h3>${f ? esc(f.name) : 'Folder or USB stick'}</h3>${going || ''}${failed}<div class="pair">${f ? key('get', 'Get new files', { sign: 'download', cls: 'go', off: busy || show.lock }) + key('send', 'Send the order', { sign: 'up', off: busy }) + key('connect', 'Change') : key('connect', 'Connect it', { sign: 'folder', cls: 'go' })}</div></section>`;
    const row = x => { const w = fileWords(x), g = state.getting, now = !!g?.going.has(x.id), waiting = g && !now && g.list.includes(x.id) && !g.over.has(x.id), part = state.begun.get(x.id), is = !state.away.has(x.id);
      return `<li><span class="tile">${icon({ song: 'music', photo: 'photos', video: 'video' }[x.type])}${thumbOf(x) ? `<img src="${esc(thumbOf(x))}" alt="">` : ''}</span><span class="words"><b>${esc(w.title)}</b><small>${fileSize(x.size)}${!is && part ? ` · ${Math.round(part / x.size * 100)}%` : ''}</small></span>${is ? `<span class="a">${icon('tick')}</span>` : !x.online ? '<small class="tag">Not online yet</small>' : waiting || now ? `<small>${now ? 'Downloading' : 'Waiting'}</small>` : `<button class="square" data-get="${x.id}" aria-label="Download ${esc(w.title)}"${batch || dlJobs.size || busy && !g ? ' disabled' : ''}>${icon('download')}</button>`}</li>`; };
    const list = [...far, ...all.filter(x => !far.includes(x) && state.away.has(x.id)), ...all.filter(x => !state.away.has(x.id))];
    const ytRow = x => {
      const audio = x.type === 'song', w = fileWords(x), v = tubeOf(x.id), k = dlKey(v, audio), job = dlJobs.get(k);
      const button = `<button class="square" data-ytdl="${x.id}" aria-label="Download ${esc(w.title)} as ${audio ? 'MP3' : 'MP4'}"${busy || !net || dlJobs.size || batch || state.locked || phone && link.barred ? ' disabled' : ''}>${icon('download')}</button>`;
      return `<li data-yt-offline="${esc(k)}"><span class="tile">${icon(audio ? 'music' : 'video')}</span><span class="words"><b>${esc(w.title)}</b><small>YouTube link · ${audio ? 'MP3 (Music)' : 'MP4 (Videos)'}</small></span>${job ? `<small class="dljob">${esc(job.label)}</small>` : button}</li>`;
    };
    const pending = far.length + (state.locked ? 0 : ytLinks.length);
    const heading = far.length ? `${count(far.length, 'file')} not on ${here} yet` : late ? `${count(late, 'file isn’t', 'files aren’t')} online yet` : ytLinks.length ? 'YouTube links need internet' : batch || dlJobs.size ? 'Saving files…' : all.length ? `All files are on ${here}` : 'No files yet';
    const action = (state.continues ? 'Continue download' : 'Download all') + (ytLinks.length && !state.locked ? ` (${pending})` : `, ${size}`);
    const stop = batch && !now?.canStop ? `<div class="pair"><span>${batchLabel}</span>${key('stop', 'Stop')}</div>` : '';
    return `<section><h3>${heading}</h3>${going || ''}${failed}${stop}${pending && !batch && (!state.getting || state.getting.quiet) ? `<div class="pair">${key('download', action, { sign: 'download', cls: 'go', off: busy || !net || dlJobs.size })}</div>` : ''}${!net && pending ? `<p class="tag">${icon('warn')} No internet</p>` : ''}${ytLinks.length ? `<p class="tag">${icon('warn')} ${phone && link.barred ? 'YouTube downloads follow this device’s Remote control switch (off on the laptop)' : state.locked ? 'Unlock to download YouTube links' : 'Downloads replace links in both events and Background'}</p>` : ''}</section>
    ${ytLinks.length ? `<section><h3>${count(ytLinks.length, 'YouTube link')} in your library</h3><ul class="files">${ytLinks.map(ytRow).join('')}</ul></section>` : ''}
    ${phone && state.desk?.away ? `<section><h3>${There}</h3><p>${count(state.desk.away, 'file plays', 'files play')} from the internet there</p><div class="pair">${key('desk', `Download files there, ${fileSize(state.desk.awaySize)}`, { sign: 'download', off: !!state.desk.busy && !state.desk.busy.quiet })}</div></section>` : ''}
    ${phone ? '' : `<section><h3>Online</h3><p>${r?.signedOut ? '<a href="/login">Sign in again</a> to save online' : !r?.online ? 'No internet' : r.saving ? `Saving ${esc(r.saving.name)}, ${Math.round(r.saving.done * 100)}%` : unsaved ? `${count(unsaved, 'file')} still to save` : r.making ? `Making a smaller copy of ${esc(r.making.name)}, ${Math.round(r.making.done * 100)}%` : 'All files are saved online'}</p></section>
    <section><h3>Google Drive folder</h3><p>${f ? esc(f.name) : 'None chosen'}</p>${f && !show.lock && state.folderReady && state.folderGone ? `<p class="tag">${icon('warn')} It can’t be found. Start Google Drive</p>` : f && !show.lock && !state.folderReady ? `<p class="tag">${icon('warn')} New files there don’t come in until you press “Get new files”</p>` : ''}<div class="pair">${f ? `${inFolder ? key('toFolder', `Save ${count(inFolder, 'file')} there`, { sign: 'up', off: busy }) : ''}${key('get', 'Get new files', { sign: 'download', off: busy || show.lock })}${key('connect', 'Change', { off: busy })}` : key('connect', 'Choose the folder', { sign: 'folder', off: busy || !window.showDirectoryPicker })}</div></section>`}
    ${list.length ? `<section><ul class="files">${list.map(row).join('')}</ul></section>` : ''}`;
  }

  // ---- presses ----
  const tried = work => Promise.resolve(work).catch(error => { if (error.name !== 'AbortError') { state.busy = null; state.failures = [{ name: 'The shared folder', why: error.message }]; state.fire(); } });
  const jobs = {
    close, fades: () => { fades = !fades; }, fadesBack: () => state.edit(show => Object.assign(show, usualFades(show))), mine: async () => { const to = await askText(`Name of ${THIS}`, me.name, { most: NAME_MOST, more: 'autocapitalize="words"' }); if (to !== null) { if (phone) link.rename(to); else me.name = to; redraw(); } }, face: () => { trouble = ''; if (!picking && !choices(state.show).length) return file.click(); picking = !picking; }, faceFile: () => file.click(), again: look, sound: () => ctx.say('testSound'), clear: async () => {
      const { s } = ctx, n = s?.doneIds?.filter(id => partOf(ctx.show, id)).length || 0, on = s && s.state !== 'waiting' && (partOf(ctx.show, s.currentId)?.name || s.gone?.name || 'The item'); if ((n || on) && await ask('Start from the top?', [['yes', 'Start from the top', 'go'], ['no', 'Cancel']], [...(on ? [warns(`“${esc(on)}” stops`)] : []), `<li>${n ? `Takes away ${count(n, 'tick')} and goes` : 'Goes'} back to item 01</li>`]) !== 'yes') return;
      ctx.say('startOver'); cleared = true; setTimeout(() => { cleared = false; redraw(); }, 3000); }, door: () => letThemIn(redraw), setup: () => saveSetup(), unsetup: () => saveSetup(true), reset, default: keep, update, ears: () => ctx.ears.choose(), noEars: () => ctx.ears.forget(),
    usb: () => state.backup().catch(error => { if (error.name !== 'AbortError') { state.busy = null; state.failures = [{ name: 'The backup', why: error.message }]; } }), stop: () => { batch?.abort(); state.stop(); }, seen: () => { state.failures = []; }, download: () => tried(downloadAll()), desk: () => state.job('download'),
    connect: () => tried(state.connectFolder().then(ok => ok && !state.locked && state.get())), get: () => tried(state.get()), send: () => tried(state.send()), toFolder: () => tried(state.needFolder().then(ok => ok && state.toFolder())),
  };
  async function update() {
    if (updating) return; updating = true; const tell = text => { note = text; redraw(); }; tell('Looking for a newer version…'); try { tell(await newest(tell)); } finally { updating = false; }
  }
  // Only when there really is a newer one, and it would stop something, somebody is asked.
  async function newest(tell) {
    const got = await online(); if (got.version && got.version === version) { ahead = ''; return ''; }
    const s = says(), stops = [s && (s.state !== 'waiting' || s.bed) && (!phone || ctx.own) && warns(phone ? `What plays on ${THIS} stops` : 'Guests see or hear something now. It stops, and the projector has to be opened again'), state.show.lock && warns('Locked for the event')].filter(Boolean);
    if (got.version && stops.length) { tell(''); if (await ask('Update now?', [['yes', 'Update', 'bad'], ['no', 'Cancel']], stops) !== 'yes') return ''; tell('Getting it…'); }
    const worker = navigator.serviceWorker?.controller || (await navigator.serviceWorker?.getRegistration())?.active, way = new MessageChannel(); // a page that was opened with Ctrl + F5 has no controller
    const answer = worker ? await new Promise(ok => { way.port1.onmessage = m => ok(m.data); setTimeout(() => ok({ error: 'time' }), 60000); worker.postMessage('update', [way.port2]); }) : { error: 'none' };
    if (answer.version && answer.version !== version) { if (!phone) link.say('close'); setTimeout(() => location.reload(), 600); return 'Updated. Opening it now.'; }
    if (answer.version) ahead = ''; return answer.version ? '' : answer.error === 'signed-out' ? '<a href="/login">Sign in again</a> first' : 'No newer version could be fetched. Check the internet.';
  }
  box.addEventListener('click', async e => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b || b.disabled) return; if (e.detail) b.blur(); const d = b.dataset; if (d.part) { tab = d.part; inside.scrollTop = 0; return redraw(); }
    if (d.face) { faces(show => { if (!show.displays.includes(d.face)) show.displays.push(d.face); }); return redraw(); }
    if (d.current) { faces(show => { show.current = d.current; }); return redraw(); }
    if (d.unface) { faces(show => { if (show.displays.length > 1) show.displays = show.displays.filter(id => id !== d.unface); }); return redraw(); }
    if (d.get) { if (!batch && !dlJobs.size) tried(state.download([d.get])); return redraw(); }
    if (d.ytdl && !batch) return downloadLink(d.ytdl);
    if (d.one) { const on = b.getAttribute('aria-checked') !== 'true', x = link.relay?.list?.find(x => x.id === d.one); ctx.say('phones', { id: d.one, on }); if (x) x.on = on; return redraw(); }
    if (d.called) { const x = link.relay?.list?.find(x => x.id === d.called), to = x && await askText(`Name of this ${signFor(x.kind)}`, x.name, { most: NAME_MOST, more: 'autocapitalize="words"' }); if (typeof to === 'string') { ctx.say('phones', { id: d.called, name: clean(to) }); const now = link.relay?.list?.find(x => x.id === d.called); if (now) now.name = clean(to); } return redraw(); }
    if (d.forget) { ctx.say('phones', { id: d.forget, forget: true }); if (link.relay) link.relay.list = link.relay.list.filter(x => x.id !== d.forget); return redraw(); }
    if (b.id === 'phonesNew') { const fresh = b.getAttribute('aria-checked') !== 'true'; ctx.say('phones', { fresh }); if (link.relay) link.relay.fresh = fresh; return redraw(); }
    if (d.step) { setStep(d.step, Number(d.by)); return redraw(); }
    if (d.theme) { theme.now = d.theme; return redraw(); }
    if (b.id === 'autoSync') { state.autoSync = !state.autoSync; return redraw(); }
    if (b.id === 'returnDisplay') { state.edit(show => { show.returnDisplay = !show.returnDisplay; }); return redraw(); }
    if (b.id === 'keyOn') { state.edit(show => { show.showKey = !show.showKey; }, true); return redraw(); } if (d.gear) { await jobs[d.gear](); redraw(); }
  });
  let before = null; box.addEventListener('change', e => { if (e.target.id === 'speechMost') before = null; }); box.addEventListener('pointerdown', () => { before = null; }); // the limit for a speech, and how it was before its slider moved
  box.addEventListener('input', e => { const { fade } = e.target.dataset, v = Number(e.target.value); if (e.target.id === 'speechMost') { const { speechMost, quietTo, bedQuiet } = state.show; before ||= { speechMost, quietTo, bedQuiet }; return state.edit(show => limitSpeech(show, v / 100, before), true); } if (e.target.id === 'loopMost') return state.edit(show => { show.loopMost = v; }); if (!fade) return; if (fade !== 'all') return state.edit(show => { show[fade] = v; }); if (!shape || FADES.some(k => state.show[k] !== shape.now[k])) shape = { was: Object.fromEntries(FADES.map(k => [k, state.show[k]])) }; shape.now = allFades(shape.was, v); state.edit(show => Object.assign(show, shape.now)); });
  document.addEventListener('pointerdown', e => { if (which && !box.contains(e.target) && !e.target.closest('#gear,#offlineKey,dialog,.menu,#warn')) { close(); redraw(); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && which && !$('dialog[open]')) { e.stopImmediatePropagation(); close(); redraw(); } }, true);
  return { open, close, draw, key: turn, get on() { return which; } };
}

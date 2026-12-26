// Nervous hands, long names, and files that were put in the wrong place: what the guests hear and what the team keeps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { done, media, openItem, pressFiles, saved, seed, shots, showKey, start } from './help.mjs';

// ---- in front of the guests ----
let app, page, big, ids, files, second;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms), pick = name => `file:${files[name]}`;
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && !s.held && s.position > 0.05, `${id} plays`); };
const change = async fn => { const at = await page.evaluate(`(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), part = name => show.parts.find(p => p.name === name); await (${fn})(show, part); await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); return show.changed; })()`); await until(s => s.changed === undefined || s.changed >= at, 'the change arrived'); await wait(500); };
const reset = async (auto = false) => { await change(`show => { show.autoplay = ${auto}; show.background = true; }`); await say('fadeOut', { seconds: 1 }); await say('photoAway'); await until(s => s.state === 'waiting' && !s.fading && !s.bed, 'quiet'); await say('startOver'); await wait(1100); };
const listen = () => page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') { window.st = e.data.status; window.heard?.push(st.key); } }; });

before(async () => {
  app = await start(8761); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await listen();
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  files = await page.evaluate(async () => Object.fromEntries(Object.values((await (await import('/js/store.js')).loadShow()).files).map(f => [f.name.replace(/\.\w+$/, ''), f.id])));
});
after(async () => { await app?.stop(); await second?.stop(); });

test('a photo over a song that has its own picture: the song goes on', async () => {
  await play(ids['First dance']); await wait(400); await say('play', { id: pick('Photo 3') }); let s = await until(s => s.still, 'the photo'); assert.equal(s.currentId, ids['First dance']); assert.equal(s.state, 'playing');
  await say('photoAway'); s = await until(s => !s.still, 'away'); assert.equal(s.state, 'playing'); assert.equal(await big.evaluate(() => document.querySelectorAll('.has-picture.on').length), 1, 'its own picture is back');
});
test('Play pressed twice starts the item once and doesn’t pause it', async () => {
  await reset(); await page.locator('#play').dblclick(); await until(s => s.state === 'playing', 'plays'); await wait(700); let s = await status(); assert.equal(s.state, 'playing'); assert.equal(s.currentId, ids['Guests arrive']);
  await reset(); await say('play', { id: ids['Our story'] }); await wait(300); await say('play', { id: ids['Our story'] }); await wait(500); assert.equal(await big.evaluate(() => [...document.querySelectorAll('video')].filter(v => v.src && !v.paused).length), 1, 'only one of them is heard'); s = await status(); assert.equal(s.undo, null);
});
test('the key of a song never jumps back while it is pressed several times', async () => {
  await change(`(show, part) => { part('Last song').note = 'A guest sings'; }`); await reset(); await play(ids['Last song']); await page.waitForSelector('#under [data-key="1"]'); await page.evaluate(() => { window.heard = []; });
  for (let i = 0; i < 5; i++) { await page.click('#under [data-key="1"]'); await wait(300); } await until(s => s.key === 5, 'five higher'); await wait(1500);
  const seen = await page.evaluate(() => heard.filter(x => x != null)); assert.deepEqual(seen, [...seen].sort((a, b) => a - b), 'only upwards'); assert.equal(seen.at(-1), 5); for (let i = 0; i < 5; i++) await page.click('#under [data-key="-1"]'); await until(s => s.key === 0, 'its own key');
});
test('music that was made quieter for a speech stays quiet when the song ends', async () => {
  await reset(); await play(ids.Cake); await say('quiet', { on: true }); await until(s => s.quiet, 'quieter'); await say('moveTo', { at: 2.4 }); await until(s => s.bed?.sound > 0, 'background music'); await wait(3500); const low = (await status()).bed.sound; assert.equal((await status()).quiet, true);
  await say('quiet', { on: false }); await wait(2500); assert.ok((await status()).bed.sound > low * 2, `quiet ${low}, then ${(await status()).bed.sound}`);
});
test('photos without a song over background music: Speech and Fade out work on that music', async () => {
  await change(`(show, part) => { part('Photo slideshow').songs = []; }`); await reset(); await say('backup'); await until(s => s.bed?.sound > 0.2, 'background music'); await play(ids['Photo slideshow']); const loud = (await until(s => s.bed?.sound > 0.45, 'it goes on, as loud as it gets')).bed.sound;
  await say('quiet', { on: true }); await until(s => s.bed && s.bed.sound < loud / 2, 'quieter'); await say('fadeOut', { seconds: 1 }); await until(s => !s.bed && s.state === 'waiting' && !s.fading, 'all silent'); await wait(1500); assert.equal((await status()).bed, null);
});
test('an item that ends in silence also ends the music under it', async () => {
  await change(`(show, part) => { Object.assign(part('Photo slideshow'), { atEnd: 'silence', photoSeconds: 1 }); part('Photo slideshow').photos.length = 2; }`); await reset(); await say('backup'); await until(s => s.bed, 'background music'); await play(ids['Photo slideshow']); await until(s => s.state === 'waiting', 'ended', 8000); await until(s => !s.bed, 'and silent', 4000); await wait(1500); assert.equal((await status()).bed, null);
});
test('Go back isn’t offered for an item that ended by itself', async () => {
  await reset(true); await play(ids.Cake); await say('moveTo', { at: 2.4 }); const s = await until(s => s.currentId === ids['Photo slideshow'], 'Autoplay went on'); assert.equal(s.undo, null);
});
test('the arrow keys pass over the item that plays', async () => {
  await reset(); await play(ids['Our story']); await page.keyboard.press('ArrowUp'); let s = await until(s => s.chosen, 'the one before is chosen'); assert.equal(s.nextId, ids['Guests arrive']); await page.keyboard.press('Escape'); await until(s => !s.chosen, 'given back');
});
test('a very long name leaves the key buttons free', async () => {
  await change(`(show, part) => { part('Our story').name = 'Evanescence - Bring Me To Life (Official HD Music Video) with the words'; }`); await reset(); await play(ids['Our story']); await wait(900); await play(ids['Last song']); await page.waitForSelector('#under [data-say=goBack]');
  for (const [w, h] of [[1366, 768], [1280, 720]]) { await page.setViewportSize({ width: w, height: h }); await wait(200); assert.equal(await page.evaluate(() => { const b = document.querySelector('#under [data-key="1"]'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, `at ${w}`); await page.screenshot({ path: join(shots, `long-name-${w}.png`) }); }
  await page.setViewportSize({ width: 1366, height: 768 });
});
test('typing a song name first and looking up later still only searches', async () => {
  await page.click('#tabs [data-tab=music]'); await page.click('#search'); await page.keyboard.type('son'); await wait(6500); await page.keyboard.type('g 3'); assert.equal(await page.inputValue('#search'), 'song 3'); assert.equal((await status()).state, 'playing'); assert.equal(await page.locator('#cards .card').count(), 1);
});
test('Enter in the search chooses the song that was found, and doesn’t start it', async () => {
  const { currentId } = await status(); await page.fill('#search', 'song 3'); await page.press('#search', 'Enter'); const s = await until(s => s.nextId === pick('Song 3'), 'chosen, not started', 2500); assert.equal(s.currentId, currentId);
});
test('the letters typed after a list was opened belong to its search, and never to the show', async () => {
  await say('cancel'); await page.click('#tabs [data-tab=videos]'); await page.click('#tabs [data-tab=music]'); await page.keyboard.type('b'); await wait(500); const { black } = await status(); if (black) await say('black', { on: false }); assert.equal(black, false, 'guests don’t get a black screen'); assert.equal(await page.inputValue('#search'), 'b');
});
test('no errors on the projector or the laptop', () => assert.deepEqual(app.errors, []));

// ---- while the files are put in ----
const mime = { mp3: 'audio/mpeg', mp4: 'video/mp4', jpg: 'image/jpeg' };
const made = list => list.map(([name, from]) => ({ name, mimeType: mime[name.split('.').pop()], buffer: Buffer.concat([readFileSync(join(media, from)), Buffer.from(name)]) }));
const add = async (p, ...list) => { await (await pressFiles(p)).setFiles(made(list)); await idle(p); }; // into the open list
const first = async (p, ...list) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('#list [data-edit=files]')]); await c.setFiles(made(list)); await idle(p); }; // the first items of an empty show
// Files from a folder of the computer, let go under the last item of the run of show.
const drop = async (p, ...list) => { await tab(p, 'day'); await p.evaluate(list => { const d = new DataTransfer(), r = [...document.querySelectorAll('#list .row')].at(-1).getBoundingClientRect(), how = { bubbles: true, cancelable: true, dataTransfer: d, clientX: r.x + r.width / 2, clientY: r.bottom + 10 }; for (const [name, type, b] of list) d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name, { type })); const el = document.elementFromPoint(how.clientX, how.clientY); for (const t of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(t, how)); }, made(list).map(f => [f.name, f.mimeType, f.buffer.toString('base64')])); await idle(p); };
const idle = async p => { await p.waitForTimeout(300); for (let i = 0; i < 200 && await p.locator('#news .load').count(); i++) await p.waitForTimeout(100); await p.waitForTimeout(600); };
const tab = (p, list) => p.click(`#tabs [data-tab=${list}]`), news = p => p.locator('#news').innerText().then(x => x.replace(/\s+/g, ' ')), names = p => p.evaluate(() => [...document.querySelectorAll('#list .row .pick')].map(x => x.innerText));
const file = async (p, name) => Object.values((await saved(p)).files).find(f => f.name === name), folder = async (p, job) => { await p.click('#offlineKey'); await p.click(`.drawer [data-gear=${job}]`); await idle(p); await p.click('[data-gear=close]'); };
const takeOut = (p, dir) => p.evaluate(async d => { const out = [], walk = async (h, b) => { for await (const [n, x] of h.entries()) if (x.kind === 'directory') await walk(x, `${b}${n}/`); else { const u = new Uint8Array(await (await x.getFile()).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); out.push([b + n, btoa(s)]); } }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(d), ''); return out; }, dir);
const putIn = (p, dir, list) => p.evaluate(async ([d, list]) => { const r = await navigator.storage.getDirectory(); await r.removeEntry(d, { recursive: true }).catch(() => {}); const top = await r.getDirectoryHandle(d, { create: true }); for (const [path, b] of list) { let h = top; for (const s of path.split('/').slice(0, -1)) h = await h.getDirectoryHandle(s, { create: true }); const w = await (await h.getFileHandle(path.split('/').pop(), { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0))); await w.close(); } }, [dir, list]);
const local = (req, res) => { if (req.url.split('?')[0] !== '/js/store.js') return false; const t = readFileSync(new URL('../public/js/store.js', import.meta.url), 'utf8'), n = t.replace("location.port !== '8722'", 'false'); assert.notEqual(n, t); res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); res.end(n); return true; }; // the downloaded version, without the online part
const laptop = async port => { const a = await start(port, { first: local }); await a.context.addInitScript(() => { window.showDirectoryPicker = async o => (await navigator.storage.getDirectory()).getDirectoryHandle(o?.id === 'wedding-usb' ? 'stick' : 'drive', { create: true }); }); await a.page.reload(); await a.page.waitForSelector('body[data-app]'); return a; };

test('files: only a placeholder with the same name makes room, and nothing is lost by a double press', async () => {
  second = await laptop(8763); const p = second.page;
  await first(p, ['Placeholder Dia.mp3', 'Music/Song 1.mp3'], ['Placeholder Walk in.mp3', 'Music/Song 2.mp3']); await tab(p, 'music'); await add(p, ['Dia Milikku.mp3', 'Music/Song 3.mp3']); assert.ok(await file(p, 'Placeholder Dia.mp3'), 'another song');
  await drop(p, ['Dia.mp3', 'Music/Song 4.mp3']); assert.equal(await file(p, 'Placeholder Dia.mp3'), undefined); assert.equal((await names(p)).length, 2);
  await openItem(p, 'Walk in'); await p.click('[data-edit=remove]'); await p.waitForTimeout(500); await tab(p, 'music'); await add(p, ['Walk in.mp3', 'Music/Song 2.mp3']); assert.equal(await file(p, 'Placeholder Walk in.mp3'), undefined, 'also when it was only in a list'); await p.click('[data-job=undo]'); await p.waitForTimeout(500); assert.deepEqual(await names(p), ['Placeholder Dia', 'Placeholder Walk in']); const s = await saved(p); assert.equal(s.files[s.parts[1].songs[0]].name, 'Walk in.mp3');
  await tab(p, 'videos'); await add(p, ['Perfect.mp4', 'Videos/Thank you.mp4']); assert.equal((await names(p)).length, 2, 'a file from the button is only in its list');
  await tab(p, 'music'); await p.click('.card:has-text("Dia Milikku") [data-put]'); await p.waitForTimeout(400); assert.equal((await names(p)).length, 3); assert.match(await news(p), /“Dia Milikku” added/); await p.click('[data-job=unAdd]'); await p.waitForTimeout(800); assert.equal((await names(p)).length, 2, 'and taken out again');
  await p.click('[data-job=list]'); assert.deepEqual(await p.locator('.spare b').allInnerTexts(), ['Dia Milikku', 'Perfect']); await p.click('[data-job=list]'); assert.equal(await p.locator('.spare').count(), 0); await p.waitForTimeout(800);
  await p.locator('[data-job=deleteAll]').dblclick(); await p.waitForTimeout(500); assert.ok(await file(p, 'Dia Milikku.mp3'), 'a double press deletes nothing'); await p.screenshot({ path: join(shots, 'delete-ask.png') }); await p.click('dialog.ask button:has-text("Delete")'); await p.waitForTimeout(600); assert.equal(await file(p, 'Dia Milikku.mp3'), undefined); await done(p);
});
test('files: a video that moves to another folder, a key that wins over the older one, and a backup that says what is not in it', async () => {
  const p = second.page, other = await laptop(8765), q = other.page;
  try {
    await drop(p, ['Sing.mp4', 'Videos/Our story.mp4']); await tab(p, 'music'); await add(p, ['Extra.mp3', 'Music/Song 3.mp3']); await tab(p, 'videos'); await add(p, ['Perfect.mp4', 'Videos/Thank you.mp4']); await folder(p, 'connect'); await folder(p, 'send');
    await putIn(q, 'drive', await takeOut(p, 'drive')); await folder(q, 'connect'); assert.equal((await names(q)).length, 3);
    const [film] = await Promise.all([second.context.waitForEvent('page'), p.click('#play')]); await film.waitForLoadState(); await film.click('#setup'); await tab(p, 'videos'); await p.waitForTimeout(400); await p.click('.card:has-text("Perfect") .press:not(.hear)'); await p.waitForTimeout(500); assert.equal(await p.locator('[data-key]').count(), 0); await showKey(p); await p.click('#under [data-key="1"]'); await p.waitForTimeout(600); await film.close(); // the key of a karaoke video is changed while it is on. The warning about the projector has just gone, so the list has moved, and for a moment no press in it counts
    await folder(p, 'send'); await putIn(q, 'drive', await takeOut(p, 'drive')); await folder(q, 'get'); await q.click('#news [data-job=theirs]'); await idle(q); assert.equal((await file(q, 'Perfect.mp4')).key, 1, 'the key of the newer order');
    await putIn(p, 'drive', (await takeOut(p, 'drive')).map(([n, d]) => [n === 'Videos/Sing.mp4' ? 'Karaoke/Sing.mp4' : n, d])); await folder(p, 'get'); assert.equal((await file(p, 'Sing.mp4')).category, 'Karaoke');
    await p.evaluate(async () => { const S = await import('/js/store.js'); await S.dropFile(Object.values((await S.loadShow()).files).find(f => f.name === 'Extra.mp3')); }); await p.reload(); await p.waitForSelector('body[data-app]'); await p.click('#gear'); await p.click('[data-part=settings]'); await p.click('[data-gear=usb]'); await p.waitForTimeout(2000); await p.click('[data-gear=close]'); assert.match(await news(p), /saved, but without these.*Extra\.mp3/);
    assert.deepEqual([...second.errors, ...other.errors], []);
  } finally { await other.stop(); }
});

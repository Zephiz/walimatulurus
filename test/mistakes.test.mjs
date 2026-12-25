// Nervous hands, long names, and files that were put in the wrong place: what the guests hear and what the team keeps.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { media, seed, start } from './help.mjs';

// ---- in front of the guests ----
let app, page, big, ids, files, second;
const say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const status = () => page.evaluate(() => st), wait = ms => page.waitForTimeout(ms), pick = name => `file:${files[name]}`;
const until = async (good, what, ms = 6000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(40); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s)}`); };
const play = async id => { await say('play', { id }); return until(s => s.currentId === id && s.state === 'playing' && s.position > 0.05, `${id} plays`); };
const change = async fn => { const at = await page.evaluate(`(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), part = name => show.parts.find(p => p.name === name); await (${fn})(show, part); await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); return show.changed; })()`); await until(s => s.changed === undefined || s.changed >= at, 'the change arrived'); await wait(500); };
const reset = async (auto = false) => { await change(`show => { show.autoplay = ${auto}; show.background = true; }`); await say('fadeOut', { seconds: 1 }); await say('photoAway'); await until(s => s.state === 'waiting' && !s.fading && !s.bed, 'quiet'); await say('startOver'); await wait(1100); };
const listen = () => page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') { window.st = e.data.status; window.heard?.push(st.key); } }; });

before(async () => {
  app = await start(8761); page = app.page; ids = await seed(page); await page.reload(); await page.waitForSelector('body[data-app]'); await listen(); await page.click('[data-go=show]');
  [big] = await Promise.all([app.context.waitForEvent('page'), page.evaluate(() => { window.open('/guest.html', 'wedding-big-screen', 'popup,width=960,height=540'); })]);
  await big.waitForLoadState(); await big.click('#setup'); await until(s => s.ready, 'ready');
  files = await page.evaluate(async () => Object.fromEntries(Object.values((await (await import('/js/store.js')).loadShow()).files).map(f => [f.name.replace(/\.\w+$/, ''), f.id])));
});
after(async () => { await app?.stop(); await second?.stop(); });

test('a photo over a song that has its own picture: the song goes on', async () => {
  await play(ids['First dance']); await wait(400); await say('play', { id: pick('Photo 3') }); let s = await until(s => s.still, 'the photo'); assert.equal(s.currentId, ids['First dance']); assert.equal(s.state, 'playing');
  await say('photoAway'); s = await until(s => !s.still, 'away'); assert.equal(s.state, 'playing'); assert.equal(await big.evaluate(() => document.querySelectorAll('.has-picture.on').length), 1, 'its own picture is back');
});
test('Play pressed twice starts the part once and doesn’t pause it', async () => {
  await reset(); await page.locator('.key.main').dblclick(); await until(s => s.state === 'playing', 'plays'); await wait(700); let s = await status(); assert.equal(s.state, 'playing'); assert.equal(s.currentId, ids['Guests arrive']);
  await reset(); await say('play', { id: ids['Our story'] }); await wait(300); await say('play', { id: ids['Our story'] }); await wait(500); assert.equal(await big.evaluate(() => [...document.querySelectorAll('video')].filter(v => v.src && !v.paused).length), 1, 'only one of them is heard'); s = await status(); assert.equal(s.undo, null);
});
test('the key of a song never jumps back while it is pressed several times', async () => {
  await reset(); await play(pick('Song 4')); await page.waitForSelector('#tune [data-key="1"]'); await page.evaluate(() => { window.heard = []; });
  for (let i = 0; i < 5; i++) { await page.click('#tune [data-key="1"]'); await wait(300); } await until(s => s.key === 5, 'five higher'); await wait(1500);
  const seen = await page.evaluate(() => heard.filter(x => x != null)); assert.deepEqual(seen, [...seen].sort((a, b) => a - b), 'only upwards'); assert.equal(seen.at(-1), 5); for (let i = 0; i < 5; i++) await page.click('#tune [data-key="-1"]'); await until(s => s.key === 0, 'its own key');
});
test('music that was made quieter for a speech stays quiet when the song ends', async () => {
  await reset(); await play(ids.Cake); await say('quiet', { on: true }); await until(s => s.quiet, 'quieter'); await say('moveTo', { at: 2.4 }); await until(s => s.bed?.sound > 0, 'background music'); await wait(3500); const low = (await status()).bed.sound; assert.equal((await status()).quiet, true);
  await say('quiet', { on: false }); await wait(2500); assert.ok((await status()).bed.sound > low * 2, `quiet ${low}, then ${(await status()).bed.sound}`);
});
test('photos without a song over background music: Quieter and Fade out work on that music', async () => {
  await change(`(show, part) => { part('Photo slideshow').songs = []; }`); await reset(); await say('backup'); await until(s => s.bed?.sound > 0.2, 'background music'); await play(ids['Photo slideshow']); const loud = (await until(s => s.bed?.sound > 0.2, 'it goes on')).bed.sound;
  await say('quiet', { on: true }); await until(s => s.bed && s.bed.sound < loud / 2, 'quieter'); await say('fadeOut', { seconds: 1 }); await until(s => !s.bed && s.state === 'waiting' && !s.fading, 'all silent'); await wait(1500); assert.equal((await status()).bed, null);
});
test('a part that ends in silence also ends the music under it', async () => {
  await change(`(show, part) => { Object.assign(part('Photo slideshow'), { atEnd: 'silence', photoSeconds: 1 }); part('Photo slideshow').photos.length = 2; }`); await reset(); await say('backup'); await until(s => s.bed, 'background music'); await play(ids['Photo slideshow']); await until(s => s.state === 'waiting', 'ended', 8000); await until(s => !s.bed, 'and silent', 4000); await wait(1500); assert.equal((await status()).bed, null);
});
test('Go back isn’t offered for a part that ended by itself', async () => {
  await reset(true); await play(ids.Cake); await say('moveTo', { at: 2.4 }); const s = await until(s => s.currentId === ids['Photo slideshow'], 'Autoplay went on'); assert.equal(s.undo, null);
});
test('the arrow keys pass over the part that plays', async () => {
  await reset(); await play(ids['Our story']); await page.click('#tabs [data-list=day]'); await page.keyboard.press('ArrowUp'); let s = await until(s => s.chosen, 'the one before is chosen'); assert.equal(s.nextId, ids['Guests arrive']); await page.keyboard.press('Escape'); await until(s => !s.chosen, 'given back');
});
test('a very long name leaves the key buttons free', async () => {
  await change(`(show, part) => { part('Our story').name = 'Evanescence - Bring Me To Life (Official HD Music Video) with the words'; }`); await reset(); await play(ids['Our story']); await wait(900); await play(pick('Song 4')); await page.waitForSelector('#under [data-say=goBack]');
  for (const [w, h] of [[1366, 768], [1280, 720]]) { await page.setViewportSize({ width: w, height: h }); await wait(200); assert.equal(await page.evaluate(() => { const b = document.querySelector('#tune [data-key="1"]'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), true, `at ${w}`); }
  await page.setViewportSize({ width: 1366, height: 768 });
});
test('typing a song name first and looking up later still only searches', async () => {
  await page.click('#tabs [data-list=music]'); await page.keyboard.type('son'); await wait(6500); await page.keyboard.type('g 3'); assert.equal(await page.inputValue('#find input'), 'song 3'); assert.equal((await status()).state, 'playing'); await page.keyboard.press('Enter'); await until(s => s.nextId === pick('Song 3'), 'chosen, not started');
});
test('no errors on the big screen or the laptop', () => assert.deepEqual(app.errors, []));

// ---- while the files are put in ----
const mime = { mp3: 'audio/mpeg', mp4: 'video/mp4', jpg: 'image/jpeg' };
const add = async (p, ...list) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click('#drop [data-add]')]); await c.setFiles(list.map(([name, from]) => ({ name, mimeType: mime[name.split('.').pop()], buffer: Buffer.concat([readFileSync(join(media, from)), Buffer.from(name)]) }))); await idle(p); };
const idle = async p => { await p.waitForTimeout(300); for (let i = 0; i < 200 && await p.locator('#news .bar').count(); i++) await p.waitForTimeout(100); await p.waitForTimeout(600); };
const tab = (p, list) => p.click(`#pTabs [data-list=${list}]`), news = p => p.locator('#news').innerText().then(x => x.replace(/\s+/g, ' ')), names = p => p.evaluate(() => [...document.querySelectorAll('#pBefore .row .pick')].map(x => x.innerText));
const show = p => p.evaluate(async () => (await import('/js/store.js')).loadShow()), file = async (p, name) => Object.values((await show(p)).files).find(f => f.name === name);
const takeOut = (p, dir) => p.evaluate(async d => { const out = [], walk = async (h, b) => { for await (const [n, x] of h.entries()) if (x.kind === 'directory') await walk(x, `${b}${n}/`); else { const u = new Uint8Array(await (await x.getFile()).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); out.push([b + n, btoa(s)]); } }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(d), ''); return out; }, dir);
const putIn = (p, dir, list) => p.evaluate(async ([d, list]) => { const r = await navigator.storage.getDirectory(); await r.removeEntry(d, { recursive: true }).catch(() => {}); const top = await r.getDirectoryHandle(d, { create: true }); for (const [path, b] of list) { let h = top; for (const s of path.split('/').slice(0, -1)) h = await h.getDirectoryHandle(s, { create: true }); const w = await (await h.getFileHandle(path.split('/').pop(), { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0))); await w.close(); } }, [dir, list]);
const local = (req, res) => { if (req.url.split('?')[0] !== '/js/store.js') return false; const t = readFileSync(new URL('../public/js/store.js', import.meta.url), 'utf8'), n = t.replace("location.port !== '8722'", 'false'); assert.notEqual(n, t); res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); res.end(n); return true; }; // the downloaded version, without the online part
const laptop = async port => { const a = await start(port, { first: local }); await a.context.addInitScript(() => { window.showDirectoryPicker = async o => (await navigator.storage.getDirectory()).getDirectoryHandle(o?.id === 'wedding-usb' ? 'stick' : 'drive', { create: true }); }); await a.page.reload(); await a.page.waitForSelector('body[data-app]'); await a.page.click('[data-go=prepare]'); return a; };

test('files: only a placeholder with the same name makes room, a karaoke video stays out of the day, and nothing is lost by a double press', async () => {
  second = await laptop(8763); const p = second.page;
  await add(p, ['Placeholder Dia.mp3', 'Music/Song 1.mp3'], ['Placeholder Walk in.mp3', 'Music/Song 2.mp3']); await tab(p, 'music'); await add(p, ['Dia Milikku.mp3', 'Music/Song 3.mp3']); assert.ok(await file(p, 'Placeholder Dia.mp3'), 'another song');
  await tab(p, 'day'); await add(p, ['Dia.mp3', 'Music/Song 4.mp3']); assert.equal(await file(p, 'Placeholder Dia.mp3'), undefined); assert.equal((await names(p)).length, 2);
  await p.click('#pBefore .pick:has-text("Walk in")'); await p.click('#edit [data-remove]'); await p.waitForTimeout(500); await tab(p, 'music'); await add(p, ['Walk in.mp3', 'Music/Song 2.mp3']); assert.equal(await file(p, 'Placeholder Walk in.mp3'), undefined, 'also when it was only in the list'); await tab(p, 'day'); await p.click('[data-job=undo]'); await p.waitForTimeout(500); assert.deepEqual(await names(p), ['Placeholder Dia', 'Placeholder Walk in']);
  await tab(p, 'karaoke'); await add(p, ['Perfect.mp4', 'Videos/Thank you.mp4']); await tab(p, 'day'); await add(p, ['Perfect.mp4', 'Videos/Thank you.mp4']); assert.match(await news(p), /Karaoke list, so it stays out of the day/); assert.equal((await names(p)).length, 2); await p.click('[data-job=seen]');
  await p.click('[data-job=addAll]'); await p.waitForTimeout(400); assert.equal((await names(p)).length, 3); assert.match(await news(p), /Added 1 part/); await p.click('[data-job=unAdd]'); await p.waitForTimeout(400); assert.equal((await names(p)).length, 2, 'and taken out again');
  await p.locator('[data-job=deleteAll]').dblclick(); await p.waitForTimeout(500); assert.ok(await file(p, 'Dia Milikku.mp3'), 'a double press deletes nothing'); await p.waitForTimeout(700); await p.click('[data-job=deleteAll]'); await p.waitForTimeout(600); assert.equal(await file(p, 'Dia Milikku.mp3'), undefined);
});
test('files: a video that moves to Karaoke, a key that wins over the older one, and a backup that says what is not in it', async () => {
  const p = second.page, other = await laptop(8765), q = other.page;
  try {
    await add(p, ['Sing.mp4', 'Videos/Our story.mp4']); await tab(p, 'music'); await add(p, ['Extra.mp3', 'Music/Song 3.mp3']); await tab(p, 'day'); await p.click('[data-job=connect]'); await idle(p); await p.click('[data-job=send]'); await idle(p);
    await putIn(q, 'drive', await takeOut(p, 'drive')); await q.click('[data-job=connect]'); await idle(q); assert.equal((await names(q)).length, 3);
    await tab(p, 'karaoke'); await p.click('#pLib [data-key="1"]'); await tab(p, 'day'); await p.click('[data-job=send]'); await idle(p); await putIn(q, 'drive', await takeOut(p, 'drive')); await q.click('[data-job=get]'); await idle(q); await q.click('[data-job=theirs]'); await idle(q); assert.equal((await file(q, 'Perfect.mp4')).key, 1, 'the key of the newer order');
    await putIn(p, 'drive', (await takeOut(p, 'drive')).map(([n, d]) => [n === 'Videos/Sing.mp4' ? 'Karaoke/Sing.mp4' : n, d])); await p.click('[data-job=get]'); await idle(p); assert.equal((await file(p, 'Sing.mp4')).karaoke, true);
    await p.evaluate(async () => { const S = await import('/js/store.js'); await S.dropFile(Object.values((await S.loadShow()).files).find(f => f.name === 'Extra.mp3')); }); await p.reload(); await p.waitForSelector('body[data-app]'); await p.click('[data-go=check]'); await p.waitForTimeout(800); await p.click('[data-check=usb]'); await p.waitForTimeout(2000); await p.click('[data-go=prepare]'); assert.match(await news(p), /saved, but without these.*Extra\.mp3/);
    assert.deepEqual([...second.errors, ...other.errors], []);
  } finally { await other.stop(); }
});

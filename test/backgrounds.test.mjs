// Several backgrounds, with the laptop and the projector: they come after an item and on Pause, with sound and picture, and the item goes on where it was.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { done, saved, seed, shots, start } from './help.mjs';

let app, page, big, ids, beds; const wait = ms => page.waitForTimeout(ms), shot = (n, p = page) => p.screenshot({ path: join(shots, `backgrounds-${n}.png`) });
const status = () => page.evaluate(() => st), say = (order, extra = {}) => page.evaluate(([order, extra]) => line.postMessage({ to: 'guest', order, ...extra }), [order, extra]);
const until = async (good, what, ms = 7000) => { const end = Date.now() + ms; let s; do { s = await status(); if (s && good(s)) return s; await wait(50); } while (Date.now() < end); assert.fail(`${what}: ${JSON.stringify(s && { state: s.state, bed: s.bed, bg: s.bg, position: s.position, currentId: s.currentId })}`); };
const eventually = async (what, fn, ms = 6000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn().catch(e => e.message); if (last === true) return; await wait(50); } assert.fail(`Never happened: ${what} (${last})`); };
// What the projector shows behind the items, and whether an item lies over it.
const behind = () => big.evaluate(() => { const b = [...document.querySelectorAll('.behind.on')], v = b.at(-1)?.querySelector('video'), film = !!v?.getAttribute('src'); return { count: b.length, film, moves: film && !v.paused, silent: !v || v.muted || v.volume === 0, photo: !!b.at(-1)?.querySelector('img.on'), over: [...document.querySelectorAll('.slot.on.has-picture')].some(e => getComputedStyle(e).opacity > 0) }; });
const play = async name => { await say('play', { id: ids[name] }); return until(s => s.currentId === ids[name] && s.state === 'playing' && !s.held && s.position > 0.2, `${name} plays`); };

before(async () => {
  app = await start(8757); page = app.page; ids = await seed(page);
  beds = await page.evaluate(async ids => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = await S.loadShow(), by = Object.fromEntries(Object.values(show.files).map(f => [f.name.replace(/\.\w+$/, ''), f.id]));
    Object.assign(show.backgrounds[0], { name: 'Arrival', songs: [by['Song 1'], by['Song 2']], photos: [by['Photo 1'], by['Photo 3']] }); show.fade = 1;
    show.backgrounds.push({ ...L.newBed('Dinner'), from: ids['Photo slideshow'], video: by['Our story'], songs: [by['Song 4']] }, { ...L.newBed('Last dance'), from: ids['Thank you'], video: by['Thank you'], volume: 0.4 }); await S.saveShow(show); return Object.fromEntries(show.backgrounds.map(b => [b.name, b.id]));
  }, ids);
  await page.reload(); await page.waitForSelector('#list .row'); await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForLoadState(); await big.click('body'); await until(s => s.ready, 'the projector is ready');
});
after(() => app?.stop());

test('on Pause the picture stands still, the sound goes away softly, and then the background comes, seen and heard', async () => {
  await play('Our story'); await wait(1500); await page.click('#play'); const s = await until(s => s.state === 'paused', 'paused'), at = s.position; assert.equal((await behind()).over, true, 'the film is still seen'); assert.equal(s.bed, null, 'not yet');
  await wait(700); assert.equal((await status()).bed, null, 'after about two seconds, not at once'); const b = await until(s => s.bed?.sound > 0.3 && s.bg.seen, 'the background'); assert.equal(b.bg.name, 'Arrival'); assert.equal(b.sound, 0, 'the film is silent'); assert.ok(Math.abs(b.position - at) < 0.1, 'it stays at the same second');
  await eventually('a photo on the projector', async () => { const x = await behind(); return x.photo && !x.over; }); assert.match(await page.textContent('#player'), /Background: Arrival/); await shot('paused'); await shot('paused-projector', big);
  await page.click('#play'); const on = await until(s => s.state === 'playing' && !s.bed, 'the film again'); assert.ok(on.position - at < 1.5 && on.position >= at - 0.1, `from ${at} to ${on.position}`); await eventually('seen again', async () => (await behind()).over); await until(s => s.position > at + 1 && s.sound > 0.2, 'it is heard');
});
test('Pause and Play straight after each other: no background in between', async () => {
  await play('Our story'); await wait(800); await page.click('#play'); await until(s => s.state === 'paused', 'paused'); await wait(400); await page.click('#play'); for (let i = 0; i < 12; i++) { await wait(200); const s = await status(); assert.equal(s.bed, null); assert.equal(s.state, 'playing'); } assert.equal((await behind()).over, true);
});
test('when an item ends it comes too, and its songs go on where they were', async () => {
  await say('moveTo', { at: 19.2 }); await until(s => s.state === 'waiting' && s.bed?.sound > 0.3, 'after the film'); const { id } = (await status()).bed; await wait(1500); await play('Cake'); await until(s => s.state === 'waiting' && s.bed?.sound > 0.2, 'after the cake', 12000); assert.equal((await status()).bed.id, id, 'the same song goes on'); assert.equal((await status()).bg.name, 'Arrival');
});
test('a video that is muted plays on with the background, also when it begins again, and Mute off gives the video its sound back', async () => {
  const film = s => s.currentId === ids['Our story'] && s.state === 'playing', both = (s, more = 0) => film(s) && s.sound === 0 && s.bed?.sound > 0.2 && s.position > more; await play('Our story'); const { master } = await until(s => s.position > 0.6 && s.sound > 0.1, 'the film is heard'); assert.equal((await status()).bed, null);
  await page.click('#mute'); let s = await until(both, 'the film without sound, and the background'); assert.equal(s.master, 0); assert.equal(s.muted, master); assert.equal(s.bg.name, 'Arrival'); assert.equal((await behind()).over, true, 'guests see the film'); await shot('muted-film'); const at = s.position, song = s.bg.at; await wait(1200); s = await status(); assert.ok(s.position > at + 0.8 && s.bg.at > song + 0.8, 'both move');
  await wait(300); await page.click('#keep'); await until(s => s.goes || s.loops, 'Loop is on'); await say('moveTo', { at: 19.2 }); await until(s => both(s) && s.position < 5, 'from the beginning again'); await wait(600); assert.ok(both(await status()), 'and the background goes on');
  await page.click('#play'); s = await until(s => s.state === 'paused', 'paused'); await wait(1200); assert.ok((await status()).bed?.sound > 0.2, 'the background stays'); await page.click('#play'); await until(both, 'on again'); for (let i = 0; i < 8; i++) { await wait(150); assert.ok((await status()).bed?.sound > 0.2, 'without a gap'); }
  await page.click('#bed'); await until(s => film(s) && !s.bed && !s.background, 'Background off: all is silent'); await wait(1200); assert.equal((await status()).bed, null); await page.click('#bed'); await until(both, 'on again'); await wait(500); await page.click('#mute'); s = await until(s => film(s) && !s.bed && s.sound > 0.1, 'the film is heard, and only that'); assert.equal(s.master, master); await wait(900); assert.equal((await status()).bed, null);
});
test('an item with a video at volume 0 brings the background along, a song at mute doesn’t, and the next item is heard alone', async () => {
  const volume = v => page.evaluate(async ([id, v]) => { const S = await import('/js/store.js'), show = await S.loadShow(); show.parts.find(p => p.id === id).volume = v; await S.saveShow(show); line.postMessage({ to: 'guest', order: 'reload' }); line.postMessage({ to: 'control', type: 'changed' }); }, [ids['Our story'], v]);
  await volume(0); await wait(600); await play('Last song'); await until(s => s.sound > 0.1 && !s.bed, 'a song'); await play('Our story'); let s = await until(s => s.bed?.sound > 0.2 && s.sound === 0 && s.position > 0.3, 'the film with the background'); assert.ok(s.master > 0); assert.equal(s.currentId, ids['Our story']); assert.equal((await behind()).over, true);
  await play('Last song'); s = await until(s => s.sound > 0.1 && !s.bed, 'the song alone'); await wait(700); assert.equal((await status()).bed, null); await page.click('#mute'); await until(s => s.sound === 0 && s.master === 0, 'silent'); await wait(2200); s = await status(); assert.deepEqual([s.bed, s.state], [null, 'playing'], 'a muted song stays silent'); await page.click('#mute'); await until(s => s.sound > 0.1, 'heard again'); await volume(1); await wait(400);
});
test('from its item on the next background is there by itself, and with songs its video is silent', async () => {
  await play('Photo slideshow'); await until(s => s.bg.name === 'Dinner', 'Dinner'); assert.match(await page.textContent('#bgNow'), /Dinner/); await wait(700); await page.click('#play'); await until(s => s.bed?.sound > 0.3 && s.bg.seen, 'Dinner is on'); await eventually('its video moves, without sound', async () => { const x = await behind(); return x.film && x.moves && x.silent && !x.over; }); assert.equal((await status()).bed.name, 'Song 4');
});
test('a song without a photo of its own shows the picture of the background, silently', async () => {
  await play('Last song'); await until(s => s.bg.name === 'Last dance' && s.bg.seen && !s.bed, 'the picture alone'); await eventually('the video moves', async () => { const x = await behind(); return x.film && x.moves && x.silent && !x.over; }); await shot('song'); await shot('song-projector', big);
  await wait(500); await page.click('#play'); await until(s => s.bed && Math.abs(s.bed.sound - 0.4 * s.master) < 0.02, 'on Pause its own sound comes, as loud as this background is set'); await eventually('its own sound', async () => !(await behind()).silent);
  await page.click('#play'); await until(s => s.state === 'playing' && !s.bed, 'the song again'); await eventually('silent again', async () => (await behind()).silent);
});
test('another one is chosen by hand, and stays until the next one would start', async () => {
  await play('Our story'); await until(s => s.bg.name === 'Arrival', 'Arrival'); await page.click('#bgNow'); assert.deepEqual(await page.locator('#bgMenu [data-bg]').evaluateAll(l => l.map(b => [b.querySelector('b, span')?.textContent.trim().split(/\d/)[0], b.getAttribute('aria-checked')]).map(x => x[1])), ['true', 'false', 'false']); await shot('menu'); await page.locator('#bgMenu [data-bg]').nth(2).click(); await until(s => s.bg.name === 'Last dance' && s.bg.hand, 'by hand'); assert.equal(await page.isVisible('#bgMenu'), false);
  await play('Cake'); await wait(300); assert.equal((await status()).bg.name, 'Last dance', 'it stays'); await play('Photo slideshow'); await until(s => s.bg.name === 'Dinner' && !s.bg.hand, 'the next one starts by itself');
});
test('switched off, Pause and the end of an item are silent, and nothing is seen', async () => {
  await play('Our story'); await page.click('#bed b'); await until(s => !s.background, 'off'); await wait(500); await page.click('#play'); await until(s => s.state === 'paused' && s.sound === 0, 'paused'); await wait(2800); assert.equal((await status()).bed, null); assert.equal((await status()).bg.seen, false); assert.equal((await behind()).over, true, 'the film stands still');
  await page.click('#bed b'); await until(s => s.background, 'on'); await page.click('#play'); await until(s => s.state === 'playing', 'plays');
});
test('Black covers the background too, and Speech makes it soft', async () => {
  await wait(600); await page.click('#play'); await until(s => s.bed?.sound > 0.3 && s.bg.seen, 'on Pause'); await page.click('#speech'); await until(s => s.bed.sound <= 0.21, 'soft'); await page.click('#speech'); await until(s => s.bed.sound > 0.3, 'loud again'); await page.click('#black'); await until(s => s.black, 'black'); await eventually('nothing is seen', () => big.evaluate(() => document.querySelector('.curtain').classList.contains('on'))); await page.click('#black'); await until(s => !s.black, 'seen again'); await page.click('#play'); await until(s => s.state === 'playing', 'plays');
});
test('its volume belongs to this background', async () => {
  await play('Our story'); await page.locator('#bedVol').evaluate(e => { e.value = 30; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await eventually('saved', async () => { const b = (await saved(page)).backgrounds; return Math.abs(b[0].volume - 0.3) < 0.01 && b[2].volume === 0.4; });
});
test('a new one is made under the pencil, with a place to start, and taken out again', async () => {
  await page.click('[data-edit=arrange]'); assert.equal(await page.locator('#beds .row').count(), 3); await page.locator('#beds button', { hasText: 'Background' }).last().click(); await page.waitForSelector('body[data-mode=edit]'); assert.match(await page.textContent('#runBar'), /background/i); await page.fill('#fName', 'Cake time'); await page.selectOption('#fFrom', ids.Cake);
  await page.click('#tabs [data-tab=music]'); await page.locator('#cards .card', { hasText: 'Song 3' }).locator('[data-put]').click(); await page.click('#tabs [data-tab=photos]'); await page.locator('#cards .card', { hasText: 'Photo 5' }).locator('[data-put]').click(); await page.click('#tabs [data-tab=day]'); await shot('form'); await page.click('[data-edit=save]'); await page.waitForSelector('body[data-mode=arrange]');
  await eventually('saved', async () => { const b = (await saved(page)).backgrounds.find(b => b.name === 'Cake time'); return b?.from === ids.Cake && b.songs.length === 1 && b.photos.length === 1; }); assert.equal(await page.locator('#beds .row').count(), 4); assert.match(await page.locator('#beds .row').nth(1).textContent(), /Cake time.*From 03/s, 'in the order of the day'); await done(page);
  await play('Cake'); await until(s => s.bg.name === 'Cake time', 'it is used'); await page.click('[data-edit=arrange]'); await page.locator('#beds .row', { hasText: 'Cake time' }).locator('.square[data-open]').click(); await page.click('#runBar [data-edit=remove], #runBar [aria-label*=elete], #runBar [aria-label*=emove]'); await page.waitForSelector('dialog.ask'); assert.match(await page.textContent('dialog.ask'), /Cake time.*It is on now/s, 'guests see it now, so it asks'); await wait(450); await page.click('dialog.ask button.bad'); await eventually('taken out', async () => (await saved(page)).backgrounds.length === 3); await until(s => s.bg.name === 'Arrival', 'the one before it goes on'); await page.click('[data-job=undo]'); await eventually('put back', async () => (await saved(page)).backgrounds.length === 4); await done(page);
});
test('the backgrounds always stand at the end of the day, and a press takes one', async () => {
  const row = name => page.locator('#beds .row', { hasText: name }); await play('Our story'); await wait(600); await page.click('#play'); await until(s => s.state === 'paused' && s.bg.seen, 'seen'); assert.equal(await page.getAttribute('body', 'data-mode'), 'show'); assert.equal(await page.locator('#beds .row').count(), (await saved(page)).backgrounds.length);
  await eventually('it says which one is on', async () => /Playing/.test(await row((await status()).bg.name).innerText())); assert.equal(await page.locator('#beds .row .end', { hasText: /./ }).count(), 1); assert.equal(await page.locator('#beds button:not(.pick)').count(), 0, 'nothing to change without the pencil'); await row('Last dance').scrollIntoViewIfNeeded(); await shot('list'); await row('Last dance').click({ position: { x: 200, y: 20 } }); await until(s => s.bg.name === 'Last dance' && s.bg.hand, 'the one that was pressed');
  await page.click('#bed b'); await until(s => !s.background, 'off'); await eventually('it says so', async () => /Off/.test(await row('Last dance').innerText())); await page.click('#bed b'); await until(s => s.background, 'on again'); await page.click('#lock'); await eventually('locked', async () => (await saved(page)).lock); await row('Arrival').locator('.pick').click(); await until(s => s.bg.name === 'Arrival', 'also while the show is locked'); await page.click('#lock'); await page.waitForSelector('dialog.ask'); await wait(450); await page.click('dialog.ask button:has-text("Unlock")'); await page.waitForSelector('dialog.ask', { state: 'detached' });
  await page.fill('#search', 'cake'); await eventually('away while somebody searches', async () => !await page.isVisible('#beds')); await page.click('#noSearch'); await eventually('there again', () => page.isVisible('#beds')); await page.click('#play'); await until(s => s.state === 'playing', 'plays');
});
test('the projector window is opened again: the same background, chosen by hand', async () => {
  await play('Photo slideshow'); await say('setBed', { id: beds['Last dance'] }); await until(s => s.bg.name === 'Last dance' && s.bg.hand, 'by hand'); await wait(400); await big.reload(); await big.waitForLoadState(); await big.click('body'); await until(s => s.ready && s.bg?.name === 'Last dance' && s.bg.hand, 'still that one');
});
test('no errors on the pages', () => assert.deepEqual(app.errors, []));

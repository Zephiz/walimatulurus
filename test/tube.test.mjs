// Videos of YouTube, with a pretend YouTube (youtube.mjs): the search, and that they play on the projector like the files of the show.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { done, openItem, saved, saveItem, seed, shots, slide, start } from './help.mjs';
import { VIDEOS, loud, youtube } from './youtube.mjs';

let app, page, big, ids, tube;
const wait = ms => page.waitForTimeout(ms), status = () => page.evaluate(() => window.st || {}), say = (order, more = {}) => page.evaluate(([order, more]) => window.line.postMessage({ to: 'guest', order, ...more }), [order, more]);
const until = async (what, fn, ms = 5000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(60); } assert.fail(`${what}: ${JSON.stringify(last)} ${JSON.stringify(big && !big.isClosed() ? await loud(big) : '')} ${JSON.stringify(await status()).slice(0, 300)}`); };
const hit = name => page.locator('#cards .card[data-file]', { hasText: name }), first = () => hit('Piano for a wedding');
const listen = p => p.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
const find = async (words, tab = 'videos') => { if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]'); await page.click(`#tabs [data-tab=${tab}]`); await page.fill('#search', words); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]'); };
const chooses = async name => { await hit(name).locator('.press').last().click(); await hit(name).locator('.press.up:not(:disabled):has-text("Next")').waitFor(); await wait(450); }, plays = async name => { await chooses(name); await hit(name).locator('.press.up').click(); };
const idOf = name => { const v = VIDEOS.find(v => v.name === name); return v ? `file:yt${Buffer.from(v.video).toString('hex')}` : ids[name]; };
const runs = (name, ms) => until(`${name} plays`, async () => { const s = await status(); return s.currentId === idOf(name) && s.state === 'playing' && !s.held && s.position > 0.05 && s; }, ms);
const shot = name => page.screenshot({ path: join(shots, `tube-${name}.png`) });

before(async () => {
  app = await start(8961); page = app.page; tube = await youtube(app.context); ids = await seed(page); await page.evaluate(async () => {
    const S = await import('/js/store.js'), show = await S.loadShow();
    show.displays = [Object.values(show.files).find(f => f.type === 'photo').id]; await S.saveShow(show);
  }); await page.reload(); await page.waitForSelector('#list .row'); await listen(page);
});
after(() => app?.stop());

test('it searches only when somebody presses, and the same words again cost no search', async () => {
  await page.click('#tabs [data-tab=music]'); assert.equal(await page.isVisible('#toTube'), false, 'nothing is typed'); await page.type('#search', 'song', { delay: 30 }); await wait(300); assert.equal(tube.looked.length, 0); assert.match(await page.innerText('#toTube'), /Search YouTube[\s\S]*Your files[\s\S]*4 matches/); await shot('typed');
  await page.fill('#search', '  wedding   piano '); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]'); assert.deepEqual(tube.looked, ['wedding piano']); assert.equal(await page.locator('#cards .card[data-file]').count(), VIDEOS.length); assert.equal(await page.locator('#cards .card.ytm').count(), VIDEOS.length, 'music tab lists songs as music rows'); assert.equal(await page.isVisible('#tabs'), false); await shot('found');
  await page.press('#search', 'Enter'); await page.click('#tubeGo button, button#tubeGo'); await wait(200); assert.equal(tube.looked.length, 1, 'the same words'); await page.fill('#search', 'violin'); await wait(300); assert.equal(tube.looked.length, 1); await page.press('#search', 'Enter'); await until('the second search', () => tube.looked.length === 2);
});
test('titles are only ever text', async () => {
  assert.equal(await page.evaluate(() => window.evil), undefined); assert.match(await page.innerText('#cards .card[data-file] >> nth=4'), /<img src=x onerror="window\.evil=1"> & "quotes"[\s\S]*<b>Someone<\/b>/); assert.equal(await page.locator('#cards .card[data-file] img[src=x], #cards .card[data-file] small b').count(), 0);
});
test('Escape and Files lead back to the files, with the words still there', async () => {
  await page.press('#search', 'Escape'); await page.waitForSelector('#tabs [data-tab=music]'); assert.equal(await page.isVisible('#tubeBar'), false); await find('violin'); await page.click('#tubeBar [data-do=tubeBack]'); assert.equal(await page.inputValue('#search'), 'violin'); assert.ok(await page.isVisible('#toTube button')); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]'); await page.click('#tubeBar [data-do=tubeOff]'); assert.equal(await page.inputValue('#search'), ''); assert.equal(await page.isVisible('#toTube'), false);
});
test('without a projector it can be chosen, and it waits there when the projector opens', async () => {
  await find('piano'); await first().locator('.press').last().click(); await until('it stands ready', async () => /Piano for a wedding/.test(await page.innerText('#card'))); [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup');
  await until('the projector has it', async () => { const s = await status(); return s.ready && s.nextId && s.lent; }, 8000); await wait(500); await page.click('#play'); await runs('Piano for a wedding'); const l = await loud(big); assert.equal(l.tubes.length, 1); assert.equal(l.films, 0);
});
test('Pause fades it out, Play goes on from the same second, and the timeline moves it', async () => {
  await until('at its own volume', async () => (await loud(big)).tubes[0]?.vol >= 60); await wait(900); await page.click('#play'); await until('silent', async () => (await loud(big)).tubes.length === 0); const { position, state } = await status(); assert.equal(state, 'paused'); await wait(700); assert.ok(Math.abs((await status()).position - position) < 0.3);
  await until('YouTube is covered on pause', async () => (await status()).black && await page.getAttribute('#black', 'aria-pressed') === 'true');
  await page.click('#play'); await until('on again', async () => !(await status()).black && (await loud(big)).tubes[0]?.vol > 2); assert.ok(Math.abs((await loud(big)).tubes[0].at - position) < 1.6, 'from the same second'); await until('loud again', async () => (await loud(big)).tubes[0]?.vol >= 60); await wait(600); await say('moveTo', { at: 30 }); await until('moved', async () => { const s = await status(); return s.position > 30 && s.position < 34 && (await loud(big)).tubes[0]?.at > 29.5; });
  await page.click('#play'); await until('paused', async () => (await status()).state === 'paused' && !(await loud(big)).tubes.length); await say('moveTo', { at: 10 }); await wait(500); assert.equal((await loud(big)).tubes.length, 0, 'moving it doesn’t start it'); await page.click('#play'); await until('from the new place', async () => { const [t] = (await loud(big)).tubes; return t && t.at > 9.5 && t.at < 14; });
});
test('the volume slider, Speech and Display work on it', async () => {
  const now = async () => (await loud(big)).tubes[0]?.vol || 0; await slide(page, '#vol', 0.5); let soft; await until('softer', async () => { soft = await now(); return soft > 20 && soft < 50; }); await wait(300); soft = await now(); await page.click('#speech'); await until('low for a speech', async () => { const v = await now(); return v > 0 && v <= 17; }); await page.click('#speech'); await until('back', async () => Math.abs(await now() - soft) < 3); await slide(page, '#vol', 0.95); await until('loud again', async () => await now() > 40);
  await page.click('#black'); await until('Display', async () => (await status()).black); await wait(700); assert.equal((await loud(big)).tubes.length, 1, 'its sound goes on'); await page.click('#black'); await until('Display is off', async () => !(await status()).black);
});
test('the next item takes over: never two sounds at once in the end, and YouTube’s player is put away', async () => {
  await say('play', { id: ids['Our story'] }); await runs('Our story'); await wait(900); const l = await loud(big); assert.equal(l.tubes.length, 0); assert.ok(l.films >= 1); await say('goBack'); await until('back to YouTube', async () => (await loud(big)).tubes[0]?.at > 9); await wait(900); assert.equal((await loud(big)).films, 0);
});
test('Restart is back at the beginning at once, and Back to begins at its own second', async () => {
  const made = () => big.evaluate(() => window.tubes.length); await wait(1200); const were = await made(); await page.click('#againItem'); await until('from the beginning', async () => { const [t] = (await loud(big)).tubes; return t && t.at < 2 && (await status()).position < 2; }, 2500); assert.equal(await made(), were, 'the same player, so no title and no ad again');
  await wait(1100); await say('moveTo', { at: 40 }); await until('moved', async () => (await status()).position > 40.5); await wait(300); await say('fadeOut', { seconds: 0.5 }); await until('it is off', async () => (await status()).state === 'waiting' && !(await loud(big)).tubes.length); await wait(700); await say('goBack'); await until('it plays from there, not only its picture', async () => { const [t] = (await loud(big)).tubes; return t && t.at > 39 && t.at < 46; }, 4000);
});
test('Pause and Play on a keyboard go to YouTube itself, and the show follows', async () => {
  const key = what => big.evaluate(what => window.tubes.filter(t => !t.gone).at(-1)[what](), what); await until('it plays', async () => (await status()).state === 'playing' && (await loud(big)).tubes[0]?.vol > 30); await wait(1200); await key('pauseVideo'); await until('the show is paused', async () => (await status()).state === 'paused', 3000); await wait(1500); await key('playVideo'); await until('it goes on', async () => (await status()).state === 'playing' && (await loud(big)).tubes[0]?.vol > 30, 4000);
});
test('it ends by itself, and with Repeat it begins again', async () => {
  await plays('A short one'); await runs('A short one'); await until('it can be heard', async () => (await loud(big)).tubes[0]?.id === 'shortshort1'); await say('moveTo', { at: 6.5 }); await until('it is over and the Display is on', async () => (await status()).state === 'waiting' && (await status()).black, 4000); await until('silent', async () => (await loud(big)).tubes.length === 0); assert.equal((await loud(big)).all <= 2, true, JSON.stringify(await loud(big)));
  await page.click('#tubeBar'); await plays('A short one'); await runs('A short one'); await page.click('#round'); await until('Repeat is on', async () => { const s = await status(); return s.loops || s.goes; }); await say('moveTo', { at: 6.5 }); await until('from the beginning', async () => { const s = await status(), [t] = (await loud(big)).tubes; return !s.black && s.state === 'playing' && s.position > 0.4 && s.position < 4 && t?.at < 4 && t.vol > 30; }, 6000); await say('stop').catch(() => {});
});
test('a video that YouTube refuses says so, and the next thing can be played', async () => {
  await plays('Not outside YouTube'); await until('it says why', async () => /YouTube doesn’t let this video play here/.test(await page.innerText('body')), 8000); await shot('refused'); assert.equal((await loud(big)).tubes[0]?.id, 'shortshort1', 'what was on goes on'); await plays('Piano for a wedding'); await runs('Piano for a wedding'); await until('it can be heard', async () => (await loud(big)).tubes[0]?.id === 'pianopiano1');
});
test('one that breaks in the middle goes on from the same second', async () => {
  await plays('Breaks in the middle'); await runs('Breaks in the middle'); await until('past the place where it broke', async () => { const s = await status(), [t] = (await loud(big)).tubes; return s.currentId === idOf('Breaks in the middle') && s.position > 4 && t?.at > 4 && t.vol > 30; }, 14000);
});
test('something before the video, such as an ad, doesn’t stop it', async () => {
  await plays('With something before it'); await until('it plays', async () => { const s = await status(), [t] = (await loud(big)).tubes; return s.currentId === idOf('With something before it') && s.state === 'playing' && t?.id === 'adfirstadf1' && t.vol > 30; }, 12000);
});
test('+ keeps it in Videos, and it can stand in the tentative like any other video', async () => {
  const asks = []; app.context.on('request', r => { if (/\/(media|thumb|upload)\/yt/.test(r.url())) asks.push(r.url()); }); await first().locator('[data-keeps]').click(); await page.locator('.dlmenu [data-fmt=mp3]').waitFor(); assert.equal(await page.locator('.dlmenu [data-fmt=mp4]').count(), 1, '+ offers MP3 and MP4 as well as link'); await page.click('.dlmenu [data-fmt=mp4]'); await until('it is kept', async () => { const b = first().locator('[data-keeps]'); return await b.count() === 1 && (await b.getAttribute('aria-label')).startsWith('Added'); }); await page.click('#tubeBar [data-do=tubeBack]'); await find('piano'); let show, f; await until('it is saved', async () => { show = await saved(page); return f = Object.values(show.files).find(f => f.id.startsWith('yt')); }); assert.equal(f.type, 'video'); assert.equal(f.duration, 60); assert.equal(Object.keys(show.files).filter(id => id.startsWith('yt')).length, 1, 'only this one');
  await page.click('#tubeBar [data-do=tubeOff]'); await openItem(page, 'Thank you'); await shot('item'); await page.click('#tabs [data-tab=videos]'); await page.locator('#cards .card', { hasText: 'Piano for a wedding' }).locator('[data-put]').click(); await saveItem(page); await done(page); const part = (await saved(page)).parts.find(p => p.id === ids['Thank you']); assert.equal(part.video, f.id);
  await page.click('#tabs [data-tab=day]'); await say('play', { id: ids['Thank you'] }); await until('it plays from the tentative', async () => { const s = await status(), [t] = (await loud(big)).tubes; return s.currentId === ids['Thank you'] && t?.id === 'pianopiano1' && t.vol > 30; }); await shot('tentative'); assert.deepEqual(asks, []);
});
test('Offline files and Checks know that it needs the internet', async () => {
  await page.click('#offlineKey'); await page.waitForSelector('.drawer'); assert.match(await page.innerText('.drawer'), /YouTube links need internet/); assert.match(await page.innerText('.drawer'), /Piano for a wedding/); assert.ok(await page.locator('.drawer [data-ytdl]').count() >= 1, 'added YouTube link has its own download button in Offline files'); await shot('offline'); await page.click('.drawer [data-gear=close]');
});
test('while it is locked it can be played, and not kept', async () => {
  await page.click('#lock'); await until('locked', async () => (await saved(page)).lock); await find('piano'); assert.equal(await page.locator('[data-keeps]').count(), 0); await plays('A short one'); await runs('A short one'); await shot('locked'); await page.click('#lock'); await wait(500); await page.click('dialog.ask button:has-text("Unlock")'); await until('open again', async () => !(await saved(page)).lock);
});
test('the eye plays it here only, and what guests see goes on', async () => {
  if ((await status()).currentId !== idOf('Piano for a wedding')) await plays('Piano for a wedding'); await runs('Piano for a wedding'); await hit('A short one').locator('[data-hear]').click(); await page.waitForSelector('dialog.ask'); await wait(500); await page.click('dialog.ask button:has-text("Without sound")'); await until('it plays here', () => page.evaluate(() => window.tubes?.some(t => !t.gone && t.state === 1 && t.id === 'shortshort1'))); assert.equal((await loud(page)).tubes.length, 0, 'without sound'); assert.equal((await loud(big)).tubes[0]?.id, 'pianopiano1'); await wait(700); await shot('eye'); await page.keyboard.press('Escape'); await until('it is put away', async () => (await loud(page)).all === 0);
});
test('where the browser wants a touch on the picture first, the eye stays open and that touch starts it', async () => {
  const own = () => page.evaluate(() => { const t = window.tubes.filter(t => !t.gone).at(-1); return t && { id: t.id, state: t.state, touch: t.frame.style.pointerEvents }; }); await hit('Wants a touch').locator('[data-hear]').click(); await page.waitForSelector('dialog.ask'); await wait(500); await page.click('dialog.ask button:has-text("Without sound")'); await until('it waits for the touch', async () => { const t = await own(); return t?.id === 'touchtouch1' && t.touch === 'auto'; });
  assert.ok(await page.isVisible('#ear')); await page.evaluate(() => { const t = window.tubes.filter(t => !t.gone).at(-1); t.touched = true; t.playVideo(); }); await until('it plays', async () => (await own()).state === 1 && await page.getAttribute('#earPlay', 'aria-label') === 'Pause'); await wait(500); assert.equal((await own()).state, 1); assert.equal((await own()).touch, ''); assert.equal((await loud(big)).tubes[0]?.id, 'pianopiano1'); await page.click('#earClose');
});
test('words with a space stay words, also after a long thought in the middle', async () => {
  const was = (await status()).state; await page.click('#search'); await page.fill('#search', 'canon'); await wait(6400); assert.notEqual(await page.evaluate(() => document.activeElement.id), 'search', 'it let go'); await page.keyboard.type(' in d', { delay: 60 }); assert.equal(await page.inputValue('#search'), 'canon in d'); await wait(300); assert.equal((await status()).state, was, 'the show wasn’t touched');
});
test('the laptop’s page can be loaded again while it plays', async () => {
  await page.reload(); await page.waitForSelector('#list .row'); await listen(page); await runs('Piano for a wedding'); await until('its name is there', async () => /Piano for a wedding/.test(await page.innerText('#pName'))); await wait(900); await page.click('#play'); await until('Pause works', async () => (await status()).state === 'paused' && !(await loud(big)).tubes.length);
});
test('without internet the search says so, and files play as ever', async () => {
  tube.status = 502; if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'something else'); await page.click('#toTube button'); await until('it says so', async () => /YouTube doesn’t answer/.test(await page.innerText('#cards'))); tube.status = 200; await page.click('#tubeGo button, button#tubeGo'); await page.waitForSelector('#cards .card[data-file]'); 
  tube.down = true; await big.close(); await until('it is off', async () => /Open the/.test(await page.innerText('#play')), 9000); await wait(500); [big] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup'); await until('ready', async () => (await status()).ready); await wait(900); await plays('A short one'); await until('it says that YouTube can’t be reached', async () => /YouTube can’t be reached/.test(await page.innerText('body')), 15000); await shot('no-youtube'); await say('play', { id: ids['Our story'] }); await runs('Our story'); tube.down = false;
});
test('each tab names its search, YouTube is only in Music and Videos, and Music lists YouTube like songs', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=day]');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search tentative');
  await page.fill('#search', 'piano'); await wait(250);
  assert.equal(await page.isVisible('#toTube'), false, 'no YouTube button in Tentative');
  await page.click('#tabs [data-tab=photos]');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search photos');
  await page.fill('#search', 'piano'); await wait(250);
  assert.equal(await page.isVisible('#toTube'), false, 'no YouTube button in Photos');
  await page.click('#tabs [data-tab=videos]');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search videos');
  await page.fill('#search', 'piano'); await wait(250);
  assert.ok(await page.isVisible('#toTube'), 'YouTube button in Videos');
  await page.click('#toTube button'); await page.waitForSelector('#cards .card.hit');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search YouTube');
  assert.equal(await page.locator('#cards .card.ytm').count(), 0);
  assert.ok(await page.locator('#cards .card.hit .tile img').count() > 0, 'video list keeps its thumbnails');
  await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=music]');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search music');
  await page.fill('#search', 'piano'); await wait(250);
  assert.ok(await page.isVisible('#toTube'), 'YouTube button in Music');
  await page.click('#toTube button'); await page.waitForSelector('#cards .card.ytm');
  assert.equal(await page.getAttribute('#search', 'placeholder'), 'Search YouTube');
  assert.equal(await page.locator('#cards .card.hit').count(), 0, 'no video cards in Music');
  const firstRow = page.locator('#cards .card.ytm').first();
  assert.equal(await firstRow.locator('.tile img').count(), 0, 'music icon tile, not a thumbnail');
  assert.ok(await firstRow.locator('.tile svg.i').count(), 'music icon in tile');
  assert.ok(await firstRow.locator('.press.hear').count(), 'listen button on music result');
  assert.ok(await page.locator('#cards .card.ytm [data-keeps]').count() > 0, '+ button on unkept music results');
  assert.ok(await firstRow.locator('[data-tubedl]').count(), 'download button on music result');
  await shot('music-youtube-list');
  await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=day]');
});
test('playing a YouTube link from Music search plays audio only on the projector (no video shown to guests)', async () => {
  await find('piano', 'music');
  const row = page.locator('#cards .card.ytm', { hasText: 'Piano for a wedding' }), lendId = await row.locator('[data-keeps]').getAttribute('data-keeps');
  assert.ok(lendId.endsWith('a'), 'music tab row uses the audio song link id');
  await wait(450); await row.locator('.press').last().click();
  await row.locator('.press.up:not(:disabled)').waitFor({ timeout: 5000 }); await wait(450);
  await row.locator('.press.up').click();
  await until('it plays as music on the projector', async () => { const s = await status(); return s.state === 'playing' && s.currentId === `file:${lendId}` && s.shows?.kind === 'music' && s; }, 10000);
  assert.equal(await page.locator('#search').isVisible(), true);
  await until('the YouTube audio is heard from the projector', async () => (await loud(big)).tubes.some(t => t.id === 'pianopiano1'), 10000);
  const hiddenFrame = await big.evaluate(() => { const frames = [...document.querySelectorAll('.slot iframe')]; return frames.length === 0 || frames.every(f => !f.closest('.slot')?.classList.contains('has-picture') || getComputedStyle(f.closest('.slot')).opacity === '0'); });
  assert.ok(hiddenFrame, 'no YouTube video frame is shown to guests on the projector');
});
test('a muted preview joins paused, follows repeat and waits for a tap if autoplay is blocked', async () => {
  const preview = await app.context.newPage();
  try {
    await preview.goto(app.at);
    await preview.evaluate(async () => {
      const { Mirror } = await import('/js/mirror.js'), L = await import('/js/logic.js');
      window.preview = new Mirror(document.body.appendChild(document.createElement('video')), {});
      window.present = (id, at, plays) => preview.show({
        f: L.tubeFile({ id: L.tubeIdOf(id), name: 'Preview' }), at, plays, when: Date.now(),
      });
      present('pianopiano1', 25, false);
    });
    await preview.waitForFunction(() => window.tubes?.at(-1)?.asked.includes('cue 25'));
    assert.equal(await preview.evaluate(() => window.preview.ytT.began), false);
    await preview.evaluate(() => present('shortshort1', 5, true));
    await preview.waitForFunction(() => window.preview.ytT.began);
    // Deliver the player's end event before the projector reports a repeat.
    await preview.evaluate(() => tubes.at(-1).turn(0));
    assert.equal(await preview.evaluate(() => window.preview.ytT.ended), true);
    await preview.evaluate(() => present('shortshort1', 0, true));
    await preview.waitForFunction(() => window.preview.ytT.currentTime < 3 && !window.preview.ytT.paused);
    assert.equal(await preview.evaluate(() => window.preview.ytT.muted), true);
    await preview.evaluate(() => present('touchtouch1', 5, true));
    await preview.waitForFunction(() => window.preview.ytBlocked);
    assert.equal(await preview.evaluate(() => {
      const asks = tubes.at(-1).asked, count = asks.length;
      for (let i = 0; i < 10; i++) window.preview.ytTick();
      return asks.length - count;
    }), 0, 'no repeated playback requests until the user taps');
    await preview.evaluate(() => { tubes.at(-1).touched = true; document.body.click(); });
    await preview.waitForFunction(() => window.preview.ytT.began && !window.preview.ytT.paused);
  } finally { await preview.close(); }
});

test('pasting a YouTube link (with ?is=/?si= tails) into Music or Videos search finds that exact video or explains why not', async () => {
  const browser = app.context.browser(), ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    await youtube(ctx);
    await ctx.route(u => u.pathname === '/tube' && u.searchParams.has('q'), async r => {
      const q = new URL(r.request().url()).searchParams.get('q');
      if (q.includes('aaaaaaaaaaa')) return r.fulfill({ status: 422, contentType: 'text/plain', body: 'That YouTube link can’t play here (it may be private, age-restricted, not allowed outside YouTube, or blocked in this country).' });
      const m = q.match(/youtu\.be\/([\w-]{11})|[?&]v=([\w-]{11})/), vid = m && (m[1] || m[2]), list = vid ? VIDEOS.filter(x => x.video === vid) : VIDEOS;
      return r.fulfill({ json: list });
    });
    const p = await ctx.newPage();
    await p.goto(app.at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app]');
    await seed(p); await p.reload(); await p.waitForSelector('#list .row');

    // 1. Paste a WhatsApp-style link on Videos tab (YouTube view not open yet) and press Enter
    await p.click('#tabs [data-tab=videos]');
    await p.fill('#search', 'https://youtu.be/pianopiano1?is=AoqiZxWQAn4httbe'); await p.press('#search', 'Enter');
    await p.waitForFunction(() => document.querySelectorAll('#cards .card[data-file]').length === 1);
    const t1 = await p.innerText('#cards'); assert.match(t1, /Piano for a wedding/); assert.doesNotMatch(t1, /Wants a touch/);

    // 2. Music tab: youtube.com watch?v= link via Search YouTube button -> single music row
    await p.click('#tubeBar [data-do=tubeOff]'); await p.click('#tabs [data-tab=music]');
    await p.fill('#search', 'https://www.youtube.com/watch?v=touchtouch1&si=AoqiZxWQ'); await p.waitForSelector('#toTube button', { state: 'visible' }); await p.click('#toTube button');
    await p.waitForFunction(() => document.querySelectorAll('#cards .card.ytm').length === 1);
    assert.match(await p.innerText('#cards'), /Wants a touch/);

    // 3. Link that cannot play here shows the clear reason, not fake results
    await p.fill('#search', 'https://youtu.be/aaaaaaaaaaa?si=nope'); await p.press('#search', 'Enter');
    await p.waitForFunction(() => document.querySelector('#cards')?.innerText.includes('That YouTube link can’t play here'));
    assert.equal(await p.locator('#cards .card.ytm').count(), 0);
  } finally { await ctx.close(); }
});

test('Settings has no separate YouTube levers — per-device access uses the existing Remote control switches', async () => {
  const browser = app.context.browser(), ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    await youtube(ctx);
    const p = await ctx.newPage();
    await p.goto(app.at); await p.fill('input[name=password]', 'try it here'); await p.click('button'); await p.waitForSelector('body[data-app]');
    await seed(p); await p.reload(); await p.waitForSelector('#list .row');
    await p.click('#gear'); await p.locator('button#phonesNew').waitFor();
    assert.equal(await p.locator('button#ytSearchAll, button#ytSaveAll').count(), 0, 'no separate YouTube toggles exist');
    await p.keyboard.press('Escape');
  } finally { await ctx.close(); }
});

test('nothing went wrong on the way', () => assert.deepEqual(app.errors.filter(e => !/net::ERR_|502/.test(e)), []));

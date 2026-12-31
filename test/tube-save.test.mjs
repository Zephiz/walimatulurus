// Downloads a YouTube result into the app's normal offline files, and then plays it locally without internet.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { media, playFile, seed, start } from './help.mjs';
import { youtube } from './youtube.mjs';

let app, page, big; const dlUrls = []; let shortTries = 0;
const wait = ms => page.waitForTimeout(ms);
const until = async (what, fn, ms = 15000) => {
  const end = Date.now() + ms; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await wait(100); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const mp4 = () => readFileSync(join(media, 'Videos', 'Our story.mp4')), mp3 = () => readFileSync(join(media, 'Music', 'Song 1.mp3'));

before(async () => {
  app = await start(8963); page = app.page;
  await youtube(app.context); // the search and thumbnails; the newest /tube/save route below wins for downloads
  await app.context.route(u => u.pathname === '/tube/save', async r => {
    const u = new URL(r.request().url()), id = u.searchParams.get('id'); dlUrls.push(u.href);
    if (id === 'shortshort1' && shortTries < 2) {
      shortTries++;
      return r.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'Routes were busy or blocked for this one.', ports: [shortTries === 1 ? 11001 : 12002] }) });
    }
    if (u.searchParams.get('audio') === '1') {
      const b = mp3();
      return r.fulfill({ status: 200, body: b, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.length), 'Content-Disposition': 'attachment; filename="Piano for a wedding.mp3"' } });
    }
    const b = mp4();
    return r.fulfill({ status: 200, body: b, headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(b.length), 'Content-Disposition': 'attachment; filename="Piano for a wedding.mp4"' } });
  });
  const ids = await seed(page); void ids; await page.reload(); await page.waitForSelector('#list .row');
  await page.evaluate(() => { window.line = new BroadcastChannel('wedding-show'); window.line.onmessage = e => { if (e.data.type === 'status') window.st = e.data.status; }; });
  const [proj] = await Promise.all([app.context.waitForEvent('page'), page.click('#play')]); big = proj;
  await big.waitForSelector('#setup:not([disabled])'); await big.click('#setup');
  await page.click('#tabs [data-tab=videos]'); await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.waitForSelector('.card.hit');
});
after(async () => { await app?.context.setOffline(false).catch(() => {}); await app?.stop(); });

test('the download button sits next to Play and downloads a real file into the local library', async () => {
  const row = page.locator('.card.hit', { hasText: 'Piano for a wedding' });
  const dl = row.locator('[data-tubedl="pianopiano1"]'); await dl.waitFor();
  assert.equal(await dl.isEnabled(), true);
  assert.equal(await row.locator('.press').last().getAttribute('data-tubedl'), null, 'Play stays the last press button');

  await dl.click();
  await page.locator('.dlmenu [data-fmt="mp3"]').waitFor();
  assert.equal(await page.locator('.dlmenu [data-fmt="mp4"]').count(), 1, 'both MP3 and MP4 offered');
  await page.click('.dlmenu [data-fmt="mp4"]');
  await row.locator('.press.dl.done').waitFor({ timeout: 30000 });

  const info = await page.evaluate(async () => {
    const st = await import('/js/store.js'), show = await st.loadShow(), id = JSON.parse(localStorage.getItem('tube-saved-files'))?.pianopiano1, f = show.files[id];
    if (!f) return { error: 'not in show.files' }; const local = await st.getFile(f);
    return { id, name: f.name, type: f.type, size: f.size, hasLocal: !!local, localSize: local?.size || 0 };
  });
  assert.equal(info.error, undefined); assert.equal(info.type, 'video'); assert.match(info.name, /\.mp4$/);
  assert.equal(info.hasLocal, true, 'the MP4 is stored on the device (OPFS)'); assert.equal(info.localSize, mp4().length); assert.equal(info.size, mp4().length);
  assert.equal(await row.locator('.press.dl.done').count(), 1, 'downloaded row shows the checkmark');
  // Re-run the same YouTube search: the tick is still there
  await page.click('#tubeBar [data-do=tubeOff]'); await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.waitForSelector('.card.hit');
  await page.locator('.card.hit[data-file] .press.dl.done').first().waitFor();
});


test('while downloading, progress updates the button in place without re-rendering cards or stealing the row', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=videos]'); await page.fill('#search', 'breaks'); await page.click('#toTube button'); await page.waitForSelector('#cards .card.hit');
  await app.context.route(u => u.pathname === '/tube/save' && u.searchParams.get('id') === 'breaksbrea1', async r => {
    await new Promise(ok => setTimeout(ok, 2000));
    const b = mp4();
    return r.fulfill({ status: 200, body: b, headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(b.length), 'Content-Disposition': 'attachment; filename="Breaks.mp4"' } });
  });
  try {
    const row = page.locator('#cards .card[data-file]', { hasText: 'Breaks in the middle' });
    await row.locator('[data-tubedl="breaksbrea1"]').click(); await page.locator('.dlmenu [data-fmt="mp4"]').waitFor();
    await page.click('.dlmenu [data-fmt="mp4"]');
    await page.waitForSelector('[data-tubedl="breaksbrea1"] .dlbar', { timeout: 5000 });
    await page.evaluate(() => { const row = document.querySelector('[data-tubedl="breaksbrea1"]')?.closest('.card'); window.__keepRow = row; window.__keepBtn = row?.querySelector('[data-tubedl="breaksbrea1"]'); window.__keepCount = document.querySelector('#cards').childElementCount; });
    await page.waitForTimeout(1400); // well past several projector/status redraws and still before the slow mock answers
    const stable = await page.evaluate(() => { const b = document.querySelector('[data-tubedl="breaksbrea1"]'); return { rowSame: window.__keepRow?.isConnected && b?.closest('.card') === window.__keepRow, btnSame: b === window.__keepBtn, countSame: document.querySelector('#cards').childElementCount === window.__keepCount, work: b?.classList.contains('work'), hasBar: !!b?.querySelector('.dlbar') }; });
    assert.deepEqual(stable, { rowSame: true, btnSame: true, countSame: true, work: true, hasBar: true }, 'no card or button was replaced during download');
    await row.locator('.press.dl.done').waitFor({ timeout: 20000 });
  } finally { await app.context.unroute(u => u.pathname === '/tube/save' && u.searchParams.get('id') === 'breaksbrea1'); }
});
test('pressing Play on a downloaded row plays the local file offline, with no YouTube player', async () => {
  const row = page.locator('.card.hit', { hasText: 'Piano for a wedding' });
  const fileId = await page.evaluate(() => JSON.parse(localStorage.getItem('tube-saved-files')).pianopiano1), want = `file:${fileId}`;
  const tubesBefore = await big.evaluate(() => (window.tubes || []).length);

  await app.context.setOffline(true); await wait(400); // no internet now
  await row.locator('.press:not(.dl):not(.hear):not(.add)').last().click(); // choose
  await row.locator('.press.up:not(:disabled)').waitFor({ timeout: 5000 }); await wait(450);
  await row.locator('.press.up:not(:disabled)').click(); // play

  await until('the local video plays on the projector', () => big.evaluate(() => [...document.querySelectorAll('video')].some(v => v.src.startsWith('blob:') && !v.paused && v.currentTime > 0.05)), 15000);
  const st = await page.evaluate(() => window.st || {});
  assert.equal(st.currentId, want); assert.equal(st.state, 'playing');
  const tubesAfter = await big.evaluate(() => ({ count: (window.tubes || []).length, playingTube: (window.tubes || []).some(t => t.id === 'pianopiano1' && t.state === 1) }));
  assert.equal(tubesAfter.count, tubesBefore, 'no new YouTube player was opened'); assert.equal(tubesAfter.playingTube, false, 'the downloaded file plays instead of YouTube');
  await app.context.setOffline(false);
});

test('a failing helper shows Retry new route, avoids the failed routes and saves the file when retried', async () => {
  const row = page.locator('.card.hit', { hasText: 'A short one' }), before = dlUrls.length;
  const dl = row.locator('[data-tubedl="shortshort1"]'); await dl.waitFor(); await dl.click();
  await page.locator('.dlmenu [data-fmt="mp4"]').waitFor(); await page.click('.dlmenu [data-fmt="mp4"]');
  await until('the failure and Retry button are shown', async () => (await page.innerText('#news')).includes('Routes were busy') && await page.locator('#news [data-job="retryTube"]').count() === 1, 10000);
  await until('the download button is ready again', async () => await row.locator('[data-tubedl="shortshort1"]:not(:disabled)').count() === 1, 5000);

  await page.click('#news [data-job="retryTube"]');
  await until('the first retry also failed and brought a fresh Retry button', async () => await page.locator('#news [data-job="retryTube"]').count() === 1 && (await page.innerText('#news')).includes('Routes were busy'), 10000);
  const firstTwo = dlUrls.slice(before, before + 2).map(h => new URL(h));
  assert.equal(firstTwo.length, 2, 'one retry ran'); assert.equal(firstTwo[0].searchParams.get('avoid'), null, 'first press had no avoid list'); assert.equal(firstTwo[1].searchParams.get('avoid'), '11001', 'retry avoided the first failed route');
  await until('retry button clickable after guard window', async () => !(await page.locator('#news [data-job="retryTube"]').isDisabled()), 2000); await wait(800);

  await page.click('#news [data-job="retryTube"]');
  await until('the second retry downloaded the MP4, ticked it and cleared the error', async () => await row.locator('.press.dl.done').count() === 1 && !(await page.innerText('#news')).includes('Routes were busy'), 20000);
  assert.equal(dlUrls.length - before, 3, 'third attempt ran');
  const thirdAvoid = (new URL(dlUrls[dlUrls.length - 1]).searchParams.get('avoid') || '').split(',');
  assert.ok(thirdAvoid.includes('11001') && thirdAvoid.includes('12002'), 'second retry avoided both failed routes');
});

test('Music tab downloads MP3 into songs on this device, kept apart from the MP4', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=music]');
  await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]');
  const row = page.locator('#cards .card[data-file]', { hasText: 'Piano for a wedding' });
  const dl = row.locator('[data-tubedl="pianopiano1"]'); await dl.waitFor();
  assert.equal(await dl.isEnabled(), true);
  await dl.click();
  await page.locator('.dlmenu [data-fmt="mp3"]').waitFor();
  await page.click('.dlmenu [data-fmt="mp3"]');
  await row.locator('.press.dl.done').waitFor({ timeout: 30000 });

  const info = await page.evaluate(async () => {
    const st = await import('/js/store.js'), L = await import('/js/logic.js'), show = await st.loadShow(), map = JSON.parse(localStorage.getItem('tube-saved-files'));
    const vid = map['pianopiano1:v'], aid = map['pianopiano1:a'], af = show.files[aid], file = await st.getFile(af), lists = L.lists(show);
    return { vid, aid, same: vid === aid, type: af?.type, name: af?.name, size: af?.size, localSize: file?.size || 0, inMusic: lists.music.some(f => f.id === aid), inVideos: lists.videos.some(f => f.id === vid), legacy: map.pianopiano1 };
  });
  assert.ok(info.aid && info.vid && !info.same, 'both an MP4 and an MP3 belong to the one YouTube result');
  assert.equal(info.legacy, info.vid); assert.equal(info.type, 'song'); assert.match(info.name, /\.mp3$/);
  assert.equal(info.size, mp3().length); assert.equal(info.localSize, mp3().length); assert.equal(info.inMusic, true); assert.equal(info.inVideos, true);
  assert.ok(dlUrls.some(u => new URL(u).searchParams.get('audio') === '1') && dlUrls.some(u => !new URL(u).searchParams.get('audio')), 'page asked for audio=1 on Music and MP4 on Videos');
});

test('Replace dialog offers YouTube, downloads an MP3 and swaps it in everywhere', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  if (await page.evaluate(() => document.body.dataset.mode !== 'arrange')) await page.click('#tools [data-edit=arrange]');
  await page.click('#tabs [data-tab=music]');
  const oldId = await page.evaluate(async () => {
    const show = await (await import('/js/store.js')).loadShow();
    return Object.values(show.files).find(f => f.name === 'Song 1.mp3' || f.name.startsWith('Song 1'))?.id;
  });
  assert.ok(oldId, 'seeded Song 1 exists');
  await page.click(`[data-swap="${oldId}"]`);
  await page.locator('dialog.ask', { hasText: 'Replace' }).waitFor();
  await page.waitForTimeout(450); await page.locator('dialog.ask button', { hasText: 'YouTube' }).click();

  await page.locator('.says.ytrep').waitFor({ timeout: 10000 });
  await page.locator('#cards .card[data-file]').first().waitFor({ timeout: 10000 }); // search started on its own with the file's name
  assert.ok(await page.inputValue('#search'), 'YouTube search box prefilled with song name');

  const row = page.locator('#cards .card[data-file]', { hasText: '<img src=x' }); // evilevilev1: never downloaded before
  await row.locator('[data-tubeswap="evilevilev1"]').click();
  await until('the MP3 was swapped into every place of Song 1', async () => page.evaluate(async (oid) => {
    const show = await (await import('/js/store.js')).loadShow(), part = show.parts.find(p => p.name === 'Guests arrive');
    return !!part && !part.songs.includes(oid) && part.songs.length === 2 && show.backgrounds[0].songs.length === 1 && show.backgrounds[0].songs[0] !== oid;
  }, oldId), 30000);

  const after = await page.evaluate(async (oid) => {
    const st = await import('/js/store.js'), show = await st.loadShow(), part = show.parts.find(p => p.name === 'Guests arrive');
    const nid = show.backgrounds[0].songs[0], f = show.files[nid], local = await st.getFile(f);
    return { nid, inPart: part.songs.includes(nid), type: f?.type, name: f?.name, local: !!local, bannerGone: !document.querySelector('.says.ytrep') };
  }, oldId);
  assert.ok(after.nid && after.nid !== oldId && after.inPart, 'new MP3 id is in the part and background');
  assert.equal(after.type, 'song'); assert.match(after.name, /\.mp3$/); assert.equal(after.local, true); assert.equal(after.bannerGone, true);

  // Cancel leaves nothing pending
  const s3 = await page.evaluate(async () => {
    const show = await (await import('/js/store.js')).loadShow();
    return Object.values(show.files).find(f => /^Song 3/.test(f.name))?.id;
  });
  await page.click(`[data-swap="${s3}"]`);
  await page.waitForTimeout(450); await page.locator('dialog.ask button', { hasText: 'YouTube' }).click();
  await page.locator('.says.ytrep').waitFor({ timeout: 10000 });
  await page.click('[data-edit=ytSwapOff]');
  await page.waitForSelector('.says.ytrep', { state: 'detached' });

  // Even a file that is not in the tentative has a working Replace button
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=music]');
  const unusedId = await page.evaluate(async () => {
    const L = await import('/js/logic.js'), show = await (await import('/js/store.js')).loadShow();
    return Object.values(show.files).find(f => f.type === 'song' && L.usedIn(show, f.id).length === 0)?.id;
  });
  if (unusedId) {
    const btn = page.locator(`[data-swap="${unusedId}"]`);
    assert.equal(await btn.isEnabled(), true, 'Replace is enabled even for files not in the tentative');
    await btn.click();
    await page.locator('dialog.ask', { hasText: 'Replace' }).waitFor();
    await page.waitForTimeout(450); await page.locator('dialog.ask button', { hasText: 'Cancel' }).first().click();
    await page.locator('dialog.ask', { hasText: 'Replace' }).waitFor({ state: 'detached' });
  }
  await page.click('#tools [data-edit=done]');
});

test('the + button saves YouTube as MP3 in Music (not a file) and it can still be downloaded after adding', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]');
  const row = page.locator('#cards .card[data-file]', { hasText: 'With something before it' }); // adfirstadf1, not downloaded yet
  const addBtn = row.locator('[data-keeps]'); await addBtn.waitFor();
  await addBtn.click();
  await page.locator('.dlmenu [data-fmt="mp3"]').waitFor();
  await page.click('.dlmenu [data-fmt="mp3"]');

  const kept = await until('kept YouTube MP3 appears in saved show', async () => {
    const k = await page.evaluate(async () => {
      const L = await import('/js/logic.js'), show = await (await import('/js/store.js')).loadShow();
      const f = Object.values(show.files).find(f => L.isTube(f) && L.tubeOf(f.id) === 'adfirstadf1');
      return f ? { id: f.id, type: f.type, inMusic: L.lists(show).music.some(x => x.id === f.id), dlMap: JSON.parse(localStorage.getItem('tube-saved-files') || '{}')['adfirstadf1:a'] || null } : null;
    });
    return k && k.inMusic ? k : null;
  }, 8000);
  assert.equal(kept.type, 'song', 'saved in Music as a song, not a video'); assert.equal(kept.inMusic, true, 'listed on Music tab');
  assert.equal(kept.dlMap, null, 'no file was downloaded when pressing +');

  // Can play this YouTube MP3 entry from the Music list (online YouTube stream, before any download)
  await page.click('#tubeBar [data-do=tubeOff]');
  await page.fill('#search', ''); await page.click('#noSearch').catch(() => {}); await page.click('#tabs [data-tab=music]');
  await playFile(page, 'With something before it');
  await until('the saved YouTube song plays online on the projector via its YouTube player', () => big.evaluate(() => (window.tubes || []).some(t => t.id === 'adfirstadf1' && (t.state === 1 || t.state === 3))), 18000);
  // Now search the same video again and press the download arrow afterwards: it downloads a real MP3 file
  await page.fill('#search', 'piano'); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]');
  const row2 = page.locator('#cards .card[data-file]', { hasText: 'With something before it' });
  await row2.locator('[data-tubedl="adfirstadf1"]').click();
  await page.locator('.dlmenu [data-fmt="mp3"]').waitFor(); await page.click('.dlmenu [data-fmt="mp3"]');
  await until('a real MP3 file is now downloaded locally after adding via +', async () => page.evaluate(async () => {
    const id = JSON.parse(localStorage.getItem('tube-saved-files'))?.['adfirstadf1:a'], show = await (await import('/js/store.js')).loadShow(), st = await import('/js/store.js');
    const f = show.files[id]; return !!(f && f.type === 'song' && f.name.endsWith('.mp3') && !String(f.id).startsWith('yt') && await st.getFile(f));
  }), 30000);
});

test('a YouTube entry added via + as MP4 plays online and the live preview on the following device moves', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=videos]'); await page.fill('#search', 'With something before it'); await page.click('#toTube button'); await page.waitForSelector('.card.hit');
  const row = page.locator('.card.hit', { hasText: 'With something before it' });
  const wantId = await row.locator('[data-keeps]').getAttribute('data-keeps'); // lend.id; match YouTube video via title
  const title = (await row.locator('b').innerText()).replace(/\.yt$/, '');
  const ytCode = await row.locator('img').getAttribute('src'); const ytVid = /\/tube\/([\w-]{11})\.jpg/.exec(ytCode || '')?.[1];
  assert.ok(ytVid, 'youtube video id from thumbnail');
  await row.locator('[data-keeps]').click();
  await page.locator('.dlmenu [data-fmt="mp4"]').waitFor(); await page.click('.dlmenu [data-fmt="mp4"]');
  await page.waitForTimeout(400);
  await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=videos]');
  const card = page.locator('#cards .card').filter({ has: page.locator(`[data-extra*="${wantId}"]`) }).first();
  await card.locator('.press:not(.hear)').first().click();
  await page.waitForSelector(`#cards .card:has([data-extra*="${wantId}"]) .press.up:not(:disabled)`, { timeout: 5000 });
  await page.waitForTimeout(450);
  await card.locator('.press:not(.hear)').first().click();
  await until('projector plays YouTube video', () => big.evaluate(id => (window.tubes || []).some(t => t.id === id && t.state === 1), ytVid), 18000);

  await page.waitForSelector('#ytMirror:not([hidden])', { state: 'attached', timeout: 10000 });
  await until('preview YouTube player on this device is playing past any ad', (id) => page.evaluate(id => { const m = document.querySelector('#ytMirror'); return (window.tubes || []).some(t => !t.gone && t.id === id && t.state === 1 && (!m || m.contains(t.frame))); }, ytVid), 18000);
  const tA = await page.evaluate(id => Math.max(0, ...(window.tubes || []).filter(t => !t.gone && t.id === id && t.state === 1).map(t => t.getCurrentTime())), ytVid);
  await page.waitForTimeout(1200);
  const info = await page.evaluate(id => { const ts = (window.tubes || []).filter(t => !t.gone && t.id === id); return { max: Math.max(0, ...ts.map(t => t.getCurrentTime())) }; }, ytVid);
  assert.ok(info.max > tA, `preview player time advances (${tA} -> ${info.max})`);
  await page.evaluate(() => { document.querySelector('#tabs [data-tab=day]')?.click(); });
});

test('+ adds both YouTube link types (MP3 in Music and MP4 in Videos), and downloading each replaces its link with the real file', async () => {
  if (await page.isVisible('#tubeBar')) if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=videos]'); await page.fill('#search', 'Not outside YouTube'); await page.click('#toTube button'); await page.waitForSelector('#cards .card.hit');
  const row = page.locator('.card.hit', { hasText: 'Not outside YouTube' }), vid = 'refusedref1';
  const baseId = await row.locator('[data-keeps]').getAttribute('data-keeps'); assert.ok(baseId.startsWith('yt'));
  const audioId = baseId + 'a', load = () => page.evaluate(async () => (await import('/js/store.js')).loadShow());

  // 1) Add MP4 link in Videos via +
  await wait(450); await row.locator('[data-keeps]').click(); await page.locator('.dlmenu [data-fmt="mp4"]').waitFor();
  assert.equal(await page.locator('.dlmenu [data-fmt="mp4"]:not(:disabled)').count(), 1);
  await page.click('.dlmenu [data-fmt="mp4"]');
  await until('MP4 link saved', async () => (await load()).files[baseId]?.type === 'video' && Object.keys((await load()).files).includes(baseId));

  // 2) Press + again: MP4 marked already in Videos, MP3 still addable -> adds a separate Music song link without removing the video link
  await wait(450); await row.locator('[data-keeps]').click(); await page.locator('.dlmenu [data-fmt="mp3"]').waitFor();
  assert.equal(await page.locator('.dlmenu [data-fmt="mp4"]:disabled').count(), 1, 'MP4 already added is disabled');
  assert.equal(await page.locator('.dlmenu [data-fmt="mp3"]:not(:disabled)').count(), 1, 'MP3 can still be added');
  await page.click('.dlmenu [data-fmt="mp3"]');
  await until('both YouTube links coexist in Music and Videos', async () => { const sh = await load(), ks = Object.keys(sh.files); return ks.includes(baseId) && sh.files[baseId]?.type === 'video' && ks.includes(audioId) && sh.files[audioId]?.type === 'song'; });
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=videos]');
  await page.locator(`#cards .card[data-file="${baseId}"]`).waitFor();
  await page.click('#tabs [data-tab=music]');
  await page.locator(`#cards .card[data-file="${audioId}"]`).waitFor();

  // 3) Download MP4 -> replaces only the Videos YouTube link with the real MP4 file
  await page.click('#tabs [data-tab=videos]'); await page.fill('#search', 'Not outside YouTube'); await page.click('#toTube button'); await page.waitForSelector('#cards .card.hit');
  const vrow = page.locator('.card.hit', { hasText: 'Not outside YouTube' });
  await vrow.locator('[data-tubedl]').click(); await page.locator('.dlmenu [data-fmt="mp4"]').waitFor(); await page.click('.dlmenu [data-fmt="mp4"]');
  await until('video YouTube link was replaced by downloaded MP4 file while MP3 link stays', async () => {
    const sh = await load(), ks = Object.keys(sh.files);
    return !ks.includes(baseId) && ks.includes(audioId) && ks.some(id => !id.startsWith('yt') && sh.files[id]?.type === 'video');
  }, 30000);

  // After MP4 download replaced the video link, + menu refuses to add a second MP4 link of that type
  assert.equal(await vrow.locator('[data-keeps]').count(), 1, '+ button still available for other format');
  await wait(450); await vrow.locator('[data-keeps]').click(); await page.locator('.dlmenu [data-fmt="mp4"]').waitFor();
  assert.equal(await page.locator('.dlmenu [data-fmt="mp4"]:disabled').count(), 1, 'MP4 already downloaded cannot be added again as a link');
  assert.ok((await page.locator('.dlmenu [data-fmt="mp4"] small').innerText()).includes('downloaded MP4 file'));
  await page.keyboard.press('Escape'); await wait(200);

  // 4) Download MP3 -> replaces the Music YouTube song link with the real MP3 file
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=music]');
  await page.fill('#search', 'Not outside YouTube'); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]');
  const mrow = page.locator('#cards .card[data-file]', { hasText: 'Not outside YouTube' });
  await mrow.locator('[data-tubedl]').click(); await page.locator('.dlmenu [data-fmt="mp3"]').waitFor(); await page.click('.dlmenu [data-fmt="mp3"]');
  await until('MP3 YouTube link was replaced by downloaded MP3 file', async () => {
    const sh = await load(), ks = Object.keys(sh.files);
    return !ks.includes(audioId) && !ks.includes(baseId) && ks.some(id => !id.startsWith('yt') && sh.files[id]?.type === 'song' && /\.mp3$/i.test(sh.files[id].name));
  }, 30000);
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#tabs [data-tab=music]'); await page.fill('#search', '');
  assert.equal(await page.locator(`#cards .card[data-file="${baseId}"], #cards .card[data-file="${audioId}"]`).count(), 0, 'neither YouTube link remains in the library once downloaded');
});

test('an already added YouTube link shows in Offline files and its Download button saves the real file and replaces the link', async () => {
  if (await page.isVisible('#tubeBar')) await page.click('#tubeBar [data-do=tubeOff]');
  await page.click('#tabs [data-tab=music]'); await page.fill('#search', 'Wants a touch'); await page.click('#toTube button'); await page.waitForSelector('#cards .card[data-file]');
  const mrow = page.locator('#cards .card[data-file]', { hasText: 'Wants a touch' });
  await wait(450); await mrow.locator('[data-keeps]').click(); await page.locator('.dlmenu [data-fmt="mp3"]').waitFor(); await page.click('.dlmenu [data-fmt="mp3"]');
  const load = () => page.evaluate(async () => (await import('/js/store.js')).loadShow());
  await until('MP3 YouTube link kept in Music', async () => { const sh = await load(); return Object.keys(sh.files).some(id => id.startsWith('yt') && sh.files[id]?.type === 'song' && sh.files[id]?.name.includes('Wants a touch')); });
  const linkId = await page.evaluate(async () => { const sh = await (await import('/js/store.js')).loadShow(); return Object.keys(sh.files).find(id => id.startsWith('yt') && sh.files[id]?.type === 'song' && sh.files[id]?.name.includes('Wants a touch')); });
  await page.click('#tubeBar [data-do=tubeOff]'); await page.click('#noSearch').catch(() => {});

  await page.click('#offlineKey'); await page.locator('.drawer').waitFor();
  await page.locator(`[data-yt-offline] [data-ytdl]`).first().waitFor();
  assert.ok(await page.locator(`.drawer li[data-yt-offline]`).filter({ hasText: 'Wants a touch' }).count() >= 1, 'added YouTube link listed in Offline files');
  // Click the specific button for our link's video (matches tubeOf(linkId))
  const videoId = await page.evaluate(lid => { const s = lid.slice(2, 24); return s.match(/../g).map(x => String.fromCharCode(parseInt(x, 16))).join(''); }, linkId);
  const btn = page.locator(`[data-ytdl="${videoId}"]`);
  await btn.waitFor();
  await wait(450); await btn.click();

  await until('YouTube link replaced by real MP3 file downloaded from Offline drawer', async () => {
    const sh = await load(), ks = Object.keys(sh.files);
    return !ks.includes(linkId) && ks.some(id => !id.startsWith('yt') && sh.files[id]?.type === 'song' && /\.mp3$/i.test(sh.files[id].name) && sh.files[id]?.size > 1000);
  }, 30000);
  await until('Offline drawer no longer lists that YouTube link row', async () => (await page.locator(`.drawer li[data-yt-offline="${videoId}"]`).count()) === 0, 5000);
  await page.locator('.drawer [data-gear="close"]').first().click();
  if (await page.isVisible('#noSearch')) await page.click('#noSearch').catch(() => {});
});

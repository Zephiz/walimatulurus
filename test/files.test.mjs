// Real files as people bring them, the shared folder, the USB stick and a second laptop. A folder inside the browser stands in for Google Drive and the stick.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { done, makeOdd, media, saved, seed, start } from './help.mjs';

let app, page; const odd = makeOdd();
before(async () => {
  app = await start(8753); page = app.page;
  await page.evaluate(async () => {
    window.S = await import('/js/store.js'); window.L = await import('/js/logic.js');
    window.root = await navigator.storage.getDirectory();
    window.folder = async name => { await root.removeEntry(name, { recursive: true }).catch(() => {}); return root.getDirectoryHandle(name, { create: true }); };
    window.put = async (dir, path, blob) => { for (const step of path.split('/').slice(0, -1)) dir = await dir.getDirectoryHandle(step, { create: true }); const w = await (await dir.getFileHandle(path.split('/').pop(), { create: true })).createWritable(); await w.write(blob); await w.close(); };
    window.tree = async (dir, before = '') => { const out = []; for await (const [name, h] of dir.entries()) if (h.kind === 'directory') out.push(...await tree(h, `${before}${name}/`)); else out.push(`${before}${name}`); return out.sort(); };
    window.read = async (dir, path) => { for (const step of path.split('/').slice(0, -1)) dir = await dir.getDirectoryHandle(step); return (await dir.getFileHandle(path.split('/').pop())).getFile(); };
    window.fresh = async () => { await root.removeEntry('show', { recursive: true }).catch(() => {}); localStorage.removeItem('plays'); return L.emptyShow(); }; // another laptop
    window.why = work => work.then(() => 'fine', e => e.message);
    window.carry = async (from, to) => { for (const x of await Array.fromAsync(from.values())) if (x.kind === 'directory') await carry(x, await to.getDirectoryHandle(x.name, { create: true })); else await x.move(to, x.name); };
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'real'; i.hidden = true; document.body.append(i);
  });
});
after(() => app?.stop());
const give = files => page.setInputFiles('#real', files.map(f => f.startsWith('/') ? f : join(media, f)));

test('a film that was cut short, or that this laptop can’t show, is refused with the reason', async () => {
  await give([join(odd, 'Cut short.mp4'), join(odd, 'From a phone.mp4'), join(odd, 'Cut song.mp3')]);
  const [cut, phone, song] = await page.evaluate(() => Promise.all([...real.files].map(f => why(S.addFile(f)))));
  assert.match(cut, /cut short/); assert.match(song, /cut short/); assert.match(phone, /can’t play here.*H\.264/);
});
test('a film that a phone put online is tried once on the laptop, and the item says it can’t play', async () => {
  await give([join(odd, 'From a phone.mp4'), 'Videos/Thank you.mp4']);
  const r = await page.evaluate(async () => {
    const show = await fresh(), files = []; for (const f of real.files) { const id = await S.idOf(f); const dir = await (await root.getDirectoryHandle('show', { create: true })).getDirectoryHandle('files', { create: true }); await put(dir, `${id}.mp4`, f); files.push({ id, type: 'video', ext: 'mp4', name: f.name, size: f.size, duration: 4 }); }
    const said = [await S.testFile(files[0]), await S.testFile(files[1])], part = Object.assign(L.newPart('video', 'Film'), { video: files[0].id });
    return { said, text: L.cantPlay(part, new Set(S.cantPlay())) };
  });
  assert.deepEqual(r.said, [false, true]); assert.match(r.text, /The laptop can’t play it. Replace it with an MP4/);
});
test('songs from WhatsApp and pictures from Windows work, and a song without a written length gets its true one', async () => {
  await give([join(odd, 'AUDIO-20261226-WA0001.mpeg'), join(odd, 'Picture.jfif'), join(odd, 'No length.mp3'), join(odd, 'No length, soft start.mp3')]);
  const [song, picture, long, soft] = await page.evaluate(async () => { await fresh(); const out = []; for (const f of real.files) out.push(await S.addFile(f)); return out; });
  assert.equal(song.type, 'song'); assert.equal(song.ext, 'mp3'); assert.equal(picture.type, 'photo'); assert.equal(picture.ext, 'jpg'); for (const x of [long, soft]) assert.ok(Math.abs(x.duration - 60) < 1, `${x.duration} seconds`);
});
test('a corrected file with the same name and the same size is another file', async () => {
  const [a, b, c] = await page.evaluate(async () => { const x = new Uint8Array(3e5).fill(1), y = x.slice(); y[299000] = 2; const f = d => new File([d], 'Song.mp3'); return Promise.all([S.idOf(f(x)), S.idOf(f(y)), S.idOf(f(x.slice()))]); });
  assert.notEqual(a, b); assert.equal(a, c);
});
test('the shared folder: strange names, the same name twice, and a newer file there is never written over', async () => {
  await give(['Photos/Photo 2.jpg', 'Photos/Photo 4.jpg', 'Music/Song 1.mp3', 'Videos/Thank you.mp4']);
  const r = await page.evaluate(async () => {
    const show = await fresh(), [p2, p4, song, film] = real.files, add = async (f, name) => { const x = await S.addFile(new File([f], name, { type: f.type })); show.files[x.id] = { ...x, name }; return x; };
    await add(p2, 'IMG_1.jpg'); await add(p4, 'img_1.JPG'); await add(song, 'Where are you?.mp3'); const v = await add(film, 'Film.mp4'); show.files[v.id].path = 'Videos/Film.mp4';
    const dir = await folder('drive'); await put(dir, 'Videos/Film.mp4', new Blob(['somebody’s newer film']));
    const out = await S.putFiles(show, dir); return { out, tree: await tree(dir), film: await (await read(dir, 'Videos/Film.mp4')).text(), again: (await S.putFiles({ ...show, files: Object.fromEntries(Object.values(show.files).map(f => [f.id, { ...f, path: out.paths[f.id] ?? f.path }])) }, dir)).copied };
  });
  assert.deepEqual(r.tree, ['Music/Where are you.mp3', 'Photos/IMG_1.jpg', 'Photos/img_1 (2).JPG', 'Videos/Film.mp4']); assert.equal(r.film, 'somebody’s newer film'); assert.deepEqual(r.out.newer, ['Film.mp4']); assert.deepEqual(r.out.failed, []); assert.equal(r.again, 0);
});
test('a USB stick gives a second laptop everything: the order, the large photos and the songs', async () => {
  await give(['Photos/Photo 1.jpg', 'Photos/Photo 3.jpg', 'Music/Song 1.mp3', 'Videos/Thank you.mp4']);
  const r = await page.evaluate(async () => {
    const show = await fresh(), ids = []; for (const f of real.files) { const x = await S.addFile(f); show.files[x.id] = x; ids.push(x.id); }
    show.parts = [Object.assign(L.newPart('photos', 'Photos'), { photos: ids.slice(0, 2), songs: [ids[2]] }), Object.assign(L.newPart('video', 'Film'), { video: ids[3] })]; await S.saveShow(show);
    const stick = await folder('stick'); await S.saveBackup(show, stick);
    const files = await tree(stick), second = await fresh(), dir = await S.inBackup(stick), got = await S.getFromFolder(() => second, dir, { onRecord: x => { second.files[x.id] = x; } }), order = await S.folderOrder(dir);
    const now = L.cleanShow({ ...order, files: { ...order.files, ...second.files } }), missing = await S.missingFiles(now), again = await S.getFromFolder(() => now, dir);
    return { files, dir: dir.name, failed: got.failed, added: got.added.length, parts: order.parts.map(p => p.name), problems: now.parts.map(p => L.partProblem(p, now.files, missing)), count: Object.keys(now.files).length, again: [again.added.length, again.same] };
  });
  assert.equal(r.dir, 'Walimatulurus backup'); assert.deepEqual(r.failed, []); assert.equal(r.added, 4); assert.deepEqual(r.parts, ['Photos', 'Film']); assert.deepEqual(r.problems, [null, null]); assert.equal(r.count, 4); assert.deepEqual(r.again, [0, 4]);
  assert.ok(r.files.some(f => f.endsWith('02 Film.mp4')), r.files.join('\n'));
});
test('a second backup that can’t be finished leaves the first one whole', async () => {
  const r = await page.evaluate(async () => {
    const show = await S.folderOrder(await S.inBackup(await root.getDirectoryHandle('stick'))), stick = await root.getDirectoryHandle('stick'), before = await tree(stick);
    const film = Object.values(show.files).find(f => f.type === 'video'); await S.dropFile(film); let began = false; const said = await why(S.saveBackup(show, stick, () => {}, () => { began = true; }));
    return { said, began, before, now: await tree(stick) };
  });
  assert.match(r.said, /isn’t on this laptop yet.*still there/); assert.equal(r.began, false); assert.deepEqual(r.now, r.before);
});
test('the folder on a stick may have any name: it is found, the next backup goes on in it, and its files are never taken for new ones', async () => {
  const r = await page.evaluate(async () => {
    const other = await folder('other'); await carry(await (await root.getDirectoryHandle('stick')).getDirectoryHandle('Walimatulurus backup'), await other.getDirectoryHandle('A name from before', { create: true })); await put(other, 'Holiday/Beach.jpg', real.files[0]);
    const dir = await S.inBackup(other), show = await fresh(); await S.getFromFolder(() => show, dir, { onRecord: x => { show.files[x.id] = x; } }); show.parts = (await S.folderOrder(dir)).parts; show.parts[1].name = 'Film, second time'; await S.saveBackup(show, other); const box = await other.getDirectoryHandle('A name from before');
    await S.saveBackup(show, box); return { dir: dir.name, top: (await Array.fromAsync(other.keys())).sort(), inside: (await Array.fromAsync(box.keys())).sort(), names: (await S.folderOrder(await S.inBackup(other))).parts.map(p => p.name), list: (await S.listFolder(other)).map(x => x.path), text: await (await read(box, 'Play these in order if the software fails/00 Running order.txt')).text() };
  });
  assert.equal(r.dir, 'A name from before'); assert.deepEqual(r.top, ['A name from before', 'Holiday']); assert.deepEqual(r.inside, ['Music', 'Photos', 'Play these in order if the software fails', 'Show order.json', 'Videos']); assert.deepEqual(r.names, ['Photos', 'Film, second time']); assert.deepEqual(r.list, ['Holiday/Beach.jpg']); assert.match(r.text, /^Walimatulurus\r\n\r\n01  Photos/);
});
test('a file that can’t be downloaded leaves nothing half', async () => {
  const r = await page.evaluate(async () => { await fresh(); const f = { id: 'abcdef123456', ext: 'mp4', type: 'video', name: 'Film.mp4', size: 5e6, online: true }; const said = await why(S.download(f)); return { said, here: await S.getFile(f), missing: [...await S.missingFiles({ files: { [f.id]: f } })] }; });
  assert.equal(r.said, 'It can’t be downloaded.'); assert.equal(r.here, null); assert.deepEqual(r.missing, ['abcdef123456']);
});
test('a file dropped on a placeholder’s row goes there, and the times of the placeholder go away', async () => {
  await page.reload(); await page.waitForSelector('body[data-app]'); const rows = n => page.waitForFunction(n => document.querySelectorAll('#list .row').length === n, n);
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('#list [data-edit=files]')]); await pick.setFiles([['Placeholder Walk in.mp3', 'Song 4'], ['Song 1.mp3', 'Song 1']].map(([name, from]) => ({ name, mimeType: 'audio/mpeg', buffer: readFileSync(join(media, `Music/${from}.mp3`)) })));
  await rows(2); await page.waitForTimeout(900);
  await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(); show.parts[0].start = 3; show.parts[0].end = 9; await S.saveShow(show); }); await page.reload(); await page.waitForSelector('#list .row');
  const drop = async (file, row) => { const buffer = readFileSync(join(media, file)).toString('base64'); return page.evaluate(([b, name, row]) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name, { type: 'audio/mpeg' })); const el = document.querySelectorAll('#list .row')[row], r = el.getBoundingClientRect(), how = { bubbles: true, cancelable: true, dataTransfer: d, clientX: r.x + r.width / 2, clientY: r.y + r.height * 0.6 }; el.dispatchEvent(new DragEvent('dragover', how)); const lit = el.classList.contains('target'); el.dispatchEvent(new DragEvent('drop', how)); return lit; }, [buffer, file.split('/').pop(), row]); };
  await page.click('[data-edit=arrange]'); await page.waitForSelector('#list .row >> nth=0 >> .tag'); assert.equal(await drop('Music/Song 2.mp3', 0), true); await page.waitForFunction(() => !document.querySelector('#list .tag')); await page.waitForTimeout(600); await done(page);
  let s = await saved(page); assert.equal(s.parts.length, 2); assert.equal(s.files[s.parts[0].songs[0]].name, 'Song 2.mp3'); assert.equal(s.parts[0].start, 0); assert.equal(s.parts[0].end, null); assert.equal(Object.keys(s.files).length, 2);
  assert.equal(await drop('Music/Song 3.mp3', 1), false); await rows(3); await page.waitForTimeout(400); s = await saved(page); assert.deepEqual(s.parts.map(p => s.files[p.songs[0]].name), ['Song 2.mp3', 'Song 1.mp3', 'Song 3.mp3']); // a finished item isn't changed by a drop
});
test('no errors along the way', () => assert.deepEqual(app.errors.filter(e => !/status of 400/.test(e)), [])); // the stopped download asked for a file that isn't there
test('a device that has the app under an earlier name keeps everything, without a download. Also when it was closed halfway', async () => {
  await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('show', { recursive: true })); await seed(page);
  const names = await page.evaluate(async () => { // the folder as it was called before
    const root = await navigator.storage.getDirectory(), mine = await root.getDirectoryHandle('show'), carry = async (from, to) => { for (const x of await Array.fromAsync(from.values())) if (x.kind === 'directory') await carry(x, await to.getDirectoryHandle(x.name, { create: true })); else await x.move(to, x.name); };
    await carry(mine, await root.getDirectoryHandle('earlier', { create: true })); await root.removeEntry('show', { recursive: true }); return (await Array.fromAsync((await (await root.getDirectoryHandle('earlier')).getDirectoryHandle('files')).keys())).sort();
  });
  const now = () => page.evaluate(async () => { const S = await import('/js/store.js'), root = await navigator.storage.getDirectory(), show = await S.loadShow(); return { first: show.parts[0].name, parts: show.parts.length, missing: [...await S.missingFiles(show)], files: (await Array.fromAsync((await (await root.getDirectoryHandle('show')).getDirectoryHandle('files')).keys())).sort(), before: await root.getDirectoryHandle('earlier').then(() => true, () => false) }; });
  const whole = { first: 'Guests arrive', parts: 7, missing: [], files: names, before: false }; assert.equal(names.length, 12); await page.reload(); await page.waitForSelector('#list .row'); assert.deepEqual(await now(), whole);
  await page.evaluate(async one => { // a film and an older order are still there, and here somebody went on already
    const S = await import('/js/store.js'), root = await navigator.storage.getDirectory(), was = await root.getDirectoryHandle('earlier', { create: true }), mine = await (await root.getDirectoryHandle('show')).getDirectoryHandle('files'), show = await S.loadShow(); await (await mine.getFileHandle(one)).move(await was.getDirectoryHandle('files', { create: true }), one);
    const w = await (await was.getFileHandle('show.json', { create: true })).createWritable(); await w.write(JSON.stringify({ ...show, parts: show.parts.slice(0, 1) })); await w.close(); show.parts[0].name = 'Guests arrive, later'; await S.saveShow(show);
  }, names.find(n => n.endsWith('.mp4')));
  await page.reload(); await page.waitForSelector('#list .row'); assert.deepEqual(await now(), { ...whole, first: 'Guests arrive, later' });
});
test('a file that was called unplayable by mistake is tried again when the app opens, and the warning goes', async () => {
  const id = await page.evaluate(async () => { const S = await import('/js/store.js'), show = await S.loadShow(), id = show.parts[0].songs[0]; localStorage.setItem('plays', JSON.stringify({ [id]: 0 })); return id; });
  await page.evaluate(() => { window.before = true; }); await page.reload(); await page.waitForFunction(id => JSON.parse(localStorage.getItem('plays'))[id] === 1, id, { timeout: 15000 }); await page.waitForFunction(() => !document.querySelector('#warn')?.innerText.includes('can’t play'), null, { timeout: 5000 });
});

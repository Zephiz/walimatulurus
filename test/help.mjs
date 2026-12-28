// Shared by the browser tests: starts the real front door, signs in, and gives the page sample files.
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { serve } from '../scripts/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
export const media = new URL('./media/', import.meta.url).pathname;
export const shots = new URL('./shots/', import.meta.url).pathname; mkdirSync(shots, { recursive: true });

export function makeMedia() {
  if (existsSync(join(media, 'Photos/Photo 6.jpg'))) return;
  for (const d of ['Videos', 'Music', 'Photos']) mkdirSync(join(media, d), { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: media });
  const video = (name, from, secs, hz) => ff('-f', 'lavfi', '-i', `${from}:d=${secs}`, '-f', 'lavfi', '-i', `sine=f=${hz}:d=${secs}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', `Videos/${name}.mp4`);
  video('Our story', 'testsrc2=s=1280x720:r=25', 20, 330); video('Thank you', 'smptebars=s=1280x720:r=25', 6, 440);
  for (const [n, hz, secs] of [[1, 220, 12], [2, 262, 8], [3, 294, 5], [4, 349, 30]]) ff('-f', 'lavfi', '-i', `sine=f=${hz}:d=${secs}`, '-c:a', 'libmp3lame', '-q:a', '6', `Music/Song ${n}.mp3`);
  for (let i = 1; i <= 6; i++) ff('-f', 'lavfi', '-i', `gradients=s=${i % 2 ? '4000x3000' : '1200x1800'}:seed=${i}:d=1:r=1`, '-frames:v', '1', '-q:v', '3', `Photos/Photo ${i}.jpg`);
}
// Files with something wrong or unusual about them, the kinds that people really bring.
export function makeOdd() {
  makeMedia(); const odd = new URL('./media/Broken/', import.meta.url).pathname; if (existsSync(join(odd, 'done'))) return odd; mkdirSync(odd, { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: odd }), cut = (from, to, part) => { const b = readFileSync(from); writeFileSync(join(odd, to), b.subarray(0, Math.round(b.length * part))); };
  ff('-i', '../Videos/Our story.mp4', '-c', 'copy', '-movflags', '+faststart', 'whole.mp4'); cut(join(odd, 'whole.mp4'), 'Cut short.mp4', 0.5); // like a copy that was stopped halfway
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=4', '-f', 'lavfi', '-i', 'sine=f=330:d=4', '-c:v', 'libx265', '-x265-params', 'log-level=none', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'From a phone.mp4'); // most new phones film like this
  ff('-f', 'lavfi', '-i', 'anoisesrc=d=15:a=0.8', '-f', 'lavfi', '-i', 'sine=f=300:d=45', '-filter_complex', '[0][1]concat=n=2:v=0:a=1', '-c:a', 'libmp3lame', '-q:a', '4', '-write_xing', '0', '-id3v2_version', '0', 'No length.mp3'); // 60 seconds, but the file doesn't say so
  ff('-f', 'lavfi', '-i', 'anoisesrc=d=15:a=0.8', '-f', 'lavfi', '-i', 'sine=f=300:d=45', '-filter_complex', '[1][0]concat=n=2:v=0:a=1', '-c:a', 'libmp3lame', '-q:a', '4', '-write_xing', '0', '-id3v2_version', '0', 'No length, soft start.mp3');
  cut(join(media, 'Music/Song 4.mp3'), 'Cut song.mp3', 0.5);
  cpSync(join(media, 'Music/Song 3.mp3'), join(odd, 'AUDIO-20261226-WA0001.mpeg')); cpSync(join(media, 'Photos/Photo 2.jpg'), join(odd, 'Picture.jfif')); // from WhatsApp and from Windows
  writeFileSync(join(odd, 'done'), ''); return odd;
}
export const all = () => ['Videos', 'Music', 'Photos'].flatMap(d => readdirSync(join(media, d)).filter(f => !f.startsWith('Broken')).map(f => join(media, d, f)));

// first: answers some addresses itself, for example files that are only online, with a bad connection.
export async function start(port, { width = 1366, height = 768, args = [], first } = {}) {
  makeMedia(); port += +(process.env.PORT_ADD || 0); // so that two copies can be tested at the same time
  const server = await serve({ port, first });
  const browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required', ...args] });
  const context = await browser.newContext({ viewport: { width, height } });
  const errors = [];
  context.on('page', p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of 40[13]|\/room/.test(m.text())) errors.push(m.text()); }); });
  const page = await context.newPage(), at = `http://localhost:${port}`;
  await page.goto(at); await page.fill('input[name=password]', 'try it here'); await page.click('button'); await page.waitForSelector('body[data-app]');
  return { page, context, errors, at, stop: async () => { await browser.close(); server.close(); } };
}

// The words of the show, as they are saved on this laptop.
export const saved = page => page.evaluate(async () => (await import('/js/store.js')).loadShow());
// Opens an item with the pencil, by its name. Save closes it again, and Done ends the changing.
export async function openItem(page, name) { if (await page.locator('[data-edit=arrange]').count()) await page.click('[data-edit=arrange]'); if (await page.locator('body[data-list=files]').count()) await page.click('#tabs [data-tab=day]'); await page.locator('#run .row', { hasText: name }).locator('.square[data-open]').first().click(); await page.waitForSelector('body[data-mode=edit]'); }
// Files from a folder of the computer, let go under the last row of The day.
export async function letGo(page, ...files) { await page.evaluate(files => { const d = new DataTransfer(), r = [...document.querySelectorAll('#list .row')].at(-1).getBoundingClientRect(), how = { bubbles: true, cancelable: true, dataTransfer: d, clientX: r.x + r.width / 2, clientY: r.bottom + 10 }; for (const [name, type, b] of files) d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name, { type })); const el = document.elementFromPoint(how.clientX, how.clientY); for (const t of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(t, how)); }, files.map(f => [f.name, f.mimeType, f.buffer.toString('base64')])); }
// + Files stands behind the pencil. Afterwards the list is as it was.
export async function pressFiles(page) { const shut = await page.locator('[data-edit=arrange]').count(); if (shut) await page.click('[data-edit=arrange]'); const [c] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('#addFiles')]); return { async setFiles(files) { await c.setFiles(files); if (shut) await done(page); } }; }
// In the library the first press on Play chooses the file, and the second one in the same place plays it.
export async function playFile(page, name) { const card = page.locator('#cards .card', { hasText: name }), b = card.locator('.press:not(.hear)'); await b.click(); await card.locator('.press.up:not(:disabled):has-text("Next")').waitFor(); await page.waitForTimeout(450); await b.click(); }
// What a song of the open item does at its end: off, repeat or endless.
// The one button for the end of a song: pressed until it says this.
export async function repeatTo(page, word) { await page.waitForTimeout(150); for (let i = 0; i < 5; i++) { if (await page.getAttribute('#keep', 'aria-label') === word) return page.waitForTimeout(650); await page.click('#keep'); } throw new Error(`${word}: ${await page.getAttribute('#keep', 'aria-label')}`); }
export async function songWay(page, way, k = 0) { await page.click(`[data-songway="${k}"]`); await page.click(`.songways [data-way=${way}]`); await page.waitForSelector('.songways', { state: 'detached' }); }
// + Song, + Video, + Picture and Replace ask where the file comes from. This one is from the computer.
export async function fromDevice(page, button) { const chooser = page.waitForEvent('filechooser', { timeout: 5000 }); chooser.catch(() => {}); await page.locator(button).first().click(); const way = page.locator('.menu [data-from=device]'); if (await way.waitFor({ timeout: 400 }).then(() => true, () => false)) await way.click(); return chooser; }
// + on a file in a list: a new item opens with it, and it is in the tentative after Save.
export async function putNew(page, card) { await card.locator('[data-put]').click(); await page.waitForSelector('body[data-mode=edit]'); await page.waitForTimeout(420); await saveItem(page); }
export async function saveItem(page) { await page.click('[data-edit=save]'); await page.waitForSelector('body[data-mode=arrange]'); }
export async function done(page) { await page.waitForTimeout(420); await page.click('[data-edit=done]'); await page.waitForSelector('body[data-mode=show]'); await page.waitForTimeout(420); }
// The buttons that change the key of a song are only there after this switch in Settings.
export async function showKey(page) { await page.click('#gear'); await page.click('.drawer [data-part=settings]'); await page.click('#keyOn'); await page.waitForSelector('#keyOn[aria-checked=true]'); await page.click('.drawer [data-gear=close]'); }
// Moves a slider of the page the way a hand does.
export async function slide(page, id, part) { const r = await page.locator(id).boundingBox(); await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + 9 + (r.width - 18) * part, r.y + r.height / 2, { steps: 6 }); await page.mouse.up(); }

// A small show made straight in the laptop's storage, for the tests that aren't about adding files.
export async function seed(page) {
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'seed'; i.hidden = true; document.body.append(i); });
  await page.setInputFiles('#seed', all());
  const ids = await page.evaluate(async () => {
    const S = await import('/js/store.js'), L = await import('/js/logic.js'), show = L.emptyShow(), by = {};
    for (const f of document.querySelector('#seed').files) { const r = await S.addFile(f); show.files[r.id] = r; by[f.name.replace(/\.\w+$/, '')] = r.id; }
    const part = (kind, name, more) => Object.assign(L.newPart(kind, name), more);
    show.parts = [
      part('music', 'Guests arrive', { songs: [by['Song 1'], by['Song 2']], atEnd: 'repeat', volume: 0.5, note: 'Low volume' }),
      part('video', 'Our story', { video: by['Our story'], note: 'Lights down first' }),
      part('music', 'Cake', { songs: [by['Song 3']], start: 1, end: 4, fadeIn: 0.3, fadeOut: 0.5 }),
      part('photos', 'Photo slideshow', { songs: [by['Song 2']], photos: [1, 2, 3, 4, 5, 6].map(n => by[`Photo ${n}`]) }),
      part('music', 'First dance', { songs: [by['Song 4']], picture: by['Photo 1'], note: 'Tell the MC when ready' }),
      part('video', 'Thank you', { video: by['Thank you'] }),
      part('music', 'Last song', { songs: [by['Song 4']] }),
    ];
    show.backgrounds[0].songs = [by['Song 1']]; show.showKey = true;
    await S.saveShow(show); document.querySelector('#seed').remove();
    return Object.fromEntries(show.parts.map(p => [p.name, p.id]));
  });
  return ids;
}

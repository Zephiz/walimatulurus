// Puts a running order and its files online in one go, through the same page a phone uses. It only adds to an empty show.
// Usage: WEDDING_PASSWORD=... node scripts/fill.mjs <address> <order.json> <folder with Videos, Music, Photos>
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , at, orderFile, folder] = process.argv, order = JSON.parse(readFileSync(orderFile, 'utf8'));
const files = ['Videos', 'Music', 'Photos'].flatMap(d => { try { return readdirSync(join(folder, d)).map(f => join(folder, d, f)); } catch { return []; } });
const browser = await chromium.launch(), page = await (await browser.newContext()).newPage(); page.on('pageerror', e => console.error(e.message));
try {
  await page.goto(at); await page.fill('input[name=password]', process.env.WEDDING_PASSWORD); await page.click('button'); await page.goto(`${at}/phone.html`); await page.waitForSelector('body[data-app=phone]');
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'fill'; i.hidden = true; document.body.append(i); }); await page.setInputFiles('#fill', files);
  const result = await page.evaluate(async order => {
    const { RemoteLink } = await import('/js/remote-link.js'), { RemoteState } = await import('/js/remote.js'), L = await import('/js/logic.js'), link = new RemoteLink(), state = new RemoteState(link);
    for (let i = 0; i < 100 && !state.show; i++) await new Promise(r => setTimeout(r, 100)); if (!state.show) return { error: 'not connected' };
    if (state.show.parts.length) return { error: `there are ${state.show.parts.length} parts already, so nothing was changed` };
    const ids = await state.addFiles(document.querySelector('#fill').files), by = Object.fromEntries(ids.map(id => [L.niceName(state.show.files[id].name).replace(/^Placeholder /, ''), id]));
    const lost = [], find = n => by[n] || (lost.push(n), null);
    state.edit(show => { show.parts = order.parts.map(p => Object.assign(L.newPart(p.kind, p.name), p, { video: p.video ? find(p.video) : null, songs: (p.songs || []).map(find).filter(Boolean), photos: (p.photos || []).map(find).filter(Boolean) })); show.backgrounds[0].songs = (order.backup || []).map(find).filter(Boolean); });
    await state.save(); while (state.making) await new Promise(r => setTimeout(r, 300)); await new Promise(r => setTimeout(r, 1500));
    return { parts: state.show.parts.length, files: Object.keys(state.show.files).length, lost, failures: state.failures };
  }, order);
  console.log(result); process.exitCode = result.error || result.lost.length || result.failures.length ? 1 : 0;
} finally { await browser.close(); }

// Saves files online, in the team's own private storage behind the password.
import { isTube } from './logic.js';
import { mediaUrl, smallUrl } from './store.js';
const PIECE = 10 * 1024 * 1024, AT_ONCE = 3;
const pause = ms => new Promise(ok => setTimeout(ok, ms));
const stopNow = text => Object.assign(new Error(text), { final: true });

// stopped() says true to stop for good, and 'wait' while something else needs the internet more.
function ask(method, url, body, onProgress, stopped) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest(); x.open(method, url); x.timeout = 300000;
    const look = stopped && setInterval(() => { if (stopped()) x.abort(); }, 300); x.onloadend = () => clearInterval(look); x.onabort = () => fail(Object.assign(new Error('held'), { held: true }));
    if (onProgress) x.upload.onprogress = e => onProgress(e.loaded);
    x.onload = () => x.status === 401 ? fail(stopNow('Sign in again to save files online.')) : x.status === 413 || x.status === 400 ? fail(stopNow(x.responseText || 'This file was refused.')) : x.status < 300 ? ok(x.responseText ? JSON.parse(x.responseText) : null) : fail(new Error(`${x.status}`));
    x.onerror = x.ontimeout = () => fail(new Error('connection')); x.send(body ?? null);
  });
}
// A bad connection only repeats the last piece. It keeps trying for about ten minutes.
async function often(work, stopped, tries = 45) {
  for (let n = 1; ; n++) {
    while (stopped() === 'wait') await pause(1000);
    if (stopped()) throw stopNow('stopped');
    try { return await work(); } catch (error) { if (error.held) { n--; continue; } if (error.final || n >= tries) throw error.final ? error : new Error('The internet stopped. Add the file again.'); await pause(Math.min(15000, 500 * 2 ** n)); }
  }
}
export const uploadThumb = (f, stopped = () => false) => often(() => ask('PUT', `/thumb/${f.id}`, Uint8Array.from(atob(f.thumb.split(',')[1]), c => c.charCodeAt(0))), stopped, 2);
export async function upload(f, data, onProgress = () => {}, stopped = () => false, url = mediaUrl(f)) {
  if (url === mediaUrl(f) && f.thumb?.startsWith('data:')) await uploadThumb(f, stopped).catch(error => { if (error.final) throw error; });
  const there = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (there?.ok && Number(there.headers.get('Content-Length')) === data.size) return; // sent before, by this or another device
  const { upload: id } = await often(() => ask('POST', `${url}?start`), stopped), count = Math.ceil(data.size / PIECE), done = new Array(count).fill(0), parts = []; let next = 0;
  const tell = () => onProgress(done.reduce((a, b) => a + b, 0) / data.size);
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, count) }, async () => {
    while (next < count) {
      const i = next++, piece = data.slice(i * PIECE, (i + 1) * PIECE);
      parts[i] = await often(() => ask('PUT', `${url}?upload=${encodeURIComponent(id)}&part=${i + 1}`, piece, n => { done[i] = Math.min(n, piece.size); tell(); }, stopped), stopped); done[i] = piece.size; tell();
    }
  }));
  await often(() => ask('POST', `${url}?finish=${encodeURIComponent(id)}`, JSON.stringify({ size: data.size, parts })), stopped);
}
export const uploadSmall = (f, data, onProgress, stopped) => upload(f, data, onProgress, stopped, smallUrl(f));
export const removeOnline = f => f.online && !isTube(f) ? ask('DELETE', mediaUrl(f)).catch(() => {}) : null;

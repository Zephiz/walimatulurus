// Downloads a video from YouTube through the app's own Worker (/tube/save, which forwards to the PC helper),
// and gives it to state.addFiles so it becomes an ordinary file of the show on this device, like an MP4 added from disk.
// It then plays offline in the normal player (no YouTube frame, no YouTube logos, and it works in Background).

import { isTube, tubeOf, ytAccessHeaders } from './logic.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const dlJobs = new Map(); // job key (dlKey) -> { label: '…' | '42%', done: 0..1 } while a download runs
export const dlKey = (video, audio = false) => audio ? `${video}:a` : `${video}:v`;

// A late response or Retry belongs only to the active Replace operation.
export let ytReplace = {};
let sequence = 0;
export function beginYtReplace(oldId, audio, title) {
  endYtReplace();
  ytReplace = { oldId, audio, title, token: ++sequence, controller: new AbortController() };
}
export function endYtReplace() {
  ytReplace.controller?.abort();
  ytReplace = {};
}

const KEY = 'tube-saved-files'; // remembers on this device which local file belongs to which YouTube video

function readMap() { try { const m = JSON.parse(localStorage.getItem(KEY) || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch { return {}; } }
function writeMap(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private mode: kept in show.files for this session */ } }

// The library association survives removal of a device copy. Only localFileId means offline.
export function savedFileId(video, show, audio = false) {
  const map = readMap(), id = map[dlKey(video, audio)] || (!audio ? map[video] : null); if (!id || typeof id !== 'string' || !show?.files) return null;
  const f = show.files[id], want = audio ? 'song' : 'video';
  return f && !String(f.id).startsWith('yt') && (!f.type || f.type === want) ? id : null;
}

export function localFileId(video, state, audio) {
  const id = savedFileId(video, state.show, audio);
  return id && !state.away.has(id) && !state.missing?.has(id) && (!state.here || state.here.has(id)) ? id : null;
}

// The filename the server suggests, clean and safe for the library.
export function nameFromHeaders(headers, fallback = 'video.mp4') {
  const cd = headers?.get?.('Content-Disposition') || '', star = /filename\*=UTF-8''([^;]+)/i.exec(cd), plain = /filename="([^"]+)"/i.exec(cd);
  let name = fallback;
  try { if (star) name = decodeURIComponent(star[1]); else if (plain) name = plain[1]; } catch { /* keep the fallback */ }
  name = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return name || fallback;
}

// Updates only the download buttons for this video in place while bytes arrive. Re-rendering the whole
// list on every percent makes Safari on iPhone jump or flicker (cards, thumbnails and touch all get replaced).
export function paintJobButtons(video, audio = false) {
  if (typeof document === 'undefined') return;
  const job = dlJobs.get(dlKey(video, audio)); if (!job) return;
  const pct = Math.round((job.done || 0) * 100), inner = `${esc(job.label)}<span class="dlbar"><i style="width:${pct}%"></i></span>`;
  const escSel = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(video) : video;
  for (const el of document.querySelectorAll(`[data-yt-offline="${dlKey(escSel, audio)}"] .dljob`)) el.textContent = job.label || '…';
  for (const btn of document.querySelectorAll(`button[data-tubedl="${escSel}"], button[data-tubeswap="${escSel}"]`)) {
    btn.classList.add('work'); btn.disabled = true;
    if (btn.dataset.dlInner !== inner) {
      btn.dataset.dlInner = inner; btn.textContent = job.label || '';
      const bar = document.createElement('span'), fill = document.createElement('i'); bar.className = 'dlbar'; bar.append(fill); btn.append(bar);
      const putFill = btn.querySelector('.dlbar i'); if (putFill) putFill.style.width = `${pct}%`;
      // Keep put()'s cached html string matching what drawTube will render, so an unrelated redraw skips innerHTML on the list
      for (let host = btn.parentElement; host; host = host.parentElement) {
        if (typeof host.kept === 'string' && host.kept.includes('</button>')) {
          const marker = btn.hasAttribute('data-tubedl') ? `data-tubedl="${video}"` : `data-tubeswap="${video}"`, at = host.kept.indexOf(marker);
          if (at >= 0) { const st = host.kept.indexOf('>', at) + 1, en = host.kept.indexOf('</button>', st); if (st > 0 && en > st) host.kept = host.kept.slice(0, st) + inner + host.kept.slice(en); }
          break;
        }
      }
    }
  }
}

// Reads the whole response stream, reporting (bytesSoFar, totalBytes) along the way. totalBytes is 0 if unknown.
export async function readStream(res, onBytes = () => {}) {
  const total = Number(res.headers.get('Content-Length')) || 0, parts = [];
  if (!res.body?.getReader) { const blob = await res.blob(); onBytes(blob.size, blob.size); return { blob, size: blob.size }; }
  const reader = res.body.getReader(); let got = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.byteLength; onBytes(got, total);
  }
  return { blob: new Blob(parts, { type: res.headers.get('Content-Type') || 'video/mp4' }), size: got };
}

async function fetchFile(x, audio, avoid, say, signal) {
    const video = x.video;
    const qs = new URLSearchParams({ id: video }); if (audio) qs.set('audio', '1'); if (avoid?.length) qs.set('avoid', [...new Set(avoid)].join(','));
    const res = await fetch(`/tube/save?${qs}`, { signal, headers: ytAccessHeaders() });
    if (!res.ok || res.redirected) {
      const raw = await res.text().catch(() => ''); let why = '', ports = [];
      try { const j = JSON.parse(raw); why = j.error || ''; if (Array.isArray(j.ports)) ports = j.ports.filter(n => Number.isInteger(n)); } catch { /* plain text from the Worker */ }
      const err = new Error(res.redirected || res.status === 401 ? 'Sign in again, then press Download' : why || (raw && raw.length < 300 ? raw : `The download helper answered ${res.status}`)); err.ports = ports; throw err;
    }
    const { blob } = await readStream(res, (got, total) => {
      say(total ? `${Math.min(99, Math.floor(got / total * 100))}%` : `${Math.floor(got / 1048576)}MB`, total ? got / total : 0);
    });
    const ctype = audio && !blob.type.startsWith('audio/') ? 'audio/mpeg' : blob.type || (audio ? 'audio/mpeg' : 'video/mp4'), clean = (x.name || video).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim() || video;
    const fallback = `${clean.slice(0, 90)}.${audio ? 'mp3' : ctype.includes('webm') ? 'webm' : 'mp4'}`;
    let name = nameFromHeaders(res.headers, fallback);
    if (audio && !/\.(mp3|m4a|aac|wav|ogg|opus)$/i.test(name)) name = name.replace(/\.[^.]{1,4}$/, '') + '.mp3';
    if (!blob.size) throw new Error('The downloaded file is empty.');
    return new File([blob], name, { type: ctype });
}

export async function downloadTube(x, state, redraw = () => {}, audio = false, { avoid = [], replace, signal, linkId } = {}) {
  const video = x?.video, jobKey = dlKey(video, audio), showId = state.show.id;
  if (!video || dlJobs.size || state.locked || signal?.aborted) return null;
  const valid = () => !signal?.aborted && !state.locked && state.show.id === showId &&
    (!replace || (replace === ytReplace.token && state.show.files[ytReplace.oldId])) &&
    (!linkId || state.show.files[linkId]);
  const say = (label, done = 0) => {
    const last = dlJobs.get(jobKey);
    if (last?.label === label && Math.round(last.done * 100) === Math.round(done * 100)) return;
    dlJobs.set(jobKey, { label, done }); paintJobButtons(video, audio);
  };
  say('…'); redraw();
  try {
    if (!valid()) return null;
    let realId = savedFileId(video, state.show, audio);
    if (realId && !localFileId(video, state, audio) && state.show.files[realId].online) {
      await state.download([realId]);
      if (!localFileId(video, state, audio)) return null;
    } else if (!localFileId(video, state, audio)) {
      const file = await fetchFile(x, audio, avoid, say, signal);
      if (!valid()) return null;
      const before = state.failures.length;
      const added = await state.addFiles([file], { offline: true });
      if (!added?.length) throw new Error(state.failures.slice(before).at(-1)?.why || 'The file couldn’t be saved on this device.');
      realId = added[0];
    }
    if (!valid()) return null;
    const wantType = audio ? 'song' : 'video';
    if (state.show.files[realId]?.type !== wantType) throw new Error('The file is in the wrong format.');
    const map = readMap(); map[jobKey] = realId; if (!audio) map[video] = realId; writeMap(map);
    const links = Object.values(state.show.files).filter(f => isTube(f) && tubeOf(f.id) === video && f.type === wantType);
    if (replace) ytReplace.applied = true;
    for (const link of links) state.swap(link.id, realId, { sameRecording: true });
    if (replace && !links.some(f => f.id === ytReplace.oldId)) state.swap(ytReplace.oldId, realId);
    if (links.length || replace) await state.save();
    if (state.failures?.length) { const left = state.failures.filter(f => !(f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio)); if (left.length !== state.failures.length) { state.failures = left; state.fire?.(); } }
    return realId;
  } catch (error) {
    if (signal?.aborted) return null;
    if (state.failures) {
      const prior = state.failures.find(f => f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio)?.tubeRetry?.avoid || [], merged = [...new Set([...(avoid || []), ...prior, ...(error.ports || [])])];
      state.failures = state.failures.filter(f => !(f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio) && !(f.name === (x.name || video) && f.why === error.message));
      state.failures.push({ name: x.name || video, why: error.message, tubeRetry: { video, name: x.name || video, audio: !!audio, avoid: merged, ...(replace && { replace }), ...(linkId && { linkId }) } }); state.fire?.();
    }
    return null;
  } finally {
    dlJobs.delete(jobKey); redraw();
  }
}

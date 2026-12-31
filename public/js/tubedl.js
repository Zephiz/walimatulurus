// Downloads a video from YouTube through the app's own Worker (/tube/save, which forwards to the PC helper),
// and gives it to state.addFiles so it becomes an ordinary file of the show on this device, like an MP4 added from disk.
// It then plays offline in the normal player (no YouTube frame, no YouTube logos, and it works in Background).

export const dlJobs = new Map(); // job key (dlKey) -> { label: '…' | '42%', done: 0..1 } while a download runs
export const dlKey = (video, audio = false) => audio ? `${video}:a` : `${video}:v`;

// While replacing a file in the lists with a download from YouTube: { oldId, audio, title }
export const ytReplace = { oldId: null, audio: false, title: '' };
export function beginYtReplace(oldId, audio, title) { ytReplace.oldId = oldId; ytReplace.audio = !!audio; ytReplace.title = title || ''; }
export function endYtReplace() { ytReplace.oldId = null; ytReplace.audio = false; ytReplace.title = ''; }

const KEY = 'tube-saved-files'; // remembers on this device which local file belongs to which YouTube video

function readMap() { try { const m = JSON.parse(localStorage.getItem(KEY) || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch { return {}; } }
function writeMap(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private mode: kept in show.files for this session */ } }

// The id of the downloaded file in show.files, or null when this YouTube video isn't saved here yet.
export function savedFileId(video, show, audio = false) {
  const map = readMap(), id = map[dlKey(video, audio)] || (!audio ? map[video] : null); if (!id || typeof id !== 'string' || !show?.files) return null;
  const f = show.files[id], want = audio ? 'song' : 'video';
  return f && !String(f.id).startsWith('yt') && (!f.type || f.type === want) ? id : null;
}

// The filename the server suggests, clean and safe for the library.
export function nameFromHeaders(headers, fallback = 'video.mp4') {
  const cd = headers?.get?.('Content-Disposition') || '', star = /filename\*=UTF-8''([^;]+)/i.exec(cd), plain = /filename="([^"]+)"/i.exec(cd);
  let name = fallback;
  try { if (star) name = decodeURIComponent(star[1]); else if (plain) name = plain[1]; } catch { /* keep the fallback */ }
  name = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return name || fallback;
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

export async function downloadTube(x, state, redraw = () => {}, audio = false, avoid = []) {
  const video = x?.video, jobKey = dlKey(video, audio); if (!video || dlJobs.has(jobKey)) return null;
  let last = '';
  const say = (label, done = 0) => { if (label === last) return; last = label; dlJobs.set(jobKey, { label, done }); redraw(); };
  say('…', 0);
  try {
    const qs = new URLSearchParams({ id: video }); if (audio) qs.set('audio', '1'); if (avoid?.length) qs.set('avoid', [...new Set(avoid)].join(','));
    const res = await fetch(`/tube/save?${qs}`);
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
    const file = new File([blob], name, { type: ctype }), before = (state.failures || []).length;
    const added = await state.addFiles([file]);
    if (!added?.length) throw new Error(state.failures?.slice(before).at(-1)?.why || 'The file couldn’t be saved on this device.');
    const map = readMap(); map[jobKey] = added[0]; if (!audio) map[video] = added[0]; writeMap(map); dlJobs.delete(jobKey);
    if (state.failures?.length) { const left = state.failures.filter(f => !(f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio)); if (left.length !== state.failures.length) { state.failures = left; state.fire?.(); } }
    redraw(); return added[0];
  } catch (error) {
    dlJobs.delete(jobKey);
    if (state.failures) {
      const prior = state.failures.find(f => f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio)?.tubeRetry?.avoid || [], merged = [...new Set([...(avoid || []), ...prior, ...(error.ports || [])])];
      state.failures = state.failures.filter(f => !(f.tubeRetry?.video === video && f.tubeRetry.audio === !!audio) && !(f.name === (x.name || video) && f.why === error.message));
      state.failures.push({ name: x.name || video, why: error.message, tubeRetry: { video, name: x.name || video, audio: !!audio, avoid: merged } }); state.fire?.();
    }
    redraw(); return null;
  }
}

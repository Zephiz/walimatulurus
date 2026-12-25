// Finds the places in a song where it can jump back without anyone hearing it, so that it can play for as long as needed.
// It listens for moments that sound the same, before and after the jump, and lines them up to a fraction of a millisecond.
// Pure sums, no browser calls. All times are in seconds.
const SIZE = 2048, HOP = 512, NOTES = 12, BANDS = 10;

// The strength of each pitch in a short piece of sound.
function spectrum() {
  const n = SIZE, cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), hann = new Float32Array(n), rev = new Uint16Array(n), re = new Float32Array(n), im = new Float32Array(n), out = new Float32Array(n / 2), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) { hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << bits - 1 - b; rev[i] = r; }
  return (x, at) => {
    for (let i = 0; i < n; i++) { re[rev[i]] = (x[at + i] || 0) * hann[i]; im[i] = 0; }
    for (let size = 2; size <= n; size *= 2) for (let half = size / 2, step = n / size, i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = i + j, b = a + half, r = re[b] * cos[k] + im[b] * sin[k], m = im[b] * cos[k] - re[b] * sin[k];
      re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m;
    }
    for (let i = 0; i < n / 2; i++) out[i] = Math.hypot(re[i], im[i]);
    return out;
  };
}
const middle = list => { const s = Float32Array.from(list).sort(); return s[s.length >> 1] || 0; };

// Which notes sound, how the sound is spread from low to high, how loud it is, and where something new starts.
function listen(x, rate) {
  const frames = Math.max(0, Math.floor((x.length - SIZE) / HOP) + 1), dims = NOTES + BANDS, v = new Float32Array(frames * dims), loud = new Float32Array(frames), start = new Float32Array(frames), fft = spectrum(), hz = rate / SIZE;
  const note = new Int8Array(SIZE / 2).fill(-1), band = new Int8Array(SIZE / 2).fill(-1), top = rate / 2 * 0.9;
  for (let i = 1; i < SIZE / 2; i++) { const f = i * hz; if (f > 80 && f < 2200) note[i] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; if (f > 45 && f < top) band[i] = Math.min(BANDS - 1, Math.floor(BANDS * Math.log2(f / 45) / Math.log2(top / 45))); }
  let was = new Float32Array(BANDS);
  for (let t = 0; t < frames; t++) {
    const s = fft(x, t * HOP), at = t * dims, sum = new Float32Array(BANDS); let all = 0;
    for (let i = 1; i < SIZE / 2; i++) { const p = s[i]; if (note[i] >= 0) v[at + note[i]] += Math.sqrt(p); if (band[i] >= 0) { sum[band[i]] += p * p; all += p * p; } }
    let len = 0, low = Infinity; for (let i = 0; i < NOTES; i++) low = Math.min(low, v[at + i]); for (let i = 0; i < NOTES; i++) { v[at + i] -= low; len += v[at + i] ** 2; } len = Math.sqrt(len) || 1; for (let i = 0; i < NOTES; i++) v[at + i] /= len;
    const now = new Float32Array(BANDS); for (let i = 0; i < BANDS; i++) { now[i] = Math.log(1e-3 + sum[i]); if (t) start[t] += Math.max(0, now[i] - was[i]); v[at + NOTES + i] = now[i]; } was = now;
    loud[t] = Math.sqrt(all);
  }
  for (let i = NOTES; i < dims; i++) { // every band counts the same, however loud it is
    let m = 0, d = 0; for (let t = 0; t < frames; t++) m += v[t * dims + i]; m /= frames || 1; for (let t = 0; t < frames; t++) d += (v[t * dims + i] - m) ** 2; d = Math.sqrt(d / (frames || 1)) || 1;
    for (let t = 0; t < frames; t++) v[t * dims + i] = Math.max(-2.5, Math.min(2.5, (v[t * dims + i] - m) / d)) * 0.32;
  }
  return { v, loud, start, frames, dims };
}

// How alike two pieces of the wave are (1 is the same), and how far to move the second one to fit best.
function fit(x, a, b, half, reach) {
  let best = -2, move = 0; const score = d => { let ab = 0, aa = 0, bb = 0; for (let i = -half; i < half; i++) { const p = x[a + i] || 0, q = x[b + d + i] || 0; ab += p * q; aa += p * p; bb += q * q; } return ab / (Math.sqrt(aa * bb) || 1); };
  for (let d = -reach; d <= reach; d++) { const s = score(d); if (s > best) { best = s; move = d; } }
  const l = score(move - 1), r = score(move + 1), bend = l - 2 * best + r; return { match: best, move: move + (bend < 0 ? 0.5 * (l - r) / bend : 0) }; // between two samples
}

// Returns [from, to, fade, match] for each good jump, best first. The last one always blends the end softly into the start, for songs that never repeat.
export function findLoops(x, rate) {
  const long = x.length / rate, round = n => Math.round(n * 1e5) / 1e5; if (long < 12) return [];
  const { v, loud, start, frames, dims } = listen(x, rate), sec = rate / HOP, usual = middle(loud);
  // Leave out silence at the start and a fade out at the end.
  const calm = Math.round(sec * 1.5), mean = t => { let s = 0, n = 0; for (let i = Math.max(0, t - calm); i <= Math.min(frames - 1, t + calm); i++) { s += loud[i]; n++; } return s / n; };
  let head = 0, tail = frames - 1; while (head < frames && loud[head] < usual * 0.05) head++; while (tail > head && mean(tail) < usual * 0.5) tail--; tail = Math.min(frames - 1, tail + (tail >= frames - 2 ? 0 : -Math.round(sec)));
  const side = Math.round(sec * Math.min(2.6, long / 14)), least = Math.round(sec * Math.max(6, Math.min(25, long * 0.25))), first = Math.max(head + side, Math.floor(head + (tail - head) * 0.45)), last = tail - side;
  // What two unrelated moments of this song look like, to compare with.
  const far = []; for (let i = 0, n = Math.max(1, tail - head); i < 400; i++) { const a = head + i * 7919 % n, b = head + (i * 104729 + 31) % n; let d = 0; for (let k = 0; k < dims; k++) d += (v[a * dims + k] - v[b * dims + k]) ** 2; far.push(d); }
  const usualGap = middle(far) || 1, found = [];
  for (let lag = least; last - lag >= head + side; lag++) {
    const from = Math.max(first, lag + head + side); let sum = 0; const gap = new Float32Array(last + side - (from - side) + 1);
    for (let t = from - side, i = 0; t <= last + side && t < frames; t++, i++) { let d = 0; for (let k = 0, a = t * dims, b = (t - lag) * dims; k < dims; k++) { const e = v[a + k] - v[b + k]; d += e * e; } gap[i] = d; }
    const w = 2 * side + 1; for (let i = 0; i < w; i++) sum += gap[i] || 0;
    const sums = []; let best = Infinity; for (let t = from, i = 0; t <= last; t++, i++) { if (i) sum += gap[i + w - 1] - gap[i - 1]; sums.push(sum); if (sum < best) best = sum; }
    if (best === Infinity) continue;
    let i = sums.length - 1; const enough = best * 1.25 + 0.01 * w * usualGap; while (sums[i] > enough) i--; // the latest of the good moments, so that most of the song is heard
    found.push({ lag, at: from + i, gap: sums[i] / w / usualGap });
  }
  const worth = c => c.gap - 0.1 * (c.at - head) / (tail - head || 1); found.sort((a, b) => worth(a) - worth(b)); // a little for a late jump
  const picked = [], best = found.reduce((m, c) => Math.min(m, c.gap), 1), good = Math.min(0.45, Math.max(0.2, best * 1.6));
  for (const c of found) {
    if (picked.length >= 6) break; if (c.gap > good) continue;
    if (picked.some(p => Math.abs(p.at - c.at) < sec * 3 && Math.abs(p.lag - c.lag) < sec * 3 || Math.abs(p.lag - c.lag) < 3)) continue;
    // Jump just before something new starts, a drum or a note, because the ear is busy then.
    let t = c.at, most = -1; for (let i = c.at - (side >> 1); i <= c.at + (side >> 1); i++) if (i - c.lag > 0 && i < frames) { let d = 0; for (let k = 0; k < dims; k++) d += (v[i * dims + k] - v[(i - c.lag) * dims + k]) ** 2; const s = Math.min(start[i], start[i - c.lag]) / (1 + 4 * d / usualGap); if (s > most) { most = s; t = i; } }
    const a = Math.round(t * HOP + SIZE * 0.35), b = a - c.lag * HOP, { match, move } = fit(x, a, b, Math.round(rate * 0.25), Math.round(HOP * 0.8)), fade = match > 0.6 ? 0.04 : match > 0.25 ? 0.12 : 0.25;
    picked.push({ ...c, from: a / rate - fade / 2, to: (b + move) / rate - fade / 2, fade, match: Math.max(0.01, match) });
  }
  const jumps = picked.filter(p => p.to >= 0 && p.from + p.fade < long).map(p => [round(p.from), round(p.to), p.fade, round(p.match)]);
  const soft = Math.min(4, long / 6), end = Math.min(long - soft, (tail * HOP + SIZE) / rate - soft); jumps.push([round(Math.max(long / 2, end)), round(head * HOP / rate), round(soft), 0]);
  return jumps;
}
export const smooth = loop => (loop || []).filter(j => j[3] > 0).length;

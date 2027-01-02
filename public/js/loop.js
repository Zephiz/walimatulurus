// Finds the places in a song where it can go back without anyone noticing, so that it can play for as long as needed.
// It follows the beat, as the Eternal Jukebox does: each beat gets its notes, its colour and its loudness, and a jump goes from one beat to another that sounds the same, with the same beats around it.
// So the beat goes on, and a song that is played by people, a little faster here and slower there, works too. Pure sums, no browser calls. All times are in seconds.
const NOTES = 12, BANDS = 12, HITS = 4, DIMS = NOTES + BANDS + HITS;

// The strength of each pitch in a short piece of sound.
function spectrum(n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), hann = new Float32Array(n), rev = new Uint16Array(n), re = new Float32Array(n), im = new Float32Array(n), out = new Float32Array(n / 2), bits = Math.log2(n);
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
const bandsOf = (size, rate, count, low = 45) => { const top = rate / 2 * 0.95, hz = rate / size; return Int8Array.from({ length: size / 2 }, (_, i) => { const f = i * hz; return f > low && f < top ? Math.min(count - 1, Math.floor(count * Math.log2(f / low) / Math.log2(top / low))) : -1; }); };

// ---- the beat ----
// How much new sound begins in each hundredth of a second.
function onsets(x, rate) {
  const size = 512, hop = Math.round(rate / 100), n = Math.max(0, Math.floor(x.length / hop)), fft = spectrum(size), band = bandsOf(size, rate, 20, 60), out = new Float32Array(n); let was = null;
  for (let t = 0; t < n; t++) { const s = fft(x, t * hop - size / 2), now = new Float32Array(20); for (let i = 1; i < size / 2; i++) if (band[i] >= 0) now[band[i]] += s[i] * s[i]; for (let i = 0; i < 20; i++) { now[i] = Math.log10(1e-2 + now[i]); if (was) out[t] += Math.max(0, now[i] - was[i]); } was = now; }
  const near = 50; let sum = 0; const calm = new Float32Array(n); for (let t = -near; t < n; t++) { if (t + near < n) sum += out[t + near]; if (t - near - 1 >= 0) sum -= out[t - near - 1]; if (t >= 0) calm[t] = sum / (2 * near + 1); }
  let dev = 0; for (let t = 0; t < n; t++) { out[t] = Math.max(0, out[t] - calm[t]); dev += out[t] ** 2; } dev = Math.sqrt(dev / (n || 1)) || 1; for (let t = 0; t < n; t++) out[t] /= dev;
  return { on: out, fps: rate / hop };
}
// The beats: evenly spread, on the places where something begins, and free to slow down and speed up a little.
function beatsOf(on, fps) {
  const n = on.length, most = Math.round(fps * 1.5), least = Math.round(fps * 0.3); let P = Math.round(fps / 2), best = -1; const smooth = on.map((v, i) => 0.25 * (on[i - 1] || 0) + 0.5 * v + 0.25 * (on[i + 1] || 0));
  const same = lag => { let s = 0; for (let t = lag; t < n; t++) s += smooth[t] * smooth[t - lag]; return s / (n - lag || 1); };
  for (let lag = least; lag <= most; lag++) { const w = Math.exp(-0.5 * (Math.log2(lag / fps / 0.5) / 0.9) ** 2), v = (same(lag) + 0.5 * same(2 * lag)) * w; if (v > best) { best = v; P = lag; } }
  const score = new Float32Array(n), from = new Int32Array(n).fill(-1);
  for (let t = 0; t < n; t++) { let m = 0, k = -1; for (let d = P >> 1; d <= P * 2 && d <= t; d++) { const v = score[t - d] - 60 * Math.log(d / P) ** 2; if (v > m || k < 0 && t - d >= P) { if (v > m) { m = v; k = t - d; } } } score[t] = smooth[t] + m; from[t] = k; }
  let t = n - 1; for (let i = Math.max(0, n - 2 * P); i < n; i++) if (score[i] > score[t]) t = i; const list = []; while (t >= 0) { list.push(t); t = from[t]; } list.reverse();
  while (list[0] - P > 0) list.unshift(list[0] - P); while (list.at(-1) + P < n) list.push(list.at(-1) + P);
  return list;
}

// ---- what each beat sounds like ----
function feelOf(x, rate, beats, fps, on) {
  const size = 4096, hop = 512, fft = spectrum(size), hz = rate / size, n = beats.length, v = new Float32Array(n * DIMS), loud = new Float32Array(n), band = bandsOf(size, rate, BANDS), note = new Int8Array(size / 2).fill(-1); for (let i = 1; i < size / 2; i++) { const f = i * hz; if (f > 80 && f < 2200) note[i] = ((Math.round(12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  const frames = Math.floor(x.length / hop), F = new Float32Array(frames * DIMS), L = new Float32Array(frames);
  for (let t = 0; t < frames; t++) { const s = fft(x, t * hop - size / 2), at = t * DIMS; let all = 0; for (let i = 1; i < size / 2; i++) { if (note[i] >= 0 && s[i] > s[i - 1] && s[i] >= (s[i + 1] || 0)) F[at + note[i]] += Math.sqrt(s[i]); if (band[i] >= 0) { F[at + NOTES + band[i]] += s[i] * s[i]; all += s[i] * s[i]; } } L[t] = all; for (let i = NOTES; i < NOTES + BANDS; i++) F[at + i] = Math.log10(1e-3 + F[at + i]); }
  for (let b = 0; b < n; b++) {
    const a = Math.min(frames - 1, Math.round(beats[b] / fps * rate / hop + 0.5)), e = Math.max(a + 1, Math.min(frames, Math.round((beats[b + 1] ?? beats[b] + 50) / fps * rate / hop + 0.5))), at = b * DIMS; for (let t = a; t < e; t++) { for (let i = 0; i < NOTES + BANDS; i++) v[at + i] += F[t * DIMS + i] / (e - a); loud[b] += L[t] / (e - a); }
    let len = 0, mean = 0; for (let i = 0; i < NOTES; i++) mean += v[at + i] / NOTES; for (let i = 0; i < NOTES; i++) { v[at + i] = Math.max(0, v[at + i] - mean * 0.6); len += v[at + i] ** 2; } len = Math.sqrt(len) || 1; for (let i = 0; i < NOTES; i++) v[at + i] /= len; loud[b] = 10 * Math.log10(loud[b] + 1e-6);
  }
  // Where in the beat something begins. It keeps the beats apart from the half beats.
  for (let b = 0; b < n; b++) { const at = b * DIMS + NOTES + BANDS, a = beats[b], long = (beats[b + 1] ?? a + 50) - a; let len = 0.3; for (let i = 0; i < HITS; i++) { let m = 0; for (let t = Math.round(a + long * (i - 0.5) / HITS); t < a + long * (i + 0.5) / HITS; t++) m = Math.max(m, on[t] || 0); v[at + i] = Math.sqrt(m); len += m; } for (let i = 0; i < HITS; i++) v[at + i] *= 0.5 / Math.sqrt(len); }
  for (let i = NOTES; i < NOTES + BANDS; i++) { let m = 0, d = 0; for (let b = 0; b < n; b++) m += v[b * DIMS + i] / n; for (let b = 0; b < n; b++) d += (v[b * DIMS + i] - m) ** 2 / n; d = Math.sqrt(d) || 1; for (let b = 0; b < n; b++) v[b * DIMS + i] = Math.max(-2.5, Math.min(2.5, (v[b * DIMS + i] - m) / d)) * 0.2; }
  return { v, loud };
}

// How alike two pieces of the wave are (1 is the same), and how far to move the second one to fit best.
function fit(x, a, b, half, reach) {
  let best = -2, move = 0; const score = d => { let ab = 0, aa = 0, bb = 0; for (let i = -half; i < half; i++) { const p = x[a + i] || 0, q = x[b + d + i] || 0; ab += p * q; aa += p * p; bb += q * q; } return ab / (Math.sqrt(aa * bb) || 1); };
  for (let d = -reach; d <= reach; d++) { const s = score(d); if (s > best) { best = s; move = d; } }
  const l = score(move - 1), r = score(move + 1), bend = l - 2 * best + r; return { match: best, move: move + (bend < 0 ? 0.5 * (l - r) / bend : 0) }; // between two samples
}

// How much quieter it is right before a beat than around it: 0 is not at all, 1 is a real breath.
function breathOf(x, rate, at) { const power = (a, b) => { let s = 0, k = 0; for (let i = Math.max(0, Math.round(a * rate)); i < Math.min(x.length, b * rate); i += 2) { s += x[i] * x[i]; k++; } return s / (k || 1) + 1e-9; }; return Math.max(0, Math.min(1, 10 * Math.log10(power(at - 1.2, at - 0.12) / power(at - 0.12, at - 0.02)) / 8)); }
// Where the sound of a beat really begins, to a few thousandths of a second. Without a clear beginning it is the beat itself.
function exactly(x, rate, at) {
  const size = 128, hop = 32, fft = spectrum(size), from = Math.round((at - 0.07) * rate), n = Math.round(0.14 * rate / hop), rows = []; for (let t = 0; t < n; t++) rows.push(Float32Array.from(fft(x, from + t * hop - size / 2), v => Math.log10(1e-2 + v))); let best = 0, k = -1, sum = 0;
  for (let t = 3; t < n; t++) { let d = 0; for (let i = 1; i < size / 2; i++) d += Math.max(0, rows[t][i] - rows[t - 3][i]); sum += d; const near = d * (1 - 0.3 * Math.abs(t / n - 0.5)); if (near > best) { best = near; k = t; } }
  return best > 1.8 * sum / (n - 3) ? (from + (k - 1.5) * hop) / rate : at;
}

// How alike the attacks around two beats are, four seconds on both sides: 1 is the same. The beat must stay where it was. When they fit better half a beat earlier or later, the beat would turn around, and that costs twice.
function beatFit(on, fps, a, b) {
  const w = Math.round(4 * fps), far = Math.round(0.35 * fps); let same = -1, other = -1;
  for (let d = -far; d <= far; d++) {
    if (Math.abs(d) > 3 && Math.abs(d) < 9) continue; let ab = 0, aa = 0, bb = 0, ma = 0, mb = 0, k = 0; for (let t = -w; t < w; t++) { const p = on[a + t], q = on[b + d + t]; if (p === undefined || q === undefined) continue; k++; ma += p; mb += q; ab += p * q; aa += p * p; bb += q * q; }
    const v = (ab - ma * mb / k) / (Math.sqrt((aa - ma * ma / k) * (bb - mb * mb / k)) || 1) * Math.min(1, k / w); if (Math.abs(d) <= 3) same = Math.max(same, v); else other = Math.max(other, v); // near the ends of the song there is less to compare, so it counts less
  }
  return same - 2 * Math.max(0, other - same);
}
// Returns [from, to, fade, match] for each good jump, best first: at first the ones that every song needs, then all others that sound as good, up to 100.
const GOOD = 0.45, MOST = 100; // GOOD: up to this cost a jump sounds right. Checked on 12 songs with another way to compare: 7 of 100 were a little off, none was wrong
export function findLoops(x, rate) {
  const round = q => Math.round(q * 1e5) / 1e5, long = x.length / rate; if (long < 12) return [];
  const { on, fps } = onsets(x, rate), beats = beatsOf(on, fps), n = beats.length, { v, loud } = feelOf(x, rate, beats, fps, on), sec = b => beats[b] / fps; if (n < 16 || !loud.some(q => q > -20)) return [];
  // How different two beats are. 1 is as different as two beats of this song usually are.
  const D = new Float32Array(n * n), some = []; for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) { let d = 0; for (let k = 0, p = a * DIMS, q = b * DIMS; k < DIMS; k++) d += (v[p + k] - v[q + k]) ** 2; D[a * n + b] = D[b * n + a] = Math.sqrt(d) + Math.max(0, Math.abs(loud[a] - loud[b]) - 2) * 0.05; }
  for (let i = 0; i < 3000; i++) { const a = i * 7919 % n, b = (i * 104729 + 31) % n; if (Math.abs(a - b) > 4) some.push(D[a * n + b]); } const other = middle(some) || 1; for (let i = 0; i < D.length; i++) D[i] /= other;
  // Silence at the beginning, and a song that fades away at its end, are left out.
  const usual = middle(loud); let head = 0, tail = n - 1; while (head < n - 1 && loud[head] < usual - 18) head++; const near = b => (loud[b] + loud[Math.max(0, b - 1)] + loud[Math.max(0, b - 2)] + loud[Math.max(0, b - 3)]) / 4; if (near(tail - 1) < usual - 5) { while (tail > head && near(tail) < usual - 5) tail--; tail = Math.max(head, tail - 2); }
  // How many beats belong together: a jump goes back by whole bars.
  const S = []; for (let L = 1; L <= Math.min(96, (tail - head) >> 1); L++) { let q = 0, k = 0; for (let a = head + L; a <= tail; a++) { q += D[a * n + a - L]; k++; } S[L] = q / k; }
  let M = 8, off = Array(8).fill(0), most = 0; for (const m of [8, 6]) { const c = Array(m).fill(0), k = Array(m).fill(0); for (let L = m; L < S.length; L++) { c[L % m] += S[L]; k[L % m]++; } const r = c.map((q, i) => q / (k[i] || 1)), gain = Math.min(...r) === r[0] ? (r.reduce((a, b) => a + b) / m - r[0]) : 0; if (gain > most) { most = gain; M = m; off = r.map(q => q - r[0]); } }
  // The beat that a bar begins with: there the chord changes most. A cut right before it is the least heard, and so is one where the music just took a breath.
  const strike = b => Math.min(1, Math.max(...on.subarray(Math.max(0, beats[b] - 3), beats[b] + 4)) / 4), one = Array(M).fill(0), many = Array(M).fill(0); for (let b = head + 1; b <= tail; b++) { one[b % M] += D[b * n + b - 1] + 0.5 * strike(b); many[b % M]++; }
  const each = one.map((q, i) => q / (many[i] || 1)), low = Math.min(...each), high = Math.max(...each) - low || 1, first = b => (each[b % M] - low) / high, breath = Array.from({ length: n }, (_, b) => breathOf(x, rate, sec(b)));
  // more: a short song is heard so often that it needs longer ways, and more of them, so more is allowed there.
  const more = 0.2 * Math.max(0, Math.min(1, (90 - long) / 60)), W = [4, 3, 2, 1], none = 0.8, least = Math.max(8, Math.min(25, long * 0.3)), all = [], use = sec(tail) - sec(head) || 1;
  for (let i = head + 4; i <= tail + 1 && i < n; i++) { const mine = []; for (let j = head; j < i; j++) {
    const time = sec(i) - sec(j); if (time < least) break; let past = 0, next = 0; for (let k = 0; k < 4; k++) { past += W[k] * (j - 1 - k >= head ? D[(i - 1 - k) * n + j - 1 - k] : none); next += W[k] * (i + k <= tail ? D[(i + k) * n + j + k] : none); } past /= 10; next /= 10;
    const sound = 0.6 * Math.min(past, next) + 0.4 * Math.max(past, next), bar = 2.5 * off[(i - j) % M], hide = 0.06 * strike(j) + 0.06 * first(i) + 0.08 * breath[i];
    const cost = sound + bar - hide + (0.1 + 0.75 * more) * (1 - time / use); if (mine.length < 3 || cost < mine[2].cost) { mine.push({ i, j, cost }); mine.sort((a, b) => a.cost - b.cost); mine.length = Math.min(3, mine.length); } // each beat keeps its three best places, so that a long song doesn't fill the memory
  } all.push(...mine); }
  // The attacks take the longest to compare, so only the best ones are.
  all.sort((a, b) => a.cost - b.cost); const part = c => (sec(c.i) - sec(head)) / use, good = [...new Set([0.75, 0.6, 0].flatMap(p => all.filter(c => part(c) > p).slice(0, 200)))]; for (const c of good) { c.beat = beatFit(on, fps, beats[c.i], beats[c.j]); c.cost += 0.3 * (1 - Math.max(-0.5, c.beat)); }
  if (!good.length) return [];
  // First a good one that comes late, so that most of the song is heard before it goes back. Then the best of all, as long as they are nearly as good.
  good.sort((a, b) => a.cost - b.cost); const picked = [[0.75, good[0].cost + 0.15 + more], [0.6, good[0].cost + 0.15 + more], [0.6, 0.7]].map(([p, most]) => good.find(c => part(c) > p && c.cost < most)).filter(Boolean).slice(0, 1);
  const close = (p, c) => Math.abs(p.i - c.i) < 8 && Math.abs(p.j - c.j) < 8 || Math.abs(p.i - c.i) < 16 && p.i - p.j === c.i - c.j;
  for (const c of good) { if (picked.length >= (good[0].cost < 0.7 ? 10 : 4) || c.cost > Math.max(good[0].cost + 0.1 + 1.4 * more, 0.35)) break; if (!picked.some(p => close(p, c))) picked.push(c); }
  const seen = new Set(good), rest = all.filter(c => c.cost < GOOD + 0.15 && !seen.has(c)).slice(0, 3000); for (const c of rest) { c.beat = beatFit(on, fps, beats[c.i], beats[c.j]); c.cost += 0.3 * (1 - Math.max(-0.5, c.beat)); }
  for (const c of [...good, ...rest].filter(c => c.cost <= GOOD).sort((a, b) => a.cost - b.cost)) { if (picked.length >= MOST) break; if (!picked.some(p => close(p, c))) picked.push(c); }
  return picked.map(c => {
    // Both ends stand on the attack. Fitting the wave may move them a little, and more only when the two attacks were not found in the same way.
    const [ta, tb] = [c.i, c.j].map(b => exactly(x, rate, sec(b))), sure = Math.abs(ta - sec(c.i) - tb + sec(c.j)) <= 0.015, a = Math.round(ta * rate), b = Math.round(tb * rate), { match, move } = fit(x, a, b, Math.round(rate * 0.2), Math.round(rate * (sure ? 0.012 : 0.05)));
    const fade = match > 0.6 ? 0.04 : 0.06, from = a / rate - fade + 0.004, to = (b + (match > 0.3 ? move : 0)) / rate - fade + 0.004, late = Math.max(0, -to); return [round(from + late), round(to + late), fade, round(Math.max(0.01, match))]; // late: a song that begins at once
  });
}
export const smooth = loop => (loop || []).filter(j => j[3] > 0).length;

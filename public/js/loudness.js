// How loud a whole song or video is, measured the way radio and TV do it (ITU-R BS.1770, in LUFS). It is read piece by piece, so a long video needs little memory. The file is never changed.
export class Loudness {
  constructor(rate) { this.rate = rate; this.size = Math.round(rate / 10); this.count = 0; this.sum = 0; this.tenths = []; this.filters = []; this.both = [bright(rate), deep(rate)]; }
  // channels: the same moment of each one. One channel alone is heard from both speakers, so it counts twice.
  add(channels) {
    const twice = channels.length === 1 ? 2 : 1, n = channels[0].length;
    for (let from = 0; from < n;) {
      const to = Math.min(n, from + this.size - this.count);
      channels.forEach((data, c) => { const f = this.filters[c] ||= this.both.map(k => ({ k, a: 0, b: 0 })); let sum = 0; for (let i = from; i < to; i++) { const y = pass(f[1], pass(f[0], data[i])); sum += y * y; } this.sum += sum * twice; });
      this.count += to - from; from = to; if (this.count === this.size) { this.tenths.push(this.sum / this.size); this.sum = this.count = 0; }
    }
  }
  // Silence and very soft moments don't count, so a song with a long quiet beginning isn't called soft.
  get value() {
    const pieces = []; for (let i = 3; i < this.tenths.length; i++) pieces.push((this.tenths[i] + this.tenths[i - 1] + this.tenths[i - 2] + this.tenths[i - 3]) / 4);
    const mean = list => list.reduce((a, v) => a + v, 0) / list.length, heard = pieces.filter(v => lufs(v) > -70); if (!heard.length) return -70; const least = lufs(mean(heard)) - 10; return Math.max(-70, lufs(mean(heard.filter(v => lufs(v) > least))));
  }
}
const lufs = v => -0.691 + 10 * Math.log10(v);
const pass = (f, x) => { const { k } = f, y = k[0] * x + f.a; f.a = k[1] * x - k[3] * y + f.b; f.b = k[2] * x - k[4] * y; return y; };
// The two filters of the standard, for any rate: what the head does to high tones, and how little the ear hears very low ones.
function bright(rate) { const k = Math.tan(Math.PI * 1681.974450955533 / rate), q = 0.7071752369554196, high = 10 ** (3.999843853973347 / 20), mid = high ** 0.4996667741545416, a = 1 + k / q + k * k; return [(high + mid * k / q + k * k) / a, 2 * (k * k - high) / a, (high - mid * k / q + k * k) / a, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]; }
function deep(rate) { const k = Math.tan(Math.PI * 38.13547087602444 / rate), q = 0.5003270373238773, a = 1 + k / q + k * k; return [1, -2, 1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]; }

// blob: the file. Null when this browser can't read it.
export async function loudnessOf(blob) {
  if (!('AudioDecoder' in window)) return null; const M = await import('./lib/mediabunny.js'), input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack(); if (!track) return -70; if (!await track.canDecode()) return null; let all = null, rested = performance.now();
    for await (const { buffer } of new M.AudioBufferSink(track).buffers()) {
      all ||= new Loudness(buffer.sampleRate); all.add(Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c)));
      if (performance.now() - rested > 25) { await new Promise(ok => setTimeout(ok, 5)); rested = performance.now(); } // the page stays quick
    }
    return all ? Math.round(all.value * 10) / 10 : -70;
  } finally { input.dispose?.(); }
}

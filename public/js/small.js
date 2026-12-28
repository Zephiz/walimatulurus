// Makes a smaller copy of a video for streaming on slow internet. The browser itself does the work, so nothing leaves the team's own storage.
// The original file is never changed, and a downloaded file always plays in full quality.
const HEIGHT = 720, MINUTES = 45, bits = f => f.size * 8 / f.duration;
const rateOf = f => Math.round(Math.min(2_200_000, bits(f) * 0.6, 3e9 / f.duration)); // sharp enough for a tablet, and still light. A long one is kept whole in the memory for a moment, so it gets less

// Small files gain nothing. Very long ones would need too much memory on a phone.
export const worthIt = f => f.type === 'video' && f.duration > 0 && f.duration < MINUTES * 60 && bits(f) > 1_900_000;

export async function makeSmall(file, onProgress = () => {}, stopped = () => false) {
  if (!('VideoEncoder' in window)) return null;
  const M = await import('./lib/mediabunny.js');
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(); if (!video) return null;
    const RATE = rateOf({ size: file.size, duration: await input.computeDuration() }), wide = video.displayWidth, high = video.displayHeight, scale = Math.min(1, HEIGHT / Math.min(wide, high)), even = n => Math.round(n * scale / 2) * 2, width = even(wide), height = even(high);
    const codec = await M.getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height, bitrate: RATE }); if (!codec) return null;
    const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new M.BufferTarget() });
    const work = await M.Conversion.init({ input, output, tracks: 'primary', video: { width, height, fit: 'contain', codec, bitrate: RATE, frameRate: 30, forceTranscode: true, keyFrameInterval: 3 } });
    if (!work.isValid || work.discardedTracks.length) { await work.cancel().catch(() => {}); return null; } // a copy without its sound is worse than none
    work.onProgress = done => { onProgress(done); if (stopped()) work.cancel(); };
    try { await work.execute(); } catch (error) { if (stopped()) throw new Error('stopped'); throw error; }
    const small = new Blob([output.target.buffer], { type: 'video/mp4' });
    return small.size < file.size * 0.8 ? small : null;
  } finally { input.dispose?.(); }
}

// A steady beat for the show. The browser slows the timers of a covered or minimised window down to one a minute, and then the sound would start late. A worker keeps its time.
const jobs = new Map(); let worker = null, broken = false, last = 0;
const plain = (id, { ms, work }) => { const t = setInterval(work, ms); jobs.get(id).stop = () => clearInterval(t); };
function helper() {
  if (worker || broken) return worker;
  try {
    worker = new Worker('/js/beat-worker.js'); worker.onmessage = ({ data }) => jobs.get(data)?.work();
    worker.onerror = () => { broken = true; worker = null; for (const [id, job] of jobs) plain(id, job); };
  } catch { broken = true; }
  return worker;
}
// Does the work every so many milliseconds. Returns what stops it.
export function every(ms, work) {
  const id = ++last, job = { ms, work, stop: null }; jobs.set(id, job);
  if (helper()) worker.postMessage({ id, ms }); else plain(id, job);
  return () => { jobs.delete(id); job.stop?.(); worker?.postMessage({ id }); };
}

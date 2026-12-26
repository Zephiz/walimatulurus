// Where the sound of a window comes out. The projector window plays for the guests. The control window can play a song in the headphones of the person who sits there, at the same time.
const KEY = 'wedding-show-sound', FAKE = ['default', 'communications']; // Windows' own two entries point at one of the others
export const canChoose = !!navigator.mediaDevices?.enumerateDevices && 'setSinkId' in HTMLMediaElement.prototype;
// ears: the headphones that were chosen. last: what the guests heard last, so that it stays there when the headphones are plugged in and Windows changes over to them.
export const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export function keep(what) { if (what.ears) localStorage.setItem(KEY, JSON.stringify(what)); else localStorage.removeItem(KEY); }
export const isKept = e => e.key === KEY;

// The outputs of this laptop. Their names are only known once the browser was allowed the microphone.
export async function outputs() {
  const all = canChoose ? await navigator.mediaDevices.enumerateDevices().catch(() => []) : [];
  return all.filter(d => d.kind === 'audiooutput').map(d => ({ id: d.deviceId, name: d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, ''), group: d.groupId }));
}
export const realOnes = list => list.filter(d => d.id && d.name && !FAKE.includes(d.id));
export const find = (list, one) => one && (realOnes(list).find(d => d.id === one.id) || realOnes(list).find(d => d.name === one.name)) || null;
// The one that Windows uses now.
export function usual(list) { const def = list.find(d => d.id === 'default'), real = realOnes(list); if (!def) return null; const same = real.filter(d => d.group === def.group); return real.find(d => def.name.endsWith(d.name)) || (same.length === 1 ? same[0] : null); }
// Where the guests' sound belongs: never the headphones, as long as there is something else. '' leaves it to Windows.
export function hallOf(list, { ears, last }) {
  const mine = find(list, ears); if (!ears) return ''; const others = realOnes(list).filter(d => d.id !== mine?.id), now = usual(list); if (now && now.id !== mine?.id && now.name !== ears.name) return now.id;
  return (find(others, last) || (others.length === 1 || now ? others[0] : null))?.id || '';
}

// ---- the sound of this window ----
let to = ''; const all = [];
async function lead(x) { if ((typeof x.sinkId === 'string' ? x.sinkId : '') === to) return true; if (!x.setSinkId) return !to; try { await x.setSinkId(to); return true; } catch (error) { console.warn(error); return false; } }
// Everything that makes sound here is led through this, once.
export function through(x) { all.push(new WeakRef(x)); if (to) lead(x); return x; }
export async function route(id) { to = id; const live = all.map(r => r.deref()).filter(Boolean); all.splice(0, all.length, ...live.map(x => new WeakRef(x))); return (await Promise.all(live.map(lead))).every(Boolean); }
// Before something plays: true when it comes out where it should.
export const ready = x => lead(x);
export const routed = () => to;

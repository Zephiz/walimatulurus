// Where the sound of a window comes out. The projector window plays for the guests. The control window can play a song in the headphones of the person who sits there, at the same time.
const KEY = 'wedding-show-sound', FAKE = ['default', 'communications']; // Windows' own two entries point at one of the others
export const canChoose = !!navigator.mediaDevices?.enumerateDevices && 'setSinkId' in HTMLMediaElement.prototype;
// ears: the headphones that were chosen. last: the speakers that were chosen for the guests. beside: the others that were there and weren't chosen.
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
// Bluetooth headphones stand in Windows' list twice, once for music and once for calls ("Hands-Free").
const model = d => d.name.replace(/^[^(]*\((.*)\)$/, '$1').replace(/ (stereo|hands-free.*)$/i, '');
export const besides = (list, mine) => realOnes(list).filter(d => !mine || d.id !== mine.id && !(/hands-free/i.test(d.name + mine.name) && model(d) === model(mine)));
// Where the guests' sound belongs: the speakers that were chosen for them, as long as they are connected, and never the headphones. An id of '' leaves it to Windows.
// why: something that a person has to know or decide. names: the browser doesn't tell what is connected. none: there are only the headphones. gone: the chosen speakers aren't connected. moved: Windows went over to other speakers that weren't there when they were chosen (beside).
export function hallOf(list, { ears, last, beside }) {
  if (!ears) return { id: '', name: '', why: '' }; const all = realOnes(list), mine = find(list, ears), others = besides(list, mine), now = usual(list), its = others.find(d => d.id === now?.id && d.name !== ears.name), chosen = find(others, last), as = (d, why, want = null) => ({ id: d?.id || '', name: d?.name || '', why, want: want?.name || '' });
  if (!all.length) return as(null, 'names'); if (!others.length) return as(null, 'none');
  if (chosen) return its && its.id !== chosen.id && !beside?.includes(its.name) ? as(chosen, 'moved', its) : as(chosen, ''); const to = its || others[0]; return as(to, last ? 'gone' : '', to);
}

// ---- the sound of this window ----
let to = ''; const all = [];
async function lead(x) { if (x.web) return true; if ((typeof x.sinkId === 'string' ? x.sinkId : '') === to) return true; if (!x.setSinkId) return !to; try { await x.setSinkId(to); return true; } catch (error) { console.warn(error); return false; } }
// web: the sound of YouTube comes out of its own frame, and no page can lead that anywhere. It goes where Windows wants it.
// Everything that makes sound here is led through this, once.
export function through(x) { all.push(new WeakRef(x)); if (to) lead(x); return x; }
export async function route(id) { to = id; const live = all.map(r => r.deref()).filter(Boolean); all.splice(0, all.length, ...live.map(x => new WeakRef(x))); return (await Promise.all(live.map(lead))).every(Boolean); }
// Before something plays: true when it comes out where it should.
export const ready = x => lead(x);
export const routed = () => to;
// The file is fine, but its sound has nowhere to go: a cable was pulled, or Windows changes over to other speakers. It is only a moment.
export const isOut = error => /audio.?render/i.test(error?.message || '');

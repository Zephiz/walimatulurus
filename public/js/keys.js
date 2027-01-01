// One meaning for each key, on the control window, the big screen window and a slide clicker.
export const KEYS = {
  ' ': 'space', ArrowRight: 'next', PageDown: 'next', Escape: 'cancel', PageUp: 'goBack',
  b: 'black', r: 'keep', q: 'quiet', m: 'backup',
};
// How far one press of + and − moves the volume (percent), and of < and > the timeline (seconds). Each laptop has its own choice (Settings, Keys).
export const STEPS = { volume: [1, 2, 5, 10], time: [1, 5, 10, 30] };
const steps = { volume: 5, time: 5 }; for (const k of Object.keys(STEPS)) try { const kept = Number(localStorage.getItem(`step-${k}`)); if (STEPS[k].includes(kept)) steps[k] = kept; } catch { /* a private window */ }
export const stepOf = k => steps[k], setStep = (k, v) => { if (!STEPS[k]?.includes(v)) return; steps[k] = v; try { localStorage.setItem(`step-${k}`, v); } catch { /* the device is full: it counts until the page closes */ } };

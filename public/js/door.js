// Wrong passwords today, and the button that lets those devices try again. Shown under Check on the laptop and on phones, and only when there were any.
let wrong = 0, letIn = false, asked = 0;
export async function askDoor(then, open = false) {
  const n = ++asked; let count = 0; try { const r = await fetch('/door', { method: open ? 'POST' : 'GET', cache: 'no-store' }); if (r.ok) count = (await r.json()).wrong; if (open) letIn = r.ok; } catch { /* no internet: nobody can sign in now either */ }
  if (n !== asked) return; wrong = count; if (open && letIn) setTimeout(() => { letIn = false; then(); }, 4000); then();
}
// Somebody can be kept waiting while Check is open.
export function watchDoor(open, then) { setInterval(() => document.visibilityState === 'visible' && open() && askDoor(then), 15000); }
export const doorNews = () => wrong > 0 || letIn;
export const doorHtml = (h = 'h3') => `${h && `<${h}>Signing in</${h}>`}<p>${wrong ? `${wrong} wrong password${wrong === 1 ? '' : 's'} today` : 'They can try again now'}</p>${wrong ? '<button class="plain" data-door><span>Let them try again</span></button>' : ''}`;

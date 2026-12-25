// Wrong passwords today, and the button that lets new devices try again. Shown under Check on the laptop and on phones.
let wrong = null, let_in = false;
export async function askDoor(then, open = false) {
  try { const r = await fetch('/door', { method: open ? 'POST' : 'GET', cache: 'no-store' }); wrong = r.ok ? (await r.json()).wrong : null; let_in = open && r.ok; } catch { wrong = null; let_in = false; }
  if (let_in) setTimeout(() => { let_in = false; then(); }, 4000); then();
}
export const doorHtml = (h = 'h3', cls = 'plain') => `${h && `<${h}>Signing in</${h}>`}<p>${wrong === null ? 'Needs internet.' : wrong ? `${wrong} wrong password${wrong === 1 ? '' : 's'} today.` : 'No wrong passwords today.'} After many wrong tries, new devices have to wait. If that stops one of you, press this.</p><button class="${cls}" data-door${wrong === null ? ' disabled' : ''}><span>${let_in ? 'They can try again now' : 'Let a new device in'}</span></button>`;

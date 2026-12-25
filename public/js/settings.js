// Settings, at the top right on the laptop and on phones. They belong to the show, so a change counts on every device.
import { ownFade } from './logic.js';
import { $, icon, put } from './ui.js';

const round = v => Math.round(v * 100);
// by: one press. from, to: the limits.
const LIST = {
  quietTo: { name: 'Quieter for speech', by: 0.05, from: 0, to: 0.9, less: 'Quieter', more: 'Louder', get: show => show.quietTo, set: (show, v) => { show.quietTo = v; }, says: v => v ? `Music at ${round(v)}%` : 'No music' },
  fade: { name: 'Fade out', by: 1, from: 1, to: 15, less: 'Shorter', more: 'Longer', get: show => show.fade, set: (show, v) => { show.fade = v; }, says: v => `${v} second${v === 1 ? '' : 's'}` },
  backup: { name: 'Background music', by: 0.05, from: 0, to: 1, less: 'Quieter', more: 'Louder', get: show => show.backup.volume, set: (show, v) => { show.backup.volume = v; }, says: v => `Volume ${round(v)}%` },
};

export function startSettings(state) {
  const box = $('#settings'), button = $('#gear'); button.innerHTML = icon('gear');
  const open = on => { box.hidden = !on; button.setAttribute('aria-expanded', String(on)); draw(); };
  function draw() {
    const { show } = state; button.hidden = !show; if (box.hidden || !show) return; const own = show.parts.filter(ownFade).length;
    put(box, `<div class="bar"><h2>Settings</h2><button class="small" data-close>Close</button></div><div class="inside">${Object.entries(LIST).map(([id, x]) => {
      const v = x.get(show); return `<div role="group" aria-label="${x.name}"><span class="lab">${x.name}</span><div class="step"><button data-set="${id}" data-by="-1" aria-label="${x.less}"${v <= x.from ? ' disabled' : ''}>${icon('minus')}</button><output>${x.says(v)}</output><button data-set="${id}" data-by="1" aria-label="${x.more}"${v >= x.to ? ' disabled' : ''}>${icon('plus')}</button></div>${id === 'fade' && own ? `<small>${own} part${own === 1 ? ' has its' : 's have their'} own time, set in Prepare</small>` : ''}</div>`;
    }).join('')}</div>`);
  }
  button.addEventListener('click', () => open(box.hidden));
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.close !== undefined) return open(false);
    const x = LIST[b.dataset.set]; if (x) state.edit(show => { const steps = Math.round(x.get(show) / x.by) + Number(b.dataset.by); x.set(show, Math.min(x.to, Math.max(x.from, Math.round(steps * x.by * 100) / 100))); });
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { e.stopImmediatePropagation(); open(false); } }, true);
  state.addEventListener('change', draw); draw();
}

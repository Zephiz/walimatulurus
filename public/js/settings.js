// Settings, at the top right on the laptop and on phones. They belong to the show, so a change counts on every device.
import { isCode } from './code.js';
import { fileSize, isPlaceholder, ownFade, resetNews } from './logic.js';
import { $, $$, esc, icon, put, words } from './ui.js';

// by: one step of the slider. from, to: its ends.
const LIST = {
  quietTo: { name: 'Quieter for speech', by: 5, from: 0, to: 90, get: show => Math.round(show.quietTo * 100), set: (show, v) => { show.quietTo = v / 100; }, says: v => v ? `Music at ${v}%` : 'No music' },
  fade: { name: 'Fade out', by: 1, from: 1, to: 15, get: show => show.fade, set: (show, v) => { show.fade = v; }, says: v => `${v} second${v === 1 ? '' : 's'}` },
  backup: { name: 'Background music', by: 5, from: 0, to: 100, get: show => Math.round(show.backup.volume * 100), set: (show, v) => { show.backup.volume = v / 100; }, says: v => `Volume ${v}%` },
};
const some = (list, n = 5) => `${list.slice(0, n).map(esc).join(', ')}${list.length > n ? ` and ${list.length - n} more` : ''}`, count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = at => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
const CODE = '<input class="text" id="setCode" inputmode="numeric" maxlength="20" autocomplete="off" spellcheck="false" enterkeyhint="done" aria-label="Password" placeholder="Password">', WRONG = '<p class="note wrong" hidden>That password isn’t right</p>';
const warns = text => `<li class="warns">${icon('warn')}<span>${text}</span></li>`;

export function startSettings(state, link) {
  const box = $('#settings'), button = $('#gear'); button.innerHTML = icon('gear'); let asks = null, asked = 0; // asks: 'reset' or 'default', while it waits for a yes
  box.innerHTML = `<div class="bar"><h2>Settings</h2><button class="small" data-close>Close</button></div><div class="inside">${Object.entries(LIST).map(([id, x]) => `<div><p class="lab"><label for="set-${id}">${x.name}</label><output></output></p><input type="range" id="set-${id}" min="${x.from}" max="${x.to}" step="${x.by}"><small hidden></small></div>`).join('')}<div class="default"></div></div>`;
  const place = $('.default', box), open = on => { box.hidden = !on; asks = null; button.setAttribute('aria-expanded', String(on)); draw(); };
  function draw() {
    const { show } = state; button.hidden = !show; if (box.hidden || !show) return;
    for (const input of $$('input[type=range]', box)) { const x = LIST[input.id.slice(4)], v = x.get(show); if (Number(input.value) !== v) input.value = v; words($('output', input.parentElement), x.says(v)); input.setAttribute('aria-valuetext', x.says(v)); }
    const own = show.parts.filter(ownFade).length, note = $('small', $('#set-fade').parentElement); note.hidden = !own; words(note, `${own} part${own === 1 ? ' has its' : 's have their'} own time, set in Prepare`);
    drawDefault(show);
  }
  // What a reset deletes and puts back is told first, by name.
  function drawDefault(show) {
    const news = resetNews(show), waits = state.remote && !link.room.open ? 'No connection' : state.busy ? 'Files are still being copied' : '', late = state.notOnline;
    if (asks === 'reset' && news) {
      const { files, removed, back, changed } = news, lines = [
        files.length && warns(`Deletes ${count(files.length, 'file')} (${fileSize(files.reduce((a, f) => a + f.size, 0))}), online and on every device: ${some(files.map(f => f.name))}`),
        removed.length && `<li>Removes ${count(removed.length, 'part')}: ${some(removed)}</li>`, back.length && `<li>Puts back ${count(back.length, 'part')}: ${some(back)}</li>`,
        changed.length && `<li>Undoes the changes in ${count(changed.length, 'part')}: ${some(changed)}</li>`, news.again && `<li>Puts back ${count(news.again, 'file')}</li>`, news.order && '<li>Puts back the order</li>', news.settings && '<li>Puts back the settings</li>',
        link.on && link.status.state !== 'waiting' && warns(link.own ? 'A part is on now' : 'Guests see or hear a part now')].filter(Boolean);
      return put(place, `<h3>Reset to default?</h3><ul>${lines.join('')}</ul>${CODE}${waits ? `<p class="note">${waits}</p>` : ''}${WRONG}<div class="pair"><button class="solid" data-yes${waits ? ' disabled' : ''}>${files.length ? 'Delete and reset' : 'Reset'}</button><button class="plain" data-no>Cancel</button></div>`);
    }
    if (asks === 'default') {
      const held = Object.values(show.files).filter(isPlaceholder).length, stops = waits || (late ? `${count(late, 'file isn’t', 'files aren’t')} online yet` : '');
      return put(place, `<h3>Make this the default?</h3><ul><li>A reset then goes back to these ${count(show.parts.length, 'part')} and ${count(Object.keys(show.files).length, 'file')}</li>${held ? warns(`${count(held, 'placeholder is', 'placeholders are')} still in it`) : ''}</ul>${CODE}${stops ? `<p class="note">${stops}</p>` : ''}${WRONG}<div class="pair"><button class="solid" data-yes${stops ? ' disabled' : ''}>Make this the default</button><button class="plain" data-no>Cancel</button></div>`);
    }
    asks = null; put(place, `<div class="pair"><button class="plain" data-ask="reset"${news ? '' : ' disabled'}>Reset to default</button><button class="plain" data-ask="default"${show.def && !news || !show.parts.length ? ' disabled' : ''}>Make this the default</button></div>${show.def ? `<small>${news ? `Default from ${day(show.def.at)}` : 'This is the default'}</small>` : ''}`);
  }
  button.addEventListener('click', () => open(box.hidden));
  box.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.close !== undefined) return open(false);
    if (d.ask) { asks = d.ask; asked = performance.now(); draw(); return place.scrollIntoView({ block: 'nearest' }); }
    if (d.no !== undefined) { asks = null; return draw(); }
    if (d.yes === undefined || performance.now() - asked < 600) return; // a double press never says yes
    if (!await isCode($('#setCode').value)) { $('.wrong', place).hidden = false; return $('#setCode').focus(); }
    const what = asks; asks = null; if (what === 'reset') await state.reset(); else await state.keepDefault(); draw();
  });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'setCode') $('[data-yes]', place)?.click(); });
  box.addEventListener('input', e => { if (e.target.id === 'setCode') $('.wrong', place).hidden = true; const x = LIST[e.target.id?.slice(4)]; if (x) state.edit(show => x.set(show, Number(e.target.value))); });
  addEventListener('keydown', e => { if (e.key !== 'Escape' || box.hidden) return; e.stopImmediatePropagation(); if (asks) { asks = null; draw(); } else open(false); }, true);
  state.addEventListener('change', draw); link.room?.addEventListener('change', draw); draw();
}

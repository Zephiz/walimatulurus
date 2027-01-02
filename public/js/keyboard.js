// The keyboard, and a clicker: on the laptop page, and on another laptop that follows it and may control it.
import { KEYS, stepOf } from './keys.js';
import { isPick, speechMost } from './logic.js';
import { $ } from './ui.js';

export function startKeyboard(ctx, page) {
  const { state, link, phone } = ctx; let wanted = null;
  const volume = step => { if (!ctx.can) return; if (ctx.s.bed && ctx.s.apart) return page.bedStep(step); if (ctx.s.muted) return step > 0 && page.turnSound(true); const low = ctx.s.quiet && !!ctx.s.master, was = low ? ctx.s.speech : link.status.master; wanted = Math.min(low ? speechMost(ctx.show) : 1, Math.max(0, Math.round((wanted ?? was) * 100 + step) / 100)); low ? page.talk(wanted) : link.say('master', { value: wanted }); clearTimeout(volume.timer); volume.timer = setTimeout(() => { wanted = null; }, 700); };
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || !state.show || page.editor.dragging || $('dialog[open]')) return;
    if (e.target.matches?.('input:not([type=range]),textarea,select')) return;
    if (e.target.matches?.('input[type=range],[role=slider]') && /^(Arrow|Home|End|Page)/.test(e.key)) return; // they move the slider
    if (e.key === 'F5' && !phone && link.on) return e.preventDefault(); // a clicker's start button. Ctrl+R still opens the page again
    if (e.key === 'Escape' && $('#stage').classList.contains('whole')) return $('#less').click();
    if (page.drawers.on) return page.drawers.key(e); // it lies over the show, so its keys turn its own pages
    if (page.typed(e)) return; if (e.key === 'Escape' && page.escape()) return e.preventDefault();
    if (page.editor.mode === 'edit' && !/^Page/.test(e.key)) { if (e.key === ' ' && !e.target.matches?.('button,a,summary')) e.preventDefault(); return; } // somebody is writing: a key that missed its field never reaches the guests. A clicker still works
    if (phone && (!ctx.can || ctx.wait())) { if (e.key === ' ' && !e.target.matches?.('button,a,summary')) e.preventDefault(); return; } // this device may only look
    if (['ArrowDown', 'ArrowUp'].includes(e.key) || /^[1-9]$/.test(e.key)) { // these only choose
      e.preventDefault(); const s = ctx.s, all = state.show.parts, parts = all.filter(p => !state.problem(p)).map(p => p.id); if (!s?.ready || !parts.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1, at = s.state === 'waiting' || s.chosen ? s.nextId : s.currentId, from = parts.indexOf(isPick(at) ? s.nextId : at); let to = from < 0 ? 0 : from + step; if (parts[to] === s.currentId) to += from < 0 ? 1 : step; // the one that plays is passed over
      const id = /^\d$/.test(e.key) ? parts.find(x => x === all[e.key - 1]?.id) : parts[to]; if (id && id !== s.currentId) ctx.say('choose', { id }); return;
    }
    if (['+', '=', '-'].includes(e.key)) { e.preventDefault(); return volume(e.key === '-' ? -stepOf('volume') : stepOf('volume')); }
    if (['<', ',', '>', '.'].includes(e.key)) { e.preventDefault(); return page.jump('<,'.includes(e.key) ? -stepOf('time') : stepOf('time')); }
    if (e.key === 'Enter' && document.activeElement?.matches('button,a,summary')) return; // someone is moving with Tab
    const order = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (!order) return;
    if (page.v?.fresh && order === 'next') return e.preventDefault(); // somebody else has just chosen, so this press was meant for the same thing
    e.preventDefault(); if (e.repeat) return; const s = ctx.s, old = s && s.fades !== 2, on = { black: !s?.black, quiet: !s?.quiet }[order]; // holding a key down counts once. old: a projector window from before an update
    if (phone && (order === 'space' || order === 'next' && s?.state !== 'waiting')) return $(order === 'next' ? '#nextKey' : '#play').click(); // over the internet it says what it means: pause, go on, or which item. While nothing is on, Next starts what stands ready
    ctx.say(order, order === 'keep' ? { one: true, how: 'endless', ...(old || phone ? { on: !(old ? s.song : page.v?.ways.song) } : {}) } : on === undefined ? {} : { on });
  });
  document.addEventListener('keyup', e => { if (e.key === ' ' && !e.target.matches?.('input,textarea') && !$('dialog[open]') && !page.drawers.on && page.editor.mode !== 'edit') e.preventDefault(); });
}

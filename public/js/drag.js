// Dragging with a mouse or a finger: an item, a song or a photo to another place, and a file from the library into the run of show.
// find: what a press takes hold of, or null. Each thing has over(x, y), drop() and end(). A finger can only drag by a grip, so that the page still scrolls.
import { $ } from './ui.js';

export function drags(find) {
  let got = null, on = false, ghost = null, from = null, last = null, timer = 0;
  const stop = () => { if (on) { got.end?.(); ghost.remove(); document.body.classList.remove('dragging'); clearInterval(timer); } got = ghost = last = null; on = false; removeEventListener('pointermove', move, true); };
  // At the edge of the list, or of the page, it scrolls by itself. The search between the tabs and the list counts as the edge.
  function roll() {
    const { x, y } = last, box = $('#runBox'), r = box.getBoundingClientRect(), head = $('#head').getBoundingClientRect(), inside = box.scrollHeight > box.clientHeight + 2 && x > r.left && x < r.right && y > Math.min(r.top - 20, $('#tabs').getBoundingClientRect().bottom) && y < r.bottom + 20, fixed = document.body.classList.contains('phone'), sticks = getComputedStyle($('#head')).position === 'sticky', top = fixed ? Math.max(0, head.bottom) : 0, low = fixed ? $('#dock').getBoundingClientRect().top : innerHeight, near = fixed ? Math.min(56, (low - top) / 4) : 56, more = !fixed || (sticks ? head.top < 1 : head.bottom < 0); // on the phone the tabs and the bar with Play lie over the list. more: there is something of the list above
    if (inside && y < r.top + near) box.scrollTop -= 14; else if (inside && y > r.bottom - near) box.scrollTop += 14; else if (y < top + near / (fixed ? 2 : 1)) { if (!more) return; scrollBy(0, -16); } else if (y > low - near) scrollBy(0, 16); else return; got.over(x, y);
  }
  function move(e) {
    if (e.pointerId !== from.id) return; const x = e.clientX, y = e.clientY;
    if (!on) {
      if (Math.hypot(x - from.x, y - from.y) < 6) return; on = true; const r = got.el.getBoundingClientRect(); ghost = got.el.cloneNode(true); ghost.classList.remove('lifted'); ghost.classList.add('ghost'); ghost.removeAttribute('data-row'); ghost.removeAttribute('data-file'); ghost.style.width = `${got.near ? Math.min(r.width, 340) : r.width}px`; ghost.style.height = `${r.height}px`; from.dx = from.x - r.left; from.dy = from.y - r.top;
      if (got.near) { from.dx = Math.min(from.dx, 150); } (got.el.closest('ol') ? wrap(ghost, got.el) : document.body).append(ghost); document.body.classList.add('dragging'); getSelection()?.removeAllRanges(); got.begin?.(); timer = setInterval(roll, 30);
    }
    e.preventDefault(); last = { x, y }; ghost.style.left = `${x - from.dx}px`; ghost.style.top = `${y - from.dy}px`; got.over(x, y);
  }
  const wrap = (g, el) => { const ol = document.createElement('ol'); ol.className = el.parentElement.className; ol.style.cssText = 'position:fixed;inset:0 auto auto 0;padding:0;z-index:60;pointer-events:none;border:0'; ghostBox?.remove(); ghostBox = ol; document.body.append(ol); return ol; }; let ghostBox = null;
  addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary) return; got = find(e.target, e.pointerType !== 'mouse'); if (!got) return; from = { id: e.pointerId, x: e.clientX, y: e.clientY }; addEventListener('pointermove', move, { capture: true, passive: false });
  });
  addEventListener('pointerup', () => { if (!got) return; const was = on, thing = got; if (was) { thing.drop(); const no = e => { e.stopPropagation(); e.preventDefault(); }; addEventListener('click', no, { capture: true, once: true }); setTimeout(() => removeEventListener('click', no, true), 60); } stop(); ghostBox?.remove(); });
  addEventListener('pointercancel', () => { if (got) stop(); ghostBox?.remove(); }); addEventListener('keydown', e => { if (on && e.key === 'Escape') { e.stopImmediatePropagation(); stop(); ghostBox?.remove(); } }, true);
  addEventListener('touchmove', e => { if (got) e.preventDefault(); }, { passive: false });
  return { get on() { return on; } };
}
// The place in a list where something would land: before the first one whose middle is lower. sideways: photos stand beside each other.
export function placeIn(items, x, y, sideways = false) {
  const i = items.findIndex(el => { const r = el.getBoundingClientRect(); return sideways ? y < r.top || y < r.bottom && x < r.left + r.width / 2 : y < r.top + r.height / 2; }); return i < 0 ? items.length : i;
}

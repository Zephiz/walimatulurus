import { BEFORE, PLAN } from './plan.js';
const el = (tag, text, ...kids) => { const e = document.createElement(tag); if (text) e.textContent = text; e.append(...kids); return e; };
const main = document.getElementById('plan');
const head = el('header', '', el('h1', 'If something goes wrong'), el('p', 'Keep this page next to the laptop. Stay calm: guests can’t see the controls, and most problems need one press.'));
const table = el('table', '', el('thead', '', el('tr', '', el('th', 'What happens'), el('th', 'What you do'), el('th', 'What the software does'))));
for (const g of PLAN) {
  const title = el('th', g.group); title.colSpan = 3; title.scope = 'colgroup';
  table.append(el('tbody', '', el('tr', '', title), ...g.rows.map(r => el('tr', '', el('td', r.what), el('td', r.do), el('td', r.self)))));
}
const before = el('section', '', el('h1', 'Before the wedding'), el('div', '', ...BEFORE.map(g => el('div', '', el('h2', g.group), el('ul', '', ...g.rows.map(t => el('li', t)))))));
main.append(head, table, before);

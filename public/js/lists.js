// The lists to pick from at any time: Music in rows, like the runs in the review, and Videos, Photos and Karaoke as pictures, like its highlights.
import { clock, isPlaceholder, keyText, lists, partsWith, pickId, search, titleOf } from './logic.js';
import { esc, icon, put } from './ui.js';
import { thumbOf } from './store.js';

export const TABS = [['day', 'The day'], ['music', 'Music'], ['videos', 'Videos'], ['photos', 'Photos'], ['karaoke', 'Karaoke']];
export const nameOf = which => TABS.find(([id]) => id === which)?.[1] || '';
const NONE = { music: 'No songs yet', videos: 'No videos yet', photos: 'No photos yet', karaoke: 'No karaoke videos yet' };

export function drawTabs(el, show, open) {
  const all = lists(show); put(el, TABS.map(([id, name]) => `<button role="tab" data-list="${id}" aria-selected="${id === open}">${name}${id === 'day' ? '' : `<i>${all[id].length}</i>`}</button>`).join(''));
}
// The search field above a list. The list is drawn again with every letter, the field itself never is.
export function searchBox(el, { change, enter = () => {}, idle = 0 }) {
  el.innerHTML = `${icon('search')}<input type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button type="button" aria-label="Clear the search" hidden>${icon('close')}</button>`;
  const field = el.querySelector('input'), clear = el.querySelector('button'); let timer = 0, away = false; // away: letters still belong to the search. It let go by itself, or the list was opened a moment ago
  const letGo = () => { clearTimeout(timer); if (idle) timer = setTimeout(() => { if (document.activeElement === field) { field.blur(); away = true; } }, idle); }, says = () => { clear.hidden = !field.value; letGo(); change(field.value); };
  field.addEventListener('focus', () => { away = false; letGo(); }); document.addEventListener('pointerdown', () => { away = false; }, true); field.addEventListener('input', says); clear.addEventListener('click', () => { field.value = ''; says(); field.focus(); });
  field.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); if (field.value) { field.value = ''; says(); } else field.blur(); } if (e.key === 'Enter') { field.blur(); enter(field.value); } });
  return { field, back(e) { if (!away) return false; if (e.key === 'Enter' && field.value) { away = false; e.preventDefault(); enter(field.value); return true; } if (e.key.length === 1 && e.key !== ' ') { field.focus(); return true; } return false; }, open(which) { clearTimeout(timer); away = which !== 'day'; if (away) timer = setTimeout(() => { away = false; }, 10000); field.value = ''; clear.hidden = true; field.placeholder = `Search in ${nameOf(which)}`; field.setAttribute('aria-label', field.placeholder); } };
}
export const found = (show, which, query) => search(show, lists(show)[which] || [], query);

// Where a file is used, in words.
export function placeOf(show, f) {
  const parts = partsWith(show, f.id); if (parts.length) return `Part ${show.parts.indexOf(parts[0]) + 1}, ${parts[0].name}${parts.length > 1 ? `, and ${parts.length - 1} more` : ''}`;
  return show.backup.songs.includes(f.id) ? 'Background music' : f.karaoke ? '' : show.restPicture === f.id ? 'When nothing plays' : 'Not in the day';
}
// s: what the big screen says. press: what a press on it does. wrong: why it can't play. more: extra buttons.
export function drawList(el, { show, which, query, s, press, wrong = () => null, more = () => '', none = '' }) {
  const files = found(show, which, query), live = !!s && s.state !== 'waiting', rows = which === 'music';
  if (!files.length) return put(el, `<div class="nothing"><p>${query.trim() ? `Nothing found for “${esc(query.trim())}”` : NONE[which]}</p>${query.trim() ? '' : none}</div>`);
  put(el, files.map((f, i) => {
    const id = pickId(f.id), on = s?.still?.id === id || live && (s.currentId === id || s.trackId === f.id), chosen = !on && s?.nextId === id && (s.chosen || !live), white = chosen && live, bad = wrong(id), done = s?.doneIds?.includes(id);
    const state = on ? `<span class="state live">${f.type === 'photo' ? 'On now' : s.state === 'paused' ? 'Paused' : 'Playing now'}</span>` : white ? '<span class="state white">Chosen</span>' : chosen ? '<span class="state ready">Next</span>' : done ? `<span class="state quiet">${icon('tick')}Played</span>` : '';
    const small = bad ? `${icon('warn')} ${esc(bad)}` : [isPlaceholder(f) ? '<span class="tag">Placeholder</span>' : '', esc(placeOf(show, f)), f.key ? `Key ${keyText(f.key)}` : ''].filter(Boolean).join(' · ');
    const cls = `${on ? ' live' : white ? ' white' : ''}${bad ? ' broken' : ''}`, title = esc(titleOf(f)), button = inside => `<button class="pick" ${press(id, { on, white, bad, f })} title="${title}">${inside}</button>`;
    if (rows) return `<div class="row song${cls}" data-file="${f.id}"><span class="no">${i + 1}</span><span class="words">${button(title)}<small>${small}</small></span><span class="end">${state}<time>${clock(f.duration)}</time>${more(f)}</span></div>`;
    const picture = thumbOf(f);
    return `<div class="card${cls}" data-file="${f.id}"><span class="pic">${icon(f.type === 'photo' ? 'photos' : 'video')}${picture ? `<img src="${esc(picture)}" alt="" loading="lazy">` : ''}${f.type === 'photo' ? '' : `<span class="pill">${icon('play')}${clock(f.duration)}</span>`}${state}</span>${button(title)}<small>${small}</small>${more(f)}</div>`;
  }).join(''));
}

// Stands in for store.js: the disk of a laptop is an object.
import { allParts, applyDiff, cleanShow, diffShow, emptyShow, isTube, tubeOf } from './logic.js';
import { tubeUrl } from './tube.js';
const M = globalThis.__machine, copy = x => x ? structuredClone(x) : null;
export const onlinePart = true;
export const loadShow = async () => cleanShow(copy(M.show) || emptyShow());
export async function saveShow(show) { show.changed = new Date().toISOString(); M.show = copy(show); }
export const saveMerged = async (base, show) => { const kept = await loadShow(), now = base && kept.changed !== base.changed ? applyDiff(kept, diffShow(base, show)) : show; await saveShow(now); return now; };
export const saveFile = async (id, news) => { const show = await loadShow(); if (!show.files[id]) return null; Object.assign(show.files[id], news); await saveShow(show); return show; };
export const loadOnline = async () => M.onlineShow ? cleanShow(copy(M.onlineShow)) : null;
export const saveOnline = async show => { M.onlineShow = copy(show); };
export const loadCopy = async () => { const show = M.copy ? cleanShow(copy(M.copy)) : null; return show && allParts(show).length ? show : null; };
export const mediaUrl = f => `/media/${f.id}.${f.ext}`, smallUrl = f => `/small/${f.id}.mp4`, tubeThumb = f => `/tube/${tubeOf(f.id)}.jpg`;
export const heavy = f => f?.type === 'video' && f.duration > 0 && f.size * 8 / f.duration > 6e6;
export const streamUrl = (f, low) => low && f.small ? smallUrl(f) : mediaUrl(f);
export const lacking = (show, away) => new Set([...[...away].filter(id => !(show.files[id]?.online && onlinePart && navigator.onLine)), ...(navigator.onLine ? [] : Object.keys(show.files).filter(isTube))]);
export const getFile = async f => M.files.has(f.id) ? { id: f.id } : null;
export const addressOf = async (f, low = false) => isTube(f) ? tubeUrl(f.id) : M.files.has(f.id) ? `blob:${f.id}` : f.online && onlinePart ? streamUrl(f, low) : null;
export const contentOf = async f => { if (M.files.has(f.id) || navigator.onLine) return { id: f.id }; throw new Error('away'); };
export const missingFiles = async show => new Set(Object.values(show.files).filter(f => !isTube(f) && !M.files.has(f.id)).map(f => f.id));

// Lists every file of the app and gives this version its number.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = new URL('../public/', import.meta.url).pathname;
const walk = d => readdirSync(d).sort().flatMap(n => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
const skip = ['files.json', 'sw.js', 'offline.zip'];
const names = walk(root).map(f => relative(root, f)).filter(n => !skip.includes(n) && !n.startsWith('.'));
const hash = createHash('sha256'), marks = []; // marks: what is in each file, in short. So a device fetches only what changed (sw.js)
for (const n of names) { const bytes = readFileSync(join(root, n)); hash.update(n).update(bytes); marks.push(createHash('sha256').update(bytes).digest('hex').slice(0, 8)); }
const version = hash.digest('hex').slice(0, 8);
let old = {}; try { old = JSON.parse(readFileSync(join(root, 'files.json'), 'utf8')); } catch { /* the first time */ }
if (old.version !== version || !old.marks) writeFileSync(join(root, 'files.json'), JSON.stringify({ version, built: new Date().toISOString().slice(0, 16), files: names.map(n => n === 'index.html' ? '/' : `/${n}`), marks }));
console.log(version, names.length, 'files');

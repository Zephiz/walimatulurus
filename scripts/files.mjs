// Lists every file of the app and gives this version its number.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const root = new URL('../public/', import.meta.url).pathname;
const walk = d => readdirSync(d).sort().flatMap(n => statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]);
const skip = ['files.json', 'sw.js', 'offline.zip'];
const names = walk(root).map(f => relative(root, f)).filter(n => !skip.includes(n) && !n.startsWith('.'));
const hash = createHash('sha256');
for (const n of names) hash.update(n).update(readFileSync(join(root, n)));
const version = hash.digest('hex').slice(0, 8);
let old = null; try { old = JSON.parse(readFileSync(join(root, 'files.json'), 'utf8')).version; } catch { /* the first time */ }
if (old !== version) writeFileSync(join(root, 'files.json'), JSON.stringify({ version, built: new Date().toISOString().slice(0, 16), files: names.map(n => n === 'index.html' ? '/' : `/${n}`) }));
console.log(version, names.length, 'files');

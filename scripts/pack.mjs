// Makes the version that runs on a laptop at http://localhost:8722, as one zip.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const here = new URL('..', import.meta.url).pathname, work = mkdtempSync(join(tmpdir(), 'wedding-')), name = 'Wedding show software', box = join(work, name);
cpSync(join(here, 'offline'), box, { recursive: true });
execFileSync('mkdir', ['-p', join(box, 'app')]);
execFileSync('mv', [join(box, 'server.ps1'), join(box, 'app/server.ps1')]);
cpSync(join(here, 'public'), join(box, 'app/files'), { recursive: true, filter: f => !f.endsWith('offline.zip') });
const script = join(box, 'app/server.ps1'); writeFileSync(script, readFileSync(script, 'utf8').replace(/\r?\n/g, '\r\n')); // Windows line ends
rmSync(join(here, 'public/offline.zip'), { force: true });
execFileSync('zip', ['-q', '-r', '-X', join(here, 'public/offline.zip'), name], { cwd: work });
rmSync(work, { recursive: true });
console.log('offline.zip ready');

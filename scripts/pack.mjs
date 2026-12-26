// Makes the version that runs on a laptop at http://localhost:8722, as one zip.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const here = new URL('..', import.meta.url).pathname, work = mkdtempSync(join(tmpdir(), 'wedding-')), name = 'Wedding show software', box = join(work, name);
const zip = join(here, 'public/offline.zip'), newest = d => Math.max(...readdirSync(d).filter(n => n !== 'offline.zip').map(n => join(d, n)).map(f => statSync(f).isDirectory() ? newest(f) : statSync(f).mtimeMs));
const fresh = existsSync(zip) && statSync(zip).mtimeMs > Math.max(newest(join(here, 'offline')), newest(join(here, 'public'))); // nothing changed since
if (!fresh) {
  cpSync(join(here, 'offline'), box, { recursive: true });
  execFileSync('mkdir', ['-p', join(box, 'app')]);
  execFileSync('mv', [join(box, 'server.ps1'), join(box, 'app/server.ps1')]);
  cpSync(join(here, 'public'), join(box, 'app/files'), { recursive: true, filter: f => !f.endsWith('offline.zip') });
  for (const f of ['app/server.ps1', 'Start wedding show.cmd']) writeFileSync(join(box, f), readFileSync(join(box, f), 'utf8').replace(/\r?\n/g, '\r\n')); // Windows line ends
  rmSync(join(here, 'public/offline.zip'), { force: true });
  execFileSync('zip', ['-q', '-r', '-X', join(here, 'public/offline.zip'), name], { cwd: work });
}
rmSync(work, { recursive: true });
console.log(fresh ? 'offline.zip is up to date' : 'offline.zip ready');

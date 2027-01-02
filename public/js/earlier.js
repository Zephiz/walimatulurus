// What this browser still has under an earlier name: where the show is, the chosen loudspeakers, how fast this device is, and its name. It moves before anything reads it, so nobody has to choose again.
const NAMES = { where: 'where', phone: 'whereOwn', sound: 'sound', 'sound-at': 'soundAt', pace: 'pace', 'pace-web': 'paceWeb' };
try {
  for (const old of Object.keys(localStorage)) {
    const name = NAMES[/^[a-z]+(?:-[a-z]+)*?-(where|phone|sound-at|sound|pace-web|pace)$/.exec(old)?.[1]]; if (!name) continue;
    if (localStorage.getItem(name) === null) localStorage.setItem(name, localStorage.getItem(old)); localStorage.removeItem(old); // what was chosen since then counts
  }
} catch { /* a private window, or a full device: then it chooses again */ }
if (location.protocol === 'https:') for (const [old, value] of document.cookie.split(/;\s*/).map(c => c.split('='))) if (/[_-]name$/.test(old)) { // not on localhost, where a browser shows the cookies of other programs too
  if (value && !/(^|;\s*)name=./.test(document.cookie)) document.cookie = `name=${value}; Path=/; Max-Age=${400 * 86400}; Secure; SameSite=Lax`;
  document.cookie = `${old}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
}

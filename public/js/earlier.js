// Settings that this browser still has under an earlier name: where the show is, the chosen loudspeakers, and how fast this device is. They move before anything reads them, so nobody has to choose again.
const NAMES = { where: 'where', phone: 'whereOwn', sound: 'sound', 'sound-at': 'soundAt', pace: 'pace', 'pace-web': 'paceWeb' };
try {
  for (const old of Object.keys(localStorage)) {
    const name = NAMES[/^[a-z]+(?:-[a-z]+)*?-(where|phone|sound-at|sound|pace-web|pace)$/.exec(old)?.[1]]; if (!name) continue;
    if (localStorage.getItem(name) === null) localStorage.setItem(name, localStorage.getItem(old)); localStorage.removeItem(old); // what was chosen since then counts
  }
} catch { /* a private window, or a full device: then it chooses again */ }

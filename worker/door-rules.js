// How long someone waits after wrong passwords. Pure rules, so they can be tested.
// The password is short, so guessing has to be slow: a few free tries, then longer and longer waits, and a limit for everyone together.
// Devices that signed in before are counted apart. Someone guessing on the same Wi-Fi, or from many places at once, can't shut the team out.
export const FREE = 5, LONGEST = 15 * 60e3, FORGET = 2 * 3600e3, DAY = 24 * 3600e3, ALL = 120, KEEP = 400;
export const newDoor = () => ({ who: {}, all: { from: 0, wrong: 0 } });

const left = (r, now) => !r || now - r.last > FORGET || r.wrong < FREE ? 0 : Math.max(0, r.last + Math.min(LONGEST, 60e3 * 2 ** (r.wrong - FREE)) - now);
// Counts one try before the password is looked at, so many tries at the same moment count too. Returns how long to wait, or 0 to go on.
export function knock(door, key, known, now) {
  if (now - door.all.from > DAY) door.all = { from: now, wrong: 0 };
  const r = door.who[key], wait = left(r, now); if (wait) return wait;
  if (!known && door.all.wrong >= ALL) return Math.max(60e3, door.all.from + DAY - now);
  door.who[key] = { wrong: (r && now - r.last <= FORGET ? r.wrong : 0) + 1, last: now, ...(known ? { known: true } : {}) }; if (!known) door.all.wrong++;
  const keys = Object.keys(door.who); if (keys.length > KEEP) for (const k of keys.sort((a, b) => door.who[a].last - door.who[b].last).slice(0, keys.length - KEEP)) delete door.who[k];
  return 0;
}
// The password was right, so that try doesn't count.
export function welcome(door, key, known) { const r = door.who[key]; if (r && (known || --r.wrong <= 0)) delete door.who[key]; if (!known && door.all.wrong > 0) door.all.wrong--; }
// A team member who is signed in lets new devices try again.
export const letIn = () => newDoor();
// With the devices that signed in before, which are counted apart. They can have to wait too, and then someone has to see it.
export const wrongToday = (door, now) => (now - door.all.from > DAY ? 0 : door.all.wrong) + Object.values(door.who).reduce((n, r) => n + (r.known && now - r.last <= FORGET ? r.wrong : 0), 0);
export const waitText = ms => { const m = Math.ceil(ms / 60e3); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.ceil(m / 60)} hour${m > 60 ? 's' : ''}`; };

// Where the show is kept online. The first room was in America. This one is in Asia, near the people who use it, so a press on a phone arrives sooner.
const NAME = 'the-wedding-asia', FIRST = 'the-wedding';
export const roomOf = env => env.ROOM.get(env.ROOM.idFromName(NAME), { locationHint: 'apac' });
export const firstRoom = env => env.ROOM.idFromName(FIRST);

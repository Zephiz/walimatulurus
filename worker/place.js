// Where the show is kept online: one room in Asia, near the people who use it, so a press on a phone arrives soon.
export const roomOf = env => env.ROOM.get(env.ROOM.idFromName('the-show'), { locationHint: 'apac' });

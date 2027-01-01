import { ready, through } from './out.js';
// What each button does in the player. The big screen window uses it, and the phone when it plays by itself.
export const ordersOf = player => ({
  choose: ({ id }) => player.choose(id),
  pick: ({ id }) => player.pick(id),
  play: ({ id, at }) => player.play(id, at),
  space: () => player.space(),
  next: ({ id, go }) => player.next(id, go),
  hush: () => player.hush(),
  halt: () => player.pause(),
  park: () => player.park(),
  cancel: () => player.unchoose(),
  keepPlaying: () => player.keepPlaying(),
  pause: () => player.pause(),
  resume: () => player.resume(),
  fadeOut: ({ seconds }) => player.fadeOut(seconds),
  goBack: () => player.goBack(),
  black: ({ on, which, second }) => { const own = which || second !== undefined ? null : player.ownFace; player.setBlack(on ?? !player.black, which ?? own ?? (second === undefined ? null : player.show?.[second ? 'display2' : 'display']), !!own); }, // without a choice it is the one of the item that is on, and it goes with that item. second: from a page of the version before
  keep: ({ on, one, how = on === undefined ? 'endless' : 'repeat', back }) => player.setKeep(on, one, how, back), // one: the song. how: 'endless', or 'repeat' from a page of the version before. The key R comes without on: the other way round
  quiet: ({ on }) => player.setQuiet(on ?? !player.quiet),
  speech: ({ value }) => player.setSpeech(value),
  bedSpeech: ({ value }) => player.setSpeech(value, true),
  bedVolume: ({ value, mute }) => mute === undefined ? player.setBedVolume(value) : player.muteBed(mute, player.muteTime),
  backup: () => player.toBackground(),
  background: ({ on }) => player.setBackground(on, true),
  setBed: ({ id, song, next }) => song || next ? player.setBedSong(song) : player.setBed(id),
  bedMoveTo: ({ at, song }) => player.moveBedTo(at, song),
  key: ({ id, value }) => player.setKey(id, value),
  photoAway: () => player.dropStill(),
  master: ({ value, mute }) => player.setMaster(value, mute),
  jump: ({ seconds }) => player.jump(seconds),
  moveTo: ({ at, reset, song, go, of, no, next, id }) => next ? player.presetAt(id, at) : reset ? player.reset(reset, song) : of ? player.toSong(of, at, no) : player.moveTo(at, go), // next: a place prepared for the previewed item, never for the one that plays. A laptop with an older version goes to the beginning and plays on, which does no harm
  late: answer => player.late(answer),
  startOver: () => player.startOver(),
  played: ({ ids, times, taken }) => player.played(ids, times, taken),
  testSound: async () => { const a = through(new Audio('/test-sound.mp3')); a.volume = player.master; await ready(a); return a.play(); },
});
// Media keys on a keyboard, and the buttons in a phone's messages, go through the same orders instead of stopping the music on their own.
export function mediaKeys(orders) {
  if (navigator.mediaSession) for (const [key, order] of [['play', 'space'], ['pause', 'space'], ['nexttrack', 'next'], ['stop', 'halt'], ['previoustrack', null], ['seekbackward', null], ['seekforward', null], ['seekto', null]])
    try { navigator.mediaSession.setActionHandler(key, orders && (() => order && orders[order]?.({}))); } catch { /* not supported */ }
}

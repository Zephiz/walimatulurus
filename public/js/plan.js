// The backup plan. The Show screen and the printed page both use this one list.
// what: what happens. do: what the person at the laptop does. self: what the software does without help.
export const PLAN = [
  { group: 'The day changes', rows: [
    { what: 'The MC starts early, or the order changes', do: 'Press that part, then Play. Any part can go next.', self: 'Your order stays as it was. The part you left can be picked up again.' },
    { what: 'A speech runs long', do: 'Press Keep repeating, so the music doesn’t run out.', self: 'With Autoplay off, no new part starts by itself.' },
    { what: 'Someone speaks while music plays', do: 'Press Quieter for speech (Q). Press it again after the speech.', self: 'When you press Play, the next part starts at normal volume. With Autoplay it stays quiet until you press Q again.' },
    { what: 'There is a gap, or someone is late', do: 'Nothing. Soft background music comes after a part. If it is silent, press Background music (M).', self: 'It repeats until you press Play.' },
    { what: 'Someone wants another song, video or photo', do: 'Open Music, Videos, Photos or Karaoke, search for it, press it, then Play.', self: 'The order of the day stays as it was.' },
    { what: 'A song is too high or too low for the singer', do: 'Press − or + beside Key.', self: 'The speed stays the same. The key is remembered for that song.' },
    { what: 'The music must stop now', do: 'Press Fade out (F).', self: 'Sound and picture go away softly. No background music comes after it.' },
    { what: 'A new video or photo arrives today', do: 'Add it in Prepare, on a phone or on the laptop. Then press “Download all” on the laptop.', self: 'It checks that the file can play. The show carries on.' },
  ] },
  { group: 'Faults and mistakes', rows: [
    { what: 'The wrong part was pressed', do: 'Press “Back to …”, on the picture.', self: 'The part before carries on from the same second.' },
    { what: 'Guests shouldn’t see the picture', do: 'Press Black screen (B).', self: 'The music keeps playing.' },
    { what: 'A video or song doesn’t start', do: 'Press Background music (M), then play that file from the USB stick.', self: 'Guests keep what they had before. No error is shown to them.' },
    { what: 'The big screen goes off, or its cable comes out', do: 'Check the cable and the projector. Then press “Put it back on the big screen”.', self: 'The music keeps playing, and the controls stay free.' },
    { what: 'There is no sound', do: 'Check the speaker cable, then the mixer, then the sound output in Windows. Connecting a screen often changes that output.', self: 'The picture carries on.' },
    { what: 'The window closes, or the laptop restarts', do: 'Open the software and the big screen again. Then press “Back to …”.', self: 'It remembers the part and the second for 12 hours.' },
    { what: 'The phone control stops, or someone presses by mistake', do: 'Use the laptop. In “Something wrong?”, turn Phone control off.', self: 'The laptop never needs the phone.' },
    { what: 'The internet is gone', do: 'Nothing, if “Download all” was pressed before.', self: 'The files on the laptop play as normal. Only the phone control stops.' },
    { what: 'The power goes out', do: 'Press Pause. When power is back, check the screen and speakers, then press Play.', self: 'The laptop runs on its battery and keeps the place.' },
  ] },
  { group: 'The laptop is dead', rows: [
    { what: 'First: the second laptop', do: 'Move the screen cable and the sound cable to it. Press the part, then Play.', self: 'It has the same show. It doesn’t know where you were.' },
    { what: 'Then: any computer or TV', do: 'Open the USB stick, folder “Play these in order if the software fails”.', self: 'The files are numbered in the order of the day.' },
    { what: 'Last: a phone', do: 'Connect it to the speakers and open the show on it. Press “Play on this phone” if it is there, then the part, then Play.', self: 'It plays every part by itself.' },
  ] },
];

export const BEFORE = [
  { group: 'Bring', rows: ['Two laptops, both with the finished show and both checked', 'USB stick with the backup', 'Both chargers and an extension cable', 'Two screen cables (HDMI) and any adapter the laptops need', 'Two sound cables, and an adapter for a phone', 'A phone on which “Download all” was pressed, and a small torch'] },
  { group: 'The day before, at the venue', rows: ['Play every part once on the real screen and speakers', 'Set the loudest and the quietest part from the back of the hall', 'Practise three things: the “Back to …” button, Background music, and changing to the second laptop', 'Make sure two people can run the show'] },
  { group: 'One hour before', rows: ['In Windows: Do not disturb on, updates paused, sleep set to Never', 'In Prepare, press “Download all” on both laptops', 'Close every other program, and turn off phone calls on the laptop', 'Open Check. Everything must have a tick', 'Agree on one hand signal with the MC that means “play now”', 'Decide if Autoplay is on or off, and tell the second person'] },
];

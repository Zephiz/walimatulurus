// The backup plan. The help and the printed page both use this one list.
// what: what happens. do: what the person at the laptop does. self: what the software does without help.
export const PLAN = [
  { group: 'The day changes', rows: [
    { what: 'The MC starts early, or the order changes', do: 'Press that item, then Play now. Any item can go next.', self: 'Your order stays as it was. The item you left can be picked up again.' },
    { what: 'A speech runs long', do: 'Press Loop song, or R, so the song doesn’t run out.', self: 'No new item starts by itself.' },
    { what: 'The day runs late or early', do: 'Start the next item when it is time. When it asks, press Move, and the times after it move along.', self: 'It asks when an item starts more than 10 minutes late or early. The times you planned come back with “Original times”.' },
    { what: 'Someone speaks while music plays', do: 'Press Speech (Q). Press it again after the speech.', self: 'The music gets quieter. When you press Play, the next item starts at normal volume.' },
    { what: 'There is a gap, or someone is late', do: 'Nothing. The background comes in after an item. If it is silent, press ▶ beside Background (M).', self: 'It goes round until you press Play.' },
    { what: 'Someone wants another song, video or photo', do: 'Open Music, Videos or Photos, and press ▶ beside it twice.', self: 'The tentative stays as it was.' },
    { what: 'A song is too high or too low for the singer', do: 'Switch on “Show key for karaoke” in Settings. Then press − or + beside Key.', self: 'The speed stays the same. The key is remembered for that song.' },
    { what: 'The screen cable has to go to the second laptop', do: 'Move it. When the sound cable is there too, press “Hand over” on the first laptop.', self: 'The second laptop shows the same item at the same second. Until then the sound comes from the first one.' },
    { what: 'The music must stop now', do: 'Press Pause (Space). If it must stay silent, turn Background off first.', self: 'The sound goes away softly. Play goes on from the same second.' },
    { what: 'A new video or photo arrives today', do: 'Press the pencil and then + Files, on a phone or on the laptop. Turn the lock off first. Then press “Download all” in Offline files on the laptop.', self: 'It checks that the file can play. The show carries on.' },
  ] },
  { group: 'Faults and mistakes', rows: [
    { what: 'The wrong item was pressed', do: 'Select the right item, then press Play now. To go on from the middle, move its line.', self: 'What was on goes away softly.' },
    { what: 'Guests shouldn’t see the picture', do: 'Press Display (B).', self: 'The music keeps playing.' },
    { what: 'A video or song doesn’t start', do: 'Let what plays go on. If it is silent, press ▶ beside Background (M). Then play that file from the USB stick.', self: 'Guests keep what they had before. No error is shown to them.' },
    { what: 'The projector goes off, or its cable comes out', do: 'Check the cable and the projector. Then press “Put projector back”, on the laptop or on a phone.', self: 'The music keeps playing, and the controls stay free.' },
    { what: 'There is no sound', do: 'Check the speaker cable, then the mixer, then the sound output in Windows. Connecting a screen often changes that output.', self: 'The picture carries on.' },
    { what: 'The window closes, or the laptop restarts', do: 'Open the software and the projector again. Then press Play.', self: 'It remembers the item and the second for 12 hours.' },
    { what: 'The remote control stops, or someone presses by mistake', do: 'Use the laptop. Turn off Remote control at the top.', self: 'The laptop never needs the phone.' },
    { what: 'The internet is gone', do: 'Nothing, if “Download all” was pressed before.', self: 'The files on the laptop play as normal. Only the remote control stops.' },
    { what: 'The power goes out', do: 'Press Pause. When power is back, check the screen and speakers, then press Play.', self: 'The laptop runs on its battery and keeps the place.' },
  ] },
  { group: 'The laptop is dead', rows: [
    { what: 'First: the second laptop', do: 'Move the screen cable and the sound cable to it. If the projector doesn’t open by itself, click anywhere on the page. Then press Play.', self: 'It goes on from where the first laptop stopped.' },
    { what: 'Then: any computer or TV', do: 'Open the USB stick, folder “Play these in order if the software fails”.', self: 'The files are numbered in the order of the tentative.' },
    { what: 'Last: a phone', do: 'Connect it to the speakers and open the show on it. Press Laptop at the top and choose “This phone”, then the item, then Play.', self: 'It plays every item by itself.' },
  ] },
];

export const BEFORE = [
  { group: 'Bring', rows: ['Two laptops, both with the finished show and both checked', 'USB stick with the backup', 'Both chargers and an extension cable', 'Two screen cables (HDMI) and any adapter the laptops need', 'Two sound cables, and an adapter for a phone', 'A phone on which “Download all” was pressed, and a small torch'] },
  { group: 'The day before, at the venue', rows: ['Play every item once on the real projector and speakers', 'Set the loudest and the quietest item from the back of the hall', 'On both laptops: open the file under “Projector without a click” in Settings once, then restart the browser', 'Practise three things: Restart, Pause with the background, and changing to the second laptop', 'Make sure two people can run the show'] },
  { group: 'One hour before', rows: ['In Windows: Do not disturb on, updates paused, sleep set to Never', 'In Offline files, press “Download all” on both laptops', 'Leave the page open on the second laptop', 'Close every other program, and turn off phone calls on the laptop', 'Press the gear and look at the checks. Everything must have a tick', 'Agree on one hand signal with the MC that means “play now”', 'Turn on “Lock for event”, so nothing can be changed by accident'] },
];

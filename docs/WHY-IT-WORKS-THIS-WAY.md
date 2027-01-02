# Walimatulurus: why each feature works the way it does

Read this before you change anything. It is context for whoever continues the work.

- **What it describes:** the version of 30 December 2026, commit `76f5702` on branch `astra`. Changes made after that are not described, only listed in [section 14](#14-changes-made-after-this-document). Only [section 15](#15-for-the-code) is newer: it says how the app is put together since 2 January 2027.
- **The rule:** preserve what is described here, unless Hafiz says otherwise. If a newer decision by Hafiz differs from this document, the newer decision wins. Don't "repair" newer work back to this document.
- **What it leaves out:** what is in the tentative now (items, songs, times). Those change all the time. Read them from the live show.
- **Text in quotation marks** is what Hafiz wrote. The rest is my explanation. Where I chose something myself, it says "my choice", and Hafiz can change it freely.

Contents: [1 The idea](#1-the-idea) · [2 Easy to mix up](#2-easy-to-mix-up) · [3 Display](#3-display) · [4 The preview](#4-the-preview) · [5 Play, Next and Pause](#5-play-next-and-pause) · [6 Restart, Loop and Repeat](#6-restart-loop-and-repeat) · [7 Sound: volumes, Speech, fades, key](#7-sound-volumes-speech-fades-key) · [8 Background](#8-background) · [9 Tentative and files](#9-tentative-and-files) · [10 Devices and control](#10-devices-and-control) · [11 Internet, downloads, YouTube](#11-internet-downloads-youtube) · [12 Settings, look and words](#12-settings-look-and-words) · [13 Removed on purpose](#13-removed-on-purpose) · [14 Changes made after this document](#14-changes-made-after-this-document) · [15 For the code](#15-for-the-code) · [16 Before you build: questions to ask yourself](#16-before-you-build-questions-to-ask-yourself)

---

## 1. The idea

A small technical team runs the music, videos and photos of a wedding from one laptop. That laptop is connected to the projector and the speakers of the hall.

There are always **two different pictures**, and nearly every misunderstanding comes from mixing them up:

| | What it is | Who sees it |
|---|---|---|
| **The projector window** (`guest.html`) | The show itself. It makes the picture and the sound. | The guests |
| **The control page** (`/` on the laptop, `/phone.html` on phones and tablets) | Buttons, lists and a preview. | Only the technical team |

So for every button, ask first: **does it change what guests see or hear, or only what this one device shows?** Both kinds exist, side by side on the same screen.

Why the projector window plays everything itself: the show has to carry on when the control page is reloaded, closed or has a fault. The control page only sends orders, such as "pause" or "next". A phone sends the same orders over the internet. This is why the phone can do almost everything the laptop can.

Things that follow from it being a live event:

1. **A wrong press must never cut something off in front of guests.** That is why Next needs two presses, and a click on a file only looks at it.
2. **Nothing starts by itself.** A person decides when the next item begins, because real events never follow the planned time.
3. **It works without internet**, once the files are on the laptop.
4. **Warnings never block.** They say what is wrong, and the person decides.
5. **Guests never see an error**, a menu or text of the software.

Hafiz's reference for the look and the way it is operated is an existing review tool of the team: one screen, a player on the left, a list beside it, runs that you click. Not a new design of our own.

---

## 2. Easy to mix up

### 2.1 The big Display button and the switch "Display / Video"

This one was already misunderstood, so it comes first.

| | **Display** (big button in the bar, key **B**) | **Display / Video** (small switch under the preview) |
|---|---|---|
| What it does | Puts the Display picture in front of the **guests**, or takes it away | Chooses what **this device's preview** shows |
| Who notices | Everybody in the hall | Only the person who holds this device |
| Sends an order? | Yes, `black` | No |
| When it is there | Always | Only while guests see the display and a video plays |
| Other devices | All of them follow | They don't change |

**The switch never turns the display off for the guests.** Pressing "Video" there means "show me the video here", not "show guests the video". Pressing "Display" there means "show me what guests see".

Why the switch exists: the violinist and the singers read the words of a song from a video, while guests must not see that video. Hafiz: "it will show the display to the audience but the violin or karaoke people can read lyrics on their own device", and "when we go to the video tab the violon or karaoke people will see the video playing".

If a new feature should turn the display off for guests, it belongs to the big button or to the player. Never to this switch.

One special case in this version: a phone set to **This phone** plays by itself, without the laptop. Its own screen is then the only picture there is, so there the switch did move the display in that picture. No guest is affected. If you change it, keep the rule: the switch is for the preview.

### 2.2 Six things that have "display" in them

| Name | What it is |
|---|---|
| **Display** in Settings | The list of pictures and videos that can be the display. One is "Current", the main one. |
| **Display** button | Shows a display to guests now. |
| **+ Display** in an open item | Gives this one item a display of its own. It comes by itself when the item runs. |
| **Display / Songs** switch | This device's preview: the picture, or the list of songs. |
| **Display / Video** switch | This device's preview: what guests see, or the video that plays under it. |
| The small **Projector** picture in the corner | Shows what guests see now, while the preview shows the video. |

In the code the display is called `black` (`setBlack`, order `black`). That is only history: it was a black screen first, and Hafiz asked for the Display picture instead ("the black screen should be display"). It isn't black any more.

### 2.3 The other pairs

| These look alike | The difference |
|---|---|
| **Pause**, **Display**, **Mute** | Pause stops the item, and the background may come in. Display hides the picture and the sound goes on. Mute takes away the sound of the item and the picture goes on. |
| **Loop** and **Repeat** | Loop: this one song never ends, it jumps back inside itself without a gap. Repeat: the whole item begins again from its start when it is over. |
| **Restart** and **Previous song** | One button. In the first 3 seconds of a song it goes to the song before and says "Previous song". After that it says "Restart song". |
| **Next song** and **Next** | Next song stays inside the item. The big Next goes to the next item of the tentative. |
| **Choosing** and **playing** | A click on an item or a file only chooses and shows it. Guests notice nothing. |
| **Eye**, **headphones** and **▶** on a file | Eye: see it in full size only here. Headphones: hear it only here. ▶: put it next for the guests, and play it with the second press. |
| **Background** and **Display** | Background is the sound between items (it may have pictures too). Display is a picture over what plays, without sound. |
| The timeline of the item and the one of the background | Two lines, two volumes, two mutes. The one of the background is drawn as a wave so nobody takes it for the main one. |
| **Lock for event** and **Remote control** | Lock: nobody can change the tentative and the files, but everybody can still play. Remote control: other devices can't press anything, but they still see everything. |
| **Laptop** and **This phone** | On a phone. Laptop: remote for the guests' screen. This phone: it plays by itself, and guests hear nothing of it. |
| **Restart** and **Reset to default** | Restart: the song or item from its beginning. Reset to default (Settings): the whole show back to the saved one. |
| **Reset to default** under Fades | Only the fades go back. |
| **Delete** and taking out of the tentative | Taking an item out leaves the file in the library. Deleting a file removes it for everybody. |
| **Akad** and **reception** | Two events with two running orders and **one** library of files. |

---

## 3. Display

**What it is for:** a beautiful still picture (or a silent looping video) that guests can always see instead of an empty screen, a cursor or the words of a song.

**Rules, and why:**

1. **The main display is what guests see whenever there is nothing else to see:** before the first item, after an item, and with a song that has no picture. Hafiz: "Music that doesnt have display, in the setting we set the current display and it applies to any with no display." So nobody has to attach a picture to every song.
2. **Impromptu: the button Display.** "But we also can set the display manually." The sound goes on, only the picture changes. It also covers the pictures of the background.
3. **More than one display.** The button becomes a list: **Off**, **This item** (only when the item has its own), **Display 1**, **Display 2** and so on. With one display it stays a simple button. "it will display 1 display 2 display 3 when there is more than one display otherwise its the same display button". Another display is added with + in Settings.
4. **A display can be a video. It goes round and never has sound.** "that one should accept either images or videos and loops it and muted". This is for the montage: "make it as a display, it will keep looping, while im able to play playlist songs".
5. **An item can have a display of its own.** It comes when the item runs and goes when the item is over. "Display in the item and the display works the same." For an item with a video it means: guests see the display and hear the video, and the team can read the video.
6. **Pause and Play leave the display on**, when it was put on while something was playing. Somebody hid the picture on purpose, so Play must not reveal it.
7. **Play takes the display away**, when it was put on while nothing was playing or while paused. Hafiz: "when we click play, the display should be off". Pressing Play then means that guests should see it.
8. **Songs play on under a display other than the main one.** A video that guests should see takes it away.
9. **The same video as display and as item goes on from the same second** and doesn't begin again, so the change isn't noticed. Only the video that is seen plays, because two at once made it slow.

**Lyrics fill the other screens** is a switch inside an item with a video. When that item runs, its video fills the screen of every phone, tablet and other laptop by itself. The projector laptop is left out, because the operator needs the buttons. It is in the item and not on the device, because Hafiz wanted: "i would set the setting inside the item so that the other user doesnt have to do anything". The x closes it on that one device until the item is over. It doesn't open over somebody who is typing.

**Must stay true**
- The word **Display** stays everywhere. I offered "Projector", "Guests see" and "Guest screen", and Hafiz chose to keep it.
- There is no fully black screen. Assumed as not needed (W72, not confirmed).

*Code:* `player.js` (`setBlack`, `stays`, `hides`, `uncovers`), `screen.js` (`filmOf`, `guestsOf`, `viewTo`), `main.js` (`fillScreen`), `mirror.js`. *Tests:* `display`, `shown`, `films`, `screen`.

---

## 4. The preview

The preview is the picture on the control page. It is for the team. It normally shows what guests see, with some exceptions that are there on purpose:

- **Another item is chosen while one plays.** The preview shows the chosen one, with its songs and its note, and says "Up next". Guests keep what they have. Hafiz: "when we select another item, the preview also change to that item, while keeping the state of the first preview incase we go back, sometimes we want to read notes". The arrow goes back, and it also takes the choice away, "so the next is according the the right run in the tentative".
- **Display / Songs.** While an item with a picture and songs plays, the switch changes the preview between the picture and the list of songs. "i can switch to the audio bar, to see the sound bar or to select which songs, the audience see the display normally". Each device remembers its own choice.
- **Display / Video.** See 2.1. Every item begins with Video, because somebody may be waiting to read the words. Hafiz approved that start.
- **The songs of an item** stand as a list, each with its name, and the wave under the one that plays. A tap on a name starts that song. A tap on the wave goes to that second. The reason: "we couldn't tap on the bar for phone to select music when there are many songs".
- **While a finger moves the timeline**, the name of the song at that place stands above it. "when we seek the timeline, we couldn't see which song".
- **Grey means: guests don't hear this now.** When the item plays, the background is grey, and the other way round. Grey controls can still be moved, to prepare a place.

**Headphones and the eye.** Somebody has to be able to check a song while the show runs. The headphones play it only in the headphones of that laptop, or on the phone itself. If guests would hear it, the software asks first. The eye shows a photo or a video in full size only there. A video starts with sound in this preview (W137), under the same rule.

*Code:* `screen.js`, `ears.js`, `out.js`, `mirror.js`. *Tests:* `songs`, `ears`, `screen`, `review`.

---

## 5. Play, Next and Pause

**One button for Play and Pause, one for Next**, always in the same place, on the left and the right. Hafiz: "when a video is playing, theres always a persistent play on the left, play next on the right".

**Next needs two presses while something plays.** The first press chooses and the button turns into **Play now**. The second press plays it. Why: one wrong touch would otherwise end the song that is on. **Cancel** stands left of the time left, to take the choice back. ▶ on a file works the same way: first "Next", then it plays. When nothing plays, one press is enough.

**A press can't do something it wasn't meant for.** These look like bugs in the code, but each one is on purpose:
- Two very fast presses count as one.
- When two people press Next one after the other, the second press doesn't start it, because for that person the button had just changed.
- A press that arrives late over the internet carries what was on the button. If that isn't true any more, nothing happens.
- When an item ends by itself just as somebody presses, the press doesn't go to the item after it.

**Any item can go next.** The order is only a guide. Page Up on the keyboard or a clicker goes back to the item that was left, at the second where it was, once.

**Every item waits for Play.** There is no autoplay (see section 13).

**Pause keeps the place.** Play goes on from the same second. After Pause the background comes in, if it is switched on. For silence, switch the background off first.

**The last half minute** says what comes: "Ends in 0:20, then the background". So the operator isn't surprised.

**The laptop remembers** the item and the second for 12 hours. If it restarts, open the page and the projector, and press Play.

**Late message.** If an item starts more than 10 minutes late or early, it asks: "Started 12 min late. Move the times after it?" with **Move** and **Keep**. Hafiz: "this should ask us" and "more than 10 minutes is late". Only the planned times change, only for this evening, and "Original times" brings them back. They never go into the default. More than an hour off counts as a sound check, and it doesn't ask. It also works while locked.

**Keys** (also for a slide clicker): Space = Play or Pause, → or Page Down = Next, Page Up = back to the item before, Esc = Cancel, B = Display, R = Loop, Q = Speech, M = background.

*Code:* `player.js` (`next`, `pick`, `choose`, `space`), `late.js`, `keys.js`. *Tests:* `mistakes`, `ready`, `moments`, `player`, `late`, `late-show`.

---

## 6. Restart, Loop and Repeat

This changed many times. This is where it ended.

**At the name of the song that plays, for this song:** **Restart song**, **Loop song**, **Next song**.
**Under the timeline, for the whole item:** **Restart all 3 songs**, **Repeat all 3 songs**. The words follow the item: "both songs", "video", "song". An item with one song has everything in one place.

Why it is split like this: Hafiz said "item comes first then song", wanted no menus for it, and not too many buttons in one row ("that is too much button"). Each button stands at the thing it works on.

- **Restart goes back and plays on**, when something plays: "When we click the reset, it doesnt play the song" was a complaint. When it is paused, it goes back and waits.
- **Restart song becomes Previous song** in the first 3 seconds, like on every music player (W132). When a song came back to its start by itself, or because somebody restarted it on another device, it stays Restart for a moment.
- **Loop is the endless loop.** Hafiz showed the "Infinite Jukebox" as the example. The software listens to the song, finds places that sound the same, and jumps between them on the beat. The song keeps going as long as it is needed, for example while people eat or a speech is late. It is **not** "back to the start at the end". Hafiz: "loop does things different remember".
- **Loop turns itself off** when another item starts (W110a), so an old Loop never surprises anybody later. A song can also have Loop set inside its item. Then it counts every time, and the operator goes on with Next song or Next.
- **Repeat** starts the whole item again when it is over. "once the three song finished, it starts again from the beginning". It can be set in the item, or pressed for this time only.
- **Best loops up to** (Settings, 10 to 100, starts at 40): how many places a song may use. Most songs have fewer good ones, and the software stops "where it sounds wrong" (W139). More places give more variety, not more jumps.
- A song longer than 15 minutes, or one that has no good place, starts again from its beginning or blends its end into its start.

*Code:* `loop.js`, `loop-player.js`, `player.js` (`setKeep`), `screen.js`. *Tests:* `loop`, `repeat`, `again`, `songs`.

---

## 7. Sound: volumes, Speech, fades, key

**Two volumes and two mutes.** The item and the background each have their own. Hafiz: "why does the main slider controls the background volume?", and approved "each only its own" (W135). The background is never heard under an item that plays, also not when that item is muted. The one exception is an item with photos and no song. For a silent montage with music, use the video as a **display** and play songs under it (section 3).

**Speech** (key Q) is for the MC, a prayer or a speech while music plays.
- Both volumes go down to at most the **Speech sound limit** (Settings, starts at 20 %).
- If somebody makes it quieter during a speech, that is remembered for the next speech, for each of the two. "remember it to 10% but never go above 20% for speech".
- After the speech, both go back to where they were.
- An item that starts later begins at normal volume.
- It lowers the sound and doesn't stop it, because silence in a hall feels like a fault.

**Only one thing is heard at a time.** The old one fades out completely, and only then does the new one begin. "the music doesnt enter until finish with the first one faded appropriately". So no cross-fade of two songs.

**Fades** (Settings). There are seven, because each one feels right at a different length: Change item (3 s), Change song (1 s), Pause and Play (3 s), Timeline and Restart (0.3 s), Mute and Speech (0.5 s), Background (2 s), Display and photos (0.8 s). 0 means at once. The slider "All fades together" moves all of them in proportion. "Reset to default" puts the fades back. Hafiz asked for the list and for one slider for all when it is closed. There is no separate Fade out button, since every change already fades.

**Every song sounds about equally loud.** The software measures each file and evens it out, so the operator doesn't have to reach for the slider at every song. The file isn't changed.

**Key** is for singers. − and + make a song higher or lower, up to 6 steps, without changing its speed. It shows when "Show key for karaoke" is on in Settings. The song remembers its key.

*Code:* `player.js`, `loudness.js`, `key.js`, `bed.js`. *Tests:* `fades`, `speakers`, `loudness`, `settings`, `backgrounds`.

---

## 8. Background

**What it is for:** no silence and no empty screen. It plays before the first item, between items and after Pause. Hafiz: "a backup song that runs on loop once the selected is finished, essentially the background sound".

- It goes on from where it was, instead of beginning again each time.
- There can be several backgrounds, each beginning at an item of the tentative. For example quiet music during the meal, something else later.
- **Its switch looks different from every other switch**, bigger and with ▶ or ⏸ on its knob: "make it play shape or something so that its not confuse as any other toggle". **Don't replace it by a "Turn off" button**: "dont use the turn off button for background, keep our design for the play button for background".
- It says what it does or will do: on now, after this item, not after this item, muted, off.
- Its line is the wave of the song (W127), so it doesn't look like the main timeline.
- Its next-song button stands directly left of Play (W130). Its volume has the same size as the main one.
- An item can be set so that silence follows it instead of the background.
- **On the laptop** it is one row. The timeline and volume are always there: "the people handling it are the technical people, so i believe we dont need to hide the timeline or sound".
- **On the phone** it stands above the bottom bar and opens upwards, with the switch next to it.
- The small sign "Background 1" over the preview stays while it plays (W136), "because the background is currently playing".
- A background can also have photos or a video, so guests see something nicer than one picture. With songs, that video is silent. Without songs, its own sound is heard.

*Code:* `bed.js`, `screen.js`. *Tests:* `backgrounds`, `playlist`, `settings`.

---

## 9. Tentative and files

**Tabs: Tentative | Music, Videos, Photos.** One screen, no separate library. "having seperate screen makes it more confusing". The thin line after Tentative is there because the running order belongs to one event, and the library is shared by both.

**Tentative** is Hafiz's own word, chosen after "The day", "Program" and "Schedule".

**An item** can have several songs, or one video, or photos, plus a picture or display, a category, a planned time, a note, Start and End, its own fades and its own volume. Hafiz: "its either many songs or one video", "its 5 songs in one item. not five seperate item".

**Adding**
- **+ To tentative** opens an empty item. **+ Files** only puts files into the library.
- **+ on a file** opens a new item with that file in it. It doesn't add it at once: "it should not instantly add to the tentative. but rather open the + tentative, with the items in place". More files can be added with + from the other tabs before saving.
- **From media / From device:** + Song, + Video, + Picture and Replace ask where the file comes from, because people expected one and got the other.
- Files can also be dragged in from outside.
- **New files stand on top**, so nobody has to scroll. That counts until the next "Make this the default".

**Save, Cancel, x.** An open item has Save. Changes don't count before it. The x at the title closes it. The pencil starts changing, Done ends it.

**Undo** goes back step by step, not only once.

**The pencil on a file:** Rename (Name and Details), Replace, Delete.
- **Replace** keeps every place where the old file was used: both events, the backgrounds and the displays. It is for a placeholder that gets its real video, or a wrong song.
- **Details** is one free line for the artist, the version and so on: "maybe not artist field, but something thats more general".

**Placeholders** let the team build the tentative before the real files are there. They are marked so nobody forgets them.

**Categories** (Entrance, Video, Playlist and so on) come first in the row and then the time. The filter shows only categories that the open list has. New and Delete are only where a file gets its category, not in the filter: "maintain the create and delete category at the selection but not in the filter".

**A click on a file shows it. It doesn't play it.** "i want to click on the item, not on the play to preview".

**Files that aren't in the tentative are normal.** Never warn about them: "we will have many files that is not in the tentative to play … just in case for impromptu".

**Deleting.** A file deleted on another device is never deleted here without asking. This device asks: put it back, or delete it here too. The reason is that somebody else's mistake must not empty the projector laptop.

**Two events.** The menu at the title changes between akad and reception. Only the running order changes. What plays goes on. While locked, nobody can change the event, "when we lock, we cannot change the event".

**Default.** "Make this the default" saves the whole show as the one to come back to. "Reset to default" brings it back. Both are only on the laptop and ask for a second password, because a reset is "also destructive feature for the device that is presenting". A reset deletes no files.

*Code:* `edit.js`, `state.js`, `drag.js`, `logic.js`, `store.js`. *Tests:* `edit`, `files`, `lists`, `drag`, `events`, `default`, `erase`, `erased`, `touch`.

---

## 10. Devices and control

**One laptop has the projector.** Never two at once. When a second laptop opens it, the software asks first and closes it on the first one. A second laptop otherwise follows like a phone, and can take over with "Use this laptop". That is the backup.

**The projector sign at the top is yellow whenever the projector window isn't full screen**, and pressing it repairs that ("Put projector back", Hafiz's words). This also counts with one screen. It is a warning, so it may never be hidden to look tidy.

**The phone can do whatever the laptop can.** "when i said a phone, i mean the phone can do more than just pause, it can do whatever the pc can do". Exceptions, all wanted: only the laptop can lock and unlock, change who may control, press "Make this the default" or "Reset to default", and hold the projector.

**A phone without a laptop still works.** It plays by itself (This phone), so people can prepare and test at home. A phone that has followed the laptop doesn't change over by itself in the middle of the evening. Otherwise a press that was meant for the guests would play on the phone.

**A tablet gets the phone page**, also when it says it is a computer. The violinist reads from one.

**Lock for event.** Files and items can't be changed by accident. Playing, volumes, Speech, the key and the switches still work. Don't shorten its name: "dont shorthand that it loses meaning".

**Remote control.** A switch at the top for all, a switch for each device in Settings, and "New devices". When it is off, devices still see everything and can press nothing. It was called "Phone control", but tablets and laptops use it too.

**Names.** People can type a name when they sign in, so the laptop shows who is who. It is optional.

**One password for everybody**, only for the technical team. Wrong passwords make that device wait longer and longer.

**All devices are in sync.** When two people change different things, both changes stay. When they change the same thing, the later one counts.

*Code:* `relay.js`, `remote.js`, `own.js`, `phone.js`, `device.js`, `worker/room.js`, `worker/door.js`. *Tests:* `online`, `alone`, `follow`, `shown`, `worker`, `default`.

---

## 11. Internet, downloads, YouTube

**Two ways to play a file:** from the device, or streamed. For the event, the projector laptop has everything downloaded. Then the internet doesn't matter.

**No buttons for quality.** Hafiz: "This is not how people choose full quality or lower quality, they open something on full, and if its struggling and buffering then it auto switch to low quality with a small notice". So: full quality first, a lighter copy when it stops, the small sign **Weak internet**, and back to full when it is good again. "If its strong again, then back to full quality".

**Very big videos** (over 6 Mbps) stream as a lighter copy from the start, on every device that hasn't downloaded them. The device that adds the video makes that copy. As soon as the download is finished, the full file plays.

**What plays gets the internet first.** The next item loads only when there are seconds to spare. Earlier, both loaded at once, and it stopped on a good connection.

**Download all** goes through the files one after the other. If one fails, the rest carry on, and "Continue download" takes up where it stopped. "if it fail some, u can continue".

**Sync files automatically** (Settings, off at first, each device has its own). It is on for the projector laptop, and off for phones, because it would fill them.

**Offline files** also has: a folder of Google Drive, a USB stick (the files numbered in order, playable on any computer or TV) and the whole software as a zip that runs at `localhost:8722` on Windows. These are backups for backups.

**The backup plan** can be printed. It says what to do when something goes wrong. Keep it correct when you change a button's name or what it does. It is in `plan.js`, and "Something wrong?" uses the same text.

**YouTube** (in this version). In Music and Videos, the search also finds YouTube videos. Hafiz: the mockup looked right, but "it doesnt know how to play the video the same way our video would play in our web app". So a YouTube video behaves like one of our videos: Play, Pause, timeline, volume, fades, Speech, Display, Repeat and the preview. `tube.js` makes YouTube's player look like a normal video element to the player, so the player needs no special rules.
- It needs internet. YouTube may show an advertisement, and some videos aren't allowed outside YouTube. For important moments, use a real file.
- For the first 3 seconds YouTube shows its title. That can't be switched off. Don't cover YouTube's own signs, its rules forbid it.
- The key for the search is only in the server (`YOUTUBE_KEY`). No page, commit or message ever gets it. There are about 100 searches a day.
- It can't be a background or a display. In this version other devices saw only its thumbnail, and there was no download from YouTube.

*Code:* `net.js`, `small.js`, `store.js`, `keep-up.js`, `disk-worker.js`, `plan.js`, `tube.js`, `worker/tube.js`, `worker/worker.js`. *Tests:* `weak`, `line`, `struggle`, `download`, `keep-up`, `prepare`, `tube`, `tube-parts`.

---

## 12. Settings, look and words

**The gear has three tabs:** Settings first, then Checks, then Something wrong?. Hafiz chose this order. Inside Settings, the order is "in frequency and importance": what is used at the event comes first, what is set once comes last.

**Get the newest version** stands at the top of Settings, but only when there is one. A laptop never updates by itself, so nothing changes in the middle of an event. It says "Don’t update on the wedding day". A phone gets the new version when the page is opened again.

**Checks** says if the projector, sound, files, power, sleep and internet are ready. "Start from the top" there clears what was already played, after a rehearsal.

**Themes** (each device by itself): **Renjis mawar** (rose, first for everybody), **Dewan** (ivory, gold and dark wood), **Original**. They should feel like a walimatulurus and fit the venue. **Dewan is a surprise from Hafiz for others. Don't show it to anybody and don't make it the first one.** Themes only change the team's pages, never what guests see. All colours are variables in `css/theme.css`. A new colour must be a variable, or it will be wrong in two of the three themes.

**Rules for the screen, from Hafiz**
1. **No text that only explains or reassures.** Keep warnings, and things a person has to do. "do u also place these kind of messages across the page?" was a complaint. The one exception is the info sign at Speech sound limit, which Hafiz asked for.
2. **Thumbnails and icons stay.** "i like to keep having thumbnails and icons".
3. **No shortened words that lose their meaning.**
4. **The same thing looks and works the same everywhere.** A list is as wide as its button. Percent numbers stand beside their slider.
5. **Don't hide things to look simple.** Simple is good, "but the people handling it are the technical people".
6. **The top bar is for information**, not for buttons that people miss.
7. **Phone and laptop are the same software.** A change on one belongs on the other too.
8. **+ buttons aren't coloured.** "why do u make blue accent to the +".
9. **Things don't jump under a finger**, for example when a message appears.

*Code:* `drawers.js`, `theme.js`, `css/screen.css`, `css/theme.css`. *Tests:* `settings`, `screen`, `touch`.

---

## 13. Removed on purpose

These existed once, or were offered, and Hafiz decided against them. Don't bring them back without asking.

| Gone | Why |
|---|---|
| **Autoplay**, and the hand sign "wait for me" | "do u think we dont need autoplay at a wedding?" Every item waits for a person (W97). |
| The button **"Back to …"** after another item | "its confusing atm". Page Up on a clicker still does it. |
| A **Fade out** button | Every change already fades. |
| Buttons for **quality** | It changes by itself (section 11). |
| A tab for **Karaoke** | "music with category does the same". |
| A **separate media library** screen | It is now the tabs beside the tentative. |
| A tab or bar of its own for the **background** | Tried and taken back: "revert back to the simple background that we have, i realized it was sufficient" (W74). |
| The background **playing along with a muted video** | It was built for the montage and taken back the same day: "Can u revert the montage function that u did". A video as display does it better. |
| The notice "files **aren't in the tentative**" | Those files are there for impromptu wishes. |
| **Menus** for Repeat and Reset | One press each. |
| A **quick run** of a few seconds per item | A real rehearsal is better (W100, never built). |
| **Spotify** | Its rules don't allow mixing songs or pairing them with pictures. |
| YouTube only from its category **Music** | It would hide most real results, because uploaders choose the category (W141). |

---

## 14. Changes made after this document

The code is newer than this document, since 1 January 2027, 1:30 AM. What follows is listed so that nobody takes it out by mistake:

- "Return to Display on pause or stop" in Settings, Fades (`returnDisplay`).
- The switch Display / Video is for the preview only, also on This phone. That agrees with 2.1.
- The page decides between phone and laptop before it opens (`start.js`).
- YouTube: MP3 or MP4 from the + menu, pasted links, saving to files.
- The info at Speech sound limit is now a small tip.
- 1 January, morning (`ea9bc19`): on This phone the switch Display / Video is there at once. The laptop shows a still picture of a YouTube video instead of playing it a second time. A chosen YouTube song gives the speaker warning before it plays. A device that is view only reads "View the laptop".
- 1 January, morning (PR 5): the full screen has a bar with the switch, Pause and Next, and shows the whole list of songs. View only gets the switch without Pause and Next. A screen that an item fills by itself has no bar.
- 1 January (`822cbc0`): an item can keep the background music off, "No background music". Its sign is in the soft colours.
- 1 January (`d619a93`): the moment that a video shows in the open item can become its thumbnail.
- 1 January (`62d6200`): a press on the item that plays closes the preview of another one.
- 1 January (`e067880`): Settings say how far + and - move the volume, and < and > the timeline.

**2 January, after the event** (PR 11). Each of these answers something that went wrong, or was missing, at the real event:

- A video on a remote device runs in time with the song (`mirror.js`, `in-time.js`). A violinist read from a tablet, and it ran late.
- Every device opens the newest version. Only a laptop with its projector window open keeps its own (`newest.js`, `sw.js`).
- A second laptop is a remote device, except while somebody edits there. Lock, Projector, Reset and "Make this the default" also work from a remote device.
- Each laptop can have its own projector. The Remote control switches belong to each projector laptop.
- One show on two laptops: the second one plays along, and takes the lead when the projector's cable moves to it (`along.js`, `leads()` in `logic.js`). Run the tests `two-laptops` after every change to `along`, `guest`, `relay`, `link`, `player` or `room`.
- Display for guests can stay while a YouTube karaoke video plays.
- A projector without a click needs four settings of the browser, once per laptop: Settings, "Projector without a click".

`returnDisplay` and the first rules in section 3 meet each other. When you change one, check rules 6, 7 and 8 there.

---

## 15. For the code

Plain HTML, CSS and JavaScript, no framework. The files have comments that explain **why**, not only what. Read the comment above a line before you change it, because many odd-looking lines are there after a real fault.

**One Worker, one branch** (since 2 January 2027)

The only name is **Walimatulurus**. The address for people is https://showdesk.pages.dev for now. Later the app moves to walimatulurus.pages.dev, which shows a page with congratulations until Hafiz says that it can go.

| What | Its name |
|---|---|
| The Worker: pages, files, YouTube search, the room (`Room`: keeps the show, passes presses on) and the password door (`Door`) | `walimatulurus` |
| Its settings file | `wrangler.jsonc` |
| The storage for videos, photos and music | `walimatulurus-media` |
| The branch that counts | `main` |

- Before publishing, fetch `main` and merge it. Someone else may have published since. Merge the pull request first, and publish from the newest `main` with `npx wrangler deploy`. The steps are in `README.md`.
- Publishing cuts the connection of every device for a moment. Never do it during an event.
- Keep the room, the stored show, the door, the storage and the secrets.
- The room takes its rules from `public/js/logic.js`, so a new field of the show has to be written in one place only.
- Older open pages must keep working. Raise the version marks together: `v` of a change, `knows` of the saved show, and the relay's. They stop an older open page from overwriting a new field.
- `public/files.json` is made by the build. Don't edit it.
- The app's name stands once, in `public/js/logic.js` (`NAME`). What a browser keeps has no name of an app in it: the folder, the settings, the caches, the locks, the channel and the cookies. Don't rename these, because data hangs on them. After a rename a device looks empty, or the laptop can't reach its projector.
- A device that was used under the earlier name goes on in the folder it has (`homeName()` in `store.js`), moves its settings once (`earlier.js`), and its sign-in still counts (`earlier()` in `worker/worker.js`). Keep these three.
- An online room without a show takes only a whole one (`whole`). Otherwise one small change would become the whole show on every device.

**Where to look**

| File | What it does |
|---|---|
| `player.js` | The show itself: picture, sound, order. The heart. |
| `screen.js` | The one screen for laptop and phone. Draws, decides nothing about the guests. |
| `main.js` | What the laptop and the phone page share: presses, menus, lists. |
| `orders.js` | The list of every order that a button can send to the player. |
| `logic.js` | Pure rules for the show and for merging changes. |
| `edit.js` | Open items, files, adding and replacing. |
| `drawers.js` | Settings, Checks, Something wrong?, Offline files. |
| `link.js` / `remote.js` / `own.js` | How a page reaches the player: laptop window, phone over the internet, phone by itself. |

**Is it for guests or only for this device?** If it goes through `ctx.say(...)` or has `data-say`, it is an order to the player that guests see and hear. If it only changes a variable in `screen.js` or `localStorage`, it is for this device.

**Testing.** `npm test` for the rules, `npm run test:browser` for the screen and playing, `npm run test:online` for syncing. For a change of the screen only, run the groups that it touches. For playing, saving or syncing, run all. Hafiz: "No need to test minor issues". Groups that sometimes fail when many run at once: `ready`, `touch`, `moments`, `default`. Run them alone before you look for a fault.

**The live show**
- A press on the live page reaches the real projector laptop. Don't try things there while a laptop is open, and never on the day of an event.
- Never test Reset, Delete, Replace or Rename there.
- After publishing, every device gets the newest version at its next opening. Only a laptop with its projector window open keeps its own, until that window is closed or somebody presses "Get the newest version".
- For one or two minutes after publishing, a new visitor can get old and new files mixed. Opening the page again helps.
- Hafiz: "adress all the issues first then u publish". Publish once, not in parts.

**Never put in the repository:** passwords, keys, names of the family or staff, their photos and videos, or the technical address of the worker. The address for people is https://showdesk.pages.dev.

---

## 16. Before you build: questions to ask yourself

1. Does it change what **guests** see or hear, or only what **this device** shows? Say so in your answer to Hafiz.
2. Can one wrong press cut off what guests hear? Then it needs a second press.
3. Does something like it exist already? Look at section 2 first.
4. Did Hafiz remove it once? Look at section 13.
5. Does it work the same on the phone and on the laptop, and with "This phone"?
6. What happens with it while a video plays, while songs play, while paused, while the background plays, and while Display is on?
7. Does it still work while the show is locked, and without internet?
8. Does a word on the screen explain something that nobody asked? Take it out.
9. Does the backup plan (`plan.js`) still say the truth?

**How Hafiz likes to work:** collect the ideas first, and build only after a clear "go". Faults, and small changes that Hafiz asks for directly, can be done at once. Show a picture before a change of the screen. Give questions numbers. If something in this document isn't clear, ask Hafiz and don't guess.

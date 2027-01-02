# Walimatulurus

Plays the videos, songs and photos of an event in the planned order. A laptop runs the projector. Phones, tablets and a second laptop can follow along and control it. Once the files are on the laptop it also works without internet.

This repository is public. Keep names of people, passwords, keys, videos, songs and photos out of it.

## Names

The app is called **Walimatulurus**. Don't bring an earlier name back.

| What | Name |
| --- | --- |
| Address | `showdesk.pages.dev`, the Cloudflare Pages project `showdesk` |
| Online program | the Cloudflare Worker `walimatulurus`, with its rooms `Room` and `Door` |
| Videos, songs and photos | the Cloudflare R2 bucket `walimatulurus-media` |

What a browser keeps has no name of an app in it on purpose: the folder `show`, the settings `where` and `sound`, the copies `version` and `app-…`, the sign-in `signed_in`. So a new name of the app never costs a device its downloaded files. A device that was used under an earlier name goes on in the folder it has (`homeName` in `public/js/store.js`), and its sign-in still counts (`earlier` in `worker/worker.js`).

## Publish

Ask the owner first, every time. Publishing cuts the connection of every phone and laptop for a moment, at the latest 5 minutes later, so never do it during an event.

```
node scripts/files.mjs                            # after every change in public/: the list of files and their version
npx wrangler deploy                               # everything: the pages, the files, the room and the door
node scripts/address.mjs walimatulurus showdesk   # only when something in pages/ changed
```

The last one needs `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the environment. The scripts run on Linux or a Mac, and need the program `zip`.

These belong to the Worker. Set one with `npx wrangler secret put <name>`. Nobody can read it there again, so keep a copy in a safe place.

- `PASSWORD`: what the team types to sign in. `SESSION_KEY`: a long random text. Changing one of them signs everybody out.
- `YOUTUBE_KEY`: the YouTube search.
- `TUBE_CLOUD_URL` and `TUBE_CLOUD_KEY`: YouTube downloads through the helper in the cloud. `TUBE_DL_URL` and `TUBE_DL_KEY`: the same through a PC at home (`helper/PC_SETUP.md`).

## Try it and test it

- `npm start`: on this computer only. `npx wrangler dev`: with the online part as well. It needs a file `.dev.vars` with `PASSWORD` and `SESSION_KEY`. The online tests type `try it here`, so use that as the password there.
- `npm test`: without a browser, in less than a minute. `npm run test:browser` and `npm run test:online`: everything in a real browser, which needs Playwright and ffmpeg and takes long. After a small change, run only the file that belongs to it, such as `node --test test/files.test.mjs`.

## Where things are

- `public/`: the laptop (`index.html`), the projector (`guest.html`), the remote devices (`phone.html`) and what they share (`js/`).
- `worker/`: the sign-in, the files online, YouTube, and the room that keeps the show and passes presses on.
- `pages/` and `scripts/`: the address, and everything for publishing.
- `offline/`: the copy for a Windows laptop without internet. It becomes `offline.zip`. A laptop that has an earlier copy gets the new one by downloading it again, and its earlier folder is deleted. Then choose the USB stick there again: until that is done, the laptop goes on reading the earlier backup on the stick.
- `helper/`: the download helper for a PC at home.

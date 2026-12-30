# YouTube offline download helper (PC setup)

The app itself stays on Cloudflare. To turn a YouTube search result into a real offline MP4/MP3 in the app's library,
a small Python helper runs on a computer at home (`server.py`), exposed to Cloudflare with **Cloudflare Tunnel**.

Flow:

```
Phone / laptop (app on Cloudflare)
  -> GET /tube/save?id=VIDEO_ID            (same origin, needs the app's normal sign-in)
  -> Cloudflare Worker (worker/tube.js)     (holds TUBE_DL_URL and TUBE_DL_KEY privately)
  -> Cloudflare Tunnel -> home PC server.py (runs yt-dlp and streams the MP4 back)
  -> Browser saves it via state.addFiles()  (becomes a normal file in the library / offline files)
```

## 1. On the PC that stays on at home (Windows)

1. Install **Python 3** from https://www.python.org/downloads/ — during install tick **"Add python.exe to PATH"**.
2. Copy `server.py` and `start.bat` from this folder into a plain folder such as `C:\karaoke-helper\`
   (do **not** put them inside a Google Drive synced folder).
3. Edit `start.bat` and change `change-this-secret` to a password of your choice (e.g. `walimatulurus-dl-2026`).
4. Double-click `start.bat`. It installs/updates `yt-dlp` and prints that it is listening on `http://127.0.0.1:8080`.
   Keep this window open whenever you want downloads to work. Keep the PC awake (Windows Power settings: never sleep while plugged in).

### Quick 2-minute test tunnel (for trying it out)

If `cloudflared` is installed on the PC (`winget install Cloudflare.cloudflared`), open a second Command Prompt:

```
cloudflared tunnel --url http://localhost:8080
```

It prints an address like `https://random-words.trycloudflare.com`. Use that as `TUBE_DL_URL` below (the address changes each restart).

## 2. Permanent Cloudflare Tunnel (recommended, free)

1. In the **Cloudflare Zero Trust dashboard** go to **Networks -> Tunnels -> Add a tunnel -> Cloudflared**.
2. Name it `karaoke-helper`. Follow the on-screen Windows command to install and run the connector on your PC (choose "Service" so it starts with Windows). Click Next once it shows **Connected**.
3. Under **Public Hostname**, add:
   - Subdomain: `dl`
   - Domain: a domain already in your Cloudflare account (e.g. `yourdomain.com`)
   - Service: Type `HTTP`, URL `localhost:8080`
4. Save. The helper is now reachable at `https://dl.yourdomain.com` (HTTPS included).

## 3. Tell the Cloudflare Worker about the helper

Set two secrets on the Worker that serves your app (`wedding-show`, or `wedding-show-new` for the trial config).
Run these in the project folder on a computer where Wrangler is logged in:

```
npx wrangler secret put TUBE_DL_URL
```
(paste `https://dl.yourdomain.com` and press Enter — no trailing slash needed)

```
npx wrangler secret put TUBE_DL_KEY
```
(paste the same password you put in `DL_SECRET` in `start.bat`)

For the trial Worker add `--name wedding-show-new` (or `--config wrangler.trial.jsonc` when deploying):
`npx wrangler secret put TUBE_DL_URL --name wedding-show-new` and `npx wrangler secret put TUBE_DL_KEY --name wedding-show-new`.

Secrets apply automatically within seconds — no rebuild or redeploy needed. You can also add them in the dashboard under
**Workers & Pages -> your Worker -> Settings -> Variables and Secrets**.

## 4. Using it in the app

- Open the YouTube search tab (`Files` -> search -> `Search YouTube`), find a video.
- Tap the **download icon** next to `+` and `▶`.
- The button shows `…` for a few seconds while the PC gets the stream link, then `0%`..`99%` with a progress bar as bytes arrive.
- When it shows a **tick** and `· On this phone` / `· On this laptop` beside the channel name, the video is saved as a normal file (it also appears in your `Videos` library list).
- Pressing **▶** on that YouTube row from now on plays the **local downloaded file**, not YouTube — works offline,
  has no YouTube icons/ads, and plays through your normal player/Background player.

## Troubleshooting

- **"The download helper isn't set up yet" (503):** `TUBE_DL_URL` secret isn't set on the Worker serving the site.
- **"The download helper doesn't answer" (502):** `start.bat` isn't running on the PC, or the Cloudflare Tunnel connector is disconnected.
- **`unauthorized` (401):** the password in `start.bat` (`DL_SECRET`) doesn't match `TUBE_DL_KEY` on the Worker.
- **"extract failed ... Sign in to confirm you're not a bot":** YouTube blocked that internet IP. Restarting `start.bat` updates `yt-dlp` (fixes most cases). Home/residential internet IPs rarely get this compared to cloud servers.

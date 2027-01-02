# Walimatulurus — YouTube Download Helper Operations & Continuation Guide

This guide is self-contained. Anyone (a developer, an AI agent, or the project owner) can understand, run, debug, redeploy and extend the YouTube download helpers using **only this file, the public GitHub repo, and the dashboard logins held by the project owner**. You do **not** need access to any previous AI session, chat history, sandbox folder, or local notes.

**Status facts in this guide were verified on 2 January 2027 (UTC+8).** Before acting on anything time-sensitive (branches, secrets presence, tunnel connectivity), re-run the read-only checks in §10 — they take a few seconds.

---

## 1. Non-negotiable rules (read before running any command)

1. **Never publish or change Cloudflare without the project owner's fresh, explicit yes.**
   - Publishing a Worker cuts the connection of every connected phone/laptop for a moment (at the latest ~5 minutes later). Never publish while an event is running or someone is actively using the app.
   - Treat `wrangler secret put` and Render environment changes the same way: do them only after the owner says yes, and outside active event use. (`helper/PC_SETUP.md` notes Worker secret puts apply within seconds without a full code redeploy — they still change a live production setting.)
2. **Default branch is `main`. Start every new branch from `main`.**
   - Branch `soft` was deleted on 2 January 2027 (all of its commits were already in `main`). **Never recreate `soft` or branch from it.**
3. **Never publish to, configure, or delete retired/rollback Cloudflare resources.**
   - Before the rename, the app used older Worker, R2 bucket, and `*.pages.dev` names. Those old resources exist only as a rollback path until **7 January 2027**.
   - **Never** deploy to them, set secrets on them, point URLs at them, or delete them. Cleanup belongs to a separate authorized cleanup task after 7 January 2027, decided by the project owner.
   - Always pass `--name walimatulurus` (or run in a checkout of `main` whose only Wrangler config is `wrangler.jsonc`). On `main` there is only **`wrangler.jsonc`** — `wrangler.new.json` and `wrangler.trial.jsonc` no longer exist. Delete any untracked leftovers of those files before running Wrangler commands.
4. **The GitHub repo is PUBLIC.** Never commit or paste into issues/PRs/code comments:
   - Passwords, API keys, Cloudflare tokens, GitHub tokens, helper shared keys, `DL_SECRET`, `SESSION_KEY`, `PROXY_URL` (it contains proxy username + password), Cloudflare Tunnel tokens, or cookie values.
   - Names of people, private phone numbers, home Wi-Fi details, videos, or music files.
5. **Do not rename browser-storage or legacy-migration identifiers in the app.**
   - Browser storage has deliberately neutral names: folder `show`, settings `where` and `sound`, cookies `signed_in`, `device`, `name` (plus copies `version` and `app-…`). Downloaded files and existing sign-ins depend on them.
   - Keep `homeName()` in `public/js/store.js`, `public/js/earlier.js`, and `earlier()` in `worker/worker.js`.
6. **App display name lives in one place:** `NAME` in `public/js/logic.js`. Use `NAME` in code rather than repeating the app name string.

---

## 2. Current names and resource map

| What | Current value |
| --- | --- |
| GitHub repo (public) | `https://github.com/Zephiz/walimatulurus` |
| Main app branch (default) | `main` |
| Cloud helper branch (for Render) | `render-helper` (contains `Dockerfile` and `server.py` at root) — **leave branch name as is** |
| Cloudflare Worker (the whole app: pages, files, rooms, YouTube routes) | `walimatulurus` |
| Wrangler config on `main` | `wrangler.jsonc` (`name: "walimatulurus"`, entry `build/index.js`) |
| R2 media bucket | `walimatulurus-media` (binding `MEDIA`) |
| Pages project / live address (for now) | Pages project `showdesk` → `https://showdesk.pages.dev` (serves the Worker via Pages binding) |
| Future address (later, only when owner says so) | `walimatulurus.pages.dev` |
| Home-PC Cloudflare Tunnel (named tunnel) | `karaoke-helper`, public hostname `https://dl.robot360.dev` |
| Cloud download helper on Render | Render web service `walimatulurus-dl-helper` → `https://walimatulurus-dl-helper.onrender.com` (version `v12.3`) |

**Snapshot verified on 2 January 2027:**
- `main` (`8625f3d`) and live code are clean of old product names.
- Worker `walimatulurus` secrets present: `PASSWORD`, `SESSION_KEY`, `YOUTUBE_KEY`, `TUBE_CLOUD_URL`, `TUBE_CLOUD_KEY`.
- Worker `walimatulurus` secrets **absent**: `TUBE_DL_URL`, `TUBE_DL_KEY` (home-tunnel fallback is **not wired** on the new Worker right now).
- Render helper `https://walimatulurus-dl-helper.onrender.com/health` returned HTTP `200` (`ok:v12.3`).
- Home tunnel `https://dl.robot360.dev/health` returned **HTTP `530`, Cloudflare error `1033`** (tunnel connector not connected — the home PC or its `cloudflared` service is not running/connected).

---

## 3. THE BIG TRAP: there are TWO different `server.py` files on TWO branches

This is the single most common mistake a new person (or AI) makes:

| What you are editing | Branch | File path |
| --- | --- | --- |
| **Cloud Render helper** (`walimatulurus-dl-helper` on Render) | **`render-helper`** | **`server.py` at repository root** and **`Dockerfile` at repository root** |
| **Home-PC helper** (runs on a Windows PC behind Cloudflare Tunnel) | **`main`** | **`helper/server.py`**, **`helper/start.bat`**, **`helper/PC_SETUP.md`** |

- `main/helper/server.py` is the **home-PC** helper. Editing or pushing it does **nothing** to the Render cloud helper.
- `render-helper/server.py` is the **cloud** helper. It uses a residential proxy and converts to MP3/MP4 with ffmpeg.
- Both happen to read the shared key from the environment variable **`DL_SECRET`** — even though the Python variable inside `server.py` is named `API_SECRET` on both branches. Always remember: **the env var name is `DL_SECRET`.**

Also leave the `render-helper` GitHub branch itself alone (its name has no old product name). If you push to `render-helper` and the Render service has auto-deploy enabled, Render will rebuild and redeploy the helper automatically.

---

## 4. How a download works end to end

### 4.1 Request flow

```
Phone / laptop browser (signed in to https://showdesk.pages.dev)
  → GET /tube/save?id=<11-char-videoId>&audio=0|1[&avoid=p1,p2...]   (same origin)
  → Cloudflare Worker (walimatulurus, worker/worker.js + worker/tube.js)
       1. worker/worker.js checks sign-in/session (standard app door).
       2. Per-device permission gate: roomOf(env).youtubeAllowed(X-Laptop-Key, X-Device-Id).
          If the device is barred/disabled in Remote settings → 403.
          (Thumbnail requests /tube/<id>.jpg skip this gate.)
       3. worker/tube.js builds the ordered helper list `helpersFor(env)`:
            first:  TUBE_CLOUD_URL + TUBE_CLOUD_KEY   (Render cloud helper)
            then:   TUBE_DL_URL    + TUBE_DL_KEY      (home-PC tunnel helper, optional fallback)
          Skips unset/invalid URLs and deduplicates identical base URLs.
       4. For each configured helper in order:
            GET <base>/api/download?id=...&audio=0|1[&key=<helperKey>][&avoid=...]
          First-byte response timeout = 190 seconds PER helper.
          If helper returns non-200, reads JSON error/ports and tries next helper.
       5. On 200: streams body back to browser with helper's Content-Type / Content-Disposition
          and `Cache-Control: no-store`.
       6. If all helpers fail: returns HTTP 422 JSON `{ error, ports }` (NEVER 502 to browser,
          because Cloudflare replaces origin 502 pages with its own generic HTML page and hides
          the error text).
  → Browser `public/js/tubedl.js`:
       Shows progress `…` then `0%..99%` (or MB count when length unknown).
       Saves file into the app via `state.addFiles([file], { offline: true })`.
       On failure: records an item in `state.failures` with `tubeRetry.avoid` = union of
       prior avoid ports + `ports` returned by the helper. Pressing Retry / Download again
       sends `/tube/save` with those `avoid` ports.
```

### 4.2 Important query-parameter rules (`worker/tube.js`)

- `id`: must match `/^[\w-]{11}$/` (11-char YouTube ID). Bad IDs get `400`.
- `audio=1`: requests audio (Music tab); otherwise MP4 (Videos tab).
- `avoid`: comma-separated integers, accepted **only** in range **10000–19999**, max 60. These are residential-proxy ports to skip on retry (cloud helper feature).
- `Sec-Fetch-Site`: if this header is present and is not `same-origin`, Worker returns `403`. Plain `curl` does not send `Sec-Fetch-Site`, so `curl` tests work once signed in (browser DevTools requests from the app itself are `same-origin`).

### 4.3 Cross-origin browser direct-to-helper downloads do NOT go through app auth

The helpers themselves check `?key=<DL_SECRET>` if `DL_SECRET` is non-empty on the helper, and return `401` JSON `{"error":"unauthorized"}` on mismatch. If `DL_SECRET` is empty on a helper, **that helper accepts unauthenticated download requests from anyone who knows its URL** — always set a strong `DL_SECRET`.

---

## 5. Side-by-side comparison of the two helpers

| Feature | Cloud Render helper (`render-helper` branch) | Home-PC helper (`main` `helper/`) |
| --- | --- | --- |
| Deployed file(s) | `/Dockerfile` + `/server.py` on branch `render-helper` | `helper/server.py` + `helper/start.bat` on branch `main` |
| Runs on | Render web service `walimatulurus-dl-helper` (`https://walimatulurus-dl-helper.onrender.com`) | Windows PC (`http://127.0.0.1:8080`, bound to `127.0.0.1` only — not LAN-exposed) |
| Public reachability | Direct HTTPS on `*.onrender.com` | Only via Cloudflare Tunnel (`karaoke-helper` → `https://dl.robot360.dev`) |
| Outbound route to YouTube | Residential proxy in `PROXY_URL` (port-based sessions) | Home PC's direct residential internet IP |
| Shared secret env var | `DL_SECRET` (read into Python `API_SECRET`) | `DL_SECRET` (set in `start.bat`, default placeholder `change-this-secret` if unset) |
| Port | `PORT` env (Render injects `PORT` automatically; default 8080), `HOST=0.0.0.0` | `PORT` env (default `8080`), host hardcoded `127.0.0.1` |
| `/health` | Returns `ok:v12.3` (plain text, fast, **no proxy call**) | Returns `ok` (plain text, fast) |
| `/api/check` | Returns JSON `{ ok, version, proxy_set, exit_ip }`; requires `key` if `DL_SECRET` set; **makes a proxied request to ipify** (tiny proxy traffic) | Not implemented |
| `/api/download` | Full download to temp files + slices + ffmpeg mux/encode + `ffprobe` playback check | Uses `yt-dlp` extract then streams media URL chunks straight to response (no disk write) |
| MP4 output (`audio=0`) | Separate H.264 (`avc1`) video ≤ `MAX_HEIGHT` + `m4a` audio muxed with `ffmpeg -c copy -movflags +faststart` into `.mp4` (`video/mp4`). **`MAX_HEIGHT` default is `480`** (480p!) | Progressive MP4 `best[ext=mp4][height<=720]/best[ext=mp4]/best` (**up to 720p**) |
| Audio output (`audio=1`) | Downloaded audio re-encoded via ffmpeg `libmp3lame` to real `.mp3` at `MP3_BITRATE` (default **160k**), `audio/mpeg` | `bestaudio[ext=m4a]/bestaudio/best` streamed — usually `.m4a` (`audio/mp4`), not necessarily MP3 |
| `avoid` ports support | Yes (`10000–19999`), tries up to `MAX_IP_TRIES` proxy ports within budget | Ignores `avoid` (uses home IP directly) |
| Internal time budgets | `MP4_BUDGET_S` default `110`s, `MP3_BUDGET_S` default `150`s (kept under Worker's 190s first-byte timeout) | Stream timeout `(20, 60)`s for connect/read to YouTube |
| Failure HTTP codes | `400` bad id, `401` wrong key, `422` JSON `{ error: "Routes were busy or blocked for this one — press Download once more for a fresh attempt.", recent: [...last 3 attempts], ports: [...] }` | `400` bad id, `401` wrong key, `502` JSON `{ error: ... }` (Worker converts any non-200 from helper into a `422` with error text for the app) |
| Temp disk usage | Uses temp folders on Render disk (`TMP_BASE` under system temp); deletes on failure immediately, schedules delete after 10 min on success | None (in-memory stream) |
| Sleep / idle behavior | On Render free tier: **sleeps after 15 min idle**, ~1 minute to wake | Runs only when PC is on, not asleep, and `start.bat` window is open (or backgrounded) |

---

## 6. Secrets reference (names only — never paste values into docs or chat)

### 6.1 Worker secrets (set on Worker `walimatulurus`)

| Secret name | What it holds | Must match / notes |
| --- | --- | --- |
| `TUBE_CLOUD_URL` | Base URL of cloud helper | Currently `https://walimatulurus-dl-helper.onrender.com` (no trailing slash needed — code strips trailing slashes). **Set on `walimatulurus`.** |
| `TUBE_CLOUD_KEY` | Shared key sent as `?key=` to cloud helper | Must equal `DL_SECRET` on the Render helper service. **Set on `walimatulurus`.** |
| `TUBE_DL_URL` | Base URL of home-PC tunnel helper | `https://dl.robot360.dev` when using permanent tunnel (or `http://127.0.0.1:8080` only if Worker ran on the same machine — it does not). **Currently NOT set on `walimatulurus`.** |
| `TUBE_DL_KEY` | Shared key sent to home-PC helper | Must equal `DL_SECRET` in `start.bat` on home PC. **Currently NOT set on `walimatulurus`.** |
| `YOUTUBE_KEY` | YouTube Data API key | Used by `/tube` search/link lookup (`worker/tube.js`). Unrelated to helper key. Set. |
| `PASSWORD` / `SESSION_KEY` | App team sign-in password and session-signing key | Changing either signs out users. Do not touch for helper work. |

### 6.2 Render helper environment variables

Set in Render dashboard → service `walimatulurus-dl-helper` → **Environment**.

| Variable | Default | Purpose / caution |
| --- | --- | --- |
| `DL_SECRET` | `''` (empty = no key check!) | Shared secret for `/api/download` and `/api/check`. Set a long random value and put the same value in Worker `TUBE_CLOUD_KEY`. |
| `PROXY_URL` | `''` (no proxy) | Residential proxy URL including credentials (often `http://user:pass@host:823` or rotating session format). **Secret — never share or log raw.** Code's `clean_msg()` masks proxy user info in error strings. |
| `PROXY_COUNTRY` | `''` (proxy provider default) | Optional 2-letter country code if supported by proxy URL scheme. |
| `PROXY_STICKY` | `'1'` | When `'1'` and proxy port is `823`, enables sticky session handling in `make_proxy()`. Set `'0'` to disable that behavior. |
| `MAX_HEIGHT` | `'480'` | Max MP4 video height on cloud helper. Set `720` to request up to 720p — **increases proxy GB usage and time per download**. |
| `MP3_BITRATE` | `'160'` | ffmpeg `libmp3lame` bitrate (kbps) for MP3 output. |
| `MAX_IP_TRIES` | `'14'` | Max proxy route attempts per `/api/download` request. |
| `MP3_BUDGET_S` | `'150'` | Total MP3 attempt budget in seconds (leave headroom below Worker's 190s timeout). |
| `MP4_BUDGET_S` | `'110'` | Total MP4 attempt budget in seconds. |
| `HOST` / `PORT` | `0.0.0.0` / `8080` (`PORT` set by Render) | HTTP bind. Do not override `PORT` on Render unless you also reconfigure the service port there. |

Changing an environment variable on Render triggers a **Render redeploy** of the helper (helper unavailable briefly, ~1–2 minutes for Docker rebuild/restart). It does **not** deploy or restart the `walimatulurus` Cloudflare Worker and does **not** cut app WebSocket/room connections — but a download in flight at that moment will fail, so do it when nobody is downloading.

---

## 7. Runbook A — Cloud Render helper (`walimatulurus-dl-helper`)

### 7.1 How it is built and deployed

- Repo: `https://github.com/Zephiz/walimatulurus`, branch **`render-helper`**.
- Branch contents: `Dockerfile` (Python 3.12-slim + `ffmpeg` + `flask`, `requests`, `imageio-ffmpeg`, `curl-cffi`, `yt-dlp`) and `server.py` (`VERSION = 'v12.3'`).
- On Render it runs as a Docker web service (`CMD ["python", "server.py"]`, `ENV HOST=0.0.0.0`).
- To inspect or change Render service settings you need access to the owner's **Render dashboard** (or a Render API key from the owner — none is bundled in the repo or app). In Render dashboard open service `walimatulurus-dl-helper` and check:
  - **Branch** = `render-helper` (never change this without checking the branch actually exists on GitHub).
  - **Environment** = `Docker` (uses root `Dockerfile`), root directory = repo root `/`.
  - **Instance type / plan** = free vs paid (this determines whether the service sleeps).
  - **Auto-Deploy** = on or off (if on, pushing a commit to `render-helper` on GitHub deploys it automatically).

**Safe update workflow for cloud helper code:**
1. Get explicit approval from the project owner for the change.
2. Clone the repo and work on a branch from **`render-helper`** (not from `main` — `render-helper` has different root files and history layout).
3. Test locally before pushing if possible (see §7.2 local run note).
4. Push the branch, open a PR targeting **`render-helper`** on GitHub (or fast-forward `render-helper` only with owner's explicit yes). Merging/pushing to `render-helper` triggers a Render rebuild/redeploy if auto-deploy is on. Plan a ~1–2 minute window where helper downloads fail (app itself and room connections stay up).

### 7.2 Running and testing the cloud helper directly (no app involved)

Health check (public, no key, no proxy usage):
```bash
curl -i --max-time 120 https://walimatulurus-dl-helper.onrender.com/health
```
- Expect `HTTP/2 200` and body `ok:v12.3`.
- If the instance was asleep, the **first** request can hang ~40–90 seconds while Render wakes it — use `--max-time 120` so you don't give up during wake-up. If it times out, try once more; if it is still warming up, the second call usually answers.

Key check (without putting the secret into your shell history):
```bash
# Bash / zsh — prompts invisibly and keeps the key out of command history
read -rsp "Paste DL_SECRET for cloud helper: " HKEY; echo
curl -s --max-time 40 "https://walimatulurus-dl-helper.onrender.com/api/check?key=${HKEY}"; echo
unset HKEY
```
- Expected: `{"ok":true,"version":"v12.3","proxy_set":true,"exit_ip":"..."}` (an IP in a country supported by your proxy, not a Render datacenter IP).
- `401` → `DL_SECRET` on Render and the value you typed don't match (or you're checking the wrong service).
- `"proxy_set":false` → `PROXY_URL` is empty on Render; cloud downloads on datacenter IPs will hit YouTube bot blocks.

Full MP3 / MP4 download test into a temporary local folder (does not touch the app):
```bash
read -rsp "Paste DL_SECRET: " HKEY; echo
TMPD=$(mktemp -d)
# Pick a short, public, non-copyright-flagged test video ID (11 chars) you own or a YouTube test clip:
VID="VIDEO_ID_HERE"
curl -fL --max-time 180 -o "$TMPD/test.mp3" "https://walimatulurus-dl-helper.onrender.com/api/download?id=${VID}&audio=1&key=${HKEY}" \
  && ls -lh "$TMPD/test.mp3" && ffprobe -v error -show_entries format=format_name,duration -of default=nw=1 "$TMPD/test.mp3"
unset HKEY
rm -rf "$TMPD"
```
- If `curl -f` fails on HTTP 422, run the same URL without `-f` (and `-o` to a file) to read the JSON `error` and `ports` fields.
- Always delete local test media afterwards.

Running `render-helper` code locally (developer machine):
```bash
git clone https://github.com/Zephiz/walimatulurus.git
cd walimatulurus
git checkout render-helper
# Requires Python 3.12 + ffmpeg installed locally, plus pip packages:
pip install flask requests imageio-ffmpeg curl-cffi yt-dlp
# Run WITHOUT proxy (direct IP — may get bot blocks on cloud IPs, fine on home IP) or with PROXY_URL in env:
DL_SECRET=local-test-secret PORT=8080 python server.py
curl -s http://127.0.0.1:8080/health   # -> ok:v12.3
```

### 7.3 Why Render sleeps, the free-hours math, and the keep-awake timer fix

**Facts (Render free plan, per official Render pricing/free-tier docs):**
- Free web services **spin down after 15 minutes** with no inbound traffic and take about a minute to start again on the next request.
- Each workspace gets **750 free instance-hours per calendar month** shared by **all** free services in that workspace.
- A 30-day month has **720 hours**; a 31-day month has **744 hours**.

**Consequence if you keep it awake 24/7:**
- One always-awake free service fits inside 750h (720–744h used), **leaving only ~6 hours of margin in a 31-day month**.
- If any second free service runs in the same workspace (even part-time), or overlapping instances during redeploys add up, usage can exceed 750h. When the 750 free hours run out, **Render suspends free web services until the next month's reset** (or until a paid plan is activated).
- Also note: `/health` pings do **not** use `PROXY_URL` or cost proxy traffic — they only consume Render instance uptime.

**Does the app need keep-awake?**
- The helper's internal MP4 budget is `110s` (MP3 `150s`) *after* the HTTP request reaches Python. A cold Render start happens **before** `server.py` receives the request — if Render's cold start + extraction exceeds expectations, users see "didn't answer in time" on their first press and often succeed on a second press once the container is warm.
- Keeping it awake **around event windows** (rather than 24/7 all month) is the best compromise on the free plan. For truly zero-maintenance 24/7 downloads with no sleep, a paid Render instance (no spin-down, no 750h cap) removes the whole problem.

**Why the built-in keep-awake timer currently never runs (two independent reasons):**
1. `wrangler.jsonc` has `"triggers": { "crons": [] }` (no cron schedule configured).
2. `scripts/build.mjs` generates `build/index.js` whose default export is:
   ```js
   export default { fetch: (request, env, more) => worker.fetch(request, { ...env, ASSETS }, more) };
   ```
   That object has **no `scheduled` method**, so even if a Cron Trigger fired, Cloudflare would not call `worker.scheduled`.

Meanwhile `worker/worker.js` already contains the handler:
```js
async scheduled(event, env, ctx) { // keeps the cloud download helper from going to sleep when idle
  const base = String(env.TUBE_CLOUD_URL || '').trim().replace(/\/+$/, '');
  if (base) ctx.waitUntil(fetch(base + '/health', { signal: AbortSignal.timeout(25000) }).then(r => r.text()).catch(() => ''));
},
```

**Exact code change to enable the timer (ONLY after owner says yes — requires a Cloudflare publish):**
1. In `scripts/build.mjs`, change the generated default export line inside the template string to also forward `scheduled`:
   ```js
   export default {
     fetch: (request, env, more) => worker.fetch(request, { ...env, ASSETS }, more),
     scheduled: (event, env, ctx) => worker.scheduled(event, env, ctx),
   };
   ```
2. In `wrangler.jsonc`, set `triggers.crons` to a schedule, e.g.:
   - Every 10 minutes 24/7 (`"*/10 * * * *"`), or
   - **Event-hours-only** to save free hours — remember **Cloudflare Cron Triggers run in UTC**, not local Malaysia time (UTC+8). Example: keep awake from **08:00 to 24:00 Malaysia time = 00:00–16:00 UTC**:
     `"*/10 0-15 * * *"` — last ping is at 15:50 UTC (23:50 Malaysia time), and since Render sleeps after 15 idle minutes, it stays awake until ~00:05 Malaysia time and sleeps overnight.
   - To run only on specific weekdays in Malaysia time, shift the UTC day-of-week accordingly (Malaysia day `D` runs from `16:00 UTC` on `D-1` to `16:00 UTC` on `D`). Simpler: keep awake every day `00:00–16:00 UTC` (covers daytime events) and verify cron math with a cron converter in UTC.
3. Publish following §11 (`npx wrangler deploy` on `main` after merging the change), **only** with owner's explicit yes and when nobody is using the app.
4. Verify trigger is registered: `npx wrangler triggers list --name walimatulurus` (or `npx wrangler deployments list --name walimatulurus` / dashboard Workers → `walimatulurus` → Triggers). Also confirm the helper never sleeps past ~15 min during the scheduled window via Render Metrics.

Official docs links (plain links for reference inside this Markdown file):
- Render free plan: https://render.com/docs/free and https://render.com/pricing
- Cloudflare Cron Triggers: https://developers.cloudflare.com/workers/configuration/cron-triggers/

---

## 8. Runbook B — Home-PC helper + Permanent Cloudflare Tunnel

### 8.1 What it is

- Runs `helper/server.py` from `main` on a Windows PC connected to home internet.
- Exposed through a named Cloudflare Tunnel (`karaoke-helper`) at `https://dl.robot360.dev`, forwarding HTTP to `localhost:8080` on that PC.
- **No Render 750-hour cap and no Render sleep** — Cloudflare Tunnel itself is free and always available. The trade-off: **your PC must be on, not asleep, connected to internet, with `server.py` and `cloudflared` running.**

### 8.2 Initial setup on the Windows PC (or re-setup)

1. Install Python 3 from https://www.python.org/downloads/ — tick **"Add python.exe to PATH"**.
2. Create a plain folder **`C:\karaoke-helper\`** (do **not** put it inside a Google Drive synced folder — Google Drive file locks can interfere, and `PC_SETUP.md` warns against it).
3. Download fresh helper files from **`main`** (open PowerShell on the PC):
   ```powershell
   $dest = "C:\karaoke-helper"
   New-Item -ItemType Directory -Force -Path $dest | Out-Null
   $base = "https://raw.githubusercontent.com/Zephiz/walimatulurus/main/helper"
   foreach ($f in @("server.py", "start.bat", "PC_SETUP.md")) {
     Invoke-WebRequest "$base/$f" -OutFile "$dest\$f"
   }
   ```
4. Set a strong shared password in `start.bat`:
   - Open `C:\karaoke-helper\start.bat` in Notepad.
   - Edit the line `if "%DL_SECRET%"=="" set DL_SECRET=change-this-secret` so `change-this-secret` is replaced by a long random string you generate. Do not add trailing spaces after the password.
   - Remember this value: you will set the exact same value into Worker secret `TUBE_DL_KEY`.
5. Start the helper by double-clicking `start.bat`:
   - It runs `python -m pip install -U flask yt-dlp requests` (keep Python up to date this way when YouTube changes its bot checks), then opens a window titled `Walimatulurus YouTube download helper - keep this window open` and runs `python server.py` on `http://127.0.0.1:8080`.
   - Test on the PC itself (PowerShell): `curl.exe http://127.0.0.1:8080/health` → should print `ok`.
   - Keep the PC plugged in and prevent sleep on AC power (Admin Command Prompt):
     ```bat
     powercfg /change standby-timeout-ac 0
     powercfg /change hibernate-timeout-ac 0
     ```

### 8.3 Permanent Cloudflare Tunnel setup (`karaoke-helper` → `dl.robot360.dev`)

1. In **Cloudflare Zero Trust dashboard** → **Networks → Tunnels → Add a tunnel → Cloudflared**.
2. Name it `karaoke-helper`.
3. Follow the dashboard's Windows install command to install `cloudflared` as a **Windows Service** (choose **Service** so it starts automatically with Windows and survives reboots without keeping a terminal open). Click Next once dashboard shows **Connected**.
4. **Public Hostname**:
   - Subdomain: `dl`
   - Domain: `robot360.dev` (a domain in the owner's Cloudflare account)
   - Service: Type **`HTTP`**, URL **`localhost:8080`** (or `127.0.0.1:8080`)
5. Save. Test from outside the PC (your phone on mobile data, or `curl`):
   ```bash
   curl -i --max-time 20 https://dl.robot360.dev/health
   ```
   Expect `HTTP 200` and body `ok`.

### 8.4 Recovery checklist for the CURRENT tunnel outage (HTTP 530 / error 1033)

As of 2 January 2027 21:40 (UTC+8), `https://dl.robot360.dev/health` returned **HTTP 530 / error code 1033**, and `TUBE_DL_URL`/`TUBE_DL_KEY` are **not set** on Worker `walimatulurus`.

Error `1033` means **Cloudflare cannot reach the tunnel connector** (the `cloudflared` process isn't connected to Cloudflare). It is different from a helper crash.

Work through in order (all on the home PC unless noted):
1. **Is the PC on, logged in / running, and online?** (Windows Update reboots often close things.)
2. **Is `server.py` listening?** In PowerShell:
   ```powershell
   curl.exe http://127.0.0.1:8080/health
   ```
   - Prints `ok` → helper is running; skip to step 4.
   - Fails to connect → start it: run `C:\karaoke-helper\start.bat` (or step 3 below if you put it under Scheduled Tasks).
3. **Is `cloudflared` service running?** In **Admin PowerShell**:
   ```powershell
   Get-Service cloudflared
   Restart-Service cloudflared -Force
   Get-Service cloudflared
   ```
   Expect `Running`. If service doesn't exist, open Cloudflare Zero Trust → Networks → Tunnels → `karaoke-helper` → **Install connector** and run the Windows Service installer command shown there.
4. **Check tunnel health in Zero Trust dashboard:** Networks → Tunnels → `karaoke-helper` should show **Healthy / Connected** and Public Hostname `dl.robot360.dev` → `http://localhost:8080` (no typos like `https://` or wrong port).
5. **Test public health again** from outside the PC:
   `curl -i --max-time 20 https://dl.robot360.dev/health` → expect `200 ok`.
6. **Only after health is 200 AND with the owner's explicit yes:** wire it to Worker `walimatulurus`:
   ```bash
   npx wrangler secret put TUBE_DL_URL --name walimatulurus
   # when prompted, enter: https://dl.robot360.dev
   npx wrangler secret put TUBE_DL_KEY --name walimatulurus
   # when prompted, paste the exact DL_SECRET from start.bat
   ```
   (Can also be done in Cloudflare dashboard → Workers & Pages → `walimatulurus` → Settings → Variables and Secrets.)
7. **Confirm wiring** (names only, values are never displayed):
   `npx wrangler secret list --name walimatulurus` → should now include `TUBE_DL_URL` and `TUBE_DL_KEY` alongside `TUBE_CLOUD_URL` and `TUBE_CLOUD_KEY`.
8. With both `TUBE_CLOUD_*` and `TUBE_DL_*` set, Worker tries **Render cloud first** (`TUBE_CLOUD_URL`) and **falls back to home tunnel** (`TUBE_DL_URL`) automatically whenever Render fails or times out. (Order is hardcoded in `helpersFor` in `worker/tube.js` — see §4.)

### 8.5 Auto-starting home helper on boot (optional, recommended if home PC must run unattended)

If you want the home helper to start on boot without someone double-clicking `start.bat`, run this once in **Admin PowerShell** on that PC (starts 1 minute after boot, restarts if it fails, runs whether or not a user is interactively watching the window):

```powershell
$action  = New-ScheduledTaskAction -Execute "cmd.exe" -Argument '/c "C:\karaoke-helper\start.bat"' -WorkingDirectory "C:\karaoke-helper"
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT1M'
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 0) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "WalimatulurusYouTubeHelper" -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force
```

- Note: `-ExecutionTimeLimit (New-TimeSpan -Days 0)` sets 0 = unlimited run time in Task Scheduler. Verify after a reboot that `curl.exe http://127.0.0.1:8080/health` returns `ok` without anyone opening a window.
- Make sure `start.bat` does not open two copies on the same port — only run one of (Scheduled Task) OR (manual double-click), never both.

---

## 9. Updating home-PC `server.py` later

When `helper/server.py` on `main` changes (e.g. to fix a new YouTube block):
1. On the home PC, close the running `start.bat` window (or `Stop-ScheduledTask -TaskName "WalimatulurusYouTubeHelper"` if using the Scheduled Task above).
2. Download the new files from **`main`** (same PowerShell block as §8.2 step 3 — use `main`, never the deleted `soft`).
3. Re-open `start.bat` in Notepad and re-check `DL_SECRET` — downloading a fresh `start.bat` resets it to `change-this-secret` unless you set `DL_SECRET` via machine environment variables or re-edit the line! **Never leave `change-this-secret` as the live key.**
4. Start the helper again and re-test `http://127.0.0.1:8080/health` and a real download.

---

## 10. Read-only verification playbook (run these to get ground truth before touching anything)

These checks do not change Cloudflare, GitHub, or Render settings.

### 10.1 Git / branch state (no auth needed for a public repo)

```bash
git ls-remote --heads https://github.com/Zephiz/walimatulurus.git
# Or fetch and prune in an existing clone:
git remote set-url origin https://github.com/Zephiz/walimatulurus.git
git fetch --prune origin
git checkout main && git pull
```

### 10.2 Worker secrets present on `walimatulurus` (names only)

```bash
npx -y wrangler@4 secret list --name walimatulurus
```
(Or with Cloudflare API token in env: Cloudflare API `GET /accounts/{account_id}/workers/scripts/walimatulurus/secrets` returns names — secret values can never be read back by design.)

### 10.3 Helper health & tunnel health

```bash
curl -s -i --max-time 120 https://walimatulurus-dl-helper.onrender.com/health
curl -s -i --max-time 20  https://dl.robot360.dev/health
```
Record HTTP status, body, and `cf-ray` header if failing (useful for the owner / support).

### 10.4 Testing through the live app without pasting cookies anywhere (best method)

Use a browser you already signed into:
1. Open `https://showdesk.pages.dev` in Chrome/Edge and sign in with the team password.
2. Press **F12** → **Network** tab → tick **Preserve log**.
3. In the app, go to **Files / Music or Videos** and search a YouTube link (paste a YouTube URL into search and press Enter) or search by name, then click the **download icon** (`⬇`) next to `+` and `▶`.
4. In Network tab find `/tube/save?id=...`. Click it and check:
   - **Status Code**: `200` (working, streaming), `401` (session expired → sign in again), `403` (device not allowed by Remote settings, or cross-origin header), `422` (helper tried and failed — open **Response** tab to read the exact JSON `error` string!), `503` (no helper URL configured on Worker).

**Why DevTools Response tab matters:** the app hides some errors inside its UI failure list. Reading the raw JSON response of `/tube/save` gives the exact reason without guessing.

If you must use `curl` instead:
- Send `Sec-Fetch-Site: same-origin` header (or omit it — Worker rejects only when the header is present and not `same-origin`).
- You also need `Cookie: signed_in=<session cookie value>` and possibly device headers (`X-Device-Id`) depending on `remoteAcc` settings. Cookie values are session credentials — never paste them into tickets, docs, or AI prompts.

---

## 11. Developer workflow, repo rules and publishing on `main`

### 11.1 Branching rules

- Always clone/fetch fresh from `https://github.com/Zephiz/walimatulurus.git`.
- Start feature branches from **`main`**:
  ```bash
  git clone https://github.com/Zephiz/walimatulurus.git
  cd walimatulurus
  git remote set-url origin https://github.com/Zephiz/walimatulurus.git
  git fetch --prune origin
  git checkout main && git pull
  git checkout -b feature/<short-purpose>
  ```
- Never push straight to `main` or merge a PR without the project owner's explicit approval.
- Exception for helper cloud code: cloud helper code lives on branch **`render-helper`** (§3). Branch from `render-helper` for changes to `/server.py` or `/Dockerfile` of the Render helper.
- Branch `soft` is deleted — never recreate it. Branch `preview-prepare-early` is an unrelated UI branch (preview timeline/Loop/Repeat during playback) held for owner decision — do not merge it into helper work.

### 11.2 App-specific invariants (do not break these)

- **Worker is unified:** on `main` there is one Worker `walimatulurus` using `wrangler.jsonc` with Durable Objects `Room` and `Door` declared inside the same Worker (`wrangler.jsonc` has `migrations` `v1` with `new_sqlite_classes` for `Room` and `Door`).
  - **Never** remove `migrations` or add conflicting `migrations` to `wrangler.jsonc` — Durable Object class migration mistakes on a single unified Worker can break the room or fail deploys.
- **Browser storage names:** `show` folder, `where`/`sound` settings, `signed_in`/`device`/`name` cookies — keep exact names. Keep `homeName()`, `earlier.js`, `earlier()`.
- **App name constant:** use `NAME` from `public/js/logic.js`.
- **Room sync rules:** online room only accepts partial `edit` diffs when it already has a show; sending a whole show to an empty room requires `whole: true`. Diff format uses `v: 8`, `in` (run id), `parts` (map of part id → full part with id), `files`, `gone`, `noFiles`. Respect run-aware lookup (`show.parts` vs `show.others[run]` — open run can be `akad` while editing `reception`).
- **Show lock:** `state.edit(change)` (without second argument `true`) refuses edits while `show.lock` is true. Never pass `true` to sneak setting edits past a locked show.

### 11.3 Publishing the app to Cloudflare (requires owner's explicit yes each time)

From repo root on branch `main` (up to date with `origin/main`):

1. Confirm `git status` is clean and you are on the exact commit intended for release.
2. Run `node scripts/files.mjs` after any change in `public/` (README step; `scripts/build.mjs` also calls `files.mjs` and `pack.mjs`).
3. Publish everything (pages, files, room and door — one Worker):
   ```bash
   npx wrangler deploy
   ```
   - `wrangler.jsonc` has `build.command: "node scripts/build.mjs"` — Wrangler runs it before upload.
   - Needs login (`npx wrangler login`) OR `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in environment. Never put these values into files in the repo or `.git/config`.
4. Only when something in **`pages/`** changed, run:
   ```bash
   node scripts/address.mjs walimatulurus showdesk
   ```
   (Needs `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in environment; Linux/Mac + `zip` program required.)
5. After publishing, verify without assuming:
   - `https://showdesk.pages.dev/` returns sign-in gate (`401` when not signed in is expected) and the app loads when signed in.
   - In Worker dashboard / logs, check `walimatulurus` (not any retired Worker).

**Rollback-worker rule (repeat, important):** never deploy to, set secrets on, or delete retired pre-rename Workers, buckets or Pages projects. They remain untouched until cleanup after 7 January 2027 decided by the owner.

---

## 12. Troubleshooting matrix (symptom → real cause → exact fix)

| Symptom / code | Real meaning | First check | Fix |
| --- | --- | --- | --- |
| App shows **"The download helper isn’t set up yet"** (`503` JSON from Worker) | Neither `TUBE_CLOUD_URL` nor `TUBE_DL_URL` is set on the Worker serving the app | `npx wrangler secret list --name walimatulurus` (and confirm you are on Worker `walimatulurus`, not a retired Worker) | With owner's yes, set the URL + key secret pair(s) on `--name walimatulurus` (§6, §8.4) |
| App shows **"The download helper isn’t set up yet" (503)** in older text form | Same — `TUBE_DL_URL` not set on home-PC path | Same | Same |
| Response JSON **`{"error":"unauthorized"}`** (`401` from helper, passed through as `422` by Worker unless direct curl) | Worker's helper key does not equal helper's `DL_SECRET` | Check which helper failed (cloud vs tunnel). Worker passes wrong key → helper returns `401` text `{"error":"unauthorized"}`, Worker wraps as `error` string in `422` | Re-set `TUBE_CLOUD_KEY` (for Render `DL_SECRET`) or `TUBE_DL_KEY` (for home `start.bat` `DL_SECRET`) to exact matching string. Watch trailing spaces in `start.bat` and invisible newlines when pasting into dashboard |
| `https://dl.robot360.dev/health` → **HTTP `530` / error `1033`** | Cloudflare Tunnel connector `cloudflared` on home PC is **not connected** | PC powered on? `Get-Service cloudflared` in Admin PowerShell | Start/restart `cloudflared` service (`Restart-Service cloudflared -Force`); see §8.4 |
| `https://dl.robot360.dev/health` → **HTTP `502` / `503` (tunnel connected)** | `cloudflared` IS connected, but `server.py` is not listening on `localhost:8080` | On PC: `curl.exe http://127.0.0.1:8080/health` | Start `C:\karaoke-helper\start.bat` (check Python installed, port 8080 not taken by another process). Check Public Hostname service is `http://localhost:8080` (HTTP, not HTTPS) |
| Cloud helper `/health` times out on **first** request, works on second | Render free instance cold start (~40–90s) | Re-run `curl --max-time 120` | Expected on free tier without keep-awake. Warm it 1–2 min before a batch of downloads, enable event-window cron (§7.3), or use paid instance |
| App says **"didn’t answer in time"** on first download of session, succeeds on retry | Cold-start / slow proxy route exceeded first-byte wait (Worker waits 190s per helper; helper internal budget `110s` MP4 / `150s` MP3 — if helper is still starting up or proxy handshake stalls, user retries) | Read `/tube/save` Response in DevTools Network | Press Download once more (client retry button or re-press). If frequent even when warm, check proxy health via `/api/check` (§7.2) and Render logs |
| App fails with **"Routes were busy or blocked for this one — press Download once more for a fresh attempt."** (`422` from Render helper) | Cloud helper exhausted `MAX_IP_TRIES` proxy routes (ports `10000–19999`) within budget | Helper `/api/download` JSON `recent` field has last 3 failure reasons per attempt (read via direct curl test with key) | Press **Retry / Download again** — client automatically passes `avoid` ports collected from failures (`public/js/tubedl.js`). If persistent across many tries, proxy balance/provider is the issue, not code |
| App fails with **"extract failed: ... Sign in to confirm you're not a bot"** (home helper) | YouTube blocked the IP or current `yt-dlp` version | Direct `/api/download` on home helper via tunnel with key | Restart `start.bat` (it runs `pip install -U yt-dlp` first — updates extractor). Home residential IP blocks are rare; if persistent, update Python packages manually (`python -m pip install -U yt-dlp curl-cffi`) or use cloud helper |
| `/api/download` returns **403 from app Worker** | Per-device Remote control gate (`roomOf(env).youtubeAllowed(...)` — device is off or `allowed:false` in Remote settings, or missing device ID / laptop key), OR `Sec-Fetch-Site` cross-origin header | Check app's **Remote** panel: is this phone/device allowed and Remote turned on? Are you testing from browser on `https://showdesk.pages.dev` itself? | Enable device in Remote settings / turn Remote on for phone downloads, or run download from laptop. Do not bypass Worker gate with direct helper URL in production |
| **Download button does nothing / no request fires** | `public/js/tubedl.js` `downloadTube` returns early when `state.locked` (**show is locked**) OR another download job is running (`dlJobs.size` non-zero) | Is the show **Locked** for the event (`#lock` indicator / Settings lock)? Is another download still spinning (`…` or `%`)? | Unlock show with owner's go-ahead (requires confirmation dialog), or wait for the in-flight download to finish. **Important event-day note: locking the show for the event also blocks starting new YouTube downloads.** |
| Button says **"Sign in again, then press Download"** | Session expired or device signed out (`401` or redirect to sign-in HTML from `/tube/save`) | Check `/tube/save` status in DevTools | Sign in again with team password, then press Download |
| Helper works by `curl`, app says nothing happened after file download | File downloaded but `state.addFiles` failed on device (disk full / browser storage quota, or wrong file type) | App failure list message (`state.failures` reason: e.g. `"The file couldn’t be saved on this device."`), browser storage free space | Free disk space on phone/laptop. Check format matches expected (`type: 'song'` for audio, `'video'` for video — `tubedl.js` checks `show.files[realId].type`) |
| Changing `MAX_HEIGHT` or `DL_SECRET` on Render seems to break downloads briefly | Render redeploy in progress | Render dashboard Events tab | Wait 1–2 min for deploy to finish and `/health` to return `200` |

---

## 13. Decisions waiting on the project owner (do not decide alone)

As of 2 January 2027, these are deliberately left open for the owner to decide (owner said: "we will discuss the issue"):

1. **Primary helper strategy:**
   - Keep cloud Render helper as primary (`TUBE_CLOUD_URL` already set on `walimatulurus`) and/or
   - Reconnect and wire the home-PC permanent tunnel as fallback (`TUBE_DL_URL` + `TUBE_DL_KEY` on `walimatulurus` after `dl.robot360.dev` is healthy) or primary. Current code order always tries Render first and home tunnel second when both are set.
2. **If using Render free tier:** enable keep-awake cron (and at what schedule — 24/7 vs event/daytime hours only) vs leave sleeping and warm it manually vs upgrade the helper service to a paid Render instance so it never sleeps and no cron is needed.
3. **Render output quality / proxy cost:** leave `MAX_HEIGHT=480` default (cheaper residential proxy GB and faster downloads) vs raise to `720` (sharper video, more proxy GB and slower downloads). MP3 bitrate default `160` kbps.
4. **Home tunnel secrets on new Worker:** setting `TUBE_DL_URL` and `TUBE_DL_KEY` on `walimatulurus` only after owner says yes and tunnel health is `200`.

---

## 14. Quick cheat sheet (copy-paste reference)

```bash
# Repo (always main; never soft — soft is deleted)
git clone https://github.com/Zephiz/walimatulurus.git
cd walimatulurus && git checkout main && git pull

# Read-only checks
curl -s -i --max-time 120 https://walimatulurus-dl-helper.onrender.com/health
curl -s -i --max-time 20  https://dl.robot360.dev/health
npx -y wrangler@4 secret list --name walimatulurus

# Worker secret updates (ONLY after explicit owner yes, never on any other Worker)
npx wrangler secret put TUBE_CLOUD_URL --name walimatulurus   # https://walimatulurus-dl-helper.onrender.com
npx wrangler secret put TUBE_CLOUD_KEY --name walimatulurus   # = Render DL_SECRET
npx wrangler secret put TUBE_DL_URL    --name walimatulurus   # https://dl.robot360.dev (only when healthy)
npx wrangler secret put TUBE_DL_KEY    --name walimatulurus   # = home PC start.bat DL_SECRET

# App deploy (ONLY after explicit owner yes, when nobody is using the app)
node scripts/files.mjs
npx wrangler deploy
# Only if pages/ changed (needs CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN):
node scripts/address.mjs walimatulurus showdesk

# Windows home PC quick recovery (Admin PowerShell)
curl.exe http://127.0.0.1:8080/health
Restart-Service cloudflared -Force
Get-Service cloudflared
# Manual helper start if local health failed:
& "C:\karaoke-helper\start.bat"
```

---

### Document maintenance note

If you are someone continuing this work:
- Treat the dated facts in §2 and §8.4 as a snapshot. Re-run §10 first — another developer or the owner may have already reconnected the tunnel or set secrets.
- Keep this guide public-repo-safe: document secret **names** and **pairings**, never secret **values**.

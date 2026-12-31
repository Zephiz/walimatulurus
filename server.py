import os, re, uuid, time, shutil, subprocess, tempfile, threading, urllib.parse, concurrent.futures
from flask import Flask, jsonify, request, send_file
from yt_dlp import YoutubeDL
import imageio_ffmpeg
from curl_cffi import requests as creq

app = Flask(__name__)
API_SECRET = os.environ.get('DL_SECRET', '')
TMP_BASE = tempfile.gettempdir()
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
ANSI = re.compile(r'\x1b\[[0-9;]*m')
VERSION = 'v9.2'
MAX_TRIES = int(os.environ.get('MAX_IP_TRIES', '5'))
TOTAL_BUDGET_S = int(os.environ.get('TOTAL_BUDGET_S', '95'))
MAX_HEIGHT = int(os.environ.get('MAX_HEIGHT', '720'))
SLICES = int(os.environ.get('DL_SLICES', '8'))


def clean_msg(e, limit=200):
    s = ANSI.sub('', str(e)).replace('\x1b', '')
    pu = os.environ.get('PROXY_URL', '')
    if pu:
        parts = urllib.parse.urlsplit(pu)
        if parts.password:
            s = s.replace(parts.password, '***')
        if parts.username:
            s = s.replace(parts.username, '***')
    return s.replace('ERROR: ', '').strip()[:limit]


@app.errorhandler(Exception)
def on_error(e):
    return jsonify(error=clean_msg(e)), 422


def make_proxy():
    """Fresh sticky residential proxy for ONE download (same sessid = same exit IP across all range slices)."""
    raw = os.environ.get('PROXY_URL', '').strip()
    if not raw:
        return None
    parts = urllib.parse.urlsplit(raw)
    user = parts.username or ''
    pw = parts.password or ''
    country = os.environ.get('PROXY_COUNTRY', '').strip().lower()
    if country and '__cr.' not in user:
        user = f'{user}__cr.{country}'
    port = parts.port
    if port == 823 and os.environ.get('PROXY_STICKY', '1') != '0':
        user = f'{user}__sessid.{uuid.uuid4().hex[:14]}'
    netloc = (user + (':' + pw if pw else '')) + '@' + parts.hostname + (f':{port}' if port else '')
    return urllib.parse.urlunsplit((parts.scheme or 'http', netloc, '', '', ''))


def px_dict(proxy):
    return {'http': proxy, 'https': proxy} if proxy else None


def get_total_size(url, proxy):
    r = creq.get(url, headers={'Range': 'bytes=0-0'}, impersonate='chrome', stream=True, timeout=15, proxies=px_dict(proxy))
    cr = r.headers.get('Content-Range') or ''
    r.close()
    if '/' in cr and cr.split('/')[-1].isdigit():
        return int(cr.split('/')[-1])
    return 0


def dl_slices(url, proxy, dest, slices=SLICES, deadline=None):
    """Downloads file in N parallel Range slices via ONE sticky proxy IP, resuming each slice on failure."""
    total = get_total_size(url, proxy)
    if not total or total < 20_000:
        raise RuntimeError('could not get file size')
    parts_dir = dest + '_parts'
    os.makedirs(parts_dir, exist_ok=True)
    step = (total + slices - 1) // slices
    bounds = [(k, k * step, min(total - 1, (k + 1) * step - 1)) for k in range(slices)]
    bounds = [(k, s, e) for k, s, e in bounds if s <= e]

    def fetch(bounds_item):
        k, s, e = bounds_item
        path = os.path.join(parts_dir, f'p{k}')
        want = e - s + 1
        last = 'no response'
        for _ in range(5):
            if deadline and time.time() > deadline:
                raise RuntimeError('deadline reached')
            try:
                have = os.path.getsize(path) if os.path.exists(path) else 0
                if have >= want:
                    if have == want: return k, path
                    os.remove(path); have = 0
                start_at = s + have
                rr = creq.get(url, headers={'Range': f'bytes={start_at}-{e}'}, impersonate='chrome', stream=True, timeout=25, proxies=px_dict(proxy))
                cr = rr.headers.get('Content-Range') or ''
                last = f'HTTP {rr.status_code} cr={cr[:28]}'
                if rr.status_code != 206:
                    rr.close(); time.sleep(0.6); continue
                # Verify Content-Range starts exactly at start_at
                if cr.startswith('bytes ') and '-' in cr[6:]:
                    got_start = cr[6:].split('-')[0].strip()
                    if got_start.isdigit() and int(got_start) != start_at:
                        rr.close(); last = f'bad cr {cr[:30]}'; time.sleep(0.5); continue
                with open(path, 'ab' if have else 'wb') as f:
                    for ch in rr.iter_content(65536):
                        room = want - have
                        if room <= 0: break
                        piece = ch[:room]
                        f.write(piece); have += len(piece)
                        if have >= want or (deadline and time.time() > deadline):
                            break
                rr.close()
                if have == want:
                    return k, path
            except Exception as ex:
                last = clean_msg(ex, 60)
                time.sleep(0.5)
        have_now = os.path.getsize(path) if os.path.exists(path) else 0
        raise RuntimeError(f'part {k} incomplete ({have_now}/{want}; {last})')

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(bounds)) as ex:
        futs = [ex.submit(fetch, b) for b in bounds]
        results = [f.result() for f in futs]

    results.sort(key=lambda x: x[0])
    with open(dest, 'wb') as out:
        for _, p in results:
            with open(p, 'rb') as f:
                shutil.copyfileobj(f, out)
    shutil.rmtree(parts_dir, ignore_errors=True)
    if os.path.getsize(dest) != total:
        raise RuntimeError('assembled size mismatch')
    return total


def pick_plan(formats, audio_only):
    def sz(f):
        return f.get('filesize') or f.get('filesize_approx') or 0

    if audio_only:
        auds = [f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none') and f.get('ext') == 'm4a']
        auds.sort(key=lambda f: f.get('abr') or 0, reverse=True)
        return [[a] for a in auds[:4]]

    vids = [f for f in formats if f.get('ext') == 'mp4' and f.get('vcodec', '').startswith('avc1') and f.get('acodec') in (None, 'none') and (f.get('height') or 999) <= MAX_HEIGHT and (sz(f) == 0 or sz(f) > 500_000)]
    vids.sort(key=lambda f: (1 if sz(f) > 500_000 else 0, f.get('height') or 0), reverse=True)
    auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec', '').startswith('mp4a') and f.get('ext') == 'm4a'], key=lambda f: f.get('abr') or 0, reverse=True)
    return [[v, auds[0]] for v in vids[:4]] if auds else []


def run_ff(cmd, secs):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=secs)
    if p.returncode != 0:
        raise RuntimeError('ffmpeg: ' + ((p.stderr or p.stdout or 'failed').strip()[-160:]))

@app.route('/health')
def health():
    return f'ok:{VERSION}'


@app.route('/api/check')
def check():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    pu = make_proxy()
    exit_ip = None
    try:
        r = creq.get('https://api.ipify.org?format=json', timeout=15, proxies=px_dict(pu))
        exit_ip = r.json().get('ip') if r.status_code == 200 else f'HTTP {r.status_code}'
    except Exception as e:
        exit_ip = clean_msg(e, 80)
    return jsonify(ok=True, version=VERSION, proxy_set=bool(os.environ.get('PROXY_URL')), exit_ip=exit_ip)


@app.route('/api/download')
def download():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    vid = request.args.get('id', '').strip()
    audio_only = request.args.get('audio') == '1'
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', vid):
        return jsonify(error='invalid video id'), 400

    start = time.time()
    deadline = start + TOTAL_BUDGET_S
    watch = 'https://www.youtube.com/watch?v=' + vid
    errors = []

    # Gentle sequential IP attempts: never parallel extract_info bursts (triggers YouTube rate limits)
    for attempt in range(MAX_TRIES):
        if time.time() > deadline - 25:
            break
        proxy = make_proxy()
        folder = os.path.join(TMP_BASE, 'wedding_dl_' + uuid.uuid4().hex)
        os.makedirs(folder, exist_ok=True)
        try:
            meta_opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'socket_timeout': 18, 'retries': 0}
            if proxy:
                meta_opts['proxy'] = proxy
            with YoutubeDL(meta_opts) as ydl:
                info = ydl.extract_info(watch, download=False)

            title = info.get('title') or vid
            plans = pick_plan(info.get('formats') or [], audio_only)
            if not plans:
                raise RuntimeError('no suitable formats listed')

            chosen = None
            for plan in plans[:3]:
                try:
                    if audio_only:
                        sz0 = get_total_size(plan[0]['url'], proxy)
                        if sz0 > 300_000:
                            chosen = plan; break
                    else:
                        szv = get_total_size(plan[0]['url'], proxy)
                        sza = get_total_size(plan[1]['url'], proxy)
                        if szv > 500_000 and sza > 300_000:
                            chosen = plan; break
                except Exception:
                    continue
            if not chosen:
                raise RuntimeError('stream URLs unreachable on this IP')

            if audio_only:
                src = os.path.join(folder, 'src_audio')
                # 4 slices for audio is plenty (audio is small)
                dl_slices(chosen[0]['url'], proxy, src, slices=min(SLICES, 4), deadline=deadline)
                out = os.path.join(folder, 'out.mp3')
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', src, '-vn', '-codec:a', 'libmp3lame', '-b:a', os.environ.get('MP3_BITRATE', '192') + 'k', out], 35)
            else:
                vp, ap = os.path.join(folder, 'v.mp4'), os.path.join(folder, 'a.m4a')
                # Video and audio slices downloaded together via ThreadPoolExecutor
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex2:
                    fv = ex2.submit(dl_slices, chosen[0]['url'], proxy, vp, SLICES, deadline)
                    fa = ex2.submit(dl_slices, chosen[1]['url'], proxy, ap, max(3, SLICES // 2), deadline)
                    fv.result(); fa.result()
                out = os.path.join(folder, 'out.mp4')
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', vp, '-i', ap, '-c', 'copy', '-movflags', '+faststart', out], 40)

            if not os.path.isfile(out) or os.path.getsize(out) < 50_000:
                raise RuntimeError('output file empty')

            ext = '.mp3' if audio_only else '.mp4'
            clean = re.sub(r'[^\w\s\-\(\)\[\]&.,]', '', title).strip() or vid
            filename = clean[:90] + ext
            ascii_name = re.sub(r'[^\x20-\x7e]', '', filename).replace('"', '') or (vid + ext)
            ctype = 'audio/mpeg' if audio_only else 'video/mp4'
            _t = threading.Timer(600, lambda p=folder: shutil.rmtree(p, ignore_errors=True))
            _t.daemon = True; _t.start()

            resp = send_file(out, mimetype=ctype, as_attachment=False, conditional=False)
            resp.headers['Content-Length'] = str(os.path.getsize(out))
            resp.headers['Content-Disposition'] = 'attachment; filename="' + ascii_name + '"; filename*=UTF-8\'\'' + urllib.parse.quote(filename)
            resp.headers['Access-Control-Allow-Origin'] = '*'
            resp.headers['Cache-Control'] = 'no-store'
            return resp

        except Exception as e:
            errors.append(f'a{attempt+1}:{time.time()-start:.0f}s:{clean_msg(e, 120)}')
            shutil.rmtree(folder, ignore_errors=True)
            time.sleep(1.5)  # gentle spacing so YouTube never sees a burst
            continue

    msg = errors[-1] if errors else 'network busy'
    return jsonify(error='Couldn’t fetch this one cleanly right now. Please press Download once more to try fresh routes.', errors=errors[:8]), 422


if __name__ == '__main__':
    app.run(host=os.environ.get('HOST', '0.0.0.0'), port=int(os.environ.get('PORT', 8080)), threaded=True)

import os, re, uuid, time, math, json, shutil, subprocess, tempfile, threading, urllib.parse, concurrent.futures
from flask import Flask, jsonify, request, send_file
from yt_dlp import YoutubeDL
from curl_cffi import requests as creq

app = Flask(__name__)
API_SECRET = os.environ.get('DL_SECRET', '')
TMP_BASE = tempfile.gettempdir()
FFMPEG = shutil.which('ffmpeg') or __import__('imageio_ffmpeg').get_ffmpeg_exe()
FFPROBE = shutil.which('ffprobe') or FFMPEG
ANSI = re.compile(r'\x1b\[[0-9;]*m')
VERSION = 'v12.3'
MAX_HEIGHT = int(os.environ.get('MAX_HEIGHT', '480'))
MP3_BITRATE = os.environ.get('MP3_BITRATE', '160')
MAX_TRIES = int(os.environ.get('MAX_IP_TRIES', '14'))


def clean_msg(e, limit=220):
    s = ANSI.sub('', str(e)).replace('\x1b', '')
    pu = os.environ.get('PROXY_URL', '')
    if pu:
        parts = urllib.parse.urlsplit(pu)
        if parts.password:
            s = s.replace(parts.password, '***')
        if parts.username:
            s = s.replace(parts.username, '***')
    s = s.replace(os.path.basename(FFMPEG), 'ffmpeg')
    return s.replace('ERROR: ', '').strip()[:limit]


@app.errorhandler(Exception)
def on_error(e):
    return jsonify(error=clean_msg(e)), 422


def run_ff(cmd, secs):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=secs)
    if p.returncode != 0:
        raise RuntimeError('ffmpeg: ' + ((p.stderr or p.stdout or 'failed').strip()[-160:]))


def probe_ok_file(path, audio_only):
    """Real ffprobe JSON validation: duration > 2s and expected codecs present."""
    try:
        p = subprocess.run([FFPROBE, '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name', '-of', 'json', path], capture_output=True, text=True, timeout=15)
        if p.returncode != 0:
            return False
        d = json.loads(p.stdout or '{}')
        dur = float(d.get('format', {}).get('duration') or 0)
        streams = d.get('streams') or []
        if dur < 2:
            return False
        if audio_only:
            return any(s.get('codec_name') == 'mp3' for s in streams)
        return any(s.get('codec_type') == 'video' for s in streams) and any(s.get('codec_type') == 'audio' for s in streams)
    except Exception:
        return False


def make_proxy(avoid=None):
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
    # Port-based sticky session on 10000-19999 is DataImpulse's primary sticky mechanism
    if port == 823 and os.environ.get('PROXY_STICKY', '1') != '0':
        avoid = avoid or set()
        for _ in range(60):
            port = __import__('random').randint(10000, 19999)
            if port not in avoid:
                break
    netloc = (user + (':' + pw if pw else '')) + '@' + parts.hostname + (f':{port}' if port else '')
    return urllib.parse.urlunsplit((parts.scheme or 'http', netloc, '', '', ''))


def px_dict(proxy):
    return {'http': proxy, 'https': proxy} if proxy else None


def exact_size(url, proxy):
    try:
        r = creq.get(url, headers={'Range': 'bytes=0-1023'}, impersonate='chrome', stream=True, timeout=12, proxies=px_dict(proxy))
        cr = r.headers.get('Content-Range') or ''
        cl = r.headers.get('Content-Length') or ''
        st = r.status_code
        r.close()
        if st == 206 and '/' in cr and cr.split('/')[-1].isdigit():
            n = int(cr.split('/')[-1])
            if n > 0: return n
        if st == 200 and cl.isdigit() and int(cl) > 1000:
            return int(cl)
    except Exception:
        pass
    return 0


def dl_slices(url, proxy, dest, deadline, slice_target=4_000_000, tries=2):
    """Fixed Range slices, each written fresh ('wb') with at most 2 tries on this route before failing fast."""
    total = exact_size(url, proxy)
    if total < 20_000:
        raise RuntimeError('no exact stream size')
    parts_dir = dest + '_parts'
    os.makedirs(parts_dir, exist_ok=True)
    n = max(2, min(10, math.ceil(total / slice_target)))
    step = (total + n - 1) // n
    bounds = [(k, k * step, min(total - 1, (k + 1) * step - 1)) for k in range(n)]
    bounds = [(k, s, e) for k, s, e in bounds if s <= e]

    def fetch(b_item):
        k, s, e = b_item
        path = os.path.join(parts_dir, f'p{k}')
        want = e - s + 1
        last = 'no response'
        for _ in range(tries):
            if time.time() > deadline:
                raise RuntimeError('route time cap reached')
            try:
                rr = creq.get(url, headers={'Range': f'bytes={s}-{e}'}, impersonate='chrome', stream=True, timeout=(10, 14), proxies=px_dict(proxy))
                last = f'HTTP {rr.status_code}'
                if rr.status_code != 206:
                    rr.close(); time.sleep(0.5); continue
                got = 0
                with open(path, 'wb') as f:
                    for ch in rr.iter_content(65536):
                        room = want - got
                        if room <= 0: break
                        piece = ch[:room]
                        f.write(piece); got += len(piece)
                        if got >= want or time.time() > deadline:
                            break
                rr.close()
                if got == want:
                    return k, path
                last = f'short {got}/{want}'
            except Exception as ex:
                last = clean_msg(ex, 45)
            time.sleep(0.4)
        raise RuntimeError(f'slice {k}: {last}')

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(bounds)) as ex:
        results = list(ex.map(fetch, bounds))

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
    if audio_only:
        auds = [f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none') and f.get('ext') == 'm4a']
        auds.sort(key=lambda f: f.get('abr') or 0, reverse=True)
        return [[a] for a in auds[:3]]

    def sz(f):
        return f.get('filesize') or f.get('filesize_approx') or 0

    vids = [f for f in formats if f.get('ext') == 'mp4' and f.get('vcodec', '').startswith('avc1') and f.get('acodec') in (None, 'none') and (f.get('height') or 999) <= MAX_HEIGHT]
    vids.sort(key=lambda f: (1 if (sz(f) == 0 or sz(f) > 500_000) else 0, f.get('height') or 0), reverse=True)
    vids = [v for v in vids if sz(v) >= 500_000] or vids
    auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec', '').startswith('mp4a') and f.get('ext') == 'm4a'], key=lambda f: f.get('abr') or 0, reverse=True)
    return [[v, auds[0]] for v in vids[:3]] if auds else []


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
    budget = int(os.environ.get('MP3_BUDGET_S' if audio_only else 'MP4_BUDGET_S', '150' if audio_only else '110'))
    deadline = start + budget
    watch = 'https://www.youtube.com/watch?v=' + vid
    errors = []
    avoid_ports = {int(p.strip()) for p in request.args.get('avoid', '').split(',') if p.strip().isdigit() and 10000 <= int(p.strip()) <= 19999}
    used_ports = set()

    for attempt in range(MAX_TRIES):
        reserve = 45 if audio_only else 20
        if time.time() > deadline - reserve:
            break
        proxy = make_proxy(avoid_ports)
        if proxy:
            try:
                pp = urllib.parse.urlsplit(proxy).port
                if pp:
                    used_ports.add(pp); avoid_ports.add(pp)
            except Exception:
                pass
        folder = os.path.join(TMP_BASE, 'wedding_dl_' + uuid.uuid4().hex)
        os.makedirs(folder, exist_ok=True)
        dl_cap = min(deadline - (45 if audio_only else 16), time.time() + (24 if audio_only else 36))
        try:
            meta_opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'socket_timeout': 16, 'retries': 0}
            if proxy:
                meta_opts['proxy'] = proxy
            with YoutubeDL(meta_opts) as ydl:
                info = ydl.extract_info(watch, download=False)

            title = info.get('title') or vid
            plans = pick_plan(info.get('formats') or [], audio_only)
            if not plans:
                raise RuntimeError('no suitable formats listed')

            chosen = None
            for plan in plans[:2]:
                if time.time() > dl_cap - 8:
                    break
                if audio_only:
                    if exact_size(plan[0]['url'], proxy) > 100_000:
                        chosen = plan; break
                else:
                    if exact_size(plan[0]['url'], proxy) > 200_000 and exact_size(plan[1]['url'], proxy) > 100_000:
                        chosen = plan; break
            if not chosen:
                raise RuntimeError('streams unreachable on route')

            if audio_only:
                src = os.path.join(folder, 'src_audio')
                dl_slices(chosen[0]['url'], proxy, src, dl_cap, slice_target=1_300_000, tries=2)
                out = os.path.join(folder, 'out.mp3')
                enc_secs = min(85, max(15, int(deadline - time.time()) + 12))
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', src, '-vn', '-codec:a', 'libmp3lame', '-b:a', MP3_BITRATE + 'k', out], enc_secs)
            else:
                vp, ap = os.path.join(folder, 'v.mp4'), os.path.join(folder, 'a.m4a')
                dl_slices(chosen[0]['url'], proxy, vp, dl_cap)
                dl_slices(chosen[1]['url'], proxy, ap, min(deadline - 12, time.time() + 20))
                out = os.path.join(folder, 'out.mp4')
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', vp, '-i', ap, '-c', 'copy', '-movflags', '+faststart', out], 25)

            if not probe_ok_file(out, audio_only):
                raise RuntimeError('output failed playback check')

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
            errors.append(f'a{attempt+1}:{time.time()-start:.0f}s:{clean_msg(e, 140)}')
            shutil.rmtree(folder, ignore_errors=True)
            time.sleep(1.2)
            continue

    msg = 'Routes were busy or blocked for this one — press Download once more for a fresh attempt.'
    return jsonify(error=msg, recent=errors[-3:], ports=sorted(used_ports)), 422


if __name__ == '__main__':
    app.run(host=os.environ.get('HOST', '0.0.0.0'), port=int(os.environ.get('PORT', 8080)), threaded=True)

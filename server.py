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
VERSION = 'v10'
MAX_TRIES = int(os.environ.get('MAX_IP_TRIES', '6'))
TOTAL_BUDGET_S = int(os.environ.get('TOTAL_BUDGET_S', '95'))
MAX_HEIGHT = int(os.environ.get('MAX_HEIGHT', '480'))
SLICES = int(os.environ.get('DL_SLICES', '8'))
ATTEMPT_CAP_S = int(os.environ.get('ATTEMPT_CAP_S', '42'))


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


def run_ff(cmd, secs):
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=secs)
    if p.returncode != 0:
        raise RuntimeError('ffmpeg: ' + ((p.stderr or p.stdout or 'failed').strip()[-160:]))


def make_proxy():
    """Fresh sticky residential proxy for ONE attempt (same sessid = same exit IP across slices)."""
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


def get_total_size(url, proxy, hint=0):
    """Size of the stream from Content-Range (206) or Content-Length (200); falls back to yt-dlp's filesize hint."""
    try:
        r = creq.get(url, headers={'Range': 'bytes=0-0'}, impersonate='chrome', stream=True, timeout=12, proxies=px_dict(proxy))
        cr = r.headers.get('Content-Range') or ''
        cl = r.headers.get('Content-Length') or ''
        st = r.status_code
        r.close()
        if st in (200, 206):
            if '/' in cr and cr.split('/')[-1].isdigit():
                n = int(cr.split('/')[-1])
                if n > 0: return n
            if st == 200 and cl.isdigit() and int(cl) > 1000:
                return int(cl)
    except Exception:
        pass
    return hint


def dl_slices(url, proxy, dest, slices=SLICES, deadline=None, hint_size=0):
    """Parallel Range slices via one sticky IP, resuming each slice on drop, strict byte bounds."""
    total = get_total_size(url, proxy, hint_size)
    if not total or total < 20_000:
        raise RuntimeError('could not get stream size')
    parts_dir = dest + '_parts'
    os.makedirs(parts_dir, exist_ok=True)
    step = (total + slices - 1) // slices
    bounds = [(k, k * step, min(total - 1, (k + 1) * step - 1)) for k in range(slices)]
    bounds = [(k, s, e) for k, s, e in bounds if s <= e]

    def fetch(b_item):
        k, s, e = b_item
        path = os.path.join(parts_dir, f'p{k}')
        want = e - s + 1
        last = 'no response'
        for _ in range(3):
            if deadline and time.time() > deadline:
                raise RuntimeError('attempt time up')
            try:
                have = os.path.getsize(path) if os.path.exists(path) else 0
                if have >= want:
                    if have == want: return k, path
                    os.remove(path); have = 0
                start_at = s + have
                rr = creq.get(url, headers={'Range': f'bytes={start_at}-{e}'}, impersonate='chrome', stream=True, timeout=20, proxies=px_dict(proxy))
                cr = rr.headers.get('Content-Range') or ''
                last = f'HTTP {rr.status_code}'
                if rr.status_code != 206:
                    rr.close(); time.sleep(0.4); continue
                if cr.startswith('bytes ') and '-' in cr[6:]:
                    gs = cr[6:].split('-')[0].strip()
                    if gs.isdigit() and int(gs) != start_at:
                        rr.close(); last = 'offset mismatch'; time.sleep(0.4); continue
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
                last = clean_msg(ex, 50)
                time.sleep(0.4)
        have_now = os.path.getsize(path) if os.path.exists(path) else 0
        raise RuntimeError(f'slice {k} stopped at {have_now}/{want} ({last})')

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

    for attempt in range(MAX_TRIES):
        if time.time() > deadline - 32:
            break
        proxy = make_proxy()
        folder = os.path.join(TMP_BASE, 'wedding_dl_' + uuid.uuid4().hex)
        os.makedirs(folder, exist_ok=True)
        attempt_deadline = min(deadline, time.time() + ATTEMPT_CAP_S)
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

            def hint(f):
                s = f.get('filesize') or f.get('filesize_approx') or 0
                return int(s) if s else 0

            chosen = None
            for plan in plans[:3]:
                if time.time() > attempt_deadline - 12:
                    break
                try:
                    if audio_only:
                        sz0 = get_total_size(plan[0]['url'], proxy, hint(plan[0]))
                        if sz0 > 100_000 or hint(plan[0]) > 100_000:
                            chosen = plan; break
                    else:
                        szv = get_total_size(plan[0]['url'], proxy, hint(plan[0]))
                        if szv > 200_000 or hint(plan[0]) > 200_000:
                            sza = get_total_size(plan[1]['url'], proxy, hint(plan[1]))
                            if sza > 100_000 or hint(plan[1]) > 100_000:
                                chosen = plan; break
                except Exception:
                    continue
            if not chosen:
                raise RuntimeError('streams unreachable on this IP')

            if audio_only:
                src = os.path.join(folder, 'src_audio')
                dl_slices(chosen[0]['url'], proxy, src, slices=min(SLICES, 6), deadline=attempt_deadline, hint_size=hint(chosen[0]))
                if time.time() > deadline - 5:
                    raise RuntimeError('ran out of time for mp3 encode')
                out = os.path.join(folder, 'out.mp3')
                enc_secs = min(85, max(25, int(deadline - time.time())))
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', src, '-vn', '-codec:a', 'libmp3lame', '-b:a', os.environ.get('MP3_BITRATE', '160') + 'k', out], enc_secs)
            else:
                vp, ap = os.path.join(folder, 'v.mp4'), os.path.join(folder, 'a.m4a')
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex2:
                    fv = ex2.submit(dl_slices, chosen[0]['url'], proxy, vp, SLICES, attempt_deadline, hint(chosen[0]))
                    fa = ex2.submit(dl_slices, chosen[1]['url'], proxy, ap, max(3, SLICES // 2), attempt_deadline, hint(chosen[1]))
                    fv.result(); fa.result()
                out = os.path.join(folder, 'out.mp4')
                run_ff([FFMPEG, '-y', '-v', 'error', '-i', vp, '-i', ap, '-c', 'copy', '-movflags', '+faststart', out], 30)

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
            time.sleep(1.5)
            continue

    msg = 'Couldn’t get a clean download for this one (routes were busy or blocked). Press Download once more to try fresh routes.'
    return jsonify(error=msg, errors=errors[:8]), 422


if __name__ == '__main__':
    app.run(host=os.environ.get('HOST', '0.0.0.0'), port=int(os.environ.get('PORT', 8080)), threaded=True)

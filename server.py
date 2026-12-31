import os, re, random, shutil, tempfile, threading, uuid, urllib.parse
import requests
import imageio_ffmpeg
from flask import Flask, jsonify, request, send_file
from yt_dlp import YoutubeDL

app = Flask(__name__)
API_SECRET = os.environ.get('DL_SECRET', '')
TMP_BASE = tempfile.gettempdir()
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
ANSI = re.compile(r'\x1b\[[0-9;]*m')
VERSION = 'v6'

COOKIE_FILE = None
_b64 = os.environ.get('YOUTUBE_COOKIES_B64', '')
if _b64:
    import base64
    COOKIE_FILE = '/tmp/yt_cookies.txt'
    with open(COOKIE_FILE, 'wb') as _f:
        _f.write(base64.b64decode(_b64))
elif os.path.exists('/app/cookies.txt'):
    COOKIE_FILE = '/app/cookies.txt'


def clean_msg(e, limit=200):
    s = ANSI.sub('', str(e)).replace('\x1b', '')
    pu = os.environ.get('PROXY_URL', '')
    if pu:
        parts = urllib.parse.urlsplit(pu)
        if parts.password:
            s = s.replace(parts.password, '***')
        if parts.username and parts.password:
            s = s.replace(f'{parts.username}:{parts.password}@', '')
    return s.replace('ERROR: ', '').strip()[:limit]


@app.errorhandler(Exception)
def on_error(e):
    return jsonify(error=clean_msg(e)), 422


def session_proxy():
    """Builds the proxy URL for ONE download. For DataImpulse's rotating HTTP port (823),
    switches to a random sticky port (10000-19999) so extraction, URL pre-check and the
    file download all use the same residential IP (googlevideo URLs are IP-bound)."""
    raw = os.environ.get('PROXY_URL', '').strip()
    if not raw:
        return None
    parts = urllib.parse.urlsplit(raw)
    host, port = parts.hostname, parts.port
    user = parts.username or ''
    country = os.environ.get('PROXY_COUNTRY', '').strip().lower()
    if country and '__cr.' not in user:
        user = f'{user}__cr.{country}'
    sticky = os.environ.get('PROXY_STICKY', '1') != '0'
    if sticky and port == 823 and os.environ.get('PROXY_MODE') != 'rotating':
        port = random.randint(10000, 19999)
    netloc = ''
    if user:
        netloc = urllib.parse.quote(user, safe='_@.-;') + (':' + urllib.parse.quote(parts.password, safe='') if parts.password else '') + '@'
    netloc += host + (f':{port}' if port else '')
    return urllib.parse.urlunsplit((parts.scheme or 'http', netloc, '', '', ''))


def url_ok(u, hdrs, proxy_url=None):
    if not u:
        return False
    h = dict(hdrs or {})
    h['Range'] = 'bytes=0-1023'
    px = {'http': proxy_url, 'https': proxy_url} if proxy_url else None
    try:
        r = requests.get(u, headers=h, stream=True, timeout=(8, 12), proxies=px)
        try:
            next(r.iter_content(256), b'')
            return r.status_code in (200, 206)
        finally:
            r.close()
    except Exception:
        return False


def rank_video(f):
    vc = f.get('vcodec') or ''
    avc = 1 if vc.startswith('avc1') else 0
    h = f.get('height') or 0
    return (avc, h, f.get('tbr') or 0)


def rank_audio(f):
    ext = 1 if f.get('ext') == 'm4a' else 0
    m4a_codec = 1 if (f.get('acodec') or '').startswith('mp4a') else 0
    return (ext, m4a_codec, f.get('abr') or f.get('tbr') or 0)


def get_plans(formats, base_headers, proxy_url=None, audio_only=False):
    vids = [f for f in formats if f.get('ext') != 'mhtml' and f.get('vcodec') not in (None, 'none')]
    cache = {}

    def ok(f):
        fid = f.get('format_id')
        if fid not in cache:
            cache[fid] = url_ok(f.get('url'), {**base_headers, **(f.get('http_headers') or {})}, proxy_url)
        return cache[fid]

    if audio_only:
        auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none') and f.get('ext') != 'mhtml'], key=rank_audio, reverse=True)
        good = [a['format_id'] for a in auds[:6] if ok(a)]
        good.append('bestaudio/best')
        return [(g, 0) for g in dict.fromkeys(good)][:4]

    combined = sorted([f for f in vids if f.get('acodec') not in (None, 'none') and (f.get('height') or 999) <= 720], key=rank_video, reverse=True)
    dash_v = sorted([f for f in vids if f.get('acodec') in (None, 'none') and (f.get('height') or 999) <= 720], key=rank_video, reverse=True)
    auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none') and f.get('ext') != 'mhtml'], key=rank_audio, reverse=True)

    plans = []
    good_a = [a for a in auds[:4] if ok(a)]
    for v in dash_v[:8]:
        if ok(v):
            for a in good_a[:2]:
                spec = f"{v['format_id']}+{a['format_id']}"
                if spec not in [p[0] for p in plans]:
                    plans.append((spec, v.get('height') or 0))
    for f in combined:
        if ok(f):
            spec = f['format_id']
            if spec not in [p[0] for p in plans]:
                plans.append((spec, f.get('height') or 0))
    return plans[:5]


@app.route('/health')
def health():
    return f'ok:{VERSION}'


@app.route('/api/check')
def check():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    pu = session_proxy()
    exit_ip = None
    try:
        px = {'http': pu, 'https': pu} if pu else None
        r = requests.get('https://api.ipify.org?format=json', timeout=15, proxies=px)
        exit_ip = r.json().get('ip') if r.ok else f'HTTP {r.status_code}'
    except Exception as e:
        exit_ip = clean_msg(e, 80)
    return jsonify(ok=True, version=VERSION, proxy_set=bool(os.environ.get('PROXY_URL')), exit_ip=exit_ip, ffmpeg=os.path.basename(FFMPEG))


@app.route('/api/download')
def download():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    vid = request.args.get('id', '').strip()
    audio_only = request.args.get('audio') == '1'
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', vid):
        return jsonify(error='invalid video id'), 400

    proxy_url = session_proxy()
    px_opts = {'proxy': proxy_url} if proxy_url else {}
    watch = 'https://www.youtube.com/watch?v=' + vid
    meta_opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'socket_timeout': 30, 'retries': 2, **px_opts}
    if COOKIE_FILE:
        meta_opts['cookiefile'] = COOKIE_FILE
    try:
        with YoutubeDL(meta_opts) as ydl:
            info = ydl.extract_info(watch, download=False)
    except Exception as e:
        return jsonify(error='info: ' + clean_msg(e)), 422

    title = info.get('title') or vid
    plans = get_plans(info.get('formats') or [], info.get('http_headers') or {}, proxy_url, audio_only)
    if not plans:
        return jsonify(error='No reachable video streams on the helper right now. Try again in a minute.'), 422

    errors, found_file, folder = [], None, None
    for spec, _h in plans:
        folder = os.path.join(TMP_BASE, 'wedding_dl_' + uuid.uuid4().hex)
        os.makedirs(folder, exist_ok=True)
        opts = {
            'outtmpl': os.path.join(folder, '%(title).60s.%(ext)s'),
            'noplaylist': True, 'quiet': True, 'no_warnings': True,
            'format': spec, 'retries': 2, 'fragment_retries': 2,
            'socket_timeout': 30, 'ffmpeg_location': FFMPEG,
            **px_opts,
        }
        if COOKIE_FILE:
            opts['cookiefile'] = COOKIE_FILE
        if audio_only:
            opts['postprocessors'] = [{'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': os.environ.get('MP3_BITRATE', '192')}]
        else:
            opts['merge_output_format'] = 'mp4'
        try:
            with YoutubeDL(opts) as ydl:
                ydl.download([watch])
            files = [os.path.join(folder, f) for f in os.listdir(folder)
                     if os.path.isfile(os.path.join(folder, f)) and not f.endswith(('.part', '.ytdl', '.temp', '.webp', '.jpg'))]
            want_ext = '.mp3' if audio_only else '.mp4'
            good = [f for f in files if f.lower().endswith(want_ext) and os.path.getsize(f) > 10000]
            if not good:
                raise RuntimeError('helper produced no complete file')
            found_file = good[0]
            break
        except Exception as e:
            shutil.rmtree(folder, ignore_errors=True)
            folder = None
            errors.append(clean_msg(e, 110))
            continue

    if not found_file:
        return jsonify(error='download failed: ' + (errors[0] if errors else 'unknown')), 422

    t = threading.Timer(900, lambda p=folder: shutil.rmtree(p, ignore_errors=True))
    t.daemon = True
    t.start()

    ext = os.path.splitext(found_file)[1].lower()
    clean = re.sub(r'[^\w\s\-\(\)\[\]&.,]', '', title).strip() or vid
    filename = clean[:90] + ext
    ascii_name = re.sub(r'[^\x20-\x7e]', '', filename).replace('"', '') or (vid + ext)
    ctype = 'audio/mpeg' if ext == '.mp3' else ('video/mp4' if ext == '.mp4' else 'application/octet-stream')

    resp = send_file(found_file, mimetype=ctype, as_attachment=False, conditional=False)
    resp.headers['Content-Length'] = str(os.path.getsize(found_file))
    resp.headers['Content-Disposition'] = (
        'attachment; filename="' + ascii_name + '"; filename*=UTF-8\'\'' + urllib.parse.quote(filename)
    )
    resp.headers['Access-Control-Allow-Origin'] = '*'
    resp.headers['Cache-Control'] = 'no-store'
    return resp


if __name__ == '__main__':
    app.run(host=os.environ.get('HOST', '0.0.0.0'), port=int(os.environ.get('PORT', 8080)), threaded=True)

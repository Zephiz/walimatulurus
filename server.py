import os, re, shutil, tempfile, threading, uuid, urllib.parse, traceback
from flask import Flask, jsonify, request, send_file
from yt_dlp import YoutubeDL

app = Flask(__name__)
API_SECRET = os.environ.get('DL_SECRET', '')
COOKIE_FILE = None
_b64 = os.environ.get('YOUTUBE_COOKIES_B64', '')
if _b64:
    import base64
    COOKIE_FILE = '/tmp/yt_cookies.txt'
    with open(COOKIE_FILE, 'wb') as _f:
        _f.write(base64.b64decode(_b64))
elif os.path.exists('/app/cookies.txt'):
    COOKIE_FILE = '/app/cookies.txt'
TMP_BASE = tempfile.gettempdir()
ANSI = re.compile(r'\x1b\[[0-9;]*m')

def clean_msg(e, limit=160):
    s = ANSI.sub('', str(e)).replace('\x1b', '')
    return s.replace('ERROR: ', '').strip()[:limit]

@app.errorhandler(Exception)
def on_error(e):
    return jsonify(error=clean_msg(e)), 422

@app.route('/health')
def health():
    return 'ok:v-cloud'

def url_ok(f, base_headers):
    u = f.get('url')
    if not u: return False
    hdrs = dict(base_headers or {})
    hdrs.update(f.get('http_headers') or {})
    hdrs['Range'] = 'bytes=0-1023'
    try:
        r = requests_get(u, hdrs)
        return r
    except Exception:
        return False

def requests_get(u, hdrs):
    import requests
    r = requests.get(u, headers=hdrs, stream=True, timeout=(5, 8))
    try:
        next(r.iter_content(256), b'')
        return r.status_code in (200, 206)
    finally:
        r.close()

def rank_video(f):
    vc = f.get('vcodec') or ''
    avc = 1 if vc.startswith('avc1') else 0
    h = f.get('height') or 0
    return (avc, h, f.get('tbr') or 0)

def rank_audio(f):
    ext = 1 if f.get('ext') == 'm4a' else 0
    return (ext, f.get('abr') or f.get('tbr') or 0)

def get_plans(formats, base_headers, audio_only=False):
    vids = [f for f in formats if f.get('ext') != 'mhtml' and f.get('vcodec') not in (None, 'none')]
    cache = {}
    def ok(f):
        fid = f.get('format_id')
        if fid not in cache: cache[fid] = url_ok(f, base_headers)
        return cache[fid]

    if audio_only:
        auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none')], key=rank_audio, reverse=True)
        out = []
        for a in auds[:8]:
            if ok(a): out.append((a['format_id'], 0))
        return out[:4]

    combined = sorted([f for f in vids if f.get('acodec') not in (None, 'none') and (f.get('height') or 999) <= 720], key=rank_video, reverse=True)
    dash_v = sorted([f for f in vids if f.get('acodec') in (None, 'none') and (f.get('height') or 999) <= 720], key=rank_video, reverse=True)
    auds = sorted([f for f in formats if f.get('vcodec') in (None, 'none') and f.get('acodec') not in (None, 'none') and f.get('ext') != 'mhtml'], key=rank_audio, reverse=True)

    plans = []
    good_a = [a for a in auds[:4] if ok(a)]
    for v in dash_v[:8]:
        if ok(v):
            for a in good_a[:2]:
                spec = f"{v['format_id']}+{a['format_id']}"
                if spec not in [p[0] for p in plans]: plans.append((spec, v.get('height') or 0))
    for f in combined:
        if ok(f):
            spec = f['format_id']
            if spec not in [p[0] for p in plans]: plans.append((spec, f.get('height') or 0))
    return plans[:4]


@app.route('/api/probe')
def probe():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    vid = request.args.get('id', '').strip()
    cl = [c for c in (request.args.get('clients') or 'default').split(',') if re.fullmatch(r'[\w-]+', c)][:4]
    import requests
    opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'format': 'all'}
    if cl and cl != ['default']:
        opts['extractor_args'] = {'youtube': {'player_client': cl}}
    if COOKIE_FILE: opts['cookiefile'] = COOKIE_FILE
    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info('https://www.youtube.com/watch?v=' + vid, download=False)
    except Exception as e:
        return jsonify(clients=cl, error=clean_msg(e, 200)), 200
    formats = [f for f in (info.get('formats') or []) if f.get('ext') != 'mhtml' and (f.get('vcodec') not in (None, 'none') or f.get('acodec') not in (None, 'none'))]
    formats.sort(key=lambda f: (1 if f.get('vcodec') not in (None, 'none') else 0, f.get('height') or 0), reverse=True)
    out, tested = [], 0
    for f in formats[:16]:
        it = {'id': f.get('format_id'), 'ext': f.get('ext'), 'h': f.get('height'), 'vc': (f.get('vcodec') or 'none')[:8], 'ac': (f.get('acodec') or 'none')[:8]}
        if tested < 12 and f.get('url'):
            tested += 1
            try:
                hdrs = dict(info.get('http_headers') or {}); hdrs.update(f.get('http_headers') or {}); hdrs['Range'] = 'bytes=0-1023'
                r = requests.get(f['url'], headers=hdrs, stream=True, timeout=(5, 8))
                it['http'] = r.status_code
                try: next(r.iter_content(128), b'')
                finally: r.close()
            except Exception as ex:
                it['http'] = type(ex).__name__[:12]
        out.append(it)
    return jsonify(clients=cl, count=len(formats), formats=out)

@app.route('/api/download')
def download():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401
    vid = request.args.get('id', '').strip()
    audio_only = request.args.get('audio') == '1'
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', vid):
        return jsonify(error='invalid video id'), 400

    watch = 'https://www.youtube.com/watch?v=' + vid
    meta_opts = {'quiet': True, 'no_warnings': True, 'noplaylist': True, 'format': 'all'}
    if COOKIE_FILE: meta_opts['cookiefile'] = COOKIE_FILE
    try:
        with YoutubeDL(meta_opts) as ydl:
            info = ydl.extract_info(watch, download=False)
    except Exception as e:
        return jsonify(error='info: ' + clean_msg(e)), 422

    title = info.get('title') or vid
    plans = get_plans(info.get('formats') or [], info.get('http_headers') or {}, audio_only)
    if not plans:
        return jsonify(error='no working format URLs right now (IP may be bot-blocked)'), 422

    errors = []
    for spec, _h in plans:
        folder = os.path.join(TMP_BASE, 'wedding_dl_' + uuid.uuid4().hex)
        os.makedirs(folder, exist_ok=True)
        opts = {
            'outtmpl': os.path.join(folder, '%(title).60s.%(ext)s'),
            'noplaylist': True, 'quiet': True, 'no_warnings': True,
            'format': spec, 'merge_output_format': 'm4a' if audio_only else 'mp4',
            'retries': 2, 'fragment_retries': 2,
        }
        if COOKIE_FILE: opts['cookiefile'] = COOKIE_FILE
        try:
            with YoutubeDL(opts) as ydl:
                ydl.download([watch])
            files = [os.path.join(folder, f) for f in os.listdir(folder)
                     if os.path.isfile(os.path.join(folder, f)) and not f.endswith(('.part', '.ytdl', '.temp'))]
            good = [f for f in files if f.lower().endswith(('.mp4',) if not audio_only else ('.m4a', '.mp3', '.opus'))]
            if good: files = good
            if not files: raise RuntimeError('no output file')
            found_file = files[0]
            break
        except Exception as e:
            shutil.rmtree(folder, ignore_errors=True)
            errors.append(clean_msg(e, 90))
            continue
    else:
        return jsonify(error='download failed: ' + (errors[0] if errors else 'unknown'), all_errors=errors), 422

    _t = threading.Timer(900, lambda: shutil.rmtree(folder, ignore_errors=True)); _t.daemon = True; _t.start()
    ext = os.path.splitext(found_file)[1].lower()
    clean = re.sub(r'[^\w\s\-\(\)\[\]&.,]', '', title).strip() or vid
    filename = clean[:80] + ext
    ascii_name = re.sub(r'[^\x20-\x7e]', '', filename).replace('"', '') or (vid + ext)
    ctype = ('video/mp4' if ext == '.mp4' else ('video/webm' if ext == '.webm' else 'application/octet-stream'))

    resp = send_file(found_file, mimetype=ctype, as_attachment=False, conditional=True)
    resp.headers['Content-Length'] = str(os.path.getsize(found_file))
    resp.headers['Content-Disposition'] = (
        'attachment; filename="' + ascii_name + '"; filename*=UTF-8\'\'' + urllib.parse.quote(filename)
    )
    resp.headers['Access-Control-Allow-Origin'] = '*'
    resp.headers['Cache-Control'] = 'no-store'
    return resp

if __name__ == '__main__':
    app.run(host=os.environ.get('HOST', '0.0.0.0'), port=int(os.environ.get('PORT', 8080)), threaded=True)

# The PC download helper for Walimatulurus (YouTube -> offline MP4 in the app).
# Runs on a computer at home; Cloudflare Tunnel forwards requests from the app's Worker to http://localhost:8080.
# Nothing is written to disk: the video is streamed straight through to the browser.
import os
import re
import urllib.parse

import requests
from flask import Flask, Response, jsonify, request, stream_with_context
from yt_dlp import YoutubeDL

app = Flask(__name__)
API_SECRET = os.environ.get('DL_SECRET', '')  # shared password with the Worker (TUBE_DL_KEY)


@app.route('/api/download')
def download():
    if API_SECRET and request.args.get('key') != API_SECRET:
        return jsonify(error='unauthorized'), 401

    vid = request.args.get('id', '').strip()
    audio_only = request.args.get('audio') == '1'
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', vid):
        return jsonify(error='invalid video id'), 400

    opts = {
        'noplaylist': True,
        'quiet': True,
        'no_warnings': True,
        'format': ('bestaudio[ext=m4a]/bestaudio/best' if audio_only
                   else 'best[ext=mp4][height<=720]/best[ext=mp4]/best'),
    }

    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info('https://www.youtube.com/watch?v=' + vid, download=False)
    except Exception as e:
        return jsonify(error='extract failed: ' + str(e)), 502

    dl = (info.get('requested_downloads') or [{}])[0]
    media_url = info.get('url') or dl.get('url')
    if not media_url:
        return jsonify(error='could not get stream url'), 502

    headers = {k: v for k, v in (info.get('http_headers') or dl.get('http_headers') or {}).items()
               if k.lower() not in ('host', 'content-length')}

    try:
        upstream = requests.get(media_url, headers=headers, stream=True, timeout=(20, 60))
        upstream.raise_for_status()
    except Exception as e:
        return jsonify(error='youtube stream failed: ' + str(e)), 502

    ext = dl.get('ext') or info.get('ext') or ('m4a' if audio_only else 'mp4')
    title = info.get('title') or vid
    clean = re.sub(r'[^\w\s\-\(\)\[\]&.,]', '', title).strip() or vid
    filename = clean[:80] + '.' + ext
    ascii_name = re.sub(r'[^\x20-\x7e]', '', filename).replace('"', '') or (vid + '.' + ext)

    total = upstream.headers.get('Content-Length')
    ctype = ('audio/mp4' if (audio_only and ext == 'm4a')
             else ('video/webm' if ext == 'webm' else 'video/mp4'))

    def generate():
        try:
            for chunk in upstream.iter_content(chunk_size=65536):
                if chunk:
                    yield chunk
        finally:
            upstream.close()

    resp = Response(stream_with_context(generate()), mimetype=ctype)
    if total:
        resp.headers['Content-Length'] = total
    resp.headers['Content-Disposition'] = (
        f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{urllib.parse.quote(filename)}"
    )
    resp.headers['Access-Control-Allow-Origin'] = '*'
    resp.headers['Cache-Control'] = 'no-store'
    return resp


@app.route('/health')
def health():
    return 'ok'


if __name__ == '__main__':
    # Only Cloudflare Tunnel on this same PC needs to reach it, so listen on localhost only.
    app.run(host='127.0.0.1', port=int(os.environ.get('PORT', 8080)), threaded=True)

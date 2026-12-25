"""Makes the placeholder videos, songs and photos, so the show can be tried before the real files arrive.
Usage: python3 scripts/placeholders.py <folder> <list.json>, with {"videos": {"Our story": 60}, "songs": {"Cake cutting": 45}, "photos": 6}. Needs ffmpeg, numpy and Pillow. Every name starts with "Placeholder", which the software looks for."""
import json, subprocess, sys, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1]); font = str(Path(__file__).parent.parent / 'public/fonts/archivo.woff2')
for d in ('Videos', 'Music', 'Photos'): (out / d).mkdir(parents=True, exist_ok=True)
RATE = 44100
COLORS = [('#1d3b8f', '#7fa3ff'), ('#6b2346', '#ff9db8'), ('#17574a', '#8fe0c4'), ('#5b3a12', '#ffcf7a'), ('#3d2a75', '#bda6ff'), ('#0f4a63', '#8fd6f2')]
CHORDS = [[(0, 4, 7, 11), (9, 12, 16, 19), (5, 9, 12, 16), (7, 11, 14, 17)], [(0, 3, 7, 10), (8, 12, 15, 19), (3, 7, 10, 14), (10, 14, 17, 21)], [(0, 7, 12, 16), (5, 9, 12, 17), (9, 12, 16, 21), (7, 11, 14, 19)]]

def face(size): return ImageFont.truetype(str(TTF), size)
def font_file():
    """Pillow can't read woff2, so the font is unpacked once."""
    from fontTools.ttLib import TTFont
    f = TTFont(font); f.flavor = None; path = Path('/tmp/placeholder-font.ttf'); f.save(path); return path
TTF = font_file()

def music(path, seconds, seed):
    """Soft slow chords, different for each file, so it is easy to hear which one plays."""
    key = 48 + (seed * 5) % 12; bar = 4.0; t = np.arange(int(seconds * RATE)) / RATE; sound = np.zeros_like(t)
    for n in range(int(seconds / bar) + 1):
        start = int(n * bar * RATE); part = t[:int((bar + 1.5) * RATE)]; shape = np.minimum(1, part / .8) * np.minimum(1, np.maximum(0, (bar + 1.5 - part) / 1.5))
        chord = CHORDS[seed % 3][n % 4]; piece = np.zeros_like(part)
        for i, note in enumerate(chord):
            hz = 440 * 2 ** ((key + note - 57) / 12); piece += (np.sin(2 * np.pi * hz * part) + .3 * np.sin(4 * np.pi * hz * part + .4)) * shape * .16
            pluck = int((i * .5) * RATE); tail = part[:len(part) - pluck]; piece[pluck:] += np.sin(2 * np.pi * hz * 2 * tail) * np.exp(-tail * 2.6) * .13
        end = min(len(sound), start + len(piece)); sound[start:end] += piece[:max(0, end - start)]
    sound *= np.minimum(1, (t[-1] - t) / 2) * .8 / max(.01, np.abs(sound).max())
    with wave.open(str(path), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((sound * 32000).astype('<i2').tobytes())

def card(size, name, kind, number):
    w, h = size; dark, light = COLORS[number % len(COLORS)]; im = Image.new('RGB', size, dark); d = ImageDraw.Draw(im); u = h / 720
    d.rectangle((0, 0, w, 14 * u), fill=light)
    d.text((80 * u, 90 * u), 'PLACEHOLDER', font=face(int(44 * u)), fill=light)
    words, lines, big = name.split(), [''], face(int(128 * u))
    for word in words:
        if d.textlength(f'{lines[-1]} {word}'.strip(), font=big) > w - 160 * u: lines.append('')
        lines[-1] = f'{lines[-1]} {word}'.strip()
    for i, line in enumerate(lines): d.text((80 * u, (190 + i * 134) * u), line, font=big, fill='white')
    d.text((80 * u, 590 * u), f'The real {kind} goes here', font=face(int(40 * u)), fill=light)
    return im

def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, a)], check=True)
def video(name, seconds, number):
    music('/tmp/ph.wav', seconds, number); card((1920, 1080), name, 'video', number).save('/tmp/ph.png'); light = COLORS[number % 6][1].replace('#', '0x')
    ff('-loop', 1, '-framerate', 25, '-t', seconds, '-i', '/tmp/ph.png', '-f', 'lavfi', '-t', seconds, '-i', f'color={light}:s=1920x24:r=25', '-i', '/tmp/ph.wav',
       '-filter_complex', f"[0][1]overlay=x='-W+W*t/{seconds}':y=H-24,drawtext=fontfile={TTF}:text='%{{eif\\:{seconds}-t\\:d}}':fontsize=150:fontcolor=white:x=w-tw-120:y=h-270[v]", '-map', '[v]', '-map', '2:a',
       '-c:v', 'libx264', '-preset', 'veryfast', '-crf', 20, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', out / 'Videos' / f'Placeholder {name}.mp4')
def song(name, seconds, number):
    music('/tmp/ph.wav', seconds, number); ff('-i', '/tmp/ph.wav', '-c:a', 'libmp3lame', '-b:a', '128k', out / 'Music' / f'Placeholder {name}.mp3')

jobs = json.loads(Path(sys.argv[2]).read_text())
for i, (n, s) in enumerate(jobs.get('videos', {}).items()): video(n, s, i)
for i, (n, s) in enumerate(jobs.get('songs', {}).items()): song(n, s, i + 2)
for i in range(jobs.get('photos', 0)): card((1920, 1280) if i % 3 else (1200, 1600), f'Photo {i + 1}', 'photo', i).save(out / 'Photos' / f'Placeholder photo {i + 1}.jpg', quality=88)

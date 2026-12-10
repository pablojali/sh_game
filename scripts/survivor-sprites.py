"""Turns the studio's survivor and helicopter videos (inbox/*.webm, VP9 with alpha) into sprite strips for the
shelter view (src/assets/survivor): frames side by side, the figure's feet on the bottom edge,
every frame cut from the same box so the figure does not jump.

Usage: python3 scripts/survivor-sprites.py inbox src/assets/survivor /tmp/frames

Needs ffmpeg (with libvpx, to keep the alpha). Prints each strip's frame size and count, for
SPRITES in ShelterView.tsx.
"""
import os, subprocess, sys
import numpy as np
from PIL import Image

IN, OUT, TMP = sys.argv[1], sys.argv[2], sys.argv[3]
STAND_H = 320  # height of a standing figure's frame, as in the man's walk strip


def frames(video):
    d = f'{TMP}/{video}'
    if not os.path.isdir(d):
        os.makedirs(d)
        subprocess.run(['ffmpeg', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', f'{IN}/{video}.webm',
                        f'{d}/f%03d.png'], check=True)
    return [Image.open(f'{d}/{f}').convert('RGBA') for f in sorted(os.listdir(d))]


def strip(name, ims, height, width=None):
    """Cuts every frame from the union box of the figure, scales it to `height` and lines them up."""
    boxes = [Image.fromarray(((np.asarray(im)[..., 3] > 40) * 255).astype('uint8')).getbbox()
             for im in ims]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    k = height / (y1 - y0)
    fw = width or round((x1 - x0) * k)
    out = Image.new('RGBA', (fw * len(ims), height))
    for i, im in enumerate(ims):
        f = im.crop((x0, y0, x1, y1)).resize((round((x1 - x0) * k), height), Image.LANCZOS)
        out.alpha_composite(f, (i * fw + (fw - f.width) // 2, 0))
    a = out.getchannel('A').point(lambda v: 0 if v < 8 else v)
    out.putalpha(a)
    out.save(f'{OUT}/{name}.webp', 'WEBP', quality=86, method=6)
    print(f'{name}: {fw}x{height}, {len(ims)} frames')


def pick(ims, start, end, n):
    return [ims[round(start + (end - start) * i / n)] for i in range(n)]


def pick_ends(ims, start, end, n):
    """n frames from start to end, both included (for strips played back and forth)."""
    return [ims[round(start + (end - start) * i / (n - 1))] for i in range(n)]


if os.path.exists(f'{IN}/woman-walk.webm'):
    walk = frames('woman-walk')
    # One step cycle: frame 31 and frame 62 match (31 frames, 1.3 s at 24 fps).
    cycle = pick(walk, 31, 62, 20)
    strip('walk-female', cycle, STAND_H, 157)
    narrow = min(cycle, key=lambda im: np.ptp(np.where(np.asarray(im)[..., 3] > 40)[1]))
    strip('stand-female', [narrow], STAND_H, 157)

# Sitting and kneeling, played back and forth (the clips do not loop by themselves), at the
# height they reach next to a standing figure.
for who in ['man', 'woman']:
    g = 'male' if who == 'man' else 'female'
    if os.path.exists(f'{IN}/{who}-sit.webm'):
        sit = frames(f'{who}-sit')
        strip(f'sit-{g}', pick_ends(sit, 0, len(sit) - 1, 16), round(STAND_H * 0.89))
    if os.path.exists(f'{IN}/{who}-repair.webm'):
        rep = frames(f'{who}-repair')
        strip(f'repair-{g}', pick_ends(rep, 0, 120, 20), round(STAND_H * 0.82))

# The rescue helicopter (facing right), rotors turning: 12 frames in a row close the loop
# (0.5 s at 24 fps), saved next to the survivor folder, in src/assets/surface.
if os.path.exists(f'{IN}/helicopter.webm'):
    heli = frames('helicopter')
    surface = os.path.join(os.path.dirname(os.path.abspath(OUT)), 'surface')
    os.makedirs(surface, exist_ok=True)
    out_dir, OUT = OUT, surface
    first = heli[0]
    k = 360 / first.width
    strip('helicopter', heli[0:12], round(266 * k))
    OUT = out_dir

"""Turns the studio's shelter layers (inbox/) into trimmed WebPs (src/assets/shelter) and prints
where each one sits in the whole 1376x768 picture, for LAYER in ShelterView.tsx.

The layers may be larger than 1376x768 in the same proportions (2752x1536, 2720x1530...): the
WebPs keep that resolution, so the shelter stays sharp on big screens, and the positions printed
are still in the game's 1376x768 units (the game scales each picture to them). Every layer is
brought to the size of shelter-base.png, so they must all come from the same canvas.

Usage: python3 scripts/shelter-layers.py inbox src/assets/shelter /tmp/manifest.json
"""
import glob, json, sys
import numpy as np
from PIL import Image, ImageFilter

IN = sys.argv[1]; OUT = sys.argv[2]; MANIFEST = sys.argv[3]
GW, GH = 1376, 768  # the game's units
# The working size: the base layer's width, at the game's proportions.
S = Image.open(f'{IN}/shelter-base.png').width / GW
W, H = round(GW * S), round(GH * S)
def px(v): return round(v * S)  # game units -> working pixels
def fit(im): return im if im.size == (W, H) else im.resize((W, H), Image.LANCZOS)
def rgba(name): return fit(Image.open(f'{IN}/{name}').convert('RGBA'))
lit = np.asarray(fit(Image.open(sorted(glob.glob(f'{IN}/shelter-lights.*'))[0]).convert('RGB')))
base = rgba('shelter-base.png'); bA = np.asarray(base)[..., 3]
day = rgba('shelter-sky-day.png'); dA = np.asarray(day)[..., 3]
manifest = {}

def save(key, im, quality=86):
    a = im.getchannel('A').point(lambda v: 0 if v < 8 else v)
    im.putalpha(a)
    box = a.getbbox()
    im.crop(box).save(f'{OUT}/{key}.webp', 'WEBP', quality=quality, method=6)
    u = lambda v: round(v / S, 1) if S != 1 else v
    manifest[key] = {'x': u(box[0]), 'y': u(box[1]), 'w': u(box[2] - box[0]), 'h': u(box[3] - box[1])}

def from_lit(mask):
    return Image.fromarray(np.dstack([lit, (mask * 255).astype(np.uint8)]), 'RGBA')

# Day sky, its bottom edge carried down so it meets the ground everywhere.
d = np.asarray(day).copy()
for x in range(W):
    col = np.where(d[:, x, 3] > 200)[0]
    if len(col):
        y = col.max(); d[y:px(220), x] = d[y, x]; d[y:px(220), x, 3] = 255
save('sky-day', Image.fromarray(d, 'RGBA'))
# (No night sky picture: the game darkens the day sky and adds stars.)
# Ground rim and hatch housing: covered by neither the day sky nor the shelter.
rim = (bA < 128) & (dA < 128) & (np.arange(H)[:, None] < px(220)) & (np.arange(H)[:, None] > px(90))
save('rim', from_lit(rim))
save('base', base)
# Lights on: the lit picture over the shelter.
save('lit', from_lit(bA >= 128), quality=84)
for key in ['solar-panels', 'rain-collector', 'ventilation', 'battery', 'radio', 'medical',
            'water-1', 'water-2', 'water-3', 'generator', 'food-1', 'food-2', 'food-3',
            'cracks-1', 'cracks-2', 'lantern-glow']:
    try:
        save(key, rgba(f'shelter-{key}.png'))
    except FileNotFoundError:
        pass
import os
save('hatch-open', rgba('shelter-hatch-open.png' if os.path.exists(f'{IN}/shelter-hatch-open.png') else 'door-opened.png'))

# Lantern: the object on the shelf, cut by its outline from the dark lantern picture.
L = np.asarray(rgba('shelter-lantern.png')).astype(float); B = np.asarray(base).astype(float)
k = 0.7
diff = np.abs(L[..., :3] - k * B[..., :3]).sum(-1)
x0, y0, x1, y1 = px(662), px(404), px(712), px(484)
mask = np.zeros((H, W), bool)
for y in range(y0, y1):
    xs = np.where(diff[y, x0:x1] > 45)[0]
    if len(xs) >= 2: mask[y, x0 + xs.min(): x0 + xs.max() + 1] = True
m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
rgb = np.clip(L[..., :3] / k, 0, 255).astype(np.uint8)
lan = Image.fromarray(np.dstack([rgb, np.asarray(m)]), 'RGBA')
save('lantern', lan)

open(MANIFEST, 'w').write(json.dumps(manifest, indent=2))
print(json.dumps(manifest))

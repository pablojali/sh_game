"""Turns the studio's shelter layers (inbox/) into trimmed WebPs (src/assets/shelter) and prints
where each one sits in the game's view (1376 wide), for LAYER in ShelterView.tsx.

The layers come at any size of the same picture (the studio asks for 2720x1530 or larger): the WebPs keep
their full definition, and the positions are scaled to the view (ShelterView draws each one at
its place and size there, so a sharper file just looks sharper).

Usage: python3 scripts/shelter-layers.py inbox src/assets/shelter /tmp/manifest.json
"""
import glob, json, sys
import numpy as np
from PIL import Image, ImageFilter

IN = sys.argv[1]; OUT = sys.argv[2]; MANIFEST = sys.argv[3]
VIEW_W = 1376
base = Image.open(f'{IN}/shelter-base.png').convert('RGBA'); bA = np.asarray(base)[..., 3]
W, H = base.size
# Every other layer is brought to the base's size (the studio lets them be larger than asked,
# in the same proportions; they should all come from the same canvas anyway).
def fit(im): return im if im.size == (W, H) else im.resize((W, H), Image.LANCZOS)
def rgba(name): return fit(Image.open(f'{IN}/{name}').convert('RGBA'))
lit = np.asarray(fit(Image.open(sorted(glob.glob(f'{IN}/shelter-lights.*'))[0]).convert('RGB')))
# Layer pixels per view unit (1 for the old 1376x768 layers, about 1.98 for 2720x1530).
S = W / VIEW_W
def px(v): return int(round(v * S))
day = rgba('shelter-sky-day.png'); dA = np.asarray(day)[..., 3]
manifest = {}

def save(key, im, quality=86):
    a = im.getchannel('A').point(lambda v: 0 if v < 8 else v)
    im.putalpha(a)
    box = a.getbbox()
    im.crop(box).save(f'{OUT}/{key}.webp', 'WEBP', quality=quality, method=6)
    v = lambda n: round(n / S, 1)
    manifest[key] = {'x': v(box[0]), 'y': v(box[1]), 'w': v(box[2] - box[0]), 'h': v(box[3] - box[1])}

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
            'water-0', 'water-1', 'water-2', 'water-3', 'generator', 'food-1', 'food-2', 'food-3',
            'cracks-1', 'cracks-2', 'lantern-glow', 'wardrobe-open']:
    try:
        save(key, rgba(f'shelter-{key}.png'))
    except FileNotFoundError:
        pass
import os
save('hatch-open', rgba('shelter-hatch-open.png' if os.path.exists(f'{IN}/shelter-hatch-open.png') else 'door-opened.png'))

# Lantern hanging from the ceiling: shelter-lantern-off.png is the unlit lantern alone; the lit one is cut
# by the same outline (the game adds the glow) from the room lit by the lantern.
OFF = next((n for n in ['shelter-lantern-off.png', 'lantern-off.png'] if os.path.exists(f'{IN}/{n}')), None)
if OFF:
  off = rgba(OFF)
  save('lantern-off', off.copy())
  if os.path.exists(f'{IN}/shelter-lantern.png'):
    edge = off.getchannel('A').filter(ImageFilter.GaussianBlur(0.5 * S))
    on = rgba('shelter-lantern.png')
    on.putalpha(edge)
    save('lantern', on)
# Older lantern on the shelf, cut by its outline from the dark lantern picture.
elif os.path.exists(f'{IN}/shelter-lantern.png'):
  L = np.asarray(rgba('shelter-lantern.png')).astype(float); B = np.asarray(base).astype(float)
  k = 0.7
  diff = np.abs(L[..., :3] - k * B[..., :3]).sum(-1)
  x0, y0, x1, y1 = px(662), px(404), px(712), px(484)
  mask = np.zeros((H, W), bool)
  for y in range(y0, y1):
      xs = np.where(diff[y, x0:x1] > 45)[0]
      if len(xs) >= 2 * S: mask[y, x0 + xs.min(): x0 + xs.max() + 1] = True
  m = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(2 * int(S) + 1)).filter(ImageFilter.GaussianBlur(0.8 * S))
  rgb = np.clip(L[..., :3] / k, 0, 255).astype(np.uint8)
  lan = Image.fromarray(np.dstack([rgb, np.asarray(m)]), 'RGBA')
  save('lantern', lan)

open(MANIFEST, 'w').write(json.dumps(manifest, indent=2))
print(json.dumps(manifest))

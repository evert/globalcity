"""What is left of the rocket in orbit, drawn on the globe: the Moon lander flying on as itself, and what it drops.

lander-space.png: the parked lander's own picture (client/public/assets/buildings/moon_lander.png, without its shadow),
at its size on the map, turned to 32 headings, each in 3 lengths (seen side-on, and foreshortened as it flies towards or
away from the camera), coasting and with its engine firing (the flame client/src/landings.ts draws under it). Heading 45
degrees, whole, is the picture the Moon's map has.

rocket-stages.png: the rocket of lander-flight.png in three: its stages, and the two halves of its nose that open
round what it carries; each turned about its own middle, in the rocket's 3 lengths. Their middles from the rocket's are
printed: globe.ts STAGES.

RotSprite-style, as the rocket's sheet (rocket_sheet.py), which they go with. Writes both to client/public/assets, and
previews here.

    python3 art/prototype/moon/rocket/stages_sheet.py
"""

import math
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, HERE)
from rocket_sheet import HEADINGS, LENGTHS, PAD_ROCKET, PAD_W, ROOT, SCALE, crop, frame, scale2x  # noqa: E402

ASSETS = os.path.join(ROOT, 'client', 'public', 'assets')
LANDER = os.path.join(ASSETS, 'buildings', 'moon_lander.png')
# landings.ts: the engine's bell, and the flame's colours
BELL = (14, 19)
FLAME = ['#ffffff', '#ffff00', '#ffff00', '#ff7f00', '#ff7f00', '#ff0000']
FLAME_PX = 8
LANDER_CELL = 45
LANDER_LENGTHS = (1.0, 0.86, 0.72)
# where the nose starts (px of the 8x rocket, its nose to the right): past the black band
NOSE_AT = 338


def rgba(h):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)




def lander(firing):
    src = Image.open(LANDER).convert('RGBA')
    px = src.load()
    for y in range(src.height):
        for x in range(src.width):
            if px[x, y][3] != 255:
                px[x, y] = (0, 0, 0, 0)
    # (the parked lander's picture has a pixel or two of its light on the ground)
    for x, y in ((3, 27), (4, 27), (3, 28), (4, 28)):
        px[x, y] = (0, 0, 0, 0)
    out = Image.new('RGBA', (48, 48))
    op = out.load()
    if firing:
        for i in range(FLAME_PX):
            c = rgba(FLAME[min(len(FLAME) - 1, i * len(FLAME) // FLAME_PX)])
            half = 1 if i < 1 else 2 if i < FLAME_PX * 0.6 else 1
            for k in range(-half, half + 1):
                op[8 + BELL[0] - i + math.ceil(k / 2), 8 + BELL[1] + i + math.floor(k / 2)] = rgba('#ff7f00') if abs(k) == 2 else c
    out.alpha_composite(src, (8, 8))
    big = scale2x(scale2x(scale2x(out)))
    return big.rotate(-45, resample=Image.NEAREST)  # (its nose to the right, its middle kept)


def put(sheets, cell, lengths, step, dest, preview, zoom):
    out = Image.new('RGBA', (cell * HEADINGS, cell * len(lengths) * len(sheets)))
    for k, big in enumerate(sheets):
        for j, ln in enumerate(lengths):
            for i in range(HEADINGS):
                out.paste(frame(big, i * 360 / HEADINGS, ln, cell, step), (i * cell, (k * len(lengths) + j) * cell))
    out.save(os.path.join(ASSETS, dest))
    prev = Image.new('RGBA', out.size, (12, 14, 28, 255))
    prev.alpha_composite(out)
    prev.resize((out.width * zoom, out.height * zoom), Image.NEAREST).save(os.path.join(HERE, preview))
    print(f'{dest}: cell {cell}px, {out.size}')


def main():
    put([lander(False), lander(True)], LANDER_CELL, LANDER_LENGTHS, 8, 'lander-space.png', 'lander-space_preview@2x.png', 2)
    pad = Image.open(PAD_ROCKET).convert('RGBA')
    big = crop(scale2x(scale2x(scale2x(crop(pad.crop((0, 0, PAD_W, pad.height)))))).rotate(-45, resample=Image.NEAREST, expand=True))
    w, h = big.size
    nose = big.crop((NOSE_AT, 0, w, h)).getbbox()
    mid = (nose[1] + nose[3]) // 2
    parts = []
    for name, box in (('stages', (0, 0, NOSE_AT, h)), ('nose, left', (NOSE_AT, 0, w, mid)), ('nose, right', (NOSE_AT, mid, w, h))):
        im = big.crop(box)
        b = im.getbbox()
        im = im.crop(b)
        step = 8 / SCALE
        cx, cy = box[0] + b[0] + im.width / 2, box[1] + b[1] + im.height / 2
        print(f'{name}: along {(cx - w / 2) / step:.1f}, across {(cy - h / 2) / step:.1f} px, {im.width / step:.1f} long')
        parts.append(im)
    cell = math.ceil(max(math.hypot(*p.size) for p in parts) / (8 / SCALE)) + 2
    put(parts, cell, LENGTHS, 8 / SCALE, 'rocket-stages.png', 'rocket-stages_preview@3x.png', 3)


if __name__ == '__main__':
    main()

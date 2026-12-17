"""What the rocket drops in orbit, drawn on the globe.

rocket-stages.png: the rocket of lander-flight.png in three: its stages, and the two halves of its nose that open
round what it carries; each turned about its own middle, in the rocket's 3 lengths. Their middles from the rocket's are
printed: globe.ts STAGES.

RotSprite-style, as the rocket's sheet (rocket_sheet.py), which it goes with. Writes it to client/public/assets, and a
preview here.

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
# where the nose starts (px of the 8x rocket, its nose to the right): past the black band
NOSE_AT = 338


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

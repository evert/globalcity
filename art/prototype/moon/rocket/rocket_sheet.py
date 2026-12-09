"""The lander on its way to the Moon, drawn on the globe: the spaceport's own rocket (client/public/assets/buildings/
rocket.png: standing, and with its engines firing) turned to 32 headings, each in 3 lengths (seen side-on, and
foreshortened as it flies towards or away from the camera), at half its size on the pad.

RotSprite-style: the sprite is scaled up 8x with Scale2x (three times), turned with nearest-neighbour sampling, and
sampled back down at each cell's middle, so the turned frames keep crisp pixel edges without new colours.

Sheet layout: column i = heading i * 360/32 degrees, counter-clockwise from pointing right (screen east); rows: the
coasting rocket at each of LENGTHS, then the firing one at each. Writes client/public/assets/lander-flight.png, and a
preview at 3x here. (gen_*.png and `--gen`: two sprite-ai rockets tried first, before matching the pad's.)

    python3 art/prototype/moon/rocket/rocket_sheet.py
"""

import math
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
HEADINGS = 32
LENGTHS = (1.0, 0.7, 0.45)
# the sources: file, and the angle its nose points at (degrees counter-clockwise from right)
SOURCES = {'apollo': ('gen_apollo.png', 0.0), 'classic': ('gen_classic.png', None)}
# the pad's rocket: frames of PAD_W px; it leans up-right at 45 degrees (the oblique view)
PAD_ROCKET = os.path.join(ROOT, 'client', 'public', 'assets', 'buildings', 'rocket.png')
PAD_W = 64
# output px per source px
SCALE = 0.5


def crop(im):
    return im.crop(im.getbbox())


def nose_angle(im):
    """The direction of the sprite's long axis (degrees, counter-clockwise, screen y up), from its opaque pixels; the
    nose is the end away from the flame (orange) pixels."""
    px = im.load()
    pts = [(x, y) for y in range(im.height) for x in range(im.width) if px[x, y][3] > 128]
    mx = sum(p[0] for p in pts) / len(pts)
    my = sum(p[1] for p in pts) / len(pts)
    sxx = sum((p[0] - mx) ** 2 for p in pts)
    syy = sum((p[1] - my) ** 2 for p in pts)
    sxy = sum((p[0] - mx) * (p[1] - my) for p in pts)
    a = 0.5 * math.atan2(2 * sxy, sxx - syy)  # image coords (y down)
    ux, uy = math.cos(a), math.sin(a)
    # orange/red flame pixels mark the tail
    hot = [(x, y) for (x, y) in pts if px[x, y][0] > 200 and px[x, y][1] < 170 and px[x, y][2] < 90]
    if hot:
        hx = sum(p[0] for p in hot) / len(hot) - mx
        hy = sum(p[1] for p in hot) / len(hot) - my
        if hx * ux + hy * uy > 0:
            ux, uy = -ux, -uy
    return math.degrees(math.atan2(-uy, ux))


def scale2x(im):
    """Scale2x (EPX): twice the size, diagonal edges kept sharp."""
    w, h = im.size
    src = im.load()
    out = Image.new('RGBA', (w * 2, h * 2))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            p = src[x, y]
            a = src[x, y - 1] if y > 0 else p
            b = src[x + 1, y] if x < w - 1 else p
            c = src[x - 1, y] if x > 0 else p
            d = src[x, y + 1] if y < h - 1 else p
            e0 = a if (c == a and c != d and a != b) else p
            e1 = b if (a == b and a != c and b != d) else p
            e2 = c if (d == c and d != b and c != a) else p
            e3 = d if (b == d and b != a and d != c) else p
            dst[2 * x, 2 * y] = e0
            dst[2 * x + 1, 2 * y] = e1
            dst[2 * x, 2 * y + 1] = e2
            dst[2 * x + 1, 2 * y + 1] = e3
    return out


def frame(big, deg, length, cell, step=8):
    """One frame: the 8x sprite `big` (nose right) shortened along its length, turned `deg` counter-clockwise, brought
    down into a cell x cell frame, one pixel for every `step` px of `big` (8: the source's own size): the commonest
    colour of that block, where enough of it is opaque (thin dark bands survive halving better than with one sample)."""
    w, h = big.size
    sw = max(8, round(w * length))
    short = big.resize((sw, h), Image.NEAREST)
    turned = short.rotate(deg, resample=Image.NEAREST, expand=True)
    out = Image.new('RGBA', (cell, cell))
    op = out.load()
    ox = turned.width / 2 - cell * step / 2
    oy = turned.height / 2 - cell * step / 2
    st = int(round(step))
    for y in range(cell):
        for x in range(cell):
            x0 = int(round(ox + x * step))
            y0 = int(round(oy + y * step))
            if x0 + st <= 0 or y0 + st <= 0 or x0 >= turned.width or y0 >= turned.height:
                continue
            cols = turned.crop((x0, y0, x0 + st, y0 + st)).getcolors(st * st) or []
            opaque = [(n, c) for n, c in cols if c[3] > 128]
            if sum(n for n, _ in opaque) < 0.4 * st * st:
                continue
            c = max(opaque)[1]
            op[x, y] = (c[0], c[1], c[2], 255)
    return out


def sheet(name):
    fn, base = SOURCES[name]
    src = crop(Image.open(os.path.join(HERE, fn)).convert('RGBA'))
    if base is None:
        base = nose_angle(src)
    # turn the source so its nose points right, once, at 8x (the frames below all start from there)
    big = scale2x(scale2x(scale2x(src)))
    if abs(base) > 0.5:
        big = crop(big.rotate(-base, resample=Image.NEAREST, expand=True))
    cell = math.ceil(math.hypot(big.width, big.height) / 8) + 2
    out = Image.new('RGBA', (cell * HEADINGS, cell * len(LENGTHS)))
    for j, ln in enumerate(LENGTHS):
        for i in range(HEADINGS):
            out.paste(frame(big, i * 360 / HEADINGS, ln, cell), (i * cell, j * cell))
    path = os.path.join(HERE, f'rocket_{name}.png')
    out.save(path)
    prev = Image.new('RGBA', out.size, (12, 14, 28, 255))
    prev.alpha_composite(out)
    prev.resize((out.width * 3, out.height * 3), Image.NEAREST).save(os.path.join(HERE, f'rocket_{name}_preview@3x.png'))
    print(f'{name}: base angle {base:.1f}, cell {cell}px, sheet {out.size}')
    return cell


def pad_sheet():
    """The game's sheet, from the pad's rocket: coasting (standing frame) and firing (a firing frame)."""
    pad = Image.open(PAD_ROCKET).convert('RGBA')
    bigs = []
    for f in (0, 1):
        src = crop(pad.crop((f * PAD_W, 0, (f + 1) * PAD_W, pad.height)))
        big = scale2x(scale2x(scale2x(src)))
        bigs.append(crop(big.rotate(-45, resample=Image.NEAREST, expand=True)))
    step = 8 / SCALE
    # one cell size for both (the firing one is longer: its flame), centred on the coasting rocket's middle: the
    # firing frame's flame hangs off its tail, so it is centred on the same body (shifted by the flame's length)
    cell = math.ceil(max(b.width for b in bigs) / step) + 2
    out = Image.new('RGBA', (cell * HEADINGS, cell * len(LENGTHS) * 2))
    for k, big in enumerate(bigs):
        if k == 1:
            # pad the firing one on the nose side so the body sits where the coasting one does
            extra = big.width - bigs[0].width
            padded = Image.new('RGBA', (big.width + extra, big.height))
            padded.paste(big, (0, 0))
            big = padded
        for j, ln in enumerate(LENGTHS):
            for i in range(HEADINGS):
                out.paste(frame(big, i * 360 / HEADINGS, ln, cell, step), (i * cell, (k * len(LENGTHS) + j) * cell))
    dest = os.path.join(ROOT, 'client', 'public', 'assets', 'lander-flight.png')
    out.save(dest)
    prev = Image.new('RGBA', out.size, (12, 14, 28, 255))
    prev.alpha_composite(out)
    prev.resize((out.width * 3, out.height * 3), Image.NEAREST).save(os.path.join(HERE, 'lander-flight_preview@3x.png'))
    print(f'pad rocket: cell {cell}px, sheet {out.size} -> {os.path.relpath(dest, ROOT)}')


if __name__ == '__main__':
    if '--gen' in sys.argv:
        for n in SOURCES:
            sheet(n)
    pad_sheet()

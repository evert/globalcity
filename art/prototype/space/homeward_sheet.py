"""The crew's craft coming home from the Moon, drawn on the globe: the HOMEWARD picture in client/src/capsule.ts (the
command and service module; read from there, so there is one copy of it) turned to 32 headings, each in 3 lengths
(seen side-on, and foreshortened as it flies towards or away from the camera), coasting and with its engine firing
(HOMEWARD_FLAME behind its bell): laid out as the rocket's sheet (lander-flight.png), so the globe draws both alike.

RotSprite-style, as the rocket's and the satellite's sheets: the picture is scaled up 8x with Scale2x (three times),
turned with nearest-neighbour sampling, and sampled back down, so the turned frames keep crisp pixel edges in the
picture's own colours; then each frame gets one clean outline again (the flame none). Foreshortened, it loses columns
of its service module (as the satellite's shorter panels): squashed whole, so stubby a craft loses its bell. It stays
lit from above: flying leftwards, it is turned upside down first (its shape is the same either way up).

Sheet layout: column i = heading i * 360/32 degrees, counter-clockwise from its nose pointing right; rows: coasting at
each of LENGTHS, then firing at each. Writes client/public/assets/homeward.png, and a preview at 8x here.

    python3 art/prototype/space/homeward_sheet.py
"""

import math
import os
import re
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.dont_write_bytecode = True  # (no __pycache__ left beside the rocket's script)
sys.path.insert(0, os.path.join(HERE, '..', 'moon', 'rocket'))
from rocket_sheet import scale2x  # noqa: E402

CAPSULE_TS = os.path.join(ROOT, 'client', 'src', 'capsule.ts')
DEST = os.path.join(ROOT, 'client', 'public', 'assets', 'homeward.png')
HEADINGS = 32
# its lengths, as columns of HOMEWARD left out of its service module: whole, and foreshortened as it flies towards or
# away from us (an even number, so it stays centred). The globe's homewardSheet.lengths: how long each is (17/19, 15/19)
LENGTHS = ((), (6, 7), (6, 7, 8, 9))
OUT = 'k'


def picture(name):
    """A picture's rows and palette (letter -> RGBA), from capsule.ts."""
    src = open(CAPSULE_TS).read()
    consts = dict(re.findall(r"\b([A-Z_]+) = '(#[0-9a-f]{6})'", src))
    block = re.search(rf'export const {name}: Pixels = \{{(.*?)\n\}};', src, re.S).group(1)
    rows = re.findall(r"'([^']*)'", re.search(r'rows: \[(.*?)\]', block, re.S).group(1))
    pal = {}
    for letter, val in re.findall(r"(\w): ('#[0-9a-f]{6}'|[A-Z_]+)", re.search(r'palette: \{(.*?)\}', block).group(1)):
        h = val.strip("'") if val.startswith("'") else consts[val]
        pal[letter] = (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)
    return rows, pal


def image(rows, pal):
    w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, len(rows)))
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != '.':
                im.putpixel((x, y), pal[ch])
    return im


def frame(src, deg, cell, step=8):
    """One frame: the picture `src` (nose right) turned `deg` counter-clockwise, in a cell x cell frame: a pixel for
    every `step` px of it at 8x, the commonest colour of that block where enough is opaque."""
    big = scale2x(scale2x(scale2x(src)))
    turned = big.rotate(deg, resample=Image.NEAREST, expand=True)
    out = Image.new('RGBA', (cell, cell))
    op = out.load()
    ox = turned.width / 2 - cell * step / 2
    oy = turned.height / 2 - cell * step / 2
    for y in range(cell):
        for x in range(cell):
            x0 = int(round(ox + x * step))
            y0 = int(round(oy + y * step))
            if x0 + step <= 0 or y0 + step <= 0 or x0 >= turned.width or y0 >= turned.height:
                continue
            cols = turned.crop((x0, y0, x0 + step, y0 + step)).getcolors(step * step) or []
            opaque = [(n, c) for n, c in cols if c[3] > 128]
            if sum(n for n, _ in opaque) < 0.4 * step * step:
                continue
            op[x, y] = max(opaque)[1]
    return out


def outline(im, dark, hot):
    """One clean dark outline round the craft (not its flame, colours `hot`): turning leaves it broken in places, and
    odd dark pixels off its ends. A clear pixel beside a craft's one (sideways) turns dark; a dark one keeps its place
    while it touches one, even only corner to corner, and goes otherwise."""
    w, h = im.size
    px = im.load()
    out = im.copy()
    op = out.load()
    fill = {(x, y) for y in range(h) for x in range(w) if px[x, y][3] and px[x, y] != dark and px[x, y] not in hot}
    flame = {(x, y) for y in range(h) for x in range(w) if px[x, y] in hot}
    for y in range(h):
        for x in range(w):
            if (x, y) in fill or (x, y) in flame:
                continue
            side = any((x + i, y + j) in fill for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            corner = any((x + i, y + j) in fill for i in (-1, 1) for j in (-1, 1))
            op[x, y] = dark if side or (corner and px[x, y] == dark) else (0, 0, 0, 0)
    return out


def main():
    rows, pal = picture('HOMEWARD')
    flame, fpal = picture('HOMEWARD_FLAME')
    fw = len(flame[0])
    # firing: the flame behind the bell, its mouth glowing (its outline there the flame's last colour, so the flame
    # meets it), and as much clear on the nose's side, so the craft sits where it does coasting
    def firing(rows):
        return [f + (f[-1] + r[1:] if f[-1] != '.' else r) + '.' * fw for f, r in zip(flame, rows)]

    def shorter(drop):
        return [''.join(ch for i, ch in enumerate(r) if i not in drop) for r in rows]

    allpal = {**pal, **fpal}
    hot = set(fpal.values())
    pics = [[image(shorter(d), pal) for d in LENGTHS], [image(firing(shorter(d)), allpal) for d in LENGTHS]]
    cell = math.ceil(math.hypot(len(firing(rows)[0]), len(rows))) + 2
    cell += 1 - cell % 2  # (odd, as the picture: its middle pixel on the cell's middle pixel)
    out = Image.new('RGBA', (cell * HEADINGS, cell * len(LENGTHS) * 2))
    for k, kind in enumerate(pics):
        for j, pic in enumerate(kind):
            for i in range(HEADINGS):
                deg = i * 360 / HEADINGS
                # (flying leftwards, upside down first, so its light side stays up)
                a = math.radians(deg)
                src = pic.transpose(Image.FLIP_TOP_BOTTOM) if math.sin(a) + math.cos(a) < -1e-9 else pic
                fr = outline(frame(src, deg, cell), pal[OUT], hot)
                out.paste(fr, (i * cell, (k * len(LENGTHS) + j) * cell))
    bad = {c for c in out.get_flattened_data() if c[3] and c not in allpal.values()}
    assert not bad, f'new colours: {bad}'
    out.save(DEST)
    prev = Image.new('RGBA', out.size, (12, 14, 28, 255))
    prev.alpha_composite(out)
    prev.resize((out.width * 8, out.height * 8), Image.NEAREST).save(os.path.join(HERE, 'homeward_preview@8x.png'))
    print(f'homeward: cell {cell}px, sheet {out.size} -> {os.path.relpath(DEST, ROOT)}')


if __name__ == '__main__':
    main()

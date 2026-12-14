"""The weather and communications satellites in Earth orbit, drawn on the globe: the SATELLITE picture in
client/src/capsule.ts (read from there, so there is one copy of it) turned to 32 headings, each in a few views as it
turns in space: seen side-on, with its dish partly towards or away from us (shorter top to bottom), with its solar
panels partly towards or away from us (shorter panels), and end-on (its dish straight at us or away).

RotSprite-style, as the rocket's sheet (art/prototype/moon/rocket/rocket_sheet.py): the picture is scaled up 8x with
Scale2x (three times), turned with nearest-neighbour sampling, and sampled back down, so the turned frames keep crisp
pixel edges in the picture's own colours. Then each frame gets one clean outline again (see `outline`).

Sheet layout: column i = heading i * 360/32 degrees, counter-clockwise from upright (the dish up); a row per view, as
`views` below. Writes client/public/assets/satellite.png, and a preview at 6x here.

    python3 art/prototype/space/satellite_sheet.py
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
DEST = os.path.join(ROOT, 'client', 'public', 'assets', 'satellite.png')
HEADINGS = 32
# the outline's letter, and the panels' two blues (a checker: turned as one colour, see frame)
OUT, PANEL, PANEL_LIT = 'k', 'p', 'q'


def picture():
    """SATELLITE's rows and palette (letter -> RGBA), from capsule.ts."""
    src = open(CAPSULE_TS).read()
    consts = dict(re.findall(r"\b([A-Z_]+) = '(#[0-9a-f]{6})'", src))
    block = re.search(r'export const SATELLITE: Pixels = \{(.*?)\n\};', src, re.S).group(1)
    rows = re.findall(r"'([^']*)'", re.search(r'rows: \[(.*?)\]', block, re.S).group(1))
    pal = {}
    for letter, name in re.findall(r'(\w): ([A-Z_]+)', re.search(r'palette: \{(.*?)\}', block).group(1)):
        h = consts[name]
        pal[letter] = (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)
    return rows, pal


def shorter_panels(rows, cells):
    """The picture with each panel `cells` long instead of 4: the inner cells dropped, the panel's ends kept."""
    if cells == 4:
        return rows
    w = len(rows[0])
    body = [i for i in range(w) if not (1 <= i <= 4 or w - 5 <= i <= w - 2)]
    keep = set(body) | set(range(1, 1 + cells)) | set(range(w - 1 - cells, w - 1))
    return [''.join(r[i] for i in sorted(keep)) for r in rows]


def end_on(rows, dish):
    """The picture seen along its dish's way, the dish away from us (behind its body) or towards us (`dish`: a white
    disc over the body): its body square between its panels seen edge-on, from SATELLITE's own rows (its bottom, a
    panel row, its bottom again upside down). The same either way up, so it may be turned by its panels alone."""
    w = len(rows[0])
    panel = rows[3][: w // 2 + 1] + rows[3][: w // 2][::-1]
    out = [rows[-1], rows[-2], panel, rows[-2], rows[-1]]
    if dish:
        m = w // 2
        out[1] = out[1][:m] + 'w' + out[1][m + 1 :]
        out[2] = out[2][: m - 1] + 'www' + out[2][m + 2 :]
        out[3] = out[3][:m] + 'w' + out[3][m + 1 :]
    return out


def views(rows):
    """The sheet's rows, top to bottom: (picture, height). Side-on; with its dish turned partly towards or away from
    us (shorter top to bottom: its panels nearer edge-on); with its panels pointing partly towards or away from us
    (half as long); end-on with its dish away from us; end-on with its dish towards us."""
    return [(rows, 1.0), (rows, 0.6), (shorter_panels(rows, 2), 1.0), (end_on(rows, False), 1.0), (end_on(rows, True), 1.0)]


def image(rows, pal):
    w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, len(rows)))
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != '.':
                im.putpixel((x, y), pal[ch])
    return im


def frame(rows, pal, deg, height, cell, step=8):
    """One frame: the picture `rows` (dish up) squashed to `height` of its height, turned `deg` counter-clockwise, in a
    cell x cell frame. Turned at 8x (Scale2x three times), then a pixel for every `step` px: the commonest colour of
    that block, where enough of it is opaque. Scale2x would smear the panels' checker, so they are turned as one blue
    and each of their pixels takes the checker's colour back from the picture's pixel under its middle."""
    flat = [r.replace(PANEL_LIT, PANEL) for r in rows]
    big = scale2x(scale2x(scale2x(image(flat, pal))))
    w, h = big.size
    short = big.resize((w, max(8, round(h * height))), Image.NEAREST)
    turned = short.rotate(deg, resample=Image.NEAREST, expand=True)
    out = Image.new('RGBA', (cell, cell))
    op = out.load()
    ox = turned.width / 2 - cell * step / 2
    oy = turned.height / 2 - cell * step / 2
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    for y in range(cell):
        for x in range(cell):
            x0 = int(round(ox + x * step))
            y0 = int(round(oy + y * step))
            if x0 + step <= 0 or y0 + step <= 0 or x0 >= turned.width or y0 >= turned.height:
                continue
            cols = turned.crop((x0, y0, x0 + step, y0 + step)).getcolors(step * step) or []
            opaque = [(n, col) for n, col in cols if col[3] > 128]
            if sum(n for n, _ in opaque) < 0.4 * step * step:
                continue
            col = max(opaque)[1]
            if col == pal[PANEL]:
                # (the middle of this pixel, turned back into the picture: y down, so a turn counter-clockwise on the
                # screen is clockwise in these coordinates)
                dx = ox + (x + 0.5) * step - turned.width / 2
                dy = oy + (y + 0.5) * step - turned.height / 2
                u = (c * dx - s * dy) / 8 + len(rows[0]) / 2
                v = (s * dx + c * dy) / (8 * height) + len(rows) / 2
                ch = rows[int(v)][int(u)] if 0 <= v < len(rows) and 0 <= u < len(rows[0]) else PANEL
                col = pal[ch] if ch in (PANEL, PANEL_LIT) else col
            op[x, y] = col
    return outline(out, pal[OUT])


def outline(im, dark):
    """One clean dark outline round the turned frame: turning leaves it broken in places, and odd dark pixels off its
    ends. A clear pixel beside a coloured one (sideways) turns dark; a dark one keeps its place while it touches a
    coloured one, even only corner to corner (as the picture's own rounded corners), and goes otherwise."""
    w, h = im.size
    px = im.load()
    out = im.copy()
    op = out.load()
    fill = {(x, y) for y in range(h) for x in range(w) if px[x, y][3] and px[x, y] != dark}
    for y in range(h):
        for x in range(w):
            if (x, y) in fill:
                continue
            side = any((x + i, y + j) in fill for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            corner = any((x + i, y + j) in fill for i in (-1, 1) for j in (-1, 1))
            op[x, y] = dark if side or (corner and px[x, y] == dark) else (0, 0, 0, 0)
    return out


def main():
    rows, pal = picture()
    cell = math.ceil(math.hypot(len(rows[0]), len(rows))) + 2
    cell += 1 - cell % 2  # (odd, as the picture: its middle pixel on the cell's middle pixel)
    rows_out = views(rows)
    out = Image.new('RGBA', (cell * HEADINGS, cell * len(rows_out)))
    for j, (pic, height) in enumerate(rows_out):
        for i in range(HEADINGS):
            out.paste(frame(pic, pal, i * 360 / HEADINGS, height, cell), (i * cell, j * cell))
    bad = {c for c in out.get_flattened_data() if c[3] and c not in pal.values()}
    assert not bad, f'new colours: {bad}'
    out.save(DEST)
    prev = Image.new('RGBA', out.size, (12, 14, 28, 255))
    prev.alpha_composite(out)
    prev.resize((out.width * 6, out.height * 6), Image.NEAREST).save(os.path.join(HERE, 'satellite_preview@6x.png'))
    print(f'satellite: cell {cell}px, {len(rows_out)} views, sheet {out.size} -> {os.path.relpath(DEST, ROOT)}')


if __name__ == '__main__':
    main()

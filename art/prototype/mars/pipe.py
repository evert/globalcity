"""Bake Mars' pipe, air and water in one, in the colony's colours (buildings.py), a shape a tile.

python3 art/prototype/mars/pipe.py          # the sheet, into client/public/assets
python3 art/prototype/mars/pipe.py sheet    # and a review sheet, into $SHEETS

vehicles/marspipe.png             16 px tiles: row 0 by the sides it goes on at (north 1, east 2, south 4, west 8), to pipe or
                                  into a building; at none, an end with its lid on. Row 1 the crossings: east-west and
                                  north-south over a power line, the same under track
"""
import os, sys
from dome import *  # noqa: F401,F403
import buildings as B

VEHICLES = os.path.join(ASSETS, 'vehicles')
SHADE = (0, 0, 0, 80)
# across the pipe, from the lit side: 5 px round, its shadow after it
ROUND = (LIGHT, WHITE, LIGHT, MID, DARK)
LO = 5                                                   # its first px of the 16


def new(): return Image.new('RGBA', (T, T))


def dot(im, along, over, c, ns):
    x, y = (over, along) if ns else (along, over)
    if 0 <= x < T and 0 <= y < T: im.putpixel((x, y), c if len(c) == 4 else c + (255,))


def run(im, a, b, ns):
    """Pipe from px a up to b along its way."""
    for t in range(a, b):
        for k, c in enumerate(ROUND): dot(im, t, LO + k, c, ns)


def shade(im, a, b, ns):
    for t in range(a, b):
        for k in (0, 1): dot(im, t, LO + len(ROUND) + k, SHADE, ns)


def collar(im, t, ns, c=BLUE):
    """A joint: a band, blue for the water in it, and its edge, a px proud of the pipe each side."""
    for k in range(-1, 6):
        dot(im, t, LO + k, DARK if k == 5 else MID if k in (-1, 4) else c, ns)
        dot(im, t + 1, LO + k, DARK if k > 3 else MID, ns)


def lid(im, t, ns):
    """The end of it, shut: a dark plate across."""
    for u in (t, t + 1):
        for k in range(-1, 6): dot(im, u, LO + k, DARK if u == t or k in (-1, 5) else MID, ns)


def box(im):
    """Where it turns or parts: a fitting."""
    for y in range(4, 11):
        for x in range(4, 11):
            if (x in (4, 10)) and (y in (4, 10)): continue
            c = DARK if x == 10 or y == 10 else WHITE if x == 4 or y == 4 else MID if x == 9 or y == 9 else LIGHT
            im.putpixel((x, y), c + (255,))
    for (x, y) in ((6, 6), (7, 6), (6, 7), (7, 7)): im.putpixel((x, y), BLUE + (255,))


def tile(m):
    im = new()
    arms = [(1, 0, 7, True), (4, 7, T, True), (8, 0, 7, False), (2, 7, T, False)]
    if m == 0: arms = [(0, 3, 13, False)]
    on = [a for a in arms if m == 0 or m & a[0]]
    for _, a, b, ns in on: shade(im, a, b, ns)
    for _, a, b, ns in on: run(im, a, b, ns)
    if m == 0: lid(im, 3, False); lid(im, 12, False)
    elif m in (1, 4): lid(im, 7 if m == 1 else 6, True)
    elif m in (2, 8): lid(im, 6 if m == 2 else 7, False)
    elif m in (5, 10): collar(im, 7, m == 5)
    else: box(im)
    return im


def over(ns):
    """Over a power line: straight on, held up at both sides."""
    im = new()
    shade(im, 0, T, ns); run(im, 0, T, ns)
    for t in (2, 12): collar(im, t, ns, LIGHT)
    return im


def under(ns):
    """Under track: down at one side of its bed, up at the other."""
    im = new()
    for a, b, c in ((0, 2, 1), (14, T, 13)): shade(im, a, b, ns); run(im, a, b, ns); collar(im, c, ns, LIGHT)
    return im


def pipe_sheet():
    out = Image.new('RGBA', (T * 16, T * 2))
    for m in range(16): out.paste(tile(m), (m * T, 0))
    for i, im in enumerate((over(False), over(True), under(False), under(True))): out.paste(im, (i * T, T))
    return out


def sheet(pipe):
    """The shapes on rust ground, beside track, an air plant and a tank, 1 and 3 times."""
    trk = Image.open(os.path.join(VEHICLES, 'marstrack.png')).convert('RGBA')
    W, H = 24, 12
    g = mars_ground(W, H, 2, 3)
    lines = {(x, 6) for x in range(4, 20)} | {(9, y) for y in range(3, 10)} | {(15, y) for y in range(6, 10)} | {(x, 3) for x in range(9, 13)} | {(18, 5), (18, 4), (22, 2)}
    rail = {(x, 10) for x in range(1, 14)} | {(12, y) for y in range(5, 11)} | {(1, y) for y in range(4, 11)}
    def mask(s, x, y): return sum(b for b, (dx, dy) in {1: (0, -1), 2: (1, 0), 4: (0, 1), 8: (-1, 0)}.items() if (x + dx, y + dy) in s)
    def cut(im, x, y): return im.crop((x * T, y * T, x * T + T, y * T + T))
    for (x, y) in rail: paste(g, cut(trk, mask(rail, x, y), 0), x * T, y * T)
    for (x, y) in lines:
        m = mask(lines, x, y)
        if (x, y) == (4, 6): m |= 8
        paste(g, cut(pipe, 2, 1) if (x, y) in rail else cut(pipe, m, 0), x * T, y * T)
    paste(g, Image.open(os.path.join(OUT, 'mars_airplant.png')).convert('RGBA'), 1 * T + 0, 5 * T)
    big = Image.new('RGB', (W * T * 3, H * T * 4))
    big.paste(g.resize((W * T * 3, H * T * 3), Image.NEAREST)); big.paste(g, (0, H * T * 3))
    big.save(os.path.join(SHEETS, 'pipe.png'))


if __name__ == '__main__':
    p = pipe_sheet()
    p.save(os.path.join(VEHICLES, 'marspipe.png'), optimize=True)
    print('pipe', p.size)
    if 'sheet' in sys.argv: sheet(p)

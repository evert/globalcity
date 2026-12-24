"""Woods at 32 px a tile: one mass of crowns of many sizes, laid out over 4x4 tiles, that cross the tiles' edges.

Three kinds of crown, so that a tile needs to know no more than its neighbours: those within a tile; those over the edge
of two tiles, drawn when both are woods; those over the corner of four, kept apart and laid on top when all four are.

  python3 art/prototype/farm/hires/woods32.py   -> client/public/assets/farm32/woods.png
      32x32 cells. Row: (x & 3) + 4 * (y & 3). Columns 0-15: the sides where the woods go on (1 N, 2 E, 4 S, 8 W);
      16-19: over those, the corner NE, SE, SW, NW when both its sides and the diagonal are woods too
"""
import math
import os
from PIL import Image
from land32 import *  # noqa

N = 4
SIDES = ((0, -1), (1, 0), (0, 1), (-1, 0))
CORNERS = ((1, -1), (1, 1), (-1, 1), (-1, -1))
MID = 20


def rnd(x, y, k):
    return h(x % N * 7 + 3, y % N * 5 + 1, 300 + k)


def pick(x, y, k, a, b):
    return a + int(rnd(x, y, k) * (b - a + 1))


def leaves(r, seed):
    """One crown, alone. Lit from the north-west; only its foot is dark, so that crowns run together."""
    o = Image.new('RGBA', (2 * MID, 2 * MID))
    for j in range(-r - 2, r + 3):
        for i in range(-r - 2, r + 3):
            a = math.atan2(j, i)
            edge = r * (0.92 + 0.1 * math.sin(a * 5 + seed) + 0.07 * math.sin(a * 3 + seed * 2))
            d = math.hypot(i, j)
            if d > edge:
                continue
            t = (i + j * 1.2) / r + (h((i + 40) // 2, (j + 40) // 2, seed) - 0.5) * 1.5
            c = LEAF if t < 0.35 else FOREST
            if d > edge - 1.5 and i + j > r * 0.7 and h((i + 40) // 2, (j + 40) // 2, seed + 1) < 0.75:
                c = DEEP
            put(o, MID + i, MID + j, c)
    return o


_leaves = {}


def lay(im, a, b, r, seed):
    if (r, seed) not in _leaves:
        _leaves[(r, seed)] = leaves(r, seed)
    o = Image.new('RGBA', im.size)
    o.paste(_leaves[(r, seed)], (a - MID, b - MID))
    im.alpha_composite(o)


def seed_of(x, y, k):
    return (x % N) * 31 + (y % N) * 57 + k * 11


def inner(x, y):
    """Crowns within the tile: a few big ones, small ones in what is left."""
    out = []
    for k in range(60):
        r = pick(x, y, 10 + 3 * k, 7, 10) if k < 12 else pick(x, y, 10 + 3 * k, 4, 6)
        a, b = pick(x, y, 11 + 3 * k, r + 1, 30 - r), pick(x, y, 12 + 3 * k, r + 1, 30 - r)
        if all(math.hypot(a - p, b - q) > (r + s) * 0.72 for p, q, s, _ in out):
            out.append((a, b, r, seed_of(x, y, k)))
    return out


def east(x, y):
    """Crowns over the edge between a tile and the one east of it, clear of what lies north and south."""
    if rnd(x, y, 200) < 0.45:  # two small ones
        return [(32 + pick(x, y, 201, -3, 3), pick(x, y, 202, 6, 8), 5, seed_of(x, y, 70)), (32 + pick(x, y, 203, -3, 3), pick(x, y, 204, 18, 20), pick(x, y, 205, 5, 6), seed_of(x, y, 71))]
    r = pick(x, y, 206, 7, 11)
    return [(32 + pick(x, y, 207, -5, 5), pick(x, y, 208, r + 1, max(r + 1, 26 - r)), r, seed_of(x, y, 72))]


def south(x, y):
    if rnd(x, y, 210) < 0.45:
        return [(pick(x, y, 211, 6, 8), 32 + pick(x, y, 212, -3, 3), 5, seed_of(x, y, 73)), (pick(x, y, 213, 18, 20), 32 + pick(x, y, 214, -3, 3), pick(x, y, 215, 5, 6), seed_of(x, y, 74))]
    r = pick(x, y, 216, 7, 11)
    return [(pick(x, y, 217, r + 1, max(r + 1, 26 - r)), 32 + pick(x, y, 218, -5, 5), r, seed_of(x, y, 75))]


def over_corner(x, y):
    """The crowns over the south-east corner of a tile: a big one, and small ones where it leaves the corner open."""
    a, b, r = pick(x, y, 220, -5, 5), pick(x, y, 221, -5, 5), pick(x, y, 222, 7, 11)
    out = [(32 + a, 32 + b, r, seed_of(x, y, 76))]
    for k, (i, j) in enumerate(((-5, -5), (5, -4), (-4, 5), (5, 5))):
        if math.hypot(i - a, j - b) > r - 3:
            out.append((32 + i, 32 + j, 5 + k % 2, seed_of(x, y, 77 + k)))
    return sorted(out, key=lambda q: (q[1], q[0]))


def notch(k, u, v):
    """Whether a place is in the rounded bit of a tile's corner k."""
    dx, dy = CORNERS[k]
    return math.hypot(T - 0.5 - u if dx > 0 else u + 0.5, T - 0.5 - v if dy > 0 else v + 0.5) < 9


def tile(m, x, y):
    im = Image.new('RGBA', (N * T, N * T))
    ground(im, x, y)
    im = im.crop((x * T, y * T, x * T + T, y * T + T))
    n, e, s, w = (m >> k & 1 for k in range(4))
    spots = []
    for a, b, r, seed in inner(x, y):
        a = a if w else max(a, r + 2)
        a = a if e else min(a, 27 - r)
        b = b if n else max(b, r + 1)
        b = b if s else min(b, 26 - r)
        spots.append((a, b, r, seed))
    if e:
        spots += east(x, y)
    if w:
        spots += [(a - 32, b, r, k) for a, b, r, k in east(x - 1, y)]
    if s:
        spots += south(x, y)
    if n:
        spots += [(a, b - 32, r, k) for a, b, r, k in south(x, y - 1)]
    for a, b, r, _ in spots:  # the shadow on the ground
        for j in range(-r, r + 6):
            for i in range(-r, r + 6):
                if (i - 3) ** 2 + (j - 5) ** 2 <= r * r:
                    put(im, a + i, b + j, SAND)
    for v in range(T):
        for u in range(T):
            d = min(v if not n else 99, 26 - u if not e else 99, 25 - v if not s else 99, u if not w else 99)
            if any(m >> i & 1 and m >> j & 1 and notch(k, u, v) for k, (i, j) in enumerate(((0, 1), (1, 2), (2, 3), (3, 0)))):
                continue  # (the corner cell fills it, if there are woods beyond)
            if d >= 5 + 3 * h(u // 3, v // 3, 320 + x + 4 * y):
                put(im, u, v, DEEP if h(u // 2, v // 2, 340) < 0.25 else FOREST)
    for a, b, r, seed in sorted(spots, key=lambda q: (q[1], q[0])):
        lay(im, a, b, r, seed)
    return im


def corner(k, x, y):
    im = Image.new('RGBA', (T, T))
    for v in range(T):
        for u in range(T):
            if notch(k, u, v):
                put(im, u, v, FOREST)
    dx, dy = CORNERS[k]
    for a, b, r, seed in over_corner(x - (dx < 0), y - (dy < 0)):
        lay(im, a - 32 * (dx < 0), b - 32 * (dy < 0), r, seed)
    return im


def place(im, sheet, cells, x, y):
    """Woods on the map at tile x, y. cells: a test for woods. sheet: woods.png, recoloured."""
    row = (x & 3) + 4 * (y & 3)
    m = sum(1 << k for k, (dx, dy) in enumerate(SIDES) if cells(x + dx, y + dy))
    cols = [m] + [16 + k for k, (dx, dy) in enumerate(CORNERS) if cells(x + dx, y) and cells(x, y + dy) and cells(x + dx, y + dy)]
    for c in cols:
        im.alpha_composite(sheet.crop((c * T, row * T, c * T + T, row * T + T)), (x * T, y * T))


def main():
    o = Image.new('RGBA', (20 * T, N * N * T))
    for y in range(N):
        for x in range(N):
            for c in range(20):
                o.paste(tile(c, x, y) if c < 16 else corner(c - 16, x, y), (c * T, (x + N * y) * T))
    o.save(os.path.join(ROOT, 'client/public/assets/farm32/woods.png'), optimize=True)


if __name__ == '__main__':
    main()

"""The farm at 32 px a tile: how the land is drawn. Ground, tree crowns, water's edge, paved road, dirt track, pasture and
fence, and the plants of the fields, from the same shapes as the 16 px art. The sheets are made from these in tiles32.py,
pieces32.py and fields32.py."""
import math
import os
import sys
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from farmpal import *  # noqa
from ground import TRACK, TRACKRUT, TRACKEDGE, RAIL

T = 32
DEEP = rgb(0x005200)      # the darkest leaves
TAR2 = rgb(0x4a4a4a)
EAR = rgb(0xf8dc78)
RAILTOP = rgb(0x8a6440)
SHADE = {DIRT: SAND, TRACK: TRACKRUT, TRACKRUT: rgb(0x8c7048), LEAF: FOREST, SAND: rgb(0x7a6238), FOREST: DEEP, SOIL: FURROW}


def put(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), c + (255,))


def get(im, x, y):
    return im.getpixel((x, y))[:3] if 0 <= x < im.width and 0 <= y < im.height else None


def dim(im, x, y):
    c = SHADE.get(get(im, x, y))
    if c:
        put(im, x, y, c)


def stamp(im, x, y, rows, colours):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != '.':
                put(im, x + i, y + j, colours[ch])


def sprig(im, x, y, c=FOREST):
    """A tuft of grass: three blades."""
    for dx, dy in ((0, 0), (1, 1), (2, 0), (1, 0), (3, -1), (-1, -1)):
        put(im, x + dx, y + dy, c)


# ---- bare ground: stones with a shaded side, a few cracks ----
def ground(im, x, y):
    X, Y = x * T, y * T
    im.paste(DIRT + (255,), (X, Y, X + T, Y + T))
    for n in range(5):
        a, b, r = X + int(h(x, y, n) * 30), Y + int(h(x, y, n + 10) * 30), h(x, y, n + 20)
        if r < 0.62:
            put(im, a, b, DK)
            put(im, a + 1, b, SAND)
            if r < 0.3:
                put(im, a, b + 1, DK)
                put(im, a + 1, b + 1, SAND)
        elif r < 0.8:
            for i in range(4):
                put(im, a + i, b + (i > 1), SAND)


# ---- woods: crowns, one behind the other ----
def crown(im, cx, cy, r, seed, shadow=True):
    r2 = r + 2
    if shadow:
        for j in range(-r2, r2 + 4):
            for i in range(-r2, r2 + 4):
                if (i - 3) ** 2 + (j - 3) ** 2 <= r * r:
                    dim(im, cx + i, cy + j)
    for j in range(-r2, r2 + 1):
        for i in range(-r2, r2 + 1):
            a = math.atan2(j, i)
            edge = r * (0.9 + 0.12 * math.sin(a * 5 + seed) + 0.06 * math.sin(a * 9 + seed * 2))
            d = math.hypot(i, j)
            if d > edge:
                continue
            t = (i + j) / r + (h((cx + i) // 2, (cy + j) // 2, seed) - 0.5) * 1.1
            c = LEAF if t < 0.1 else FOREST if t < 0.95 else DEEP
            if d > edge - 1.2 and i + j > 0:
                c = DEEP
            put(im, cx + i, cy + j, c)


# ---- water: the shore of the 16 px tiles, its steps smoothed, a bank with a wet line ----
def water(im, old, cells):
    """old: the 16 px scene, for the shape of the shore."""
    def wet(px, py):
        px, py = min(max(px, 0), old.width - 1), min(max(py, 0), old.height - 1)
        return get(old, px, py) in (WATER, BLUE)

    def depth(X, Y):
        """How much of the place around is water, 0 to 1."""
        n = t = 0
        for j in range(-2, 3):
            for i in range(-2, 3):
                w = 3 - max(abs(i), abs(j))
                t += w
                n += w * wet((X + i * 2) // 2, (Y + j * 2) // 2)
        return n / t
    for (x, y) in cells:
        for Y in range(y * T, y * T + T):
            for X in range(x * T, x * T + T):
                d = depth(X, Y) + (h(X // 3, Y // 3, 81) - 0.5) * 0.12
                if d > 0.56:
                    put(im, X, Y, WATER if d > 0.7 else rgb(0x9c9cf4))  # (the shallows lighter)
                elif d > 0.46:
                    put(im, X, Y, rgb(0x6a5430))
                elif d > 0.22:
                    put(im, X, Y, SAND)
    for (x, y) in cells:  # waves
        for n in range(5):
            a, b = x * T + int(h(x, y, 90 + n) * 27), y * T + int(h(x, y, 95 + n) * 30)
            wave = ((0, 1), (1, 0), (2, 0), (3, 1), (4, 1), (5, 0))[:4 + n % 3]
            if all(get(im, a + i, b + j) == WATER for i, j in wave):
                for i, j in wave:
                    put(im, a + i, b + j, BLUE)


# ---- the paved road: its lines exactly where the 16 px road's are, so that one runs on into the other ----
def road(im, x, y, m):
    X, Y = x * T, y * T
    ground(im, x, y)
    n, e, s, w = m & 1, m & 2, m & 4, m & 8

    def what(i, j):
        """. verge, - tar, # the black line on its south and west sides"""
        if j < 4 or j >= 28:
            if not (n if j < 4 else s):
                return '.'
            return '.' if i < 4 or i >= 28 else '#' if i < 6 else '-'
        if i < 4:
            return '.' if not w else '#' if j >= 26 else '-'
        if i >= 28:
            return '.' if not e else '#' if j >= 26 else '-'
        if i < 6 and not w or j >= 26 and not s:
            return '#'
        return '-'
    for j in range(T):
        for i in range(T):
            q = what(i, j)
            if q == '.':
                # a worn edge: grit on the verge along the lit sides
                if (what(min(31, i + 0), min(31, j + 1)) == '-' or what(max(0, i - 1), j) == '-') and h(X + i, Y + j, 60) < 0.45:
                    put(im, X + i, Y + j, SAND)
                continue
            c = K if q == '#' else TAR2 if h((X + i) // 3, (Y + j) // 2, 61) < 0.06 else DK
            put(im, X + i, Y + j, c)
    through_v, through_h = n and s, e and w
    if through_v or (n or s) and not (e or w):
        for j in range(T):
            if j % 16 in range(4, 12):
                put(im, X + 16, Y + j, W)
                put(im, X + 17, Y + j, W)
    if (through_h or (e or w) and not (n or s)) and not through_v:
        for i in range(T):
            if i % 16 in range(4, 12):
                put(im, X + i, Y + 14, W)
                put(im, X + i, Y + 15, W)
    if bin(m).count('1') == 3:  # the crossing, over the arm that ends here
        for k in range(6, 26, 4):
            for q in range(2):
                for r in range(4):
                    a, b = (27 + r, k + q) if through_v and e else (r + 1, k + q) if through_v else (k + q + 2, 27 + r) if s else (k + q + 2, r + 1)
                    put(im, X + a, Y + b, W)
    elif h(x, y, 62) < 0.25:  # a crack
        a, b = 6 + int(h(x, y, 63) * 14), 5 + int(h(x, y, 64) * 5)
        for i, j in ((0, 0), (1, 1), (2, 1), (3, 2), (3, 3), (4, 4)):
            put(im, X + (a + i if e or w else b + j + 2), Y + (b + j if e or w else a + i), K)


# ---- the dirt track ----
def dist(mask, i, j):
    cx, cy = i + 0.5 - 16, j + 0.5 - 16
    sides = [k for k in range(4) if mask >> k & 1]
    if len(sides) == 2 and (sides[1] - sides[0]) % 2 == 1:
        ex, ey = (16 if mask & 2 else -16), (16 if mask & 4 else -16)
        return abs(math.hypot(cx - ex, cy - ey) - 16)
    best = math.hypot(cx, cy) if len(sides) < 2 else 99
    for k in sides:
        dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[k]
        along, across = cx * dx + cy * dy, abs(cx * dy + cy * dx)
        best = min(best, across if along > 0 else math.hypot(cx, cy))
    return best


def track_px(X, Y, d):
    """The colour of the track at a place `d` px from its middle, or None."""
    rag = h(X // 2, Y // 2, 65) * 2.2
    if d < 3 and h(X // 2, Y // 3, 66) < 0.3 and h(X, Y, 67) < 0.8:
        return FOREST if h(X, Y, 68) < 0.6 else LEAF
    if 4 <= d < 8:  # where the wheels go: worn, the tread's marks across
        return TRACKEDGE if h(X // 3, Y // 3, 69) < 0.05 else rgb(0x9c7c4c) if 5 <= d < 7 and (X + Y) % 4 == 0 else TRACKRUT
    if d < 9.5 + rag * 0.5:
        return TRACK if h(X // 2, Y, 70) > 0.06 else TRACKRUT
    if d < 11 + rag * 0.6:
        return SAND
    return None


def track(im, x, y, m):
    for j in range(T):
        for i in range(T):
            c = track_px(x * T + i, y * T + j, dist(m, i, j))
            if c:
                put(im, x * T + i, y * T + j, c)


def track_join(im, x, y, k):
    """On the road's tile, over its verge (and its black line): side k (0 north...) leads to a track."""
    for j in range(6 if k in (2, 3) else 4):
        for i in range(T):
            d = abs(i + 0.5 - 16) - j * 0.7
            a, b = i, j
            for _ in range(k):
                a, b = T - 1 - b, a
            c = track_px(x * T + a, y * T + b, max(d, 3.2 if d < 4 else d))
            if c:
                put(im, x * T + a, y * T + b, c)


# ---- pasture and fence ----
def pasture(im, x, y):
    X, Y = x * T, y * T
    im.paste(LEAF + (255,), (X, Y, X + T, Y + T))
    for n in range(9):
        a, b = X + int(h(x, y, n + 100) * 28) + 1, Y + int(h(x, y, n + 110) * 28) + 1
        r = h(x, y, n + 120)
        if r < 0.72:
            sprig(im, a, b)
        else:
            for i in range(4):
                put(im, a + i, b, SAND)
                put(im, a + 1 + i // 2, b + 1, SAND)


def fence(im, x, y, m, gate=False):
    """m: the open sides, as edge.png."""
    X, Y = x * T, y * T

    def post(a, b):
        for j in range(8):
            put(im, X + a, Y + b + j, W)
            put(im, X + a + 1, Y + b + j, LG if j else W)
        dim(im, X + a + 2, Y + b + 7)
        dim(im, X + a + 3, Y + b + 7)
    for side, a in ((8, 2), (2, 28)):
        if m & side:
            for j in range(6 if m & 1 else 0, 28 if m & 4 else 32):
                put(im, X + a, Y + j, RAILTOP)
                put(im, X + a + 1, Y + j, RAIL)
                dim(im, X + a + 2, Y + j)
            for b in (2, 12, 22) if m & 1 else (0, 11, 22):
                post(a, b)
    for side, b in ((1, 2), (4, 22)):
        if m & side:
            open_ = gate and side == 1
            for i in range(4 if m & 8 else 0, 28 if m & 2 else 32):
                if open_ and 8 <= i < 24:
                    continue
                for r in (1, 4):
                    put(im, X + i, Y + b + r, RAILTOP)
                    put(im, X + i, Y + b + r + 1, RAIL)
                dim(im, X + i, Y + b + 8)
            for a in (6, 24) if open_ else (2, 12, 22) if m & 8 else (0, 11, 22, 28) if m & 2 else (0, 11, 22):
                post(a, b)


# ---- the fields ----
BUSH = ['..llll..', '.lllldl.', 'llldllld', 'lldlldld', '.dlldddd', '..dddDD.', '...DDD..']
BUSH2 = ['...lll..', '.lldlll.', 'lllllldd', 'ldlldlld', 'lldldddD', '.dddddD.', '..DDD...']
CORN = [['...1....', '..121...', '.1.1.1..', 'l..l..l.', '.l.ll.ll', '.lldll.l', 'l.ldl..d', '.lldyl..', 'd.ddyll.', '..ddld.l', '..dd..d.', '..dd....'],
        ['....1...', '..121...', '..1.1...', '.l.l..l.', 'l.lll.l.', '..ldlll.', '.lldl..l', 'llyd.l..', 'd.ydldl.', '.lddd.d.', '.d.d....', '..dd....']]
SPUD = ['...ll..ll...', '.llllllldl..', 'lldlllldllld', 'lllldllllldd', 'dlldlldlldld', '.dddddddddD.', '..DD.DDDD...']

"""A trial of the farm at 32 px a tile: the land. Ground, woods, water's edge, paved road, dirt track, pasture and fence,
and the fields. Each is drawn anew for its place on the map (x, y in tiles), from the same shapes as the 16 px art."""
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


def woods(im, cells):
    spots = []
    for (x, y) in cells:
        for n, (a, b) in enumerate(((8, 7), (24, 9), (9, 22), (25, 24))):
            a += int(h(x, y, n + 30) * 7) - 3
            b += int(h(x, y, n + 40) * 7) - 3
            spots.append((y * T + b, x * T + a, 9 + int(h(x, y, n + 50) * 3), x * 7 + y * 13 + n))
    for b, a, r, s in spots:  # the shadows, on the ground only
        for j in range(-r, r + 6):
            for i in range(-r, r + 6):
                if (i - 3) ** 2 + (j - 5) ** 2 <= r * r and get(im, a + i, b + j) == DIRT:
                    put(im, a + i, b + j, SAND)
    for b, a, r, s in sorted(spots):
        crown(im, a, b, r, s, shadow=False)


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
        elif r < 0.84:  # a daisy
            for q in ((0, -1), (-1, 0), (1, 0), (0, 1)):
                put(im, a + q[0], b + q[1], W)
            put(im, a, b, YELLOW)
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


def soil(im, x, y, pitch=8):
    X, Y = x * T, y * T
    for j in range(T):
        for i in range(T):
            a, b = X + i, Y + j
            c = SOIL if b % pitch < pitch * 0.6 else FURROW
            if h(a // 2, b, 71) < 0.07:
                c = FURROW if c == SOIL else SOIL
            put(im, a, b, c)


def field(im, cells, crop):
    x0, x1 = min(c[0] for c in cells) * T, max(c[0] for c in cells) * T + T
    y0, y1 = min(c[1] for c in cells) * T, max(c[1] for c in cells) * T + T
    box = Image.new('RGBA', im.size)
    for c in cells:
        soil(box, c[0], c[1], 16 if crop in ('corn', 'potato') else 8)
    green = {'l': LEAF, 'd': FOREST, 'D': DEEP, '1': STRAW, '2': GOLD, 'y': YELLOW, 'w': W}
    if crop in ('ripe', 'wheat'):
        # drilled in lines, 6 px apart: ears, then the stems, then the dark between two lines
        lit, body, low = (EAR, GOLD, GOLDDK) if crop == 'ripe' else (rgb(0x7cf27c), LEAF, FOREST)
        for y in range(y0, y1):
            for x in range(x0, x1):
                lean = int(h(x // 2, y // 6, 72) * 2)
                r, plant = (y + lean) % 6, h(x // 2, (y + lean) // 6, 73)
                c = body
                if r == 0:
                    c = lit if x % 2 == 0 and plant < 0.75 else body
                elif r == 1:
                    c = lit if plant < 0.3 and x % 2 == 0 else body
                elif r in (2, 3):
                    c = low if h(x, y // 6, 97) < 0.2 else body
                elif r == 4:
                    c = body if x % 2 == 0 else low
                else:
                    c = low if h(x // 3, y // 6, 98) < 0.72 else body
                put(box, x, y, c)
    elif crop == 'canola':
        for y in range(y0, y1):
            for x in range(x0, x1):
                put(box, x, y, BLOOMDK if h(x // 3, y // 3, 74) < 0.6 else FOREST if h(x // 2, y // 2, 74) < 0.5 else LEAF)
        for y in range(y0, y1, 4):
            for x in range(x0 - 4, x1, 4):
                r = h(x, y, 75)
                if r < 0.05:
                    continue
                a, b = x + int(h(x, y, 76) * 3), y + int(h(x, y, 77) * 2)
                stamp(box, a, b, ['.bb.', 'bBbb', 'bbbo', '.oo.'] if r < 0.55 else ['.bb..', 'bbBb.', 'bbbbo', '.boo.'], {'b': BLOOM, 'B': rgb(0xfff88c), 'o': BLOOMDK})
    elif crop == 'soy':
        for y in range(y0, y1, 8):
            for x in range(x0 - 8, x1, 8):
                a = x + (4 if y // 8 % 2 else 0)
                for i in range(2, 9):
                    put(box, a + i, y + 7, FURROW)
                stamp(box, a, y, BUSH if h(x, y, 78) < 0.5 else BUSH2, green)
    elif crop == 'corn':
        for y in range(y0 - 16, y1, 16):
            for x in range(x0, x1):  # the shade between two rows
                for j in (13, 14, 15):
                    put(box, x, y + j, FURROW if j < 14 else rgb(0x453020))
            for x in range(x0 - 4, x1, 6):
                stamp(box, x + int(h(x, y, 79) * 2), y + 1 + int(h(x, y, 80) * 2), CORN[int(h(x, y, 82) * 2)], green)
    elif crop == 'potato':
        for y in range(y0, y1, 16):
            for x in range(x0 - 6, x1, 11):
                for i in range(11):
                    put(box, x + i, y + 10, FURROW)
                stamp(box, x, y + 2 + int(h(x, y, 83) * 2), SPUD, green)
                for n in range(3):  # flowers: white, a yellow heart
                    if h(x, y, 84 + n) < 0.62:
                        a, b = x + 2 + n * 3, y + 4 + int(h(x, y, 87 + n) * 4)
                        for q in ((0, -1), (-1, 0), (1, 0), (0, 1)):
                            put(box, a + q[0], b + q[1], W)
                        put(box, a, b, YELLOW)
    elif crop == 'clover':
        for y in range(y0, y1):
            for x in range(x0, x1):
                put(box, x, y, LEAF)
        for y in range(y0, y1, 5):
            for x in range(x0, x1, 6):
                a, b, r = x + int(h(x, y, 91) * 3), y + int(h(x, y, 92) * 2), h(x, y, 93)
                if r < 0.62:  # three leaves
                    stamp(box, a, b, ['.d.', 'd.d'], green)
                elif r < 0.86:
                    stamp(box, a, b, ['.p.', 'pPp', 'ppo', '.d.'], {'p': PINK, 'P': W, 'o': rgb(0xc870a8), 'd': FOREST})
    for (x, y) in cells:
        im.paste(box.crop((x * T, y * T, x * T + T, y * T + T)), (x * T, y * T))

    # the rim: a ragged grass verge, and the headland inside it
    def inside(X, Y):
        return (X // T, Y // T) in cells
    for (x, y) in cells:
        for j in range(T):
            for i in range(T):
                if 5 <= i < 27 and 5 <= j < 27:
                    continue
                X, Y = x * T + i, y * T + j
                d = 9
                for r in range(1, 5):
                    if not all(inside(X + a * r, Y + b * r) for a in (-1, 0, 1) for b in (-1, 0, 1)):
                        d = r
                        break
                d -= h(X // 2, Y // 2, 95) < 0.35
                if d <= 2:
                    put(im, X, Y, LEAF if h(X, Y // 2, 96) < 0.3 else FOREST)
                elif d <= 4:
                    put(im, X, Y, WETFURROW)

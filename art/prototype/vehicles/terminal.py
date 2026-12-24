"""The container terminal (shared/src/terminal.ts): five kinds (its quay to the north, south, east or west, or inland
without), each with its stacks at five heights, and its cranes, which the client draws itself (client/src/tradecraft.ts).

One pixel cubes, seen as the other buildings are: a unit up moves a point one pixel up and one to the right.

  python3 art/prototype/vehicles/terminal.py   -> client/public/assets/buildings/terminal_*.png (five frames, side by
      side; again with steel coils, with glass, and with both) and terminal_*-night.png, client/public/assets/vehicles/cranes.png; terminal_preview.png here
"""
import os
import random
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '../../../client/public/assets')
W, H = 128, 80
M = 32  # room round the footprint on the cranes' frames
LEVELS = 5

K = (0, 0, 0)
DK = (63, 63, 63)
GR = (127, 127, 127)
LG = (191, 191, 191)
WH = (255, 255, 255)
YEL = (255, 255, 0)
RED = (191, 63, 46)
ORANGE = (230, 126, 34)
BLUE = (62, 110, 190)
TEAL = (56, 142, 142)
GREEN = (63, 127, 63)
TAN = (204, 127, 102)
BROWN = (153, 127, 76)
GLASS = (102, 102, 230)
BOXES = [RED, BLUE, ORANGE, TEAL, LG, GREEN, TAN]


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


class Scene:
    def __init__(self):
        self.v = {}

    def box(self, x, y, z, w, d, h, c):
        """w along x, d along y, h up; c a colour, or a function of (dx, dy, dz)."""
        for i in range(w):
            for j in range(d):
                for k in range(h):
                    q = c(i, j, k) if callable(c) else c
                    if q:
                        self.v[(x + i, y + j, z + k)] = q

    def paint(self, im, ox=0, oy=0, shadow=None, skew=1):
        """`skew` 0: upright (thin, tall things, which would lean)."""
        px = im.load()
        if shadow:
            for (x, y, z) in self.v:
                a, b = x + ox + z // 2 + 1, y + oy
                if 0 <= a < im.width and 0 <= b < im.height and px[a, b][3] and px[a, b][:3] in (LG, GR, WH, YEL):
                    px[a, b] = shadow + (255,)
        for (x, y, z) in sorted(self.v, key=lambda p: (p[1], p[2], -p[0])):
            c = self.v[(x, y, z)]
            if (x, y, z + 1) in self.v:
                c = shade(c, 0.6 if (x, y + 1, z) not in self.v else 0.8)
            a, b = x + z * skew + ox, y - z + oy
            if 0 <= a < im.width and 0 <= b < im.height:
                px[a, b] = c + (255,)


def container(s, x, y, z, c, along=True):
    """9 x 4 x 4: its roof ribbed; `along` x, or y."""
    w, d = (9, 4) if along else (4, 9)
    s.box(x, y, z, w, d, 4, lambda i, j, k: shade(c, 0.86) if k == 3 and (i if along else j) % 2 == 1 else c)


def ground(side, rnd):
    im = Image.new('RGBA', (W, H), LG + (255,))
    px = im.load()
    for _ in range(170):
        x, y = rnd.randrange(W), rnd.randrange(H)
        for i in range(rnd.choice((1, 1, 2))):
            if x + i < W:
                px[x + i, y] = GR + (255,)
    # the track: Grand Central's, which is the rail tiles'
    gc = Image.open(os.path.join(ASSETS, 'buildings/grandcentral.png')).convert('RGBA').crop((0, 34, 96, 47))
    ry = 0 if side == 's' else H - 16
    im.paste(GR + (255,), (0, ry, W, ry + 16))
    im.paste(gc.crop((0, 0, 96, 13)), (0, ry + 2))
    im.paste(gc.crop((0, 0, 32, 13)), (96, ry + 2))
    # a yellow line along it
    ly = ry + 16 if side == 's' else ry - 1
    for x in range(W):
        if x % 6 < 4:
            px[x, ly] = YEL + (255,)
    # the quay: a dark edge with its bollards, and the crane's two rails
    if side in ('n', 's'):
        edge, rails = (0, (2, 13)) if side == 'n' else (H - 1, (H - 3, H - 14))
        for x in range(W):
            px[x, edge] = (WH if x % 12 in (3, 4) else DK) + (255,)
            for r in rails:
                px[x, r] = DK + (255,)
    elif side in ('e', 'w'):
        edge, rails = (0, (2, 13)) if side == 'w' else (W - 1, (W - 3, W - 14))
        for y in range(H - 17):
            px[edge, y] = (WH if y % 12 in (3, 4) else DK) + (255,)
            for r in rails:
                px[r, y] = DK + (255,)
    return im


def yard(side):
    """Where the stacks may stand: x0, y0, x1, y1 on the ground; and the office's place."""
    return {
        's': (4, 32, 98, 62),
        'n': (4, 30, 98, 60),
        'e': (4, 18, 84, 60),
        'w': (18, 18, 98, 60),
        'inland': (4, 18, 98, 60),
    }[side]


def office(s, x, y, lit=None):
    """Offices, two floors, with the control room on the roof."""
    s.box(x, y, 0, 15, 12, 10, lambda i, j, k: GLASS if k in (3, 7) and (i % 3 != 0 if j == 11 else j % 3 != 0) else WH)
    s.box(x + 1, y + 1, 9, 13, 10, 1, GR)
    s.box(x + 2, y + 3, 10, 3, 3, 2, LG)
    s.box(x + 8, y + 5, 10, 4, 3, 2, LG)


def stacks(s, side, level, seed):
    """The containers: a few always about the yard, up to three high all over at the last level."""
    x0, y0, x1, y1 = yard(side)
    rnd = random.Random(seed)
    cols = (x1 - x0) // 10
    rows = []
    y = y0
    n = 0
    while y + 4 <= y1:
        rows.append(y)
        n += 1
        y += 4 if n % 2 else 11  # pairs of rows, a lane between
    slots = [(c, r) for r in range(len(rows)) for c in range(cols) if (c + 1) % 5]
    rank = {q: i for i, q in enumerate(rnd.sample([(c, r, t) for t in range(3) for c, r in slots], len(slots) * 3))}
    # a slot's boxes come one on another: lower tiers first, the odd one ahead
    order = sorted(rank, key=lambda q: q[2] * len(slots) * 0.62 + rank[q] % len(slots))
    show = order[: int(len(order) * (0.12 + 0.86 * level / (LEVELS - 1)))]
    have = {}
    for c, r, _ in show:
        have[(c, r)] = have.get((c, r), 0) + 1
    for (c, r), h in have.items():
        for t in range(h):
            container(s, x0 + c * 10, rows[r], t * 4, BOXES[(c * 5 + r * 3 + t * 4 + seed) % len(BOXES)])


def office_at(side):
    return {'s': (101, 40), 'n': (101, 46), 'e': (92, 30), 'w': (101, 30), 'inland': (102, 34)}[side]


COIL, COIL_TOP, COIL_EYE = (150, 160, 176), (222, 228, 236), (40, 44, 54)


def coils(s, side):
    """Coils of steel by the office, on their sides in two rows."""
    x0, y0 = {'s': (103, 55), 'n': (103, 28), 'e': (87, 46), 'w': (102, 47), 'inland': (103, 50)}[side]
    for r in range(2):
        for n in range(3 if r else 4):
            s.box(x0 + n * 5 - r * 2, y0 + r * 5, 0, 4, 3, 4, lambda i, j, k: None if k == 3 and i in (0, 3) else COIL_EYE if j == 2 and k in (1, 2) and i in (1, 2) else COIL_TOP if k >= 2 else COIL)


PANE, PANE_TOP, RACK = (120, 190, 196), (206, 240, 240), (150, 108, 70)


def panes(s, side):
    """Racks of glass by the office, the panes on edge, next to where the coils lie."""
    x0, y0 = {'s': (100, 64), 'n': (101, 21), 'e': (84, 57), 'w': (99, 58), 'inland': (100, 59)}[side]
    for n in range(2):
        s.box(x0 + n * 11, y0, 0, 9, 3, 5, lambda i, j, k: RACK if i in (0, 8) or k == 0 else PANE_TOP if k == 4 or (i + k) % 6 == 0 else PANE)


def building(side, level, steel=False, glass=False):
    im = ground(side, random.Random(7))
    s = Scene()
    stacks(s, side, level, 3)
    ox, oy = office_at(side)
    if side == 'e':
        ox = 86
    office(s, ox, oy)
    if steel:
        coils(s, side)
    if glass:
        panes(s, side)
    s.paint(im, shadow=(110, 110, 110))
    lamps = Scene()
    for mx, my in masts(side):
        lamps.box(mx, my, 0, 2, 1, 13, lambda i, j, k: DK if i == 1 else WH if k % 2 else LG)
        lamps.box(mx - 1, my, 13, 4, 1, 2, WH)
    lamps.paint(im)
    return im


def masts(side):
    y = 27 if side in ('s', 'n') else 16
    return [(3, y + 34), (50, y + 17), (98, y + 36)] if side != 'w' else [(17, y + 34), (64, y + 17), (98, y + 36)]


def night(side):
    im = Image.new('RGBA', (W, H))
    px = im.load()

    def dot(x, y, c, a=255):
        if 0 <= x < W and 0 <= y < H:
            px[x, y] = c + (a,)

    for mx, my in masts(side):
        x, y = mx + 14, my - 14
        for r, a in ((5, 30), (3, 50), (2, 80)):
            for i in range(-r, r + 1):
                for j in range(-r, r + 1):
                    if i * i + j * j <= r * r + 1:
                        dot(x + i, y + j, (255, 214, 120), a)
        for i in (-1, 0, 1):
            dot(x + i, y, (255, 230, 168))
    ox, oy = office_at(side)
    if side == 'e':
        ox = 86
    for k in (3, 7):
        for i in range(15):
            if i % 3 and (i // 3 + k) % 4:
                dot(ox + i + k, oy + 11 - k, (255, 230, 168))
    return im


# ---- the cranes ----
STEPS = 8
CRANE = (214, 78, 56)


def quay_crane(side, step, box):
    """A ship-to-shore crane over the quay's middle: legs on the two rails, a boom out over the ship, and its trolley
    `step` of STEPS along from the ship to the yard. Worked out for any side, then turned to it."""
    s = Scene()
    top = 17
    cells = {}

    # a: along the quay; b: away from the edge, landwards positive (the edge is 0)
    def put(a, b, z, wa, wb, h, c):
        for i in range(wa):
            for j in range(wb):
                for k in range(h):
                    cells[(a + i, b + j, z + k)] = c

    for a in (-7, 5):
        for b in (2, 12):
            put(a, b, 0, 2, 2, top, CRANE)
            put(a - 1, b, 0, 4, 2, 2, DK)
        put(a, 2, 9, 2, 12, 1, CRANE)
    for b in (2, 12):
        put(-7, b, top - 2, 14, 2, 2, CRANE)
    # the boom: two beams, tied across, a red light at its end
    for a in (-3, 2):
        put(a, -20, top, 1, 40, 2, CRANE)
    for b in range(-20, 21, 8):
        put(-3, b, top, 6, 1, 1, CRANE)
    put(-3, -21, top, 6, 1, 2, WH)
    put(-3, 14, top + 2, 6, 5, 4, WH)  # the engine house
    b = round(-9 + (step / (STEPS - 1)) * 18)
    put(-2, b - 1, top + 2, 4, 3, 1, YEL)
    drop = 9 if 0 < step < STEPS - 1 else 5
    if box:
        for i in range(-4, 5) if side in 'ns' else range(-2, 2):
            for j in range(-2, 2) if side in 'ns' else range(-4, 5):
                for k in range(4):
                    cells[(i, b + j, drop + k)] = shade(ORANGE, 0.86) if k == 3 and (i if side in 'ns' else j) % 2 else ORANGE
    put(-1, b, drop + 4, 2, 1, top - drop - 2, K)
    for (a, b, z), c in cells.items():
        if side == 's':
            p = (W // 2 + a, H - 1 - b, z)
        elif side == 'n':
            p = (W // 2 + a, b, z)
        elif side == 'e':
            p = (W - 1 - b, (H - 16) // 2 + a, z)
        else:
            p = (b, (H - 16) // 2 + a, z)
        s.v[p] = c
    return s


def stacker(box):
    """The truck that takes the containers between the train and the yard, at the west end of the lane along the track;
    for a track on the bottom row (the client moves it for the top one)."""
    s = Scene()
    x, y = 4, H - 19
    s.box(x, y, 0, 13, 3, 2, lambda i, j, k: K if i in (1, 2, 3, 9, 10, 11) else None)
    s.box(x, y, 2, 13, 4, 2, YEL)
    s.box(x + 1, y, 4, 4, 4, 1, YEL)  # the counterweight, at the back
    s.box(x + 6, y, 4, 4, 4, 4, lambda i, j, k: WH if k == 3 else (LG if i == 0 else GLASS))  # the cab
    s.box(x + 13, y + 1, 1, 2, 2, 7, DK)  # its mast
    if box:
        container(s, x + 14, y, 2, TEAL)
    return s


FW, FH = W + 2 * M, H + 2 * M
sheet = Image.new('RGBA', (FW * STEPS * 2, FH * 5))
for r, side in enumerate('nsew'):
    for step in range(STEPS):
        for box in (0, 1):
            im = Image.new('RGBA', (FW, FH))
            quay_crane(side, step, box).paint(im, M, M, skew=0)
            sheet.paste(im, ((step + box * STEPS) * FW, r * FH))
for box in (0, 1):
    im = Image.new('RGBA', (FW, FH))
    stacker(box).paint(im, M, M, skew=0)
    sheet.paste(im, (box * FW, 4 * FH))
sheet.save(os.path.join(ASSETS, 'vehicles/cranes.png'), optimize=True)

SIDES = ['s', 'n', 'e', 'w', 'inland']
S = 3
prev = Image.new('RGBA', (2 * (FW + 8), 5 * FH), (58, 86, 170, 255))
trade = Image.open(os.path.join(ASSETS, 'vehicles/trade.png')).convert('RGBA')
for r, side in enumerate(SIDES):
    strip = Image.new('RGBA', (W * LEVELS * 4, H))
    for lv in range(LEVELS * 4):
        strip.paste(building(side, lv % LEVELS, lv // LEVELS % 2 == 1, lv >= LEVELS * 2), (lv * W, 0))
    strip.save(os.path.join(ASSETS, f'buildings/terminal_{side}.png'), optimize=True)
    night(side).save(os.path.join(ASSETS, f'buildings/terminal_{side}-night.png'), optimize=True)
    for col, lv in enumerate((16, 19)):
        x, y = col * (FW + 8), r * FH
        if side == 'inland':
            prev.paste((0, 200, 0, 255), (x, y, x + FW, y + FH))
        prev.alpha_composite(strip.crop((lv * W, 0, lv * W + W, H)), (x + M, y + M))
        ry = 0 if side == 's' else 64
        if col:
            for i, row in enumerate((0, 1, 2, 1, 2)):
                prev.alpha_composite(trade.crop((2 * 32, row * 32, 3 * 32, row * 32 + 32)), (x + M + 108 - 16 - i * 22, y + M + ry + 8 - 16 + 3))
        g = sheet.crop((col * FW, 4 * FH, col * FW + FW, 5 * FH))
        up = 0 if ry else 42
        prev.alpha_composite(g.crop((0, up, FW - 40, FH)), (x + 40 * col, y))
        if side == 'inland':
            continue
        hd = 2 if side in 'ns' else 4
        cx, cy = {'n': (64, -8), 's': (64, 88), 'e': (136, 32), 'w': (-8, 32)}[side]
        if col:
            prev.alpha_composite(trade.crop((hd * 88, 96, hd * 88 + 88, 184)), (max(0, x + M + cx - 44), max(0, y + M + cy - 44)))
        k = 'nsew'.index(side)
        for dx in (-24, 24) if side in 'ns' else (0,):
            f = (2 + STEPS if dx > 0 else 6) if col else 7
            c = sheet.crop((f * FW, k * FH, f * FW + FW, k * FH + FH))
            prev.alpha_composite(c.crop((max(0, -dx), 0, FW - max(0, dx), FH)), (x + max(0, dx), y))
prev.resize((prev.width * S, prev.height * S), 0).save(os.path.join(HERE, 'terminal_preview.png'))

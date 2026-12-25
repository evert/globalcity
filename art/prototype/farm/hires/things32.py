"""The 32 px trial: the red farm's buildings, a silo on 2x2 tiles, the pump, and the vehicles with their driver."""
import math
from PIL import Image
from land32 import *  # noqa
import buildings as B

BR, BR2, BR3 = B.BARNRED, B.BARNRED2, B.BARNRED3
ROOFSEAM, ROOFLIT = rgb(0x686868), rgb(0x969696)
GLASS, GLINT = rgb(0x34448c), rgb(0x8c9cf0)


class Model:
    """As buildings.py's, a pixel a cube; what is seen of a wall or a roof is a function of the place on it."""
    def __init__(self):
        self.v = {}
        self.roofs = set()

    def box(self, x, y, z, w, d, hh, top, west, south):
        """top(i, j), west(j, k), south(i, k): colours, or functions of the place."""
        def f(c, a, b):
            return c(a, b) if callable(c) else c
        for i in range(w):
            for j in range(d):
                for k in range(hh):
                    if i in (0, w - 1) or j in (0, d - 1) or k == hh - 1:
                        self.v[(x + i, y + j, z + k)] = (f(top, i, j), f(west, j, k), f(south, i, k))

    def roof(self, x, y, z, w, d, high, colour, gable, trim=W, along='y', over=2):
        """high(t): how high at t px from the eave; colour(t, s): seen t across and s along. The end that shows (south, or
        west) stands `over` px out over its gable, which gable(t, k) colours."""
        n, m = (w, d) if along == 'y' else (d, w)
        for t in range(n):
            top = high(t)
            for s in range(m):
                a, b = (x + t, y + s) if along == 'y' else (x + s, y + t)
                out = s >= m - over if along == 'y' else s < over
                face = s == (m - over - 1 if along == 'y' else over)
                for k in range(max(0, top - 2) if out else 0, top + 1):
                    c = colour(t, s)
                    wall = trim if s == (m - 1 if along == 'y' else 0) else gable(t, k) if face and k < top - 1 else c
                    self.v[(a, b, z + k)] = (c, wall, wall)
                    self.roofs.add((a, b, z + k))

    def paint(self, im, snow=False):
        """snow: it lies on every roof (what roof() made), white where it is lit."""
        dark = {(x + z // 2 + s, y + (1 if z else 0)) for (x, y, z) in self.v for s in (1, 2, 3)}
        for p in dark:
            dim(im, *p)
        for (x, y, z) in sorted(self.v, key=lambda p: p[2]):
            top, west, south = self.v[(x, y, z)]
            up = (x, y, z + 1) not in self.v
            c = top if up else south if (x, y + 1, z) not in self.v else west
            if snow and (x, y, z) in self.roofs:
                if up:
                    lit = sum(top) > 330 or top[0] > 2 * top[1]  # (a red roof too)
                    c = W if lit and h(x // 5, y // 3, 4) < 0.7 else SNOW if lit else rgb(0xcad4e2)
                    if h(x // 4, y // 2, 6) < 0.05:
                        c = SNOWDK
                elif c == top or c == west and west == top:
                    c = SNOWDK
            put(im, x + z, y - z, c)


def tent(n, slope=2):
    """A pitched roof's profile, n px from eave to eave: one up for every `slope` across."""
    return lambda t: min(t, n - 1 - t) // slope


def window(i, k, i0, k0, w, hh, frame=W):
    """The colour of a window's place, or None: a frame, dark glass with a glint."""
    a, b = i - i0, k - k0
    if not (0 <= a < w and 0 <= b < hh):
        return None
    if a in (0, w - 1) or b in (0, hh - 1):
        return frame
    return GLINT if b == hh - 2 and a == 1 else GLASS


def worn(im, on, seed, snow=False):
    """Packed earth over the places `on`, its edge ragged."""
    for (x, y) in on:
        rim = any(q not in on and q[1] < im.height for q in ((x + 2, y), (x - 2, y), (x, y + 2), (x, y - 2)))
        if not (rim and h(x // 2, y // 2, seed) < 0.45):
            low = rim or h(x // 3, y // 2, seed + 1) < 0.07
            put(im, x, y, (SNOWDK if low else SNOW) if snow else TRACKRUT if low else TRACK)


def area(*boxes):
    return {(x, y) for x0, y0, x1, y1 in boxes for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}


def yard(snow=False):
    im = Image.new('RGBA', (128, 96))
    for y in range(3):
        for x in range(4):
            ground(im, x, y)
    for n in range(46):  # grass coming through
        a, b = int(h(n, 1, 5) * 124) + 2, int(h(n, 2, 5) * 90) + 3
        if n % 3 == 0:
            sprig(im, a, b)
        else:
            put(im, a, b, LEAF)
            put(im, a + 1, b - 1, LEAF)
            put(im, a, b + 1, FOREST)
    worn(im, area((34, 68, 62, 95), (6, 83, 82, 92), (36, 54, 58, 86)), 6, snow)
    for y in range(80, 96):  # wheel lines to the way out
        for a in (41, 42, 43, 52, 53, 54):
            put(im, a, y, SNOWDK if snow else TRACKRUT)
    m = Model()
    # ---- the barn ----
    bw, bd, bh = 34, 40, 16

    def bsouth(i, k):
        if k < 2:
            return GR if (i // 3 + k) % 2 else LG
        a, b = i - 9, k
        if 0 <= a < 16 and b < 14:  # two leaves, white frames, braces
            q = a % 8
            if b in (2, 13) or q in (0, 7) or q - 1 == (b - 3) * 6 // 10:
                return W
            return BR3
        return BR3 if i % 4 == 3 else BR2

    def bwest(j, k):
        if k < 2:
            return LG if (j // 3 + k) % 2 else W
        for j0 in (5, 17, 29):
            q = window(j, k, j0, 6, 6, 6)
            if q:
                return q
        return BR2 if j % 4 == 3 or k == bh - 1 else BR

    def bgable(t, k):
        a = t - 15
        if 0 <= a < 8 and k < 6:  # the hayloft, open: hay
            return W if a in (0, 7) or k in (0, 5) else GOLD if k < 3 else K
        return BR3 if t % 4 == 1 else BR2

    def broof(t, s):
        side = t < (bw + 4) / 2
        if abs(t - (bw + 3) / 2) < 1.6 or t < 2:
            return LG
        if s % 8 == 7:
            return ROOFSEAM if side else K
        if side and s % 8 == 0:
            return ROOFLIT
        return GR if side else DK
    m.box(6, 42, 0, bw, bd, bh, GR, bwest, bsouth)
    m.roof(4, 40, bh, bw + 4, bd + 4, tent(bw + 4), broof, bgable)
    # ---- the house ----
    hw, hd, hh = 28, 18, 12

    def hsouth(i, k):
        for i0 in (3, 19):
            q = window(i, k, i0, 4, 6, 6)
            if q:
                return q
            if i in (i0 - 1, i0 + 6) and 4 <= k < 10:
                return FOREST  # shutters
        if 12 <= i < 17 and k < 9:
            return BR3 if i in (12, 16) or k == 8 else YELLOW if (i, k) == (15, 4) else BR2
        return GR if k == 0 or k == hh - 1 else LG if k % 3 else rgb(0x9f9f9f)

    def hwest(j, k):
        for j0 in (3, 10):
            q = window(j, k, j0, 4, 5, 6, LG)
            if q:
                return q
        return LG if k % 3 == 0 or k == hh - 1 else W

    def hroof(t, s):
        if t in (9, 10, hd + 3):
            return LG
        if t % 4 == 3 or t % 4 != 1 and (s + (t // 4 % 2) * 3) % 6 == 0:
            return ROOFSEAM
        return GR
    m.box(70, 60, 0, hw, hd, hh, GR, hwest, hsouth)
    m.roof(68, 58, hh, hw + 4, hd + 4, tent(hd + 4), hroof, lambda t, k: LG if k % 3 == 0 else W, along='x')
    m.box(90, 63, hh + 1, 5, 5, 12, lambda i, j: K if 0 < i < 4 and 0 < j < 4 else BR3, lambda j, k: BR3 if k % 3 == 0 or (j + k // 3 * 2) % 4 == 0 else BR2, BR3)
    m.box(81, 78, 0, 7, 3, 1, LG, W, GR)  # the doorstep
    crown(im, 98, 13, 7, 4)
    crown(im, 115, 18, 10, 9)
    bales = Model()
    for x, y, z in ((66, 26, 0), (76, 26, 0), (86, 26, 0), (71, 26, 5), (81, 26, 5)):
        bales.box(x, y, z, 9, 6, 5, lambda i, j: EAR if (i + j) % 4 == 0 else GOLD, GOLD, lambda i, k: STRAWDK if i in (2, 6) else GOLDDK if (i + k) % 3 else GOLD)
    bales.roofs = set(bales.v)
    bales.paint(im, snow)
    m.paint(im, snow)
    for z in range(13):  # the lamp
        put(im, 60 + z // 2, 56 - z, DK)
        put(im, 61 + z // 2, 56 - z, GR)
    for a in range(4):
        put(im, 65 + a, 43, W)
        put(im, 66 + a, 44, YELLOW)
    for n in range(3, 8):  # flowers along the house
        a = 78 + n * 3
        put(im, a, 81, FOREST)
        put(im, a + 1, 81, LEAF)
        put(im, a, 80, SNOW if snow else (RED, YELLOW, W)[n % 3])
    for i in range(12):  # a trough
        for j in range(5):
            put(im, 92 + i, 86 + j, GR if j in (0, 4) or i in (0, 11) else SNOWDK if snow else rgb(0x9c9cf4) if (i + j) % 5 == 0 else WATER)
    crown(im, 118, 80, 8, 6)
    for a, b, flip in ((56, 89, 0), (64, 72, 1), (68, 88, 0), (28, 88, 1)):  # hens
        rows = ['..r', 'www', 'ww.']
        for i in range(4):
            dim(im, a + i + 1, b + 3 - (i > 2))
        stamp(im, a, b, [r[::-1] for r in rows] if flip else rows, {'w': rgb(0xd2cab8), 'r': rgb(0x8c3a28)})
    return im


def cowbarn(snow=False):
    im = Image.new('RGBA', (96, 64))
    for y in range(2):
        for x in range(3):
            ground(im, x, y)
    worn(im, area((8, 50, 88, 61), (35, 50, 60, 63)), 8, snow)
    crown(im, 86, 12, 7, 3)
    m = Model()
    w, d, hh = 56, 22, 11

    def south(i, k):
        for i0 in (4, 13, 38, 47):
            q = window(i, k, i0, 4, 6, 5)
            if q:
                return q
        if 23 <= i < 34 and k < 9:  # a stable door, its lower half shut
            return BR2 if i in (23, 33) or k == 8 else (BR if i % 3 else BR2) if k < 4 else K
        return GR if k == 0 or k == hh - 1 else LG

    def west(j, k):
        for j0 in (4, 13):
            q = window(j, k, j0, 4, 5, 5, LG)
            if q:
                return q
        return LG if k == 0 or k == hh - 1 else W

    def roof(t, s):
        if t in (11, 12, 13):
            return BR
        if t == d + 3 or t % 4 == 3:
            return BR3 if t == d + 3 or (s + t) % 6 else BR2
        return rgb(0x8c2016) if (s + t // 4 * 3) % 6 == 0 else BR2
    m.box(6, 30, 0, w, d, hh, GR, west, south)
    m.roof(4, 28, hh, w + 4, d + 4, tent(d + 4), roof, lambda t, k: W, along='x')
    m.paint(im, snow)
    for a in (66, 71):  # milk churns
        stamp(im, a, 47, ['.gg.', 'wwgg', 'wlgd', 'wlgd', 'wlgd', '.dd.'], {'w': W, 'l': LG, 'g': GR, 'd': DK})
        dim(im, a + 4, 52)
    return im


def silo(snow=False):
    """2x2 tiles: a tall steel bin with a cone, a ladder, and a low one before it."""
    im = Image.new('RGBA', (64, 64))
    for y in range(2):
        for x in range(2):
            ground(im, x, y)
    m = Model()
    steel = [W, rgb(0xdfdfdf), LG, rgb(0x9f9f9f), GR, rgb(0x5f5f5f), DK]
    for cx, cy, r, high in ((13, 38, 9.4, 22), (35, 53, 7.4, 12)):
        cone = int(r / 1.6)
        for z in range(high + cone):
            rr = r if z < high else r - (z - high) * 1.6 + 0.8
            for x in range(64):
                for y in range(64):
                    e = math.hypot(x - cx, y - cy)
                    if not rr - 2.6 <= e <= rr:
                        continue
                    t = ((x - cx) + (y - cy)) / r  # -1.4 lit ... 1.4 dark
                    n = max(0, min(6, int((t + 1.35) * 2.6)))
                    if z % 4 == 3:
                        n = min(6, n + 1)  # a ring
                    side = steel[n]
                    if y > cy and (x in (cx - 1, cx + 3) or x == cx + 1 and z % 3 == 0 or x == cx + 2 and z % 3 == 0 or x == cx and z % 3 == 0):
                        side = DK  # the ladder
                    c = steel[min(6, max(0, int((t + 1.0) * 2.4)))]
                    if (x == cx or y == cy) and rr > 3:
                        c = GR  # the cone's seams
                    m.v[(x, y, z)] = (c, side, side) if z < high else (c, c, c)
                    if z >= high:
                        m.roofs.add((x, y, z))
        m.box(cx - 1, cy - 1, high + cone - 1, 3, 3, 2, BR, BR, BR2)
    m.paint(im, snow)
    for n in range(14):  # spilt grain
        put(im, 44 + int(h(n, 3, 3) * 12), 56 + int(h(n, 4, 3) * 5), GOLD if n % 3 else GOLDDK)
    return im


def pump(snow=False, turn=0):
    im = Image.new('RGBA', (32, 32))
    ground(im, 0, 0)
    m = Model()
    m.box(4, 16, 0, 12, 10, 8, GR, lambda j, k: window(j, k, 3, 3, 4, 4, LG) or (W if k % 3 else LG), lambda i, k: BLUE if 2 <= i < 6 and k < 6 else LG if k % 3 else GR)
    m.roof(3, 15, 8, 14, 12, tent(12), lambda t, s: rgb(0x9c9cf4) if t in (5, 6) else BLUE if t == 11 else rgb(0x5050c0) if s % 4 == 3 else WATER, lambda t, k: W, along='x', over=1)
    m.paint(im, snow)
    for x in range(20, 32):
        for y, c in ((24, W), (25, LG), (26, GR), (27, DK)):
            put(im, x, y, c)
    for y in range(18, 27):
        for x in range(18, 27):
            d = math.hypot(x - 22, y - 22)
            if d <= 4.4:
                put(im, x, y, K if d > 3.2 else RED if (abs(math.degrees(math.atan2(y - 22, x - 22)) - turn * 22.5) + 11) % 90 < 22 or d < 1 else get(im, x, y))
    return im


def night(im, lamps=()):
    """A picture's lights: its window glass lit, and a wash round each lamp (x, y of its foot's light, and its head)."""
    o = Image.new('RGBA', im.size)
    for (x, y, hx, hy) in lamps:
        for j in range(-10, 11):
            for i in range(-11, 12):
                d = math.hypot(i / 1.1, j)
                if d <= 10:
                    o.putpixel((max(0, min(im.width - 1, x + i)), max(0, min(im.height - 1, y + j))), B.LITDIM + (120 if d < 5 else 70,))
        for i in range(4):
            for j in (0, 1):
                put(o, hx + i, hy + j, B.LIT)
    for y in range(im.height):
        for x in range(im.width):
            if im.getpixel((x, y))[:3] in (GLASS, GLINT):
                put(o, x, y, B.LIT)
    return o


# ---- vehicles: models in half the 16 px art's units, so at twice its size ----
SKIN, SHIRT, HAT = rgb(0xb88a68), rgb(0x46587c), rgb(0xb49a64)
BODY, BODY2 = rgb(0xe0341c), rgb(0x9c2418)
GREEN, YEL, YEL2, STEELB = rgb(0x1c8c3c), rgb(0xf0c020), rgb(0xb08414), rgb(0x4068c0)
DARKER = {BODY: BODY2, W: LG, LG: GR, GR: DK, DK: K, GREEN: rgb(0x0e5c26), YEL: YEL2, GOLD: GOLDDK, SKIN: rgb(0x8c6448), SHIRT: rgb(0x33415c),
          HAT: HAT, BLUE: rgb(0x000098), STEELB: rgb(0x284088), EAR: GOLD}


def wheel(u, v, z, at, r, v0, v1, hub=YEL):
    d = math.hypot(u - at, z - r)
    if not (v0 <= abs(v) <= v1 and d <= r + 0.2):
        return None
    if d < r * 0.5 and abs(v) > v1 - 1.5:
        return hub if d > 1 else DK
    if d > r - 1.2 and int(math.degrees(math.atan2(z - r, u - at)) // 24) % 2:
        return DK  # the lugs
    return K


def tractor(u, v, z):
    q = wheel(u, v, z, -6, 6, 4.6, 8.4) or wheel(u, v, z, 9, 3.4, 4, 6.8)
    if q:
        return q
    if 4.4 <= abs(v) <= 8.6 and 11.5 < z <= 13 and -12 <= u <= 0:
        return BODY  # mudguards
    if 0 <= u <= 13 and abs(v) <= 3.4 and 4 <= z <= 11:  # the bonnet, its grille and louvres
        if u > 11.6:
            return LG if z % 2 and z < 10 else DK
        if z == 11 and abs(v) < 0.8:
            return W
        return K if abs(v) > 2.4 and 6 <= z <= 8 and int(u) % 3 == 0 else BODY
    if abs(u - 12) < 1 and 3 < abs(v) <= 4.6 and 8 <= z <= 9:
        return YELLOW  # lamps
    if abs(u - 5) < 1 and abs(v - 1.8) < 1 and 11 < z <= 18:
        return DK if z < 17 else GR
    if -10 <= u < 0 and abs(v) <= 4.4 and 4 <= z <= 7:
        return BODY if z < 7 else DK
    # the driver: blue shirt, straw hat, hands on the wheel
    if abs(v) <= 2.2 and -6.5 <= u <= -3 and 8 <= z <= 13:
        return SHIRT
    if 1.6 <= abs(v) <= 2.8 and -3.4 <= u <= 0 and 10 <= z <= 11:
        return SHIRT
    if abs(u + 0.4) < 0.8 and abs(v) <= 2.6 and 11 <= z <= 12:
        return K
    r = (u + 4.6) ** 2 + v * v
    if r <= 3 and 14 <= z <= 15:
        return SKIN
    if z == 16 and r <= 6.5 or z == 17 and r <= 2.5:
        return HAT
    # the roll bar behind the seat
    if abs(u + 9) < 0.9 and (abs(abs(v) - 4) < 0.9 and 7 < z <= 17 or abs(v) <= 4.8 and 17 <= z <= 18):
        return W
    return None


def drill(u, v, z):
    if -3 <= u <= 7 and abs(v) < 1.2 and 4 <= z <= 5:
        return DK
    if abs(v) > 14.6:
        return None
    if -8 <= u < -3 and 5 <= z <= 10 and abs(v) <= 14:
        if z == 10 and -7 < u < -4 and abs(v) < 13:
            return GOLD if int(v + 40) % 7 else STEELB
        return W if z == 7 and int(v + 40) % 14 == 7 else STEELB
    if -11 <= u < -8 and z <= 3 and abs(v) <= 14:
        return DK if int(v + 40) % 3 else LG
    if -9 <= u < -8 and 4 <= z <= 5 and int(v + 40) % 3 == 0:
        return GR
    return wheel(u, v, z, -5, 3.2, 12, 14.6)


def harvester(u, v, z):
    if 5 <= u <= 11 and abs(v) < 1.2 and 4 <= z <= 5:
        return DK
    if 1 <= u < 5 and abs(v) <= 14 and z <= 6:  # the reel: yellow bats over the knife
        if abs(v) > 13:
            return GREEN
        return LG if z <= 1 else (YEL2 if int(v + 40) % 5 == 0 else YEL) if z == 6 or u > 4 else DK
    if -14 <= u < 1 and abs(v) <= 7 and 3 <= z <= 13:
        if z == 13:
            return GREEN if abs(v) > 5.6 or u < -12.6 or u > -1 else EAR if h(int(u + 40) // 2, int(v + 40), 14) < 0.3 else GOLD
        if z == 8:
            return W
        return DK if abs(v) > 6 and 4 <= z <= 6 and int(u) % 3 == 0 else GREEN
    if -4 < u < -2 and abs(v) < 1 and 13 < z <= 18:
        return GREEN
    return wheel(u, v, z, -8, 4, 7, 9.4, hub=LG)


def truck(u, v, z, full=True):
    q = wheel(u, v, z, -7.4, 3, 3.8, 6.4, LG) or wheel(u, v, z, 7.8, 3, 3.8, 6.4, LG)
    if q:
        return q
    if abs(v) > 5.8:
        return None
    if 3 <= u <= 13 and 3 <= z <= 14:
        if u > 8.6:  # the bonnet
            if z > 9:
                return None
            return LG if u > 12 and z < 5 else YELLOW if u > 12 and abs(v) > 3.6 and z in (6, 7) else DK if u > 12 and z in (6, 7) else BLUE
        if z >= 13:
            return BLUE
        if 10 <= z < 13:  # the cab's glass, the driver behind it
            if u < 4 or abs(v) > 4.5 and u > 7.6:
                return BLUE
            return SKIN if abs(v) > 4 and 5 < u < 7 else GLASS if abs(v) > 4 or u > 7 else None
        return W if z == 9 and abs(v) > 5 else BLUE
    if -13 <= u < 2.4 and 4 <= z <= 11:
        if abs(v) > 4.6 or u < -11.8 or u > 1.2:
            return DK if int(u + 40) % 4 == 0 and z < 11 else LG
        if not full:
            return (GR if int(v + 40) % 3 else rgb(0x6c6c6c)) if z <= 5 else None
        return (EAR if h(int(u + 40) // 2, int(v + 40), 15) < 0.3 else GOLD) if z <= 10 + (abs(v) < 2.5) else None
    return None


def train(tail, back, ahead):
    return lambda u, v, z: tractor(u - ahead, v, z) or tail(u + back, v, z)


MODELS = {'tractor': tractor, 'drill': train(drill, 12, 9), 'harvester': train(harvester, 14, 12), 'truck': lambda u, v, z: truck(u, v, z, False), 'truckload': truck}


def render(name, heading, F=72, top=20, half=False):
    """A vehicle in an F x F frame. half: for the 16 px art, each pixel the most seen of 5x5 places in it."""
    model = MODELS[name]
    im = Image.new('RGBA', (F, F))
    a = heading * math.pi / 4
    fx, fy = math.sin(a), -math.cos(a)

    def seen(X, Y0):
        for z in range(top, -1, -1):
            Y = Y0 + z * 0.75
            u, v = X * fx + Y * fy, -X * fy + Y * fx
            c = model(u, v, z)
            if c is not None:
                return DARKER.get(c, c) if model(u, v, z + 1) is not None else c
        return 'shade' if any(model((X - s) * fx + Y0 * fy, -(X - s) * fy + Y0 * fx, s) for s in range(1, 7)) else None
    for y in range(F):
        for x in range(F):
            if not half:
                c = seen(x + 0.5 - F / 2, y + 0.5 - F / 2 - 2)
            else:
                all_ = [seen((x + (i + 0.5) / 5 - F / 2) * 2, (y + (j + 0.5) / 5 - F / 2) * 2 - 2) for j in range(5) for i in range(5)]
                solid = [q for q in all_ if q and q != 'shade']
                c = YELLOW if solid.count(YELLOW) > 5 else max(sorted(set(solid)), key=solid.count) if len(solid) > 11 else 'shade' if len(solid) + all_.count('shade') > 12 else None
            if c == 'shade':
                im.putpixel((x, y), (0, 0, 0, 90))
            elif c:
                put(im, x, y, c)
    return im


def main():
    """-> client/public/assets/farm32/yard_red, cowbarn, silo, pump: .png, -snow.png, -night.png"""
    import os
    out = os.path.join(ROOT, 'client/public/assets/farm32')
    for name, draw, lamps in (('yard_red', yard, ((66, 50, 65, 43),)), ('cowbarn', cowbarn, ()), ('silo', silo, ())):
        day = draw()
        day.save(os.path.join(out, name + '.png'), optimize=True)
        draw(True).save(os.path.join(out, name + '-snow.png'), optimize=True)
        lit = night(day, lamps)
        if lit.getbbox():
            lit.save(os.path.join(out, name + '-night.png'), optimize=True)
    for suffix, snow in (('', False), ('-snow', True), ('-night', False)):
        o = Image.new('RGBA', (128, 32))
        for f in range(4):
            pic = pump(snow, f)
            o.paste(night(pic) if suffix == '-night' else pic, (f * 32, 0))
        o.save(os.path.join(out, 'pump' + suffix + '.png'), optimize=True)


if __name__ == '__main__':
    main()

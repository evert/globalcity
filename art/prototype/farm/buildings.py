"""The farm's buildings, from one pixel cubes in the Micropolis oblique view (a unit up is one pixel up and one right: the
roof, the lit west wall and the dark south wall show; the shadow falls east), each face one flat colour.

  yard_*.png  farmhouse and barn, 4x3 tiles, in three directions (red, tile, shed); the yard's way out is in the middle of
              the second tile of its south side, where a dirt track joins
  silo.png    2x2 tiles; pump.png 1x1 (four frames: the wheel turns); cowbarn.png 3x2, its way out in the middle of the second tile

Each also as -snow.png (snow on the roofs; its ground is still Micropolis dirt, for the biome recolouring) and
-night.png (its lights: opaque pixels get a halo, translucent ones are a wash, as client/src/nightlights.ts has it).

  python3 art/prototype/farm/buildings.py   -> client/public/assets/farm/
"""
import os
from PIL import Image
from farmpal import *  # noqa
from ground import TRACK, TRACKRUT, TRACKEDGE

BARNRED, BARNRED2, BARNRED3 = rgb(0xd23a28), rgb(0x9c2418), rgb(0x5c1410)
TILE, TILE2, TILE3 = rgb(0xd8622e), rgb(0xb04820), rgb(0x78300f)
CREAM, CREAM2 = rgb(0xf0e6c8), rgb(0xb8a888)
STEEL = rgb(0x9fb0bc)
LIT, LITDIM = rgb(0xffd870), rgb(0xffb040)
WINDOW = 'window'  # a colour by day (DK), a light at night
SHADES = {SNOW: SNOWDK, DIRT: SAND, TRACK: TRACKRUT, TRACKRUT: rgb(0x8c7048), LEAF: FOREST, SAND: rgb(0x7a6238)}


def mat(top, west=None, south=None):
    return (top, west or top, south or west or top)


class Model:
    def __init__(self):
        self.v = {}  # place -> (material, is it roof)

    def box(self, x, y, z, w, d, hh, m, roof=False):
        """m: (top, west, south), or a function of (dx, dy, dz) giving one or None."""
        for i in range(w):
            for j in range(d):
                for k in range(hh):
                    q = m(i, j, k) if callable(m) else m
                    if q:
                        self.v[(x + i, y + j, z + k)] = (q, roof)

    def barn_roof(self, x, y, z, w, d, lit, dark, gable, ridge=None, steep=2):
        """A pitched roof along y, over w x d at (x, y), its gable to the south; one up for every `steep` across."""
        k = 0
        while w - 2 * steep * k > 0:
            a, n = x + steep * k, w - 2 * steep * k
            last = n <= 2 * steep
            for i in range(n):
                side = lit if i < n / 2 else dark
                if last and ridge and i < 1 + (n > 2):
                    side = ridge
                for j in range(d):
                    front = j == d - 1
                    if front and not (i < steep or i >= n - steep):
                        m = gable
                    else:
                        m = mat(side) if not front else mat(side, side, W if gable[2] in (BARNRED2,) else dark)
                    self.v[(a + i, y + j, z + k)] = (m, not (front and m is gable))
            k += 1
        return k

    def long_roof(self, x, y, z, w, d, lit, dark, gable, ridge=None, steep=2):
        """...along x, its gables to the west and east."""
        k = 0
        while d - 2 * steep * k > 0:
            b, n = y + steep * k, d - 2 * steep * k
            for j in range(n):
                side = lit if j < n / 2 else dark
                if n <= 2 * steep and ridge and j < 1 + (n > 2):
                    side = ridge
                for i in range(w):
                    end = i == 0 and steep <= j < n - steep
                    self.v[(x + i, b + j, z + k)] = (gable if end else mat(side), not end)
            k += 1
        return k

    def paint(self, im, night=None, snow=False):
        # shadow first, on the ground
        px = im.load()
        done = set()
        for (x, y, z) in self.v:
            for a in range(x + z // 2 + 1, x + z // 2 + 3):
                b = y + (1 if z else 0)
                if (a, b) in done or not (0 <= a < im.width and 0 <= b < im.height):
                    continue
                done.add((a, b))
                c = SHADES.get(px[a, b][:3])
                if c:
                    px[a, b] = c + (255,)
        for (x, y, z) in sorted(self.v, key=lambda p: p[2]):
            m, roof = self.v[(x, y, z)]
            face = 0 if (x, y, z + 1) not in self.v else 2 if (x, y + 1, z) not in self.v else 1
            c = m[face]
            a, b = x + z, y - z
            if not (0 <= a < im.width and 0 <= b < im.height):
                continue
            if night is not None:
                night.putpixel((a, b), LIT + (255,) if c == WINDOW else (0, 0, 0, 0))
            if c == WINDOW:
                c = DK
            if snow and roof and face == 0 and (x, y, z + 1) not in self.v:
                bright = sum(c)
                c = W if bright > 330 else rgb(0xd2dae6)
                if (x * 3 + y * 5) % 17 == 0 and h(x, y, 6) < 0.5:
                    c = SNOWDK
            elif snow and roof and face == 1:
                c = SNOWDK
            px[a, b] = c + (255,)


# ---- grounds ----
def ground(w, hh, seed):
    im = Image.new('RGBA', (w, hh), DIRT + (255,))
    for y in range(hh):
        for x in range(w):
            r = h(x, y, seed)
            if r < 0.012:
                im.putpixel((x, y), DK + (255,))
            elif r < 0.03:
                im.putpixel((x, y), LEAF + (255,))
            elif r < 0.045:
                im.putpixel((x, y), SAND + (255,))
    return im


def worn(im, shapes):
    """Packed earth: rectangles (x0, y0, x1, y1), their corners off, one shape with an uneven edge."""
    on = set()
    for (x0, y0, x1, y1) in shapes:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if (x in (x0, x1) and y in (y0, y1)) and y < im.height - 1:
                    continue
                on.add((x, y))
    for (x, y) in on:
        if 0 <= x < im.width and 0 <= y < im.height:
            edge = any(q not in on and q[1] < im.height for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
            im.putpixel((x, y), (TRACKRUT if edge else TRACK) + (255,))


def tree(im, x, y, r=4):
    """A round tree as the parks have them: dark, its lit side to the north-west, its shadow to the south-east."""
    px = im.load()

    def disc(cx, cy, rr):
        return [(i, j) for j in range(im.height) for i in range(im.width) if (i - cx) ** 2 + (j - cy) ** 2 <= rr * rr + 0.5]
    for p in disc(x + 2, y + 2, r):
        c = SHADES.get(px[p][:3])
        if c:
            px[p] = c + (255,)
    for (i, j) in disc(x, y, r):
        t = (i - x) + (j - y)
        c = LEAF if t < -1 and (i + j) % 2 == 0 or t < -r - 1 else FOREST if t < r - 1 else K if (i + j) % 2 else FOREST
        px[i, j] = c + (255,)


def bale(im, x, y):
    for i in range(4):
        for j in range(3):
            im.putpixel((x + i, y + j), (GOLD if j < 2 else GOLDDK) + (255,))
    im.putpixel((x + 4, y + 2), TRACKRUT + (255,))
    im.putpixel((x + 4, y + 1), TRACKRUT + (255,))


def glow(night, x, y, r=5, a=70):
    """A yard lamp: a warm wash on the ground, and the lamp."""
    for j in range(-r, r + 1):
        for i in range(-r, r + 1):
            if i * i + j * j <= r * r and 0 <= x + i < night.width and 0 <= y + j < night.height and night.getpixel((x + i, y + j))[3] == 0:
                night.putpixel((x + i, y + j), LITDIM + (a if i * i + j * j > r * r / 4 else a + 50,))


# ---- walls: a function of (dx, dy, dz) over a w x d x h box ----
def walls(w, d, top, west, south, wins=(), wwins=(), door=None, doorc=K, planks=None, base=None):
    """wins: (from, to, low, high) on the south wall; wwins the same on the west (along y); door (from, to, high)."""
    def c(i, j, k):
        s, q = south, west
        if planks and i % 3 == 1:
            s = planks
        if planks and j % 3 == 1:
            q = south
        if base and k == 0:
            s = q = base
        for a, b, lo, hi in wins:
            if a <= i <= b and lo <= k <= hi:
                s = WINDOW
        for a, b, lo, hi in wwins:
            if a <= j <= b and lo <= k <= hi:
                q = WINDOW
        if door and door[0] <= i <= door[1] and k < door[2]:
            s = doorc(i - door[0], k) if callable(doorc) else doorc
        return (top, q, s)
    return c


def red():
    """The North American farm: a red gambrel barn with white trim, a white house with a grey roof."""
    im = ground(64, 48, 31)
    worn(im, [(16, 34, 31, 47), (3, 41, 40, 46), (17, 26, 30, 44)])
    m = Model()
    bw, bd, bh = 17, 20, 8

    def door(i, k):
        return W if i in (0, 6) or k == 5 else BARNRED3
    m.box(3, 21, 0, bw, bd, bh, walls(bw, bd, GR, BARNRED, BARNRED2, door=(5, 11, 6), doorc=door, wwins=[(4, 5, 4, 5), (9, 10, 4, 5), (14, 15, 4, 5)]))
    m.barn_roof(2, 20, bh, bw + 2, bd + 2, GR, DK, mat(BARNRED2, BARNRED, BARNRED2), ridge=LG)
    house(m, 35, 30, 14, 9, 6, (W, LG), (GR, DK), chimney=BARNRED2)
    return finish(im, m, [(26, 27)], trees=[(58, 9, 4), (49, 7, 3), (59, 41, 3)], bales=[(33, 13), (38, 13), (35, 9)])


def house(m, x, y, w, d, hh, wall, roof, chimney=None, door=6, doorc=BARNRED3):
    west, south = wall
    wins = [(2, 3, 2, 3), (w - 4, w - 3, 2, 3)] + ([(door + 4, door + 5, 2, 3)] if w > 18 else [])
    m.box(x, y, 0, w, d, hh, walls(w, d, GR, west, south, wins=wins, wwins=[(2, 3, 2, 3), (d - 4, d - 3, 2, 3)], door=(door, door + 1, 4), doorc=doorc))
    m.long_roof(x - 1, y - 1, hh, w + 2, d + 2, roof[0], roof[0], mat(roof[0], west, south), ridge=LG if roof[0] == GR else roof[1])
    if chimney:
        m.box(x + w - 4, y + 2, hh, 2, 2, 5, mat(K, chimney, BARNRED3))


def tile():
    """The old European farm: long, low and whitewashed under a clay tile roof, house and barn around a court."""
    im = ground(64, 48, 32)
    worn(im, [(18, 24, 44, 43), (18, 40, 31, 47)])
    m = Model()
    m.box(4, 15, 0, 13, 28, 7, walls(13, 28, GR, W, CREAM2, wwins=[(3, 4, 3, 4), (8, 9, 3, 4), (18, 19, 3, 4), (23, 24, 3, 4)], door=(4, 8, 5), doorc=lambda i, k: rgb(0x5c4028)))
    m.barn_roof(3, 14, 7, 15, 30, TILE, TILE2, mat(CREAM2, W, CREAM2), ridge=TILE3)
    m.box(18, 13, 0, 32, 9, 7, walls(32, 9, GR, W, CREAM2, wins=[(3, 4, 2, 4), (9, 10, 2, 4), (18, 19, 2, 4), (24, 25, 2, 4)], door=(14, 15, 5), doorc=FOREST))
    m.long_roof(18, 12, 7, 33, 11, TILE, TILE, mat(TILE, W, CREAM2), ridge=TILE3)
    m.box(42, 15, 7, 2, 2, 5, mat(K, W, CREAM2))
    return finish(im, m, [(35, 30)], trees=[(52, 32, 4), (58, 40, 3), (47, 41, 3)], bales=[(20, 33)])


def shed():
    """The farm of today: a long steel shed with rounded roof, and a brick house with a blue-grey roof."""
    im = ground(64, 48, 33)
    worn(im, [(2, 41, 42, 46), (18, 22, 31, 47)])
    m = Model()
    bw, bd, bh = 20, 20, 5
    m.box(3, 21, 0, bw, bd, bh, walls(bw, bd, GR, LG, GR, door=(5, 14, 5), doorc=lambda i, k: DK if k % 2 else K, planks=DK))
    for k, inset in enumerate((0, 1, 2, 4, 7)):
        n = bw - 2 * inset

        def roof(i, j, q, n=n, k=k):
            side = W if i < n * 0.25 else LG if i < n * 0.6 else GR
            side = GR if j % 4 == 3 and side != GR else DK if j % 4 == 3 else side
            return mat(side, LG, DK if (i in (0, n - 1)) else GR)
        m.box(3 + inset, 21, bh + k, n, bd, 1, roof, roof=True)
    house(m, 37, 30, 13, 9, 5, (BARNRED, BARNRED2), (rgb(0x5a6478), DK), door=5, doorc=W)
    return finish(im, m, [(29, 27)], trees=[(58, 10, 4), (60, 41, 3), (51, 7, 3)], bales=[])


def cowbarn():
    im = ground(48, 32, 34)
    worn(im, [(4, 25, 44, 30), (17, 25, 30, 31)])
    m = Model()
    w, d, hh = 28, 11, 5
    m.box(3, 15, 0, w, d, hh, walls(w, d, GR, W, LG, wins=[(3, 4, 2, 3), (7, 8, 2, 3), (20, 21, 2, 3), (24, 25, 2, 3)], wwins=[(3, 4, 2, 3), (7, 8, 2, 3)], door=(12, 16, 4), doorc=K))
    m.long_roof(2, 14, hh, w + 2, d + 2, FOREST if False else BARNRED2, BARNRED2, mat(BARNRED2, W, LG), ridge=BARNRED)
    return finish(im, m, [(41, 25)], trees=[(43, 6, 3)], bales=[(37, 22)], short=True)


def silo():
    """Two steel bins with a dark hatch, as the oil tanks of the industrial zones, the tall one behind."""
    im = ground(32, 32, 35)

    def ring(c, z):
        return {W: LG, LG: GR, GR: DK, DK: K}[c] if z % 4 == 3 else c
    m = Model()
    for cx, cy, r, hh in ((6.5, 19, 4.7, 11), (17.5, 26.5, 3.7, 6)):
        for x in range(32):
            for y in range(32):
                dx, dy = x - cx, y - cy
                if dx * dx + dy * dy > r * r + 0.3:
                    continue
                t = dx + dy  # round: from the lit north-west to the dark south-east, straight up the side
                side = W if t < -0.75 * r else LG if t < 0.2 * r else GR if t < 0.95 * r else DK
                for z in range(hh):
                    m.v[(x, y, z)] = ((LG, ring(side, z), ring(side, z)), False)
                m.v[(x, y, hh)] = ((W if t < 0 else LG, W, GR), True)
                if dx * dx + dy * dy <= (r - 2) ** 2 + 0.3:
                    m.v[(x, y, hh + 1)] = ((DK, LG, GR), False)
    return finish(im, m, [], trees=[], bales=[], short=True)


def pump(frame):
    """A wind pump would fit no polder ditch: a small brick pump house, its flywheel, and the pipe running out."""
    im = ground(16, 16, 36)
    m = Model()
    m.box(2, 8, 0, 6, 5, 4, walls(6, 5, GR, W, LG, door=(1, 2, 3), doorc=BLUE, wwins=[(2, 2, 2, 2)]))
    m.box(1, 7, 4, 8, 7, 1, mat(WATER, WATER, BLUE), roof=True)
    im2 = finish(im, m, [], trees=[], bales=[], short=True)
    for i in im2[:2]:
        for x in range(10, 16):
            i.putpixel((x, 12), LG + (255,))
            i.putpixel((x, 13), DK + (255,))
        wheel = [(10, 10), (11, 9), (12, 10), (11, 11)]
        for x, y in ((10, 9), (12, 9), (10, 11), (12, 11)):
            i.putpixel((x, y), DK + (255,))
        for n, p in enumerate(wheel):
            i.putpixel(p, (RED if n == frame else DK) + (255,))
        i.putpixel((11, 10), LG + (255,))
    return im2


def finish(im, m, lamps, trees, bales, short=False):
    out = []
    night = Image.new('RGBA', im.size)
    for snow in (False, True):
        a = im.copy()
        if snow:
            a.putdata([{TRACK: SNOW, TRACKRUT: SNOWDK}.get(p[:3], p[:3]) + (255,) for p in a.getdata()])
        for t in trees:
            if t[1] < 25:
                tree(a, *t)
        for b in bales:
            bale(a, *b)
        m.paint(a, night if not snow else None, snow)
        for t in trees:
            if t[1] >= 25:
                tree(a, *t)
        for x, y in lamps:
            for z in range(5):
                a.putpixel((x + z // 2, y - z), DK + (255,))
            a.putpixel((x + 2, y - 5), W + (255,))
            a.putpixel((x + 3, y - 5), W + (255,))
        out.append(a)
    for x, y in lamps:
        glow(night, x + 3, y)
        night.putpixel((x + 2, y - 5), LIT + (255,))
        night.putpixel((x + 3, y - 5), LIT + (255,))
    return out + [night]


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, pics in (('yard_red', red()), ('yard_tile', tile()), ('yard_shed', shed()), ('cowbarn', cowbarn()), ('silo', silo())):
        for suffix, im in zip(('', '-snow', '-night'), pics):
            if suffix == '-night' and not im.getbbox():
                continue
            im.save(os.path.join(OUT, name + suffix + '.png'), optimize=True)
    frames = [pump(f) for f in range(4)]
    for n, suffix in enumerate(('', '-snow', '-night')):
        o = Image.new('RGBA', (64, 16))
        for f in range(4):
            o.paste(frames[f][n], (f * 16, 0))
        o.save(os.path.join(OUT, 'pump' + suffix + '.png'), optimize=True)


if __name__ == '__main__':
    main()

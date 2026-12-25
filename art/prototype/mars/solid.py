"""Buildings as solids of 1 px cubes, in the game's oblique view: a point z up shows z px to the right and z px higher
(train_station.py's view, for things made of many parts). Each cube has a colour for its top, south and west face, and
for each a light for the night. Soil below or above the ground only darkens or lightens the map's own ground, so that
it suits every shade of it.
"""
import math, sys
from collections import defaultdict
from _mars import *  # noqa: F401,F403
from _mars import hsh

TOP, SOUTH, WEST = 0, 1, 2
PADL, PADT, PADR, PADB = 8, 24, 24, 8                    # room on the canvas round the footprint
LOW, HIGH = -24, 44                                      # z
OCHRE, OCHRE2 = (206, 140, 52), (160, 108, 40)
INK, COAL, IRON, ASH, PALE = (22, 22, 24), (40, 40, 43), (100, 100, 102), (140, 139, 136), (191, 189, 184)
STEEL, STEEL2, STEEL3 = (150, 164, 184), (104, 118, 140), (66, 76, 94)
WARM, BRIGHT = (255, 214, 120), (255, 230, 168)
HOT, HOT2, HOT3, HOT4 = (255, 240, 170), (255, 176, 56), (232, 96, 24), (150, 48, 24)
SOIL, SOIL_LIT, SOIL_DIM = RUSTS[3], RUSTS[4], RUSTS[2]
SUNWARD = (-.52, -.52, .68)


def tone(nx, ny, nz):
    """The house greys by how a surface faces the light."""
    l = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
    b = (nx * SUNWARD[0] + ny * SUNWARD[1] + nz * SUNWARD[2]) / l
    return WHITE if b > .62 else (214, 214, 212) if b > .3 else (170, 170, 170) if b > -.05 else MID if b > -.45 else (92, 92, 94)


def scaled(c, k): return tuple(min(255, int(v * k)) for v in c)


class Solid:
    def __init__(self, w, h):
        self.W, self.H = w * T, h * T
        self.cubes = {}                                  # (x, y, z) -> [its colours], [its lights], by face
        self.soil = defaultdict(int)                     # (x, y) -> the ground's height
        self.beam_lit = {}                               # (x, y) -> alpha of lamplight on the ground
        self.stain = {}                                  # (x, y) -> alpha of black on the ground (below 0: of a pale rust)

    def put(self, x, y, z, top, south=None, west=None, light=None):
        """A cube. light: one colour for all its faces."""
        self.cubes[int(x), int(y), int(z)] = [top, south or top, west or top], [light] * 3

    def face(self, x, y, z, f, c, light=None):
        q = self.cubes.get((x, y, z))
        if q: q[0][f] = c; q[1][f] = light

    def box(self, x0, y0, z0, x1, y1, z1, roof=LIGHT, south=MID, west=(214, 214, 212), edge=True, base=True):
        """x0 up to but not with x1; the roof's lit edges and the dark line at the foot, as blk's."""
        for x in range(x0, x1):
            for y in range(y0, y1):
                for z in range(z0, z1):
                    t = roof
                    if edge and z == z1 - 1: t = WHITE if x == x0 or y == y0 else DARK if x == x1 - 1 else roof
                    self.put(x, y, z, t, BLACK if base and z == z0 == 0 else south, west)

    def turned(self, inside, x0, x1, y0, y1, z0, z1, colour):
        """A round thing: inside(x, y, z) -> its normal or None; colour(x, y, z, normal) -> colour, or (colour, light)."""
        for x in range(math.floor(x0), math.ceil(x1) + 1):
            for y in range(math.floor(y0), math.ceil(y1) + 1):
                for z in range(math.floor(z0), math.ceil(z1) + 1):
                    n = inside(x + .5, y + .5, z + .5)
                    if n is None: continue
                    c = colour(x, y, z, n); l = None
                    if isinstance(c[0], tuple): c, l = c
                    self.put(x, y, z, c, light=l)

    def post(self, cx, cy, z0, z1, r, colour=None, top=None):
        """An upright round thing; r a number or r(z)."""
        rr = r if callable(r) else lambda z: r
        def inside(x, y, z):
            d = math.hypot(x - cx, y - cy)
            if not z0 <= z < z1 or d > rr(z): return None
            if z + 1 >= z1 or d > rr(z + 1): return (x - cx) * .15, (y - cy) * .15, 1
            return (x - cx) / (d or 1), (y - cy) / (d or 1), .25
        def col(x, y, z, n):
            if top and z >= z1 - 1: return top
            c = colour(x, y, z, n) if colour else None
            return c or tone(*n)
        m = max(rr(z) for z in range(int(z0), int(z1) + 1)) + 1
        self.turned(inside, cx - m, cx + m, cy - m, cy + m, z0, z1, col)

    def ball(self, cx, cy, r, up=1, band=None):
        """A ball tank on the ground, seen round as the other buildings' are: a disc at its middle's height, shaded as a ball."""
        z = r + up
        for x in range(-r - 1, r + 1):
            for y in range(-r - 1, r + 1):
                u, v = (x + .5) / (r + .2), (y + .5) / (r + .2); q = u * u + v * v
                if q >= 1: continue
                n = math.sqrt(1 - q); c = tone(u, v * .6 - n * .3, n)
                if band and abs(v + u * .3) < 1.2 / r: c = band if u < .5 else scaled(band, .6)
                self.put(cx + x, cy + y, z, c)

    def ramp(self, axis, a0, a1, c0, w, z0, z1, h=4, legs=()):
        """A belt in a tube of white sheet, along `axis` from a0 (at z0) to a1 (at z1), its side seams, on trestles at `legs`."""
        n = abs(a1 - a0); way = 1 if a1 > a0 else -1
        for i in range(n + 1):
            a, z = a0 + way * i, z0 + round((z1 - z0) * i / n)
            seam = i % 6 == 0
            for c in range(w):
                for k in range(-1, h):
                    x, y = (a, c0 + c) if axis == 'x' else (c0 + c, a)
                    t = (150, 150, 150) if seam else WHITE if c == 0 else (226, 226, 224) if c < w - 1 else LIGHT
                    self.put(x, y, z + k, t, DARK if k < 0 else (104, 104, 104) if seam else MID, (214, 214, 212))
            if i in legs:
                for c in (0, w - 1):
                    for k in range(z - 1): self.put(*((a, c0 + c) if axis == 'x' else (c0 + c, a)), k, ASH, IRON, ASH)

    def heap(self, cx, cy, r, up, col, seed='h', ry=None, z0=0):
        """A heap of something loose, col its three shades from light to dark."""
        ry = ry or r
        for x in range(int(cx - r) - 1, int(cx + r) + 2):
            for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
                d = math.hypot((x + .5 - cx) / r, (y + .5 - cy) / ry) + (hsh(seed, x // 2, y // 2) % 5 - 2) * .03
                if d >= 1: continue
                for z in range(max(1, round(up * (1 - d ** 1.5)))):
                    b = -((x + .5 - cx) / r + (y + .5 - cy) / ry) * .7 + (hsh(seed, x, y, z) % 5 - 2) * .11
                    self.put(x, y, z0 + z, col[0] if b > .25 else col[1] if b > -.3 else col[2])

    def hall(self, axis, s0, s1, mid, run=True, vents=False):
        """The covered dock over the track, as the freight station's: a ribbed vault, an ochre portal with a lamp at either
        short end. axis 'x' or 'y'; mid: the track's middle line; vents: louvres along its ridge, bay by bay."""
        half, wall, rise = 7.5, 4.2, 6.6
        arch = lambda c, hf, w, r: w + r * math.sqrt(max(0, 1 - (c / hf) ** 2)) if abs(c) <= hf else -1
        for s in range(s0, s1):
            for k in range(-8, 8):
                c = k + .5; end = min(s - s0, s1 - 1 - s) + .5
                for z in range(0, 14):
                    zz = z + .5
                    i = (s, mid + k, z) if axis == 'x' else (mid + k, s, z)
                    if abs(c) <= 5.2 and zz <= arch(c, 5.3, 4.5, 4.7) and end < 7:
                        if end >= 2.5: self.put(*i, INK)
                        continue
                    if end < 4 and zz <= arch(c, 8, 4.6, 7.6):
                        b = tone(0, c / 8, .7) if axis == 'x' else tone(c / 8, 0, .7)
                        self.put(*i, (OCHRE if b != MID else OCHRE2) if end < 2.6 else DARK, light=BRIGHT if abs(c) < 1 and end < 2 and z > 9 and run else None)
                        if s == (s0 if axis == 'x' else s1 - 1):                         # its outer face
                            self.face(*i, WEST if axis == 'x' else SOUTH, YELLOW if z < 2 else (226, 226, 224) if axis == 'x' else (160, 160, 160), BRIGHT if z < 2 and run else None)
                        continue
                    rib = (s - s0 - 7) % 11 < 1
                    if end >= 4 and abs(c) <= half and zz <= arch(c, half, wall, rise) + (.8 if rib else 0):
                        up = zz > 4; nc = c / half if up else math.copysign(1, c); nz = math.sqrt(max(0, 1 - (c / half) ** 2)) if up else 0
                        t = tone(0, nc, nz) if axis == 'x' else tone(nc, 0, nz); l = None
                        if rib: t = DARK if t in (MID, (92, 92, 94)) else (150, 150, 150)
                        elif 2 <= z <= 3 and abs(c) > 6.4 and (s - s0) % 3 != 2 and 1 < (s - s0 - 7) % 11 < 10: t, l = DARK, WARM if run else None
                        elif vents and abs(c) <= 2.6 and 2 <= (s - s0 - 7) % 11 <= 8:
                            t = (74, 78, 86) if (s - s0 - 7) % 11 % 2 == 0 else (150, 152, 156)
                            if abs(c) > 2 or (s - s0 - 7) % 11 in (2, 8): t = (196, 196, 194)
                        self.put(*i, BLACK if z == 0 else t, light=l)

    # ---- the picture ------------------------------------------------------------------------------------------------------

    def ground(self, x, y): return self.soil.get((x, y), 0)

    def solid(self, x, y, z): return (x, y, z) in self.cubes

    def shadow(self, x, y, z): return any(self.solid(x - t, y - t // 2, z + k) for t in range(1, 9) for k in (int(t * 1.6), int(t * 1.6) + 1))

    def pixel(self, X, Y):
        """What shows at (X, Y) from the footprint's corner: (colour with alpha, its light or None)."""
        for z in range(HIGH - 1, LOW, -1):
            x, y = X - z, Y + z
            q = self.cubes.get((x, y, z))
            if q:
                f = TOP if (x, y, z + 1) not in self.cubes else SOUTH if (x, y + 1, z) not in self.cubes else WEST
                return tuple(q[0][f]) + (255,), q[1][f] and tuple(q[1][f]) + (255,)
            g = self.ground(x, y)
            if z >= g: continue                          # (the ground's surface is the top of its cube g - 1)
            if z == g - 1: return self.dirt(x, y, g), (x, y) in self.beam_lit and WARM + (self.beam_lit[x, y],) or None
            south = self.ground(x, y + 1) <= z           # a step's wall: dark to the south, lit to the west
            r = hsh('s', x if south else y, z) % 3
            return ((50 - 8 * r, 27 - 4 * r, 17 - 3 * r, 205) if south else (206 - 14 * r, 134 - 10 * r, 90 - 8 * r, 150)), None
        return (0, 0, 0, 0), None

    def dirt(self, x, y, g):
        """The ground's surface at height g: dug soil keeps some of the map's own shade under it, but reads on any."""
        a = self.stain.get((x, y), 0)
        if self.shadow(x, y, g): return 18, 6, 0, 80 + min(60, a) + min(60, -g * 5)
        if g < 0:
            if self.ground(x, y + 1) < g or self.ground(x - 1, y) < g: return 236, 172, 120, 185          # a step's lip in the light
            k = 1 + g * .034 - a * .007 - (.12 if self.ground(x, y - 1) > g or self.ground(x + 1, y) > g else 0) + (.03 if hsh('dug', x, y) % 7 == 0 else 0)
            return int(168 * k), int(100 * k), int(63 * k), 150
        if self.ground(x, y + 1) < g or self.ground(x - 1, y) < g: return 236, 172, 120, 150
        return (18, 6, 0, min(200, a)) if a > 0 else (255, 205, 150, min(120, -a)) if a < 0 else (0, 0, 0, 0)

    def picture(self, glow=True, only=None, on=None):
        """Its picture and its lights, on a canvas with room round the footprint (PADL, PADT, PADR, PADB); `only` these pixels
        anew of the picture `on`."""
        size = self.W + PADL + PADR, self.H + PADT + PADB
        day, lit = on[0].copy() if on else Image.new('RGBA', size), Image.new('RGBA', size)
        for X, Y in only if only is not None else ((X, Y) for Y in range(-PADT, self.H + PADB) for X in range(-PADL, self.W + PADR)):
            if not (-PADL <= X < self.W + PADR and -PADT <= Y < self.H + PADB): continue
            c, l = self.pixel(X, Y); p = X + PADL, Y + PADT
            day.putpixel(p, c)
            if l: lit.putpixel(p, l)
        if glow: halo(lit)
        return day, lit

    def frame(self, move, base):
        """This with what `move` puts in it, as a picture: only what that changes of `base` is drawn anew."""
        s = object.__new__(Solid); s.__dict__.update(self.__dict__); s.cubes = dict(self.cubes); s.beam_lit = {}
        move(s)
        px_ = set()
        for (x, y, z), q in s.cubes.items():
            if self.cubes.get((x, y, z)) is q: continue
            for dx in (0, 4, 8) if z < 40 else (0,):
                for i in range(5):
                    for j in range(4): px_.add((x + z + dx + i, y - z + dx // 2 + j))
        for x, y, z in self.cubes.keys() - s.cubes.keys(): px_.add((x + z, y - z))
        return s.picture(False, px_, base)[0]


def small(im):
    """The same picture with a palette, if its colours fit in one: a third of the bytes."""
    colours = im.getcolors(256)
    if not colours: return im
    at = {c: i for i, (_, c) in enumerate(sorted(colours, key=lambda q: q[1][3]))}      # (see-through ones first: a shorter tRNS)
    out = Image.new('P', im.size); out.putpalette([v for c in at for v in c[:3]])
    out.putdata([at[c] for c in im.getdata()]); out.info['transparency'] = bytes(c[3] for c in at)
    assert out.convert('RGBA').tobytes() == im.tobytes()
    return out


def bake(name, still, lit, frames):
    """mars_<name>.png, standing still; -night.png, its lights at work; -work.png, its frames side by side."""
    strip = Image.new('RGBA', (still.width * len(frames), still.height))
    for i, im in enumerate(frames): strip.paste(im, (i * still.width, 0))
    for end, im in (('', still), ('-night', lit), ('-work', strip)):
        at = os.path.join(ASSETS, 'buildings', f'mars_{name}{end}.png'); small(im).save(at, optimize=True)
        print(f'mars_{name}{end}', im.size, os.path.getsize(at), 'bytes')


def halo(lit):
    """What is molten lights what is near it, in three steps."""
    a = defaultdict(float)
    for sx in range(lit.width):
        for sy in range(lit.height):
            if lit.getpixel((sx, sy)) not in (HOT + (255,), HOT2 + (255,)): continue
            for dx in range(-9, 10):
                for dy in range(-9, 10):
                    x, y, d = sx + dx, sy + dy, math.hypot(dx, dy)
                    if d < 9.5 and 0 <= x < lit.width and 0 <= y < lit.height: a[x, y] += (1 - d / 9.5) ** 2
    for x, y in a:
        if lit.getpixel((x, y))[3]: continue
        v = a[x, y] / 4; k = 84 if v > 1.6 else 56 if v > .8 else 28 if v > .3 else 0
        if k: lit.putpixel((x, y), (255, 120, 40, k))

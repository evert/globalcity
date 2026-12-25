"""Bake each dome (dome.py SIZES) being built, stage by stage (Dec 24, the user: domes are set pieces): one row of frames, each on
dome.py's canvas, for client/src/marsdome.ts DOME_BUILD.

python3 art/prototype/mars/dome_build.py          # client/public/assets/buildings/mars_dome<n>-build.png
python3 art/prototype/mars/dome_build.py sheet    # and a review sheet on Mars's ground, into $SHEETS

STEEL frames for its steel: the ground levelled, the footing, the slab, the ribs from the rim to the crown. Then GLASS
frames for its glass: the panes, row by row from the rim up, the crane out through the open crown. The dome finished is
its own pictures.
"""
from dome import *  # noqa: F401,F403
import dome as G

STEEL, GLASS = 8, 7
RIBS = D2.geo_ribs(s=26, w=1.0)
STEEL_C, STEEL_L = (126, 128, 134), (190, 193, 200)
AMBER, AMBER_D = (206, 148, 44), (128, 86, 26)
PANE, PANE_L = (150, 186, 204), (214, 232, 240)


def put(p, x, y, c):
    if 0 <= x < p.w and 0 <= y < p.h: p.im.putpixel((x, y), c)


class Pen:
    def __init__(self, im): self.im, self.w, self.h = im, im.width, im.height
    def dot(self, x, y, c): put(self, int(x), int(y), c)
    def mix(self, x, y, c, a):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            u = self.im.getpixel((x, y)); self.im.putpixel((x, y), tuple(round(u[i] * (1 - a) + c[i] * a) for i in range(3)))


def site(sc):
    """The ground levelled: a paler round of soil, wheel tracks, a peg every few px round the ring."""
    p = Pen(sc)
    for y in range(D * T):
        for x in range(D * T):
            d = math.hypot(x + .5 - C, y + .5 - C)
            if d > R: continue
            p.mix(LEFT + x, TOP + y, (176, 118, 78), 0.5 if d < R - 3 else 0.25)
            if hsh(x, y, 'soil') % 23 == 0: p.mix(LEFT + x, TOP + y, (84, 52, 36), 0.5)
            if 30 < d * 7 / D < 30 + 10.5 / D or 36 < d * 7 / D < 36 + 10.5 / D: p.mix(LEFT + x, TOP + y, (84, 52, 36), 0.35)
    for a in range(0, 360, 15):
        t = math.radians(a); x, y = LEFT + C + (R - 1) * math.cos(t), TOP + C + (R - 1) * math.sin(t)
        p.dot(x, y, WHITE); p.dot(x, y - 1, AMBER)


def footing(sc, f):
    """The ring's concrete, poured clockwise from the north: `f` of it."""
    p = Pen(sc)
    for y in range(D * T):
        for x in range(D * T):
            dx, dy = x + .5 - C, y + .5 - C; d = math.hypot(dx, dy)
            if not (R - 4 <= d <= R + 1): continue
            if ((math.degrees(math.atan2(dx, -dy)) + 360) % 360) / 360 > f: continue
            c = DARK if d > R else LIGHT if (x + y) < D * T * .9 else MID
            if d < R - 2.2: c = (96, 96, 96)
            p.dot(LEFT + x, TOP + y, c)


def slab(sc, f):
    """The floor, laid in squares from the north-west: `f` of them, bare concrete at the edge of the work."""
    fl = Image.new('RGB', (D * T, D * T)); G.floor(fl, D, False)
    p = Pen(sc)
    for y in range(D * T):
        for x in range(D * T):
            if math.hypot(x + .5 - C, y + .5 - C) > R: continue
            at = (x // T + y // T) / (2 * D - 2)
            if at < f - 0.14 or f >= 1: p.dot(LEFT + x, TOP + y, fl.getpixel((x, y)))
            elif at < f: p.dot(LEFT + x, TOP + y, MID if x % T == 0 or y % T == 0 else (168, 166, 160))


def points():
    """The shell as seen: screen px -> (depth, gx, gy, z) of the point nearest the eye."""
    s = 5; best = {}
    for j in range(D * T * s):
        gy = (j + .5) / s
        for i in range(D * T * s):
            gx = (i + .5) / s; z = Z(gx, gy)
            if z is None: continue
            X, Y = math.floor(gx + z), math.floor(gy - z); dep = -gx + gy + z
            if dep > best.get((X, Y), (-1e9,))[0]: best[(X, Y)] = (dep, gx, gy, z)
    return best


def ribs(sc, h):
    """The steel up to `h` px, and a hoop along the top of it."""
    p = Pen(sc)
    top = R * (1 - (h / H) ** 2.4) ** (1 / 2.4) if h < H else 0       # (how far out the shell is that high: dome_z)
    for (X, Y), (dep, gx, gy, z) in NEAR.items():
        d = math.hypot(gx - C, gy - C)
        if z < 1 or d < top - .8: continue
        hoop = top and d < top + .8 and z > h - 1.6
        if hoop or RIBS(gx, gy, z, None):
            n = SHELL.normal(gx, gy); b = sum(a * c for a, c in zip(n, L))
            p.dot(LEFT + X, TOP + Y, STEEL_L if b > .5 else STEEL_C)


def pane(gx, gy, z):
    """The pane a point of the shell is in: between which ribs."""
    k = math.sqrt(3) / 2; a, c = gx + z * .5, gy - z * .5
    return (int(c // 26), int((a * k + c * .5) // 26), int((-a * k + c * .5) // 26))


def pane_order():
    lo = {}
    for dep, gx, gy, z in NEAR.values():
        lo.setdefault(pane(gx, gy, z), []).append((z, gx, gy))
    def rank(q):
        v = lo[q]; n = len(v); z, x, y = (sum(t[i] for t in v) / n for i in range(3))
        return (round(z / H * 4), math.atan2(x - C, C - y))
    out, t = {}, 0
    for q in sorted(lo, key=rank): out[q] = (t + len(lo[q]) / 2) / len(NEAR); t += len(lo[q])     # (by how much shows)
    return out


def use(size):
    """The dome drawn from here on: `size` tiles across."""
    global D, C, R, H, Z, NEAR, SHELL, ORDER
    D = size; C = D * T / 2; R = C - 1; H = D2.dome_h(D); Z = D2.dome_z(D)
    NEAR = points(); SHELL = Shell(0, 0, D * T, D * T, Z, None)
    ORDER = pane_order()


def glass_on(sc, f):
    """The first `f` of the panes set, still in their pale film."""
    p = Pen(sc)
    for (X, Y), (dep, gx, gy, z) in NEAR.items():
        if ORDER[pane(gx, gy, z)] >= f or RIBS(gx, gy, z, None): continue
        x, y = LEFT + X, TOP + Y
        n = SHELL.normal(gx, gy); b = sum(a * c for a, c in zip(n, L))
        p.mix(x, y, PANE_L if b > .8 else PANE, .5 if b > .8 else .38)
        if (X + Y) % 26 in (0, 3) and b > .35: p.mix(x, y, WHITE, .7)


JIB = {7: 38, 11: 56}


def crane(sc, turn, up):
    """The tower crane in the middle, `up` px tall, its jib over the side `turn` (degrees)."""
    p = Pen(sc); x0, y0 = LEFT + C, TOP + C
    for i in range(-3, 4): p.dot(x0 + i, y0 + 2, DARK); p.dot(x0 + i, y0 + 1, MID)
    for t in range(up):
        p.dot(x0 + t, y0 - t, AMBER if t % 4 else AMBER_D); p.dot(x0 + t + 1, y0 - t, AMBER_D)
        p.dot(x0 + t - 1, y0 - t, AMBER)
    x1, y1 = x0 + up, y0 - up; a = math.radians(turn); u, v = math.cos(a), math.sin(a)
    for t in range(-9, JIB[D]):
        p.dot(x1 + u * t, y1 + v * t, AMBER if t % 5 else AMBER_D); p.dot(x1 + u * t, y1 + v * t + 1, AMBER_D)
    for i in range(3):
        for j in range(3): p.dot(x1 - u * 9 + i - 1, y1 - v * 9 + j, DARK)
    p.dot(x1, y1 - 1, WHITE)
    hx, hy = x1 + u * (JIB[D] - 6), y1 + v * (JIB[D] - 6)
    for t in range(1, 9): p.dot(hx - t * .5, hy + t, DARK)


def stacks(sc, n, kind):
    """What is still to go up, in piles on the slab."""
    p = Pen(sc)
    for i, (x, y) in enumerate(((26, 66), (70, 78), (40, 84), (76, 36))[:n]):
        x, y = x * D // 7, y * D // 7
        x += LEFT; y += TOP
        for r in range(4):
            for k in range(13):
                c = (STEEL_L if r % 2 else STEEL_C) if kind == 'steel' else (PANE_L if (k + r) % 7 < 2 else PANE)
                p.dot(x + k + 3 - r, y + r, c)
        for k in range(13): p.dot(x + k, y + 4, DARK)


def frame(sc, i):
    if i >= STEEL or i >= 4: D2.ground_shadow(sc, LEFT, TOP, D, k=.72 if i >= STEEL else .85)
    site(sc)
    if i >= 1: footing(sc, .55 if i == 1 else 1)
    if i >= 2: slab(sc, .6 if i == 2 else 1)
    if i >= 3 and i < STEEL: stacks(sc, STEEL - i if i > 3 else 4, 'steel')
    g = (i - STEEL + 1) / (GLASS + 1)
    if i >= STEEL: stacks(sc, math.ceil((1 - g) * 4), 'glass')
    if i >= 3: G.gates(sc, D, False, G.BACK)
    h = H if i >= STEEL else (0, 0, 0, 0, .32, .58, .82, 1)[i] * H
    if i >= STEEL: glass_on(sc, g)
    if h: ribs(sc, h)
    if i >= 3: G.gates(sc, D, False, G.FRONT)
    if i >= 4 and i < STEEL: crane(sc, (0, 0, 0, 0, 200, 320, 60, 150)[i], H + 14)
    if i >= STEEL:
        crane(sc, 20 + 50 * (i - STEEL), H + 14)


if __name__ == '__main__':
    pics = pictures() if 'sheet' in sys.argv else None
    for size in SIZES:
        use(size)
        W, HH = canvas_size(D, D)
        fr = [matte(W, HH, lambda sc, i=i: frame(sc, i)) for i in range(STEEL + GLASS)]
        row = Image.new('RGBA', (W * len(fr), HH))
        for i, f in enumerate(fr): row.paste(f, (i * W, 0))
        # (a big one in 256 colours: half the download, no difference to see)
        if D > 7: row = row.quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        row.save(os.path.join(OUT, f'mars_dome{D}-build.png'), optimize=True)
        print(row.size, len(fr), 'frames')
        if pics:
            each = W // 8 * 8 + 8
            g = mars_ground(8 * each // T, 2 * each // T + 1)
            for i, f in enumerate([row.convert('RGBA').crop((i * W, 0, (i + 1) * W, HH)) for i in range(len(fr))] + [shown(pics, [], True, False, D=D)]):
                paste(g, f, 4 + (i % 8) * each, 8 + (i // 8) * each)
            g.resize((g.width * 2, g.height * 2), Image.NEAREST).save(os.path.join(SHEETS, f'dome{D}-build.png'))

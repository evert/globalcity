"""Two concepts for a train that could only be on Mars, for the user to pick from, with the station they go into
(train_station.py). The user picked the maglev (Dec 24): maglev.py bakes it.

python3 art/prototype/mars/train_concepts.py          # the comparison sheet, $SHEETS/concepts3.png

  maglev    floats over a low guideway
  crawler   wagons on small fat wheels in packed ruts, along one rail

Voxel models, turned and seen by the Earth trains' own render (vehicles/trade.py), and of their size: 20 px long, 6 wide,
32 px frames, 1.3 tiles apart. Each train has an engine, a food car and a steel car.
"""
import os, sys
import freight as F
from freight import *  # noqa: F401,F403
from freight import CORNERS, MIDS, arc
from train_station import Station, RISE, beside
sys.path.insert(0, os.path.join(HERE, '..', 'vehicles'))
from trade import render

NIGHT = (6, 10, 34)
FRAME = 32
WEST, SOUTH = .88, .74
# the colony's greys and white, and a few dull colours
BLK, INK, COAL, IRON, ASH, PALE, HULL = (22, 22, 24), (40, 40, 43), (63, 63, 63), (100, 100, 102), (140, 139, 136), (191, 189, 184), (238, 237, 232)
OCHRE, LEAF, LEAF2 = (206, 140, 52), (76, 128, 66), (54, 98, 50)
STEEL, STEEL2 = (150, 164, 184), (104, 118, 140)
# lamps: by day a colour like any other, by night all that shows
HEAD, TAIL, WIN = (255, 236, 170), (196, 52, 40), (44, 52, 68)
LIT = {HEAD: (0, (255, 240, 196)), TAIL: (1, (232, 60, 44)), WIN: (2, B.WARM)}


# ---- cars: voxel(u, v, z) -> colour or None, as trade.py's: u forward, v to the right, z up ------------------------------

def turned_car(model, top, k):
    """A car's picture at heading k, and its lights alone."""
    im = render(model, FRAME, k, top, WEST, SOUTH)
    def lamps(u, v, z):
        c = model(u, v, z)
        return c and tuple(255 * (LIT.get(c, (9,))[0] == i) for i in range(3))
    mark = render(lamps, FRAME, k, top, 1, 1); glow = Image.new('RGBA', mark.size)
    a = math.radians(45 * k); fx, fy = math.sin(a), -math.cos(a)
    for y in range(FRAME):
        for x in range(FRAME):
            m = mark.getpixel((x, y))
            for i, c in LIT.values():
                if m[3] and m[i]: glow.putpixel((x, y), c + (255,))
            if m[3] or not getattr(model, 'beams', 0): continue
            u, v = (x + .5 - FRAME / 2) * fx + (y + .5 - FRAME / 2) * fy, -(x + .5 - FRAME / 2) * fy + (y + .5 - FRAME / 2) * fx
            t = u - 10
            if 0 < t < 8 and abs(v) < 2.5 + t * .3: glow.putpixel((x, y), LIT[HEAD][1] + (96 if t < 4 else 48,))
    return im, glow


# ---- 1. the maglev: it floats 1 px over a slab 2 up

def lev(u, v, z):
    if abs(u) > 10 or not 2 <= z <= 6: return None
    if u < -9.3: return INK if z <= 5 and abs(v) < 2 else None
    half = 3 - (.8 if z == 6 else 0) - max(0, u - 6) * .4
    if abs(v) > half or z > 6 - max(0, u - 5) * .6: return None
    if z == 2: return COAL
    if u > 8 and z <= 4: return HEAD
    if 4.2 < u < 7.4 and z >= 4: return WIN
    if z == 3: return OCHRE
    return ASH if z == 6 and u < 3 and abs(v) < .9 and int(u + 40) % 4 == 0 else HULL


lev.beams = 1


def lev_food(u, v, z):
    if abs(u) > 10 or not 2 <= z <= 6: return None
    if abs(u) > 9.3: return INK if z <= 5 and abs(v) < 2 else None
    if abs(v) > (2.2 if z == 6 else 3): return None
    if z == 2: return COAL
    if z == 3: return OCHRE
    return LEAF if z == 6 and (u + 9.3) % 6.2 > 1.7 else LEAF2 if z == 4 and (u + 9.3) % 6.2 > 1.7 else HULL


def coils(u, v, z, lo, n, r):
    """n coils of steel lying across, from z lo up."""
    w = 18.6 / n; q = (u + 9.3) % w - w / 2; e = q * q + (z - lo - r) ** 2
    if abs(u) > 9.3 or abs(v) > 2.2 or z < lo or e > r * r + .5: return None
    return BLK if e < .5 else STEEL if z >= lo + 2 * r - .6 else STEEL2


def lev_steel(u, v, z):
    if abs(u) > 10 or abs(v) > 3 or not 2 <= z <= 7: return None
    if abs(u) > 9.3: return INK if z <= 4 and abs(v) < 2 else None
    if z == 2: return COAL
    if z == 3: return OCHRE if abs(v) > 2 else INK
    return coils(u, v, z, 3, 4, 1.8)


# ---- 2. the crawler: small fat wheels, a slim body on top

def crawl(u, v, z):
    if 2 <= abs(v) <= 3.2 and z <= 2:
        for c in (-7.5, -2.5, 2.5, 7.5):
            if abs(u - c) <= (1.6 if z == 1 else 1.1): return IRON if z == 2 else INK
    if abs(u) <= 10 and abs(v) <= 2 and 1 <= z <= 2: return COAL
    return None


def tractor(u, v, z):
    c = crawl(u, v, z)
    if c: return c
    if abs(v) > 2.6 or z < 3: return None
    if 2 <= u <= 9.6:
        if z > 7 or u > 9.6 - max(0, z - 4) * .6: return None
        if z == 7: return OCHRE if u < 3.1 else HULL
        if z >= 5: return HULL if u < 3.1 else WIN
        return HEAD if u > 8.6 and abs(v) > 1.4 and z == 3 else HULL
    if -9.6 <= u < 1.4 and z <= 5:
        if u < -8.6 and z == 4 and abs(v) > 1.4: return TAIL
        return (COAL if int(u + 40) % 3 == 0 else ASH) if z == 5 else IRON
    return None


tractor.beams = 1


def bed(u, v, z):
    c = crawl(u, v, z)
    return c or (ASH if z == 3 and abs(u) <= 9.8 and abs(v) <= 2.8 else None)


def crawl_food(u, v, z):
    c = bed(u, v, z)
    if c: return c
    q = (u + 9.6) % 6.4
    if abs(u) > 9.6 or abs(v) > 2.6 or not 4 <= z <= 6 or q < .7: return None
    return (LEAF if 1.7 < q < 5.4 and abs(v) < 1.8 else HULL) if z == 6 else HULL


def crawl_steel(u, v, z):
    """Beams, two and one on top, strapped down."""
    c = bed(u, v, z)
    if c: return c
    if abs(u) > 9.4 or not 4 <= z <= 6 or abs(v) > (2.6 if z < 6 else 1.6): return None
    if int(abs(u)) == 6: return OCHRE
    if z == 6 and -.55 < v < .2: return INK
    return STEEL if z == 6 else STEEL2 if z == 5 else INK


# ---- tracks ---------------------------------------------------------------------------------------------------------

def tile_paths():
    """The middle lines of each tile of the sheet (freight.py track_sheet), 8 px on past its edges, as (row, col, paths)."""
    def on(path):
        """Points (x, y, a), with a straight bit past either end."""
        P = [(x, y) for x, y, *_ in path]; out = []
        d = [0]
        for p, q in zip(P, P[1:]): d.append(d[-1] + math.dist(p, q))
        def past(p, q, a0, s):
            l = math.dist(p, q) or 1
            return [(p[0] + (p[0] - q[0]) / l * t / 5, p[1] + (p[1] - q[1]) / l * t / 5, a0 + s * t / 5) for t in range(1, 41)]
        return past(P[0], P[3], 0, -1)[::-1] + [(x, y, a) for (x, y), a in zip(P, d)] + past(P[-1], P[-4], d[-1], 1)
    ln = lambda p, q: [(p[0] + (q[0] - p[0]) * t / 40, p[1] + (q[1] - p[1]) * t / 40) for t in range(41)]
    ns, we = on(ln(MIDS[1], MIDS[4])), on(ln(MIDS[8], MIDS[2]))
    for m in range(1, 16):
        if m in (1, 4, 5): paths = [ns]
        elif m in (2, 8, 10): paths = [we]
        elif m in (3, 6, 12, 9): paths = [on(arc(*[s for s in (1, 2, 4, 8) if m & s])[::3])]
        elif m == 15: paths = [ns, we]
        else:
            arm = {7: 2, 14: 4, 13: 8, 11: 1}[m]
            half = [q for q in on(ln((8, 8), MIDS[arm])) if q[2] >= 0]
            paths = [ns if arm in (2, 8) else we, half]
        yield 0, m, paths
    for c, (a, b) in enumerate(CORNERS):
        ar = arc(a, b)[::3]; n = len(ar) - 1
        for e in (1, 2, 3):
            pts = []
            for i in range(n + 1):
                t = i / n; w = t if e == 1 else 1 - t if e == 2 else 0
                l = (MIDS[a][0] + (MIDS[b][0] - MIDS[a][0]) * t, MIDS[a][1] + (MIDS[b][1] - MIDS[a][1]) * t)
                pts.append((l[0] + (ar[i][0] - l[0]) * w, l[1] + (ar[i][1] - l[1]) * w))
            yield 1, c * 3 + e - 1, [on(pts)]


def track_sheet(look, top, soft=None):
    """look(d, a, z) -> colour or None, d px across and a along the track; soft(d, a) -> alpha of black on the ground."""
    out = Image.new('RGBA', (T * 16, T * 2)); M = 4; S = T + 2 * M
    for row, col, paths in tile_paths():
        near = {}
        def places(x, y):
            k = (round(x, 2), round(y, 2))
            if k not in near:
                near[k] = []
                for path in paths:
                    q = min(path, key=lambda q: (q[0] - x) ** 2 + (q[1] - y) ** 2)
                    near[k].append((math.hypot(q[0] - x, q[1] - y), q[2]))
            return near[k]
        def model(u, v, z):                              # (heading north: v is east, u north)
            got = sorted((d, look(d, a, z)) for d, a in places(v + 8, 8 - u) if look(d, a, z))
            return got[0][1] if got else None
        im = Image.new('RGBA', (S, S))
        if soft:
            for y in range(S):
                for x in range(S): im.putpixel((x, y), (0, 0, 0, max(soft(d, a) for d, a in places(x - M + .5, y - M + .5))))
        im.alpha_composite(render(model, S, 0, top, WEST, SOUTH))
        out.paste(im.crop((M, M, M + T, M + T)), (col * T, row * T))
    return out


def guideway(d, a, z):
    """A slab 7 px wide and 2 up: pale kerbs, a dark slot down the middle, a joint every 8 px."""
    if d > 3.6 or z > 1: return None
    if z < 1: return IRON
    return PALE if d > 2.4 else INK if d < .6 else COAL if a % 8 < 1 else ASH


def ruts(d, a, z):
    """One low rail between the ruts."""
    return ASH if z == 0 and d < .8 else None


def rut_shade(d, a):
    return 0 if not 1.8 <= d < 3.8 else 110 if a % 3 < 1.5 else 70


def rail_line(tiles):
    """trackline.ts railLine, in px."""
    P = [(tiles[0][0] * T + 8, tiles[0][1] * T + 8)]
    for a, b in zip(tiles, tiles[1:]): P.append(((a[0] + b[0] + 1) * 8, (a[1] + b[1] + 1) * 8))
    return P + [(tiles[-1][0] * T + 8, tiles[-1][1] * T + 8)]


def along(P, d):
    for p, q in zip(P, P[1:]):
        l = math.dist(p, q)
        if d <= l: return p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l, (q[0] - p[0]) / l, (q[1] - p[1]) / l
        d -= l
    l = math.dist(P[-2], P[-1])
    return P[-1][0], P[-1][1], (P[-1][0] - P[-2][0]) / l, (P[-1][1] - P[-2][1]) / l


def wire_tile():
    """The Micropolis power line going north-south (LVPOWER), without its ground."""
    im = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles.png')).convert('RGBA').crop((3 * T, 13 * T, 4 * T, 14 * T))
    p = im.load()
    for y in range(T):
        for x in range(T):
            if p[x, y][:3] in ((204, 127, 102), (153, 127, 76)): p[x, y] = (0, 0, 0, 0)
    return im


def hall(sc, bx, by, night):
    """The dome's own station, built against its gate: a closed hall 3 x 2 tiles, the track going in by a door in its
    south side. Returns the doorway's pixels, where a train shows that stands in it."""
    W, D_, h = 44, 30, 16
    hole = []
    x, y = B.blk(sc, bx + 2, by + 1, W, D_, h, roof=LIGHT, west=WHITE, south=MID, night=night)
    for u in range(5, W - 2, 6): line(sc, [(x + u, y + 1), (x + u, y + D_ - 2)], K(MID, night))
    rect(sc, x + 3, y + 11, x + W - 5, y + 17, K(DARK, night))                              # the skylight
    for u in range(4, W - 5, 4): rect(sc, x + u, y + 12, x + u + 2, y + 16, B.WARM if night else (150, 176, 190))
    for u in range(1, W): B.swin(sc, x, y, D_, u, 1, K(YELLOW, night) if u // 2 % 2 else K(DARK, night))
    for v in (5, 8):
        for u in range(3, D_ - 3, 4): B.wwin(sc, x, y, u, v, B.WARM if night else DARK); B.wwin(sc, x, y, u + 1, v, B.WARM if night else DARK)
    c = 24                                                 # the door: over the track's middle, upright as the train is
    for v in range(2, h + 1):
        for X in range(bx + c - 8, bx + c + 8):
            Y = y + D_ + v - 1
            if v == 2 or X in (bx + c - 8, bx + c + 7): px(sc, X, Y, B.WARM if night and v == 2 else K(WHITE, night))
            else: hole.append((X, Y)); px(sc, X, Y, BLACK)
    return hole


def dirs(vx, vy): return round(math.degrees(math.atan2(vx, -vy)) / 45) % 8


# ---- the sheet ------------------------------------------------------------------------------------------------------

GAP = 1.3                                                # tiles between cars, as the Earth trains'
W_, H_ = 29, 11
BASE, DOME = (1, 2), (19, 1)
STAIR = [(9 + i // 2, 2 + (i + 1) // 2) for i in range(14)]
LINE = [(x, 2) for x in range(0, 9)] + STAIR + [(x, 9) for x in range(16, 29)]
WIRE = 7                                                 # a power line down this column


class Train:
    def __init__(self, title, cars, top, look, soft=None):
        self.title, self.top, self.models = title, top, cars
        self.cars = [[turned_car(m, top, h) for h in range(8)] for m in cars]
        self.trk = track_sheet(look, 2, soft)


def trains():
    return [Train('Maglev', (lev, lev_food, lev_steel), 8, guideway), Train('Crawler', (tractor, crawl_food, crawl_steel), 8, ruts, rut_shade)]


def lay(g, trk, cells):
    way = {1: (0, -1), 2: (1, 0), 4: (0, 1), 8: (-1, 0)}
    def sides(q): return sum(b for b, (dx, dy) in way.items() if (q[0] + dx, q[1] + dy) in cells)
    K4 = [3, 6, 12, 9]
    for q in cells:
        m = sides(q); src = (m, 0)
        if m in K4:
            k = K4.index(m); on = 0
            for i, s in enumerate(CORNERS[k]):
                r = (q[0] + way[s][0], q[1] + way[s][1])
                if r in cells and sides(r) == K4[(k + 2) % 4]: on |= 1 << i
            if on: src = (k * 3 + on - 1, 1)
        paste(g, trk.crop((src[0] * T, src[1] * T, src[0] * T + T, src[1] * T + T)), q[0] * T, q[1] * T)


def drop(g, im, x, y):
    """Paste, what falls outside left out."""
    m = Image.new('RGBA', g.size); m.paste(im, (x, y)); paste(g, m, 0, 0)


class Scene:
    """Pictures put down in order; by night all is dimmed, and each one's lights, but where a later one covers them."""
    def __init__(self, g): self.g, self.lit = g, Image.new('RGBA', g.size)

    def put(self, im, glow, x, y):
        drop(self.g, im, x, y)
        a = Image.new('L', self.g.size); a.paste(im.getchannel('A').point(lambda v: 255 if v > 200 else 0), (x, y))
        self.lit.paste((0, 0, 0, 0), (0, 0), a)
        m = Image.new('RGBA', self.g.size); m.paste(glow, (x, y)); self.lit.alpha_composite(m)

    def done(self, night):
        if not night: return self.g
        g = Image.blend(self.g, Image.new('RGB', self.g.size, NIGHT), 0.6); paste(g, self.lit, 0, 0)
        return g


def put_dome(sc, pics, tx, ty):
    glow = Image.new('RGBA', canvas_size(D, D))
    glow.alpha_composite(pics['dome7'][1], (LEFT, TOP)); glow.alpha_composite(pics['dome7-back'][1])
    for k, x, y in FOUR: glow.alpha_composite(pics['room_' + look(k, x)][1], (x * T, y * T))
    glow.alpha_composite(pics['dome7-glass'][1]); glow.alpha_composite(pics['dome7-front'][1])
    sc.put(shown(pics, FOUR, True, False), glow, tx * T - LEFT, ty * T - TOP)


def put_station(sc, side, tx, ty): sc.put(*Station(side).pictures(), tx * T - 8, ty * T - RISE)


def line_scene(t, pics, night):
    g = mars_ground(W_, H_, 2, 3)
    for y in range(H_): paste(g, wire_tile(), WIRE * T, y * T)
    lay(g, t.trk, set(LINE)); sc = Scene(g)
    put_station(sc, 'base', *BASE); put_dome(sc, pics, *DOME)
    at = beside('S', *DOME); put_station(sc, 'S', *at)
    P = rail_line(LINE); door = at[0] * T + 1.5
    def train(front):
        row = []
        for i in range(3):
            x, y, vx, vy = along(P, front - i * GAP * T); row.append((y, x, i, dirs(vx, vy)))
        for y, x, i, h in sorted(row, key=lambda r: (r[0], -r[1])):
            im, glow = t.cars[i][h]
            if x > door - 12 and y > 8 * T:                 # what is past the door is in the hall
                if x > door + 10: continue
                m = t.models[i]; cut = lambda u, v, z: m(u, v, z) if u + x < door else None
                im, glow = turned_car(cut, t.top, h)
            sc.put(im, glow, round(x - FRAME / 2), round(y - FRAME / 2))
    full = sum(math.dist(p, q) for p, q in zip(P, P[1:]))
    train(full - (28.5 * T - door) + 12)                    # half in
    train(12.6 * T)                                         # and on its way
    return sc.done(night)


def beside_earth(ts):
    """An Earth train and the two, going east, north-east and south-east at the same scale."""
    out = []
    sh = Image.open(os.path.join(F.VEHICLES, 'trade.png')).convert('RGBA'); sp = Image.open(os.path.join(F.VEHICLES, 'passenger.png')).convert('RGBA')
    cut = lambda s, y: [(s.crop((h * 32, y, h * 32 + 32, y + 32)), None) for h in range(8)]
    rails = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles.png')).convert('RGBA')
    for name, cars, off in [('Earth: freight', [cut(sh, 0), cut(sh, 32), cut(sh, 184)], 0), ('Earth: passenger', [cut(sp, 0), cut(sp, 32), cut(sp, 64)], 0)] + \
            [(t.title, t.cars, 0) for t in ts]:
        g = mars_ground(8, 7, 4, 9); r = math.sqrt(.5)
        for (x, y, h, dx, dy) in ((108, 22, 2, 1, 0), (58, 45, 1, r, -r), (110, 88, 3, r, r)):
            row = sorted(((y - i * dy * 20.8, x - i * dx * 20.8, c) for i, c in enumerate(cars)), key=lambda q: (q[0], -q[1]))
            for yy, xx, c in row: drop(g, c[h][0], round(xx - c[h][0].width / 2), round(yy - c[h][0].height / 2))
        out.append((name, g))
    return side([captioned(g, 4, [(0, n)], 28, 44) for n, g in out], 16)


def gates_scene(t, pics, night):
    g = mars_ground(14, 14, 6, 2); tx, ty = 3, 4
    for y in (ty - 2, ty + 8): lay(g, t.trk, {(x, y) for x in range(tx - 1, tx + 8)})
    for x in (tx - 2, tx + 8): lay(g, t.trk, {(x, y) for y in range(ty - 1, ty + 8)})
    sc = Scene(g)
    for s in 'NE': put_station(sc, s, *beside(s, tx, ty))
    put_dome(sc, pics, tx, ty)
    for s in 'WS': put_station(sc, s, *beside(s, tx, ty))
    return sc.done(night)


def alone_scene(t, night):
    g = mars_ground(14, 5, 2, 8); lay(g, t.trk, {(x, 2) for x in range(14)}); sc = Scene(g)
    put_station(sc, 'base', 4, 2)
    return sc.done(night)


def captioned(im, scale, labels, size, pad):
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    out = Image.new('RGB', (big.width, big.height + pad), (24, 20, 18)); out.paste(big, (0, pad))
    d = ImageDraw.Draw(out)
    for x, t in labels: d.text((x * scale + 6, (pad - size) // 2 - 3), t, fill=(240, 232, 220), font=ImageFont.load_default(size))
    return out


if __name__ == '__main__':
    pics = pictures(); ts = trains()
    rows = [beside_earth(ts)]
    for t in ts:
        rows.append(side([captioned(line_scene(t, pics, n), 3, [(0, t.title)] if not n else [], 28, 44) for n in (False, True)], 12))
    for title, f, args in (('Station, at the four gates', gates_scene, (ts[0], pics)), ('Station, alone in the base', alone_scene, (ts[0],))):
        rows.append(side([captioned(f(*args, n), 5, [(0, title)] if not n else [], 28, 44) for n in (False, True)], 12))
    stack(rows, 24).save(os.path.join(SHEETS, 'concepts3.png'))

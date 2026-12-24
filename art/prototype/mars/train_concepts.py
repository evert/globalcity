"""Three concepts for a train that could only be on Mars, for the user to pick from. Nothing here goes into the game.

python3 art/prototype/mars/train_concepts.py          # the comparison sheet, $SHEETS/concepts.png

  maglev    floats over a raised guideway: closed cars end to end, a nose at both ends
  crawler   wagons on fat wheels in packed ruts, steered by one rail
  saddle    pods hung in pairs either side of a beam on stilts

Cars and tracks are small height fields: at (u forward, v to the right) or (d across the track, a along it) a material
and a height, in px. Each heading is drawn anew from them, so the light stays in the north-west (freight.py turns a
picture, and its light with it). The sheets are laid out as freight.py's: eight headings across, a row a car; tracks by
the sides joined, then the diagonals.
"""
import os, sys
import freight as F
from freight import *  # noqa: F401,F403
from freight import CORNERS, MIDS, arc, baked, air_plant, station

NIGHT = (6, 10, 34)
# five tones each, dark to light; the middle one is a flat top's
MATS = {
    'white': [(104, 104, 110), (156, 156, 160), (212, 212, 210), (238, 238, 236), (255, 255, 255)],
    'grey': [(44, 44, 46), (84, 84, 86), (127, 127, 127), (164, 164, 164), (205, 205, 205)],
    'pale': [(84, 82, 80), (127, 125, 122), (176, 173, 168), (205, 202, 196), (232, 230, 224)],
    'dark': [(14, 14, 16), (30, 30, 32), (50, 50, 53), (84, 84, 88), (127, 127, 130)],
    'tyre': [(16, 14, 14), (30, 26, 25), (54, 47, 43), (98, 82, 70), (140, 116, 96)],
    'blue': [(22, 34, 80), (34, 54, 120), (52, 82, 160), (88, 120, 196), (148, 174, 226)],
    'green': [(18, 44, 24), (28, 72, 34), (48, 108, 48), (74, 146, 58), (128, 178, 100)],
    'ochre': [(92, 58, 20), (134, 88, 30), (184, 126, 46), (214, 162, 78), (238, 202, 128)],
}
Z = 4                                                    # samples across a px


# ---- parts: f(u, v) -> (height, material) or None; the highest shows ---------------------------------------------------

def box(u0, u1, v0, v1, h, mat, cut=0):
    """A flat-topped block, its corners cut by `cut` px."""
    def f(u, v):
        a, b = min(u - u0, u1 - u), min(v - v0, v1 - v)
        return (h, mat) if a >= 0 and b >= 0 and a + b >= cut else None
    return f


def tank(u0, u1, vc, r, h, mat, round_=0.0):
    """A lying cylinder along u, up to h high; its ends rounded over `round_` px."""
    def f(u, v):
        if not u0 <= u <= u1: return None
        e = max(0, u0 + round_ - u, u - u1 + round_) / (round_ or 1)
        q = 1 - ((v - vc) / r) ** 2 - e * e
        return (h - r + r * math.sqrt(q), mat) if q > 0 else None
    return f


def ball(uc, vc, r, h, mat):
    def f(u, v):
        q = 1 - ((v - vc) ** 2 + (u - uc) ** 2) / r ** 2
        return (h - r + r * math.sqrt(q), mat) if q > 0 else None
    return f


def paint(u0, u1, v0, v1, mat):
    """Colour on what is there."""
    return lambda u, v: (None, mat) if u0 <= u < u1 and v0 <= v < v1 else None


def solid(parts):
    def f(u, v):
        top = None
        for p in parts:
            q = p(u, v)
            if not q: continue
            if q[0] is None: top = top and (top[0], q[1])
            elif top is None or q[0] >= top[0]: top = q
        return top
    return f


def lit_up(w, h, f):
    """f(x, y) as a w x h picture: each px its most common material, a tone up where it faces the north-west, down
    where it faces the south-east."""
    lvl, mat = {}, {}
    for y in range(h):
        for x in range(w):
            got = [q for q in (f(x + (i + .5) / Z, y + (j + .5) / Z) for j in range(Z) for i in range(Z)) if q]
            if len(got) < Z * Z / 2: continue
            ms = [q[1] for q in got]
            mat[x, y] = max(MATS, key=ms.count); lvl[x, y] = sum(q[0] for q in got) / len(got)
    out = Image.new('RGBA', (w, h)); p = out.load()
    at = lambda x, y: lvl.get((x, y), 0)
    for (x, y), m in mat.items():
        s = (at(x + 1, y) - at(x - 1, y) + at(x, y + 1) - at(x, y - 1)) / 2
        p[x, y] = MATS[m][2 + (s > .7) + (s > 2.2) - (s < -.7) - (s < -2.2)] + (255,)
    return out


def heading(parts, lamps, k, size=CAR, drop=(2, 1)):
    """A car going to heading k (eighths from north, clockwise), with its shadow; and its lights alone."""
    a = math.radians(45 * k); fx, fy = math.sin(a), -math.cos(a); c = size / 2; f = solid(parts)
    body = lit_up(size, size, lambda x, y: f((x - c) * fx + (y - c) * fy, -(x - c) * fy + (y - c) * fx))
    im = Image.new('RGBA', body.size)
    im.paste((0, 0, 0, 80), drop, body.getchannel('A').crop((0, 0, size - drop[0], size - drop[1])))
    im.alpha_composite(body)
    glow = Image.new('RGBA', body.size)
    for (lu, lv, col) in lamps:
        if col == HEAD:                                  # its light on the ground ahead
            for t in range(2, 7):
                for w in (-.5, .5) if t > 3 else (0,):
                    x, y = math.floor(c + (lu + t) * fx - (lv + w) * fy), math.floor(c + (lu + t) * fy + (lv + w) * fx)
                    if 0 <= x < size and 0 <= y < size and body.getpixel((x, y))[3] == 0: glow.putpixel((x, y), col + (110 - 12 * t,))
    for (lu, lv, col) in lamps:
        glow.putpixel((math.floor(c + lu * fx - lv * fy), math.floor(c + lu * fy + lv * fx)), col + (255,))
    return im, glow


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


def track_sheet(look, drop=None, soft=None, hub=None, slot=False):
    """look(d, a) -> (height, material) or None; `drop`: how far off its shadow falls; soft(d, a) -> alpha of black worn
    into the ground; hub: parts round the middle of a junction; slot: where tracks meet the lower one shows."""
    out = Image.new('RGBA', (T * 16, T * 2)); M = 4; S = T + 2 * M
    for row, col, paths in tile_paths():
        round_ = solid(hub) if hub and row == 0 and col in (7, 11, 13, 14, 15) else None
        def places(x, y):
            for path in paths:
                q = min(path, key=lambda q: (q[0] - x) ** 2 + (q[1] - y) ** 2)
                yield math.hypot(q[0] - x, q[1] - y), q[2]
        def f(x, y):
            got = [q for q in (look(d, a) for d, a in places(x - M, y - M)) if q]
            if round_: got += [q for q in [round_(x - M - 8, y - M - 8)] if q]
            return (min if slot else max)(got, key=lambda q: q[0]) if got else None
        top = lit_up(S, S, f)
        im = Image.new('RGBA', (S, S))
        if soft:
            for y in range(S):
                for x in range(S): im.putpixel((x, y), (0, 0, 0, max(soft(d, a) for d, a in places(x - M + .5, y - M + .5))))
        if drop:
            sh = Image.new('RGBA', im.size)
            sh.paste((0, 0, 0, 80), drop, top.getchannel('A').crop((0, 0, S - drop[0], S - drop[1])))
            im.alpha_composite(sh)
        im.alpha_composite(top)
        out.paste(im.crop((M, M, M + T, M + T)), (col * T, row * T))
    return out


def layers(*ls):
    """(condition, height, material): the last that holds."""
    return next(((h, m) for on, h, m in reversed(ls) if on), None)


# ---- 1. the maglev --------------------------------------------------------------------------------------------------

HEAD, TAIL, AMBER = (255, 238, 190), (214, 52, 40), (255, 190, 84)
WARM = B.WARM


def maglev(kind):
    """Cars end to end, 10 px wide, dark bellows between them."""
    joint = [box(-8, 8, -3, 3, 3, 'dark')]
    nose_ = lambda u, v: tank(-22, 8, 0, 5, 6, 'white', 13)(u, v) if u > -7 else None
    side = [(0, -4.5, WARM), (0, 4.5, WARM)]
    if kind in ('nose', 'tail'):
        c = HEAD if kind == 'nose' else TAIL
        return [box(-8, -4, -3, 3, 3, 'dark'), nose_, paint(1.5, 3.5, -3, 3, 'dark'), paint(-6, -4, -5, 5, 'ochre')], [(6, -1.5, c), (6, 1.5, c)]
    if kind == 'air':
        return joint + [box(-7, 7, -5, 5, 2, 'grey', .5), box(-6, 6, -4, 4, 2, 'dark'), box(-7, 7, -.5, .5, 3, 'grey'),
                        ball(-3.5, 0, 3.6, 7, 'white'), ball(3.5, 0, 3.6, 7, 'white')], side
    if kind == 'water':
        return joint + [tank(-7, 7, 0, 5, 7, 'white'), paint(-5, -3, -5, 5, 'blue'), paint(3, 5, -5, 5, 'blue')], side
    return joint + [box(-7, 7, -5, 5, 4, 'white', .5)] + [box(u, u + 3, -3.5, 3.5, 6, 'green') for u in (-6, -1.5, 3)], side


def guideway(d, a):
    """A trough 12 px wide between pale walls, a coil every 8 px on each side of its dark slot."""
    return layers((d < 6, 4, 'pale'), (d < 5, 2, 'grey'), (2 <= d < 4 and 3 <= a % 8 < 5, 2, 'ochre'), (d < 1, 2, 'dark'))


# ---- 2. the crawler -------------------------------------------------------------------------------------------------

def crawler(kind):
    """Wagons 18 px long and 14 wide on six fat wheels; the load stands high on a narrow frame."""
    wheels = [box(u, u + 4, s * 7 if s < 0 else 4, -4 if s < 0 else 7, 3, 'tyre', .5) for u in (-8, -2, 4) for s in (-1, 1)]
    frame = [box(-10, 10, -1, 1, 1, 'dark'), box(-8.5, 8.5, -4, 4, 3, 'grey')]
    if kind == 'cab':
        return wheels + frame + [box(-8, 0, -4, 4, 6, 'grey', 1), box(0, 9, -5, 5, 7, 'white', 2), paint(5, 7, -4, 4, 'dark'),
                                 paint(-7, -1, -2, 2, 'dark'), paint(-5, -4, -2, 2, 'grey'), paint(-3, -2, -2, 2, 'grey'),
                                 paint(0, 1, -5, 5, 'ochre')], \
            [(8.5, -3.5, HEAD), (8.5, 3.5, HEAD), (8.5, -2.5, HEAD), (8.5, 2.5, HEAD), (-7.5, -3.5, TAIL), (-7.5, 3.5, TAIL)]
    end = [(-8, -3.5, AMBER), (-8, 3.5, AMBER)]
    if kind == 'air': return wheels + frame + [ball(-4, 0, 4.7, 10, 'white'), ball(4.5, 0, 4.7, 10, 'white'), box(-.5, 1, -4, 4, 4, 'dark'),
                                                     paint(-5, -3, -1, 1, 'grey'), paint(3.5, 5.5, -1, 1, 'grey')], end
    if kind == 'water':
        return wheels + frame + [tank(-8.5, 8.5, 0, 5, 9, 'white', 3), paint(-4, -2, -5, 5, 'blue'), paint(2, 4, -5, 5, 'blue')], end
    return wheels + frame + [box(-8, 8, -5, 5, 7, 'pale')] + [box(u, u + 1, -5, 5, 8, 'white') for u in (-8, -4, 0, 4, 7)] \
        + [paint(-7, -4, -3, 3, 'green'), paint(-3, 0, -3, 3, 'green'), paint(1, 4, -3, 3, 'green'), paint(5, 7, -3, 3, 'green')], end


def ruts(d, a):
    """One rail on short feet between the ruts."""
    return layers(((d < 2) and (a % 8 >= 3.5) and (a % 8 < 4.5), .5, 'dark'), (d < 1, 1.5, 'grey'))


def rut_shade(d, a):
    return 0 if not 3.5 <= d < 7 else 100 if a % 4 < 2 else 60


# ---- 3. the saddle train ----------------------------------------------------------------------------------------------

def saddle(kind):
    """Pods in pairs, 14 px over all, hung from a narrow spine; the beam shows between them."""
    spine = [box(-8, 8, -1, 1, 7, 'ochre'), box(-5, -4, -4, 4, 6, 'dark'), box(4, 5, -4, 4, 6, 'dark')]
    two = lambda f: [f(-1), f(1)]
    if kind == 'cab':
        return [box(-5, -3, -4, 4, 5, 'dark'), box(-7, 5, -1, 1, 7, 'ochre')] + two(lambda s: tank(-6, 7, s * 4.5, 2.6, 6, 'white', 4)) + \
            [box(-1, 4, -3, 3, 8, 'white', 1), paint(2, 4, -3, 3, 'dark')], \
            [(5.5, -4.5, HEAD), (5.5, 4.5, HEAD), (-5.5, -4.5, TAIL), (-5.5, 4.5, TAIL)]
    end = [(0, -.5, AMBER)]
    if kind == 'air': return spine[:1] + [box(-6.5, 6.5, -5, 5, 1, 'dark')] + [ball(u, s * 4.5, 3.2, 6, 'white') for u in (-3.5, 3.5) for s in (-1, 1)], end
    if kind == 'water':
        return spine + two(lambda s: tank(-7, 7, s * 4.5, 2.6, 6, 'white', 2)) + [paint(-1.5, 1.5, v, v + 5.5, 'blue') for v in (-7.2, 1.7)], end
    return spine + [box(u, u + 4, *((2, 7) if s > 0 else (-7, -2)), 5, 'pale') for u in (-7, -2, 3) for s in (-1, 1)] \
        + [paint(u + 1, u + 3, *((3, 6) if s > 0 else (-6, -3)), 'green') for u in (-7, -2, 3) for s in (-1, 1)], end


def beam(d, a):
    """A beam 4 px wide, on a pair of feet every 8 px."""
    foot = (d < 4) and (a % 8 >= 3) and (a % 8 < 5)
    return layers((foot, 1, 'dark'), (d < 2, 5, 'pale'), ((d < 2) and (a % 16 < 1), 5, 'grey'))


# ---- the comparison sheet -------------------------------------------------------------------------------------------

class Concept:
    def __init__(self, title, cars, gap, trk, order):
        self.title, self.cars, self.gap, self.trk, self.order = title, cars, gap, trk, order


def today():
    sh = F.train_sheet()
    cars = {k: [(sh.crop((i * CAR, j * CAR, (i + 1) * CAR, (j + 1) * CAR)), Image.new('RGBA', (CAR, CAR))) for i in range(8)]
            for j, k in enumerate(F.CARS)}
    return Concept('Today', cars, .9, F.track_sheet(), F.CARS)


def concepts():
    # (the maglev's tail is its nose, turned round)
    turn = lambda f, ks, **kw: {k: [heading(*f(k), i + 4 * (k == 'tail'), **kw) for i in range(8)] for k in ks}
    m, c, s = ('nose', 'air', 'water', 'food', 'tail'), ('cab', 'air', 'water', 'food'), ('cab', 'air', 'water', 'food')
    return [
        today(),
        Concept('1. Maglev', turn(maglev, m), .9, track_sheet(guideway, (4, 3), slot=True), m),
        Concept('2. Crawler', turn(crawler, c), 1.25, track_sheet(ruts, None, rut_shade), c),
        Concept('3. Saddle train', turn(saddle, s, drop=(4, 3)), 1.0,
                track_sheet(beam, (4, 3), None, [ball(0, 0, 5, 5, 'grey'), box(-3, 3, -3, 3, 6, 'pale', 2)]), s),
    ]


W_, H_ = 25, 12
STATION, DOME = (4, 3), (17, 1)
STAIR = [(9, 5), (9, 6), (10, 6), (10, 7), (11, 7), (11, 8), (12, 8), (12, 9), (13, 9), (13, 10)]
LINE = [(x, 5) for x in range(0, 9)] + STAIR + [(x, 10) for x in range(14, 21)] + [(20, 9), (20, 8)]
SIDING = [(16, y) for y in range(4, 10)]              # to the dome's west gate
WIRE = 7                                                 # a power line down this column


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


def scene(c, stop, pics, night):
    g = mars_ground(W_, H_, 2, 3)
    cells = set(LINE) | set(SIDING)
    way = {1: (0, -1), 2: (1, 0), 4: (0, 1), 8: (-1, 0)}
    def sides(q): return sum(b for b, (dx, dy) in way.items() if (q[0] + dx, q[1] + dy) in cells)
    wire = wire_tile()
    for y in range(H_): paste(g, wire, WIRE * T, y * T)
    K4 = [3, 6, 12, 9]
    for q in cells:
        m = sides(q); src = (m, 0)
        if m in K4:
            k = K4.index(m); on = 0
            for i, s in enumerate(CORNERS[k]):
                r = (q[0] + way[s][0], q[1] + way[s][1])
                if r in cells and sides(r) == K4[(k + 2) % 4]: on |= 1 << i
            if on: src = (k * 3 + on - 1, 1)
        paste(g, c.trk.crop((src[0] * T, src[1] * T, src[0] * T + T, src[1] * T + T)), q[0] * T, q[1] * T)
    paste(g, stop[0], STATION[0] * T, STATION[1] * T)
    lamps = [(stop[1], STATION[0] * T, STATION[1] * T)]
    P = rail_line(LINE); full = sum(math.dist(p, q) for p, q in zip(P, P[1:]))
    row = []
    for front in (5 * T, 14 * T, full):
        for i, k in enumerate(c.order):
            x, y, vx, vy = along(P, front - i * c.gap * T)
            row.append((x, y, k, dirs(vx, vy)))
    for x, y, k, h in sorted(row, key=lambda r: (r[1], -r[0])):
        im, glow = c.cars[k][h]; at = (round(x - CAR / 2), round(y - CAR / 2))
        if at[0] < 0: im = im.crop((-at[0], 0, CAR, CAR)); glow = glow.crop((-at[0], 0, CAR, CAR)); at = (0, at[1])
        paste(g, im, *at); lamps.append((glow, *at))
    if night:
        g = Image.blend(g, Image.new('RGB', g.size, NIGHT), 0.6)
        for p, x, y in lamps: paste(g, p, x, y)
    paste(g, shown(pics, FOUR, True, night), DOME[0] * T - LEFT, DOME[1] * T - TOP)
    return g


def dirs(vx, vy): return round(math.degrees(math.atan2(vx, -vy)) / 45) % 8


def close_up(c):
    """Each car going east and north-east, by day and by night."""
    w = 30
    def ground(night):
        g = mars_ground(14, 2, 4, 9); lamps = []
        for i, k in enumerate(c.order):
            im, glow = c.cars[k][2]
            paste(g, im, i * w, 0); lamps.append((glow, i * w, 0))
        if night:
            g = Image.blend(g, Image.new('RGB', g.size, NIGHT), 0.6)
            for p, x, y in lamps: paste(g, p, x, y)
        return g.crop((0, 0, 5 * w + 2, 32))
    turned_ = mars_ground(14, 2, 4, 9)
    for i, k in enumerate(c.order): paste(turned_, c.cars[k][1][0], i * w, 0)
    return ground(False), turned_.crop((0, 0, 5 * w + 2, 32)), ground(True)


NAMES = {'cab': 'engine'}


def captioned(im, scale, labels, size, pad):
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    out = Image.new('RGB', (big.width, big.height + pad), (24, 20, 18)); out.paste(big, (0, pad))
    d = ImageDraw.Draw(out)
    for x, t in labels: d.text((x * scale + 6, (pad - size) // 2 - 3), t, fill=(240, 232, 220), font=ImageFont.load_default(size))
    return out


if __name__ == '__main__':
    stop, pics = baked(3, 2, station), pictures()
    rows = []
    for c in concepts():
        day, night = scene(c, stop, pics, False), scene(c, stop, pics, True)
        names = [(i * 30 + 7, NAMES.get(k, k)) for i, k in enumerate(c.order)]
        cars = side([captioned(im, 5, names if i == 0 else [], 20, 34) for i, im in enumerate(close_up(c))], 15)
        rows.append(stack([captioned(side([day, night], 4), 3, [(0, c.title)], 32, 56), cars], 0))
    stack(rows, 30).save(os.path.join(SHEETS, 'concepts.png'))

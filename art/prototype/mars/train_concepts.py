"""Three concepts for a train that could only be on Mars, for the user to pick from. Nothing here goes into the game.

python3 art/prototype/mars/train_concepts.py          # the comparison sheet, $SHEETS/concepts2.png

  maglev    floats over a raised guideway: a nose at both ends
  crawler   wagons on fat wheels in packed ruts, steered by one rail
  saddle    loads hung in pairs either side of a beam on piers

Voxel models, turned and seen by the Earth trains' own render (vehicles/trade.py): the roof, and the south and west
sides under it. The tracks that stand up are drawn by it too. Each train has an engine, a food car and a steel car.
The pipe (air and water) and the enclosed station at the dome's gate are sketches, there for the scene.
"""
import os, sys
import freight as F
from freight import *  # noqa: F401,F403
from freight import CORNERS, MIDS, arc, baked, station
sys.path.insert(0, os.path.join(HERE, '..', 'vehicles'))
from trade import render

NIGHT = (6, 10, 34)
FRAME = 48                                               # the taller cars outgrow the Earth trains' 32 px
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


def crates(u, v, z, half, lo, hi, n, long):
    """n insulated boxes in a row over u -long..long: white, a green panel on the lid and one on the side."""
    w = 2 * long / n; q = (u + long) % w
    if abs(u) > long or abs(v) > half or not lo <= z <= hi: return None
    if q < .6: return None
    if z == hi: return LEAF if 1.6 <= q < 6 and abs(v) < half - .9 else HULL
    return LEAF2 if z == lo + (hi - lo) // 2 and 1.6 <= q < 6 else HULL



# ---- 1. the maglev

def rounded(half, z, top):
    """How wide a rounded hull is at z."""
    return half - (1.4 if z == top else .5 if z == top - 1 else 0)


def lev(front):
    """The hull 8 px wide, 20 long, floating at z 3: a skirt, a line of ochre, then white."""
    TOP = 9
    def nose(u, v, z):
        if front < 0: u, v = -u, -v
        if u < -10 or u > 11 or not 3 <= z <= TOP: return None
        if u < -9.4: return INK if z <= 7 and abs(v) < 3 else None
        half = rounded(4, z, TOP)
        if u > 1: half = min(half, 4 - max(0, u - 5) * .34)
        if abs(v) > half or z > TOP - max(0, u - 1) * .6: return None
        if z == 3: return COAL if u < 8 else None
        if u > 9 and z <= 5: return HEAD if front > 0 else TAIL
        if 3.4 < u < 7 and z >= 6: return WIN
        if z == 4: return OCHRE
        if z == TOP and u < 0 and abs(v) < 1 and int(u + 40) % 3 == 0: return ASH
        return HULL
    nose.beams = front > 0
    return nose


def lev_food(u, v, z):
    if abs(u) > 10 or not 3 <= z <= 9: return None
    if abs(u) > 9.4: return INK if z <= 7 and abs(v) < 3 else None
    if abs(v) > rounded(4, z, 9): return None
    if z == 3: return COAL
    if z == 4: return OCHRE
    q = (u + 9) % 6
    if abs(u) < 9 and 1 <= q < 5 and (z == 9 or 6 <= z <= 7): return LEAF if z == 9 else LEAF2
    return HULL


def lev_steel(u, v, z):
    """Three coils in a low white cradle."""
    if abs(u) > 10 or abs(v) > 4 or not 3 <= z <= 9: return None
    if abs(u) > 9.4: return INK if z <= 5 and abs(v) < 3 else None
    if z == 3: return COAL
    if z == 4: return OCHRE
    if z == 5 and (abs(v) > 3.2 or abs(u) > 8.8): return HULL
    if abs(v) > 3.2: return None
    w = (u + 9) % 6 - 3; r = 2.7
    e = w * w + (z - 6.4) ** 2
    if abs(u) < 9 and e <= r * r + .4: return BLK if e < .9 else STEEL2 if z < 9 else STEEL
    return INK if z == 5 else None


# ---- 2. the crawler

def wheels(u, v, z):
    """Three axles of fat wheels, 5 px across, outside the frame."""
    if not 3 <= abs(v) <= 5: return None
    for c in (-7, 0, 7):
        e = (u - c) ** 2 + (z - 2) ** 2
        if e <= 7: return ASH if e < 1 else IRON if z == 4 else INK
    return None


def crawl(u, v, z):
    """The frame every wagon has."""
    w = wheels(u, v, z)
    if w: return w
    if abs(v) <= 1 and 10 < abs(u) <= 11.5 and z == 3: return BLK
    if abs(u) <= 10.5 and abs(v) <= 3 and 2 <= z <= 4: return COAL
    return None


def tractor(u, v, z):
    c = crawl(u, v, z)
    if c: return c
    if z < 5 or abs(v) > 4: return None
    if 1 <= u <= 10.5:                                   # the cab: windows all round, the front leaning back
        if z > 11 or u > 10.5 - max(0, z - 7) * .7: return None
        if z == 11: return OCHRE if u < 2.4 else HULL
        if 8 <= z <= 9: return HULL if u < 2.2 or (abs(v) > 3 and 5 < u < 6.2) else WIN
        if z == 6 and u > 9.5 and abs(v) > 2: return HEAD
        return HULL
    if -10.5 <= u < 0 and z <= 8:                         # the motor behind it: a ribbed grey box
        if u < -9.5 and z == 6 and abs(v) > 2: return TAIL
        if abs(v) > 3.4: return None
        return (COAL if int(u + 40) % 3 == 0 else ASH) if z == 8 else (IRON if int(u + 40) % 3 else COAL)
    return None


tractor.beams = 1


def bed(u, v, z):
    c = crawl(u, v, z)
    if c: return c
    if z == 5 and abs(u) <= 10.5 and abs(v) <= 4.5: return ASH
    return None


def crawl_food(u, v, z):
    return bed(u, v, z) or crates(u, v, z, 4, 6, 11, 3, 10.5)


def beams(u, v, z, lo):
    """Beams stacked three and two, strapped down."""
    row = (z - lo) // 2
    if not 0 <= row < 2 or abs(u) > (10, 9)[row]: return None
    half = (4, 2.7)[row]
    if abs(v) > half: return None
    if int(abs(u)) == 6: return OCHRE
    if -.55 < v < .2 if row else 1.1 < abs(v) < 1.7: return INK
    return STEEL if (z - lo) % 2 else STEEL2


def crawl_steel(u, v, z):
    c = bed(u, v, z)
    return c or beams(u, v, z, 6)


# ---- 3. the saddle train: it sits on a beam 4 px up

def spine(u, v, z):
    if abs(v) <= 1.2 and 6 <= z <= 8 and abs(u) <= 10.5: return OCHRE if z == 8 else COAL
    if z == 7 and abs(v) < 5 and int(abs(u)) == 5: return COAL
    return None


def pods(u, v, z):
    """The engine: a long round pod on each side, a cab across them."""
    if -2 <= u <= 6 and abs(v) <= 3.5 and 7 <= z <= 12:
        if u > 6 - max(0, z - 9) * .8: return None
        if z == 12: return OCHRE if u < -1 else HULL
        return WIN if 9 <= z <= 10 and u > -1 else HULL
    a = abs(v) - 4.2
    if abs(u) <= 10.5:
        r = 2.4 - max(0, abs(u) - 7.5) * .5
        if a * a + (z - 5) ** 2 <= r * r + .3:
            if abs(u) > 9.4 and abs(a) < 1.1 and 4 <= z <= 6: return HEAD if u > 0 else TAIL
            return OCHRE if z == 3 else HULL
    if abs(v) < 2.5 and abs(u) <= 8 and 6 <= z <= 7: return IRON if z == 7 and int(u + 40) % 3 else COAL
    return None


pods.beams = 1


def hung_food(u, v, z):
    s = spine(u, v, z)
    return s if s else crates(u, abs(v) - 4.2, z, 2, 2, 7, 3, 10.5)


def hung_steel(u, v, z):
    """A bundle of beams on each side, in two slings."""
    s = spine(u, v, z)
    if s: return s
    a = abs(v) - 4.2
    if abs(u) > 10.4 or abs(a) > 2 or not 2 <= z <= 6: return None
    if int(abs(u)) == 5: return OCHRE
    return (INK if abs(a) < .5 else STEEL) if z == 6 else INK if z == 4 else STEEL2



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
    """A slab 9 px wide and 3 up: pale kerbs, a grey bed in plates of 8 px, a dark slot down the middle."""
    if d > 4.5 or z > 2: return None
    if z < 2: return ASH if z else IRON
    if d > 3.3: return PALE
    return INK if d < .6 else OCHRE if d < 1.7 and 3 <= a % 8 < 5 else ASH


def ruts(d, a, z):
    """One rail between the ruts, on a short tie every 8 px."""
    if z == 0 and d < 2.2 and 3 <= a % 8 < 5: return COAL
    if z <= 1 and d < 1: return PALE if z else IRON
    return None


def rut_shade(d, a):
    return 0 if not 2.8 <= d < 5.6 else 104 if a % 4 < 2 else 64


def beam(d, a, z):
    """A dark beam 3 px wide and 4 up, open under, on a concrete pier in the middle of each tile."""
    if 6 <= a % 16 < 10 and (z == 0 and d < 4.5 or z < 3 and d < 2): return PALE
    if d < 1.6 and 3 <= z <= 4: return OCHRE if z == 4 and d < .6 else IRON if z == 4 else COAL
    return None



def pipe(g):
    """A pipe from the north to the dome's west gate (domes2.py colony)."""
    x, y = 12 * T + 8, 4 * T + 8; r = 2.6
    def z(gx, gy):
        d = math.hypot(max(0, x - gx), gy - y) if gy > y or gx > x + r else abs(gx - x)
        if gy <= y and gx > x: d = min(abs(gx - x), abs(gy - y))
        return 3 * math.sqrt(1 - (d / r) ** 2) if d < r and gx < 17 * T else None
    Shell(0, 0, 17 * T, 6 * T, z, D2.tube_look('pipe'), shadow=SHADOW, sub=3).draw(g)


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


W_, H_ = 26, 13
STATION, DOME, HALL = (4, 3), (17, 1), (19, 8)
STAIR = [(9 + i // 2, 5 + (i + 1) // 2) for i in range(12)]
LINE = [(x, 5) for x in range(0, 9)] + STAIR + [(x, 11) for x in range(15, 21)] + [(20, 10)]
SIDING = [(17, y) for y in range(8, 11)]
WIRE = 7                                                 # a power line down this column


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
    pipe(g)
    lamps = []
    def put(p, x, y): paste(g, p[0], x, y); lamps.append((p[1], x, y))
    put(stop, STATION[0] * T, STATION[1] * T)
    # the dome, by day: the scene is dimmed as a whole, then its lights go on
    paste(g, shown(pics, FOUR, True, False), DOME[0] * T - LEFT, DOME[1] * T - TOP)
    size = (5 * T, 4 * T)
    day, dark = [matte(*size, lambda sc, n=n: hall(sc, 0, 24, n)) for n in (False, True)]
    at = (HALL[0] * T, HALL[1] * T - 24)
    put((day, lights(day, dark)), *at)
    P = rail_line(LINE); full = sum(math.dist(p, q) for p, q in zip(P, P[1:]))
    row = []
    for front in (5.6 * T, 14.9 * T, full):
        for i, k in enumerate(c.order):
            x, y, vx, vy = along(P, front - i * c.gap * T)
            row.append((x, y, k, dirs(vx, vy)))
    for x, y, k, h in sorted(row, key=lambda r: (r[1], -r[0])):
        im, glow = c.cars[k][h]; put((im, glow), round(x - FRAME / 2), round(y - FRAME / 2))
    # the hall again round its doorway, over the engine in it
    over = day.copy(); hole = hall(Image.new('RGB', size), 0, 24, False)
    for q in hole: over.putpixel(q, (0, 0, 0, 0))
    base = 24 + 2 * T - 1
    paste(g, over.crop((0, 0, size[0], base)), *at)
    if night:
        g = Image.blend(g, Image.new('RGB', g.size, NIGHT), 0.6)
        for p, x, y in lamps: paste(g, p, x, y)
        paste(g, dome_lights(pics), DOME[0] * T - LEFT, DOME[1] * T - TOP)
        cover = lights(day, dark)
        for q in hole: cover.putpixel(q, (0, 0, 0, 0))
        d2 = Image.blend(day, Image.new('RGBA', day.size, NIGHT + (255,)), .6); d2.putalpha(over.getchannel('A')); d2.alpha_composite(cover)
        paste(g, d2.crop((0, 0, size[0], base)), *at)
    return g


def dome_lights(pics):
    """Its lights alone, but for those the hall stands before."""
    im = Image.new('RGBA', canvas_size(D, D))
    for n in ('dome7', 'dome7-back'): im.alpha_composite(pics[n][1], (LEFT, TOP) if n == 'dome7' else (0, 0))
    for k, x, y in FOUR: im.alpha_composite(pics['room_' + k][1], (x * T, y * T))
    im.alpha_composite(pics['dome7-glass'][1]); im.alpha_composite(pics['dome7-front'][1])
    im.paste((0, 0, 0, 0), (LEFT + 2 * T, TOP + 7 * T - 13, im.width, im.height))
    return im


def dirs(vx, vy): return round(math.degrees(math.atan2(vx, -vy)) / 45) % 8


def close_up(cars, order, night, frame=FRAME, step=(38, 37)):
    """Every car at all eight headings."""
    g = mars_ground(20, 3 * len(order), 4, 9); lamps = []
    for j, k in enumerate(order):
        for h in range(8):
            im, glow = cars[k][h]; x, y = h * step[0] + 20 - frame // 2, j * step[1] + 23 - frame // 2
            m = Image.new('RGBA', g.size); m.paste(im, (x, y)); paste(g, m, 0, 0)
            m = Image.new('RGBA', g.size); m.paste(glow, (x, y)); lamps.append(m)
    if night:
        g = Image.blend(g, Image.new('RGB', g.size, NIGHT), 0.6)
        for m in lamps: paste(g, m, 0, 0)
    return g.crop((0, 0, 8 * step[0], len(order) * step[1]))


class Concept:
    def __init__(self, title, cars, top, gap, trk):
        self.title, self.gap, self.trk, self.order = title, gap, trk, list(cars)
        self.cars = {k: [turned_car(m, top, h) for h in range(8)] for k, m in cars.items()}


def concepts():
    return [
        Concept('1. Maglev', {'nose': lev(1), 'food': lev_food, 'steel': lev_steel, 'tail': lev(-1)}, 10, 1.25, track_sheet(guideway, 3)),
        Concept('2. Crawler', {'engine': tractor, 'food': crawl_food, 'steel': crawl_steel}, 12, 1.45, track_sheet(ruts, 2, rut_shade)),
        Concept('3. Saddle train', {'engine': pods, 'food': hung_food, 'steel': hung_steel}, 13, 1.4,
                track_sheet(beam, 5, lambda d, a: 80 if d < 1.6 else 0)),
    ]


def earth():
    """The Earth's freight and passenger trains, from the game's own sheets."""
    out = []
    for name, rows in (('trade', (0, 32, 64, 184)), ('passenger', (0, 32, 64))):
        sh = Image.open(os.path.join(F.VEHICLES, name + '.png')).convert('RGBA'); none = Image.new('RGBA', (32, 32))
        cars = {y: [(sh.crop((h * 32, y, h * 32 + 32, y + 32)), none) for h in range(8)] for y in rows}
        out.append(close_up(cars, rows, False, 32))
    return out



def captioned(im, scale, labels, size, pad):
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    out = Image.new('RGB', (big.width, big.height + pad), (24, 20, 18)); out.paste(big, (0, pad))
    d = ImageDraw.Draw(out)
    for x, t in labels: d.text((x * scale + 6, (pad - size) // 2 - 3), t, fill=(240, 232, 220), font=ImageFont.load_default(size))
    return out


if __name__ == '__main__':
    stop, pics = baked(3, 2, station), pictures()
    a, b = earth()
    rows = [side([captioned(a, 4, [(0, 'Earth: freight')], 32, 56), captioned(b, 4, [(0, 'Earth: passenger')], 32, 56)], 44)]
    for c in concepts():
        day, night = scene(c, stop, pics, False), scene(c, stop, pics, True)
        cars = side([captioned(close_up(c.cars, c.order, n), 4, [], 20, 12) for n in (False, True)], 44)
        rows.append(stack([captioned(side([day, night], 4), 3, [(0, c.title)], 32, 56), cars], 0))
    stack(rows, 30).save(os.path.join(SHEETS, 'concepts2.png'))

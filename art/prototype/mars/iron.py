"""Sketches to pick from, for steel made on Mars: the soil mine (5x5) and the smelter (4x4), two designs each, the soil
car and the steel car. (meteorite.py: the iron meteorite; iron_sheet.py lays them out.)

Mine A, terraces: robots scrape shallow terraces, tip into a hopper, a covered belt lifts the soil over the dock.
Mine B, lanes: robots work side by side in straight lanes and tip into one long trough; a bucket elevator lifts the
  soil into a bin that stands over the track.
Smelter A, open plant: one tall shaft furnace fed by a belt from the dock; melter, casting strand, stacked billets.
Smelter B, melt hall: twin shafts through a hall's roof, fed by a skip bridge; a casting wheel in the yard.

The track runs through each dock, in at one short end and out at the other.
"""
from solid import *  # noqa: F401,F403
from solid import OCHRE, INK, COAL, IRON, ASH, PALE, WARM, BRIGHT, HOT, HOT2, HOT3, HOT4, STEEL, STEEL2, STEEL3, TOP, SOUTH, WEST, tone, hsh

DUG = (RUSTS[4], RUSTS[3], RUSTS[1])                     # loose soil, from light to dark
SLAG = ((92, 86, 86), (58, 53, 54), (34, 31, 33))


def noise(seed, x, y, s):
    """Smooth noise, -1 to 1."""
    def q(i, j): return hsh(seed, i, j) % 1000 / 500 - 1
    i, j = math.floor(x / s), math.floor(y / s); u, v = x / s - i, y / s - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v


# ---- the parts ------------------------------------------------------------------------------------------------------

def robot(s, cx, cy, way, run=True, up=0, ahead=1):
    """A digging robot, 11 px long: a toothed drum on an arm at either end (they turn against each other), a slim white
    body on four wheels between them. way: 'x' or 'y'; up: how far its drums are raised; ahead: which end leads."""
    z = s.ground(int(cx), int(cy))
    def cube(u, v, k, *c, **kw): s.put(*((cx + u, cy + v) if way == 'x' else (cx + v, cy + u)), z + k, *c, **kw)
    for u in (-2, 1):                                    # wheels
        for v in (-3, 2):
            for k in (0, 1): cube(u, v, k, INK)
    for u in range(-3, 3):
        for v in range(-2, 2): cube(u, v, 1, IRON); cube(u, v, 2, WHITE if v < 1 else LIGHT, MID, (226, 226, 224))
    for u in (-1, 0): cube(u, -1, 3, BLUE); cube(u, 0, 3, (0, 0, 150))
    for a in (-5, 4):
        for u in range(3):
            for v in range(-3, 3):
                for k in range(3):
                    if u != 1 and k == 2: continue
                    tooth = u != 1 and (v + u // 2) % 2 == 0
                    cube(a - 1 + u, v, k + up, PALE if tooth else ((150, 146, 140), (120, 116, 110), (84, 80, 76))[u], (62, 58, 56) if v % 2 else IRON, IRON)
    for k in range(-1, 3): cube(-3 if ahead < 0 else 2, k - 1, 2, OCHRE)
    if run:
        cube(2 if ahead > 0 else -3, 0, 3, WHITE, light=BRIGHT)
        for t in range(6, 15):                           # its lamp on the ground ahead
            for v in range(-8, 9):
                if abs(v) < 1 + (t - 5) * .55: s.beam_lit[tuple(int(q) for q in ((cx + t * ahead, cy + v) if way == 'x' else (cx + v, cy + t * ahead)))] = 104 if t < 9 else 72 if t < 12 else 40


def hopper(s, x0, y0, w, d, h, run=True):
    """An open hopper: a steel rim, soil in it."""
    s.box(x0, y0, 0, x0 + w, y0 + d, h, roof=LIGHT)
    for x in range(x0 + 1, x0 + w - 1):
        for y in range(y0 + 1, y0 + d - 1):
            q = hsh('hop', x, y) % 5
            s.face(x, y, h - 1, TOP, DUG[2] if x == x0 + 1 or y == y0 + 1 else DUG[0] if q == 0 else DUG[1])
    for x in range(x0 + 2, x0 + w, 3):                   # its ribs
        for z in range(1, h - 1): s.face(x, y0 + d - 1, z, SOUTH, DARK)


def tower(s, x0, y0, w, d, z1, run=True):
    """A shaft furnace in its steel frame, as they are built: the barrel stands behind columns and floors, a cone below, a
    ring of gas ports glowing round it; the closed house on top holds the soil hopper."""
    house = z1 - 7
    s.box(x0, y0, 1, x0 + w, y0 + d, z1, roof=LIGHT, base=False)
    for f, n in ((SOUTH, w), (WEST, d)):
        for u in range(n):
            for z in range(1, z1):
                c = l = None; m = abs(u + .5 - n / 2); floor_ = (house - z) % 6 == 0
                if z >= house:
                    if z == house: c = DARK
                    elif z == house + 1: c = OCHRE if f == WEST else OCHRE2
                    elif z == house + 4 and u % 3 == 1 and 0 < u < n - 1: c, l = DARK, WARM
                elif f == WEST: c = ASH if u in (0, n - 1) or floor_ else (62, 63, 68) if u in (4, 8) else (44, 45, 50)
                elif u in (0, n - 1) or floor_ and m > 4.6: c = IRON
                else:
                    r = 4.6 if z > 7 else 1.8 + (z - 1) * .47
                    c = INK if m > r else (WHITE, (226, 226, 224), (190, 190, 190), (150, 150, 150), (110, 110, 112))[min(4, int((u + .5 - n / 2 + r) / r * 2.5))]
                    if m <= r and z in (8, 9): c = l = (HOT if m < 2.6 else HOT2) if run else None
                    if m <= r and z in (8, 9) and not run: c = COAL
                    if m <= r and z in (7, 10): c = DARK
                if c: s.face(x0 + u if f == SOUTH else x0, y0 + d - 1 if f == SOUTH else y0 + u, z, f, c, l if run else None)
    for x in range(x0 + 4, x0 + w - 3):                  # a hatch on its roof, a vent, a lamp
        for y in range(y0 + 4, y0 + d - 3): s.face(x, y, z1 - 1, TOP, IRON if (x + y) % 2 else DARK)
    s.put(x0 + w - 2, y0 + 1, z1, RED, light=(255, 60, 40) if run else None)


def radiators(s, x, y, w, h, n=1, step=5, foot=2, axis='x'):
    """Panels on edge, pale, ribbed by their pipes, a red pipe along their foot: thin air takes little heat, so big ones."""
    for k in range(n):
        for u in range(w):
            for z in range(foot, foot + h):
                X, Y = (x + u, y + k * step) if axis == 'x' else (x + k * step, y + u)
                c = (186, 60, 44) if z == foot else WHITE if z == foot + h - 1 else (168, 170, 174) if u % 4 == 3 else (226, 228, 232)
                s.put(X, Y, z, WHITE, scaled(c, .84) if axis == 'x' else c, c)
        for u in (1, w - 2):
            X, Y = (x + u, y + k * step) if axis == 'x' else (x + k * step, y + u)
            for z in range(foot): s.put(X, Y, z, DARK)


def billets(s, x, y, n, long, rows, axis='x', hot=0, run=True, gap=2):
    """A stack of steel billets, square bars side by side, on two sleepers; the first `hot` of the top row still glow."""
    for r in range(rows):
        for i in range(n - r):
            for t in range(long):
                X, Y = (x + t, y + i * gap + r) if axis == 'x' else (x + i * gap + r, y + t)
                g = run and r == rows - 1 and i < hot
                c = (HOT2, HOT3)[min(1, i)] if g else STEEL
                for b in range(gap):
                    XX, YY = (X, Y + b) if axis == 'x' else (X + b, Y)
                    s.put(XX, YY, r * 2 + 1, c if b == 0 else HOT4 if g else STEEL2, HOT3 if g else STEEL3 if t % 2 else STEEL2, STEEL2, light=c if g else None)
                    s.put(XX, YY, r * 2, STEEL3, STEEL3, STEEL2)


def slab(s, x0, y0, x1, y1, joint=16):
    """Paving, as the air plant's: its joints and its edge; laid 1 px high."""
    for x in range(x0, x1):
        for y in range(y0, y1):
            c = LIGHT if x == x0 or y == y0 else DARK if x == x1 - 1 or y == y1 - 1 else (107, 107, 107) if (x - x0) % joint == 0 or (y - y0) % joint == 0 else MID
            s.put(x, y, 0, c, DARK, LIGHT)


def electrolysers(s, x, y, n, run=True, d=9):
    """Stacks of cells: white cabinets, blue plates on edge between them, vents steaming nothing: thin air."""
    for i in range(n):
        X = x + i * 7
        s.box(X, y, 1, X + 5, y + d, 8, roof=LIGHT, base=False)
        for v in range(1, d - 1):
            for u in range(1, 4): s.face(X + u, y + v, 7, TOP, (102, 102, 230) if v % 2 else (222, 226, 236))
        for z in (3, 5): s.face(X + 1, y + d - 1, z, SOUTH, DARK, WARM if run else None); s.face(X + 3, y + d - 1, z, SOUTH, (102, 102, 230), (120, 170, 255) if run else None)


# ---- the soil mine --------------------------------------------------------------------------------------------------

def tracks(s, pts, dark=26):
    """The wheel marks of a robot that went by `pts`."""
    for p, q in zip(pts, pts[1:]):
        n = int(math.dist(p, q) * 2) or 1; ux, uy = (q[0] - p[0]) / (n / 2), (q[1] - p[1]) / (n / 2)
        for i in range(n):
            x, y = p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n
            for a in (-2.4, 2.4):
                if i % 4 < 3: s.stain[(int(x - uy * a), int(y + ux * a))] = dark


def rubble(s, n, seed, where):
    for i in range(n):
        x, y = hsh(seed, i, 'x') % s.W, hsh(seed, i, 'y') % s.H
        if where(x, y): s.put(x, y, s.ground(x, y), RUSTS[1], RUSTS[0], RUSTS[2])


def scraped(s, seed, y1):
    """Long combed lines on dug ground, as the drums leave them."""
    for x, y in list(s.soil):
        if s.soil[x, y] and y < y1 and (y + int(noise(seed, x, y, 14) * 2)) % 5 == 0 and hsh('pass', x // 7, y) % 4: s.stain[x, y] = 18


def charger(s, x, y, w, d, run):
    """The robots' shed: a low white box, its windows, a red lamp."""
    s.box(x, y, 0, x + w, y + d, 6, roof=WHITE)
    for u in range(2, w - 1, 2): s.face(x + u, y + d - 1, 3, SOUTH, DARK, WARM if run else None)
    for u in range(1, w): s.face(x + u, y + d - 1, 5, SOUTH, BLUE)
    s.put(x + w - 1, y, 6, RED, light=(255, 60, 40) if run else None)


def mine_a(run=True):
    s = Solid(5, 5)
    # three terraces, down to the north-east, their edges as a drum leaves them
    def deep(x, y):
        d = 1 - (abs((x - 42) / 40) ** 2.6 + abs((y - 27) / 26) ** 2.6) + noise('a', x, y, 11) * .13
        e = 1 - (abs((x - 48) / 28) ** 2.4 + abs((y - 24) / 18) ** 2.4) + noise('b', x, y, 9) * .13
        f = 1 - (abs((x - 53) / 17) ** 2.2 + abs((y - 21) / 10.5) ** 2.2) + noise('c', x, y, 7) * .12
        return -2 * (d > 0) - 2 * (d > 0 and e > 0) - 2 * (d > 0 and e > 0 and f > 0)
    for x in range(80):
        for y in range(62): s.soil[x, y] = deep(x, y)
    scraped(s, 'p', 62)
    tracks(s, [(54, 22), (44, 27), (32, 34), (22, 42), (16, 50)]); tracks(s, [(16, 50), (12, 36), (16, 22), (28, 13), (36, 11)])
    robot(s, 55, 21, 'x', run); robot(s, 33, 11, 'x', run); robot(s, 24, 39, 'x', run, up=2, ahead=-1)
    # the hopper with a ramp of packed soil up to it, the belt, the house it falls into the car from
    for y in range(42, 54):
        for x in range(4, 13):
            for z in range(round((y - 42) * .55)): s.put(x, y, z, DUG[0] if (x * 3 + y) % 7 == 0 else DUG[1], DUG[2], DUG[1])
    hopper(s, 2, 53, 13, 10, 7, run)
    s.hall('x', 16, 64, 72, run)
    s.ramp('x', 14, 42, 57, 4, 3, 12, legs=(8, 9, 18, 19))
    s.box(42, 55, 10, 50, 76, 17, roof=LIGHT, base=False)
    for u in range(8): s.face(42 + u, 75, 11, SOUTH, YELLOW if u // 2 % 2 else DARK)
    for u in (2, 4, 6): s.face(42 + u, 75, 14, SOUTH, DARK, WARM if run else None)
    charger(s, 66, 52, 11, 8, run)
    rubble(s, 14, 'ra', lambda x, y: y < 50 and s.ground(x, y) == 0)
    s.open_track = 'x'
    return s


def mine_b(run=True):
    s = Solid(5, 5)
    face = [3, 9, 1, 14, 6]                              # how far west each lane has come
    for i, x0 in enumerate(face):
        for y in range(3 + i * 15, 16 + i * 15):
            for x in range(x0, 37):
                e = noise('l', x, y, 5) * 1.5
                s.soil[x, y] = 0 if x < x0 + 1 + e or y >= 79 else -2 if x < x0 + 7 + e or x > 32 else -4
                if (y - i * 15) % 4 == 1: s.stain[x, y] = 20
    for x, i, up, way in ((9, 0, 0, -1), (26, 1, 2, 1), (8, 2, 0, -1), (17, 4, 0, -1)): robot(s, x, 10 + i * 15, 'x', run, up, way)
    # the trough the lanes end at, the soil in it moving to the elevator
    s.box(38, 2, 0, 45, 78, 4, roof=LIGHT)
    for y in range(3, 77):
        for x in range(39, 44): s.face(x, y, 3, TOP, DUG[2] if x == 39 else DUG[0] if (y + x) % 6 == 0 else DUG[1])
    s.hall('y', 16, 64, 56, run)
    # the bucket elevator and the bin over the track
    for x, y in ((48, 32), (63, 32), (48, 47), (63, 47)):
        for z in range(13): s.put(x, y, z, ASH, IRON, ASH)
    s.box(47, 31, 13, 65, 49, 22, roof=LIGHT, base=False)
    for x in range(49, 63):
        for y in range(33, 47): s.face(x, y, 21, TOP, DUG[2] if x == 49 or y == 33 else DUG[0] if hsh('bin', x, y) % 5 == 0 else DUG[1])
    for u in range(18): s.face(47 + u, 48, 13, SOUTH, YELLOW if u // 2 % 2 else DARK)
    for u in range(3, 18, 4):
        for z in range(15, 21): s.face(47 + u, 48, z, SOUTH, DARK)
    s.box(38, 35, 0, 45, 42, 26, roof=WHITE)
    for z in range(4, 25, 5):
        for u in range(7): s.face(38 + u, 41, z, SOUTH, (104, 104, 104)); s.face(38, 35 + u, z, WEST, (170, 170, 170))
    s.box(44, 36, 21, 52, 41, 25, roof=WHITE, base=False)
    s.put(44, 35, 26, RED, light=(255, 60, 40) if run else None)
    charger(s, 67, 54, 11, 10, run)
    rubble(s, 12, 'rb', lambda x, y: s.ground(x, y) == 0 and x > 66 and y < 50)
    s.open_track = 'y'
    return s


# ---- the smelter ----------------------------------------------------------------------------------------------------

def molten(c, run): return dict(top=c if run else STEEL3, light=c if run else None)


def smelter_a(run=True):
    s = Solid(4, 4)
    slab(s, 2, 17, 62, 63)
    s.hall('x', 0, 64, 8, run)
    tower(s, 4, 43, 14, 13, 25, run)
    s.box(7, 4, 10, 15, 19, 14, roof=LIGHT, base=False)              # where the soil leaves the dock, the belt to the tower
    s.ramp('y', 19, 43, 9, 4, 10, 20, legs=(9, 10))
    # the melter, the strand out of it, the rollers that take the billets round to the dock's side door
    s.post(29, 53, 1, 8, 5.4, lambda x, y, z, n: DARK if z in (3, 5) else None)
    for x in range(24, 34):
        for y in range(48, 58):
            d = math.hypot(x + .5 - 29, y + .5 - 53)
            if d < 3.9: s.put(x, y, 7, **molten(HOT if d < 2.4 else HOT2, run))
    for x in range(35, 50):
        for y in (51, 52, 53, 54): s.put(x, y, 1, **(molten((HOT, HOT2, HOT2, HOT3, HOT3)[(x - 35) // 3], run) if y in (52, 53) else dict(top=DARK)))
    for y in range(32, 51):
        for x in range(46, 50): s.put(x, y, 1, (HOT3 if x in (47, 48) and 42 < y < 50 and run else DARK if y % 2 else IRON), light=HOT3 if x in (47, 48) and 42 < y < 50 and run else None)
    for u in range(48, 58):                                          # the side door
        for z in range(1, 8): s.face(u, 15, z, SOUTH, YELLOW if z == 7 else (30, 28, 30), BRIGHT if z == 7 and run else None)
    billets(s, 45, 20, 5, 15, 2, hot=1, run=run)
    s.ball(7, 25, 5, band=ORANGE); s.ball(37, 23, 5, band=BLUE)
    electrolysers(s, 32, 34, 2, run, 11)
    radiators(s, 51, 43, 18, 9, 2, 5, axis='y')
    s.heap(41, 60, 6, 3, SLAG, ry=3)
    s.open_track = 'x'
    return s


def smelter_b(run=True):
    s = Solid(4, 4)
    slab(s, 1, 6, 47, 63)
    radiators(s, 2, 5, 38, 11)
    s.ball(6, 21, 5, band=ORANGE); s.ball(6, 32, 5, band=BLUE)
    s.box(12, 18, 1, 46, 34, 11, roof=LIGHT, base=False)             # the hall, its electrolysers behind the windows
    for u in range(13, 32, 3):
        for z in (4, 7): s.face(12 + u, 33, z, SOUTH, (102, 102, 230) if z == 7 else DARK, ((120, 170, 255) if z == 7 else WARM) if run else None)
    for u in range(34): s.face(12 + u, 33, 9, SOUTH, OCHRE2)
    for u in range(3, 11):                                           # its door, the melt behind it
        for z in range(1, 8): s.face(12 + u, 33, z, SOUTH, WHITE if u in (3, 10) or z == 7 else (HOT2 if z < 4 else HOT3) if run else INK, (HOT2 if z < 4 else HOT3) if run and u not in (3, 10) and z < 7 else None)
    for cx in (19, 31):
        s.post(cx, 26, 11, 20, 5, lambda x, y, z, n: (HOT2 if run else INK, HOT2 if run else None) if z == 13 else DARK if z in (12, 14) else OCHRE if z == 18 else None)
    s.hall('y', 0, 64, 56, run)
    s.box(50, 23, 11, 59, 29, 23, roof=WHITE, base=False)            # the skip lift out of the dock, the bridge over the shafts
    for z in range(13, 22, 3):
        for u in range(1, 8): s.face(50 + u, 28, z, SOUTH, (104, 104, 104))
    s.box(15, 24, 19, 51, 28, 23, roof=WHITE, base=False)
    for u in range(0, 36, 6): s.face(15 + u, 27, 21, SOUTH, DARK)
    # the casting wheel: moulds going round, the melt poured in at the hall's side, each cooler than the one before
    for x in range(7, 32):
        for y in range(38, 62):
            d = math.hypot(x + .5 - 19, y + .5 - 50)
            if d < 11.4: s.put(x, y, 1, COAL if d > 10.4 or d < 5.4 else IRON)
    for y in range(34, 42):
        for x in (18, 19): s.put(x, y, 2, **molten(HOT, run))
        s.put(17, y, 2, DARK); s.put(20, y, 2, DARK)
    N = 14
    for k in range(N):
        a = -math.pi / 2 + k * 2 * math.pi / N
        c = ((HOT, HOT2, HOT2, HOT3, HOT3, HOT3, HOT4, HOT4, HOT4) + (STEEL2,) * 5)[k] if run else STEEL3
        for i in range(-1, 2):
            for j in range(-1, 2):
                r = 8 + i
                s.put(round(18.5 + r * math.cos(a) - j * .8 * math.sin(a)), round(49.5 + r * math.sin(a) + j * .8 * math.cos(a)), 2, c, DARK, light=c if run and k < 9 else None)
    s.post(19, 50, 1, 4, 2.6)
    for k in range(17): s.put(19 + k, 50, 4, OCHRE, OCHRE2)          # the arm that lifts them out
    billets(s, 33, 43, 5, 15, 2, 'y', run=run)
    s.heap(6, 45, 4, 3, SLAG, ry=5)
    s.open_track = 'y'
    return s


# ---- the train's cars, train_concepts.py's: voxel(u, v, z), u forward -------------------------------------------------

def soil_car(u, v, z):
    """A slim open hopper, heaped with soil, the train's ochre line along it."""
    if abs(u) > 10 or not 2 <= z <= 7: return None
    if abs(u) > 9.3: return INK if z <= 5 and abs(v) < 2 else None
    if abs(v) > 3: return None
    if z == 2: return COAL
    if z == 3: return OCHRE
    rim = abs(v) > 2.1 or abs(u) > 8.5
    if z <= 5 and rim: return HULL_ if int(u + 40) % 5 else ASH
    if z <= 5: return DUG[2]
    q = (u + 8.5) % 5.7 - 2.85                           # three heaps, one for each time the belt filled it
    if abs(v) < 2.2 and abs(u) < 8.4 and (z == 6 or q * q + v * v * 1.6 < 3.4): return DUG[0] if v < 0 and z == 7 else DUG[1] if hsh('car', int(u + 40), int(v + 9)) % 4 else DUG[2]
    return None


def steel_car(u, v, z):
    """A flat car with billets: long square bars, two layers, strapped down between stakes."""
    if abs(u) > 10 or not 2 <= z <= 6 or abs(v) > 3: return None
    if abs(u) > 9.3: return INK if z <= 4 and abs(v) < 2 else None
    if z == 2: return COAL
    if z == 3: return OCHRE if abs(v) > 2 else INK
    if int(abs(u)) == 5: return OCHRE if abs(v) <= 2.6 else None
    if abs(u) > 8.8 or abs(v) > (2.6 if z < 6 else 1.6): return None
    if z == 6: return STEEL if int(v + 20) % 2 else (196, 206, 220)
    return STEEL3 if z == 4 else STEEL2


HULL_ = (238, 237, 232)

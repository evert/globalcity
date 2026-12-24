"""Bake the air plant, the freight station, the freight train and its track for the game, out of the approved colony art
(buildings.py, domes2.py).

python3 art/prototype/mars/freight.py          # the sprites, into client/public/assets
python3 art/prototype/mars/freight.py sheet    # and review sheets, into $SHEETS

buildings/mars_airplant.png       3x3; -night: its lights; -work: FANS frames, its fans turning
buildings/mars_freight.png        the station, 3x2, its dock on the south side; -night
vehicles/marstrain.png            CAR px frames, eight headings across (north, then clockwise), a row for each car:
                                  the engine, air, water, food
vehicles/marstrack.png            16 px tiles: row 0 by the sides joined (north 1, east 2, south 4, west 8); row 1 the
                                  diagonals, as raildiagonal.ts counts them (corner * 3 + on - 1)
"""
import os, sys
from dome import *  # noqa: F401,F403
from dome import matte, lights, shown, MIXED, FOUR, pictures
import buildings as B
import domes2 as D2

VEHICLES = os.path.join(ASSETS, 'vehicles')
FANS = 4
CAR = 32
PAD = 16


def fan(sc, cx, cy, r, a, night):
    """A fan's two blades at angle `a` (degrees) over its dark disc."""
    ellipse(sc, cx - r, cy - r, cx + r, cy + r, K(DARK, night), K(MID, night))
    for q in (a, a + 90):
        c, s = math.cos(math.radians(q)), math.sin(math.radians(q))
        for t in range(-r + 1, r): px(sc, round(cx + t * c), round(cy + t * s), K(LIGHT, night))


def air_plant(sc, bx, by, night, f=None):
    B.air_plant(sc, bx, by, night)
    if f is None: return
    for i, fx in enumerate((18, 26, 34)): fan(sc, bx + fx, by + 23, 3, 45 + (f + i) % 2 * 45, night)
    fan(sc, bx + 19, by + 5, 3, f * 90 / FANS, night)


def station(sc, bx, by, night):
    """Where the train loads: a long shed with a yellow band and two open doors on the dock, tanks of air (white) and
    water (blue band) east of it, crates of food on the dock."""
    B.sphere(sc, bx + 34, by + 9, 5, night)
    B.sphere(sc, bx + 41, by + 16, 5, night, band=BLUE)
    line(sc, [(bx + 31, by + 15), (bx + 36, by + 20)], K(LIGHT, night))
    x, y = B.blk(sc, bx + 2, by + 13, 25, 9, 7, roof=LIGHT, west=WHITE, south=MID, night=night)
    for u in range(3, 25, 4): line(sc, [(x + u, y + 1), (x + u, y + 7)], K(MID, night))
    for u in range(25): B.swin(sc, x, y, 9, u, 1, K(YELLOW, night))
    for u0 in (4, 14):
        for u in range(u0, u0 + 7):
            for v in range(2, 7): B.swin(sc, x, y, 9, u, v, B.WARM if night else BLACK)
    B.dock(sc, bx, by - 16, 48, night)
    for (cx, cy) in ((29, 25), (35, 25), (38, 22)):
        rect(sc, bx + cx, by + cy, bx + cx + 4, by + cy + 3, K(LIGHT, night), K(DARK, night))
        line(sc, [(bx + cx, by + cy), (bx + cx + 4, by + cy)], K(WHITE, night))


# ---- the train ------------------------------------------------------------------------------------------------------

CARS = ('cab', 'air', 'water', 'food')


def car(kind):
    """One car going north, 8 x 12 px (domes2.py train), on a CAR px see-through square; no shadow."""
    im = Image.new('RGB', (CAR, CAR), (1, 2, 3))
    cx, cy = 12, 10
    # (the shadow goes on once it is turned)
    keep = D2.shade_pts; D2.shade_pts = lambda *a, **k: None
    D2.train(im, cx, cy, n=1, cargo=({'air': 'tank', 'water': 'tank', 'food': 'crate'}.get(kind, kind),))
    D2.shade_pts = keep
    if kind == 'water': rect(im, cx + 2, cy + 4, cx + 5, cy + 7, BLUE)
    if kind != 'cab': line(im, [(cx + 3, cy - 2), (cx + 3, cy - 1)], DARK); line(im, [(cx + 4, cy - 2), (cx + 4, cy - 1)], DARK)
    out = im.convert('RGBA'); p = out.load()
    for y in range(CAR):
        for x in range(CAR):
            if p[x, y][:3] == (1, 2, 3): p[x, y] = (0, 0, 0, 0)
    return out


def turned(im, k):
    """Turned k eighths clockwise: quarters as they are; between, each pixel the colour it has most of."""
    if k % 2 == 0: return im.rotate(-45 * k)
    z = 8
    big = im.resize((CAR * z, CAR * z), Image.NEAREST).rotate(-45 * k).load()
    out = Image.new('RGBA', (CAR, CAR)); p = out.load()
    for y in range(CAR):
        for x in range(CAR):
            n = {}
            for j in range(z):
                for i in range(z):
                    c = big[x * z + i, y * z + j]; n[c] = n.get(c, 0) + 1
            p[x, y] = max(n, key=n.get)
    return out


def train_sheet():
    out = Image.new('RGBA', (CAR * 8, CAR * len(CARS)))
    for j, kind in enumerate(CARS):
        for k in range(8):
            im = turned(car(kind), k)
            sh = Image.new('RGBA', im.size)
            sh.paste((0, 0, 0, 80), (2, 1), im.getchannel('A').crop((0, 0, CAR - 2, CAR - 1)))
            sh.alpha_composite(im)
            out.paste(sh, (k * CAR, j * CAR))
    return out


# ---- its track ------------------------------------------------------------------------------------------------------

MIDS = {1: (8, 0), 2: (16, 8), 4: (8, 16), 8: (0, 8)}
CORNERS = [(1, 2), (2, 4), (4, 8), (1, 8)]               # as raildiagonal.ts ARMS


def straight(p, q, ext=8):
    """Points every 0.1 px from p to q, and `ext` px past either end."""
    d = math.dist(p, q); u = ((q[0] - p[0]) / d, (q[1] - p[1]) / d)
    return [(p[0] + u[0] * t / 10, p[1] + u[1] * t / 10, t / 10) for t in range(int(-ext * 10), int((d + ext) * 10) + 1)]


def arc(a, b):
    """The curve between two sides: a quarter circle round the corner they share."""
    (ax, ay), (bx, by) = MIDS[a], MIDS[b]
    cx, cy = (ax if ax % 16 == 0 else bx), (ay if ay % 16 == 0 else by)
    t0, t1 = math.atan2(ay - cy, ax - cx), math.atan2(by - cy, bx - cx)
    if t1 - t0 > math.pi: t1 -= 2 * math.pi
    if t0 - t1 > math.pi: t1 += 2 * math.pi
    return [(cx + 8 * math.cos(t0 + (t1 - t0) * i / 126), cy + 8 * math.sin(t0 + (t1 - t0) * i / 126), i / 10) for i in range(127)]


def track_tile(paths):
    """The packed strip, a sleeper every 4 px and two rails (domes2.py track) along each path."""
    im = Image.new('RGBA', (T, T)); p = im.load()
    for y in range(T):
        for x in range(T):
            top = 0
            for path in paths:
                X, Y, a = min(path, key=lambda q: (q[0] - x - .5) ** 2 + (q[1] - y - .5) ** 2)
                d = math.hypot(X - x - .5, Y - y - .5)
                if d > 5: continue
                top = max(top, 3 if 2 <= d < 3.01 else 2 if a % 4 < 1 else 1)
            if top: p[x, y] = [None, (0, 0, 0, 80), MID + (255,), DARK + (255,)][top]
    return im


def track_sheet():
    out = Image.new('RGBA', (T * 16, T * 2))
    ns, we = straight(MIDS[1], MIDS[4], 0), straight(MIDS[8], MIDS[2], 0)
    mid = (8, 8)
    for m in range(1, 16):
        if m in (1, 4, 5): paths = [ns]
        elif m in (2, 8, 10): paths = [we]
        elif m in (3, 6, 12, 9): paths = [arc(*[s for s in (1, 2, 4, 8) if m & s])]
        elif m == 15: paths = [ns, we]
        else:
            arm = {7: 2, 14: 4, 13: 8, 11: 1}[m]
            paths = [ns if arm in (2, 8) else we, straight(mid, MIDS[arm], 0)]
        out.paste(track_tile(paths), (m * T, 0))
    for c, (a, b) in enumerate(CORNERS):
        ln, ar = straight(MIDS[a], MIDS[b]), arc(a, b)
        for on in (1, 2, 3):
            path = ln
            if on < 3:                                     # one end easing into the corner's curve
                n = len(ar) - 1; path = []
                for i in range(n + 1):
                    t = i / n; w = t if on == 1 else 1 - t
                    l = (MIDS[a][0] + (MIDS[b][0] - MIDS[a][0]) * t, MIDS[a][1] + (MIDS[b][1] - MIDS[a][1]) * t)
                    path.append((l[0] + (ar[i][0] - l[0]) * w, l[1] + (ar[i][1] - l[1]) * w, i / 10))
                k = len(ln)
                path += ln[:80] if on == 1 else ln[k - 80:]
            out.paste(track_tile([path]), ((c * 3 + on - 1) * T, T))
    return out


# ---- baking and sheets ------------------------------------------------------------------------------------------------

def baked(w, h, draw):
    """A building's picture and its lights, its own footprint only; says how much stood outside it."""
    W, H = w * T, h * T
    day, night = [matte(W + 2 * PAD, H + 2 * PAD, lambda sc, n=n: draw(sc, PAD, PAD, n)) for n in (False, True)]
    box = (PAD, PAD, PAD + W, PAD + H)
    gone = sum(1 for y in range(day.height) for x in range(day.width)
               if day.getpixel((x, y))[3] > 200 and not (PAD <= x < PAD + W and PAD <= y < PAD + H))
    if gone: print('  px outside the footprint:', gone)
    return day.crop(box), lights(day, night).crop(box)


def dimmed(im):
    a = im.getchannel('A'); d = Image.blend(im, Image.new('RGBA', im.size, (6, 10, 34, 255)), 0.6); d.putalpha(a)
    return d


def sheet(plant, stop, cars, trk):
    pics = pictures()
    out = []
    for night in (False, True):
        g = mars_ground(40, 19, 2, 3)
        cells = {(4, y) for y in range(10, 14)} | {(x, 13) for x in range(4, 33)} | {(32, y) for y in range(10, 14)}
        # a staircase, off the line to the south
        stair = [(20, 13), (20, 14), (20, 15), (21, 15), (21, 16), (22, 16), (22, 17), (23, 17), (23, 18), (24, 18), (25, 18)]
        cells |= set(stair)
        def tile(c):
            x, y = c
            return sum(b for b, (dx, dy) in {1: (0, -1), 2: (1, 0), 4: (0, 1), 8: (-1, 0)}.items() if (x + dx, y + dy) in cells)
        for c in cells:
            m = tile(c); src = (m * T, 0)
            if c in stair and m in (3, 6, 12, 9):
                k = [3, 6, 12, 9].index(m); on = 0
                for i, s in enumerate(CORNERS[k]):
                    dx, dy = {1: (0, -1), 2: (1, 0), 4: (0, 1), 8: (-1, 0)}[s]
                    q = (c[0] + dx, c[1] + dy)
                    if q in cells and tile(q) in (3, 6, 12, 9) and [3, 6, 12, 9].index(tile(q)) == (k + 2) % 4: on |= 1 << i
                if on: src = ((k * 3 + on - 1) * T, T)
            paste(g, trk.crop((*src, src[0] + T, src[1] + T)), c[0] * T, c[1] * T)
        lamps = []
        def put(p, x, y):
            paste(g, p[0], x, y)
            if p[1]: lamps.append((p[1], x, y))
        put(plant, 9 * T, 10 * T); put(stop, 14 * T, 11 * T)
        for n, x in (('mars_habitat', 18), ('mars_hydroponics', 22), ('mars_workshop', 27)):
            b = building(n); nf = building(n + '-night').crop((0, 0) + b.size)
            put((b, nf), x * T, (6 if n == 'mars_workshop' else 8) * T)
        for j in range(3):
            for i in range(2): put((building('mars_solar'), None), (12 + i * 2) * T, (1 + j * 2) * T)
        def row(x, y, k, dx, dy, back=False):
            order = range(4) if not back else range(3, -1, -1)
            for i, c in enumerate(order):
                fr = cars.crop((k * CAR, c * CAR, (k + 1) * CAR, (c + 1) * CAR))
                paste(g, fr, round(x - i * dx * 14.4) - CAR // 2, round(y - i * dy * 14.4) - CAR // 2)
        row(18 * T, 13 * T + 8, 2, 1, 0); row(4 * T + 8, 10 * T + 6, 0, 0, -1)
        r = math.sqrt(.5); row(23 * T + 4, 17 * T + 12, 3, r, r)
        if night: g = Image.blend(g, Image.new('RGB', g.size, (6, 10, 34)), 0.6)
        for (p, x, y) in lamps if night else (): paste(g, p, x, y)
        paste(g, shown(pics, MIXED, True, night), 1 * T - LEFT, 3 * T - TOP)
        paste(g, shown(pics, FOUR, not night, night), 31 * T - LEFT, 3 * T - TOP)
        out.append(g)
    one = stack(out)
    one.save(os.path.join(SHEETS, 'freight-1x.png'))
    one.resize((one.width * 2, one.height * 2), Image.NEAREST).save(os.path.join(SHEETS, 'freight-2x.png'))


if __name__ == '__main__':
    plant = baked(3, 3, air_plant); stop = baked(3, 2, station)
    for name, (day, night) in (('airplant', plant), ('freight', stop)):
        day.save(os.path.join(OUT, f'mars_{name}.png'), optimize=True)
        night.save(os.path.join(OUT, f'mars_{name}-night.png'), optimize=True)
    work = Image.new('RGBA', (48 * FANS, 48))
    for f in range(FANS): work.paste(baked(3, 3, lambda sc, x, y, n, f=f: air_plant(sc, x, y, n, f))[0], (48 * f, 0))
    work.save(os.path.join(OUT, 'mars_airplant-work.png'), optimize=True)
    cars, trk = train_sheet(), track_sheet()
    cars.save(os.path.join(VEHICLES, 'marstrain.png'), optimize=True)
    trk.save(os.path.join(VEHICLES, 'marstrack.png'), optimize=True)
    print('plant', plant[0].size, 'station', stop[0].size, 'train', cars.size, 'track', trk.size)
    if 'sheet' in sys.argv: sheet(plant, stop, cars, trk)

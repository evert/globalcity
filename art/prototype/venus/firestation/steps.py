#!/usr/bin/env python3
"""The fire station's four steps as the user set them (Dec 16), one for each of its city's Venus landers:

  1  the low part behind grows over the yard and the car park; the rest as today
  2  a floor more on the whole building, with its windows
  3  a third truck door, in a wing built for it, with its drive; all three bigger
  4  the helipad where the FD sign was, as big as its panel: the middle of its H is pixel (29, 19); and an antenna on
     the back roof, its red light at pixel (20, 2) (it blinks at night: client/src/firestations.ts)

They add up. All of them, and today's, have a fire truck coming out of one door (truck.py). The walls are cast as
Micropolis' are: the front and the left side show, a pixel of height is one up and one to the right. Writes fire_0.png
(today's, in place of Micropolis' tiles FIRESTBASE on), fire_1.png to fire_4.png (FIRE_STATION_BASE on:
art/sheet/build_sheet.py) and sheet.png, all of them by day and by night. The lit windows are art/nightlights/lights.py's:
run that after build_sheet.py, then this again for the sheet.
(Tried first and dropped: a few pixels changed a step, too subtle; a watch tower.)
Run: python3 art/prototype/venus/firestation/steps.py
"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from truck import opened

HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', '..', '..', '..', 'client', 'public', 'assets', 'micropolis')
DAY = Image.open(os.path.join(A, 'tiles.png')).convert('RGB')
DAY.paste(Image.open(os.path.join(HERE, '..', '..', '..', 'sheet', 'micropolis-tiles-original.png')).convert('RGB'), (0, 0))     # (the station as Micropolis has it)
NIGHT = Image.open(os.path.join(A, 'tiles-night.png')).convert('RGBA')
BLACK, DARK, MID, LIGHT, WHITE = (0, 0, 0), (63, 63, 63), (127, 127, 127), (191, 191, 191), (255, 255, 255)
RED, YELLOW, ORANGE, SAND, DIRT, WATER = (255, 0, 0), (255, 255, 0), (255, 127, 0), (153, 127, 76), (204, 127, 102), (102, 102, 230)
GREEN, DGREEN = (0, 230, 0), (0, 127, 0)
FIRE = 761


def tile(im, k): return im.crop((k % 16 * 16, k // 16 * 16, k % 16 * 16 + 16, k // 16 * 16 + 16))


def block(im, first, n):
    o = Image.new(im.mode, (n * 16, n * 16))
    for i in range(n * n): o.paste(tile(im, first + i), (i % n * 16, i // n * 16))
    return o


class Box:
    """Ground it stands on (x0..x1, y0..y1, inclusive), how high, its colours, and what's on its walls:
    front(gx, z) and side(gy, z) give a colour or None, roof(i, j) likewise (i, j from its top left)."""
    def __init__(s, x0, x1, y0, y1, h, wall, rim, top, side=None, front=None, roof=None, z0=0, wall2=None):
        s.x0, s.x1, s.y0, s.y1, s.h, s.z0 = x0, x1, y0, y1, h, z0
        s.wall, s.wall2, s.rim, s.top = wall, wall2 or wall, rim, top
        s.side, s.front, s.roof = side, front, roof
        s.w, s.d = x1 - x0 + 1, y1 - y0 + 1

    def at(s, x, y):
        """(height, colour) of what's seen of it at a pixel, or None"""
        for z in range(s.h, s.z0 - 1, -1):
            gx, gy = x - z, y + z
            if not (s.x0 <= gx <= s.x1 and s.y0 <= gy <= s.y1): continue
            if z == s.h:
                i, j = gx - s.x0, gy - s.y0
                if i in (0, s.w - 1) or j in (0, s.d - 1): return z, s.rim
                c = s.roof and s.roof(i, j)
                return z, c or (DARK if s.top == MID and (j == 1 or i == s.w - 2) else BLACK if s.top == DARK and (j == 1 or i == s.w - 2) else s.top)
            if gy == s.y1: return z, (s.front and s.front(gx, z)) or s.wall2
            return z, (s.side and s.side(gy, z)) or s.wall
        return None


BIG = {'F': ['#######', '#######', '##.....', '##.....', '######.', '######.', '##.....', '##.....', '##.....', '##.....', '##.....', '##.....'],
       'D': ['#####..', '######.', '##..###', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##..###', '######.', '#####..']}


def sign(i, j, font, gap):
    """FD, from its top left: yellow with its shadow to the left and below, as it was."""
    w, h = len(font['F'][0]), len(font['F'])
    def on(i, j):
        for k, l in enumerate('FD'):
            a = i - k * (w + gap)
            if 0 <= a < w and 0 <= j < h and font[l][j][a] == '#': return True
        return False
    return YELLOW if on(i, j) else DARK if on(i + 1, j) or on(i, j - 1) else None


def rnd(x, y): return ((x * 73856093) ^ (y * 19349663)) >> 3


LOT = MID


def helipad(i, j):
    x, y = i - 12, j - 10
    r = (x * x + y * y) ** .5
    if 8.3 <= r < 9.5: return WHITE
    if abs(y) <= 5 and (abs(x) in (3, 4) or (abs(y) <= 1 and abs(x) < 3)): return YELLOW
    return DARK


def bay(gx, z, a, b, h):
    """A truck door h high, hatched as they were."""
    if not a <= gx <= b or z > h: return None
    if z == h or gx == a: return BLACK
    return DIRT if z == 0 and gx % 2 == 0 else SAND if (gx + (0 if h < 5 else z // 2)) % 2 == 0 else DARK


def vents(i, j):
    """What stands on the back roof: the aerials it had, and a vent."""
    if (i + j, i) in ((14, 8), (14, 9), (14, 10), (14, 11), (25, 19), (25, 20), (25, 21)): return MID
    return None


def step(n):
    old = block(DAY, FIRE, 3)
    if n == 0: return opened(old, False), night_of(0)
    im = old.copy()
    p, o = im.load(), old.load()
    up = 5 if n >= 2 else 0                          # the new floor
    side = lambda gy, z: SAND if z % 4 == 2 and gy % 4 in (0, 1) and gy < 42 else None
    doors = [(9, 14), (19, 24)] if n < 3 else [(8, 14), (19, 25)]
    tall = 4 if n < 3 else 6
    def front(gx, z):
        for a, b in doors:
            c = bay(gx, z, a, b, tall)
            if c: return c
        return BLACK if z in ((7, 11) if n < 3 else (10,)) and gx % 4 in (2, 3) and gx < 28 else None
    main = Box(4, 28, 22, 42, 8 + up, RED, RED, MID if n < 4 else DARK, side, front, (lambda i, j: sign(i - 5, j - 5, BIG, 2)) if n < 4 else helipad)
    back = Box(4, 40 - (up and 3), 7 + (up and 4), 21, 4 + (up and 4), RED, RED, DARK, side,
               lambda gx, z: BLACK if up and z == 6 and gx % 4 in (2, 3) and gx < 36 else None, vents)
    if n == 1:
        # today's picture, but for what's behind: its yard and wall up to the new roof
        for y in range(2, 23):
            for x in range(2, 46):
                if main.at(x, y) or (x <= 12 and y - 22 > 4 - x): continue
                h = back.at(x, y)
                if h: p[x, y] = h[1]
                elif x < 33 or y <= 14: p[x, y] = GREEN
    else:
        for y in range(2, 43):
            for x in range(2, 46):
                if x >= 33 and 15 <= y <= 22: p[x, y] = LOT if x <= 43 or y <= 18 else GREEN
                else: p[x, y] = DGREEN if rnd(x, y) % 23 == 0 else GREEN
        boxes = [main, back]
        if n == 2: boxes.append(Box(31, 39, 30, 42, 5, RED, SAND, DARK, front=lambda gx, z: BLACK if z == 2 and gx % 4 in (1, 2) and gx < 39 else None))
        else: boxes.append(Box(29, 37, 27, 42, 8, RED, RED, MID, front=lambda gx, z: bay(gx, z, 30, 36, tall)))
        for y in range(2, 46):
            for x in range(2, 46):
                hits = [(h[0], k, h[1]) for k, b in enumerate(boxes) for h in [b.at(x, y)] if h]
                if not hits: continue
                z, k, c = max(hits)
                p[x, y] = c
        if n == 2:
            for (x, y) in [(43, 33), (42, 34), (41, 35)]: p[x, y] = MID
        for x in range(2, 46):                       # its shadow on the lawn
            for y in (43, 44, 45): p[x, y] = DGREEN if 4 <= x <= 41 + (43 - y) else GREEN
        for a, b in doors + ([(30, 36)] if n >= 3 else []):
            for y in range(43, 48):
                for x in range(a + 1, b + 1): p[x, y] = DARK
    if n >= 4:
        for q in [(19, 11), (39, 11), (19, 27), (39, 27)]: p[q] = WATER      # lamps at the pad's corners
        for k in range(6): p[14 + k, 8 - k] = LIGHT                          # the antenna
        for q in [(16, 7), (18, 5)]: p[q] = LIGHT
        p[20, 2] = RED
        p[20, 3] = p[21, 3] = BLACK                                          # (clear of the roof's red edge)
    return opened(im, n >= 3), night_of(n)


def night_of(n):
    """Its lit windows, as art/nightlights has them."""
    first = FIRE if n == 0 else 1552 + 9 * (n - 1)
    im = Image.new('RGBA', (48, 48)) if NIGHT.height // 16 * 16 <= first else block(NIGHT, first, 3)
    if n >= 4: im.putpixel((20, 2), (255, 60, 40, 255))
    return im


# ---- the sheet
def street(picture, lights):
    """A bit of town round a station: 9 x 6 tiles."""
    W, H = 9, 6
    im, nt = Image.new('RGB', (W * 16, H * 16)), Image.new('RGBA', (W * 16, H * 16))
    g = [[0] * W for _ in range(H)]
    for x in range(W): g[4][x] = 66
    for y in range(H): g[y][4] = 67
    g[4][4] = 76
    for i in range(9): g[1 + i // 3][5 + i % 3] = FIRE + i
    for i in range(9): g[1 + i // 3][1 + i % 3] = 261 + 9 * 6 + i
    for (x, y, k) in [(5, 0, 249), (6, 0, 252), (7, 0, 255), (1, 0, 258), (2, 0, 250), (3, 0, 253), (0, 5, 251), (1, 5, 254), (2, 5, 40), (3, 5, 256), (5, 5, 257), (6, 5, 40), (7, 5, 250), (8, 5, 259), (8, 1, 41), (8, 2, 252), (8, 3, 40), (0, 2, 41)]: g[y][x] = k
    for y in range(H):
        for x in range(W):
            im.paste(tile(DAY, g[y][x]), (x * 16, y * 16))
            if g[y][x] < NIGHT.height: nt.paste(tile(NIGHT, g[y][x]), (x * 16, y * 16))
    im.paste(picture, (80, 16)); nt.paste(lights, (80, 16))
    return im, nt


def night(im, nt):
    """As the game does it (night.ts, nightlights.ts), near enough: dimmed, the lights over it with a faint halo."""
    o = Image.blend(im, Image.new('RGB', im.size, (6, 10, 34)), .6)
    q, n = o.load(), nt.load()
    glow = {}
    for y in range(nt.height):
        for x in range(nt.width):
            if n[x, y][3] == 255:
                for dy in range(-3, 4):
                    for dx in range(-3, 4):
                        a = .22 * max(0, 1 - (dx * dx + dy * dy) ** .5 / 3.5)
                        k = (x + dx, y + dy)
                        if 0 <= k[0] < o.width and 0 <= k[1] < o.height and a > glow.get(k, (0,))[0]: glow[k] = (a, n[x, y][:3])
    for k, (a, c) in glow.items(): q[k] = tuple(round(u + (v - u) * a) for u, v in zip(q[k], c))
    for y in range(nt.height):
        for x in range(nt.width):
            if n[x, y][3]: q[x, y] = tuple(round(u + (v - u) * n[x, y][3] / 255) for u, v in zip(q[x, y], n[x, y]))
    return o


def up(im, k): return im.resize((im.width * k, im.height * k), Image.NEAREST)


def make_sheet(G, names):
    """The five side by side: enlarged by day and by night, and in a street."""
    C = 350
    rows = [('enlarged', lambda g: up(g[0], 7)), ('night', lambda g: up(night(*g), 7)), ('2x', lambda g: up(street(*g)[0], 2)),
            ('2x, night', lambda g: up(night(*street(*g)), 2)), ('real size, night', lambda g: night(*street(*g)))]
    hs = [f(G[0]).height for _, f in rows]
    sheet = Image.new('RGB', (C * 5 + 14, sum(hs) + 24 * len(hs) + 34), (28, 28, 34))
    d = ImageDraw.Draw(sheet)
    try: font = ImageFont.load_default(15)
    except TypeError: font = ImageFont.load_default()
    for s in range(5): d.text((14 + s * C, 8), names[s], fill='white', font=font)
    y = 34
    for (label, f), h in zip(rows, hs):
        d.text((14, y), label, fill=(160, 160, 170), font=font)
        for s in range(5): sheet.paste(f(G[s]), (14 + s * C, y + 20))
        y += h + 24
    sheet.save(os.path.join(HERE, 'sheet.png'))


if __name__ == '__main__':
    G = [step(s) for s in range(5)]
    for k in range(5): G[k][0].save(os.path.join(HERE, f'fire_{k}.png'))
    make_sheet(G, ['Today', 'Lander 1: expands up', 'Lander 2: new floor', 'Lander 3: three doors', 'Lander 4: helipad, antenna'])

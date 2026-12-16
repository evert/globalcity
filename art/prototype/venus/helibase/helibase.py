#!/usr/bin/env python3
"""The fire helicopters' base (Dec 16), 4x4 tiles: the fire station (../firestation/steps.py, whose boxes and colours it
uses) with a round pad on its roof, one wide hangar door, a tall water tank against it, a car park, and an antenna with
a slow red light.

The pad has its H while the helicopter is out, and the helicopter on it, rotor still, while it's home: a picture of its
own over the pad (helibase-parked.png; the middle of its rotor is HELIPAD_PX in shared/src/fireheli.ts). Night lights:
a strip of three frames, the antenna's light on in the first.

Writes helibase.png, helibase-night.png and helibase-parked.png here and to client/public/assets/buildings.
Run: python3 art/prototype/venus/helibase/helibase.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'firestation'))
from PIL import Image
from steps import BLACK, DARK, MID, LIGHT, WHITE, RED, YELLOW, SAND, DIRT, WATER, GREEN, DGREEN, Box, rnd
BLUE = (0, 0, 230)
OUT = os.path.join(HERE, '..', '..', '..', '..', 'client', 'public', 'assets', 'buildings')
N, GROUND = 64, 53                                   # its size; the row the front wall stands on
PAD = (29, 30)                                       # the middle of the H
ROTOR = (PAD[0], PAD[1] - 3)                         # the middle of the parked helicopter's rotor
TIP = (39, 5)                                        # the antenna's light


class Tank:
    """The round water tank, cast as the boxes are: red with white bands, open at the top."""
    cx, cy, r, h = 37.5, 46.5, 9, 14

    def at(s, x, y):
        for z in range(s.h, -1, -1):
            i, j = x - z - s.cx, y + z - s.cy
            d = (i * i + j * j) ** .5
            if d > s.r: continue
            if z == s.h: return z, s.water(i, j, d)
            t = (i + j) / 1.414 / s.r                # round the wall: -1 at the left, 1 at the right
            if abs(t) > .83: return z, DARK
            return z, RED if z not in (4, 5, 9, 10) else WHITE if t < .3 else LIGHT
        return None

    def water(s, i, j, d):
        if d > s.r - 1: return WHITE
        if d > s.r - 2.2 and i + j < -s.r * .5: return BLUE       # the rim's shadow
        return WHITE if (round(i - .1), round(j - .1)) in ((-2, -1), (-1, -1), (0, -1), (1, 2), (2, 2), (3, 2), (3, -4), (4, -4), (-4, 3), (-3, 3)) else WATER


def side(gy, z): return SAND if z % 4 == 2 and (gy - 11) % 4 in (0, 1) and gy < GROUND else None
def front(gx, z):
    if 7 <= gx <= 22 and z <= 7:                     # the hangar door, its last leaf open
        if z == 7 or (gx - 7) % 5 == 0: return BLACK
        return DARK if gx > 17 else DIRT if z == 0 and gx % 2 == 0 else SAND if (gx + z // 2) % 2 == 0 else DARK
    return BLACK if z == 10 and gx % 4 in (2, 3) else None
def helipad(i, j):
    x, y = i - 12, j - 10
    if 8.3 <= (x * x + y * y) ** .5 < 9.5: return WHITE
    return YELLOW if abs(y) <= 5 and (abs(x) in (3, 4) or (abs(y) <= 1 and abs(x) < 3)) else DARK


def base():
    im = Image.new('RGB', (N, N)); p = im.load()
    for y in range(N):                               # the plot's edge, and its lawn
        for x in range(N):
            if x == 0 or y == N - 1 or (y == 1 and x > 1) or (x == N - 2 and y > 1): c = BLACK
            elif x in (1, N - 1) or y in (0, N - 2): c = RED
            else: c = DGREEN if rnd(x, y) % 23 == 0 else GREEN
            p[x, y] = c
    for y in range(15, 25):                          # the car park
        for x in range(44, N if y < 20 else 61): p[x, y] = MID
    for x, c in (47, WHITE), (51, BLUE), (55, RED):
        for y in range(16, 21): p[x, y] = p[x + 1, y] = BLACK if y == 17 else c
    parts = [Box(4, 28, 33, GROUND, 13, RED, RED, DARK, side, front, helipad),
             Box(4, 37, 15, 32, 8, RED, RED, DARK, side, roof=lambda i, j: MID if j in (2, 3) and i in (11, 12, 15, 16) else None),
             Box(29, 33, 38, 46, 8, RED, RED, MID), Tank()]
    for y in range(2, N - 2):
        for x in range(2, N - 2):
            if GROUND < y <= GROUND + 3 and 4 <= x <= 95 - y: p[x, y] = DGREEN      # its shadow
            hits = [(h[0], k, h[1]) for k, b in enumerate(parts) for h in [b.at(x, y)] if h]
            if hits: p[x, y] = max(hits)[2]
    for y in range(GROUND + 1, N):                   # the drive
        for x in range(8, 23): p[x, y] = DARK
    for dx, dy in PADLAMPS: p[PAD[0] + dx, PAD[1] + dy] = WATER
    for k in range(6): p[TIP[0] - 6 + k, TIP[1] + 6 - k] = LIGHT
    for k in (2, 4): p[TIP[0] - 6 + k, TIP[1] + 7 - k] = LIGHT
    p[TIP] = RED
    return im


PADLAMPS = [(-10, -8), (10, -8), (-10, 8), (10, 8)]
HELI = '''
L...RRR...L
.L.RBBBR.L.
..LRBBBRL..
...LRRRL...
...RLRLR...
...RRWRR...
...RLRLR...
...LRRRL...
..L.RRR.L..
.L...R...L.
L....R....L
.....R.....
.....R.....
.....R.M...
....RRRM...
.......M...'''.split()


def parked():
    """The helicopter on its pad, in place of the H."""
    im = Image.new('RGBA', (N, N)); p = im.load()
    for y in range(-5, 6):
        for x in range(-4, 5): p[PAD[0] + x, PAD[1] + y] = DARK + (255,)
    for j, row in enumerate(HELI):
        for i, k in enumerate(row):
            if k != '.': p[ROTOR[0] - 5 + i, ROTOR[1] - 5 + j] = {'R': RED, 'B': BLUE, 'L': LIGHT, 'W': WHITE, 'M': MID}[k] + (255,)
    return im


def lights():
    """Opaque pixels are lights (the game gives them a halo), the rest a wash of light, as in art/nightlights."""
    im = Image.new('RGBA', (N, N)); q = im.load()
    SOFT, WARM, HALL, COOL = (255, 230, 168), (255, 196, 108), (255, 206, 120), (170, 215, 255)
    # the windows: at the side one wide and two tall, in front two wide; a few dim
    for at, c, a in [([(6, 21), (10, 25), (14, 29), (6, 41)], SOFT, 255), ([(10, 41), (14, 33)], WARM, 255), ([(6, 45), (10, 29)], WARM, 120)]:
        for x, y in at: q[x, y] = q[x, y + 1] = c + (a,)
    for at, c, a in [([16, 32], SOFT, 255), ([36], WARM, 255), ([24], WARM, 120)]:
        for x in at: q[x, 43] = q[x + 1, 43] = c + (a,)
    for z in range(7):                               # the open leaf of the hangar, and its light on the drive
        for x in range(18, 22): q[x + z, GROUND - z] = HALL + (185 - 12 * z,)
    for k, a in enumerate((120, 90, 62, 38, 20)):
        for x in range(18, 22): q[x - k // 2, GROUND + 1 + k] = HALL + (a,)
    for dx, dy in PADLAMPS: q[PAD[0] + dx, PAD[1] + dy] = COOL + (255,)
    for s in (-1, 1):                                # two lamps on the tank's rim, and their shine in the water
        x, y = round(51.5 + 5.6 * s), round(32.5 + 5.6 * s)
        q[x, y] = COOL + (255,)
        for k in (1, 2, 3): q[x - k * s, y - k * s] = COOL + (150 - 35 * k,)
    strip = Image.new('RGBA', (N * 3, N))
    for f in range(3):
        strip.paste(im, (f * N, 0))
        if f == 0: strip.putpixel(TIP, (255, 60, 40, 255))
    return strip


if __name__ == '__main__':
    for d in (HERE, OUT):
        base().save(os.path.join(d, 'helibase.png')); lights().save(os.path.join(d, 'helibase-night.png')); parked().save(os.path.join(d, 'helibase-parked.png'))

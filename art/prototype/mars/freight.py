"""Bake the air plant for the game, out of the approved colony art (buildings.py); and the curves of Mars' track, for
maglev.py, which bakes the train, its track and its stations.

python3 art/prototype/mars/freight.py          # the sprites, into client/public/assets

buildings/mars_airplant.png       3x3; -night: its lights; -work: FANS frames, its fans turning
buildings/mars_airplant-ports.png 12 frames, what a port changes of it: tiles 0 to 2 of its north side, then east, south, west
"""
import os, sys
from dome import *  # noqa: F401,F403
from dome import matte, lights
import buildings as B

VEHICLES = os.path.join(ASSETS, 'vehicles')
FANS = 4
PAD = 16


def fan(sc, cx, cy, r, a, night):
    """A fan's two blades at angle `a` (degrees) over its dark disc."""
    ellipse(sc, cx - r, cy - r, cx + r, cy + r, K(DARK, night), K(MID, night))
    for q in (a, a + 90):
        c, s = math.cos(math.radians(q)), math.sin(math.radians(q))
        for t in range(-r + 1, r): px(sc, round(cx + t * c), round(cy + t * s), K(LIGHT, night))


def air_plant(sc, bx, by, night, f=None, port=None):
    B.air_plant(sc, bx, by, night, port)
    if f is None: return
    for i, fx in enumerate((19, 27, 35)): fan(sc, bx + fx, by + 24, 3, 45 + (f + i) % 2 * 45, night)
    fan(sc, bx + 24, by + 5, 3, f * 90 / FANS, night)


# ---- the track ------------------------------------------------------------------------------------------------------

MIDS = {1: (8, 0), 2: (16, 8), 4: (8, 16), 8: (0, 8)}
CORNERS = [(1, 2), (2, 4), (4, 8), (1, 8)]               # as raildiagonal.ts ARMS


def arc(a, b):
    """The curve between two sides: a quarter circle round the corner they share."""
    (ax, ay), (bx, by) = MIDS[a], MIDS[b]
    cx, cy = (ax if ax % 16 == 0 else bx), (ay if ay % 16 == 0 else by)
    t0, t1 = math.atan2(ay - cy, ax - cx), math.atan2(by - cy, bx - cx)
    if t1 - t0 > math.pi: t1 -= 2 * math.pi
    if t0 - t1 > math.pi: t1 += 2 * math.pi
    return [(cx + 8 * math.cos(t0 + (t1 - t0) * i / 126), cy + 8 * math.sin(t0 + (t1 - t0) * i / 126), i / 10) for i in range(127)]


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


def ports_strip(w, draw):
    """What a port at each tile of its edge changes of a w x w building, draw(sc, x, y, night, port): a frame a port, the
    tiles of its north side, then east, south, west. Only what changes, so that what stands before a port hides it."""
    S = w * T
    out = Image.new('RGBA', (S * 4 * w, S)); without = baked(w, w, lambda sc, x, y, n: draw(sc, x, y, n, None))[0]
    for i in range(4 * w):
        had = baked(w, w, lambda sc, x, y, n: draw(sc, x, y, n, ('nesw'[i // w], i % w)))[0]
        for y in range(S):
            for x in range(S):
                a, b = had.getpixel((x, y)), without.getpixel((x, y))
                if a != b: out.putpixel((S * i + x, y), a if a[3] >= b[3] == 0 or a[3] == 255 else laid(a, b))
    return out


def laid(a, b):
    """The pixel that makes `a` when drawn over `b`, both see-through (a port's shadow on a shadow)."""
    k = 1 - (255 - a[3]) / (255 - b[3]) if b[3] < 255 else 0
    if k <= 0: return (0, 0, 0, 0)
    return tuple(max(0, min(255, round((a[i] * a[3] - b[i] * b[3] * (1 - k)) / 255 / k))) for i in range(3)) + (round(k * 255),)


if __name__ == '__main__':
    day, night = baked(3, 3, air_plant)
    day.save(os.path.join(OUT, 'mars_airplant.png'), optimize=True)
    night.save(os.path.join(OUT, 'mars_airplant-night.png'), optimize=True)
    ports_strip(3, lambda sc, x, y, n, port: air_plant(sc, x, y, n, port=port)).save(os.path.join(OUT, 'mars_airplant-ports.png'), optimize=True)
    work = Image.new('RGBA', (48 * FANS, 48))
    for f in range(FANS): work.paste(baked(3, 3, lambda sc, x, y, n, f=f: air_plant(sc, x, y, n, f))[0], (48 * f, 0))
    work.save(os.path.join(OUT, 'mars_airplant-work.png'), optimize=True)

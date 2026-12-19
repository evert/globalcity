#!/usr/bin/env python3
"""A Mars rover coming down (client/src/marslanding.ts), after Spirit and Opportunity: the thin air slows it under a
parachute only so much, so its airbags blow up round the lander, rockets on the backshell fire a few metres up and
the bridle is cut, and the ball drops, bounces and rolls; then the bags let out their air and are pulled in, the
lander's petals open, and the rover stands on them.

Upright, as small craft are (never leaning), seen from a little above, lit from the upper left; on see-through
ground. Their shadows on the ground the game draws itself, falling east (the higher, the further).

mars-landing.png: CELL x CELL cells side by side, in FRAMES' order:
  chute, chute_fire1, chute_fire2   the parachute over the backshell (rockets firing); ANCHOR_CHUTE: the bridle's knot
  packed                            the folded lander, hanging on its bridle
  ball1, ball2, ball3               the airbags blowing up round it
  squash                            the ball hitting the ground
  sag1, sag2, flat                  the bags letting out their air, the lander's top showing
  petals1, petals2                  the petals opening; the rover stands on the last (the game draws it, the map's own
                                    rover sprite, so a new one shows here too)
Everything but the chute stands on ANCHOR: the middle of where it touches the ground.

Run: python3 art/prototype/mars/landing.py
"""
import os, sys, math
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'moon'))
from _moon import *  # noqa: F401,F403
from _moon import KEY, KEY_SHADE, finish
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'buildings')

CELL = 24
FRAMES = ['chute', 'chute_fire1', 'chute_fire2', 'packed', 'ball1', 'ball2', 'ball3', 'squash', 'sag1', 'sag2', 'flat',
          'petals1', 'petals2']
# (keep these as in marslanding.ts)
ANCHOR = (12, 21)
ANCHOR_CHUTE = (12, 17)


def put(im, x, y, c):
    if 0 <= x < CELL and 0 <= y < CELL: im.putpixel((x, y), c)


def line(im, x0, y0, x1, y1, c):
    n = max(abs(x1 - x0), abs(y1 - y0))
    for k in range(n + 1):
        put(im, round(x0 + (x1 - x0) * k / n), round(y0 + (y1 - y0) * k / n), c)


def lit(dx, dy, r):
    """How much a point of a round thing faces the light (upper left): -1..1."""
    return (-dx - dy * 1.2) / (r * 1.6 + 0.01)


def chute(im, fire=0):
    """The canopy's gores white and orange, its open mouth dark inside; the lines down to the backshell."""
    cx = 12
    half = [3, 6, 7, 8, 8]
    for y, w in enumerate(half):
        for x in range(cx - w, cx + w):
            gore = ((x - cx + 16) // 2) % 2
            c = ORANGE if gore else WHITE
            if not gore and x - cx >= w - 3: c = LIGHT            # (the far side, from the light)
            if y == 4 and cx - w + 1 <= x < cx + w - 1: c = DARK  # (inside its mouth)
            if y == 0 or (y == 1 and abs(x - cx + 0.5) > 4): c = LIGHT if gore == 0 else ORANGE
            put(im, x, y, c)
    # the lines, from the rim to the backshell's top
    for x0, x1 in [(cx - 8, cx - 3), (cx - 4, cx - 1), (cx + 3, cx), (cx + 7, cx + 2)]:
        line(im, x0, 5, x1, 12, MID if x0 > cx else LIGHT)
    # the backshell: a cone cut short, white where the sun is on it
    rows = [(cx - 2, cx + 2), (cx - 3, cx + 3), (cx - 4, cx + 4), (cx - 4, cx + 4)]
    for i, (a, b) in enumerate(rows):
        for x in range(a, b + 1):
            f = (x - a) / max(1, b - a)
            c = WHITE if f < 0.35 else LIGHT if f < 0.75 else MID
            if i == 3: c = DARK if f > 0.5 else MID
            put(im, x, 13 + i, c)
    if fire:
        # its rockets, three round its rim, firing down and out
        long_ = 3 if fire == 1 else 4
        for side in (-1, 1):
            x, y = cx + side * 5, 16
            for k in range(long_):
                c = WHITE if k == 0 else YELLOW if k < 2 else ORANGE if k < long_ - 1 else RED
                put(im, x + side * (k // 2), y + k, c)
        for k in range(long_ - 1):
            put(im, cx, 17 + k, YELLOW if k == 0 else ORANGE)


def tetra(im, ax, ay, w=7, h=5):
    """The folded lander, a pyramid of three petals: its lit west face and darker east one."""
    for j in range(h):
        hw = (j * (w // 2)) // max(1, h - 1)
        for x in range(ax - hw, ax + hw + 1):
            c = LIGHT if x < ax else MID if x == ax else DARK
            if j == h - 1: c = DARK if x >= ax else MID
            put(im, x, ay - h + 1 + j, c)
    put(im, ax, ay - h + 1, WHITE)


def ball(im, r, ry=None, wrinkle=0.0, top=None):
    """The airbags round the lander: lobes, so its edge is bumpy and seams run over it. `ry`: squashed this high;
    `wrinkle`: sagging, creased; `top`: the lander's tip showing through, this many rows."""
    ry = ry if ry is not None else r
    ax, ay = ANCHOR
    k = ry / r
    cy = ay + 1 - ry
    # the lobes: a ring of six round one in the middle, each a round bag lit on its own; the nearer (lower) ones in front
    lobes = [(0.0, 0.0, 0.6)]
    for i in range(6):
        a = i * math.pi / 3 + 0.5 + wrinkle * 0.4
        lobes.append((math.cos(a) * 0.58, math.sin(a) * 0.58, 0.44 - wrinkle * 0.05 * (i % 3)))
    lobes.sort(key=lambda l: l[1])
    if top:
        # (the lander inside, resting on the ground: only its tip shows over the bags)
        tetra(im, ax, ay - 1, 7, 7)
    clip = ay + 1 - int(2 * ry) + (top or 0)
    for y in range(CELL):
        for x in range(CELL):
            if y > ay: continue
            px_, py_ = (x + 0.5 - (ax + 0.5)) / r, (y + 0.5 - cy) / (r * k)
            hit = None
            for (lx, ly, lr) in lobes:
                d = math.hypot(px_ - lx, py_ - ly) / lr
                if d <= 1: hit = (lx, ly, lr, d)
            if not hit: continue
            if top and y < clip and im.getpixel((x, y)) != KEY: continue
            lx, ly, lr, d = hit
            # (lit as one ball, a little as each lobe; a lobe's edge a shade darker where it meets the next, on the shaded
            # side only, so it reads round and bunched rather than cut in facets)
            l = 0.75 * lit(px_, py_, 1.0) + 0.45 * lit(px_ - lx, py_ - ly, lr)
            c = WHITE if l > 0.25 else LIGHT if l > -0.35 else MID
            if d > 0.9 and (l < 0.1 or (lx, ly) != (0.0, 0.0)): c = {WHITE: LIGHT, LIGHT: MID, MID: DARK}[c]
            if wrinkle and math.sin(x * 2.3 + y * 3.1) > 1.15 - wrinkle * 0.35: c = {WHITE: LIGHT, LIGHT: MID, MID: DARK}.get(c, c)
            put(im, x, y, c)
    # its outline, dark on the shaded side
    edge = []
    for y in range(CELL):
        for x in range(CELL):
            if im.getpixel((x, y)) != KEY: continue
            n = [(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= x + a < CELL and 0 <= y + b < CELL]
            if any(im.getpixel(p) != KEY for p in n) and x >= ax and y >= cy and y <= ay: edge.append((x, y))
    for x, y in edge: put(im, x, y, DARK)


def petals(im, open_):
    """The lander opened: the base and its three petals laid out on the ground round it, the bags pulled in at their
    edges. open_ 0.5: half way."""
    ax, ay = ANCHOR
    if open_ < 1:
        # the side petals half down, the base still a pyramid in between
        for side in (-1, 1):
            for k in range(6):
                for j in range(3):
                    put(im, ax + side * (3 + k), ay - 4 + j + k // 2, (LIGHT if side < 0 else MID) if j < 2 else DARK)
        tetra(im, ax, ay - 1, 7, 6)
        for x in range(ax - 9, ax + 10):
            if (x * 7) % 5 < 3: put(im, x, ay, LIGHT if x < ax else MID)
        return
    # base: a flat triangle; three petals out from its sides (west, east and the near one); all seen from a little above
    for j in range(5):
        for x in range(ax - 2 - j, ax + 3 + j):
            put(im, x, ay - 6 + j, MID if (x + j) % 4 else LIGHT)
    for side in (-1, 1):
        for j in range(4):
            for k in range(5 - j):
                x = ax + side * (7 + k + j // 2)
                put(im, x, ay - 5 + j, LIGHT if side < 0 else MID)
        put(im, ax + side * 12, ay - 3, WHITE)
    for j in range(3):
        for x in range(ax - 5 + j, ax + 6 - j):
            put(im, x, ay - 1 + j, LIGHT if x < ax else MID)
    # the edges dark, and what is left of the bags, white lumps at the petals' corners
    for x in range(ax - 12, ax + 12):
        if im.getpixel((x, ay - 1)) == KEY and im.getpixel((x, ay - 2)) != KEY: put(im, x, ay - 1, DARK)
    for (x, y) in [(ax - 13, ay - 4), (ax - 12, ay - 5), (ax + 12, ay - 5), (ax + 13, ay - 4), (ax - 1, ay + 2), (ax + 1, ay + 2),
                   (ax, ay + 2), (ax - 6, ay - 1), (ax + 6, ay - 1)]:
        put(im, x, y, WHITE if x <= ax else LIGHT)


def frame(name):
    im = Image.new('RGB', (CELL, CELL), KEY)
    if name.startswith('chute'): chute(im, int(name[-1]) if name[-1].isdigit() else 0)
    elif name == 'packed': tetra(im, ANCHOR[0], ANCHOR[1], 7, 5)
    elif name == 'ball1': ball(im, 4)
    elif name == 'ball2': ball(im, 6)
    elif name == 'ball3': ball(im, 8)
    elif name == 'squash': ball(im, 9.5, ry=6)
    elif name == 'sag1': ball(im, 9, ry=5.5, wrinkle=0.6)
    elif name == 'sag2': ball(im, 9.5, ry=3.5, wrinkle=1.0, top=3)
    elif name == 'flat': ball(im, 10, ry=1.5, wrinkle=1.2, top=5)
    elif name == 'petals1': petals(im, 0.5)
    elif name == 'petals2': petals(im, 1)
    return im


def main():
    strip = Image.new('RGB', (CELL * len(FRAMES), CELL), KEY)
    for i, n in enumerate(FRAMES): strip.paste(frame(n), (i * CELL, 0))
    out = finish(strip)
    out.save(os.path.join(ASSETS, 'mars-landing.png'))
    # a preview on Mars' rust, at 4x, with the rover on the open petals
    prev = Image.new('RGBA', out.size, (0x8b, 0x57, 0x39, 255))
    prev.alpha_composite(out)
    rover = Image.open(os.path.join(ASSETS, 'mars-rover.png')).crop((0, 0, 16, 11))
    prev.alpha_composite(rover, ((len(FRAMES) - 1) * CELL + ANCHOR[0] - 8, ANCHOR[1] - 2 - 7))
    prev.resize((prev.width * 4, prev.height * 4), Image.NEAREST).save(os.path.join(HERE, 'landing@4x.png'))


if __name__ == '__main__':
    main()

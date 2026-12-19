#!/usr/bin/env python3
"""A Mars rover landing's heat shield (client/src/marslanding.ts, marsmap.ts): let go under the parachute, it falls
away and crashes some way off, where it stays on the map for everyone. After Spirit's and Opportunity's: a shallow
dish 2.65 m across (a rover is 1.6 m), its outside the ablator's tan (dark where it is turned from the light), its
inside the grey frame of ribs. No pink: the Mars map's ground is rust, so the dirt it throws up is the ground darkened.

Upright, as small craft and their parts are (never leaning), seen from a little above, lit from the upper left; on
see-through ground.

mars-shield.png: CELL x CELL cells side by side, in FRAMES' order:
  falling   the dish edge on, its tan outside down, as it drops away
  down      crashed: lying tipped, its east edge dug in, its grey inside up to the sky, the dirt it threw up
            (KEY_DEEP, the ground darkened, a few tan specks), its shadow east (KEY_SHADE)
Both stand on ANCHOR: the middle of where it touches the ground (falling: its middle).

Run: python3 art/prototype/mars/heatshield.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'moon'))
from _moon import *  # noqa: F401,F403
from _moon import KEY, KEY_SHADE, KEY_DEEP, finish
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'buildings')

CELL = 16
FRAMES = ['falling', 'down']
# (keep as in marslanding.ts)
ANCHOR = (8, 12)


def put(im, x, y, c):
    if 0 <= x < CELL and 0 <= y < CELL: im.putpixel((x, y), c)


def falling(im):
    """Edge on and a little from above: a flat oval of its inside (grey), the tan rim and outside bulging under it."""
    ax, ay = ANCHOR
    # the inside, seen a little from above: grey, lit at the west
    for x in range(ax - 5, ax + 6):
        put(im, x, ay - 1, LIGHT if x < ax - 1 else MID)
    for x in range(ax - 3, ax + 4):
        put(im, x, ay - 2, LIGHT if x < ax else MID)
    put(im, ax, ay - 1, DARK)                        # (its middle, where the lander sat)
    # the rim, then the tan outside bulging down
    for x in range(ax - 6, ax + 7):
        put(im, x, ay, WHITE if x < ax - 3 else SAND if x < ax + 4 else DARK)
    for x in range(ax - 4, ax + 5):
        put(im, x, ay + 1, SAND if x < ax + 1 else DARK)
    for x in range(ax - 2, ax + 3):
        put(im, x, ay + 2, SAND if x < ax else DARK)


def down(im):
    """Crashed: lying tipped, its east edge dug in: the grey inside up to the sky (a ring of its frame, the dark middle
    where the lander sat), the tan outside showing as a crescent under its west and south rim, the dirt it threw up
    at the dug-in edge, its shadow to the east."""
    ax, ay = ANCHOR
    # the shadow, east and on the ground
    for y in range(ay - 2, ay + 2):
        for x in range(ax + 2, ax + 8 - abs(y - ay)):
            put(im, x, y, KEY_SHADE)
    cx, cy = ax - 0.5, ay - 3.0
    # the outside, a crescent a pixel lower and further west than the inside
    for y in range(CELL):
        for x in range(CELL):
            if ((x + 0.5 - (cx - 0.6)) / 6.0) ** 2 + ((y + 0.5 - (cy + 1.1)) / 3.4) ** 2 <= 1:
                put(im, x, y, SAND if x < cx + 1 else DARK)
    # the inside: lit west, a ring of its frame, the middle
    for y in range(CELL):
        for x in range(CELL):
            d = ((x + 0.5 - cx) / 5.4) ** 2 + ((y + 0.5 - cy) / 2.9) ** 2
            if d > 1: continue
            c = WHITE if d > 0.72 and x < cx and y < cy else LIGHT if x < cx + 1 else MID
            if 0.28 < d < 0.45: c = MID if x < cx + 1 else DARK
            put(im, x, y, c)
    put(im, int(cx), int(cy), DARK)
    put(im, int(cx) + 1, int(cy), DARK)
    # dug in at the east: dirt heaped against its edge, a few specks thrown out
    for x, y in [(ax + 4, ay - 1), (ax + 5, ay - 1), (ax + 3, ay), (ax + 4, ay), (ax + 5, ay), (ax + 6, ay), (ax + 5, ay - 2), (ax + 6, ay - 1)]:
        put(im, x, y, KEY_DEEP)
    for x, y in [(ax + 4, ay - 2), (ax + 6, ay - 2), (ax + 7, ay), (ax + 2, ay + 1)]:
        put(im, x, y, SAND)


def frame(name):
    im = Image.new('RGB', (CELL, CELL), KEY)
    {'falling': falling, 'down': down}[name](im)
    return im


def main():
    strip = Image.new('RGB', (CELL * len(FRAMES), CELL), KEY)
    for i, n in enumerate(FRAMES): strip.paste(frame(n), (i * CELL, 0))
    out = finish(strip)
    out.save(os.path.join(ASSETS, 'mars-shield.png'))
    # a preview on Mars' rust, at 8x, with the rover beside it for size
    prev = Image.new('RGBA', (out.width + 20, out.height), (0x8b, 0x57, 0x39, 255))
    prev.alpha_composite(out)
    rover = Image.open(os.path.join(ASSETS, 'mars-rover.png')).crop((0, 0, 16, 11))
    prev.alpha_composite(rover, (out.width + 2, ANCHOR[1] - 9))
    prev.resize((prev.width * 8, prev.height * 8), Image.NEAREST).save(os.path.join(HERE, 'heatshield@8x.png'))


if __name__ == '__main__':
    main()

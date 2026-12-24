"""The puzzle's icons: what a lander can carry, and waiting; 32x32 each on Venus' ground, one strip (venus-parts.png), in the
game's palette. They stand upright, seen from a little above, as the lander does (venus.py): the oblique view is for
buildings and other big things.

Run: python3 art/prototype/venus/parts/icons.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'moon'))
sys.path.insert(0, os.path.join(HERE, '..'))
from _moon import *  # noqa: F401,F403
import venus as v
HERE = os.path.dirname(os.path.abspath(__file__))   # (the helpers' own came in with the * import)

ORDER = ['insulation', 'coolant', 'battery', 'antenna', 'ring', 'camera', 'drill', 'air', 'mic', 'wait']


def shade_ellipse(im, x0, y0, x1, y1):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse([x0, y0, x1, y1], fill=255)
    from _civ import shade_mask
    shade_mask(im, m)


def can(im, cx, y0, y1, r, body, top=LIGHT, rim=WHITE):
    """An upright can: its lid at y0, its foot at y1, `body` from its lit left side to its right."""
    shade_ellipse(im, cx - r + 3, y1 - 2, cx + r + 5, y1 + 3)
    for x in range(-r, r + 1):
        dy = round(2 * (1 - (x / (r + .3)) ** 2) ** .5)
        t = (x + r) / (2 * r)
        c = body[0] if t < .06 else body[1] if t < .55 else body[2] if t < .85 else body[3]
        line(im, [(cx + x, y0), (cx + x, y1 + dy)], c)
        px(im, cx + x, y1 + dy, body[3])
    ellipse(im, cx - r, y0 - 2, cx + r, y0 + 2, top, rim)


def box(im, x0, y0, x1, y1, d, roof, front, edge, lit=WHITE):
    """An upright box: its front x0..x1, y0..y1, and `d` of its lid above that."""
    shade_ellipse(im, x0 + 3, y1 - 2, x1 + 5, y1 + 3)
    rect(im, x0, y0, x1, y1, front)
    poly(im, [(x0, y0 - 1), (x0 + 2, y0 - d), (x1 - 2, y0 - d), (x1, y0 - 1)], roof)
    line(im, [(x0 + 2, y0 - d), (x1 - 2, y0 - d)], lit); line(im, [(x0, y0), (x1, y0)], lit)
    line(im, [(x1, y0 + 1), (x1, y1)], edge); line(im, [(x0, y1), (x1, y1)], edge)


def insulation(im):
    # a roll of blanket, quilted in dull gold foil, as the lander's band
    for k in range(12):
        for y in range(-6, 7):
            c = v.GOLD if y < -2 else v.BRONZE if y < 4 else v.BROWNED
            if (k % 4 == 0) and y > -6: c = v.BRONZE if y < -2 else v.BROWNED
            px(im, 11 + k, 18 + y - k // 3, c)
    shade_poly(im, [(12, 25), (24, 21), (28, 23), (18, 28), (10, 27)])
    ellipse(im, 5, 12, 14, 24, v.BRONZE, v.GOLD)
    for (a, b) in [((8, 16), (11, 16)), ((11, 17), (11, 20)), ((8, 21), (10, 21)), ((7, 18), (7, 20))]: line(im, [a, b], v.BROWNED)
    px(im, 9, 18, BLACK); px(im, 9, 19, BLACK)
    poly(im, [(22, 20), (29, 23), (25, 28), (17, 25)], v.GOLD)
    line(im, [(22, 20), (29, 23)], WHITE); line(im, [(17, 25), (25, 28)], v.BROWNED); line(im, [(25, 28), (29, 23)], v.BRONZE)
    line(im, [(20, 22), (27, 25)], v.BRONZE)


def coolant(im):
    # two tanks side by side, the front one blue, a pipe between their valves
    for cx, y0, y1, r, body in ((20, 10, 23, 5, (WHITE, LIGHT, MID, DARK)), (11, 12, 26, 5, (WHITE, WATER, WATER, BLUE))):
        can(im, cx, y0, y1, r, body)
        rect(im, cx - 1, y0 - 4, cx + 1, y0 - 1, DARK); px(im, cx - 1, y0 - 4, LIGHT)
    for x in range(-5, 6):
        dy = round(2 * (1 - (x / 5.3) ** 2) ** .5)
        for y in (17, 18): px(im, 11 + x, y + dy, WHITE if x < 2 else LIGHT)
    line(im, [(13, 9), (16, 9), (16, 7), (18, 7)], DARK)


def battery(im):
    box(im, 6, 14, 25, 26, 5, DARK, BLACK, BLACK, MID)
    for x, c in ((9, YELLOW), (19, LIGHT)):
        rect(im, x, 8, x + 3, 11, c); line(im, [(x, 8), (x + 3, 8)], WHITE); line(im, [(x + 3, 9), (x + 3, 11)], ORANGE if c == YELLOW else MID)
    line(im, [(6, 15), (6, 25)], DARK)
    poly(im, [(16, 16), (12, 21), (15, 21), (14, 25), (19, 20), (16, 20), (18, 16)], YELLOW)


def antenna(im):
    shade_ellipse(im, 12, 20, 28, 28)
    line(im, [(10, 27), (13, 19), (17, 27)], DARK); line(im, [(13, 19), (12, 27)], MID)
    dish = set()
    for y in range(-9, 10):
        for x in range(-9, 10):
            e = (x / 9.4) ** 2 + (y / 6.4) ** 2
            X, Y = 15 + x - (y // 3), 13 + y + x // 4
            if e <= 1:
                dish.add((X, Y))
                px(im, X, Y, WHITE if e > .78 and x + y < 0 else DARK if e > .8 else LIGHT if x + 2 * y > 2 else MID)
    # (the slant leaves gaps in the dish: each as what is left of it)
    for (x, y) in {(x + 1, y) for (x, y) in dish} - dish:
        if (x + 1, y) in dish and (x, y - 1) in dish and (x, y + 1) in dish: px(im, x, y, im.getpixel((x - 1, y)))
    line(im, [(15, 13), (22, 5)], DARK); line(im, [(16, 13), (23, 5)], LIGHT)
    rect(im, 22, 3, 24, 5, RED); px(im, 22, 3, WHITE)


def ring(im):
    shade_ellipse(im, 6, 14, 30, 29)
    v.ring(im, 15, 17, v.CLEAN, 12, 8)
    for (a, b) in [((4, 17), (15, 14)), ((26, 18), (15, 14)), ((12, 25), (15, 14))]: line(im, [a, b], DARK)
    ellipse(im, 12, 11, 18, 16, MID, LIGHT)


def camera(im):
    rect(im, 17, 6, 23, 10, MID); line(im, [(17, 6), (23, 6)], WHITE); line(im, [(23, 7), (23, 10)], DARK)
    box(im, 5, 13, 26, 25, 4, LIGHT, LIGHT, DARK)
    line(im, [(25, 14), (25, 24)], MID)
    ellipse(im, 9, 13, 20, 24, DARK, BLACK); ellipse(im, 11, 15, 18, 22, WATER, BLUE); rect(im, 12, 16, 13, 17, WHITE)
    rect(im, 22, 15, 23, 16, RED)


def drill(im):
    shade_ellipse(im, 14, 22, 29, 29)
    line(im, [(8, 28), (13, 8)], MID); line(im, [(21, 28), (16, 8)], DARK); line(im, [(9, 28), (14, 8)], LIGHT)
    rect(im, 11, 6, 19, 10, YELLOW); line(im, [(11, 6), (19, 6)], WHITE); line(im, [(11, 10), (19, 10)], ORANGE); rect(im, 17, 7, 19, 10, ORANGE)
    for y in range(11, 28):
        px(im, 14, y, LIGHT if y % 3 else DARK); px(im, 15, y, MID if (y + 1) % 3 else DARK); px(im, 16, y, DARK if (y + 2) % 3 else LIGHT)
    px(im, 15, 28, DARK)
    for (x, y) in [(11, 28), (12, 27), (18, 27), (19, 28), (13, 29), (17, 29), (16, 29), (10, 29), (20, 29)]: px(im, x, y, SAND)


def air(im):
    line(im, [(20, 14), (20, 5), (13, 5)], LIGHT); line(im, [(21, 14), (21, 6), (13, 6)], DARK)
    rect(im, 10, 3, 13, 8, MID); line(im, [(10, 3), (10, 8)], BLACK); line(im, [(11, 3), (13, 3)], WHITE)
    for (x, y) in [(3, 4), (4, 3), (5, 3), (6, 4), (7, 4), (3, 7), (4, 7), (5, 6), (6, 6), (7, 7)]: px(im, x, y, WHITE)
    box(im, 8, 17, 25, 27, 4, LIGHT, LIGHT, DARK)
    line(im, [(24, 18), (24, 26)], MID)
    for y in (20, 22, 24): line(im, [(11, y), (18, y)], BLACK)
    rect(im, 21, 19, 22, 20, RED)


def mic(im):
    # a microphone stood on the ground, with its cable, and rings in the ground
    for r in (13, 9):
        ImageDraw.Draw(im).arc([13 - r, 23 - r // 2, 13 + r, 23 + r // 2], 20, 160, fill=DARK)
    can(im, 13, 21, 23, 6, (WHITE, LIGHT, MID, DARK))
    line(im, [(15, 18), (20, 19), (24, 22), (30, 22)], BLACK)
    can(im, 13, 11, 19, 3, (YELLOW, YELLOW, ORANGE, SAND), ORANGE, YELLOW)
    ellipse(im, 9, 3, 17, 11, MID, DARK)
    for (x, y) in [(11, 5), (13, 5), (12, 6), (14, 6), (11, 7), (13, 7), (15, 7), (12, 8), (14, 8)]: px(im, x, y, LIGHT)
    px(im, 11, 5, WHITE); px(im, 12, 4, WHITE)


def wait(im):
    shade_ellipse(im, 9, 12, 28, 28)
    ellipse(im, 5, 5, 25, 25, LIGHT, DARK); ellipse(im, 7, 7, 23, 23, WHITE, MID)
    for (x, y) in [(15, 8), (15, 22), (8, 15), (22, 15)]: px(im, x, y, BLACK)
    line(im, [(15, 15), (15, 10)], BLACK); line(im, [(15, 15), (19, 17)], RED); px(im, 15, 15, BLACK)


out = Image.new('RGBA', (32 * len(ORDER), 32), (0xaf, 0x82, 0x35, 255))
for i, n in enumerate(ORDER):
    for y in range(32):
        for x in range(32):
            if rnd(x, y, n) % 37 == 0: out.putpixel((i * 32 + x, y), (0x8f, 0x67, 0x28, 255))
    im = canvas(2, 2)
    globals()[n](im)
    out.alpha_composite(finish(im), (i * 32, 0))
out.save(os.path.join(HERE, '..', '..', '..', '..', 'client', 'public', 'assets', 'venus-parts.png'))
if len(sys.argv) > 1: out.resize((out.width * 4, 128), Image.NEAREST).save(sys.argv[1])

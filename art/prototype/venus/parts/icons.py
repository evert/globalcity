"""The puzzle's icons: what a lander can carry, and waiting; 32x32 each on Venus' ground, one strip (venus-parts.png), in the
game's palette and oblique view with the Moon modules' helpers.

Run: python3 art/prototype/venus/parts/icons.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'moon'))
sys.path.insert(0, os.path.join(HERE, '..'))
from _moon import *  # noqa: F401,F403
from _style import cylinder
import venus as v
HERE = os.path.dirname(os.path.abspath(__file__))   # (the helpers' own came in with the * import)

ORDER = ['insulation', 'coolant', 'battery', 'antenna', 'ring', 'camera', 'drill', 'air', 'mic', 'wait']


def shade_ellipse(im, x0, y0, x1, y1):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse([x0, y0, x1, y1], fill=255)
    from _civ import shade_mask
    shade_mask(im, m)


def tube(im, cx, cy, r, h, body, top, rim):
    shade_ellipse(im, cx - r + h // 2 + 2, cy - r + 2, cx + r + h // 2 + 3, cy + r)
    cylinder(im, cx, cy, r, h, top=top, rim=rim, body=body, shadow=0, ry=max(2, r * 2 // 3))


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
    tube(im, 11, 23, 5, 8, (WHITE, LIGHT, MID, DARK), LIGHT, WHITE)
    tube(im, 19, 26, 4, 7, (WHITE, WATER, WATER, BLUE), LIGHT, WHITE)
    px(im, 19, 14, DARK); px(im, 20, 14, DARK); px(im, 19, 13, DARK)
    line(im, [(8, 21), (14, 26)], WATER); line(im, [(9, 20), (15, 25)], WATER)
    px(im, 26, 18, DARK); px(im, 26, 17, DARK)


def battery(im):
    block(im, 13, 9, 14, 7, 8, roof=DARK, west=MID, south=BLACK)
    for x in (16, 22):
        rect(im, x, 10, x + 2, 12, YELLOW if x == 16 else LIGHT); px(im, x, 10, WHITE)
    for k, x in enumerate((8, 12, 16)): line(im, [(x + 2, 18), (x, 20), (x + 2, 20), (x, 22)], YELLOW)


def antenna(im):
    shade_ellipse(im, 12, 20, 28, 28)
    line(im, [(10, 27), (13, 19), (17, 27)], DARK); line(im, [(13, 19), (12, 27)], MID)
    for y in range(-9, 10):
        for x in range(-9, 10):
            e = (x / 9.4) ** 2 + (y / 6.4) ** 2
            X, Y = 15 + x - (y // 3), 13 + y + x // 4
            if e <= 1: px(im, X, Y, WHITE if e > .78 and x + y < 0 else DARK if e > .8 else LIGHT if x + 2 * y > 2 else MID)
    line(im, [(15, 13), (22, 5)], DARK); line(im, [(16, 13), (23, 5)], LIGHT)
    rect(im, 22, 3, 24, 5, RED); px(im, 22, 3, WHITE)


def ring(im):
    shade_ellipse(im, 6, 14, 30, 29)
    v.ring(im, 15, 17, v.CLEAN, 12, 8)
    for (a, b) in [((4, 17), (15, 14)), ((26, 18), (15, 14)), ((12, 25), (15, 14))]: line(im, [a, b], DARK)
    ellipse(im, 12, 11, 18, 16, MID, LIGHT)


def camera(im):
    block(im, 12, 9, 13, 8, 8, roof=LIGHT, west=WHITE, south=MID)
    rect(im, 17, 6, 22, 9, MID); line(im, [(17, 6), (22, 6)], WHITE)
    ellipse(im, 8, 15, 17, 24, DARK, BLACK); ellipse(im, 10, 17, 15, 22, WATER, BLUE); px(im, 11, 18, WHITE); px(im, 12, 18, WHITE)
    rect(im, 19, 18, 20, 19, RED)


def drill(im):
    shade_ellipse(im, 14, 22, 29, 29)
    line(im, [(8, 28), (13, 8)], MID); line(im, [(21, 28), (16, 8)], DARK); line(im, [(9, 28), (14, 8)], LIGHT)
    rect(im, 11, 6, 19, 10, YELLOW); line(im, [(11, 6), (19, 6)], WHITE); line(im, [(11, 10), (19, 10)], ORANGE); rect(im, 17, 7, 19, 10, ORANGE)
    for y in range(11, 28):
        px(im, 14, y, LIGHT if y % 3 else DARK); px(im, 15, y, MID if (y + 1) % 3 else DARK); px(im, 16, y, DARK if (y + 2) % 3 else LIGHT)
    px(im, 15, 28, DARK)
    for (x, y) in [(11, 28), (12, 27), (18, 27), (19, 28), (13, 29), (17, 29), (16, 29), (10, 29), (20, 29)]: px(im, x, y, SAND)


def air(im):
    block(im, 14, 14, 11, 7, 6, roof=LIGHT, west=WHITE, south=MID)
    for x in (12, 14, 16, 18): line(im, [(x, 22), (x - 2, 24)], BLACK)
    line(im, [(18, 16), (18, 6), (12, 6)], DARK); line(im, [(19, 16), (19, 5), (12, 5)], LIGHT)
    rect(im, 9, 4, 12, 8, MID); line(im, [(9, 4), (9, 8)], BLACK); line(im, [(10, 4), (12, 4)], WHITE)
    for (x, y) in [(3, 5), (4, 4), (5, 4), (6, 5), (7, 5), (3, 8), (4, 8), (5, 7), (6, 7), (7, 8)]: px(im, x, y, WHITE)
    px(im, 22, 16, RED)


def mic(im):
    # a cone on the ground, with its cable, and rings in the ground
    for r in (13, 9):
        ImageDraw.Draw(im).arc([13 - r, 21 - r * 2 // 3, 13 + r, 21 + r * 2 // 3], 20, 200, fill=DARK)
    shade_ellipse(im, 10, 19, 22, 26)
    cylinder(im, 12, 21, 5, 3, top=LIGHT, rim=WHITE, body=(WHITE, LIGHT, MID, DARK), shadow=0, ry=3)
    cylinder(im, 15, 17, 2, 4, top=ORANGE, rim=YELLOW, body=(YELLOW, ORANGE, ORANGE, SAND), shadow=0, ry=2)
    line(im, [(20, 12), (24, 13), (27, 17), (30, 18)], BLACK)


def wait(im):
    shade_ellipse(im, 9, 12, 28, 28)
    ellipse(im, 5, 5, 25, 25, LIGHT, DARK); ellipse(im, 7, 7, 23, 23, WHITE, MID)
    for (x, y) in [(15, 8), (15, 22), (8, 15), (22, 15)]: px(im, x, y, BLACK)
    line(im, [(15, 15), (15, 10)], BLACK); line(im, [(15, 15), (19, 17)], RED); px(im, 15, 15, BLACK)


out = Image.new('RGBA', (32 * len(ORDER), 32), (0x8b, 0x61, 0x26, 255))
for i, n in enumerate(ORDER):
    for y in range(32):
        for x in range(32):
            if rnd(x, y, n) % 37 == 0: out.putpixel((i * 32 + x, y), (0x69, 0x47, 0x18, 255))
    im = canvas(2, 2)
    globals()[n](im)
    out.alpha_composite(finish(im), (i * 32, 0))
out.save(os.path.join(HERE, '..', '..', '..', '..', 'client', 'public', 'assets', 'venus-parts.png'))
if len(sys.argv) > 1: out.resize((out.width * 4, 128), Image.NEAREST).save(sys.argv[1])

"""The Venus landers (shared/src/venus.ts), on see-through ground so they stand on Venus' own basalt, as the Moon base's
modules do on its regolith (../moon): the same palette, light and shadows. But they stand upright, seen from a little
above, everything over the middle of the ring: a ship is small, and the buildings' slant pulls it apart. After the
Venera landers: a broad ring that crushes as it sets down, splayed legs, a round pressure vessel of steel with a band of
dull gold foil, the flat disc that brakes it in the thick air, and the spiral of its aerial on top.

  venus_lander  2x2, six side by side: just down, browned by the heat, nearly done; and the same three on their side
  venus_wreck   2x2, eight side by side (a city's 1st to 4th, and those on their side): the vessel stove in and sunk into
                its ring, the ring burst, the disc askew or fallen

The ring's middle is FOOT: client/src/venuslanders.ts puts it on the middle of the lander's tile.

Run: python3 art/prototype/venus/venus.py
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'moon'))
from _moon import *  # noqa: F401,F403
import _moon
HERE = os.path.dirname(os.path.abspath(__file__))

# besides the Micropolis colours, some that the game's other art has (shared/src/biomeart.ts, client/src/capsule.ts):
# blue-grey steel, light to dark, and foil that gleams but isn't yellow
STEEL = [(0xc4, 0xd2, 0xe2), (0xb4, 0xbc, 0xc8), (0x9f, 0xb3, 0xc8), (0x7c, 0x88, 0x98), (0x5a, 0x64, 0x78), (0x37, 0x47, 0x4f)]
GOLD, BRONZE, BROWNED, GLOW = (0xd8, 0xa8, 0x38), (0xa8, 0x69, 0x3a), (0x7b, 0x4b, 0x23), (0xd8, 0x3c, 0x00)
PALETTE.extend(STEEL + [GOLD, BRONZE, BROWNED, GLOW])


def tones(shine, lit, upper, lower, edge, band):
    """The vessel's colours, by the letters of BALL: `upper` and `lower` half each (middle, shade); the band's three."""
    return dict(W=shine, A=lit, E=upper[0], F=upper[1], B=lower[0], C=lower[1], D=edge, a=band[0], b=band[1], c=band[2])


# its looks: the steel it came with; its upper half gone bronze and the band hot; charred, with the band glowing. The
# wrecks are as charred, but cold.
CLEAN = dict(hi=WHITE, lit=STEEL[1], mid=STEEL[3], dark=DARK, out=BLACK,
             ball=tones(WHITE, STEEL[0], STEEL[2:4], STEEL[2:4], STEEL[4], (GOLD, BRONZE, BROWNED)))
BROWN = dict(hi=LIGHT, lit=MID, mid=MID, dark=DARK, out=BLACK,
             ball=tones(GOLD, BRONZE, (BRONZE, BROWNED), STEEL[3:5], STEEL[5], (ORANGE, ORANGE, GLOW)))
BURNT = dict(hi=MID, lit=MID, mid=DARK, dark=DARK, out=BLACK,
             ball=tones(STEEL[3], STEEL[4], (STEEL[5], DARK), (STEEL[5], DARK), BLACK, (ORANGE, GLOW, GLOW)))
COLD = dict(BURNT, ball=tones(STEEL[2], STEEL[3], (STEEL[4], STEEL[5]), (STEEL[4], STEEL[5]), BLACK, (GOLD, BRONZE, BROWNED)))
FOOT = CX, CY = 15, 22
GROUND = (KEY, KEY_SHADE, KEY_DEEP)
NONE = frozenset()


def within(x, y, rx, ry): return (x / (rx + .3)) ** 2 + (y / (ry + .3)) ** 2 <= 1


def shadow(im, cx, cy, rx, ry, dx):
    """What something round and flat on the ground shades: to the east."""
    for k in range(dx + 1):
        for y in range(-ry, ry + 1):
            for x in range(-rx, rx + 1):
                X, Y = cx + x + k, cy + y
                if within(x, y, rx, ry) and 0 <= X < im.width and 0 <= Y < im.height and im.getpixel((X, Y)) == KEY: im.putpixel((X, Y), KEY_SHADE)


def ring(im, cx, cy, m, rx=11, ry=5, gap=NONE):
    """The landing ring: a flat tube seen from above, with its wall on the near side."""
    for y in range(-ry - 1, ry + 4):
        for x in range(-rx - 1, rx + 2):
            if (x, y) in gap: continue
            if within(x, y, rx, ry):
                if within(x, y, rx - 2, ry - 1.24): continue
                t = x / rx + y / ry * .5
                px(im, cx + x, cy + y, m['hi'] if t < -.1 else m['lit'] if t < .75 else m['mid'])
            elif y >= 0 and within(x, y - 1, rx, ry): px(im, cx + x, cy + y, m['mid'] if x < rx * .2 else m['dark'])
            elif y >= 0 and within(x, y - 2, rx, ry): px(im, cx + x, cy + y, m['out'])


BALL = ['...EEEFF...',
        '..EEEEEFF..',
        '.EEEEEFFFD.',
        'AWWAAEEFFFD',
        'AWAAAEEEFFD',
        'aaaaabbbbcD',
        'bbbbbccccDD',
        '.ABBBBCCCD.',
        '.BBBBCCCDD.',
        '..BBCCCDD..',
        '...CCDDD...']
# stove in: the hole (K) and its torn edge (W)
HOLE = ['...........',
        '.....WW....',
        '....WKKKW..',
        '....KKKKK..',
        '...WKKKKW..',
        '....KKKW...',
        '.....KK....']


def ball(im, cx, cy, m, hole=False):
    """The pressure vessel, the band of foil round it."""
    for rows, col in ((BALL, m['ball']), (HOLE if hole else [], dict(W=m['hi'], K=BLACK))):
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                if c != '.': px(im, cx - 5 + i, cy - 5 + j, col[c])


def disc(im, cx, cy, m, rx=7, ry=2, slope=0.0):
    """The brake disc: its lit top and the black of its near edge; `slope`: hanging to one side."""
    for x in range(-rx - 1, rx + 2):
        o = round(x * slope)
        for y in range(-ry - 1, ry + 3):
            if within(x, y, rx, ry):
                e, t = (x / (rx + .3)) ** 2 + (y / (ry + .3)) ** 2, x / rx + y / ry * .4
                px(im, cx + x, cy + y + o, m['hi'] if (e > .6 and t < .1) or t < -.5 else m['lit'] if t < .65 else m['mid'])
            elif within(x, y - 1, rx, ry): px(im, cx + x, cy + y + o, m['out'])


def spiral(im, cx, cy, m, n=9):
    """The aerial, its foot at (cx, cy): turn over turn, to a point."""
    for k in range(n):
        w = 2 if k < 3 else 1 if k < 7 else 0
        for x in range(-w, w + 1): px(im, cx + x, cy - k, m['dark'] if k % 2 else m['hi'] if x <= 0 else m['lit'])


def legs(im, m, out, foot, top, near):
    """A pair of legs from the ring at `out` px either side up to the vessel."""
    for s, c in ((-1, m['hi'] if near else m['dark']), (1, m['lit'] if near else m['dark'])): line(im, [(CX + s * out, foot), (CX + s * 5, top)], c)


def lander(m):
    im = canvas(2, 2)
    shadow(im, CX, CY + 2, 11, 4, 4)
    ring(im, CX, CY, m)
    legs(im, m, 9, CY - 2, CY - 5, False)
    ball(im, CX, CY - 6, m)
    legs(im, m, 8, CY + 3, CY - 4, True)
    disc(im, CX, CY - 13, m)
    for x in range(-1, 4): px(im, CX + x, CY - 12, m['mid'])
    spiral(im, CX, CY - 14, m)
    return im


def turned(im, draw, dx=0, dy=0):
    """What `draw` draws on its own, a quarter turn to the right (its lit side, the left, comes to lie on top)."""
    part = canvas(2, 2)
    draw(part)
    for y in range(32):
        for x in range(32):
            c = part.getpixel((x, y))
            if c not in GROUND: px(im, 31 - y + dx, x + dy, c)


def lying(m, hole=False, gap=NONE, seed=None):
    """On its side, on the edges of its ring and its disc: the disc is the smaller, so its nose hangs down."""
    im = canvas(2, 2)
    if seed: scorch(im, 14, 22, 13, seed)
    shade_poly(im, [(5, 24), (25, 22), (31, 25), (29, 29), (8, 30)])
    turned(im, lambda p: ring(p, CX, CY, m, gap=gap), -1, 3)
    def body(p):
        legs(p, m, 9, CY - 2, CY - 5, False)
        ball(p, CX, CY - 6, m, hole)
        legs(p, m, 8, CY + 3, CY - 4, True)
    turned(im, body, -1, 4)
    turned(im, lambda p: disc(p, CX, CY - 13, m), -1, 6)
    turned(im, lambda p: spiral(p, CX, CY - 14, m, 5 if hole else 9), -1, 6)
    return im


# what of the ring has burst: (x, y) from its middle
def burst(n): return {(x, y) for x in range(-13, 14) for y in range(-7, 9) if [x > 4 and y > -1, x < -3 and y > 0, abs(x - 2) < 3 and y > 0, x > 5 and y < 3][n]}


def wreck(n):
    m = COLD
    b = dict(BURNT, lit=DARK)                          # the ring, charred
    im = canvas(2, 2)
    scorch(im, CX, CY, 14, f'wreck{n}')
    shadow(im, CX, CY + 2, 10, 4, 4)
    if n == 3: disc(im, 7, 16, dict(m, hi=LIGHT), 7, 3)     # fallen off behind
    ring(im, CX, CY, b, gap=burst(n))
    # the vessel down between its legs, which have given way
    for (p, q) in [((6, 20), (9, 22)), ((24, 19), (21, 22))]: line(im, [p, q], DARK)
    ball(im, CX, CY - 2, m, hole=True)
    for (p, q) in [((7, 26), (11, 23)), ((23, 26), (20, 22))]: line(im, [p, q], m['hi'])
    if n == 0:                                         # still on, hanging to the right
        disc(im, CX + 1, CY - 9, m, slope=.4); spiral(im, CX + 1, CY - 10, m, 5)
    if n == 1: disc(im, 22, 27, dict(m, lit=MID, hi=LIGHT), 7, 2)      # before it, flat on the ground
    if n == 2:                                         # still on, to the left, its aerial gone
        disc(im, CX - 2, CY - 9, m, slope=-.45)
    if n in (1, 3):                                    # the stump of the aerial's mount
        for x in range(-2, 3): px(im, CX + x, CY - 8, m['hi'] if x < 1 else m['mid']); px(im, CX + x, CY - 7, BLACK)
    if n != 0:                                         # the aerial, on the ground
        x0, y0 = [(0, 0), (3, 28), (25, 14), (24, 28)][n]
        for k in range(6):
            for w in range(-1 if k < 4 else 0, 2 if k < 4 else 1): px(im, x0 + k, y0 + w, DARK if k % 2 else LIGHT)
    for k in range(8):
        x, y = 2 + rnd(k, n, 'sx') % 28, 14 + rnd(k, n, 'sy') % 16
        if im.getpixel((x, y)) in GROUND: px(im, x, y, [SAND, DARK, m['hi'], BRONZE][k % 4]); deep(im, x + 1, y + 1)
    return im


def strip(name, frames):
    W = frames[0].width
    out = Image.new('RGBA', (W * len(frames), frames[0].height), (0, 0, 0, 0))
    for i, f in enumerate(frames): out.paste(finish(f), (i * W, 0))
    out.save(os.path.join(HERE, f'{name}.png'))
    out.resize((out.width * 4, out.height * 4), Image.NEAREST).save(os.path.join(HERE, f'{name}@4x.png'))
    out.save(os.path.join(_moon.MOON_BUILDINGS, f'{name}.png'))
    return out


if __name__ == '__main__':
    states = (CLEAN, BROWN, BURNT)
    a = strip('venus_lander', [lander(m) for m in states] + [lying(m) for m in states])
    b = strip('venus_wreck', [wreck(n) for n in range(4)] + [lying(COLD, True, burst(n), f'wreck{n}') for n in range(4)])
    # on Venus' ground, beside the Moon's lander for its size and look
    sheet = Image.new('RGBA', (268, 78), (0xa7, 0x7a, 0x30, 255))
    for y in range(sheet.height):
        for x in range(sheet.width):
            if rnd(x, y, 'reg') % 37 == 0: sheet.putpixel((x, y), (0x7f, 0x5b, 0x20, 255))
    sheet.alpha_composite(a, (6, 4)); sheet.alpha_composite(b, (6, 42))
    sheet.alpha_composite(Image.open(os.path.join(HERE, '..', 'moon', 'moon_lander.png')), (206, 4))
    sheet.convert('RGB').resize((sheet.width * 7, sheet.height * 7), Image.NEAREST).save(os.path.join(HERE, 'sheet@7x.png'))

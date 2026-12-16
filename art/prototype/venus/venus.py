"""The Venus landers (shared/src/venus.ts), on see-through ground so they stand on Venus' own basalt, as the Moon base's
modules do on its regolith (../moon): the same palette, oblique view and shadows. After the Venera landers: a ring that
crushes as it sets down, a round pressure vessel on struts, the flat disc that brakes it in the thick air, and the coil
of its aerial on top.

  venus_lander  2x2, three side by side: just down, browned by the heat, nearly done
  venus_wreck   2x2, four side by side (a city's 1st to 4th): the vessel stove in, its ring burst, its disc fallen

Run: python3 art/prototype/venus/venus.py
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'moon'))
from _moon import *  # noqa: F401,F403
import _moon
HERE = os.path.dirname(os.path.abspath(__file__))

CLEAN = dict(hi=WHITE, lit=LIGHT, mid=MID, dark=DARK, gold=YELLOW, gold2=ORANGE)
BROWN = dict(hi=LIGHT, lit=MID, mid=SAND, dark=DARK, gold=ORANGE, gold2=SAND)
BURNT = dict(hi=MID, lit=SAND, mid=DARK, dark=BLACK, gold=SAND, gold2=DARK)


def disc(im, cx, cy, rx, ry, c, rim, low):
    """A flat round plate, level: its top, a lit far-left rim and a dark near edge."""
    for y in range(cy - ry, cy + ry + 2):
        for x in range(cx - rx, cx + rx + 1):
            e = ((x - cx) / (rx + .4)) ** 2 + ((y - cy) / (ry + .4)) ** 2
            under = ((x - cx) / (rx + .4)) ** 2 + ((y - 1 - cy) / (ry + .4)) ** 2
            if e <= 1: px(im, x, y, rim if e > .72 and (x - cx) + (y - cy) < 0 else c)
            elif under <= 1: px(im, x, y, low)


def ring(im, cx, cy, r, m, gap=()):
    """The landing ring: a tube lying on the ground."""
    ry = r * .72
    for y in range(int(cy - ry - 1), int(cy + ry + 3)):
        for x in range(cx - r - 1, cx + r + 2):
            a = ((x - cx) / (r + .4)) ** 2 + ((y - cy) / (ry + .4)) ** 2
            b = ((x - cx) / (r - 2.1)) ** 2 + ((y - cy) / (ry - 1.9)) ** 2
            if a <= 1 and b > 1 and (x, y) not in gap:
                t = (x - cx) + (y - cy)
                px(im, x, y, m['hi'] if t < -r * .5 else m['lit'] if t < r * .35 else m['mid'])
            elif a > 1 and ((x - cx) / (r + .4)) ** 2 + ((y - 1 - cy) / (ry + .4)) ** 2 <= 1 and (x, y) not in gap:
                px(im, x, y, m['dark'] if y > cy else m['mid'])


def lander(m, seed):
    im = canvas(2, 2)
    CX, CY = 12, 23                                  # the ring's middle, on the ground
    shade_poly(im, [(CX - 3, CY - 4), (CX + 13, CY - 4), (CX + 17, CY + 1), (CX + 12, CY + 8), (CX, CY + 8)])
    ring(im, CX, CY, 9, m)
    # the struts up to the vessel
    for (a, b) in [((CX - 7, CY), (CX, CY - 6)), ((CX - 2, CY + 5), (CX + 2, CY - 3)), ((CX + 7, CY + 2), (CX + 7, CY - 5))]:
        line(im, [a, b], m['dark'])
    # the vessel, its gold seam round it
    vx, vy = CX + 4, CY - 7
    dome(im, vx, vy, 6, base=m['lit'], lit=m['hi'], mid=m['mid'], dark=m['dark'], shadow=False)
    for x in range(-5, 6):
        px(im, vx + x, vy + 2 + (1 if abs(x) < 4 else 0), m['gold'] if x < 2 else m['gold2'])
    px(im, vx - 3, vy - 1, BLACK); px(im, vx - 2, vy - 1, BLACK); px(im, vx - 3, vy - 2, WATER if m is CLEAN else DARK)
    # the brake disc over it, and the aerial's coil
    dx, dy = vx + 5, vy - 7
    line(im, [(vx + 2, vy - 4), (dx, dy)], m['mid'])
    disc(im, dx, dy, 6, 2, m['lit'], m['hi'], m['dark'])
    for k in range(5):
        c = m['hi'] if k % 2 == 0 else m['dark']
        for w in range(3): px(im, dx + k + w - 1, dy - 1 - k, c)
    return im


def wreck(n):
    m = BURNT if n % 2 else BROWN
    b = dict(hi=SAND, lit=DARK, mid=DARK, dark=BLACK, gold=SAND, gold2=DARK)
    im = canvas(2, 2)
    scorch(im, 15, 20, 14, f'wreck{n}')
    CX, CY = 13, 21
    shade_poly(im, [(CX - 4, CY - 3), (CX + 12, CY - 3), (CX + 14, CY + 2), (CX + 9, CY + 7), (CX, CY + 7)])
    # the ring, burst: a piece of it gone
    gap = {(x, y) for x in range(32) for y in range(32) if (x - CX) * (1 if n < 2 else -.4) + (y - CY) * 1.2 > 7.5}
    ring(im, CX, CY, 9, b, gap)
    # the vessel sunk down on it, its side stove in
    vx, vy = CX + 1 + n % 2, CY - 3
    dome(im, vx, vy, 6, base=m['lit'], lit=m['hi'], mid=m['mid'], dark=m['dark'], shadow=False)
    for (x, y) in [(0, -3), (1, -3), (2, -3), (0, -2), (1, -2), (2, -2), (3, -2), (1, -1), (2, -1), (3, -1), (2, 0), (3, 0)]:
        px(im, vx + x, vy + y, BLACK)
    for (x, y) in [(-1, -3), (0, -4), (1, -4), (0, -1), (1, 0)]: px(im, vx + x, vy + y, m['hi'])
    line(im, [(vx - 5, vy + 1), (vx - 2, vy + 2), (vx, vy + 4)], BLACK)
    # the brake disc, fallen off: on edge against the vessel, or flat on the ground
    if n % 2 == 0:
        for k in range(11):
            half = [1, 2, 3, 3, 3, 3, 3, 3, 3, 2, 1][k]
            for w in range(-half, half + 1):
                px(im, vx + 8 + w // 2 + k // 3, vy - 6 + k, m['hi'] if w == -half else m['mid'] if w < half - 1 else m['dark'])
    else: disc(im, 22, 25, 6, 3, m['mid'], m['hi'], BLACK)
    # scraps round about
    for k in range(9):
        x, y = 2 + rnd(k, n, 'sx') % 28, 8 + rnd(k, n, 'sy') % 22
        if im.getpixel((x, y)) in (KEY, KEY_SHADE, KEY_DEEP):
            px(im, x, y, [SAND, DARK, m['hi'], ORANGE][k % 4]); deep(im, x + 1, y + 1)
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
    a = strip('venus_lander', [lander(m, i) for i, m in enumerate((CLEAN, BROWN, BURNT))])
    b = strip('venus_wreck', [wreck(n) for n in range(4)])
    # on Venus' ground, beside the Moon's lander for its size and look
    sheet = Image.new('RGBA', (150, 84), (0xa7, 0x7a, 0x30, 255))
    for y in range(84):
        for x in range(150):
            if rnd(x, y, 'reg') % 37 == 0: sheet.putpixel((x, y), (0x7f, 0x5b, 0x20, 255))
    sheet.alpha_composite(a, (6, 6)); sheet.alpha_composite(b, (6, 46))
    sheet.alpha_composite(Image.open(os.path.join(HERE, '..', 'moon', 'moon_lander.png')), (112, 6))
    sheet.convert('RGB').resize((1050, 588), Image.NEAREST).save(os.path.join(HERE, 'sheet@7x.png'))

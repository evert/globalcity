"""Cattle for both sizes, from one small model seen as the vehicles are: from above and a little to the side, so that the
broad back is what shows. Muted coats, no faces. A cow is 14 px long at 32 px a tile (a tractor 25), half that at 16.

Three takes on the look (cows_options.png):
  model  the vehicles' view and shading: the back, one flank, a little leg
  above  almost straight down: only backs, heads and shadows
  plain  between the two: whole animals of one dark colour, a Holstein with one pale place; two flat tones, no legs

  python3 art/prototype/farm/herd.py   -> cows_options.png here
"""
import math
import os
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, 'hires')]
from farmpal import *  # noqa

POSES = ['graze', 'graze2', 'lie', 'stand', 'walk', 'walk2']
# a coat: its light and dark hair, each lit from above, on a flank to the west, on one to the south or east
HOLSTEIN = [(rgb(0xd2cab8), rgb(0xb4ac9a), rgb(0x8e8778)), (rgb(0x3a3532), rgb(0x2c2826), rgb(0x1e1b1a))]
RED = [(rgb(0x925434), rgb(0x764226), rgb(0x54301c))] * 2
# where the dark hair is, per animal: ellipses along the back (u, v, how long, how wide)
PATCHES = [[(2.6, 0.6, 2.8, 3), (-3.6, -1.6, 2.6, 2.2)], [(-1.2, 0.4, 4.6, 3.4)], [(-4.4, 0.8, 2.2, 3), (1, -1.6, 2.6, 2)], [(3, 0, 2, 3), (-1.6, 1.8, 2.4, 1.8), (-5.4, -1, 1.4, 2)]]


def part(u, v, z, pose):
    """What of a cow is at (u ahead, v to its right, z up): 'body', 'head', 'leg', 'tail', or None. In px at 32 a tile."""
    if pose == 'lie':
        z += 2.6
    if -6.6 <= u <= 4.2 and 2.6 <= z <= 6.8:
        # long and boxy: square at the hips, wide in the barrel, narrower at the shoulder
        half = 2.4 if u < -4 else 2.6 if u < 1 else 2.1
        if u < -6 or u > 3.4:
            half -= 0.6
        if z > 6.2 or z < 3.4:
            half -= 0.7  # the back is flat, its edges round
        if abs(v) <= half + (0.5 if pose == 'lie' and z < 5 else 0):
            return 'body'
    if pose in ('graze', 'graze2'):
        side = 1 if pose == 'graze2' else 0  # the head turned a little
        if 4 < u <= 6.8 and abs(v - side * (u - 4) / 3) <= 1.1 and abs(z - (5.4 - (u - 4) * 1.4)) <= 1.2:
            return 'body'
        if 6.4 < u <= 9 and abs(v - side) <= (1.1 if u < 7.6 else 0.7) and 0 <= z <= 1.8:
            return 'head'
    else:
        if 4 < u <= 6.4 and abs(v) <= 1.1 and 4.4 <= z <= 6.6:
            return 'body'
        if 6.4 < u <= 9 and abs(v) <= (1.1 if u < 7.6 else 0.7) and 4.2 <= z <= 6.2:
            return 'head'
    if pose != 'lie' and 0 <= z < 2.6:
        step = {'walk': 1.1, 'walk2': -1.1}.get(pose, 0)
        for at, side, way in ((-5.2, 1.6, 1), (-5.2, -1.6, -1), (2.9, 1.5, -1), (2.9, -1.5, 1)):
            if abs(u - at - way * step) <= 0.6 and abs(v - side) <= 0.6:
                return 'leg'
    if -7.5 <= u < -6.5 and abs(v) <= 0.5 and 2.6 <= z <= 6:
        return 'tail'
    return None


PALE = [(3, 0, 1.6, 3), (-5.6, 0, 1.6, 3), (-0.6, 0, 1.5, 3), (9, 9, 1, 1)]  # 'plain': the one pale place, or none


def dark(u, v, animal, take='model'):
    if take == 'plain':
        a, b, p, q = PALE[animal % 4]
        return abs(u - a) > p or abs(v - b) > q
    return any(((u - a) / p) ** 2 + ((v - b) / q) ** 2 <= 1 for a, b, p, q in PATCHES[animal % 4])


def cow(take, pose, coat, animal, heading, F=24):
    """One cow at 32 px a tile, F x F px, standing on the middle of its frame; heading as dirFrame, or in between."""
    im = Image.new('RGBA', (F, F))
    a = heading * math.pi / 4
    fx, fy = math.sin(a), -math.cos(a)
    lift = {'above': 0.3, 'plain': 0.55}.get(take, 0.75)
    look = HOLSTEIN if coat == 0 else RED

    def at(X, Y, z):
        return part(X * fx + Y * fy, -X * fy + Y * fx, z, pose)
    px = im.load()
    for y in range(F):
        for x in range(F):
            X, Y0 = x + 0.5 - F / 2, y + 0.5 - F / 2 - 1
            for k in range(20, -1, -1):
                z = k / 2
                Y = Y0 + z * lift
                p = at(X, Y, z)
                if p is None:
                    continue
                if take != 'model' and p == 'leg':
                    continue
                u, v = X * fx + Y * fy, -X * fy + Y * fx
                top = at(X, Y, z + 0.5) is None
                face = 0 if top else 1 if at(X - 1, Y, z) is None else 2
                hair = look[1 if p == 'head' and (animal % 4 != 2 or take == 'plain') or p == 'body' and dark(u, v, animal, take) else 0]
                if p == 'leg' or p == 'tail':
                    c = hair[2]
                elif take == 'plain':
                    c = hair[0] if face == 0 else hair[2]
                else:
                    c = hair[face]
                px[x, y] = c + (255,)
                break
            else:  # its shadow, to the east
                if any(at(X - s, Y0, s * 1.6) for s in (0.6, 1.6, 2.6)):
                    px[x, y] = (0, 0, 0, 70)
    return im


def small(im):
    """The same cow at 16 px a tile: of every 2x2 the colour there is most of (dark before light), if half is cow."""
    o = Image.new('RGBA', (im.width // 2, im.height // 2))
    for y in range(o.height):
        for x in range(o.width):
            four = [im.getpixel((2 * x + i, 2 * y + j)) for j in (0, 1) for i in (0, 1)]
            solid = [p for p in four if p[3] == 255]
            if len(solid) >= 2:
                o.putpixel((x, y), max(sorted(set(solid)), key=solid.count))
            elif sum(1 for p in four if p[3]) >= 3:
                o.putpixel((x, y), (0, 0, 0, 70))
    return o


# a herd in a pasture of 6x3 tiles: pose, coat, animal, heading, x, y (px at 32 px a tile)
HERD = [('graze', 0, 0, 1.6, 34, 26), ('graze2', 0, 1, 2.4, 58, 38), ('graze', 1, 0, 5.7, 44, 58), ('lie', 0, 2, 6.3, 88, 24), ('lie', 1, 1, 2.2, 106, 34),
        ('graze', 0, 3, 7.2, 122, 62), ('graze2', 0, 2, 3.4, 96, 74), ('walk', 0, 1, 2, 150, 34), ('graze', 1, 2, 0.8, 164, 66), ('graze', 0, 0, 4.6, 138, 78),
        ('lie', 0, 3, 1.1, 28, 76), ('graze2', 0, 0, 6.4, 72, 70)]


def options():
    import land32 as L
    import scene as S
    import scene32 as R
    import things32 as H
    takes = [('1  AS THE VEHICLES', 'model'), ('2  FROM ABOVE', 'above'), ('3  DARK AND PLAIN', 'plain')]
    view = (276, 344, 276 + 246, 344 + 200)  # the cow barn, the track, the pasture
    old = S.scene('temperate', 'summer', stock=False)
    big_ = R.scene32(old, 'settled', stock=False)
    cw, ch = 246 * 2, 200 * 2
    out = Image.new('RGBA', (3 * cw + 2 * 8, 18 + 2 * (ch + 8) + 288), R.BG)
    words = []
    for i, (label, take) in enumerate(takes):
        x0 = i * (cw + 8)
        a, b = big_.copy(), old.copy()
        for pose, coat, animal, heading, x, y in sorted(HERD, key=lambda c: c[5]):
            pic = cow(take, pose, coat, animal, heading)
            a.alpha_composite(pic, (288 + x - 12, 448 + y - 12))
            b.alpha_composite(small(pic), ((288 + x - 12) // 2, (448 + y - 12) // 2))
        t = H.render('tractor', 2)
        a.alpha_composite(t, (440 - 36, 430 - 36))
        v = S.art('vehicles')
        b.alpha_composite(v.crop((2 * 32, 0, 3 * 32, 32)), (220 - 16, 215 - 16))
        out.paste(S.big(a.crop(view)), (x0, 18))
        out.paste(S.big(b.crop(tuple(n // 2 for n in view)), 4), (x0, 18 + ch + 8))
        close = Image.new('RGBA', (82, 48), LEAF + (255,))
        for n, (pose, coat, animal, heading) in enumerate((('graze', 0, 0, 2), ('walk', 1, 0, 6), ('lie', 0, 2, 5.4), ('stand', 0, 1, 3.6))):
            close.alpha_composite(cow(take, pose, coat, animal, heading), (n % 2 * 21, n // 2 * 22))
        close.alpha_composite(t, (42, 2), (16, 12, 56, 56))
        out.paste(S.big(close, 6), (x0, 18 + 2 * (ch + 8)))
        words.append((x0, 0, label))
    R.label(out, words).convert('RGB').save(os.path.join(HERE, 'cows_options.png'), optimize=True)


if __name__ == '__main__':
    options()

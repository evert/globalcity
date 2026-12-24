"""Cattle for both sizes, from one small model seen as the vehicles are: from above and a little to the side, so that the
broad back is what shows. Muted coats, no faces. A cow is 14 px long at 32 px a tile (a tractor 25), half that at 16.

Three takes on the look (cows_options.png):
  model  the vehicles' view and shading: the back, one flank, a little leg
  above  almost straight down: only backs, heads and shadows
  plain  between the two: whole animals of one dark colour, a Holstein with one pale place; two flat tones, no legs

The first is the one in use.

  python3 art/prototype/farm/herd.py           -> client/public/assets/farm/cows.png and farm32/cows.png: 8 headings
      across (dirFrame), 12x12 and 24x24 frames; six rows an animal (POSES), five animals: four Holsteins, a red-brown
  python3 art/prototype/farm/herd.py options   -> cows_options.png here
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
    """What of a cow is at (u ahead, v to its right, z up): 'body', 'neck', 'head', 'leg', 'tail', or None. In px at 32 a
    tile."""
    lying = pose == 'lie'
    if lying:
        z += 2.6
        # the legs folded under: a knee before the chest, a hock by the hip
        if z < 3.8 and (3.4 <= u <= 5.4 and abs(v + 1.2) <= 0.9 or -5.4 <= u <= -2.2 and 2.2 <= v <= 3.6):
            return 'leg'
    if -6.6 <= u <= 4.2 and 2.6 <= z <= 6.8:
        # long and boxy: square at the hips, wide in the barrel, narrower at the shoulder
        half = 2.4 if u < -4 else 2.6 if u < 1 else 2.1
        if u < -6 or u > 3.4:
            half -= 0.6
        if z > 6.2 or z < 3.4 and not lying:
            half -= 0.6  # the back is flat, its edges round
        if abs(v) <= half:
            return 'body'
    low = pose in ('graze', 'graze2')
    side = 1.2 if pose == 'graze2' else 0  # the head turned a little
    t = (u - 3.8) / 2.8  # along the neck
    at = side * max(0, t)
    if 0 <= t <= 1 and abs(v - at) <= 1.15 - 0.25 * t and abs(z - ((5.6 - 4 * t) if low else (5.6 + 0.6 * t))) <= 1.1:
        return 'neck'
    mid = 1.1 if low else 6
    if 6.3 < u <= 9.4 and abs(z - mid) <= 1:
        # a wedge: broad between the ears, narrow at the muzzle
        half = 1.25 if u < 7.6 else 0.85
        if abs(v - at) <= half or u <= 7.1 and abs(v - at) <= 1.9 and z > mid:
            return 'head'
    if not lying and 0 <= z < 2.8:
        step = {'walk': 1.2, 'walk2': -1.2}.get(pose, 0)
        for a, side, way in ((-5.4, 1.7, 1), (-5.4, -1.7, -1), (3, 1.5, -1), (3, -1.5, 1)):
            if abs(u - a - way * step) <= 0.75 and abs(v - side) <= 0.7:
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


def look_at(take, pose, coat, animal, fx, fy, X, Y0):
    """What is seen at a place (px from the middle of the frame, on the ground): a colour, 'shade', or None."""
    lift = {'above': 0.3, 'plain': 0.55}.get(take, 0.75)
    look = HOLSTEIN if coat == 0 else RED

    def at(X, Y, z):
        return part(X * fx + Y * fy, -X * fy + Y * fx, z, pose)
    for k in range(18, -1, -1):
        z = k / 2
        Y = Y0 + z * lift
        p = at(X, Y, z)
        if p is None or take != 'model' and p == 'leg':
            continue
        u, v = X * fx + Y * fy, -X * fy + Y * fx
        face = 0 if at(X, Y, z + 0.5) is None else 1 if at(X - 1, Y, z) is None else 2
        black = p == 'head' or p == 'body' and dark(u, v, animal, take) or p == 'neck' and dark(4, v, animal, take)
        hair = look[1 if black else 0]
        if p in ('leg', 'tail'):
            return look[0][2] if p == 'tail' or face == 2 or coat else look[0][1]
        if take == 'plain':
            return hair[0] if face == 0 else hair[2]
        if p == 'head' and coat:
            return hair[1] if face == 0 else hair[2]
        return hair[face]
    if any(at(X - s, Y0, s * 1.6) for s in (0.6, 1.6, 2.6)):
        return 'shade'
    return None


def cow(take, pose, coat, animal, heading, F=24, size=32):
    """One cow for art `size` px a tile, standing on the middle of its F x F frame; heading as dirFrame, or in between.
    Each pixel is what most of it shows, so that the outline is clean."""
    im = Image.new('RGBA', (F, F))
    a = heading * math.pi / 4
    fx, fy = math.sin(a), -math.cos(a)
    k = 32 / size
    n = 3 if size == 32 else 5
    for y in range(F):
        for x in range(F):
            seen = [look_at(take, pose, coat, animal, fx, fy, (x + (i + 0.5) / n - F / 2) * k, (y + (j + 0.5) / n - F / 2) * k - 1) for j in range(n) for i in range(n)]
            solid = [c for c in seen if c and c != 'shade']
            if len(solid) * 2 > n * n:
                im.putpixel((x, y), max(sorted(set(solid)), key=solid.count) + (255,))
            elif len(solid) + seen.count('shade') > n * n / 2:
                im.putpixel((x, y), (0, 0, 0, 70))
    return im


ANIMALS = [(0, 0), (0, 1), (0, 2), (0, 3), (1, 0)]


def sheet(size):
    F = size * 3 // 4
    o = Image.new('RGBA', (8 * F, len(ANIMALS) * len(POSES) * F))
    for r, (coat, animal) in enumerate(ANIMALS):
        for p, pose in enumerate(POSES):
            for i in range(8):
                o.paste(cow('model', pose, coat, animal, i, F, size), (i * F, (r * len(POSES) + p) * F))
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
            b.alpha_composite(cow(take, pose, coat, animal, heading, 12, 16), ((288 + x - 12) // 2, (448 + y - 12) // 2))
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
    if 'options' in sys.argv:
        options()
    else:
        sheet(16).save(os.path.join(OUT, 'cows.png'), optimize=True)
        sheet(32).save(os.path.join(OUT, '../farm32/cows.png'), optimize=True)

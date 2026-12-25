"""The Mars cargo and crew landers on Mars' map, in the oblique view as the buildings and the rockets are: they lean
up-right (Dec 25 2026; before, they stood upright), modelled in oblique.py. On see-through ground: the parked ones
(modules/modules.py) get their shadow there.

  crew   one blunt white hull like the crew rocket it comes on: a dark base, a door, a row of windows, a red stripe
  cargo  a square cargo bed on four round tanks and four legs, two engines under it, a container on the bed till it is
         unloaded
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _rk import *  # noqa: F401,F403,E402
from oblique import CREAM, DARKS, GLASS, GREY, REDS, angle, ball, box, lathe, legs, render, shadow  # noqa: E402
from PIL import Image  # noqa: E402

# Parked they fill 3x3 tiles (48x48), their middle on the ground at PARKED; the landing frames have room for the plume.
PARKED = (17, 31)
CELL = (64, 64)
ANCHOR = (31, 35)
# the engines' mouths, from the ground under the middle (px in the picture)
CREW_BELLS = [(2, -2)]
CARGO_BELLS = [(-1, -6), (6, 1)]


def crew_parts():
    def hull(p, n):
        a, z = angle(p), p[2]
        if abs(a - 45) < 14 and 9 <= z <= 13:
            return DARKS
        if 18.5 <= z <= 20.7 and any(abs(a - q) < 10 for q in (0, 45, 90)):
            return GLASS
        return DARKS if z < 8 else GREY if 13 <= z <= 14 else REDS if 24.5 <= z <= 25.5 else CREAM
    return legs(13, 8, 7) + [
        lathe([(2, 3.2), (6, 2)], DARKS),
        lathe([(5.5, 7.5), (7, 8.4), (17.5, 8), (23, 6.4), (26.5, 4.4), (28.5, 2.6), (29.6, 0.6)], hull)]


def cargo_parts(loaded):
    BED = 14                                 # the cargo bed's top

    def bed(p, n):
        x, y, z = p
        if n[2] > 0.6:                       # a white kerb, a grey bed with its tie-down points
            if max(abs(x), abs(y)) > 7:
                return WHITE
            return DARK if abs(abs(x) - 3.5) < 0.6 and abs(abs(y) - 3.5) < 0.6 else LIGHT
        return DARK if n[1] > 0.6 else ORANGE

    def frame(p, n):
        return MID if n[0] < -0.6 else DARK if n[1] > 0.6 else MID

    def tank(p, n):
        return GREY if abs(p[2] - 8.5) < 0.6 else CREAM

    def container(p, n):
        if n[2] > 0.6:
            return ORANGE if max(abs(p[0]), abs(p[1])) > 3.6 else LIGHT
        return SAND if n[1] > 0.6 else WHITE if abs(p[1]) < 1.2 else ORANGE
    k = 6.6
    parts = legs(14, 7, 10, 1.3) + [box(7, 7, 5, 11, frame, 3), box(8, 8, 11.5, BED, bed, 2)]
    parts += [ball((x * k, y * k, 8.5), 4.4, tank) for x in (-1, 1) for y in (-1, 1)]
    parts += [lathe([(1.5, 2.6), (5, 1.5)], DARKS, x, y) for x, y in ((-3.5, -3.5), (3.5, 3.5))]
    if loaded:
        parts.append(box(5.5, 5.5, BED, BED + 7, container))
    return parts


def parked(kind):
    """The lander standing on 48x48: its picture, {px: height}, its windows' px, its shadow's px."""
    parts = crew_parts() if kind == 'crew' else cargo_parts(False)
    return (*render(parts, (48, 48), PARKED), shadow(parts, (48, 48), PARKED))


def firing(parts, bells, f):
    """Its engines on, the exhaust along its axis (down-left), behind the lander."""
    im = new(*CELL)
    plume(im, [(ANCHOR[0] + x, ANCHOR[1] + y) for x, y in bells], 15 if f == 1 else 12, 1.8, 0.2, f, smoke=False)
    craft = render(parts, CELL, ANCHOR)[0]
    for y in range(CELL[1]):
        for x in range(CELL[0]):
            if craft.getpixel((x, y)) != KEY:
                im.putpixel((x, y), craft.getpixel((x, y)))
    return im


# the dust a landing throws up, on the ground under it (DUST_CELL cells; DUST_ANCHOR on the ground, under the
# engines): low clouds blown out either way, growing, then thinning as the engines stop
DUST_CELL = (56, 16)
DUST_ANCHOR = (28, 13)


def dust_frames():
    out = []
    for f, (reach, n, rmax) in enumerate(((7, 3, 2), (13, 4, 3), (19, 5, 4), (23, 5, 3))):
        im = new(*DUST_CELL)
        puffs = []
        for side in (-1, 1):
            for i in range(n):
                k = (i + 0.5) / n
                x = DUST_ANCHOR[0] + side * (2 + k * reach) + (rnd(i, f, side) % 3 - 1)
                r = max(1, round(rmax * (1 - k * 0.5)))
                y = DUST_ANCHOR[1] - r + 1 + (rnd(side, i, f) % 2)
                puffs.append((int(x), int(y), int(r)))
        puffs.sort(key=lambda p: p[1])
        for (cx, cy, r) in puffs:
            for y in range(cy - r, cy + r + 1):
                for x in range(cx - r, cx + r + 1):
                    if (x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.5 and y <= DUST_ANCHOR[1] + 1:
                        if f == 3 and rnd(x, y, 'thin') % 3 == 0:
                            continue
                        lit = (x - cx) + (y - cy) < -r * 0.6
                        px(im, x, y, LIGHT if lit else SAND)
        out.append(im)
    return out


def cargo_frames():
    full = cargo_parts(True)
    return [render(full, CELL, ANCHOR)[0], firing(full, CARGO_BELLS, 1), firing(full, CARGO_BELLS, 2),
            render(cargo_parts(False), CELL, ANCHOR)[0]]


def crew_frames():
    p = crew_parts()
    return [render(p, CELL, ANCHOR)[0], firing(p, CREW_BELLS, 1), firing(p, CREW_BELLS, 2)]


if __name__ == '__main__':
    for fn, fs in (('cargo', cargo_frames()), ('crew', crew_frames()), ('dust', dust_frames())):
        s = strip(fs)
        bg = Image.new('RGBA', s.size, (163, 101, 63, 255))
        bg.alpha_composite(s)
        zoom(bg, 6).save(os.path.join(SHEETS, f'lander_{fn}.png'))

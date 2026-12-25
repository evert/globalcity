"""The Mars-bound craft, side-on with the nose to the right (as the flight sheets start from), lit from above.

  marscargo-ship: the cargo lander packed in its aeroshell (a blunt 70-degree heat shield, a white backshell) on a
                  cruise stage with two solar wings. Frames: cruising; the aeroshell alone (cruise stage dropped
                  before entry); the aeroshell entering, the shock in front of its shield glowing (two frames); the
                  cruise stage alone, drifting off.
  marscrew-ship:  the transit ship: the crew lander docked at the front, its heat shield forward; the habitat; a
                  truss with two big solar wings; insulated methane/oxygen tanks; two engines. Frames: coasting,
                  firing (two), the lander alone (it parts from the ship to go down, heat shield first).

Every frame of one ship is the same size with the ship's middle at the same spot, so the parts line up.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _rk import *  # noqa: F401,F403,E402

ROWS4 = (WHITE, LIGHT, MID, DARK)


def hslice(im, x, cy, r, shades=ROWS4):
    """One column of a body lying along x: radius r about row cy, lit from above."""
    if r <= 0:
        return
    for y in range(int(math.floor(cy - r)), int(math.ceil(cy + r)) + 1):
        k = (y - cy) / (r + 0.5)
        if abs(k) > 1:
            continue
        px(im, x, y, shades[0] if k < -0.45 else shades[1] if k < 0.15 else shades[2] if k < 0.65 else shades[3])


def hbody(im, segs, cy):
    for x0, x1, r, shades in segs:
        for x in range(x0, x1 + 1):
            hslice(im, x, cy, r(x) if callable(r) else r, shades)


def wing(im, x0, x1, y0, y1):
    """A solar wing face-on: dark blue cells, a lighter grid, a light frame."""
    for y in range(min(y0, y1), max(y0, y1) + 1):
        for x in range(x0, x1 + 1):
            edge = x in (x0, x1) or y in (y0, y1)
            px(im, x, y, LIGHT if edge else WATER if (y - y0) % 3 == 0 else BLUE)


def jet(im, x, cy, L, rad0, grow, seed, dir=-1):
    """A rocket plume along the axis, out of the back (dir -1: to the left)."""
    plume(im, [(x, cy)], L, rad0, grow, seed, dx=dir, dy=0, smoke=False)


# ------------------------------------------------------------------------------------------------ the cargo ship
CARGO_SIZE = (32, 32)
CY = 15


def cargo_ship(cruise=True, shell=True, glow=0):
    im = new(*CARGO_SIZE)
    if glow:
        # the shock layer ahead of the heat shield, and the hot wake streaming back past the backshell
        for y in range(CY - 6, CY + 7):
            for x in range(23, 29):
                d = math.hypot((x - 22) * 1.6, y - CY)
                j = rnd(x, y, f'g{glow}') % 100 / 100
                if 5.2 < d + j * 1.2 < 8.6:
                    px(im, x, y, WHITE if d < 6.2 else YELLOW if d < 7.2 else ORANGE if d < 8 else RED)
        for y in (CY - 6, CY - 5, CY + 5, CY + 6):
            for x in range(12, 22):
                if rnd(x, y, f'w{glow}') % 100 < 45 - (21 - x) * 4:
                    px(im, x, y, ORANGE if rnd(x, y, 'wc') % 2 else RED)
    if cruise:
        hbody(im, [(11, 14, 3, (LIGHT, MID, DARK, BLACK))], CY)
        wing(im, 11, 14, CY - 14, CY - 4)
        wing(im, 11, 14, CY + 4, CY + 14)
        px(im, 10, CY, DARK)                     # its thruster
    if shell:
        # backshell: a cone from the cruise stage out to the shield's rim
        hbody(im, [(15, 21, lambda x: 2.5 + (x - 15) * 0.42, ROWS4)], CY)
        px(im, 17, CY - 2, DARK)                 # a vent on the backshell
        # heat shield: a shallow wide cone, brown-black
        hbody(im, [(22, 22, 5, (SAND, SAND, DARK, BLACK)), (23, 23, 4, (SAND, DARK, DARK, BLACK)),
                   (24, 24, 2, (DARK, DARK, BLACK, BLACK))], CY)
    return im


# ------------------------------------------------------------------------------------------------ the crew ship
CREW_SIZE = (72, 40)
CC = 20
CX = 12          # the ship is drawn 12 px in from the left, to leave room for its plume


def crew_ship(ship=True, lander=True, fire=0):
    out = new(*CREW_SIZE)
    if fire and ship:
        for cy in (CC - 2, CC + 2):
            jet(out, CX + 4, cy, 12 if fire == 1 else 10, 1.2, 0.3, fire + cy)
    im = new(CREW_SIZE[0] - CX, CREW_SIZE[1])
    if ship:
        # engines, thrust structure, the methane/oxygen tanks in orange foam, a truss, the habitat
        hbody(im, [(4, 5, lambda x: 1.2 + (5 - x) * 0.4, METAL_BODY)], CC - 2)
        hbody(im, [(4, 5, lambda x: 1.2 + (5 - x) * 0.4, METAL_BODY)], CC + 2)
        hbody(im, [(6, 8, 4, (MID, DARK, DARK, BLACK)),
                   (9, 20, 5, (ORANGE, ORANGE, SAND, DARK)), (14, 15, 5, (SAND, SAND, DARK, DARK)),
                   (21, 22, 3, (MID, DARK, DARK, BLACK))], CC)
        for x in range(23, 31):                  # the truss
            px(im, x, CC - 1, LIGHT if x % 2 else MID)
            px(im, x, CC, DARK)
            px(im, x, CC + 1, MID if x % 2 else DARK)
        wing(im, 24, 29, CC - 18, CC - 3)
        wing(im, 24, 29, CC + 3, CC + 18)
        hbody(im, [(31, 42, 5, ROWS4), (34, 34, 5, (LIGHT, MID, MID, DARK)), (39, 39, 5, (LIGHT, MID, MID, DARK))],
              CC)
        # radiators along the habitat (white panels edge-on, seen a little from above)
        for x in range(33, 41):
            px(im, x, CC - 6, WHITE)
            px(im, x, CC - 7, LIGHT)
    if lander:
        # the crew lander docked nose to the habitat (landers.py's blunt hull): its docking ring, the nose, the red
        # stripe, the hull with its windows, the dark base forward
        hbody(im, [(43, 43, 2, (MID, DARK, DARK, BLACK)),
                   (44, 47, lambda x: 2.5 + (x - 44) * 0.7, ROWS4), (46, 46, 4, (RED, RED, RED, DARK)),
                   (48, 53, 5, ROWS4), (54, 55, lambda x: 5 - (x - 54), (DARK, DARK, BLACK, BLACK))], CC)
        for y in (CC - 2, CC + 1):
            px(im, 49, y, BLACK)
    p = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if p[x, y] != KEY:
                out.putpixel((x + CX, y), p[x, y])
    return out


def frames(kind):
    if kind == 'marscargo':
        return [cargo_ship(), cargo_ship(cruise=False), cargo_ship(cruise=False, glow=1), cargo_ship(cruise=False, glow=2),
                cargo_ship(shell=False)]
    return [crew_ship(), crew_ship(fire=1), crew_ship(fire=2), crew_ship(ship=False)]


if __name__ == '__main__':
    from PIL import Image
    for k in ('marscargo', 'marscrew'):
        s = strip(frames(k))
        bg = Image.new('RGBA', s.size, (12, 14, 28, 255))
        bg.alpha_composite(s)
        zoom(bg, 8).save(os.path.join(SHEETS, 'mr', f'ship_{k}.png'))

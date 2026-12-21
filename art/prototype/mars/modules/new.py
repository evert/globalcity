"""New modules for the Mars base, drawn as the Moon's are (moonbase.py: the space helpers, the oblique view, on
see-through ground), with Mars dust over them (_mars.dust):

  mars_battery    3x2  battery bank: two rows of white battery cabinets with door seams, a yellow band, status
                       lights and roof fans; an inverter with its warning stripe at the east end; a cable run west
  mars_fuelplant  3x3  methane and oxygen plant: ice water piped in from the west, a white process hall with a
                       ribbed compressor on its roof, the reactor column with an orange band, a big orange methane
                       sphere and a white oxygen one (blue collar) on legs, a small flare stack burning
  mars_crate      1x1  a packed cargo crate a robot can carry: a white box with ribbed sides, orange straps and
                       a dark label plate (the game may tint it)

Night: windows and status lights glow, the flare flickers, beacons take turns (two frames; the crate one).
Run: python3 art/prototype/mars/modules/new.py
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _mars import *  # noqa: F401,F403,E402
from _mars import mb  # noqa: E402
import _civ  # noqa: E402

WIN, WARM_, BEAC = mb.WIN, mb.WARM_, mb.BEAC
LED = (120, 255, 120, 255)
FLAME = ((255, 236, 140, 255), (255, 170, 60, 255))


def battery():
    """A battery bank, 3x2: two rows of long white cabinets (the back row up-right of the front), each with door seams
    down its south face, a yellow band, a green status light per door and dark fan grilles on its roof; a squat
    inverter at the east end with a black and yellow stripe; a cable along the ground to the west."""
    im = canvas(3, 2)
    leds, H = [], 6
    # the cable out to the west, on the ground (drawn first: the cabinets stand over it)
    line(im, [(0, 27), (7, 27)], DARK); mb.deep(im, 1, 28); mb.deep(im, 4, 28)
    for (X, Y, W, D) in ((17, 2, 24, 6), (12, 13, 24, 6)):
        block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2))
        for u in range(W):
            px(im, *south_px(X, Y, W, D, H, 1, u, 1), YELLOW)
        for u in range(5, W - 1, 6):                       # the door seams
            for v in range(2, H): px(im, *south_px(X, Y, W, D, H, 1, u, v), DARK)
        for u in range(2, W - 1, 6):                       # a status light by each door
            p = south_px(X, Y, W, D, H, 1, u, 3); px(im, *p, GRASS); leds.append(p)
        for u in range(2, W - 3, 5):                       # roof fans: a dark grille, its hub
            rect(im, X + u, Y + 2, X + u + 2, Y + 3, DARK); px(im, X + u + 1, Y + 2, BLACK)
        line(im, [(X, Y), (X + W - 1, Y)], WHITE)
    # the inverter: a squat grey box with a warning stripe, a vent on top
    X, Y, W, D, h = 41, 15, 5, 5, 5
    block(im, X, Y, W, D, h, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
    for u in range(W):
        px(im, *south_px(X, Y, W, D, h, 1, u, 1), YELLOW if u % 2 == 0 else BLACK)
    rect(im, X + 1, Y + 1, X + 3, Y + 2, DARK)
    lamp = south_px(X, Y, W, D, h, 1, 2, 3); px(im, *lamp, RED)
    line(im, [(36, 23), (37, 23)], DARK)                   # bus bar to the front row
    mb.person(im, 2, 28)
    im = dust(im, 'bat', cover=0.6)
    odd = {p: LED for i, p in enumerate(leds) if i % 2}
    even = {p: LED for i, p in enumerate(leds) if i % 2 == 0}
    return im, [{**odd, **even, lamp: BEAC}, {**even}]


def ball(im, gx, gy, r, L, shades=(WHITE, LIGHT, MID, DARK)):
    """A sphere on two legs over the ground point (gx, gy), raised L px, its shadow to the east (moonbase.py
    fuelcell()'s). Returns its middle."""
    cx, cy = gx + L + r, gy - L - r
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse([cx - r + 2, cy - r + L + 3, cx + r + 2, cy + r + L + 1], fill=255)
    _civ.shade_mask(im, m)
    for dx in (-(r // 2), r // 2):
        top = cy + int(math.sqrt(r * r - dx * dx))
        line(im, [(cx + dx, top), (cx + dx - L - 1, top + L + 1)], DARK)
    sphere(im, cx, cy, r, shades=shades)
    return cx, cy


def fuelplant(flame=0):
    """The methane and oxygen plant, 3x3: ice water piped in from the west, split and joined with carbon dioxide from
    the air in the white process hall (a ribbed compressor on its roof, windows and a door south), the reactor column
    beside it, the gases piped to a big orange methane sphere and a white oxygen one, and a flare stack in the
    north-west corner burning off what's left."""
    im = canvas(3, 3)
    # the flare stack: a thin mast leaning up-right on a little foot, its flame at the top
    sx, sy, sh = 4, 24, 15
    for s in range(sh):
        px(im, sx + s, sy - s, LIGHT); px(im, sx + s + 1, sy - s, DARK)
    block(im, sx, sy - 1, 3, 2, 2, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(1, 1), edge=False)   # its foot
    mb.deep(im, sx + 1, sy + 1); mb.deep(im, sx + 2, sy + 1)
    tip = (sx + sh, sy - sh)
    fl = [(0, -1, YELLOW), (1, -2, ORANGE), (0, -2, YELLOW), (1, -3, RED)] if flame == 0 else \
         [(0, -1, YELLOW), (0, -2, ORANGE), (1, -2, YELLOW), (2, -3, ORANGE)]
    for (dx, dy, c) in fl: px(im, tip[0] + dx, tip[1] + dy, c)
    # ice water in from the west: a pipe on sleepers, a blue collar
    for x in range(0, 11):
        px(im, x, 41, LIGHT); px(im, x, 42, MID)
        if x % 4 == 1: mb.deep(im, x, 43)
    px(im, 3, 41, WATER); px(im, 3, 42, BLUE)
    # the process hall
    X, Y, W, D, H = 15, 24, 16, 10, 7
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 3))
    for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, 1), ORANGE)
    wins = [south_px(X, Y, W, D, H, 1, u, 3) for u in (8, 10, 12)]
    for p in wins: px(im, *p, BLACK)
    door = south_px(X, Y, W, D, H, 1, 3, 3)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 3, DARK)
    for v in range(2, 6): px(im, *west_px(X, Y, W, D, H, 1, 4, v), MID)   # (a seam down the west wall)
    # on the roof: the compressor, a grey box ribbed with fins, and an intake for the Martian air
    cx0, cy0 = X + 3, Y + 2
    block(im, cx0, cy0, 8, 4, 3, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(1, 1), edge=False)
    for u in range(0, 8, 2): line(im, [(cx0 + u, cy0), (cx0 + u, cy0 + 3)], DARK)
    cylinder(im, X + 13, Y + 5, 1, 3, top=BLACK, rim=LIGHT, shadow=1)
    # the reactor column north-east of the hall: white, an orange band, a dark top
    RX, RY, R = 35, 27, 4
    cylinder(im, RX, RY, R, 4, top=None, rim=WHITE, shadow=4)
    cylinder(im, RX, RY, R, 1, top=None, lift=4, body=(ORANGE, ORANGE, SAND, DARK), shadow=0)
    cylinder(im, RX, RY, R, 3, top=LIGHT, rim=WHITE, lift=6, shadow=0)
    line(im, [(X + W, Y + 4), (RX - 2, Y + 4)], LIGHT)                   # hall to the column
    # the spheres south-east: methane (orange foam, as the cargo rocket's tanks) and oxygen (white, blue collar)
    line(im, [(30, 36), (30, 40)], LIGHT); line(im, [(31, 36), (31, 40)], MID)
    line(im, [(22, 36), (22, 42)], LIGHT); px(im, 22, 40, BLUE)
    line(im, [(31, 38), (35, 38)], LIGHT); px(im, 34, 38, ORANGE)
    ball(im, 20, 46, 3, 2)                                               # oxygen
    ball(im, 31, 46, 6, 2, shades=(ORANGE, ORANGE, SAND, DARK))        # methane
    top = mb.beacon_mast(im, 44, 46, 9, top=RED)
    mb.person(im, 9, 44)
    im = dust(im, 'fuel', cover=0.58)
    lit = {p: WIN for p in wins}
    lit[(door[0], door[1] + 1)] = WARM_
    fl_lit = {(tip[0] + dx, tip[1] + dy): FLAME[0] if c == YELLOW else FLAME[1] for (dx, dy, c) in fl}
    return im, lit, fl_lit, top


def fuelplant_night():
    im, lit, fl0, top = fuelplant(0)
    _, _, fl1, _ = fuelplant(1)
    return im, [{**lit, **fl0, top: BEAC}, {**lit, **fl1}]


def crate():
    """A packed cargo crate, 1x1: a white box (the lid light, the lit west side white, the south side mid) ribbed
    along its south side, two orange straps over the lid and down the sides, a dark label plate on the west."""
    im = canvas(1, 1)
    X, Y, W, D, H = 7, 3, 8, 6, 5
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 1), base_line=DARK)
    for u in range(1, W - 1, 2):
        for v in range(1, H): px(im, *south_px(X, Y, W, D, H, 1, u, v), LIGHT)
    for u in (2, 5):                                       # the straps: over the lid, down the south side
        line(im, [(X + u, Y), (X + u, Y + D - 1)], ORANGE)
        for v in range(H): px(im, *south_px(X, Y, W, D, H, 1, u, v), ORANGE)
    for u in (2, 3):                                       # the label plate on the west side
        for v in (2, 3): px(im, *west_px(X, Y, W, D, H, 1, u, v), DARK)
    lamp = (X + W - 1, Y)                                  # a tag light on the lid's far corner
    px(im, *lamp, GRASS)
    return dust(im, 'crate', foot=1, cover=0.75), [{lamp: LED}]


if __name__ == '__main__':
    for slug, w, h, fn in (('battery', 3, 2, battery), ('fuelplant', 3, 3, fuelplant_night), ('crate', 1, 1, crate)):
        im, night = fn()
        out = save_mars(im, slug, w, h, night)
        print('mars_' + slug, out.size, len(night), 'night frames')

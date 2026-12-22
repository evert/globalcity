"""New modules for the Mars base, drawn as the Moon's are (moonbase.py: the space helpers, the oblique view, on
see-through ground), with Mars dust over them (_mars.dust: in the feet, on the roofs and lids):

  mars_battery    3x2  battery bank: two rows of white battery cabinets with door seams, a yellow band, status
                       lights and roof fans; an inverter with its warning stripe at the east end; a cable run west
  mars_fuelplant  3x3  methane and oxygen plant: ice water piped in from the west, a white process hall with a
                       ribbed compressor on its roof, the reactor column with an orange band, a big orange methane
                       sphere and a white oxygen one (blue collar) on legs, a small flare stack burning
  mars_store      2x2  dry store for solids (food): a low insulated shed, its roof quilted in padded panels, a
                       roll-up door in the south face, a vent on the roof, a food crate by the door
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
from _mars import mb, tops  # noqa: E402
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


def vessel(im, gx, gy, r, h, band=None, cap=LIGHT):
    """An upright process vessel standing at ground (gx, gy): white, its layers band[0]..band[1] orange all the way
    round (so the band shows as a stripe across the leaning body), a lid of colour `cap`."""
    b0, b1 = band or (h + 1, h + 1)
    cylinder(im, gx, gy, r, b0 - 1, top=None, rim=WHITE, shadow=h // 2 + 2)
    if band:
        cylinder(im, gx, gy, r, b1 - b0, top=None, lift=b0, body=(ORANGE, ORANGE, ORANGE, SAND), shadow=0)
    if b1 < h:
        cylinder(im, gx, gy, r, h - b1 - 1, top=cap, rim=WHITE, lift=b1 + 1, shadow=0)


def rack(im, pts, h):
    """A pipe on a rack: two pipes side by side raised h px over the ground line pts (light over mid), a leg every
    fourth px, their shadow on the ground to the east."""
    (a, b), (c, d) = pts
    n = max(abs(c - a), abs(d - b))
    for k in range(n + 1):
        x, y = a + (c - a) * k // n, b + (d - b) * k // n
        mb.deep(im, x + 2, y + 1)
        if k % 4 == 0: line(im, [(x, y), (x + h - 1, y - h + 1)], DARK)
        px(im, x + h, y - h, LIGHT); px(im, x + h, y - h + 1, MID)


def fuelplant(flame=0):
    """The methane and oxygen plant, 3x3: ice water piped in from the west, split and joined with carbon dioxide from
    the air in the white process hall (a ribbed compressor on its roof, windows and a door south), the reactor and
    separator vessels beside it on pipe racks, the gases piped to a big orange methane sphere and a white oxygen one, and a flare stack in the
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
    # ice water in from the west: a pipe on sleepers into the hall's west wall, a blue collar
    for x in range(0, 7):
        px(im, x, 33, LIGHT); px(im, x, 34, MID)
        if x % 4 == 1: mb.deep(im, x, 35)
    px(im, 2, 33, WATER); px(im, 2, 34, BLUE)
    # the process hall
    X, Y, W, D, H = 12, 22, 13, 9, 6
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 3))
    for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, 1), ORANGE)
    wins = [south_px(X, Y, W, D, H, 1, u, 3) for u in (7, 9, 11)]
    for p in wins: px(im, *p, BLACK)
    door = south_px(X, Y, W, D, H, 1, 3, 2)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 3, DARK)
    # on the roof: the compressor, a grey box ribbed with fins, and an intake for the Martian air
    cx0, cy0 = X + 2, Y + 2
    block(im, cx0, cy0, 7, 4, 3, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(1, 1), edge=False)
    for u in range(0, 7, 2): line(im, [(cx0 + u, cy0), (cx0 + u, cy0 + 3)], DARK)
    cylinder(im, X + 11, Y + 4, 1, 3, top=BLACK, rim=LIGHT, shadow=1)
    # the process kit east of the hall: the reactor (a wide white vessel, an orange band round its middle, a relief
    # valve on its lid) on a pipe rack from the hall, and the separator (a smaller vessel, a dark lid) in front of it
    rack(im, [(25, 28), (28, 27)], 3)
    vessel(im, 31, 24, 4, 9, band=(4, 5), cap=LIGHT)
    line(im, [(41, 14), (42, 13)], DARK); px(im, 43, 12, RED)
    rack(im, [(33, 29), (37, 29)], 2)
    vessel(im, 38, 30, 3, 5, cap=MID)
    # the spheres: methane (orange foam, as the cargo rocket's tanks) south-east, oxygen (white, blue collar) south
    line(im, [(20, 37), (20, 41)], LIGHT); line(im, [(21, 37), (21, 41)], MID); px(im, 20, 39, BLUE)
    line(im, [(29, 30), (29, 36)], LIGHT); line(im, [(30, 30), (30, 36)], MID); px(im, 29, 33, ORANGE)
    ball(im, 18, 46, 3, 2)                                               # oxygen
    ball(im, 30, 46, 6, 2, shades=(ORANGE, ORANGE, SAND, DARK))         # methane
    mb.person(im, 8, 40)
    top = tip
    lit = {p: WIN for p in wins}
    lit[(door[0], door[1] + 1)] = WARM_
    fl_lit = {(tip[0] + dx, tip[1] + dy): FLAME[0] if c == YELLOW else FLAME[1] for (dx, dy, c) in fl}
    return im, lit, fl_lit, top


def fuelplant_night():
    im, lit, fl0, top = fuelplant(0)
    _, _, fl1, _ = fuelplant(1)
    return im, [{**lit, **fl0}, {**lit, **fl1}]


def store():
    """A dry store, 2x2: a low white shed, its roof quilted in padded insulation panels (mid seams, a light cross in
    each), a roll-up door in the south face (dark slats, a yellow kick strip), a small vent on the roof; a wooden food
    crate by the door, as the supply canisters' (moonbase.py crate()). No lights: it needs no power."""
    im = canvas(2, 2)
    X, Y, W, D, H = 13, 5, 16, 10, 7
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 2))
    # the quilting: seams every 5 px across the roof, one along it
    for u in range(4, W - 1, 5): line(im, [(X + u, Y + 1), (X + u, Y + D - 2)], MID)
    line(im, [(X + 1, Y + D // 2), (X + W - 2, Y + D // 2)], MID)
    line(im, [(X, Y), (X + W - 1, Y)], WHITE)
    # the walls' panel seams, as on the roof
    for u in range(4, W - 1, 5):
        if not 2 <= u <= 8:
            for v in range(1, H): px(im, *south_px(X, Y, W, D, H, 1, u, v), LIGHT)
    for v in range(1, H): px(im, *west_px(X, Y, W, D, H, 1, D // 2, v), LIGHT)
    # the roll-up door: dark slats, a yellow kick strip at its foot
    for u in range(2, 9):
        for v in range(1, H):
            px(im, *south_px(X, Y, W, D, H, 1, u, v), YELLOW if v == H - 1 else DARK if v % 2 else BLACK)
    # a vent on the roof: a little grey box, a dark grille
    block(im, X + 11, Y + 1, 3, 2, 2, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(1, 1), edge=False)
    px(im, X + 12, Y + 1, DARK)

    # a food crate by the door (the supply canister's: moonbase.py crate()): the lid sand, the west side dirt, the
    # south side slatted, planks on the lid
    x, y, w, d, h = 21, 23, 8, 4, 4
    block(im, x, y, w, d, h, roof=SAND, west=DIRT, south=SAND, skew=1, sh=(2, 1), edge=False, base_line=DARK)
    for v in range(h - 1):
        for u in range(w): px(im, *south_px(x, y, w, d, h, 1, u, v), SAND if v % 2 else DARK)
    for u in range(d): px(im, *west_px(x, y, w, d, h, 1, u, 2), SAND)
    for u in (2, 5): line(im, [(x + u, y), (x + u, y + d - 1)], DARK)
    line(im, [(x, y), (x + w - 1, y)], DIRT); line(im, [(x, y), (x, y + d - 1)], DIRT)
    return im, None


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
    return im, [{lamp: LED}]


if __name__ == '__main__':
    for slug, w, h, fn, foot in (('battery', 3, 2, battery, 2), ('fuelplant', 3, 3, fuelplant_night, 2),
                                 ('crate', 1, 1, crate, 1), ('store', 2, 2, store, 2)):
        with tops(globals()) as found:
            im, night = fn()
        out = save_mars(dust(im, slug, foot=foot, tops=found), slug, w, h, night)
        print('mars_' + slug, out.size, len(night or ()), 'night frames')

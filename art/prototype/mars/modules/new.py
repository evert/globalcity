"""New modules for the Mars base, drawn as the Moon's are (moonbase.py: the space helpers, the oblique view, on
see-through ground), with Mars dust over them (_mars.dust: in the feet, on the roofs and lids):

  mars_battery    3x2  battery bank: two rows of white battery cabinets with door seams, a yellow band, status
                       lights and roof fans; an inverter with its warning stripe at the east end; a cable run west.
                       At work (-charging, -discharging) its doors light up blue one by one, or yellow and go out
  mars_fuelplant  3x3  methane and oxygen plant: ice water piped in from the west, a white process hall with a
                       ribbed compressor on its roof, the reactor column with an orange band, a big orange methane
                       sphere and a white oxygen one (blue collar) on legs, a small flare stack burning
  mars_store      2x2  dry store for solids (food): a low insulated shed, its roof quilted in padded panels, a
                       roll-up door in the south face, a vent on the roof, a food crate by the door
  mars_workshop   4x4  workshop: a long white hall with a saw-tooth glass roof and a wide open door, a welding arm inside;
                       in its yard an orange gantry crane over steel plates and a rack of glass. At work (-work, eight
                       frames) the crane carries a plate to and fro and the arm welds
  mars_canister_steel, _glass  1x1  supply crates: strapped plates on a pallet; sheets on edge in a wooden frame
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


def battery(makes=None, f=0):
    """A battery bank, 3x2: two rows of long white cabinets (the back row up-right of the front), each with door seams
    down its south face, a yellow band, a green status light per door and dark fan grilles on its roof; a squat
    inverter at the east end with a black and yellow stripe; a cable along the ground to the west. At work, frame f of
    BATTERY_FRAMES: each door's status light is a lit panel, 'charging' blue (the band too), one door more a frame from the cable's
    end till the row is full; 'discharging' yellow, one door less a frame, the far end first."""
    im = canvas(3, 2)
    leds, H = [], 6
    panels = {}
    on = 0 if not makes else f + 1 if makes == 'charging' else BATTERY_FRAMES - f
    # the cable out to the west, on the ground (drawn first: the cabinets stand over it)
    line(im, [(0, 27), (7, 27)], DARK); mb.deep(im, 1, 28); mb.deep(im, 4, 28)
    for (X, Y, W, D) in ((17, 2, 24, 6), (12, 13, 24, 6)):
        block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2))
        for u in range(W):
            px(im, *south_px(X, Y, W, D, H, 1, u, 1), WATER if makes == 'charging' else YELLOW)
        for u in range(5, W - 1, 6):                       # the door seams
            for v in range(2, H): px(im, *south_px(X, Y, W, D, H, 1, u, v), DARK)
        for u in range(2, W - 1, 6):                       # a status light by each door
            p = south_px(X, Y, W, D, H, 1, u, 3); px(im, *p, GRASS); leds.append(p)
        for k, u in enumerate(range(1, W - 1, 6) if makes else ()):   # (at work: the door a panel, lit or out)
            for du in range(4):
                for v in range(2, H - 1):
                    q = south_px(X, Y, W, D, H, 1, u + du, v)
                    if k >= on: px(im, *q, BLACK); continue
                    blue, top = makes == 'charging', v == 2
                    px(im, *q, WATER if blue else WHITE if top else YELLOW)
                    panels[q] = ((190, 225, 255, 255) if top else (110, 170, 255, 255)) if blue else (255, 245, 180, 255) if top else (255, 215, 80, 255)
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
    if makes: return im, [{**panels, lamp: BEAC}]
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


BATTERY_FRAMES = 4                                         # (a door each)


def battery_looks():
    """The battery at work: mars_battery-<makes>.png and its night lights, BATTERY_FRAMES each side by side
    (client/src/custom.ts MAKING_LOOKS)."""
    for makes in ('charging', 'discharging'):
        day, dark = (Image.new('RGBA', (48 * BATTERY_FRAMES, 32), (0, 0, 0, 0)) for _ in range(2))
        for f in range(BATTERY_FRAMES):
            with tops(globals()) as t: im, (lit,) = battery(makes, f)
            day.paste(finish(dust(im, 'battery', foot=2, tops=t, keep=set(lit))), (48 * f, 0))
            for q, c in lit.items(): dark.putpixel((48 * f + q[0], q[1]), c)
        for d in (HERE, BUILDINGS):
            day.save(os.path.join(d, f'mars_battery-{makes}.png'))
            dark.save(os.path.join(d, f'mars_battery-{makes}-night.png'))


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


# the yard, on the ground: (x0, y0, x1, y1); where the trolley's load goes (its west edge): over the steel, and before
# the door
YARD = (1, 31, 61, 61)
AT_STEEL, AT_DOOR = 9, 33
SHOP_FRAMES = 64


def trolley(f):
    """Where the gantry's trolley has its load on frame `f`, and how high (None: its hook empty): it picks a plate off the
    steel, carries it to the door, a px a frame, sets it down and goes back."""
    n, run = 8, AT_DOOR - AT_STEEL
    if f < n: return AT_STEEL, f // 2                      # up off the stack
    f -= n
    if f < run: return AT_STEEL + f, 3
    f -= run
    if f < n: return AT_DOOR, 3 - f // 2                   # down by the door
    return AT_DOOR - (f - n), None


def workshop(f=None):
    """The workshop, 4x4: a long white hall, its roof three saw teeth of glass, a yellow band and a wide open door in its
    south face with a bench inside; before it a paved yard: a stack of steel plates, a rack of glass, a pallet by the
    door, and a gantry over them from end to end. `f` 0..63: at work, its trolley carrying a plate from the steel to the
    door and going back, a weld glowing on the bench."""
    im = canvas(4, 4)
    X, Y, W, D, H = 19, 3, 40, 16, 13
    # the yard: concrete slabs, their joints, a dark south edge; a drain by the hall
    x0, y0, x1, y1 = YARD
    rect(im, x0, y0, x1, y1, MID)
    for x in (x0 + 20, x0 + 40): line(im, [(x, y0), (x, y1)], DARK)
    line(im, [(x0, 50), (x1, 50)], DARK)
    line(im, [(x0, y0), (x1, y0)], LIGHT); line(im, [(x0, y0), (x0, y1)], LIGHT)
    line(im, [(x0, y1), (x1, y1)], BLACK); line(im, [(x1, y0 + 1), (x1, y1)], DARK)
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 3))
    # the roof's saw teeth: a strip of glass, its white ridge, a dark gutter
    teeth = []
    for v in (2, 7, 12):
        line(im, [(X + 2, Y + v - 1), (X + W - 3, Y + v - 1)], WHITE)
        for u in range(2, W - 2):
            for k in (0, 1):
                c = LIGHT if u % 6 == 1 else WATER if (u + v + k) % 12 in (3, 4) else BLACK if k else DARK
                px(im, X + u, Y + v + k, c)
                if c != LIGHT: teeth.append((X + u, Y + v + k))
        line(im, [(X + 2, Y + v + 2), (X + W - 3, Y + v + 2)], DARK)
    line(im, [(X, Y), (X + W - 1, Y)], WHITE)
    # the south face: panel seams, a yellow band under the eaves, windows east of the door
    for u in range(4, W, 5):
        for v in range(1, H): px(im, *south_px(X, Y, W, D, H, 1, u, v), LIGHT)
    for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, 1), YELLOW)
    wins = [south_px(X, Y, W, D, H, 1, u, v) for u in (30, 31, 34, 35) for v in (4, 5)]
    for q in wins: px(im, *q, BLACK)
    for v in range(1, H, 4): line(im, [west_px(X, Y, W, D, H, 1, 1, v), west_px(X, Y, W, D, H, 1, D - 2, v)], LIGHT)
    # the door: black inside, a white frame, its floor; a bench at the back, a plate on it
    inside = []
    q = lambda u, v: south_px(X, Y, W, D, H, 1, u, v)
    for u in range(7, 26):
        for v in range(3, H):
            if v == 3 or u in (7, 25): px(im, *q(u, v), WHITE)
            else:
                px(im, *q(u, v), DARK if v >= H - 2 else BLACK)
                inside.append(q(u, v))
    for u in range(12, 21): px(im, *q(u, 9), LIGHT); px(im, *q(u, 10), MID)
    # the weld: a glow on the bench, breathing
    if f is not None:
        big = f // 8 % 2
        ax, ay = q(16, 8)
        for dy in range(-3, 2):
            for dx in range(-4, 5):
                d = max(abs(dx), abs(dy) * 1.6) + min(abs(dx), abs(dy)) * .5
                if (ax + dx, ay + dy) not in inside: continue
                if d < 1.4: px(im, ax + dx, ay + dy, WHITE)
                elif d < 2.4 + big * .5: px(im, ax + dx, ay + dy, YELLOW)
                elif d < 3.4 + big and (dx + dy) % 2 == 0: px(im, ax + dx, ay + dy, ORANGE)
    # an extractor on the roof's west end
    cylinder(im, X + 4, Y + 1, 2, 4, top=DARK, rim=LIGHT, shadow=2)
    # the steel: plates in a stack, each edge white over dark; the pallet by the door with a few
    def plates(x, y, w, d, n):
        block(im, x + n * 2, y - n * 2, w, d, n * 2, roof=LIGHT, west=WHITE, south=DARK, skew=1, sh=(2, 1), base_line=BLACK)
        for k in range(n):
            for u in range(w): px(im, *south_px(x + n * 2, y - n * 2, w, d, n * 2, 1, u, k * 2), WHITE)
        line(im, [(x + n * 2, y - n * 2), (x + n * 2 + w - 1, y - n * 2)], WHITE)
    plates(4, 53, 11, 5, 3)
    plates(31, 49, 11, 5, 1)
    # the glass: panes on edge in a rack
    gx, gy, gw, gd, gh = 49, 48, 11, 6, 6
    block(im, gx, gy, gw, gd, gh, roof=WATER, west=LIGHT, south=WATER, skew=1, sh=(2, 1), base_line=BLACK)
    for k in range(0, gd, 2): line(im, [(gx, gy + k), (gx + gw - 1, gy + k)], WHITE)
    for u in (0, gw - 1):
        for v in range(gh): px(im, *south_px(gx, gy, gw, gd, gh, 1, u, v), DARK)
    for (u, v) in ((3, 4), (4, 3), (5, 2), (8, 3), (9, 2)): px(im, *south_px(gx, gy, gw, gd, gh, 1, u, v), WHITE)
    stacks = {(x, y) for x in range(3, 62) for y in range(46, 60)}
    # the gantry: a thick leg at each end, the beam from one to the other, its shadow on the slabs
    bx, by, bw, h = 11, 34, 48, 9
    for x in range(bx - h + 3, bx + bw - h):
        for y in (47, 48):
            if im.getpixel((x, y))[:3] == MID: px(im, x, y, DARK)
    for lx in (bx, bx + bw - 6):
        for k in range(h):
            for i in range(5): px(im, lx - k - 3 + i, by + 6 + k, WHITE if i == 0 else DARK if i > 3 else LIGHT)
        rect(im, lx - h - 3, by + 6 + h, lx - h + 3, by + 7 + h, BLACK)
    block(im, bx, by, bw, 3, 3, roof=WHITE, west=WHITE, south=LIGHT, skew=1, base_line=BLACK)
    for u in range(3, bw, 6): px(im, *south_px(bx, by, bw, 3, 3, 1, u, 1), MID)
    # its trolley, the plate on its hook
    at, load = (AT_STEEL, None) if f is None else trolley(f)
    tx = at + 9
    low = 2 if load is None else 6 - load
    for k in range(low):
        for d in (0, 5): px(im, tx + d - k - 1, by + 6 + k, BLACK)
    if load is None: rect(im, tx - low - 2, by + 6 + low, tx + 6 - low, by + 6 + low, DARK)
    else:
        lx, ly = at + load, 45 - load
        rect(im, lx, ly, lx + 11, ly + 3, LIGHT); line(im, [(lx, ly), (lx + 11, ly)], WHITE)
        line(im, [(lx, ly), (lx, ly + 3)], WHITE); line(im, [(lx - 1, ly + 4), (lx + 10, ly + 4)], BLACK)
    block(im, tx, by - 1, 8, 4, 4, roof=ORANGE, west=WHITE, south=DARK, skew=1, base_line=BLACK)
    workshop.keep = stacks | {(x, y) for x in range(0, 62) for y in range(by - 1, 53)}
    lit = {p_: WARM_ if (p_[0] + p_[1]) % 2 else WIN for p_ in inside if im.getpixel(p_)[:3] in (BLACK, DARK)}
    lit.update({p_: WIN for p_ in wins})
    lit.update({p_: WARM_ for p_ in teeth if im.getpixel(p_)[:3] in (WATER, DARK, BLACK)})
    lamp = (X + W - 1, Y)
    px(im, *lamp, RED)
    return im, [{**lit, lamp: BEAC}, lit]


# The workshop's small loader, one tile, upright as the rovers are: from the side facing east (west: mirrored), from
# behind (north) and from the front (south); the rows a steel plate on its forks covers. Shadow: s.
LOADER = (16, 13)
SIDE = ('...LLLL.........', '...LKKL.D.......', '...LKKL.D.......', 'OOOLKKLOD.......', 'OOOOOOOOD.......', 'ODDOOOODD.......',
        'DDDDDDDDDDDDDDD.', 'KMMK.KMMKssssss.', '.KKsssKKsssss...')
SIDE_PLATE = {4: (9, 'WWWWWW'), 5: (9, 'LLLLLL')}
BACK = ('....LLLLL.......', '....LKKKL.......', '....LLLLL.......', '...OOOOOOO......', '..KOOOOOOOK.....', '..KODDDDDOK.....',
        '..KDDDDDDDKs....', '..KK.....KKs....', '....ssssssss....')
BACK_PLATE = {-1: (2, 'WWWWWWWWW')}
FRONT = ('....LLLLL.......', '....LKKKL.......', '....LKKKL.......', '...OOOOOOO......', '..KOOOOOOOK.....', '..KDDDDDDDK.....',
         '..KKD...DKKs....', '....D...Dss.....', '....D...Dss.....')
FRONT_PLATE = {6: (2, 'WWWWWWWWW'), 7: (2, 'LLLLLLLLL')}


def loader(d, loaded):
    """The loader facing `d` (0 north, 1 east, 2 south, 3 west), empty or with a plate."""
    rows, plate = ((BACK, BACK_PLATE), (SIDE, SIDE_PLATE), (FRONT, FRONT_PLATE), (SIDE, SIDE_PLATE))[d]
    im = Image.new('RGBA', LOADER, (0, 0, 0, 0))
    of = {'W': WHITE, 'L': LIGHT, 'M': MID, 'D': DARK, 'K': BLACK, 'O': ORANGE}
    put = lambda x, y, c: im.putpixel((x, y + 2), (0, 0, 0, 77) if c == 's' else of[c] + (255,))
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c != '.': put(x, y, c)
    for y, (x0, row) in (plate.items() if loaded else ()):
        for x, c in enumerate(row): put(x0 + x, y, c)
    return im.transpose(Image.FLIP_LEFT_RIGHT) if d == 3 else im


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


def canister_steel():
    """A supply crate of steel, 1x1: plates stacked on a dark pallet, two orange straps over them."""
    im = canvas(1, 1)
    X, Y, W, D, H = 6, 4, 9, 6, 5
    block(im, X, Y, W, D, H, roof=LIGHT, west=MID, south=MID, skew=1, sh=(2, 1), edge=False, base_line=BLACK)
    for v in range(H - 1):                                 # the plates' edges, one light, one dark
        for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, v), DARK if v % 2 else MID)
        for u in range(D): px(im, *west_px(X, Y, W, D, H, 1, u, v), MID if v % 2 else LIGHT)
    line(im, [(X, Y), (X + W - 1, Y)], WHITE); line(im, [(X, Y), (X, Y + D - 1)], WHITE)
    for u in (2, 6):                                       # the straps
        line(im, [(X + u, Y), (X + u, Y + D - 1)], ORANGE)
        for v in range(H - 1): px(im, *south_px(X, Y, W, D, H, 1, u, v), ORANGE)
    return im, None


def canister_glass():
    """A supply crate of glass, 1x1: a wooden frame, open at the top, sheets standing on edge in it."""
    im = canvas(1, 1)
    X, Y, W, D, H = 6, 4, 9, 6, 5
    block(im, X, Y, W, D, H, roof=SAND, west=DIRT, south=SAND, skew=1, sh=(2, 1), edge=False, base_line=DARK)
    for u in range(1, W - 1):                              # the sheets' top edges, a dark gap between
        for d in range(1, D - 1): px(im, X + u, Y + d, (WHITE if u < 3 else WATER) if u % 2 else DARK)
    for u in range(1, W - 1):                              # the glass seen through the south side's slats
        for v in (1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, v), DARK if u == 4 else WATER)
    line(im, [(X, Y), (X + W - 1, Y)], DIRT); line(im, [(X, Y), (X, Y + D - 1)], DIRT)
    return im, None


if __name__ == '__main__':
    for slug, w, h, fn, foot in (('battery', 3, 2, battery, 2), ('fuelplant', 3, 3, fuelplant_night, 2),
                                 ('crate', 1, 1, crate, 1), ('store', 2, 2, store, 2),
                                 ('canister_steel', 1, 1, canister_steel, 1), ('canister_glass', 1, 1, canister_glass, 1),
                                 ('workshop', 4, 4, workshop, 2)):
        with tops(globals()) as found:
            im, night = fn()
        work = []
        for f in range(SHOP_FRAMES if slug == 'workshop' else 0):
            with tops(globals()) as t:
                fim, _ = fn(f)
            work.append(dust(fim, slug, foot=foot, tops=t, keep=fn.keep))
        out = save_mars(dust(im, slug, foot=foot, tops=found, keep=getattr(fn, 'keep', ())), slug, w, h, night, work)
        print('mars_' + slug, out.size, len(night or ()), 'night frames')
    battery_looks()
    strip = Image.new('RGBA', (LOADER[0] * 8, LOADER[1]), (0, 0, 0, 0))
    for d in range(4):
        for k in (0, 1): strip.paste(loader(d, k == 1), ((d * 2 + k) * LOADER[0], 0))
    for at in (HERE, BUILDINGS): strip.save(os.path.join(at, 'mars_loader.png'))

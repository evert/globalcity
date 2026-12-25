"""Moon base modules (lunar missions, see the plan artifact): the modules, a solar array and the
track tiles, on see-through ground so they stand on the Moon's own regolith.

  moon_lander       2x2  the lander that brought the first load; stays where it came down
  moon_habitat      3x3  inflatable dome on a regolith-shielded drum, airlock to the south-west
  moon_control      3x3  control centre: a low block with dishes to Earth and a mast
  moon_lab          3x3  research lab: two modules and a tunnel, a sample bay, a robot arm
  moon_hydroponics  4x2  hydroponics bay: a long glass tunnel, green inside
  moon_icemine      5x5  ice mine: a benched pit, an excavator, a hopper and conveyor, the plant, tailings, water tanks
  moon_he3mine      8x8  helium 3 mine: mostly a flat field scraped in strips, a bucket-wheel digger, a belt to
                         the plant in a corner: a kiln, radiators, a separator, gas spheres
  moon_tank         2x2  storage tank: a white pressure vessel standing on a footing, steel bands, a relief valve
  moon_canister_*   1x1  supply canister: a white drum on end, flat lid, the storage tank in small, banded by what it holds
                         (water blue, oxygen white, hydrogen orange), or a wooden crate of food
  moon_dish         3x3  radio dish
  moon_garage       3x2  rover garage: a hangar vault, its rover's charging post (rover.py draws the rover)
  moon_fuelcell     3x2  fuel cell plant: a cabinet with ribbed stacks, a radiator, an electrolyser, hydrogen and oxygen spheres
  moon_pad          4x4  landing pad: a sintered disc, markings, a blast berm, edge lights
  moon_solar        2x2  solar array: rows of tilted panels, as on the Earth's solar farm
  moon_track        a strip of 16 tiles 16x16, one per set of N/E/S/W neighbours (bit 1 N, 2 E, 4 S, 8 W)

Drawn by hand with the space helpers (the sprite-ai MCP has 7 tokens left and no oblique view).
Night: windows and portholes glow steadily, red beacons take turns (two frames).
Run: python3 art/prototype/moon/moonbase.py
"""
from _moon import *  # noqa: F401,F403
import _moon, _civ

WIN, WARM_, FLOODL, BEAC = WINDOW, WARM, FLOOD, BEACON


def lander():
    im = canvas(2, 2)
    scorch(im, 13, 21, 11, 'lander')
    # a gold box (the descent stage) raised LEG px on four splayed legs, a white crew cabin and a dish on its deck
    LEG = 6
    X, Y, W, D, H = 16, 5, 10, 8, 5               # the deck; the box's walls drop H, then the legs LEG more
    ux, uy = X - H, Y + H                          # the underside's north-west corner (screen)
    corners = {'nw': (ux, uy), 'ne': (ux + W - 1, uy), 'sw': (ux, uy + D - 1), 'se': (ux + W - 1, uy + D - 1)}
    splay = {'nw': (-2, -1), 'ne': (2, -1), 'sw': (-2, 2), 'se': (2, 2)}
    feet = {k: (cx - LEG + splay[k][0], cy + LEG + splay[k][1]) for k, (cx, cy) in corners.items()}
    shade_poly(im, [(ux - LEG + 3, uy + LEG + 2), (ux - LEG + W + 3, uy + LEG + 2), (ux - LEG + W + 3, uy + LEG + D + 1), (ux - LEG + 3, uy + LEG + D + 1)])
    def leg(k, c):
        (fx, fy), (cx, cy) = feet[k], corners[k]
        line(im, [(fx, fy), (cx, cy)], c)
        line(im, [(fx - 1, fy), (fx + 1, fy)], LIGHT); deep(im, fx + 2, fy)
    leg('ne', MID)
    # the box: its roof up at (X, Y), walls dropping down-left to the underside
    block(im, X, Y, W, D, H, roof=SAND, west=YELLOW, south=ORANGE, skew=1, sh=None, edge=False)
    for v in range(H):
        for u in range(0, W, 2):
            if rnd(u, v, 'foil') % 3 == 0: px(im, *south_px(X, Y, W, D, H, 1, u, v), YELLOW)
    px(im, ux + W // 2 - 1, uy + D, DARK); px(im, ux + W // 2, uy + D, BLACK)      # the engine bell, below
    for k in ('nw', 'sw', 'se'): leg(k, WHITE)
    # the deck: an empty cargo cradle, the cabin with its window, a dish
    for x in range(X + 1, X + W - 1, 3): line(im, [(x, Y + 1), (x, Y + D - 2)], ORANGE)
    ox, oy = cylinder(im, X + 3, Y + 5, 2, 4, top=LIGHT, rim=WHITE, shadow=0)
    win = (ox - 3, oy + 3); px(im, *win, BLACK)
    small_dish(im, X + 8, Y - 1, 2, 1, stand=2)
    person(im, 3, 27)
    bootprints(im, [(5, 29), (11, 30), (17, 29)], 'lander')
    return im, [{win: WIN, (X + 8, Y - 1): BEAC}, {win: WIN}]


def habitat():
    im = canvas(3, 3)
    # the dome: a big white inflatable on a drum shielded with bagged regolith, portholes on the drum
    CX, CY, R, DH = 28, 18, 13, 6
    rotunda(im, CX, CY, R, DH, body=(LIGHT, MID, DARK, BLACK), top=(WHITE, WHITE, LIGHT, MID), band={1: MID})
    # dome seams: a few gores from the crown
    for a in range(-60, 61, 40):
        t = math.radians(a + 135)
        for k in range(3, R - 1):
            px(im, CX + round(k * math.cos(t) * 0.9), CY + round(k * math.sin(t) * 0.9), LIGHT)
    # portholes round the drum's south side
    ports = []
    for t in range(20, 170, 22):
        x = CX - 3 + round((R - 1) * math.cos(math.radians(t)))
        y = CY + 3 + round((R - 1) * math.sin(math.radians(t)))
        px(im, x, y, BLACK); ports.append((x, y))
    # the airlock to the south-west: a short white module with a hatch, a little porch
    X, Y, W, D, H = 7, 30, 9, 6, 5
    block(im, X, Y, W, D, H, roof=WHITE, west=LIGHT, south=MID, skew=1, sh=(2, 2))
    hx, hy = south_px(X, Y, W, D, H, 1, 4, 1)
    rect(im, hx - 1, hy, hx + 1, hy + 3, DARK); px(im, hx, hy + 1, YELLOW)
    # a tunnel from the airlock to the drum
    block(im, X + W - 1, Y + 1, 4, 3, 3, roof=LIGHT, west=MID, south=DARK, skew=1, sh=(1, 1), edge=False)
    # crates and a gas bottle rack outside, an astronaut on the porch, a lamp mast
    for (x, y) in [(2, 41), (6, 43)]:
        block(im, x + 2, y - 2, 3, 2, 2, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(1, 1), edge=False)
    for k in range(3): cylinder(im, 40 + k * 3, 40, 1, 3, top=WHITE, rim=LIGHT, shadow=1)
    person(im, 10, 44)
    top = beacon_mast(im, 42, 30, 9, top=RED)
    bootprints(im, [(11, 46), (24, 46), (36, 44)], 'hab')
    lit = {p: WIN for p in ports}
    lit.update({(hx, hy + 1): WARM_})
    return im, [{**lit, top: BEAC}, dict(lit)]


def control():
    im = canvas(3, 3)
    # the main block: white, a blue band, a row of windows, its roof full of kit
    X, Y, W, D, H = 15, 12, 26, 14, 9
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 3))
    for u in range(0, W):
        px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLUE)
    wins = []
    for u in range(2, W - 1, 2):
        p = south_px(X, Y, W, D, H, 1, u, 4); px(im, *p, BLACK); wins.append(p)
    for u in range(2, D - 1, 3):
        p = west_px(X, Y, W, D, H, 1, u, 4); px(im, *p, DARK); wins.append(p)
    door = south_px(X, Y, W, D, H, 1, 6, 6)
    rect(im, door[0] - 1, door[1], door[0] + 1, door[1] + 2, DARK)
    # roof: two dishes to Earth (they face south: the Earth hangs low over the near side's south... and stays put)
    small_dish(im, X + 7, Y + 4, 4, 3, stand=3)
    small_dish(im, X + 16, Y + 6, 3, 2, stand=2)
    # radiators: white fins on the east end
    for k in range(4):
        line(im, [(X + W - 5 + k, Y + 2), (X + W - 5 + k + 3, Y - 1)], WHITE if k % 2 == 0 else MID)
    # the mast with its beacon, an antenna array
    top = beacon_mast(im, X + 21, Y + 10, 14, top=RED)
    for k in range(3): px(im, X + 2 + k * 2, Y + 11, DARK)
    # a small equipment hut and cable run to the west, an astronaut
    block(im, 6, 34, 6, 4, 4, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(1, 1), edge=False)
    bootprints(im, [(10, 44), (20, 42), (27, 38)], 'ctl')
    person(im, 22, 41)
    lit = {p: WIN for p in wins}
    lit[(door[0], door[1] + 1)] = WARM_
    return im, [{**lit, top: BEAC}, dict(lit)]


def lab():
    im = canvas(3, 3)
    # two cylinder modules lying east-west (the classic station module, here half-buried), a node between them
    band = lambda x, th, shade: ORANGE if 1.2 < th < 1.45 else None
    vault(im, 14, 42, 10, 6, glass=band, ribs=7)
    rotunda(im, 8 + 3, 20 - 3, 4, 3)                       # the node, west
    vault(im, 18, 44, 28, 6, glass=band, ribs=7)
    wins = []
    for x in range(22, 44, 4):                             # portholes on the south module's south slope
        th = 2.3; h, gy = 6 * math.sin(th), 28 - 6 * math.cos(th)
        p = (round(x + h), round(gy - h)); px(im, *p, BLACK); wins.append(p)
    for x in range(18, 42, 4):
        th = 2.3; h, gy = 6 * math.sin(th), 10 - 6 * math.cos(th)
        p = (round(x + h), round(gy - h)); px(im, *p, BLACK); wins.append(p)
    # the sample bay at the south module's east end: an airlock box with glovebox hatches, the robot arm
    block(im, 44, 26, 3, 6, 6, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2), edge=False)
    j1, j2, hand = (42, 38), (46, 32), (47, 41)
    line(im, [j1, j2], LIGHT); line(im, [j2, hand], LIGHT)
    for p in (j1, j2): px(im, *p, ORANGE)
    rect(im, hand[0] - 1, hand[1] + 1, hand[0], hand[1] + 2, DARK)
    # a small telescope on a tripod, sample cases and a core rack
    small_dish(im, 6, 32, 2, 2, stand=4, face=LIGHT)
    for k in range(4):
        px(im, 4 + k * 2, 41, LIGHT); px(im, 4 + k * 2, 42, MID); deep(im, 5 + k * 2, 43)
    for k in range(3):
        line(im, [(14 + k * 2, 44), (16 + k * 2, 42)], SAND); deep(im, 15 + k * 2, 45)
    person(im, 26, 42)
    bootprints(im, [(12, 46), (24, 45), (36, 44)], 'lab')
    return im, [{p: WIN for p in wins}]


def hydroponics():
    im = canvas(4, 2)
    # the glass tunnel: west end at x 10, east end at 58, axis y 18, radius 7; green rows inside
    def glass(x, th, shade):
        if th < 0.3 or th > math.pi - 0.25: return None
        if shade == WHITE: return WHITE if (x + int(th * 8)) % 3 else LIGHT       # the lit crest: sky glare
        row = int(th * 5) % 2                                                     # rows of plants under the glass
        if row and (x + int(th * 9)) % 2 == 0: return GRASS if shade == LIGHT else FOREST
        return LIGHT if shade == LIGHT else MID
    vault(im, 12, 56, 17, 7, glass=glass, body=(WHITE, LIGHT, MID, DARK), ribs=4)
    # the service module at the west end: water tanks, a door
    X, Y, W, D, H = 7, 7, 8, 12, 9
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2))
    door = south_px(X, Y, W, D, H, 1, 3, 3)
    rect(im, door[0] - 1, door[1], door[0] + 1, door[1] + 3, DARK)
    cylinder(im, X + 3, Y + 4, 2, 3, top=WATER, rim=WHITE, shadow=0)
    # grow lights inside glow magenta-white at night: a few spots along the ridge
    ridge = [(x + 7, 17 - 7) for x in range(14, 56, 4)]
    person(im, 3, 28)
    return im, [{**{p: (255, 236, 250, 255) for p in ridge}, (door[0], door[1] + 1): WARM_}]


def pit(im, cx, cy, rx, ry, levels, step=4, drop=3, seed='pit'):
    """An open pit dug in benches, seen in the oblique view: each bench is the one above shrunk by `step` and sunk
    `drop` px (down-left, as heights go up-right), so its north and east walls show. Returns each level's
    (cx, cy, rx, ry) on screen, the floor last."""
    tones = [(KEY_SHADE, KEY_DEEP), (KEY_DEEP, DARK), (DARK, BLACK), (DARK, BLACK), (BLACK, BLACK)]
    def inside(x, y, c, r):
        return (abs(x - c[0]) / r[0]) ** 2.6 + (abs(y - c[1]) / r[1]) ** 2.6 <= 1
    out = []
    # the spoil berm round the rim, two px wide: lit to the south-west (it faces the sun), dark to the north-east
    for y in range(round(cy - ry) - 3, round(cy + ry) + 4):
        for x in range(round(cx - rx) - 3, round(cx + rx) + 4):
            if inside(x, y, (cx, cy), (rx, ry)) or not inside(x, y, (cx, cy), (rx + 2.5, ry + 2.5)): continue
            lit = (x - cx) / rx - (y - cy) / ry < 0
            if rnd(x, y, seed + 'b') % 4: px(im, x, y, (LIGHT if rnd(x, y, seed) % 3 else MID) if lit else (MID if rnd(x, y, seed) % 3 else DARK))
    for k in range(levels):
        r = (rx - k * step, ry - k * step * ry / rx)
        floor, wall = tones[min(k, len(tones) - 1)]
        # the wall: the bench's outline swept down from the level above, then its floor on top
        for t in range(k * drop - (drop if k else 0), k * drop + 1):
            c = (cx - t, cy + t)
            for y in range(round(c[1] - r[1]) - 1, round(c[1] + r[1]) + 2):
                for x in range(round(c[0] - r[0]) - 1, round(c[0] + r[0]) + 2):
                    if inside(x, y, c, r): px(im, x, y, wall if t < k * drop else floor)
        c = (cx - k * drop, cy + k * drop)
        # the bench's lip: lit on the far (north and east) edge, where the wall drops away below it
        for y in range(round(c[1] - r[1]) - 1, round(c[1] + r[1]) + 2):
            for x in range(round(c[0] - r[0]) - 1, round(c[0] + r[0]) + 2):
                if inside(x, y, c, r) and not inside(x + 1, y - 1, c, r) and k and rnd(x, y, seed) % 3:
                    px(im, x, y, MID if k < 2 else DARK)
                elif inside(x, y, c, r) and rnd(x, y, seed + 'g') % 11 == 0:
                    px(im, x, y, wall)
        out.append((c[0], c[1], r[0], r[1]))
    return out


def conveyor(im, pts, h=3, legs=5, phase=None, top=LIGHT):
    """A belt raised h px on legs, along ground points pts: grey with dark rollers, its shadow east. h may be a pair
    (h0, h1): a belt that climbs from h0 at the first point to h1 at the last. phase: a moving belt's frame (its
    loads, every fourth pixel, move a pixel a frame from the first point to the last); top: its belt's colour."""
    path = []
    for (a, b), (c, d) in zip(pts, pts[1:]):
        n = max(abs(c - a), abs(d - b))
        path += [(a + (c - a) * k / n, b + (d - b) * k / n) for k in range(n)]
    path.append(pts[-1])
    h0, h1 = h if isinstance(h, tuple) else (h, h)
    hs = [round(h0 + (h1 - h0) * i / max(1, len(path) - 1)) for i in range(len(path))]
    for i, (x, y) in enumerate(path):
        x, y = round(x), round(y)
        deep(im, x + 2, y + 1)
    for i, (x, y) in enumerate(path):
        x, y = round(x), round(y)
        if i % legs == 0:
            line(im, [(x, y), (x + hs[i], y - hs[i])], DARK)
    for i, (x, y) in enumerate(path):
        x, y = round(x) + hs[i], round(y) - hs[i]
        if phase is None: px(im, x, y, LIGHT if i % 3 else DARK)
        else: px(im, x, y, DARK if (i - phase) % 4 == 0 else top)
        px(im, x + 1, y, MID)
        px(im, x, y + 1, DARK)


def hopper(im, x, y, w, h, legs=5, c=(LIGHT, MID, DARK)):
    """A hopper on legs: a funnel (wide at the top) whose foot stands at ground (x, y). Returns its mouth."""
    for k in range(0, legs + 1, 1):
        px(im, x + k, y - k, DARK); px(im, x + w - 1 + k, y - k, DARK)
    _civ.shade_rect(im, x + 2, y, x + w + 2, y + 1)
    top = y - legs - h
    for v in range(h + 1):
        half = (w - 1) / 2 * (0.45 + 0.55 * (h - v) / h)
        mid = x + legs + (w - 1) / 2 + v * 0.0
        yy = top + v
        x0, x1 = round(mid - half - (h - v) * 0 ), round(mid + half)
        for xx in range(x0, x1 + 1):
            t = (xx - x0) / max(1, x1 - x0)
            px(im, xx + (h - v) // 2, yy, c[0] if t < 0.4 else c[1] if t < 0.8 else c[2])
    mouth = (round(x + legs + (w - 1) / 2) + h // 2, top)
    line(im, [(mouth[0] - w // 2 + 1, top), (mouth[0] + w // 2 - 1, top)], BLACK)
    return mouth


def heap(im, cx, cy, r, h, seed='heap'):
    """A heap of tipped regolith: a low cone whose top leans up-right, lit to the west, rubbly, its shadow east."""
    _civ.shade_poly(im, [(cx - r + 3, cy + 2), (cx + h + 3, cy - h + 2), (cx + r + 3, cy + 2), (cx + 2, cy + r * 0.6 + 2)])
    for k in range(h + 1):
        rr = r * (1 - k / (h + 1))
        ry = rr * 0.6
        ox, oy = cx + k, cy - k
        for y in range(round(oy - ry), round(oy + ry) + 1):
            for x in range(round(ox - rr), round(ox + rr) + 1):
                if ((x - ox) / (rr + .5)) ** 2 + ((y - oy) / (ry + .5)) ** 2 > 1: continue
                t = (x - ox) / (rr + .5) + (y - oy) / (ry + .5) * 0.3
                c = LIGHT if t < -0.35 else MID if t < 0.45 else DARK
                if rnd(x, y, seed) % 7 == 0: c = {LIGHT: MID, MID: DARK, DARK: MID}[c]
                px(im, x, y, c)


def icemine():
    im = canvas(5, 5)
    # the pit, dug in benches at the north-east, ice in the frozen floor
    levels = pit(im, 55, 20, 23, 17, 5, step=4, drop=2, seed='ice')
    fx, fy, frx, fry = levels[-1]
    for (dx, dy) in [(-3, 0), (0, 2), (2, -1), (-1, -2), (4, 1), (-5, 2), (1, 3)]:
        px(im, round(fx) + dx, round(fy) + dy, WATER if (dx + dy) % 2 else WHITE)
    for (dx, dy) in [(-2, 1), (3, 0), (0, -1)]: px(im, round(fx) + dx, round(fy) + dy, LIGHT)
    # the haul ramp: a lighter track down the west benches
    for k in range(0, 16):
        x, y = 34 + k, 30 - k // 3
        px(im, x, y, MID if k % 3 else LIGHT)
    # the excavator on the second bench: an orange cab on dark tracks, its boom and bucket down to the floor
    ex, ey = 42, 20
    rect(im, ex - 3, ey + 4, ex + 4, ey + 5, BLACK)
    line(im, [(ex - 3, ey + 4), (ex + 4, ey + 4)], DARK)
    block(im, ex, ey - 1, 6, 4, 3, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=(2, 2), edge=False)
    px(im, ex + 1, ey, BLACK); px(im, ex + 2, ey, BLACK)                              # its window
    line(im, [(ex + 5, ey - 1), (ex + 11, ey - 6)], YELLOW)                           # the boom, up
    line(im, [(ex + 11, ey - 6), (ex + 13, ey + 2)], YELLOW)                          # the stick, down into the cut
    rect(im, ex + 12, ey + 2, ex + 14, ey + 3, DARK); px(im, ex + 12, ey + 2, MID)    # the bucket
    # a feed hopper on the pit's south-west rim, the conveyor from it to the plant's hopper
    conveyor(im, [(38, 40), (30, 48)], h=4, legs=4)
    m1 = hopper(im, 36, 42, 6, 4, legs=3)
    # the processing plant: a long block that bakes the ice out of the regolith, a hopper on its roof, a vent stack
    X, Y, W, D, H = 12, 48, 22, 11, 9
    block(im, X, Y, W, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(3, 3))
    for u in range(W):
        px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLUE)
    wins = [south_px(X, Y, W, D, H, 1, u, 4) for u in range(3, W - 2, 3)]
    for p in wins: px(im, *p, BLACK)
    door = south_px(X, Y, W, D, H, 1, 4, 6)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 2, BLACK)
    # roof: the kiln's intake hopper, a vent stack, radiator fins
    rect(im, X + 14, Y + 2, X + 19, Y + 6, LIGHT); rect(im, X + 15, Y + 3, X + 18, Y + 5, BLACK)
    line(im, [(X + 14, Y + 2), (X + 19, Y + 2)], WHITE)
    for k in range(4):
        line(im, [(X + 2 + k * 2, Y + 2), (X + 2 + k * 2 + 4, Y - 2)], WHITE if k % 2 == 0 else LIGHT)
    # tailings: the dried regolith tipped out to the north-west, a grey heap, a truck's track to it
    heap(im, 13, 28, 11, 7, 'tail')
    bootprints(im, [(24, 30), (32, 32), (38, 36)], 'haul')
    # the water tanks: two big white vessels with a blue band, the pipe from the plant
    line(im, [(X + W, Y + D + 2), (50, Y + D + 2)], LIGHT)
    line(im, [(X + W, Y + D + 3), (50, Y + D + 3)], DARK)
    cylinder(im, 55, 70, 5, 7, top=WHITE, rim=LIGHT, body=(WHITE, LIGHT, BLUE, BLUE), shadow=4)
    cylinder(im, 67, 66, 5, 7, top=WHITE, rim=LIGHT, body=(WHITE, LIGHT, BLUE, BLUE), shadow=4)
    top = beacon_mast(im, 74, 76, 12, top=RED)
    person(im, 8, 70); person(im, 44, 46)
    bootprints(im, [(9, 73), (24, 73), (42, 72)], 'icef')
    return im, [{p: WIN for p in wins} | {(door[0] - 1, door[1] + 1): WARM_}]


HOT = (255, 160, 60, 255)                           # the kiln's slot at night


def kiln(im, glow):
    """The helium 3 mine's kiln: a long lagged steel drum lying east-west on two riding rings, turned by a girth
    gear, its feed end in the hopper (west), its discharge end in the firing hood (east). The shell doesn't glow:
    the heat shows only at a slot in the hood, added to glow for the night image. Seen from the south-west and above,
    a drum lying east-west is a band of rows, the same all along: row d below its axis shows the shell at angle th
    (0 north, pi/2 on top, pi south) where d = -R (cos th + sin th), shifted R sin th east; so a ring round it leans
    like a ')'. Returns the hood's gas outlet."""
    X0, X1, Y, Z, R = 52, 93, 99, 6, 4                  # feed end (behind the hopper), hood end, axis, its height, radius
    A = Y - Z                                           # the axis on screen
    rows = [WHITE, WHITE, LIGHT, LIGHT, LIGHT, LIGHT, MID, MID, MID, DARK, DARK]   # lit top, flank, underside
    D = len(rows) // 2                                  # rows -D..D
    darker = {WHITE: LIGHT, LIGHT: MID, MID: DARK, DARK: DARK}
    lighter = {WHITE: WHITE, LIGHT: WHITE, MID: LIGHT, DARK: MID}
    def east(d):                                        # how far east of its ground x row d shows a ring
        th = math.radians(135) - math.asin(max(-1, min(1, -d / (R * math.sqrt(2)))))
        return round(Z + R * math.sin(th))
    def ring(x, w, teeth=False):
        """A ring round the drum at ground x: its lit west edge, then its shaded side (w > 1), or just a groove (w 1);
        a pixel proud of the shell above and below, every other one if it has teeth."""
        for d in range(-D, D + 1):
            t = rows[d + D]
            for k, c in enumerate([darker[t]] if w == 1 else [lighter[t]] + [darker[t]] * (w - 1)):
                px(im, x + k + east(d), A + d, c)
        for k in range(0, w, 2 if teeth else 1):
            px(im, x + k + east(-D - 1), A - D - 1, LIGHT if k == 0 else MID)
            px(im, x + k + east(D + 1), A + D + 1, DARK)
    rings, gear = (X0 + 17, X1 - 9), X0 + 23
    shade_rect(im, X0 + east(-D) + 3, A - D + 3, X1 + east(D) + 3, A + D + 3)   # its shadow, east on the ground
    for xr in rings:                                    # the piers and rollers under the rings
        block(im, xr + 2, Y - 4, 4, 7, 2, roof=MID, west=LIGHT, south=DARK, skew=1, sh=None, edge=False, base_line=None)
    # the firing hood: a box round the drum's end, grey like the hopper, a slot looking into the fire
    HW, HD, HH = 6, 2 * R + 3, Z + R + 2
    hx, hy = X1 + HH, Y - R - 1 - HH
    block(im, hx, hy, HW, HD, HH, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(3, 2))
    for u in (1, 2, 3):
        p = south_px(hx, hy, HW, HD, HH, 1, u, 6)
        px(im, p[0], p[1] - 1, BLACK); px(im, *p, RED if u == 3 else ORANGE)
        glow.add(p)
    for d in range(-D, D + 1):                          # the drum, from behind the hopper into the hood
        for x in range(X0 + east(d), X1 + east(d)): px(im, x, A + d, rows[d + D])
    for xr in rings: ring(xr, 2)
    ring(gear, 3, teeth=True)
    ring(X1 - 1, 1)                                     # the seal where it goes into the hood
    return south_px(hx, hy, HW, HD, HH, 1, 1, HH - 1)


def he3mine(frame=None):
    """The helium 3 mine, 8x8, and mostly field. Helium 3 sits at 10 to 20 parts per billion in the top few metres
    of regolith, so a real mine is a wide field scraped in strips with a comparatively small plant beside it. The
    field is flat ground, drawn square to the map like a road or a farm's field: only its low berms, the spoil and
    the machines on it rise (up-right). It runs the plot's width to the north and down the west side; the plant
    stands in the south-east corner. frame: one of WORK_FRAMES while it works (the game shows them in turn while
    it runs): the wheel turns a quarter of a bucket a frame, the belts move, dust flies
    where it digs; None, the still image (as frame 0, no dust)."""
    working, frame = frame is not None, frame or 0
    im = canvas(8, 8)
    FX0, FX1, FY0, P = 3, 124, 18, 8                    # the field's west and east ends, its first berm, the pitch
    N, NW, WX1 = 7, 5, 36                               # strips across the plot, more down the west side to WX1
    DX = 70                                             # the digger's west end: the strip it digs is scraped to here
    berm_y = lambda k: FY0 + P * k

    def berm(x0, x1, yb, seed):
        """A low berm of what was pushed aside, along ground row yb: a lit crest a pixel up-right, the face below
        it, its shadow on the strip to the south; a gap here and there where a clod fell."""
        for x in range(x0, x1 + 1):
            r = rnd(x, yb, seed)
            if r % 13 == 0: continue
            px(im, x + 1, yb - 1, LIGHT if r % 5 else MID)
            px(im, x, yb, MID if r % 7 else DARK)
            if r % 3: deep(im, x + 1, yb + 1)
        deep(im, x1 + 2, yb); deep(im, x1 + 2, yb - 1)  # the east end's shadow

    def floor(x0, x1, y0, y1, tone, seed):
        """A strip's scraped floor, a flat band: tone 3 freshly dug (darkest), 2 dug, with the scraper's tread
        lines along it, 1 filled back in with spent dust (just its tread lines, little tipped loads in a row)."""
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                tread = y in (y0 + 1, y1 - 1) and (x + 2 * y) % 5 < 3
                if tone == 3: c = KEY_DEEP
                elif tone == 2: c = KEY_DEEP if tread else KEY_SHADE
                else: c = KEY_SHADE if y in (y0 + 1, y1 - 1) and (x + 2 * y) % 7 else None
                if c: px(im, x, y, c)
                if tone > 1 and rnd(x, y, seed) % 97 == 0: px(im, x, y, MID)
        if tone == 1:
            for x in range(x0 + 2 + rnd(x0, y0, seed) % 9, x1 - 3, 15):
                ty = y0 + 1 + rnd(x, y0, seed) % 3
                px(im, x, ty, MID); px(im, x + 1, ty, LIGHT); px(im, x + 1, ty - 1, LIGHT); px(im, x + 2, ty, MID)
                deep(im, x + 3, ty); deep(im, x + 2, ty + 1)

    # the strips, north to south: the one being dug (scraped from the west to the digger), the freshest, then older
    # ones; the oldest, down the west side, filled back in
    for s in range(N + NW):
        yb = berm_y(s)
        x1 = FX1 if s < N else WX1
        if s == 0: floor(FX0, DX + 2, yb + 2, yb + P - 2, 3, 'he3s0')
        else: floor(FX0, x1, yb + 2, yb + P - 2, 2 if s < 4 else 1, f'he3s{s}')
    for k in range(N + NW + 1):
        x1 = DX + 2 if k == 0 else FX1 if k <= N else WX1
        if k < 5: berm(FX0, x1, berm_y(k), f'he3b{k}')
        else:                                           # (spread flat again over the filled strips: a faint line)
            for x in range(FX0, x1 + 1):
                r = rnd(x, k, 'he3flat')
                if r % 4: px(im, x, berm_y(k), MID if r % 3 else LIGHT)
    # survey stakes at the field's corners and along the strip still to dig: yellow-topped posts
    for (x, y) in [(FX0 - 1, berm_y(0) - 2), (FX1 + 1, berm_y(0) - 2), (FX1 + 1, berm_y(N) + 2), (FX0 - 1, berm_y(N + NW) + 2), (DX + 36, berm_y(0) - 2)]:
        px(im, x, y, MID); px(im, x + 1, y - 1, MID); px(im, x + 2, y - 2, YELLOW); deep(im, x + 1, y + 1)

    # the bucket-wheel digger at the end of the strip it digs, heading east: crawler tracks, an orange house, a
    # counterweight boom west, a mast with stays, the wheel boom east to the wheel biting into the strip ahead
    gy = berm_y(0) + 6                                  # the ground row of its south side
    TW, TD = 15, 6
    _civ.shade_poly(im, [(DX + 2, gy + 2), (DX + TW + 4, gy + 2), (DX + TW + 9, gy - 3), (DX + 7, gy - 3)])
    block(im, DX + 1, gy - TD, TW, TD, 1, roof=DARK, west=DARK, south=BLACK, skew=1, sh=None, edge=False, base_line=None)
    for x in range(DX, DX + TW, 2): px(im, x, gy, DARK)
    X, W, D, H = DX + 6, 10, 5, 5                       # the house: its roof (on the tracks, 1 px up)
    Y = gy - TD + 1 - H - 1
    line(im, [(X + 1, Y + 1), (X - 6, Y - 1)], DARK)                       # the counterweight boom, its weight
    block(im, X - 7, Y - 3, 3, 2, 2, roof=MID, west=LIGHT, south=DARK, skew=1, sh=None, edge=False)
    block(im, X, Y, W, D, H, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=None, edge=False, base_line=DARK)
    line(im, [(X, Y), (X + W - 1, Y)], YELLOW)
    for u in (1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLACK)      # the cab's window
    # the wheel: upright in the boom's east-west plane, radius R, its foot on the ground of the strip ahead. A point
    # (east e, up z) of its plane sits at (e + z, -z) from its foot's ground point on screen, as an upright panel's.
    R = 7
    WG = (X + W + 5, gy - 2)                            # the ground point under its hub
    HUB = (WG[0] + R, WG[1] - R)
    def wheel_px(e, z): return (HUB[0] + round(e + z), HUB[1] - round(z))
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon([(WG[0] + R * math.cos(t) + 3, WG[1] + 1 - R * 0.35 * (1 + math.sin(t))) for t in [math.radians(a) for a in range(0, 360, 10)]], fill=255)
    _civ.shade_mask(im, m)                              # its shadow, on the ground east of its foot
    # the mast, its stays to both booms' ends, the wheel boom
    MT = (X + 6, Y - 6)
    line(im, [(X + 4, Y + 2), MT], LIGHT); line(im, [(X + 5, Y + 2), (MT[0] + 1, MT[1])], MID)
    line(im, [MT, (X - 5, Y - 3)], DARK)
    line(im, [MT, (HUB[0] - 3, HUB[1] - 3)], DARK)
    line(im, [(X + W - 2, Y + 1), (HUB[0] - 1, HUB[1])], YELLOW)
    line(im, [(X + W - 2, Y + 2), (HUB[0] - 1, HUB[1] + 1)], ORANGE)
    NB = 8                                              # buckets round the rim
    for y in range(HUB[1] - R - 3, HUB[1] + R + 4):
        for x in range(HUB[0] - 2 * R - 3, HUB[0] + 2 * R + 4):
            dx, dy = x - HUB[0], y - HUB[1]
            e, z = dx + dy, -dy                         # (back to the wheel's own plane)
            d, ang = math.hypot(e, z), math.atan2(z, e)
            bucket = (ang / (2 * math.pi) * NB - frame / 4) % 1 < 0.45
            if R - 1.1 < d <= R + 0.45: px(im, x, y, YELLOW if z - e > 1 else ORANGE)
            elif R + 0.45 < d <= R + 1.6 and bucket: px(im, x, y, MID if z - e > 1 else DARK)
    for a in range(0, 360, 90):                         # its spokes
        t = math.radians(a + 22 + frame * 360 / NB / 4)
        for k in range(1, R - 1): px(im, *wheel_px(k * math.cos(t), k * math.sin(t)), ORANGE)
    px(im, *HUB, DARK); px(im, HUB[0] - 1, HUB[1], YELLOW)
    # dust thrown where the buckets bite the face, falling straight back (no air to hold it)
    for k in range(3 if working else 0):
        e, z = R + 1 + (frame + k * 3) % 4, (frame * 2 + k * 5) % 6 - 6
        if rnd(frame, k, 'dust') % 4: px(im, *wheel_px(e * 0.7, z), LIGHT if k else MID)
    # the bench conveyor along the strip behind it, and the collector belt south across the field to the plant
    BX = 44
    line(im, [(X - 2, Y + 5), (X - 4, gy + 3)], MID)                       # its discharge chute
    conveyor(im, [(X - 6, gy + 6), (BX, gy + 6)], h=3, legs=6, phase=frame, top=WHITE)
    conveyor(im, [(BX, gy + 6), (BX, 82)], h=3, legs=6, phase=frame, top=WHITE)

    # the plant, south-east: the feed hopper (a block whose mouth takes the belt), the kiln (a long steel drum on
    # rollers that bakes the dust till the gas comes out), radiators, the gas separator, the gas store
    glow = set()                                        # (the night image's warm pixels)
    outlet = kiln(im, glow)
    X, Y, W_, D, H = 52, 86, 12, 10, 12
    mouth = (X + 6, Y + 3)
    block(im, X, Y, W_, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(3, 3))
    rect(im, X + 4, Y + 2, X + 8, Y + 5, BLACK); line(im, [(X + 4, Y + 1), (X + 8, Y + 1)], WHITE)
    conveyor(im, [(BX, 82), (mouth[0] - H, mouth[1] + H)], h=(3, H), legs=5, phase=frame, top=WHITE)
    for u in range(W_): px(im, *south_px(X, Y, W_, D, H, 1, u, 1), YELLOW)
    wins = [south_px(X, Y, W_, D, H, 1, u, 5) for u in (3, 6, 9)]
    for p in wins: px(im, *p, BLACK)
    # the radiator bank east of the kiln, shedding its heat: one low box of fins, north-south, dark gaps between them
    RX, RY, RW, RD, RH = 110, 89, 13, 7, 4
    block(im, RX, RY, RW, RD, RH, roof=WHITE, west=LIGHT, south=MID, skew=1, sh=(3, 2))
    for u in range(1, RW - 1, 2):
        line(im, [(RX + u, RY + 1), (RX + u, RY + RD - 1)], MID)                  # the gaps, seen from above
        for v in range(RH - 1): px(im, *south_px(RX, RY, RW, RD, RH, 1, u, v), DARK)   # and their ends
    # the separator column south of the kiln, piped on to the gas store: three spheres on legs, yellow-banded
    SX, SY = 78, 114
    line(im, [outlet, (SX - 2, SY - 2)], LIGHT)
    cylinder(im, SX, SY, 3, 11, top=LIGHT, rim=WHITE, shadow=4)
    for k in (3, 7): px(im, SX - 2 + k, SY - k, DARK)
    line(im, [(SX + 4, SY + 1), (100, SY + 1)], LIGHT)
    spheres = [(100, 118), (110, 120), (120, 118)]
    for (x, y) in spheres:
        line(im, [(x - 3, y + 3), (x - 1, y + 1)], DARK); line(im, [(x + 3, y + 3), (x + 4, y + 2)], DARK)
    for (x, y) in spheres:
        dome(im, x + 1, y - 2, 4, base=LIGHT, lit=WHITE, mid=LIGHT, dark=MID)
        for u in range(-3, 5): px(im, x + 1 + u, y - 1, YELLOW if u < 3 else ORANGE)
    top = beacon_mast(im, 114, 108, 10, top=RED)
    # spent dust: tipped on the worked-out ground south-west, to be spread back over the strips
    heap(im, 18, 112, 9, 5, 'spent')
    person(im, 40, 118); person(im, BX - 6, 62)
    bootprints(im, [(36, 122), (56, 122), (80, 124)], 'he3')
    lit = {**{p: WIN for p in wins}, **{p: HOT for p in glow}}
    return im, [{**lit, top: BEAC}, dict(lit)]


WORK_FRAMES = 8
he3mine.work = WORK_FRAMES


def dish():
    im = canvas(3, 3)
    CX, CY, RX, RY, MOUNT = 26, 18, 15, 10, 7
    BX, BY = CX - MOUNT, CY + MOUNT
    shade_poly(im, [(BX + 2, BY + 3), (BX + 18, BY - 2), (BX + 28, BY + 3), (BX + 22, BY + 9), (BX + 5, BY + 9)])
    rect(im, BX - 4, BY - 1, BX + 4, BY + 3, LIGHT)
    line(im, [(BX - 4, BY + 3), (BX + 4, BY + 3)], DARK)
    for (a, b) in [((BX - 3, BY + 1), (CX - 3, CY + 2)), ((BX + 3, BY + 1), (CX + 3, CY + 2)), ((BX - 1, BY - 2), (CX - 1, CY - 2))]:
        line(im, [a, b], DARK)
    for y in range(CY - RY, CY + RY + 1):
        for x in range(CX - RX, CX + RX + 1):
            dx, dy = (x - CX) / RX, (y - CY) / RY
            e = dx * dx + dy * dy
            if e > 1.0: continue
            t = dx * 0.6 + dy * 0.8
            c = WHITE if t > 0.35 else LIGHT if t > -0.05 else (LIGHT if (x + y) % 2 else MID) if t > -0.35 else MID
            if e > 0.82: c = WHITE if t < 0.2 else LIGHT
            px(im, x, y, c)
    for k in (0.45, 0.75):
        for a in range(0, 360, 7):
            t = math.radians(a)
            px(im, CX + round(RX * k * math.cos(t)), CY + round(RY * k * math.sin(t)), MID)
    F = (CX + 6, CY - 6)
    for (x, y) in [(CX - RX + 3, CY + 2), (CX + RX - 3, CY + 2), (CX, CY + RY - 1)]:
        line(im, [(x, y), F], DARK)
    rect(im, F[0] - 1, F[1] - 1, F[0] + 1, F[1] + 1, BLACK)
    beacon = (F[0] + 1, F[1] - 2); px(im, *beacon, RED)
    # the receiver hut, south-east, and a cable trench
    X, Y, W, D, H = 34, 36, 8, 5, 4
    block(im, X, Y, W, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
    wins = [south_px(X, Y, W, D, H, 1, u, 1) for u in (2, 5)]
    for p in wins: px(im, *p, BLACK)
    bootprints(im, [(BX + 2, BY + 5), (28, 42), (31, 44)], 'dish')
    return im, [{**{p: WIN for p in wins}, beacon: BEAC}, {p: WIN for p in wins}]


def garage():
    im = canvas(3, 2)
    # the hangar: a vault from x 14 to 42 on axis y 12, radius 8; its door in the lit west end
    vault(im, 16, 42, 12, 8, body=(WHITE, LIGHT, MID, DARK), ribs=5)
    # the door: a dark arch in the west end
    for th10 in range(4, 28):
        th = math.pi * th10 / 32
        h, gy = 8 * math.sin(th), 12 - 8 * math.cos(th)
        for s in range(0, max(0, round(h) - 2)):
            px(im, round(16 + s), round(gy - s), DARK)
    lamp = (17, 9); px(im, *lamp, YELLOW)
    # a charging post by the door, tyre tracks out (the map draws the rover parked there: rover.py)
    line(im, [(13, 20), (13, 17)], MID); px(im, 13, 16, GRASS)
    for x in range(0, 6):
        deep(im, x, 25); deep(im, x, 27)
    person(im, 30, 26)
    return im, [{lamp: WARM_, (13, 16): (120, 255, 120, 255)}]


def fuelcell(makes=None, f=0):
    """A fuel cell plant: a low white cabinet with two ribbed fuel cell stacks on it, a radiator panel on legs to the
    east, the electrolyser with its status light, and pipes to two spheres: hydrogen (big) and oxygen. 3x2. At work, frame f
    of PLANT_FRAMES: making 'power', the stacks aglow between their plates and the radiator hot; making 'hydrogen', the
    electrolyser's bath bubbling, hydrogen running down its pipe, a band of light round its sphere."""
    im = canvas(3, 2)

    def ball(gx, gy, r, L):
        """A sphere on two legs over the ground point (gx, gy), raised L px, its shadow to the east."""
        cx, cy = gx + L + r, gy - L - r
        m = Image.new('L', im.size, 0)
        ImageDraw.Draw(m).ellipse([cx - r + 2, cy - r + L + 3, cx + r + 2, cy + r + L + 1], fill=255)
        _civ.shade_mask(im, m)
        for dx in (-(r // 2), r // 2):
            top = cy + int(math.sqrt(r * r - dx * dx))
            line(im, [(cx + dx, top), (cx + dx - L - 1, top + L + 1)], DARK)
        sphere(im, cx, cy, r)
    # the radiator: an upright white panel facing south, raised on two legs, its tubes running up
    RX, RY, RW, RH, RL = 32, 13, 8, 7, 2
    _civ.shade_poly(im, [(RX + 1, RY + 1), (RX + RW + 1, RY + 1), (RX + RW + RH - 1, RY - 3), (RX + RH - 1, RY - 3)])
    for u in (1, RW - 2): line(im, [(RX + u, RY), (RX + u + RL - 1, RY - RL + 1)], DARK)
    for v in range(RH):
        for u in range(RW):
            edge = v in (0, RH - 1) or u in (0, RW - 1)
            px(im, RX + RL + u + v, RY - RL - v, MID if edge else LIGHT if u % 3 == 0 else WHITE)
    # the housing: a low white cabinet, a door and two windows; on it two long stacks, ribbed with their plates
    X, Y, W, D, H = 13, 6, 17, 9, 4
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2))
    wins = [south_px(X, Y, W, D, H, 1, u, 1) for u in (8, 11)]
    for p in wins: px(im, *p, BLACK)
    door = south_px(X, Y, W, D, H, 1, 4, 1)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 2, DARK)
    lamp = (door[0], door[1] - 1)
    SW, SD, SH = 11, 2, 2
    for sy in (Y, Y + 4):
        sx = X + 4
        block(im, sx, sy, SW, SD, SH, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(1, 1), edge=False, base_line=DARK)
        for u in range(1, SW - 1, 2):
            line(im, [(sx + u, sy), (sx + u, sy + SD - 1)], MID)
            for v in range(SH): px(im, *south_px(sx, sy, SW, SD, SH, 1, u, v), DARK)
        line(im, [(sx + SW - 1, sy), (sx + SW - 1, sy + SD - 1)], DARK)
    line(im, [(X + W, Y + 5), (RX + RL + 1, Y + 5)], LIGHT)       # coolant out to the radiator
    # pipes to the spheres, a blue collar on the oxygen's, a red one on the hydrogen's
    line(im, [(19, 20), (19, 25), (22, 25)], LIGHT); px(im, 21, 25, BLUE)
    line(im, [(26, 20), (32, 20)], LIGHT); px(im, 31, 20, RED)
    ball(21, 30, 3, 2)                                  # oxygen
    ball(30, 30, 6, 2)                                  # hydrogen
    # the electrolyser, its status light, its pipe up to the housing
    EX, EY = 7, 21
    block(im, EX, EY, 6, 4, 3, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(1, 1))
    status = south_px(EX, EY, 6, 4, 3, 1, 4, 1); px(im, *status, GRASS)
    line(im, [(13, 19), (13, 22)], LIGHT)
    person(im, 2, 28)
    lit = {p: WIN for p in wins}
    lit.update({lamp: WARM_, status: (120, 255, 120, 255)})
    def glow(p, c, night):
        px(im, *p, c); lit[p] = night
    if makes == 'power':
        for sy in (Y, Y + 4):
            sx = X + 4
            for k, u in enumerate(range(1, SW - 1, 2)):
                hot = (k - f) % PLANT_FRAMES == 0                # (a brighter gap runs along each stack)
                for y in (sy, sy + 1): glow((sx + u, y), WHITE if hot else YELLOW, (255, 250, 205, 255) if hot else (255, 236, 120, 255))
                for v in range(SH): glow(south_px(sx, sy, SW, SD, SH, 1, u, v), YELLOW if hot else ORANGE, (255, 170, 60, 255))
        for v in range(1, RH - 1):
            for u in range(3, RW - 1, 3): glow((RX + RL + u + v, RY - RL - v), ORANGE, (255, 120, 40, 255))
    if makes == 'hydrogen':
        BATH, PIPE = (150, 205, 255, 255), (120, 180, 255, 255)
        for y in range(EY, EY + 3):
            for x in range(EX + 1, EX + 6):
                bubble = (x * 3 + y * 5 + f) % PLANT_FRAMES == 0
                glow((x, y), WHITE if bubble else WATER, (225, 240, 255, 255) if bubble else BATH)
        for y in (19, 20): glow((13, y), WATER, BATH)
        for x in range(26, 32):
            head = (x - f) % PLANT_FRAMES < 2                     # (runs east, to the sphere)
            glow((x, 20), WATER if head else BLUE, BATH if head else PIPE)
        cx, cy, r = 38, 22, 6
        for x in range(cx - r, cx + r + 1):
            dx = x - cx
            y0 = cy + round(math.sqrt(r * r - dx * dx) * .35)
            for y in (y0, y0 + 1):
                if dx * dx + (y - cy) ** 2 <= r * r - 2: glow((x, y), WATER if dx < -1 else BLUE, PIPE)
    return im, [lit]


PLANT_FRAMES = 4


def plant_looks():
    """The fuel cell plant at work, by what it makes: moon_fuelcell-<makes>.png and its night lights, PLANT_FRAMES
    each side by side (client/src/custom.ts MAKING_LOOKS)."""
    for makes in ('hydrogen', 'power'):
        day, dark = (Image.new('RGBA', (48 * PLANT_FRAMES, 32), (0, 0, 0, 0)) for _ in range(2))
        for f in range(PLANT_FRAMES):
            im, (lit,) = fuelcell(makes, f)
            day.paste(finish(im), (48 * f, 0))
            for (x, y), c in lit.items(): dark.putpixel((48 * f + x, y), c)
        for d in (HERE, MOON_BUILDINGS):
            day.save(os.path.join(d, f'moon_fuelcell-{makes}.png'))
            dark.save(os.path.join(d, f'moon_fuelcell-{makes}-night.png'))


def pad():
    im = canvas(4, 4)
    CX, CY, R = 30, 33, 24
    # the sintered disc: dark, a mid edge, scorch at the middle
    for y in range(CY - R, CY + R + 1):
        for x in range(CX - R, CX + R + 1):
            d = math.hypot(x - CX, y - CY)
            if d <= R:
                c = MID if d > R - 2 else DARK
                if d < 9 and rnd(x, y, 'pad') % 100 < (9 - d) * 9: c = BLACK
                px(im, x, y, c)
    # markings: a white ring and a cross
    for a in range(0, 360, 3):
        t = math.radians(a)
        px(im, CX + round(14 * math.cos(t)), CY + round(14 * math.sin(t)), WHITE if a % 12 < 9 else DARK)
    for k in range(-5, 6):
        px(im, CX + k, CY, YELLOW); px(im, CX, CY + k, YELLOW)
    # edge lights every 45 degrees
    lights = []
    for a in range(0, 360, 45):
        t = math.radians(a)
        p = (CX + round((R - 1) * math.cos(t)), CY + round((R - 1) * math.sin(t)))
        px(im, *p, RED if a in (0, 180) else YELLOW); lights.append(p)
    # the blast berm round the north-east: heaped regolith, lit on top, shadowed east
    for a in range(-110, 10, 2):
        t = math.radians(a)
        for rr in (R + 3, R + 4, R + 5):
            x, y = CX + round(rr * math.cos(t)), CY + round(rr * math.sin(t))
            for hgt in range(0, 3):
                px(im, x + hgt, y - hgt, LIGHT if hgt == 2 else MID)
            deep(im, x + 3, y)
    # a fuel cart parked at the south-west edge
    block(im, 8, 52, 5, 3, 3, roof=WHITE, west=LIGHT, south=MID, skew=1, sh=(1, 1), edge=False)
    return im, [{p: (BEAC if im.getpixel(p) == RED else WARM_) for p in lights}]


def solar():
    """Rows of tilted panels, as on the Earth's solar farm, without its shed: 2x2, four rows."""
    im = canvas(2, 2)
    for y in range(3, 30, 7):
        x0, x1, rows = 2, 28, 4
        shade_rect(im, x0 + 1, y + rows + 1, x1 + 1, y + rows + 2)
        rect(im, x0, y, x1, y + rows - 1, BLUE)
        line(im, [(x0, y), (x1, y)], WATER)
        for x in range(x0 + 3, x1, 4): line(im, [(x, y + 1), (x, y + rows - 1)], DARK)
        for x in range(x0 + 1, x1, 4): px(im, x, y + 1, WATER)
        line(im, [(x0, y + rows), (x1, y + rows)], DARK)
        px(im, x0, y, WHITE)
        for x in range(x0 + 2, x1, 8): px(im, x, y + rows + 1, MID)
    return im, None


def tank():
    """A storage tank: a white pressure vessel standing on a low footing, drawn as the originals' oil tanks are: a
    round head up-right, the shell running down-left to the ground, shaded in bands along its length. (Lying on its
    side it can't be drawn clean in this view: its end turns into a leaning oval.) Two steel bands round the shell, a
    relief valve with a red handwheel on the head, a filling pipe out of the foot with a yellow coupling. 2x2."""
    im = canvas(2, 2)
    CX, CY, R, FOOT, H = 11, 19, 6, 1, 8          # the ground centre, radius, the footing's height, the shell's
    TOP = FOOT + H
    BANDS = (3, 6)                                 # the steel bands, by height
    BODY = (WHITE, LIGHT, MID, DARK)
    STEEL = {WHITE: LIGHT, LIGHT: MID, MID: DARK, DARK: DARK}
    # the shadow: the whole column dropped east
    m = Image.new('L', im.size, 0)
    dm = ImageDraw.Draw(m)
    for t in range(0, TOP + 1):
        dm.ellipse([CX + t - R + 3, CY - t - R + 3, CX + t + R + 3, CY - t + R + 2], fill=255)
    fx, fy = CX - 1, CY + R                        # (the filling pipe's, see below)
    dm.rectangle([fx + 2, fy + 1, fx + 2, fy + 5], fill=255)
    _civ.shade_mask(im, m)
    # the footing and the shell: discs stacked up-right, each pixel shaded by the bearing of the wall it is on
    for t in range(0, TOP):
        r = R + 1 if t < FOOT else R
        ox, oy = CX + t, CY - t
        for y in range(oy - r, oy + r + 1):
            for x in range(ox - r, ox + r + 1):
                dx, dy = (x - ox) / (r + 0.5), (y - oy) / (r + 0.5)
                if dx * dx + dy * dy > 1: continue
                v = -dx * 0.85 - dy * 0.35
                k = 0 if v > 0.45 else 1 if v > -0.1 else 2 if v > -0.6 else 3
                c = (LIGHT, MID, DARK, DARK)[k] if t < FOOT else BODY[k]
                if t - FOOT in BANDS: c = STEEL[c]
                px(im, x, y, c)
    # the head: white, a light rim to the lit side, mid to the shaded
    hx, hy = CX + TOP, CY - TOP
    for y in range(hy - R, hy + R + 1):
        for x in range(hx - R, hx + R + 1):
            dx, dy = (x - hx) / (R + 0.5), (y - hy) / (R + 0.5)
            d = dx * dx + dy * dy
            if d > 1: continue
            px(im, x, y, WHITE if d < 0.62 else LIGHT if dx + dy < 0 else MID)
    # the relief valve on the head, its red handwheel
    vx, vy = hx + 2, hy - 1
    line(im, [(vx, vy), (vx + 1, vy - 1)], DARK)
    px(im, vx + 1, vy - 2, RED); px(im, vx + 2, vy - 2, RED)
    # the filling point: a pipe out of the foot of the shell, south, a valve with a red handwheel, a yellow coupling
    line(im, [(fx, fy), (fx, fy + 4)], WHITE)
    line(im, [(fx + 1, fy), (fx + 1, fy + 4)], MID)
    px(im, fx, fy + 5, YELLOW); px(im, fx + 1, fy + 5, ORANGE)
    px(im, fx - 1, fy + 2, RED); px(im, fx, fy + 2, DARK)
    person(im, 27, 29)
    return im, None


def track_tiles():
    """16 tiles side by side: flattened regolith with two wheel ruts, joining the neighbours in the mask's bits
    (1 N, 2 E, 4 S, 8 W). A tile with no neighbours is a short pad of track."""
    strip = Image.new('RGB', (16 * 16, 16), KEY)
    for m in range(16):
        ox = m * 16
        def band(x0, y0, x1, y1):
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    if rnd(ox + x, y, 'trk') % 5 < 2: strip.putpixel((ox + x, y), KEY_SHADE)
        def ruts(horizontal, a, b):
            for k in range(a, b + 1):
                for off in (5, 10):
                    p = (ox + k, off) if horizontal else (ox + off, k)
                    strip.putpixel(p, KEY_DEEP if rnd(p[0], p[1], 'rut') % 4 else KEY_SHADE)
        band(4, 4, 11, 11)
        if m & 1: band(4, 0, 11, 3)
        if m & 4: band(4, 12, 11, 15)
        if m & 8: band(0, 4, 3, 11)
        if m & 2: band(12, 4, 15, 11)
        if m & 1: ruts(False, 0, 10)
        if m & 4: ruts(False, 5, 15)
        if m & 8: ruts(True, 0, 10)
        if m & 2: ruts(True, 5, 15)
        if m == 0 or m in (1, 4, 5): ruts(False, 4, 11)
        if m in (2, 8, 10): ruts(True, 4, 11)
    out = finish(strip)
    out.save(os.path.join(HERE, 'moon_track.png'))
    out.resize((out.width * 4, out.height * 4), Image.NEAREST).save(os.path.join(HERE, 'moon_track@4x.png'))
    out.save(os.path.join(MOON_BUILDINGS, 'moon_track.png'))
    return out


SPECS = [
    ('lander', 2, 2, 'Lander', 'The lander that brought the first load, standing where it came down: gold foil, four legs, a scorch mark.', lander),
    ('habitat', 3, 3, 'Habitat', 'Inflatable dome on a drum shielded with bagged regolith, portholes, an airlock to the south-west.', habitat),
    ('control', 3, 3, 'Control centre', 'A white block with a blue band, dishes on the roof turned to Earth, radiators and a beacon mast.', control),
    ('lab', 3, 3, 'Research lab', 'Two modules and a tunnel, a little telescope dome, glovebox hatches, a robot arm, sample cases.', lab),
    ('hydroponics', 4, 2, 'Hydroponics bay', 'A long glass tunnel with rows of green inside, its service module and water tank at the west end.', hydroponics),
    ('icemine', 5, 5, 'Ice mine', 'An open pit dug in benches with ice in its floor, an orange excavator, a feed hopper and conveyor to the plant that bakes the water out, a tailings heap, two blue-banded water tanks.', icemine),
    ('he3mine', 8, 8, 'Helium 3 mine', 'A wide field scraped in strips with low berms between, a bucket-wheel digger, a conveyor to the plant, a long steel kiln on rollers with a fire slot in its hood, a gas separator column, radiators, spent dust, yellow-banded gas spheres.', he3mine),
    ('tank', 2, 2, 'Storage tank', 'A white pressure vessel standing on a footing, two steel bands round it, a relief valve with a red handwheel on top, a filling pipe with a yellow coupling.', tank),
    ('dish', 3, 3, 'Radio dish', 'A big white dish on its mount with a receiver hut.', dish),
    ('garage', 3, 2, 'Rover garage', 'A hangar vault with its door in the west end, a charging post for its rover (drawn by the map).', garage),
    ('fuelcell', 3, 2, 'Fuel cell plant', 'A white cabinet with two ribbed fuel cell stacks, a radiator panel, the electrolyser with its status light, piped to a big hydrogen sphere and a small oxygen one.', fuelcell),
    ('pad', 4, 4, 'Landing pad', 'A sintered disc with a ring and cross, edge lights and a blast berm round the north-east.', pad),
    ('solar', 2, 2, 'Solar array', 'Four rows of tilted panels, like the solar farm on Earth.', solar),
]

def drum(band_body):
    """A supply canister of gas or water: a white drum standing on end, the storage tank in small. Its lid is a flat
    ellipse (long axis north-west to south-east, as an upright cylinder's top lies in this view), the wall that lid
    swept down-left a px per px of height, so it shows as an upright cylinder and not a ball. The lid white with a
    light rim, the wall a shade down (lit north-west, dark south-east, a white line on the lit edge), a darker chime
    at the foot, a broad band round the wall in the colour of what it holds (none: all white), a valve with a red
    handwheel on the lid. 1x1."""
    LID = ['###...', '####..', '.####.', '..####', '...###']    # top-left at (9, 1)
    H = 6                                                      # the wall's height in px
    SHADES = [0, 1, 1, 1, 1, 1, 2, 2, 3, 3]                    # each diagonal line of the wall (x + y), north-west first
    BODY, CHIME = (WHITE, LIGHT, MID, DARK), (LIGHT, MID, DARK, DARK)
    RINGS = {0: CHIME, 2: band_body or BODY, 3: band_body or BODY}   # the wall's rows, 0 at the foot
    def draw():
        im = canvas(1, 1)
        lid = {(9 + x, 1 + y) for y, r in enumerate(LID) for x, ch in enumerate(r) if ch == '#'}
        near = {}                                              # each line's lowest lid px: where the wall hangs from
        for x, y in lid: near[x + y] = min(near.get(x + y, (99, 0, 0)), (x - y, x, y))
        w0 = min(near)
        wall = {}
        for w, (_, x, y) in near.items():
            for i in range(H): wall[(x - (H - i), y + (H - i))] = (SHADES[w - w0], i)
        # the shadow: the whole drum dropped east
        m = Image.new('L', im.size, 0)
        for x, y in set(wall) | lid:
            if x + 2 < 16: m.putpixel((x + 2, y + 1), 255)
        _civ.shade_mask(im, m)
        for (x, y), (k, i) in wall.items(): px(im, x, y, RINGS.get(i, BODY)[k])
        px(im, 7, 10, DARK)                                    # (a stray mid in the dark foot)
        for x, y in lid:
            k = SHADES[x + y - w0]
            if (x - 1, y) not in lid or (x, y + 1) not in lid: c = LIGHT if k <= 2 else MID   # the near rim
            elif (x + 1, y) not in lid or (x, y - 1) not in lid: c = WHITE if k <= 2 else LIGHT  # the far rim
            else: c = WHITE
            px(im, x, y, c)
        px(im, 12, 2, DARK); px(im, 13, 1, RED)                # the valve
        return im, None
    return draw


def crate():
    """A supply crate of food: a wooden box on the ground, its three faces kept apart by tone (the lid mid, the lit
    west side light, the south side dark), slats round the sides and planks on the lid with dark gaps between. 1x1."""
    im = canvas(1, 1)
    X, Y, W, D, H = 6, 4, 9, 6, 5
    block(im, X, Y, W, D, H, roof=SAND, west=DIRT, south=SAND, skew=1, sh=(2, 1), edge=False, base_line=DARK)
    for v in range(H - 1):
        for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, v), SAND if v % 2 else DARK)
    for v in (1, 3):                                   # (the west side's gaps, level with the south side's)
        for u in range(D): px(im, *west_px(X, Y, W, D, H, 1, u, v), SAND)
    for u in (2, 5): line(im, [(X + u, Y), (X + u, Y + D - 1)], DARK)
    line(im, [(X, Y), (X + W - 1, Y)], DIRT); line(im, [(X, Y), (X, Y + D - 1)], DIRT)
    line(im, [(X + W - 1, Y + 1), (X + W - 1, Y + D - 1)], DARK)
    return im, None


CANISTER_SPECS = [
    ('canister_water', 1, 1, 'Supply canister: water', 'A white drum standing on end, a storage tank in small: a flat lid with a red valve, a broad blue band round the wall.', drum((WATER, BLUE, BLUE, DARK))),
    ('canister_oxygen', 1, 1, 'Supply canister: oxygen', 'A white drum standing on end, a storage tank in small: a flat lid with a red valve, the wall all white.', drum(None)),
    ('canister_hydrogen', 1, 1, 'Supply canister: hydrogen', 'A white drum standing on end, a storage tank in small: a flat lid with a red valve, a broad orange band round the wall.', drum((YELLOW, ORANGE, ORANGE, DARK))),
    ('canister_food', 1, 1, 'Supply canister: food', 'A wooden supply crate, planks on its lid, slats on its sides.', crate),
]
SPECS += CANISTER_SPECS


if __name__ == '__main__':
    made = {}
    for slug, w, h, title, idea, fn in SPECS:
        im, night = fn()
        work = [fn(f)[0] for f in range(fn.work)] if hasattr(fn, 'work') else None
        made[slug] = (save_moon(im, slug, w, h, title, idea, night, work), w, h)
    track = track_tiles()
    plant_looks()
    # a sheet of every module on regolith at 3x, for review
    REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)
    order = ['lander', 'habitat', 'control', 'lab', 'hydroponics', 'icemine', 'he3mine', 'dish', 'garage', 'fuelcell', 'pad', 'solar', 'tank']
    order += [c[0] for c in CANISTER_SPECS]
    pos, x, y, rowh = {}, 8, 8, 0
    for s in order:
        img = made[s][0]
        if x + img.width > 300: x, y, rowh = 8, y + rowh + 12, 0
        pos[s] = (x, y); x += img.width + 12; rowh = max(rowh, img.height)
    sheet = Image.new('RGBA', (308, y + rowh + 8 + 28), REG + (255,))
    sp = sheet.load()
    for yy in range(sheet.height):
        for xx in range(sheet.width):
            if rnd(xx, yy, 'reg') % 37 == 0: sp[xx, yy] = SPECK + (255,)
    for s in order: sheet.alpha_composite(made[s][0], pos[s])
    # the track tiles along the bottom
    for m in range(16): sheet.alpha_composite(track.crop((m * 16, 0, m * 16 + 16, 16)), (8 + m * 18, sheet.height - 24))
    sheet.convert('RGB').resize((sheet.width * 3, sheet.height * 3), Image.NEAREST).save(os.path.join(HERE, 'sheet@3x.png'))
    print('wrote', len(made), 'modules, moon_track.png and sheet@3x.png')

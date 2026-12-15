"""Moon base modules (lunar missions, see the plan artifact): the modules, a solar array and the
track tiles, on see-through ground so they stand on the Moon's own regolith.

  moon_lander       2x2  the lander that brought the first load; stays where it came down
  moon_habitat      3x3  inflatable dome on a regolith-shielded drum, airlock to the south-west
  moon_control      3x3  control centre: a low block with dishes to Earth and a mast
  moon_lab          3x3  research lab: two modules and a tunnel, a sample bay, a robot arm
  moon_hydroponics  4x2  hydroponics bay: a long glass tunnel, green inside
  moon_icemine      3x3  ice mine: a pit, a digger, a conveyor, the plant and its water and oxygen tanks
  moon_he3mine      3x3  helium 3 mine: a scraped field, a bucket-wheel digger, a kiln that heats the dust, gas tanks
  moon_tank         2x2  storage tank: a white pressure vessel lying on two saddles, a relief valve and a hose reel
  moon_canister_*   1x1  supply canister: a little banded pressure vessel (water blue, oxygen white, hydrogen orange), or a
                         crate of food
  moon_dish         3x3  radio dish
  moon_garage       3x2  rover garage: a hangar vault, its rover's charging post (rover.py draws the rover)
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


def icemine():
    im = canvas(3, 3)
    # the pit, terraced, at the north-east; ice glints at the bottom
    for r, c in [(15, KEY_SHADE), (12, KEY_DEEP), (9, DARK), (6, BLACK)]:
        for y in range(12 - r, 12 + r + 1):
            for x in range(31 - r - 3, 31 + r + 4):
                if ((x - 31) / (r + 3)) ** 2 + ((y - 12) / r) ** 2 <= 1: px(im, x, y, c)
    for (x, y) in [(29, 11), (32, 13), (34, 10), (30, 14)]: px(im, x, y, WATER)
    for (x, y) in [(31, 12), (33, 12)]: px(im, x, y, WHITE)
    # the digger on the pit's rim: an orange cab on tracks with its boom and bucket into the pit
    block(im, 22, 20, 6, 4, 3, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=(2, 2), edge=False)
    rect(im, 18, 26, 25, 27, DARK)
    line(im, [(26, 21), (31, 16)], YELLOW); line(im, [(31, 16), (33, 18)], YELLOW)
    rect(im, 32, 18, 34, 19, DARK)
    # the conveyor from the pit to the plant, south-west
    for k in range(0, 15):
        x, y = 26 - k, 30 + k // 2
        px(im, x, y, MID); px(im, x, y - 1, DARK if k % 2 else LIGHT)
    # the processing plant: a block with a hopper, and its two tanks (water white-and-blue, oxygen white)
    X, Y, W, D, H = 8, 32, 12, 8, 6
    block(im, X, Y, W, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
    rect(im, X + 8, Y + 1, X + 10, Y + 3, BLACK)
    wins = [south_px(X, Y, W, D, H, 1, u, 2) for u in (3, 6, 9)]
    for p in wins: px(im, *p, BLACK)
    o1 = cylinder(im, 30, 42, 3, 6, top=WHITE, rim=LIGHT, body=(WHITE, LIGHT, BLUE, BLUE), shadow=3)
    o2 = cylinder(im, 39, 42, 3, 6, top=WHITE, rim=LIGHT, shadow=3)
    line(im, [(22, 40), (27, 40)], LIGHT); line(im, [(33, 40), (36, 40)], LIGHT)
    person(im, 4, 44)
    return im, [{p: WIN for p in wins}]


def he3mine():
    im = canvas(3, 3)
    # the field: the top layer of regolith scraped off in long strips to the north-east (helium 3 sits in the dust),
    # a darker band between low berms of what was pushed aside
    for y in range(1, 21):
        for x in range(21 - y // 2, 47 - y // 2):
            if y % 4 == 0: px(im, x, y, LIGHT if rnd(x, y, 'berm') % 3 else MID)
            elif y % 4 == 1: px(im, x, y, KEY_DEEP)
            elif rnd(x, y, 'he3f') % 3: px(im, x, y, KEY_SHADE)
    # the digger: an orange body on tracks with a bucket wheel on its boom, biting into the strip ahead
    rect(im, 26, 15, 34, 16, DARK)                                  # tracks
    block(im, 30, 9, 6, 4, 4, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=(2, 2), edge=False)
    line(im, [(35, 10), (40, 5)], YELLOW)                           # the boom, up to the wheel
    W = (42, 4)
    for a in range(0, 360, 20):
        t = math.radians(a)
        px(im, W[0] + round(3.4 * math.cos(t)), W[1] + round(3.4 * math.sin(t)), DARK if a % 40 else YELLOW)
    px(im, *W, ORANGE)
    # the conveyor from the digger down to the plant's hopper
    for k in range(0, 12):
        x, y = 26 - k, 18 + k
        px(im, x, y, MID); px(im, x + 1, y, DARK if k % 2 else LIGHT)
    # the plant: a hopper block, and the kiln, a long drum that heats the dust till the gas comes out (its middle glows)
    X, Y, W_, D, H = 7, 27, 8, 7, 7
    block(im, X, Y, W_, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
    rect(im, X + 4, Y + 1, X + 6, Y + 3, BLACK)                     # the hopper's mouth
    wins = [south_px(X, Y, W_, D, H, 1, u, 2) for u in (2, 5)]
    for p in wins: px(im, *p, BLACK)
    def hot(x, th, shade):
        if not (20 <= x <= 25 and 0.4 < th < 2.7): return None
        return YELLOW if shade == WHITE else ORANGE if shade in (LIGHT, MID) else RED
    vault(im, 15, 31, 34, 5, glass=hot, ribs=0)
    for x in (18, 28):                                              # its tyres, where rollers turn it
        for th10 in range(4, 28):
            th = math.pi * th10 / 32
            h, gy = 5 * math.sin(th), 34 - 5 * math.cos(th)
            px(im, round(x + h), round(gy - h), DARK if th > 1.6 else MID)
    # spent dust tipped out to the south-east, a grey heap
    dome(im, 41, 42, 5, base=MID, lit=LIGHT, mid=MID, dark=DARK)
    # the gas tanks: white bottles with a yellow band, helium 3 waiting for a lander home
    cylinder(im, 22, 45, 2, 4, top=WHITE, rim=LIGHT, body=(WHITE, LIGHT, YELLOW, YELLOW), shadow=2)
    cylinder(im, 28, 45, 2, 4, top=WHITE, rim=LIGHT, body=(WHITE, LIGHT, YELLOW, YELLOW), shadow=2)
    line(im, [(21, 42), (20, 42)], LIGHT)
    top = beacon_mast(im, X + 1, Y + 3, 6, top=RED)
    person(im, 4, 45)
    bootprints(im, [(5, 47), (14, 46), (20, 47)], 'he3')
    glow = [(x + 3, 34 - 4) for x in (21, 23)]
    lit = {**{p: WIN for p in wins}, **{p: (255, 160, 60, 255) for p in glow}}
    return im, [{**lit, top: BEAC}, dict(lit)]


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


def capsule(im, x0, x1, yc, R, lift, cap=None, body=(WHITE, LIGHT, MID, DARK), seams=(), shadow=True):
    """A pressure vessel lying east-west, raised `lift` px: a cylinder of radius R whose axis runs from x0 to x1 at
    ground y = yc, with domed ends `cap` px long (default R). Drawn as sampled 3D points with a depth buffer: a point
    (x, y, z) shows at (x + z, y - z), and of points on the same pixel the one more west, south and up is in front.
    Lit from the west, a little north, and above. seams: x positions of weld rings, a shade darker. Returns the
    axis's height."""
    cap = R if cap is None else cap
    zc = lift + R
    best = {}
    xs = [x0 - cap + i * 0.2 for i in range(int((x1 - x0 + 2 * cap) * 5) + 1)]
    steps = 12 * R
    for x in xs:
        e = (x - x0) / cap if x < x0 else (x - x1) / cap if x > x1 else 0.0
        if abs(e) >= 1: continue
        r = R * math.sqrt(1 - e * e)
        for i in range(steps * 2):
            th = math.pi * i / steps
            cy, sz = math.cos(th), math.sin(th)
            y, z = yc + r * cy, zc + r * sz
            nx, ny, nz = e * R / cap, cy * r / R, sz * r / R      # (the dome's normal leans out along the axis)
            P = (round(x + z), round(y - z))
            d = -x + y + z
            if P in best and best[P][0] >= d: continue
            n = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            best[P] = (d, (-0.8 * nx - 0.2 * ny + 0.55 * nz) / n, x)
    if shadow:
        m = Image.new('L', im.size, 0)
        dm = ImageDraw.Draw(m)
        # the shadow falls east and a little south, onto the ground under and beside it
        dm.polygon([(x0 - cap + 3, yc + 2), (x0 + 2, yc - R + 2), (x1 + zc + 2, yc - R + 2), (x1 + cap + zc + 2, yc + 1),
                    (x1 + zc + 1, yc + R + 1), (x0 + 3, yc + R + 1)], fill=255)
        _civ.shade_mask(im, m)
    for P, (d, v, x) in best.items():
        k = 0 if v > 0.45 else 1 if v > 0.12 else 2 if v > -0.15 else 3
        if any(round(x) == s_ for s_ in seams): k = min(3, k + 1)
        px(im, *P, body[k])
    return zc


def tank():
    """A storage tank: a white pressure vessel lying east-west on two saddles, a relief valve with a red handwheel on
    top, a pipe down to the filling point at the west. 2x2."""
    im = canvas(2, 2)
    X0, X1, YC, R, LIFT, CAP = 5, 17, 19, 5, 3, 3
    SADDLES = (X0 + 1, X1 - 3)
    # the saddles: grey cradles near each end, under the vessel; steel straps hold it down over them
    for sx in SADDLES:
        block(im, sx + LIFT, YC - R - LIFT, 3, 2 * R + 1, LIFT, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 1), edge=False)
    # the filling point at the west: a valve box with a yellow coupling, its pipe up into the vessel's end
    bx, by = 2, YC + 5
    line(im, [(bx + 3, by - 2), (X0 + LIFT + 1, by - 5)], MID)
    block(im, bx + 2, by - 2, 3, 2, 2, roof=LIGHT, west=MID, south=DARK, skew=1, sh=(1, 1), edge=False)
    px(im, bx, by + 1, YELLOW)
    zc = capsule(im, X0, X1, YC, R, LIFT, cap=CAP, seams=(X0, X1, *(sx + 1 for sx in SADDLES)))
    # the relief valve on top, its red handwheel
    tx, ty = X1 - 2 + zc + R, YC - zc - R
    line(im, [(tx, ty), (tx + 1, ty - 1)], DARK)
    px(im, tx + 1, ty - 2, RED); px(im, tx + 2, ty - 2, RED)
    person(im, 24, 27)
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
    ('icemine', 3, 3, 'Ice mine', 'A terraced pit with ice at the bottom, an orange digger, a conveyor, the plant and its water and oxygen tanks.', icemine),
    ('he3mine', 3, 3, 'Helium 3 mine', 'A field scraped in strips, a bucket-wheel digger, a long kiln glowing in the middle, radiators, a heap of spent dust, yellow-banded gas tanks.', he3mine),
    ('tank', 2, 2, 'Storage tank', 'A white pressure vessel lying on two saddles, a relief valve with a red handwheel, a hose at the filling point.', tank),
    ('dish', 3, 3, 'Radio dish', 'A big white dish on its mount with a receiver hut.', dish),
    ('garage', 3, 2, 'Rover garage', 'A hangar vault with its door in the west end, a charging post for its rover (drawn by the map).', garage),
    ('pad', 4, 4, 'Landing pad', 'A sintered disc with a ring and cross, edge lights and a blast berm round the north-east.', pad),
    ('solar', 2, 2, 'Solar array', 'Four rows of tilted panels, like the solar farm on Earth.', solar),
]

def banded_vessel(im, x0, x1, yc, R, lift, cap, band, band_body, body=(WHITE, LIGHT, MID, DARK)):
    """capsule()'s pressure vessel lying east-west, with a band round it: the points from x band[0] to band[1] (along
    the axis) in band_body's shades instead of body's. Returns the axis's height."""
    zc = lift + R
    best = {}
    xs = [x0 - cap + i * 0.2 for i in range(int((x1 - x0 + 2 * cap) * 5) + 1)]
    steps = 12 * R
    for x in xs:
        e = (x - x0) / cap if x < x0 else (x - x1) / cap if x > x1 else 0.0
        if abs(e) >= 1: continue
        r = R * math.sqrt(1 - e * e)
        for i in range(steps * 2):
            th = math.pi * i / steps
            cy, sz = math.cos(th), math.sin(th)
            y, z = yc + r * cy, zc + r * sz
            nx, ny, nz = e * R / cap, cy * r / R, sz * r / R
            P = (round(x + z), round(y - z))
            d = -x + y + z
            if P in best and best[P][0] >= d: continue
            n = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            best[P] = (d, (-0.8 * nx - 0.2 * ny + 0.55 * nz) / n, x)
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon([(x0 - cap + 3, yc + 2), (x0 + 2, yc - R + 2), (x1 + zc + 2, yc - R + 2), (x1 + cap + zc + 2, yc + 1),
                               (x1 + zc + 1, yc + R + 1), (x0 + 3, yc + R + 1)], fill=255)
    _civ.shade_mask(im, m)
    for P, (d, v, x) in best.items():
        k = 0 if v > 0.45 else 1 if v > 0.12 else 2 if v > -0.15 else 3
        px(im, *P, (band_body if band[0] <= x <= band[1] else body)[k])
    return zc


def bottle(band_body):
    """A supply canister of gas or water: a little white pressure vessel lying on two saddles, as a storage tank in
    small, a broad band round it in the colour of what it holds (none: all white), a valve at its east end. 1x1."""
    def draw():
        im = canvas(1, 1)
        X0, X1, YC, R, LIFT, CAP = 3, 7, 11, 3, 1, 2
        for sx in (X0, X1 - 1):
            block(im, sx + LIFT, YC - R - LIFT, 2, 2 * R + 1, LIFT, roof=MID, west=LIGHT, south=DARK, skew=1, sh=None, edge=False)
        zc = banded_vessel(im, X0, X1, YC, R, LIFT, CAP, (2.6, 5.4) if band_body else (0, -1), band_body)
        px(im, X1 + zc + R - 1, YC - zc - R + 1, DARK)
        return im, None
    return draw


def crate():
    """A supply crate of food: a wooden box on the ground, planks on its lid, slats on its side. 1x1."""
    im = canvas(1, 1)
    X, Y, W, D, H = 7, 3, 8, 5, 6
    block(im, X, Y, W, D, H, roof=SAND, west=DIRT, south=SAND, skew=1, sh=(2, 1), edge=False)
    for v in (1, 3): line(im, [south_px(X, Y, W, D, H, 1, 0, v), south_px(X, Y, W, D, H, 1, W - 1, v)], DARK)
    for u in (2, 5): line(im, [(X + u, Y), (X + u, Y + D - 1)], DARK)
    return im, None


CANISTER_SPECS = [
    ('canister_water', 1, 1, 'Supply canister: water', 'A little white pressure vessel on two saddles, a storage tank in small, with a broad blue band.', bottle((WATER, BLUE, BLUE, DARK))),
    ('canister_oxygen', 1, 1, 'Supply canister: oxygen', 'A little white pressure vessel on two saddles, a storage tank in small, all white.', bottle(None)),
    ('canister_hydrogen', 1, 1, 'Supply canister: hydrogen', 'A little white pressure vessel on two saddles, a storage tank in small, with a broad orange band.', bottle((YELLOW, ORANGE, ORANGE, DARK))),
    ('canister_food', 1, 1, 'Supply canister: food', 'A wooden supply crate, planks on its lid, slats on its side.', crate),
]
SPECS += CANISTER_SPECS


if __name__ == '__main__':
    made = {}
    for slug, w, h, title, idea, fn in SPECS:
        im, night = fn()
        made[slug] = (save_moon(im, slug, w, h, title, idea, night), w, h)
    track = track_tiles()
    # a sheet of every module on regolith at 3x, for review
    REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)
    order = ['lander', 'habitat', 'control', 'lab', 'hydroponics', 'icemine', 'he3mine', 'dish', 'garage', 'pad', 'solar', 'tank']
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

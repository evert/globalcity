"""Spaceport, 9x9 tiles (144x144 px), and the rocket that stands on its pad (a separate sprite).

  spaceport.png   the launch complex: a raised pad with a flame trench opening south, the red service tower with
                  its swing arms beside an EMPTY launch mount, the big vehicle assembly building with its tall door,
                  the crawlerway from there to the pad (the crawler parked on it), the control centre with a dish
                  and a row of flags, propellant spheres, a water tower, a payload hall, a lagoon, gardens with a
                  pond and a little rocket garden.
  rocket.png      3 frames side by side (RGBA): standing, firing A, firing B. In the oblique view the rocket leans
                  up-right like every upright thing (45 degrees), and its flame points down-left along its axis.

The client draws the rocket with its base centre (ROCKET_BASE in each frame) on the pad's launch mount (PAD); to
fly it, move it up-right, one px right for every px up, which is straight up in this view.

Drawn by hand (the sprite-ai MCP was not available to the agent that made it).

Run: python3 art/prototype/space/spaceport.py   (writes spaceport.png, rocket.png, their @4x previews,
spaceport_preview.png with the rocket on the pad, and the game copies in client/public/assets/buildings)
"""
from _space import *  # noqa: F401,F403

N = 128
im = dirt(8, 8, 'spaceport', False)       # drawn as 8x8, then set into the 9x9 image 16 px down (see the end)
lit = {}                      # steady night lights
blink = [{}, {}]              # lights that take turns (tower beacons)
PAD = (80, 96)                # the launch mount: where the rocket's base centre goes (in the 8x8 drawing)
SX = 12                       # the pad and the propellant spheres stand this much further right in the 9x9 image

# ---------- ground works: the crawlerway (two lanes of concrete, gravel between) from the VAB door to the pad
CRAWL = [(19, 31), (19, 70), (46, 97), (62 + SX, 97)]   # (from the VAB's door, up near the top)
line(im, CRAWL, LIGHT, 9)
line(im, CRAWL, SAND, 3)
for (x, y) in CRAWL[1:3]: ellipse(im, x - 4, y - 4, x + 4, y + 4, LIGHT)
line(im, CRAWL, SAND, 3)
for a, b in zip(CRAWL, CRAWL[1:]):                                    # gravel texture in the median
    n = max(abs(b[0] - a[0]), abs(b[1] - a[1]))
    for k in range(0, n, 3):
        px(im, a[0] + (b[0] - a[0]) * k // n, a[1] + (b[1] - a[1]) * k // n, DIRT)
# access road from the south edge to the control centre, a lane east to the pad, a lane north to the VAB
ROAD = MID
rect(im, 50, 112, 53, 127, ROAD)
rect(im, 40, 112, 66 + SX, 114, ROAD)
for y in range(114, 127, 4): px(im, 51, y, LIGHT)
rect(im, 2, 33, 4, 110, ROAD)                                          # service road up the west side
rect(im, 2, 108, 40, 110, ROAD)
rect(im, 2, 33, 13, 35, ROAD)

# ---------- the crawler-transporter, parked on the crawlerway
CX, CY = 33, 84
prism(im, CX, CY, 9, 7, 3, roof=MID, west=LIGHT, south=DARK, shadow=2, rivets=False)
for (dx, dy) in [(0, 0), (6, 0), (0, 5), (6, 5)]: rect(im, CX + dx - 3, CY + dy + 3, CX + dx - 2, CY + dy + 4, BLACK)
px(im, CX + 1, CY + 1, YELLOW); px(im, CX + 7, CY + 1, YELLOW)

# ---------- payload hall (north), the water tower and the propellant spheres
prism(im, 76, 4, 18, 10, 8, roof=MID, west=LIGHT, south=DARK, shadow=3)
for u in range(2, 16, 3):
    p = south_px(76, 4, 18, 9, 8, 1, u, 3); px(im, *p, LIGHT); lit[p] = WINDOW
# water tower: four legs up-right, a round tank on top
WT = (56, 66)
for (dx, dy) in [(0, 0), (4, 0), (0, 3), (4, 3)]:
    line(im, [(WT[0] + dx, WT[1] + dy), (WT[0] + dx + 14, WT[1] + dy - 14)], DARK if dx else LIGHT)
shadow_poly(im, [(WT[0] + 5, WT[1] + 2), (WT[0] + 14, WT[1] + 6), (WT[0] + 14, WT[1] + 8), (WT[0] + 5, WT[1] + 5)])
cylinder(im, WT[0] + 16, WT[1] - 14, 4, 4, top=LIGHT, rim=WHITE, body=(WHITE, LIGHT, MID, DARK), shadow=0)
px(im, WT[0] + 20, WT[1] - 20, RED); blink[0][(WT[0] + 20, WT[1] - 20)] = BEACON
# ---------- the control centre (south-west) with a dish and a row of flags
KX, KY, KW, KD, KH = 26, 96, 24, 10, 8
prism(im, KX, KY, KW, KD, KH, roof=MID, west=LIGHT, south=DARK, shadow=3)
for v in (2, 4, 6):
    for u in range(2, KW - 2, 2):
        p = south_px(KX, KY, KW, KD - 1, KH, 1, u, v); px(im, *p, LIGHT if v != 4 else WATER); lit[p] = WINDOW
for u in (2, 5, 8):
    p = west_px(KX, KY, KW, KD - 1, KH, 1, u, 3); px(im, *p, MID); lit[p] = WINDOW
# the dish on the roof, looking up and south
ellipse(im, KX + 13, KY + 1, KX + 21, KY + 6, WHITE, LIGHT)
ellipse(im, KX + 15, KY + 2, KX + 19, KY + 5, LIGHT)
line(im, [(KX + 17, KY + 3), (KX + 20, KY + 0)], DARK); px(im, KX + 20, KY - 1, RED)
blink[1][(KX + 20, KY - 1)] = BEACON
# flags in front: many colours, one for every partner (leaning up-right like every pole)
for i, c in enumerate([RED, BLUE, YELLOW, WHITE, ORANGE, GRASS]):
    x, y = 20 + i * 4, 123
    line(im, [(x, y), (x + 6, y - 6)], WHITE); px(im, x + 1, y + 1, FOREST)
    rect(im, x + 7, y - 6, x + 8, y - 5, c)
    if c == GRASS: px(im, x + 8, y - 5, FOREST)
# paved forecourt and a path to the road
rect(im, 18, 115, 49, 117, LIGHT)
car(im, 44, 120, RED); car(im, 55, 116, WHITE)

# ---------- gardens: a pond, a little rocket garden, trees
ellipse(im, 6, 70, 17, 86, SAND); ellipse(im, 6, 69, 16, 85, WATER)
for (x, y) in [(9, 74), (12, 79)]: line(im, [(x, y), (x + 2, y)], BLUE)
for (x, y, h) in [(8, 100, 8), (12, 102, 6), (15, 99, 10)]:       # display rockets
    for s in range(h):
        px(im, x + s, y - s, WHITE); px(im, x + s + 1, y - s, LIGHT)
    px(im, x + h, y - h, RED); px(im, x + 1, y + 1, FOREST); px(im, x + 2, y + 1, FOREST)
TREES = [(2, 2), (8, 4), (3, 10), (2, 20), (6, 30), (2, 40), (9, 46), (64, 2), (68, 10), (60, 18), (66, 26), (74, 30),
         (84, 30), (92, 36), (102, 40), (96, 50), (104, 46), (114, 44), (122, 52), (108, 58), (120, 66), (124, 80), (112, 84), (120, 92),
         (100, 120), (124, 124), (88, 122), (76, 124), (64, 120), (62, 126), (6, 116), (2, 122), (12, 124),
         (20, 64), (26, 70), (34, 60), (40, 66), (48, 72), (52, 62), (58, 68), (22, 88), (16, 92), (2, 92), (12, 64)]
OPEN = (DIRT, SAND)   # bare ground: room for a tree
def room(im, x, y):
    n = im.width
    return all(0 <= x + dx < n and 0 <= y + dy < n and im.getpixel((x + dx, y + dy)) in OPEN
               for dx in (-1, 2, 4) for dy in (-1, 2, 4))
def grove(x, y):
    return [(x, y), (x + 4, y + 1), (x + 1, y + 4)] if rnd(x, y, 'grove') % 2 else [(x, y), (x + 4, y + 2)]

# night extras: lamps along the crawlerway and the roads, 
for a, b in zip(CRAWL, CRAWL[1:]):
    n = max(abs(b[0] - a[0]), abs(b[1] - a[1]))
    for k in range(4, n, 8):
        x, y = a[0] + (b[0] - a[0]) * k // n, a[1] + (b[1] - a[1]) * k // n
        lit[(x + 5, y - 1)] = WARM
for y in range(40, 108, 8): lit[(5, y)] = WARM
for x in range(10, 40, 8): lit[(x, 111)] = WARM
for y in range(118, 128, 6): lit[(54, y)] = WARM
assert im.size == (N, N)

# ---------- the 9x9 image: the 8x8 drawing set 16 px down, the whole lagoon with sandy shores in the north-east
DY = 16
N9 = 144
full = dirt(9, 9, 'spaceport9', False)
full.paste(im, (0, DY))
im = full
lit = {(x, y + DY): c for (x, y), c in lit.items()}
blink = [{(x, y + DY): c for (x, y), c in b.items()} for b in blink]
PAD = (PAD[0] + SX, PAD[1] + DY)
# ---------- the pad (in the 9x9 image, SX px right of where the 8x8 drawing had it): a raised concrete hardstand, flame trench running south and opening in the south wall
MX, MY, MW, MD, MH = 62 + SX, 82 + DY, 34, 24, 4
prism(im, MX, MY, MW, MD, MH, roof=LIGHT, west=MID, south=DARK, shadow=3, rivets=False)
# the scorched fan below the trench's mouth
for y in range(MY + MD + MH, MY + MD + MH + 10):
    k = y - (MY + MD + MH)
    for x in range(PAD[0] - 6 - k, PAD[0] + k // 2):
        if rnd(x, y, 'scorch') % 3: px(im, x, y, DARK if k < 4 or rnd(x, y, 's2') % 2 else SAND)
# trench: a black slot from under the mount to the south edge of the pad, then the opening in the south wall
rect(im, PAD[0] - 2, PAD[1] - 4, PAD[0] + 2, MY + MD - 1, BLACK)
for v in range(MH):
    for u in range(PAD[0] - 2 - MX, PAD[0] + 3 - MX):
        px(im, *south_px(MX, MY, MW, MD - 1, MH, 1, u, v), BLACK)
line(im, [(PAD[0] - 1, PAD[1] + 1), (PAD[0] + 1, PAD[1] + 1)], MID)        # the deflector's crest, in the trench
line(im, [(PAD[0] - 2, PAD[1] - 5), (PAD[0] + 2, PAD[1] - 5)], WHITE)      # the trench's lit north lip
# the launch mount: four hold-down posts round the trench
for (dx, dy) in [(-5, -5), (4, -5), (-5, 3), (4, 3)]:
    rect(im, PAD[0] + dx, PAD[1] + dy, PAD[0] + dx + 1, PAD[1] + dy + 1, DARK)
    px(im, PAD[0] + dx, PAD[1] + dy, MID)
# markings and drains on the pad
for x in range(MX + 3, MX + MW - 3, 4): px(im, x, MY + MD - 3, MID)
rect(im, MX + 2, MY + 2, MX + 5, MY + 3, DARK)                       # pipe trench hatches
rect(im, MX + MW - 8, MY + 4, MX + MW - 5, MY + 5, DARK)
# floodlight masts at the pad's corners (short poles with a lamp head), lit at night
FLOODS = [(MX + MW - 4, MY + 1), (MX + MW - 3, MY + 12), (MX + MW - 3, MY + MD - 3), (MX + 24, MY + MD - 2), (MX + 3, MY + MD - 2)]
for (x, y) in FLOODS:
    tx, ty = pole(im, x, y, 7, DARK)
    px(im, tx, ty, WHITE); px(im, tx + 1, ty, LIGHT)
    lit[(tx, ty)] = FLOOD; lit[(tx + 1, ty)] = FLOOD
    px(im, x + 1, y + 1, MID)

# ---------- the service tower, north-west of the mount, and its swing arms reaching for the (absent) rocket
T = (PAD[0] - 14, PAD[1] - 8)       # the tower's south-west foot on the pad
TS, TH = 5, 44                      # cross-section, height
tx0, ty0 = T[0], T[1] - TS + 1      # north-west corner of the tower's footprint
# its shadow, falling east-south-east across the pad
shadow_poly(im, [(T[0] + TS, T[1] - 3), (T[0] + TS + 24, T[1] + 9), (T[0] + TS + 24, T[1] + 13), (T[0] + TS, T[1] + 2)])
RX, RY = tx0 + TH, ty0 - TH          # the tower's top (roof) corner
# a boxy steel tower: a red lit west face and a dark south face, both with lattice bracing (X every 6 px)
poly(im, [(RX, RY), (RX, RY + TS - 1), (RX - TH, RY + TS - 1 + TH), (RX - TH, RY + TH)], RED)
poly(im, [(RX, RY + TS - 1), (RX + TS - 1, RY + TS - 1), (RX + TS - 1 - TH, RY + TS - 1 + TH), (RX - TH, RY + TS - 1 + TH)], DARK)
for v in range(1, TH + 1):
    k = v % 6
    for u in range(1, TS - 1):
        brace = k == 0 or u == k or u == TS - 1 - k
        if not brace: px(im, *west_px(RX, RY, TS, TS - 1, TH, 1, u, v), DARK if (u + v) % 2 else BLACK)
    if k == 3: px(im, *west_px(RX, RY, TS, TS - 1, TH, 1, 0, v), ORANGE)
for v in range(0, TH):
    k = v % 6
    for u in range(1, TS - 1):
        brace = k == 0 or u == k or u == TS - 1 - k
        if brace: px(im, *south_px(RX, RY, TS, TS - 1, TH, 1, u, v), RED if u < TS // 2 else BLACK)
        elif (u + v) % 2 == 0: px(im, *south_px(RX, RY, TS, TS - 1, TH, 1, u, v), BLACK)
line(im, [(T[0], T[1] + 1), (T[0] + TS, T[1] + 1)], BLACK)
# the top: a deck, the hammerhead crane's jib reaching east over the mount, a lightning mast and the beacon
rect(im, RX, RY, RX + TS - 1, RY + TS - 1, MID)
line(im, [(RX, RY), (RX + TS - 1, RY)], LIGHT); line(im, [(RX, RY), (RX, RY + TS - 1)], LIGHT)
line(im, [(RX - 3, RY + 3), (RX + 15, RY + 3)], LIGHT); line(im, [(RX - 3, RY + 4), (RX + 15, RY + 4)], DARK)
line(im, [(RX + 14, RY + 5), (RX + 14, RY + 8)], DARK)
mx, my = pole(im, RX + 3, RY + 2, 5, LIGHT)
px(im, mx, my - 1, RED)
blink[0][(mx, my - 1)] = BEACON
# swing arms: at three heights, from the tower's east edge towards where the rocket's body will be
for v in (12, 22, 32):
    x0, y0 = T[0] + TS - 1 + v, T[1] - v - 2
    x1, y1 = PAD[0] - 4 + v, PAD[1] - 4 - v
    line(im, [(x0, y0), (x1, y1)], LIGHT); line(im, [(x0, y0 + 1), (x1, y1 + 1)], DARK)
    px(im, x1, y1, WHITE)
for v in (16, 30):
    p = west_px(RX, RY, TS, TS - 1, TH, 1, 0, TH - v); blink[1][p] = BEACON        # warning lights down the tower

# propellant spheres east of the pad, piped to it
for (a, b) in [((98, 98), (106, 104)), ((98, 102), (110, 116))]:
    line(im, [(a[0] + SX, a[1] + DY), (b[0] + SX, b[1] + DY)], MID, 2)
for (x, y, tag) in [(110 + SX, 104 + DY, BLUE), (116 + SX, 117 + DY, ORANGE)]:
    shadow_poly(im, [(x + 3 + round(math.cos(a) * 7), y + 3 + round(math.sin(a) * 5)) for a in [i * math.pi / 8 for i in range(16)]])
    for (dx, dy) in [(-4, 5), (3, 5), (0, 6)]: line(im, [(x + dx, y + dy), (x + dx + 2, y + dy - 3)], DARK)
    sphere(im, x + 2, y - 2, 6)
    px(im, x, y - 5, tag); px(im, x + 1, y - 5, tag)
    lit[(x - 5, y + 6)] = WARM

# ---------- the vehicle assembly building (north-west), drawn in the 9x9 image so it can stand higher, its tall door on the south face, a low bay to the west
VX, VY, VW, VD, VH = 30, 2, 30, 22, 25    # (in the 9x9 image, near its top edge: 23 px higher than the rest moved)
prism(im, VX, VY, VW, VD, VH, roof=LIGHT, west=WHITE, south=MID, shadow=6, rivets=False)
# panel ribs up the walls (they lean up-right with the walls)
for u in range(2, VW - 1, 4):
    for v in range(0, VH): px(im, *south_px(VX, VY, VW, VD - 1, VH, 1, u, v), LIGHT if v % 4 else DARK)
for u in range(2, VD - 1, 4):
    for v in range(1, VH + 1): px(im, *west_px(VX, VY, VW, VD - 1, VH, 1, u, v), LIGHT if v % 4 else MID)
# the tall door: a dark slot up most of the south face, outlined, with the leaves' seam up the middle
for v in range(3, VH):
    for u in range(10, 19):
        c = BLACK if u in (10, 18) or v == 3 else MID if u == 14 else DARK
        px(im, *south_px(VX, VY, VW, VD - 1, VH, 1, u, v), c)
# rows of windows on both walls; some lit at night
for v in (5, 11, 17):
    for u in list(range(3, 9, 2)) + list(range(21, VW - 2, 2)):
        p = south_px(VX, VY, VW, VD - 1, VH, 1, u, v); px(im, *p, DARK)
        if rnd(u, v, 'vabs') % 3: lit[p] = WINDOW
    for u in range(3, VD - 2, 2):
        p = west_px(VX, VY, VW, VD - 1, VH, 1, u, VH - v); px(im, *p, MID)
        if rnd(u, v, 'vabw') % 3 == 0: lit[p] = WINDOW
# roof: plant, vents, and a round agency emblem (a blue disc with a white orbit)
rect(im, VX + 4, VY + 3, VX + 10, VY + 6, MID); line(im, [(VX + 4, VY + 3), (VX + 10, VY + 3)], WHITE)
for x in range(VX + 14, VX + 26, 3): rect(im, x, VY + 3, x + 1, VY + 4, MID)
ellipse(im, VX + 16, VY + 9, VX + 26, VY + 18, BLUE)
ellipse(im, VX + 17, VY + 12, VX + 25, VY + 15, None, WHITE)
px(im, VX + 19, VY + 11, WHITE); px(im, VX + 23, VY + 15, WHITE); px(im, VX + 21, VY + 13, RED)
px(im, VX + VW - 2, VY + 1, RED); blink[1][(VX + VW - 2, VY + 1)] = BEACON
# the low bay hall against its west side (drawn after: it stands in front)
LX, LY, LW, LD, LH = 15, 20, 11, 12, 8
prism(im, LX, LY, LW, LD, LH, roof=MID, west=LIGHT, south=DARK, shadow=3, rivets=False)
for u in range(2, LW - 1, 3):
    p = south_px(LX, LY, LW, LD - 1, LH, 1, u, 3); px(im, *p, LIGHT); lit[p] = WINDOW

cx, cy, rx, ry = 120, 20, 20, 15          # the lagoon: a rounded, slightly lopsided oval
def lagoon(grow):
    return [(cx + round((rx + grow) * math.cos(a) * (1.1 if math.cos(a) < 0 else 1)),
             cy + round((ry + grow) * math.sin(a) * (1.15 if math.sin(a) > 0 else 1)))
            for a in [i * math.pi / 18 for i in range(36)]]
poly(im, lagoon(2), SAND)
poly(im, lagoon(0), WATER)
for y in range(0, 44):
    for x in range(92, N9):
        if im.getpixel((x, y)) == WATER and rnd(x, y, 'lag') % 9 == 0: px(im, x, y, BLUE)
line(im, [(cx - 12, cy + 4), (cx - 6, cy + 4)], BLUE); line(im, [(cx + 4, cy - 6), (cx + 11, cy - 6)], BLUE)
# the 8x8 drawing's trees, planted last so none stands under what was moved
TREES = [(x, y + DY) for t in TREES for (x, y) in grove(*t)]
for (x, y) in TREES:
    if room(im, x, y):
        tree(im, x + 1, y + 1, big=True)

# a jetty for the recovery boats, and trees round the new ground
rect(im, cx - 2, cy + ry, cx, cy + ry + 6, LIGHT); line(im, [(cx - 2, cy + ry + 6), (cx, cy + ry + 6)], DARK)
for (x, y) in [p for t in [(4, 2), (14, 4), (24, 2), (36, 4), (48, 2), (58, 6), (68, 2), (82, 4), (92, 2), (96, 40), (140, 44), (134, 52),
               (140, 64), (140, 80), (140, 96), (136, 112), (140, 128), (130, 140), (88, 46),
                             (7, 52), (27, 54), (33, 62)] for p in grove(*t)]:
    if room(im, x, y):
        tree(im, x + 1, y + 1, big=True)
assert im.size == (N9, N9)
N = N9
save_building(im, 'spaceport', 'spaceport', 9, 9, 'Spaceport',
              'Discovering Mars milestone landmark: a launch complex; its rocket (rocket.png) stands on the pad and '
              'lifts off when its city launches.')
f0 = {**lit, **blink[0]}
f1 = {**lit, **blink[1]}
save_night([f0, f1], 'spaceport', 9, 9)

# =====================================================================================================================
# the rocket: 3 frames, RGBA. Drawn on a key colour that becomes transparent.
FW, FH = 64, 68
BASE = (19, 44)                       # the rocket's base centre in each frame (where it meets the pad)
KEY = (255, 0, 255)


def draw_rocket(fire):
    r = Image.new('RGB', (FW, FH), KEY)
    bx, by = BASE
    if fire:
        flame(r, bx, by, fire)
    BODY = (WHITE, WHITE, LIGHT, MID)
    DARKB = (DARK, DARK, BLACK, BLACK)
    # side boosters (east one first: it is further back), white with dark nose cones
    def booster(ox):
        cylinder(r, bx + ox, by, 2, 18, top=None, body=(WHITE, LIGHT, MID, DARK), shadow=0)
        cylinder(r, bx + ox, by, 2, 1, top=None, body=DARKB, shadow=0)
        for k, rr in enumerate((2, 1, 1, 0)):
            cylinder(r, bx + ox + 19 + k, by - 19 - k, rr, 0, top=None, body=DARKB if k else (LIGHT, MID, DARK, DARK), shadow=0)
    booster(5)
    # the core: engine skirt, body with bands, nose cone
    cylinder(r, bx, by, 3, 2, top=None, body=DARKB, shadow=0)
    cylinder(r, bx, by, 3, 27, top=None, body=BODY, shadow=0, lift=3)
    for (t0, body) in [(12, DARKB), (22, DARKB), (23, DARKB)]:
        cylinder(r, bx, by, 3, 0, top=None, body=body, shadow=0, lift=t0)
    for k, rr in enumerate((3, 3, 2, 2, 2, 1, 1, 0)):
        cylinder(r, bx + 31 + k, by - 31 - k, rr, 0, top=None, body=BODY, shadow=0)
    r.putpixel((bx + 39, by - 39), LIGHT)
    for t in (16, 17, 18): r.putpixel((bx - 2 + t, by - t), RED)     # a red stripe on the lit side
    booster(-5)
    return r


def flame(r, bx, by, seed):
    """Exhaust along the axis, down-left: a white-hot core, yellow and orange, red tips, a little smoke."""
    L = 12 if seed == 1 else 10
    best = {}                         # each pixel keeps the hottest value any slice of the plume gives it
    for s in range(0, L + 1):
        cx, cy = bx - s, by + s
        rad = 2.2 + s * 0.35
        for y in range(int(cy - rad - 1), int(cy + rad + 2)):
            for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                d = math.hypot(x - cx, y - cy)
                if d > rad or not (0 <= x < FW and 0 <= y < FH): continue
                jitter = rnd(x, y, f'fl{seed}') % 100 / 100
                if s > L - 3 and jitter < 0.3: continue
                t = d / rad * 0.7 + s / L * 0.7 + jitter * 0.3
                best[(x, y)] = min(best.get((x, y), 9), t)
    for (x, y), t in best.items():
        r.putpixel((x, y), WHITE if t < 0.45 else YELLOW if t < 0.8 else ORANGE if t < 1.1 else RED)
    # smoke puffs round the flame's end
    for i, (dx, dy, rr) in enumerate([(-L - 2, L + 1, 3), (-L + 3, L + 5, 3), (-L - 5, L - 3, 2), (-L + 7, L + 3, 2)]):
        if (i + seed) % 3 == 0: continue
        for y in range(by + dy - rr, by + dy + rr + 1):
            for x in range(bx + dx - rr, bx + dx + rr + 1):
                if (x - bx - dx) ** 2 + (y - by - dy) ** 2 <= rr * rr + 1 and 0 <= x < FW and 0 <= y < FH:
                    if r.getpixel((x, y)) == KEY:
                        r.putpixel((x, y), WHITE if (x - bx - dx) + (y - by - dy) < 0 else LIGHT)


frames = [draw_rocket(0), draw_rocket(1), draw_rocket(2)]
rocket = Image.new('RGBA', (FW * 3, FH), (0, 0, 0, 0))
for i, f in enumerate(frames):
    bad = {c for c in f.getdata() if c not in PALETTE and c != KEY}
    assert not bad, f'rocket: off-palette {bad}'
    rgba = f.convert('RGBA')
    rgba.putdata([(0, 0, 0, 0) if c[:3] == KEY else c for c in rgba.getdata()])
    rocket.paste(rgba, (i * FW, 0))
rocket.save(os.path.join(HERE, 'rocket.png'))
rocket.resize((rocket.width * 4, rocket.height * 4), Image.NEAREST).save(os.path.join(HERE, 'rocket@4x.png'))
rocket.save(os.path.join(BUILDINGS, 'rocket.png'))

# ---------- preview: the spaceport with the rocket standing, and firing, day and night-ish
prev = Image.new('RGB', (N * 2 + 8, N), (40, 40, 60))
for i, fr in enumerate((0, 1)):
    sp = im.copy().convert('RGBA')
    sp.alpha_composite(rocket.crop((fr * FW, 0, fr * FW + FW, FH)), (PAD[0] - BASE[0], PAD[1] - BASE[1]))
    prev.paste(sp.convert('RGB'), (i * (N + 8), 0))
prev.resize((prev.width * 3, prev.height * 3), Image.NEAREST).save(os.path.join(HERE, 'spaceport_preview.png'))
print(f'wrote spaceport.png (144x144), spaceport-night.png (2 frames), rocket.png ({FW * 3}x{FH}, 3 frames); '
      f'rocket base {BASE} in each frame goes on {PAD} in spaceport.png')

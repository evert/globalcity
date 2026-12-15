"""Fusion power plant, 6x6 tiles (96x96 px): it burns helium 3 from the Moon (shared/src/helium3.ts).

A fenced concrete lot like the Micropolis coal and nuclear plants, the parts laid out so none runs into another
(footprints and their up-right heights kept apart; see LAYOUT):

  north-west  the helium 3 store: two white tanks with yellow bands lying on saddles (as the Moon mine's bottles)
              and a tanker truck at them, by the gate on the west side where the road comes in
  north       the reactor hall: a tall round drum on a low round plinth, holding the tokamak; a band of blue windows
              round it, its roof showing the ring of the magnet hall, a crane rail and vents
  north-east  fan cooling cells: a low block of four cells with fan stacks, louvres down its side (no tall
              cooling towers, no steam plume)
  south       the turbine hall, long and low, joined to the reactor by a steam bridge, the cells' pipes coming in
              at its east end
  south-west  the transformer yard and a pylon carrying the line out to the grid

Oblique view as the originals: heights go up-right, shadows fall east.
Night: lit windows, and the reactor's band glows and pulses (2 frames).

Drawn by script (palette-checked against the Micropolis colours).

Run: python3 art/prototype/space/fusion.py   (writes fusion.png, fusion@4x.png, fusion-night.png and the game
copies client/public/assets/buildings/fusion.png and fusion-night.png)
"""
import math
from _space import *  # noqa: F401,F403
from _style import _apply_shadow

W, H = 96, 96
im = dirt(6, 6, 'fusion')
lit = {}                 # steady night lights
glow = [{}, {}]          # the reactor band, pulsing
PLASMA = [(150, 120, 255, 255), (210, 170, 255, 255)]

# LAYOUT: ground footprints (x0, y0, x1, y1) and heights; the screen box of each is its footprint stretched h px
# up-right. None of these shapes touch another (bar the steam bridge, which runs in under the turbine hall's roof,
# and the pipes and wires between them).
LOT = (4, 4, 91, 91)                       # the concrete, inside a 2 px dirt margin with the fence on it
GATE = (48, 56)                            # the gate in the west fence, the road through it
TANKS = (7, 10, 19, 33)                    # helium 3 store (two lying tanks, 8 px tall)
POD = (29, 21, 57, 49, 2)                  # the reactor's round plinth: its box (x0, y0, x1, y1) and height
DRUM = (43, 35, 12, 14)                    # the drum: ground centre, radius, height above the plinth
CELLS = (74, 13, 86, 44, 5)                # the fan cooling cells
HALL = (36, 66, 80, 77, 9)                 # the turbine hall
YARD = (6, 60, 29, 89)                     # the transformer yard


def shade_under(pts, s):
    """Darken the ground s px south-east of a set of screen points (a shadow of whatever stands there)."""
    m = Image.new('L', im.size, 0)
    mp = m.load()
    for (x, y) in pts:
        for k in range(1, s + 1):
            for (a, b) in ((x + k, y + k), (x + k - 1, y + k)):
                if 0 <= a < W and 0 <= b < H: mp[a, b] = 255
    for (x, y) in pts:
        if 0 <= x < W and 0 <= y < H: mp[x, y] = 0
    _apply_shadow(im, m)


def lying_tank(x0, x1, yc, r, lift=1, bands=()):
    """A white tank lying east-west on saddles, its axis over ground row yc from x0 to x1, r px round. A point at angle
    th round the axis (0 north, pi/2 top, pi south) and height z = lift + r + r sin th shows at (x + z, yc - r cos th - z):
    a band swept east, its west end a slanted disc."""
    zc = lift + r
    def at(x, rr, th):
        z = zc + rr * math.sin(th)
        return (round(x + z), round(yc - rr * math.cos(th) - z))
    side, sil = {}, set()
    for x in range(x0, x1 + 1):
        for i in range(96):
            th = 2 * math.pi * i / 96
            p = at(x, r, th)
            sil.add(p)
            if math.sin(th) - math.cos(th) < 0: continue                 # faces away from us
            v = 0.45 * math.cos(th) + 0.8 * math.sin(th)                 # light from the north-west, above
            c = WHITE if v > 0.45 else LIGHT if v > -0.2 else MID
            if x in bands: c = YELLOW
            if p not in side or c != MID: side[p] = c
    head = {}
    for rr10 in range(0, r * 10 + 1, 2):
        for i in range(64):
            th = 2 * math.pi * i / 64
            p = at(x0, rr10 / 10, th)
            sil.add(p)
            head[p] = WHITE if rr10 < 10 * r - 15 and math.sin(th) - math.cos(th) > 0 else LIGHT
    for i in range(64):                                                 # the head's rim, dark on its shaded side
        th = 2 * math.pi * i / 64
        if math.sin(th) + math.cos(th) < 0.2: head[at(x0, r, th)] = MID
    shade_under(sil, 2)
    for x in (x0 + 2, x1 - 2):                                          # the saddles
        px(im, x, yc + r - 1, DARK); px(im, x + 1, yc + r - 2, DARK)
    for p, c in side.items(): px(im, *p, c)
    for p, c in head.items(): px(im, *p, c)
    return zc


# ---------- grounds: the concrete over the whole lot, a kerb lit on the north and west, the fence in the margin
x0, y0, x1, y1 = LOT
rect(im, x0, y0, x1, y1, MID)
for y in range(y0, y1 + 1):
    for x in range(x0, x1 + 1):
        if rnd(x, y, 'apron') % 53 == 0: px(im, x, y, LIGHT)
line(im, [(x0, y0), (x1, y0)], LIGHT); line(im, [(x0, y0), (x0, y1)], LIGHT)
line(im, [(x0 + 1, y1), (x1, y1)], DARK); line(im, [(x1, y0 + 1), (x1, y1)], DARK)
fence(im, 2, 2, 93, 93, DARK, 2, gaps=[('w', GATE[0] - 1, GATE[1] + 1)])
for y in (GATE[0] - 2, GATE[1] + 2):                                   # gate posts
    px(im, 2, y, BLACK); px(im, 3, y - 1, LIGHT)
# the road in through the gate: asphalt with a dashed line, out to the west edge
g0, g1 = GATE
rect(im, 0, g0 + 1, POD[0] - 1, g1 - 1, DARK)
for x in range(1, POD[0] - 2, 4): line(im, [(x, (g0 + g1) // 2), (x + 1, (g0 + g1) // 2)], LIGHT)
line(im, [(0, g0), (POD[0] - 1, g0)], LIGHT)

# ---------- the helium 3 store (north-west): two tanks lying on saddles, a pipe to the reactor, a tanker at them
for yc in (TANKS[1] + 6, TANKS[1] + 17):
    lying_tank(TANKS[0] + 2, TANKS[2] + 1, yc, 3, 1, bands=(TANKS[0] + 5, TANKS[2] - 3))
# pipe from the tanks' east heads across to the podium's west face
for yc in (TANKS[1] + 6, TANKS[1] + 17):
    line(im, [(TANKS[2] + 2, yc - 2), (POD[0] - 1, yc - 2)], DARK)
    line(im, [(TANKS[2] + 2, yc - 1), (POD[0] - 1, yc - 1)], BLACK)
line(im, [(TANKS[2] + 4, TANKS[1] + 3), (TANKS[2] + 4, TANKS[1] + 14)], DARK)
# the tanker truck, backed up to the store from the road (a white tank trailer, blue cab)
TX_, TY_ = 9, 40
shadow_rect(im, TX_ + 1, TY_ + 3, TX_ + 12, TY_ + 4)
rect(im, TX_, TY_, TX_ + 8, TY_ + 2, LIGHT); line(im, [(TX_, TY_), (TX_ + 8, TY_)], WHITE)
line(im, [(TX_ + 1, TY_ + 2), (TX_ + 8, TY_ + 2)], MID)
px(im, TX_ + 3, TY_ + 1, YELLOW); px(im, TX_ + 6, TY_ + 1, YELLOW)
rect(im, TX_ + 9, TY_, TX_ + 11, TY_ + 2, BLUE); px(im, TX_ + 11, TY_, WATER)
for x in (TX_ + 2, TX_ + 7, TX_ + 10): px(im, x, TY_ + 3, BLACK)

# ---------- the fan cooling cells (north-east): a low block, four cells with fan stacks, louvres down its west side
cx0, cy0, cx1, cy1, ch = CELLS
cw, cd = cx1 - cx0 + 1, cy1 - cy0 + 1
RX0, RY0 = cx0 + ch, cy0 - ch                                          # its roof's north-west corner
prism(im, RX0, RY0, cw, cd, ch, roof=MID, west=LIGHT, south=DARK, shadow=3, rivets=False)
for v in range(1, ch):                                                 # louvres: the air comes in the sides
    for u in range(1, cd - 1):
        if v % 2 == 1: px(im, *west_px(RX0, RY0, cw, cd - 1, ch, 1, u, v), MID if u % 8 else LIGHT)
    for u in range(1, cw - 1):
        if v % 2 == 1: px(im, *south_px(RX0, RY0, cw, cd - 1, ch, 1, u, v), BLACK)
n_cells = 4
for k in range(n_cells):
    fy0 = RY0 + 1 + k * (cd - 2) // n_cells
    fy1 = RY0 + 1 + (k + 1) * (cd - 2) // n_cells
    if k: line(im, [(RX0 + 1, fy0), (RX0 + cw - 2, fy0)], DARK)
    fx, fy = RX0 + cw // 2 - 1, (fy0 + fy1) // 2
    # the fan stack: a short round shroud, its fan seen from above
    cylinder(im, fx - 1, fy + 1, 4, 1, top=BLACK, rim=LIGHT, body=(WHITE, LIGHT, MID, DARK), shadow=2)
    ellipse(im, fx - 3, fy - 3, fx + 3, fy + 3, BLACK, LIGHT)
    for (dx, dy) in ((-2, -1), (2, 1), (-1, 2), (1, -2)): px(im, fx + dx, fy + dy, MID)
    px(im, fx, fy, LIGHT)
    px(im, fx - 3, fy - 2, WHITE); px(im, fx - 2, fy - 3, WHITE)
# the cells' pipes down to the turbine hall's east end (cold water in blue, warm back in grey)
hx0, hy0, hx1, hy1, hh = HALL
for x, c in ((cx0 + 5, WATER), (cx0 + 8, LIGHT)):
    line(im, [(x, cy1 + 1), (x, hy0 - hh - 1)], c)
    line(im, [(x + 1, cy1 + 1), (x + 1, hy0 - hh - 1)], DARK)
    for y in range(cy1 + 3, hy0 - hh - 1, 5): px(im, x - 1, y, DARK)   # pipe stands

# ---------- the reactor hall: a round plinth, the drum on it, the tokamak's ring on its roof
p0, q0, p1, q1, ph = POD
RX, RY, R, RH = DRUM
cylinder(im, RX, RY, R + 2, ph, top=LIGHT, rim=WHITE, body=(LIGHT, MID, MID, DARK), shadow=3)
ox, oy = cylinder(im, RX, RY, R, RH, top=LIGHT, rim=WHITE, body=(WHITE, LIGHT, MID, DARK), shadow=5, lift=ph)
# the band of windows round the drum, two thirds of the way up (only the side facing down-left shows)
for t, c0 in ((8, DARK), (9, BLUE), (10, WATER), (11, DARK)):
    cx, cy = RX + ph + t, RY - ph - t
    for a in range(0, 360, 2):
        dx, dy = math.cos(math.radians(a)), math.sin(math.radians(a))
        if dy - dx < 0.35: continue
        x, y = round(cx + dx * R), round(cy + dy * R)
        c = c0
        if t == 9 and a % 10 < 2: c = DARK                                # window mullions
        px(im, x, y, c)
        if c in (BLUE, WATER):
            glow[0][(x, y)] = PLASMA[0]; glow[1][(x, y)] = PLASMA[1]
# the roof: the ring of the magnet hall beneath, a hatch at its heart, the crane rail, vents
ellipse(im, ox - R + 2, oy - R + 2, ox + R - 2, oy + R - 2, MID, DARK)
ellipse(im, ox - R + 5, oy - R + 5, ox + R - 5, oy + R - 5, LIGHT, DARK)
ellipse(im, ox - 2, oy - 2, ox + 2, oy + 2, WHITE, MID)
for a in range(0, 360, 30):
    x, y = round(ox + math.cos(math.radians(a)) * (R - 3.5)), round(oy + math.sin(math.radians(a)) * (R - 3.5))
    px(im, x, y, YELLOW)                                               # the magnet coils, under roof lights
line(im, [(ox - R + 2, oy - 1), (ox + R - 2, oy - 1)], DARK)
line(im, [(ox - R + 2, oy + 1), (ox + R - 2, oy + 1)], DARK)
for (dx, dy) in [(-7, -7), (6, 6)]:
    rect(im, ox + dx, oy + dy, ox + dx + 1, oy + dy + 1, DARK); px(im, ox + dx, oy + dy, BLACK)
bx, by = ox + 4, oy - R + 1                                            # a beacon on the rim
px(im, bx, by, RED); lit[(bx, by)] = BEACON
# the door at the drum's foot, on the podium, facing south-west
for v in range(3):
    px(im, RX + ph - 5 + v, RY - ph + R - 1 - v, BLACK); px(im, RX + ph - 4 + v, RY - ph + R - 1 - v, BLACK)

# ---------- the steam bridge from the podium down to the turbine hall (it runs in under the hall's roof)
BX = 46
bh = 3
prism(im, BX + bh, q1 + 1 - bh, 4, hy0 - q1 - 1, bh, roof=LIGHT, west=MID, south=DARK, shadow=2, rivets=False)

# ---------- the turbine hall (south): long and low, windows along its south wall, a roller door at the west end
tw, td = hx1 - hx0 + 1, hy1 - hy0 + 1
TR = (hx0 + hh, hy0 - hh)
prism(im, TR[0], TR[1], tw, td, hh, roof=MID, west=LIGHT, south=DARK, shadow=4, rivets=True)
for x in range(TR[0] + 5, TR[0] + tw - 5, 8):                            # roof vents
    rect(im, x, TR[1] + 3, x + 2, TR[1] + 4, LIGHT); line(im, [(x, TR[1] + 5), (x + 2, TR[1] + 5)], DARK)
line(im, [(TR[0] + 2, TR[1] + td - 4), (TR[0] + tw - 4, TR[1] + td - 4)], LIGHT)   # a skylight strip
for v in (2, 5):
    for u in range(3, tw - 3, 3):
        p = south_px(TR[0], TR[1], tw, td - 1, hh, 1, u, v)
        px(im, *p, LIGHT); lit[p] = WINDOW
for u in range(3, 7):                                                  # roller door on the west wall
    for v in range(3, hh):
        px(im, *west_px(TR[0], TR[1], tw, td - 1, hh, 1, u, v), MID if u < 6 else DARK)
p = west_px(TR[0], TR[1], tw, td - 1, hh, 1, 8, 3); px(im, *p, YELLOW); lit[p] = WARM
# a lightning bolt on the roof, as on the Micropolis plants
for (x, y) in [(TR[0] + 30, TR[1] + 4), (TR[0] + 29, TR[1] + 5), (TR[0] + 28, TR[1] + 6), (TR[0] + 29, TR[1] + 6),
               (TR[0] + 30, TR[1] + 6), (TR[0] + 29, TR[1] + 7), (TR[0] + 28, TR[1] + 8)]:
    px(im, x, y, YELLOW)

# ---------- the transformer yard (south-west): gravel inside its own fence, three transformers, the pylon
yx0, yy0, yx1, yy1 = YARD
for y in range(yy0, yy1 + 1):
    for x in range(yx0, yx1 + 1):
        px(im, x, y, MID if rnd(x, y, 'yard') % 7 == 0 else LIGHT)
fence(im, yx0, yy0, yx1, yy1, DARK, 2)
TFS = [(11, 63), (19, 63), (27, 63)]
for (x, y) in TFS:                                                     # a transformer: tank, cooling fins, bushings
    prism(im, x, y, 6, 4, 4, roof=MID, west=MID, south=DARK, shadow=2, rivets=False)
    for v in range(1, 4):
        for u in (1, 3, 5): px(im, *south_px(x, y, 6, 3, 4, 1, u, v), BLACK)
    for dx in (1, 3, 5): px(im, x + dx - 1, y + 1, WHITE); px(im, x + dx, y, LIGHT); px(im, x + dx - 1, y + 2, DARK)
# busbars from the hall's west end to the transformers
for (x, y) in TFS: line(im, [(x + 4, y + 1), (x + 4, y - 2)], DARK)
line(im, [(TFS[0][0] + 4, TFS[0][1] - 2), (TR[0] - 6, TFS[0][1] - 2)], DARK)
# the pylon in the yard's south-west corner, its line running out of the lot to the west
PX_, PY_, PH_ = 9, 86, 14
shadow_poly(im, [(PX_ + 3, PY_ + 1), (PX_ + 4 + PH_ // 2, PY_ + 1), (PX_ + 4 + PH_ // 2, PY_ + 1), (PX_ + 3, PY_ + 1)])
for sx in range(PX_ + 4, PX_ + 4 + PH_ // 2, 2): px(im, sx, PY_ + 1, MID)
for s_ in range(PH_ + 1):                      # a steel lattice tower: wide at its foot, narrowing up-right
    wd = 4 if s_ < 4 else 3 if s_ < 10 else 2
    for k in range(wd):
        edge = k in (0, wd - 1)
        px(im, PX_ + s_ + k, PY_ - s_, BLACK if edge else (DARK if (s_ + k) % 2 else LIGHT))
top = (PX_ + PH_ + 1, PY_ - PH_)
for ay, half in ((top[1] + 4, 4), (top[1] + 1, 3)):              # two cross-arms, insulators hanging off them
    ax = top[0] - (ay - top[1]) + 1
    line(im, [(ax - half, ay), (ax + half, ay)], BLACK)
    for dx in (-half, half): px(im, ax + dx, ay + 1, WHITE)
# the line out to the grid, west across the fence; and down to the transformers
for (ax, ay) in ((top[0] - 7, top[1] + 5), (top[0] + 1, top[1] + 5), (top[0] - 3, top[1] + 2)):
    line(im, [(ax, ay), (0, ay + 3)], DARK)
line(im, [(top[0] + 4, top[1] + 2), (TFS[2][0] + 1, TFS[2][1] + 3)], DARK)
px(im, top[0], top[1] - 1, RED); lit[(top[0], top[1] - 1)] = BEACON

# ---------- lamp posts: at the gate, by the tanks, in the yard and the car park (lit at night)
for (x, y) in [(6, g0 - 3), (24, 37), (27, 88), (70, 86), (82, 50)]:
    tx, ty = pole(im, x, y, 5, DARK)
    px(im, tx, ty, WHITE); lit[(tx, ty)] = FLOOD
    px(im, x + 1, y + 1, DARK)
for v in range(3):                                                     # the drum's door, lit
    lit[(RX + ph - 5 + v, RY - ph + R - 1 - v)] = WARM

# ---------- cars in the lot by the hall, a car on the road
for i, (x, y, c) in enumerate([(40, 84, RED), (44, 84, WHITE), (52, 84, BLUE), (56, 84, LIGHT), (64, 84, RED)]):
    car(im, x, y, c)
for x in range(38, 70, 4): px(im, x, 83, LIGHT)
car(im, 4, 51, WHITE)

save_building(im, 'fusion', 'fusion', 6, 6, 'Fusion power plant',
              'Fusion power research: 3 GW of clean power, as long as it has helium 3 from the Moon.')
save_night([{**lit, **glow[0]}, {**lit, **glow[1]}], 'fusion', 6, 6)
print('wrote fusion.png (96x96) and fusion-night.png (2 frames)')

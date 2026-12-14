"""Fusion power plant, 6x6 tiles (96x96 px): it burns helium 3 from the Moon (shared/src/helium3.ts).

The tall round reactor hall in the middle holds the tokamak: a white drum with a blue band of windows, its roof
showing the ring of the magnet hall under it, a crane rail and the vents. The turbine hall runs along the south
with its transformers and a pylon in the south-west; low fan cooling cells (no tall towers, no steam plume) sit in the
north-east, and the helium 3 store (white tanks with yellow bands, as at the Moon's mine) in the north-west, by the
gate where the tanker trucks come in. Oblique view as the originals: heights go up-right, shadows fall east.

Night: lit windows, and the reactor's band glows and pulses (2 frames).

Drawn by script (palette-checked against the Micropolis colours).

Run: python3 art/prototype/space/fusion.py   (writes fusion.png, fusion@4x.png, fusion-night.png and the game
copies client/public/assets/buildings/fusion.png and fusion-night.png)
"""
from _space import *  # noqa: F401,F403

W, H = 96, 96
im = dirt(6, 6, 'fusion')
lit = {}                 # steady night lights
glow = [{}, {}]          # the reactor band, pulsing
PLASMA = [(150, 120, 255, 255), (210, 170, 255, 255)]

# ---------- grounds: a concrete apron under the halls, the access road in from the west, a fence round the lot
rect(im, 8, 14, 94, 93, MID)
for y in range(14, 94):
    for x in range(8, 95):
        if rnd(x, y, 'apron') % 13 == 0: px(im, x, y, LIGHT)
line(im, [(8, 14), (94, 14)], LIGHT); line(im, [(8, 14), (8, 93)], LIGHT)
rect(im, 0, 84, 30, 88, MID)                                   # the road from the west edge
for x in range(1, 30, 4): px(im, x, 86, LIGHT)
rect(im, 4, 14, 8, 84, MID)                                    # service lane up the west side to the tanks
fence(im, 2, 2, 94, 94, DARK, 2, gaps=[('w', 82, 90)])

# ---------- the helium 3 store (north-west): tanks lying on saddles, and a tanker truck at the gate
for i, (x, y) in enumerate([(14, 20), (14, 29)]):
    prism(im, x, y, 20, 5, 3, roof=WHITE, west=LIGHT, south=MID, shadow=2, lit=False, rivets=False)
    line(im, [(x, y + 1), (x + 19, y + 1)], LIGHT)
    for u in (4, 14):
        line(im, [(x + u, y), (x + u, y + 4)], YELLOW)
        px(im, *south_px(x, y, 20, 4, 3, 1, u, 1), YELLOW)
    px(im, x + 18, y + 2, DARK)
truck(im, 6, 40, cab=BLUE, load=WHITE, horiz=False)
for y in (37, 38):
    px(im, 12, y, DARK)                                        # the pipe across to the reactor
line(im, [(35, 23), (42, 23), (42, 34)], DARK)
line(im, [(35, 32), (40, 32)], DARK)

# ---------- fan cooling cells (north-east): a long low block of fan stacks
CX, CY, CW, CD, CH = 62, 10, 30, 13, 5
prism(im, CX, CY, CW, CD, CH, roof=MID, west=LIGHT, south=DARK, shadow=3, rivets=False)
for k in range(4):
    fx, fy = CX + 4 + k * 7, CY + 6
    ellipse(im, fx - 3, fy - 3, fx + 3, fy + 3, DARK, BLACK)
    ellipse(im, fx - 2, fy - 2, fx + 2, fy + 2, BLACK)
    line(im, [(fx - 2, fy), (fx + 2, fy)], MID); line(im, [(fx, fy - 2), (fx, fy + 2)], MID)
    px(im, fx - 3, fy - 3, WHITE)
for u in range(2, CW - 2, 2):
    px(im, *south_px(CX, CY, CW, CD - 1, CH, 1, u, 2), BLACK)  # louvres
# pipes from the cooling cells down to the turbine hall
line(im, [(68, 28), (68, 52)], BLUE)
line(im, [(71, 28), (71, 52)], WATER)

# ---------- the turbine hall (south): long, with a north-light roof
TX, TY, TW, TD, TH = 40, 64, 52, 14, 10
prism(im, TX, TY, TW, TD, TH, roof=MID, west=LIGHT, south=DARK, shadow=4, rivets=False)
for x in range(TX + 2, TX + TW - 2, 4):                        # roof ridges
    line(im, [(x, TY + 1), (x, TY + TD - 2)], LIGHT)
    line(im, [(x + 1, TY + 1), (x + 1, TY + TD - 2)], DARK)
for v in (3, 6):
    for u in range(3, TW - 3, 3):
        p = south_px(TX, TY, TW, TD - 1, TH, 1, u, v)
        px(im, *p, LIGHT); lit[p] = WINDOW
for u in (4, 5, 6):                                            # roller door on the west wall
    for v in range(4, TH):
        px(im, *west_px(TX, TY, TW, TD - 1, TH, 1, u, v), MID if u < 6 else DARK)
p = west_px(TX, TY, TW, TD - 1, TH, 1, 8, 3); px(im, *p, YELLOW); lit[p] = WARM

# ---------- transformer yard and the line out to the grid (south-west)
rect(im, 10, 58, 28, 80, SAND)
for y in range(58, 81):
    for x in range(10, 29):
        if rnd(x, y, 'yard') % 5 == 0: px(im, x, y, DIRT)
rect(im, 10, 58, 28, 80, None, MID)
for (x, y) in [(24, 63), (24, 71), (16, 63), (16, 71)]:
    prism(im, x, y, 4, 3, 3, roof=LIGHT, west=MID, south=DARK, shadow=1, rivets=False)
    px(im, x + 3, y - 2, WHITE); px(im, x + 1, y - 2, WHITE)
    for v in (1, 2): px(im, *south_px(x, y, 4, 2, 3, 1, 1, v), BLACK)
for x in (12, 26):
    pole(im, x, 78, 8, DARK)
line(im, [(20, 70), (34, 70)], DARK); line(im, [(12, 70), (20, 70)], DARK)
px(im, 34, 69, RED); lit[(34, 69)] = BEACON

# ---------- the reactor hall: a tall drum on a square podium, the tokamak's ring on its roof
prism(im, 52, 24, 30, 30, 5, roof=LIGHT, west=WHITE, south=MID, shadow=3, rivets=False)   # the podium
RX, RY, R, RH = 50, 52, 16, 20                 # drum: ground centre, radius, height
top = cylinder(im, RX, RY, R, RH, top=LIGHT, rim=WHITE, body=(WHITE, LIGHT, MID, DARK), shadow=6)
ox, oy = top
# the band of windows round the drum, two thirds of the way up (only its sunward half shows)
import math as _m
for t in (11, 12, 13):
    cx, cy = RX + t, RY - t
    for a in range(0, 360, 2):
        dx, dy = _m.cos(_m.radians(a)), _m.sin(_m.radians(a))
        if dy - dx < 0.3: continue             # only the side facing down-left shows
        x, y = round(cx + dx * R), round(cy + dy * R)
        c = DARK if t == 13 else BLUE if t == 12 else WATER
        if t == 12 and a % 8 < 2: c = DARK       # the window mullions
        px(im, x, y, c)
        if t in (11, 12) and c != DARK:
            glow[0][(x, y)] = PLASMA[0]; glow[1][(x, y)] = PLASMA[1]
# the roof: the ring of the magnet hall beneath, a hatch at its heart, the crane rails and vents
ellipse(im, ox - R + 3, oy - R + 3, ox + R - 3, oy + R - 3, MID, DARK)
ellipse(im, ox - R + 6, oy - R + 6, ox + R - 6, oy + R - 6, LIGHT, DARK)
ellipse(im, ox - 3, oy - 3, ox + 3, oy + 3, WHITE, MID)
for a in range(0, 360, 30):
    x, y = round(ox + _m.cos(_m.radians(a)) * (R - 4.5)), round(oy + _m.sin(_m.radians(a)) * (R - 4.5))
    px(im, x, y, YELLOW)                       # the magnet coils, seen through roof lights
line(im, [(ox - R + 2, oy - 1), (ox + R - 2, oy - 1)], DARK)
line(im, [(ox - R + 2, oy + 1), (ox + R - 2, oy + 1)], DARK)
for (dx, dy) in [(-10, -9), (9, 8)]:
    rect(im, ox + dx, oy + dy, ox + dx + 2, oy + dy + 1, DARK); px(im, ox + dx, oy + dy, BLACK)
# a beacon on the roof's rim
bx, by = ox + 6, oy - R + 1
px(im, bx, by, RED); lit[(bx, by)] = BEACON
# the door at the drum's foot, facing the turbine hall
for v in range(3):
    px(im, RX + 4 + v, RY + R - 3 - v, BLACK); px(im, RX + 5 + v, RY + R - 3 - v, BLACK)

# ---------- a car or two on the road, a person by the gate
car(im, 14, 85, RED)
car(im, 3, 87, WHITE)

save_building(im, 'fusion', 'fusion', 6, 6, 'Fusion power plant',
              'Fusion power research: 3 GW of clean power, as long as it has helium 3 from the Moon.')
save_night([{**lit, **glow[0]}, {**lit, **glow[1]}], 'fusion', 6, 6)
print('wrote fusion.png (96x96) and fusion-night.png (2 frames)')

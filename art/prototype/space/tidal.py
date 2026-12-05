"""Tidal power plant, 4x3 tiles (64x48 px): a concrete barrage across a tidal channel, with the turbine hall on
the west half and four sluice gates on the east half; sea water in the basin to the north, churning outflow in the
lagoon to the south, a transformer yard and a pylon in the south-west corner. The water is all inside the
footprint (walled basins), so it reads as tidal power whichever side the coast is on.

Drawn by hand (the sprite-ai MCP was not available to the agent that made it).

Run: python3 art/prototype/space/tidal.py   (writes tidal.png, tidal@4x.png and the game copies
client/public/assets/buildings/tidal.png and tidal-night.png)
"""
from _space import *  # noqa: F401,F403

W, H = 64, 48
im = dirt(4, 3, 'tidal')
lit = {}          # night lights: (x, y) -> rgba


def quay(x0, y0, x1, y1, seed):
    """A walled basin: water with a concrete rim; the rim's lit inner edge on the south and east, its shadow
    (BLUE) on the water along the north and west inner edges."""
    rect(im, x0, y0, x1, y1, LIGHT)
    line(im, [(x0, y0), (x1, y0)], WHITE); line(im, [(x0, y0), (x0, y1)], WHITE)
    water(im, x0 + 1, y0 + 1, x1 - 1, y1 - 1, seed)
    line(im, [(x0 + 1, y0 + 1), (x1 - 1, y0 + 1)], BLUE); line(im, [(x0 + 1, y0 + 1), (x0 + 1, y1 - 1)], BLUE)
    line(im, [(x0, y1 + 1), (x1 + 1, y1 + 1)], SAND); line(im, [(x1 + 1, y0 + 1), (x1 + 1, y1 + 1)], SAND)


# ---------- the sea basin (north) and the lagoon (south); the water runs under the barrage between them
quay(1, 1, 62, 16, 'sea')
for (x, y) in [(6, 5), (22, 4), (31, 7), (47, 5), (55, 9), (12, 9), (38, 3)]:
    line(im, [(x, y), (x + 2, y)], WHITE if (x + y) % 3 == 0 else BLUE)       # ripples
quay(14, 27, 62, 45, 'lagoon')
water(im, 15, 16, 61, 28, 'race')

# ---------- the sluice section (east), drawn before the turbine hall to its west
SX, SY, SW, SD, SH = 39, 14, 30, 7, 6
prism(im, SX, SY, SW, SD, SH, roof=LIGHT, west=WHITE, south=MID, shadow=2, rivets=False)
GATES = (3, 9, 15, 21)                 # u of each sluice opening along the south face (4 px wide)
for u0 in GATES:
    for u in range(u0, u0 + 4):
        for v in range(1, SH):
            p = south_px(SX, SY, SW, SD - 1, SH, 1, u, v)
            px(im, *p, BLACK if v < SH - 1 else (WHITE if u % 2 else WATER))
    # white water rushing out into the lagoon below the opening
    gx, gy = south_px(SX, SY, SW, SD - 1, SH, 1, u0, SH - 1)
    foam(im, gx - 1, gy + 1, gx + 4, gy + 4, f'g{u0}', dens=5)
    foam(im, gx - 2, gy + 5, gx + 5, gy + 8, f'h{u0}', dens=2)
    # the gate's hoist house on the crest above it, and the gate slot across the crest
    line(im, [(SX + u0, SY + 1), (SX + u0 + 3, SY + 1)], DARK)
    prism(im, SX + u0 + 1, SY + 2, 4, 3, 3, roof=MID, west=LIGHT, south=DARK, shadow=1, rivets=False)
    px(im, SX + u0 + 2, SY + 3, YELLOW)
line(im, [(SX, SY + SD - 2), (63, SY + SD - 2)], MID)                     # crest road kerb
for x in range(SX + 1, 64, 3): px(im, x, SY + SD - 1, WHITE)              # guard rail

# ---------- the turbine hall (west half of the barrage)
HX, HY, HW, HD, HH = 18, 10, 23, 8, 10
prism(im, HX, HY, HW, HD, HH, roof=MID, west=LIGHT, south=DARK, shadow=3, rivets=False)
# roof: a lit clerestory with skylights, and the generator hatches
rect(im, HX + 2, HY + 2, HX + HW - 4, HY + 3, LIGHT); line(im, [(HX + 2, HY + 2), (HX + HW - 4, HY + 2)], WHITE)
for x in range(HX + 3, HX + HW - 4, 3): px(im, x, HY + 3, WATER)
for x in range(HX + 3, HX + HW - 4, 5):
    rect(im, x, HY + 5, x + 2, HY + 6, DARK); px(im, x, HY + 5, BLACK)
# south wall: two rows of windows and three tailrace arches at its foot, foam below them
for v in (2, 4):
    for u in range(2, HW - 2, 3):
        p = south_px(HX, HY, HW, HD - 1, HH, 1, u, v)
        px(im, *p, LIGHT); lit[p] = WINDOW
for u0 in (5, 11, 17):
    for u in range(u0, u0 + 3):
        px(im, *south_px(HX, HY, HW, HD - 1, HH, 1, u, HH - 2), BLACK)
        px(im, *south_px(HX, HY, HW, HD - 1, HH, 1, u, HH - 1), WATER)
    gx, gy = south_px(HX, HY, HW, HD - 1, HH, 1, u0, HH - 1)
    foam(im, gx - 1, gy + 1, gx + 3, gy + 3, f't{u0}', dens=4)
    foam(im, gx - 2, gy + 4, gx + 4, gy + 6, f'u{u0}', dens=1)
# west wall: a big roller door
for v in range(5, HH):
    for u in (3, 4, 5): px(im, *west_px(HX, HY, HW, HD - 1, HH, 1, u, v), MID if u < 5 else DARK)
p = west_px(HX, HY, HW, HD - 1, HH, 1, 3, 3); px(im, *p, YELLOW); lit[p] = WARM
# sign on the roof edge: a white wave on a blue panel
rect(im, HX + HW - 8, HY + HD - 3, HX + HW - 4, HY + HD - 2, BLUE)
px(im, HX + HW - 7, HY + HD - 2, WHITE); px(im, HX + HW - 6, HY + HD - 3, WHITE); px(im, HX + HW - 5, HY + HD - 2, WHITE)

# ---------- transformer yard and a pylon in the south-west corner, the access road in from the west
rect(im, 0, 23, 8, 24, MID)
for x in range(1, 8, 3): px(im, x, 24, LIGHT)
rect(im, 1, 31, 12, 46, SAND)                          # gravel yard with a concrete kerb
for y in range(31, 47):
    for x in range(1, 13):
        if rnd(x, y, 'yard') % 5 == 0: px(im, x, y, DIRT)
rect(im, 1, 31, 12, 46, None, LIGHT)
for (x, y) in [(10, 36), (10, 42), (5, 36), (5, 42)]:   # transformers (east first): grey tanks, dark fins
    prism(im, x, y, 4, 3, 3, roof=LIGHT, west=MID, south=DARK, shadow=1, rivets=False)
    px(im, x + 1, y + 1, MID); px(im, x + 3, y - 2, WHITE); px(im, x + 1, y - 2, WHITE)   # bushings
    for v in (1, 2): px(im, *south_px(x, y, 4, 2, 3, 1, 1, v), BLACK)
line(im, [(12, 27), (13, 32)], BLACK)                 # cable from the hall
# a short gantry over the yard where the line leaves west to the grid, with a red warning light
for x in (3, 9):
    pole(im, x, 33, 5, DARK); px(im, x, 33, BLACK)
line(im, [(8, 28), (14, 28)], DARK); line(im, [(8, 28), (0, 28)], BLACK)
px(im, 14, 27, RED); lit[(14, 27)] = BEACON
for x in (SX + 2, SX + 14, SX + 22):                  # lamps on the sluice crest, the hall's door lamp
    p = (x, SY + SD - 3); px(im, *p, WHITE); lit[p] = WARM
car(im, 2, 26, RED)

save_building(im, 'tidal', 'tidal', 4, 3, 'Tidal power plant',
              'Discovering the Moon milestone: power from the tides, built on the coast.')
save_night([lit], 'tidal', 4, 3)
print('wrote tidal.png (64x48) and tidal-night.png (1 frame)')

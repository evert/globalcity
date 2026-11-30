"""Observatory, 4x4: the landmark of the science milestone (shared/src/science.ts). The 3x3 observatory.py
grown to 64 px, with a second, smaller telescope dome on the east side of the summit."""
from _civ import *
import math

N = 64
im = ground(4, 'grass', 'observatory4')
HX, HY, RX, RY = 31, 29, 28, 24
# lowland: denser dark speckle; hill: clean lit grass; south-east slope in shade
for y in range(N):
    for x in range(N):
        dx, dy = (x - HX) / RX, (y - HY) / RY
        d = dx * dx + dy * dy
        side = dx * 0.6 + dy * 0.8
        if d >= 1.0:
            if (x + y) % 2 == 0 and rnd(x, y, 'lo') % 3 == 0: px(im, x, y, FOREST)
        else:
            px(im, x, y, GRASS)
            if d > 0.55 and side > 0.25:
                px(im, x, y, FOREST if (d > 0.72 or (x + y) % 2) else GRASS)
            elif rnd(x, y, 'hi') % 40 == 0:
                px(im, x, y, FOREST)
# dirt clearing at the summit
for y in range(N):
    for x in range(N):
        dx, dy = (x - 30) / 21, (y - 29) / 16
        if dx * dx + dy * dy < 1.0:
            r = rnd(x, y, 'sum') % 100
            px(im, x, y, SAND if r < 6 else DARK if r < 9 else DIRT)
# winding access road up the hill from the south edge
road = [(44, 63), (45, 59), (48, 55), (49, 51), (47, 47), (41, 44)]
for a, b in zip(road, road[1:]):
    line(im, [a, b], SAND, 3)
for a, b in zip(road, road[1:]):
    line(im, [a, b], MID, 1)


def observatory_dome(cx, cy, r, ry, drum_h, slit=True):
    """A white dome on a drum, its shadow to the east, the observing slit open with a telescope."""
    shade_poly(im, [(cx + r, cy - ry + 4), (cx + r + 5, cy + 1), (cx + r + 5, cy + drum_h + 3), (cx - r + 3, cy + drum_h + 3), (cx - r + 3, cy + drum_h + 1)])
    drum(im, cx, cy + 1, r, drum_h, face=LIGHT, slit=LIGHT)
    for x in range(cx - r + 2, cx + r - 1, 4): px(im, x, cy + 3, DARK)
    cap(im, cx, cy, r, ry, base=WHITE, lit=WHITE, mid=LIGHT, dark=MID)
    for a in range(0, 91, 3):   # dark rim on the shaded (east) side of the dome
        t = math.radians(a)
        px(im, cx + round(r * math.sin(t)), cy - round(ry * math.cos(t)), DARK if a > 25 else MID)
    if slit:
        for y in range(cy - ry, cy + 1):
            w = 1 if y < cy - ry + 2 else 2
            rect(im, cx + 1, y, cx + 1 + w, y, BLACK)
        line(im, [(cx + 4, cy - ry + 2), (cx + 4, cy)], MID)
    line(im, [(cx - r, cy + 1), (cx + r, cy + 1)], MID)
    line(im, [(cx - r + 1, cy + drum_h + 1), (cx + r, cy + drum_h + 1)], BLACK)


# the main dome, with its door and the big telescope peeking out
CX, CY, R, RY = 26, 27, 13, 14
observatory_dome(CX, CY, R, RY, 6)
rect(im, CX - 4, CY + 2, CX - 1, CY + 6, DARK); line(im, [(CX - 4, CY + 2), (CX - 1, CY + 2)], BLACK)  # door
line(im, [(CX + 1, CY - 11), (CX + 3, CY - 8)], BLUE); px(im, CX + 1, CY - 11, WATER); px(im, CX + 2, CY - 10, WATER)
# a smaller telescope dome on the east of the summit
observatory_dome(46, 31, 6, 7, 4)
line(im, [(47, 26), (48, 25)], BLUE)

# the lab and offices, west of the road, with lit windows and a radio mast
X, Y, W, D, H = 9, 42, 14, 6, 4
block(im, X, Y, W, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
for u in range(2, W - 1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 1), YELLOW)
for u in range(2, W - 1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 3), YELLOW)
rect(im, X + 9, Y + 1, X + 10, Y + 2, MID); px(im, X + 11, Y + 3, BLACK)
line(im, [(X + 3, Y - 6), (X + 3, Y + 2)], WHITE); px(im, X + 2, Y - 4, LIGHT); px(im, X + 4, Y - 4, LIGHT); px(im, X + 3, Y - 7, RED); px(im, X + 4, Y + 2, BLACK)
car(im, 39, 42, RED); car(im, 35, 43, BLUE)

# trees in the lowland and on the slopes
for (tx, ty) in [(2, 2), (10, 1), (1, 12), (55, 2), (59, 12), (2, 53), (10, 57), (55, 55), (59, 44), (21, 58), (58, 24)]:
    tree(im, tx, ty, big=True)
for (x, y) in [(16, 51), (32, 53), (6, 33), (53, 37), (12, 16), (40, 10)]: px(im, x, y, YELLOW)   # wildflowers
for (x, y) in [(18, 40), (36, 44), (41, 36)]: px(im, x, y, BLACK)   # astronomers
border(im, 'civic')
rect(im, 43, 63, 45, 63, MID)

save(im, 'observatory_4x4', 'Observatory (4x4)',
     'Science milestone landmark: reached by putting 1,000 science into the world research; lots nearby gain land value.',
     'civic', 'civic')

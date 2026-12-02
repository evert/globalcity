"""Observatory, 4x4, redesign B: a radio telescope. A big white dish on its mount, looking up and to the south, a
small domed optical telescope and the control building, on a mown field with a service road."""
from _civ import *
import math

N = 64
im = ground(4, 'grass', 'radio')


def oblique_rotunda(cx, cy, r, dh, slit=True):
    """A dome on a drum in the oblique view (skew 1): the drum is discs stacked down-left from the dome's base,
    the dome a hemisphere seen from above at (cx, cy); its shadow falls east. `slit`: the telescope's opening,
    a dark band from the crown towards the north-east."""
    shade_rect(im, cx + 2, cy + 2, cx + r + 3, cy + dh + r)
    for k in range(dh, 0, -1):
        x0, y0 = cx - k, cy + k
        for y in range(y0 - r, y0 + r + 1):
            for x in range(x0 - r, x0 + r + 1):
                if (x - x0) ** 2 + (y - y0) ** 2 > r * r + 2: continue
                t = (x - x0) / r
                px(im, x, y, WHITE if t < -0.5 else LIGHT if t < 0.15 else MID if t < 0.6 else DARK)
    dome(im, cx, cy, r, base=WHITE, lit=WHITE, mid=LIGHT, dark=MID, shadow=False)
    if slit:
        for s in range(0, r):
            px(im, cx + s, cy - s, BLACK); px(im, cx + s + 1, cy - s, BLACK)


def mast(x, y, h, top=RED):
    """A radio mast standing at (x, y), h px tall: up and to the right in the oblique view, lit on its west side."""
    for s in range(h):
        px(im, x + s, y - s, WHITE); px(im, x + s + 1, y - s, MID)
    px(im, x + h, y - h, top)
    for s in range(2): px(im, x + 1 + s, y + 1, BLACK)   # its foot's shadow, east
# mown stripes in the field
for y in range(N):
    for x in range(N):
        if (x // 4 + y // 4) % 2 == 0 and rnd(x, y, 'mow') % 5 == 0: px(im, x, y, FOREST)
# the service road in from the south, round to the control building
road = [(40, 63), (40, 54), (36, 50), (22, 50)]
for a, b in zip(road, road[1:]):
    line(im, [a, b], MID, 3)
for a, b in zip(road, road[1:]):
    line(im, [a, b], DARK, 1)

# the dish on its mount: the concrete pad and the mount's girders (mostly under the dish, which hides them from
# above), the shadow cast to the east, then the dish raised MOUNT px: up and to the right in the oblique view
CX, CY, RX, RY, MOUNT = 33, 21, 18, 12, 9
BX, BY = CX - MOUNT, CY + MOUNT          # where the mount stands on the ground
shade_poly(im, [(BX + 2, BY + 3), (BX + 22, BY - 2), (BX + 34, BY + 3), (BX + 28, BY + 10), (BX + 6, BY + 11)])
rect(im, BX - 5, BY - 1, BX + 5, BY + 4, LIGHT)
line(im, [(BX - 5, BY + 4), (BX + 5, BY + 4)], DARK)
for (a, b) in [((BX - 4, BY + 1), (CX - 3, CY + 2)), ((BX + 4, BY + 1), (CX + 3, CY + 2)), ((BX - 1, BY - 3), (CX - 1, CY - 2))]:
    line(im, [a, b], DARK)
# the bowl: lit on its far (lower right) inner side, in shade near the top-left rim
for y in range(CY - RY, CY + RY + 1):
    for x in range(CX - RX, CX + RX + 1):
        dx, dy = (x - CX) / RX, (y - CY) / RY
        e = dx * dx + dy * dy
        if e > 1.0: continue
        t = dx * 0.6 + dy * 0.8
        c = WHITE if t > 0.35 else LIGHT if t > -0.05 else (LIGHT if (x + y) % 2 else MID) if t > -0.35 else MID
        if e > 0.82: c = WHITE if t < 0.2 else LIGHT   # the rim
        px(im, x, y, c)
# panel seams: rings and spokes
for k in (0.45, 0.75):
    for a in range(0, 360, 6):
        t = math.radians(a)
        px(im, CX + round(RX * k * math.cos(t)), CY + round(RY * k * math.sin(t)), MID)
for a in range(0, 360, 45):
    t = math.radians(a)
    line(im, [(CX + round(RX * 0.3 * math.cos(t)), CY + round(RY * 0.3 * math.sin(t))), (CX + round(RX * 0.95 * math.cos(t)), CY + round(RY * 0.95 * math.sin(t)))], MID)
# the receiver hangs FEED px above the middle of the dish (up and to the right), on three struts from the rim
FEED = 8
F = (CX + FEED, CY - FEED)
for (x, y) in [(CX - RX + 3, CY + 2), (CX + RX - 3, CY + 2), (CX, CY + RY - 1)]:
    line(im, [(x, y), F], DARK)
rect(im, F[0] - 1, F[1] - 1, F[0] + 1, F[1] + 1, BLACK)
px(im, F[0] + 1, F[1] - 2, RED)

# the optical telescope: a small white dome to the east (standing at (50, 46))
oblique_rotunda(50 + 3, 46 - 3, 5, 3)

# the control building, its windows lit
X, Y, W, D, H = 8, 44, 13, 5, 4
block(im, X, Y, W, D, H, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
for u in range(2, W - 1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 1), YELLOW)
mast(X + 9, Y + 2, 7)   # on the roof
car(im, 26, 51, RED)
for (tx, ty) in [(1, 1), (58, 2), (2, 56), (52, 56), (60, 22), (1, 32)]:
    tree(im, tx, ty, big=True)
for (x, y) in [(34, 41), (46, 47)]: px(im, x, y, BLACK)   # astronomers
# (no border: it stands in the landscape like the parks and wind turbines)

save(im, 'observatory_radio', 'Observatory (redesign B)', 'Science milestone landmark: a radio telescope.', 'civic', 'civic')

# ---- night: a strip of two frames that alternate (the client blinks them, CUSTOM_BUILDINGS nightFrames): the
# control building's windows and the telescope's slit glow in both; the red warning lights on the mast and on the
# receiver take turns
WINDOW, SLIT, BEACON = (255, 230, 168, 255), (255, 214, 120, 255), (255, 60, 50, 255)
night = Image.new('RGBA', (N * 2, N), (0, 0, 0, 0))
steady = [(south_px(X, Y, W, D, H, 1, u, 1), WINDOW) for u in range(2, W - 1, 2)]
steady += [((53 + s, 43 - s), SLIT) for s in range(1, 4)]
blink = [
    [((X + 9 + 7, Y + 2 - 7), BEACON)],   # the mast
    [((F[0] + 1, F[1] - 2), BEACON)],     # the receiver
]
for f in range(2):
    for (x, y), c in steady + blink[f]:
        night.putpixel((f * N + x, y), c)
night.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'observatory_radio-night.png'))

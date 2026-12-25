"""Mars colony buildings, first set (drawn by script, no sprite-ai): six that stand inside a dome and two outside.

Inside, anywhere on the dome's paving (red klinkers in herringbone, as a car-free Dutch street; no walkways, no
lots): 2x2 (32x32 px) quarters (3 steps, low to dense), shops (3 steps), clinic, gym with a centrifuge ring; 4x2
(64x32 px) greenhouse, park.
Outside, 3x3 (48x48 px) on the Mars ground, a freight dock on the south side: air plant, glassworks.

The originals' oblique view: walls extrude down-left from a raised roof (skew 1), the west wall lit, the south wall
shaded, shadows east-south-east. Micropolis colours by day; at night the colours dim and windows show the game's
warm light colours (as the Moon modules' night pictures).

python3 art/prototype/mars/buildings.py [h i j]   (writes sheet_h_buildings.png, sheet_i_dome.png, sheet_j_outside.png)
"""
from domes2 import *  # noqa: F401,F403
from domes2 import usable, box3, shade_pts, tank3, track, train, floor_and_buildings, ground_shadow, rim_lamps, port_shells, \
    gate, clear_glass, dome_z, plan, ports_for, cyl, tube_look

WARM = (255, 214, 120)          # window light (the Moon modules' night colours)
BRIGHT = (255, 230, 168)
GROW = (255, 236, 250)          # grow lights (moon_hydroponics-night)
GROW2 = (236, 150, 230)
GROW3 = (178, 100, 176)         # ... their light on the glass
FLOOR = darken(SAND, 0.8)       # the dome's soil floor (domes2)


def K(c, night, k=0.5):
    return darken(c, k) if night else c


def lit(seed, *a, p=3, q=5):
    return hsh(seed, *a) % q < p


# ---- primitives -----------------------------------------------------------------------------------------------------

def blk(sc, bx, by, w, d, h, roof=LIGHT, west=LIGHT, south=MID, night=False, sh=True):
    """A block on ground rect (bx, by, w, d), h px tall; returns the roof's top-left (x, y)."""
    x, y = bx + h, by - h
    if not sh:
        pass
    box3(sc, bx, by, w, d, h, roof=roof, west=west, south=south, night=night, win=False)
    return x, y


def swin(sc, x, y, d, u, v, c):
    """A pixel on the south wall of the block whose roof is at (x, y), depth d: u along, v down."""
    px(sc, x + u - v, y + d + v, c)


def wwin(sc, x, y, u, v, c):
    """A pixel on the west wall: u along the depth, v out (1..h)."""
    px(sc, x - v, y + u + v, c)


def windows(sc, x, y, w, d, h, night, seed, rows=None, sp=3, u0=2, day=DARK, west=True, p=3):
    rows = rows if rows is not None else range(2, h - 1, 3)
    for v in rows:
        for u in range(u0, w - 1, sp):
            swin(sc, x, y, d, u, v, (WARM if lit(seed, u, v, p=p) else K(DARK, night)) if night else day)
        if west:
            for u in range(2, d - 1, sp):
                wwin(sc, x, y, u, v, (BRIGHT if lit(seed, 'w', u, v, p=p) else K(MID, night)) if night else MID)


def regolith(sc, x0, y0, x1, y1, night, seed='r', ridge=True):
    """A roof heaped with regolith (radiation cover): rust (DIRT), SAND and DARK specks, a lit ridge."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            r = hsh(seed, x, y) % 11
            c = SAND if r == 0 else DARK if r == 1 else DIRT
            if ridge and y - y0 < (y1 - y0 + 1) * 0.35 and r > 3: c = DIRT
            px(sc, x, y, K(c, night))
    line(sc, [(x0, y0), (x1, y0)], K(LIGHT, night))
    line(sc, [(x1, y0 + 1), (x1, y1)], K(SAND, night))


def plants(sc, x0, y0, x1, y1, night, seed='p'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            r = hsh(seed, x, y) % 6
            px(sc, x, y, K(FOREST if r < 2 else GRASS, night, 0.35))


CROWN = [" FFF ", "FGGFF", "FGFFB", "FFFBB", " BBB "]


def tree(sc, x, y, night=False, big=False):
    """A round tree, lit top-left, its shadow south-east: big is a 5 px crown, small 2 px (as civic/_civ.py)."""
    if big:
        shade_pts(sc, [(x + 2, y + 2), (x + 6, y + 2), (x + 6, y + 6), (x + 2, y + 6)])
        for j, row in enumerate(CROWN):
            for i, ch in enumerate(row):
                if ch != ' ': px(sc, x + i, y + j, K({'F': FOREST, 'G': GRASS, 'B': BLACK}[ch], night))
    else:
        shade_pts(sc, [(x + 1, y + 1), (x + 3, y + 1), (x + 3, y + 3), (x + 1, y + 3)])
        rect(sc, x, y, x + 1, y + 1, K(FOREST, night)); px(sc, x, y, K(GRASS, night)); px(sc, x + 1, y + 1, BLACK)


def sphere(sc, cx, cy, r, night, band=None):
    """A ball tank seen from above-south-west: lit top-left, dithered to dark bottom-right; a coloured band."""
    shade_pts(sc, [(cx - r + 3 + int(r * (1 - math.cos(a))), cy + 2 + int(r * math.sin(a)))
                   for a in [i * math.pi / 8 for i in range(17)]] + [(cx + r + 3, cy - r + 3)])
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            dx, dy = x - cx, y - cy
            if dx * dx + dy * dy > r * r + r * 0.6: continue
            t = (dx + dy) / (2 * r); e = (dx * dx + dy * dy) / (r * r)
            c = (WHITE if t < -0.3 and e < 0.6 else LIGHT if t < 0.1 else (LIGHT if (x + y) % 2 else MID) if t < 0.3
                 else MID if t < 0.5 else DARK)
            if band and abs(dy + dx * 0.3) <= 1: c = band if t < 0.35 else darken(band, 0.6)
            px(sc, x, y, K(c, night))


def awning(sc, x, y, w, a, b, night):
    """A striped awning (a roof seen from above): stripes run north-south."""
    for i in range(w):
        c = a if (i // 2) % 2 == 0 else b
        line(sc, [(x + i, y), (x + i, y + 2)], K(c, night))
    line(sc, [(x, y + 3), (x + w - 1, y + 3)], K(DARK, night))


def people(sc, pts, night):
    if night: return
    for (x, y) in pts: px(sc, x, y, BLACK)


def lamp(sc, x, y, night):
    if night: px(sc, x, y, YELLOW); px(sc, x + 1, y + 1, darken(YELLOW, 0.45))
    else: px(sc, x, y, DARK)


# ---- inside: quarters ---------------------------------------------------------------------------------------------

def quarters(sc, bx, by, step=1, night=False):
    """Homes under regolith roofs: low (two cottages and a garden), mid (an L terrace), dense (a stepped block with a
    roof garden). Green planters on every step: these are homes."""
    s = ('q', bx, by, step)
    if step == 1:
        plants(sc, bx + 3, by + 3, bx + 12, by + 10, night, s)        # the garden, north-west
        tree(sc, bx + 4, by + 4, night, True)
        x, y = blk(sc, bx + 17, by + 6, 12, 10, 5, roof=DIRT, west=WHITE, south=MID, night=night)
        regolith(sc, x, y, x + 11, y + 9, night, s + (1,))
        windows(sc, x, y, 12, 10, 5, night, s + (1,), rows=[2], sp=4)
        x, y = blk(sc, bx + 5, by + 17, 13, 11, 5, roof=DIRT, west=WHITE, south=MID, night=night)
        regolith(sc, x, y, x + 12, y + 10, night, s + (2,))
        windows(sc, x, y, 13, 11, 5, night, s + (2,), rows=[2], sp=4)
        px(sc, x + 6 - 3, y + 11 + 3, K(FOREST, night)); px(sc, x + 7 - 3, y + 11 + 3, K(GRASS, night))
        tree(sc, bx + 24, by + 23, night)
    elif step == 2:
        x, y = blk(sc, bx + 9, by + 3, 20, 9, 8, roof=DIRT, west=WHITE, south=MID, night=night)
        regolith(sc, x, y, x + 19, y + 8, night, s + (1,))
        windows(sc, x, y, 20, 9, 8, night, s + (1,), rows=[2, 5], sp=3)
        for u in range(3, 19, 6):                                         # balcony planters
            swin(sc, x, y, 9, u, 7, K(GRASS, night)); swin(sc, x, y, 9, u + 1, 7, K(FOREST, night))
        x, y = blk(sc, bx + 4, by + 14, 11, 14, 8, roof=DIRT, west=WHITE, south=MID, night=night)
        regolith(sc, x, y, x + 10, y + 13, night, s + (2,))
        windows(sc, x, y, 11, 14, 8, night, s + (2,), rows=[2, 5], sp=3)
        plants(sc, bx + 19, by + 17, bx + 28, by + 28, night, s)
        tree(sc, bx + 21, by + 19, night, True); tree(sc, bx + 25, by + 24, night)
    else:
        x, y = blk(sc, bx + 3, by + 5, 26, 23, 6, roof=WHITE, west=WHITE, south=MID, night=night)
        windows(sc, x, y, 26, 23, 6, night, s + (1,), rows=[2, 4], sp=2, p=4)
        plants(sc, x + 1, y + 14, x + 11, y + 21, night, s)              # the roof garden on the low step
        tree(sc, x + 2, y + 15, night, True); tree(sc, x + 8, y + 18, night)
        X, Y = blk(sc, x + 9, y + 2, 16, 12, 8, roof=DIRT, west=WHITE, south=MID, night=night)
        regolith(sc, X, Y, X + 15, Y + 11, night, s + (2,))
        windows(sc, X, Y, 16, 12, 8, night, s + (2,), rows=[2, 4, 6], sp=2, p=4)


# ---- inside: the first dome's quarters, three looks (the game's: dome.py; those above are the sheets') ----------------

ROOF=(218, 214, 206); SLATE = (112, 126, 148); SLATE2 = (88, 100, 122); SLATE3 = (158, 170, 190)


def parapet(sc, x, y, w, d, n, roof):
    rect(sc, x, y, x+w-1, y+d-1, K(roof, n)); line(sc, [(x, y), (x+w-1, y)], K(WHITE, n)); line(sc, [(x, y), (x, y+d-1)], K(WHITE, n))
    line(sc, [(x, y+d-1), (x+w-1, y+d-1)], K(LIGHT, n)); line(sc, [(x+w-1, y+1), (x+w-1, y+d-1)], K(MID, n))


def front(sc, x, y, w, d, h, n, s, rows, sp=4, doors = ()):
    for v in rows:
        for u in range(2, w-2, sp):
            for k in (0, 1): swin(sc, x, y, d, u+k, v, (WARM if hsh(s, u, v)%5<3 else K(DARK, n)) if n else DARK)
        for u in range(2, d-2, sp):
            for k in (0, 1): wwin(sc, x, y, u+k, v, (WARM if hsh(s, 'w', u, v)%5<3 else K(MID, n)) if n else MID)
    for u in doors:
        for v in range(h-3, h): swin(sc, x, y, d, u, v, K(ORANGE, n))


def skylight(sc, x, y, n, w=3, h=2):
    rect(sc, x, y, x+w-1, y+h-1, WARM if n else WATER); px(sc, x, y, BRIGHT if n else WHITE)


def quarters_court(sc, bx, by, n):
    """one block round a planted court"""
    h, w, d=7, 24, 21; x, y = blk(sc, bx+2, by+8, w, d, h, roof=ROOF, west=LIGHT, south=MID, night=n); parapet(sc, x, y, w, d, n, ROOF)
    cx0, cy0, cx1, cy1=x+7, y+6, x+17, y+14
    rect(sc, cx0-1, cy0-1, cx1+1, cy1+1, K(MID, n)); rect(sc, cx0, cy0, cx1, cy0+2, K(MID, n));
    plants(sc, cx0, cy0+2, cx1, cy1, n, 'c'); tree(sc, cx0+1, cy0+2, n, True); tree(sc, cx1-2, cy1-3, n)
    for i in range(cx0+1, cx1, 3): px(sc, i, cy0+1, WARM if n else DARK)
    for (a, b) in ((x+3, y+2), (x+10, y+2), (x+18, y+2), (x+3, y+17), (x+10, y+17), (x+18, y+17)): skylight(sc, a, b, n)
    front(sc, x, y, w, d, h, n, 'c', (2, 5))


def quarters_rows(sc, bx, by, n):
    """two terraces of small houses with a garden lane between"""
    plants(sc, bx+3, by+13, bx+27, by+20, n, 'r')
    for i in range(bx+3, bx+28): px(sc, i, by+17, K(LIGHT, n, .45))
    for k, yy in enumerate((by+4, by+20)):
        x, y = blk(sc, bx+2, yy, 25, 9, 6, roof=SLATE, west=WHITE, south=LIGHT, night=n)
        for u in range(25):
            for v in range(9):
                c=SLATE2 if v>4 else SLATE
                if v==4: c=SLATE3
                if u%8==0: c=darken(c, .82) if v!=4 else c
                px(sc, x+u, y+v, K(c, n))
        line(sc, [(x, y), (x+24, y)], K(SLATE3, n))
        for u in range(3, 25, 8): skylight(sc, x+u, y+1, n)
        for u in range(1, 25, 8):
            for q in (1, 2):
                for v in (2, 3): swin(sc, x, y, 9, u+q, v, (WARM if hsh('r', k, u)%4 else K(DARK, n)) if n else DARK)
            for v in (3, 4, 5): swin(sc, x, y, 9, u+5, v, K((60, 110, 170) if (u//8+k)%2 else ORANGE, n))
    tree(sc, bx+5, by+13, n, True); tree(sc, bx+19, by+13, n, True)


def quarters_steps(sc, bx, by, n):
    """homes stepping down to the south, a planted terrace on every step, all as wide"""
    w=25
    for i, (yy, d, h) in enumerate(((by+5, 8, 9), (by+13, 8, 6), (by+21, 7, 3))):
        x, y = blk(sc, bx+2, yy, w, d, h, roof=ROOF, west=LIGHT, south=MID, night=n); parapet(sc, x, y, w, d, n, ROOF)
        if i:
            plants(sc, x+1, y+d-3, x+w-2, y+d-2, n, ('s', i))
            for u in range(5, w, 6): line(sc, [(x+u, y+d-3), (x+u, y+d-2)], K(LIGHT, n))
        else:
            for u in (3, 10, 17): skylight(sc, x+u, y+2, n, 4, 3)
        for u in range(2, w-1, 3):
            for q in (0, 1): swin(sc, x, y, d, u+q, 2, (WARM if hsh('t', i, u)%5<3 else K(DARK, n)) if n else DARK)
        for u in range(1, d-1, 3):
            for v in range(2, h-1, 3): wwin(sc, x, y, u, v, (WARM if hsh('u', i, u, v)%5<3 else K(MID, n)) if n else MID)


QUARTERS = {'quarters1': quarters_court, 'quarters2': quarters_rows, 'quarters3': quarters_steps}


# ---- inside: shops ------------------------------------------------------------------------------------------------

def shops(sc, bx, by, step=1, night=False):
    """Commerce, read by colour: striped awnings and a blue sign. Low: market stalls round a square; mid: a canteen
    hall with a glass roof and tables out front; dense: an arcade under a glass atrium."""
    s = ('s', bx, by, step)
    rect(sc, bx + 2, by + 2, bx + 29, by + 29, K(LIGHT, night, 0.45))  # paving
    for i in range(bx + 2, bx + 30, 4):
        line(sc, [(i, by + 2), (i, by + 29)], K(darken(LIGHT, 0.9), night, 0.45))
    if step == 1:
        cols = ((RED, WHITE), (YELLOW, ORANGE), (BLUE, WHITE), (ORANGE, WHITE))
        for n, (ix, iy) in enumerate(((17, 4), (4, 4), (17, 17), (4, 17))):
            x, y = blk(sc, bx + ix, by + iy + 4, 10, 6, 3, roof=LIGHT, west=WHITE, south=MID, night=night)
            awning(sc, x, y, 10, *cols[n], night)
            for u in range(1, 9, 2): swin(sc, x, y, 6, u, 1, WARM if night else DARK)
        people(sc, [(bx + 15, by + 16), (bx + 12, by + 21), (bx + 22, by + 14), (bx + 9, by + 14)], night)
        lamp(sc, bx + 15, by + 15, night)
    elif step == 2:
        x, y = blk(sc, bx + 7, by + 3, 22, 15, 7, roof=LIGHT, west=WHITE, south=MID, night=night)
        for j in range(y + 3, y + 12):                                       # a long skylight down the roof
            for i in range(x + 3, x + 19):
                c = (WHITE if (i - x) % 4 == 0 else MID if (i + j) % 2 else LIGHT) if not night else \
                    (darken(LIGHT, 0.5) if (i - x) % 4 == 0 else WARM)
                px(sc, i, j, c)
        for u in range(1, 21): swin(sc, x, y, 15, u, 1, K(BLUE, night) if u % 6 else K(WHITE, night))  # sign band
        for v in (3, 4, 5):
            for u in range(1, 21, 2): swin(sc, x, y, 15, u, v, WARM if night else DARK)
        awning(sc, x - 7, y + 15 + 7, 18, ORANGE, WHITE, night)
        for (tx, ty) in ((bx + 4, by + 25), (bx + 10, by + 26), (bx + 16, by + 25), (bx + 22, by + 26)):
            rect(sc, tx, ty, tx + 1, ty + 1, K(WHITE, night)); px(sc, tx + 2, ty + 1, K(DARK, night))
        people(sc, [(bx + 6, by + 24), (bx + 13, by + 27), (bx + 20, by + 24)], night)
    else:
        x, y = blk(sc, bx + 3, by + 6, 26, 22, 10, roof=LIGHT, west=WHITE, south=MID, night=night)
        for u in range(1, 25): swin(sc, x, y, 22, u, 1, K(BLUE, night)); swin(sc, x, y, 22, u, 2, K(BLUE, night))
        for u in (5, 6, 15, 16): swin(sc, x, y, 22, u, 1, K(WHITE, night))
        for v in (4, 6):
            for u in range(1, 25, 2): swin(sc, x, y, 22, u, v, (WARM if night else DARK))
        for v in (8, 9):                                                     # shop windows, the whole front
            for u in range(2, 24): swin(sc, x, y, 22, u, v, (BRIGHT if night else (WHITE if u % 5 else DARK)))
        for u in range(2, 21, 2):
            for v in range(2, 9, 3): wwin(sc, x, y, u, v, BRIGHT if night else MID)
        # the glass atrium on the roof: a stepped glass lantern, white frame, warm inside at night
        X, Y = blk(sc, x + 6, y + 9, 13, 10, 4, roof=LIGHT, west=WHITE, south=LIGHT, night=night)
        for i in range(X, X + 13):
            for j in range(Y, Y + 10):
                frame = (i - X) % 4 == 0 or (j - Y) % 3 == 0
                c = (WHITE if frame else (LIGHT if (i + j) % 3 else WHITE)) if not night else \
                    (darken(LIGHT, 0.55) if frame else BRIGHT)
                px(sc, i, j, c)
        for u in range(0, 13):
            for v in range(1, 4): swin(sc, X, Y, 10, u, v, (BRIGHT if night else (WHITE if u % 4 else MID)))
        awning(sc, x + 1, y + 2, 8, RED, WHITE, night)
        awning(sc, x + 15, y + 2, 8, YELLOW, ORANGE, night)


# ---- inside: clinic and gym ---------------------------------------------------------------------------------------

def clinic(sc, bx, by, night=False):
    """A white block with the red cross on its roof; a low regolith-covered shelter wing on the north (where people
    sit out a solar storm); a small med-rover bay."""
    s = ('c', bx, by)
    x, y = blk(sc, bx + 4, by + 3, 25, 8, 4, roof=DIRT, west=LIGHT, south=MID, night=night)
    regolith(sc, x, y, x + 24, y + 7, night, s)
    x, y = blk(sc, bx + 5, by + 13, 22, 15, 8, roof=WHITE, west=WHITE, south=MID, night=night)
    windows(sc, x, y, 22, 15, 8, night, s, rows=[2, 5], sp=2, p=4)
    cx, cy = x + 12, y + 7
    rect(sc, cx - 4, cy - 4, cx + 4, cy + 4, K(WHITE, night)); rect(sc, cx - 4, cy - 4, cx + 4, cy + 4, None, K(LIGHT, night))
    red = RED
    rect(sc, cx - 1, cy - 3, cx + 1, cy + 3, red if night else RED); rect(sc, cx - 3, cy - 1, cx + 3, cy + 1, RED)
    for u in range(9, 13): swin(sc, x, y, 15, u, 6, K(BLUE, night)); swin(sc, x, y, 15, u, 7, K(BLUE, night))
    px(sc, x + 10 - 5, y + 15 + 4, RED if night else WHITE)


def gym(sc, bx, by, night=False):
    """A low hall with a spinning ring on its roof (a centrifuge: a run in near-Earth weight); an orange track on the
    ring, windows round it."""
    s = ('g', bx, by)
    x, y = blk(sc, bx + 3, by + 5, 26, 24, 4, roof=MID, west=WHITE, south=MID, night=night)
    windows(sc, x, y, 26, 24, 4, night, s, rows=[2], sp=2, p=4)
    cx, cy = x + 12, y + 11                                                    # on the roof, raised on its hub
    H = 4
    shade_pts(sc, [(cx - 11 + 3, cy - 10 + 3), (cx + 11 + 3, cy - 10 + 3), (cx + 11 + 3, cy + 10 + 3),
                   (cx - 11 + 3, cy + 10 + 3)], k=0.8)
    rx, ry, ri = 11, 10, 6
    C = (cx + H, cy - H)
    for t in range(H, 0, -1):                                                  # the ring's outer wall, then its top
        for a in range(0, 360, 2):
            r = math.radians(a)
            X, Y = C[0] - t + rx * math.cos(r), C[1] + t + ry * math.sin(r)
            if math.sin(r) - math.cos(r) > -0.4:
                px(sc, int(round(X)), int(round(Y)), K(LIGHT if math.cos(r) < -0.3 else MID if math.sin(r) < 0.7 else DARK, night))
    for yy in range(C[1] - ry, C[1] + ry + 1):
        for xx in range(C[0] - rx, C[0] + rx + 1):
            e = ((xx - C[0]) / rx) ** 2 + ((yy - C[1]) / ry) ** 2
            ei = ((xx - C[0]) / ri) ** 2 + ((yy - C[1]) / (ri - 1)) ** 2
            if e <= 1 and ei > 1:
                c = ORANGE if 0.5 < e < 0.72 else WHITE if (xx - C[0]) + (yy - C[1]) < -6 else LIGHT
                px(sc, xx, yy, K(c, night))
            elif ei <= 1:
                px(sc, xx, yy, K(DARK, night))
    for a in (45, 135, 225, 315):                                              # spokes to the hub
        r = math.radians(a)
        line(sc, [(C[0], C[1]), (int(C[0] + (ri - 1) * math.cos(r)), int(C[1] + (ri - 2) * math.sin(r)))], K(MID, night))
    rect(sc, C[0] - 1, C[1] - 1, C[0] + 1, C[1] + 1, K(WHITE, night))
    for a in range(20, 360, 30):                                               # portholes on the ring's outer edge
        r = math.radians(a)
        X, Y = int(round(C[0] + (rx - 1) * math.cos(r))), int(round(C[1] + (ry - 1) * math.sin(r)))
        px(sc, X, Y, (WARM if night else DARK))


# ---- inside, over two lots: greenhouse and park ----------------------------------------------------------------------

def greenhouse(sc, bx, by, night=False):
    """4x2 tiles (64x32 px): two glass houses of crops joined by a short glass link: ridge-and-furrow glass (light
    ridges east-west) over green rows by day, by night dark but for the grow lamps over the beds; seedling beds and a water tank north."""
    rect(sc, bx + 4, by + 3, bx + 24, by + 6, K(FOREST, night, 0.35))         # seedling beds north of the west house
    for i in range(bx + 5, bx + 24, 3): px(sc, i, by + 4, K(GRASS, night, 0.35))
    sphere(sc, bx + 52, by + 5, 3, night, band=WATER)                          # a water tank
    for (gx, gw) in ((bx + 2, 25), (bx + 37, 25)):
        h, d = 6, 20
        x, y = blk(sc, gx, by + 9, gw, d, h, roof=GRASS, west=WHITE, south=FOREST, night=night)
        for j in range(y, y + d):
            for i in range(x, x + gw):
                row = (j - y) % 4
                if row == 0: c = WHITE if (i + j) % 5 else LIGHT                 # a glass ridge
                elif row == 3: c = FOREST                                          # the furrow
                else: c = GRASS if (i * 3 + j) % 7 else FOREST                     # crops through the glass
                if night:
                    c = darken(LIGHT, 0.45) if row == 0 else darken(FOREST, 0.4) if row == 3 else \
                        GROW2 if row == 1 and (i - x) % 6 == 3 else darken(FOREST, 0.35)
                px(sc, i, j, c)
        line(sc, [(x, y), (x, y + d - 1)], K(WHITE, night)); line(sc, [(x + gw - 1, y), (x + gw - 1, y + d - 1)], K(MID, night))
        for v in range(1, h):                                                   # the south glass wall: green through
            for u in range(0, gw):
                c = LIGHT if u % 5 == 0 else (GRASS if v < 3 else FOREST)
                if night: c = darken(LIGHT, 0.45) if u % 5 == 0 else (GROW3 if v == 3 and u % 5 in (2, 3) else darken(FOREST, 0.35))
                swin(sc, x, y, d, u, v, c)
        for u in range(0, d - 1):
            for v in range(1, h):
                c = WHITE if u % 5 == 0 else GRASS
                if night: c = darken(LIGHT, 0.45) if u % 5 == 0 else (GROW3 if v == 3 and u % 5 in (2, 3) else darken(FOREST, 0.35))
                wwin(sc, x, y, u, v, c)
    # the link between them: a short glass corridor
    x, y = blk(sc, bx + 27, by + 16, 10, 7, 5, roof=LIGHT, west=WHITE, south=MID, night=night)
    for i in range(x, x + 10):
        for j in range(y + 1, y + 6):
            px(sc, i, j, (WHITE if (i - x) % 3 == 0 else LIGHT) if not night else darken(LIGHT, 0.5 if (i - x) % 3 == 0 else 0.42))
    for u in range(0, 10, 2): swin(sc, x, y, 7, u, 2, K(DARK, night) if not night else (GROW3 if u % 4 == 0 else darken(MID, 0.4)))


def greenhouse2(sc, bx, by,night=False):
    """2x2: one glass house of crops, a ridge every four rows, a glass porch south, a tank and seedbeds beside it."""
    h,d,gw=7,21,23
    sphere(sc,bx+28,by+7,3,night,band=WATER)
    x,y=blk(sc,bx+2,by+8,gw,d,h,roof=GRASS,west=WHITE,south=FOREST,night=night)
    mid=gw//2
    for j in range(y,y+d):
        for i in range(x,x+gw):
            r=(j-y)%5
            if r==0: c=WHITE if (i+j)%5 else LIGHT
            elif abs(i-x-mid)<1: c=LIGHT
            elif r==4: c=FOREST
            else: c=GRASS if (i*3+j)%7 else FOREST
            if night: c=darken(LIGHT,.45) if r==0 or abs(i-x-mid)<1 else GROW2 if r==2 and (i-x)%6==3 else darken(FOREST,.35)
            px(sc,i,j,c)
    line(sc,[(x,y),(x,y+d-1)],K(WHITE,night)); line(sc,[(x+gw-1,y),(x+gw-1,y+d-1)],K(MID,night))
    for v in range(1,h):
        for u in range(gw):
            c=LIGHT if u%5==0 else (GRASS if v<4 else FOREST)
            if night: c=darken(LIGHT,.45) if u%5==0 else (GROW3 if v==3 and u%5 in(2,3) else darken(FOREST,.35))
            swin(sc,x,y,d,u,v,c)
    for u in range(d-1):
        for v in range(1,h):
            c=WHITE if u%5==0 else GRASS
            if night: c=darken(LIGHT,.45) if u%5==0 else (GROW3 if v==3 and u%5 in(2,3) else darken(FOREST,.35))
            wwin(sc,x,y,u,v,c)


def park(sc, bx, by, night=False):
    """4x2 tiles (64x32 px): grass, trees, a pond and a play corner, a path winding through: the one place in a dome
    that isn't built on or paved."""
    s = ('pk', bx, by)
    for y in range(by + 2, by + 30):
        for x in range(bx + 2, bx + 62):
            c = FOREST if hsh(s, x, y) % 16 == 0 else GRASS
            px(sc, x, y, K(c, night, 0.35))
    for t in range(0, 60):                                                     # a winding path, end to end
        x = bx + 2 + t
        y = int(by + 15 + 6 * math.sin(t / 7))
        rect(sc, x, y, x, y + 1, K(DIRT, night, 0.45))
    cx, cy = bx + 50, by + 23                                                   # the pond
    for y in range(cy - 5, cy + 6):
        for x in range(cx - 9, cx + 10):
            e = ((x - cx) / 9) ** 2 + ((y - cy) / 5) ** 2
            if e <= 1:
                c = BLUE if e > 0.75 and (x - cx) + (y - cy) > 0 else WATER
                if e < 0.15 and x < cx: c = WHITE
                px(sc, x, y, K(c, night, 0.4))
    for (tx, ty, big) in ((bx + 4, by + 4, True), (bx + 13, by + 5, False), (bx + 21, by + 3, True),
                          (bx + 25, by + 23, True), (bx + 6, by + 23, False), (bx + 40, by + 3, True),
                          (bx + 55, by + 5, True), (bx + 47, by + 7, False), (bx + 36, by + 24, False),
                          (bx + 32, by + 5, False)):
        tree(sc, tx, ty, night, big)
    rect(sc, bx + 13, by + 24, bx + 20, by + 27, K(SAND, night, 0.45))         # the play corner
    px(sc, bx + 15, by + 25, K(RED, night)); px(sc, bx + 18, by + 26, K(YELLOW, night)); px(sc, bx + 16, by + 27, K(BLUE, night))
    for (x, y) in ((bx + 28, by + 13), (bx + 44, by + 12)): line(sc, [(x, y), (x + 2, y)], K(DARK, night))  # benches
    people(sc, [(bx + 17, by + 15), (bx + 46, by + 14), (bx + 30, by + 19), (bx + 9, by + 12)], night)
    for (x, y) in ((bx + 12, by + 12), (bx + 34, by + 16), (bx + 56, by + 15)): lamp(sc, x, y, night)


# ---- the dome floor: paved all over, as a car-free Dutch street -------------------------------------------------------

BRICK = [darken(DIRT, 0.80), darken(DIRT, 0.76)]        # red klinkers, two close shades
JOINT = darken(DIRT, 0.69)
GREY = [darken(LIGHT, 0.84), darken(LIGHT, 0.79)]        # the grey bands
GJOINT = darken(LIGHT, 0.72)


def brick(x, y, grey=False):
    """Herringbone at pixel scale: bricks 4x2 px, lying east-west and north-south by turns along the diagonal
    (cells of 2x2 px; (u - v) mod 4 picks the brick and which half), a darker joint at each brick's end."""
    u, v = x // 2, y // 2
    d = (u - v) % 4
    if d < 2:                                   # an east-west brick: its west cell has d 0
        bid = (u - d, v, 'h'); end = d == 1 and x % 2 == 1
    else:                                       # a north-south brick: its north cell has d 3
        bid = (u, v - (d == 2), 'v'); end = d == 2 and y % 2 == 1
    if end: return GJOINT if grey else JOINT
    return (GREY if grey else BRICK)[hsh(*bid) % 2]


def paving(sc, ox, oy, D, night=False):
    """The whole floor inside the glass, red klinkers in herringbone; a grey band along the ring and a small round
    square at the centre (also grey). Buildings sit on top anywhere."""
    p = sc.load(); c = D * T / 2; r = c - 1
    k = 0.45 if night else 1
    for y in range(D * T):
        for x in range(D * T):
            d = math.hypot(x + 0.5 - c, y + 0.5 - c)
            if d > r: continue
            grey = r - 9 <= d <= r - 5 or d < 13
            col = brick(x, y, grey)
            if abs(d - 13) < 0.7: col = darken(LIGHT, 0.7)      # the square's kerb
            X, Y = ox + x, oy + y
            if 0 <= X < sc.width and 0 <= Y < sc.height: p[X, Y] = darken(col, k)


def bench(sc, x, y, night):
    line(sc, [(x, y), (x + 3, y)], K(SAND, night)); line(sc, [(x, y + 1), (x + 3, y + 1)], K(DARK, night, 0.6))


def planter(sc, x, y, night):
    """A raised square bed with a tree (or a low shrub)."""
    rect(sc, x, y, x + 5, y + 5, K(MID, night), K(LIGHT, night))
    rect(sc, x + 1, y + 1, x + 4, y + 4, K(FOREST, night, 0.4))
    tree(sc, x + 1, y, night, False)


def racks(sc, x, y, night):
    """Bike-rack-like hoops in a row (carts and scooters in a car-free dome)."""
    for i in range(4):
        px(sc, x + i * 2, y, K(DARK, night)); px(sc, x + i * 2, y + 1, K(MID, night))
        if not night and i % 2 == 0: px(sc, x + i * 2 + 1, y + 1, K(BLUE if i else RED, night))


def street_life(sc, ox, oy, D, mix, night):
    """Sparse things on the paving: the centre square's tree and benches, lamps along the ring, a few planters,
    benches and racks on free tiles beside buildings. Seeded per tile: the same each time."""
    c = D * T // 2
    tree(sc, ox + c - 2, oy + c - 3, night, True)
    bench(sc, ox + c - 9, oy + c + 5, night); bench(sc, ox + c + 5, oy + c - 7, night)
    taken = set()
    for (kind, i, j, st) in mix:
        w = 4 if kind in ('greenhouse', 'park') else 2
        taken |= {(i + a, j + b) for a in range(w) for b in range(2)}
    n = 0
    for j in range(D):
        for i in range(D):
            if (i, j) in taken or not usable(D, i, j): continue
            if abs(i - D // 2) <= 1 and abs(j - D // 2) <= 1: continue
            h = hsh('life', D, i, j) % 13
            x, y = ox + i * T, oy + j * T
            if h == 0: planter(sc, x + 5, y + 5, night)
            elif h == 1: bench(sc, x + 6, y + 8, night)
            elif h == 2: racks(sc, x + 4, y + 7, night)
            elif h == 3: lamp(sc, x + 8, y + 8, night)
            elif h == 4: people(sc, [(x + 5, y + 6), (x + 9, y + 11)], night)
    rr = c - 8
    for a in range(0, 360, 360 // (D + 1)):                      # lamps along the grey ring
        t = math.radians(a)
        lamp(sc, int(ox + c + rr * math.cos(t)), int(oy + c + rr * math.sin(t)), night)


# ---- outside: air plant and glassworks --------------------------------------------------------------------------------

def dock(sc, bx, by, w, night):
    """The freight dock along the south edge: a concrete apron with yellow and black bands at its edge."""
    rect(sc, bx + 2, by + 40, bx + w - 3, by + 46, K(MID, night))
    line(sc, [(bx + 2, by + 40), (bx + w - 3, by + 40)], K(LIGHT, night))
    for i in range(bx + 2, bx + w - 2):
        px(sc, i, by + 46, K(YELLOW if (i // 2) % 2 else BLACK, night))
    if night:
        for i in (bx + 6, bx + w - 8): px(sc, i, by + 41, YELLOW)


PIPE = (LIGHT, WHITE, LIGHT, MID, DARK)                                       # across a pipe, from its lit side (pipe.py ROUND)


def valve(sc, bx, by, night):
    """A valve house, 9x8 and 4 tall, white with a blue hatch on its roof: where a pipe goes into a building."""
    x, y = blk(sc, bx, by, 9, 8, 4, roof=WHITE, west=LIGHT, south=MID, night=night)
    rect(sc, x + 3, y + 3, x + 5, y + 5, K(BLUE, night)); px(sc, x + 3, y + 3, K(WATER, night))


def air_port(sc, bx, by, side, i, night):
    """Where a pipe goes into the air plant, at tile i of a side (n, e, s, w): a valve house on the slab's edge, the pipe
    out of it to the footprint's edge under a blue collar, in line with pipe.py's."""
    o = 16 * i + 5
    ns = side in 'ns'
    out = range(41, 48) if side in 'se' else range(0, 7)
    def dot(t, k, c): px(sc, bx + (o + k if ns else t), by + (t if ns else o + k), c)
    if side in 'ne':
        for t in out:
            for k, c in enumerate(PIPE): dot(t, k, K(c, night))
    gx, gy = {'n': (o - 2, 5), 's': (o - 2, 35), 'w': (4, o - 1), 'e': (34, o - 1)}[side]
    valve(sc, bx + gx, by + gy, night)
    if side in 'sw':
        for t in out:
            for k, c in enumerate(PIPE): dot(t, k, K(c, night))
    t = {'n': 2, 's': 44, 'w': 2, 'e': 45}[side]                               # the collar, a px proud of the pipe
    for k in range(-1, 6):
        dot(t, k, K(DARK if k == 5 else MID if k == -1 else BLUE, night)); dot(t + 1, k, K(DARK if k > 3 else MID, night))


def air_plant(sc, bx, by, night=False, port=None):
    """Breathes in the Martian air and makes oxygen, on a slab of its own: a louvred intake tower with a fan on top, a
    compressor hall with fans on its roof, two ball tanks of oxygen (blue band), pipes between. `port`: (side, tile) a pipe goes in at."""
    rect(sc, bx + 2, by + 3, bx + 45, by + 44, K(LIGHT, night))                # the slab, its joints and its edge
    rect(sc, bx + 3, by + 4, bx + 44, by + 43, K(MID, night))
    for t in (16, 31): line(sc, [(bx + t, by + 4), (bx + t, by + 43)], K(DARK, night, 0.5) if night else darken(MID, 0.85))
    for t in (17, 31): line(sc, [(bx + 3, by + t), (bx + 44, by + t)], K(DARK, night, 0.5) if night else darken(MID, 0.85))
    line(sc, [(bx + 2, by + 45), (bx + 45, by + 45)], K(DARK, night)); line(sc, [(bx + 45, by + 4), (bx + 45, by + 45)], K(DARK, night))
    side, i = port or (None, 0)
    def at(*which):
        if port and (side, i) in which: air_port(sc, bx, by, side, i, night)
    at(('n', 0), ('n', 1), ('n', 2), ('w', 0), ('e', 0))
    sphere(sc, bx + 37, by + 11, 6, night, band=BLUE)
    for yy in (by + 18, by + 21):                                              # pipes, the hall to the tanks
        line(sc, [(bx + 34, yy), (bx + 41, yy - 4)], K(LIGHT, night))
    x, y = blk(sc, bx + 8, by + 13, 10, 10, 12, roof=MID, west=LIGHT, south=MID, night=night)   # intake tower
    for v in range(2, 11, 2):
        for u in range(1, 9): swin(sc, x, y, 10, u, v, K(DARK, night))
        for u in range(1, 9): wwin(sc, x, y, u, v, K(MID, night))
    ellipse(sc, x + 1, y + 1, x + 8, y + 8, K(DARK, night), K(BLACK, night))
    line(sc, [(x + 2, y + 4), (x + 7, y + 5)], K(MID, night)); line(sc, [(x + 4, y + 2), (x + 5, y + 7)], K(MID, night))
    px(sc, x + 9, y, RED if night else K(RED, night))
    at(('w', 1), ('e', 1))
    if (side, i) != ('e', 1): sphere(sc, bx + 39, by + 27, 5, night, band=BLUE)
    x, y = blk(sc, bx + 7, by + 26, 26, 12, 7, roof=LIGHT, west=WHITE, south=MID, night=night)  # compressor hall
    for fx in (x + 5, x + 13, x + 21):
        fy = y + 5
        ellipse(sc, fx - 3, fy - 3, fx + 3, fy + 3, K(DARK, night), K(MID, night))
        line(sc, [(fx - 2, fy - 2), (fx + 2, fy + 2)], K(MID, night)); line(sc, [(fx - 2, fy + 2), (fx + 2, fy - 2)], K(MID, night))
    for u in range(10, 17):                                                    # its door, banded
        for v in range(1, 7): swin(sc, x, y, 12, u, v, (WARM if night else DARK) if v > 1 else K(YELLOW, night))
    for u in range(19, 25, 2): swin(sc, x, y, 12, u, 3, WARM if night else DARK)
    for u in range(2, 9, 2): swin(sc, x, y, 12, u, 3, WARM if night else DARK)
    at(('s', 0), ('s', 1), ('s', 2), ('w', 2), ('e', 2))


def glassworks(sc, bx, by, night=False):
    """Makes the domes' glass from Martian sand: a sand silo, a belt up to the furnace hall, its stack and mouth
    glowing, panes of glass racked by the dock."""
    s = ('gw', bx, by)
    dock(sc, bx, by, 48, night)
    tank3(sc, bx + 9, by + 15, 6, 10, night)                                   # the sand silo
    cx, cy = bx + 9 + 10, by + 15 - 10
    ellipse(sc, cx - 5, cy - 5, cx + 5, cy + 5, K(DIRT, night), K(LIGHT, night))
    for (a, b) in ((-2, -1), (1, 1), (2, -2), (-1, 2)): px(sc, cx + a, cy + b, K(SAND, night))
    for t in range(0, 12):                                                     # the belt to the hall roof
        X, Y = bx + 16 + t, by + 13 + t // 2
        px(sc, X, Y, K(LIGHT if t % 2 else MID, night)); px(sc, X, Y + 1, K(DARK, night))
    for k in range(6):                                                         # panes on a rack, south-east
        X, Y = bx + 35 + 2 * k, by + 38
        line(sc, [(X, Y), (X + 3, Y - 6)], K(WATER, night)); px(sc, X + 3, Y - 6, K(WHITE, night))
    line(sc, [(bx + 34, by + 38), (bx + 47, by + 38)], K(DARK, night))
    x, y = blk(sc, bx + 5, by + 24, 26, 13, 8, roof=MID, west=LIGHT, south=DARK, night=night)   # the furnace hall
    for u in range(2, 25, 4): line(sc, [(x + u, y + 1), (x + u, y + 11)], K(DARK, night))
    for u in range(6, 13):                                                     # the furnace mouth, glowing
        for v in range(2, 8): swin(sc, x, y, 13, u, v, YELLOW if (night and v < 5) else ORANGE)
    for u in range(16, 22):
        for v in range(1, 8): swin(sc, x, y, 13, u, v, (WARM if night else BLACK) if v > 1 else K(YELLOW, night))
    X, Y = blk(sc, x + 17, y + 3, 5, 5, 9, roof=DARK, west=LIGHT, south=MID, night=night)     # the stack
    rect(sc, X + 1, Y + 1, X + 3, Y + 3, ORANGE if not night else YELLOW)
    px(sc, X + 2, Y + 2, YELLOW if not night else WHITE)
    if night:
        for (a, b) in ((X, Y - 1), (X + 4, Y - 1), (X + 2, Y - 2)): px(sc, a, b, darken(ORANGE, 0.6))


# ---- a dome holding real buildings ------------------------------------------------------------------------------------

MIX15 = [  # (kind, i, j, step) on the 15x15 dome's tiles: anywhere on the paving, a tile of street between
    ('quarters', 4, 2, 2), ('quarters', 7, 2, 3), ('quarters', 10, 2, 1),
    ('greenhouse', 2, 5, 0), ('clinic', 10, 5, 0),
    ('park', 2, 8, 0), ('gym', 10, 8, 0),
    ('shops', 4, 11, 1), ('quarters', 7, 11, 2), ('shops', 10, 11, 3),
]


def draw_building(sc, kind, bx, by, step, night):
    if kind == 'quarters': quarters(sc, bx, by, step, night)
    elif kind == 'shops': shops(sc, bx, by, step, night)
    elif kind == 'clinic': clinic(sc, bx, by, night)
    elif kind == 'gym': gym(sc, bx, by, night)
    elif kind == 'greenhouse': greenhouse(sc, bx, by, night)
    elif kind == 'greenhouse2': greenhouse2(sc, bx, by, night)
    elif kind in QUARTERS: QUARTERS[kind](sc, bx, by, night)
    elif kind == 'park': park(sc, bx, by, night)
    elif kind == 'air': air_plant(sc, bx, by, night)
    elif kind == 'glass': glassworks(sc, bx, by, night)


def mars_dome(sc, tx, ty, D, mix, night=False, shell=True, ports=None):
    ox, oy = tx * T, ty * T
    bld, ok = plan(D)
    if shell: ground_shadow(sc, ox, oy, D)
    paving(sc, ox, oy, D, night)
    street_life(sc, ox, oy, D, mix, night)
    for (kind, i, j, st) in sorted(mix, key=lambda m: (m[2], -m[1])):
        draw_building(sc, kind, ox + i * T, oy + j * T, st, night)
    ports = ports if ports is not None else {p: ('closed', 'round') for p in ports_for(D)}
    for (side, k), (state, style) in ports.items():
        if style == 'round':
            for s in port_shells(ox, oy, D, side, k, state): s.draw(sc, night)
    if shell:
        Shell(ox, oy, D * T, D * T, dome_z(D), clear_glass(D), sub=4 if D < 16 else 3).draw(sc, night)
        if night: rim_lamps(sc, ox, oy, D)
    else:
        c = D * T / 2; r = c - 1; p = sc.load()
        for y in range(D * T):
            for x in range(D * T):
                d = math.hypot(x + 0.5 - c, y + 0.5 - c)
                if r - 2.2 <= d <= r: p[ox + x, oy + y] = K(LIGHT if (x + y) < D * T * 0.9 else MID, night)
                elif r < d <= r + 1: p[ox + x, oy + y] = DARK
    for (side, k), (state, style) in ports.items():
        if style == 'square': gate(sc, ox, oy, D, side, k, state, night)


# ---- sheets ---------------------------------------------------------------------------------------------------------

def floor_patch(w, h, night):
    """A piece of dome floor (paving) w x h tiles, for buildings shown alone."""
    im = Image.new('RGB', (w * T, h * T)); p = im.load()
    for y in range(h * T):
        for x in range(w * T): p[x, y] = darken(brick(x, y), 0.45 if night else 1)
    return im


INSIDE = [('quarters', 1, 'quarters, low'), ('quarters', 2, 'mid'), ('quarters', 3, 'dense'),
          ('shops', 1, 'shops, low'), ('shops', 2, 'mid'), ('shops', 3, 'dense'),
          ('clinic', 0, 'clinic'), ('gym', 0, 'gym')]
DOUBLE = [('greenhouse', 0, 'greenhouse 4x2'), ('park', 0, 'park')]
OUTSIDE = [('air', 0, 'air plant 3x3'), ('glass', 0, 'glassworks 3x3')]


def strip(night):
    """Row 1: the 2x2 buildings on dome floor, with the hospital (3x3) and the Moon habitat for scale.
    Row 2: the two double buildings and the two outside ones on the Mars ground."""
    gap = 1
    row1 = [('ref', 'hospital', 'hospital (Earth)'), ('moon', 'moon_habitat', 'Moon habitat')] + INSIDE
    W = 3 + gap + 6 + gap + len(INSIDE) * (2 + gap) + 1
    a = mars_ground(W + 1, 5, 0, 0)
    if night: a = Image.eval(a, lambda v: v * 30 // 100)
    labs = []; x = 1
    for (kind, arg, name) in row1:
        if kind == 'ref':
            im = ref(arg)
            if night: im = Image.eval(im, lambda v: v * 45 // 100)
            a.paste(im, (x * T, 1 * T)); labs.append((x * T, name)); x += 3 + gap
        elif kind == 'moon':
            paste(a, building(arg), x * T, 1 * T)
            if night: paste(a, building(arg + '-night'), x * T, 1 * T)
            labs.append((x * T, name)); x += 6 + gap
        else:
            a.paste(floor_patch(2, 2, night), (x * T, 2 * T))
            draw_building(a, kind, x * T, 2 * T, arg, night); labs.append((x * T, name)); x += 2 + gap
    W2 = 4 + gap + 4 + gap + 3 + gap + 3 + 2
    b = mars_ground(max(W2, W) + 1, 5, 3, 7)
    if night: b = Image.eval(b, lambda v: v * 30 // 100)
    labs2 = []; x = 1
    for (kind, arg, name) in DOUBLE:
        b.paste(floor_patch(4, 2, night), (x * T, 2 * T))
        draw_building(b, kind, x * T, 2 * T, arg, night); labs2.append((x * T, name)); x += 4 + gap
    for (kind, arg, name) in OUTSIDE:
        draw_building(b, kind, x * T, 1 * T, arg, night); labs2.append((x * T, name)); x += 3 + gap + 1
    return a, labs, b, labs2


def sheet_buildings():
    out = []
    for night in (False, True):
        a, la, b, lb = strip(night)
        t = 'H. Mars colony buildings, ' + ('night' if night else 'day') + ' (3x)'
        out.append(labelled(a, 3, la, t)); out.append(labelled(b, 3, lb))
    one = stack([strip(False)[0], strip(False)[2], strip(True)[0], strip(True)[2]], gap=4)
    out.append(labelled(one, 1, [], '1x'))
    return stack(out, gap=14)


def sheet_dome():
    D = 15
    W, H = 2 * D + 6, D + 4
    parts = []
    for night in (False, True):
        sc = mars_ground(W, H, 2, 3)
        if night: sc = Image.eval(sc, lambda v: v * 30 // 100)
        pt = {p: ('closed', 'round') for p in ports_for(D)}
        pt[('S', 0)] = ('open', 'square'); pt[('E', 0)] = ('open', 'round')
        mars_dome(sc, 2, 2, D, MIX15, night, shell=False, ports=pt)
        mars_dome(sc, D + 4, 2, D, MIX15, night, shell=True, ports=pt)
        parts.append((sc, night))
    out = [labelled(parts[0][0], 2, [(2 * T, 'editing: shell hidden'), ((D + 4) * T, 'normal: glass shell')],
                    'I. A 15x15 dome with the first buildings (quarters, shops, greenhouse, park, clinic, gym). Day'),
           labelled(parts[1][0], 2, [], 'Night')]
    zoom = side([labelled(parts[0][0].crop((3 * T, 3 * T, 16 * T, 16 * T)), 4, [(4, 'editing, 4x')]),
                 labelled(parts[0][0].crop(((D + 5) * T, 3 * T, (D + 18) * T, 16 * T)), 4, [(4, 'glass, 4x')]),
                 labelled(parts[1][0].crop(((D + 5) * T, 3 * T, (D + 18) * T, 16 * T)), 4, [(4, 'night, 4x')])])
    return stack(out), zoom


def outside(night=False):
    """An 11x11 dome; the track leaves its south freight port and runs east along the docks of the air plant and the
    glassworks, a train at the glassworks taking on glass; a pipe from the air plant to the dome's east port."""
    W, H = 28, 19
    sc = mars_ground(W, H, 1, 6)
    trk = {(7, ty) for ty in range(13, 18)} | {(tx, 17) for tx in range(7, 28)}
    track(sc, trk)
    for (i, j) in ((21, 2), (23, 2), (21, 4), (23, 4), (21, 6), (23, 6)): paste(sc, building('moon_solar'), i * T, j * T)
    if night: sc = Image.eval(sc, lambda v: v * 30 // 100)
    mix = [('quarters', 2, 2, 2), ('quarters', 7, 2, 1), ('clinic', 2, 4, 0), ('shops', 7, 4, 2),
           ('greenhouse', 2, 7, 0), ('quarters', 7, 7, 1)]
    pt = {p: ('closed', 'round') for p in ports_for(11)}
    pt[('S', 0)] = ('open', 'square'); pt[('E', 0)] = ('open', 'round')
    # the pipe: from the dome's east port east, then south to the air plant's roof line (an elbow)
    px0, py0 = 13 * T - 2, 7 * T + 8                    # the port's end
    ex, ey = 15 * T + 2, 15 * T                         # down to here, by the air plant
    a = cyl('x', 0, ex - px0 + 3, 8, 2.6, 3)
    b = cyl('y', 0, ey - py0, ex - px0, 2.6, 3)
    pipe = Shell(px0, py0 - 8, ex - px0 + 8, ey - py0 + 8,
                 lambda gx, gy: max([z for z in (a(gx, gy), b(gx, gy - 8)) if z is not None], default=None),
                 tube_look('pipe'), shadow=SHADOW, sub=3)
    pipe.cast(sc, 0.3)
    pipe.draw(sc, night)
    draw_building(sc, 'air', 14 * T, 14 * T, 0, night)
    draw_building(sc, 'glass', 19 * T, 14 * T, 0, night)
    mars_dome(sc, 2, 2, 11, mix, night, ports=pt)
    tr = Image.new('RGB', (16, 44), (1, 2, 3))         # the train going east: the north-going one, turned
    train(tr, 4, 2, n=3, night=night, cargo=('cab', 'glass', 'glass'))
    tr = tr.rotate(-90, expand=True).convert('RGBA')
    q = tr.load()
    for y in range(tr.height):
        for x in range(tr.width):
            if q[x, y][:3] == (1, 2, 3): q[x, y] = (0, 0, 0, 0)
    base = sc.convert('RGBA'); base.alpha_composite(tr, (19 * T + 2, 17 * T - 2)); sc.paste(base.convert('RGB'))
    return sc


def sheet_outside():
    d, n = outside(), outside(True)
    lab = [(2 * T, 'dome 11x11'), (14 * T, 'air plant'), (19 * T, 'glassworks')]
    return stack([labelled(d, 2, lab, 'J. Outside: the air plant (pipe to the dome) and the glassworks, their docks on '
                                      'the freight track, a train taking on glass. Day'),
                  labelled(n, 2, [], 'Night')])


if __name__ == '__main__':
    import sys
    which = sys.argv[1:] or ['h', 'i', 'j']
    if 'h' in which: sheet_buildings().save(os.path.join(HERE, 'sheet_h_buildings.png'))
    if 'i' in which:
        a, z = sheet_dome(); a.save(os.path.join(HERE, 'sheet_i_dome.png')); z.save(os.path.join(HERE, 'sheet_i_dome_zoom.png'))
    if 'j' in which: sheet_outside().save(os.path.join(HERE, 'sheet_j_outside.png'))
    print('ok')

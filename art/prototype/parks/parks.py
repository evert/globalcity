"""Park designs: 1x1 (16 px) and 2x2 (32 px), drawn like the Micropolis parks (speckled grass; no border, so they
sit in the lawn of a dragged park) in the oblique view: anything with height (trees, the gazebo, the slide, the
statue) rises up and to the right from where it stands, lit from the west, its shadow falling east."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'civic'))
from _civ import *  # noqa

GROUP = 'parks'


def lawn(tiles, seed):
    """Park grass: GRASS with sparse FOREST specks (the originals' park ground)."""
    n = tiles * 16
    im = Image.new('RGB', (n, n), GRASS)
    for y in range(n):
        for x in range(n):
            r = rnd(x, y, seed) % 100
            if r < 7: px(im, x, y, FOREST)
    return im


def crown(im, x, y, r, lit=GRASS, base=FOREST, rim=BLACK, trunk=2):
    """A tree standing at (x, y): a trunk rising up-right, the round crown on top (lit north-west, dithered,
    shaded south-east with a dark rim, speckled like the Micropolis woods), its shadow cast east."""
    cx, cy = x + trunk, y - trunk
    shade_poly(im, [(x + 1, y), (x + r + 2, y - 1), (x + r + 3, y + r - 1), (x + 2, y + r)])
    for k in range(trunk + 1): px(im, x + k, y - k, DARK)
    for yy in range(cy - r, cy + r + 1):
        for xx in range(cx - r, cx + r + 1):
            dx, dy = xx - cx, yy - cy
            e = (dx * dx + dy * dy) / (r * r + r * 0.6)
            if e > 1: continue
            t = (dx + dy) / (2 * r)
            # mostly the dark leaf colour (the lawn is the bright one), bright only on the lit north-west
            c = lit if t < -0.45 else (lit if (xx + yy) % 2 == 0 else base) if t < -0.1 else base
            if e > 0.65 and t > 0.2: c = rim
            elif e > 0.6: c = base                                   # the crown's edge is never lawn-bright
            elif c == base and rnd(xx, yy, 'crown') % 7 == 0 and t < 0.2: c = lit
            px(im, xx, yy, c)


def bench(im, x, y, horizontal=True):
    """A park bench: a SAND plank with a DARK back, its shadow east."""
    if horizontal:
        rect(im, x, y, x + 2, y, SAND); line(im, [(x + 1, y - 1), (x + 3, y - 1)], DARK); px(im, x + 3, y, BLACK)
    else:
        rect(im, x, y, x, y + 2, SAND); line(im, [(x + 1, y - 1), (x + 1, y + 1)], DARK); px(im, x, y + 3, BLACK)


def lamp(im, x, y):
    """A lamp post rising up-right, the lamp on top."""
    for k in range(4): px(im, x + k, y - k, DARK)
    px(im, x + 4, y - 4, YELLOW); px(im, x + 1, y + 1, BLACK)


def duck(im, x, y):
    px(im, x, y, WHITE); px(im, x + 1, y, WHITE); px(im, x + 2, y - 1, WHITE); px(im, x + 3, y - 1, ORANGE)


def pond(im, cx, cy, rx, ry, seed, reeds=True):
    """Still water: WATER with BLUE ripples, a lit (LIGHT) rim to the north-west and a dark rim to the south-east."""
    for y in range(cy - ry - 1, cy + ry + 2):
        for x in range(cx - rx - 1, cx + rx + 2):
            e = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if e <= 1.0:
                px(im, x, y, BLUE if rnd(x, y, seed) % 9 == 0 else WATER)
            elif e <= 1.35:
                px(im, x, y, SAND if (x - cx) + (y - cy) > 0 else LIGHT)
    if reeds:
        for k in range(3): px(im, cx - rx + k, cy + ry - 1 - (k % 2), FOREST)


def path(im, pts, c=LIGHT, w=1):
    line(im, pts, c, w)


def flowers(im, x0, y0, x1, y1, colours, seed, soil=SAND):
    rect(im, x0, y0, x1, y1, soil)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if (x + y) % 2 == 0: px(im, x, y, colours[rnd(x, y, seed) % len(colours)])


def octagon(dx, dy, r):
    return abs(dx) <= r and abs(dy) <= r and abs(dx) + abs(dy) <= r * 1.45


def gazebo(im, cx, cy, r, roof=RED, h=3):
    """An eight-sided pavilion seen from above: the floor (h px down-left of the roof, where it stands), the posts
    we see on its west and south sides rising up-right, and the roof at (cx, cy), each of its eight facets shaded
    by how much it faces the light from the north-west; its shadow falls east."""
    import math
    fx, fy = cx - h, cy + h
    shade_poly(im, [(cx + r, cy - r // 2), (cx + r + 2, cy + 1), (fx + r + 2, fy + r), (fx + r // 2, fy + r + 1)])
    for yy in range(fy - r, fy + r + 1):
        for xx in range(fx - r, fx + r + 1):
            if octagon(xx - fx, yy - fy, r): px(im, xx, yy, LIGHT)
    for a in (135, 180, 225, 270):                            # posts on the west and south corners
        t = math.radians(a)
        bx, by = fx + round(r * 0.8 * math.cos(t)), fy + round(r * 0.8 * math.sin(t))
        for k in range(h + 1): px(im, bx + k, by - k, WHITE if a <= 180 else MID)
    ramp = {RED: (ORANGE, RED, DARK), FOREST: (GRASS, FOREST, DARK), MID: (LIGHT, MID, DARK), SAND: (DIRT, SAND, DARK)}[roof]
    for yy in range(cy - r, cy + r + 1):
        for xx in range(cx - r, cx + r + 1):
            dx, dy = xx - cx, yy - cy
            if not octagon(dx, dy, r): continue
            facet = round(math.degrees(math.atan2(dy, dx)) / 45) * 45      # which of the eight facets
            light = math.cos(math.radians(facet - 225))                     # facing the north-west light: 1
            c = ramp[0] if light > 0.6 else ramp[1] if light > -0.9 else ramp[2]
            if not octagon(dx + 1, dy + 1, r) or not octagon(dx + 1, dy, r) or not octagon(dx, dy + 1, r):
                c = ramp[2] if light < 0.6 else c                            # the eave on the shaded side
            px(im, xx, yy, c)
    px(im, cx, cy, WHITE)                                      # the finial


def finish(im, slug, name, idea):
    # no border: the lawn runs to the edge, so a park sits in the lawn of the parks around it
    save(im, slug, name, idea, GROUP, 'park')


# ======================================================================= 1x1 =======================================

# flower beds: four beds round a little cross of paths
im = lawn(1, 'fl')
path(im, [(1, 7), (14, 7)], LIGHT, 2); path(im, [(7, 1), (7, 14)], LIGHT, 2)
flowers(im, 2, 2, 5, 5, [RED, YELLOW], 'f1'); flowers(im, 10, 2, 13, 5, [ORANGE, WHITE], 'f2')
flowers(im, 2, 10, 5, 13, [WHITE, RED], 'f3'); flowers(im, 10, 10, 13, 13, [YELLOW, ORANGE], 'f4')
px(im, 7, 7, WHITE); px(im, 8, 8, MID)
finish(im, 'flowerbeds', 'Flower beds', '1x1: four flower beds round a cross of gravel paths.')

# duck pond
im = lawn(1, 'pd')
pond(im, 7, 7, 5, 4, 'pd')
duck(im, 5, 6); px(im, 9, 9, WHITE)
crown(im, 12, 13, 2, trunk=1)
finish(im, 'duckpond', 'Duck pond', '1x1: a small pond with ducks and reeds.')

# playground: a sandpit with a slide and a swing
im = lawn(1, 'pg')
rect(im, 2, 3, 13, 13, SAND)
for y in range(3, 14):
    for x in range(2, 14):
        if rnd(x, y, 'pgs') % 7 == 0: px(im, x, y, DIRT)
# swing set: two posts at (3, 9) and (10, 9) rising up-right to a top bar, two seats hanging from it
for bx in (3, 10):
    for k in range(5): px(im, bx + k, 9 - k, DARK)
    px(im, bx + 1, 10, BLACK)
line(im, [(7, 4), (14, 4)], DARK)
for (sx, c) in ((9, RED), (12, BLUE)):
    px(im, sx, 5, MID); px(im, sx - 1, 6, MID); px(im, sx - 2, 7, c); px(im, sx - 1, 7, c)
# a little slide in the south-east corner: ladder up, chute down to the west
for k in range(3): px(im, 11 + k, 13 - k, LIGHT)
for k in range(4): px(im, 13 - k, 10 + k, RED)
px(im, 14, 11, BLACK)
finish(im, 'playground', 'Playground', '1x1: a sandpit with a slide and a swing.')

# shade tree and a bench
im = lawn(1, 'st')
path(im, [(0, 14), (14, 0)], DIRT, 2)
crown(im, 4, 10, 4, trunk=2)
bench(im, 9, 12)
finish(im, 'shadetree', 'Shade tree', '1x1: a big shade tree over a bench, a path cutting across.')

# gazebo
im = lawn(1, 'gz')
path(im, [(0, 13), (5, 10)], LIGHT, 2); path(im, [(11, 4), (15, 1)], LIGHT, 2)
gazebo(im, 9, 6, 4, roof=RED, h=3)
finish(im, 'gazebo', 'Gazebo', '1x1: a little white pavilion with a red roof.')

# statue plaza
im = lawn(1, 'sp')
rect(im, 2, 2, 13, 13, LIGHT)
for y in range(2, 14):
    for x in range(2, 14):
        if x % 4 == 1 or y % 4 == 1: px(im, x, y, MID)
# the plinth (oblique), then the bronze figure standing on it, rising up-right, its shadow east
block(im, 6, 7, 3, 3, 2, roof=MID, west=WHITE, south=DARK, skew=1, sh=(1, 1))
for k in range(4): px(im, 7 + k, 7 - k, DARK)
px(im, 11, 3, BLACK)                                                                # the head
for k in range(3): px(im, 9 + k, 9 - k // 2, BLACK)                                  # its shadow on the paving
finish(im, 'statue', 'Statue plaza', '1x1: a paved square round a statue on its plinth.')

# ======================================================================= 2x2 =======================================

# formal garden: hedged parterres, gravel cross paths, a fountain in the middle
im = lawn(2, 'fg')
rect(im, 2, 2, 29, 29, FOREST)                                 # the hedge
rect(im, 4, 4, 27, 27, GRASS)
path(im, [(2, 15), (29, 15)], LIGHT, 3); path(im, [(15, 2), (15, 29)], LIGHT, 3)
for (x0, y0, cs) in [(5, 5, [RED, WHITE]), (19, 5, [YELLOW, ORANGE]), (5, 19, [ORANGE, YELLOW]), (19, 19, [WHITE, RED])]:
    rect(im, x0, y0, x0 + 7, y0 + 7, FOREST)
    flowers(im, x0 + 1, y0 + 1, x0 + 6, y0 + 6, cs, f'fg{x0}{y0}')
    rect(im, x0 + 3, y0 + 3, x0 + 4, y0 + 4, FOREST)
ellipse(im, 11, 11, 20, 20, LIGHT); ellipse(im, 12, 12, 19, 19, WATER)
px(im, 15, 15, WHITE); px(im, 16, 14, WHITE); px(im, 17, 13, WHITE); px(im, 14, 14, WHITE); px(im, 16, 16, BLUE)
for (tx, ty) in [(0, 0), (28, 0), (0, 28), (28, 28)]: tree(im, tx + 1, ty + 1)
finish(im, 'formal_garden', 'Formal garden', '2x2: hedged parterres of flowers on gravel paths, a fountain in the middle.')

# pond park: a pond with a wooden footbridge, trees, ducks and a bench
im = lawn(2, 'pp')
pond(im, 13, 14, 10, 7, 'pp')
pond(im, 23, 20, 5, 4, 'pp2', reeds=False)
# the footbridge over the narrow water between the two, planks (SAND) with a rail
for k in range(7):
    px(im, 18 + k, 19 - k // 3, SAND); px(im, 18 + k, 18 - k // 3, DARK)
path(im, [(0, 27), (17, 21)], DIRT, 2); path(im, [(25, 17), (31, 12)], DIRT, 2)
duck(im, 8, 13); duck(im, 12, 17); px(im, 15, 11, WHITE)
crown(im, 3, 7, 4); crown(im, 24, 6, 4); crown(im, 26, 28, 3)
bench(im, 5, 27); lamp(im, 27, 14)
finish(im, 'pond_park', 'Pond park', '2x2: a pond and a footbridge, ducks, trees and a bench.')

# playground park
im = lawn(2, 'pk')
rect(im, 3, 3, 28, 22, SAND)
for y in range(3, 23):
    for x in range(3, 29):
        if rnd(x, y, 'pks') % 7 == 0: px(im, x, y, DIRT)
# merry-go-round
ellipse(im, 5, 5, 12, 12, RED)
for (x, y) in [(8, 5), (5, 8), (11, 8), (8, 11)]: px(im, x, y, YELLOW)
px(im, 8, 8, WHITE); px(im, 12, 9, BLACK); px(im, 12, 10, BLACK); px(im, 11, 12, BLACK)
# slide
for k in range(7): px(im, 17 + k, 13 - k, LIGHT); px(im, 18 + k, 13 - k, MID)
for k in range(7): px(im, 24 - k, 6 + k, RED); px(im, 25 - k, 6 + k, ORANGE)
px(im, 26, 7, BLACK); px(im, 25, 13, BLACK)
# swings: an A-frame, the posts rising up-right to the bar, three seats
for bx in (4, 13):
    for k in range(6): px(im, bx + k, 21 - k, DARK)
    px(im, bx + 1, 22, BLACK)
line(im, [(9, 15), (19, 15)], DARK)
for (sx, c) in ((12, RED), (15, BLUE), (18, YELLOW)):
    px(im, sx, 16, MID); px(im, sx - 1, 17, MID); px(im, sx - 2, 18, c); px(im, sx - 1, 18, c)
# climbing frame
for y in range(14, 20, 2):
    for x in range(20, 27): px(im, x, y, YELLOW)
for x in range(20, 27, 2):
    for y in range(14, 20): px(im, x, y, YELLOW)
line(im, [(27, 15), (27, 20)], BLACK)
bench(im, 5, 27); bench(im, 14, 27)
crown(im, 23, 28, 3); tree(im, 1, 26, big=True)
person(im, 9, 13, RED); person(im, 22, 20, BLUE)
finish(im, 'playground_park', 'Playground park', '2x2: a merry-go-round, a slide, swings and a climbing frame on sand, benches for the parents.')

# Japanese garden: raked gravel, rocks, a red maple, a stream with a little arched bridge, a stone lantern
im = lawn(2, 'jg')
rect(im, 2, 2, 20, 18, LIGHT)
for y in range(3, 18, 2): line(im, [(3, y), (19, y)], MID)
for (rx, ry, rr) in [(7, 7, 2), (13, 11, 3), (16, 5, 1)]:
    ellipse(im, rx - rr - 1, ry - rr, rx + rr + 1, ry + rr, LIGHT)                  # raked ring round each rock
    dome(im, rx, ry, rr, base=DARK, lit=MID, mid=DARK, dark=BLACK)
# the stream from the north-east down to the south, with its bridge
for y in range(0, 32):
    x = 26 - y // 3 + (y % 5 == 0)
    rect(im, x, y, x + 2, y, WATER); px(im, x + 3, y, SAND)
for k in range(5): px(im, 18 + k, 22 - (1 if 1 <= k <= 3 else 0), RED); px(im, 18 + k, 23 - (1 if 1 <= k <= 3 else 0), DARK)
# red maple and a pine
crown(im, 5, 26, 4, lit=ORANGE, base=RED, rim=DARK)
crown(im, 26, 28, 3)
# stone lantern
block(im, 12, 24, 2, 2, 3, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(1, 1)); px(im, 11, 25, YELLOW)
path(im, [(2, 20), (14, 20), (21, 26), (31, 26)], SAND, 1)
finish(im, 'japanese_garden', 'Japanese garden', '2x2: raked gravel and rocks, a red maple, a stream under an arched bridge, a stone lantern.')

# community garden: allotments with crops, a shed, a water butt
im = lawn(2, 'cg')
rect(im, 1, 1, 30, 30, DIRT)
for (x0, y0, crop) in [(3, 3, 'rows'), (12, 3, 'pumpkin'), (21, 3, 'rows'), (3, 13, 'tomato'), (12, 13, 'rows'), (3, 23, 'rows'), (12, 23, 'flowers')]:
    rect(im, x0, y0, x0 + 7, y0 + 7, SAND)
    for y in range(y0 + 1, y0 + 7, 2):
        for x in range(x0 + 1, x0 + 7):
            if crop == 'rows': px(im, x, y, FOREST if x % 2 else GRASS)
            elif crop == 'pumpkin': px(im, x, y, ORANGE if (x + y) % 3 == 0 else FOREST)
            elif crop == 'tomato': px(im, x, y, RED if (x * y) % 4 == 0 else FOREST)
            else: px(im, x, y, [YELLOW, RED, WHITE][x % 3])
# the shed (oblique) and the water butt
block(im, 23, 16, 6, 5, 4, roof=SAND, west=LIGHT, south=DARK, skew=1, sh=(2, 2))
px(im, 21, 22, BLACK)
ellipse(im, 22, 26, 24, 28, BLUE); px(im, 22, 26, WATER)
person(im, 9, 21, BLUE); person(im, 19, 10, RED)
tree(im, 26, 26, big=True)
finish(im, 'community_garden', 'Community garden', '2x2: allotments of vegetables and flowers, a shed and a water butt.')

# bandstand: a round path, the bandstand in the middle, trees, benches and lamps round it
im = lawn(2, 'bs')
ellipse(im, 3, 3, 28, 28, None, LIGHT); ellipse(im, 4, 4, 27, 27, None, LIGHT)
path(im, [(0, 16), (4, 16)], LIGHT, 2); path(im, [(27, 16), (31, 16)], LIGHT, 2)
path(im, [(16, 0), (16, 4)], LIGHT, 2); path(im, [(16, 27), (16, 31)], LIGHT, 2)
ellipse(im, 9, 10, 22, 23, LIGHT)
gazebo(im, 17, 14, 6, roof=MID, h=4)
for (bx, by) in [(6, 9), (22, 24)]: bench(im, bx, by)
for (lx, ly) in [(5, 25), (25, 7)]: lamp(im, lx, ly)
for (tx, ty) in [(0, 2), (26, 0), (0, 29), (28, 27)]: tree(im, tx + 1, ty, big=True)
for (x, y) in [(12, 25), (19, 26), (24, 21)]: person(im, x, y, [RED, BLUE, BLACK][x % 3])
finish(im, 'bandstand', 'Bandstand', '2x2: a bandstand on a round lawn, ringed by a path, benches and lamps.')
print('ok')

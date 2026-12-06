"""Roundabouts for the tile sheet (shared/src/tiles.ts ROUNDABOUT_BASE).

A ring of 8 road tiles round a non-road tile, with a road out of the middle of 3 or 4 of its sides, is drawn as a
roundabout (shared/src/roundabout.ts, the client's renderer): a ring road round an island with a tree, flat and top-down
like Micropolis' roads, the same widths, dashes and black kerb shadow (south and west of the road). The island is bare
ground, so the game draws it in the biome's own ground (grass, sand, snow). With bike lanes
(the road sets of bikeroads.py) the ring has a lane on the outside only, and each exit brings its two lanes into it.

Each road set gets a row of 16 tiles (tile k = ROUNDABOUT_BASE + set * 16 + k):
  0-3   the corners: NW, NE, SE, SW
  4     the island (the middle tile)
  5-12  the sides, without and with an exit: N, N+exit, E, E+exit, S, S+exit, W, W+exit
A side's tile only depends on its own exit, so 13 tiles make every roundabout.

  python3 roundabout.py  ->  roundabout.png (16 x 4 tiles: plain, green, orange, blue) and _roundabout_preview.png
"""
import math, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
T = 16
h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, ASPH, BLACK, WHITE, MID = h(0xcc7f66), h(0x3f3f3f), h(0x000000), h(0xffffff), h(0x7f7f7f)
LAWN, TUFT = h(0x00e600), h(0x007f00)
SETS = [None, h(0x007f00), h(0xff7f00), h(0x0000e6)]  # plain, then bikeroads.py's lane colours

# the ring's middle: where a vertical road's centre line (column 8) and a horizontal road's (row 7) cross
CX, CY = 24.5, 23.5
MID_R = 16  # the dashed centre line: radius 16..17
ROAD = set('Gbwac')  # paved (the black shadow falls south and west of these)

# across each ring, from the island out (radius ranges, inclusive-exclusive)
PLAIN_RING = [(11, 16, 'a'), (16, 17, 'c'), (17, 22, 'a')]
BIKE_RING = [(12, 13, 'G'), (13, 16, 'a'), (16, 17, 'c'), (17, 20, 'a'), (20, 21, 'w'), (21, 23, 'b'), (23, 25, 'G')]
# straight roads across (from the left of a vertical road): plain 'dd k aaaaacaaaaa dd' and bikeroads.py's section
PLAIN_V = 'ddkaaaaacaaaaadd'
BIKE_V = 'kGbbwaaacaaawbbG'


def ring_cls(d, bike):
    for r0, r1, c in BIKE_RING if bike else PLAIN_RING:
        if r0 <= d < r1: return c
    return None


def exit_cls(x, y, side, bike):
    """The class an exit road gives pixel (x, y) of the 48 px roundabout, or None outside it."""
    sec = BIKE_V if bike else PLAIN_V
    if side in 'NS':
        if not 16 <= x < 32: return None
        if (side == 'N' and y >= CY) or (side == 'S' and y < CY): return None
        c = sec[x - 16]
    else:
        if not 16 <= y < 32: return None
        if (side == 'W' and x >= CX) or (side == 'E' and x < CX): return None
        # a horizontal road from the top: the vertical section turned (its kerb shadow at the bottom)
        c = sec[15 - (y - 16)] if bike else 'ddaaaaacaaaaakdd'[y - 16]
    return c


def classes(exits, bike):
    """48x48 class grid for a roundabout with these exits ('NESW' subset)."""
    out = [['d'] * 48 for _ in range(48)]
    for y in range(48):
        for x in range(48):
            d = math.hypot(x + 0.5 - CX, y + 0.5 - CY)
            if d < (12 if bike else 11):
                out[y][x] = 'i'  # the island
                continue
            c = ring_cls(d, bike)
            for s in exits:
                e = exit_cls(x, y, s, bike)
                if e is None: continue
                inner = 20 if bike else 16  # the exit runs in as far as the ring's outer car lane
                if d < inner: break
                if e in 'dk' and c is not None:  # the exit's verge and shadow stop at the ring: the ring goes on
                    break
                if c == 'b':  # the ring's bike lane goes on across the exit, in solid colour (as bikeroads.py's junctions)
                    break
                if c is not None and e in 'wc':
                    e = 'a'  # no lines across the junction
                c = e if e not in 'dk' else c
                break
            out[y][x] = c or 'd'
    # Micropolis' shadow: a pixel off the road with road right above it or right beside it (east) goes black
    for y in range(48):
        for x in range(48):
            if out[y][x] in ROAD: continue
            if (y > 0 and out[y - 1][x] in ROAD) or (x < 47 and out[y][x + 1] in ROAD):
                out[y][x] = 'k'
    return out


TREE = Image.open(os.path.join(HERE, '..', 'parks', 'tree_one.png')).convert('RGB')


def paint(cls, lane, exits):
    im = Image.new('RGB', (48, 48))
    for y in range(48):
        for x in range(48):
            c = cls[y][x]
            if c == 'i':
                p = DIRT  # bare ground: the game draws it in the biome's own ground (grass, sand, snow)
                tx, ty = x - 16, y - 15  # a tree in the middle (tree_one, a pixel up: the island's middle)
                if 0 <= tx < T and 0 <= ty < T and TREE.getpixel((tx, ty)) != LAWN: p = TREE.getpixel((tx, ty))
            elif c == 'c':
                # Micropolis' dash, 4 on 4 off, along the ring
                ang = math.atan2(y + 0.5 - CY, x + 0.5 - CX)
                p = WHITE if int((ang + math.pi) * (MID_R + 0.5)) % 8 in (2, 3, 4, 5) else ASPH
            else:
                p = {'d': DIRT, 'k': BLACK, 'a': ASPH, 'w': WHITE, 'G': MID, 'b': lane}[c]
            im.putpixel((x, y), p)
    # a zebra crossing across each exit where it meets the ring, as Micropolis' T junctions have
    for s in exits:
        sec = BIKE_V if lane else PLAIN_V
        for k in range(16):
            if sec[k] not in 'ac' or k % 2 == 0: continue
            if s == 'N': im.putpixel((16 + k, 0), WHITE)
            if s == 'S': im.putpixel((16 + k, 47), WHITE)
            if s == 'W': im.putpixel((0, 16 + k - (1 if lane else 0)), WHITE)
            if s == 'E': im.putpixel((47, 16 + k - (1 if lane else 0)), WHITE)
    return im


def tiles_for(lane):
    bike = lane is not None
    closed = paint(classes('', bike), lane, '')
    opened = paint(classes('NESW', bike), lane, 'NESW')
    at = lambda im, tx, ty: im.crop((tx * T, ty * T, tx * T + T, ty * T + T))
    out = [at(closed, 0, 0), at(closed, 2, 0), at(closed, 2, 2), at(closed, 0, 2), at(closed, 1, 1)]
    for tx, ty in ((1, 0), (2, 1), (1, 2), (0, 1)):
        out += [at(closed, tx, ty), at(opened, tx, ty)]
    return out


def main():
    sheet = Image.new('RGB', (16 * T, len(SETS) * T), DIRT)
    for row, lane in enumerate(SETS):
        for k, t in enumerate(tiles_for(lane)):
            sheet.paste(t, (k * T, row * T))
    sheet.save(os.path.join(HERE, 'roundabout.png'))
    # preview: each set with 4 exits and with 3 (no west exit), with the exit roads, at 4x
    roads = Image.open(os.path.join(HERE, '..', '..', 'sheet', 'micropolis-tiles-original.png')).convert('RGB')
    bikes = [None] + [Image.open(os.path.join(HERE, f'bike_{n}.png')).convert('RGB') for n in ('green', 'orange', 'blue')]

    def road(row, k):  # road kind 64 + k of a set
        src = roads if row == 0 else bikes[row]
        kk = 64 + k if row == 0 else k
        return src.crop(((kk % 16) * T, (kk // 16) * T, (kk % 16) * T + T, (kk // 16) * T + T))

    pv = Image.new('RGB', (2 * 6 * T + T, len(SETS) * 6 * T), DIRT)
    for row in range(len(SETS)):
        for n, exits in enumerate(('NESW', 'NES')):
            ox, oy = n * (6 * T + T), row * 6 * T
            # the 3x3 at (1..3, 1..3) of a 5x5
            idx = {(0, 0): 0, (2, 0): 1, (2, 2): 2, (0, 2): 3, (1, 1): 4}
            sides = {(1, 0): 'N', (2, 1): 'E', (1, 2): 'S', (0, 1): 'W'}
            for (tx, ty), k in idx.items():
                pv.paste(sheet.crop((k * T, row * T, k * T + T, row * T + T)), (ox + (tx + 1) * T, oy + (ty + 1) * T))
            for (tx, ty), s in sides.items():
                k = 5 + 2 * 'NESW'.index(s) + (1 if s in exits else 0)
                pv.paste(sheet.crop((k * T, row * T, k * T + T, row * T + T)), (ox + (tx + 1) * T, oy + (ty + 1) * T))
            for s, (tx, ty) in (('N', (2, 0)), ('S', (2, 4)), ('E', (4, 2)), ('W', (0, 2))):
                if s in exits: pv.paste(road(row, 3 if s in 'NS' else 2), (ox + tx * T, oy + ty * T))
    pv.resize((pv.width * 4, pv.height * 4), Image.NEAREST).save(os.path.join(HERE, '_roundabout_preview.png'))


if __name__ == '__main__':
    main()

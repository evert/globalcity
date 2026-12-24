"""Sinkholes (shared/src/tiles.ts SINKHOLEBASE): 47 tiles, one per shape (SINKHOLE_SHAPES: the sides and corners
where the hole goes on). Seen as the buildings are, from the south-west and above: what is deeper lies further down and to the left, so
the hole's north and east walls show, the west-facing one lit, down to the dark. The ground around it is the dirt colour, which each biome recolours."""
import os, hashlib, math
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, BANK, DARK, BLACK, GREY = h(0xcc7f66), h(0x997f4c), h(0x3f3f3f), h(0x000000), h(0x7f7f7f)
SOIL, SOIL_DARK, CLAY, DEEP = h(0x7f4c33), h(0x4c2f22), h(0x2a1c18), h(0x1c1614)
# the walls from the lip down, a colour a pixel of depth: lit (facing west) and in shade (facing south)
LIT = [BANK, BANK, SOIL, SOIL, BANK, SOIL, SOIL_DARK, SOIL_DARK, CLAY]
SHADE = [BANK, SOIL, SOIL, SOIL_DARK, SOIL, SOIL_DARK, SOIL_DARK, CLAY, CLAY]
# how far the edge is from the tile's side, along it: ragged, the same at both ends so that tiles meet
WOBBLE = [2, 2, 3, 3, 2, 2, 1, 1, 2, 3, 3, 2, 1, 1, 2, 2]
R = 7  # the corners' radius

def rnd(*a):
    return int.from_bytes(hashlib.md5(':'.join(map(str, a)).encode()).digest()[:4], 'little')

SHAPES = [m for m in range(256) if all(not m & (16 << k) or m & s == s for k, s in enumerate((3, 6, 12, 9)))]
AT = {(0, -1): 1, (1, 0): 2, (0, 1): 4, (-1, 0): 8, (1, -1): 16, (1, 1): 32, (-1, 1): 64, (-1, -1): 128, (0, 0): 0}

def hole(m, tx, ty):
    """Is the tile at (tx, ty) from this one part of the hole? Farther than its neighbours isn't known: yes."""
    b = AT.get((tx, ty))
    return True if b is None else b == 0 or bool(m & b)

def inside(m, gx, gy):
    """Is pixel (gx, gy) of this tile, or of those around it, in the hole?"""
    tx, ty, x, y = gx // 16, gy // 16, gx % 16, gy % 16
    if not hole(m, tx, ty): return False
    n, e, s, w = (hole(m, tx + dx, ty + dy) for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0)))
    edge = (WOBBLE[x], WOBBLE[(y + 11) % 16], WOBBLE[(x + 7) % 16], WOBBLE[(y + 5) % 16])
    if (not n and y < edge[0]) or (not e and x > 15 - edge[1]) or (not s and y > 15 - edge[2]) or (not w and x < edge[3]): return False
    # an outer corner: rounded off
    for a, b, cx, cy, sx, sy in ((n, w, 1 + R, 1 + R, -1, -1), (n, e, 14 - R, 1 + R, 1, -1), (s, w, 1 + R, 14 - R, -1, 1), (s, e, 14 - R, 14 - R, 1, 1)):
        if not a and not b and (x - cx) * sx > 0 and (y - cy) * sy > 0 and math.hypot(x - cx, y - cy) > R - 0.3: return False
    # an inner one: the ground juts out, rounded
    for a, b, dx, dy in ((n, e, 1, -1), (s, e, 1, 1), (s, w, -1, 1), (n, w, -1, -1)):
        if a and b and not hole(m, tx + dx, ty + dy):
            if math.hypot(x - (18 if dx > 0 else -3), y - (18 if dy > 0 else -3)) < 8: return False
    return True

def tile(m):
    im = Image.new('RGB', (16, 16), DIRT)
    p = im.load()
    for y in range(16):
        for x in range(16):
            if not inside(m, x, y):
                near = any(inside(m, x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                r = rnd(m, x, y) % 100
                if near and r < 55: p[x, y] = BANK          # the crumbling lip
                elif r < 8: p[x, y] = DARK                  # cracks and grit
                continue
            k = 0
            while k < len(LIT) and inside(m, x + k + 1, y - k - 1): k += 1
            if k >= len(LIT):
                p[x, y] = DEEP if rnd(m, x, y, 'd') % 100 < 5 else BLACK
                continue
            east = not inside(m, x + k + 1, y - k)
            c = (LIT if east else SHADE)[k]
            if k > 1 and rnd(m, x, y, 'g') % 100 < 7: c = GREY  # stones and broken pipes in the soil
            p[x, y] = c
    return im

if __name__ == '__main__':
    row = Image.new('RGB', (len(SHAPES) * 16, 16))
    tiles = [tile(m) for m in SHAPES]
    for k, t in enumerate(tiles): row.paste(t, (k * 16, 0))
    row.save(os.path.join(HERE, 'sinkhole.png'))
    # how it looks: a few holes as they come in a city
    shapes = ['.......', '..###..', '..####.', '..###..', '.####..', '.......', '.......']
    im = Image.new('RGB', (7 * 16, 7 * 16), DIRT)
    at = lambda x, y: 0 <= x < 7 and 0 <= y < 7 and shapes[y][x] == '#'
    for y in range(7):
        for x in range(7):
            if not at(x, y): continue
            m = sum(b for (dx, dy), b in AT.items() if at(x + dx, y + dy))
            for k, sides in enumerate((3, 6, 12, 9)):
                if m & sides != sides: m &= ~(16 << k)
            im.paste(tiles[SHAPES.index(m)], (x * 16, y * 16))
    im.resize((im.width * 5, im.height * 5), Image.NEAREST).save(os.path.join(HERE, '_sinkhole.png'))

"""What lies on the ground of a farm, all 16x16 and see-through where the land shows:

  edge.png     the rim of a field: a column per set of sides that are open (1 north, 2 east, 4 south, 8 west), then the
               four inner corners (north-east, south-east, south-west, north-west: both sides field, the corner not)
  pasture.png  grass, 32x32 as the fields (fields.py): lush, grazed, bare
  fence.png    a pasture's fence, columns as edge.png, then a gate in the north, east, south and west side (an
               opening between two posts, drawn instead of that side's fence), then the four inner corners as edge.png
  track.png    the dirt track: a column per set of neighbours it joins (1 north, 2 east, 4 south, 8 west); row 2 under snow;
               then (column 16-19) what joins it to a road: drawn over the ROAD's tile, on its north, east, south, west side
  ruts.png     where a tractor drove through a crop, columns as track.png; row 1 light, row 2 heavy

  python3 art/prototype/farm/ground.py   -> client/public/assets/farm/*.png
"""
import os
from PIL import Image
from farmpal import *  # noqa

T = 16
N, E_, S_, W_ = 1, 2, 4, 8


def new(w=T, hh=T):
    return Image.new('RGBA', (w, hh))


def put(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), tuple(c) + ((255,) if len(c) == 3 else ()))


def strip(images):
    w, hh = images[0].size
    o = new(w * len(images), hh)
    for i, im in enumerate(images):
        o.paste(im, (i * w, 0))
    return o


def turn(x, y, k):
    """(x, y) seen with the tile turned k quarters clockwise: what is drawn on the north side lands on side k."""
    for _ in range(k):
        x, y = T - 1 - y, x
    return x, y


# ---- the rim of a field: a grass verge a pixel wide, and the headland the plough leaves ----
def edge(mask):
    im = new()
    for k in range(4):
        if mask >> k & 1:
            for i in range(T):
                put(im, *turn(i, 1, k), WETFURROW)
    for k in range(4):
        if mask >> k & 1:
            for i in range(T):
                put(im, *turn(i, 0, k), FOREST)
    return im


def corner(k):
    im = new()  # north-east, turned
    for x, y, c in ((15, 0, FOREST), (14, 0, WETFURROW), (15, 1, WETFURROW), (14, 1, WETFURROW)):
        put(im, *turn(x, y, k), c)
    return im


# ---- pasture ----
def pasture(kind):
    im = new(32, 32)
    for y in range(32):
        for x in range(32):
            c = LEAF
            r = h(x, y, 21)
            tuft = h(x // 2, y // 2, 22)
            if kind == 'lush':
                c = FOREST if tuft < 0.09 else LEAF
                if r < 0.006:
                    c = W
            elif kind == 'grazed':
                c = FOREST if r < 0.05 else SAND if tuft > 0.93 else LEAF
            else:
                c = SAND if h(x // 4, y // 3, 23) < 0.55 or tuft < 0.35 else LEAF if tuft < 0.8 else DIRT
            put(im, x, y, c)
    return im


# ---- the fence: white posts, two brown rails seen from the south and one line from the side ----
RAIL = rgb(0x5c4028)


def fence_corner(k):
    im = new()
    x, y = ((14, 1), (14, 13), (1, 13), (1, 1))[k]
    for j in range(3):
        put(im, x, y + j, W if j < 2 else LG)
    for i in range(x + 1, T) if x > 8 else range(0, x):
        put(im, i, y + 1, RAIL)
    for i in range(0, y) if y < 8 else range(y + 3, T):
        put(im, x, i, RAIL)
    return im


def fence(mask, gate=None):
    im = new()
    sides = [(0, mask & N), (1, mask & E_), (2, mask & S_), (3, mask & W_)]
    if gate is not None:
        sides = [(gate, True)]
    for k, on in sides:
        if not on:
            continue
        if k in (0, 2):
            y = 2 if k == 0 else 13
            for x in range(T):
                put(im, x, y, RAIL)
                put(im, x, y + 2, SAND)  # its shadow
            for x in (1, 6, 11):
                for j in range(-1, 2):
                    put(im, x, y + j, LG if j == 1 else W)
        else:
            x = 1 if k == 3 else 14
            for y in range(T):
                put(im, x, y, RAIL)
                if x + 1 < T:
                    put(im, x + 1, y, SAND)
            for y in (1, 6, 11):
                put(im, x, y, W)
                put(im, x, y + 1, LG)
    if gate is not None:  # the way through, between two posts
        for y in range(T):
            for x in range(T):
                if 4 <= (x if gate in (0, 2) else y) <= 11:
                    im.putpixel((x, y), (0, 0, 0, 0))
        for i in (3, 12):
            x, y = ((i, 1), (14, i - 1), (i, 12), (1, i - 1))[gate]
            for j in range(3):
                put(im, x, y + j, W if j < 2 else LG)
    if gate is None:
        # tidy where two sides meet: nothing beyond the corner post
        for a, b, x0, y0, x1, y1 in ((N, W_, 0, 0, 0, 15), (N, E_, 15, 0, 15, 15), (S_, W_, 0, 0, 0, 15), (S_, E_, 15, 0, 15, 15)):
            if mask & a and mask & b:
                for y in range(y0, y1 + 1):
                    for x in range(x0, x1 + 1):
                        im.putpixel((x, y), (0, 0, 0, 0))
        if mask & N and mask & (E_ | W_):
            for x in range(T):
                for y in (0,):
                    if (mask & W_ and x < 2) or (mask & E_ and x > 13):
                        im.putpixel((x, y), (0, 0, 0, 0))
        for on, x, y in ((mask & N and mask & W_, 1, 1), (mask & N and mask & E_, 14, 1), (mask & S_ and mask & W_, 1, 12), (mask & S_ and mask & E_, 14, 12)):
            if on:
                for j in range(3):
                    put(im, x, y + j, W if j < 2 else LG)
    return im


# ---- the dirt track: packed pale earth, two worn wheel lines, dark edges like a road's ----
TRACK, TRACKRUT, TRACKEDGE = rgb(0xd8bc8c), rgb(0xb0905c), rgb(0x5c4028)
HALF = 5  # its middle is the line between pixels 7 and 8


def dist(mask, x, y, ends=True):
    """How far (px, to the middle of the pixel) a place is from the middle of the track, which runs from each joined side."""
    cx, cy = x + 0.5 - 8, y + 0.5 - 8
    best = 99.0
    sides = [k for k in range(4) if mask >> k & 1]
    if len(sides) == 2 and (sides[1] - sides[0]) % 2 == 1:  # a bend: round
        ex = 8 if E_ & mask else -8
        ey = 8 if S_ & mask else -8
        return abs(((cx - ex) ** 2 + (cy - ey) ** 2) ** 0.5 - 8)
    if len(sides) < 2 and ends:
        best = (cx * cx + cy * cy) ** 0.5
    for k in sides:
        dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[k]
        along = cx * dx + cy * dy
        across = abs(cx * dy + cy * dx)
        best = min(best, across if along > 0 else (cx * cx + cy * cy) ** 0.5 if ends else 99)
    return best


def track(mask, snow=False):
    """No hard outline (that is a road's): a worn verge with the odd stone, and a line of grass between the wheels."""
    im = new()
    a, b, e = (SNOW, SNOWDK, SNOWDK) if snow else (TRACK, TRACKRUT, SAND)
    for y in range(T):
        for x in range(T):
            d = dist(mask, x, y)
            if d < HALF:
                c = b if 2 <= d < 4 else a
                if d < 1 and h(x // 2, y // 2, 41) < 0.4:
                    c = SNOW if snow else FOREST
                put(im, x, y, c)
            elif d < HALF + 1:
                put(im, x, y, TRACKEDGE if h(x, y, 42) < 0.3 else e)
    return im


def join(k, snow=False):
    """On a road's tile (its verge is two pixels, then a black line on the shaded sides): the track runs up to the tar."""
    im = new()
    a, b, e = (SNOW, SNOWDK, SNOWDK) if snow else (TRACK, TRACKRUT, TRACKEDGE)
    for y in range(0, 3):
        for x in range(T):
            d = abs(x + 0.5 - 8)
            flare = HALF + (1 if y == 1 else 0) + (2 if y == 2 else 0)
            if d < flare and y < 2:
                put(im, *turn(x, y, k), b if 2 <= d < 4 else a)
            elif d < flare + 1 and y < 2:
                put(im, *turn(x, y, k), e)
    return im


# ---- ruts through a crop: two wheel lines a tractor's width apart ----
def ruts(mask, heavy):
    """The crop still stands between the wheels. Light: it is pressed flat in two broken lines; heavy: two trenches of
    wet earth, a lighter lip on their lit side, and the crop between them crushed here and there."""
    im = new()
    for y in range(T):
        for x in range(T):
            d = dist(mask or 5, x, y, ends=False)
            if heavy:
                if 2 <= d < 5:
                    put(im, x, y, WETSOIL if d >= 4 else WETFURROW)
                elif d < 2 and h(x // 2, y // 2, 44) < 0.45:
                    put(im, x, y, SOIL)
            elif 2 <= d < 4:
                bend = bin(mask).count('1') == 2 and mask not in (5, 10)
                if ((x + y) // 2 if bend else (x if d == abs(y + 0.5 - 8) else y) // 2) % 4 != 3:
                    put(im, x, y, WETFURROW)
    return im


def main():
    os.makedirs(OUT, exist_ok=True)
    sheets = {
        'edge': strip([edge(m) for m in range(16)] + [corner(k) for k in range(4)]),
        'pasture': strip([pasture(k) for k in ('lush', 'grazed', 'bare')]),
        'fence': strip([fence(m) for m in range(16)] + [fence(0, k) for k in range(4)] + [fence_corner(k) for k in range(4)]),
    }
    t = new(T * 20, T * 2)
    r = new(T * 16, T * 2)
    for m in range(16):
        t.paste(track(m), (m * T, 0))
        t.paste(track(m, True), (m * T, T))
        r.paste(ruts(m, False), (m * T, 0))
        r.paste(ruts(m, True), (m * T, T))
    for k in range(4):
        t.paste(join(k), ((16 + k) * T, 0))
        t.paste(join(k, True), ((16 + k) * T, T))
    sheets['track'], sheets['ruts'] = t, r
    for name, im in sheets.items():
        im.save(os.path.join(OUT, name + '.png'), optimize=True)


if __name__ == '__main__':
    main()

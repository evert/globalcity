"""Pressurised tunnels for the moon base, second try: flat-roofed boxy corridors instead of round tubes.

A corridor is a low box along a tile's centre line, drawn like the modules and the Micropolis originals: a light
roof, a lit west wall, a darker south wall with a black foot, a translucent shadow to the east and south-east.
Where corridors turn or meet, and at a dead end, a square hub (an airlock node) stands a pixel taller.

  moon_tunnel_boxy   a strip of 16 tiles 16x16, one per set of connected neighbours (bit 1 N, 2 E, 4 S, 8 W)
  tunnel_compare@2x  the same little network in the boxy style and in the round tubes of the first try

How the seams line up: each tile is drawn as a height field on a ground area three tiles wide, with every
connected arm running on past the tile's edge, and then cut to its own 16x16. A raised corridor leaning up-right
into the next tile is drawn there by that tile too (its arm runs back this way), so the two halves meet exactly.
Ribs and windows sit on ground coordinates that repeat every 4 px, so they line up across tiles as well. Hubs fit
inside their own tile, roof and all.

Run: python3 art/prototype/moon/tunnels_boxy.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _moon import *  # noqa: F401,F403
import _moon
from PIL import Image

T = 16
# the corridor: ground band A0..A1 across the tile (6 px, centred on the tile's middle line), CH px tall
A0, A1, CH = 5, 10, 3
# the hub: an 8 x 8 square on the middle, HH px tall (its roof then just fits the tile: columns 8-15, rows 0-7)
B0, B1, HH = 4, 11, 4
RIB = 4                     # a rib every 4 px of corridor
SHADOW = (2, 1)             # the corridor's shadow offset (east, south)

# materials: roof, roof's lit edge, roof's dark edge, west wall, south wall, rib on roof / west / south
CORR = dict(roof=LIGHT, edge=WHITE, dark=MID, west=WHITE, south=MID, rib=(MID, LIGHT, DARK))
HUB = dict(roof=WHITE, edge=WHITE, dark=MID, west=LIGHT, south=MID, rib=None)


def ground_cells(m, ext=T):
    """The tile's solid as {(x, y): (z, kind)} in tile ground coordinates, arms running ext px past the edge."""
    cells = {}
    def put(x, y, z, kind):
        if z > cells.get((x, y), (0, None))[0]: cells[(x, y)] = (z, kind)
    arms = [b for b in (1, 2, 4, 8) if m & b]
    straight = m in (5, 10)
    lo, hi = -ext, T - 1 + ext
    for b in arms:
        if b == 1: xs, ys = range(A0, A1 + 1), range(lo, A1 + 1)
        if b == 4: xs, ys = range(A0, A1 + 1), range(A0, hi + 1)
        if b == 8: xs, ys = range(lo, A1 + 1), range(A0, A1 + 1)
        if b == 2: xs, ys = range(A0, hi + 1), range(A0, A1 + 1)
        for y in ys:
            for x in xs: put(x, y, CH, 'corr')
    if not straight:
        for y in range(B0, B1 + 1):
            for x in range(B0, B1 + 1): put(x, y, HH, 'hub')
    return cells


def render(cells, ox, oy, size, m=None):
    """Draw a height field of boxes on a key-coloured canvas: the tile ground (0, 0) lands at (ox, oy).
    m: the tile's neighbour mask, for where a dead end's airlock door goes."""
    im = Image.new('RGB', (size, size), KEY)
    z = lambda x, y: cells.get((x, y), (0, None))[0]
    inside = lambda X, Y: 0 <= X < size and 0 <= Y < size
    # the silhouette (every pixel a column touches), for the shadow
    sil = set()
    for (x, y), (h, k) in cells.items():
        for t in range(h + 1): sil.add((x + t + ox, y - t + oy))
    sx, sy = SHADOW
    for (X, Y) in sil:
        P = (X + sx, Y + sy)
        if inside(*P) and P not in sil: im.putpixel(P, KEY_SHADE)
    door = None
    if m is not None and bin(m).count('1') <= 1:
        door = 'w' if m & 4 else 's'                           # an airlock door on a face we can see
    # columns from the north-east to the south-west, so nearer ones cover farther ones
    for (x, y) in sorted(cells, key=lambda p: (p[1], -p[0])):
        h, kind = cells[(x, y)]
        mat = CORR if kind == 'corr' else HUB
        for t in range(h + 1):
            X, Y = x + t + ox, y - t + oy
            if not inside(X, Y): continue
            if t == h:                                         # the roof
                c = mat['roof']
                if z(x + 1, y) < h: c = mat['dark']             # east edge
                if z(x, y - 1) < h or (kind == 'hub' and z(x - 1, y) < h): c = mat['edge']   # north (and west) edge, lit
                c = roof_detail(x, y, kind, c)
            elif z(x, y + 1) <= t:                             # the south wall
                c = BLACK if t == 0 else mat['south']
                if kind == 'corr' and t == CH - 1 and x % RIB == 2: c = BLACK     # a window between the ribs
                if kind == 'hub' and door == 's' and x % T in (7, 8) and 1 <= t <= 2: c = DARK
                if kind == 'hub' and door == 's' and x % T == 9 and t == 2: c = YELLOW
            elif z(x - 1, y) <= t:                             # the west wall
                c = mat['west']
                if kind == 'corr' and t == CH - 1 and y % RIB == 2: c = MID       # the same windows on the lit side
                if kind == 'hub' and door == 'w' and y % T in (7, 8) and 1 <= t <= 2: c = DARK
                if kind == 'hub' and door == 'w' and y % T == 9 and t == 2: c = YELLOW
            else:                                              # an inside corner where two walls meet
                c = BLACK if t == 0 else mat['south']
            im.putpixel((X, Y), c)
    return im


def roof_detail(x, y, kind, c):
    x, y = x % T, y % T
    if kind == 'hub':
        if (x, y) in ((7, 7), (8, 7), (7, 8)): return LIGHT                    # a round hatch on the hub's roof
        if (x, y) == (8, 8): return MID
        return c
    if c != CORR['roof']: return c
    if A0 <= y <= A1 and (x < A0 or x > A1) and x % RIB == 0: return CORR['rib'][0]
    if A0 <= x <= A1 and (y < A0 or y > A1) and y % RIB == 0: return CORR['rib'][0]
    return c


def tile(m):
    big = render(ground_cells(m), T, T, 3 * T, m)
    return big.crop((T, T, 2 * T, 2 * T))


def strip():
    s = Image.new('RGB', (16 * T, T), KEY)
    for m in range(16): s.paste(tile(m), (m * T, 0))
    return s


# ---- the comparison scene
REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)


def regolith(w, h, seed=1):
    im = Image.new('RGBA', (w * T, h * T), REG + (255,))
    p = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if ((x * 73856093 ^ y * 19349663 ^ seed * 83492791) & 0xffff) % 37 == 0: p[x, y] = SPECK + (255,)
    return im


SW, SH = 13, 10
MODULES = [('moon_habitat', 1, 1), ('moon_control', 7, 1)]
TUNNEL = {(4, 2), (5, 2), (6, 2),                        # habitat east port to control west port, a T going south
          (5, 3), (5, 4), (5, 5), (5, 6), (5, 7), (5, 8),  # down to a cross and on to a dead end
          (2, 4), (2, 5), (2, 6), (3, 6), (4, 6), (6, 6), (7, 6), (8, 6), (8, 5), (8, 4),   # the loop round the south
          (10, 2), (11, 2)}                               # a dead end off the control centre's east port


def ports():
    out = {}
    for (n, x, y) in MODULES:
        im = Image.open(os.path.join(HERE, f'{n}.png'))
        w, h = im.width // T, im.height // T
        cx, cy = x + (w - 1) // 2, y + (h - 1) // 2
        out[(cx, y - 1)] = 4; out[(x + w, cy)] = 8; out[(cx, y + h)] = 1; out[(x - 1, cy)] = 2
    return out


def scene(tiles_img):
    P = ports()
    link = lambda a, b, bit: bit if b in TUNNEL or P.get(a) == bit else 0
    sc = regolith(SW, SH)
    items = []
    for (x, y) in TUNNEL:
        m = link((x, y), (x, y - 1), 1) | link((x, y), (x + 1, y), 2) | link((x, y), (x, y + 1), 4) | link((x, y), (x - 1, y), 8)
        items.append((y, -x, 't', m, x, y))
    for (n, x, y) in MODULES:
        items.append((y, -x, 'b', n, x, y))
    for (_, _, k, a, x, y) in sorted(items):
        if k == 't': sc.alpha_composite(tiles_img.crop((a * T, 0, a * T + T, T)), (x * T, y * T))
        else: sc.alpha_composite(Image.open(os.path.join(HERE, f'{a}.png')).convert('RGBA'), (x * T, y * T))
    return sc


def labelled(panels, gap=8):
    W = sum(p.width for p in panels) + gap * (len(panels) + 1)
    H = max(p.height for p in panels) + 2 * gap
    out = Image.new('RGBA', (W, H), (40, 40, 40, 255))
    x = gap
    for p in panels:
        out.alpha_composite(p, (x, gap)); x += p.width + gap
    return out


def strip_on_regolith(st):
    bg = regolith(16, 1, seed=5)
    bg.alpha_composite(st, (0, 0))
    return bg


if __name__ == '__main__':
    boxy = finish(strip())
    boxy.save(os.path.join(HERE, 'moon_tunnel_boxy.png'))
    boxy.resize((boxy.width * 4, boxy.height * 4), Image.NEAREST).save(os.path.join(HERE, 'moon_tunnel_boxy@4x.png'))
    round_ = finish(_moon.tunnel_tiles())
    left, right = scene(boxy), scene(round_)
    # each panel: the scene, then its 16 tiles on regolith underneath (spaced so the cuts show)
    def panel(sc, st):
        pad = Image.new('RGBA', (sc.width, sc.height + 2 * T + 14), (40, 40, 40, 255))
        pad.alpha_composite(sc, (0, 0))
        row = strip_on_regolith(st)
        for m in range(16):
            x = (m % 8) * (T + 4) + 22
            y = sc.height + 6 if m < 8 else sc.height + T + 12
            pad.alpha_composite(row.crop((m * T, 0, m * T + T, T)), (x, y))
        return pad
    cmp_ = labelled([panel(left, boxy), panel(right, round_)])
    cmp_.convert('RGB').resize((cmp_.width * 2, cmp_.height * 2), Image.NEAREST).save(os.path.join(HERE, 'tunnel_compare@2x.png'))
    print('wrote moon_tunnel_boxy.png, moon_tunnel_boxy@4x.png, tunnel_compare@2x.png')

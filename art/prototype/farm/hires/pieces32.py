"""What lies on a farm's ground at 32 px a tile, cell for cell as the 16 px sheets (../ground.py), and the vehicles.

  python3 art/prototype/farm/hires/pieces32.py   -> client/public/assets/farm32/edge, ruts, track, pasture, fence,
                                                    vehicles (.png)
"""
import os
import sys
from PIL import Image
from land32 import *  # noqa
import things32 as H
from fields32 import OUT32


def new(w=T, hh=T):
    return Image.new('RGBA', (w, hh))


def turn(x, y, k):
    for _ in range(k):
        x, y = T - 1 - y, x
    return x, y


def rim(d, x, y):
    """The field's rim, d px in from its side (0...): ragged grass, then the headland the plough leaves."""
    d += h(x // 2, y // 2, 95) < 0.35
    if d < 2:
        return LEAF if h(x, y // 2, 96) < 0.3 else FOREST
    return WETFURROW if d < 4 else None


def edge(mask):
    im = new()
    for y in range(T):
        for x in range(T):
            d = min([99] + [(y, T - 1 - x, T - 1 - y, x)[k] for k in range(4) if mask >> k & 1])
            c = rim(d, x, y)
            if c:
                put(im, x, y, c)
    return im


def corner(k):
    im = new()
    for y in range(4):
        for x in range(T - 4, T):
            a, b = turn(x, y, k)
            c = rim(max(T - 1 - x, y), a, b)
            if c:
                put(im, a, b, c)
    return im


def ruts(mask, heavy):
    """Two wheel lines; the crop still stands between them. Light: pressed flat, broken. Heavy: trenches, trodden between."""
    im = new()
    m = mask or 5
    sides = [k for k in range(4) if m >> k & 1]
    bend = len(sides) == 2 and (sides[1] - sides[0]) % 2 == 1
    for y in range(T):
        for x in range(T):
            cx, cy = x + 0.5 - 16, y + 0.5 - 16
            d = 99
            if bend:
                d = dist(m, x, y)
            else:
                for k in sides:
                    dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[k]
                    if cx * dx + cy * dy > 0 or len(sides) > 1 and abs(cx) < 4 and abs(cy) < 4:
                        d = min(d, abs(cx * dy + cy * dx))
            if heavy:
                if 4 <= d < 9:
                    # the tread's bars across a trench, a lip of thrown earth outside
                    c = WETSOIL if d >= 8 or 5 <= d < 7 and (x + y) % 4 == 0 else WETFURROW
                    put(im, x, y, c)
                elif d < 10.5 and h(x // 2, y // 2, 43) < 0.4:
                    put(im, x, y, SOIL)
                elif d < 4 and h(x // 3, y // 2, 44) < 0.4:
                    put(im, x, y, SOIL if h(x, y, 45) < 0.7 else STRAWDK)
            elif 4.5 <= d < 7.5 and h(x // 3, y // 3, 46) < 0.8:
                put(im, x, y, WETFURROW if 5 <= d < 7 else WETSOIL)
    return im


def track_tile(m, snow, odd):
    im = new()
    ox, oy = (0, 0) if not odd else (64, 32)
    swap = {TRACK: SNOW, TRACKRUT: SNOWDK, rgb(0x9c7c4c): rgb(0x98a2b2), SAND: rgb(0xd2dae6), LEAF: SNOW, FOREST: FOREST, TRACKEDGE: rgb(0x98a2b2)}
    for y in range(T):
        for x in range(T):
            c = track_px(x + ox, y + oy, dist(m, x, y))
            if c:
                put(im, x, y, swap[c] if snow else c)
    return im


def join_tile(k, snow):
    im = new()
    track_join(im, 0, 0, k)
    if snow:
        for y in range(T):
            for x in range(T):
                c = get(im, x, y)
                if im.getpixel((x, y))[3]:
                    put(im, x, y, SNOWDK if c in (TRACKRUT, SAND, TRACKEDGE) else SNOW)
    return im


def on_grass(draw):
    """A fence dims the grass beside it: drawn on grass, then the grass taken out and its shadow left as shade."""
    im = Image.new('RGBA', (T, T), LEAF + (255,))
    draw(im)
    im.putdata([(0, 0, 0, 0) if p[:3] == LEAF else (0, 0, 0, 90) if p[:3] == FOREST else p for p in im.getdata()])
    return im


def fence_corner(k):
    def draw(im):
        x, y = ((28, 2), (28, 22), (2, 22), (2, 2))[k]
        for i in range(x + 2, T) if x > 16 else range(0, x):
            for r in (1, 4):
                put(im, i, y + r, RAILTOP)
                put(im, i, y + r + 1, RAIL)
        for j in range(0, y) if y < 16 else range(y + 6, T):
            put(im, x, j, RAILTOP)
            put(im, x + 1, j, RAIL)
        for j in range(8):
            put(im, x, y + j, W)
            put(im, x + 1, y + j, LG)
    return on_grass(draw)


def gate(k):
    def draw(im):
        if k in (0, 2):
            y = 2 if k == 0 else 22
            for i in [*range(0, 8), *range(24, T)]:
                for r in (1, 4):
                    put(im, i, y + r, RAILTOP)
                    put(im, i, y + r + 1, RAIL)
            posts = ((6, y), (24, y))
        else:
            x = 28 if k == 1 else 2
            for j in [*range(0, 6), *range(26, T)]:
                put(im, x, j, RAILTOP)
                put(im, x + 1, j, RAIL)
            posts = ((x, 1), (x, 22))
        for a, b in posts:
            for j in range(8):
                put(im, a, b + j, W)
                put(im, a + 1, b + j, LG)
    return on_grass(draw)


def pasture_sheet():
    o = new(2 * T * 3, 2 * T)
    for n, kind in enumerate(('lush', 'grazed', 'bare')):
        im = new(2 * T, 2 * T)
        for y in range(2):
            for x in range(2):
                pasture(im, x, y)
        for y in range(2 * T):
            for x in range(2 * T):
                r = h(x // 4, y // 3, 23 + n)
                if kind == 'grazed' and r < 0.05:
                    put(im, x, y, SAND)
                elif kind == 'bare' and (r < 0.5 or h(x // 2, y // 2, 24) < 0.25):
                    put(im, x, y, SAND if h(x // 6, y // 4, 26) < 0.75 else DIRT)
        o.paste(im, (n * 2 * T, 0))
    return o


def main():
    os.makedirs(OUT32, exist_ok=True)

    def strip(cells, rows=1):
        n = len(cells) // rows
        o = new(n * T, rows * T)
        for i, im in enumerate(cells):
            o.paste(im, (i % n * T, i // n * T))
        return o

    def plain_fence(m):
        return on_grass(lambda im: fence(im, 0, 0, m))
    track = [t for snow, odd in ((0, 0), (1, 0), (0, 1), (1, 1)) for t in [track_tile(m, snow, odd) for m in range(16)] + [join_tile(k, snow) for k in range(4)]]
    v = Image.new('RGBA', (8 * 72, 5 * 72))
    for r, name in enumerate(H.MODELS):
        for i in range(8):
            v.paste(H.render(name, i), (i * 72, r * 72))
    for name, im in {'edge': strip([edge(m) for m in range(16)] + [corner(k) for k in range(4)]),
                     'ruts': strip([ruts(m, heavy) for heavy in (False, True) for m in range(16)], 2),
                     'track': strip(track, 4), 'pasture': pasture_sheet(), 'vehicles': v,
                     'fence': strip([plain_fence(m) for m in range(16)] + [gate(k) for k in range(4)] + [fence_corner(k) for k in range(4)])}.items():
        im.save(os.path.join(OUT32, name + '.png'), optimize=True)


if __name__ == '__main__':
    main()

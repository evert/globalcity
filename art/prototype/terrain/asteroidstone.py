#!/usr/bin/env python3
"""The asteroid monument (docs/asteroid.md), 2x2 tiles: a piece of the asteroid on a stone base, in a
little lawn with a paved walk round it. Oblique as the rest: the base's lit west wall and dark south wall, shadows east.
The rock stands on it upright. At night two floodlights light it from below.

    python3 art/prototype/terrain/asteroidstone.py [preview.png]
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / 'parks')]
from parks import *  # noqa: F401,F403 (the civic helpers too)
from PIL import Image

OUT = HERE.parents[2] / 'client/public/assets/buildings'
N = 32
FLOOD = (255, 244, 214, 255)
# the asteroid's stone (crater.py ROCKS), a little browner, from the shade to the light
STONE = [(0x1E, 0x1A, 0x1A), (0x45, 0x3A, 0x33), (0x64, 0x54, 0x47), (0x85, 0x71, 0x5F), (0xA6, 0x90, 0x7A), (0xC6, 0xB2, 0x9A), (0xE2, 0xD3, 0xBE)]


def piece(w=20, h=19):
    """A piece broken off the asteroid, standing on its flat end: faceted, a few pits, its fresh break to the south-east.
    From facets by hand, as a height field of a rock this small comes out a ball: each a polygon and its shade."""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    facets = [
        ([(3, 18), (1, 11), (3, 6), (8, 9), (7, 18)], 4),  # west, lit
        ([(3, 6), (8, 1), (13, 3), (8, 9)], 6),  # its top, to the light
        ([(8, 1), (12, 0), (17, 3), (13, 3)], 5),
        ([(8, 9), (13, 3), (15, 10), (13, 18), (7, 18)], 3),  # south
        ([(13, 3), (17, 3), (19, 9), (18, 15), (15, 18), (13, 18), (15, 10)], 1),  # the break, in the shade
    ]
    for pts, k in facets: d.polygon(pts, fill=(*STONE[k], 255))
    q = im.load()
    grain = [(x, y) for y in range(h) for x in range(w) if q[x, y][3]]
    for x, y in grain:
        k = STONE.index(q[x, y][:3])
        n = rnd(x, y, 'grain') % 12
        q[x, y] = (*STONE[max(1, min(6, k + (1 if n == 0 else -1 if n < 3 else 0)))], 255)
    # pits, none in a row (they'd make a face): a dark bowl, its far rim lit
    for x, y, w_, h_ in ((9, 11, 3, 3), (4, 15, 2, 1), (12, 1, 2, 1), (16, 12, 2, 2)):
        for j in range(h_):
            for i in range(w_): q[x + i, y + j] = (*STONE[0 if i + j < w_ - 1 else 2], 255)
        for i in range(w_):
            if q[x + i, y + h_][3]: q[x + i, y + h_] = (*STONE[5 if x < 14 else 2], 255)
    # its rim: dark below and to the east
    inside = set(grain)
    for x, y in grain:
        if (x + 1, y) not in inside or (x, y + 1) not in inside: q[x, y] = (*STONE[0], 255)
    return im


def stone():
    im = lawn(2, 'asteroidstone')
    # the paving round the base, and the walk in from the south
    rect(im, 3, 17, 25, 28, LIGHT)
    rect(im, 12, 29, 16, 31, LIGHT)
    for y in range(17, 32):
        for x in range(3, 26):
            if im.getpixel((x, y)) == LIGHT and (x % 5 == 1 or y % 4 == 1) and rnd(x, y, 'slab') % 3: px(im, x, y, MID)
    # the base, its plaque in front
    block(im, 9, 17, 15, 4, 5, roof=LIGHT, west=WHITE, south=MID, sh=(3, 1))
    rect(im, 9, 22, 14, 23, DARK)
    rect(im, 10, 22, 13, 22, YELLOW)
    # the rock, its shadow on the base and the lawn east of it
    r = piece()
    x0, y0 = 7, 1
    m = Image.new('L', im.size, 0)
    m.paste(r.getchannel('A').crop((0, 7, r.width, r.height)), (x0 + 4, y0 + 8))
    shade_mask(im, m)
    im.paste(r, (x0, y0), r)
    for x, y in ((1, 25), (27, 25), (1, 3), (28, 9)): tree(im, x, y, big=y > 20)
    # night: the rock floodlit from below, by two lamps on the paving
    night = Image.new('RGBA', im.size, (0, 0, 0, 0))
    for y in range(r.height):
        for x in range(r.width):
            c = r.getpixel((x, y))
            if c[3] and c[:3] in STONE[3:]: night.putpixel((x0 + x, y0 + y), (*FLOOD[:3], 40 + 90 * y // r.height))
    for x, y in ((5, 26), (20, 26)):
        px(im, x, y, BLACK)
        px(im, x + 1, y - 1, YELLOW)
        night.putpixel((x + 1, y - 1), FLOOD)
    for x in range(10, 14): night.putpixel((x, 22), (255, 214, 120, 150))
    return im, night


if __name__ == '__main__':
    im, night = stone()
    im.save(OUT / 'asteroidstone.png')
    night.save(OUT / 'asteroidstone-night.png')
    if len(sys.argv) > 1:
        near = [Image.open(OUT / f'{n}.png').convert('RGB') for n in ('park_bandstand', 'park_formal', 'crater')]
        dark = Image.eval(im, lambda v: v * 2 // 5)
        dark.paste(night, (0, 0), night)
        row = [im, *near, dark]
        p = Image.new('RGB', (sum(i.width + 4 for i in row), 48), (0xCC, 0x7F, 0x66))
        x = 0
        for i in row: p.paste(i, (x, 0)); x += i.width + 4
        p.resize((p.width * 7, p.height * 7), 0).save(sys.argv[1])

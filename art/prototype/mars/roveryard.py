#!/usr/bin/env python3
"""The rover test yard (docs/mars-rover.md), 4x4: where a city practises for its Mars rover. A fenced field of red
sand with a few rocks, a dune, a marked tile and a flag, the twin of the city's rover out on it with its tracks
behind it, and a small control shed with a dish in the corner. The shed is cast as the originals' buildings are
(_civ.block: the lit west wall and the darker south wall slant down-left from the roof, shadows fall east); the
rover is the Moon rover's sprite (../moon/rover.py), upright as small craft are.

The lawn around it takes the biome's colours in the game (CustomDef.biomeArt). Night lights: the shed's windows and
a lamp over its door.

Writes roveryard.png, roveryard-night.png (and @4x previews, a composite beside the originals) here and to
client/public/assets/buildings.
Run: python3 art/prototype/mars/roveryard.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'space'))
sys.path.insert(0, os.path.join(HERE, '..', 'moon'))
from _space import *  # noqa: F401,F403
from _space import BUILDINGS, check_palette, grass, rnd
from _civ import SHADE, block
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))   # (the space helpers' own HERE came in with the * import)

N = 64
SHED = dict(x=42, y=3, w=17, d=10, h=9)       # roof's top left, size, wall height


def in_field(x, y):
    """The field of red sand: most of the plot, ragged at its edges, clear of the shed in the top right corner."""
    j = (rnd(x // 2, y // 2, 'edge') % 3) - 1
    if not (2 + j <= x <= 60 + j and 13 + j <= y <= 61 + j): return False
    if x + j >= 33 and y + j <= 24: return False                      # the shed and its apron
    return True


def field(im):
    p = im.load()
    for y in range(N):
        for x in range(N):
            if not in_field(x, y): continue
            r = rnd(x, y, 'mars') % 100
            # red sand: dirt with specks of orange, sand and stone
            p[x, y] = ORANGE if r < 6 else SAND if r < 8 else DARK if r < 9 and x % 3 == 0 else DIRT
    # a dune across the lower left: ripples of sand
    for y in range(46, 60):
        for x in range(4, 24):
            d = ((x - 13) / 9.5) ** 2 + ((y - 53) / 6) ** 2
            if d < 1 and in_field(x, y) and (x + 2 * y) % 5 in (0, 1): p[x, y] = SAND


def tracks(im):
    """Two tread lines behind the rover, from the shed's door round the rocks to where it stands."""
    path = [(34, 25), (30, 28), (26, 31), (22, 33), (19, 36), (18, 39)]
    pts = []
    for (ax, ay), (bx, by) in zip(path, path[1:]):
        n = max(abs(bx - ax), abs(by - ay))
        for k in range(n):
            pts.append((round(ax + (bx - ax) * k / n), round(ay + (by - ay) * k / n)))
    for k, (x, y) in enumerate(pts):
        if k % 4 == 3: continue
        for dx, dy in ((-1, -2), (2, 1)):
            if in_field(x + dx, y + dy): im.putpixel((x + dx, y + dy), SAND)


def cone(im, x, y):
    """A traffic cone marking the course: orange, a white band, its shadow east."""
    im.putpixel((x, y - 2), ORANGE)
    im.putpixel((x, y - 1), WHITE); im.putpixel((x - 1, y - 1), ORANGE)
    im.putpixel((x - 1, y), ORANGE); im.putpixel((x, y), ORANGE); im.putpixel((x - 2, y), ORANGE)
    im.putpixel((x + 1, y), SHADE.get(im.getpixel((x + 1, y)), DARK))
    im.putpixel((x + 1, y - 1), SHADE.get(im.getpixel((x + 1, y - 1)), DARK))


def rock(im, cx, cy, rx, ry, seed):
    """A boulder lit from the upper left, its shadow to the lower right."""
    def inside(u, v): return ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 + ((rnd(u, v, seed) % 100) / 100 - 0.5) * 0.3 <= 1
    for v in range(cy - ry - 1, cy + ry + 3):
        for u in range(cx - rx - 1, cx + rx + 3):
            if inside(u, v):
                l = ((u - cx) / rx + (v - cy) / ry) / 2
                c = LIGHT if l < -0.45 else MID if l < 0.15 else DARK
                if not (inside(u + 1, v) and inside(u, v + 1)): c = BLACK if l > -0.2 else c
                im.putpixel((u, v), c)
            elif inside(u - 1, v - 1) or inside(u - 2, v - 1):
                c = im.getpixel((u, v))
                im.putpixel((u, v), SAND if c in (DIRT, ORANGE) else DARK)


def marked(im, x0, y0, n=8):
    """A tile marked to scan: a dotted yellow square painted on the sand."""
    for k in range(0, n, 2):
        for (x, y) in ((x0 + k, y0), (x0 + n - 1 - k, y0 + n - 1), (x0, y0 + n - 1 - k), (x0 + n - 1, y0 + k)):
            im.putpixel((x, y), YELLOW)


def flag(im, x, y):
    """The target flag on its pole, leaning up-right as every height does, its shadow east."""
    for k in range(9): im.putpixel((x + k // 4, y - k), WHITE if k % 2 == 0 else LIGHT)
    for (dx, dy) in ((1, -9), (2, -9), (3, -9), (4, -9), (2, -8), (3, -8), (4, -8), (2, -7), (3, -7)):
        im.putpixel((x + dx, y + dy), ORANGE)
    im.putpixel((x + 1, y + 1), SAND); im.putpixel((x + 2, y + 1), SAND)


def shed(im):
    s = SHED
    x, y, w, d, h = s['x'], s['y'], s['w'], s['d'], s['h']
    # its concrete apron, out to the field
    for yy in range(y + d - 1, 26):
        for xx in range(x - h - 4, N - 1):
            if not in_field(xx, yy): im.putpixel((xx, yy), MID if rnd(xx, yy, 'apron') % 11 else DARK)
    block(im, x, y, w, d, h, roof=LIGHT, west=WHITE, south=MID, sh=(3, 2))
    # a long window looking out over the field, the door at the west end of the south wall
    for u in range(5, w - 1):
        for v in (2, 3, 4):
            im.putpixel((x + u - v, y + d + v), BLACK if v == 2 else BLUE if (u + v) % 4 else WATER)
    for v in range(2, h):
        for u in (1, 2, 3):
            im.putpixel((x + u - v, y + d - 1 + v), DARK)
    # a dish on the roof, its bowl turned up-right at the sky, on a short post
    cx, cy = x + 11, y + 2
    for j, row in enumerate([' .ww', '.wll', 'wllm', 'lmmd', ' dd ', '  k ']):
        for i, k in enumerate(row):
            if k != ' ': im.putpixel((cx + i, cy + j), {'.': LIGHT, 'w': WHITE, 'l': LIGHT, 'm': MID, 'd': DARK, 'k': BLACK}[k])
    im.putpixel((cx + 3, cy + 6), MID)
    # an aerial with its red light
    for k in range(7): im.putpixel((x + 4 + k // 4, y + 3 - k), MID if k < 6 else RED)


def base():
    im = grass(4, 4, 'roveryard')
    field(im)
    tracks(im)
    marked(im, 40, 46)
    for (cx, cy, rx, ry, s) in ((29, 38, 3, 2, 'a'), (14, 24, 2, 2, 'b'), (50, 33, 3, 2, 'c'), (54, 52, 2, 2, 'd'), (30, 52, 2, 1, 'e')):
        rock(im, cx, cy, rx, ry, s)
    flag(im, 8, 30)
    for (x, y) in ((5, 17), (5, 60), (60, 60), (60, 28)): cone(im, x, y)
    shed(im)
    # the twin rover, facing east, on the field (its sprite is see-through round it)
    rover = Image.open(os.path.join(HERE, '..', 'moon', 'moon-rover.png')).convert('RGBA').crop((0, 0, 14, 10))
    put(im, rover, 13, 37)
    return im


def put(im, sprite, x0, y0):
    """A sprite on the ground: its see-through shadow darkens the ground under it, as the originals' shadows do."""
    for y in range(sprite.height):
        for x in range(sprite.width):
            c = sprite.getpixel((x, y))
            if c[3] == 255: im.putpixel((x0 + x, y0 + y), c[:3])
            elif c[3]: im.putpixel((x0 + x, y0 + y), SHADE.get(im.getpixel((x0 + x, y0 + y)), DARK))


def lights():
    """Opaque pixels are lights (the game gives them a halo), the rest a wash, as in art/nightlights."""
    s = SHED
    x, y, w, d = s['x'], s['y'], s['w'], s['d']
    lit = {}
    for u in range(5, w - 1):
        for v in (3, 4): lit[(x + u - v, y + d + v)] = WINDOW if (u * 3 + v) % 5 else WARM
    lit[(x + 1, y + d + 1)] = WARM                           # the lamp over the door
    for k, a in enumerate((90, 60, 35)):
        for dx in (-1, 0, 1): lit[(x - 8 + dx - k, y + d + 9 + k)] = (255, 214, 120, a)
    lit[(x + 5, y - 3)] = BEACON                             # the aerial's light
    return [lit]


if __name__ == '__main__':
    im = base()
    check_palette(im, 'roveryard')
    im.save(os.path.join(HERE, 'roveryard.png'))
    im.resize((N * 4, N * 4), Image.NEAREST).save(os.path.join(HERE, 'roveryard@4x.png'))
    im.save(os.path.join(BUILDINGS, 'roveryard.png'))
    night = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for (x, y), c in lights()[0].items(): night.putpixel((x, y), c)
    for d in (HERE, BUILDINGS): night.save(os.path.join(d, 'roveryard-night.png'))
    # beside the originals it has to fit in with
    others = ['observatory', 'helibase', 'moonrockmuseum']
    ims = [Image.open(os.path.join(BUILDINGS, f'{n}.png')).convert('RGBA') for n in others]
    comp = Image.new('RGBA', (N * 4 + 24, N), (0, 0, 0, 255))
    for k, o in enumerate([im.convert('RGBA')] + ims): comp.alpha_composite(o, (k * (N + 8), 0))
    comp.resize((comp.width * 4, comp.height * 4), Image.NEAREST).save(os.path.join(HERE, 'composite@4x.png'))
    print('wrote roveryard.png, roveryard-night.png, roveryard@4x.png, composite@4x.png')

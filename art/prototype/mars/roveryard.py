#!/usr/bin/env python3
"""The rover test yard (docs/mars-rover.md), 5x3: where a city practises for its Mars rover. A fenced field of red
sand with a few rocks, a dune, a marked tile and a flag, the worn tracks of the course the city's rover drives, and a
small control shed with a dish in the corner. The shed is cast as the originals' buildings are
(_civ.block: the lit west wall and the darker south wall slant down-left from the roof, shadows fall east); the
rover is not in the picture: the game drives the Mars rover's sprite (rover.py, upright as small craft are) round
COURSE over it (client/src/yardrover.ts), its middle where a 14x10 sprite's middle would be.

The lawn around it takes the biome's colours in the game (CustomDef.biomeArt). Night lights: the shed's windows and
a lamp over its door, and the aerial's light blinking (two frames).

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

W, H = 80, 48                                 # 5x3 tiles
SHED = dict(x=58, y=3, w=19, d=9, h=8)       # roof's top left, size, wall height
# The highest level its mayor has solved, painted on the roof by the game (client/src/yardnumber.ts): 3x5 digits in
# dark grey, centred on this spot (x the centre column, y the top row). Not part of the picture.
NUMBER = dict(x=63, y=5)
FONT = {'0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
        '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001',
        '8': '111101111101111', '9': '111101111001111'}


def number(im, n):
    """The roof's number as the game paints it (for the previews)."""
    s = str(n)
    x0 = NUMBER['x'] - (len(s) * 4 - 1) // 2
    for i, ch in enumerate(s):
        for k, bit in enumerate(FONT[ch]):
            if bit == '1': im.putpixel((x0 + i * 4 + k % 3, NUMBER['y'] + k // 3), DARK)


# The rover's course, driven round and round by the game (client/src/yardrover.ts COURSE, keep the two alike): the
# sprite's top left in the art's pixels, and how long it stands there (ms). Out of the shed's door, a drill on the marked
# tile, a slalom west between the rocks, a drill by the flag, back east along the top and in at the door.
COURSE = [(44, 19, 3000), (47, 25, 2500), (60, 33, 0), (48, 29, 0), (38, 34, 0), (28, 29, 0), (18, 34, 0),
          (11, 25, 2500), (22, 15, 0), (36, 15, 0)]
RW, RH = 14, 10                               # the box COURSE places (the Mars rover's 16x11 is one up-left of it)
FEET = (7, 8)                                 # where its wheels meet the ground, from its top left


def course_points():
    """Every pixel the rover's feet pass over, round the loop."""
    pts = []
    loop = COURSE + COURSE[:1]
    for (ax, ay, _), (bx, by, _) in zip(loop, loop[1:]):
        n = max(abs(bx - ax), abs(by - ay))
        for k in range(n):
            pts.append((round(ax + (bx - ax) * k / n) + FEET[0], round(ay + (by - ay) * k / n) + FEET[1]))
    return pts


def in_field(x, y):
    """The field of red sand: most of the plot, ragged at its edges, clear of the shed in the top right corner."""
    j = (rnd(x // 2, y // 2, 'edge') % 3) - 1
    if not (2 + j <= x <= 77 + j and 12 + j <= y <= 45 + j): return False
    if x + j >= 47 and y + j <= 22: return False                      # the shed and its apron
    return True


def field(im):
    p = im.load()
    for y in range(H):
        for x in range(W):
            if not in_field(x, y): continue
            r = rnd(x, y, 'mars') % 100
            # red sand: dirt with specks of sand and stone
            p[x, y] = SAND if r < 6 else DARK if r < 7 and x % 3 == 0 else DIRT
    # a dune across the lower left: ripples of sand
    for y in range(36, 47):
        for x in range(3, 28):
            d = ((x - 14) / 11) ** 2 + ((y - 42) / 4.5) ** 2
            if d < 1 and in_field(x, y) and (x + 2 * y) % 5 in (0, 1): p[x, y] = SAND


def tracks(im):
    """The course's worn tracks: two tread lines under the rover's wheels, broken here and there."""
    for k, (x, y) in enumerate(course_points()):
        if k % 5 == 4: continue
        for dx, dy in ((-3, -1), (2, 0)):
            if in_field(x + dx, y + dy) and im.getpixel((x + dx, y + dy)) == DIRT: im.putpixel((x + dx, y + dy), SAND)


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
    """A tile marked to drill: a dotted yellow square painted on the sand."""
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
        for xx in range(x - h - 4, W - 1):
            if not in_field(xx, yy): im.putpixel((xx, yy), LIGHT if rnd(xx, yy, 'apron') % 9 else MID)
    block(im, x, y, w, d, h, roof=LIGHT, west=WHITE, south=MID, sh=(3, 2))
    # a long window looking out over the field, the door at the west end of the south wall
    for u in range(5, w - 1):
        for v in (2, 3, 4):
            im.putpixel((x + u - v, y + d + v), BLACK if v == 2 else BLUE if (u + v) % 4 else WATER)
    for v in range(2, h):
        for u in (1, 2, 3):
            im.putpixel((x + u - v, y + d - 1 + v), DARK)
    # a dish on the roof, its bowl turned up-right at the sky, on a short post
    cx, cy = x + 12, y + 2
    for j, row in enumerate([' .ww', '.wll', 'wllm', 'lmmd', ' dd ', '  k ']):
        for i, k in enumerate(row):
            if k != ' ': im.putpixel((cx + i, cy + j), {'.': LIGHT, 'w': WHITE, 'l': LIGHT, 'm': MID, 'd': DARK, 'k': BLACK}[k])
    im.putpixel((cx + 3, cy + 6), MID)
    # an aerial with its red light, at the roof's east end (the west end is kept for the number: NUMBER)
    for k in range(7): im.putpixel((x + 17 + k // 4, y + 3 - k), MID if k < 6 else RED)


def base():
    im = grass(5, 3, 'roveryard')
    field(im)
    tracks(im)
    marked(im, 58, 31)
    for (cx, cy, rx, ry, s) in ((41, 30, 2, 2, 'a'), (29, 27, 2, 2, 'b'), (55, 43, 2, 1, 'c'), (35, 44, 2, 1, 'e')):
        rock(im, cx, cy, rx, ry, s)
    flag(im, 7, 30)
    for (x, y) in ((5, 15), (5, 44), (76, 44), (76, 25)): cone(im, x, y)
    shed(im)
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
    blink = dict(lit)
    blink[(x + 18, y - 3)] = BEACON                          # the aerial's light, on every other frame
    return [blink, lit]


if __name__ == '__main__':
    im = base()
    check_palette(im, 'roveryard')
    im.save(os.path.join(HERE, 'roveryard.png'))
    im.resize((W * 4, H * 4), Image.NEAREST).save(os.path.join(HERE, 'roveryard@4x.png'))
    im.save(os.path.join(BUILDINGS, 'roveryard.png'))
    frames = lights()
    night = Image.new('RGBA', (W * len(frames), H), (0, 0, 0, 0))
    for i, lit in enumerate(frames):
        for (x, y), c in lit.items(): night.putpixel((i * W + x, y), c)
    for d in (HERE, BUILDINGS): night.save(os.path.join(d, 'roveryard-night.png'))
    # beside the originals it has to fit in with
    others = ['observatory', 'helibase', 'moonrockmuseum']
    ims = [Image.open(os.path.join(BUILDINGS, f'{n}.png')).convert('RGBA') for n in others]
    shown = im.copy(); number(shown, 7)
    rover = Image.open(os.path.join(HERE, 'mars-rover.png')).convert('RGBA')
    put(shown, rover.crop((0, 0, 16, 11)), COURSE[1][0] - 1, COURSE[1][1] - 1)
    comp = Image.new('RGBA', (W + sum(o.width + 8 for o in ims), max([H] + [o.height for o in ims])), (0, 0, 0, 255))
    x = 0
    for o in [shown.convert('RGBA')] + ims:
        comp.alpha_composite(o, (x, comp.height - o.height)); x += o.width + 8
    comp.resize((comp.width * 4, comp.height * 4), Image.NEAREST).save(os.path.join(HERE, 'composite@4x.png'))
    print('wrote roveryard.png, roveryard-night.png, roveryard@4x.png, composite@4x.png')

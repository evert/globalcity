"""Review composites: a sample moon base on regolith (day and night) and the Moon rock museum among Earth buildings.

Run after moonbase.py and museum.py: python3 art/prototype/moon/composite.py
"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from PIL import Image
from pixlib import *  # noqa: F401,F403

T = 16
GW, GH = 26, 18                                    # the scene, in tiles
REG, SPECK, DARKREG = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74), (0x84, 0x81, 0x7b)


def h(x, y, s=0):
    return (x * 73856093 ^ y * 19349663 ^ s * 83492791) & 0xffff


def regolith():
    im = Image.new('RGBA', (GW * T, GH * T), REG + (255,))
    p = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if h(x, y, 1) % 37 == 0: p[x, y] = SPECK + (255,)
    # a few craters: a dark floor, a bright west rim, a dark east rim
    for (cx, cy, r) in [(380, 40, 14), (60, 250, 9), (300, 260, 6), (410, 200, 10), (30, 40, 5)]:
        for y in range(cy - r - 1, cy + r + 2):
            for x in range(cx - r - 1, cx + r + 2):
                d = math.hypot(x - cx, y - cy)
                if 0 <= x < im.width and 0 <= y < im.height:
                    if d < r - 1: p[x, y] = DARKREG + (255,)
                    elif d < r + 1: p[x, y] = ((0xcf, 0xcc, 0xc6) if x < cx else SPECK) + (255,)
    return im


def load(name):
    return Image.open(os.path.join(HERE, f'{name}.png')).convert('RGBA')


def night_of(name):
    path = os.path.join(HERE, f'{name}-night.png')
    return Image.open(path).convert('RGBA') if os.path.exists(path) else None


# the layout, in tiles (top-left of each footprint); tunnels join the modules' ports
BASE = [('moon_pad', 1, 1), ('moon_dish', 21, 2), ('moon_habitat', 8, 5), ('moon_control', 12, 5), ('moon_lab', 16, 5),
        ('moon_hydroponics', 7, 10), ('moon_lander', 12, 10), ('moon_garage', 15, 10), ('moon_icemine', 20, 10),
        ('moon_solar', 2, 8), ('moon_solar', 4, 8), ('moon_solar', 2, 10), ('moon_solar', 4, 10), ('moon_solar', 2, 12),
        ('moon_solar', 4, 12)]
TUNNEL = {(11, 6), (15, 6), (9, 8), (9, 9), (8, 9), (11, 10), (14, 10), (12, 9), (11, 9), (11, 11), (11, 12), (12, 12), (13, 12), (14, 12), (14, 11), (18, 10), (19, 10), (19, 11),
          (19, 6), (20, 6), (20, 5), (20, 4), (7, 6), (13, 9), (13, 8), (8, 12)}
PORTED = {'moon_habitat', 'moon_control', 'moon_lab', 'moon_hydroponics', 'moon_icemine', 'moon_dish', 'moon_garage'}
PORTS = {}                                     # (tile) -> the side it faces, for every port tile
for (n, x, y) in BASE:
    if n not in PORTED: continue
    w, hh = load(n).width // T, load(n).height // T
    cx, cy = x + (w - 1) // 2, y + (hh - 1) // 2
    PORTS[(cx, y - 1)] = 4; PORTS[(x + w, cy)] = 8; PORTS[(cx, y + hh)] = 1; PORTS[(x - 1, cy)] = 2
# the bit towards a neighbour if it's a tunnel, or a port facing this way
def link(a, b, bit):
    return bit if b in TUNNEL or PORTS.get(a) == bit else 0

track = load('moon_tunnel')
scene = regolith()
tiles = []
for (x, y) in TUNNEL:
    m = link((x, y), (x, y - 1), 1) | link((x, y), (x + 1, y), 2) | link((x, y), (x, y + 1), 4) | link((x, y), (x - 1, y), 8)
    tiles.append((y, -x, ('tunnel', m, x, y)))
for (n, x, y) in BASE:
    tiles.append((y, -x, ('b', n, x, y)))
for _, _, t in sorted(tiles):
    if t[0] == 'tunnel':
        _, m, x, y = t
        scene.alpha_composite(track.crop((m * T, 0, m * T + T, T)), (x * T, y * T))
    else:
        _, n, x, y = t
        scene.alpha_composite(load(n), (x * T, y * T))
scene.convert('RGB').resize((scene.width * 2, scene.height * 2), Image.NEAREST).save(os.path.join(HERE, 'composite@2x.png'))

# night: everything dimmed to a third, then the lights
dark = Image.eval(scene.convert('RGB'), lambda v: v * 30 // 100).convert('RGBA')
for (n, x, y) in BASE:
    ni = night_of(n)
    if ni:
        fw = load(n).width
        dark.alpha_composite(ni.crop((0, 0, fw, ni.height)), (x * T, y * T))
dark.convert('RGB').resize((dark.width * 2, dark.height * 2), Image.NEAREST).save(os.path.join(HERE, 'composite-night@2x.png'))

# the museum among some Earth buildings: next to the observatory and city hall, on dirt with a road
earth = Image.new('RGBA', (14 * T, 6 * T), DIRT + (255,))
p = earth.load()
for y in range(earth.height):
    for x in range(earth.width):
        if h(x, y, 3) % 29 == 0: p[x, y] = DARK + (255,)
for x in range(earth.width):
    for y in range(80, 96): p[x, y] = (MID if y in (80, 95) else DARK) + (255,)
B = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'buildings')
earth.alpha_composite(Image.open(os.path.join(B, 'observatory.png')).convert('RGBA'), (0, 16))
earth.alpha_composite(load('moonrockmuseum'), (5 * T, 0))
earth.alpha_composite(Image.open(os.path.join(B, 'university.png')).convert('RGBA').crop((0, 0, 64, 64)), (10 * T, 16))
earth.convert('RGB').resize((earth.width * 2, earth.height * 2), Image.NEAREST).save(os.path.join(HERE, 'museum-scene@2x.png'))
print('wrote composite@2x.png, composite-night@2x.png, museum-scene@2x.png')

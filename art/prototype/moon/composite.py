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


# the layout, in tiles (top-left of each footprint)
BASE = [('moon_pad', 1, 1), ('moon_dish', 20, 1), ('moon_habitat', 9, 6), ('moon_control', 13, 6), ('moon_lab', 17, 6),
        ('moon_hydroponics', 8, 11), ('moon_lander', 13, 11), ('moon_garage', 16, 11), ('moon_icemine', 21, 12),
        ('moon_solar1', 3, 8), ('moon_solar2', 5, 8), ('moon_solar3', 3, 10), ('moon_solar4', 5, 10),
        ('moon_solar1', 3, 12), ('moon_solar2', 5, 12)]
TRACK = set()
for x in range(5, 21): TRACK.add((x, 9))           # the main street, between the modules
for y in range(5, 14): TRACK.add((7, y))
for y in range(9, 12): TRACK.add((12, y)); TRACK.add((16, y))
for x in range(20, 24): TRACK.add((x, 11))
for y in range(4, 9): TRACK.add((20, y))
for x in range(5, 8): TRACK.add((x, 5))
TRACK -= {(x + dx, y + dy) for (n, x, y) in BASE for dx in range(4) for dy in range(4)
          if dx < load(n).width // T and dy < load(n).height // T}

track = load('moon_track')
scene = regolith()
for (x, y) in sorted(TRACK):
    m = ((x, y - 1) in TRACK) * 1 | ((x + 1, y) in TRACK) * 2 | ((x, y + 1) in TRACK) * 4 | ((x - 1, y) in TRACK) * 8
    scene.alpha_composite(track.crop((m * T, 0, m * T + T, T)), (x * T, y * T))
for (n, x, y) in sorted(BASE, key=lambda b: (b[2], -b[1])):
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

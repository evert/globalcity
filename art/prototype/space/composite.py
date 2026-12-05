"""City-block check for the space-age landmarks: the tidal plant on the coast and the spaceport (rocket on its pad)
beside original Micropolis buildings (airport, coal plant, hospital, church, homes, shops, industry) on a road grid,
by day and by night.

Run after tidal.py and spaceport.py: python3 art/prototype/space/composite.py
  -> composite.png (1x), composite@2x.png, composite-night@2x.png
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets')
sheet = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles.png')).convert('RGBA')
nsheet = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles-night.png')).convert('RGBA')
B = os.path.join(ASSETS, 'buildings')
T = 16


def tile(i, s=sheet):
    return s.crop(((i % 16) * T, (i // 16) * T, (i % 16) * T + T, (i // 16) * T + T))


ROAD_TABLE = [66, 67, 66, 68, 67, 67, 69, 73, 66, 71, 66, 72, 70, 75, 74, 76]
W, H = 31, 21
grid = [['dirt'] * W for _ in range(H)]
for y in range(H):
    for x in range(4): grid[y][x] = 'water'
for x in range(4, W): grid[6][x] = 'road'; grid[16][x] = 'road'
for y in range(6, H): grid[y][11] = 'road'; grid[y][20] = 'road'

day = Image.new('RGBA', (W * T, H * T))
night = Image.new('RGBA', (W * T, H * T), (0, 0, 0, 0))
for y in range(H):
    for x in range(W):
        g = grid[y][x]
        if g == 'water': t = 2
        elif g == 'road':
            r = lambda a, b: 0 <= a < W and 0 <= b < H and grid[b][a] == 'road'
            t = ROAD_TABLE[(1 if r(x, y - 1) else 0) | (2 if r(x + 1, y) else 0) | (4 if r(x, y + 1) else 0) | (8 if r(x - 1, y) else 0)]
        else: t = 0
        day.paste(tile(t), (x * T, y * T))


def original(base, size, x, y):
    for dy in range(size):
        for dx in range(size):
            day.paste(tile(base + dy * size + dx), ((x + dx) * T, (y + dy) * T))
            if base + dy * size + dx < nsheet.height // T * 16:
                night.paste(tile(base + dy * size + dx, nsheet), ((x + dx) * T, (y + dy) * T))


def custom(name, x, y, w, h, nframe=0):
    im = Image.open(os.path.join(B, f'{name}.png')).convert('RGBA')
    day.alpha_composite(im, (x * T, y * T))
    n = Image.open(os.path.join(B, f'{name}-night.png')).convert('RGBA')
    fw = w * T
    night.alpha_composite(n.crop((nframe * fw, 0, nframe * fw + fw, h * T)), (x * T, y * T))


# row 1: the tidal plant on the coast, hospital, church, homes and shops, the coal plant
custom('tidal', 4, 1, 4, 3)
original(405, 3, 8, 1)                     # hospital
original(414, 3, 11, 1)                    # church
original(265 + 9 * 10 - 4, 3, 14, 1)       # homes
original(436 + 9 * 13 - 4, 3, 17, 1)       # shops
original(745, 4, 21, 1)                    # coal plant
original(436 + 9 * 8 - 4, 3, 25, 1)
original(265 + 9 * 15 - 4, 3, 28, 1)
# row 2: the airport, the spaceport (with its rocket), industry
original(709, 6, 4, 8)                     # airport
original(265 + 9 * 6 - 4, 3, 4, 14 - 1)
custom('spaceport', 12, 8, 8, 8)
original(625 - 4, 3, 21, 7); original(625 + 9 * 7 - 4, 3, 24, 7); original(436 + 9 * 19 - 4, 3, 27, 7)
original(811, 4, 21, 11)                   # nuclear
original(405, 3, 25, 11); original(414, 3, 28, 11)
for k, x in enumerate(range(4, 31, 3)):
    if x + 3 <= W and x != 10 and x != 19:
        original([265 + 9 * 15 - 4, 436 + 9 * 13 - 4, 621, 265 + 9 * 6 - 4][k % 4], 3, x, 17)
# the rocket on the pad: base (19, 44) of each 64x64 frame on (80, 96) of the spaceport
rocket = Image.open(os.path.join(B, 'rocket.png')).convert('RGBA')
day.alpha_composite(rocket.crop((0, 0, 64, 68)), (12 * T + 80 - 19, 8 * T + 96 - 44))

day = day.convert('RGB')
day.save(os.path.join(HERE, 'composite.png'))
day.resize((day.width * 2, day.height * 2), Image.NEAREST).save(os.path.join(HERE, 'composite@2x.png'))
# night: the day image dimmed and blued, then the lights
dark = Image.eval(day, lambda v: int(v * 0.28)).convert('RGBA')
tint = Image.new('RGBA', dark.size, (10, 16, 48, 70))
dark.alpha_composite(tint)
dark.alpha_composite(night)
dark = dark.convert('RGB')
dark.resize((dark.width * 2, dark.height * 2), Image.NEAREST).save(os.path.join(HERE, 'composite-night@2x.png'))
print('wrote composite.png, composite@2x.png, composite-night@2x.png', day.size)

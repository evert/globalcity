"""Grand Central (6x3 tiles, its bottom row the track): a stone hall with three arched windows and a clock under a copper
roof, a wing either side, and the platform along the track. Eight frames: people on the platform, and the flags.

  python3 art/prototype/civic/grandcentral.py   -> client/public/assets/buildings/grandcentral.png and -night.png,
      and grandcentral_preview.png here
"""
import os
import random
import sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from voxels import Scene, shade  # noqa: E402

OUT = os.path.join(HERE, '../../../client/public/assets/buildings')
W, H, FRAMES = 96, 48, 8

K = (0, 0, 0)
DK = (63, 63, 63)
GR = (127, 127, 127)
LG = (191, 191, 191)
WH = (255, 255, 255)
STONE = (250, 240, 214)
COPPER = (86, 168, 142)
SLATE = (112, 118, 130)
GLASS = (62, 88, 190)
SKY = (120, 150, 236)
YEL = (255, 214, 60)
RED = (200, 40, 34)
BLUE = (0, 0, 230)
ORANGE = (230, 126, 34)
GREEN = (0, 127, 0)
PAVE = (142, 140, 146)
JOINT = (128, 126, 132)
SHADE = (84, 82, 90)

FRONT = 25  # the ground line of the facades (their last row)
HALL_X, HALL_W, HALL_D, HALL_H = 27, 36, 10, 11
WING_D, WING_H = 8, 7


def ground(track):
    im = Image.new('RGBA', (W, H), PAVE + (255,))
    px = im.load()
    for y in range(4, 26):
        for x in range(W):
            if (x + (y // 4 % 2) * 4) % 8 == 0 or y % 4 == 0:
                px[x, y] = JOINT + (255,)
    # the street behind, its kerb and centre line
    for y in range(4):
        for x in range(W):
            px[x, y] = (LG if y == 3 else GR if y != 1 or x % 6 > 2 else LG) + (255,)
    # the platform: pale, its edge marked
    for y in range(27, 32):
        for x in range(W):
            px[x, y] = (LG if y < 30 else YEL if y == 30 else DK) + (255,)
    for x in range(W):
        px[x, 26] = SHADE + (255,)
    im.paste(Image.new('RGBA', (W, 16)), (0, 32))
    im.paste(track, (0, 32))
    return im


def arch(i, k, w, h):
    """Is (i, k) in an arched opening w wide and h high?"""
    if not (0 <= i < w and 0 <= k < h):
        return False
    return not (k == h - 1 and (i < 1 or i >= w - 1) or (w > 5 and k == h - 1 and i in (1, w - 2)) or (w > 5 and k == h - 2 and i in (0, w - 1)))


def hall_wall(i, j, k):
    if k == HALL_H - 1:
        return WH  # the cornice
    if j == HALL_D - 1:
        # three arched windows between pillars
        b = (i - 3) % 10
        if 3 <= i < 33 and arch(b - 1, k - 1, 8, 8):
            return SKY if (b - 1) in (3, 4) else GLASS
        return STONE
    return STONE


def wing_wall(w):
    def c(i, j, k):
        if k == WING_H - 1:
            return WH
        if j == WING_D - 1 and arch((i - 2) % 5, k - 1, 3, 4) and 2 <= i < w - 1:
            return GLASS
        return STONE

    return c


def station():
    s = Scene(south=0.88, west=0.74)
    for x, w in ((2, 25), (HALL_X + HALL_W, 23)):
        s.box(x, FRONT - WING_D, 0, w, WING_D, WING_H, wing_wall(w))
        # a low slate roof, its skylight
        s.box(x + 1, FRONT - WING_D + 1, WING_H, w - 2, WING_D - 2, 1, lambda i, j, k: SKY if j in (2, 3) and i % 5 not in (0, 4) else SLATE)
    s.box(HALL_X, FRONT - HALL_D, 0, HALL_W, HALL_D, HALL_H, hall_wall)
    # the copper roof: up from both long sides, ribbed
    for step in range(4):
        n = HALL_D - 2 - 2 * step

        def roof(i, j, k, n=n, step=step):
            c = COPPER if j < n / 2 else shade(COPPER, 0.8)
            return shade(c, 0.86) if i % 4 == 0 and step < 3 else shade(COPPER, 1.2) if step == 3 else c

        s.box(HALL_X + 1 + step // 2, FRONT - HALL_D + 1 + step, HALL_H + step, HALL_W - 2 - 2 * (step // 2), n, 1, roof)
    return s


CLOCK = ['.WWWW.', 'WWKWWW', 'WWKKKW', 'WWWWWW', '.WWWW.']


def dress(im, night=False):
    """The clock over the middle window, on its pediment."""
    px = im.load()
    x0, y0 = HALL_X + HALL_W // 2 - 4 + HALL_H, FRONT - HALL_H - 6
    if not night:
        for j in range(7):
            for i in range(-1, 9):
                if j == 0 and i in (-1, 8):
                    continue
                px[x0 + i, y0 + j] = ((WH if j == 0 else STONE) if i < 8 else shade(STONE, 0.6)) + (255,)
    for j, row in enumerate(CLOCK):
        for i, ch in enumerate(row):
            if ch != '.':
                px[x0 + 1 + i, y0 + 1 + j] = ((255, 236, 170) if night and ch == 'W' else WH if ch == 'W' else K) + (255,)


FLAG = [((0, 0), (1, 0), (2, 0), (3, 1)), ((0, 0), (1, 0), (2, 1), (3, 1)), ((0, 0), (1, 1), (2, 1), (3, 0)), ((0, 0), (1, 1), (2, 0), (3, 0))]


def flags(im, f):
    px = im.load()
    for n, (x, y) in enumerate(((HALL_X + 1, FRONT - HALL_D + 2), (HALL_X + HALL_W - 3, FRONT - HALL_D + 2))):
        for z in range(HALL_H, HALL_H + 6):
            if 0 <= y - z < H and x + z < W:
                px[x + z, y - z] = WH + (255,)
        tx, ty = x + HALL_H + 6, y - HALL_H - 5
        for i, dy in FLAG[(f + n) % 4]:
            for r in (0, 1):
                if 0 <= ty + dy + r < H and tx + i < W:
                    px[tx + i, ty + dy + r] = (RED if n == 0 else BLUE) + (255,)


def people(im, f):
    """Two pixels each: a head, and a coat. Some wait, some walk along the platform."""
    px = im.load()
    rnd = random.Random(5)
    coats = [RED, BLUE, ORANGE, GREEN, DK, (150, 60, 150)]
    for n in range(15):
        x, y, walk = rnd.randrange(3, W - 3), rnd.choice((28, 28, 29)), rnd.choice((0, 0, 0, 1, -1))
        x = (x + walk * min(f, FRAMES - f)) % W  # (there and back: the frames go round)
        px[x, y - 1] = (232, 184, 140, 255)
        px[x, y] = coats[n % len(coats)] + (255,)


def lamps(im, night=False):
    px = im.load()
    for x in (8, 26, 68, 86):
        if not night:
            for z in range(5):
                px[x + z, 29 - z] = DK + (255,)
            px[x + 5, 24] = WH + (255,)
            px[x + 4, 24] = WH + (255,)
        else:
            for r, a in ((4, 40), (2, 80)):
                for i in range(-r, r + 1):
                    for j in range(-r, r + 1):
                        if i * i + j * j <= r * r + 1 and 0 <= x + 5 + i < W:
                            px[x + 5 + i, 25 + j] = (255, 214, 120, a)
            px[x + 4, 24] = px[x + 5, 24] = (255, 240, 190, 255)


def taxi(im, x, c=YEL):
    px = im.load()
    for i in range(5):
        for j, q in enumerate((c if i not in (1, 3) else K, c)):
            if 0 <= x + i < W:
                px[x + i, j] = q + (255,)


def frame(track, f):
    im = ground(track)
    for i, c in ((4, YEL), (11, YEL), (72, RED)):
        taxi(im, i, c)
    taxi(im, 84, YEL)
    s = station()
    s.shadow(im, SHADE, (PAVE, JOINT))
    s.paint(im)
    dress(im)
    flags(im, f)
    people(im, f)
    lamps(im)
    return im


def night_image():
    im = Image.new('RGBA', (W, H))
    px = im.load()
    s = station()
    # the windows, where they show
    day = Image.new('RGBA', (W, H))
    s.v = {p: ((1, 2, 3) if c in (GLASS, SKY) and p[2] < WING_H + (HALL_H if HALL_X <= p[0] < HALL_X + HALL_W else 0) else (9, 9, 9)) for p, c in s.v.items()}
    s.south = s.west = 1
    s.paint(day)
    d = day.load()
    for y in range(H):
        for x in range(W):
            if d[x, y][:3] == (1, 2, 3):
                hall = HALL_X <= x - (FRONT - 1 - y) < HALL_X + HALL_W
                px[x, y] = ((255, 224, 140) if hall else (255, 206, 110)) + (255 if hall else 230,)
    dress(im, True)
    lamps(im, True)
    return im


# the track: the rail tile (HRAIL + 2: shared/src/tiles.ts LHRAIL)
sheet = Image.open(os.path.join(OUT, '../micropolis/tiles.png')).convert('RGBA')
COLS, LHRAIL = sheet.width // 16, 226
tile = sheet.crop((LHRAIL % COLS * 16, LHRAIL // COLS * 16, LHRAIL % COLS * 16 + 16, LHRAIL // COLS * 16 + 16))
track = Image.new('RGBA', (W, 16))
for i in range(6):
    track.paste(tile, (i * 16, 0))
# (its bare ground left out: the map's own rail lies under it, in the colours of the land there)
soil = max(track.getcolors(), key=lambda c: c[0] if c[1][:3] == (204, 127, 102) else 0)[1]
track.putdata([(0, 0, 0, 0) if p == soil else p for p in track.getdata()])
src = os.path.join(OUT, 'grandcentral.png')
strip = Image.new('RGBA', (W * FRAMES, H))
for f in range(FRAMES):
    strip.paste(frame(track, f), (f * W, 0))
strip.save(src, optimize=True)
n = night_image()
n.save(os.path.join(OUT, 'grandcentral-night.png'), optimize=True)

S = 8
prev = Image.new('RGBA', (W * S + 16, (H * S + 8) * 2), (204, 127, 102, 255))
prev.paste(strip.crop((0, 0, W, H)).resize((W * S, H * S), 0), (8, 8))
dark = strip.crop((W, 0, 2 * W, H))
dark = Image.blend(dark, Image.new('RGBA', dark.size, (20, 20, 60, 255)), 0.45)
dark.alpha_composite(n)
prev.paste(dark.resize((W * S, H * S), 0), (8, H * S + 12))
prev.save(os.path.join(HERE, 'grandcentral_preview.png'))

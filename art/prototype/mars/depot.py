#!/usr/bin/env python3
"""The repair depot (docs/mars-rover.md, Phase 3), 4x4: a city's reward for its Mars rover's drive, whose robot crews
drive out after a disaster and lay again the roads, rail and power lines it knocked down, and later rebuild zones.

A long hall with two bay doors on its south wall, cast as the originals' buildings are (_civ.block: the lit west wall and
the darker south wall slant down-left from the roof, shadows fall east), a concrete yard in front of it open to the
south edge, two bays marked in yellow where the crews park (the game draws them there while they are home:
client/src/crews.ts, BAYS below), and what they lay: a stack of rails, a cable drum, road slabs and cones. An aerial on
the roof with a light. The lawn round it takes the biome's colours in the game (CustomDef.biomeArt).

The crews (crew.png): small robots on tracks with a crane arm, upright as small craft are (seen slightly from above),
two frames a way they face, east then west: driving, and working (the arm down, the game adds the sparks).

Night lights: the hall's windows, a lamp over each bay, the aerial's light blinking (two frames).

Writes depot.png, depot-night.png, crew.png (and @4x previews, a composite beside the originals) here and to
client/public/assets/buildings.
Run: python3 art/prototype/mars/depot.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'space'))
from _space import *  # noqa: F401,F403
from _space import BUILDINGS, check_palette, grass, rnd
from _civ import SHADE, block
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))   # (the space helpers' own HERE came in with the * import)

W, H = 64, 64                                 # 4x4 tiles
HALL = dict(x=24, y=4, w=37, d=17, h=13)     # roof's top left, size, wall height
DOORS = (3, 16)                               # the bay doors along the south wall (u of their west edge), 9 wide
DOOR_W, DOOR_H = 9, 8
# Where each crew parks in front of its door: its sprite's top left (CREW_W x CREW_H), in the art's pixels. Keep as
# client/src/crews.ts BAYS.
CREW_W, CREW_H = 11, 9
BAYS = [(12, 37), (25, 37)]


def yard(im):
    """The concrete yard in front of the hall, out to the south edge, a little worn."""
    p = im.load()
    for y in range(28, H):
        for x in range(2, W - 2):
            r = rnd(x, y, 'yard') % 100
            p[x, y] = MID if r < 4 else LIGHT
    # its edge: a kerb on the east and west
    for y in range(28, H):
        p[2, y] = MID
        p[W - 3, y] = MID


def bays(im):
    """The two bays the crews park in: yellow lines on the concrete, open to the south."""
    for (bx, by) in BAYS:
        x0, y0, x1, y1 = bx - 2, by - 2, bx + CREW_W + 1, by + CREW_H + 3
        for x in range(x0, x1 + 1): im.putpixel((x, y0), YELLOW)
        for y in range(y0, y1 + 1):
            im.putpixel((x0, y), YELLOW)
            im.putpixel((x1, y), YELLOW)


def hall(im):
    s = HALL
    x, y, w, d, h = s['x'], s['y'], s['w'], s['d'], s['h']
    block(im, x, y, w, d, h, roof=MID, west=WHITE, south=LIGHT, sh=(3, 2))
    # skylights along the roof, a yellow and black band at its south edge
    for k in range(4, w - 3, 6):
        for i in range(3):
            for j in range(2, 7): im.putpixel((x + k + i, y + j), WHITE if j == 2 else LIGHT)
    for i in range(1, w - 1): im.putpixel((x + i, y + d - 2), YELLOW if (i // 2) % 2 else BLACK)
    # the bay doors: open, dark inside, a shutter rolled up at their top, a yellow and black post each side
    for u0 in DOORS:
        for v in range(h - DOOR_H, h):
            for u in range(u0, u0 + DOOR_W):
                px_ = (x + u - v, y + d + v)
                im.putpixel(px_, DARK if v == h - DOOR_H else BLACK if (u + v) % 7 else DARK)
            for u in (u0 - 1, u0 + DOOR_W):
                im.putpixel((x + u - v, y + d + v), YELLOW if v % 2 else BLACK)
        for u in range(u0, u0 + DOOR_W): im.putpixel((x + u - (h - DOOR_H - 1), y + d + h - DOOR_H - 1), MID)
    # the office's windows at the east end
    for u in range(29, w - 2):
        for v in (3, 4):
            im.putpixel((x + u - v, y + d + v), BLUE if (u + v) % 3 else WATER)
    # windows down the west wall
    for k in range(3, d - 2, 4):
        for v in (3, 4, 5):
            im.putpixel((x - v + 1, y + k + v), BLUE)
    # an aerial at the roof's east end, its red light on top
    for k in range(8): im.putpixel((x + w - 4 + k // 4, y + 3 - k), MID if k < 7 else RED)


def rails(im, x0, y0):
    """A stack of rails: long bars, lit on top, each row a step back up-right."""
    for row in range(3):
        for n in range(3):
            yy = y0 - row * 2 + n * 2
            xx = x0 + row
            for i in range(13):
                im.putpixel((xx + i, yy), WHITE if n == 0 and row == 2 else LIGHT)
                im.putpixel((xx + i, yy + 1), DARK)
    for i in range(3): im.putpixel((x0 + 13 + i, y0 + 5 - i), SAND)


def drum(im, cx, cy):
    """A cable drum standing on its side: an orange flange, the black cable wound on it, its shadow east."""
    for j in range(-4, 5):
        for i in range(-3, 4):
            if i * i / 9 + j * j / 16 <= 1:
                im.putpixel((cx + i, cy + j), ORANGE if abs(i) >= 2 or abs(j) >= 3 else BLACK)
    for j in range(-3, 4): im.putpixel((cx + 4, cy + j), DARK)
    im.putpixel((cx, cy), DARK)
    for j in range(-2, 5): im.putpixel((cx + 5, cy + j), SHADE.get(im.getpixel((cx + 5, cy + j)), DARK))


def slabs(im, x0, y0):
    """Road slabs stacked flat: dark asphalt with the lines painted on, their edges lit."""
    for k in range(3):
        y = y0 - k * 2
        x = x0 + k
        for i in range(10):
            for j in range(3): im.putpixel((x + i, y + j), DARK)
            im.putpixel((x + i, y), MID)
        for i in (3, 4, 6, 7): im.putpixel((x + i, y + 1), YELLOW if k == 2 else DARK)
        for j in range(3): im.putpixel((x + 10, y + j), BLACK)


def cone(im, x, y):
    """A traffic cone: orange, a white band, its shadow east."""
    im.putpixel((x, y - 2), ORANGE)
    im.putpixel((x, y - 1), WHITE); im.putpixel((x - 1, y - 1), ORANGE)
    im.putpixel((x - 1, y), ORANGE); im.putpixel((x, y), ORANGE); im.putpixel((x - 2, y), ORANGE)
    im.putpixel((x + 1, y), SHADE.get(im.getpixel((x + 1, y)), DARK))


def base():
    im = grass(4, 4, 'depot')
    yard(im)
    hall(im)
    bays(im)
    rails(im, 43, 47)
    drum(im, 54, 57)
    slabs(im, 5, 56)
    for (x, y) in ((41, 59), (59, 40), (6, 34)): cone(im, x, y)
    return im


# --- the crews -----------------------------------------------------------------------------------------------------------

# A crew facing east (the west one is its mirror): yellow body, orange arm, dark tracks; '.' none, 's' shadow.
CREW_EAST = [
    '.....KK....',
    '.....KW....',
    '.O...Y.....',
    '.OOYYYYYY..',
    '...YYYYYYY.',
    '...ODDDDOD.',
    '.KkkkkkkkK.',
    '.KDDDDDDDKs',
    '..KKKKKKKss',
]
# working: the camera down, the arm down in front, its tool at the ground (the game adds the sparks)
CREW_WORK = [
    '...........',
    '......KK...',
    '......KW...',
    '...YYYYYY..',
    '...YYYYYYYO',
    '...ODDDDODO',
    '.KkkkkkkkKO',
    '.KDDDDDDDKO',
    '..KKKKKKKss',
]
CREW_COL = {'O': ORANGE, 'Y': YELLOW, 'W': WHITE, 'D': DARK, 'K': BLACK, 'k': MID, 's': None}


def crew_frame(rows, west):
    im = Image.new('RGBA', (CREW_W, CREW_H), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, k in enumerate(row):
            if k == '.': continue
            c = CREW_COL[k]
            xx = CREW_W - 1 - x if west else x
            im.putpixel((xx, y), (0, 0, 0, 80) if c is None else c + (255,))
    return im


def crews():
    """The sheet: east, west, east working, west working."""
    sheet = Image.new('RGBA', (CREW_W * 4, CREW_H), (0, 0, 0, 0))
    for i, (rows, west) in enumerate(((CREW_EAST, False), (CREW_EAST, True), (CREW_WORK, False), (CREW_WORK, True))):
        sheet.alpha_composite(crew_frame(rows, west), (i * CREW_W, 0))
    return sheet


def put(im, sprite, x0, y0):
    """A sprite on the ground: its see-through shadow darkens the ground under it, as the originals' shadows do."""
    for y in range(sprite.height):
        for x in range(sprite.width):
            c = sprite.getpixel((x, y))
            if c[3] == 255: im.putpixel((x0 + x, y0 + y), c[:3])
            elif c[3]: im.putpixel((x0 + x, y0 + y), SHADE.get(im.getpixel((x0 + x, y0 + y)), DARK))


def lights():
    """Opaque pixels are lights (the game gives them a halo), the rest a wash, as in art/nightlights."""
    s = HALL
    x, y, w, d, h = s['x'], s['y'], s['w'], s['d'], s['h']
    lit = {}
    for u in range(29, w - 2):
        for v in (3, 4): lit[(x + u - v, y + d + v)] = WINDOW if (u + v) % 3 else WARM
    for u0 in DOORS:
        lit[(x + u0 + 4 - (h - DOOR_H - 2), y + d + h - DOOR_H - 2)] = WARM          # a lamp over each bay
        for k, a in enumerate((80, 50, 30)):                                       # its light on the concrete
            for du in range(-2, 3): lit[(x + u0 + 4 - h + du - k, y + d + h + 1 + k)] = (255, 214, 120, a)
    blink = dict(lit)
    blink[(x + w - 2, y - 4)] = BEACON
    return [blink, lit]


if __name__ == '__main__':
    im = base()
    check_palette(im, 'depot')
    im.save(os.path.join(HERE, 'depot.png'))
    im.resize((W * 4, H * 4), Image.NEAREST).save(os.path.join(HERE, 'depot@4x.png'))
    im.save(os.path.join(BUILDINGS, 'depot.png'))
    frames = lights()
    night = Image.new('RGBA', (W * len(frames), H), (0, 0, 0, 0))
    for i, lit in enumerate(frames):
        for (x, y), c in lit.items(): night.putpixel((i * W + x, y), c)
    for dd in (HERE, BUILDINGS): night.save(os.path.join(dd, 'depot-night.png'))
    sheet = crews()
    for dd in (HERE, BUILDINGS): sheet.save(os.path.join(dd, 'crew.png'))
    sheet.resize((sheet.width * 8, sheet.height * 8), Image.NEAREST).save(os.path.join(HERE, 'crew@8x.png'))
    # beside the originals it has to fit in with, its crews home
    shown = im.copy()
    for (bx, by) in BAYS: put(shown, sheet.crop((0, 0, CREW_W, CREW_H)), bx, by)
    others = ['helibase', 'roveryard', 'observatory']
    ims = [Image.open(os.path.join(BUILDINGS, f'{n}.png')).convert('RGBA') for n in others]
    comp = Image.new('RGBA', (W + sum(o.width + 8 for o in ims), max([H] + [o.height for o in ims])), (0, 0, 0, 255))
    x = 0
    for o in [shown.convert('RGBA')] + ims:
        comp.alpha_composite(o, (x, comp.height - o.height)); x += o.width + 8
    comp.resize((comp.width * 4, comp.height * 4), Image.NEAREST).save(os.path.join(HERE, 'depot-composite@4x.png'))
    print('wrote depot.png, depot-night.png, crew.png, depot@4x.png, depot-composite@4x.png')

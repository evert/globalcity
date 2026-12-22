#!/usr/bin/env python3
"""Mars mission control (6x4), on the Earth: the reward of the Mars base milestone. A long, modern control hall with a
glass front under a Mars-red band, a red Mars disc on its roof, and a big tracking dish on its own pad beside it, east;
a paved plaza in front with flags, trees and paths, on a lawn (the biome's colours in the game: CustomDef.biomeArt).

Oblique view as in the originals (_civ.block, skew 1): the roof sits up-right of the footprint, the lit west wall and
the darker south wall slant down-left from it, shadows fall east. The dish's pedestal, an upright part, leans up-right
with it. Drawn north first, east to west along a row (the dish, then the hall); blocks touch, none overlap.

Night: the glass front and the west windows lit, the roof disc floodlit, two plaza lamps, and a red beacon on the
dish's feed that blinks (two frames).

Writes missioncontrol.png, missioncontrol-night.png (and @4x previews) here and to client/public/assets/buildings,
and a review sheet beside the Moon rock museum, the hospital, the coal plant and a church (1x and 4x, day and night):
missioncontrol-sheet.png here.
Run: python3 art/prototype/mars/missioncontrol.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'space'))
from _space import *  # noqa: F401,F403
from _space import BUILDINGS, check_palette, rnd, WINDOW, WARM, FLOOD, BEACON
from _civ import block, shade_mask, shade_poly, shade_rect, south_px, west_px, tree, flag
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))   # (the space helpers' own HERE came in with the * import)

W, H = 96, 64                                   # 6x4 tiles
HALL = dict(x=27, y=7, w=38, d=16, h=11)        # roof's top left, size, wall height
DISH = dict(cx=81, cy=16, rx=12, ry=8)          # the bowl's rim (an ellipse)
UP = 9                                          # how high the bowl stands: its pedestal runs down-left to the ground


def lawn():
    im = dirt(6, 4, 'missioncontrol', True)
    rect(im, 2, 2, W - 3, H - 3, GRASS)
    for y in range(H):
        for x in range(W):
            if rnd(x, y, 'mclawn') % 23 == 0 and im.getpixel((x, y)) == GRASS: px(im, x, y, FOREST)
    return im


def plaza(im):
    """The plaza in front of the hall, a walk in from the south; the dish's pad meets it on the east."""
    x0, y0, x1, y1 = 8, 40, 66, 54
    rect(im, x0, y0, x1, y1, LIGHT)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if (x % 6 == 2 or y % 6 == 4) and rnd(x, y, 'mcpv') % 3 == 0: px(im, x, y, MID)
    line(im, [(x0, y0), (x1, y0)], WHITE)
    rect(im, 32, y1, 38, H - 1, LIGHT)                    # the walk in from the south
    line(im, [(32, y1), (32, H - 1)], WHITE)
    # the dish's pad: concrete under it, a fence round it
    rect(im, 62, 25, 90, 41, LIGHT)
    rect(im, 62, 25, 90, 41, None, MID)
    for x in range(72, 93, 2): px(im, x, 44, DARK)
    for y in range(26, 45, 2): px(im, 92, y, DARK)


def dish_pixels():
    """The bowl, tilted up to the south-west sky (its open face to the viewer): a white rim, its inside lit on the
    far (east) side and shaded on the near one, its back a dark crescent showing below the rim on the south-west, the
    feed on three struts over its middle."""
    d = DISH
    cx, cy, rx, ry = d['cx'], d['cy'], d['rx'], d['ry']
    out = {}
    inside = lambda x, y, ox=0, oy=0, g=0.5: ((x - cx - ox) / (rx + g)) ** 2 + ((y - cy - oy) / (ry + g)) ** 2 <= 1
    # the back first: the rim's ellipse moved down-left, dark, a mid edge
    for y in range(cy - ry, cy + ry + 5):
        for x in range(cx - rx - 4, cx + rx + 1):
            if inside(x, y, -3, 3): out[(x, y)] = DARK if inside(x, y, -2, 2) else MID
    for y in range(cy - ry, cy + ry + 1):
        for x in range(cx - rx, cx + rx + 1):
            if not inside(x, y): continue
            if not inside(x, y, g=-1.2): out[(x, y)] = WHITE if (x - cx) / rx - (y - cy) / ry > -1.1 else LIGHT  # the rim
            else:
                k = (x - cx) / rx - (y - cy) / ry
                out[(x, y)] = LIGHT if k > 0.2 else MID if k > -0.7 else DARK
    # the feed: three struts from the rim to a box over the middle
    tip = (cx - 1, cy - 1)
    for (x0, y0) in [(cx - rx + 2, cy + 4), (cx + 2, cy - ry + 1), (cx + rx - 2, cy + 4)]:
        for t in range(1, 8):
            x, y = round(x0 + (tip[0] - x0) * t / 8), round(y0 + (tip[1] - y0) * t / 8)
            out[(x, y)] = BLACK
    out[tip] = WHITE; out[(tip[0] + 1, tip[1])] = LIGHT; out[(tip[0], tip[1] + 1)] = DARK; out[(tip[0] + 1, tip[1] + 1)] = BLACK
    return out, tip


def dish(im):
    """The pedestal under the bowl, an upright block: it runs down-left from the bowl to its foot on the pad, as
    heights do; the bowl's shadow falls east-south-east; then the bowl."""
    d = DISH
    bowl, tip = dish_pixels()
    m = Image.new('L', im.size, 0)
    for (x, y) in bowl:
        X, Y = x + 3, y + UP + 2
        if 0 <= X < W - 1 and 0 <= Y < H - 1: m.putpixel((X, Y), 255)
    shade_mask(im, m)
    # the pedestal: its roof under the bowl's middle, its walls down to the pad; a dark plinth at its foot
    px0, py0 = d['cx'] - 4, d['cy'] + 4
    block(im, px0, py0, 6, 4, UP, roof=LIGHT, west=WHITE, south=MID, sh=(3, 2))
    for (x, y), c in bowl.items():
        if 0 <= x < W and 0 <= y < H: px(im, x, y, c)
    return tip


def hall(im):
    """The control hall: a white box, a glass front under a red band, dark roof lights, the Mars disc, plant boxes."""
    s = HALL
    X, Y, Wd, D, Hh = s['x'], s['y'], s['w'], s['d'], s['h']
    block(im, X, Y, Wd, D, Hh, roof=LIGHT, west=WHITE, south=MID, sh=(4, 3))
    glass = []
    for u in range(1, Wd - 1):
        px(im, *south_px(X, Y, Wd, D, Hh, 1, u, 0), RED)                 # the red band under the roof
        px(im, *south_px(X, Y, Wd, D, Hh, 1, u, 1), RED)
        for v in range(3, Hh - 1):
            q = south_px(X, Y, Wd, D, Hh, 1, u, v)
            if u % 5 == 0: px(im, *q, LIGHT)                              # mullions
            else:
                px(im, *q, WATER if (u + v) % 7 else BLUE); glass.append(q)
    # the doors, under a canopy, a step out to the plaza
    du = 8
    for u in range(du - 2, du + 3):
        for v in range(Hh - 4, Hh - 1):
            px(im, *south_px(X, Y, Wd, D, Hh, 1, u, v), DARK)
    for u in range(du - 3, du + 4): px(im, *south_px(X, Y, Wd, D, Hh, 1, u, Hh - 5), WHITE)
    # west wall: two rows of narrow windows
    west = []
    for v in (3, 7):
        for u in range(2, D - 1, 3):
            q = west_px(X, Y, Wd, D, Hh, 1, u, v); px(im, *q, MID); west.append(q)
    # the roof: a band of dark roof lights, plant boxes, the Mars disc (red, a darker sea, a white cap)
    for u in range(3, 20):
        if u % 3: px(im, X + u, Y + 4, DARK); px(im, X + u, Y + 5, MID)
    block(im, X + 5, Y + 9, 6, 3, 2, roof=WHITE, west=LIGHT, south=MID, sh=(1, 1), edge=False, base_line=None)
    block(im, X + 14, Y + 9, 4, 3, 2, roof=WHITE, west=LIGHT, south=MID, sh=(1, 1), edge=False, base_line=None)
    cx, cy, r = X + 28, Y + 8, 5
    shade_rect(im, cx - r + 1, cy - r + 1, cx + r + 2, cy + r + 2)
    for y in range(cy - r - 1, cy + r + 2):
        for x in range(cx - r - 1, cx + r + 2):
            if (x - cx) ** 2 + (y - cy) ** 2 <= (r + 1) ** 2 + 1: px(im, x, y, WHITE)
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            e = (x - cx) ** 2 + (y - cy) ** 2
            if e > r * r + 1: continue
            t = (x - cx) + (y - cy)
            c = ORANGE if t < -3 else RED if t < 3 else DIRT
            px(im, x, y, c)
    for (x, y) in [(cx - 1, cy + 1), (cx, cy + 1), (cx + 1, cy), (cx + 2, cy + 2)]: px(im, x, y, DIRT)   # a sea
    px(im, cx - 1, cy - r, WHITE); px(im, cx, cy - r, WHITE); px(im, cx - 2, cy - r + 1, WHITE)         # the polar cap
    return glass, west, (cx, cy, r)


def details(im):
    """Flags along the plaza (one Mars red), trees round the lawn, people, a cable to the dish, plaza lamps."""
    for (fx, fy, c) in [(12, 35, BLUE), (16, 35, RED), (20, 35, WHITE)]: flag(im, fx, fy, c)
    for (tx, ty) in [(4, 4), (11, 4), (18, 4), (4, 12), (4, 22), (4, 58), (12, 58), (22, 58), (46, 58), (56, 58),
                     (66, 57), (80, 56), (89, 56), (68, 4), (72, 23)]:
        tree(im, tx, ty, big=True)
    for (x, y, c) in [(24, 46, RED), (27, 49, BLUE), (41, 51, BLACK), (48, 45, ORANGE), (56, 50, BLUE), (35, 59, RED)]:
        px(im, x, y, c); px(im, x + 1, y + 1, MID)
    line(im, [(66, 27), (78, 27)], DARK)                  # the dish's cable, along the hall's east side
    lamps = [(14, 52), (60, 42)]
    for (x, y) in lamps: px(im, x, y, BLACK); px(im, x, y - 1, LIGHT)
    return lamps


def base():
    im = lawn()
    plaza(im)
    tip = dish(im)                                        # east first
    glass, west, disc = hall(im)
    lamps = details(im)
    return im, dict(tip=tip, glass=glass, west=west, disc=disc, lamps=lamps)


def lights(at):
    """Opaque pixels are lights (the game gives them a halo), as in art/nightlights; the beacon on every other frame."""
    lit = {}
    for i, q in enumerate(at['glass']): lit[q] = WINDOW if i % 3 else WARM
    for q in at['west']: lit[q] = WINDOW
    cx, cy, r = at['disc']
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r and (x - cx) + (y - cy) < -2: lit[(x, y)] = FLOOD
    for (x, y) in at['lamps']: lit[(x, y - 1)] = WARM
    blink = dict(lit)
    blink[at['tip']] = BEACON
    return [blink, lit]


def save(im, frames):
    check_palette(im, 'missioncontrol')
    night = Image.new('RGBA', (W * len(frames), H), (0, 0, 0, 0))
    for i, lit in enumerate(frames):
        for (x, y), c in lit.items():
            if 0 <= x < W and 0 <= y < H: night.putpixel((i * W + x, y), c)
    for d in (HERE, BUILDINGS):
        im.save(os.path.join(d, 'missioncontrol.png')); night.save(os.path.join(d, 'missioncontrol-night.png'))
    im.resize((W * 4, H * 4), Image.NEAREST).save(os.path.join(HERE, 'missioncontrol@4x.png'))
    return night


# ---- the review sheet: a city block beside the originals and the museum, 1x and 4x, day and night ----

ASSETS = os.path.join(BUILDINGS, '..')
T = 16


def sheet(day_im, night_im):
    tiles = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles.png')).convert('RGBA')
    ntiles = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles-night.png')).convert('RGBA')
    tile = lambda i, s=tiles: s.crop(((i % 16) * T, (i // 16) * T, (i % 16) * T + T, (i // 16) * T + T))
    GW, GH = 25, 7
    road = lambda x, y: y == 5 or x in (0, 24)
    ROAD_TABLE = [66, 67, 66, 68, 67, 67, 69, 73, 66, 71, 66, 72, 70, 75, 74, 76]
    day = Image.new('RGBA', (GW * T, GH * T))
    night = Image.new('RGBA', (GW * T, GH * T), (0, 0, 0, 0))
    for y in range(GH):
        for x in range(GW):
            if road(x, y):
                r = lambda a, b: 0 <= a < GW and 0 <= b < GH and road(a, b)
                t = ROAD_TABLE[(1 if r(x, y - 1) else 0) | (2 if r(x + 1, y) else 0) | (4 if r(x, y + 1) else 0) | (8 if r(x - 1, y) else 0)]
            else: t = 0
            day.paste(tile(t), (x * T, y * T))

    def original(base_id, size, x, y):
        for dy in range(size):
            for dx in range(size):
                i = base_id + dy * size + dx
                day.paste(tile(i), ((x + dx) * T, (y + dy) * T))
                if i < ntiles.height // T * 16: night.paste(tile(i, ntiles), ((x + dx) * T, (y + dy) * T))

    def custom(im, nim, x, y, w):
        day.alpha_composite(im.convert('RGBA'), (x * T, y * T))
        if nim is not None: night.alpha_composite(nim.crop((0, 0, w * T, nim.height)), (x * T, y * T))

    museum = Image.open(os.path.join(BUILDINGS, 'moonrockmuseum.png'))
    museum_n = Image.open(os.path.join(BUILDINGS, 'moonrockmuseum-night.png')).convert('RGBA')
    original(405, 3, 1, 2)                    # hospital
    custom(day_im, night_im, 4, 1, 6)         # Mars mission control, 6x4
    custom(museum, museum_n, 10, 1, 4)        # the Moon rock museum, 4x4
    original(745, 4, 14, 1)                   # coal plant
    original(414, 3, 18, 2)                   # church
    original(265 + 9 * 10 - 4, 3, 21, 2)      # homes
    day = day.convert('RGB')
    dark = Image.eval(day, lambda v: int(v * 0.28)).convert('RGBA')
    dark.alpha_composite(Image.new('RGBA', dark.size, (10, 16, 48, 70)))
    dark.alpha_composite(night)
    dark = dark.convert('RGB')
    # the sheet: 1x day and night, then 4x day, then the building alone at 4x day and night
    big = day.resize((day.width * 4, day.height * 4), Image.NEAREST)
    alone = day_im.convert('RGB').resize((W * 4, H * 4), Image.NEAREST)
    nalone = dark.crop((4 * T, 1 * T, 10 * T, 5 * T)).resize((W * 4, H * 4), Image.NEAREST)
    pad = 12
    SW = max(big.width, day.width * 2 + pad, alone.width * 2 + pad)
    out = Image.new('RGB', (SW + 2 * pad, pad + day.height + pad + big.height + pad + alone.height + pad), (24, 24, 24))
    y = pad
    out.paste(day, (pad, y)); out.paste(dark, (pad * 2 + day.width, y)); y += day.height + pad
    out.paste(big, (pad, y)); y += big.height + pad
    out.paste(alone, (pad, y)); out.paste(nalone, (pad * 2 + alone.width, y))
    out.save(os.path.join(HERE, 'missioncontrol-sheet.png'))
    return out


if __name__ == '__main__':
    im, at = base()
    night = save(im, lights(at))
    s = sheet(im, night)
    if len(sys.argv) > 1: s.save(sys.argv[1])
    print('wrote missioncontrol.png, missioncontrol-night.png, missioncontrol@4x.png, missioncontrol-sheet.png')

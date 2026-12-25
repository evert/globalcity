"""Scenes: a farm beside a real piece of city, in the game's own tiles, to judge the art in its place.

  python3 art/prototype/farm/scene.py   -> scenes/*.png and options.png here
"""
import os
import sys
from PIL import Image
from farmpal import *  # noqa
import fields as F
import ground as G

T = 16
SHEET = Image.open(os.path.join(ROOT, 'client/public/assets/micropolis/tiles.png')).convert('RGB')
NIGHT = Image.open(os.path.join(ROOT, 'client/public/assets/micropolis/tiles-night.png')).convert('RGBA')
SCENES = os.path.join(HERE, 'scenes')
ROAD = [66, 67, 66, 68, 67, 67, 69, 73, 66, 71, 66, 72, 70, 75, 74, 76]
RIVER = [13, 13, 17, 15, 5, 2, 19, 17, 9, 11, 2, 13, 7, 9, 5, 2]
TREE = [33, 33, 33, 34, 33, 33, 36, 35, 33, 32, 33, 33, 30, 31, 29, 37]


def cell(sheet, i):
    return sheet.crop((i % 16 * T, i // 16 * T, i % 16 * T + T, i // 16 * T + T))


def art(name):
    return Image.open(os.path.join(OUT, name + '.png')).convert('RGBA')


def tile_in(i, biome):
    """biomeart.ts swapsFor."""
    parts = ['dirt']
    if i in (0, 1):
        parts += ['speck', 'speck2']
    if 3 <= i <= 20:
        parts += ['bank']
    if 21 <= i <= 43 or 1024 <= i < 1056 or 840 <= i < 844:
        parts += ['leaf', 'leafDark', 'bank']
    return recolour(cell(SHEET, i), biome, parts)


MW, MH = 28, 17
box = lambda x0, y0, x1, y1: {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}
ROADS = box(8, 0, 8, 16) | box(8, 4, 27, 4) | box(20, 4, 20, 16)
TRACK = box(9, 8, 13, 8) | box(13, 8, 13, 13) | box(10, 13, 19, 13) | box(7, 9, 7, 9) | box(4, 9, 7, 9)
WATERS = box(24, 14, 27, 16) | box(22, 15, 27, 16) | box(26, 13, 27, 16)
TREES = box(0, 0, 3, 1) | box(0, 2, 1, 2) | box(6, 0, 7, 0) | box(0, 15, 2, 16) | box(5, 15, 7, 16) | box(18, 0, 20, 0) | box(25, 11, 27, 11) | box(22, 12, 23, 12) | box(16, 16, 18, 16)
ZONES = [(9, 0, 261), (12, 1, 288), (15, 1, 333), (21, 1, 459), (24, 1, 342), (21, 5, 306), (24, 5, 405)]
SINGLES = {(21, 9): 249, (22, 9): 250, (23, 9): 251, (21, 10): 255, (22, 10): 257, (23, 10): 258, (24, 9): 840, (25, 9): 1031, (26, 9): 1034, (24, 10): 1036, (25, 10): 1026, (26, 10): 1037, (27, 9): 1035}
PASTURE = box(9, 14, 14, 16)
FIELDS = {
    'a': box(0, 4, 3, 9),
    'b': box(4, 4, 7, 8),
    'c': box(15, 5, 19, 8),
    'd': box(14, 9, 19, 12) - box(18, 11, 19, 12),
    'e': box(0, 10, 7, 14) - box(5, 13, 7, 14),
    'f': box(9, 9, 12, 10),
    'g': box(15, 14, 19, 15) - {(19, 15)},
}
# what grows where: (crop, stage, state), or a soil (soil.png)
SEASONS = {
    'spring': dict(a=('wheat', 1), b=('soy', 0), c=('canola', 1), d=('corn', 1), e='wet', f=('potato', 1), g=('clover', 1)),
    'summer': dict(a=('wheat', 5), b=('soy', 3), c=('canola', 4), d=('corn', 4), e=('wheat', 3), f=('potato', 4), g=('clover', 5)),
    'autumn': dict(a='stubble', b=('soy', 5), c='dry', d=('corn', 5), e='wet', f=('potato', 5), g=('clover', 3)),
    'winter': dict(a='stubble-snow', b='dry-snow', c='dry-snow', d='cornstubble-snow', e='dry-snow', f='dry-snow', g='stubble-snow'),
}
HURT = dict(a=('wheat', 5, 'poor'), b=('soy', 3, 'pest'), c=('canola', 4, 'pest'), d=('corn', 4, 'poor'), e=('wheat', 3, 'frost'), f=('potato', 4, 'frost'), g=('clover', 5, 'poor'))
# the cows in the pasture: row and heading in cows.png, x and y (px at 32 a tile)
HERD = [(8, 2, 88, 24), (0, 2, 34, 26), (27, 2, 106, 34), (10, 2, 150, 34), (7, 3, 58, 38), (24, 6, 44, 58), (18, 7, 122, 62), (24, 1, 164, 66), (1, 6, 72, 70), (13, 3, 96, 74), (20, 1, 28, 76), (0, 5, 138, 78)]
GREENS = ('leaf', 'leafDark')
# a farm's own seasons: crops in leaf on land whose biome is under snow all year take the oceanic greens
GROWING = {'boreal': 'oceanic', 'snow': 'oceanic'}


def mask(cells, x, y):
    return ((x, y - 1) in cells) | ((x + 1, y) in cells) << 1 | ((x, y + 1) in cells) << 2 | ((x - 1, y) in cells) << 3


def col(sheet, i, row=0, w=T, hh=T):
    return sheet.crop((i * w, row * hh, i * w + w, row * hh + hh))


def lay_field(im, cells, what, biome, ruts=(), look='rows'):
    pic = F.soil(what) if isinstance(what, str) else F.field(*what, style=look)
    leafy = GROWING.get(biome, biome) if not (isinstance(what, str) and what.endswith('snow')) else biome
    pic = recolour(pic, leafy, GREENS)
    edges = recolour(art('edge'), leafy, GREENS)
    for (x, y) in cells:
        im.paste(pic.crop(((x & 3) * T, (y & 3) * T, (x & 3) * T + T, (y & 3) * T + T)), (x * T, y * T))
    for path, heavy in ruts:
        for (x, y) in path:
            im.alpha_composite(col(art('ruts'), mask(path, x, y), heavy), (x * T, y * T))
    for (x, y) in cells:
        m = mask(cells, x, y)
        im.alpha_composite(col(edges, 15 - m), (x * T, y * T))
        for k, (dx, dy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
            if (x + dx, y) in cells and (x, y + dy) in cells and (x + dx, y + dy) not in cells:
                im.alpha_composite(col(edges, 16 + k), (x * T, y * T))


def scene(biome='temperate', season='summer', yard='yard_red', night=False, plan=None, ruts=None, look='rows', stock=True):
    snowy = season == 'winter'
    land = 'boreal' if snowy else biome
    im = Image.new('RGBA', (MW * T, MH * T))
    lights = Image.new('RGBA', im.size)

    def tile(x, y, i):
        im.paste(tile_in(i, land), (x * T, y * T))
        lights.paste(cell(NIGHT, i), (x * T, y * T))
    for y in range(MH):
        for x in range(MW):
            p = (x, y)
            i = 0
            if p in ROADS:
                i = ROAD[mask(ROADS | {(8, -1), (8, 17), (28, 4), (20, 17)}, x, y)]
            elif p in WATERS:
                more = WATERS | box(22, 17, 28, 17) | box(28, 13, 28, 17)
                i = RIVER[mask(more, x, y)]
            elif p in TREES:
                more = TREES | box(-1, -1, 7, -1) | box(-1, 0, -1, 2) | box(-1, 15, -1, 17) | box(0, 17, 2, 17) | box(5, 17, 7, 17)
                i = TREE[mask(more, x, y)]
            tile(x, y, SINGLES.get(p, i))
    for zx, zy, b in ZONES:
        for i in range(9):
            tile(zx + i % 3, zy + i // 3, b + i)
    # the farm
    for k, cells in FIELDS.items():
        lay_field(im, cells, (plan or SEASONS[season])[k], land, (ruts or {}).get(k, ()), look)
    tr = recolour(art('track'), land, ('bank', 'leafDark'))
    for (x, y) in TRACK:
        near = TRACK | {(10, 7), (10, 12)} | ROADS
        im.alpha_composite(col(tr, mask(near, x, y), int(snowy)), (x * T, y * T))
        for k, (dx, dy) in enumerate(((0, 1), (-1, 0), (0, -1), (1, 0))):
            if (x + dx, y + dy) in ROADS:
                im.alpha_composite(col(tr, 16 + k, int(snowy)), ((x + dx) * T, (y + dy) * T))
    grass = recolour(art('pasture'), land if snowy else GROWING.get(land, land))
    fences = recolour(art('fence'), land, ('bank',))
    for (x, y) in sorted(PASTURE):
        im.paste(grass.crop(((x & 1) * T, (y & 1) * T, (x & 1) * T + T, (y & 1) * T + T)), (x * T, y * T))
    for (x, y) in PASTURE:
        m = 15 - mask(PASTURE, x, y)
        if (x, y) == (10, 14):
            im.alpha_composite(col(fences, m & 14), (x * T, y * T))
            im.alpha_composite(col(fences, 16), (x * T, y * T))
        else:
            im.alpha_composite(col(fences, m), (x * T, y * T))
    for name, x, y in ((yard, 9, 5), ('silo', 13, 6), ('cowbarn', 9, 11), ('pump', 23, 14 - 1)):
        a = recolour(art(name + ('-snow' if snowy else '')), land, ('dirt', 'bank', 'leaf', 'leafDark'))
        n = os.path.join(OUT, name + '-night.png')
        if name == 'pump':
            a = a.crop((0, 0, T, T))
        im.paste(a, (x * T, y * T))
        if os.path.exists(n):
            lit = Image.open(n).convert('RGBA')
            lights.paste(lit.crop((0, 0) + a.size), (x * T, y * T))
    v, cows = art('vehicles'), art('cows')
    if season != 'winter':
        for row, head, x, y in ((2, 2, 1.8, 6.5), (0, 4, 13.5, 10.5), (4, 6, 17.5, 13.45), (1, 2, 5.2, 11.5)):
            im.alpha_composite(v.crop((head * 32, row * 32, head * 32 + 32, row * 32 + 32)), (int(x * T) - 16, int(y * T) - 16))
        for row, head, x, y in HERD if stock else ():
            im.alpha_composite(cows.crop((head * 12, row * 12, head * 12 + 12, row * 12 + 12)), (144 + x // 2 - 6, 224 + y // 2 - 6))
    else:
        im.alpha_composite(v.crop((4 * 32, 3 * 32, 5 * 32, 4 * 32)), (13 * T + 8 - 16, 10 * T - 8))
    if night:
        im = Image.blend(im, Image.new('RGBA', im.size, (6, 10, 34, 255)), 0.48)
        halo = Image.new('RGBA', im.size)
        lp, hp = lights.load(), halo.load()
        for y in range(im.height):
            for x in range(im.width):
                if lp[x, y][3] == 255:
                    for j in range(-3, 4):
                        for i in range(-3, 4):
                            a = int(56 * (1 - (i * i + j * j) ** 0.5 / 3.5))
                            if a > 0 and 0 <= x + i < im.width and 0 <= y + j < im.height and hp[x + i, y + j][3] < a:
                                hp[x + i, y + j] = lp[x, y][:3] + (a,)
        im.alpha_composite(halo)
        im.alpha_composite(lights)
    return im


def half(im, phase=1):
    """As the game draws at half zoom: every second pixel left out."""
    o = Image.new('RGBA', (im.width // 2, im.height // 2))
    s, d = im.load(), o.load()
    for y in range(o.height):
        for x in range(o.width):
            d[x, y] = s[2 * x + phase, 2 * y + phase]
    return o


RUTS = {'b': [(box(4, 6, 7, 6) | box(5, 4, 5, 6), 0)], 'c': [(box(16, 5, 16, 7) | box(16, 7, 19, 7), 1)], 'e': [(box(0, 12, 4, 12) | box(4, 12, 4, 14), 1)], 'a': [(box(2, 4, 2, 7) | box(0, 7, 2, 7), 1)], 'd': [(box(14, 10, 19, 10), 1)]}


def big(im, s=2):
    return im.resize((im.width * s, im.height * s), 0)


def options():
    """Side by side: the three directions for the fields, and for the farmhouse (day, night, snow)."""
    from PIL import ImageDraw
    pad, bg = 10, (24, 24, 28, 255)
    looks = [('A  ROWS', 'rows'), ('B  SLANTED ROWS', 'slant'), ('C  SPECKS', 'specks')]
    crop = (0, 3 * T, 21 * T, 17 * T)
    cw, ch = crop[2] * 2, (crop[3] - crop[1]) * 2
    yards = [('1  RED BARN', 'yard_red'), ('2  TILE ROOFS', 'yard_tile'), ('3  STEEL SHED', 'yard_shed')]
    o = Image.new('RGBA', (3 * cw + 4 * pad, 2 * 18 + ch + 2 * 5 * T * 3 + 6 + 2 * pad), bg)
    d = ImageDraw.Draw(o)
    for i, (label, look) in enumerate(looks):
        x = pad + i * (cw + pad)
        d.text((x, 4), label, fill=(255, 255, 255, 255))
        o.paste(big(scene('temperate', 'summer', look=look).crop(crop)), (x, 18))
    y = 18 + ch + pad
    for i, (label, yard) in enumerate(yards):
        x = pad + i * (cw + pad)
        d.text((x, y), label, fill=(255, 255, 255, 255))
        area = (8 * T, 4 * T, 15 * T, 9 * T)
        pics = [scene('temperate', 'summer', yard), scene('oceanic', 'autumn', yard), scene('temperate', 'summer', yard, night=True), scene('temperate', 'winter', yard)]
        for n, p in enumerate(pics):
            o.paste(big(p.crop(area), 3), (x + n % 2 * (7 * T * 3), y + 16 + n // 2 * (5 * T * 3 + 6)))
    o.convert('RGB').save(os.path.join(HERE, 'options.png'), optimize=True)


def sheet():
    """Every crop, stage and state, with ruts, for the README's reader."""
    w = 36
    o = Image.new('RGBA', ((6 + 3 + 2) * w + 4, 7 * w + 4), DIRT + (255,))
    for r, crop in enumerate(F.CROPS):
        cells = [(crop, g) for g in range(6)] + [(crop, 3, s) for s in F.STATES[1:]] + [(crop, 4), (crop, 4)]
        for i, what in enumerate(cells):
            p = Image.new('RGBA', (32, 32))
            path = box(0, 0, 1, 0) | {(0, 1)}
            lay_field(p, box(0, 0, 1, 1), what, 'temperate', [(path, i - 9)] if i > 8 else ())
            o.paste(p, (i * w + 4, r * w + 4))
    for i, k in enumerate(F.SOILS):
        o.paste(F.soil(k).crop((0, 0, 32, 32)), (i * w + 4, 6 * w + 4))
    big(o, 3).convert('RGB').save(os.path.join(HERE, 'fields_preview.png'), optimize=True)


def main():
    os.makedirs(SCENES, exist_ok=True)
    yard = 'yard_red'
    for biome in ('temperate', 'oceanic', 'steppe'):
        pics = {s: scene(biome, s, yard) for s in ('summer', 'autumn', 'winter')}
        pics['night'] = scene(biome, 'summer', yard, night=True)
        for s, im in pics.items():
            big(im).convert('RGB').save(os.path.join(SCENES, f'{biome}-{s}@2x.png'), optimize=True)
        # the four at 1x, and at half zoom under them
        w, hh = im.size
        o = Image.new('RGBA', (w * 2 + 4, hh * 2 + 4 + hh // 2 + 4), (24, 24, 28, 255))
        for i, p in enumerate(pics.values()):
            o.paste(p, (i % 2 * (w + 4), i // 2 * (hh + 4)))
            o.paste(half(p), (i * (w // 2 + 1), 2 * hh + 8))
        o.convert('RGB').save(os.path.join(SCENES, f'{biome}@1x-and-half.png'), optimize=True)
    big(scene('temperate', 'summer', yard, plan=HURT)).convert('RGB').save(os.path.join(SCENES, 'damage@2x.png'), optimize=True)
    big(scene('temperate', 'summer', yard, ruts=RUTS)).convert('RGB').save(os.path.join(SCENES, 'ruts@2x.png'), optimize=True)
    # the land's other colours, 1x
    o = Image.new('RGBA', (3 * 320 + 8, 2 * 224 + 4), (24, 24, 28, 255))
    for i, b in enumerate(('desert', 'tundra', 'tropical', 'mediterranean', 'boreal', 'steppe')):
        o.paste(scene(b, 'summer' if i % 2 == 0 else 'autumn', yard).crop((0, 48, 320, 272)), (i % 3 * 324, i // 3 * 228))
    o.convert('RGB').save(os.path.join(SCENES, 'other-biomes@1x.png'), optimize=True)
    options()
    sheet()


if __name__ == '__main__':
    main()

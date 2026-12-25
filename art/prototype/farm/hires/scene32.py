"""The scenes at 32 px a tile, put together from the sheets as the game would (the layout is ../scene.py's).

  python3 art/prototype/farm/hires/scene32.py   -> scenes/*.png, and b-land-detailed.png, 16-and-32.png, closeups.png here
"""
import os
from PIL import Image, ImageDraw
from land32 import *  # noqa
import city32 as C
import fields as F
import scene as S
import tiles32 as X
import woods32 as V
from fields32 import OUT32

HERE = os.path.dirname(os.path.abspath(__file__))
SCENES = os.path.join(HERE, 'scenes')
BG = (24, 24, 28, 255)
_art = {}


def art(name):
    if name not in _art:
        _art[name] = Image.open(os.path.join(OUT32, name + '.png')).convert('RGBA')
    return _art[name]


def cut(sheet, i, row=0, w=T):
    return sheet.crop((i * w, row * w, i * w + w, row * w + w))


def part_of(i):
    """Which colours of kind i change with the biome (colours.json)."""
    return ('ground' if i < 2 else 'shore' if i <= 20 else 'woods' if i <= 43 and i not in (38, 39)
            else 'parks' if 840 <= i < 844 or 960 <= i <= 975 or 1024 <= i <= 1040 else 'other')


def lay_field(im, cells, what, biome, ruts=()):
    if isinstance(what, str):
        pic = cut(art('soil'), F.SOILS.index(what), 0, 128)
    else:
        crop, g, state = (*what, 'healthy')[:3]
        pic = cut(art('fields'), g, F.CROPS.index(crop) * 4 + F.STATES.index(state), 128)
    leafy = biome if isinstance(what, str) and what.endswith('snow') else S.GROWING.get(biome, biome)
    pic, edges = X.recolour32(pic, leafy, 'fields'), X.recolour32(art('edge'), leafy, 'fields')
    for (x, y) in cells:
        im.paste(pic.crop(((x & 3) * T, (y & 3) * T, (x & 3) * T + T, (y & 3) * T + T)), (x * T, y * T))
    for path, heavy in ruts:
        for (x, y) in path:
            im.alpha_composite(cut(art('ruts'), S.mask(path, x, y), heavy), (x * T, y * T))
    for (x, y) in cells:
        im.alpha_composite(cut(edges, 15 - S.mask(cells, x, y)), (x * T, y * T))
        for k, (dx, dy) in enumerate(((1, -1), (1, 1), (-1, 1), (-1, -1))):
            if (x + dx, y) in cells and (x, y + dy) in cells and (x + dx, y + dy) not in cells:
                im.alpha_composite(cut(edges, 16 + k), (x * T, y * T))


def scene(biome='temperate', season='summer', night=False, plan=None, ruts=None, vehicles=True):
    snowy = season == 'winter'
    land = 'boreal' if snowy else biome
    im = Image.new('RGBA', (S.MW * T, S.MH * T))
    lights = Image.new('RGBA', im.size)
    grounds = X.recolour32(art('ground'), land, 'ground')

    woods = X.recolour32(art('woods'), land, 'woods')
    beyond = S.box(-1, -1, 7, -1) | S.box(-1, 0, -1, 2) | S.box(-1, 15, -1, 17) | S.box(0, 17, 2, 17) | S.box(5, 17, 7, 17)

    def tile(x, y, i):
        pic = grounds.crop(((x & 3) * T, (y & 3) * T, (x & 3) * T + T, (y & 3) * T + T)) if i == 0 else X.recolour32(art('tiles').crop((i % 16 * T, i // 16 * T, i % 16 * T + T, i // 16 * T + T)), land, part_of(i))
        im.paste(pic, (x * T, y * T))
        lights.paste(C.double(S.cell(S.NIGHT, i)), (x * T, y * T))
    for y in range(S.MH):
        for x in range(S.MW):
            p, i = (x, y), 0
            if p in S.ROADS:
                i = S.ROAD[S.mask(S.ROADS | {(8, -1), (8, 17), (28, 4), (20, 17)}, x, y)]
                i += {(12, 4): 16, (15, 4): 32, (20, 8): 32, (24, 4): 80, (8, 2): 16}.get(p, 0)  # some traffic
            elif p in S.WATERS:
                i = S.RIVER[S.mask(S.WATERS | S.box(22, 17, 28, 17) | S.box(28, 13, 28, 17), x, y)]
            elif p in S.TREES:
                V.place(im, woods, lambda a, b: (a, b) in S.TREES or (a, b) in beyond, x, y)
                continue
            tile(x, y, S.SINGLES.get(p, i))
    for zx, zy, b in S.ZONES:
        for i in range(9):
            tile(zx + i % 3, zy + i // 3, b + i)
    for k, cells in S.FIELDS.items():
        lay_field(im, cells, (plan or S.SEASONS[season])[k], land, (ruts or {}).get(k, ()))
    tr = X.recolour32(art('track'), land, 'track')
    near = S.TRACK | {(10, 7), (10, 12)} | S.ROADS
    for (x, y) in S.TRACK:
        im.alpha_composite(cut(tr, S.mask(near, x, y), int(snowy) + 2 * ((x + y) & 1)), (x * T, y * T))
        for k, (dx, dy) in enumerate(((0, 1), (-1, 0), (0, -1), (1, 0))):
            if (x + dx, y + dy) in S.ROADS:
                im.alpha_composite(cut(tr, 16 + k, int(snowy)), ((x + dx) * T, (y + dy) * T))
    grass = X.recolour32(art('pasture'), land if snowy else S.GROWING.get(land, land), 'pasture')
    for (x, y) in S.PASTURE:
        im.paste(grass.crop(((x & 1) * T, (y & 1) * T, (x & 1) * T + T, (y & 1) * T + T)), (x * T, y * T))
    for (x, y) in sorted(S.PASTURE, key=lambda p: p[1]):
        m = 15 - S.mask(S.PASTURE, x, y)
        im.alpha_composite(cut(art('fence'), m & 14 if (x, y) == (10, 14) else m), (x * T, y * T))
        if (x, y) == (10, 14):
            im.alpha_composite(cut(art('fence'), 16), (x * T, y * T))
    for name, x, y in (('yard_red', 9, 5), ('silo', 13, 6), ('cowbarn', 9, 11), ('pump', 23, 13)):
        a = X.recolour32(art(name + ('-snow' if snowy else '')), land, 'buildings')
        a = a.crop((0, 0, T, T)) if name == 'pump' else a
        im.paste(a, (x * T, y * T))
        if os.path.exists(os.path.join(OUT32, name + '-night.png')):
            lights.paste(art(name + '-night').crop((0, 0) + a.size), (x * T, y * T))
    if vehicles:
        if snowy:
            out = ((3, 4, 13.5, 10.5),)
        else:
            out = ((2, 2, 1.8, 6.5), (0, 4, 13.5, 10.5), (4, 6, 17.5, 13.45), (1, 2, 5.2, 11.5))
            for row, head, x, y in S.HERD:
                im.alpha_composite(cut(art('cows'), head, row, 24), (288 + x - 12, 448 + y - 12))
        for row, head, x, y in out:
            im.alpha_composite(cut(art('vehicles'), head, row, 72), (max(0, int(x * T) - 36), int(y * T) - 36))
    if night:
        im = Image.blend(im, Image.new('RGBA', im.size, (6, 10, 34, 255)), 0.48)
        halo = Image.new('RGBA', im.size)
        lp, hp = lights.load(), halo.load()
        near_ = [(i, j, int(56 * (1 - math.hypot(i, j) / 7))) for i in range(-6, 7) for j in range(-6, 7) if math.hypot(i, j) < 6.5]
        for y in range(im.height):
            for x in range(im.width):
                if lp[x, y][3] == 255:
                    for i, j, a in near_:
                        if 0 <= x + i < im.width and 0 <= y + j < im.height and hp[x + i, y + j][3] < a:
                            hp[x + i, y + j] = lp[x, y][:3] + (a,)
        im.alpha_composite(halo)
        im.alpha_composite(lights)
    return im


def label(im, words):
    d = ImageDraw.Draw(im)
    for x, y, text in words:
        d.text((x + 4, y + 3), text, fill=(255, 255, 255, 255))
    return im


def save(im, name):
    im.convert('RGB').save(os.path.join(HERE, name + '.png'), optimize=True)


def main():
    os.makedirs(SCENES, exist_ok=True)
    twice = C.double(S.scene('temperate', 'summer'))
    b = scene()
    view = (138, 32, 138 + 750, 32 + 450)  # 1500 x 900 at two screen pixels to one
    save(S.big(b.crop(view)), 'b-land-detailed')
    area = (270, 150, 270 + 373, 150 + 394)
    o = Image.new('RGBA', (1500, 788 + 20), BG)
    o.paste(S.big(twice.crop(area)), (0, 20))
    o.paste(S.big(b.crop(area)), (754, 20))
    save(label(o, ((0, 0, '16 PX'), (754, 0, '32 PX'))), '16-and-32')
    spots = [((0, 176, 88, 240), 4), ((288, 160, 416, 256), 4), ((306, 460, 382, 540), 4), ((410, 306, 456, 356), 6)]
    o = Image.new('RGBA', (352 + 512 + 304 + 276 + 18, 2 * 390 + 20), BG)
    x = 0
    for at, k in spots:
        for r, im in enumerate((twice, b)):
            p = im.crop(at)
            p = p.resize((p.width * k, p.height * k), 0)
            o.paste(p, (x, 20 + r * 390 + (384 - p.height) // 2))
        x += p.width + 6
    save(label(o, ((0, 0, '16 PX ABOVE, 32 PX BELOW'),)), 'closeups')
    for biome in ('temperate', 'oceanic', 'steppe'):
        for season in ('spring', 'summer', 'autumn', 'winter', 'night'):
            if season == 'winter' and biome != 'temperate':
                continue  # (the same under snow)
            save(scene(biome, 'summer' if season == 'night' else season, season == 'night'), f'scenes/{biome}-{season}')
    save(scene('temperate', 'winter', True), 'scenes/winter-night')
    save(scene(plan=S.HURT), 'scenes/damage')
    save(scene(ruts=S.RUTS), 'scenes/ruts')
    for b in ('desert', 'tundra', 'tropical', 'mediterranean', 'boreal'):
        save(scene(b), f'scenes/{b}-summer')


if __name__ == '__main__':
    main()

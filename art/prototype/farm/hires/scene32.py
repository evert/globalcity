"""The trial's pictures: the same summer farm at 32 px a tile, and two ways to let it meet the city's 16 px art.

  python3 art/prototype/farm/hires/scene32.py   -> *.png here
"""
import os
from PIL import Image, ImageDraw
from land32 import *  # noqa
import things32 as H
import city32 as C
import scene as S

HERE = os.path.dirname(os.path.abspath(__file__))
box = S.box
S.FIELDS['c'] = box(15, 5, 19, 8)  # (room for the silo's 2x2)
EVERY = box(0, 0, S.MW - 1, S.MH - 1)
FARM = box(0, 4, 7, 16) | box(8, 5, 19, 16) | {(23, 13)}
BUILT = {(zx + i, zy + j) for zx, zy, _ in S.ZONES for i in range(3) for j in range(3)} | set(S.SINGLES)
CROPS = {'a': 'ripe', 'b': 'soy', 'c': 'canola', 'd': 'corn', 'e': 'wheat', 'f': 'potato', 'g': 'clover'}


def scene32(old, city, stock=True):
    """The whole land at 32 px. city: 'doubled', all of it outside the farm the 16 px art doubled; 'plain', only its
    buildings; 'settled', its buildings smoothed and their lots' ground detailed."""
    im = Image.new('RGBA', (S.MW * T, S.MH * T))
    for (x, y) in EVERY:
        ground(im, x, y)
    shore = {(x, y) for (x, y) in EVERY if any((x + i, y + j) in S.WATERS for i in (-1, 0, 1) for j in (-1, 0, 1))}
    water(im, old, shore)
    for (x, y) in S.ROADS:
        road(im, x, y, S.mask(S.ROADS | {(8, -1), (8, 17), (28, 4), (20, 17)}, x, y))
    for k, cells in S.FIELDS.items():
        field(im, cells, CROPS[k])
    for (x, y) in S.PASTURE:
        pasture(im, x, y)
    woods(im, S.TREES)
    if city == 'doubled':
        for (x, y) in EVERY - FARM:
            im.paste(C.double(old.crop((x * 16, y * 16, x * 16 + 16, y * 16 + 16))), (x * T, y * T))
    else:
        lots = [(x, y, 3, 3) for x, y, _ in S.ZONES] + [(x, y, 1, 1) for x, y in S.SINGLES]
        for (x, y, w, hh) in lots:
            pic = old.crop((x * 16, y * 16, (x + w) * 16, (y + hh) * 16))
            im.paste(C.settle(pic, x, y, w, hh) if city == 'settled' else C.double(pic), (x * T, y * T))
    near = S.TRACK | {(10, 7), (10, 12)} | S.ROADS
    for (x, y) in S.TRACK:
        track(im, x, y, S.mask(near, x, y))
        for k, (dx, dy) in enumerate(((0, 1), (-1, 0), (0, -1), (1, 0))):
            if (x + dx, y + dy) in S.ROADS:
                track_join(im, x + dx, y + dy, k)
    for (x, y) in sorted(S.PASTURE, key=lambda p: p[1]):
        fence(im, x, y, 15 - S.mask(S.PASTURE, x, y), gate=(x, y) == (10, 14))
    cows = [('graze', 0, 296, 466, 0), ('walk', 0, 330, 497, 0), ('graze', 1, 382, 474, 1), ('walk', 0, 420, 500, 1), ('south', 1, 362, 512, 0), ('graze', 0, 412, 460, 0)]
    for pose, coat, x, y, flip in sorted(cows if stock else [], key=lambda c: c[3]):
        H.cow(im, x, y, pose, coat, flip)
    for pic, x, y in ((H.yard(), 9, 5), (H.silo(), 13, 6), (H.cowbarn(), 9, 11), (H.pump(), 23, 13)):
        im.paste(pic, (x * T, y * T))
    for name, head, x, y in (('harvester', 2, 1.8, 6.5), ('tractor', 4, 13.5, 10.5), ('truck', 6, 17.5, 13.45), ('drill', 2, 5.2, 11.5)):
        im.alpha_composite(H.render(name, head), (max(0, int(x * T) - 36), int(y * T) - 36))
    return im


def label(im, words):
    d = ImageDraw.Draw(im)
    for x, y, text in words:
        d.text((x + 4, y + 3), text, fill=(255, 255, 255, 255))
    return im


BG = (24, 24, 28, 255)


def save(im, name):
    im.convert('RGB').save(os.path.join(HERE, name + '.png'), optimize=True)


def main():
    old = S.scene('temperate', 'summer')
    twice = C.double(old)
    a, plain, b = (scene32(old, c) for c in ('doubled', 'plain', 'settled'))
    # what a 1500 x 900 window shows, two screen pixels to one of the detailed farm's: 23 x 14 tiles
    view = (138, 32, 138 + 750, 32 + 450)
    save(S.big(a.crop(view)), 'a-city-doubled')
    save(S.big(b.crop(view)), 'b-land-detailed')
    # today's art and the detailed farm, the same land at the same size
    area = (270, 150, 270 + 373, 150 + 394)
    o = Image.new('RGBA', (1500, 788 + 20), BG)
    o.paste(S.big(twice.crop(area)), (0, 20))
    o.paste(S.big(b.crop(area)), (754, 20))
    save(label(o, ((0, 0, '16 PX'), (754, 0, '32 PX'))), '16-and-32')
    # close by: wheat, the farmhouse, a cow, the tractor
    spots = [((0, 176, 88, 240), 4), ((288, 160, 416, 256), 4), ((320, 486, 370, 522), 6), ((410, 306, 456, 356), 6)]
    o = Image.new('RGBA', (352 + 512 + 300 + 276 + 18, 2 * 390 + 20), BG)
    x = 0
    for at, k in spots:
        for r, im in enumerate((twice, b)):
            p = im.crop(at)
            p = p.resize((p.width * k, p.height * k), 0)
            o.paste(p, (x, 20 + r * 390 + (384 - p.height) // 2))
        x += p.width + 6
    save(label(o, ((0, 0, '16 PX ABOVE, 32 PX BELOW'),)), 'closeups')
    # the edge: the canola field, the road and the lots beyond it, three ways
    at = (560, 90, 560 + 246, 90 + 270)
    o = Image.new('RGBA', (3 * 498, 540 + 20), BG)
    for i, im in enumerate((a, plain, b)):
        o.paste(S.big(im.crop(at)), (i * 498, 20))
    save(label(o, ((0, 0, 'A  CITY DOUBLED'), (498, 0, 'B  ONLY ITS BUILDINGS DOUBLED'), (996, 0, 'B  ...SMOOTHED, ON DETAILED GROUND'))), 'edge')
    save(b, 'whole@1x')


if __name__ == '__main__':
    main()

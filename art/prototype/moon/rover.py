"""The rover out on its survey, and the ice it finds (shared/src/rover.ts; client/src/renderer.ts draws them over the
Moon's map, every page the same).

moon-rover.png: the rover, RW x RH art pixels, facing east then facing west, side by side: a low white chassis on six
black wheels, its solar deck on top, a mast with its camera at the front. Drawn in the modules' oblique view: the roof
seen from above, the lit west end and the darker south side slanting down-left, the shadow falling east; driving west
it is the same rover with its mast at the other end (never turned to face the viewer). Its middle stands on the tile's
middle. The garage (moonbase.py) no longer has a rover drawn at its door: the map draws this one there, parked.

moon-ice.png: one tile, where a rover found ice: a scuffed patch with ice glinting in it, tyre tracks, and a survey
stake with an orange flag. Drawn under the modules, so an ice mine placed on it covers it.

moon-icerich.png, moon-he3rich.png: one tile each, the rich patches the rover marks after the ice (a mine on or beside
one digs more). The ice-rich one: a wider scuffed patch with ice glinting in three places and a blue flag on its
stake; the helium 3-rich one: a patch of dark dust (the titanium-rich dark regolith holds the most) with core holes
drilled in it, their spoil heaped pale beside them, and a yellow flag. Both drawn under the modules, like the ice.

Run from anywhere: python3 art/prototype/moon/rover.py
"""
import os
from _moon import *  # noqa: F401,F403
from _moon import KEY, KEY_SHADE, KEY_DEEP, finish, MOON_BUILDINGS, HERE, deep
from PIL import Image

RW, RH = 14, 10
INK = {'.': KEY, 's': KEY_SHADE, 'k': BLACK, 'd': DARK, 'm': MID, 'l': LIGHT, 'w': WHITE, 'b': BLUE, 'o': ORANGE, 'y': YELLOW}
# facing east: the deck's back (west) end to the left, the mast and camera at the front (east), up-right
ROVER_E = [
    '..........wk..',
    '..........l...',
    '.........l....',
    '...kbbbbbwlk..',
    '...wlllllllm..',
    '...wlllllllms.',
    '..wmmmmmmmmss.',
    '..kk.kk.kkss..',
    '...sssssssss..',
    '..............',
]
# facing west: the mast at the west end, leaning up-right as every height does, the camera looking west
ROVER_W = [
    '......kw......',
    '......l.......',
    '.....l........',
    '...kwlbbbbbk..',
    '...wlllllllm..',
    '...wlllllllms.',
    '..wmmmmmmmmss.',
    '..kk.kk.kkss..',
    '...sssssssss..',
    '..............',
]


def paint(rows):
    im = Image.new('RGB', (RW, RH), KEY)
    for y, row in enumerate(rows):
        assert len(row) == RW, (y, row)
        for x, c in enumerate(row): im.putpixel((x, y), INK[c])
    return im


def ice_tile():
    im = Image.new('RGB', (16, 16), KEY)
    # the patch the rover scuffed, darkest in the middle
    for y in range(5, 14):
        for x in range(2, 14):
            d = ((x - 7.5) / 5.5) ** 2 + ((y - 9.5) / 4) ** 2
            if d < 1 and rnd(x, y, 'ice') % 100 < (1 - d) * 140: deep(im, x, y)
    # ice in it: a white and pale blue crust, catching the sun on its west side
    for (x, y, c) in [(5, 9, WHITE), (6, 9, WHITE), (7, 9, WATER), (8, 9, WHITE), (9, 9, WATER),
                      (4, 10, WATER), (5, 10, WHITE), (6, 10, WATER), (7, 10, WATER), (8, 10, LIGHT), (9, 10, WATER), (10, 10, WATER),
                      (6, 11, WATER), (7, 11, WHITE), (8, 11, WATER), (9, 11, WATER), (7, 8, WHITE), (10, 9, LIGHT)]:
        im.putpixel((x, y), c)
    # tyre tracks leading in from the west
    for x in range(0, 3):
        if x % 2 == 0: deep(im, x, 12); deep(im, x, 14)
    # the survey stake, leaning up-right like every height, with its orange flag
    for s in range(6):
        im.putpixel((12 + s // 3, 9 - s), WHITE if s % 2 == 0 else LIGHT)
    for (x, y) in [(14, 3), (15, 3), (14, 4), (15, 4), (15, 5)]: im.putpixel((x, y), ORANGE)
    im.putpixel((13, 10), KEY_SHADE)
    im.putpixel((14, 10), KEY_SHADE)
    return im

def stake(im, flag):
    """The survey stake at the patch's east end, leaning up-right like every height, its flag streaming east."""
    for s in range(6):
        im.putpixel((12 + s // 3, 9 - s), WHITE if s % 2 == 0 else LIGHT)
    for (x, y) in [(14, 3), (15, 3), (14, 4), (15, 4), (15, 5)]: im.putpixel((x, y), flag)
    im.putpixel((13, 10), KEY_SHADE)
    im.putpixel((14, 10), KEY_SHADE)


def patch(im, seed, x0=1, x1=14, y0=5, y1=15, density=140):
    cx, cy, rx, ry = (x0 + x1 - 1) / 2, (y0 + y1 - 1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    for y in range(y0, y1):
        for x in range(x0, x1):
            d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if d < 1 and rnd(x, y, seed) % 100 < (1 - d) * density: deep(im, x, y)


def icerich_tile():
    im = Image.new('RGB', (16, 16), KEY)
    patch(im, 'icerich', 0, 14, 4, 15, 120)
    # ice glinting in three crusts, lit on their west side
    for (ox, oy) in [(2, 7), (6, 10), (9, 6)]:
        for (dx, dy, c) in [(0, 0, WHITE), (1, 0, WATER), (2, 0, WATER), (0, 1, WATER), (1, 1, WHITE), (2, 1, WATER), (1, -1, WHITE)]:
            im.putpixel((ox + dx, oy + dy), c)
    stake(im, BLUE)
    return im


def he3rich_tile():
    im = Image.new('RGB', (16, 16), KEY)
    patch(im, 'he3rich', 0, 14, 5, 15, 90)
    # the core holes drilled across the patch: each a black pit ringed with the pale spoil thrown out of it, heaped
    # highest (white) on its east side
    for (x, y) in [(2, 9), (6, 7), (10, 10), (4, 12), (8, 13)]:
        im.putpixel((x, y), BLACK)
        for (dx, dy, c) in [(-1, 0, LIGHT), (1, 0, WHITE), (0, -1, LIGHT), (1, -1, WHITE), (0, 1, MID)]:
            im.putpixel((x + dx, y + dy), c)
    stake(im, YELLOW)
    return im


if __name__ == '__main__':
    sheet = Image.new('RGB', (RW * 2, RH), KEY)
    sheet.paste(paint(ROVER_E), (0, 0))
    sheet.paste(paint(ROVER_W), (RW, 0))
    rover = finish(sheet)
    ice = finish(ice_tile())
    icerich = finish(icerich_tile())
    he3rich = finish(he3rich_tile())
    for name, im in (('moon-rover', rover), ('moon-ice', ice), ('moon-icerich', icerich), ('moon-he3rich', he3rich)):
        im.save(os.path.join(HERE, f'{name}.png'))
        im.resize((im.width * 8, im.height * 8), Image.NEAREST).save(os.path.join(HERE, f'{name}@8x.png'))
        im.save(os.path.join(MOON_BUILDINGS, f'{name}.png'))
    # a preview: both on regolith beside the garage, at 6x
    REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)
    garage = Image.open(os.path.join(HERE, 'moon_garage.png')).convert('RGBA')
    pv = Image.new('RGBA', (136, 48), REG + (255,))
    for yy in range(pv.height):
        for xx in range(pv.width):
            if rnd(xx, yy, 'reg') % 37 == 0: pv.putpixel((xx, yy), SPECK + (255,))
    pv.alpha_composite(garage, (4, 8))
    pv.alpha_composite(rover.crop((0, 0, RW, RH)), (56, 6))
    pv.alpha_composite(rover.crop((RW, 0, RW * 2, RH)), (56, 26))
    pv.alpha_composite(ice, (76, 20))
    pv.alpha_composite(icerich, (96, 20))
    pv.alpha_composite(he3rich, (116, 20))
    pv.convert('RGB').resize((pv.width * 6, pv.height * 6), Image.NEAREST).save(os.path.join(HERE, 'rover-preview@6x.png'))
    print('wrote moon-rover.png, moon-ice.png, moon-icerich.png, moon-he3rich.png and rover-preview@6x.png')

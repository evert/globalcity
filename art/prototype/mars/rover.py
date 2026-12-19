"""The Mars rover (docs/mars-rover.md): the city's rover on its rover test yard (client/src/yardrover.ts), in the
yard's practice map (client/src/roverpaint.ts) and out on Mars' map (client/src/marsmap.ts); client/src/marsroverart.ts
has its size and middle.

mars-rover.png: RW x RH art pixels, facing east then west, side by side. A Spirit/Opportunity-style rover: its solar
deck spread wide as wings over everything, dark blue cells in a light frame, seen from slightly above; a small body
under it, six wheels on the rocker-bogie legs (the far three peeking out between the near ones), the mast with its
camera head at the front, a whip aerial at the back. Upright, as small craft are, lit from the upper left, its shadow
to the east; driving west it is the same rover with the mast at the other end (never turned to face the viewer), as the
Moon rover (../moon/rover.py) is.

Run from anywhere: python3 art/prototype/mars/rover.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'moon'))
from _moon import *  # noqa: F401,F403
from _moon import KEY, KEY_SHADE, finish, MOON_BUILDINGS
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))   # (the moon helpers' own HERE came in with the * import)

RW, RH = 16, 11
INK = {'.': KEY, 's': KEY_SHADE, 'k': BLACK, 'd': DARK, 'm': MID, 'l': LIGHT, 'w': WHITE, 'b': BLUE, 'a': WATER,
       'o': ORANGE, 'y': YELLOW}
# facing east: the mast and its camera at the front (east), the aerial at the back
ROVER_E = [
    '..........wwk...',
    '..d........m....',
    '..d........l....',
    '..wlllllllllll..',
    '.lbbdbbdbbdbbdm.',
    'lbbdbbdbbdbbdbbm',
    '.lllllllllllllm.',
    '....wllllmss.s..',
    '..dkdddkdddkds..',
    '.mkk.mkk.mkks...',
    '..sssssssssss...',
]
# facing west: the mast at the west end, its camera looking west, the aerial at the back (east); the light still
# from the upper left
ROVER_W = [
    '...kww..........',
    '....m........d..',
    '....l........d..',
    '..wlllllllllll..',
    '.lbbdbbdbbdbbdm.',
    'lbbdbbdbbdbbdbbm',
    '.lllllllllllllm.',
    '....wllllmss.s..',
    '..dkdddkdddkds..',
    '.mkk.mkk.mkks...',
    '..sssssssssss...',
]


def paint(rows):
    assert len(rows) == RH
    im = Image.new('RGB', (RW, RH), KEY)
    for y, row in enumerate(rows):
        assert len(row) == RW, (y, row)
        for x, c in enumerate(row): im.putpixel((x, y), INK[c])
    return im


def on_ground(sprite, ground, scale):
    """The sprite over a patch of ground (its see-through shadow darkening it), scaled up."""
    pv = Image.new('RGBA', (sprite.width + 8, sprite.height + 8), ground + (255,))
    pv.alpha_composite(sprite, (4, 4))
    return pv.convert('RGB').resize((pv.width * scale, pv.height * scale), Image.NEAREST)


if __name__ == '__main__':
    sheet = Image.new('RGB', (RW * 2, RH), KEY)
    sheet.paste(paint(ROVER_E), (0, 0))
    sheet.paste(paint(ROVER_W), (RW, 0))
    rover = finish(sheet)
    rover.save(os.path.join(HERE, 'mars-rover.png'))
    rover.resize((rover.width * 8, rover.height * 8), Image.NEAREST).save(os.path.join(HERE, 'mars-rover@8x.png'))
    rover.save(os.path.join(MOON_BUILDINGS, 'mars-rover.png'))
    # a preview at 8x: both frames on Mars' red sand, beside the Moon rover's on its regolith
    moon = Image.open(os.path.join(HERE, '..', 'moon', 'moon-rover.png')).convert('RGBA')
    tiles = [on_ground(rover.crop((0, 0, RW, RH)), DIRT, 8), on_ground(rover.crop((RW, 0, RW * 2, RH)), DIRT, 8),
             on_ground(moon.crop((0, 0, 14, 10)), (0x9b, 0x98, 0x92), 8), on_ground(moon.crop((14, 0, 28, 10)), (0x9b, 0x98, 0x92), 8)]
    pv = Image.new('RGB', (sum(t.width + 8 for t in tiles), max(t.height for t in tiles)), BLACK)
    x = 0
    for t in tiles: pv.paste(t, (x, 0)); x += t.width + 8
    pv.save(os.path.join(HERE, 'mars-rover-preview@8x.png'))
    print('wrote mars-rover.png, mars-rover@8x.png and mars-rover-preview@8x.png')

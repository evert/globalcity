"""Sketches of the iron meteorite that unlocks steel: one tile, dark, shiny, pitted, as Opportunity's Heat Shield Rock
(Meridiani, 2005), a rusty film left in its hollows. Two versions; carried on the base rover; in the workshop's bay.
"""
from _mars import *  # noqa: F401,F403
from _mars import hsh

COL = {'.': None, 'k': (20, 20, 25), 'd': (44, 46, 55), 'm': (66, 70, 82), 'l': (98, 104, 120), 'h': (152, 160, 176), 'w': (240, 244, 250),
       'r': (84, 54, 42), 's': 0}
# A: a loaf with deep thumbprints (regmaglypts), as Heat Shield Rock
LOAF = ['................',
        '................',
        '.....kkkkk......',
        '...kklhhlmkk....',
        '..klhwwhlldmk...',
        '..khwhkkllhldk..',
        '.klhlkdrmhwldkk.',
        '.kmllmdmllmkkdk.',
        '.kdhlkllmkdrmdks',
        '.kdmlkdrlmmmkdks',
        '..kddmmmdkdddkss',
        '..kkddkdddkdksss',
        '....kkkkkkkksss.',
        '.....ssssssss...',
        '................',
        '................']
# B: an upright, sharp-edged block with deep hollows, as Block Island (Meridiani, 2009)
BLOCK = ['................',
         '.......kkkk.....',
         '.....kkhlmdk....',
         '....khwlmkddk...',
         '...klhllkrkdk...',
         '...khlmldkmddk..',
         '..klhkkmllmkdk..',
         '..khkrrkmlldmdk.',
         '.klmkrkkhlmkkdk.',
         '.kdlmkklmmkrkdks',
         '.kkdmmlmddmkddks',
         '..kddkdmkdddkkss',
         '...kkkkddkkkksss',
         '....sskkkkssss..',
         '................',
         '................']


def sprite(rows):
    im = Image.new('RGBA', (len(rows[0]), len(rows)))
    for y, row in enumerate(rows):
        assert len(row) == len(rows[0]), (y, row)
        for x, c in enumerate(row):
            if c == 's': im.putpixel((x, y), (0, 0, 0, 84))
            elif c != '.': im.putpixel((x, y), COL[c] + (255,))
    return im


# on the rover's deck, between its aerial and its mast, where it holds a crate (marsmap.ts held): 7 x 5
HELD = ['..kkk..',
        '.khwlk.',
        'khlkhmk',
        'klmrldk',
        '.kkddk.']


def boulder(i):
    """An ordinary rock of Mars' map (client/src/marsrocks.ts boulder), 20 x 20 from (-2, -2)."""
    ROCK, RIM, SHADE = [rgb(c) for c in (0xa08670, 0x7a6252, 0x5e4a3e, 0x45362d)], rgb(0x2a1e18), rgb(0x2e211b)
    q = lambda *a: hsh('rock', *a) % 1000 / 1000
    cx, cy, rx, ry = 7.5 + (q(i, 1) - .5) * 2, 8.5, 5.2 + q(i, 2) * 1.6, 4.2 + q(i, 3) * 1.2
    inside = lambda u, v: ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 + (q(u, v, i) - .5) * .25 <= 1
    im = Image.new('RGBA', (22, 22))
    for v in range(-2, 20):
        for u in range(-2, 20):
            if inside(u, v):
                l = ((u - cx) / rx + (v - cy) / ry) / 2
                c = ROCK[0 if l < -.45 else 1 if l < -.1 else 2 if l < .3 else 3]
                im.putpixel((u + 2, v + 2), (c if inside(u - 1, v) and inside(u, v - 1) and inside(u + 1, v) and inside(u, v + 1) else RIM) + (255,))
            elif inside(u - 2, v - 2): im.putpixel((u + 2, v + 2), SHADE + (255,))
    return im


def rover(load=True, west=False):
    """The base rover, the meteorite in its arm on the deck; 16 x 13, its picture 2 down."""
    sh = building('mars-rover'); im = Image.new('RGBA', (16, 13))
    im.alpha_composite(sh.crop((16 * west, 0, 16 * west + 16, 11)), (0, 2))
    if load: im.alpha_composite(sprite(HELD), (6 if west else 3, 0))
    return im


def workshop():
    """The workshop melting it: in its open bay a crucible tips the iron into a mould; its light on the bay's walls and on
    the yard. Its picture, and its lights."""
    HOT, HOT2, HOT3, HOT4 = (255, 240, 170), (255, 176, 56), (232, 96, 24), (112, 40, 22)
    day = building('mars_workshop').crop((0, 0, 64, 64)); lit = building('mars_workshop-night').crop((0, 0, 64, 64))
    p = day.load()
    bay = {(x, y) for y in range(23, 31) for x in range(14, 41) if p[x, y][3] == 255 and 18 + 23 - y <= x + 0 <= 41 + 23 - y}
    def dot(x, y, c, glow=True):
        day.putpixel((x, y), c + (255,)); lit.putpixel((x, y), c + (255,) if glow else (0, 0, 0, 0))
    for x, y in bay:
        d = math.hypot((x - 26) * .7, y - 28)
        dot(x, y, HOT3 if d < 2.6 else (170, 64, 24) if d < 4 or d < 5 and (x + y) % 2 else HOT4 if d < 7 else (52, 24, 20))
    for x, y in ((28, 24), (29, 24), (30, 24), (31, 24), (28, 25), (29, 25), (30, 25), (31, 25), (29, 26), (30, 26)): dot(x, y, (24, 22, 24), False)
    for x in (28, 29, 30): dot(x, 24, HOT)
    for x, y in ((27, 25), (27, 26), (26, 27), (26, 28)): dot(x, y, HOT)
    for x in range(22, 29): dot(x, 29, HOT if 24 <= x <= 26 else HOT2); dot(x, 30, (24, 22, 24), False)
    for y in range(31, 37):                              # on the yard
        for x in range(8, 38):
            d = math.hypot((x - 22) * .6, (y - 30) * 1.3); k = 90 if d < 4 else 52 if d < 7 else 0
            if k and (d < 6 or (x + y) % 2):
                c = p[x, y]; p[x, y] = tuple(round(a + (b - a) * k / 255) for a, b in zip(c, (255, 130, 40))) + (255,)
                if lit.getpixel((x, y))[3] == 0: lit.putpixel((x, y), (255, 130, 40, k))
    return day, lit

"""The iron meteorite that unlocks steel: one tile, dark, shiny, pitted, as Opportunity's Heat Shield Rock (Meridiani,
2005), a rusty film left in its hollows. On the ground, in the base rover's arm, and melting in the workshop.

python3 art/prototype/mars/meteorite.py          # the sprites, into client/public/assets

buildings/mars_meteorite.png           16 x 16, one tile, its shadow with it
buildings/mars_meteorite-held.png      7 x 5: on a rover's deck, where a crate would be (HELD_AT)
buildings/mars_workshop-melt.png       the workshop melting it, as many frames as its -work.png; -night: its lights, two
                                       frames as mars_workshop-night.png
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


HELD_AT = {'east': (-5, -9), 'west': (-2, -9)}           # its top left, art px from the rover's middle (marsmap.ts held)
SHOP_FRAMES, POUR = 64, 16                               # the workshop's work frames (modules/new.py); a pour and what follows

HOT, HOT2, HOT3, HOT4 = (255, 240, 170), (255, 176, 56), (232, 96, 24), (112, 40, 22)
INK = (24, 22, 24)


def bay(im):
    """The pixels of the workshop's open door, on its picture `im` (without what stands in it)."""
    p = im.load()
    return {(x, y) for y in range(23, 31) for x in range(14, 41) if p[x, y][3] == 255 and 41 - y <= x <= 64 - y}


def melting(f):
    """Frame f of the workshop melting it: in its open door a crucible tips the iron into a mould, which cools; its light on
    the door's walls and on the yard. The picture, and {pixel: colour} of what shines."""
    t = f % POUR; pours = 4 <= t < 12
    im = building('mars_workshop').crop((0, 0, 64, 64)); p = im.load(); lit = {}
    def dot(x, y, c, shines=True):
        p[x, y] = c + (255,)
        if shines: lit[x, y] = c + (255,)
        else: lit.pop((x, y), None)
    big = .6 if pours else 0
    for x, y in bay(im):
        d = math.hypot((x - 26) * .7, y - 28) - big + (hsh('fl', x, y, t // 2) % 3 - 1) * .2
        dot(x, y, HOT3 if d < 2 else (170, 64, 24) if d < 3.6 or d < 4.6 and (x + y) % 2 else HOT4 if d < 7 else (52, 24, 20))
    tilt = 1 if pours else 0                             # the crucible, upright or tipped to the west
    for x, y in [(x, y) for y in (24, 25) for x in range(28, 32)] + [(29, 26), (30, 26)]: dot(x, y, INK, False)
    for x in (28, 29, 30): dot(x, 24, HOT if x < 30 or not tilt else HOT2)
    if tilt:
        dot(28, 25, HOT2)
        for i, (x, y) in enumerate(((27, 25), (27, 26), (26, 27), (26, 28))): dot(x, y, HOT if (i - t) % 3 else (255, 252, 226))
    full = min(7, max(0, t - 4)) if t < 12 else 7        # the mould fills, then cools
    for x in range(22, 29):
        on = abs(x - 26) * 2 <= full + 1
        dot(x, 29, (HOT if t < 12 and abs(x - 26) < 2 else HOT2 if t < 14 else HOT3) if on and t >= 5 else HOT4)
        dot(x, 30, INK, False)
    for y in range(31, 37):                              # on the yard
        for x in range(8, 38):
            d = math.hypot((x - 22) * .6, (y - 30) * 1.3) - big; k = 90 if d < 4 else 52 if d < 6.4 else 0
            if k and p[x, y][3] == 255:
                p[x, y] = tuple(round(a + (b - a) * k / 255) for a, b in zip(p[x, y], (255, 130, 40))) + (255,)
                lit[x, y] = (255, 130, 40, k)
    return im, lit


def workshop(f=6):
    """Frame f, and its lights by night."""
    im, lit = melting(f); night = building('mars_workshop-night').crop((0, 0, 64, 64))
    for q in bay(building('mars_workshop')): night.putpixel(q, (0, 0, 0, 0))
    for q, c in lit.items():
        if c[3] == 255 or not night.getpixel(q)[3]: night.putpixel(q, c)
    return im, night


if __name__ == '__main__':
    def save(name, im):
        at = os.path.join(ASSETS, 'buildings', name + '.png'); im.save(at, optimize=True); print(name, im.size, os.path.getsize(at), 'bytes')
    save('mars_meteorite', sprite(LOAF)); save('mars_meteorite-held', sprite(HELD))
    strip, night = Image.new('RGBA', (64 * SHOP_FRAMES, 64)), Image.new('RGBA', (128, 64))
    for f in range(SHOP_FRAMES): strip.paste(melting(f)[0], (64 * f, 0))
    blink = building('mars_workshop-night')
    for i in (0, 1):
        im = workshop(6)[1]; b = blink.crop((64 * i, 0, 64 * i + 64, 64)); a = blink.crop((0, 0, 64, 64))
        for y in range(64):
            for x in range(64):                          # (what blinks: its red lamp)
                if a.getpixel((x, y)) != b.getpixel((x, y)): im.putpixel((x, y), b.getpixel((x, y)))
        night.paste(im, (64 * i, 0))
    save('mars_workshop-melt', strip); save('mars_workshop-melt-night', night)

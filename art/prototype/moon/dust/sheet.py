"""The proposal's picture for a phone: the three states, then a row of eight arrays beside a landing pad by day and
by night, and the same base with its pad eight tiles away. Everything is the game's own art (client/public/assets/
buildings) and dust.py's two pictures, 3 screen pixels to an art pixel: the map's 16 px tiles on a phone.

Run after dust.py: python3 art/prototype/moon/dust/sheet.py [out.png]
"""
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from _moon import MOON_BUILDINGS, KEY, KEY_SHADE, KEY_DEEP, bootprints, canvas, finish, person  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

T, W, Z = 16, 360, 3
GROUND, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)          # biomeart.ts Regolith3
NIGHT, DIM = (6, 10, 34), 0.6 * 0.8                             # night.ts NIGHT_MAX, renderer.ts NIGHT_CITY_DIM
BACK, INK = (18, 22, 30), (226, 230, 236)
FONT = next(p for p in ('/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
                        '/usr/share/fonts/liberation-sans-fonts/LiberationSans-Bold.ttf', '/usr/share/fonts/liberation-sans/LiberationSans-Bold.ttf') if os.path.exists(p))


def load(name):
    for d in (HERE, MOON_BUILDINGS):
        p = os.path.join(d, f'{name}.png')
        if os.path.exists(p): return Image.open(p).convert('RGBA')
    return None


SOLAR = [load('moon_solar'), load('moon_solar-dusty'), load('moon_solar-dusty2')]


def ground(w, h, craters=()):
    im = Image.new('RGBA', (w, h), GROUND + (255,))
    p = im.load()
    for y in range(h):
        for x in range(w):
            if ((x * 73856093) ^ (y * 19349663) ^ 83492791) % 65536 % 37 == 0: p[x, y] = SPECK + (255,)
    for cx, cy, r in craters:
        for y in range(max(0, cy - r - 1), min(h, cy + r + 2)):
            for x in range(max(0, cx - r - 1), min(w, cx + r + 2)):
                d = math.hypot(x - cx, y - cy)
                if d < r - 1: p[x, y] = (0x84, 0x81, 0x7b, 255)
                elif d < r + 1: p[x, y] = ((0xcf, 0xcc, 0xc6) if x < cx else SPECK) + (255,)
    return im


def cleaner(w, h, feet, path):
    """The Moon art's own astronaut (_moon.py person), at work, with the bootprints to where it stands."""
    im = Image.new('RGB', (w, h), KEY)
    bootprints(im, path, 'dust')
    person(im, *feet)
    return finish(im)


def scene(w, h, things, arrays, crew=None, craters=(), night=False):
    """A stretch of a base: `things` (name, tile x, tile y), `arrays` (tile x, tile y, dust 0 to 2)."""
    im = ground(w, h, craters)
    ox = 4
    for x, y, d in arrays: im.alpha_composite(SOLAR[d], (ox + x * T, y * T))
    for n, x, y in things:
        im.alpha_composite(load(n), (ox + round(x * T), round(y * T)))
    if crew: im.alpha_composite(cleaner(w, h, *crew))
    if night:
        im = Image.blend(im.convert('RGB'), Image.new('RGB', im.size, NIGHT), DIM).convert('RGBA')
        for n, x, y in things:
            lit, day = load(f'{n}-night'), load(n)
            if lit: im.alpha_composite(lit.crop((0, 0, day.width, day.height)), (ox + round(x * T), round(y * T)))
    return im.convert('RGB')


def big(im, z): return im.resize((im.width * z, im.height * z), Image.NEAREST)


# the base: a pad with its lander, the arrays in a row from it, the rest of the base behind them
BASE = [('moon_habitat', 5, .5), ('moon_fuelcell', 9, 1), ('moon_hydroponics', 13, 1), ('moon_dish', 18.5, .5)]
PAD = [('moon_pad', 0, 2), ('moon_lander', 1, 3)]
ROW = [(4 + 2 * k, 4, d) for k, d in enumerate((2, 2, 1, 1, 0, 0, 0, 0))]
CREW = ((4 * T + 4 + 12, 6 * T + 1), [(4 * T + 4 + 15, 6 * T + 4), (4 * T + 58, 6 * T + 5), (4 * T + 67, 6 * T + 1), (4 * T + 67, 4 * T - 4)])
CRATERS = [(330, 112, 7), (150, 112, 5)]
H = 122
beside = scene(W, H, BASE + PAD, ROW, CREW, CRATERS)
beside_night = scene(W, H, BASE + PAD, ROW, CREW, CRATERS, night=True)
away = scene(W, H, PAD + [('moon_habitat', 6.5, 3)],
             [(12 + 2 * (k % 4), 2 + 2 * (k // 4), 0) for k in range(8)], None, [(90, 14, 6), (300, 12, 8)])


def main(out):
    font, small = ImageFont.truetype(FONT, 40), ImageFont.truetype(FONT, 32)
    parts = []
    states = Image.new('RGB', (1080, 10 * 34 + 62), BACK)
    g = ground(108, 34)
    for k, s in enumerate(SOLAR): g.alpha_composite(s, (3 + 35 * k, 1))
    states.paste(big(g.convert('RGB'), 10), (0, 62))
    d = ImageDraw.Draw(states)
    for k, t in enumerate(('Clean', 'Dusty', 'Very dusty')): d.text((30 + 350 * k, 6), t, INK, font)
    parts.append(states)
    for t, im, z in (('Pad beside the arrays', beside, 3), ('Night', beside_night, 3), ('Pad 8 tiles away', away, 3)):
        p = Image.new('RGB', (1080, 62 + im.height * z), BACK)
        ImageDraw.Draw(p).text((30, 6), t, INK, font)
        p.paste(big(im, z), (0, 62))
        parts.append(p)
    close = beside.crop((4 * T - 2, 4 * T - 3, 4 * T - 2 + 108, 4 * T + 42))
    p = Image.new('RGB', (1080, 62 + close.height * 10), BACK)
    ImageDraw.Draw(p).text((30, 6), 'Crew cleaning', INK, font)
    p.paste(big(close, 10), (0, 62))
    parts.append(p)
    sheet = Image.new('RGB', (1080, sum(p.height for p in parts) + 18 * (len(parts) + 1)), BACK)
    y = 18
    for p in parts: sheet.paste(p, (0, y)); y += p.height + 18
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'sheet.png'))

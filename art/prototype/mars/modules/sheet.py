"""Review sheets for the Mars modules (written to $SHEETS, the scratchpad by default):

  mars-modules-compare.png   each Moon module on regolith beside its Mars version on rust, at 4x
  mars-modules-landers.png   the parked landers and the pad, beside the landing sprites and the habitat, at 4x
  mars-modules-base.png      a small Mars base on rust, with the survey rover, at game scale and at 2x: day and night
                             (the night as the Moon's composite makes it: everything at 30 %, then the lights)
  mars-modules-new.png       the new battery, fuel plant and crate beside Moon modules, at 4x and game scale

Run after modules.py and new.py: python3 art/prototype/mars/modules/sheet.py
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _mars import BUILDINGS, SHEETS, RUSTS, rust_ground, rnd  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

T = 16
BG = (40, 36, 34, 255)
REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)


def load(name):
    return Image.open(os.path.join(BUILDINGS, f'{name}.png')).convert('RGBA')


def regolith(w, h):
    im = Image.new('RGBA', (w, h), REG + (255,))
    p = im.load()
    for y in range(h):
        for x in range(w):
            if rnd(x, y, 'reg') % 37 == 0: p[x, y] = SPECK + (255,)
    return im


def on(ground, img, pad=4):
    g = ground(img.width + pad * 2, img.height + pad * 2)
    g.alpha_composite(img, (pad, pad))
    return g


def zoom(im, s):
    return im.resize((im.width * s, im.height * s), Image.NEAREST)


def row_sheet(rows, s, gap=6):
    """rows of images, each row left to right, zoomed s times, on the dark background."""
    W = max(sum(i.width * s + gap for i in r) for r in rows) + gap
    H = sum(max(i.height for i in r) * s + gap for r in rows) + gap
    out = Image.new('RGBA', (W, H), BG)
    y = gap
    for r in rows:
        x = gap
        for i in r:
            out.paste(zoom(i, s), (x, y)); x += i.width * s + gap
        y += max(i.height for i in r) * s + gap
    return out


def first(name, frames):
    im = load(name)
    return im.crop((0, 0, im.width // frames, im.height))


def compare():
    pairs = ['habitat', 'control', 'lab', 'hydroponics', 'tank', 'dish', 'garage', 'solar', 'solar-dusty',
             'solar-verydusty', 'canister_water', 'canister_oxygen', 'canister_hydrogen', 'canister_food', 'icemine']
    rows, row, width = [], [], 0
    for n in pairs:
        moon, mars = on(regolith, load(f'moon_{n}')), on(lambda w, h: rust_ground(w, h, 3), load(f'mars_{n}'))
        pair = Image.new('RGBA', (moon.width * 2 + 2, moon.height), BG)
        pair.paste(moon, (0, 0)); pair.paste(mars, (moon.width + 2, 0))
        if width + pair.width > 300 and row: rows.append(row); row, width = [], 0
        row.append(pair); width += pair.width + 3
    rows.append(row)
    return row_sheet(rows, 4)


def landers():
    cargo = load('marscargo-lander').crop((144, 0, 192, 44))
    crew = load('marscrew-lander').crop((0, 0, 32, 60))
    rust = lambda w, h: rust_ground(w, h, 3)
    top = [on(rust, cargo), on(rust, crew), on(rust, load('mars_lander')), on(rust, load('mars_lander_crew')),
           on(rust, load('mars_habitat')), on(regolith, load('moon_lander'))]
    pads = []
    for lander in ('mars_lander', 'mars_lander_crew', None):
        g = rust(88, 88)
        g.alpha_composite(load('mars_pad'), (4, 4))
        if lander: g.alpha_composite(load(lander), (4 + 16, 4 + 16))
        pads.append(g)
    mg = regolith(72, 72); mg.alpha_composite(load('moon_pad'), (4, 4)); mg.alpha_composite(load('moon_lander'), (20, 20))
    pads.append(mg)
    return row_sheet([top, pads], 4)


# a small Mars base, tiles (top-left of each footprint)
BASE = [('mars_pad', 1, 1), ('mars_lander', 2, 2), ('mars_pad', 7, 1), ('mars_lander_crew', 8, 2),
        ('mars_dish', 21, 1), ('mars_habitat', 13, 7), ('mars_control', 17, 7), ('mars_lab', 13, 11),
        ('mars_hydroponics', 17, 11), ('mars_garage', 21, 8), ('mars_icemine', 20, 13),
        ('mars_tank', 9, 9), ('mars_tank', 9, 11), ('mars_canister_water', 12, 15), ('mars_canister_food', 13, 15),
        ('mars_canister_oxygen', 14, 15), ('mars_crate', 15, 15), ('mars_crate', 16, 15),
        ('mars_battery', 1, 14), ('mars_battery', 4, 14), ('mars_fuelplant', 9, 14), ('mars_fuelplant', 16, 15)]
BASE += [('mars_solar', x, y) for x in (1, 3, 5) for y in (8, 10, 12)]
BASE += [('mars_solar-dusty', 7, 8), ('mars_solar-verydusty', 7, 10)]
FRAMES = {'mars_lander': 1, 'mars_lander_crew': 1}


def base():
    GW, GH = 26, 19
    have = [(n, x, y) for (n, x, y) in BASE if os.path.exists(os.path.join(BUILDINGS, f'{n}.png'))]
    # (the second fuel plant only when it doesn't overlap: the layout is for review)
    have = [b for b in have if not (b[0] == 'mars_fuelplant' and b[1] == 16)]
    scene = rust_ground(GW * T, GH * T, 3)
    # a patch of darker rust and one of bright dust, as on the game's Mars
    p = scene.load()
    for y in range(scene.height):
        for x in range(scene.width):
            if (x - 330) ** 2 + (y - 60) ** 2 < 50 ** 2 and rnd(x, y, 'p') % 3: p[x, y] = RUSTS[2][0] + (255,)
            if (x - 60) ** 2 + (y - 290) ** 2 < 40 ** 2 and rnd(x, y, 'q') % 3: p[x, y] = RUSTS[4][0] + (255,)
    track = load('moon_track')
    TRACK = {(x, 13) for x in range(3, 20)} | {(12, y) for y in range(5, 17)} | {(x, 5) for x in range(5, 13)}
    for (n, x, y) in have:
        im = load(n)
        w, h = im.width // T // FRAMES.get(n, 1), im.height // T
        TRACK -= {(x + a, y + b) for a in range(w) for b in range(h)}
    for (x, y) in sorted(TRACK):
        m = ((x, y - 1) in TRACK) * 1 | ((x + 1, y) in TRACK) * 2 | ((x, y + 1) in TRACK) * 4 | ((x - 1, y) in TRACK) * 8
        scene.alpha_composite(track.crop((m * T, 0, m * T + T, T)), (x * T, y * T))
    for (n, x, y) in sorted(have, key=lambda b: (b[0] != 'mars_pad', b[2], -b[1])):
        scene.alpha_composite(load(n), (x * T, y * T))
    # the survey rover (mars-rover.png, its first 16x11 frame) out on the track by the garage, and one by the crates
    rover = load('mars-rover').crop((0, 0, 16, 11))
    for (x, y) in ((18 * T + 2, 13 * T + 1), (17 * T + 2, 15 * T + 3)): scene.alpha_composite(rover, (x, y))
    night = Image.eval(scene.convert('RGB'), lambda v: v * 30 // 100).convert('RGBA')
    for (n, x, y) in have:
        path = os.path.join(BUILDINGS, f'{n}-night.png')
        if os.path.exists(path):
            ni = Image.open(path).convert('RGBA')
            fw = load(n).width
            night.alpha_composite(ni.crop((0, 0, fw, ni.height)), (x * T, y * T))
    W, H = scene.size
    out = Image.new('RGBA', (W * 4 + 8, H * 3 + 8), BG)
    out.paste(scene, (0, 0)); out.paste(night, (W + 8, 0))
    out.paste(zoom(scene, 2), (0, H + 8)); out.paste(zoom(night, 2), (W * 2 + 8, H + 8))
    return out


def new():
    rust = lambda w, h: rust_ground(w, h, 3)
    names = [n for n in ('mars_battery', 'mars_fuelplant', 'mars_crate', 'mars_tank', 'mars_habitat', 'mars_canister_water')
             if os.path.exists(os.path.join(BUILDINGS, f'{n}.png'))]
    row = [on(rust, load(n)) for n in names]
    nrow = []
    for n in names:
        path = os.path.join(BUILDINGS, f'{n}-night.png')
        dark = Image.eval(on(rust, load(n)).convert('RGB'), lambda v: v * 30 // 100).convert('RGBA')
        if os.path.exists(path):
            ni = Image.open(path).convert('RGBA')
            dark.alpha_composite(ni.crop((0, 0, load(n).width, ni.height)), (4, 4))
        nrow.append(dark)
    big = row_sheet([row, nrow], 4)
    small = row_sheet([row], 1)
    out = Image.new('RGBA', (big.width, big.height + small.height), BG)
    out.paste(big, (0, 0)); out.paste(small, (0, big.height))
    return out


if __name__ == '__main__':
    for name, fn in (('compare', compare), ('landers', landers), ('base', base), ('new', new)):
        path = os.path.join(SHEETS, f'mars-modules-{name}.png')
        fn().convert('RGB').save(path)
        print(path)

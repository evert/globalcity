"""The game's tile sheet at 32 px a tile, for land seen from a farm: tiles.png with every kind where the 16 px sheet has it
(kind i at column i % 16, row i // 16). Bare ground, woods, water, shores and paved roads are drawn anew (land32.py); every
other kind is the 16 px art fitted in by city32.py. The city's custom buildings are fitted the same way.

  python3 art/prototype/farm/hires/tiles32.py   -> client/public/assets/farm32/tiles.png, ground.png, buildings/*.png,
                                                   colours.json
"""
import json
import os
import re
from PIL import Image
from land32 import *  # noqa
import city32 as C
import scene as S16
from fields32 import OUT32

SHEET = S16.SHEET.convert('RGBA')
COUNT = SHEET.width // 16 * (SHEET.height // 16)


def old(i, w=1, hh=1):
    o = Image.new('RGBA', (w * 16, hh * 16))
    for k in range(w * hh):
        o.paste(S16.cell(SHEET, i + k), (k % w * 16, k // w * 16))
    return o


# ---- woods: the same crowns in every tile, so that those over an edge meet; pulled in from the open sides ----
CROWNS = [(8, 6, 10), (24, 9, 9), (7, 21, 9), (23, 24, 10)]


def woods_tile(m, kind):
    """m: the sides where the woods go on."""
    im = Image.new('RGBA', (T * (kind + 1), T))
    ground(im, kind, 0)
    im = im.crop((kind * T, 0, kind * T + T, T))
    n, e, s, w = m & 1, m & 2, m & 4, m & 8
    x0, y0, x1, y1 = 0 if w else 5, 0 if n else 4, 31 if e else 24, 31 if s else 20

    def pull(a, b, r, ox=0, oy=0):
        a, b = a + ox * T, b + oy * T
        if not w and ox == 0:
            a = max(a, r + 1)
        if not e and ox == 0:
            a = min(a, 28 - r)
        if not n and oy == 0:
            b = max(b, r + 1)
        if not s and oy == 0:
            b = min(b, 25 - r)
        return a, b
    spots = []
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            if (ox and not (w if ox < 0 else e)) or (oy and not (n if oy < 0 else s)):
                continue
            for k, (a, b, r) in enumerate(CROWNS):
                if not ox and not oy and kind % 3 == 1:  # (the inner crowns may differ from kind to kind)
                    r -= k % 2
                spots.append((*pull(a, b, r, ox, oy), r, k * 3 + 1))
    for a, b, r, _ in spots:
        for j in range(-r, r + 6):
            for i in range(-r, r + 6):
                if (i - 3) ** 2 + (j - 5) ** 2 <= r * r and get(im, a + i, b + j) in (DIRT, DK):
                    put(im, a + i, b + j, SAND)
    for y in range(y0 + 3 * (not n), y1 + 1):
        for x in range(x0 + 2 * (not w), x1 + 1):
            put(im, x, y, FOREST)
    big = Image.new('RGBA', (3 * T, 3 * T))  # (a crown's leaves by its place in it, so that the two halves match)
    for a, b, r, seed in sorted(spots, key=lambda q: (q[1], q[0])):
        big.paste((0, 0, 0, 0), (0, 0, 3 * T, 3 * T))
        crown(big, 48, 48, r, seed, shadow=False)
        o = big.crop((48 - r - 2, 48 - r - 2, 48 + r + 3, 48 + r + 3))
        layer = Image.new('RGBA', (T, T))
        layer.paste(o, (a - r - 2, b - r - 2))
        im.alpha_composite(layer)
    return im


def shore_tile(i):
    pic = old(i)
    im = Image.new('RGBA', (T * 21, T))
    ground(im, i, 0)
    # the picture on its own, its edge pixels going on outside it
    water(im, _Shift(pic, i * 16), [(i, 0)])
    return im.crop((i * T, 0, i * T + T, T))


class _Shift:
    """A tile's picture as if it lay `dx` px along, repeated beyond its edges."""
    def __init__(self, pic, dx):
        self.pic, self.dx = pic, dx
        self.width, self.height = 10 ** 6, 10 ** 6

    def getpixel(self, p):
        return self.pic.getpixel((min(15, max(0, p[0] - self.dx)), min(15, max(0, p[1]))))


BENDS = (68, 69, 70, 71)
MASKS = {66: 10, 67: 5, 73: 7, 72: 11, 75: 13, 74: 14, 76: 15}


def road_tile(i):
    if i in MASKS:
        im = Image.new('RGBA', (T, T))
        road(im, 0, 0, MASKS[i])
        if i == 76:  # the crossing of two roads keeps its markings and its light
            top = C.double(old(i))
            for y in range(T):
                for x in range(T):
                    c = top.getpixel((x, y))
                    if c[:3] in (LG, LEAF, RED) or c[:3] == K and 10 < x < 22 and 8 < y < 24:
                        im.putpixel((x, y), c)
        return im
    im = C.settle(old(i), i % 4, 0, 1, 1)
    for y in range(T):
        for x in range(T):
            if im.getpixel((x, y))[:3] == DK and h(x // 3, y // 2, 61) < 0.06:
                put(im, x, y, TAR2)
    return im


def with_cars(base, i):
    """The base road's new picture with what the 16 px traffic kind i has more than its own base."""
    im = road_tile(base)
    a, b = old(base), old(i)
    for y in range(16):
        for x in range(16):
            if a.getpixel((x, y)) != b.getpixel((x, y)):
                im.paste(b.getpixel((x, y)), (2 * x, 2 * y, 2 * x + 2, 2 * y + 2))
    return im


# made of loose specks: rubble, flood, fire, explosions, burnt woods, sinkholes. Smoothing would knot them
DITHERED = {*range(44, 64), *range(860, 884), *range(1041, 1045), *range(1632, 1680), 38, 39}
BLOCKS = [(240, 3)] + [(261 + 9 * k, 3) for k in range(39)] + [(612 + 9 * k, 3) for k in range(9)] + [(693, 4), (709, 6), (745, 4), (761, 3), (770, 3), (779, 4), (795, 4), (811, 4), (960, 4), (976, 3), (985, 4), (1001, 4), (1552, 3), (1561, 3), (1570, 3)]


def tiles():
    o = Image.new('RGBA', (16 * T, COUNT // 16 * T))

    def place(i, im):
        o.paste(im, (i % 16 * T, i // 16 * T))
    for i in range(COUNT):
        place(i, C.double(old(i)) if i in DITHERED else C.settle(old(i), i % 5, i // 16 % 7, 1, 1))
    for b, n in BLOCKS:
        pic = C.settle(old(b, n, n), 1, 1, n, n)
        for k in range(n * n):
            place(b + k, pic.crop((k % n * T, k // n * T, k % n * T + T, k // n * T + T)))
    g = Image.new('RGBA', (2 * T, T))
    ground(g, 0, 0)
    ground(g, 1, 0)
    place(0, g.crop((0, 0, T, T)))
    place(1, g.crop((T, 0, 2 * T, T)))
    for i in range(2, 21):
        place(i, shore_tile(i))
    for m, i in enumerate(S16.TREE):
        if m in (3, 6, 7, 9, 11, 12, 13, 14, 15):
            place(i, woods_tile(m, i))
            if i != 37:
                place(i - 8, woods_tile(m, i - 8))
    for i in range(40, 44):
        place(i, woods_tile(15, i))
    for i in list(MASKS) + list(BENDS):
        place(i, road_tile(i))
        for more in range(80 - 64, 208 - 64, 16):
            if i + more <= 206:
                place(i + more, with_cars(i, i + more))
    return o


def ground_sheet():
    g = Image.new('RGBA', (4 * T, 4 * T))
    for y in range(4):
        for x in range(4):
            ground(g, x, y)
    return g


def buildings():
    src = open(os.path.join(ROOT, 'shared/src/tools.ts')).read()
    out = os.path.join(OUT32, 'buildings')
    os.makedirs(out, exist_ok=True)
    for name, body in re.findall(r"^  (\w+): \{((?:(?!^  \w+: \{).)*?image: '/assets/buildings/\w+\.png')", src, re.M | re.S):
        if name.startswith(('moon_', 'mars_')) or 'moonbase' in body:
            continue
        w, hh = int(re.search(r'\bw: (\d+)', body)[1]), int(re.search(r'\bh: (\d+)', body)[1])
        file = re.search(r"/(\w+\.png)'", body)[1]
        im = Image.open(os.path.join(ROOT, 'client/public/assets/buildings', file)).convert('RGBA')
        if im.width % (w * 16) or im.height % (hh * 16):
            print('skipped', name, im.size, w, hh)
            continue
        o = Image.new('RGBA', (im.width * 2, im.height * 2))
        for a in range(0, im.width, w * 16):
            for b in range(0, im.height, hh * 16):
                o.paste(C.settle(im.crop((a, b, a + w * 16, b + hh * 16)), 0, 0, w, hh), (2 * a, 2 * b))
        o.save(os.path.join(out, file), optimize=True)


# ---- the recolouring: the Micropolis colours of biomeart.ts, and the few between them that this art adds ----
WETBANK, SHALLOW = rgb(0x6a5430), rgb(0x9c9cf4)
ICE, ICEDK = rgb(0xd2e6f4), rgb(0x9cc4e0)


def mix(a, b, t):
    return tuple(round(p + (q - p) * t) for p, q in zip(a, b))


def swaps(biome, parts, frozen=False):
    """Colour -> colour for a biome. parts: 'dirt', 'speck', 'bank', 'leaf'."""
    p = BIOMES[biome]
    m = {}
    if 'dirt' in parts:
        m[DIRT] = p['dirt']
    if 'speck' in parts:
        m[DK], m[K] = p['speck'], p['speck2']
    if 'bank' in parts:
        m[SAND] = p['bank']
        m[WETBANK] = WETBANK if biome == 'temperate' else mix(p['bank'], (60, 50, 40), 0.45)
        m[SHADE[SAND]] = SHADE[SAND] if biome == 'temperate' else mix(p['bank'], (60, 50, 40), 0.3)
    if 'leaf' in parts:
        m[LEAF], m[FOREST] = p['leaf'], p['leafDark']
        m[DEEP] = DEEP if biome == 'temperate' else mix(p['leafDark'], (0, 0, 0), 0.32)
        m[PALEST] = PALEST if biome == 'temperate' else mix(p['leaf'], (255, 255, 255), 0.35)
    if frozen:
        m[WATER], m[BLUE], m[SHALLOW] = ICE, ICEDK, rgb(0xe4f0f8)
    return {a: b for a, b in m.items() if a != b}


PALEST = rgb(0x5cf25c)
# which parts are swapped where
PARTS = {'ground': ('dirt', 'speck', 'bank'), 'shore': ('dirt', 'speck', 'bank'), 'woods': ('dirt', 'speck', 'bank', 'leaf'), 'parks': ('dirt', 'leaf', 'bank'), 'other': ('dirt',),
         'fields': ('leaf',), 'track': ('bank', 'leaf'), 'fence': ('bank',), 'pasture': ('dirt', 'bank', 'leaf'), 'buildings': ('dirt', 'bank', 'leaf')}


def recolour32(im, biome, what, frozen=False):
    m = swaps(biome, PARTS[what], frozen)
    if not m:
        return im
    im = im.copy()
    im.putdata([(*m[p[:3]], p[3]) if p[:3] in m and p[3] == 255 else p for p in im.convert('RGBA').getdata()])
    return im


def colours():
    def hx(c):
        return '#%02x%02x%02x' % c
    o = {what: {b: {hx(a): hx(c) for a, c in swaps(b, parts).items()} for b in BIOMES} for what, parts in PARTS.items()}
    o['ice'] = {hx(a): hx(c) for a, c in ((WATER, ICE), (BLUE, ICEDK), (SHALLOW, rgb(0xe4f0f8)))}
    json.dump(o, open(os.path.join(OUT32, 'colours.json'), 'w'), indent=1)


def main():
    os.makedirs(OUT32, exist_ok=True)
    tiles().save(os.path.join(OUT32, 'tiles.png'), optimize=True)
    ground_sheet().save(os.path.join(OUT32, 'ground.png'), optimize=True)
    buildings()
    colours()


if __name__ == '__main__':
    main()

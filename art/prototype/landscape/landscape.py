"""Landscape variants, to break up the repetition of Micropolis' one ground tile, one forest interior and one open
water tile. Only the colours the biome recolouring swaps (shared/src/biomeart.ts: dirt, its two specks, the bank,
the two leaf greens, the two waters), so every variant takes each biome's colours like the originals.

Writes ground_<n>.png, forest_<n>.png, water_<n>.png and, for review, _field_<biome>.png: one field drawn with
today's tiles and with the variants, picked per tile from a hash of its position."""
import os, sys, hashlib, math
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..', '..')
TILES = Image.open(os.path.join(ROOT, 'client', 'public', 'assets', 'micropolis', 'tiles.png')).convert('RGB')
def tile(i): return TILES.crop(((i % 16) * 16, (i // 16) * 16, (i % 16) * 16 + 16, (i // 16) * 16 + 16))

h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, SPECK, SPECK2, BANK = h(0xcc7f66), h(0x3f3f3f), h(0x000000), h(0x997f4c)
LEAF, LEAFD, WATER, WATERD = h(0x00e600), h(0x007f00), h(0x6666e6), h(0x0000e6)

def rnd(*a):
    return int.from_bytes(hashlib.md5(':'.join(map(str, a)).encode()).digest()[:4], 'little')

def px(im, x, y, c):
    if 0 <= x < 16 and 0 <= y < 16: im.putpixel((x, y), c)

# ---------------------------------------------------------------- ground
def specks(seed, n, dark2=0):
    """Plain ground with n specks scattered (not on a grid), a few of them the darker speck."""
    im = Image.new('RGB', (16, 16), DIRT)
    for k in range(n):
        x, y = rnd(seed, k, 'x') % 16, rnd(seed, k, 'y') % 16
        px(im, x, y, SPECK2 if k < dark2 else SPECK)
    return im

def pebbles(seed):
    im = specks(seed, 2)
    cx, cy = 5 + rnd(seed, 'c') % 6, 5 + rnd(seed, 'd') % 6
    for (dx, dy, c) in [(0, 0, SPECK), (1, 0, BANK), (2, 1, SPECK), (0, 2, BANK), (1, 2, SPECK2), (3, 2, BANK), (2, 3, SPECK)]:
        px(im, cx + dx, cy + dy, c)
    return im

def patch(seed):
    """A darker patch of earth: an irregular blob of the bank colour, dithered at its edge."""
    im = specks(seed, 2)
    cx, cy, r = 4 + rnd(seed, 'c') % 8, 4 + rnd(seed, 'd') % 8, 1.6 + (rnd(seed, 'r') % 10) / 12
    sx, sy = 0.7 + (rnd(seed, 'sx') % 6) / 10, 0.7 + (rnd(seed, 'sy') % 6) / 10   # stretched one way or the other
    for y in range(16):
        for x in range(16):
            d = math.hypot((x - cx) * sx, (y - cy) * sy) + (rnd(seed, x, y) % 10) / 8
            if d < r or (d < r + 1.2 and rnd(seed, x, y, 'e') % 3 == 0): px(im, x, y, BANK)
    return im

def tuft(seed, n=1):
    im = specks(seed, 2)
    for k in range(n):
        x, y = 3 + rnd(seed, k, 'tx') % 10, 4 + rnd(seed, k, 'ty') % 9
        for (dx, dy, c) in [(0, 0, LEAFD), (1, -1, LEAF), (2, 0, LEAFD), (1, 0, LEAFD), (-1, -1, LEAF)]:
            px(im, x + dx, y + dy, c)
    return im

def rock(seed):
    """A small rock: lit (bank) on its north-west, the specks on its south-east, its shadow east."""
    im = specks(seed, 2)
    x, y = 5 + rnd(seed, 'c') % 6, 5 + rnd(seed, 'd') % 6
    for (dx, dy, c) in [(0, 0, BANK), (1, 0, BANK), (2, 0, SPECK), (0, 1, BANK), (1, 1, SPECK), (2, 1, SPECK2), (1, 2, SPECK2), (3, 1, SPECK), (3, 2, SPECK)]:
        px(im, x + dx, y + dy, c)
    return im

def bush(seed):
    im = specks(seed, 1)
    x, y = 5 + rnd(seed, 'c') % 6, 5 + rnd(seed, 'd') % 6
    for (dx, dy, c) in [(1, 0, LEAF), (0, 1, LEAF), (1, 1, LEAFD), (2, 1, LEAFD), (1, 2, LEAFD), (0, 2, LEAFD), (2, 2, SPECK2), (3, 2, SPECK), (2, 3, SPECK)]:
        px(im, x + dx, y + dy, c)
    return im

GROUND = [  # (name, image, weight)
    ('orig', tile(0), 3),
    ('specks_a', specks('a', 3), 6), ('specks_b', specks('b', 4, 1), 6), ('specks_c', specks('c', 2), 6),
    ('specks_d', specks('d', 5, 1), 5), ('specks_e', specks('e', 3, 1), 5),
    ('pebbles', pebbles('p'), 1), ('pebbles_b', pebbles('q'), 1),
    ('patch_a', patch('pa'), 1), ('patch_b', patch('pb'), 1), ('patch_c', patch('pc'), 1), ('patch_d', patch('pd'), 1),
    ('tuft_a', tuft('t'), 1), ('tuft_b', tuft('u'), 1), ('tuft_c', tuft('v'), 1), ('tufts', tuft('tt', 2), 1),
    ('rock', rock('r'), 1), ('bush', bush('b'), 1),
]

# ---------------------------------------------------------------- forest interior
def forest(seed, clump=False, clearing=False):
    """Woods: dense FOREST with LEAF highlights like Micropolis' 37, re-scattered; a darker clump of crowns, or a
    small clearing of ground."""
    im = Image.new('RGB', (16, 16), LEAF)
    for y in range(16):
        for x in range(16):
            r = rnd(seed, x, y) % 100
            px(im, x, y, LEAFD if r < 29 else LEAF)   # as Micropolis' woods: about 29% dark leaves
    if clump:
        cx, cy = 4 + rnd(seed, 'c') % 8, 4 + rnd(seed, 'd') % 8
        for y in range(16):
            for x in range(16):
                d = math.hypot(x - cx, y - cy)
                if d < 3.2: px(im, x, y, LEAFD if (x + y) % 3 else LEAF)
                elif d < 4 and (x - cx) + (y - cy) > 0: px(im, x, y, SPECK2)
    if clearing:
        cx, cy = 5 + rnd(seed, 'c') % 6, 5 + rnd(seed, 'd') % 6
        for y in range(16):
            for x in range(16):
                d = math.hypot(x - cx, (y - cy) * 1.2) + (rnd(seed, x, y, 'e') % 10) / 14
                if d < 2.4: px(im, x, y, DIRT if rnd(seed, x, y, 'f') % 6 else BANK)
    return im

FOREST = [('orig', tile(37), 3), ('forest_a', forest('fa'), 4), ('forest_b', forest('fb'), 4), ('forest_c', forest('fc'), 4),
          ('clump', forest('fk', clump=True), 2), ('clearing', forest('fl', clearing=True), 1)]

# ---------------------------------------------------------------- open water
def water(seed, n, ripple=False):
    im = Image.new('RGB', (16, 16), WATER)
    for k in range(n):
        px(im, rnd(seed, k, 'x') % 16, rnd(seed, k, 'y') % 16, WATERD)
    if ripple:
        x, y = 3 + rnd(seed, 'c') % 8, 3 + rnd(seed, 'd') % 10
        for dx in range(5): px(im, x + dx, y + (1 if dx in (0, 4) else 0), WATERD)
    return im

WATERS = [('orig', tile(2), 3), ('water_a', water('wa', 14), 4), ('water_b', water('wb', 18), 4), ('water_c', water('wc', 11), 4),
          ('ripple_a', water('ra', 10, True), 2), ('ripple_b', water('rb', 12, True), 1)]

# ---------------------------------------------------------------- biome colours (shared/src/biomeart.ts GROUND_PALETTES)
PAL = {
    'temperate': None,
    'desert': dict(dirt=0xe6c68a, speck=0xb8955a, speck2=0x8c6c3c, bank=0xc4a066, leaf=0x8cb43c, leafDark=0x4c6c1c),
    'tundra': dict(dirt=0xa8a48c, speck=0x6c6c5c, speck2=0x4c4c40, bank=0x8c8466, leaf=0x3ca050, leafDark=0x1c5c2c),
    'boreal': dict(dirt=0xe6eaf0, speck=0xa4aebc, speck2=0x7c8898, bank=0xb4bcc8, leaf=0xdce8e4, leafDark=0x1c5c3c),
}
def recolour(im, biome):
    p = PAL[biome]
    if not p: return im
    m = {DIRT: h(p['dirt']), SPECK: h(p['speck']), SPECK2: h(p['speck2']), BANK: h(p['bank']), LEAF: h(p['leaf']), LEAFD: h(p['leafDark'])}
    out = im.copy(); d = out.load()
    for y in range(out.height):
        for x in range(out.width):
            if d[x, y] in m: d[x, y] = m[d[x, y]]
    return out

def pick(table, x, y, salt):
    total = sum(w for _, _, w in table); r = rnd(salt, x, y) % total
    for name, im, w in table:
        if r < w: return im
        r -= w

def field(variants, W=40, H=22):
    """The review field: ground with a forest block and a lake; `variants` False = today's tiles."""
    im = Image.new('RGB', (W * 16, H * 16))
    for y in range(H):
        for x in range(W):
            if (x - 30) ** 2 / 64 + (y - 6) ** 2 / 25 < 1: kind = 'forest'
            elif (x - 9) ** 2 / 49 + (y - 15) ** 2 / 20 < 1: kind = 'water'
            else: kind = 'ground'
            if not variants: t = tile({'ground': 0, 'forest': 37, 'water': 2}[kind])
            else: t = pick({'ground': GROUND, 'forest': FOREST, 'water': WATERS}[kind], x, y, kind)
            im.paste(t, (x * 16, y * 16))
    return im

if __name__ == '__main__':
    for group, table in (('ground', GROUND), ('forest', FOREST), ('water', WATERS)):
        for name, im, _ in table:
            if name != 'orig': im.save(os.path.join(HERE, f'{name}.png'))
        row = Image.new('RGB', (len(table) * 20 + 4, 20), (0x1e, 0x1e, 0x28))
        for k, (_, im, _) in enumerate(table): row.paste(im, (4 + k * 20, 2))
        row.resize((row.width * 5, row.height * 5), Image.NEAREST).save(os.path.join(HERE, f'_set_{group}.png'))
    before, after = field(False), field(True)
    for biome in PAL:
        pair = Image.new('RGB', (before.width, before.height * 2 + 8), (0x1e, 0x1e, 0x28))
        pair.paste(recolour(before, biome), (0, 0)); pair.paste(recolour(after, biome), (0, before.height + 8))
        pair.save(os.path.join(HERE, f'_field_{biome}.png'))
    print('ok')

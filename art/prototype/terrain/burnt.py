"""Burnt woods (shared/src/tiles.ts BURNTBASE): what a forest leaves after a fire, until it grows back. Scorched
ground (the bank colour in patches), charcoal specks, a few black stumps and a little grey ash. Only colours the
biome recolouring swaps (dirt, its specks, the bank) plus the greys, so it takes each biome's ground like rubble."""
import os, hashlib, math
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, SPECK, SPECK2, BANK, ASH = h(0xcc7f66), h(0x3f3f3f), h(0x000000), h(0x997f4c), h(0xbfbfbf)

def rnd(*a):
    return int.from_bytes(hashlib.md5(':'.join(map(str, a)).encode()).digest()[:4], 'little')

def burnt(seed):
    im = Image.new('RGB', (16, 16), DIRT)
    p = im.load()
    # scorched patches
    for _ in range(3):
        cx, cy, r = rnd(seed, 'cx', _) % 16, rnd(seed, 'cy', _) % 16, 2.5 + (rnd(seed, 'r', _) % 20) / 10
        for y in range(16):
            for x in range(16):
                if math.hypot(x - cx, y - cy) + (rnd(seed, x, y, _) % 10) / 8 < r: p[x, y] = BANK
    # charcoal and ash specks
    for y in range(16):
        for x in range(16):
            r = rnd(seed, x, y, 's') % 100
            if r < 14: p[x, y] = SPECK
            elif r < 20: p[x, y] = SPECK2
            elif r < 22: p[x, y] = ASH
    # stumps: a black stump with a grey lit top, its shadow east
    for k in range(2 + rnd(seed, 'n') % 2):
        x, y = 2 + rnd(seed, 'sx', k) % 11, 2 + rnd(seed, 'sy', k) % 11
        p[x, y] = SPECK; p[x, y + 1] = SPECK2; p[x + 1, y + 1] = SPECK2; p[x + 1, y] = SPECK2
        if x + 2 < 16: p[x + 2, y + 1] = SPECK
    return im

if __name__ == '__main__':
    row = Image.new('RGB', (4 * 18 + 2, 20), (0x1e, 0x1e, 0x28))
    for k in range(4):
        im = burnt(f'b{k}')
        im.save(os.path.join(HERE, f'burnt_{k}.png'))
        row.paste(im, (2 + k * 18, 2))
    row.resize((row.width * 6, row.height * 6), Image.NEAREST).save(os.path.join(HERE, '_burnt.png'))
    print('ok')

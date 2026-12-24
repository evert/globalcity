"""The fields: six crops, six stages, four states, and bare soil. Every picture is 64x64 (4x4 tiles) and repeats; a tile
takes the part of its place on the map (x & 3, y & 3), so that specks and patches don't repeat every tile.

Drawn in 2x2 blocks: at half zoom the game leaves out one pixel of every two (chunkbuild.ts putHalf), and which one is up
to the graphics card. Blocks look the same either way; nothing glitters.

  python3 art/prototype/farm/fields.py   -> client/public/assets/farm/fields.png, soil.png
  (... fields.py slant: the same sheet in another direction of options.png)
"""
import os
import sys
from PIL import Image
from farmpal import *  # noqa

S = 64
U = 32  # blocks across
STYLES = ['rows', 'slant', 'specks']  # the three directions on options.png; 'rows' is the one in the sheets
CROPS = ['wheat', 'canola', 'corn', 'soy', 'potato', 'clover']
STATES = ['healthy', 'poor', 'pest', 'frost']
STAGES = 6

# Patterns of blocks, 8 wide (one tile) or 16. Letters: s soil, f furrow; l leaf, d dark leaf; the crop's own: 1..4
WHEAT = [
    ['l.l.l.l.', '........', '........', '........'],
    ['llllllll', '........', 'l.lll.ll', '........'],
    ['llllllll', '.d..d...', 'llllllll', '...d..d.'],
    ['llllllll', 'dddldddd', 'llllllll', 'ddddddld'],
    ['33l333l3', 'ldlldlll', '333l333l', 'lldlldll'],
    ['11111111', '21112111', '11111111', '11211121'],
]
CANOLA = [
    ['l...l...', '........', '..l...l.', '........'],
    ['ll..ll..', 'ld..ld..', '..ll..ll', '..ld..ld'],
    ['lll.lll.', 'ldl.ldl.', '.lll.lll', 'l.ldl.ld'],
    ['llldllll', 'llddllll', 'lllllldl', 'dllllddl'],
    ['11111111', '11121111', '11111112', '1l111111'],
    ['33433333', '33443333', '33333343', '43333443'],
]
CORN = [
    ['l.l.l.l.', '........', 'ffffffff', '........'],
    ['llllllll', '.d.d.d.d', 'ffffffff', '........'],
    ['llllllll', 'dldldldl', 'dddddddd', 'ffffffff'],
    ['ldldldld', 'llllllll', 'dddddddd', 'kkkkkkkk'],
    ['1l1l1l1l', 'lllldlll', 'dddddddd', 'kkkkkkkk'],
    ['12121212', '11411141', '33333333', 'ffffffff'],
]
SOY = [
    ['l...l...', '........', '..l...l.', '........'],
    ['.ll.....', '.ld.....', '.....ll.', '.....ld.'],
    ['.ll.....', 'lldd....', '.dd..ll.', '....lldd', '.....dd.', '........', '........', '........'],
    ['lld.....', 'llld.lld', '.dd..lll', 'l....ddd'],
    ['lld.....', 'llld.lld', '.dd..lll', 'l....ddd'],
    ['112.....', '1112.112', '.22..111', '1....222'],
]
SOY[2] = ['lld.....', 'ddd.....', '....lld.', '....ddd.']
SOY[3] = ['llld.dd.', 'lldd....', '.dd.llld', '....lldd']
SOY[4] = ['llld.dd.', 'lwdd....', '.dd.llld', '....lwdd']
SOY[5] = ['1112.22.', '1122....', '.22.1112', '....1122']
POTATO = [
    ['..l...l.', '........', 'ffffffff', 'ffffffff'],
    ['.ll..ll.', '.ld..ld.', 'ffffffff', 'ffffffff'],
    ['lll.lll.', 'lddlldd.', 'ffffffff', 'ffffffff'],
    ['llllllll', 'lddllddl', 'd.ddd.dd', 'ffffffff'],
    ['lwlllllw', 'ldwllddl', 'd.ddd.dd', 'ffffffff'],
    ['.33..3..', '3443.44.', '........', 'ffffffff'],
]
CLOVER = [
    ['..l.....', '.....l..', 'l.......', '....l...'],
    ['l.ll.ll.', '.ll.l.ll', 'll.ll.l.', 'l.ll.ll.'],
    ['llllllll', 'll.lllll', 'llllllll', 'llllll.l'],
    ['llllllll', 'lldlllll', 'llllllll', 'llllllll'],
    ['llllllll', 'lpllllll', 'llllllll', 'lllllwll'],
    ['llplllll', 'lpwllllp', 'llllpwll', 'wllllpll'],
]
PATTERN = dict(zip(CROPS, (WHEAT, CANOLA, CORN, SOY, POTATO, CLOVER)))
OWN = {
    'wheat': {'1': GOLD, '2': GOLDDK, '3': rgb(0xb4d23c)},
    'canola': {'1': BLOOM, '2': BLOOMDK, '3': STRAW, '4': SICKDK},
    'corn': {'1': STRAW, '2': GOLD, '3': STRAWDK, '4': ORANGE},
    'soy': {'1': RUSSET, '2': RUSSETDK},
    'potato': {'3': SICK, '4': SICKDK},
    'clover': {},
}


# crops that close over the soil are speckled, not patterned: (ground letter, [(letter, share, blocks long)])
CLOSED = {
    ('wheat', 4): ('l', [('3', 0.3, 1), ('d', 0.12, 2)]),
    ('wheat', 5): ('1', [('2', 0.17, 2)]),
    ('canola', 3): ('l', [('d', 0.17, 1)]),
    ('canola', 4): ('1', [('2', 0.07, 1), ('l', 0.07, 1)]),
    ('canola', 5): ('3', [('4', 0.16, 1)]),
    ('clover', 2): ('l', [('.', 0.05, 1), ('d', 0.03, 1)]),
    ('clover', 3): ('l', [('d', 0.05, 1)]),
    ('clover', 4): ('l', [('p', 0.06, 1), ('d', 0.03, 1)]),
    ('clover', 5): ('l', [('p', 0.16, 1), ('w', 0.03, 1)]),
}


def blocks(crop, stage, style='rows'):
    """32x32 blocks of letters."""
    if (crop, stage) in CLOSED:
        base, specks = CLOSED[(crop, stage)]
        b = [[base] * U for _ in range(U)]
        for n, (ch, share, long) in enumerate(specks):
            # at most one in every place of 2x2 blocks, somewhere in it: spread out, never a lattice
            for v in range(0, U, 2):
                for u in range(0, U, 2):
                    if h(u, v, 50 + n) < share * 4 / long:
                        at = int(h(u, v, 70 + n) * 4)
                        for i in range(long):
                            b[v + at // 2][(u + at % 2 + i) % U] = ch
        return b
    rows = PATTERN[crop][stage]
    return [[rows[(v + (u if style == 'slant' else 0)) % len(rows)][u % len(rows[0])] for u in range(U)] for v in range(U)]


def colour(crop, ch, soil=(SOIL, FURROW)):
    return {'.': soil[0], 's': soil[0], 'f': soil[1], 'l': LEAF, 'd': FOREST, 'k': FURROW, 'w': W, 'p': PINK}.get(ch) or OWN[crop][ch]


def patch(u, v, seed, share):
    """Is block (u, v) in one of the picture's ragged patches, which cover about `share` of it (and repeat)?"""
    n = 0
    for (cu, cv, r) in PATCHES[seed]:
        du, dv = min((u - cu) % U, (cu - u) % U), min((v - cv) % U, (cv - v) % U)
        n = max(n, r * share - (du * du + dv * dv) ** 0.5 + h(u, v, seed) * (1.6 if seed == 1 else 3) - (0 if seed == 1 else 1))
    return n


PATCHES = {1: [(6, 6, 7), (23, 9, 6), (12, 24, 8), (28, 27, 5.5), (19, 17, 3)], 2: [(8, 9, 5.5), (25, 5, 4), (20, 21, 6.5), (4, 25, 4.5), (30, 15, 3), (13, 30, 2.5)]}


def field(crop, stage, state='healthy', style='rows'):
    if style == 'specks':
        return speckled(crop, stage)
    b = blocks(crop, stage, style)
    im = Image.new('RGB', (S, S))
    px = im.load()
    for v in range(U):
        for u in range(U):
            ch = b[v][u]
            c = colour(crop, ch)
            plant = ch not in '.sfk'
            if state == 'poor' and plant and patch(u, v, 1, 0.95) > 0:
                # hungry or thirsty: yellow (ripe: thin), its rows still there
                c = SOIL if h(u, v, 7) < 0.1 else SICKDK if ch in 'd24' else SICK
                if stage == 5 and crop != 'clover':
                    c = SOIL if (u + v) % 2 else STRAWDK
            elif state == 'pest' and plant:
                n = patch(u, v, 2, 0.9)
                if n > 1 and h(u, v, 13) > 0.14:  # eaten bare, down to the stalks
                    c = DK if h(u, v, 9) < 0.12 else FURROW
                elif n > 0:
                    c = RUSSETDK
            elif state == 'frost' and plant:
                # dead and grey, the rime still on it
                c = DEADDK if ch in 'd24' else LG if ch in 'wp' else DEAD
                if h(u, v, 12) < 0.12:
                    c = W
            for j in (0, 1):
                for i in (0, 1):
                    px[2 * u + i, 2 * v + j] = c
    return im


def speckled(crop, stage):
    """Another direction (options.png): the crop's colours as loose single pixels, as the game's woods have them."""
    letters = [ch for row in blocks(crop, stage) for ch in row]
    im = Image.new('RGB', (S, S))
    for y in range(S):
        for x in range(S):
            im.putpixel((x, y), colour(crop, letters[int(h(x, y, 60) * len(letters))]))
    return im


# ---- bare soil, and what a harvest leaves ----
def soil(kind):
    a, b = {'dry': (SOIL, FURROW), 'wet': (WETSOIL, WETFURROW), 'stubble': (STRAW, SOIL), 'cornstubble': (SOIL, STRAW)}[kind.split('-')[0]]
    snowy = kind.endswith('-snow')
    im = Image.new('RGB', (S, S))
    px = im.load()
    for v in range(U):
        for u in range(U):
            low = v % 2 == 1
            c = b if low else a
            if kind.startswith('stubble'):
                c = a if not low else (b if (u + v // 2) % 4 else STRAWDK)
            elif kind.startswith('cornstubble'):
                c = STRAW if v % 4 == 1 and u % 2 == 0 else FURROW if v % 4 == 2 else SOIL
            elif h(u // 2, v, 3) < 0.07:
                c = a if low else b
            if snowy:
                c = SNOW if not low else FURROW if h(u // 2, v, 5) < 0.06 else SNOWDK if kind.startswith('dry') or v % 4 == 3 else STRAWDK if (u + v // 4) % 3 == 0 and h(u, v, 6) < 0.7 else SNOW
            for j in (0, 1):
                for i in (0, 1):
                    px[2 * u + i, 2 * v + j] = c
    return im


SOILS = ['dry', 'wet', 'stubble', 'cornstubble', 'dry-snow', 'stubble-snow', 'cornstubble-snow']


def main():
    os.makedirs(OUT, exist_ok=True)
    style = sys.argv[1] if len(sys.argv) > 1 else 'rows'
    sheet = Image.new('RGB', (STAGES * S, len(CROPS) * len(STATES) * S))
    for c, crop in enumerate(CROPS):
        for s, state in enumerate(STATES):
            for g in range(STAGES):
                sheet.paste(field(crop, g, state, style), (g * S, (c * len(STATES) + s) * S))
    sheet.save(os.path.join(OUT, 'fields.png'), optimize=True)
    sheet = Image.new('RGB', (len(SOILS) * S, S))
    for i, k in enumerate(SOILS):
        sheet.paste(soil(k), (i * S, 0))
    sheet.save(os.path.join(OUT, 'soil.png'), optimize=True)


if __name__ == '__main__':
    main()

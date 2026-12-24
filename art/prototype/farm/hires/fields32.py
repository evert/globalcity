"""The fields at 32 px a tile, laid out as the 16 px ones (../fields.py): six crops, six stages, four states, and soil.
Every picture is 128x128 (4x4 tiles) and repeats. The patches of damage lie where the 16 px ones have them.

  python3 art/prototype/farm/hires/fields32.py   -> client/public/assets/farm32/fields.png, soil.png
"""
import os
from PIL import Image
from land32 import *  # noqa
import fields as F

OUT32 = os.path.join(ROOT, 'client/public/assets/farm32')
S = 128
PALE = rgb(0x5cf25c)   # leaves in the sun
EARLY = rgb(0xb4d23c)  # wheat coming into ear


class Plants:
    """What grows, over the soil: colours by place, round the picture's edges."""
    def __init__(self):
        self.p = {}

    def put(self, x, y, c):
        self.p[(x % S, y % S)] = c

    def stamp(self, x, y, rows, colours):
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch != '.' and 0 <= y + j < S:
                    self.put(x + i, y + j, colours[ch])


GREEN = {'l': LEAF, 'd': FOREST, 'D': DEEP, 'p': PALE, '1': STRAW, '2': GOLD, '3': STRAWDK, 'y': YELLOW, 'o': ORANGE, 'w': W}


def clumps(p, seed, share, shapes, colours, step=8):
    """Clumps scattered evenly but not in a pattern: at most one in every step x step px."""
    for y in range(-step, S, step):
        for x in range(0, S, step):
            k = (x, y % S)
            if h(*k, seed) < share:
                a, b = x + int(h(*k, seed + 1) * step), y + int(h(*k, seed + 2) * step)
                p.stamp(a, b, shapes[int(h(*k, seed + 3) * len(shapes))], colours)


def rows_of(p, pitch, count, at, shapes, colours, seed, stagger=0, jitter=2):
    """Plants in rows, `count` along a row, the rows `pitch` apart; the nearer rows over the further ones."""
    for r in range(-1, S // pitch + 1):
        n = r % (S // pitch)
        for k in range(count):
            x = int(k * S / count) + (stagger if n % 2 else 0) + int(h(k, n, seed) * jitter)
            p.stamp(x, r * pitch + at + int(h(k, n, seed + 1) * jitter), shapes[int(h(k, n, seed + 2) * len(shapes))], colours)


def closed(p, body):
    for y in range(S):
        for x in range(S):
            p.put(x, y, body)


def drills(p, pitch, colour, seed, solid=0.75, two=0.25):
    """The dark between two drilled lines: broken strokes, so that the rows show and don't rule the field."""
    for y in range(pitch - 1, S, pitch):
        for x in range(S):
            if h(x // 5, y, seed) < solid:
                p.put(x, y, colour)
                if h(x // 3, y, seed + 1) < two:
                    p.put(x, y - 1, colour)


TUFT = [['.p.p.', 'pl.lp', '.lll.'], ['p..p.', '.pl.p', '.ll..']]
EARS = [['e.e', 'eee', '.e.'], ['.e.e', 'eee.'], ['ee.e', '.ee.']]
BLOB = [['.xxx.', 'xxxxx', '.xxx.'], ['.xx..', 'xxxxx', '..xx.'], ['..xxx', 'xxxx.', '.x...']]
LEAF3 = [['.d.', 'd.d'], ['d.d', '.d.']]
ROSETTE = {0: [['l.l', '.d.']], 1: [['.l.l.', 'llpll', '.dld.', '..d..']], 2: [['.ll.ll.', 'llpllpl', 'llllldl', '.dlldd.', '..dD...']]}
SOY = {0: [['l.l', '.d.']], 1: [['.ll.', 'lpld', '.dd.']], 2: [['..ll..', '.lplld', 'llldld', '.dddd.', '..DD..']],
       3: [BUSH, BUSH2]}
CORNS = {0: [['l.l', '.l.', '.d.']], 1: [['l...l', '.l.l.', 'l.l.d', '.dld.', '..d..']],
         2: [['..l...l', 'l..l.l.', '.l.ll.l', '..ldl..', 'l.ld.d.', '.dldd..', '..dD...', '..d....'], ['l...l..', '.l.l..l', '..ll.l.', 'l..dl..', '.lld.d.', '..ddd..', '..Dd...', '...d...']],
         3: [[r.replace('1', 'l').replace('2', 'l').replace('y', 'l') for r in c[2:]] for c in CORN], 4: CORN,
         5: [[r.translate(str.maketrans('ldy12', '13o32')) for r in c] for c in CORN]}
SPUDS = {0: [['.l.l.', '..d..']], 1: [['.ll.l.', 'llplld', '.dldd.', '..DD..']], 2: [['..ll.ll..', 'llplllld.', 'lldllpldd', '.dddlddd.', '..DD.DD..']], 3: [SPUD],
         5: [['..s...s..', '.ssS.ssS.', 's.SsS.S..', '..S...S..'], ['.s..s....', 'ss.SsS.s.', '.SsS..SS.', '...S.....']]}


def plants(crop, g):
    p = Plants()
    if crop == 'wheat':
        if g < 2:
            rows_of(p, 8, 26 if g == 0 else 32, 2, [['l.l', '.l.']] if g == 0 else [['p.l.', 'lll.', '.ll.'], ['.l.p', '.lll', '.l..']], GREEN, 10)
        elif g == 2:
            for y in range(S):
                for x in range(S):
                    if y % 8 < 6:
                        p.put(x, y, LEAF)
            drills(p, 8, FOREST, 13, 0.6, 0.6)
            clumps(p, 14, 0.4, TUFT, GREEN)
        elif g == 3:
            closed(p, LEAF)
            drills(p, 8, FOREST, 13, 0.85, 0.4)
            clumps(p, 14, 0.3, TUFT, GREEN)
        elif g == 4:
            closed(p, LEAF)
            drills(p, 8, FOREST, 13, 0.6, 0.2)
            clumps(p, 15, 0.75, EARS, {'e': EARLY})
        else:
            closed(p, GOLD)
            drills(p, 8, GOLDDK, 13, 0.6, 0.25)
            clumps(p, 15, 0.34, EARS, {'e': EAR})
    elif crop == 'canola':
        if g < 3:
            rows_of(p, 8, 16, (3, 2, 1)[g], ROSETTE[g], GREEN, 20, stagger=4)
        elif g == 3:
            closed(p, LEAF)
            clumps(p, 24, 0.55, BLOB, {'x': FOREST})
            clumps(p, 28, 0.25, [['pp', '.p']], GREEN)
        elif g == 4:
            closed(p, BLOOM)
            clumps(p, 24, 0.32, BLOB, {'x': BLOOMDK})
            clumps(p, 28, 0.2, [['ll.', '.dl'], ['.l', 'ld'], ['l.l', '.d.']], GREEN)
        else:
            closed(p, STRAW)
            clumps(p, 24, 0.5, BLOB, {'x': rgb(0xa89458)})
            clumps(p, 28, 0.3, [['x.', 'xx'], ['.xx', 'x..']], {'x': SICKDK})
    elif crop == 'corn':
        rows_of(p, 16, 20, (8, 7, 5, 4, 2, 2)[g], CORNS[g], GREEN, 30)
    elif crop == 'soy':
        colours = GREEN if g < 5 else {'l': RUSSET, 'd': RUSSETDK, 'D': rgb(0x4c2a14)}
        rows_of(p, 8, 16, (3, 2, 1, 0, 0, 0)[g], SOY[min(g, 3)], colours, 40, stagger=4, jitter=1)
        if g == 4:
            clumps(p, 44, 0.5, [['w.', '.w'], ['w']], {'w': rgb(0xd8c8e8)})
    elif crop == 'potato':
        rows_of(p, 16, 12, (7, 5, 3, 2, 2, 4)[g], SPUDS[3 if g == 4 else g], {**GREEN, 's': SICK, 'S': SICKDK}, 50)
        if g == 4:
            for r in range(8):
                for k in range(16):
                    if h(k, r, 56) < 0.75:
                        x, y = k * 8 + int(h(k, r, 57) * 5), r * 16 + 4 + int(h(k, r, 58) * 5)
                        p.stamp(x, y, ['.w.', 'wyw', '.w.'], GREEN)
    else:
        if g == 0:
            clumps(p, 60, 0.85, [['l.l', '.d.']], GREEN)
        elif g == 1:
            clumps(p, 60, 1, BLOB, {'x': LEAF})
            clumps(p, 64, 0.95, BLOB, {'x': LEAF})
            clumps(p, 61, 0.6, LEAF3, GREEN)
        elif g == 2:  # nearly grown together, soil in the gaps
            closed(p, LEAF)
            for seed in (60, 64):
                clumps(p, seed, 0.9, BLOB, {'x': None})
            clumps(p, 61, 0.7, LEAF3, GREEN)
        else:
            closed(p, LEAF)
            if g == 3:  # tall and thick, before it flowers
                clumps(p, 68, 0.7, BLOB, {'x': FOREST})
                clumps(p, 69, 0.4, [['pp', '.p'], ['p.', 'pp']], GREEN)
            clumps(p, 61, (0.7, 0.6, 0.45)[g - 3], LEAF3, GREEN)
            if g > 3:
                clumps(p, 66, 0.28 if g == 4 else 0.7, [['.p.', 'pPp', '.o.'], ['pp', 'oo']], {'p': PINK, 'P': rgb(0xf8d0e8), 'o': rgb(0xc870a8)})
    return p.p


def soil_px(kind):
    """x, y -> colour, for the soil under a crop or by itself."""
    pitch = 16 if kind in ('corn', 'potato') else 8
    a, b = (WETSOIL, WETFURROW) if kind == 'wet' else (SOIL, FURROW)

    def f(x, y):
        c = a if y % pitch < (5 if pitch == 8 else 10) else b
        if h(x // 3, y, 71) < 0.06:
            c = b if c == a else a
        return c
    return f


DARKS = {FOREST, DEEP, GOLDDK, RUSSETDK, SICKDK, STRAWDK, BLOOMDK}


def field32(crop, g, state='healthy'):
    ground_ = soil_px(crop)
    grown = plants(crop, g)
    im = Image.new('RGB', (S, S))
    px = im.load()
    for y in range(S):
        for x in range(S):
            under, c = ground_(x, y), grown.get((x, y))
            u, v = x // 4, y // 4
            if c and state == 'poor' and F.patch(u, v, 1, 0.95) > 0:
                if h(x // 3, y // 2, 7) < (0.12 if g < 5 or crop == 'clover' else 0.4):
                    c = None  # thin
                elif g == 5 and crop != 'clover':
                    c = STRAWDK if c in DARKS else rgb(0xbca468)
                else:
                    c = SICKDK if c in DARKS else SICK if c != PALE else rgb(0xccc860)
            elif c and state == 'pest':
                n = F.patch(u, v, 2, 0.9)
                if n > 1 and h(u, v, 13) > 0.14:  # eaten bare, down to the stalks
                    c = DK if x % 4 == 1 and h(x // 4, y // 3, 9) < 0.35 else None
                    under = FURROW if h(x // 3, y // 2, 8) < 0.8 else SOIL
                elif n > 0:
                    c = RUSSETDK if h(x // 2, y // 2, 10) < 0.6 else None
            elif c and state == 'frost':
                c = DEADDK if c in DARKS else DEAD
                if h(x // 3, y // 2, 12) < 0.06:
                    c = rgb(0xdcdcd4)  # rime
            px[x, y] = c or under
    return im


def soil32(kind):
    snowy = kind.endswith('-snow')
    what = kind.split('-')[0]
    f = soil_px('wet' if what == 'wet' else 'dry' if what != 'cornstubble' else 'corn')
    im = Image.new('RGB', (S, S))
    px = im.load()
    for y in range(S):
        for x in range(S):
            c = f(x, y)
            if snowy:
                furrow = c in (FURROW, WETFURROW)
                c = SNOWDK if y % 8 >= 6 and h(x // 5, y // 8, 75) < 0.85 else SNOW
                if furrow and y % 8 == 6 and h(x // 6, y // 8, 76) < 0.09:
                    c = FURROW
            elif what == 'stubble':
                c = STRAW if y % 8 < 6 else SOIL
                if h(x // 4, y, 77) < 0.05:
                    c = STRAWDK
            px[x, y] = c
    # the cut stalks: short, in their rows
    if what == 'stubble':
        for y in range(2, S, 8):
            for x in range(0, S, 3):
                if h(x, y, 78) < (0.3 if snowy else 0.8):
                    for j in (0, 1, 2):
                        px[x, (y + j) % S] = STRAWDK if j else (STRAW if snowy else EAR)
    if what == 'cornstubble':
        for y in range(3, S, 16):
            for k in range(20):
                if h(k, y, 79) < (0.7 if snowy else 0.95):
                    x = int(k * S / 20)
                    for j in range(4):
                        px[x, y + j], px[(x + 1) % S, y + j] = STRAW, STRAWDK
                    if not snowy:
                        for i in range(1, 5):
                            px[(x + i) % S, y + 5] = STRAWDK
    return im


def main():
    os.makedirs(OUT32, exist_ok=True)
    sheet = Image.new('RGB', (6 * S, 24 * S))
    for c, crop in enumerate(F.CROPS):
        for s, state in enumerate(F.STATES):
            for g in range(6):
                sheet.paste(field32(crop, g, state), (g * S, (c * 4 + s) * S))
    sheet.save(os.path.join(OUT32, 'fields.png'), optimize=True)
    sheet = Image.new('RGB', (len(F.SOILS) * S, S))
    for i, k in enumerate(F.SOILS):
        sheet.paste(soil32(k), (i * S, 0))
    sheet.save(os.path.join(OUT32, 'soil.png'), optimize=True)


if __name__ == '__main__':
    main()

"""What is left of a Venus lander once it has fallen apart (client/src/venusscrap.ts strews them over a landing square):
its parts as they lie on the ground, each in 16 x 16, charred as the wrecks are (venus.py), with their shadow to the east.

  venus_scrap   the big ones first (BIG), then small ones; the order is venusscrap.ts'

Run: python3 art/prototype/venus/scrap.py
"""
from venus import *  # noqa: F401,F403
from venus import COLD, KEY, KEY_SHADE, MID, LIGHT, DARK, BLACK, WHITE, STEEL, GOLD, BRONZE, BROWNED
M = COLD
CHARRED = dict(COLD, lit=DARK)


def piece(draw):
    im = canvas(1, 1)
    draw(im)
    # its shadow: a pixel down and to the right of all that stands up
    solid = [(x, y) for x in range(16) for y in range(16) if im.getpixel((x, y)) not in (KEY, KEY_SHADE)]
    for x, y in solid:
        for dx, dy in ((1, 0), (1, 1), (2, 1)):
            X, Y = x + dx, y + dy
            if X < 16 and Y < 16 and im.getpixel((X, Y)) == KEY: im.putpixel((X, Y), KEY_SHADE)
    return im


def rows(im, text, x0=0, y0=0):
    # (a b c: the vessel's steel, from light to dark; G B N: the foil of its band)
    col = dict(K=BLACK, D=DARK, M=MID, L=LIGHT, W=WHITE, a=STEEL[3], b=STEEL[4], c=STEEL[5], G=GOLD, B=BRONZE, N=BROWNED)
    for j, row in enumerate(text.strip('\n').split('\n')):
        for i, c in enumerate(row):
            if c in col: px(im, x0 + i, y0 + j, col[c])


def arc(a, b, rx=11, ry=5, dx=0, dy=0):
    """A length of the ring: from angle a to b (degrees, 0 east, 90 the near side)."""
    import math
    def draw(im):
        gap = {(x, y) for x in range(-14, 15) for y in range(-9, 10)
               if not (a <= (math.degrees(math.atan2(y * 2.2, x)) % 360) <= b)}
        ring(im, 8 + dx, 8 + dy, CHARRED, rx, ry, gap)
    return draw


def disc_flat(im): disc(im, 7, 8, dict(M, lit=MID, hi=LIGHT), 6, 2)
def disc_up(im):
    """The disc on its edge, sunk into the ground."""
    rows(im, '''
....KKKK
..KKLLMMKK
.KLLMMMMDDK
.KLMMMMMMDK
KLMMMMMMMDDK
KLMMMMMDDDDK
KMMMDDDDDDDK''', 2, 4)
def half_ball(im):
    """Half the vessel, open, its band torn."""
    rows(im, '''
...baab
..aKKKKKb
.bKKKKKKKc
.aaKKKKKKc
.GBBKKKKcc
.aGBBNNNcc
..aabbccc
...KKKKK''', 2, 3)
def shell(im):
    """The other half, face down."""
    rows(im, '''
...aaab
.aaabbbcc
.aaGBBbccc
aabbbBBNccK
aabbbbcccKK
.KKKKKKKK''', 2, 5)
def legs_heap(im):
    for (p, q), c in (((2, 5), (9, 11)), MID), (((4, 12), (12, 5)), DARK), (((7, 4), (9, 12)), MID): line(im, [p, q], c)
    px(im, 2, 5, LIGHT); px(im, 12, 5, MID)
def aerial(im):
    for k in range(9):
        w = 2 if k < 3 else 1 if k < 7 else 0
        for d in range(-w, w + 1): px(im, 3 + k, 8 + d, DARK if k % 2 else LIGHT if d <= 0 else MID)
def plate(im): rows(im, 'LLM\nMMMD\n.DDD', 6, 7)
def plate2(im): rows(im, '.LM\nLMMD\nKDDK', 6, 7)
def foil(im): rows(im, 'GBB\n.BNN\n..N', 6, 7)
def foil2(im): rows(im, '.NG\nNB\nN', 7, 7)
def strut(im): line(im, [(5, 10), (10, 7)], MID)
def strut2(im): line(im, [(6, 6), (9, 10)], DARK)
def tube(im): rows(im, 'DMMD\nKKKK', 6, 8)
def box(im): rows(im, 'LLLM\nMMMD\nMDMD\nKKKK', 6, 6)


PARTS = [disc_flat, disc_up, half_ball, shell, legs_heap, aerial, arc(95, 200, dx=5, dy=-1), arc(200, 300, dx=2, dy=3), arc(20, 92, dx=-4, dy=-2),
         plate, plate2, foil, foil2, strut, strut2, tube, box]

if __name__ == '__main__':
    a = strip('venus_scrap', [piece(d) for d in PARTS])
    print(len(PARTS), a.size)

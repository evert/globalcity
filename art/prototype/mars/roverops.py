#!/usr/bin/env python3
"""The rover test yard's instruction icons (client/src/roveryard.ts), one 32x32 a rover instruction, on Mars' rust, in
the order of rovervm.ts OPS: the keys look like the Venus lander's jobs (art/prototype/venus/parts/icons.py, whose
camera, drill and clock they reuse) and are drawn the same way, upright and seen from a little above. Moves are arrows
painted on the ground, the sums keys with their sign, a label a tag with its letter, jumps a looping arrow.

Writes client/public/assets/rover-ops.png (and roverops@4x.png here).
Run: python3 art/prototype/mars/roverops.py
"""
import os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ICONS = os.path.join(HERE, '..', 'venus', 'parts', 'icons.py')
# the Venus icons' helpers and drawings, without the strip they write
src = open(ICONS).read().split('\nout = Image.new')[0]
V = {'__file__': ICONS, '__name__': 'venus_icons'}
exec(compile(src, ICONS, 'exec'), V)
Image, ImageDraw, rnd = V['Image'], V['ImageDraw'], V['rnd']
canvas, finish, px, line, rect, poly, box, shade_poly = V['canvas'], V['finish'], V['px'], V['line'], V['rect'], V['poly'], V['box'], V['shade_poly']
BLACK, DARK, MID, LIGHT, WHITE = V['BLACK'], V['DARK'], V['MID'], V['LIGHT'], V['WHITE']
YELLOW, ORANGE, RED = V['YELLOW'], V['ORANGE'], V['RED']
WATER, BLUE = V['WATER'], V['BLUE']

ORDER = ['FWD', 'BCK', 'LFT', 'RGT', 'LOOK', 'DRL', 'WAIT', 'SET', 'ADD', 'SUB', 'INC', 'DEC', 'LABEL', 'JMP', 'JMPIF']
# Mars' rust (shared/src/biomeart.ts Rust2 and its speck)
GROUND, SPECK = (0x8b, 0x57, 0x39, 255), (0x69, 0x3f, 0x29, 255)


def arrow(im, pts):
    """An arrow painted on the ground: white, its shadow to the lower right."""
    shade_poly(im, [(x + 2, y + 2) for x, y in pts])
    poly(im, pts, WHITE)
    for a, b in zip(pts, pts[1:] + pts[:1]):
        if b[0] - a[0] + b[1] - a[1] > 0: line(im, [a, b], LIGHT)


def FWD(im): arrow(im, [(15, 3), (26, 14), (19, 14), (19, 28), (12, 28), (12, 14), (5, 14)])
def BCK(im): arrow(im, [(15, 28), (26, 17), (19, 17), (19, 3), (12, 3), (12, 17), (5, 17)])
def LFT(im): arrow(im, [(3, 11), (11, 3), (11, 8), (24, 8), (24, 28), (17, 28), (17, 15), (11, 15), (11, 19)])
def RGT(im): arrow(im, [(28, 11), (20, 3), (20, 8), (7, 8), (7, 28), (14, 28), (14, 15), (20, 15), (20, 19)])
def LOOK(im): V['camera'](im)
def DRL(im): V['drill'](im)
def WAIT(im): V['wait'](im)


# 3x5 glyphs, drawn 2x
GLYPH = {'=': ['   ', '###', '   ', '###', '   '], '+': ['   ', ' # ', '###', ' # ', '   '], '-': ['   ', '   ', '###', '   ', '   '],
         '1': [' # ', '## ', ' # ', ' # ', '###']}


def key(im, text):
    """A key, as on a calculator, with its sign on its face."""
    box(im, 5, 11, 26, 26, 4, LIGHT, WHITE, MID)
    w = len(text) * 8 - 2
    x0 = 16 - w // 2
    for i, ch in enumerate(text):
        for r, row in enumerate(GLYPH[ch]):
            for c, on in enumerate(row):
                if on == '#': rect(im, x0 + i * 8 + c * 2, 14 + r * 2, x0 + i * 8 + c * 2 + 1, 15 + r * 2, BLACK)


def SET(im): key(im, '=')
def ADD(im): key(im, '+')
def SUB(im): key(im, '-')
def INC(im): key(im, '+1')
def DEC(im): key(im, '-1')


def LABEL(im):
    # a tag with its letter: what a jump goes to (not the flag, which is a goal on the yard)
    pts = [(3, 16), (10, 8), (28, 8), (28, 24), (10, 24)]
    shade_poly(im, [(x + 2, y + 2) for x, y in pts])
    poly(im, pts, WATER)
    for a, b in zip(pts, pts[1:] + pts[:1]):
        line(im, [a, b], BLUE if b[0] - a[0] + b[1] - a[1] > 0 else WHITE)
    # the string hole
    rect(im, 8, 15, 9, 16, DARK)
    for r, row in enumerate(['###', '# #', '###', '# #', '# #']):
        for c, on in enumerate(row):
            if on == '#': rect(im, 15 + c * 2, 11 + r * 2, 16 + c * 2, 12 + r * 2, BLACK)


def loop(im):
    """An arrow that turns back on itself: up, over and down."""
    d = ImageDraw.Draw(im)
    d.arc([7, 6, 26, 25], 180, 90, fill=DARK, width=5)
    d.arc([5, 4, 24, 23], 180, 90, fill=WHITE, width=5)
    poly(im, [(14, 17), (14, 27), (6, 22)], WHITE)
    line(im, [(14, 27), (6, 22)], LIGHT)


def JMP(im): loop(im)


def JMPIF(im):
    loop(im)
    # and a question: a yellow diamond
    poly(im, [(24, 17), (30, 23), (24, 29), (18, 23)], YELLOW, ORANGE)
    for (x, y) in [(22, 19), (23, 18), (24, 18), (25, 19), (25, 20), (24, 21), (23, 22), (23, 23), (23, 26)]: px(im, x, y, BLACK)
    px(im, 23, 25, BLACK)


out = Image.new('RGBA', (32 * len(ORDER), 32), GROUND)
for i, n in enumerate(ORDER):
    for y in range(32):
        for x in range(32):
            if rnd(x, y, n) % 37 == 0: out.putpixel((i * 32 + x, y), SPECK)
    im = canvas(2, 2)
    globals()[n](im)
    out.alpha_composite(finish(im), (i * 32, 0))
out.save(os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'rover-ops.png'))
out.resize((out.width * 4, 128), Image.NEAREST).save(os.path.join(HERE, 'roverops@4x.png'))
print('wrote rover-ops.png, roverops@4x.png')

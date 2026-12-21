#!/usr/bin/env python3
"""The rover test yard's instruction icons (client/src/roveryard.ts), one 32x32 a rover instruction, on Mars' rust, in
the order of rovervm.ts OPS: the keys look like the Venus lander's jobs (art/prototype/venus/parts/icons.py, whose
camera, drill and clock they reuse) and are drawn the same way, upright and seen from a little above. Each kind its own colour,
all raised and lit from the upper left (`solid`): moves steel arrows, the sums dark calculator keys with their sign, a
label a blue tag with its letter, jumps a gold looping arrow (Jump if: that, or carry on down; Call an arrow out and
one back, Return the return key's hooked arrow, Stop a red octagon with its bar), blocks green: If a decision's diamond with its question mark, While
the looping arrow round it, End the bracket that closes them.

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
SAND, ellipse = V['SAND'], V['ellipse']
GRASS, FOREST = V['GRASS'], V['FOREST']

ORDER = ['FWD', 'BCK', 'LFT', 'RGT', 'LOOK', 'DRL', 'WAIT', 'SET', 'ADD', 'SUB', 'INC', 'DEC', 'IF', 'WHILE', 'END', 'LABEL', 'JMP', 'JMPIF',
         'PIC', 'AIR', 'LAND', 'CALL', 'RET', 'STOP', 'NOTE', 'GRAB', 'DROP', 'CABLE', 'SMASH', 'FILL']
# Mars' rust (shared/src/biomeart.ts Rust2 and its speck)
GROUND, SPECK = (0x8b, 0x57, 0x39, 255), (0x69, 0x3f, 0x29, 255)


def mask(*shapes):
    """A 32x32 mask from polygons [(x, y), ...] and ('arc', box, start, end, width) / ('rect', x0, y0, x1, y1) shapes."""
    m = Image.new('L', (32, 32), 0)
    d = ImageDraw.Draw(m)
    for s in shapes:
        if s[0] == 'arc': d.arc(s[1], s[2], s[3], fill=255, width=s[4])
        elif s[0] == 'rect': d.rectangle(s[1:], fill=255)
        elif s[0] == 'round': d.rounded_rectangle(s[1:5], s[5], fill=255)
        else: d.polygon(s, fill=255, outline=255)
    return m


def solid(im, m, top, lit, side, edge, depth=3):
    """A raised shape: its face `top` (edges to the light `lit`, to the right `edge`), `depth` of its `side` below,
    and its shadow to the lower right."""
    on = lambda x, y: 0 <= x < 32 and 0 <= y < 32 and m.getpixel((x, y))
    body = lambda x, y: any(on(x, y - k) for k in range(depth + 1))
    sh = Image.new('L', (32, 32), 0)
    for y in range(32):
        for x in range(32):
            if body(x - 2, y - 2): sh.putpixel((x, y), 255)
    from _civ import shade_mask
    shade_mask(im, sh)
    for y in range(32):
        for x in range(32):
            if on(x, y):
                c = lit if not on(x - 1, y) or not on(x, y - 1) else edge if not on(x + 1, y) else top
                px(im, x, y, c)
            elif body(x, y):
                # the side: lit at its top, darker at its foot and its right end
                c = edge if not body(x, y + 1) or not body(x + 1, y) else side
                px(im, x, y, c)


GREY = (LIGHT, WHITE, MID, DARK)        # moves: steel plates
GOLD = (YELLOW, WHITE, ORANGE, SAND)    # jumps
TAG = (WATER, WHITE, BLUE, DARK)        # labels
GREEN = (GRASS, WHITE, FOREST, DARK)    # blocks


def FWD(im): solid(im, mask([(15, 2), (16, 2), (27, 13), (19, 13), (19, 25), (12, 25), (12, 13), (4, 13)]), *GREY)
def BCK(im): solid(im, mask([(15, 25), (16, 25), (27, 14), (19, 14), (19, 2), (12, 2), (12, 14), (4, 14)]), *GREY)
def LFT(im): solid(im, mask([(3, 10), (11, 2), (11, 7), (25, 7), (25, 25), (18, 25), (18, 14), (11, 14), (11, 18)]), *GREY)
def RGT(im): solid(im, mask([(28, 10), (20, 2), (20, 7), (6, 7), (6, 25), (13, 25), (13, 14), (20, 14), (20, 18)]), *GREY)
def LOOK(im): V['camera'](im)
def DRL(im): V['drill'](im)
def WAIT(im): V['wait'](im)


# glyphs, five high, drawn 2x
GLYPH = {'=': ['     ', '#####', '     ', '#####', '     '], '+': ['  #  ', '  #  ', '#####', '  #  ', '  #  '],
         '-': ['     ', '     ', '#####', '     ', '     '], '1': [' # ', '## ', ' # ', ' # ', '###'],
         'A': ['###', '# #', '###', '# #', '# #'], '?': ['###', '  #', ' ##', '   ', ' # ']}


def glyphs(im, text, cx, y0, c):
    w = sum(len(GLYPH[ch][0]) * 2 + 2 for ch in text) - 2
    x = cx - w // 2
    for ch in text:
        for r, row in enumerate(GLYPH[ch]):
            for k, on in enumerate(row):
                if on == '#': rect(im, x + k * 2, y0 + r * 2, x + k * 2 + 1, y0 + r * 2 + 1, c)
        x += len(GLYPH[ch][0]) * 2 + 2


def key(im, text):
    """A key, as on a calculator, with its sign on its face."""
    solid(im, mask(('round', 4, 6, 27, 22, 3)), DARK, MID, BLACK, BLACK, 4)
    glyphs(im, text, 16, 9, WHITE)


def SET(im): key(im, '=')
def ADD(im): key(im, '+')
def SUB(im): key(im, '-')
def INC(im): key(im, '+1')
def DEC(im): key(im, '-1')


def LABEL(im):
    # a tag with its letter, on a string: what a jump goes to (not the flag, which is a goal on the yard)
    solid(im, mask([(2, 14), (10, 6), (28, 6), (28, 22), (10, 22)]), *TAG, depth=2)
    ellipse(im, 6, 12, 10, 16, LIGHT, WHITE); rect(im, 8, 14, 8, 14, BLACK); px(im, 9, 14, DARK)
    glyphs(im, 'A', 19, 9, WHITE)


def loop(cx, cy, r, w, head):
    """A round arrow, clockwise, its head on the left pointing up."""
    return mask(('arc', [cx - r, cy - r, cx + r, cy + r], 240, 165, w), [(cx - r - head, cy + 2), (cx - r + w + head - 1, cy + 2), (cx - r + w // 2, cy + 2 - head - 1)])


def JMP(im):
    # round and back again
    solid(im, loop(16, 13, 10, 5, 4), *GOLD)


def JMPIF(im):
    # round and back again, or carry on
    solid(im, loop(11, 13, 8, 4, 3), *GOLD)
    solid(im, mask([(23, 2), (27, 2), (27, 16), (31, 16), (25, 23), (19, 16), (23, 16)]), *GREY)



def CALL(im):
    # out to the label, and back again after
    solid(im, mask([(4, 5), (18, 5), (18, 1), (26, 8), (18, 15), (18, 11), (4, 11)]), *GOLD)
    solid(im, mask([(27, 17), (13, 17), (13, 13), (5, 20), (13, 27), (13, 23), (27, 23)]), *GOLD)


def RET(im):
    # the return key's arrow: up from below, then back to the left
    solid(im, mask(('rect', 20, 3, 25, 19), ('rect', 10, 14, 25, 19), [(11, 9), (3, 16), (3, 17), (11, 24)]), *GOLD)



def STOP(im):
    # a red octagon, a white bar across it
    solid(im, mask([(11, 3), (21, 3), (28, 10), (28, 20), (21, 27), (11, 27), (4, 20), (4, 10)]), RED, ORANGE, RED, DARK)
    rect(im, 9, 13, 23, 17, WHITE)
    for x in range(9, 24): px(im, x, 18, LIGHT)


def IF(im):
    # a decision: a diamond, and its question
    solid(im, mask([(16, 2), (29, 14), (16, 26), (3, 14)]), *GREEN)
    glyphs(im, '?', 16, 9, DARK)


def WHILE(im):
    # round and back again while the question holds
    solid(im, loop(16, 14, 11, 4, 4), *GREEN)
    glyphs(im, '?', 16, 9, WHITE)


def END(im):
    # the bracket that closes a block
    solid(im, mask(('rect', 7, 4, 12, 24), ('rect', 7, 19, 25, 24)), *GREEN)


def PIC(im):
    # the camera, and its flash
    V['camera'](im)
    for (x, y) in [(25, 3), (27, 5), (29, 3), (27, 1), (27, 3), (26, 4), (28, 2), (26, 2), (28, 4)]: px(im, x, y, YELLOW)
    px(im, 27, 3, WHITE)


def AIR(im): V['air'](im)


def LAND(im):
    # the rover's one instruction in orbit: its parachute, orange and white gores, and on its lines the lander in its
    # airbags, coming down (upright, as small craft are)
    V['shade_ellipse'](im, 12, 27, 26, 31)
    m = mask([(3, 12), (5, 7), (9, 3), (16, 1), (23, 3), (27, 7), (29, 12)])
    solid(im, m, ORANGE, YELLOW, RED, RED, 2)
    for y in range(32):
        for x in range(32):
            if m.getpixel((x, y)) and (11 <= x <= 13 or 19 <= x <= 21) and im.getpixel((x, y))[:3] == ORANGE[:3]:
                px(im, x, y, WHITE if x < 21 else LIGHT)
    line(im, [(4, 13), (13, 21)], MID); line(im, [(16, 14), (16, 19)], MID); line(im, [(28, 13), (19, 21)], MID)
    ellipse(im, 11, 19, 21, 28, LIGHT, DARK)
    for (x, y) in [(13, 21), (14, 21), (13, 22), (17, 20), (12, 24), (16, 23), (17, 24), (14, 26), (19, 23)]: px(im, x, y, WHITE)
    for (x, y) in [(15, 22), (15, 25), (18, 22), (19, 26), (13, 25), (17, 27)]: px(im, x, y, MID)


def NOTE(im):
    # (a comment has no key: the ground only)
    pass


def claw(im, open_):
    # the robot arm's claw from above the crate: two steel fingers on a grey wrist
    solid(im, mask(('rect', 13, 1, 18, 10)), *GREY)
    d = 3 if open_ else 0
    solid(im, mask([(8 - d, 9), (14, 9), (14, 12), (11 - d, 12), (11 - d, 17), (8 - d, 15)]), *GREY)
    solid(im, mask([(17, 9), (23 + d, 9), (23 + d, 15), (20 + d, 17), (20 + d, 12), (17, 12)]), *GREY)


def crate(im, y):
    # a packed module: an orange crate with its straps
    solid(im, mask(('rect', 9, y, 22, y + 9)), ORANGE, YELLOW, RED, RED, 2)
    for x in range(9, 23): px(im, x, y + 4, DARK)
    for yy in range(y, y + 10): px(im, 15, yy, DARK)


def GRAB(im):
    crate(im, 15)
    claw(im, False)


def DROP(im):
    V['shade_ellipse'](im, 6, 26, 25, 31)
    crate(im, 18)
    claw(im, True)
    for (x, y) in [(15, 14), (16, 15), (15, 16)]: px(im, x, y, WHITE)


def CABLE(im):
    # a black cable coiled from the upper left to a yellow-tipped plug
    line(im, [(4, 6), (10, 12), (8, 18), (14, 22), (22, 18), (26, 24)], BLACK)
    line(im, [(5, 6), (11, 12), (9, 18), (15, 22), (23, 18), (27, 24)], DARK)
    solid(im, mask(('rect', 24, 23, 29, 28)), YELLOW, WHITE, ORANGE, ORANGE, 1)


def SMASH(im):
    # a rock split by a hammer's blow
    V['shade_ellipse'](im, 4, 24, 28, 30)
    solid(im, mask([(4, 25), (7, 14), (14, 10), (15, 26)]), MID, LIGHT, DARK, BLACK, 2)
    solid(im, mask([(17, 26), (18, 10), (25, 13), (28, 25)]), MID, LIGHT, DARK, BLACK, 2)
    for (x, y) in [(16, 4), (16, 6), (12, 5), (20, 5), (14, 2), (18, 2)]: px(im, x, y, YELLOW)


def FILL(im):
    # sand ripples, levelled by a blade
    for k, y in enumerate([20, 24, 28]):
        line(im, [(3, y), (9, y - 2), (15, y), (21, y - 2), (28, y)], SAND if k % 2 == 0 else ORANGE)
    solid(im, mask(('rect', 6, 10, 26, 15)), *GREY)
    solid(im, mask(('rect', 14, 2, 18, 10)), *GREY)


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

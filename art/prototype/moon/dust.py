"""Dust on the Moon's solar arrays (docs/moon-survival.md, Dusty solar arrays), and the crew member cleaning one.

Made from the game's own moon_solar.png: only the pixels of its panels' faces change, to the palette's greys, so the
outlines, feet and shadows stay as they are. The panels lean back, so dust slides down them and lies thickest along
their foot: a drift of uneven height along each row, its crest ragged, its thick parts lighter (the ground's dust in
the sun). Never darker than the clean panel: one that's switched off is drawn dark (renderer.ts dimmedImage).

  moon_solar-dusty.png      2x2  dusty: drifts along the foot of each row
  moon_solar-verydusty.png  2x2  very dusty: grey all over, blue only here and there along the top
  moon_solar-cleaner.png    16x8 px frames: an astronaut with a long brush, walking and brushing
  moon_crew-walk.png        16x8 px frames: the same astronaut with nothing in hand, walking (to shelter from a solar
                            storm and back: cleaner.ts)

Run from anywhere, after moonbase.py: python3 art/prototype/moon/dust.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _moon import MOON_BUILDINGS, KEY, KEY_SHADE, BLACK, DARK, MID, LIGHT, WHITE, YELLOW, ORANGE, finish, px  # noqa: E402
from PIL import Image  # noqa: E402

ROWS, X0, X1, FACE = (3, 10, 17, 24), 2, 28, 4        # moonbase.py solar(): the rows' tops, their ends, the face's height
A = lambda c: c + (255,)


# how high the dust lies on each row's 27 columns, px up from its foot (4: over the top edge)
DRIFTS = {
    1: ('122233221112222111233322112', '222111112223322211122233221', '112222334322111222211112233', '221122222111233322122221122'),
    2: ('334443322344443323334432233', '233444433223343334443322344', '344332233444433322344433233', '333223444332234443333224443'),
}


def dusty(level):
    """The array with `level` of dust: 1 dusty, 2 very dusty."""
    im = Image.open(os.path.join(MOON_BUILDINGS, 'moon_solar.png')).convert('RGBA')
    for r, y in enumerate(ROWS):
        hs = [int(c) for c in DRIFTS[level][r]]
        for x in range(X0, X1 + 1):
            h, west = hs[x - X0], hs[max(0, x - X0 - 1)]
            for v in range(h):
                p = (x, y + FACE - 1 - v)
                was = im.getpixel(p)
                if was == A(WHITE): continue                       # (the frame's corner)
                top = v == h - 1
                if was == A(DARK) and h - v <= (2 if level == 1 else 1): continue   # a rib stands out of thin dust
                # the drift's crest catches the sun where it faces west or lies thick
                im.putpixel(p, A(LIGHT if top and h >= 2 and (h > west or (x + r) % 3 == 0) else MID))
    return im


# the cleaner, facing east, down to the feet: a helmet with a gold visor, a backpack, upright; standing, and two steps
BODY = ('.WW', '.WY', 'MLL', 'MWW')
STAND, STEPS = '.WW', ('.W.', 'W.W')
SUIT = {'W': WHITE, 'L': LIGHT, 'M': MID, 'Y': YELLOW}
HAND = (3, 2)                          # column, and height over the feet
# their strokes: how high over the feet the brush is (6 the panel's top edge .. 3 its foot), how far it leans ahead,
# and the dust coming off it (px ahead of the brush, height)
STROKES = (
    (6, 0, ()), (5, 0, ()), (4, 0, ()), (3, 0, ((1, 1),)),
    (6, 1, ((-1, 0), (2, 1))), (5, 1, ((3, 0),)), (4, 1, ()), (3, 1, ((0, 1), (3, 0))),
)
FW, FH, FX = 16, 8, 7                  # a frame, and the column of the body's west side in it; the feet on its last row


def cleaner_frame(west, legs, stroke, brush=True):
    im = Image.new('RGB', (FW, FH), KEY)
    f = FH - 1
    X = lambda c: FX + 2 - c if west else FX - 1 + c
    def at(c, h, col): px(im, X(c), f - h, col)
    if stroke:
        up, lean, dust = stroke
        (c0, h0), c1, h1 = HAND, HAND[0] + 1 + lean, up - 1
        n = max(abs(c1 - c0), abs(h1 - h0), 1)
        for i in range(n + 1): at(round(c0 + (c1 - c0) * i / n), round(h0 + (h1 - h0) * i / n), BLACK)    # the handle
        for c in (-1, 0, 1): at(c1 + c, up, ORANGE)                                                     # the brush
        for c, h in dust: at(c1 + c, h, LIGHT)
    elif not brush:                                                # hands free: the arm swings with the step
        at(3, 2, LIGHT if legs == STEPS[0] else MID)
    else:                                                          # carried upright in front, like a broom
        for h in range(5): at(3, h, BLACK)
        for c in (2, 3, 4): at(c, 5, ORANGE)
    for r, row in enumerate((*BODY, legs)):
        for c, ch in enumerate(row):
            if ch != '.': at(c, 4 - r, SUIT[ch])
    for x in (FX + 2, FX + 3, FX + 4):                              # the shadow, east of the feet
        if im.getpixel((x, f)) == KEY: px(im, x, f, KEY_SHADE)
    return finish(im)


def cleaner():
    """The crew member who cleans the arrays (client/src/cleaner.ts): frames side by side, facing east then west, each
    two steps of walking, then the strokes."""
    frames = [cleaner_frame(west, legs, stroke) for west in (False, True)
              for legs, stroke in [*((s, None) for s in STEPS), *((STAND, s) for s in STROKES)]]
    strip = Image.new('RGBA', (FW * len(frames), FH), (0, 0, 0, 0))
    for f, im in enumerate(frames): strip.paste(im, (f * FW, 0))
    return strip


def walker():
    """Crew walking with nothing in hand (client/src/cleaner.ts walkAt): facing east then west, two steps each."""
    frames = [cleaner_frame(west, legs, None, brush=False) for west in (False, True) for legs in STEPS]
    strip = Image.new('RGBA', (FW * len(frames), FH), (0, 0, 0, 0))
    for f, im in enumerate(frames): strip.paste(im, (f * FW, 0))
    return strip


if __name__ == '__main__':
    for name, im in (('solar-dusty', dusty(1)), ('solar-verydusty', dusty(2)), ('solar-cleaner', cleaner()), ('crew-walk', walker())):
        im.save(os.path.join(HERE, f'moon_{name}.png'))
        im.save(os.path.join(MOON_BUILDINGS, f'moon_{name}.png'))
        im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(HERE, f'moon_{name}@4x.png'))

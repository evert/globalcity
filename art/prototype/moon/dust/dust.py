"""Dusty solar arrays (docs/dusty-panels.md), a proposal: nothing here is in the game yet.

Made from the game's own moon_solar.png: only the pixels of its panels' faces change, to the palette's greys, so the
outlines, feet and shadows stay as they are. The panels lean back, so dust slides down them and lies thickest along
their foot: a drift of uneven height along each row, its crest ragged, its thick parts lighter (the ground's dust in
the sun). Never darker than the clean panel: one that's switched off is drawn dark (renderer.ts dimmedImage).

  moon_solar-dusty.png      2x2  dusty: drifts along the foot of each row
  moon_solar-dusty2.png     2x2  very dusty: grey all over, blue only here and there along the top

Run from anywhere: python3 art/prototype/moon/dust/dust.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from _moon import MOON_BUILDINGS, BLUE, WATER, DARK, MID, LIGHT, WHITE, rnd  # noqa: E402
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


if __name__ == '__main__':
    for level, name in ((1, 'dusty'), (2, 'dusty2')):
        im = dusty(level)
        im.save(os.path.join(HERE, f'moon_solar-{name}.png'))
        im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(HERE, f'moon_solar-{name}@4x.png'))

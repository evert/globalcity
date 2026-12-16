"""Dust on the Moon's solar arrays (docs/moon-survival.md, Dusty solar arrays), and the crew member cleaning one.

Made from the game's own moon_solar.png: only the pixels of its panels' faces change, to the palette's greys, so the
outlines, feet and shadows stay as they are. The panels lean back, so dust slides down them and lies thickest along
their foot: a drift of uneven height along each row, its crest ragged, its thick parts lighter (the ground's dust in
the sun). Never darker than the clean panel: one that's switched off is drawn dark (renderer.ts dimmedImage).

  moon_solar-dusty.png      2x2  dusty: drifts along the foot of each row
  moon_solar-verydusty.png  2x2  very dusty: grey all over, blue only here and there along the top
  moon_solar-cleaner.png    10x8 px frames: an astronaut (_moon.py person) with a long brush, walking and brushing

Run from anywhere, after moonbase.py: python3 art/prototype/moon/dust.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _moon import MOON_BUILDINGS, KEY, DARK, MID, LIGHT, WHITE, YELLOW, finish, person, px  # noqa: E402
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


# the cleaner's strokes: the brush's reach up the face (1 its foot .. 4 the top edge), how far it leans east, and the
# dust coming off, px from the cleaner's head
STROKES = (
    (3, 0, ()), (2, 0, ()), (1, 0, ((-2, -1),)),
    (3, 1, ((-2, 0), (-3, -1))), (2, 1, ((-3, 0),)), (1, 1, ((3, -1),)),
    (3, 0, ((3, 0), (4, -1))), (1, 0, ((4, 0), (-2, -1))),
)
FW, FH, HX, HY = 10, 8, 4, 5           # a frame, and the cleaner's head in it


def cleaner():
    """The crew member who cleans the arrays (client/src/cleaner.ts): frames side by side, facing east then west, each
    walking with the brush over the shoulder, then the strokes."""
    frames = []
    for west in (False, True):
        for stroke in (None, *STROKES):
            im = Image.new('RGB', (FW, FH), KEY)
            person(im, HX, HY)
            if west:
                px(im, HX, HY, YELLOW); px(im, HX + 1, HY, WHITE); px(im, HX, HY + 1, KEY); px(im, HX + 1, HY + 1, WHITE)
            if stroke:
                up, lean, dust = stroke
                for k in range(1, up + 1): px(im, HX + (lean if k > 1 else 0), HY - k, LIGHT)     # the handle
                for dx in (-1, 0, 1): px(im, HX + lean + dx, HY - up - 1, WHITE)                # the brush
                for dx, dy in dust: px(im, HX + dx, HY + dy, LIGHT)
            else:
                px(im, HX + (2 if west else -1), HY, LIGHT)
            frames.append(finish(im))
    strip = Image.new('RGBA', (FW * len(frames), FH), (0, 0, 0, 0))
    for f, im in enumerate(frames): strip.paste(im, (f * FW, 0))
    return strip


if __name__ == '__main__':
    for name, im in (('dusty', dusty(1)), ('verydusty', dusty(2)), ('cleaner', cleaner())):
        im.save(os.path.join(HERE, f'moon_solar-{name}.png'))
        im.save(os.path.join(MOON_BUILDINGS, f'moon_solar-{name}.png'))
        im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(HERE, f'moon_solar-{name}@4x.png'))

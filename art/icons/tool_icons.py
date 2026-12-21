"""The Query and Bulldoze tools' toolbar icons (client/src/icons.ts): 16x16 pixel art in the Micropolis palette.

Run from the repo root: python3 art/icons/tool_icons.py
Writes client/public/assets/ui/tool-icons.png, one row of 16x16 icons in the order of ICONS (OWN_ICONS in icons.ts has
the same list), clear around the shapes: the toolbar puts its bare ground behind them. Drawn at 2x like the road and
rail tiles beside them, in flat colours with a black outline and no shading. The Moon's Query is the same magnifying
glass on regolith (art/prototype/moon/toolicons.py).
"""
import os
import sys

from PIL import Image

sys.dont_write_bytecode = True  # (no __pycache__ in art/prototype)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'prototype'))
from pixlib import BLACK, DARK, LIGHT, ORANGE, WATER, WHITE, YELLOW  # noqa: E402

C = {'K': BLACK, 'D': DARK, 'L': LIGHT, 'W': WHITE, 'w': WATER, 'y': YELLOW, 'o': ORANGE}

# '.' is clear; draw() turns the clear pixels side-on to a shape black
ICONS = {
    # a magnifying glass (the hotkey's badge covers the top left corner)
    'query': [
        '................',
        '.......WWWWW....',
        '......WwwwwwW...',
        '.....WwwwwwwwW..',
        '.....WwwwwwwwW..',
        '.....WwwwwwwwW..',
        '.....WwwwwwwwW..',
        '.....WwwwwwwwW..',
        '......WwwwwwW...',
        '......WWWWWW....',
        '....oo..........',
        '...ooo..........',
        '..ooo...........',
        '..oo............',
        '................',
        '................',
    ],
    # a bulldozer from the side, its blade to the left
    'bulldozer': [
        '................',
        '................',
        '.........yyyyy..',
        '.........ywwwy..',
        '.........ywwwy..',
        '.........ywwwy..',
        '.....yyyyyyyyy..',
        '.LL..yyyyyyyyy..',
        '.LL..yyyyyyyyy..',
        '.LL..yyyyyyyyy..',
        '.LL..DDDDDDDDD..',
        '.LLLDDDDDDDDDDD.',
        '.LL.DDDDDDDDDDD.',
        '.LLL.DDDDDDDDD..',
        '................',
        '................',
    ],
}


def draw(name: str) -> Image.Image:
    rows = ICONS[name]
    assert len(rows) == 16 and all(len(r) == 16 for r in rows), name
    im = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            near = [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
            if ch != '.':
                im.putpixel((x, y), C[ch] + (255,))
            elif any(0 <= a < 16 and 0 <= b < 16 and rows[b][a] != '.' for a, b in near):
                im.putpixel((x, y), BLACK + (255,))
    return im


def main() -> None:
    strip = Image.new('RGBA', (16 * len(ICONS), 16), (0, 0, 0, 0))
    for i, name in enumerate(ICONS):
        strip.paste(draw(name), (i * 16, 0))
    strip.save(os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'public', 'assets', 'ui', 'tool-icons.png'), optimize=True)


if __name__ == '__main__':
    main()

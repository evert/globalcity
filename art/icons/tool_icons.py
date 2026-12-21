"""The Query and Bulldozer tools' toolbar icons (client/src/icons.ts): 32x32 pixel art, one art px per CSS px.

Run from the repo root: python3 art/icons/tool_icons.py
Writes client/public/assets/ui/tool-icons.png, one row of 32x32 icons in the order of ICONS (OWN_ICONS in icons.ts has
the same list), clear around the shapes: the toolbar puts its bare ground behind them. One flat, muted colour a part
and a thin dark outline, so they sit quietly beside the road and rail tiles. The Moon's Query is the same magnifying
glass on regolith (art/prototype/moon/toolicons.py: run it too after a change here).
"""
import math
import os

from PIL import Image, ImageDraw

S = 32
LINE, TRACK, WHEEL, STEEL = (0x26, 0x26, 0x26), (0x3f, 0x3f, 0x3f), (0x7f, 0x7f, 0x7f), (0xbf, 0xbf, 0xbf)
OCHRE, WOOD, GLASS, GLINT = (0xc9, 0xa2, 0x4a), (0x7b, 0x5a, 0x34), (0x8f, 0xa3, 0xb0), (0xc4, 0xd0, 0xd6)


def query() -> Image.Image:
    """A magnifying glass, its lens to the right (the hotkey's badge covers the top left corner)."""
    im = Image.new('RGBA', (S, S))
    cx, cy, r = 19.5, 11.5, 9.3
    for y in range(S):
        for x in range(S):
            dist = math.hypot(x - cx, y - cy)
            along, across = (x - cx) - (y - cy), abs((x - cx) + (y - cy))  # the handle's axis, down to the left
            if dist <= r:
                im.putpixel((x, y), STEEL if dist > r - 2 else GLASS)
            elif -31 <= along < -17 and across <= 2:
                im.putpixel((x, y), WOOD)
            elif -17 <= along <= -13 and across <= 1:
                im.putpixel((x, y), STEEL)
    for at in ((15, 9), (15, 8), (16, 7), (17, 6), (18, 6)):
        im.putpixel(at, GLINT)
    return im


def bulldozer() -> Image.Image:
    """A bulldozer from the side, its blade to the left."""
    im = Image.new('RGBA', (S, S))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([9, 21, 29, 28], 3, fill=TRACK)
    for x in (12, 18, 24):
        d.rectangle([x, 24, x + 2, 25], fill=WHEEL)
    d.rectangle([10, 13, 28, 20], fill=OCHRE)  # hood
    d.rectangle([13, 8, 14, 12], fill=TRACK)  # exhaust
    d.rectangle([18, 4, 28, 13], fill=OCHRE)  # cab
    d.rectangle([20, 6, 26, 11], fill=GLASS)
    for x in (12, 14):
        d.rectangle([x, 15, x, 18], fill=TRACK)  # grille
    d.rectangle([6, 22, 9, 23], fill=OCHRE)  # the blade's arm
    for y in range(13, 29):
        x = 3 if 15 <= y <= 24 else 2 if y in (14, 25, 26) else 1
        d.rectangle([x, y, x + 2, y], fill=STEEL)
    return im


ICONS = {'query': query, 'bulldozer': bulldozer}


def draw(name: str) -> Image.Image:
    """An icon with its outline: the clear pixels side-on to the shape turn dark."""
    im = ICONS[name]()
    out = im.copy()
    for y in range(S):
        for x in range(S):
            near = [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
            if not im.getpixel((x, y))[3] and any(0 <= a < S and 0 <= b < S and im.getpixel((a, b))[3] for a, b in near):
                out.putpixel((x, y), LINE)
    return out


def main() -> None:
    strip = Image.new('RGBA', (S * len(ICONS), S))
    for i, name in enumerate(ICONS):
        strip.paste(draw(name), (i * S, 0))
    strip.save(os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'public', 'assets', 'ui', 'tool-icons.png'), optimize=True)


if __name__ == '__main__':
    main()

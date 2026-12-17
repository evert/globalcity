"""Heat-proof electronics' picture in the Research panel (shared/src/science.ts `picture`): a chip on bare ground,
36x36, shown at 2x as the buildings' icons are.

Run from the repo root: python3 art/icons/heatproof.py
Writes client/public/assets/ui/heatproof.png.
"""
import os
import sys

from PIL import ImageDraw

sys.dont_write_bytecode = True  # (no __pycache__ in art/prototype)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'prototype'))
from pixlib import BLACK, DARK, LIGHT, MID, ORANGE, WHITE, YELLOW, canvas  # noqa: E402

N = 36
im = canvas(3, 'dirt', 'heatproof').crop((0, 0, N, N))
d = ImageDraw.Draw(im)
A, B = 8, 27  # the package, first and last pixel

# the legs, six a side, each with its shadow
for i in range(6):
    p = A + 2 + i * 3
    for box in ((p, A - 4, p, A - 1), (p, B + 1, p, B + 4), (A - 4, p, A - 1, p), (B + 1, p, B + 4, p)):
        d.rectangle([box[0] + 1, box[1] + 1, box[2] + 1, box[3] + 1], fill=BLACK)
    for box in ((p, A - 4, p, A - 1), (p, B + 1, p, B + 4), (A - 4, p, A - 1, p), (B + 1, p, B + 4, p)):
        d.rectangle(box, fill=LIGHT)
# the package, lit from the top left
d.rectangle([A + 1, A + 1, B + 1, B + 1], fill=BLACK)
d.rectangle([A, A, B, B], fill=DARK)
d.line([A, A, B, A], fill=MID)
d.line([A, A, A, B], fill=MID)
im.putpixel((A + 2, A + 2), WHITE)  # leg 1's mark
im.putpixel((A + 3, A + 2), WHITE)
im.putpixel((A + 2, A + 3), WHITE)
im.putpixel((A + 3, A + 3), WHITE)
# the chip in its window, glowing
d.rectangle([13, 13, 22, 22], fill=BLACK)
d.rectangle([14, 14, 21, 21], fill=ORANGE)
d.line([14, 14, 21, 14], fill=YELLOW)
d.line([14, 14, 14, 21], fill=YELLOW)
for x, y in ((16, 16), (19, 16), (16, 19), (19, 19)):
    d.rectangle([x, y, x + 1, y + 1], fill=YELLOW)

im.save(os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'public', 'assets', 'ui', 'heatproof.png'), optimize=True)

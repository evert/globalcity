"""The ground station (2x2): a dish that hears the solar watch probe, its equipment hut, a fenced gravel pad.

The dish is a sprite-ai MCP generation (dish_ai.png, generation 85614ad2-6aec-4860-9d12-1d17eda580c6): its grass
diorama base dropped, mirrored so its lit side faces west as the originals', and mapped onto the 14 Micropolis colours
by brightness. The pad, hut (an oblique block, skew 1), fence and shadow are drawn here. Night: the hut's windows,
two pad lamps, and a red beacon on the dish's feed that blinks (two frames).

Run: python3 art/prototype/groundstation/groundstation.py   (writes groundstation.png, groundstation-night.png and
@4x copies here, the two PNGs to client/public/assets/buildings).
"""
import os, sys, colorsys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'client', 'public', 'assets', 'buildings')
sys.path.insert(0, os.path.join(HERE, '..', 'civic'))
from _civ import *  # noqa: F401,F403

N = 32
# where the dish goes (its sprite's top left), and the rows of the sprite kept (the dish and pedestal, not the diorama)
DISH_AT, DISH_ROWS = (6, 2), 17
TIP = None  # the feed's tip, found from the sprite (the brightest pixel nearest the dish's middle)


def dish_pixels():
    """The dish, from sprite-ai's (dish_ai.png) as a guide but redrawn to read at 32 px: a white bowl tilted up to
    the south-west sky (its open face to the viewer), lit inside on its far side, a dark rim below, the feed on three
    struts over its middle; it stands on a neck over the pedestal."""
    out = {}
    cx, cy, rx, ry = 21, 8, 7, 5                      # the bowl's rim, an ellipse
    for y in range(cy - ry, cy + ry + 1):
        for x in range(cx - rx, cx + rx + 1):
            d = ((x - cx) / (rx + 0.5)) ** 2 + ((y - cy) / (ry + 0.5)) ** 2
            if d > 1: continue
            # inside the bowl: lit on its upper-right (far) side, shaded towards the lower-left (near) wall
            k = (x - cx) / rx - (y - cy) / ry
            c = WHITE if k > 0.5 else LIGHT if k > -0.6 else MID
            if d > 0.72: c = WHITE if (y < cy and x > cx - 3) else LIGHT   # the rim
            out[(x, y)] = c
    # the back of the bowl, a crescent below its rim on the south-west (it tips towards us)
    inside = lambda x, y, ox, oy: ((x - cx - ox) / (rx + 0.5)) ** 2 + ((y - cy - oy) / (ry + 0.5)) ** 2 <= 1
    for y in range(cy - ry, cy + ry + 3):
        for x in range(cx - rx - 2, cx + rx + 1):
            if (x, y) not in out and inside(x, y, -1, 2): out[(x, y)] = DARK if inside(x, y, 0, 1) else MID
    # the feed: three struts from the rim to a point over the middle
    tip = (cx - 1, cy - 1)
    for (x0, y0) in [(cx - rx + 1, cy + 2), (cx + 2, cy - ry + 1), (cx + rx - 1, cy + 2)]:
        for t in range(1, 6):
            x, y = round(x0 + (tip[0] - x0) * t / 6), round(y0 + (tip[1] - y0) * t / 6)
            out[(x, y)] = DARK
    out[tip] = BLACK; out[(tip[0] + 1, tip[1])] = DARK
    # the neck down to the pedestal
    for y in range(cy + ry + 3, cy + ry + 6):
        out[(cx - 2, y)] = LIGHT; out[(cx - 1, y)] = MID; out[(cx, y)] = DARK
    return out


def base():
    im = ground(2, 'grass', 'groundstation')
    # the fence, and the concrete pad under the dish
    for x in range(1, 31, 2): px(im, x, 1, DARK); px(im, x, 30, DARK)
    for y in range(1, 31, 2): px(im, 1, y, DARK); px(im, 30, y, DARK)
    rect(im, 16, 21, 25, 25, LIGHT); rect(im, 16, 21, 25, 25, None, MID)
    # the hut, south-west, its door and windows on the south face, a path to the gate
    rect(im, 8, 26, 10, 30, LIGHT)
    block(im, 6, 19, 8, 5, 4, roof=LIGHT, west=WHITE, south=MID, sh=(3, 2))
    for u in (2, 5): x, y = south_px(6, 19, 8, 5, 4, 1, u, 1); px(im, x, y, BLACK)
    # a cable from the hut to the dish
    line(im, [(14, 21), (18, 21)], DARK)
    dish = dish_pixels()
    # the dish's shadow on the pad, east-south-east
    m = Image.new('L', im.size, 0)
    for (x, y) in dish:
        if y > 13: continue                           # (the bowl's: the neck's is the pedestal's)
        X, Y = x + 4, y + 9
        if 0 <= X < N - 1 and 0 <= Y < N - 1 and (X, Y) not in dish: m.putpixel((X, Y), 255)
    shade_mask(im, m)
    for (x, y), c in dish.items():
        if 0 <= x < N and 0 <= y < N: px(im, x, y, c)
    bad = {c for c in im.getdata() if c not in PALETTE}
    assert not bad, f'off-palette colours {list(bad)[:5]}'
    return im, dish


def tip_of(dish):
    return min((p for p, c in dish.items() if c == BLACK), key=lambda p: p[1])


def lights(dish):
    """Opaque pixels are lights (the game gives them a halo), the rest a wash, as in art/nightlights."""
    im = Image.new('RGBA', (N, N)); q = im.load()
    SOFT, WARM = (255, 230, 168), (255, 196, 108)
    for u, c in ((2, SOFT), (5, WARM)):
        x, y = south_px(6, 19, 8, 5, 4, 1, u, 1); q[x, y] = c + (255,)
    for (x, y) in ((12, 26), (28, 14)): q[x, y] = SOFT + (255,)
    strip = Image.new('RGBA', (N * 2, N))
    for f in range(2):
        strip.paste(im, (f * N, 0))
        if f == 0:
            tx, ty = tip_of(dish)
            strip.putpixel((tx, ty), (255, 60, 40, 255))
    return strip


if __name__ == '__main__':
    day, dish = base()
    night = lights(dish)
    for d in (HERE, OUT):
        day.save(os.path.join(d, 'groundstation.png')); night.save(os.path.join(d, 'groundstation-night.png'))
    day.resize((N * 4, N * 4), Image.NEAREST).save(os.path.join(HERE, 'groundstation@4x.png'))
    night.resize((N * 8, N * 4), Image.NEAREST).save(os.path.join(HERE, 'groundstation-night@4x.png'))

"""Mars versions of the Moon base modules: the Moon's own drawings (art/prototype/moon/moonbase.py), made again with
the regolith they heap up in Mars rust and Mars dust laid over them (_mars.dust), plus the two landers that come down
on Mars, parked, and a landing pad big enough for them.

  mars_habitat      3x3  the dome on a drum of bagged rust regolith
  mars_control      3x3
  mars_lab          3x3
  mars_hydroponics  4x2
  mars_icemine      5x5  its spoil berm, benches, haul ramp and tailings heap in rust
  mars_tank         2x2
  mars_dish         3x3
  mars_garage       3x2
  mars_solar        2x2  clean panels, dust in the feet; -dusty and -verydusty with rust dust on the panels
  mars_canister_*   1x1  water, oxygen, hydrogen, food
  mars_lander       3x3  the Mars cargo lander, unloaded, parked (from the landing sprite, mars/rockets/landers.py)
  mars_lander_crew  3x3  the Mars crew lander, parked
  mars_pad          5x5  a landing pad for those: its disc under a parked lander's feet when the lander stands at
                         tile (1, 1) of the pad

Each has the Moon file's size, frames and anchor (but the lander and pad, which are bigger), and its night strip.
Run: python3 art/prototype/mars/modules/modules.py
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _mars import *  # noqa: F401,F403,E402
from _mars import mb, recoloured, tops, HERE  # noqa: E402
import _civ  # noqa: E402

sys.path.insert(0, os.path.join(ROOT, 'art', 'prototype', 'mars', 'rockets'))
import landers as craft  # noqa: E402

WIN, WARM_, BEAC = mb.WIN, mb.WARM_, mb.BEAC


def moon(fn, seed, extra_tops=(), **kw):
    """A Moon module drawn again, Mars dust over it: in the feet of its walls and parts, on its roofs, lids, domes and
    vaults (and on the px of extra_tops)."""
    with tops() as found:
        im, night = fn()
    found.update(extra_tops); found.edge_only.update(extra_tops)
    return dust(im, seed, tops=found, **kw), night


def disc(cx, cy, r):
    return {(x, y) for y in range(cy - r, cy + r + 1) for x in range(cx - r, cx + r + 1)
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r}


def habitat():
    """The habitat: its drum's sandbags filled with Mars regolith, so rust where the Moon's are grey."""
    real = mb.rotunda

    def rusty(im, cx, cy, r, dh, body=None, band=None, **kw):
        if body == (LIGHT, MID, DARK, BLACK):
            body, band = (DIRT, SAND, DARK, BLACK), {k: SAND for k in (band or {})}
        return real(im, cx, cy, r, dh, body=body or (WHITE, LIGHT, MID, DARK), band=band, **kw)
    mb.rotunda = rusty
    try:
        with tops() as found:
            im, night = mb.habitat()
    finally:
        mb.rotunda = real
    bags(im)
    return dust(im, 'hab', tops=found), night


def bags(im, length=3):
    """Sandbags on the habitat's drum (its DIRT and SAND, before the dust: nothing else in the habitat is), laid like
    bricks: rows of bags 2 px high, each `length` px long, every other row half a bag along. A bag's top row keeps
    its colour (lit), its lower row and its end go a shade down (the gaps between bags)."""
    p = im.load()
    down = {DIRT: SAND, SAND: DARK}
    for y in range(im.height):
        for x in range(im.width):
            c = p[x, y]
            if c not in down: continue
            u = (x + (y // 2) % 2 * 2) % length
            if u == length - 1: p[x, y] = down[c]
            elif y % 2 and c == DIRT: p[x, y] = SAND


def icemine():
    """The ice mine: what it digs and tips is rust (the pit's berm and benches, the tailings heap), and the haul ramp
    down the benches."""
    real = {n: getattr(mb, n) for n in ('pit', 'heap')}

    def under_rust(f):
        def g(*a, **k):
            with recoloured(RUST):
                return f(*a, **k)
        return g
    for n, f in real.items(): setattr(mb, n, under_rust(f))
    try:
        with tops() as found:
            im, night = mb.icemine()
    finally:
        for n, f in real.items(): setattr(mb, n, f)
    ramp = {(34 + k, 30 - k // 3) for k in range(16)}
    remap_where(im, lambda x, y: (x, y) in ramp, {LIGHT: DIRT, MID: SAND})
    return dust(im, 'ice', tops=found), night


# ------------------------------------------------------------------------------------------------ landers
LANDER_GROUND = 44            # the row of a parked lander's ground, under its feet, in its 48x48 image
LANDER_X = 24                 # and the middle of its feet


def parked(frame, anchor, seed, lights):
    """A lander from its landing sprite (a frame of mars/rockets/landers.py, on the key colour) standing on Mars: its
    ground point at (LANDER_X, LANDER_GROUND) of a 3x3 image, a scorch under it, its shadow to the east (its outline
    dropped 3 px east and 2 south, as the modules' blocks cast theirs), dust in its feet.
    lights: (x, y, colour, blinks) in the frame's own px."""
    im = canvas(3, 3)
    dx, dy = LANDER_X - anchor[0], LANDER_GROUND - anchor[1]
    pix = {(x + dx, y + dy): frame.getpixel((x, y)) for y in range(frame.height) for x in range(frame.width)
           if frame.getpixel((x, y)) != KEY}
    mb.scorch(im, LANDER_X, LANDER_GROUND - 3, 15, seed)
    shadow = {(x + 3, y + 2) for (x, y) in pix}
    for (x, y) in shadow:
        if 0 <= x < im.width and 0 <= y < im.height and im.getpixel((x, y)) == KEY: im.putpixel((x, y), KEY_SHADE)
    for p, c in pix.items(): px(im, *p, c)
    dust(im, seed, foot=2)
    steady = {(x + dx, y + dy): c for (x, y, c, blink) in lights if not blink}
    blink = {(x + dx, y + dy): c for (x, y, c, blink) in lights if blink}
    return im, [{**steady, **blink}, dict(steady)]


def lander():
    """The cargo lander, unloaded (its container gone to the base), parked: 3x3."""
    frame = craft.cargo_frames()[3]
    return parked(frame, craft.CARGO_ANCHOR, 'cargo', [(24, 16, BEAC, True), (10, 18, WARM_, False), (38, 18, WARM_, False)])


def lander_crew():
    """The crew lander parked: the tall cone on its legs, 3x3. A lit window, a beacon at the nose."""
    frame = craft.crew_frames()[0]
    return parked(frame, craft.CREW_ANCHOR, 'crew', [(16, 3, BEAC, True), (13, 14, WIN, False), (12, 21, WIN, False)])


def pad():
    """A landing pad for the Mars landers, 5x5: the Moon pad (moonbase.py pad()) made bigger. Its disc is centred
    under where a parked lander's bulk stands (at tile (1, 1) of the pad, its feet at (40, 60)), a little south of
    the pad's middle, so an apron fills the top: a sintered strip for unloading, joined to the disc by a taxi lane.
    The blast berm round the east is rust."""
    im = canvas(5, 5)
    CX, CY, R = 40, 49, 28
    for y in range(CY - R, CY + R + 1):
        for x in range(CX - R, CX + R + 1):
            d = math.hypot(x - CX, y - CY)
            if d <= R:
                c = MID if d > R - 2 else DARK
                if d < 11 and rnd(x, y, 'mpad') % 100 < (11 - d) * 8: c = BLACK
                px(im, x, y, c)
    for a in range(0, 360, 2):
        t = math.radians(a)
        px(im, CX + round(17 * math.cos(t)), CY + round(17 * math.sin(t)), WHITE if a % 10 < 7 else DARK)
    for k in range(-6, 7):
        px(im, CX + k, CY, YELLOW); px(im, CX, CY + k, YELLOW)
    lights = []
    for a in range(0, 360, 30):
        t = math.radians(a)
        p = (CX + round((R - 1) * math.cos(t)), CY + round((R - 1) * math.sin(t)))
        px(im, *p, RED if a in (0, 180) else YELLOW); lights.append(p)
    # the apron to the north: a sintered strip for unloading, a taxi lane down to the disc, yellow edge marks, two
    # parking marks (a white T each), a light at each end
    AX0, AY0, AX1, AY1 = 6, 4, 42, 14
    for y in range(AY0, AY1 + 1):
        for x in range(AX0, AX1 + 1):
            edge = y in (AY0, AY1) or x in (AX0, AX1)
            px(im, x, y, MID if edge else DARK)
    for y in range(AY1, CY - R + 2):
        for x in range(34, 41):
            px(im, x, y, MID if x in (34, 40) else DARK)
    for x in range(AX0 + 2, AX1 - 1, 3):
        px(im, x, AY0 + 1, YELLOW)
        if not 33 <= x <= 41: px(im, x, AY1 - 1, YELLOW)
    for y in range(AY1 + 1, CY - R, 3): px(im, 37, y, YELLOW)
    for tx in (14, 26):
        line(im, [(tx - 2, AY0 + 4), (tx + 2, AY0 + 4)], WHITE); line(im, [(tx, AY0 + 5), (tx, AY0 + 8)], WHITE)
    lights += [(AX0 + 1, AY1 - 1), (AX1 - 1, AY1 - 1)]
    for p in lights[-2:]: px(im, *p, YELLOW)
    # the blast berm round the east: heaped rust regolith, lit on top, shadowed east
    for a in range(-70, 24, 1):
        t = math.radians(a)
        for rr in (R + 3, R + 4, R + 5, R + 6):
            x, y = CX + round(rr * math.cos(t)), CY + round(rr * math.sin(t))
            for hgt in range(0, 3):
                px(im, x + hgt, y - hgt, DIRT if hgt == 2 else SAND)
            mb.deep(im, x + 3, y)
    # a fuel cart at the south-west edge, a hose to the pad
    block(im, 6, 72, 6, 4, 3, roof=WHITE, west=LIGHT, south=MID, skew=1, sh=(1, 1), edge=False)
    line(im, [(14, 73), (17, 71)], DARK)
    dust(im, 'mpad')
    return im, [{p: (BEAC if im.getpixel(p) == RED else WARM_) for p in lights}]


# ------------------------------------------------------------------------------------------------ solar dust
def solar_dusty(clean, level):
    """The Mars array with dust on its panels: the Moon's drifts (moon/dust.py) in rust, DIRT where the Moon's are
    light, SAND where they are mid."""
    sys.path.insert(0, os.path.join(ROOT, 'art', 'prototype', 'moon'))
    import dust as moondust
    moon_clean = Image.open(os.path.join(BUILDINGS, 'moon_solar.png')).convert('RGBA')
    moon_dusty = moondust.dusty(level)
    out = clean.copy()
    for y in range(out.height):
        for x in range(out.width):
            c = moon_dusty.getpixel((x, y))
            if c != moon_clean.getpixel((x, y)):
                out.putpixel((x, y), {LIGHT + (255,): DIRT + (255,), MID + (255,): SAND + (255,)}.get(c, c))
    return out


SPECS = [
    ('habitat', 3, 3, habitat),
    ('control', 3, 3, lambda: moon(mb.control, 'ctl')),
    ('lab', 3, 3, lambda: moon(mb.lab, 'lab')),
    ('hydroponics', 4, 2, lambda: moon(mb.hydroponics, 'hyd')),
    ('icemine', 5, 5, icemine),
    ('tank', 2, 2, lambda: moon(mb.tank, 'tank', extra_tops=disc(20, 10, 5))),   # (its head: tank()'s CX + TOP, CY - TOP)
    ('dish', 3, 3, lambda: moon(mb.dish, 'dish')),
    ('garage', 3, 2, lambda: moon(mb.garage, 'gar')),
    ('solar', 2, 2, lambda: moon(mb.solar, 'sol', foot=1)),
    ('lander', 3, 3, lander),
    ('lander_crew', 3, 3, lander_crew),
    ('pad', 5, 5, pad),
] + [(slug, 1, 1, (lambda fn, s: lambda: moon(fn, s, foot=1))(fn, slug)) for slug, _, _, _, _, fn in mb.CANISTER_SPECS]


if __name__ == '__main__':
    for slug, w, h, fn in SPECS:
        im, night = fn()
        out = save_mars(im, slug, w, h, night)
        if slug == 'solar':
            for level, name in ((1, 'solar-dusty'), (2, 'solar-verydusty')):
                d = solar_dusty(out, level)
                d.save(os.path.join(HERE, f'mars_{name}.png'))
                d.resize((d.width * 4, d.height * 4), Image.NEAREST).save(os.path.join(HERE, f'mars_{name}@4x.png'))
                d.save(os.path.join(BUILDINGS, f'mars_{name}.png'))
        print('mars_' + slug, out.size, len(night or []), 'night frames')

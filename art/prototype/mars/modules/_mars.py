"""Shared bits for the Mars base modules: the Moon's drawing code (art/prototype/moon/moonbase.py), a pass that lays
Mars dust on what it draws, recolouring for the regolith a module heaps up (rust in place of grey), and saving as
mars_<slug>.png next to the Moon's moon_<slug>.png (same size, frames and anchor, so the game can swap them).

Everything stays on the 14 Micropolis colours. Mars' warmth comes from the two earth colours: DIRT (the pale
salmon-ochre of fine dust in the sun) and SAND (the khaki-brown of dust in shade).
"""
import os
import sys
sys.dont_write_bytecode = True
from contextlib import contextmanager

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'art', 'prototype', 'moon'))
import moonbase as mb  # noqa: E402
from moonbase import *  # noqa: E402,F401,F403
from _moon import KEY, KEY_SHADE, KEY_DEEP, finish  # noqa: E402,F401
from PIL import Image  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))   # (moonbase's HERE came in with the * import)

BUILDINGS = os.path.join(ROOT, 'client', 'public', 'assets', 'buildings')
SHEETS = os.environ.get('SHEETS', '/tmp/claude-1002/s/349713017223/scratchpad')
GROUND = (KEY, KEY_SHADE, KEY_DEEP)
# grey regolith to Mars rust, for things heaped from the ground (berms, bags, tailings)
RUST = {WHITE: DIRT, LIGHT: DIRT, MID: SAND, DARK: DARK, BLACK: BLACK}
# the game's Mars ground (shared/src/biomeart.ts Rust0..Rust5: ground, speck), for review sheets
RUSTS = [((0x5b, 0x43, 0x36), (0x3f, 0x2d, 0x24)), ((0x72, 0x4b, 0x37), (0x55, 0x35, 0x2a)),
         ((0x8b, 0x57, 0x39), (0x69, 0x3f, 0x29)), ((0xa3, 0x65, 0x3f), (0x7d, 0x4a, 0x2e)),
         ((0xba, 0x78, 0x4b), (0x92, 0x59, 0x35)), ((0xcf, 0x90, 0x60), (0xa8, 0x6d, 0x45))]


@contextmanager
def recoloured(mapping, *names):
    """While inside, moonbase's px/line/rect (or the helpers named) draw their colours through `mapping`: so a helper
    such as heap() or pit() lays rust where on the Moon it laid grey."""
    names = names or ('px', 'line', 'rect')
    saved = {n: getattr(mb, n) for n in names}

    def wrap(f):
        def g(*a, **k):
            a = list(a)
            for i, v in enumerate(a):
                if isinstance(v, tuple) and len(v) == 3 and v in mapping: a[i] = mapping[v]
            for kk, v in k.items():
                if isinstance(v, tuple) and len(v) == 3 and v in mapping: k[kk] = mapping[v]
            return f(*a, **k)
        return g
    for n in names: setattr(mb, n, wrap(saved[n]))
    try:
        yield
    finally:
        for n, f in saved.items(): setattr(mb, n, f)


def remap_where(im, mask, mapping):
    """Recolour the pixels for which mask(x, y) holds."""
    p = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if mask(x, y) and p[x, y] in mapping: p[x, y] = mapping[p[x, y]]


def noise(x, y, seed, scale=6):
    """Smooth value noise in 0..1 (bilinear between fixed random corners `scale` px apart): where dust has settled."""
    gx, gy = x / scale, y / scale
    x0, y0 = int(gx), int(gy)
    fx, fy = gx - x0, gy - y0
    v = lambda a, b: rnd(a, b, seed) % 1000 / 999
    top = v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx
    bot = v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx
    return top * (1 - fy) + bot * fy


def dust(im, seed, foot=2, cover=0.55, keep=()):
    """Mars dust over everything a module drew (in place, on the key-coloured RGB drawing). It banks against the
    foot of each wall and part (the lowest px of each column of it: solid, then every other px), and lies in drifts
    on the roofs and faces where the noise is over `cover`, dithered every other px (every fourth on a drift's edge): DIRT on lit grey, SAND on the
    mid grey; on white only every fourth px. Black, the colours of lights and paint, and `keep` (a set of (x, y))
    stay as they are."""
    p = im.load()
    W, H = im.size
    out = {}
    for x in range(W):
        up = None
        for y in range(H - 1, -1, -1):
            if p[x, y] in GROUND:
                up = None
                continue
            up = 0 if up is None else up + 1
            c = p[x, y]
            if (x, y) in keep or c not in (WHITE, LIGHT, MID): continue
            odd = (x + y) % 2
            if up < foot and (up == 0 or odd):
                out[(x, y)] = DIRT if c in (WHITE, LIGHT) else SAND
            else:
                n = noise(x, y, seed)
                # the drift's core every other px, its thin edge every fourth
                core, edge = n > cover + 0.1 and odd, n > cover and odd and x % 2
                if c == WHITE and edge or c != WHITE and (core or edge):
                    out[(x, y)] = DIRT if c in (WHITE, LIGHT) else SAND
    for q, c in out.items(): p[q] = c
    return im


def save_mars(im, slug, w, h, night=None, work=None, here=HERE):
    """mars_<slug>.png (and its @4x preview here) in the game's buildings, with its night strip from the lit dicts
    as save_moon makes them, and its work strip from whole frames."""
    out = finish(im)
    name = f'mars_{slug}'
    assert out.size == (w * 16, h * 16), (name, out.size)
    out.save(os.path.join(here, f'{name}.png'))
    out.resize((out.width * 4, out.height * 4), Image.NEAREST).save(os.path.join(here, f'{name}@4x.png'))
    out.save(os.path.join(BUILDINGS, f'{name}.png'))
    if night:
        W, H = w * 16, h * 16
        strip = Image.new('RGBA', (W * len(night), H), (0, 0, 0, 0))
        for f, lit in enumerate(night):
            for (x, y), c in lit.items():
                if 0 <= x < W and 0 <= y < H: strip.putpixel((f * W + x, y), c)
        strip.save(os.path.join(here, f'{name}-night.png'))
        strip.save(os.path.join(BUILDINGS, f'{name}-night.png'))
    if work:
        W = w * 16
        strip = Image.new('RGBA', (W * len(work), h * 16), (0, 0, 0, 0))
        for f, fim in enumerate(work): strip.paste(finish(fim), (f * W, 0))
        strip.save(os.path.join(here, f'{name}-work.png'))
        strip.save(os.path.join(BUILDINGS, f'{name}-work.png'))
    return out


def rust_ground(w, h, shade=3, seed=1):
    """Mars ground for review sheets: a game rust with its specks (one in 37 px, as the Moon's composite)."""
    g, s = RUSTS[shade]
    im = Image.new('RGBA', (w, h), g + (255,))
    p = im.load()
    for y in range(h):
        for x in range(w):
            if rnd(x, y, 'g%d' % seed) % 37 == 0: p[x, y] = s + (255,)
    return im

"""Shared bits for the Mars base modules: the Moon's drawing code (art/prototype/moon/moonbase.py), a pass that lays
Mars dust on what it draws, recolouring for the regolith a module heaps up (rust in place of grey), and saving as
mars_<slug>.png next to the Moon's moon_<slug>.png (same size, frames and anchor, so the game can swap them).

Everything stays on the 14 Micropolis colours. Mars' warmth comes from the two earth colours: DIRT (the pale
salmon-ochre of fine dust in the sun) and SAND (the khaki-brown of dust in shade).
"""
import math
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


class Tops(set):
    """Up-facing px; those in edge_only (round lids: a lattice on a small disc reads as spots) get only the drift
    along their south edge."""
    def __init__(self, *a):
        super().__init__(*a)
        self.edge_only = set()


@contextmanager
def tops(*spaces):
    """While inside, record the up-facing surfaces the drawing helpers lay down (the roof of a block, the lid of a
    cylinder, the crest of a vault that isn't glass; not a dome: dust slides off an inflated skin): the yielded set gets their px, for dust()
    to coat. Patches the helpers in moonbase's and _moon's namespaces and in each dict of `spaces` (a script's
    globals(), for what it calls by name)."""
    import _moon
    found = Tops()
    orig = {'block': _moon.block, 'cylinder': _moon.cylinder, 'vault': _moon.vault}

    def block(im, x, y, w, d, h, *a, **k):
        found.update((x + i, y + j) for i in range(w) for j in range(d))
        return orig['block'](im, x, y, w, d, h, *a, **k)

    def cylinder(im, cx, cy, r, h, *a, **k):
        ox, oy = orig['cylinder'](im, cx, cy, r, h, *a, **k)
        ry = k.get('ry') or r
        lid = {(x, y) for y in range(oy - ry, oy + ry + 1) for x in range(ox - r, ox + r + 1)
               if ((x - ox) / (r + .5)) ** 2 + ((y - oy) / (ry + .5)) ** 2 <= 1}
        found.update(lid); found.edge_only.update(lid)
        return ox, oy

    def vault(im, x0, x1, yc, R, glass=None, *a, **k):
        if glass is None:
            for i in range(6 * R + 1):
                th = math.pi * i / (6 * R)
                if 1.0 < th < 2.2:
                    found.update((round(x + R * math.sin(th)), round(yc - R * math.cos(th) - R * math.sin(th)))
                                 for x in range(x0, x1 + 1))
        return orig['vault'](im, x0, x1, yc, R, glass, *a, **k)
    new = {'block': block, 'cylinder': cylinder, 'vault': vault}
    patched = []
    for ns in (mb.__dict__, _moon.__dict__, *spaces):
        for n, f in orig.items():
            if ns.get(n) is f:
                ns[n] = new[n]; patched.append((ns, n, f))
    try:
        yield found
    finally:
        for ns, n, f in patched: ns[n] = f


def dust(im, seed, foot=2, tops=(), keep=()):
    """Mars dust over everything a module drew (in place, on the key-coloured RGB drawing). It banks against the
    foot of each wall and part (the lowest px of each column of it: solid, then every other px, then every fourth),
    and settles on the up-facing surfaces `tops` (from tops()): an even coat on grey, every fourth px in a regular
    lattice (not on white, nor on a round lid: there it would read as spots), and every other px along a surface's south edge,
    where it drifts against the drop. DIRT on white and light grey, SAND
    on mid grey. Black, the colours of lights and paint, and `keep` (a set of (x, y)) stay as they are."""
    p = im.load()
    W, H = im.size
    edge_only = getattr(tops, 'edge_only', set())
    tops = set(tops)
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
            odd, fourth = (x + y) % 2, (x + 2 * y) % 4 == 0
            if up < foot and (up == 0 or odd) or up == foot and fourth:
                out[(x, y)] = DIRT if c in (WHITE, LIGHT) else SAND
            elif (x, y) in tops and (fourth and c != WHITE and (x, y) not in edge_only or odd and (x, y + 1) not in tops):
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

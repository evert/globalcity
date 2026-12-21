"""Shared bits for the Mars cargo and crew vehicles: the palette, a key colour for see-through, and the leaning
rocket drawn slice by slice (as the spaceport's rocket.png, art/prototype/space/spaceport.py: in the oblique view an
upright thing leans up-right at 45 degrees, slice t of it centred t px right and t px up from its base)."""
import math
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'art', 'prototype'))
from pixlib import (BLACK, DARK, MID, LIGHT, WHITE, DIRT, SAND, GRASS, FOREST, WATER, BLUE, RED, YELLOW,  # noqa: E402,F401
                    ORANGE, PALETTE)

ASSETS = os.path.join(ROOT, 'client', 'public', 'assets')
BUILDINGS = os.path.join(ASSETS, 'buildings')
KEY = (255, 0, 255)
SHEETS = os.environ.get('SHEETS', '/tmp/claude-1002/s/349713017223/scratchpad')

# shades, lit to dark (light from the west / upper left)
WHITE_BODY = (WHITE, WHITE, LIGHT, MID)
GREY_BODY = (LIGHT, LIGHT, MID, DARK)
DARK_BODY = (DARK, DARK, BLACK, BLACK)
FOAM_BODY = (ORANGE, ORANGE, SAND, DARK)       # insulated methane/oxygen tanks
METAL_BODY = (LIGHT, MID, DARK, BLACK)


def rnd(x, y, s):
    """A fixed pseudo-random number for a pixel (the same every run)."""
    h = (x * 73856093 ^ y * 19349663 ^ sum(map(ord, str(s))) * 83492791) & 0xffffffff
    h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff
    return h ^ (h >> 16)


def new(w, h):
    return Image.new('RGB', (w, h), KEY)


def disk(im, cx, cy, r, shades, keep=None):
    """One slice of a leaning body: a round disk, shaded by its side wall's normal (lit from the west)."""
    p = im.load()
    for yy in range(int(math.floor(cy - r)), int(math.ceil(cy + r)) + 1):
        for xx in range(int(math.floor(cx - r)), int(math.ceil(cx + r)) + 1):
            dx, dy = (xx - cx) / (r + 0.5), (yy - cy) / (r + 0.5)
            if dx * dx + dy * dy <= 1.0 and 0 <= xx < im.width and 0 <= yy < im.height:
                if keep and p[xx, yy] in keep:
                    continue
                v = -dx * 0.85 - dy * 0.35
                p[xx, yy] = shades[0] if v > 0.45 else shades[1] if v > -0.1 else shades[2] if v > -0.6 else shades[3]


def body(im, bx, by, segs, ox=0):
    """A leaning body from its base (bx, by): segs is a list of (t0, t1, radius, shades) along its axis; radius may be
    a function of t. Slices are drawn from the base up, so the higher ones cover the lower (as cylinder() does)."""
    for t0, t1, r, shades in segs:
        for t in range(t0, t1 + 1):
            rr = r(t) if callable(r) else r
            if rr < 0:
                continue
            disk(im, bx + ox + t, by - t, rr, shades)


def stripe(im, bx, by, t0, t1, c, off=-2, ox=0):
    """A line along the lit (west) side of a body, `off` px across from its axis."""
    for t in range(t0, t1 + 1):
        px(im, bx + ox + off + t, by - t, c)


def px(im, x, y, c):
    if 0 <= x < im.width and 0 <= y < im.height:
        im.putpixel((x, y), c)


def plume(im, bases, L, rad0, grow, seed, dx=-1, dy=1, smoke=True):
    """Exhaust from each base (x, y) along (dx, dy) (down-left: the rocket's axis), merged: a white-hot core, yellow
    and orange, red tips, a few puffs of smoke at its end (after spaceport.py's flame)."""
    best = {}
    for (bx, by) in bases:
        for s in range(0, L + 1):
            cx, cy = bx + dx * s, by + dy * s
            rad = rad0 + s * grow
            for y in range(int(cy - rad - 1), int(cy + rad + 2)):
                for x in range(int(cx - rad - 1), int(cx + rad + 2)):
                    d = math.hypot(x - cx, y - cy)
                    if d > rad or not (0 <= x < im.width and 0 <= y < im.height):
                        continue
                    jitter = rnd(x, y, f'fl{seed}') % 100 / 100
                    if s > L - 3 and jitter < 0.3:
                        continue
                    t = d / rad * 0.7 + s / L * 0.7 + jitter * 0.3
                    best[(x, y)] = min(best.get((x, y), 9), t)
    for (x, y), t in best.items():
        if im.getpixel((x, y)) == KEY:
            im.putpixel((x, y), WHITE if t < 0.45 else YELLOW if t < 0.8 else ORANGE if t < 1.1 else RED)
    if not smoke:
        return
    mx = sum(b[0] for b in bases) / len(bases)
    my = sum(b[1] for b in bases) / len(bases)
    for i, (ddx, ddy, rr) in enumerate([(-L - 2, L + 1, 3), (-L + 3, L + 5, 3), (-L - 5, L - 3, 2), (-L + 7, L + 3, 2),
                                        (-L - 1, L + 6, 2)]):
        if (i + seed) % 3 == 0:
            continue
        cx, cy = int(mx + ddx * abs(dx)), int(my + ddy * abs(dy))
        for y in range(cy - rr, cy + rr + 1):
            for x in range(cx - rr, cx + rr + 1):
                if (x - cx) ** 2 + (y - cy) ** 2 <= rr * rr + 1 and 0 <= x < im.width and 0 <= y < im.height:
                    if im.getpixel((x, y)) == KEY:
                        im.putpixel((x, y), WHITE if (x - cx) + (y - cy) < 0 else LIGHT)


def to_rgba(im):
    bad = {c for c in im.getdata() if c not in PALETTE and c != KEY}
    assert not bad, f'off-palette {list(bad)[:5]}'
    out = im.convert('RGBA')
    out.putdata([(0, 0, 0, 0) if c[:3] == KEY else c for c in out.getdata()])
    return out


def strip(frames):
    w, h = frames[0].size
    out = Image.new('RGBA', (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        out.paste(f if f.mode == 'RGBA' else to_rgba(f), (i * w, 0))
    return out


def zoom(im, k):
    return im.resize((im.width * k, im.height * k), Image.NEAREST)

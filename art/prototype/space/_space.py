"""Shared bits for the space-age landmarks (tidal power plant, spaceport, rocket).

Built on the utilities helpers (art/prototype/utilities/_style.py: prism, cylinder, sphere, pole, shadows) and the
civic ones (south_px / west_px for windows). Oblique view as in the originals: heights go up-right at 45 degrees,
the lit west wall and the darker south wall slant down-left from the roof, shadows fall east.
"""
import os, sys, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'utilities'))
sys.path.insert(0, os.path.join(HERE, '..', 'civic'))
from _style import *  # noqa: F401,F403
from _style import ground as style_ground
import _civ
from _civ import south_px, west_px, rnd  # noqa: F401
from PIL import Image

BUILDINGS = os.path.join(ROOT, 'client', 'public', 'assets', 'buildings')

# night light colours (as in art/nightlights and observatory_radio.py)
WINDOW = (255, 230, 168, 255)
WARM = (255, 214, 120, 255)
FLOOD = (255, 244, 214, 255)
BEACON = (255, 60, 50, 255)


def dirt(w, h, seed, grass_specks=True):
    """Speckled dirt ground like the originals, w x h tiles."""
    return _civ.ground(max(w, h), 'dirt', seed, grass_specks).crop((0, 0, w * 16, h * 16))


def grass(w, h, seed):
    return _civ.ground(max(w, h), 'grass', seed).crop((0, 0, w * 16, h * 16))


def check_palette(im, name):
    bad = {c for c in im.getdata() if c[:3] not in PALETTE}
    assert not bad, f'{name}: off-palette colours {list(bad)[:5]}'


def save_building(im, slug, game_name, w, h, title, idea):
    """Prototype PNG + @4x preview here, the game copy in client/public/assets/buildings, and meta.json."""
    check_palette(im, slug)
    im.save(os.path.join(HERE, f'{slug}.png'))
    im.resize((im.width * 4, im.height * 4), Image.NEAREST).save(os.path.join(HERE, f'{slug}@4x.png'))
    im.save(os.path.join(BUILDINGS, f'{game_name}.png'))
    meta_path = os.path.join(HERE, 'meta.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    meta[slug] = {'name': title, 'w': w, 'h': h, 'game': f'/assets/buildings/{game_name}.png', 'idea': idea}
    json.dump(meta, open(meta_path, 'w'), indent=2)


def save_night(frames, game_name, w, h):
    """Night overlay: frames is a list of {(x, y): rgba}; written side by side, transparent elsewhere."""
    W, H = w * 16, h * 16
    night = Image.new('RGBA', (W * len(frames), H), (0, 0, 0, 0))
    for f, lit in enumerate(frames):
        for (x, y), c in lit.items():
            if 0 <= x < W and 0 <= y < H: night.putpixel((f * W + x, y), c)
    night.save(os.path.join(BUILDINGS, f'{game_name}-night.png'))
    night.save(os.path.join(HERE, f'{game_name}-night.png'))
    return night


def water(im, x0, y0, x1, y1, seed='w'):
    """Water like the Micropolis river tiles: WATER with sparse BLUE specks."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            pixlib.px(im, x, y, BLUE if rnd(x, y, seed) % 9 == 0 else WATER)


def foam(im, x0, y0, x1, y1, seed='f', dens=3):
    """Churning white water over a patch of water."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            r = rnd(x, y, seed) % 10
            if r < dens: pixlib.px(im, x, y, WHITE)
            elif r < dens + 2: pixlib.px(im, x, y, LIGHT)


def lattice(im, x, y, h, c=MID, lit=LIGHT, w=2):
    """A thin lattice mast standing at ground (x, y), h px tall (up-right at 45 deg), its shadow to the east.
    Returns the top point."""
    shadow_poly(im, [(x + 1, y + 1), (x + 2 + h // 2, y + 1), (x + 2 + h // 2, y + 2), (x + 1, y + 2)])
    for s in range(h + 1):
        pixlib.px(im, x + s, y - s, lit)
        for k in range(1, w): pixlib.px(im, x + s + k, y - s, c if (s + k) % 2 else DARK)
    return x + h, y - h

"""The farm art's colours: the 14 Micropolis ones (pixlib.py), and a few flat farm colours beside them. The two greens are
exactly Micropolis' leaf colours, so the biome recolouring (shared/src/biomeart.ts) reaches the crops; the soils are not
(ploughed earth is brown everywhere)."""
import functools
import hashlib
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '../../..')
OUT = os.path.join(ROOT, 'client/public/assets/farm')


def rgb(h):
    return ((h >> 16) & 255, (h >> 8) & 255, h & 255)


K, DK, GR, LG, W = rgb(0), rgb(0x3f3f3f), rgb(0x7f7f7f), rgb(0xbfbfbf), rgb(0xffffff)
DIRT, SAND, LEAF, FOREST = rgb(0xcc7f66), rgb(0x997f4c), rgb(0x00e600), rgb(0x007f00)
WATER, BLUE, RED, YELLOW, ORANGE = rgb(0x6666e6), rgb(0x0000e6), rgb(0xff0000), rgb(0xffff00), rgb(0xff7f00)

SOIL, FURROW = rgb(0x9a784a), rgb(0x6e5030)        # ploughed, dry
WETSOIL, WETFURROW = rgb(0x6c4c32), rgb(0x452e20)  # ploughed, wet
GOLD, GOLDDK = rgb(0xe6b833), rgb(0xb8842a)        # ripe wheat
STRAW, STRAWDK = rgb(0xd2b878), rgb(0xa48a50)      # stubble, dry stalks
BLOOM, BLOOMDK = rgb(0xffe619), rgb(0xccb800)      # canola in flower
RUSSET, RUSSETDK = rgb(0xa8602c), rgb(0x74401e)    # ripe soybeans
PINK = rgb(0xf0a0d0)
SICK, SICKDK = rgb(0xb4b43c), rgb(0x84843a)        # a hungry or thirsty crop
DEAD, DEADDK = rgb(0x9c9484), rgb(0x5c5448)          # killed by frost
SNOW, SNOWDK = rgb(0xe6eaf0), rgb(0xb4bcc8)        # the boreal biome's ground and bank

# ---- the biomes, as biomeart.ts has them ----
_src = open(os.path.join(ROOT, 'shared/src/biomeart.ts')).read()
MPC = {'dirt': DIRT, 'speck': DK, 'speck2': K, 'bank': SAND, 'leaf': LEAF, 'leafDark': FOREST}
BIOMES = {'temperate': dict(MPC)}
for _m in re.finditer(r'\[Biome\.(\w+)\]: \{ dirt: 0x(\w+), speck: 0x(\w+), speck2: 0x(\w+), bank: 0x(\w+), leaf: 0x(\w+), leafDark: 0x(\w+)', _src):
    BIOMES[_m[1].lower()] = dict(zip(MPC, (rgb(int(v, 16)) for v in _m.groups()[1:])))


def recolour(im, biome, parts=('dirt', 'speck', 'speck2', 'bank', 'leaf', 'leafDark')):
    """The Micropolis landscape colours named in `parts`, in a biome's."""
    p = BIOMES[biome]
    m = {MPC[k]: p[k] for k in parts if MPC[k] != p[k]}
    if not m:
        return im
    im = im.copy()
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            c = px[x, y]
            q = m.get(c[:3])
            if q:
                px[x, y] = q + tuple(c[3:])
    return im


@functools.lru_cache(maxsize=None)
def h(x, y, s=0):
    """A number 0..1 for a place, always the same."""
    return int.from_bytes(hashlib.md5(f'{x},{y},{s}'.encode()).digest()[:4], 'little') / 2**32

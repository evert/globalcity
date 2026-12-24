"""Shared bits for the Mars colony concept art: the real Mars ground as the map draws it, and a shell renderer.

Ground: the Micropolis dirt tile (tiles.png #0) recoloured per tile with the game's six Mars rusts
(shared/src/biomeart.ts Rust0..Rust5), the shades taken from a real crop (crop_shade.json: Deuteronilus Mensae,
tiles 4625,1026, the rover test yard's piece of Mars).

Shells (domes, vaults, tubes) are height fields over a footprint, drawn in the originals' oblique view: a point at
height z on the ground at (x, y) shows at (x + z, y - z), so heights go up-right at 45 degrees. Seen from the
south-west, above: a ray to the eye runs along (-1, +1, +1), so -x + y + z is nearer.
"""
import os, sys, math, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
from pixlib import *  # noqa: F401,F403
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(HERE, '..', '..', '..')
ASSETS = os.path.join(ROOT, 'client', 'public', 'assets')
T = 16
RUST = [0x5b4336, 0x724b37, 0x8b5739, 0xa3653f, 0xba784b, 0xcf9060]
RUST_SPECK = [0x3f2d24, 0x55352a, 0x693f29, 0x7d4a2e, 0x925935, 0xa86d45]
rgb = lambda h: ((h >> 16) & 255, (h >> 8) & 255, h & 255)
RUSTS = [rgb(c) for c in RUST]
SPECKS = [rgb(c) for c in RUST_SPECK]
SHADOW = 0.686          # translucent black, alpha 80 (as the Moon modules' shadows)
GLASS_SHADOW = 0.80


def hsh(*a):
    return int.from_bytes(hashlib.md5(':'.join(map(str, a)).encode()).digest()[:4], 'little')


_CROP = json.load(open(os.path.join(HERE, 'crop_shade.json')))
_DIRT = Image.open(os.path.join(ASSETS, 'micropolis', 'tiles.png')).convert('RGB').crop((0, 0, 16, 16))


def mars_ground(w, h, cx=0, cy=0):
    """w x h tiles of the real Mars ground, from the crop's tile (cx, cy) on."""
    im = Image.new('RGB', (w * T, h * T))
    p = im.load(); d = _DIRT.load()
    for ty in range(h):
        for tx in range(w):
            s = _CROP['shade'][((cy + ty) % _CROP['h']) * _CROP['w'] + (cx + tx) % _CROP['w']]
            for y in range(T):
                for x in range(T):
                    p[tx * T + x, ty * T + y] = RUSTS[s] if d[x, y] == (204, 127, 102) else SPECKS[s]
    return im


def ref(name):
    """A Micropolis original (3x3, own ground) from art/prototype/ref."""
    return Image.open(os.path.join(HERE, '..', 'ref', f'{name}.png')).convert('RGB')


def building(name):
    return Image.open(os.path.join(ASSETS, 'buildings', f'{name}.png')).convert('RGBA')


def paste(scene, im, x, y):
    if im.mode == 'RGBA':
        base = scene.convert('RGBA'); base.alpha_composite(im, (x, y)); scene.paste(base.convert('RGB'))
    else:
        scene.paste(im, (x, y))


def darken(c, k):
    return tuple(int(v * k) for v in c)


# ---- shells ---------------------------------------------------------------------------------------------------------

L = (-1.0, -1.0, 1.3)
_n = math.sqrt(sum(v * v for v in L)); L = tuple(v / _n for v in L)


class Shell:
    """A height field over a footprint: z(gx, gy) in px (None outside), ground px local to (ox, oy) in the scene."""

    def __init__(self, ox, oy, w, h, z, look, shadow=GLASS_SHADOW, sub=6):
        self.ox, self.oy, self.w, self.h, self.z, self.look, self.shadow, self.sub = ox, oy, w, h, z, look, shadow, sub

    def normal(self, gx, gy):
        e = 0.5
        z0 = self.z(gx, gy)
        zx1, zx0 = self.z(gx + e, gy), self.z(gx - e, gy)
        zy1, zy0 = self.z(gx, gy + e), self.z(gx, gy - e)
        if None in (zx1, zx0): dzx = ((zx1 if zx1 is not None else z0) - (zx0 if zx0 is not None else z0)) / e
        else: dzx = (zx1 - zx0) / (2 * e)
        if None in (zy1, zy0): dzy = ((zy1 if zy1 is not None else z0) - (zy0 if zy0 is not None else z0)) / e
        else: dzy = (zy1 - zy0) / (2 * e)
        n = (-dzx, -dzy, 1.0); m = math.sqrt(sum(v * v for v in n))
        return tuple(v / m for v in n)

    def front(self):
        """screen px -> (depth, gx, gy, z) of the surface nearest the eye."""
        f = {}
        s = self.sub
        for j in range(self.h * s):
            gy = (j + 0.5) / s
            for i in range(self.w * s):
                gx = (i + 0.5) / s
                z = self.z(gx, gy)
                if z is None: continue
                X, Y = int(math.floor(gx + z)), int(math.floor(gy - z))
                dep = -gx + gy + z
                o = f.get((X, Y))
                if o is None or dep > o[0]: f[(X, Y)] = (dep, gx, gy, z)
        return f

    def cast(self, scene, k=0.45):
        """The shadow on the ground, east-south-east, outside the footprint's own floor."""
        p = scene.load(); seen = set()
        s = 2
        for j in range(self.h * s):
            gy = (j + 0.5) / s
            for i in range(self.w * s):
                gx = (i + 0.5) / s
                z = self.z(gx, gy)
                if z is None: continue
                for t in range(0, int(z * k) + 1):
                    X, Y = int(gx + t), int(gy + t * 0.6)
                    if self.z(X + 0.5, Y + 0.5) is not None: continue
                    seen.add((X, Y))
        for (X, Y) in seen:
            x, y = self.ox + X, self.oy + Y
            if 0 <= x < scene.width and 0 <= y < scene.height: p[x, y] = darken(p[x, y], self.shadow)

    def draw(self, scene, night=False, glow=None):
        f = self.front()
        under = scene.copy(); u = under.load(); p = scene.load()
        cov = set(f)
        for (X, Y), (dep, gx, gy, z) in f.items():
            x, y = self.ox + X, self.oy + Y
            if not (0 <= x < scene.width and 0 <= y < scene.height): continue
            n = self.normal(gx, gy)
            b = sum(a * c for a, c in zip(n, L))
            edge = None
            if (X + 1, Y) not in cov or (X, Y + 1) not in cov: edge = 'dark'
            elif (X - 1, Y) not in cov or (X, Y - 1) not in cov: edge = 'lit'
            c = self.look(gx, gy, z, n, b, x, y, u[x, y], edge, night)
            if c is not None: p[x, y] = c
        return f


# ---- looks: what a surface point shows ------------------------------------------------------------------------------

def rib_colour(b):
    return WHITE if b > 0.85 else LIGHT if b > 0.55 else MID if b > 0.2 else DARK


def glass_look(ribs, ring=3, tint=True):
    """Glass with a frame: ribs(gx, gy, z, n) -> bool; the bottom `ring` px a concrete footing. Steep glass facing
    south is dimmed (the originals' darker south wall), facing west brightened (their lit west wall)."""
    def look(gx, gy, z, n, b, x, y, under, edge, night):
        chk = (x + y) % 2 == 0
        if z < ring:
            if night: return DARK
            return DARK if n[1] > 0.5 else LIGHT if n[0] < -0.5 else MID
        if edge == 'dark': return DARK if not night else BLACK
        if edge == 'lit': return (WHITE if b > 0.5 else LIGHT) if not night else MID
        if ribs(gx, gy, z, n):
            return rib_colour(b) if not night else (DARK if b > 0.3 else BLACK)
        if night: return under
        steep = n[2] < 0.75
        if tint and steep and n[1] > 0.3:            # the south wall: dimmed
            return darken(under, SHADOW) if chk or n[1] > 0.8 else under
        if tint and steep and n[0] < -0.3:           # the west wall: lit
            return LIGHT if chk else under
        if b > 0.93 and chk: return WHITE
        if b > 0.86 and x % 2 == 0 and y % 2 == 0: return WHITE
        if b < 0.2: return darken(under, SHADOW)
        if b < 0.45 and chk: return darken(under, SHADOW)
        return under
    return look


def grid_ribs(s=24, w=1.0, wall_s=8, ring_s=0, steep=0.75):
    """A greenhouse frame: a coarse grid over the top, mullions every `wall_s` px up the walls, rings optional."""
    def ribs(gx, gy, z, n):
        if n[2] < steep:
            along = gx if abs(n[1]) > abs(n[0]) else gy
            if (along % wall_s) < w: return True
            if ring_s and (z % ring_s) < 0.8: return True
            return False
        return (gx % s) < w or (gy % s) < w
    return ribs


def tri_ribs(s=11, w=0.9):
    """A geodesic look: three families of lines 60 degrees apart, spread over the slope."""
    k = math.sqrt(3) / 2
    def ribs(gx, gy, z, n):
        a, c = gx + z * 0.6, gy - z * 0.6
        return (c % s) < w or ((a * k + c * 0.5) % s) < w or ((-a * k + c * 0.5) % s) < w
    return ribs


def regolith_look(sky, ring=3):
    """Opaque regolith over the shell, rust shaded by the light; sky(gx, gy) -> glass there (a skylight)."""
    glass = glass_look(lambda *a: False, ring=0)
    def look(gx, gy, z, n, b, x, y, under, edge, night):
        if z < ring and not sky(gx, gy):
            return MID if not night else DARK
        sk = sky(gx, gy)
        if sk == 'frame': return (LIGHT if b > 0.5 else MID) if not night else DARK
        if sk:
            return glass(gx, gy, z, n, b, x, y, under, edge, night)
        if edge == 'dark': return darken(RUSTS[0], 0.8) if not night else BLACK
        i = 5 if b > 0.9 else 4 if b > 0.72 else 3 if b > 0.5 else 2 if b > 0.3 else 1 if b > 0.12 else 0
        c = SPECKS[i] if hsh(x, y, 'r') % 9 == 0 else RUSTS[i]
        return darken(c, 0.3) if night else c
    return look


# ---- shapes ---------------------------------------------------------------------------------------------------------

def pillow(w, h, H, n=5.0, p=6.0, inset=0.5):
    """A squircle pillow: steep walls round a rounded square, a low crown; fits a grid of zones."""
    cx, cy = w / 2, h / 2; rx, ry = w / 2 - inset, h / 2 - inset
    def z(gx, gy):
        u, v = abs(gx - cx) / rx, abs(gy - cy) / ry
        d = (u ** n + v ** n) ** (1 / n)
        if d >= 1: return None
        wall = (1 - d ** p) ** (1 / p)
        crown = 1 - 0.28 * min(1, d) ** 2
        return H * wall * crown
    return z


def hemi(w, h, H, inset=0.5):
    cx, cy = w / 2, h / 2; r = min(w, h) / 2 - inset
    def z(gx, gy):
        d2 = ((gx - cx) ** 2 + (gy - cy) ** 2) / (r * r)
        if d2 >= 1: return None
        return H * math.sqrt(1 - d2)
    return z


def vault(w, h, H, inset=0.5, n=8.0):
    """A half cylinder along x, its ends rounded off."""
    cx, cy = w / 2, h / 2; rx, ry = w / 2 - inset, h / 2 - inset
    def z(gx, gy):
        u, v = abs(gx - cx) / rx, abs(gy - cy) / ry
        if v >= 1 or u >= 1: return None
        e = (1 - u ** n)
        if e <= 0: return None
        q = 1 - v * v / e if e > 0 else -1
        if q <= 0: return None
        return H * math.sqrt(q) * e ** 0.25
    return z


def tube_path(cells, H=5, r=5.0):
    """A pressurized tube along tile centres: cells is a set of (tx, ty), local tiles; joins neighbours."""
    def z(gx, gy):
        tx, ty = int(gx // T), int(gy // T)
        if (tx, ty) not in cells: return None
        lx, ly = gx - tx * T - 8, gy - ty * T - 8
        best = None
        arms = [(lx, ly, 0)]
        if (tx + 1, ty) in cells and lx >= 0: arms.append((0, ly, 0))
        if (tx - 1, ty) in cells and lx <= 0: arms.append((0, ly, 0))
        if (tx, ty + 1) in cells and ly >= 0: arms.append((lx, 0, 0))
        if (tx, ty - 1) in cells and ly <= 0: arms.append((lx, 0, 0))
        for (ax, ay, _) in arms:
            d = math.hypot(ax, ay)
            if d < r:
                zz = H * math.sqrt(1 - (d / r) ** 2)
                best = zz if best is None else max(best, zz)
        return best
    return z


# ---- sheets ---------------------------------------------------------------------------------------------------------

def font(size):
    for f in ('/usr/share/fonts/google-noto/NotoSans-Regular.ttf', '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf',
              '/usr/share/fonts/liberation-sans/LiberationSans-Regular.ttf'):
        if os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default()


def labelled(im, scale, labels, title=None, pad=26):
    """im scaled up `scale` times, with a band on top holding a title and labels at (x px of the 1x image, text)."""
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    top = pad * (2 if title else 1)
    out = Image.new('RGB', (big.width, big.height + top), (24, 20, 18))
    out.paste(big, (0, top))
    d = ImageDraw.Draw(out); f = font(15); ft = font(17)
    if title: d.text((8, 4), title, fill=(240, 232, 220), font=ft)
    for (x, text) in labels:
        d.text((x * scale + 4, top - pad + 4), text, fill=(214, 200, 180), font=f)
    return out


def stack(images, gap=10, bg=(24, 20, 18)):
    w = max(i.width for i in images); h = sum(i.height for i in images) + gap * (len(images) - 1)
    out = Image.new('RGB', (w, h), bg); y = 0
    for i in images: out.paste(i, (0, y)); y += i.height + gap
    return out


def side(images, gap=10, bg=(24, 20, 18)):
    w = sum(i.width for i in images) + gap * (len(images) - 1); h = max(i.height for i in images)
    out = Image.new('RGB', (w, h), bg); x = 0
    for i in images: out.paste(i, (x, 0)); x += i.width + gap
    return out

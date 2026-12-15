"""Shared bits for the moon base (lunar missions): see-through ground and the shapes the modules are made of.

The modules stand on the Moon's own ground: everything not drawn is transparent, so the regolith of whatever shade
the plot has shows through. A shadow over that ground is a translucent black (KEY_SHADE), as on the Christmas tree;
tracks and scorch marks use a darker one (KEY_DEEP). Built on the space helpers (_space.py) and drawn in the
originals' oblique view: heights go up-right at 45 degrees, the lit west wall and the darker south wall slant
down-left from the roof, shadows fall east.
"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'space'))
from _space import *  # noqa: F401,F403
import _space, _style, _civ
from _civ import dome, block, shade_rect, shade_poly, south_windows, west_windows
from PIL import Image, ImageDraw

KEY, KEY_SHADE, KEY_DEEP = (255, 0, 255), (254, 0, 254), (253, 0, 253)
SHADOW_ALPHA, DEEP_ALPHA = 80, 130
_civ.SHADE[KEY] = KEY_SHADE
_style.DARKEN[KEY] = KEY_SHADE
for t in (_civ.SHADE, _style.DARKEN):
    t[KEY_SHADE] = KEY_SHADE
    t[KEY_DEEP] = KEY_DEEP

MOON_BUILDINGS = _space.BUILDINGS
HERE = os.path.dirname(os.path.abspath(__file__))   # (the space helpers' own HERE came in with the * import)


def canvas(w, h):
    """A w x h tile drawing on the see-through key colour."""
    return Image.new('RGB', (w * 16, h * 16), KEY)


def finish(im):
    """Key colours to transparency and translucent black; checks every other pixel is a palette colour."""
    bad = {c for c in im.getdata() if c not in PALETTE and c not in (KEY, KEY_SHADE, KEY_DEEP)}
    assert not bad, f'off-palette colours {list(bad)[:5]}'
    out = im.convert('RGBA')
    out.putdata([(0, 0, 0, 0) if c[:3] == KEY else (0, 0, 0, SHADOW_ALPHA) if c[:3] == KEY_SHADE
                 else (0, 0, 0, DEEP_ALPHA) if c[:3] == KEY_DEEP else c for c in out.getdata()])
    return out


def save_moon(im, slug, w, h, title, idea, night=None, work=None):
    """Prototype PNG, @4x preview, the game copy in client/public/assets/buildings (moon_<slug>.png), meta.json and,
    given night frames ({(x, y): rgba} each), the night overlay strip; given work frames (whole images), the strip
    the game shows in turn while the module runs (moon_<slug>-work.png, CustomDef.workFrames)."""
    out = finish(im)
    name = f'moon_{slug}'
    out.save(os.path.join(HERE, f'{name}.png'))
    out.resize((out.width * 4, out.height * 4), Image.NEAREST).save(os.path.join(HERE, f'{name}@4x.png'))
    out.save(os.path.join(MOON_BUILDINGS, f'{name}.png'))
    meta_path = os.path.join(HERE, 'meta.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    meta[name] = {'name': title, 'w': w, 'h': h, 'game': f'/assets/buildings/{name}.png', 'idea': idea}
    json.dump(meta, open(meta_path, 'w'), indent=2)
    if night:
        W, H = w * 16, h * 16
        strip = Image.new('RGBA', (W * len(night), H), (0, 0, 0, 0))
        for f, lit in enumerate(night):
            for (x, y), c in lit.items():
                if 0 <= x < W and 0 <= y < H: strip.putpixel((f * W + x, y), c)
        strip.save(os.path.join(HERE, f'{name}-night.png'))
        strip.save(os.path.join(MOON_BUILDINGS, f'{name}-night.png'))
    if work:
        W = w * 16
        strip = Image.new('RGBA', (W * len(work), h * 16), (0, 0, 0, 0))
        for f, fim in enumerate(work): strip.paste(finish(fim), (f * W, 0))
        strip.save(os.path.join(HERE, f'{name}-work.png'))
        strip.save(os.path.join(MOON_BUILDINGS, f'{name}-work.png'))
    return out


def deep(im, x, y):
    if 0 <= x < im.width and 0 <= y < im.height and im.getpixel((x, y)) in (KEY, KEY_SHADE):
        im.putpixel((x, y), KEY_DEEP)


def scorch(im, cx, cy, r, seed='s'):
    """A dithered blast mark on the bare ground, densest at the middle."""
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            d = math.hypot(x - cx, (y - cy) * 1.2) / r
            if d < 1 and rnd(x, y, seed) % 100 < (1 - d) * 85: deep(im, x, y)


def bootprints(im, pts, seed='b'):
    """Footpaths trodden into the regolith: sparse dark dots along a line."""
    for (a, b), (c, d) in zip(pts, pts[1:]):
        n = max(abs(c - a), abs(d - b))
        for k in range(0, n + 1, 2):
            x, y = a + (c - a) * k // max(n, 1), b + (d - b) * k // max(n, 1)
            if rnd(x, y, seed) % 3: deep(im, x, y)


def rotunda(im, cx, cy, r, dh, body=(WHITE, LIGHT, MID, DARK), top=(WHITE, WHITE, LIGHT, MID), band=None, shadow=True):
    """A dome on a drum in the oblique view: the drum is discs stacked down-left from the dome's base at (cx, cy),
    the dome a hemisphere seen from above. band: {k: colour} paints drum layer k (1 = just under the dome)."""
    if shadow:
        m = Image.new('L', im.size, 0)
        dm = ImageDraw.Draw(m)
        for k in range(0, dh + 1):
            dm.ellipse([cx - k - r + 3, cy + k - r + 3, cx - k + r + 3, cy + k + r + 2], fill=255)
        _civ.shade_mask(im, m)
    for k in range(dh, 0, -1):
        x0, y0 = cx - k, cy + k
        for y in range(y0 - r, y0 + r + 1):
            for x in range(x0 - r, x0 + r + 1):
                if (x - x0) ** 2 + (y - y0) ** 2 > r * r + 2: continue
                t = (x - x0) / r
                c = body[0] if t < -0.5 else body[1] if t < 0.15 else body[2] if t < 0.6 else body[3]
                if band and k in band and t < 0.6: c = band[k]
                px(im, x, y, c)
    dome(im, cx, cy, r, base=top[1], lit=top[0], mid=top[2], dark=top[3], shadow=False)


def vault(im, x0, x1, yc, R, glass=None, body=(WHITE, LIGHT, MID, DARK), ribs=4, shadow=True):
    """A half-cylinder lying east-west (a greenhouse tunnel, a hangar): its axis on the ground at y = yc from x0 to
    x1, radius R. In the oblique view a point at angle th (0 north foot, pi south foot) sits at
    (x + R sin th, yc - R cos th - R sin th). glass(x, th) may return a colour for the roof skin. Returns the
    screen points of the west end's outline (for a door)."""
    if shadow:
        pts = []
        for i in range(0, 33):
            th = math.pi * i / 32
            pts.append((x1 + R * math.sin(th) + 2, yc - R * math.cos(th) - R * math.sin(th) + 3 + R * math.sin(th) * 0.5))
        pts += [(x0 + 2, yc + R + 3), (x0 + 2, yc - R + 3)]
        _civ.shade_poly(im, [(round(a), round(b)) for a, b in pts])
    # the roof, north side first so the south slope covers it
    steps = 6 * R
    for i in range(steps + 1):
        th = math.pi * i / steps
        h, gy = R * math.sin(th), yc - R * math.cos(th)
        # surface normal (0, -cos, sin) against light from the north-west and above
        v = -(-math.cos(th)) * 0.45 + math.sin(th) * 0.55
        v = math.cos(th) * 0.55 + math.sin(th) * 0.5
        shade = body[0] if v > 0.62 else body[1] if v > 0.25 else body[2] if v > -0.2 else body[3]
        for x in range(x0, x1 + 1):
            sx, sy = round(x + h), round(gy - h)
            c = shade
            if glass:
                g = glass(x, th, shade)
                if g: c = g
            if ribs and (x - x0) % ribs == 0 and x not in (x0, x1): c = DARK if shade in (body[2], body[3]) else MID
            px(im, sx, sy, c)
    # the west end: a half disc facing west, lit
    end = []
    for i in range(steps + 1):
        th = math.pi * i / steps
        h, gy = R * math.sin(th), yc - R * math.cos(th)
        end.append((round(x0 + h), round(gy - h)))
    for i in range(steps + 1):
        th = math.pi * i / steps
        h, gy = R * math.sin(th), yc - R * math.cos(th)
        for s in range(0, round(h) + 1):
            px(im, round(x0 + s), round(gy - s), body[0] if s < h - 1 else body[1])
    line(im, [(x0, yc - R), (x0, yc + R)], body[2])
    # the south foot along the ground
    line(im, [(x0, yc + R), (x1, yc + R)], BLACK)
    return end


def panel(im, x, y, w, h, frame=LIGHT, cell=BLUE, grid=WATER):
    """An upright solar panel seen face-on from the south: a w x h parallelogram whose top leans right (the oblique
    view's upright), cells in a grid, a light frame. (x, y) is its bottom-left foot."""
    for v in range(h):
        for u in range(w):
            X, Y = x + u + v, y - v
            edge = u in (0, w - 1) or v in (0, h - 1)
            c = frame if edge else grid if (u % 3 == 0 or v % 3 == 0) else cell
            px(im, X, Y, c)


def flat_panel(im, x, y, w, d, cell=BLUE, grid=WATER, frame=LIGHT, lift=2):
    """A panel lying nearly flat, raised `lift` px on legs: the roof rect at (x, y), legs and shadow below."""
    _civ.shade_rect(im, x - lift + 2, y + lift + 2, x - lift + w + 1, y + lift + d + 1)
    for (a, b) in [(x, y + d - 1), (x + w - 1, y + d - 1)]:
        line(im, [(a, b), (a - lift, b + lift)], DARK)
    for v in range(d):
        for u in range(w):
            edge = u in (0, w - 1) or v in (0, d - 1)
            px(im, x + u, y + v, frame if edge else grid if (u % 3 == 0 or v % 2 == 0) else cell)
    line(im, [(x, y + d), (x + w - 1, y + d)], BLACK)


def rover(im, x, y, body=LIGHT, panel_c=BLUE, facing='e'):
    """A small rover, about 7 x 5 px: chassis, four black wheels, a solar deck, a mast with a camera. (x, y) is its
    north-west corner."""
    _civ.shade_rect(im, x + 2, y + 3, x + 8, y + 5)
    for (a, b) in [(x, y + 3), (x + 5, y + 3), (x, y), (x + 5, y)]:
        px(im, a, b + 1, BLACK); px(im, a + 1, b + 1, BLACK)
    rect(im, x + 1, y + 1, x + 5, y + 3, body)
    rect(im, x + 1, y + 1, x + 5, y + 1, panel_c)
    line(im, [(x + 1, y + 4), (x + 5, y + 4)], DARK)
    mx = x + (4 if facing == 'e' else 2)
    line(im, [(mx, y + 1), (mx + 2, y - 1)], DARK)
    px(im, mx + 2, y - 2, WHITE)


def person(im, x, y, suit=WHITE):
    """An astronaut: a white suit, a gold visor, a shadow to the east."""
    px(im, x + 1, y + 2, KEY_SHADE) if im.getpixel((x + 1, y + 2)) == KEY else None
    px(im, x, y, suit); px(im, x, y + 1, suit); px(im, x + 1, y, YELLOW)


def beacon_mast(im, x, y, h, top=RED):
    """A thin mast at ground (x, y), h px tall, leaning up-right; returns its top."""
    for s in range(h):
        px(im, x + s, y - s, WHITE); px(im, x + s + 1, y - s, MID)
    px(im, x + h, y - h, top)
    px(im, x + 1, y + 1, KEY_SHADE) if im.getpixel((x + 1, y + 1)) == KEY else None
    return (x + h, y - h)


def small_dish(im, cx, cy, rx, ry, stand=4, face=WHITE, rim=LIGHT):
    """A little dish on a stand: the stand from the ground at (cx - stand, cy + stand) up to the dish at (cx, cy)."""
    line(im, [(cx - stand, cy + stand), (cx, cy)], DARK)
    _civ.shade_rect(im, cx - stand + 2, cy + stand, cx - stand + rx + 1, cy + stand + 1)
    for y in range(cy - ry, cy + ry + 1):
        for x in range(cx - rx, cx + rx + 1):
            dx, dy = (x - cx) / (rx + .5), (y - cy) / (ry + .5)
            if dx * dx + dy * dy > 1: continue
            px(im, x, y, rim if dx * dx + dy * dy > 0.6 else face if dx + dy > -0.3 else LIGHT)
    px(im, cx + 1, cy - 1, DARK)


# ---- pressurised tunnels: low white tubes along the tile centre lines, ports where they meet a module
TUBE_R = 3
TUBE = (WHITE, LIGHT, MID, DARK)          # lit (facing north-west), top, flank, shade (facing south-east)
COLLAR = (LIGHT, MID, DARK, BLACK)


def tubes(im, parts, only_ground=False, shadow=True):
    """Draw a set of tube parts as one solid: ('h', x0, x1, y, r, mat) runs east-west along y, ('v', y0, y1, x, r,
    mat) north-south along x, ('o', cx, cy, r, mat) a round hub. Each is a half-cylinder (a dome for a hub) on the
    ground; where they meet the higher surface wins, so junctions join smoothly. Drawn as a height field, each
    ground point a column rising up-right, north to south and east to west so nearer columns cover farther ones.
    only_ground: paint only over bare ground (a stub that runs in behind a module is hidden by it)."""
    Hm, Mm = {}, {}
    def put(x, y, z, mat):
        if z > Hm.get((x, y), 0): Hm[(x, y)], Mm[(x, y)] = z, mat
    for p in parts:
        if p[0] == 'h':
            _, x0, x1, y, r, mat = p
            for x in range(min(x0, x1), max(x0, x1) + 1):
                for dy in range(-r, r + 1): put(x, y + dy, math.sqrt(max(0, r * r + 0.5 - dy * dy)), mat)
        elif p[0] == 'v':
            _, y0, y1, x, r, mat = p
            for y in range(min(y0, y1), max(y0, y1) + 1):
                for dx in range(-r, r + 1): put(x + dx, y, math.sqrt(max(0, r * r + 0.5 - dx * dx)), mat)
        else:
            _, cx, cy, r, mat = p
            for y in range(cy - r, cy + r + 1):
                for x in range(cx - r, cx + r + 1):
                    d2 = (x - cx) ** 2 + (y - cy) ** 2
                    if d2 <= r * r + 0.5: put(x, y, math.sqrt(r * r + 0.5 - d2), mat)
    ground = (KEY, KEY_SHADE, KEY_DEEP)
    inside = lambda x, y: 0 <= x < im.width and 0 <= y < im.height
    if shadow:
        for (x, y), z in Hm.items():
            sx, sy = x + 2, y + 1
            if inside(sx, sy) and (sx, sy) not in Hm and im.getpixel((sx, sy)) == KEY: im.putpixel((sx, sy), KEY_SHADE)
    z_at = lambda x, y: Hm.get((x, y), 0)
    for (x, y) in sorted(Hm, key=lambda p: (p[1], -p[0])):
        z = Hm[(x, y)]
        nx, ny = (z_at(x + 1, y) - z_at(x - 1, y)) / 2, (z_at(x, y + 1) - z_at(x, y - 1)) / 2   # uphill
        v = nx * 0.55 + ny * 0.45                    # uphill to the east / south = the surface faces west / north: lit
        pal = Mm[(x, y)]
        c = pal[0] if v > 0.45 else pal[1] if v > -0.25 else pal[2] if v > -0.7 else pal[3]
        for t in range(0, round(z) + 1):
            X, Y = x + t, y - t
            if not inside(X, Y): continue
            if only_ground and im.getpixel((X, Y)) not in ground: continue
            im.putpixel((X, Y), c)


def ports_of(w, h):
    """Where a w x h module's ports are: the middle of each side, on a tile's centre line (so a tunnel in the next
    tile lines up with it), as (side, x, y) at the footprint's edge."""
    cx, cy = ((w - 1) // 2) * 16 + 8, ((h - 1) // 2) * 16 + 8
    return [('n', cx, 0), ('e', w * 16 - 1, cy), ('s', cx, h * 16 - 1), ('w', 0, cy)]


def ports(im, w, h, reach=None):
    """Four tube stubs from the module out to its ports, each ending in a collar (a darker, fatter ring) at the
    edge, its hatch shut. Drawn after the module and only over bare ground, so a stub seems to come out of the
    module's wall. reach: how far in from the edge each stub runs (default to the footprint's middle)."""
    W, H = w * 16, h * 16
    ground = (KEY, KEY_SHADE, KEY_DEEP)
    def first_hit(side, x, y):
        # walk in from the edge along the centre line (and a pixel either side) to the module's first pixel
        dx, dy = {'n': (0, 1), 's': (0, -1), 'w': (1, 0), 'e': (-1, 0)}[side]
        half = (H if side in 'ns' else W) // 2
        for k in range(0, half):
            for o in (-1, 0, 1):
                X, Y = x + dx * k + (o if dy else 0), y + dy * k + (o if dx else 0)
                if im.getpixel((X, Y)) not in ground: return min(half, k + 3)
        return half
    parts = []
    for side, x, y in ports_of(w, h):
        L = (reach or {}).get(side) or first_hit(side, x, y)
        if side == 'n': parts += [('v', 0, L, x, TUBE_R, TUBE), ('v', 0, 1, x, TUBE_R + 1, COLLAR)]
        if side == 's': parts += [('v', H - 1 - L, H - 1, x, TUBE_R, TUBE), ('v', H - 2, H - 1, x, TUBE_R + 1, COLLAR)]
        if side == 'w': parts += [('h', 0, L, y, TUBE_R, TUBE), ('h', 0, 1, y, TUBE_R + 1, COLLAR)]
        if side == 'e': parts += [('h', W - 1 - L, W - 1, y, TUBE_R, TUBE), ('h', W - 2, W - 1, y, TUBE_R + 1, COLLAR)]
    tubes(im, parts, only_ground=True)
    # the hatches in the two end faces we can see (south and west): a dark door with a yellow rim
    for side, x, y in ports_of(w, h):
        if side == 's':
            px(im, x, H - 2, DARK); px(im, x + 1, H - 3, DARK); px(im, x - 1, H - 1, YELLOW)
        if side == 'w':
            px(im, 0, y, DARK); px(im, 1, y - 1, DARK); px(im, 0, y + 2, YELLOW)


def tunnel_tiles():
    """16 tiles 16x16 side by side, one per set of connected neighbours (bit 1 N, 2 E, 4 S, 8 W): a tube along
    each connected arm from the tile's middle to its edge, a round hub where they meet (and alone, a hub)."""
    strip = Image.new('RGB', (16 * 16, 16), KEY)
    for m in range(16):
        tile = Image.new('RGB', (16, 16), KEY)
        parts = [('o', 8, 8, TUBE_R + (1 if bin(m).count('1') != 2 or m in (0,) else 0), TUBE)]
        if m in (5, 10): parts = []                               # straight runs need no hub
        if m & 1: parts.append(('v', 0, 8, 8, TUBE_R, TUBE))
        if m & 4: parts.append(('v', 8, 15, 8, TUBE_R, TUBE))
        if m & 8: parts.append(('h', 0, 8, 8, TUBE_R, TUBE))
        if m & 2: parts.append(('h', 8, 15, 8, TUBE_R, TUBE))
        tubes(tile, parts)
        strip.paste(tile, (m * 16, 0))
    return strip

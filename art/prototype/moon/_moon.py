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


def save_moon(im, slug, w, h, title, idea, night=None):
    """Prototype PNG, @4x preview, the game copy in client/public/assets/buildings (moon_<slug>.png), meta.json and,
    given night frames ({(x, y): rgba} each), the night overlay strip."""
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

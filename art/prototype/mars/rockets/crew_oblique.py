"""Design test: the Mars crew lander in the buildings' oblique view (a unit up is one px up and one px right).
Not used by the game. Three takes, modelled as solids and projected, on the 14 Micropolis colours.

    ~/.cache/gc-art-venv/bin/python art/prototype/mars/rockets/crew_oblique.py OUT_DIR
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402
from _rk import *  # noqa: F401,F403,E402
from PIL import Image  # noqa: E402

SIZE = (76, 80)
BASE = (26, 50)               # the ground under the lander's middle
FOAM = (ORANGE, ORANGE, SAND, DARK)
CREAM = (WHITE, WHITE, LIGHT, MID)
GREY = (LIGHT, LIGHT, MID, DARK)
DARKS = (MID, DARK, DARK, BLACK)
RIM = (SAND, SAND, DARK, BLACK)
GLASS = (DARK, BLACK, BLACK, BLACK)
REDS = (RED, RED, RED, DARK)
LIGHT_DIR = np.array([-0.78, -0.42, 0.46])


def lathe(profile, shades, cx=0, cy=0):
    """A solid of revolution: profile [(z, r), ...]. Its colours may be a function of (angle, z)."""
    zs, rs = zip(*profile)

    def f(x, y, z):
        r = np.interp(z, zs, rs, left=-9, right=-9)
        return np.maximum(np.hypot(x - cx, y - cy) - r, np.maximum(zs[0] - z, z - zs[-1]))
    return f, shades


def rod(a, b, r, shades):
    a, b = np.array(a, float), np.array(b, float)

    def f(x, y, z):
        d = b - a
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / d.dot(d), 0, 1)
        return np.sqrt((x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2) - r
    return f, shades


def ball(c, r, shades):
    return (lambda x, y, z: np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - r), shades


def legs(foot, hip, zhip, knee=None):
    """Four legs, N E S W: the west and south ones stand either side of the engine, clear of its exhaust."""
    out = []
    for sx, sy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        fx, fy, hx, hy = sx * foot, sy * foot, sx * hip, sy * hip
        out.append(rod((fx, fy, 1), (hx, hy, zhip), 1.05, GREY))
        if knee:
            out.append(rod((fx * .7 + hx * .3, fy * .7 + hy * .3, 3), (hx * .6, hy * .6, knee), 0.6, DARKS))
        out.append(lathe([(0, 2.4), (1, 2.4)], GREY, fx, fy))
    return out


def render(parts, fire=0, lift=0):
    W, H = SIZE
    sx, sy = np.meshgrid(np.arange(W) - BASE[0], np.arange(H) - BASE[1])
    hit = np.full((H, W), -1)
    hz = np.zeros((H, W))
    for z in np.arange(46, -0.01, -0.25):
        x, y = sx - z, sy + z
        for i, (f, _) in enumerate(parts):
            m = (hit < 0) & (f(x, y, np.full_like(x, z, float)) <= 0)
            hit[m], hz[m] = i, z
    im = new(W, H)
    for yy in range(H):
        for xx in range(W):
            i = hit[yy, xx]
            if i < 0:
                continue
            z = hz[yy, xx]
            p = np.array([xx - BASE[0] - z, yy - BASE[1] + z, z], float)
            f, sh = parts[i]
            e = 0.4
            n = np.array([f(*(p + d)) - f(*(p - d)) for d in np.eye(3) * e], float)
            n /= np.linalg.norm(n) + 1e-9
            if callable(sh):
                sh = sh(math.degrees(math.atan2(p[1], -p[0])), z)     # 0 west, 90 south
            v = n.dot(LIGHT_DIR)
            im.putpixel((xx, yy), sh[0] if v > .55 else sh[1] if v > .12 else sh[2] if v > -.4 else sh[3])
    # a dark edge on the shaded (south east) side, as the other landers have
    src = im.copy()
    for yy in range(H - 1):
        for xx in range(W - 1):
            if src.getpixel((xx, yy)) in (MID, LIGHT) and hz[yy, xx] > 7 and \
                    src.getpixel((xx + 1, yy)) == KEY and src.getpixel((xx, yy + 1)) == KEY:
                im.putpixel((xx, yy), DARK)
    if fire:
        plume(im, [(BASE[0] + 3, BASE[1] - 3)], 15 if fire == 1 else 12, 2.6, 0.22, fire, smoke=False)
    return im, shadow(parts)


def shadow(parts):
    """On the ground, falling east."""
    W, H = SIZE
    gx, gy = np.meshgrid(np.arange(W) - BASE[0], np.arange(H) - BASE[1])
    s = np.zeros((H, W), bool)
    for z in np.arange(0, 46, 0.5):
        for f, _ in parts:
            s |= f(gx - z * 0.55 - 1, gy - 1, np.full_like(gx, z, float)) <= 0
    return s


def windows(base, zs, at, wide=13, glass=GLASS):
    def c(a, z):
        if zs[0] <= z <= zs[1] and any(abs(a - q) < wide for q in at):
            return glass
        return base(a, z) if callable(base) else base
    return c


def bands(base, *rows):
    def c(a, z):
        for z0, z1, sh in rows:
            if z0 <= z <= z1:
                return sh
        return base
    return c


def take_a():
    """The lander of today, leaned: the tall cone, the heat shield's rim, long legs."""
    hull = windows(bands(CREAM, (15.5, 16.4, GREY), (23, 24, DARKS), (28, 29, DARKS)), (18.5, 20.6), (45,), 14)
    return legs(13, 7, 9, 5) + [
        lathe([(2.5, 2.8), (6, 1.6)], DARKS), lathe([(5, 3), (9, 8)], GREY),
        lathe([(9, 9.6), (11, 9.6)], RIM), lathe([(11, 8.2), (23, 5.2), (28, 3.9), (30.5, 3), (32, 1.6)], hull)]


def take_b():
    """A capsule on a stage of round tanks: low and wide, so the lean stays short."""
    k = 5.6
    tanks = [ball((sx * k, sy * k, 9), 4.6, FOAM if sx != sy else CREAM) for sx in (-1, 1) for sy in (-1, 1)]
    cap = windows(bands(CREAM, (15, 16.2, DARKS)), (18, 20.2), (45,), 26)
    return legs(14, 6, 9) + tanks + [
        lathe([(2, 3), (6, 1.6)], DARKS), lathe([(5, 5), (13, 5)], GREY), lathe([(12.5, 8), (14.5, 8)], GREY),
        lathe([(15, 7.6), (16.2, 7.8), (22, 4.6), (23, 3.6)], cap), lathe([(23, 2.8), (25, 2.8)], GREY)]


def take_c():
    """One blunt white hull like the crew rocket it comes from: black bands, a red stripe, short legs."""
    hull = windows(bands(CREAM, (6, 8.5, DARKS), (13, 14, GREY), (25.5, 26.5, REDS)), (19, 21.2), (0, 45, 90), 10)

    def door(a, z):
        return DARKS if abs(a - 45) < 14 and 9.5 <= z <= 13.5 else hull(a, z)
    return legs(13.5, 8, 7) + [
        lathe([(2.5, 3.2), (6, 2)], DARKS),
        lathe([(5.5, 7.5), (7, 8.6), (18, 8.2), (24, 6.6), (28, 4.4), (30, 2.4), (30.8, 1)], door)]


TAKES = [('A', take_a), ('B', take_b), ('C', take_c)]


def ground(w, h):
    import random
    r = random.Random(4)
    g = Image.new('RGBA', (w, h), (0xa3, 0x65, 0x3f, 255))
    for _ in range(w * h // 45):
        g.putpixel((r.randrange(w), r.randrange(h)), (0x7d, 0x4a, 0x2e, 255))
    return g


def put(g, spr, at, drop=(0, 0)):
    """The lander with its ground point at `at`; drop: how far its shadow is from it (while it flies)."""
    im, sh = spr
    ox, oy = at[0] - BASE[0], at[1] - BASE[1]
    for y in range(SIZE[1]):
        for x in range(SIZE[0]):
            q = (ox + x + drop[0], oy + y + drop[1])
            if sh[y, x] and 0 <= q[0] < g.width and 0 <= q[1] < g.height:
                g.putpixel(q, tuple(int(v * .55) for v in g.getpixel(q)[:3]) + (255,))
    g.alpha_composite(to_rgba(im), (ox, oy))


def asset(n, frames=1):
    im = Image.open(os.path.join(BUILDINGS, n + '.png')).convert('RGBA')
    return im.crop((0, 0, im.width // frames, im.height))


def pad_scene(spr):
    """On the landing pad, among the base's modules."""
    g = ground(176, 132)
    g.alpha_composite(asset('mars_pad'), (8, 34))
    for n, x, y in (('mars_habitat', 112, 6), ('mars_fuelplant', 116, 72), ('mars_tank', 92, 100)):
        g.alpha_composite(asset(n), (x, y))
    if spr is None:
        g.alpha_composite(asset('mars_lander_crew'), (24, 50))
    else:
        put(g, spr, (8 + 35, 34 + 45))
    return g


def main(out):
    sprites = {n: (render(f()), render(f(), 1)) for n, f in TAKES}
    from PIL import ImageDraw, ImageFont
    k = 4
    font = ImageFont.load_default(22)
    sheet = Image.new('RGBA', (176 * 2 * k + 24, (132 * 2) * k + 88), (24, 24, 26, 255))
    d = ImageDraw.Draw(sheet)
    cells = [('Now', None), ('A  same lander, leaned', 'A'), ('B  capsule on tanks', 'B'), ('C  blunt hull', 'C')]
    for i, (t, n) in enumerate(cells):
        x, y = (i % 2) * (176 * k + 8) + 8, (i // 2) * (132 * k + 40) + 34
        sheet.paste(zoom(pad_scene(sprites[n][0] if n else None), k), (x, y))
        d.text((x + 4, y - 29), t, font=font, fill='white')
    sheet.save(os.path.join(out, 'crew-lander-45-base.png'))
    k = 7
    close = ground(76 * 3, 80 * 2 + 8)
    for i, (n, _) in enumerate(TAKES):
        put(close, sprites[n][0], (76 * i + BASE[0], BASE[1] + 6))
        put(close, sprites[n][1], (76 * i + BASE[0], 80 + BASE[1]), (-12, 14))
        to_rgba(sprites[n][0][0]).save(os.path.join(out, f'crew-lander-45-{n}.png'))
    zoom(close, k).save(os.path.join(out, 'crew-lander-45-close.png'))


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    main(sys.argv[1])

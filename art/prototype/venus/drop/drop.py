"""What one sees of a Venus lander's drop from close by in space (client/src/venusdrop.ts): the ship side-on with the frame
its landers hang from, the round capsule at every size it is seen at, its two half shells, its parachutes as they open,
the lander in it, and the clouds it goes into. After Venera 9 to 14: a ball with a heat shield all round, whose halves come off 65 km up,
three parachutes side by side till 50 km, through the clouds; below them the lander (venus_lander.png) sinks under its
brake disc alone.

Flat colours of the Micropolis kind (capsule.ts), lit from above and the left, with a dark outline. Writes into
client/public/assets: venus-drop.png (its parts' places: PARTS below, as venusdrop.ts has them) and venus-clouds.png,
two ridges of cloud, one above the other, each repeating sideways. And previews here.

    python3 art/prototype/venus/drop/drop.py    (needs numpy)
"""

import math
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
ASSETS = os.path.join(ROOT, 'client', 'public', 'assets')


def rgb(h):
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


OUT = rgb('#1f1f1f')
METAL = [rgb(c) for c in ('#ffffff', '#ececec', '#c4c4c4', '#a8a8a8', '#6b6b6b', '#454545')]
SHIELD = [rgb(c) for c in ('#c98a52', '#a8693a', '#8a5229', '#7b4b23', '#56331a', '#3a2312')]
FOIL = [rgb(c) for c in ('#ffe27a', '#f0c24a', '#d8a838', '#b98a26', '#86611a', '#5c420f')]
BELL = [rgb(c) for c in ('#8a8a8a', '#6b6b6b', '#585858', '#454545', '#333333', '#2a2a2a')]
PANEL, PANEL_LIT, PANEL_DARK, FRAME = (rgb(c) for c in ('#2f4fa8', '#5a7fdc', '#22397c', '#a8a8a8'))
ORANGE, ORANGE_D, CLOTH, CLOTH_D, LINE = (rgb(c) for c in ('#ff7f00', '#c85a00', '#ffffff', '#bfbfbf', '#8a8a8a'))
CLOUD = [rgb(c) for c in ('#fff8e0', '#f7e4b0', '#e9ca86', '#d4ab62', '#b98a45')]


def noise(*k):
    """0..1, the same for the same numbers."""
    h = 2166136261
    for v in k:
        h = ((h ^ (int(v) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
        h ^= h >> 13
    h = (h * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFFFF) / 4294967296


class Pic:
    def __init__(self, w, h):
        self.im = Image.new('RGBA', (w, h))
        self.p = self.im.load()

    def put(self, x, y, c):
        if 0 <= x < self.im.width and 0 <= y < self.im.height:
            self.p[x, y] = (*c, 255)

    def box(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.put(x, y, c)

    def line(self, x0, y0, x1, y1, c):
        n = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(n + 1):
            self.put(round(x0 + (x1 - x0) * i / n), round(y0 + (y1 - y0) * i / n), c)

    def outline(self, c=OUT):
        """One dark pixel round everything there is."""
        w, h = self.im.size
        solid = [[self.p[x, y][3] > 0 for x in range(w)] for y in range(h)]
        for y in range(h):
            for x in range(w):
                if not solid[y][x] and any(
                    0 <= x + i < w and 0 <= y + j < h and solid[y + j][x + i] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))
                ):
                    self.put(x, y, c)
        return self


# --- the ship ---------------------------------------------------------------------------------------------------------
SHIP = (116, 70)
AXIS = 33  # the middle of its body, down from the top
PODS = [55, 68, 81, 94, 107]  # the middles of its landers along it
POD_Y = AXIS + 13  # and how far down
POD_R = 6


def tube(p, x0, x1, r0, r1, tones, seams=()):
    """A round body along x, from radius r0 to r1: bright over its middle, dark underneath."""
    for x in range(x0, x1 + 1):
        r = r0 + (r1 - r0) * (x - x0) / max(1, x1 - x0)
        n = round(r)
        for y in range(-n, n + 1):
            k = y / max(1, r)
            i = 1 if k < -0.75 else 0 if k < -0.35 else 1 if k < 0 else 2 if k < 0.35 else 3 if k < 0.7 else 4
            p.put(x, AXIS + y, tones[min(5, i + (1 if x in seams else 0))])


def panel(p, x0, y0, w, h, lit_from):
    """Solar cells in a light frame, three by three, the sun glancing across them."""
    p.box(x0, y0, x0 + w - 1, y0 + h - 1, FRAME)
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if x % 5 == 0 or y % 5 == 0:
                c = PANEL_DARK
            else:
                c = PANEL_LIT if (x - y + lit_from) % 22 < 6 else PANEL
            p.put(x0 + x, y0 + y, c)


def ship():
    p = Pic(*SHIP)
    # the panels, on their arms
    p.box(27, 22, 28, 46, METAL[3])
    panel(p, 20, 1, 16, 21, 0)
    panel(p, 20, 46, 16, 21, 9)
    # the engine, its tank and the body
    tube(p, 2, 9, 7, 3, BELL)
    tube(p, 10, 15, 6, 9, METAL, (10,))
    tube(p, 16, 41, 9, 9, METAL, (16, 24, 33, 41))
    tube(p, 18, 22, 9, 9, FOIL)
    for x in (26, 29):  # (its name plate and a hatch)
        p.box(x, AXIS - 2, x + 1, AXIS - 1, METAL[5])
    p.box(35, AXIS - 4, 38, AXIS + 1, METAL[3])
    p.box(36, AXIS - 3, 37, AXIS, METAL[5])
    # small thrusters round its waist
    for y in (AXIS - 11, AXIS + 10):
        p.box(12, y, 15, y + 1, METAL[4])
    # the dish, looking back at the Earth
    p.line(39, AXIS - 10, 43, AXIS - 16, METAL[4])
    for k in range(-6, 7):
        d = round(k * k / 12)
        p.line(43 + k, AXIS - 19 + round(k * 0.45) + d - 3, 43 + k, AXIS - 18 + round(k * 0.45), METAL[0] if k < 1 else METAL[2])
    p.line(44, AXIS - 22, 46, AXIS - 27, METAL[3])
    p.put(46, AXIS - 28, FOIL[0])
    # the frame: two rails and the braces between them
    for x in range(42, 113):
        p.put(x, AXIS - 4, METAL[1])
        p.put(x, AXIS - 3, METAL[4])
        p.put(x, AXIS + 3, METAL[2])
        p.put(x, AXIS + 4, METAL[5])
        z = (x - 42) % 13
        y = round(abs(z - 6.5) / 6.5 * 5) - 2
        p.put(x, AXIS + y, FOIL[1])
        p.put(x, AXIS + min(2, y + 1), FOIL[3])
    p.box(112, AXIS - 5, 113, AXIS + 5, METAL[2])
    # what holds each lander
    for x in PODS:
        p.box(x - 1, AXIS + 5, x + 1, AXIS + 6, FOIL[2])
        p.put(x - 3, AXIS + 5, METAL[3]), p.put(x + 3, AXIS + 5, METAL[3])
        p.put(x - 4, AXIS + 6, METAL[4]), p.put(x + 4, AXIS + 6, METAL[4])
    return p.outline().im


# --- the capsule --------------------------------------------------------------------------------------------------------
RADII = list(range(5, 15))
BALL = 31  # a cell


def ball(r, half=None):
    """The round capsule, its heat shield (brown) down; `half`: one half of it, come off, its hollow dark."""
    p = Pic(BALL, BALL)
    c = BALL // 2
    for y in range(-r, r + 1):
        for x in range(-r, r + 1):
            if x * x + y * y > (r + 0.3) ** 2:
                continue
            nx, ny = x / (r + 0.5), y / (r + 0.5)
            nz = math.sqrt(max(0, 1 - nx * nx - ny * ny))
            k = -0.45 * nx - 0.62 * ny + 0.64 * nz
            i = 0 if k > 0.93 else 1 if k > 0.72 else 2 if k > 0.45 else 3 if k > 0.2 else 4 if k > -0.1 else 5
            # (the seam where its halves meet runs round a little under the middle, bowed as it comes towards us)
            seam = 0.1 + 0.12 * math.sqrt(max(0, 1 - nx * nx))
            low = ny > seam
            if half == 'top' and low or half == 'low' and not low:
                continue
            tones = SHIELD if low else METAL
            col = tones[max(0, i - 1) if low else i]
            if abs(ny - seam) * r < 0.55 and r > 5:
                col = FOIL[2 if nx < 0.3 else 4]
            elif low and r > 8 and (x + (y // 3 % 2) * 2) % 5 == 0 and i < 5:
                col = tones[min(5, i + 1)]  # (its tiles)
            elif not low and r > 8 and abs(nx) < 0.16 and -0.62 < ny < -0.3:
                col = METAL[5]  # (the parachutes' lid)
            p.put(c + x, c + y, col)
    if half:
        for x in range(-r, r + 1):
            nx = x / (r + 0.5)
            w = math.sqrt(max(0, 1 - nx * nx))
            y0 = round((0.1 + 0.12 * w) * r)
            d = round(r * 0.22 * w)
            for y in range(y0 - d, y0 + d + 1):
                if half == 'low' and y <= y0 or half == 'top' and y >= y0 - 1:
                    p.put(c + x, c + y, rgb('#2a2a2a') if abs(y - y0) < d else (SHIELD[1] if half == 'low' else METAL[3]))
    return p.outline().im


# --- the parachutes ------------------------------------------------------------------------------------------------------
CHUTE = (60, 56)


def dome(p, cx, top, rx, ry, seed=0):
    """One canopy from the side: gores in orange and white, its mouth's dark inside showing under the hem."""
    for x in range(-rx, rx + 1):
        u = x / (rx + 0.4)
        h = math.sqrt(1 - u * u)
        y0, hem = round(top + ry * (1 - h)), round(top + ry + 1.6 * (1 - u * u) * 0)
        # (gores narrow to the sides as they turn away)
        g = math.asin(max(-1, min(1, u))) / math.pi * 6
        i = math.floor(g + 0.5) + seed
        for y in range(y0, hem + 1):
            v = (y - top) / max(1, ry)
            c = ORANGE if i % 2 == 0 else CLOTH
            if u > 0.45 or (u > 0.1 and v > 0.75):
                c = ORANGE_D if i % 2 == 0 else CLOTH_D
            p.put(cx + x, y, c)
        # scallops along the hem, and the inside
        s = abs((g + 0.5) % 1 - 0.5)
        if abs(u) < 0.93:
            for y in range(hem + 1, hem + 1 + (1 if s < 0.3 else 0)):
                p.put(cx + x, y, rgb('#4a2a10'))


def chutes(stage):
    """0: the small one that pulls the shell's top off; 1: three, just filling; 2 and 3: full, as they breathe."""
    p = Pic(*CHUTE)
    X, Y = CHUTE[0] // 2, CHUTE[1] - 2  # (where the lines come together, over the lander)
    if stage == 0:
        sets = [(X, 21, 5, 6)]
    elif stage == 1:
        sets = [(X - 8, 13, 5, 13), (X + 8, 13, 5, 13), (X, 10, 6, 14)]
    else:
        w = stage - 2
        sets = [(X - 17 - w, 9 + w, 11, 13 - w), (X + 17 + w, 9 + w, 11, 13 - w), (X, 4 + w, 12, 14 - w)]
    for cx, top, rx, ry in sets:
        for k in (-1, -0.45, 0.45, 1):
            p.line(round(cx + rx * k), top + ry, X, Y, LINE)
    for n, (cx, top, rx, ry) in enumerate(sets):
        one = Pic(*CHUTE)
        dome(one, cx, top, rx, ry, n % 2)
        p.im.alpha_composite(one.outline().im)
    return p.im


# --- the lander itself, side-on (the map's is seen from above: venus_lander.png) ---------------------------------------------
LANDER = (32, 34)


def lander():
    """As the map's: a pointed coil for an aerial, the brake disc, a gold ball with a grey seam, splayed legs, a ring."""
    p = Pic(*LANDER)
    X = 15
    # the aerial, dark bands round it
    p.put(X, 1, METAL[5])
    for y, r in ((2, 0), (3, 1), (4, 1), (5, 1), (6, 2), (7, 2), (8, 2)):
        for x in range(-r, r + 1):
            p.put(X + x, y, METAL[5] if y % 2 else METAL[0 if x < 0 else 1 if x < 1 else 3])
    # the disc: its top just seen, its edge, and dark below
    for x in range(-10, 11):
        p.put(X + x, 9, METAL[0] if x < 3 else METAL[2]) if abs(x) < 9 else None
        p.put(X + x, 10, METAL[0] if x < -2 else METAL[2] if x < 6 else METAL[3])
        p.put(X + x, 11, METAL[2] if x < 0 else METAL[3])
        if abs(x) < 8:
            p.put(X + x, 12, METAL[5])
    # the ball
    gold = [rgb(c) for c in ('#ffffb0', '#ffff00', '#ffff00', '#ff7f00', '#ff7f00', '#b85a00')]
    R = 7
    for y in range(-R, R + 1):
        for x in range(-R, R + 1):
            if x * x + y * y > (R + 0.3) ** 2:
                continue
            lit = (-x * 0.85 - y * 0.5) / R
            i = 2 if lit > -0.25 else 3 if lit > -0.75 else 5
            p.put(X + x, 20 + y, (METAL[2] if x < 3 else METAL[4]) if y == 1 else gold[i])
    for x, y in ((-4, -4), (-3, -4), (-4, -3)):
        p.put(X + x, 20 + y, METAL[0])
    # its legs, and the ring
    for side in (-1, 1):
        for k in (-1, 0):
            p.line(X + side * 6 + k, 23, X + side * 10 + k, 29, METAL[0 if side < 0 else 3])
    for x in range(-12, 13):
        top, low = 29 + (abs(x) > 10), 32 - (abs(x) > 9)
        for y in range(top, low + 1):
            p.put(X + x, y, METAL[0 if x < 2 else 2] if y == top else METAL[2 if x < 5 else 3] if y < low else METAL[4])
    return p.outline().im


# --- the clouds ----------------------------------------------------------------------------------------------------------
CLOUD_W, RIDGE_H = 256, 96


def tidy(a):
    """No lone pixels: each takes the tone most of its neighbours have, if none has its own."""
    out = a.copy()
    near = np.stack([np.roll(a, (j, i), (0, 1)) for j in (-1, 0, 1) for i in (-1, 0, 1) if i or j])
    lone = (near == a).sum(0) < 2
    count = np.stack([(near == t).sum(0) for t in range(-1, 5)])
    out[lone] = (count.argmax(0) - 1)[lone]
    return out


def bank(seed, base, big=1.0):
    """The outline of one bank of cloud: how far down its top is at each x, round heads side by side with smaller ones
    on their shoulders, the same again every CLOUD_W."""
    x = np.arange(CLOUD_W)
    hills = [(noise(i, seed), 6 * noise(i, seed, 1)) for i in (1, 2, 3)]

    def swell(at):
        u = at / CLOUD_W * 2 * math.pi
        return sum(h * math.sin(u * (i + 1) + 6.3 * p) for i, (p, h) in enumerate(hills))

    top = np.array([base + swell(v) for v in x])
    for lev, (n, r0, over) in enumerate(((6, 25, 0.6), (9, 13, 0.75), (19, 6, 0.85))):
        for i in range(n):
            cx = (i + 0.9 * noise(i, lev, seed, 3)) * CLOUD_W / n
            r = r0 * big * (0.65 + 0.7 * noise(i, lev, seed, 4))
            dx = (x - cx + CLOUD_W / 2) % CLOUD_W - CLOUD_W / 2
            # (a small one stands on what is there already)
            at = base + swell(cx) if lev == 0 else top[int(cx) % CLOUD_W] + r * 0.45
            q = 1 - (dx / (r * 1.25)) ** 2
            top = np.where(q > 0, np.minimum(top, at + r * (1 - over) - r * np.sqrt(np.maximum(0, q))), top)
    return top


def ridge(seed):
    """Banks of cloud one before the other, the furthest first: each flat, with bright tops to its heads, brightest on
    the side the light comes from. (Drawn every 34 px down, the next ridge hides this one's foot.)"""
    ys, xs = np.mgrid[0:RIDGE_H, 0:CLOUD_W]
    a = np.full((RIDGE_H, CLOUD_W), -1, np.int8)
    for s, base, big in ((seed, 30, 1.0), (seed + 1, 48, 0.9)):
        top = bank(s, base, big)
        inside = lambda dx, dy: ys - dy >= top[(xs - dx) % CLOUD_W]
        t = np.zeros_like(a)
        for tone, d in ((1, 2), (2, 6), (3, 15)):
            # (as its outline moved down and to the right: the light's side keeps more of the bright tone)
            t[inside(round(d * 0.7), d) & inside(0, max(1, round(d * 0.55)))] = tone
        on = inside(0, 0)
        a[on] = t[on]
    return tidy(a)


def cloud_sheet():
    a = np.vstack([ridge(1), ridge(4)])
    out = np.zeros(a.shape + (4,), np.uint8)
    for i, c in enumerate(CLOUD):
        out[a == i] = (*c, 255)
    return Image.fromarray(out, 'RGBA')


# --- all of it ----------------------------------------------------------------------------------------------------------------
# venus-drop.png: where each part is (x, y, w, h), as venusdrop.ts has them
PARTS = {
    'ship': (0, 0, *SHIP),
    'chutes': (0, SHIP[1], CHUTE[0], CHUTE[1]),  # four side by side
    'balls': (0, SHIP[1] + CHUTE[1], BALL, BALL),  # one for each of RADII, then its halves: top, low
}


def main():
    W = BALL * (len(RADII) + 2)
    out = Image.new('RGBA', (W, SHIP[1] + CHUTE[1] + BALL))
    out.paste(ship(), (0, 0))
    out.paste(lander(), (SHIP[0] + 4, 0))
    for i in range(4):
        out.paste(chutes(i), (i * CHUTE[0], SHIP[1]))
    for i, b in enumerate([ball(r) for r in RADII] + [ball(13, 'top'), ball(13, 'low')]):
        out.paste(b, (i * BALL, SHIP[1] + CHUTE[1]))
    out.save(os.path.join(ASSETS, 'venus-drop.png'), optimize=True)
    clouds = cloud_sheet()
    clouds.save(os.path.join(ASSETS, 'venus-clouds.png'), optimize=True)
    # a look at it: the ship with its landers, and the rest, over space
    prev = Image.new('RGBA', (W, out.height + 80), (12, 14, 28, 255))
    prev.alpha_composite(out)
    s = out.crop((0, 0, *SHIP))
    for x in PODS:
        s.alpha_composite(ball(POD_R), (x - BALL // 2, POD_Y - BALL // 2))
    prev.alpha_composite(s, (130, 0))
    prev.resize((prev.width * 3, prev.height * 3), Image.NEAREST).save(os.path.join(HERE, 'drop@3x.png'))
    night = Image.new('RGBA', clouds.size, (12, 14, 28, 255))
    night.alpha_composite(clouds)
    night.resize((clouds.width * 3, clouds.height * 3), Image.NEAREST).save(os.path.join(HERE, 'clouds@3x.png'))
    for n in ('venus-drop.png', 'venus-clouds.png'):
        print(n, Image.open(os.path.join(ASSETS, n)).size, os.path.getsize(os.path.join(ASSETS, n)), 'bytes')


if __name__ == '__main__':
    main()

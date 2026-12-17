"""The ship with the Venus landers on its way there and in orbit, drawn on the globe: a small rocket stage, its wide skirt
round the engine, a body between two solar panels, a dish on its side (as Venera 9 to 14's), and in front a long frame.
Its five landers hang from that: round balls, the same from every side, so the game draws as many of them as it has left
(client/src/venuscraft.ts venusPods). Close by it is venus-drop.png's (art/prototype/venus/drop).

It is small and has wings, so turning one picture of it isn't enough (as homeward_sheet.py does): it is built in 3D from
a few balls, tubes and plates, seen from each side at 8x, then sampled down as the other sheets are: a pixel for every
8x8 block, its commonest colour, and one clean outline round the craft (not its flame). Flat colours only, lit from
above and the left, the same palette as capsule.ts.

Sheet layout: column i = heading i * 360/32 degrees, counter-clockwise from its nose pointing right. Rows: for each of
VARIANTS (coasting, its engine firing), each of PITCHES (how far its nose points towards us,
degrees), each of ROLLS (how far its panels are turned about its length: 0, spread flat across the view). Writes
client/public/assets/venus-flight.png, and a preview here.

    python3 art/prototype/space/venus_flight_sheet.py    (needs numpy)
"""

import math
import os
from multiprocessing import Pool

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
DEST = os.path.join(ROOT, 'client', 'public', 'assets', 'venus-flight.png')
HEADINGS = 32
VARIANTS = ('coasting', 'firing')
PITCHES = (65, 35, 0, -35, -65)
ROLLS = (0, 45, 90, 135)
CELL = 41
STEP = 8


def rgb(h):
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


OUT, WHITE, GREY, DARK = (rgb(c) for c in ('#1f1f1f', '#ececec', '#a8a8a8', '#6b6b6b'))
PANEL, PANEL_LIT, GOLD = (rgb(c) for c in ('#2f4fa8', '#5a7fdc', '#d8a838'))
FLAME = [rgb(c) for c in ('#fff5b0', '#ffd84a', '#ff7f00', '#d83c00')]
METAL = (WHITE, GREY, DARK)
# towards the light, on the screen (x right, y up, z to us)
LIGHT = np.array([-0.45, 0.75, 0.5]) / math.sqrt(0.45**2 + 0.75**2 + 0.5**2)

# The craft (art px): x along it, its nose ahead; y along its panels; z square to both.
TUBES = [  # x from, x to, radius there, what of
    (-15.4, -13.4, 2.0, 1.1, 'bell'),
    (-13.4, -11.0, 2.0, 2.7, 'skirt'),
    (-11.0, -3.4, 2.7, 2.7, 'body'),
    (-9.6, -8.2, 2.9, 2.9, 'collar'),
    (-3.4, 15.6, 1.0, 1.0, 'frame'),
    (14.8, 15.8, 1.7, 1.7, 'body'),
]
PLATES = [(-9.6, -5.4, 4.2, 9.6), (-9.6, -5.4, -9.6, -4.2)]  # x from, to; y from, to
ARMS = [(-8.0, -7.0, 2.2, 4.5), (-8.0, -7.0, -4.5, -2.2)]
DISH = ((-4.6, 0.0, 3.4), 1.6)  # on its side, facing out
FIRE = (-20.2, -15.2, 1.9)


def axes(heading, pitch, roll):
    """The craft's x, y and z on the screen (x right, y up, z to us)."""
    h, p, r = (math.radians(v) for v in (heading, pitch, roll))
    nose = np.array([math.cos(p) * math.cos(h), math.cos(p) * math.sin(h), math.sin(p)])
    flat = np.array([-math.sin(h), math.cos(h), 0.0])  # (square to it, in the screen)
    up = np.cross(nose, flat)
    return nose, math.cos(r) * flat + math.sin(r) * up, np.cross(nose, math.cos(r) * flat + math.sin(r) * up)


def shade(n):
    """Which of the three metals a surface facing `n` (screen) has."""
    k = n @ LIGHT
    return np.where(k > 0.42, 0, np.where(k > -0.12, 1, 2))


def view(ax, variant):
    """The craft seen so, at 8x: colours (RGBA)."""
    N = CELL * STEP
    s = (np.arange(N) + 0.5) / STEP - CELL / 2
    X, Y = np.meshgrid(s, -s)
    # each pixel's ray in the craft's axes: from p along d (away from us)
    M = np.stack(ax)  # rows: the craft's axes on the screen
    P = np.stack([X, Y, np.full_like(X, 40.0)], -1) @ M.T
    D = -M[:, 2]
    best = np.full(X.shape, np.inf)
    col = np.zeros(X.shape + (4,), np.uint8)

    def put(t, hit, colours):
        near = hit & (t < best)
        best[near] = t[near]
        col[near] = np.concatenate([np.broadcast_to(colours, X.shape + (3,)), np.full(X.shape + (1,), 255)], -1)[near]

    def metal(normal, tones=METAL):
        return np.array(tones, np.uint8)[shade(normal @ M)]

    with np.errstate(all='ignore'):
        tubes = [(*tube, None) for tube in TUBES]
        if variant == 'firing':
            tubes.append((FIRE[0], FIRE[1], 0.15, FIRE[2], 'fire', None))
        for x0, x1, r0, r1, what, _ in tubes:
            k = (r1 - r0) / (x1 - x0)
            # |(y, z)| = r0 + k (x - x0)
            e = r0 + k * (P[..., 0] - x0)
            a = D[1] ** 2 + D[2] ** 2 - (k * D[0]) ** 2
            b = P[..., 1] * D[1] + P[..., 2] * D[2] - k * D[0] * e
            q = P[..., 1] ** 2 + P[..., 2] ** 2 - e * e
            root = np.sqrt(b * b - a * q)
            for t in ((-b - root) / a, (-b + root) / a):
                at = P + t[..., None] * D
                n = np.stack([np.full_like(X, -k), at[..., 1], at[..., 2]], -1)
                n[..., 1:] /= np.maximum(1e-6, np.hypot(at[..., 1], at[..., 2]))[..., None]
                ok = (at[..., 0] >= x0) & (at[..., 0] <= x1) & (n @ D < 0) & np.isfinite(t)
                if what == 'fire':
                    i = np.clip(((x1 - at[..., 0]) / (x1 - x0) * 4).astype(int), 0, 3)
                    put(t, ok, np.array(FLAME, np.uint8)[i])
                elif what == 'collar':
                    put(t, ok, np.array(GOLD, np.uint8))
                elif what == 'frame':
                    # (its braces: gold between light rails)
                    put(t, ok, np.where((np.floor(at[..., 0] / 2 + 0.1) % 2 == 0)[..., None], np.array(GOLD, np.uint8), np.array(GREY, np.uint8)))
                else:
                    put(t, ok, metal(n, (DARK,) * 3 if what == 'bell' else METAL))
            # its ends
            for x, r, way in ((x0, r0, -1), (x1, r1, 1)):
                if what == 'fire' or way * D[0] >= -1e-6:
                    continue
                t = (x - P[..., 0]) / D[0]
                at = P + t[..., None] * D
                put(t, np.hypot(at[..., 1], at[..., 2]) <= r, np.array(DARK if way < 0 else GREY, np.uint8))
        # the panels: plates a little thick, so they never go edge-on to nothing; their cells a checker
        for boxes, arm in ((PLATES, False), (ARMS, True)):
            for bx0, bx1, y0, y1 in boxes:
                lo, hi = np.array([bx0, y0, -0.45]), np.array([bx1, y1, 0.45])
                d = np.where(np.abs(D) < 1e-9, 1e-9, D)
                t0, t1 = (lo - P) / d, (hi - P) / d
                tin, tout = np.minimum(t0, t1).max(-1), np.maximum(t0, t1).min(-1)
                at = P + tin[..., None] * D
                u = np.floor((at[..., 0] - bx0) / ((bx1 - bx0) / 3)).astype(int) + np.floor((at[..., 1] - y0) / ((y1 - y0) / 3)).astype(int)
                put(tin, tin < tout, np.array(GREY, np.uint8) if arm else np.where((u % 2 == 0)[..., None], np.array(PANEL, np.uint8), np.array(PANEL_LIT, np.uint8)))
        # the dish
        if abs(D[2]) > 1e-6:
            c, r = DISH
            t = (c[2] - P[..., 2]) / D[2]
            at = P + t[..., None] * D
            d = np.hypot(at[..., 0] - c[0], at[..., 1] - c[1])
            put(t, d <= r, np.where((d < 0.5)[..., None], np.array(GOLD, np.uint8), np.array(WHITE, np.uint8)))
    return col


def down(big):
    """Sampled down: the commonest colour of each block where enough of it is the craft; then the outline."""
    px = {}
    for y in range(CELL):
        for x in range(CELL):
            b = big[y * STEP : (y + 1) * STEP, x * STEP : (x + 1) * STEP].reshape(-1, 4)
            b = b[b[:, 3] > 0]
            if len(b) < 0.42 * STEP * STEP:
                continue
            c, n = np.unique(b[:, :3], axis=0, return_counts=True)
            px[x, y] = tuple(int(v) for v in c[n.argmax()])
    im = Image.new('RGBA', (CELL, CELL))
    op = im.load()
    for (x, y), c in px.items():
        op[x, y] = (*c, 255)
        if c not in FLAME:
            for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if (x + i, y + j) not in px:
                    op[x + i, y + j] = (*OUT, 255)
    return im


def row(of):
    variant, pitch, roll = of
    return [down(view(axes(i * 360 / HEADINGS, pitch, roll), variant)) for i in range(HEADINGS)]


def main():
    rows = [(v, p, r) for v in VARIANTS for p in PITCHES for r in ROLLS]
    out = Image.new('RGBA', (CELL * HEADINGS, CELL * len(rows)))
    with Pool() as pool:
        for j, frames in enumerate(pool.imap(row, rows)):
            for i, im in enumerate(frames):
                out.paste(im, (i * CELL, j * CELL))
    out.save(DEST, optimize=True)
    prev = Image.new('RGBA', (CELL * 16, out.height), (12, 14, 28, 255))
    for i in range(16):
        col = out.crop((2 * i * CELL, 0, (2 * i + 1) * CELL, out.height))
        prev.alpha_composite(col, (i * CELL, 0))
    prev.resize((prev.width * 3, prev.height * 3), Image.NEAREST).save(os.path.join(HERE, 'venus_flight_preview@3x.png'))
    print(f'venus flight: cell {CELL}px, sheet {out.size} -> {os.path.relpath(DEST, ROOT)} ({os.path.getsize(DEST)} bytes)')


if __name__ == '__main__':
    main()

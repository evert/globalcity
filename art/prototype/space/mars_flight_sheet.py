"""The Mars rover's craft on its way there and in orbit, drawn on the globe: after Spirit's and Opportunity's (and
Pathfinder's before them): a flat cruise stage, a disc with solar cells on its back face, a hub in the middle; in front of it the aeroshell with the rover packed inside, a white backshell and the wide, blunt tan heat
shield ahead (the same tan as the shield that later lies on the Mars map, art/prototype/mars/heatshield.py). A squat
disc, so it reads apart from the long Venus ship (venus_flight_sheet.py) and the round Mars probe at once.

It is round about its length, so only its heading and pitch need frames (no roll). Built in 3D from cones and discs, seen from each side at 8x, then sampled down as venus_flight_sheet.py does: a pixel for every 8x8 block, its
commonest colour, and one clean outline round the craft (not its puffs). Flat colours only, lit from above and the
left, capsule.ts' palette.

Sheet layout: column i = heading i * 360/32 degrees, counter-clockwise from its nose (the heat shield) pointing right.
Rows: for each of VARIANTS (coasting, firing: puffs from the thrusters round the cruise stage's rim), each of PITCHES
(how far its nose points towards us, degrees). Writes client/public/assets/mars-flight.png, and previews here.

And its parts apart, as it comes down (shared/src/marsentry.ts): the aeroshell alone, heat shield and backshell, and the
cruise stage alone, each in the middle of its cell, in the same columns, their rows each of PITCHES:
client/public/assets/mars-entry.png.

    python3 art/prototype/space/mars_flight_sheet.py    (needs numpy)
"""

import math
import os
from multiprocessing import Pool

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
DEST = os.path.join(ROOT, 'client', 'public', 'assets', 'mars-flight.png')
ENTRY_DEST = os.path.join(ROOT, 'client', 'public', 'assets', 'mars-entry.png')
HEADINGS = 32
VARIANTS = ('coasting', 'firing')
PITCHES = (65, 35, 0, -35, -65)
CELL = 15
# its size on the sheet: the parts below are drawn this many times smaller (Dec 19: at full size it was far heavier
# than the other craft; then 0.6, still too big; now beside the satellite and the homeward capsule)
SCALE = 0.35
STEP = 8


def rgb(h):
    return int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16)


OUT, WHITE, GREY, DARK = (rgb(c) for c in ('#1f1f1f', '#ececec', '#a8a8a8', '#6b6b6b'))
PANEL, PANEL_LIT, GOLD = (rgb(c) for c in ('#2f4fa8', '#5a7fdc', '#d8a838'))
# the heat shield: the Mars map's shield tan, lit; capsule.ts' SHIELD in the shade
TAN_LIT, TAN, TAN_DARK = (rgb(c) for c in ('#b89a62', '#997f4c', '#7b4b23'))
PUFF = [rgb(c) for c in ('#ffffff', '#fff5b0', '#ffd84a')]
METAL = (WHITE, GREY, DARK)
SHIELD = (TAN_LIT, TAN, TAN_DARK)
# towards the light, on the screen (x right, y up, z to us)
LIGHT = np.array([-0.45, 0.75, 0.5]) / math.sqrt(0.45**2 + 0.75**2 + 0.5**2)

# The craft (art px): x along it, the heat shield ahead; y and z square to it. Its parts, round its length:
#   x from, x to, radius there, what of
TUBES = [
    (5.0, 2.4, 1.5, 11.2, 'shield'),  # the blunt cone, its point ahead
    (2.4, 1.6, 11.2, 11.2, 'seal'),  # where shield and backshell meet
    (1.6, -6.4, 11.2, 5.6, 'back'),  # the backshell, narrowing to the cruise stage
    (-6.4, -7.4, 11.6, 11.6, 'cruise'),  # the cruise stage's rim
    (-7.4, -9.6, 11.6, 3.6, 'cells'),  # its back, a shallow cone of solar cells
    (-9.6, -10.8, 3.6, 3.0, 'hub'),
]
# its parts apart: what of it each is, and the middle of it (x)
PARTS = {'aeroshell': ({'shield', 'seal', 'back'}, -0.7), 'cruise': ({'cruise', 'cells', 'hub'}, -8.6)}
# its thrusters, round the cruise stage's rim: where (radius, angle) and their puffs back along it
THRUSTERS = [(10.0, a) for a in (45, 135, 225, 315)]
PUFF_X = (-7.4, -11.4)


def axes(heading, pitch):
    """The craft's x, y and z on the screen (x right, y up, z to us)."""
    h, p = (math.radians(v) for v in (heading, pitch))
    nose = np.array([math.cos(p) * math.cos(h), math.cos(p) * math.sin(h), math.sin(p)])
    flat = np.array([-math.sin(h), math.cos(h), 0.0])  # (square to it, in the screen)
    return nose, flat, np.cross(nose, flat)


def shade(n):
    """Which of the three tones a surface facing `n` (screen) has."""
    k = n @ LIGHT
    return np.where(k > 0.42, 0, np.where(k > -0.12, 1, 2))


def view(ax, variant, part=None):
    """The craft seen so, at 8x: colours (RGBA). `part`: only that of it (PARTS), in the middle."""
    only, mid = PARTS[part] if part else (None, 0.0)
    N = CELL * STEP
    s = (np.arange(N) + 0.5) / STEP - CELL / 2
    X, Y = np.meshgrid(s, -s)
    M = np.stack(ax)  # rows: the craft's axes on the screen
    P = np.stack([X, Y, np.full_like(X, 40.0)], -1) @ M.T / SCALE
    P[..., 0] += mid
    D = -M[:, 2]
    best = np.full(X.shape, np.inf)
    col = np.zeros(X.shape + (4,), np.uint8)

    def put(t, hit, colours):
        near = hit & (t < best)
        best[near] = t[near]
        col[near] = np.concatenate([np.broadcast_to(colours, X.shape + (3,)), np.full(X.shape + (1,), 255)], -1)[near]

    def tone(normal, tones):
        return np.array(tones, np.uint8)[shade(normal @ M)]

    def tube(x0, x1, r0, r1, cy=0.0, cz=0.0):
        """Each ray's hits on a cone frustum round the line (y, z) = (cy, cz): [(t, where, normal, ok)]."""
        if x1 < x0:
            x0, x1, r0, r1 = x1, x0, r1, r0
        k = (r1 - r0) / (x1 - x0)
        py, pz = P[..., 1] - cy, P[..., 2] - cz
        e = r0 + k * (P[..., 0] - x0)
        a = D[1] ** 2 + D[2] ** 2 - (k * D[0]) ** 2
        b = py * D[1] + pz * D[2] - k * D[0] * e
        q = py**2 + pz**2 - e * e
        root = np.sqrt(b * b - a * q)
        out = []
        for t in ((-b - root) / a, (-b + root) / a):
            at = P + t[..., None] * D
            ry, rz = at[..., 1] - cy, at[..., 2] - cz
            n = np.stack([np.full_like(X, -k), ry, rz], -1)
            n[..., 1:] /= np.maximum(1e-6, np.hypot(ry, rz))[..., None]
            n /= np.linalg.norm(n, axis=-1, keepdims=True)
            out.append((t, at, n, (at[..., 0] >= x0) & (at[..., 0] <= x1) & (n @ D < 0) & np.isfinite(t)))
        return out, (x0, r0), (x1, r1)

    def cap(x, r, way):
        """A tube's flat end at x (facing `way` along it): (t, where, hit)."""
        if way * D[0] >= -1e-6:
            return None
        t = (x - P[..., 0]) / D[0]
        at = P + t[..., None] * D
        return t, at, np.hypot(at[..., 1], at[..., 2]) <= r

    with np.errstate(all='ignore'):
        for x0, x1, r0, r1, what in TUBES:
            if only and what not in only:
                continue
            sides, lo, hi = tube(x0, x1, r0, r1)
            for t, at, n, ok in sides:
                if what == 'shield':
                    put(t, ok, tone(n, SHIELD))
                elif what == 'cells':
                    # in two rings of segments round the hub, a darker blue where turned from the light
                    ang = np.floor((np.arctan2(at[..., 2], at[..., 1]) + math.pi) / (2 * math.pi) * 10).astype(int)
                    ring = (np.hypot(at[..., 1], at[..., 2]) > 7.6).astype(int)
                    lit = (n @ M) @ LIGHT > -0.3
                    put(t, ok, np.where((((ang + ring) % 2 == 0) | ~lit)[..., None], np.array(PANEL, np.uint8), np.array(PANEL_LIT, np.uint8)))
                elif what == 'seal':
                    put(t, ok, np.array(GOLD, np.uint8))
                elif what in ('cruise', 'hub'):
                    put(t, ok, tone(n, (GREY, GREY, DARK)))
                else:
                    put(t, ok, tone(n, METAL))
            for (x, r), way in ((lo, -1), (hi, 1)):
                c = cap(x, r, way)
                if c is None:
                    continue
                t, at, hit = c
                rr = np.hypot(at[..., 1], at[..., 2])
                if False:
                    pass
                elif what == 'shield' and way > 0:
                    put(t, hit, np.array(TAN, np.uint8))
                else:
                    put(t, hit, np.array(GREY if way > 0 else DARK, np.uint8))
        if variant == 'firing':
            for r, a in THRUSTERS:
                cy, cz = r * math.cos(math.radians(a)), r * math.sin(math.radians(a))
                sides, _, _ = tube(PUFF_X[0], PUFF_X[1], 0.6, 2.0, cy, cz)
                for t, at, n, ok in sides:
                    i = np.clip(((PUFF_X[0] - at[..., 0]) / (PUFF_X[0] - PUFF_X[1]) * 3).astype(int), 0, 2)
                    put(t, ok, np.array(PUFF, np.uint8)[i])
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
    for (x, y), c in px.items():
        if c not in PUFF:
            for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if (x + i, y + j) not in px and 0 <= x + i < CELL and 0 <= y + j < CELL:
                    op[x + i, y + j] = (*OUT, 255)
    return im


def row(of):
    variant, pitch, *part = of
    return [down(view(axes(i * 360 / HEADINGS, pitch), variant, *part)) for i in range(HEADINGS)]


def sheet(rows, dest):
    out = Image.new('RGBA', (CELL * HEADINGS, CELL * len(rows)))
    with Pool(4) as pool:
        for j, frames in enumerate(pool.imap(row, rows)):
            for i, im in enumerate(frames):
                out.paste(im, (i * CELL, j * CELL))
    out.save(dest, optimize=True)
    return out


def preview(out, name):
    prev = Image.new('RGBA', (CELL * 16, out.height), (12, 14, 28, 255))
    for i in range(16):
        col = out.crop((2 * i * CELL, 0, (2 * i + 1) * CELL, out.height))
        prev.alpha_composite(col, (i * CELL, 0))
    prev.resize((prev.width * 3, prev.height * 3), Image.NEAREST).save(os.path.join(HERE, name))


def main():
    out = sheet([(v, p) for v in VARIANTS for p in PITCHES], DEST)
    preview(out, 'mars_flight_preview@3x.png')
    print(f'mars flight: cell {CELL}px, sheet {out.size} -> {os.path.relpath(DEST, ROOT)} ({os.path.getsize(DEST)} bytes)')
    out = sheet([('coasting', p, part) for part in PARTS for p in PITCHES], ENTRY_DEST)
    preview(out, 'mars_entry_preview@3x.png')
    print(f'mars entry: sheet {out.size} -> {os.path.relpath(ENTRY_DEST, ROOT)} ({os.path.getsize(ENTRY_DEST)} bytes)')


if __name__ == '__main__':
    main()

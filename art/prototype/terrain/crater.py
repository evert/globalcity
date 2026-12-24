#!/usr/bin/env python3
"""An asteroid (docs/asteroid.md): its crater on the map (assets/buildings/crater.png, 5x5 tiles) and the rock itself,
tumbling (assets/asteroid.png, FRAMES frames of ROCK px, for the space view and its fall). Both from a height field lit
from the north-west as the rest of the art, in the Micropolis colours and a few browns between.

    python3 art/prototype/terrain/crater.py [preview.png]
"""
import math
import random
import sys
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parents[3] / 'client/public/assets'
N = 80
DIRT = (0xCC, 0x7F, 0x66)
# from the shade to the light: scorched earth, the bare ground in the middle
EARTH = [(0x1A, 0x14, 0x12), (0x3F, 0x3F, 0x3F), (0x5C, 0x3C, 0x30), (0x7F, 0x4C, 0x3A), (0xA6, 0x63, 0x4E), DIRT, (0xE2, 0x9E, 0x82), (0xF2, 0xBE, 0xA2)]
ROCKS = [(0x1E, 0x1A, 0x1A), (0x3F, 0x3F, 0x3F), (0x5A, 0x52, 0x4C), (0x7F, 0x74, 0x6A), (0xA3, 0x96, 0x88), (0xBF, 0xB4, 0xA6), (0xDC, 0xD2, 0xC4)]
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]


def noise(seed):
    """Smooth 2D noise, -1..1."""
    r = random.Random(seed)
    g = [[r.uniform(-1, 1) for _ in range(64)] for _ in range(64)]

    def at(x, y):
        xi, yi = math.floor(x), math.floor(y)
        u, v = x - xi, y - yi
        u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        p = lambda a, b: g[b % 64][a % 64]
        return (p(xi, yi) * (1 - u) + p(xi + 1, yi) * u) * (1 - v) + (p(xi, yi + 1) * (1 - u) + p(xi + 1, yi + 1) * u) * v

    return at


def pick(ramp, v, x, y, dither=0.55):
    """The ramp's colour at v (0..1), dithered a little between two."""
    f = max(0, min(len(ramp) - 1.001, v * (len(ramp) - 1)))
    i = int(f)
    return ramp[i + 1] if (f - i - 0.5) * (1 / dither) + 0.5 > (BAYER[y % 4][x % 4] + 0.5) / 16 else ramp[i]


def crater():
    n1, n2, n3 = noise(5), noise(9), noise(21)
    cx, cy, R = 39.5, 39, 30
    S = R / 17.5  # (as deep for its size as a small one)

    def polar(x, y):
        dx, dy = x - cx, (y - cy) * 1.08
        a = math.atan2(dy, dx)
        wob = 1 + 0.06 * n1(3 * math.cos(a) + 20, 3 * math.sin(a) + 20) + 0.03 * n2(9 * math.cos(a) + 20, 9 * math.sin(a) + 20)
        return math.hypot(dx, dy) / (R * wob), a

    def height(x, y):
        d, _ = polar(x, y)
        if d < 1:
            h = S * (-8.5 * (1 - d ** 2.6) + 3.4 * d**8)
            h += S * 1.8 * math.exp(-((d / 0.17) ** 2))  # the little peak in the middle
            h += S * 0.35 * math.sin(d * 14) * (0.35 < d < 0.95)  # terraces down its wall
        else:
            h = S * 3.4 * math.exp(-(d - 1) * 5)
        return h + 0.55 * n1(x / 5, y / 5) + 0.3 * n2(x / 2.5, y / 2.5)

    im = Image.new('RGB', (N, N), DIRT)
    px = im.load()
    rnd = random.Random(3)
    for y in range(N):
        for x in range(N):
            d, a = polar(x, y)
            gx, gy = (height(x + 1, y) - height(x - 1, y)) / 2, (height(x, y + 1) - height(x, y - 1)) / 2
            lit = (gx * 0.62 + gy * 0.62 + 0.75) / math.sqrt(gx * gx + gy * gy + 1)
            # thrown out: rays, longer and shorter, thinning out to the bare ground
            ray = 1.24 + 0.16 * n3(6 * math.cos(a) + 30, 6 * math.sin(a) + 30) + 0.06 * n2(19 * math.cos(a) + 30, 19 * math.sin(a) + 30)
            if d > 1.12:
                k = (d - 1.12) / max(0.05, ray - 1.12)
                if k > 1:
                    continue
                if k > 0.25 and (BAYER[y % 4][x % 4] + 0.5) / 16 < k:
                    continue
                px[x, y] = EARTH[4] if k > 0.45 else pick(EARTH, 0.42 + 0.3 * (lit - 0.75), x, y)
                continue
            v = 0.62 + 0.75 * (lit - 0.75)
            if d < 0.97:
                v -= 0.2 * (1 - d**3)  # scorched towards the middle
            px[x, y] = pick(EARTH, v, x, y)
    # stones thrown about, each with its shadow
    for _ in range(34):
        a, r = rnd.uniform(0, 7), R * rnd.uniform(1.1, 1.3)
        x, y, s = int(cx + math.cos(a) * r), int(cy + math.sin(a) * r / 1.08), rnd.choice([1, 1, 2, 2, 3])
        if not (2 <= x < N - 5 and 2 <= y < N - 5):
            continue
        for j in range(s):
            for i in range(s):
                px[x + i + 1, y + j + 1] = EARTH[1]
        for j in range(s):
            for i in range(s):
                px[x + i, y + j] = ROCKS[4] if i + j == 0 else ROCKS[2]
    return im


FRAMES, ROCK = 12, 32


def rock():
    """A potato of a rock with a few craters, turning once in FRAMES frames about a leaning axis."""
    rnd = random.Random(11)
    unit = lambda v: [c / math.sqrt(sum(k * k for k in v)) for c in v]
    pits = [(unit([rnd.gauss(0, 1) for _ in range(3)]), rnd.uniform(0.25, 0.6)) for _ in range(11)]
    lumps = [(unit([rnd.gauss(0, 1) for _ in range(3)]), rnd.uniform(-0.12, 0.16)) for _ in range(12)]

    def radius(u):
        r = 1 + sum(k * max(0, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]) ** 5 for d, k in lumps)
        for d, w in pits:
            c = math.acos(max(-1, min(1, sum(a * b for a, b in zip(u, d))))) / w
            r += -0.13 * w * (1 - c * c) * 2 if c < 1 else 0.05 * w * math.exp(-(c - 1) * 6)
        return r / math.sqrt((u[0] / 1.0) ** 2 + (u[1] / 0.78) ** 2 + (u[2] / 0.72) ** 2)

    sheet = Image.new('RGBA', (ROCK * FRAMES, ROCK), (0, 0, 0, 0))
    px = sheet.load()
    tilt = 0.5
    for f in range(FRAMES):
        a = f / FRAMES * 2 * math.pi
        ca, sa, ct, st = math.cos(a), math.sin(a), math.cos(tilt), math.sin(tilt)

        def back(p):  # screen → rock
            x, y, z = p[0] * ct + p[1] * st, -p[0] * st + p[1] * ct, p[2]
            return [x * ca + z * sa, y, -x * sa + z * ca]

        def inside(p):
            q = back(p)
            l = math.sqrt(sum(c * c for c in q)) or 1e-9
            return l - radius([c / l for c in q])

        half = ROCK / 2
        scale = 1.24 / (half - 1.5)
        hit = {}
        for j in range(ROCK):
            for i in range(ROCK):
                x, y = (i + 0.5 - half) * scale, (j + 0.5 - half) * scale
                z = 1.4
                while z > -0.3 and inside([x, y, z]) > 0.004:
                    z -= max(0.01, inside([x, y, z]) * 0.45)
                if z > -0.3:
                    e = 0.03
                    p = [x, y, z]
                    g = [inside([p[k] + (e if k == m else 0) for k in range(3)]) - inside([p[k] - (e if k == m else 0) for k in range(3)]) for m in range(3)]
                    hit[i, j] = unit(g)
        for (i, j), n in hit.items():
            lit = max(0, n[0] * -0.55 + n[1] * -0.55 + n[2] * 0.63)
            c = pick(ROCKS, 0.1 + 0.9 * lit, i, j, 0.35)
            if any((i + dx, j + dy) not in hit for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                c = ROCKS[0] if lit < 0.5 else ROCKS[2]
            px[f * ROCK + i, j] = (*c, 255)
    return sheet


if __name__ == '__main__':
    c, r = crater(), rock()
    c.save(OUT / 'buildings/crater.png')
    r.save(OUT / 'asteroid.png')
    if len(sys.argv) > 1:
        p = Image.new('RGB', (1250, N * 12 + ROCK * 8 + 40), DIRT)
        p.paste(c.resize((N * 12, N * 12), 0), (20, 0))
        big = r.crop((0, 0, ROCK * 6, ROCK)).resize((ROCK * 24, ROCK * 4), 0)
        p.paste((8, 10, 20), (0, N * 12 + 20, p.width, p.height))
        p.paste(c, (1040, 60))
        p.paste(big, (20, N * 12 + 40), big)
        p.paste(r, (20, N * 12 + 40 + ROCK * 4 + 20), r)
        p.save(sys.argv[1])

"""Small craft modelled as solids and drawn in the buildings' oblique view (a unit up is one px up and one px right),
on the 14 Micropolis colours. Needs numpy (~/.cache/gc-art-venv/bin/python).

A part is (f, material): f(x, y, z) is negative inside it (x east, y south, z up, the ground at 0 under the craft's
middle); the material is four shades, lit to dark, or a function of (point, normal) that returns four shades or one
colour."""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from _rk import *  # noqa: F401,F403,E402

CREAM = (WHITE, WHITE, LIGHT, MID)
GREY = (LIGHT, LIGHT, MID, DARK)
DARKS = (MID, DARK, DARK, BLACK)
GLASS = (DARK, BLACK, BLACK, BLACK)
REDS = (RED, RED, RED, DARK)
LIGHT_DIR = np.array([-0.78, -0.42, 0.46])
TOP = 46                      # nothing is taller


def lathe(profile, mat, cx=0, cy=0):
    """A solid of revolution: profile [(z, r), ...]."""
    zs, rs = zip(*profile)

    def f(x, y, z):
        r = np.interp(z, zs, rs, left=-9, right=-9)
        return np.maximum(np.hypot(x - cx, y - cy) - r, np.maximum(zs[0] - z, z - zs[-1]))
    return f, mat


def rod(a, b, r, mat):
    a, b = np.array(a, float), np.array(b, float)

    def f(x, y, z):
        d = b - a
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / d.dot(d), 0, 1)
        return np.sqrt((x - a[0] - t * d[0]) ** 2 + (y - a[1] - t * d[1]) ** 2 + (z - a[2] - t * d[2]) ** 2) - r
    return f, mat


def ball(c, r, mat):
    return (lambda x, y, z: np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - r), mat


def box(half_w, half_d, z0, z1, mat, cut=0):
    """An upright box round the middle, its corners cut off by `cut`."""
    def f(x, y, z):
        a, b = np.abs(x), np.abs(y)
        return np.maximum.reduce([a - half_w, b - half_d, z0 - z, z - z1, (a + b - half_w - half_d + cut) * 0.707])
    return f, mat


def legs(foot, hip, zhip, r=1.05):
    """Four legs, N E S W: the west and south ones stand either side of the engine, clear of its exhaust."""
    out = []
    for sx, sy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        out.append(rod((sx * foot, sy * foot, 1), (sx * hip, sy * hip, zhip), r, GREY))
        out.append(lathe([(0, 2.4), (1, 2.4)], GREY, sx * foot, sy * foot))
    return out


def angle(p):
    """Round the craft from the west (0) by the south (90)."""
    return math.degrees(math.atan2(p[1], -p[0]))


def render(parts, size, base):
    """(the picture on KEY, {(x, y): height} of its px, the px of GLASS)."""
    W, H = size
    sx, sy = np.meshgrid(np.arange(W) - base[0], np.arange(H) - base[1])
    hit, hz = np.full((H, W), -1), np.zeros((H, W))
    for z in np.arange(TOP, -0.01, -0.25):
        for i, (f, _) in enumerate(parts):
            m = (hit < 0) & (f(sx - z, sy + z, np.full_like(sx, z, float)) <= 0)
            hit[m], hz[m] = i, z
    im = new(W, H)
    heights, glass = {}, set()
    for y in range(H):
        for x in range(W):
            if hit[y, x] < 0:
                continue
            z = hz[y, x]
            p = np.array([x - base[0] - z, y - base[1] + z, z], float)
            f, c = parts[hit[y, x]]
            n = np.array([f(*(p + d)) - f(*(p - d)) for d in np.eye(3) * 0.4], float)
            n /= np.linalg.norm(n) + 1e-9
            if callable(c):
                c = c(p, n)
            if c is GLASS:
                glass.add((x, y))
            if isinstance(c[0], tuple):
                v = n.dot(LIGHT_DIR)
                c = c[0] if v > .55 else c[1] if v > .12 else c[2] if v > -.4 else c[3]
            im.putpixel((x, y), c)
            heights[(x, y)] = z
    # a dark edge on the shaded (south east) side
    for (x, y) in [q for q, z in heights.items() if z > 6]:
        if (x + 1, y) not in heights and (x, y + 1) not in heights and im.getpixel((x, y)) in (MID, LIGHT):
            im.putpixel((x, y), DARK)
    return im, heights, glass


def shadow(parts, size, base):
    """The px of its shadow on the ground, falling east."""
    W, H = size
    gx, gy = np.meshgrid(np.arange(W) - base[0], np.arange(H) - base[1])
    s = np.zeros((H, W), bool)
    for z in np.arange(0, TOP, 0.5):
        for f, _ in parts:
            s |= f(gx - z * 0.55 - 1, gy - 1, np.full_like(gx, z, float)) <= 0
    return {(int(x), int(y)) for y, x in zip(*np.nonzero(s))}

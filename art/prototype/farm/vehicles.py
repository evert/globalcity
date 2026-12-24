"""The farm's vehicles in the game's eight headings (0 north, clockwise: client/src/sprites.ts dirFrame), 32x32 frames.
Small ones, so they stand upright, seen slightly from above; small models turned to each heading.

  rows: tractor; tractor with seed drill; tractor with harvester; truck, empty; truck, loaded

  python3 art/prototype/farm/vehicles.py   -> client/public/assets/farm/vehicles.png
"""
import math
import os
from PIL import Image
from farmpal import *  # noqa

F = 32
RED2, BODY = rgb(0x9c2418), rgb(0xe0341c)
GREEN, GREEN2 = rgb(0x1c8c3c), rgb(0x0e5c26)
STEELBLUE = rgb(0x4068c0)
YEL, YEL2 = rgb(0xf0c020), rgb(0xb08414)
DARKER = {BODY: RED2, W: LG, LG: GR, GR: DK, DK: K, K: K, GREEN: GREEN2, YEL: YEL2, GOLD: GOLDDK, WATER: rgb(0x34448c), STRAW: STRAWDK, YELLOW: YEL2, BLUE: rgb(0x000090), RED: RED2, STEELBLUE: rgb(0x284088)}


def wheel(u, v, z, at, r, v0, v1, hub=YEL):
    if v0 <= abs(v) <= v1 and (u - at) ** 2 + (z - r) ** 2 <= r * r + 0.3:
        return hub if (u - at) ** 2 + (z - r) ** 2 <= 1.0 and abs(v) > v1 - 1.2 else K if z < 2 * r - 0.8 else DK
    return None


def tractor(u, v, z):
    q = wheel(u, v, z, -3, 3, 2.2, 4.2) or wheel(u, v, z, 4.2, 1.7, 1.8, 3.3)
    if q:
        return q
    if -0.5 <= u <= 6 and abs(v) <= 1.7 and 2 <= z <= 5:
        return DK if u > 5.2 and z < 5 else BODY
    if abs(u - 3) < 0.6 and abs(v) < 0.6 and 5 < z <= 8:
        return K
    if -5 <= u < -0.5 and abs(v) <= 2.2 and 2 <= z <= 9:
        return W if z >= 9 else (WATER if z >= 6 else BODY)
    return None


def drill(u, v, z):
    if -1.5 <= u <= 3 and abs(v) < 0.8 and z == 2:
        return DK
    if abs(v) > 7:
        return None
    if -4 <= u < -1.5 and 2 <= z <= 4:
        return STEELBLUE if z < 4 else GOLD if abs(v) < 6 and u > -3.4 and u < -2 else STEELBLUE
    if -5.5 <= u < -4 and z <= 1:
        return DK if int(v + 20) % 2 else GR
    return wheel(u, v, z, -2.7, 1.5, 6, 7.2)


def harvester(u, v, z):
    if 2 <= u <= 5 and abs(v) < 0.8 and z == 2:
        return DK
    if 0.5 <= u < 2.5 and abs(v) <= 7 and z <= 2:  # the cutter
        return YEL if z == 2 else DK if int(v + 20) % 2 else LG
    if -7 <= u < 0.5 and abs(v) <= 3.4 and 1 <= z <= 6:  # the grain tank, its load showing
        return GOLD if z == 6 and abs(v) < 2.6 and -6 < u < -0.5 else GREEN
    return wheel(u, v, z, -4, 2, 3.4, 4.6, hub=LG)


def train(tail, back, ahead):
    return lambda u, v, z: tractor(u - ahead, v, z) or tail(u + back, v, z)


def truck(full):
    def m(u, v, z):
        q = wheel(u, v, z, -3.6, 1.5, 1.8, 3.2, LG) or wheel(u, v, z, 3.8, 1.5, 1.8, 3.2, LG)
        if q:
            return q
        if abs(v) > 2.9:
            return None
        if 1.5 <= u <= 6 and 2 <= z <= 7:  # bonnet and cab
            if u > 4.4:
                return BLUE if z <= 4 else None
            return BLUE if z == 7 or z < 5 else LG if u > 3.6 or abs(v) > 2 else BLUE
        if -6.5 <= u < 1.2 and 2 <= z <= 5:
            wall = abs(v) > 2 or u < -5.6 or u > 0.3
            if full and z == 5 and not wall:
                return GOLD
            return LG if wall else GR if z <= 3 else (GOLD if full else None)
        return None
    return m


def render(model, heading, top=10):
    im = Image.new('RGBA', (F, F))
    a = heading * math.pi / 4
    fx, fy = math.sin(a), -math.cos(a)
    px = im.load()
    ground = set()
    for y in range(F):
        for x in range(F):
            for z in range(top, -1, -1):
                X, Y = x + 0.5 - F / 2, y + 0.5 - F / 2 - 1 + z * 0.75
                u, v = X * fx + Y * fy, -X * fy + Y * fx
                c = model(u, v, z)
                if c is None:
                    continue
                if model(u, v, z + 1) is not None:
                    c = DARKER.get(c, c)  # a side
                px[x, y] = c + (255,)
                break
            X, Y = x + 0.5 - F / 2, y + 0.5 - F / 2 - 1
            for s in (1, 2):
                xx, yy = X - s, Y
                if model(xx * fx + yy * fy, -xx * fy + yy * fx, s) is not None:
                    ground.add((x, y))
    for (x, y) in ground:
        if px[x, y][3] == 0:
            px[x, y] = (0, 0, 0, 90)
    return im


MODELS = [tractor, train(drill, 6, 4), train(harvester, 7, 5.5), truck(False), truck(True)]


def main():
    sheet = Image.new('RGBA', (8 * F, len(MODELS) * F))
    for r, m in enumerate(MODELS):
        for i in range(8):
            sheet.paste(render(m, i), (i * F, r * F))
    sheet.save(os.path.join(OUT, 'vehicles.png'), optimize=True)


if __name__ == '__main__':
    main()

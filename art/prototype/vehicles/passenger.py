"""The passenger train between Grand Centrals (client/src/passengertrain.ts), in eight headings: a driving car, a coach,
and the driving car at the other end. Voxel models, as the freight train's (trade.py).

  python3 art/prototype/vehicles/passenger.py   -> client/public/assets/vehicles/passenger.png (a row of eight headings
      each: driving car, coach, tail), and passenger_preview.png here
"""
import os
from PIL import Image
from trade import render, shade, K, DK, GR, LG, W, YEL, HERE

OUT = os.path.join(HERE, '../../../client/public/assets/vehicles/passenger.png')
ROOF = (42, 84, 140)
CREAM = (232, 220, 184)


GLASS = (36, 44, 60)


def body(u, v, z):
    """A car's side: a skirt, then cream with a row of windows."""
    if z == 0:
        return DK
    if z in (2, 3):
        return GLASS if int(u + 40) % 4 in (1, 2) else CREAM
    return CREAM


def coach(u, v, z):
    if abs(u) > 10 or abs(v) > 3 or not 0 <= z <= 5:
        return None
    if abs(u) > 9.3:  # the gangway
        return DK if z <= 3 and abs(v) < 2 else None
    if z == 5:  # a rounded roof, a light band down its middle
        if abs(v) > 2.2:
            return None
        return LG if abs(v) < 0.9 and int(u + 40) % 6 not in (0, 1) else ROOF
    return body(u, v, z)


def cab(u, v, z):
    if abs(v) > 3 or not 0 <= z <= 5 or u < -10 or u > 10:
        return None
    if u < -9.3:
        return DK if z <= 3 and abs(v) < 2 else None
    # the nose: down in steps to the front, its sides drawn in
    if u > 4 and z > 5 - (u - 4) * 0.55:
        return None
    if u > 7 and abs(v) > 3 - (u - 7) * 0.45:
        return None
    if u > 4 and z >= 1:
        if 5.2 < u <= 7.4 and z >= 3:
            return K  # the windscreen
        return YEL if u > 7.4 else ROOF if z > 1 else CREAM
    if z == 5:
        return None if abs(v) > 2.2 else LG if abs(v) < 0.9 and int(u + 40) % 6 not in (0, 1) else ROOF
    return body(u, v, z)


def tail(u, v, z):
    return cab(-u, -v, z)


S = 32
sheet = Image.new('RGBA', (S * 8, S * 3))
for r, m in enumerate((cab, coach, tail)):
    for h in range(8):
        sheet.paste(render(m, S, h, 6, 0.9, 0.8), (h * S, r * S))
sheet.save(OUT)

if __name__ == '__main__':
    # on the track, beside the other two trains
    A = os.path.join(HERE, '../../../client/public/assets')
    tiles = Image.open(os.path.join(A, 'micropolis/tiles.png')).convert('RGBA')
    white = Image.open(os.path.join(A, 'micropolis/sprites.png')).convert('RGBA')
    trade = Image.open(os.path.join(A, 'vehicles/trade.png')).convert('RGBA')
    T = 16
    tile = lambda k: tiles.crop((k % 16 * T, k // 16 * T, k % 16 * T + T, k // 16 * T + T))
    prev = Image.new('RGBA', (300, 200))
    for y in range(0, 200, T):
        for x in range(0, 300, T):
            prev.paste(tile(0), (x, y))
    for row, (img, rows) in enumerate(((sheet, (2, 1, 1, 1, 0)), (trade, (2, 1, 2, 1, 0)), (white, None))):
        for x in range(0, 176, T):
            prev.paste(tile(226), (x, row * 32 + 8))
        for i, q in enumerate(rows or (0,)):
            c = img.crop((2 * S, q * S, 3 * S, q * S + S)) if rows else white.crop((S, 0, 2 * S, S))
            prev.alpha_composite(c, (8 + round(i * 20.8), row * 32 + 8 + (3 if rows else 0) - 8))
    # slanting down, slanting up, and north to south
    for n in range(7):
        for dx, k in ((0, 1600 + 2 * 3 + 2), (1, 1600 + 2)):
            prev.paste(tile(k), (176 + (n + 0) * T + 0 * dx, (n + dx) * T + 0) if dx == 0 else (176 + n * T, (n + 1) * T))
    for i, q in enumerate((2, 1, 1, 1, 0)):
        d = i * 20.8 / 2 ** 0.5
        prev.alpha_composite(sheet.crop((3 * S, q * S, 4 * S, q * S + S)), (round(176 + 24 + d - 16), round(24 + 8 + d - 16 + 3)))
    for h in range(8):
        for q in range(3):
            prev.alpha_composite(sheet.crop((h * S, q * S, h * S + S, q * S + S)), (h * 22 - 4, 104 + q * 30))
    prev.resize((1200, 800), 0).save(os.path.join(HERE, 'passenger_preview.png'))

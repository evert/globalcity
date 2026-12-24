"""The goods market's freight train and container ship (client/src/tradecraft.ts), in eight headings each.

Small voxel models turned to each heading and seen as the Micropolis train and ship are: the roof, and the side to the
south and west under it. Rendered here rather than drawn so that every heading is the same vehicle.

  python3 art/prototype/vehicles/trade.py   -> client/public/assets/vehicles/trade.png, and trade_preview.png here
"""
import math
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../../client/public/assets/vehicles/trade.png')

# the Micropolis colours, and a shade for each on the walls
K = (0, 0, 0)
DK = (63, 63, 63)
GR = (127, 127, 127)
LG = (191, 191, 191)
W = (255, 255, 255)
RED = (191, 63, 46)
ORANGE = (230, 126, 34)
YEL = (255, 230, 102)
BLUE = (62, 110, 190)
TEAL = (56, 142, 142)
GREEN = (63, 127, 63)
TAN = (204, 127, 102)
NAVY = (34, 46, 78)


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


# ---- the models: voxel(u, v, z) -> colour or None. u forward, v to the right, z up; (0, 0) the middle ----
def loco(u, v, z):
    if abs(u) > 10 or abs(v) > 2.5 or z < 0 or z > 4:
        return None
    if z == 0:
        return DK
    if abs(u) > 9 and z >= 3:
        return None
    if u > 9:
        return YEL
    if 4 <= u <= 8:  # the cab: a roof over dark windows
        return LG if z == 4 else (K if z == 3 else ORANGE)
    if z == 4:
        return GR if abs(v) < 1.6 and int(u + 20) % 4 == 0 and u < 3 else None if abs(v) > 1.6 else ORANGE
    return W if z == 1 else ORANGE


def wagon(a, b):
    def m(u, v, z):
        if abs(u) > 10 or abs(v) > 2.5 or z < 0 or z > 4:
            return None
        if z == 0:
            return DK
        if abs(u) < 0.6 or abs(u) > 9.4:
            return None  # the gap between its two containers
        c = a if u > 0 else b
        if z == 4 and int(u + 20) % 3 == 0:
            return shade(c, 0.84)  # the ribs of a container's roof
        return c

    return m


def coils(u, v, z):
    """A flat wagon with four coils of steel, lying across it."""
    if abs(u) > 10 or abs(v) > 2.5 or z < 0 or z > 4:
        return None
    if z == 0:
        return DK
    if z == 1:
        return GR
    if abs(u) > 9.2 or abs(v) > 2.1:
        return None
    w = (u + 9.2) % 4.6 - 2.3  # along the wagon, from the middle of its coil
    if abs(w) > (1.9 if z < 4 else 1.2):
        return None
    return K if abs(v) > 1.6 and abs(w) < 0.7 and z == 3 else (222, 228, 236) if z == 4 else (150, 160, 176)


GLASS, GLASS_TOP, TIMBER = (120, 190, 196), (206, 240, 240), (150, 108, 70)


def panes(u, v, z):
    """A flat wagon with two timber racks of glass, the panes on edge along it."""
    if abs(u) > 10 or abs(v) > 2.5 or z < 0 or z > 4:
        return None
    if z == 0:
        return DK
    if z == 1:
        return GR
    if abs(u) < 0.8 or abs(u) > 9.2 or abs(v) > 1.9:
        return None
    if abs(u) > 8.2 or abs(u) < 1.8:
        return TIMBER  # the racks' ends
    return (GLASS if int(v + 9) % 2 else GLASS_TOP) if z == 4 else GLASS


STACKS = [RED, BLUE, ORANGE, TEAL, LG, GREEN, TAN, BLUE, RED, LG, TEAL, ORANGE]


def ship(u, v, z):
    L = 32
    if abs(u) > L or z < 0:
        return None
    # the hull: long straight sides, a pointed bow that leans out over the water, a flat stern
    half = 5.0
    bow = 19 + z  # where the sides start to close in: lower down, sooner
    if u > bow:
        half = 5.0 * (1 - ((u - bow) / (L - 3 + z - bow)) ** 1.35) if u < L - 3 + z else -1
    if z <= 3:
        if abs(v) > half:
            return None
        return RED if z == 0 else NAVY if z < 3 else (TAN if abs(v) < half - 1 else NAVY)
    # the bridge, across the stern: a row of windows under its roof; the funnel behind it
    if -25 <= u <= -20 and abs(v) <= 4.8:
        if z > 11:
            return None
        if z == 11:
            return LG if abs(v) < 2 and -24 < u < -21 else W
        return K if z in (9, 10) and int(v + 20) % 3 else W
    if -29 <= u < -25 and abs(v) <= 1.8:
        return (RED if z in (9, 10) else NAVY) if z <= 12 else None
    # the containers: bays of three across, two or three high
    if -18 <= u <= 20 and abs(v) <= 4.6:
        bay = int((u + 18) // 6.4)
        if (u + 18) % 6.4 > 5.6:
            return None
        row = 0 if v < -1.5 else 1 if v <= 1.5 else 2
        high = [3, 3, 2, 3, 3, 2][min(bay, 5)] - (1 if (bay * 3 + row) % 5 == 1 else 0)
        tier = int((z - 4) // 2)
        if tier >= high:
            return None
        c = STACKS[(bay * 5 + row * 3 + tier * 7) % len(STACKS)]
        return shade(c, 0.88) if (z - 4) % 2 == 0 else c
    return None


def render(model, size, heading, top, west=0.72, south=0.55):
    """The model turned to `heading` (0 north, clockwise by 45 degrees), in a size x size frame. `west`, `south`: how
    light its walls on those sides are."""
    im = Image.new('RGBA', (size, size))
    a = heading * math.pi / 4
    fx, fy = math.sin(a), -math.cos(a)
    lift = 0.5  # a unit up moves a point this far to the right, and one pixel up
    for py in range(size):
        for px in range(size):
            for z in range(top, -1, -1):
                x = px + 0.5 - size / 2 - z * lift
                y = py + 0.5 - size / 2 + z
                u, v = x * fx + y * fy, -x * fy + y * fx
                c = model(u, v, z)
                if c is None:
                    continue
                if model(u, v, z + 1) is not None:
                    # a wall: the one to the west lighter than the one to the south
                    to_south = model(u + fy, v + fx, z) is None
                    c = shade(c, south if to_south else west)
                im.putpixel((px, py), c + (255,))
                break
    return im


def main():
    TRAIN, SHIP = 32, 88
    rows = [(loco, TRAIN, 5), (wagon(BLUE, RED), TRAIN, 5), (wagon(TEAL, LG), TRAIN, 5), (ship, SHIP, 13), (coils, TRAIN, 5), (panes, TRAIN, 5)]
    sheet = Image.new('RGBA', (SHIP * 8, TRAIN * 5 + SHIP))
    y = 0
    for model, size, top in rows:
        for h in range(8):
            im = render(model, size, h, top)
            sheet.paste(im, (h * size, y))
        y += size
    sheet.save(OUT)

    S = 4
    old = Image.open(os.path.join(HERE, '../../../client/public/assets/micropolis/sprites.png')).convert('RGBA')
    prev = Image.new('RGBA', (SHIP * 8, sheet.height + 48), (92, 140, 70, 255))
    prev.paste((58, 86, 170, 255), (0, TRAIN * 3, SHIP * 8, prev.height))
    prev.alpha_composite(sheet)
    for i in range(4):
        prev.alpha_composite(old.crop((i * 32, 0, i * 32 + 32, 32)), (270 + i * 34, 4))
    for i in range(8):
        prev.alpha_composite(old.crop((i * 48, 112, i * 48 + 48, 160)), (i * SHIP + 16, sheet.height))
    prev.resize((prev.width * S, prev.height * S), 0).save(os.path.join(HERE, 'trade_preview.png'))


if __name__ == '__main__':
    main()

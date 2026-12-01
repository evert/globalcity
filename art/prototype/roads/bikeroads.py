"""Roads with bike lanes for the tile sheet (shared/src/tiles.ts BIKE_GREEN_BASE, BIKE_ORANGE_BASE, BIKE_BLUE_BASE).

Each road set mirrors Micropolis' road kinds 64..206: the 16 pieces, then 4 frames of light and 4 of heavy traffic,
16 tiles apart. Every shape is drawn from one cross-section (the design test's round 3, bikelanes.py), edge to edge:

  grey kerb, 2 px bike lane, white line, 3 px road, dashed middle line, 3 px road, white line, 2 px lane, grey kerb,
  black shadow (bottom of a horizontal road, left of a vertical one, as Micropolis' roads)

Junctions carry the bike lanes through in solid colour; a T's side road joins through the main road's kerb. Curves
bend the cross-section round the inner corner. The traffic tiles are the plain shapes with the cars of Micropolis' own
traffic tiles on top (the pixels where a traffic tile differs from its plain road), moved 1 px into the 3 px car lanes
on straight roads. Bridges never get bike lanes: their slots hold the plain originals.

  python3 bikeroads.py  ->  bike_green.png, bike_orange.png, bike_blue.png (16 tiles a row, tile k = kind base + k)
                            and _bikeroads_preview.png
"""
import math, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, '..', '..', 'sheet', 'micropolis-tiles-original.png')

h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, ASPH, BLACK, WHITE, MID = h(0xcc7f66), h(0x3f3f3f), h(0x000000), h(0xffffff), h(0x7f7f7f)
LANES = {'green': h(0x007f00), 'orange': h(0xff7f00), 'blue': h(0x0000e6)}

SEC = 'GbbwaaacaaawbbGk'  # across a horizontal road from the top (a vertical one: from the right)
BAND = set('bwac')  # the carriageway between the kerbs


def colour(cls, along, lane):
    if cls == 'G': return MID
    if cls == 'k': return BLACK
    if cls == 'b': return lane
    if cls == 'w': return WHITE
    if cls == 'a': return ASPH
    if cls == 'c': return WHITE if along % 8 in (2, 3, 4, 5) else ASPH  # Micropolis' 4-on 4-off dash
    if cls == 'd': return DIRT
    raise ValueError(cls)


# arms of each piece (N, E, S, W), from shared/src/tiles.ts ROAD_TABLE
ARMS = {2: 'EW', 3: 'NS', 4: 'NE', 5: 'ES', 6: 'SW', 7: 'NW', 8: 'NEW', 9: 'NES', 10: 'ESW', 11: 'NSW', 12: 'NESW', 13: 'EW', 14: 'NS'}
# where a curve's cross-section bends round (the inner corner; see the module notes in the commit)
CURVE_CENTRE = {'NE': (16, 0), 'NW': (1, 0), 'ES': (16, 15), 'SW': (1, 15)}


def h_cls(y):
    return SEC[y]


def v_cls(x):
    return SEC[15 - x]


def straight_or_junction(arms, x, y):
    """Class of pixel (x, y) of a straight road, T or crossing with these arms."""
    has_h = 'E' in arms or 'W' in arms
    has_v = 'N' in arms or 'S' in arms
    # where each road is: a through road everywhere; a T's side road from the main road's far edge out to its arm
    h_here = has_h and (('E' in arms and 'W' in arms) or ('E' in arms and x >= 2) or ('W' in arms and x <= 14))
    v_here = has_v and (('N' in arms and 'S' in arms) or ('S' in arms and y >= 1) or ('N' in arms and y <= 13))
    hc = h_cls(y) if h_here else None
    vc = v_cls(x) if v_here else None
    if hc and vc:
        hb, vb = hc in BAND, vc in BAND
        if hb and vb:  # the junction box: lanes through in solid colour, no lines
            return ('b', 0) if hc == 'b' or vc == 'b' else ('a', 0)
        if hb:  # the horizontal carriageway through the vertical road's kerb: cut
            return (hc, x) if hc not in 'cw' else ('a', 0)
        if vb:
            return (vc, y) if vc not in 'cw' else ('a', 0)
        order = 'bkGd'  # (a road's shadow carries on past the other road's kerb)
        return (min(hc, vc, key=order.index), 0)
    if hc: return (hc, x)
    if vc: return (vc, y)
    return ('d', 0)


def curve(arms, x, y):
    cx, cy = CURVE_CENTRE[arms]
    dx, dy = x + 0.5 - cx, y + 0.5 - cy
    r = math.hypot(dx, dy)
    if r >= 16: return ('d', 0)
    i = int(r)
    along = int(math.atan2(abs(dy), abs(dx)) * max(r, 1))
    return (SEC[i], along)


def plain_tile(piece, lane):
    arms = ARMS[piece]
    im = Image.new('RGB', (16, 16))
    for y in range(16):
        for x in range(16):
            cls, along = curve(arms, x, y) if arms in CURVE_CENTRE else straight_or_junction(arms, x, y)
            im.putpixel((x, y), colour(cls, along, lane))
    return im


def tile(sheet, tid):
    return sheet.crop(((tid % 16) * 16, (tid // 16) * 16, (tid % 16) * 16 + 16, (tid // 16) * 16 + 16))


def overlay(base, src, plain, shift):
    """The pixels where `src` differs from `plain` (cars, a power line) drawn on `base`; `shift`: 'h' or 'v' moves
    them 1 px into the 3 px car lanes of a straight road."""
    im = base.copy()
    for y in range(16):
        for x in range(16):
            c = src.getpixel((x, y))
            if c == plain.getpixel((x, y)): continue
            tx, ty = x, y
            if shift == 'h': ty += 1 if y < 7 else -1
            elif shift == 'v': tx += -1 if x > 8 else 1
            if 0 <= tx < 16 and 0 <= ty < 16: im.putpixel((tx, ty), c)
    return im


def road_set(sheet, lane):
    """The 143 kinds of one road set, in Micropolis' order (64..206)."""
    out = {}
    plain = {}
    for piece in range(16):
        if piece in ARMS:
            t = plain_tile(piece, lane)
            if piece in (13, 14):  # a road with a power line across: the line from Micropolis' own tile
                t = overlay(t, tile(sheet, 64 + piece), tile(sheet, 66 if piece == 13 else 67), None)
            plain[piece] = t
        else:
            plain[piece] = tile(sheet, 64 + piece)  # bridges, BRWH: never with bike lanes
        out[64 + piece] = plain[piece]
    for level_base in (80, 144):
        for f in range(4):
            for piece in range(16):
                tid = level_base + 16 * f + piece
                if tid > 206: continue
                if piece not in ARMS:
                    out[tid] = tile(sheet, tid)
                    continue
                shift = 'h' if piece in (2, 13) else 'v' if piece in (3, 14) else None
                out[tid] = overlay(plain[piece], tile(sheet, tid), tile(sheet, 64 + piece), shift)
    return out


if __name__ == '__main__':
    sheet = Image.open(SHEET).convert('RGB')
    preview = Image.new('RGB', (16 * 18 + 2, 3 * 3 * 18 + 2), (0x1e, 0x1e, 0x28))
    for n, (name, lane) in enumerate(LANES.items()):
        kinds = road_set(sheet, lane)
        img = Image.new('RGB', (16 * 16, 9 * 16), (0, 0, 0))
        for tid, t in kinds.items():
            k = tid - 64
            img.paste(t, ((k % 16) * 16, (k // 16) * 16))
        img.save(os.path.join(HERE, f'bike_{name}.png'))
        for r, base in enumerate((64, 80, 144)):
            for piece in range(16):
                if base + piece in kinds: preview.paste(kinds[base + piece], (1 + piece * 18, 1 + (n * 3 + r) * 18))
    preview.resize((preview.width * 4, preview.height * 4), Image.NEAREST).save(os.path.join(HERE, '_bikeroads_preview.png'))
    print('wrote', ', '.join(f'bike_{n}.png' for n in LANES))

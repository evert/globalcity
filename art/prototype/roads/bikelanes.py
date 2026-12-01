"""Design test: roads with bike lanes, in the Micropolis road style (16x16 tiles, flat top-down like the originals).

A road tile is a cross-section across the road: the original has 11 px of asphalt (rows 2-12 of a horizontal road,
columns 3-13 of a vertical one) with a dashed white centre line and a black kerb on one side. Each variant is a
different cross-section; the straight tiles and the crossing are drawn from it, so they always join up.

  python3 bikelanes.py   ->  _tiles.png (every variant's tiles, 5x) and _scene_<variant>.png (a town block, 3x)
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, '..', '..', 'sheet', 'micropolis-tiles-original.png')

h = lambda v: ((v >> 16) & 255, (v >> 8) & 255, v & 255)
DIRT, ASPH, BLACK, WHITE, LIGHT, MID = h(0xcc7f66), h(0x3f3f3f), h(0x000000), h(0xffffff), h(0xbfbfbf), h(0x7f7f7f)
FOREST, GREEN, RED, ORANGE = h(0x007f00), h(0x00e600), h(0xff0000), h(0xff7f00)

# Cross-section classes, from the top of a horizontal road (left of a vertical one):
#   d ground   k kerb shadow   a asphalt   c centre dash   w white line   b bike lane   r red bike lane
#   L kerb stone (raised, light)   t cycle track (off the road, behind a kerb)
VARIANTS = {
    # name: (16 classes, title)
    'original': ('dd' + 'aaaaacaaaaa' + 'kdd', 'Today'),
    'painted': ('dd' + 'bbwaacaawbb' + 'kdd', 'Painted lanes (green)'),
    'dutch': ('dd' + 'rrwaacaawrr' + 'kdd', 'Painted lanes (red, Dutch)'),
    'buffered': ('dd' + 'bwwaacaawwb' + 'kdd', 'Buffered lanes'),
    'protected': ('d' + 'ttL' + 'aaacaaaa' + 'Lttd', 'Cycle tracks behind a kerb'),
    # round 2: kerb, 2 px lane, white line, 2 px road, dashed middle, 2 px road, white line, 2 px lane, kerb, shadow
    'green': ('dGbbwaacaawbbGkd', 'Green lanes, grey kerb'),
    'orange': ('dGoowaacaawooGkd', 'Orange lanes, grey kerb'),
    'green_light': ('dLbbwaacaawbbLkd', 'Green lanes, light kerb'),
    'orange_light': ('dLoowaacaawooLkd', 'Orange lanes, light kerb'),
    # round 3: no ground (city roads): the two spare pixels widen the car lanes to 3 px, which today's cars fill
    'green3': ('GbbwaaacaaawbbGk', 'Green lanes, edge to edge'),
    'orange3': ('GoowaaacaaawooGk', 'Orange lanes, edge to edge'),
}
ROUND2 = ['green', 'orange', 'green_light', 'orange_light']
ROUND3 = ['green3', 'orange3']
BAND = set('acwbro')  # the roadway (what a crossing road paves over)


def colour(cls: str, x: int, y: int, along: int) -> tuple:
    """A pixel of class `cls` at (x, y); `along` is the position along the road (for dashes)."""
    if cls == 'd': return DIRT
    if cls == 'k': return BLACK
    if cls == 'a': return ASPH
    if cls == 'c': return WHITE if along % 8 in (2, 3, 4, 5) else ASPH  # the original's 4-on 4-off dash
    if cls == 'w': return WHITE
    if cls == 'b': return FOREST
    if cls == 'r': return RED if (x + y) % 2 else ASPH  # red dithered into the asphalt: a dark brick red
    if cls == 'L': return LIGHT
    if cls == 'G': return MID  # a grey kerb
    if cls == 'o': return ORANGE
    if cls == 't': return RED if (x + y) % 2 else MID  # a red track, lighter than the road
    raise ValueError(cls)


def straight(v: str, vertical: bool) -> Image.Image:
    sec = VARIANTS[v][0]
    im = Image.new('RGB', (16, 16))
    for y in range(16):
        for x in range(16):
            across, along = (x, y) if vertical else (y, x)
            # a vertical road has its kerb shadow on the left: the section mirrored (as the originals)
            cls = sec[15 - across] if vertical else sec[across]
            im.putpixel((x, y), colour(cls, x, y, along))
    return im


def crossing(v: str) -> Image.Image:
    """Both roads at once. Where the roadways overlap: asphalt, with each road's bike lanes carried across dashed
    (no white lines or centre dashes in the junction). Where one roadway runs through the other road's edge: that
    roadway as it is (the other's kerb cut away), and a cycle track crossing it dashed. Elsewhere tracks, kerbs and
    ground (a track wins over a kerb, a kerb over ground)."""
    sec = VARIANTS[v][0]
    im = Image.new('RGB', (16, 16))
    lanes = set('brto')
    dashed = lambda cls, x, y, along: colour(cls, x, y, 0) if (along // 2) % 2 == 0 else ASPH
    for y in range(16):
        for x in range(16):
            hc, vc = sec[y], sec[15 - x]
            hb, vb = hc in BAND, vc in BAND
            if hb and vb:
                c = dashed(hc, x, y, x) if hc in lanes else dashed(vc, x, y, y) if vc in lanes else ASPH
            elif hb:  # (the short stubs of road at the junction's edge: no centre dash or white line)
                c = dashed(vc, x, y, y) if vc == 't' else ASPH if hc in 'cw' else colour(hc, x, y, x)
            elif vb:
                c = dashed(hc, x, y, x) if hc == 't' else ASPH if vc in 'cw' else colour(vc, x, y, y)
            else:
                order = 'trboLGkd'
                c = colour(min(hc, vc, key=order.index), x, y, 0)
            im.putpixel((x, y), c)
    return im


def sheet_tile(sheet: Image.Image, tid: int) -> Image.Image:
    x, y = (tid % 16) * 16, (tid // 16) * 16
    return sheet.crop((x, y, x + 16, y + 16))


def scene(v: str, sheet: Image.Image, tiles: tuple | None = None) -> Image.Image:
    """A town block: roads on rows 1 and 5 and columns 1, 5 and 9, crossings where they meet, buildings and parks
    from the original sheet in the blocks between."""
    W, H = 11, 7
    im = Image.new('RGB', (W * 16, H * 16), DIRT)
    hs, vs, cr = tiles or (straight(v, False), straight(v, True), crossing(v))
    rows, cols = {1, 5}, {1, 5, 9}
    for ty in range(H):
        for tx in range(W):
            t = None
            if ty in rows and tx in cols: t = cr
            elif ty in rows: t = hs
            elif tx in cols: t = vs
            elif ty in (0, 6): t = sheet_tile(sheet, 37 if (tx * 7 + ty) % 3 else 40)
            if t: im.paste(t, (tx * 16, ty * 16))
    # 3x3 buildings in the blocks (centre ids: residential, commercial)
    for (bx, by), centre in (((2, 2), 265 + 9 * 7), ((6, 2), 436 + 9 * 9)):
        for k in range(9):
            im.paste(sheet_tile(sheet, centre - 4 + k), ((bx + k % 3) * 16, (by + k // 3) * 16))
    for tx in range(10, 11):
        for ty in range(2, 5): im.paste(sheet_tile(sheet, 37), (tx * 16, ty * 16))
    return im


# ---- traffic: the original traffic tiles' cars on each variant ----
# The cars are the pixels where a traffic tile differs from its plain road (82 vs 66 horizontal, 83 vs 67 vertical,
# 92 vs 76 crossing); each traffic level has 4 animation frames, 16 tiles apart.
LIGHT_TRAFFIC, HEAVY_TRAFFIC = 80, 144
# Moving the cars into a variant's car lanes: rows to move the upper lane's cars (rows 3-5 of a horizontal road)
# and the lower lane's (rows 9-11) down (+) or up (-); a vertical road the same, mirrored.
CAR_SHIFT = {'original': (0, 0), 'painted': (2, -1), 'dutch': (2, -1), 'buffered': (2, -1), 'protected': (1, 0)}
CAR_SHIFT.update({v: (2, -1) for v in ROUND2})
CAR_SHIFT.update({v: (1, -1) for v in ROUND3})


def cars(sheet: Image.Image, base: int, frame: int, road: int) -> dict:
    """{(x, y): colour} of the cars on road tile `road` (66, 67 or 76) in traffic `base` (80/144), `frame` 0..3."""
    t, r = sheet_tile(sheet, base + 16 * frame + (road - 64)), sheet_tile(sheet, road)
    return {(x, y): t.getpixel((x, y)) for y in range(16) for x in range(16) if t.getpixel((x, y)) != r.getpixel((x, y))}


def with_cars(tile: Image.Image, pix: dict, v: str, kind: str, shift: bool) -> Image.Image:
    im = tile.copy()
    up, down = CAR_SHIFT[v] if shift else (0, 0)
    for (x, y), c in pix.items():
        if kind == 'h': y += up if y < 7 else down
        elif kind == 'v': x += -up if x > 8 else -down
        if 0 <= x < 16 and 0 <= y < 16: im.putpixel((x, y), c)
    return im


def traffic_frames(v: str, sheet: Image.Image, base: int, shift: bool) -> list:
    frames = []
    for f in range(4):
        hs = with_cars(straight(v, False), cars(sheet, base, f, 66), v, 'h', shift)
        vs = with_cars(straight(v, True), cars(sheet, base, f, 67), v, 'v', shift)
        cr = with_cars(crossing(v), cars(sheet, base, f, 76), v, 'x', shift)
        frames.append(scene(v, sheet, (hs, vs, cr)))
    return frames


if __name__ == '__main__':
    sheet = Image.open(SHEET).convert('RGB')
    names = list(VARIANTS)
    # every variant: horizontal, vertical, crossing, and a 3x3 patch of them joined up
    cell = 16 * 3 + 8
    out = Image.new('RGB', (cell * 3 + 16 * 3 + 16, len(names) * (16 * 3 + 8) + 8), (0x1e, 0x1e, 0x28))
    for i, v in enumerate(names):
        y0 = 8 + i * (16 * 3 + 8)
        hs, vs, cr = straight(v, False), straight(v, True), crossing(v)
        for k, t in enumerate((hs, vs, cr)):
            out.paste(t.resize((48, 48), Image.NEAREST), (8 + k * cell, y0))
        patch = Image.new('RGB', (48, 48), DIRT)
        for ty in range(3):
            for tx in range(3):
                patch.paste(cr if (tx, ty) == (1, 1) else hs if ty == 1 else vs if tx == 1 else Image.new('RGB', (16, 16), DIRT), (tx * 16, ty * 16))
        out.paste(patch, (8 + 3 * cell, y0))
    out.resize((out.width * 5 // 3, out.height * 5 // 3), Image.NEAREST).save(os.path.join(HERE, '_tiles.png'))
    for v in names:
        s = scene(v, sheet)
        s.resize((s.width * 3, s.height * 3), Image.NEAREST).save(os.path.join(HERE, f'_scene_{v}.png'))
    # heavy traffic, animated (the game's 4 frames), cars as drawn today and moved into the car lanes
    for v in names:
        for shift in (False, True):
            fr = [f.resize((f.width * 3, f.height * 3), Image.NEAREST) for f in traffic_frames(v, sheet, HEAVY_TRAFFIC, shift)]
            fr[0].save(os.path.join(HERE, f'_traffic_{v}{"_moved" if shift else ""}.gif'), save_all=True, append_images=fr[1:], duration=300, loop=0)
    print('wrote', ', '.join(['_tiles.png'] + [f'_scene_{v}.png' for v in names]))




# ---- round 3 junctions: ways to draw a crossing of two edge-to-edge roads ----
JUNCTIONS = {
    'stop': 'Lanes stop at the junction: plain asphalt',
    'solid': 'Lanes carried through in solid colour',
    'solid_box': 'Solid colour through, white lines carried round the box',
    'lines': 'Lanes stop; their white lines carried across as dashes',
}


def junction(v: str, style: str) -> Image.Image:
    sec = VARIANTS[v][0]
    im = Image.new('RGB', (16, 16))
    lanes = set('bo')
    for y in range(16):
        for x in range(16):
            hc, vc = sec[y], sec[15 - x]
            hb, vb = hc in BAND, vc in BAND
            if hb and vb:
                c = ASPH
                if style in ('solid', 'solid_box'):
                    if hc in lanes: c = colour(hc, x, y, 0)
                    elif vc in lanes: c = colour(vc, x, y, 0)
                    elif style == 'solid_box' and (hc == 'w' or vc == 'w'): c = WHITE
                elif style == 'lines':
                    if hc == 'w' and (x // 2) % 2 == 0: c = WHITE
                    elif vc == 'w' and (y // 2) % 2 == 0: c = WHITE
            elif hb:
                c = ASPH if hc in 'cw' else colour(hc, x, y, x)
            elif vb:
                c = ASPH if vc in 'cw' else colour(vc, x, y, y)
            else:
                c = colour(min(hc, vc, key='boLGkd'.index), x, y, 0)
            im.putpixel((x, y), c)
    return im

"""Diagonal track for the tile sheet (shared/src/tiles.ts RAIL_DIAGONAL_BASE).

Rail corners that alternate make a staircase; drawn with these it is one straight track at 45 degrees
(shared/src/raildiagonal.ts, the client's renderer). The rails, sleepers and colours are Micropolis' straight track's.
The slanting track runs through the middles of the tiles' edges, and is just narrow enough to stay on the staircase's
own tiles.

Tile k = RAIL_DIAGONAL_BASE + corner * 3 + part: the corners link N+E, E+S, S+W, N+W; the part says which of the two
sides goes on slanting: 0 the first one, 1 the second, 2 both. At the other side it bends into straight track.

  python3 diagonal_rail.py  ->  diagonal_rail.png (12 tiles in a row) and diagonal_rail_preview.png
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
T = 16
SHEET = Image.open(os.path.join(HERE, '../../sheet/micropolis-tiles-original.png')).convert('RGB')
tile = lambda k: SHEET.crop((k % 16 * T, k // 16 * T, k % 16 * T + T, k // 16 * T + T))
DIRT, HR, VR = tile(0), tile(226), tile(227)
BG, TAN, BLACK, RAIL, DARK = (204, 127, 102), (153, 127, 76), (0, 0, 0), (127, 127, 127), (63, 63, 63)

# along the track, sixteen steps a tile: three sleepers, as wide and as close together as the straight track's
SLEEPERS = 'ktt.' 'kttt..' 'kttt..'
assert len(SLEEPERS) == 16
HALF = 8  # a sleeper's reach from the middle, in steps across (a step is 0.7 px)
GAUGE = 4


def slant(px, across, along, x, y, down):
    """`across`: steps from the track's middle; `along`: along it. `down`: the track falls to the right."""
    if abs(across) > HALF:
        return
    s = SLEEPERS[along % 16]
    if s == 't':
        px[x, y] = TAN
    elif s == 'k':
        px[x, y] = BLACK
    if across in (-GAUGE, GAUGE):
        px[x, y] = RAIL
    # the side away from the light: under each rail
    elif across in ((-GAUGE - 1, GAUGE - 1) if down else (-GAUGE + 1, GAUGE + 1)):
        px[x, y] = DARK


def draw(corner, part):
    im = DIRT.copy()
    px = im.load()
    for y in range(T):
        for x in range(T):
            if corner in (0, 2):  # falling to the right
                slant(px, x - y - (8 if corner == 0 else -8), x + y, x, y, True)
            else:
                slant(px, x + y - (23 if corner == 1 else 7), x - y, x, y, False)
    first = {0: 'N', 1: 'E', 2: 'S', 3: 'N'}[corner]
    second = {0: 'E', 1: 'S', 2: 'W', 3: 'W'}[corner]
    straight = {0: second, 1: first, 2: None}[part]
    if straight:
        join(px, straight, corner)
    return im


def join(px, side, corner):
    """The straight track comes in over the edge at `side`: its last pixels, the rails bending there, and no sleeper
    sticking out beside it."""
    st = (VR if side in 'NS' else HR).load()
    dirt = DIRT.load()
    for i in range(5):
        for j in range(T):
            x, y = {'N': (j, i), 'S': (j, T - 1 - i), 'E': (T - 1 - i, j), 'W': (i, j)}[side]
            if i < 1:
                px[x, y] = st[x, y]
            # (the straight track's sleepers reach from 2 or 3 to 12 or 13)
            elif not 2 - (i + 1) // 2 <= j <= 13 + (i + 1) // 2 and px[x, y] in (TAN, BLACK):
                px[x, y] = dirt[x, y]


out = Image.new('RGB', (T * 12, T))
for c in range(4):
    for p in range(3):
        out.paste(draw(c, p), ((c * 3 + p) * T, 0))
out.save(os.path.join(HERE, 'diagonal_rail.png'))


# ---- a map of it: strings of tiles ----
def world(cells, w, h, diagonal=True):
    im = Image.new('RGB', (w * T, h * T))
    get = lambda x, y: (x, y) in cells
    kind = {}
    for (x, y) in cells:
        m = (1 if get(x, y - 1) else 0) | (2 if get(x + 1, y) else 0) | (4 if get(x, y + 1) else 0) | (8 if get(x - 1, y) else 0)
        kind[x, y] = [226, 227, 226, 228, 227, 227, 229, 233, 226, 231, 226, 232, 230, 235, 234, 236][m]
    arms = [[(0, -1), (1, 0)], [(1, 0), (0, 1)], [(0, 1), (-1, 0)], [(0, -1), (-1, 0)]]
    for y in range(h):
        for x in range(w):
            k = kind.get((x, y), 0)
            t = tile(k)
            if diagonal and 228 <= k <= 231:
                c = k - 228
                b = sum((1 << i) for i, (dx, dy) in enumerate(arms[c]) if kind.get((x + dx, y + dy)) == 228 + (c + 2) % 4)
                if b:
                    t = out.crop(((c * 3 + b - 1) * T, 0, (c * 3 + b) * T, T))
            im.paste(t, (x * T, y * T))
    return im


def line(pts):
    s = set()
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        x, y = x0, y0
        s.add((x, y))
        while (x, y) != (x1, y1):
            # a staircase when both change
            dx, dy = x1 - x, y1 - y
            if abs(dx) >= abs(dy) and dx:
                x += 1 if dx > 0 else -1
            else:
                y += 1 if dy > 0 else -1
            s.add((x, y))
    return s


if __name__ == '__main__':
    cells = line([(0, 1), (4, 1), (10, 7), (10, 10)]) | line([(20, 1), (16, 1), (12, 5), (12, 10)]) | line([(0, 6), (3, 6), (4, 7), (7, 10), (7, 11)]) | line([(14, 9), (16, 9), (17, 8), (20, 8)])
    a, b = world(cells, 21, 12, False), world(cells, 21, 12)
    prev = Image.new('RGB', (a.width, a.height * 2 + 8), (255, 0, 255))
    prev.paste(a, (0, 0))
    prev.paste(b, (0, a.height + 8))
    world(cells, 21, 12).crop((40, 0, 200, 190)).resize((1280, 1520), 0).save('/tmp/claude-1002/s/560143979445/scratchpad/dz.png') if os.environ.get('ZOOM') else None
    prev.resize((prev.width * 4, prev.height * 4), 0).save(os.path.join(HERE, 'diagonal_rail_preview.png'))

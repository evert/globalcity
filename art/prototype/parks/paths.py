"""Park path tiles: a gravel path 4 px wide through the middle of a tile, joined to the neighbours it connects to
(a mask of N=1, E=2, S=4, W=8 like the roads), with curved corners, so paths drawn tile by tile run on without a
break. Writes path_<mask>.png (0-15) and _paths.png (the sixteen in a row)."""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'parks.py')).read().split('# ======')[0]
exec(src)

N, E, S, W = 1, 2, 4, 8
GRAVEL, EDGE = DIRT, SAND          # the woods parks' path colour, a darker rim on its south-east side
HALF = 2                            # the path is 4 px: from 8 - HALF to 8 + HALF - 1


def on_path(x, y, mask):
    """Is pixel (x, y) (centre 7.5, 7.5) on the path for this connection mask?"""
    cx, cy = x - 7.5, y - 7.5
    arms = [(N, 0, -1), (E, 1, 0), (S, 0, 1), (W, -1, 0)]
    conns = [a for a in arms if mask & a[0]]
    # two connections at a right angle: a quarter circle round the corner they share
    if len(conns) == 2 and conns[0][1] * conns[1][1] + conns[0][2] * conns[1][2] == 0:
        ox = 8 * (conns[0][1] + conns[1][1]); oy = 8 * (conns[0][2] + conns[1][2])   # the corner (+-8, +-8)
        d = math.hypot(cx - ox, cy - oy)
        return abs(d - 8) <= HALF - 0.25
    if not conns: return math.hypot(cx, cy) <= HALF + 2      # on its own: a little round patch
    # straight arms from the middle; a dead end stops in a round cap as wide as the path
    for (_, dx, dy) in conns:
        if dx and cx * dx >= 0 and abs(cy) < HALF: return True
        if dy and cy * dy >= 0 and abs(cx) < HALF: return True
    return math.hypot(cx, cy) < HALF


def path_tile(mask, seed):
    im = lawn(1, f'path{seed}')
    for y in range(16):
        for x in range(16):
            if on_path(x, y, mask):
                px(im, x, y, SAND if rnd(x, y, 'gravel') % 9 == 0 else GRAVEL)
    # a darker rim where the path meets the lawn on its shaded (south-east) side
    for y in range(16):
        for x in range(16):
            if on_path(x, y, mask) and ((x + 1 < 16 and not on_path(x + 1, y, mask)) or (y + 1 < 16 and not on_path(x, y + 1, mask))):
                if rnd(x, y, 'rim') % 2 == 0: px(im, x, y, EDGE)
    return im


tiles = {}
for m in range(16):
    tiles[m] = path_tile(m, m)
    save(tiles[m], f'path_{m}', f'Path {m}', f'Path tile, connections N{m & 1} E{(m >> 1) & 1} S{(m >> 2) & 1} W{(m >> 3) & 1}.', GROUP, 'park')
row = Image.new('RGB', (16 * 16 + 17 * 2, 20), (0x1e, 0x1e, 0x28))
for m in range(16): row.paste(tiles[m], (2 + m * 18, 2))
row.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '_paths.png'))
print('ok')

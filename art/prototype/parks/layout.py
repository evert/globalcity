"""Park layout for a dragged box (prototype of the algorithm, to be ported to shared/): which tile of the park
goes where, so a big park has continuous paths and things in sensible places.

  1. Entrances: one near the middle of each side three tiles or longer (two on sides of 14 or more), jittered.
  2. Paths: a box less than 8 tiles across gets one path along its length (and a crossing one if it is 5+ wide).
     A bigger box gets a loop set in from the edges, a spoke from each entrance straight to the loop, and, when
     the loop encloses room for it, a 2x2 centrepiece joined to the loop by short spokes.
  3. Path tiles take their look from their path neighbours (N=1 E=2 S=4 W=8); an entrance also opens to the outside.
  4. Everything else: a belt of trees along the edge, a bench or lamp now and then beside a path, a special
     1x1 park now and then on open lawn away from the paths, plain lawn in between.

Everything comes from a random generator seeded with the box, so the same box always gets the same park. The
work is one pass over the box's tiles: well under a millisecond for the largest (32 x 32)."""
import os, random
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
N, E, S, W = 1, 2, 4, 8
PLAIN = [('lawn_a', 5), ('lawn_b', 5), ('lawn_c', 5), ('lawn_mown', 3), ('tree_one', 2), ('bush', 2), ('wildflowers', 2)]
BELT = [('tree_big', 4), ('tree_two', 4), ('tree_one', 3), ('bush', 1)]
BY_PATH = [('bench', 3), ('lamp', 2), ('flowerbeds', 1)]
SPECIAL = ['duckpond', 'flowerbeds', 'playground', 'statue', 'gazebo', 'shadetree']
CENTRE = ['bandstand', 'formal_garden', 'pond_park']


def pick(rng, table):
    total = sum(w for _, w in table)
    r = rng.random() * total
    for name, w in table:
        r -= w
        if r < 0: return name
    return table[-1][0]


def layout(w, h, seed):
    """{(x, y): tile name} for a w x h park; 2x2 tiles appear once, at their top-left, as (name, 2)."""
    rng = random.Random(seed)
    path = [[False] * w for _ in range(h)]
    out = {}
    taken = set()

    def line(x0, y0, x1, y1):
        # straight lines only (the caller turns corners): every tile from (x0, y0) to (x1, y1)
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                if 0 <= x < w and 0 <= y < h: path[y][x] = True

    def spot(n):
        """An entrance position along a side n tiles long: near the middle, jittered, or two on a long side."""
        if n < 3: return []
        if n >= 14: return [n // 3 + rng.randint(-1, 1), (2 * n) // 3 + rng.randint(-1, 1)]
        j = max(0, n // 6)
        return [n // 2 + rng.randint(-j, j) - (1 if n % 2 == 0 and rng.random() < 0.5 else 0)]

    ents = []          # (x, y, outward direction)
    if min(w, h) >= 3:
        if min(w, h) < 8:
            # a narrow park: one path along its length, a crossing one if there is room
            if w >= h:
                y = spot(h)[0]; line(0, y, w - 1, y); ents += [(0, y, W), (w - 1, y, E)]
                if h >= 5 and w >= 5:
                    x = spot(w)[0]; line(x, 0, x, h - 1); ents += [(x, 0, N), (x, h - 1, S)]
            else:
                x = spot(w)[0]; line(x, 0, x, h - 1); ents += [(x, 0, N), (x, h - 1, S)]
                if w >= 5 and h >= 5:
                    y = spot(h)[0]; line(0, y, w - 1, y); ents += [(0, y, W), (w - 1, y, E)]
        else:
            r = max(2, min(5, round(min(w, h) / 4)))
            x0, y0, x1, y1 = r, r, w - 1 - r, h - 1 - r
            line(x0, y0, x1, y0); line(x0, y1, x1, y1); line(x0, y0, x0, y1); line(x1, y0, x1, y1)
            for x in spot(w): line(x, 0, x, y0); line(x, y1, x, h - 1); ents += [(x, 0, N), (x, h - 1, S)]
            for y in spot(h): line(0, y, x0, y); line(x1, y, w - 1, y); ents += [(0, y, W), (w - 1, y, E)]
            iw, ih = x1 - x0 - 1, y1 - y0 - 1          # room inside the loop
            if iw >= 4 and ih >= 4:
                cx, cy = x0 + 1 + (iw - 2) // 2, y0 + 1 + (ih - 2) // 2
                out[(cx, cy)] = (rng.choice(CENTRE), 2)
                taken |= {(cx + i, cy + j) for i in range(2) for j in range(2)}
                # spokes from the loop to the centrepiece's sides
                line(cx, y0, cx, cy - 1); line(cx, cy + 2, cx, y1); line(x0, cy, cx - 1, cy); line(cx + 2, cy, x1, cy)

    ent_dir = {(x, y): d for (x, y, d) in ents}

    def is_path(x, y):
        return 0 <= x < w and 0 <= y < h and path[y][x] and (x, y) not in taken

    dist = {}
    for y in range(h):
        for x in range(w):
            if (x, y) in taken: continue
            if path[y][x]:
                m = (N if is_path(x, y - 1) else 0) | (E if is_path(x + 1, y) else 0) | (S if is_path(x, y + 1) else 0) | (W if is_path(x - 1, y) else 0)
                m |= ent_dir.get((x, y), 0)
                # a spoke runs right up to the centrepiece it leads to
                for (dx, dy, d) in ((0, -1, N), (1, 0, E), (0, 1, S), (-1, 0, W)):
                    if (x + dx, y + dy) in taken: m |= d
                out[(x, y)] = f'path_{m}'
    # distance to the nearest path (for benches beside paths, specials away from them)
    paths = [(x, y) for (x, y), v in out.items() if isinstance(v, str) and v.startswith('path_')]
    for y in range(h):
        for x in range(w):
            if (x, y) in out or (x, y) in taken: continue
            d = min((abs(x - px) + abs(y - py) for (px, py) in paths), default=99)
            edge = x == 0 or y == 0 or x == w - 1 or y == h - 1
            if edge and rng.random() < 0.65: out[(x, y)] = pick(rng, BELT)
            elif d == 1 and rng.random() < 0.14: out[(x, y)] = pick(rng, BY_PATH)
            elif d >= 2 and not edge and rng.random() < 0.07: out[(x, y)] = rng.choice(SPECIAL)
            else: out[(x, y)] = pick(rng, PLAIN)
    return out


def render(w, h, seed, roads=True):
    """The park as an image (16 px a tile), ringed by road when `roads`."""
    tiles = Image.open(os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'micropolis', 'tiles.png')).convert('RGB')
    T = lambda i: tiles.crop(((i % 16) * 16, (i // 16) * 16, (i % 16) * 16 + 16, (i // 16) * 16 + 16))
    o = 1 if roads else 0
    im = Image.new('RGB', ((w + 2 * o) * 16, (h + 2 * o) * 16))
    if roads:
        for x in range(w + 2):
            for y in (0, h + 1): im.paste(T(76 if x in (0, w + 1) else 66), (x * 16, y * 16))
        for y in range(1, h + 1):
            for x in (0, w + 1): im.paste(T(67), (x * 16, y * 16))
    cache = {}
    def img(name):
        if name not in cache: cache[name] = Image.open(os.path.join(HERE, f'{name}.png')).convert('RGB')
        return cache[name]
    for (x, y), v in layout(w, h, seed).items():
        name = v[0] if isinstance(v, tuple) else v
        im.paste(img(name), ((x + o) * 16, (y + o) * 16))
    return im


if __name__ == '__main__':
    import time
    t = time.perf_counter()
    for k in range(200): layout(32, 32, k)
    print(f'layout 32x32: {(time.perf_counter() - t) / 200 * 1000:.2f} ms each in Python')
    sizes = [(6, 6), (7, 4), (10, 8), (14, 10), (20, 14), (30, 18)]
    ims = [render(w, h, f'{w}x{h}') for (w, h) in sizes]
    S, GAP = 3, 16
    rows = [ims[:3], ims[3:5], ims[5:]]
    W_ = max(sum(i.width * S for i in r) + GAP * (len(r) + 1) for r in rows)
    H_ = sum(max(i.height * S for i in r) + GAP for r in rows) + GAP
    sheet = Image.new('RGB', (W_, H_), (0x1e, 0x1e, 0x28))
    y = GAP
    for r in rows:
        x = GAP
        for i in r:
            sheet.paste(i.resize((i.width * S, i.height * S), Image.NEAREST), (x, y)); x += i.width * S + GAP
        y += max(i.height * S for i in r) + GAP
    sheet.save(os.path.join(HERE, '_layouts.png'))
    print('wrote _layouts.png', sheet.size)

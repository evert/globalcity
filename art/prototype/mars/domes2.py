"""Mars colony concept sheets, pass 2: round glass domes in fixed sizes, ports on the ring, the edit view (shell
hidden), a dome being taken down, and a colony with a tube, a pipe and a robot freight train, by day and night.

python3 art/prototype/mars/domes2.py [e f g p n]   (writes sheet_*.png next to this file; n prints the counts)

Buildings inside are neutral placeholders (plain low blocks): each building type gets its own art later.
"""
from _mars import *  # noqa: F401,F403
from PIL import ImageDraw

PATH_EVERY = 3                      # a walkway every 3 tiles each way, through the centre: 2x2 lots between
SIZES = [7, 11, 15, 19]             # the fixed dome sizes (tiles across), smallest first


# ---- the dome's shape and plan ----------------------------------------------------------------------------------

def dome_h(D):
    return 8 + 2 * D                # px: 7 -> 22, 11 -> 30, 15 -> 38, 19 -> 46


def dome_z(D, p=2.4):
    """A round dome over a D x D footprint, a bit steeper at the rim than a sphere; local px."""
    c = D * T / 2; r = c - 1; H = dome_h(D)
    def z(gx, gy):
        d = math.hypot(gx - c, gy - c) / r
        if d >= 1: return None
        return H * (1 - d ** p) ** (1 / p)
    return z


def usable(D, i, j, margin=5):
    """Tile (i, j) is inside dome D, all four corners in from the glass."""
    c = D * T / 2; r = c - 1 - margin
    return all(math.hypot(x - c, y - c) <= r for x in (i * T, (i + 1) * T) for y in (j * T, (j + 1) * T))


def is_path(D, i, j):
    c = D // 2
    return (i - c) % PATH_EVERY == 0 or (j - c) % PATH_EVERY == 0


def ports_for(D):
    """Proposed ports: one on each side at the centre line; from 15 tiles also on the walkways 3 tiles off it.
    Each is (side, k): k tiles off the centre line."""
    ks = [0] + ([-3, 3] if D >= 15 else [])
    return [(s, k) for s in 'NESW' for k in ks]


def plan(D):
    """Placeholder buildings for dome D: 2x2 lots between the walkways; where the glass cuts a lot, what fits
    (a 2x1 or 1x1). Each: dict(i, j, w, h, kind, seed). Also the set of usable tiles."""
    ok = {(i, j) for j in range(D) for i in range(D) if usable(D, i, j)}
    c = D // 2
    lots = {}
    for (i, j) in ok:
        if is_path(D, i, j): continue
        lots.setdefault(((i - c - 1) // 3, (j - c - 1) // 3), []).append((i, j))
    out = []
    for key, tiles in sorted(lots.items()):
        tiles = sorted(tiles, key=lambda t: (t[1], t[0]))
        if len(tiles) == 4:
            out.append(dict(i=tiles[0][0], j=tiles[0][1], w=2, h=2, seed=hsh(key, D))); continue
        left = list(tiles)
        for t in list(left):
            if t not in left: continue
            o = (t[0] + 1, t[1])
            if o in left:
                out.append(dict(i=t[0], j=t[1], w=2, h=1, seed=hsh(t, D))); left.remove(t); left.remove(o)
        for t in left:
            out.append(dict(i=t[0], j=t[1], w=1, h=1, seed=hsh(t, D)))
    for b in out:
        k = b['seed'] % 7
        cx, cy = b['i'] + b['w'] / 2 - D / 2, b['j'] + b['h'] / 2 - D / 2
        b['kind'] = ('garden' if b['w'] == 2 and b['h'] == 2 and (k == 0 or math.hypot(cx, cy) < 2.5)
                     else 'tank' if b['w'] == 1 and k < 2 else 'block')
    return out, ok


# ---- drawing helpers --------------------------------------------------------------------------------------------

def shade_pts(im, pts, k=SHADOW):
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    x0, y0, x1, y1 = int(min(xs)), int(min(ys)), int(max(xs)) + 1, int(max(ys)) + 1
    m = Image.new('L', (x1 - x0 + 1, y1 - y0 + 1), 0)
    ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in pts], fill=255)
    p = im.load(); q = m.load()
    for y in range(m.height):
        for x in range(m.width):
            X, Y = x0 + x, y0 + y
            if q[x, y] and 0 <= X < im.width and 0 <= Y < im.height: p[X, Y] = darken(p[X, Y], k)


def box3(im, bx, by, w, d, h, roof=LIGHT, west=LIGHT, south=DARK, night=False, win=True, seed=0):
    """A block standing on ground rect (bx, by, w, d), rising h px up-right (the originals' oblique view)."""
    x, y = bx + h, by - h                     # roof top-left
    pts = [(x, y), (x + w - 1, y), (x + w - 1, y + d - 1), (x + w - 1 - h, y + d - 1 + h), (x - h, y + d - 1 + h),
           (x - h, y + h)]
    shade_pts(im, [(a + 2, b + 1) for a, b in pts])
    k = 0.5 if night else 1
    W, S, R = darken(west, k), darken(south, k), darken(roof, k)
    if h:
        poly(im, [(x, y), (x, y + d - 1), (x - h, y + d - 1 + h), (x - h, y + h)], W)
        poly(im, [(x, y + d - 1), (x + w - 1, y + d - 1), (x + w - 1 - h, y + d - 1 + h), (x - h, y + d - 1 + h)], S)
        line(im, [(x - h, y + d - 1 + h), (x + w - 1 - h, y + d - 1 + h)], BLACK)
    rect(im, x, y, x + w - 1, y + d - 1, R)
    line(im, [(x, y), (x + w - 1, y)], darken(WHITE, k)); line(im, [(x, y), (x, y + d - 1)], darken(WHITE, k))
    line(im, [(x + w - 1, y + 1), (x + w - 1, y + d - 1)], darken(DARK, k))
    if win and h >= 4:                        # window rows on the south wall
        for v in range(2, h - 1, 3):
            for u in range(2, w - 2, 3):
                lit = night and hsh(seed, u, v) % 5 < 3
                px(im, x + u - v, y + d + v, YELLOW if lit else BLACK)


def tree(im, x, y):
    """A small round tree (as civic/_civ.py's), its shadow to the south-east."""
    for (a, b) in ((1, 2), (2, 2), (2, 1)):
        X, Y = x + a, y + b
        if 0 <= X < im.width and 0 <= Y < im.height: im.putpixel((X, Y), darken(im.getpixel((X, Y)), SHADOW))
    rect(im, x, y, x + 1, y + 1, FOREST); px(im, x, y, GRASS); px(im, x + 1, y + 1, BLACK)


def tank3(im, cx, cy, r, h, night=False):
    """A short upright cylinder: a round top, raised h px up-right."""
    k = 0.5 if night else 1
    for t in range(h + 1):
        ellipse(im, cx - r + t, cy - r - t, cx + r + t, cy + r - t, darken(MID, k))
    ellipse(im, cx - r + h, cy - r - h, cx + r + h, cy + r - h, darken(LIGHT, k), darken(WHITE, k))
    px(im, cx + h, cy - h, darken(WHITE, k))


def floor_and_buildings(sc, ox, oy, D, bld, ok, night=False, empty=(), bare=False):
    """The dome's floor (a circle over the D x D footprint at ox, oy px) and its buildings."""
    p = sc.load(); c = D * T / 2; r = c - 1
    k = 0.45 if night else 1
    for y in range(D * T):
        for x in range(D * T):
            if math.hypot(x + 0.5 - c, y + 0.5 - c) > r: continue
            i, j = x // T, y // T
            cc0 = D // 2
            if bare:                          # taken down: the slab, joints only
                col = MID if (x % T == 0 or y % T == 0) else darken(LIGHT, 0.9)
            else:                             # soil floor; walkways a pale 6 px strip down the path tiles' middle
                col = darken(SAND, 0.8)
                onx = (i - cc0) % PATH_EVERY == 0 and 5 <= x % T <= 10
                ony = (j - cc0) % PATH_EVERY == 0 and 5 <= y % T <= 10
                if (onx or ony) and (i, j) in ok: col = LIGHT
                elif r - 9 <= math.hypot(x + 0.5 - c, y + 0.5 - c) <= r - 6: col = LIGHT              # the ring walk
            X, Y = ox + x, oy + y
            if 0 <= X < sc.width and 0 <= Y < sc.height: p[X, Y] = darken(col, k)
    cc = D // 2
    if not bare:                              # the centre: a small green square
        for y in range(cc * T + 3, cc * T + 13):
            for x in range(cc * T + 3, cc * T + 13):
                p[ox + x, oy + y] = darken(GRASS if (x * 7 + y * 3) % 5 else FOREST, k)
    if night:
        for j in range(D):                    # lamps on the walkways, every other crossing
            for i in range(D):
                if (i - cc) % 3 == 0 and (j - cc) % 3 == 0 and (i + j) % 2 == 0 and (i, j) in ok:
                    px(sc, ox + i * T + 1, oy + j * T + 1, YELLOW)
    for b in sorted(bld, key=lambda b: (b['j'] + b['h'], -b['i'])):
        if (b['i'], b['j']) in empty: continue
        bx, by = ox + b['i'] * T, oy + b['j'] * T
        W, Hh = b['w'] * T, b['h'] * T; s = b['seed']
        if b['kind'] == 'garden':
            for y in range(by + 2, by + Hh - 2):
                for x in range(bx + 2, bx + W - 2):
                    p[x, y] = darken(GRASS if (y - by) % 4 < 2 else FOREST, k)
        elif b['kind'] == 'tank':
            tank3(sc, bx + 8, by + 9, 4, 3 + s % 3, night)
        else:
            m = 2 + s % 2
            h = (4 + s % 5) if b['w'] == 1 else (5 + s % 7)
            roof = (LIGHT, WHITE, LIGHT, MID)[s % 4]
            box3(sc, bx + m, by + m + 1, W - 2 * m - 1, Hh - 2 * m - 1, h, roof=roof, night=night, seed=s)


# ---- glass ------------------------------------------------------------------------------------------------------

def geo_ribs(s=26, w=0.7):
    k = math.sqrt(3) / 2
    def ribs(gx, gy, z, n):
        a, c = gx + z * 0.5, gy - z * 0.5
        return (c % s) < w or ((a * k + c * 0.5) % s) < w or ((-a * k + c * 0.5) % s) < w
    return ribs


def clear_glass(D, ribs=None, frame_only=None):
    """See-through glass: what is under shows as it is; sparse light ribs, a thin outline, a crescent of shine on
    the upper left, a concrete footing at the bottom; the far south-east rim a touch darker.
    frame_only(dx, dy) -> True: no glass there, only what's left of the frame (a dome being taken down)."""
    c = D * T / 2; r = c - 1; ribs = ribs or geo_ribs()
    def look(gx, gy, z, n, b, x, y, under, edge, night):
        dx, dy = (gx - c) / r, (gy - c) / r
        d = math.hypot(dx, dy); ang = math.degrees(math.atan2(dy, dx))
        if z < 1.6:
            if night: return DARK
            return LIGHT if dx + dy < -0.3 else MID if dx + dy < 0.5 else DARK
        if frame_only and frame_only(dx, dy):
            if ribs(gx, gy, z, n): return (LIGHT if b > 0.5 else MID) if not night else DARK
            return None
        if edge == 'lit': return WHITE if not night else MID
        if edge == 'dark': return DARK if not night else BLACK
        da = abs(((ang + 135) + 180) % 360 - 180)
        if not night and ((0.50 < d < 0.52 and da < 22) or (0.57 < d < 0.585 and da < 9)):
            return WHITE
        if ribs(gx, gy, z, n):
            if night: return darken(under, 0.55)
            return WHITE if b > 0.85 else LIGHT if b > 0.5 else MID
        if not night and d > 0.86 and dx + dy > 0.5: return darken(under, 0.82)
        return under
    return look


def ground_shadow(sc, ox, oy, D, dx=4, dy=3, k=0.72):
    c = D * T / 2; r = c - 1; p = sc.load()
    for y in range(-2, D * T + dy + 2):
        for x in range(-2, D * T + dx + 2):
            if math.hypot(x + 0.5 - c, y + 0.5 - c) <= r: continue
            if math.hypot(x + 0.5 - dx - c, y + 0.5 - dy - c) <= r:
                X, Y = ox + x, oy + y
                if 0 <= X < sc.width and 0 <= Y < sc.height: p[X, Y] = darken(p[X, Y], k)


def rim_lamps(sc, ox, oy, D):
    c = D * T / 2; r = c - 2
    n = D * 3
    for a in range(n):
        t = 2 * math.pi * a / n
        if math.cos(t) + math.sin(t) > -0.2:                  # the near half
            px(sc, int(ox + c + r * math.cos(t) + 1), int(oy + c + r * math.sin(t) - 1), YELLOW)


# ---- ports, tubes, pipes, track -----------------------------------------------------------------------------------

def cyl(axis, a0, a1, c0, rr, H):
    """A lying cylinder (axis 'x' or 'y') from a0 to a1 along it, centred at c0 across it: z(gx, gy)."""
    def z(gx, gy):
        a, q = (gx, gy) if axis == 'x' else (gy, gx)
        if not (a0 <= a <= a1): return None
        e = abs(q - c0)
        if e >= rr: return None
        return H * math.sqrt(1 - (e / rr) ** 2)
    return z


def port_geom(D, side, k):
    """Where a port sits, local px of the dome's footprint: (axis, a0, a1, across, sign): the stub runs along `axis`
    from just inside the glass to 2 px past the footprint, at `across`; sign: +1 east/south, -1 west/north."""
    c = D * T / 2; r = c - 1; off = k * T
    reach = math.sqrt(max(0, r * r - off * off))
    if side == 'E': return 'x', c + reach - 5, D * T + 2, c + off, +1
    if side == 'W': return 'x', -2, c - reach + 5, c + off, -1
    if side == 'S': return 'y', c + reach - 5, D * T + 2, c + off, +1
    return 'y', -2, c - reach + 5, c + off, -1


def tube_look(kind):
    """kind: 'tube' (people), 'pipe' (water/air), 'collar' (a port, open), 'cap' (a port, closed)."""
    def look(gx, gy, z, n, b, x, y, under, edge, night):
        along = gx if abs(n[1]) >= abs(n[0]) else gy
        if edge == 'dark': return BLACK if night else DARK
        if kind == 'pipe':
            if night: return darken(LIGHT if b > 0.8 else MID, 0.45)
            return WHITE if b > 0.9 else LIGHT if b > 0.6 else MID
        if kind == 'stub':
            if night: return darken(LIGHT if b > 0.8 else MID, 0.45)
            return LIGHT if b > 0.8 else MID if b > 0.4 else DARK
        if kind == 'cap':
            if night: return DARK if b > 0.8 else BLACK
            return LIGHT if b > 0.92 else DARK
        if kind == 'collar':
            if night: return YELLOW if b > 0.9 else darken(LIGHT, 0.5)
            return WHITE if b > 0.75 else LIGHT if b > 0.4 else MID
        if (along % 4) < 1: return (DARK if b < 0.6 else MID) if not night else BLACK
        if night: return YELLOW if (n[2] > 0.95 and 2 <= (along % 4) < 3) else darken(MID, 0.4)
        return WHITE if b > 0.9 else LIGHT if b > 0.6 else MID if b > 0.3 else DARK
    return look


def port_shells(ox, oy, D, side, k, state='closed'):
    """A round port (people/air): a short stub and a collar at its end; closed, the collar is a dark cap."""
    axis, a0, a1, cc, sgn = port_geom(D, side, k)
    end = a1 if sgn > 0 else a0
    stub = cyl(axis, a0, a1, cc, 5.5, 6)
    col = cyl(axis, end - 3, end, cc, 7.5, 8) if sgn > 0 else cyl(axis, end, end + 3, cc, 7.5, 8)
    S = D * T + 8
    return [Shell(ox - 4, oy - 4, S, S, lambda gx, gy: stub(gx - 4, gy - 4), tube_look('stub'), shadow=SHADOW, sub=3),
            Shell(ox - 4, oy - 4, S, S, lambda gx, gy: col(gx - 4, gy - 4),
                  tube_look('collar' if state == 'open' else 'cap'), shadow=SHADOW, sub=3)]


def gate(sc, ox, oy, D, side, k, state='closed', night=False):
    """A square freight port: a low airlock box on the footing where a track ends; its door on the outer face."""
    axis, a0, a1, cc, sgn = port_geom(D, side, k)
    if axis == 'y':
        bx = ox + cc - 8; by = oy + (a1 - 14 if sgn > 0 else a0); w, d = 16, 14
    else:
        bx = ox + (a1 - 14 if sgn > 0 else a0); by = oy + cc - 8; w, d = 14, 16
    h = 7; bx, by = int(round(bx)), int(round(by))
    box3(sc, bx, by, w, d, h, roof=LIGHT, night=night, win=False)
    x, y = bx + h, by - h
    for u in range(0, w - 1, 4):                               # yellow and black bands on the roof's outer edge
        for q in range(2):
            if side in 'S': px(sc, x + u + q, y + d - 2, YELLOW if not night else darken(YELLOW, 0.5))
            if side in 'EW': px(sc, x + (w - 2 if side == 'E' else 1), y + u + q, YELLOW if not night else darken(YELLOW, 0.5))
    if side == 'S':
        for v in range(1, h - 1):
            for u in range(4, 11):
                px(sc, x + u - v, y + d + v, (BLACK if state == 'open' else DARK) if not night else
                   (YELLOW if state == 'open' and v > 1 else BLACK))
    elif side == 'W':
        for v in range(1, h):
            for u in range(4, 11):
                px(sc, x - v, y + u + v, (BLACK if state == 'open' else MID) if not night else
                   (YELLOW if state == 'open' and v > 1 else BLACK))
    px(sc, x + w - 3, y + 1, (YELLOW if state == 'open' else RED) if night else (YELLOW if state == 'open' else DARK))


def track(sc, cells, night=False):
    """The freight track: a packed strip, two rails, a sleeper every 4 px (as pass 1)."""
    p = sc.load()
    for (tx, ty) in cells:
        h = (tx - 1, ty) in cells or (tx + 1, ty) in cells
        v = (tx, ty - 1) in cells or (tx, ty + 1) in cells
        for j in range(T):
            for i in range(T):
                x, y = tx * T + i, ty * T + j
                if not (0 <= x < sc.width and 0 <= y < sc.height): continue
                for (on, a, c) in ((h and 3 <= j <= 12, i, j), (v and 3 <= i <= 12, j, i)):
                    if not on: continue
                    col = darken(p[x, y], SHADOW) if a % 4 else MID
                    if c in (5, 10): col = DARK
                    p[x, y] = darken(col, 0.6) if night else col


def train(sc, x, y, n=3, night=False, cargo=('cab', 'crate', 'tank', 'crate')):
    """Robot freight cars going north, upright (small craft don't lean): (x, y) the front car's top-left, the
    others trailing south."""
    k = 0.5 if night else 1
    L, Wd = 12, 8
    for i in range(n):
        cx, cy = x, y + i * 14
        shade_pts(sc, [(cx + 2, cy + 1), (cx + Wd + 1, cy + 1), (cx + Wd + 1, cy + L + 1), (cx + 2, cy + L + 1)])
        rect(sc, cx, cy, cx + Wd - 1, cy + L - 1, darken(ORANGE, k))
        rect(sc, cx, cy, cx, cy + L - 1, darken(YELLOW, k))
        for (a, b) in ((-1, 1), (Wd, 1), (-1, L - 3), (Wd, L - 3)):
            rect(sc, cx + a, cy + b, cx + a, cy + b + 1, BLACK)
        kind = cargo[i]
        if kind == 'cab':
            rect(sc, cx + 1, cy + 1, cx + Wd - 2, cy + 3, darken(DARK, k))
            px(sc, cx + 2, cy, YELLOW); px(sc, cx + Wd - 3, cy, YELLOW)
            rect(sc, cx + 2, cy + 6, cx + Wd - 3, cy + L - 3, darken(LIGHT, k))
        elif kind == 'crate':
            rect(sc, cx + 1, cy + 2, cx + Wd - 2, cy + L - 3, darken(LIGHT, k), darken(MID, k))
            line(sc, [(cx + 1, cy + 2), (cx + Wd - 2, cy + 2)], darken(WHITE, k))
        elif kind == 'glass':
            rect(sc, cx + 1, cy + 2, cx + Wd - 2, cy + L - 3, darken(WATER, k), darken(LIGHT, k))
            line(sc, [(cx + 2, cy + 3), (cx + 5, cy + 6)], darken(WHITE, k))
        elif kind == 'empty':
            pass
        else:
            rect(sc, cx + 2, cy + 1, cx + Wd - 3, cy + L - 2, darken(WHITE, k))
            rect(sc, cx + Wd - 3, cy + 1, cx + Wd - 3, cy + L - 2, darken(MID, k))
        if i: line(sc, [(cx + 3, cy - 2), (cx + 4, cy - 2)], DARK)


def crates(sc, x, y, n, kind='metal'):
    """Reclaimed panels and beams stacked by a dock: small boxes, glass ones blue-white."""
    for i in range(n):
        bx, by = x + (i % 3) * 12, y + (i // 3) * 10
        c = WATER if kind == 'glass' else LIGHT
        box3(sc, bx, by, 10, 7, 4, roof=c, west=LIGHT if c == LIGHT else WHITE, south=MID if c == LIGHT else BLUE,
             win=False)
        if kind == 'glass': line(sc, [(bx + 6, by - 3), (bx + 9, by - 3)], WHITE)


# ---- a whole dome --------------------------------------------------------------------------------------------------

def draw_dome(sc, tx, ty, D, night=False, shell=True, ports=None, empty=(), extra_shells=(), takedown=False):
    """Dome of D tiles across, its footprint's top-left tile (tx, ty). ports: {(side, k): (state, style)}."""
    bld, ok = plan(D)
    ox, oy = tx * T, ty * T
    if shell and not takedown: ground_shadow(sc, ox, oy, D)
    if takedown:
        bld = [b for b in bld if b['j'] + b['h'] <= D // 2 - 1 and b['kind'] != 'garden']   # the north still stands
    floor_and_buildings(sc, ox, oy, D, bld, ok, night, empty, bare=False)
    if takedown:                                                # the south half cleared to the slab
        p = sc.load(); c = D * T / 2; r = c - 1
        for y in range((D // 2 - 1) * T, D * T):
            for x in range(D * T):
                if math.hypot(x + 0.5 - c, y + 0.5 - c) <= r:
                    p[ox + x, oy + y] = MID if (x % T == 0 or y % T == 0) else darken(LIGHT, 0.88)
    ports = ports if ports is not None else {p: ('closed', 'round') for p in ports_for(D)}
    shells = []
    for (side, k), (state, style) in ports.items():
        if style == 'round': shells += port_shells(ox, oy, D, side, k, state)
    for s in shells: s.draw(sc, night)
    for s in extra_shells: s.draw(sc, night)
    if shell:
        fo = (lambda dx, dy: dx - dy > -0.25) if takedown else None    # glass gone from the east and south
        Shell(ox, oy, D * T, D * T, dome_z(D), clear_glass(D, frame_only=fo), sub=4 if D < 16 else 3).draw(sc, night)
        if night: rim_lamps(sc, ox, oy, D)
    else:                                                       # editing: the shell is gone, its footing stays
        c = D * T / 2; r = c - 1; p = sc.load()
        for y in range(D * T):
            for x in range(D * T):
                d = math.hypot(x + 0.5 - c, y + 0.5 - c)
                if r - 2.2 <= d <= r: p[ox + x, oy + y] = LIGHT if (x + y) < D * T * 0.9 else MID
                elif r < d <= r + 1: p[ox + x, oy + y] = DARK
        for (i, j) in empty:                                    # a free lot: its tiles outlined, dotted
            for t in range(0, 2 * T, 2):
                for (a, b) in ((t, 0), (t, 2 * T - 1), (0, t), (2 * T - 1, t)):
                    px(sc, ox + i * T + a, oy + j * T + b, WHITE)
    for (side, k), (state, style) in ports.items():
        if style == 'square': gate(sc, ox, oy, D, side, k, state, night)
    return ox, oy


# ---- sheets --------------------------------------------------------------------------------------------------------

def counts():
    out = []
    for D in SIZES:
        bld, ok = plan(D)
        lots = sum(1 for t in ok if not is_path(D, *t))
        out.append((D, len(ok), lots, len(bld), len(ports_for(D))))
    return out


def sheet_sizes():
    W = sum(SIZES) + 2 * len(SIZES) + 6
    H = SIZES[-1] + 6
    sc = mars_ground(W, H, 0, 4)
    paste(sc, building('moon_habitat'), 1 * T, (H - 5) * T)
    x = 6; lab = [(0, 'Moon habitat 3x3')]
    for D in SIZES:
        y = H - D - 2
        draw_dome(sc, x, y, D)
        bld, ok = plan(D)
        lots = sum(1 for t in ok if not is_path(D, *t))
        lab.append((x * T, f'{D}x{D}: {lots} lot tiles, {len(ports_for(D))} ports'))
        x += D + 2
    out = labelled(sc, 2, lab, 'E. Fixed dome sizes, each built new (placeholders inside; ports capped while unused)')
    z = labelled(sc.crop(((6 + 7 + 2) * T - 8, (H - 11 - 3) * T, (6 + 7 + 2 + 11) * T + 24, H * T)), 4,
                 [(4, '11x11 at 4x')])
    return out, z


def sheet_edit():
    D = 15
    W, H = D * 3 + 12, D + 6
    sc = mars_ground(W, H, 0, 0)
    bld, ok = plan(D)
    empty = {(b['i'], b['j']) for b in bld if b['w'] == 2 and b['h'] == 2 and b['seed'] % 3 == 0}
    pt = {p: ('closed', 'round') for p in ports_for(D)}
    pt[('S', 0)] = ('open', 'square')
    draw_dome(sc, 2, 3, D, ports=pt, empty=empty)
    draw_dome(sc, D + 6, 3, D, shell=False, ports=pt, empty=empty)
    # taken down: frame half gone, the south cleared, crates of glass and metal by the freight dock, a robot train
    tx = 2 * D + 10
    track(sc, {(tx + D // 2, ty) for ty in range(3 + D, H)})
    draw_dome(sc, tx, 3, D, ports=pt, takedown=True)
    gx = (tx + D // 2) * T
    crates(sc, gx + 20, (3 + D) * T + 4, 6, 'glass'); crates(sc, gx - 44, (3 + D) * T + 4, 6, 'metal')
    train(sc, gx + 4, (3 + D) * T + 18, n=2, cargo=('cab', 'glass'))
    out = labelled(sc, 2, [(2 * T, 'normal: glass shell'), ((D + 6) * T, 'editing: shell hidden, free lots dotted'),
                           (tx * T, 'taken down: glass and metal back')],
                   'F. A 15x15 dome: normal, while the mayor edits it, and being taken down')
    z = side([labelled(sc.crop((4 * T, 5 * T, 16 * T, 17 * T)), 4, [(4, 'glass at 4x')]),
              labelled(sc.crop(((D + 8) * T, 5 * T, (D + 20) * T, 17 * T)), 4, [(4, 'editing at 4x')])])
    return out, z


def colony(night=False):
    """Two domes (19 and 15) linked by a people tube (centre line) and a water/air pipe (3 tiles north), a freight
    track from the pad into both domes' south ports, a robot train arriving at the small dome."""
    W, H = 50, 30
    sc = mars_ground(W, H, 0, 2)
    A = (2, 3, 19); B = (27, 5, 15)                             # (tx, ty, D): both centred on row 12
    rowc = 3 + 19 // 2
    trk = ({(tx, 27) for tx in range(11, 47)} | {(11, ty) for ty in range(22, 28)} | {(34, ty) for ty in range(20, 28)}
           | {(46, ty) for ty in range(8, 28)})
    track(sc, trk)
    paste(sc, building('moon_pad'), 42 * T, 3 * T)
    paste(sc, building('moon_lander'), 43 * T, 4 * T)
    for (i, j) in ((22, 21), (24, 21), (22, 23), (24, 23), (26, 23), (28, 23)):
        paste(sc, building('moon_solar'), i * T, j * T)
    if night: sc = Image.eval(sc, lambda v: v * 30 // 100)
    ax1 = (A[0] + A[2]) * T + 2; bx0 = B[0] * T - 2
    yc = rowc * T + 8; L = bx0 - ax1 + 8
    tube = Shell(ax1 - 4, yc - 12, L, 24, cyl('x', 0, L, 12, 5.5, 6), tube_look('tube'), shadow=SHADOW, sub=3)
    yp = yc - 3 * T
    pipe = Shell(ax1 - 4, yp - 8, L, 16, cyl('x', 0, L, 8, 2.6, 3), tube_look('pipe'), shadow=SHADOW, sub=3)
    for s in (tube, pipe): s.cast(sc, 0.3)
    pA = {p: ('closed', 'round') for p in ports_for(19)}
    pA[('E', 0)] = ('open', 'round'); pA[('E', -3)] = ('open', 'round'); pA[('S', 0)] = ('open', 'square')
    pA[('S', -3)] = ('closed', 'square'); pA[('S', 3)] = ('closed', 'square')
    pB = {p: ('closed', 'round') for p in ports_for(15)}
    pB[('W', 0)] = ('open', 'round'); pB[('W', -3)] = ('open', 'round'); pB[('S', 0)] = ('open', 'square')
    pB[('S', -3)] = ('closed', 'square'); pB[('S', 3)] = ('closed', 'square')
    draw_dome(sc, *A[:2], 19, night=night, ports=pA)
    tube.draw(sc, night); pipe.draw(sc, night)
    draw_dome(sc, *B[:2], 15, night=night, ports=pB)
    train(sc, 34 * T + 4, 21 * T + 2, n=3, night=night)
    return sc


def sheet_colony():
    day, night = colony(), colony(True)
    lab = [(2 * T, 'dome 19x19'), (21 * T, 'tube + pipe, port to port'), (27 * T, 'dome 15x15'),
           (42 * T, 'pad (Moon art)')]
    out = stack([labelled(day, 2, lab, 'G. Two domes: a people tube and a pipe join round ports; the robot train comes '
                                       'in at a square freight port; unused ports capped. Day'),
                 labelled(night, 2, [], 'Night: open ports and gates lit, capped ones dark (a red lamp on closed gates)')])
    zoom = side([labelled(day.crop((17 * T, 6 * T, 37 * T, 27 * T)), 3, [(4, 'ports, tube, pipe, train at 3x')]),
                 labelled(night.crop((17 * T, 6 * T, 37 * T, 27 * T)), 3, [(4, 'night')])])
    return out, zoom


def sheet_ports():
    """Port kinds close up on a 7x7 dome's east and south: round (people/air) and square (freight), capped and in
    use, day and night; and the one-kind reading (square takes a tube too)."""
    rows = []
    for night in (False, True):
        cells = []
        for (label, ports, link) in (
                ('round, capped', {('E', 0): ('closed', 'round'), ('S', 0): ('closed', 'round')}, None),
                ('round, tube in', {('E', 0): ('open', 'round'), ('S', 0): ('closed', 'round')}, 'tube'),
                ('square, closed', {('E', 0): ('closed', 'square'), ('S', 0): ('closed', 'square')}, None),
                ('square, rail in', {('E', 0): ('closed', 'square'), ('S', 0): ('open', 'square')}, 'rail'),
                ('one kind: square + tube', {('E', 0): ('open', 'square'), ('S', 0): ('closed', 'square')}, 'tube2')):
            D = 7
            sc = mars_ground(11, 11, 5 * len(cells), 12)
            if link == 'rail': track(sc, {(4, ty) for ty in range(8, 11)})
            if night: sc = Image.eval(sc, lambda v: v * 30 // 100)
            ex = []
            if link in ('tube', 'tube2'):
                x1 = 1 * T + D * T + (12 if link == 'tube2' else 1)
                L = 11 * T - x1 + 2
                ex.append(Shell(x1 - 2, 1 * T + D * T // 2 - 12, L, 24, cyl('x', 0, L, 12, 5.5, 6), tube_look('tube'),
                                sub=3))
            draw_dome(sc, 1, 1, D, night=night, ports=ports, extra_shells=ex)
            if link == 'rail': train(sc, 4 * T + 4, 8 * T + 6, n=1, night=night)
            cells.append(labelled(sc, 3, [(2, label)]))
        rows.append(side(cells))
    return stack([labelled(Image.new('RGB', (1, 1)), 1, [], 'P. Ports on a 7x7 dome: round for people/air, square '
                                                            'for freight; capped and in use; day, then night')] + rows)


if __name__ == '__main__':
    import sys
    which = sys.argv[1:] or ['e', 'f', 'g', 'p']
    if 'n' in which:
        for c in counts(): print('D=%d usable=%d lot tiles=%d buildings=%d ports=%d' % c)
    if 'e' in which:
        e, e2 = sheet_sizes(); e.save(os.path.join(HERE, 'sheet_e_sizes.png')); e2.save(os.path.join(HERE, 'sheet_e_sizes_zoom.png'))
    if 'f' in which:
        f, f2 = sheet_edit(); f.save(os.path.join(HERE, 'sheet_f_edit.png')); f2.save(os.path.join(HERE, 'sheet_f_edit_zoom.png'))
    if 'g' in which:
        g, g2 = sheet_colony(); g.save(os.path.join(HERE, 'sheet_g_colony.png')); g2.save(os.path.join(HERE, 'sheet_g_colony_zoom.png'))
    if 'p' in which: sheet_ports().save(os.path.join(HERE, 'sheet_p_ports.png'))
    print('ok')

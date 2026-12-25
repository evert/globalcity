"""Bake Mars' ice tent (the base's icemine there: it stands in for the Moon's pit) for the game: a see-through tent over
icy ground, three mirrors that throw the sun on it, a cold trap the vapour freezes in, a water tank and a pump house.

python3 art/prototype/mars/icetent.py          # the sprites, into client/public/assets
python3 art/prototype/mars/icetent.py sheet    # and a review sheet, into $SHEETS

buildings/mars_icemine.png             5x5, the sun on its mirrors; -night: its lights
buildings/mars_icemine-dark.png        the same without sun: its mirrors dull
buildings/mars_icemine-work.png        FRAMES frames at work: the light from the mirrors, frost growing on the trap
buildings/mars_icemine-dark-work.png   ... without sun: the frost alone
buildings/mars_icemine-ports.png       20 frames, what a port changes of it: tiles 0 to 4 of its north side, then east, south, west
buildings/mars_icemine-lit-ports.png   ... with the mirrors' light over them
"""
import os, sys
from dome import *  # noqa: F401,F403
import buildings as B
from buildings import valve
from freight import baked, ports_strip

FRAMES = 24
ICE, ICE2, ICE3 = (206, 228, 246), (160, 196, 230), (112, 156, 206)
BEAM, GLOW = (255, 250, 205), (255, 252, 215)
SEE = 0.65                                               # how much of the ice shows through the tent
CX, CY, RX, RY, UP = 28, 51, 24, 18, 9                   # the tent's hem: its middle and radii; how high it stands
MIRRORS = ((12, 22), (31, 18), (50, 22))                 # their feet


def mix(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def inside(pts):
    """The pixels of polygon `pts`."""
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    x0, y0 = int(min(xs)), int(min(ys))
    m = Image.new('L', (int(max(xs)) - x0 + 2, int(max(ys)) - y0 + 2), 0)
    ImageDraw.Draw(m).polygon([(a - x0, b - y0) for a, b in pts], fill=255)
    q = m.load()
    return [(x + x0, y + y0) for y in range(m.height) for x in range(m.width) if q[x, y]]


def tint(sc, pts, c, t):
    """`c` over polygon `pts`, `t` (0 to 1, or by pixel) of it."""
    p = sc.load()
    for x, y in inside(pts):
        if 0 <= x < sc.width and 0 <= y < sc.height: p[x, y] = mix(p[x, y][:3], c, t(x, y) if callable(t) else t)


# ---- its parts ------------------------------------------------------------------------------------------------------

def ice(x, y, night):
    if hsh('f', x, y) % 9 == 0 or hsh('i', x, y) % 23 == 0: return K(WHITE, night)
    v = (x + 2 * y + hsh('i', x // 7, y // 5) % 6) % 17
    return K(ICE3 if v == 0 else ICE2 if v < 5 or (x - y) % 19 == 0 else ICE, night)


def tent(sc, bx, by, night):
    """Eight sheets on poles over the ice, leaning up-right as all heights do, its hem under heaped soil."""
    cx, cy, N = bx + CX, by + CY, 8
    ways = [math.pi / 8 + i * 2 * math.pi / N for i in range(N)]
    def around(k, up=0): return [(round(cx + RX * k * math.cos(a) + up), round(cy + RY * k * math.sin(a) - up)) for a in ways]
    hem, top = around(1), around(0.5, UP)
    soil = [(round(cx + (RX + 3) * math.cos(a)), round(cy + (RY + 3) * math.sin(a))) for a in ways]
    shade_pts(sc, [(x + 5, y + 3) for x, y in hem])
    for x, y in inside(soil): px(sc, x, y, K(SAND if hsh('h', x, y) % 4 == 0 else DIRT, night))
    for x, y in inside(hem): px(sc, x, y, ice(x, y, night) if math.hypot((x - cx) / RX, (y - cy) / RY) < .86 else K(ICE3, night))
    for i in sorted(range(N), key=lambda i: hem[i][1] + hem[(i + 1) % N][1] - hem[i][0] - hem[(i + 1) % N][0]):
        j, a = (i + 1) % N, ways[i] + math.pi / N
        sun = max(0, -.55 * .72 * (math.cos(a) + math.sin(a)) + .63 * .69)
        tint(sc, [hem[i], hem[j], top[j], top[i]], K(mix((112, 124, 146), WHITE, min(1, .12 + sun * 1.05)), night), 1 - SEE * .8)
    tint(sc, top, K((250, 252, 255), night), 1 - SEE)
    for i in range(N):
        j = (i + 1) % N
        line(sc, [hem[i], top[i]], K(MID, night)); line(sc, [top[i], top[j]], K(LIGHT, night))
        line(sc, [hem[i], hem[j]], K(DARK if hem[i][1] + hem[j][1] > 2 * cy else LIGHT, night))


def mirror(sc, x, y, sun, night):
    """A round mirror on a post, its foot at (x, y), tipped to the south: bright in the sun, else dull."""
    shade_pts(sc, [(x, y), (x + 9, y - 2), (x + 12, y + 1), (x + 2, y + 2)])
    line(sc, [(x, y), (x + 4, y - 6)], K(DARK, night)); line(sc, [(x + 1, y), (x + 5, y - 6)], K(MID, night))
    rect(sc, x - 2, y, x + 3, y + 1, K(DARK, night))
    cx, cy, w, h = x + 5, y - 11, 7, 6
    ellipse(sc, cx - w, cy - h + 1, cx + w, cy + h + 1, K(DARK, night)); ellipse(sc, cx - w, cy - h, cx + w, cy + h, K(LIGHT, night), K(MID, night))
    for yy in range(cy - h + 1, cy + h):
        for xx in range(cx - w + 1, cx + w):
            e = ((xx - cx) / (w - .6)) ** 2 + ((yy - cy) / (h - .6)) ** 2
            if e >= 1: continue
            if sun: c = (255, 255, 238) if e < .45 else (255, 244, 180) if e < .8 else (222, 206, 140)
            else: c = (84, 90, 106) if e >= .8 else (146, 154, 170) if xx - cx + yy - cy < -4 else (120, 128, 146) if xx - cx + yy - cy < 1 else (102, 110, 128)
            px(sc, xx, yy, K(c, night))


def beams(sc, bx, by, f):
    """The mirrors' light on the tent's top, slowly rippling: frame `f`."""
    cx = bx + CX + UP
    for (x, y), to in zip(MIRRORS, ((-8, 43), (0, 41), (8, 43))):
        mx, my, tx, ty = bx + x + 5, by + y - 6, cx + to[0], by + to[1]
        def k(_, yy): return .28 + .06 * math.sin(2 * math.pi * ((yy - my) / 14 - f / 12))
        tint(sc, [(mx - 5, my), (mx + 5, my), (tx + 7, ty), (tx - 7, ty)], BEAM, k)
    tint(sc, [(cx - 9, by + 41), (cx + 9, by + 41), (cx + 6, by + 48), (cx - 6, by + 48)], GLOW, .44 + .05 * math.sin(2 * math.pi * f / 12))


def trap(sc, bx, by, f, night):
    """The cold trap: a ribbed drum on a duct from the tent, the vapour freezing on it, thicker up to its last frames, when it's cleared."""
    for x in range(bx + 50, bx + 56):
        for k, c in enumerate((LIGHT, WHITE, LIGHT, MID, MID, DARK)): px(sc, x, by + 46 + k, K(c, night))
    w, h = 12, 8
    grown = 0 if f is None else (f + 1) / (FRAMES - 3) if f < FRAMES - 3 else (FRAMES - 1 - f) / 3
    def frost(*at): return hsh('frost', *at) % 100 < grown * 70
    x, y = blk(sc, bx + 55, by + 41, w, w, h, roof=WHITE, west=LIGHT, south=MID, night=night)
    for u in range(1, w):
        for v in range(1, h):
            rib = u % 3
            B.swin(sc, x, y, w, u, v, K(WHITE if frost('s', u, v) else (DARK, ICE3, MID)[rib], night))
            if rib == 1 or frost('w', u, v): B.wwin(sc, x, y, u, v, K(ICE if frost('w', u, v) else MID, night))
    ellipse(sc, x + 1, y + 1, x + 10, y + 10, K(ICE2, night), K(MID, night))
    for j in range(2, 10):
        for i in range(2, 10):
            if (i - 5.5) ** 2 + (j - 5.5) ** 2 < 15 and frost('t', i, j): px(sc, x + i, y + j, K(WHITE, night))
    ellipse(sc, x + 4, y + 4, x + 7, y + 7, K(BLUE, night))


def house(sc, bx, by, night):
    x, y = blk(sc, bx, by, 14, 11, 7, roof=LIGHT, west=WHITE, south=MID, night=night)
    line(sc, [(x, y + 12), (x + 11, y + 12)], K(BLUE, night))
    for u in (3, 7): B.swin(sc, x, y, 11, u, 4, WARM if night else DARK)


# ---- its ports ------------------------------------------------------------------------------------------------------

def pipe(sc, x, y, n, ns, night):
    """`n` px of pipe from (x, y), its lit side, south or east."""
    for t in range(n):
        for k, c in enumerate(B.PIPE): px(sc, x + (k if ns else t), y + (t if ns else k), K(c, night))


def port(sc, bx, by, side, i, night):
    """A pipe in at tile i of a side: from the footprint's edge under a blue collar to what it goes into, through a valve
    house on the ground or by the tent, or straight into the trap, the tank or the pump house."""
    o = 16 * i + 5
    if side == 'n':
        at = (24, 22, 22, 22, 14)[i]
        pipe(sc, bx + o, by, at, True, night)
        pipe(sc, bx + o, by + at + 8, 44 - at - 8, True, night); valve(sc, bx + o - 2, by + at, night)
    elif side == 'w':
        at = (2, 2, 2, 3, 8)[i]
        if i < 2: pipe(sc, bx + 4, by + o + 7, 44 - o - 7, True, night)
        pipe(sc, bx, by + o, at, False, night); valve(sc, bx + at, by + o - 1, night)
    elif side == 'e':
        at = (64, 64, None, 66, None)[i]
        x = at + 9 if at else 60 if i == 2 else 70
        pipe(sc, bx + x, by + o, 80 - x, False, night)
        if i < 2: pipe(sc, bx + 66, by + o + 7, 44 - o - 7, True, night)
        if at: valve(sc, bx + at, by + o - 1, night)
    else:
        at = (64, 67, 66, None, None)[i]
        if at: valve(sc, bx + o - 2, by + at, night)
        pipe(sc, bx + o, by + (at + 8 if at else 72), 72 - at if at else 8, True, night)
    t = {'n': 2, 's': 76, 'w': 0 if i in (0, 1, 2) else 1, 'e': 77}[side]      # the collar, a px proud of the pipe
    for k in range(-1, 6):
        for u, c in ((t, DARK if k == 5 else MID if k == -1 else BLUE), (t + 1, DARK if k > 3 else MID)):
            px(sc, bx + (o + k if side in 'ns' else u), by + (u if side in 'ns' else o + k), K(c, night))


BEHIND = {('w', 0), ('w', 1), ('w', 2), ('e', 0), ('e', 1), ('e', 2)} | {('n', i) for i in range(5)}


def ice_tent(sc, bx, by, night, sun=True, f=None, port_at=None):
    """All of it: by the sun or not, at frame `f` of its work (none: standing still), a pipe in at `port_at` (side, tile)."""
    def ports(which):
        if port_at in which: port(sc, bx, by, *port_at, night)
    ports(BEHIND)
    for x, y in MIRRORS: mirror(sc, bx + x, by + y, sun, night)
    tent(sc, bx, by, night)
    if sun and f is not None: beams(sc, bx, by, f)
    trap(sc, bx, by, f, night)
    ports({('w', 3), ('w', 4), ('s', 0), ('s', 1), ('s', 2), ('s', 4), ('e', 3), ('e', 4)})
    sphere(sc, bx + 69, by + 66, 7, night, band=BLUE)
    house(sc, bx + 44, by + 61, night)
    ports({('s', 3)})
    lamp(sc, bx + 61, by + 30, night)


def strip(sun):
    out = Image.new('RGBA', (5 * T * FRAMES, 5 * T))
    for f in range(FRAMES): out.paste(baked(5, 5, lambda sc, x, y, n: ice_tent(sc, x, y, n, sun, f))[0], (5 * T * f, 0))
    return out


def pictures():
    day, night = baked(5, 5, ice_tent)
    return {
        '': day,
        '-night': night,
        '-dark': baked(5, 5, lambda sc, x, y, n: ice_tent(sc, x, y, n, sun=False))[0],
        '-work': strip(True),
        '-dark-work': strip(False),
        '-ports': ports_strip(5, lambda sc, x, y, n, port: ice_tent(sc, x, y, n, port_at=port)),
        '-lit-ports': ports_strip(5, lambda sc, x, y, n, port: ice_tent(sc, x, y, n, f=0, port_at=port)),
    }


def sheet(pics):
    """By day still and at work, by night, and with a pipe in at each of its tiles, beside the air plant."""
    S = 5 * T
    tube = Image.open(os.path.join(ASSETS, 'vehicles', 'marspipe.png')).convert('RGBA')
    air = building('mars_airplant')
    g = mars_ground(43, 36, 3, 1)
    def cut(name, f): return pics[name].crop((S * f, 0, S * f + S, S))
    for i, im in enumerate((pics[''], cut('-work', 4), cut('-work', 20), pics['-dark'], cut('-dark-work', 20))): paste(g, im, 16 + i * 112, 16)
    paste(g, air, 16 + 5 * 112, 32)
    for n in range(20):
        side, i = n // 5, n % 5
        x, y = 16 + i * 128, 128 + side * 112
        paste(g, cut('-work', 8), x, y); paste(g, cut('-lit-ports', n), x, y)
        m = 5 if side in (0, 2) else 10
        px_, py = [(x + 16 * i, y - 16), (x + S, y + 16 * i), (x + 16 * i, y + S), (x - 16, y + 16 * i)][side]
        paste(g, tube.crop((m * T, 0, m * T + T, T)), px_, py)
    g.resize((g.width * 3, g.height * 3), Image.NEAREST).save(os.path.join(SHEETS, 'icetent.png'))


if __name__ == '__main__':
    pics = pictures()
    for name, im in pics.items():
        im.save(os.path.join(OUT, f'mars_icemine{name}.png'), optimize=True)
        print('mars_icemine' + name, im.size)
    if 'sheet' in sys.argv: sheet(pics)

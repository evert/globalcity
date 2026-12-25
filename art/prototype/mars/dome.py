"""Bake the domes (SIZES) and their rooms for the game, out of the approved colony art (buildings.py, domes2.py).

python3 art/prototype/mars/dome.py          # the sprites, into client/public/assets/buildings
python3 art/prototype/mars/dome.py sheet    # and review sheets, into $SHEETS

For each size, mars_dome7.png is the floor and its footing ring, just the footprint: the building's own image. The rest stands on a
canvas with room round the footprint, (LEFT, TOP) px to its top-left corner: heights go up-right past it.
  mars_dome7-glass.png    the shell and the ground's shadow
  mars_dome7-back.png     the two square ports behind its rooms (north, east), closed
  mars_dome7-front.png    the two before them (south, west)
  mars_dome7-port-<n|e|s|w>.png   where a pipe goes into a gate: a valve house against it, as the air plant's ports
  mars_dome7-square.png   what stands in the middle: a tree and benches; from 11 tiles a park of 3x3 tiles, with a pond
  mars_room_<id>.png      a room, on its own footprint; quarters have three looks: -2, -3 (`look`, client marsdome.ts roomImage)
Each has a -night.png with only its lights, as every building's (the game dims the day picture).
"""
import os, sys
from buildings import *  # noqa: F401,F403
import buildings as B
import domes2 as D2

# (the sheets' green, the brightest of the 14 colours, shouts over a whole greenhouse: two duller ones in a dome)
B.GRASS, B.FOREST = (74, 146, 58), (34, 92, 40)

OUT = os.path.join(ASSETS, 'buildings')
SHEETS = os.environ.get('SHEETS', '.')
LEFT, TOP, RIGHT, BOTTOM = 8, 32, 32, 8
SIZES = (7, 11)
D = 7                      # (the one a sheet shows where it doesn't say)
# (things lean up-right: the ports at the north and the east stand behind the rooms)
BACK, FRONT = 'NE', 'SW'
ROOMS = {'quarters': (2, 2, 3), 'greenhouse': (2, 2, 0)}
# (the sheets' own greenhouse is 4x2)
DRAWN = {'greenhouse': 'greenhouse2', 'quarters': 'quarters1', 'quarters-2': 'quarters2', 'quarters-3': 'quarters3'}


def look(kind, x):
    """The picture of the room in column x: quarters by where they stand."""
    n = x % 3
    return kind if kind != 'quarters' or not n else f'quarters-{n + 1}'


def matte(w, h, draw):
    """draw(scene) over black and over white: the two give its colours and how see-through it is."""
    a = Image.new('RGB', (w, h), (0, 0, 0)); b = Image.new('RGB', (w, h), (255, 255, 255))
    draw(a); draw(b)
    pa, pb = a.load(), b.load()
    out = Image.new('RGBA', (w, h)); po = out.load()
    for y in range(h):
        for x in range(w):
            ca, cb = pa[x, y], pb[x, y]
            al = min(1, 1 - sum(cb[i] - ca[i] for i in range(3)) / 765)
            if al > 0.004: po[x, y] = tuple(max(0, min(255, round(v / al))) for v in ca) + (round(al * 255),)
    return out


def lights(day, night):
    """The night picture's lights alone: what is brighter by night than the day picture dimmed, or stays bright."""
    out = Image.new('RGBA', day.size); p = out.load(); d, n = day.load(), night.load()
    for y in range(day.height):
        for x in range(day.width):
            c, e = n[x, y], d[x, y]
            if c[3] < 200 or c[1] > c[0] * 1.3: continue         # (plants aren't lights)
            if max(c[:3]) >= 170 and (e[3] < 200 or sum(c[:3]) > sum(e[:3]) * 0.6): p[x, y] = c[:3] + (255,)
    return out


def canvas_size(w, h): return LEFT + w * T + RIGHT, TOP + h * T + BOTTOM


def ring(sc, ox, oy, D, night):
    c = D * T / 2; r = c - 1; p = sc.load()
    for y in range(D * T):
        for x in range(D * T):
            d = math.hypot(x + 0.5 - c, y + 0.5 - c)
            if r - 2.2 <= d <= r: p[ox + x, oy + y] = K(LIGHT if (x + y) < D * T * 0.9 else MID, night)
            elif r < d <= r + 1: p[ox + x, oy + y] = DARK


PARK = 24                  # px, how far out the park in the middle goes: its 3x3 tiles


def park_ground(sc, D, night):
    """The paving of a dome with a park: a grey walk from each gate, and round the park, with a kerb."""
    c = D * T / 2; r = c - 1; p = sc.load()
    for y in range(D * T):
        for x in range(D * T):
            dx, dy = abs(x + .5 - c), abs(y + .5 - c); d = math.hypot(dx, dy)
            if d > r - 7: continue
            walk = min(dx, dy)
            if d < PARK or walk < 5: p[x, y] = K(B.brick(x, y, True), night, .45)
            elif walk < 6 or d < PARK + 1: p[x, y] = K(darken(LIGHT, .7), night, .45)


def floor(sc, D, night):
    B.paving(sc, 0, 0, D, night)
    if D >= 11: park_ground(sc, D, night)
    c = D * T // 2; rr = c - 8
    for a in range(0, 360, 360 // (D + 1)):
        t = math.radians(a)
        lamp(sc, int(c + rr * math.cos(t)), int(c + rr * math.sin(t)), night)
    ring(sc, 0, 0, D, night)


def glass(sc, D, night):
    if not night: D2.ground_shadow(sc, LEFT, TOP, D)
    Shell(LEFT, TOP, D * T, D * T, D2.dome_z(D), D2.clear_glass(D), sub=6).draw(sc, night)
    if night: D2.rim_lamps(sc, LEFT, TOP, D)


def gates(sc, D, night, sides='NESW'):
    for (side, k) in D2.ports_for(D):
        if side in sides: D2.gate(sc, LEFT, TOP, D, side, k, 'closed', night)


def port(sc, D, night, side):
    """A pipe into the gate at `side`: a valve house out of its outer face, a blue collar where the pipe goes in."""
    m, far = D * T // 2 - 8 + 5, D * T
    ns = side in 'ns'
    def dot(t, k, c): px(sc, LEFT + (m + k if ns else t), TOP + (t if ns else m + k), K(c, night))
    at = {'n': -12, 'w': -6, 's': far - 3, 'e': far + 2}[side]                  # the house's first px, 8 deep
    for t in range(at + 8, at + 14) if side == 'e' else range(at - 4, at) if side == 'n' else ():
        for k, c in enumerate(B.PIPE): dot(t, k, c)
    gx, gy, w, d = (m - 2, at, 9, 8) if ns else (at, m - 1, 8, 8)
    x, y = B.blk(sc, LEFT + gx, TOP + gy, w, d, 4, roof=WHITE, west=LIGHT, south=MID, night=night)
    rect(sc, x + 3, y + 3, x + 5, y + 5, K(BLUE, night)); px(sc, x + 3, y + 3, K(B.WATER, night))
    t = {'n': at - 2, 'w': at - 2, 's': at + 8, 'e': at + 12}[side]
    for k in range(-1, 6):
        dot(t, k, DARK if k == 5 else MID if k == -1 else BLUE); dot(t + 1, k, DARK if k > 3 else MID)


def park(sc, D, night):
    """The middle 3x3 tiles of a big dome: a round lawn in four parts, walks from the gates to a round pond with a
    fountain, trees and flower beds, benches at the water."""
    cx, cy = LEFT + D * T // 2, TOP + D * T // 2
    lawn, shade, water = (96, 158, 72), (74, 136, 58), (92, 132, 190)
    for y in range(-PARK, PARK):
        for x in range(-PARK, PARK):
            d = math.hypot(x + .5, y + .5); walk = min(abs(x + .5), abs(y + .5))
            if 13 < d < PARK - 1.5 and walk > 3:
                c = B.FOREST if d > PARK - 2.5 else shade if hsh('lawn', x // 2, y // 2) % 5 == 0 or (x + y) % 8 < 1 else lawn
                px(sc, cx + x, cy + y, K(c, night, .35))
            elif d < 9.5:                                                     # the pond, in a stone rim
                c = (WHITE if x + y < -5 else LIGHT if x + y < 5 else MID) if d > 8 else darken(water, .8) if d > 6.8 and x + y < 0 else water
                px(sc, cx + x, cy + y, K(c, night, .4))
    for (x, y) in ((-1, -1), (0, -1), (-1, 0), (0, 0)): px(sc, cx + x, cy + y, K(WHITE, night, .75))
    for (x, y) in ((1, -3), (3, -1), (-3, 1), (0, 3), (-3, -3), (3, 2), (-5, 3), (4, 5)): px(sc, cx + x, cy + y, K(darken(WHITE, .85), night))
    for (x, y, big) in ((-17, -13, True), (-9, -19, True), (11, -15, True), (14, -9, False), (-18, 8, True), (-10, 15, True), (8, 15, True), (15, 7, True)):
        B.tree(sc, cx + x, cy + y, night, big)
    for (x, y, c) in ((-11, -11, RED), (7, -12, YELLOW), (-12, 10, YELLOW), (10, 11, RED)):          # a flower bed in each part
        for (i, j) in ((0, 0), (2, 0), (1, 1), (3, 1), (0, 2)): px(sc, cx + x + i, cy + y + j, K(c if (i + j) % 2 == 0 else WHITE, night, .4))
    for (x, y) in ((-14, -5), (11, -5), (-14, 3), (11, 3)): B.bench(sc, cx + x, cy + y, night)
    for (x, y) in ((-4, -12), (3, -12), (-4, 11), (3, 11), (-22, -4), (21, 3), (3, -22), (-4, 21)): lamp(sc, cx + x, cy + y, night)
    B.people(sc, [(cx - 1, cy - 15), (cx + 1, cy + 16), (cx + 17, cy + 1), (cx - 12, cy - 1)], night)


def square(sc, D, night):
    if D >= 11: return park(sc, D, night)
    c = D * T // 2; ox, oy = LEFT, TOP
    B.tree(sc, ox + c - 2, oy + c - 3, night, True)
    B.bench(sc, ox + c - 9, oy + c + 5, night); B.bench(sc, ox + c + 5, oy + c - 7, night)


def dome_pictures(D):
    """A dome's own: name -> [day, night]."""
    S = canvas_size(D, D); at = f'dome{D}'
    parts = {at: ((D * T, D * T), floor), f'{at}-glass': (S, glass), f'{at}-back': (S, lambda sc, D, n: gates(sc, D, n, BACK)),
             f'{at}-front': (S, lambda sc, D, n: gates(sc, D, n, FRONT)), f'{at}-square': (S, square),
             **{f'{at}-port-{s}': (S, lambda sc, D, n, s=s: port(sc, D, n, s)) for s in 'nesw'}}
    return {name: [matte(*size, lambda sc, n=n: fn(sc, D, n)) for n in (False, True)] for name, (size, fn) in parts.items()}


def pictures():
    out = {}
    for d in SIZES: out |= dome_pictures(d)
    for kind, (w, h, step) in [*ROOMS.items(), *((f'quarters-{i}', ROOMS['quarters']) for i in (2, 3))]:
        out['room_' + kind] = [matte(*canvas_size(w, h), lambda sc, n=n: B.draw_building(sc, DRAWN.get(kind, kind), LEFT, TOP, step, n)) for n in (False, True)]
    return {k: (day, lights(day, night)) for k, (day, night) in out.items()}


def shown(pics, rooms, glass_on, night, up=1.0, D=D):
    """A dome as the game is to draw it: the floor, the ports at the back, the square, the rooms north to south, the glass, the ports in front; by night
    dimmed as the map is, the lights on top. `up`: built this far, from the ground up."""
    im = Image.new('RGBA', canvas_size(D, D)); lit = Image.new('RGBA', im.size)
    def put(name, x, y):
        im.alpha_composite(pics[name][0], (x, y)); lit.alpha_composite(pics[name][1], (x, y))
    put(f'dome{D}', LEFT, TOP)
    put(f'dome{D}-back', 0, 0)
    put(f'dome{D}-square', 0, 0)
    for k, x, y in sorted(rooms, key=lambda r: (r[2] + ROOMS[r[0]][1], -r[1])): put('room_' + look(k, x), x * T, y * T)
    if glass_on: put(f'dome{D}-glass', 0, 0)
    put(f'dome{D}-front', 0, 0)
    if up < 1:
        ghost = im.copy(); ghost.putalpha(im.getchannel('A').point(lambda a: a * 2 // 5))
        cut = round(im.height * (1 - up)); ghost.paste(im.crop((0, cut, im.width, im.height)), (0, cut)); im = ghost
    if night:
        a = im.getchannel('A'); im = Image.blend(im, Image.new('RGBA', im.size, (6, 10, 34, 255)), 0.6); im.putalpha(a)
        im.alpha_composite(lit)
    return im


FOUR = [('quarters', 2, 1), ('quarters', 4, 2), ('quarters', 1, 3), ('quarters', 3, 4)]
MIXED = [('quarters', 2, 1), ('greenhouse', 4, 2), ('greenhouse', 1, 3), ('quarters', 3, 4)]


_AT = [(3, 1), (6, 2), (8, 3), (2, 3), (1, 6), (7, 6), (3, 7), (6, 8)]
EIGHT = [('quarters', x, y) for x, y in _AT]
EIGHT_MIXED = [('greenhouse' if i % 2 else 'quarters', x, y) for i, (x, y) in enumerate(_AT)]


def sheet11(pics):
    rows = []
    for night in (False, True):
        g = mars_ground(64, 15)
        if night: g = Image.blend(g, Image.new('RGB', g.size, (6, 10, 34)), 0.6)
        for i, (rooms, on) in enumerate(((EIGHT, True), (EIGHT_MIXED, True), (EIGHT_MIXED, False), ([], True))):
            paste(g, shown(pics, rooms, on, night, D=11), 16 + i * 212 - LEFT, 44 - TOP)
        paste(g, shown(pics, MIXED, True, night), 16 + 4 * 212 - LEFT, 108 - TOP)
        rows.append(g)
    one = stack(rows)
    one.resize((one.width * 2, one.height * 2), Image.NEAREST).save(os.path.join(SHEETS, 'dome11-2x.png'))


def sheet(pics):
    rows = []
    for night in (False, True):
        g = mars_ground(56, 10)
        if night: g = Image.blend(g, Image.new('RGB', g.size, (6, 10, 34)), 0.6)
        x = 16
        for rooms, on, up in ((FOUR, True, 1), (MIXED, True, 1), (MIXED, False, 1), ([], True, 1), ([], True, 0.45)):
            paste(g, shown(pics, rooms, on, night, up), x - LEFT, 40 - TOP); x += 144
        for name, w in (('mars_habitat', 3), ('mars_workshop', 4)):
            b = building(name)
            if night:
                a = b.getchannel('A'); b = Image.blend(b, Image.new('RGBA', b.size, (6, 10, 34, 255)), 0.6); b.putalpha(a)
                n = building(name + '-night').crop((0, 0) + b.size); b.alpha_composite(n)
            paste(g, b, x, 88); x += w * T + 16
        rows.append(g)
    one = stack(rows)
    one.save(os.path.join(SHEETS, 'dome-1x.png'))
    one.resize((one.width * 2, one.height * 2), Image.NEAREST).save(os.path.join(SHEETS, 'dome-2x.png'))


if __name__ == '__main__':
    pics = pictures()
    for name, (day, night) in pics.items():
        day.save(os.path.join(OUT, f'mars_{name}.png'), optimize=True)
        if night.getbbox(): night.save(os.path.join(OUT, f'mars_{name}-night.png'), optimize=True)
        print('mars_' + name, day.size, 'lights' if night.getbbox() else 'no lights')
    if 'sheet' in sys.argv: sheet(pics); sheet11(pics)

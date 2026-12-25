"""The sheets of the steel sketches (iron.py, meteorite.py), for the user to pick from.

SHEETS=<folder> python3 art/prototype/mars/iron_sheet.py     # iron-mines, -smelters, -cars, -meteorite, -scene...
"""
import sys
import train_concepts as C
from dome import EIGHT_MIXED, LEFT, MIXED, SHEETS, TOP as DOME_TOP, look, pictures, shown
from iron import *  # noqa: F401,F403
from iron import mine_a, mine_b, smelter_a, smelter_b, soil_car, steel_car, PADL, PADT
from maglev import last
from soilmine import Mine
import meteorite as M

TOP_ = 8
CAP = dict(size=20, pad=30)
TRACK = C.track_sheet(C.guideway, 2)
BUILT = {}


def built(fn, run=True):
    k = fn.__name__, run
    if k not in BUILT: BUILT[k] = fn(run).picture()
    return BUILT[k]


def put(sc, fn, tx, ty, run=True): sc.put(*built(fn, run), tx * T - PADL, ty * T - PADT)


def stands(sc, name, tx, ty, frame=None):
    im = building(name); w = im.height if frame is not None else im.width
    im = im.crop(((frame or 0) * w, 0, (frame or 0) * w + w, im.height)); lit = Image.new('RGBA', im.size)
    for n in (name, name.replace('-work', '')):
        try: lit.alpha_composite(building(n + '-night').crop((0, 0) + im.size)); break
        except FileNotFoundError: pass
    sc.put(im, lit, tx * T, ty * T)


def train(sc, P, front, cars):
    row = []
    for i, m in enumerate(cars):
        x, y, vx, vy = C.along(P, front - i * C.GAP * T); row.append((y, x, m, C.dirs(vx, vy)))
    for y, x, m, h in sorted(row, key=lambda r: (r[0], -r[1])): sc.put(*C.turned_car(m, TOP_, h), round(x - 16), round(y - 16))


def big(im, k): return im.resize((im.width * k, im.height * k), Image.NEAREST)


def sheet_of(name, designs):
    """Each design by day, by night at work, and by night standing still, at 4x; each at 1x."""
    rows = []
    for fn, title, axis, at in designs:
        def scene(night, run=True):
            s = 5 if 'mine' in fn.__name__ else 4; w, h = s + 3, s + 3
            g = mars_ground(w, h, 6, 3)
            C.lay(g, TRACK, {(i, at + 1) if axis == 'x' else (at + 1, i) for i in range(-1, w + 1)}); sc = C.Scene(g); put(sc, fn, 1, 1 + (s == 4), run)
            return sc.done(night)
        pics = [scene(False), scene(True), scene(True, False)]
        rows.append(side([C.captioned(p, 4, [(0, t)], **CAP) for p, t in zip(pics, (title + ', day', 'night, at work', 'night, standing still'))]
                         + [C.captioned(stack(pics[:2], 6), 1, [(0, '1x')], **CAP)], 12))
    stack(rows, 20).save(os.path.join(SHEETS, name))


def scene(which, night=False):
    """The base: mine, smelter, freight station on one line, among what stands in a base now."""
    g = mars_ground(42, 24, 3, 2); PICS = scene.pics
    if which == 1:
        line_ = [(x, 10) for x in range(1, 17)] + [(16, y) for y in range(11, 19)] + [(x, 18) for x in range(17, 31)]
        C.lay(g, TRACK, set(line_)); sc = C.Scene(g)
        put(sc, mine_a, 2, 6); put(sc, smelter_b, 13, 12); C.put_station(sc, 'base', 23, 18); C.put_dome(sc, PICS, 22, 6)
        stands(sc, 'mars_habitat', 31, 6); stands(sc, 'mars_icemine-work', 33, 12, 6); stands(sc, 'mars_workshop', 31, 19)
        trains = [(9.8 * T, (C.lev, soil_car, last(soil_car))), (27.2 * T, (C.lev, steel_car, last(steel_car)))]
    else:
        line_ = [(5, y) for y in range(2, 15)] + [(x, 14) for x in range(6, 29)]
        C.lay(g, TRACK, set(line_)); sc = C.Scene(g)
        put(sc, mine_b, 2, 3); stands(sc, 'mars_habitat', 11, 7); C.put_dome(sc, PICS, 19, 4); put(sc, smelter_a, 11, 14); C.put_station(sc, 'base', 21, 14)
        stands(sc, 'mars_icemine-work', 29, 7, 6); stands(sc, 'mars_workshop', 28, 16)
        trains = [(11.8 * T, (C.lev, soil_car, last(soil_car))), (26.2 * T, (C.lev, steel_car, last(steel_car)))]
    P = C.rail_line(line_)
    for front, cars in trains: train(sc, P, front, cars)
    return sc.done(night)


def cars():
    rows = []
    for name, ms in (('Soil: mine to smelter', (C.lev, soil_car, last(soil_car))), ('Steel: smelter to station', (C.lev, steel_car, last(steel_car))),
                     ('Now in the game: food, steel coils', (C.lev, C.lev_food, last(C.lev_steel)))):
        g = mars_ground(14, 6, 5, 7)
        C.lay(g, TRACK, {(x, 1) for x in range(-1, 6)} | {(7, y) for y in range(-1, 7)} | {(9 + i // 2, (i + 1) // 2) for i in range(12)}); sc = C.Scene(g)
        train(sc, [(0, 24), (96, 24)], 84, ms); train(sc, [(120, 96), (120, 0)], 80, ms)
        r = math.sqrt(.5); train(sc, C.rail_line([(9 + i // 2, (i + 1) // 2) for i in range(10)]), 72, ms)
        rows.append(side([C.captioned(g, 5, [(0, name)], **CAP), C.captioned(g, 1, [(0, '1x')], **CAP)], 12))
    stack(rows, 16).save(os.path.join(SHEETS, 'iron-cars.png'))


def meteorites():
    out = []
    for name, rows in (('A: pitted loaf', M.LOAF), ('B: hollowed block', M.BLOCK)):
        g = mars_ground(13, 8, 7, 2)
        for i, (x, y) in enumerate(((1, 1), (4, 0), (10, 1), (2, 5), (4, 4), (8, 6), (11, 5), (8, 2))): paste(g, M.boulder(i), x * T - 2, y * T - 2)
        paste(g, M.sprite(rows), 6 * T, 3 * T)
        out.append((name, g))
    top = side([C.captioned(g, 3, [(0, n)], **CAP) for n, g in out] + [C.captioned(stack([g for _, g in out], 6), 1, [(0, '1x')], **CAP)], 12)
    g = mars_ground(8, 5, 4, 9)
    for i, (x, y) in enumerate(((0, 0), (6, 3), (5, 0))): paste(g, M.boulder(i + 2), x * T, y * T)
    paste(g, M.rover(), 24, 34); paste(g, M.rover(west=True), 72, 34); paste(g, M.rover(False), 48, 58)
    parts = [C.captioned(g, 6, [(0, 'On the base rover (below: without)')], **CAP)]
    for night in (False, True):
        w = mars_ground(6, 5, 2, 8); sc = C.Scene(w); sc.put(*M.workshop(), 16, 8); parts.append(C.captioned(sc.done(night), 6, [(0, 'Workshop melting it' + (', night' if night else ''))], **CAP))
    stack([top, side(parts, 12)], 16).save(os.path.join(SHEETS, 'iron-meteorite.png'))


def shown_dome(sc, tx, ty, D, rooms):
    """Any dome, with its rooms, as the game draws it."""
    P = scene.pics; at = f'dome{D}'
    day = shown(P, rooms, True, False, D=D); lit = Image.new('RGBA', day.size)
    lit.alpha_composite(P[at][1], (LEFT, DOME_TOP)); lit.alpha_composite(P[at + '-back'][1])
    for k, x, y in rooms: lit.alpha_composite(P['room_' + look(k, x)][1], (x * T, y * T))
    for q in ('-glass', '-front'): lit.alpha_composite(P[at + q][1])
    sc.put(day, lit, tx * T - LEFT, ty * T - DOME_TOP)


def sizes():
    """The mine at 7x7 and at 9x9, each in the same base."""
    rows = []
    mines = {n: Mine(n).pictures([33]) for n in (7, 9)}
    for night in (False, True):
        row = []
        for n in (7, 9):
            g = mars_ground(36, 22, 3, 5)
            line_ = [(x, 10) for x in range(0, 14)] + [(14, y) for y in range(10, 18)] + [(x, 18) for x in range(14, 30)]
            C.lay(g, TRACK, set(line_)); sc = C.Scene(g)
            _, lit, (at_work,) = mines[n]
            sc.put(at_work, lit, 1 * T - PADL, (11 - n) * T - PADT)
            shown_dome(sc, 24, 2, 11, EIGHT_MIXED); shown_dome(sc, 16, 6, 7, MIXED)
            put(sc, smelter_b, 11, 13); stands(sc, 'mars_habitat', 28, 14); C.put_station(sc, 'base', 20, 18)
            P = C.rail_line(line_)
            train(sc, P, 13.4 * T, (C.lev, soil_car, last(soil_car)))
            row.append(sc.done(night))
        rows.append(row)
    for k in (1, 3):
        out = [side([C.captioned(im, k, [(0, f'{n}x{n}' + (', night' if night else ''))], **CAP) for im, n in zip(row, (7, 9))], 12) for night, row in enumerate(rows)]
        stack(out, 12).save(os.path.join(SHEETS, f'mine-sizes-{k}x.png'))


def final(n=9, k=3):
    """The baked sprites as the game has them: every frame at work, by day and by night, a moving picture; and still."""
    names = ('soilmine', 'smelter', 'workshop'); W, H = n + 16, n + 3
    dock = n                                             # the mine's track, tiles down
    ground = mars_ground(W, H, 5, 2)
    C.lay(ground, TRACK, {(x, dock) for x in range(-1, n + 3)} | {(n + 6, y) for y in range(-1, H + 1)})
    at = {'soilmine': (T - PADL, T - PADT), 'smelter': ((n + 3) * T - PADL, 3 * T - PADT), 'workshop': ((n + 10) * T, 4 * T)}
    load = lambda q: building('mars_' + q)
    lits = {'soilmine': load('soilmine-night'), 'smelter': load('smelter-night'), 'workshop': load('workshop-melt-night').crop((0, 0, 64, 64))}
    works = {'soilmine': load('soilmine-work'), 'smelter': load('smelter-work'), 'workshop': load('workshop-melt')}
    count = {'soilmine': 64, 'smelter': 16, 'workshop': 64}
    def shot(f, night):
        sc = C.Scene(ground.copy())
        for q in names:
            w = works[q].width // count[q]; i = (f or 0) % count[q]
            im = (load(q) if q != 'workshop' else load(q).crop((0, 0, 64, 64))) if f is None else works[q].crop((i * w, 0, i * w + w, works[q].height))
            sc.put(im, lits[q] if f is not None else Image.new('RGBA', im.size), *at[q])
        for i, (x, y) in enumerate(((n + 9, 1), (n + 14, 1), (n + 9, H - 2))): drop_rock(sc, i, x, y)
        sc.put(load('meteorite'), Image.new('RGBA', (16, 16)), (n + 12) * T, 1 * T)
        return sc.done(night)
    def drop_rock(sc, i, x, y): sc.put(M.boulder(i), Image.new('RGBA', (22, 22)), x * T - 2, y * T - 2)
    for night in (False, True):
        fr = [big(shot(f, night), k).convert('P', palette=Image.ADAPTIVE, colors=255, dither=0) for f in range(64)]
        fr[0].save(os.path.join(SHEETS, f'final-{n}x{n}-{"night" if night else "day"}.gif'), save_all=True, append_images=fr[1:], duration=200, loop=0)
    stack([C.captioned(big(shot(f, night), k), 1, [(0, t)], **CAP) for f, night, t in ((None, False, 'Standing still'), (5, False, 'At work'), (36, True, 'At work, night'), (None, True, 'Standing still, night'))], 12) \
        .save(os.path.join(SHEETS, f'final-{n}x{n}.png'))


if __name__ == '__main__':
    scene.pics = pictures()
    if 'sizes' in sys.argv: sizes(); sys.exit()
    if 'final' in sys.argv: final(int(sys.argv[2])); sys.exit()
    cars(); meteorites()
    sheet_of('iron-mines.png', [(mine_a, 'Mine A: terraces', 'x', 4), (mine_b, 'Mine B: lanes', 'y', 3)])
    sheet_of('iron-smelters.png', [(smelter_a, 'Smelter A: open plant', 'x', 1), (smelter_b, 'Smelter B: melt hall', 'y', 3)])
    for n in (1, 2):
        day = scene(n); day.save(os.path.join(SHEETS, f'iron-scene{n}-1x.png')); big(day, 3).save(os.path.join(SHEETS, f'iron-scene{n}-3x.png'))
        big(scene(n, True), 3).save(os.path.join(SHEETS, f'iron-scene{n}-night-3x.png'))

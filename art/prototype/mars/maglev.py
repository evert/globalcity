"""Bake the maglev, its track and the freight stations for the game, out of the approved concepts (train_concepts.py,
train_station.py).

python3 art/prototype/mars/maglev.py          # the sprites, into client/public/assets

vehicles/marstrain.png            32 px frames, eight headings across (north, then clockwise), a row for each car: the
                                  engine, then for each good (CARGO) its car, and that car as the train's last
vehicles/marstrain-night.png      their lights alone: a row for the engine going first, one for it going last, then for
                                  each good its car last, and its car last with the train running backwards
vehicles/marstrack.png            16 px tiles: row 0 by the sides joined (north 1, east 2, south 4, west 8); row 1 the
                                  diagonals, as raildiagonal.ts counts them (corner * 3 + on - 1)
buildings/mars_freight.png        the base's station, 5 x 2 tiles, on a canvas with room for what stands out past them
                                  (half a tile to the west and south, one to the north, one and a half to the east)
buildings/mars_station_{n,e,s,w}.png   a dome's, at each of its gates (5 x 2, or 2 x 5); all with -night: their lights
"""
import os
import train_concepts as C
from train_concepts import FRAME, HEAD, HULL, INK, OCHRE, TAIL, WIN, guideway, lev, lev_food, track_sheet, turned_car
from iron import soil_car, steel_car
from freight import OUT, VEHICLES
from train_station import Station
from PIL import Image

TOP = 8
CARGO = [lev_food, soil_car, steel_car]                 # (marsfreight.ts CARS_DRAWN)


def going_last(u, v, z):
    """The engine at the train's end: red where it shines white."""
    c = lev(u, v, z)
    return TAIL if c == HEAD else c


def last(car):
    """A car as the train's last: its rear closed, with a window and two red lamps."""
    def model(u, v, z):
        if u > -6: return car(u, v, z)
        half = 3 - (.8 if z == 6 else 0) - max(0, -u - 8) * .4
        if u < -10 or abs(v) > half or not 2 <= z <= 6 - max(0, -u - 7) * .7: return None
        if z == 2: return C.COAL
        if u < -8 and z == 3 and abs(v) > .9: return TAIL
        if u < -7 and z >= 4: return WIN
        return OCHRE if z == 3 else HULL
    return model


def leading(car):
    """... which goes first when the train runs backwards: its lamps white."""
    m = last(car)
    return lambda u, v, z: HEAD if m(u, v, z) == TAIL else m(u, v, z)


def about(model):
    """Turned round: its rear ahead."""
    f = lambda u, v, z: model(-u, -v, z)
    f.beams = 1
    return f


def sheet(rows):
    out = Image.new('RGBA', (FRAME * 8, FRAME * len(rows)))
    for j, row in enumerate(rows):
        for k in range(8): out.paste(row(k), (k * FRAME, j * FRAME))
    return out


if __name__ == '__main__':
    day = [lambda k: turned_car(lev, TOP, k)[0]]
    night = [lambda k: turned_car(lev, TOP, k)[1], lambda k: turned_car(going_last, TOP, k)[1]]
    for car in CARGO:
        day += [lambda k, c=car: turned_car(c, TOP, k)[0], lambda k, c=car: turned_car(last(c), TOP, k)[0]]
        night += [lambda k, c=car: turned_car(last(c), TOP, k)[1], lambda k, c=car: turned_car(about(leading(c)), TOP, (k + 4) % 8)[1]]
    for name, im in (('marstrain', sheet(day)), ('marstrain-night', sheet(night)), ('marstrack', track_sheet(guideway, 2))):
        im.save(os.path.join(VEHICLES, f'{name}.png'), optimize=True)
    for name, side in [('mars_freight', 'base')] + [(f'mars_station_{s.lower()}', s) for s in 'NESW']:
        pic, lit = Station(side).pictures()
        pic.save(os.path.join(OUT, f'{name}.png'), optimize=True)
        lit.save(os.path.join(OUT, f'{name}-night.png'), optimize=True)
        print(name, pic.size)

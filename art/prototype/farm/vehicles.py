"""The farm's vehicles in the game's eight headings (0 north, clockwise: client/src/sprites.ts dirFrame), 32x32 frames.
The 32 px art's models (hires/things32.py) at half their size, each pixel what most of it shows: the same tractor, its
driver in the open seat.

  rows: tractor; tractor with seed drill; tractor with harvester; truck, empty; truck, loaded

  python3 art/prototype/farm/vehicles.py   -> client/public/assets/farm/vehicles.png
"""
import os
import sys
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hires'))
from farmpal import OUT  # noqa
import things32 as H  # noqa


def main():
    sheet = Image.new('RGBA', (8 * 32, len(H.MODELS) * 32))
    for r, name in enumerate(H.MODELS):
        for i in range(8):
            sheet.paste(H.render(name, i, 32, half=True), (i * 32, r * 32))
    sheet.save(os.path.join(OUT, 'vehicles.png'), optimize=True)


if __name__ == '__main__':
    main()

"""Cows, 12x10 frames, drawn by hand. Two rows: black-and-white, brown.
Columns: walking east 0-3, grazing east 4-5, walking west 6-9, grazing west 10-11, walking south 12-13, walking north 14-15.

  python3 art/prototype/farm/cattle.py   -> client/public/assets/farm/cows.png
"""
import os
from PIL import Image
from farmpal import *  # noqa

BODY = ['............',
        '.........h..',
        '.twwbbwwhhh.',
        '.twbbbwwhhn.',
        '.twwbwwbw...',
        '..wwwwwbw...']
LEGS = [['..l.l..l.l..', '..l.l..l.l..'], ['..l.l..l.l..', '.l...l.l..l.'], ['...ll...ll..', '...ll...ll..'], ['..l.l..l.l..', '.l..l.l...l.']]
GRAZE = [['............', '............', '.twwbbwww...', '.twbbbwwbh..', '.twwbwwbwhh.', '..wwwwwb.hhn', '..l.l..l.l..', '..l.l..l.l..'],
         ['............', '............', '.twwbbwww...', '..tbbbwwb...', '.twwbwwbwhh.', '..wwwwwb.hh.', '..l.l..l.hhn', '..l.l..l.l..']]
SOUTH = [['....wwbw....', '....wbbw....', '....wbbw....', '...hwwwwh...', '....hhhh....', '....hhhh....', '....lnnl....', '....l.......'],
         ['....wwbw....', '....wbbw....', '....wbbw....', '...hwwwwh...', '....hhhh....', '....hhhh....', '....lnnl....', '.......l....']]
NORTH = [['....h..h....', '.....hh.....', '....wwbw....', '....wbbw....', '....bbww....', '....wwtw....', '....lwtl....', '....l.......'],
         ['....h..h....', '.....hh.....', '....wwbw....', '....wbbw....', '....bbww....', '....wwtw....', '....lwtl....', '.......l....']]
COATS = [{'w': W, 'b': K, 'h': K, 'n': rgb(0xf0b0a0), 't': LG, 'l': GR},
         {'w': rgb(0xb86a30), 'b': rgb(0x8c4a1c), 'h': rgb(0xb86a30), 'n': W, 't': rgb(0x5c3010), 'l': rgb(0x5c3010)}]


def draw(rows, coat, flip=False):
    im = Image.new('RGBA', (12, 10))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row[::-1] if flip else row):
            if ch != '.':
                im.putpixel((x, y + 1), coat[ch] + (255,))
    # the shadow, under and to the east
    for x in range(1, 12):
        if im.getpixel((x - 1, 6))[3] and not im.getpixel((x, 9))[3]:
            im.putpixel((x, 9), (0, 0, 0, 90))
    return im


def main():
    frames = []
    for flip in (False, True):
        frames += [(BODY + legs, flip) for legs in LEGS] + [(g, flip) for g in GRAZE]
    frames += [(s, False) for s in SOUTH + NORTH]
    sheet = Image.new('RGBA', (12 * len(frames), 20))
    for r, coat in enumerate(COATS):
        for i, (rows, flip) in enumerate(frames):
            sheet.paste(draw(rows, coat, flip), (i * 12, r * 10))
    sheet.save(os.path.join(OUT, 'cows.png'), optimize=True)


if __name__ == '__main__':
    main()

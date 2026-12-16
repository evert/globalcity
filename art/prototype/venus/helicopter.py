#!/usr/bin/env python3
"""The fire helicopter: Micropolis' own (sprites.png), its body red and its rotor white. Eight directions, clockwise
from north, 32 px each. Run: python3 art/prototype/venus/helicopter.py"""
import os
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')
RED, WHITE, LIGHT = (255, 0, 0), (255, 255, 255), (191, 191, 191)
TO = {WHITE: RED, LIGHT: RED, RED: WHITE}

im = Image.open(os.path.join(ROOT, 'client/public/assets/micropolis/sprites.png')).convert('RGBA').crop((0, 32, 256, 64))
px = im.load()
for y in range(im.height):
    for x in range(im.width):
        c = px[x, y]
        if c[3] and c[:3] in TO: px[x, y] = TO[c[:3]] + (255,)
im.save(os.path.join(ROOT, 'client/public/assets/fire-helicopter.png'))

"""Moon rock museum, 4x4 (64x64 px), on Earth: the reward of the Moon base milestone. A white hall with a glass
front, the Moon itself as a big cratered globe on a plinth beside it, a replica lander on the plaza, flags, lawns
and trees. Dirt ground with lawns, so the biome recolouring applies as on the other landmarks.

Run: python3 art/prototype/moon/museum.py   (writes moonrockmuseum.png, @4x, the night strip and the game copy)
"""
import os, sys, math
HERE_ = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE_, '..', 'space'))
from _space import *  # noqa: F401,F403
from _civ import block, shade_rect, shade_poly, south_px, west_px, tree, flag, dome
from PIL import Image
HERE = HERE_

N = 64
im = dirt(4, 4, 'moonmuseum', True)

# lawns and the plaza
rect(im, 2, 2, 61, 61, GRASS)
for y in range(N):
    for x in range(N):
        if rnd(x, y, 'lawn') % 23 == 0 and im.getpixel((x, y)) == GRASS: px(im, x, y, FOREST)
rect(im, 6, 40, 60, 56, LIGHT)                       # the plaza in front of the hall
for y in range(40, 57):
    for x in range(6, 61):
        if (x % 6 == 0 or y % 6 == 2): px(im, x, y, MID) if rnd(x, y, 'pv') % 3 == 0 else None
rect(im, 30, 56, 36, 63, LIGHT)                      # the walk in from the south
line(im, [(6, 40), (60, 40)], WHITE)

# the hall: long, white, a glass front, a dark band of roof lights
X, Y, W, D, H = 30, 16, 30, 14, 9
block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(4, 3))
for u in range(1, W - 1):
    for v in range(2, H - 1):
        px(im, *south_px(X, Y, W, D, H, 1, u, v), WATER if (u % 4) else LIGHT)
glass = [south_px(X, Y, W, D, H, 1, u, v) for u in range(1, W - 1) for v in range(2, H - 1) if u % 4]
for u in range(3, W - 3, 4): rect(im, X + u, Y + 3, X + u + 1, Y + D - 4, WHITE)
door = south_px(X, Y, W, D, H, 1, 10, H - 1)
rect(im, door[0] - 2, door[1] - 2, door[0] + 2, door[1], DARK)
# the name band over the glass: a little crescent moon sign
for u in range(1, W - 1): px(im, *south_px(X, Y, W, D, H, 1, u, 1), DARK)
sx, sy = south_px(X, Y, W, D, H, 1, 4, 1)
px(im, sx, sy, YELLOW); px(im, sx + 1, sy, WHITE)

# the Moon on its plinth, north-west of the plaza: a grey globe with maria and craters, lit from the west
PX, PY = 15, 30
block(im, PX + 2, PY - 4, 9, 6, 4, roof=MID, west=LIGHT, south=DARK, skew=1, sh=(3, 2))
CX, CY, R = PX + 7, PY - 13, 11
shade_poly(im, [(CX - 2, CY + 9), (CX + 10, CY + 4), (CX + 14, CY + 12), (CX + 4, CY + 16)])
sphere(im, CX, CY, R, shades=(WHITE, LIGHT, MID, DARK))
for (mx, my, mr) in [(-3, -2, 3), (2, 1, 2), (-1, 4, 2), (4, -4, 2)]:          # maria: dark seas
    for y in range(CY + my - mr, CY + my + mr + 1):
        for x in range(CX + mx - mr, CX + mx + mr + 1):
            if (x - CX - mx) ** 2 + (y - CY - my) ** 2 <= mr * mr and im.getpixel((x, y)) in (WHITE, LIGHT):
                px(im, x, y, MID if im.getpixel((x, y)) == LIGHT else LIGHT)
for (cx, cy) in [(-6, 3), (5, 5), (-2, -7), (6, -1), (0, 8)]:                   # craters with bright rims
    px(im, CX + cx, CY + cy, DARK); px(im, CX + cx - 1, CY + cy - 1, WHITE)

# a replica lander on the plaza: a gold box on white legs
LX, LY = 46, 44
shade_rect(im, LX, LY + 9, LX + 10, LY + 11)
rect(im, LX - 2, LY + 9, LX + 9, LY + 11, MID)                       # its low plinth
line(im, [(LX - 2, LY + 9), (LX + 9, LY + 9)], WHITE)
for (a, b) in [(LX + 6, LY + 4)]: line(im, [(a, b), (a + 4, b - 4)], MID)          # back leg
block(im, LX + 5, LY - 2, 7, 5, 4, roof=SAND, west=YELLOW, south=ORANGE, skew=1, sh=None, edge=False)
for (a, b) in [(LX - 1, LY + 8), (LX + 7, LY + 8), (LX - 2, LY + 4)]:
    line(im, [(a, b), (a + 4, b - 4)], WHITE)
px(im, LX + 8, LY - 4, WHITE); px(im, LX + 8, LY - 3, LIGHT); px(im, LX + 9, LY - 4, MID)
# flags along the plaza, trees round the lawns, visitors
for (fx, fy, c) in [(10, 36, BLUE), (14, 36, RED), (18, 36, YELLOW)]: flag(im, fx, fy, c)
for (tx, ty) in [(4, 4), (12, 4), (4, 12), (58, 4), (60, 34), (4, 58), (12, 60), (54, 60), (46, 60), (24, 60)]:
    tree(im, tx, ty, big=True)
for (x, y, c) in [(26, 46, RED), (28, 49, BLUE), (40, 52, BLACK), (44, 50, ORANGE), (20, 44, BLUE), (33, 58, RED)]:
    px(im, x, y, c); px(im, x + 1, y + 1, MID)

check_palette(im, 'moonrockmuseum')
im.save(os.path.join(HERE, 'moonrockmuseum.png'))
im.resize((N * 4, N * 4), Image.NEAREST).save(os.path.join(HERE, 'moonrockmuseum@4x.png'))
im.save(os.path.join(BUILDINGS, 'moonrockmuseum.png'))
meta_path = os.path.join(HERE, 'meta.json')
meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
meta['moonrockmuseum'] = {'name': 'Moon rock museum', 'w': 4, 'h': 4, 'game': '/assets/buildings/moonrockmuseum.png',
                          'idea': 'Moon base milestone reward: a white hall with a glass front, the Moon as a cratered globe on a plinth, a replica lander on the plaza.'}
json.dump(meta, open(meta_path, 'w'), indent=2)
# night: the glass front glows, the Moon is floodlit (its lit side), the sign
lit = {p: WINDOW for p in glass}
for y in range(CY - R, CY + R + 1):
    for x in range(CX - R, CX + R + 1):
        if (x - CX) ** 2 + (y - CY) ** 2 <= R * R and (x - CX) + (y - CY) < -4: lit[(x, y)] = FLOOD
lit[(sx, sy)] = WARM
night = Image.new('RGBA', (N, N), (0, 0, 0, 0))
for (x, y), c in lit.items(): night.putpixel((x, y), c)
night.save(os.path.join(HERE, 'moonrockmuseum-night.png')); night.save(os.path.join(BUILDINGS, 'moonrockmuseum-night.png'))
print('wrote moonrockmuseum.png')

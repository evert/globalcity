"""The Mars cargo and crew landers on Mars' map: upright as small craft are (never leaning), seen from a little above,
lit from the upper left, on see-through ground (the game draws their shadows).

Both were generated with the sprite-ai MCP and mapped here onto the 14 Micropolis colours, then finished by hand
(engine bells, the plume, dust):
  cargo_lander_ai.png   generation 7d9f6cf5-3eaa-4961-9d6b-3a6fc9f97407: a squat deck on four splayed legs, a cargo
                        container on top
  crew_lander_ai2.png   generation f791e406-4387-415e-82bb-6482fb5a25f6: a tall blunt cone on four legs, its heat
                        shield's rim round its base; it lifts off again on Mars-made methane and oxygen
  (crew_lander_ai.png, fe76af21-...: the first try, a finned 1950s rocket, not used)
"""
import colorsys
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _rk import *  # noqa: F401,F403,E402
from PIL import Image  # noqa: E402


def map_colour(c, lift=False):
    """sprite-ai colour -> Micropolis colour: the blue-grey metal to greys by brightness, browns and oranges to
    ORANGE / SAND / DARK. lift: the metal one grey lighter (only the darkest shadows stay black)."""
    h, s, v = colorsys.rgb_to_hsv(*(x / 255 for x in c[:3]))
    h *= 360
    if lift and v < 0.22 and (s < 0.45 or v < 0.12):
        return BLACK if v < 0.12 else DARK
    if v < 0.22:
        return BLACK
    if s < 0.45 and not (h < 50 and s > 0.3):
        if lift:
            return WHITE if v > 0.7 else LIGHT if v > 0.42 else MID
        return WHITE if v > 0.93 else LIGHT if v > 0.7 else MID if v > 0.42 else DARK
    if h < 50 or h > 330:
        return ORANGE if v > 0.75 else SAND if v > 0.36 else DARK
    return MID if v > 0.42 else DARK


def load(fn, lift=False):
    src = Image.open(os.path.join(HERE, fn)).convert('RGBA')
    src = src.crop(src.getbbox())
    out = {}
    for y in range(src.height):
        for x in range(src.width):
            c = src.getpixel((x, y))
            if c[3] > 128:
                out[(x, y)] = map_colour(c, lift)
    return out, src.size


def lander_plume(im, nozzles, L, seed):
    """Engines firing straight down from each nozzle (x, y), L px: a white-hot core, yellow, orange, red tips."""
    best = {}
    for (nx, ny) in nozzles:
        for s in range(0, L + 1):
            y = ny + s
            rad = 0.7 + s * 0.2
            for x in range(int(nx - rad - 1), int(nx + rad + 2)):
                d = abs(x - nx)
                if d > rad + 0.2:
                    continue
                j = rnd(x, y, f'lp{seed}') % 100 / 100
                if s > L - 3 and j < 0.25 + (s - L + 3) * 0.2:
                    continue
                t = d / (rad + 0.2) * 0.55 + s / L * 0.65 + j * 0.25
                best[(x, y)] = min(best.get((x, y), 9), t)
    for (x, y), t in best.items():
        if 0 <= x < im.width and 0 <= y < im.height and im.getpixel((x, y)) == KEY:
            im.putpixel((x, y), WHITE if t < 0.4 else YELLOW if t < 0.7 else ORANGE if t < 0.95 else RED)


def bells(im, nozzles):
    """The engine bells' mouths under the craft, seen from a little above: dark, a lit rim to the west."""
    for (nx, ny) in nozzles:
        px(im, nx - 1, ny - 1, MID)
        px(im, nx, ny - 1, DARK)
        px(im, nx + 1, ny - 1, BLACK)
        px(im, nx, ny - 2, DARK)


# the dust a landing throws up, on the ground under it (DUST_CELL cells; DUST_ANCHOR on the ground, under the
# engines): low clouds blown out either way, growing, then thinning as the engines stop
DUST_CELL = (56, 16)
DUST_ANCHOR = (28, 13)


def dust_frames():
    out = []
    for f, (reach, n, rmax) in enumerate(((7, 3, 2), (13, 4, 3), (19, 5, 4), (23, 5, 3))):
        im = new(*DUST_CELL)
        puffs = []
        for side in (-1, 1):
            for i in range(n):
                k = (i + 0.5) / n
                x = DUST_ANCHOR[0] + side * (2 + k * reach) + (rnd(i, f, side) % 3 - 1)
                r = max(1, round(rmax * (1 - k * 0.5)))
                y = DUST_ANCHOR[1] - r + 1 + (rnd(side, i, f) % 2)
                puffs.append((int(x), int(y), int(r)))
        puffs.sort(key=lambda p: p[1])
        for (cx, cy, r) in puffs:
            for y in range(cy - r, cy + r + 1):
                for x in range(cx - r, cx + r + 1):
                    if (x - cx) ** 2 + (y - cy) ** 2 <= r * r + 0.5 and y <= DUST_ANCHOR[1] + 1:
                        if f == 3 and rnd(x, y, 'thin') % 3 == 0:
                            continue
                        lit = (x - cx) + (y - cy) < -r * 0.6
                        px(im, x, y, LIGHT if lit else SAND)
        out.append(im)
    return out


# ------------------------------------------------------------------------------------------------ cargo lander
CARGO_CELL = (48, 44)
CARGO_ANCHOR = (24, 33)        # the middle of the ground under its feet (its lowest foot's row)


def cargo_frames():
    pix, (w, h) = load('cargo_lander_ai.png', lift=True)
    ox, oy = CARGO_ANCHOR[0] - w // 2, CARGO_ANCHOR[1] - (h - 1)
    cont = {(x, y) for (x, y), c in pix.items() if y < 10}       # the cargo container on the deck
    noz = [(ox + 17, oy + 25), (ox + 20, oy + 26), (ox + 23, oy + 25)]
    frames = []
    for name in ('standing', 'fire1', 'fire2', 'empty'):
        im = new(*CARGO_CELL)
        if name.startswith('fire'):
            lander_plume(im, noz, 11 if name == 'fire1' else 9, 1 if name == 'fire1' else 2)
        for (x, y), c in pix.items():
            if name == 'empty' and (x, y) in cont:
                continue
            px(im, ox + x, oy + y, c)
        bells(im, noz)
        if name == 'empty':
            # the deck where the container stood: its tie-down rails
            for x in range(16, 30):
                if (x, 10) in pix:
                    px(im, ox + x, oy + 10, LIGHT if x % 3 else MID)
        frames.append(im)
    return frames


# ------------------------------------------------------------------------------------------------ crew lander
CREW_CELL = (32, 60)
CREW_ANCHOR = (16, 46)


def crew_frames():
    pix, (w, h) = load('crew_lander_ai2.png')
    ox, oy = CREW_ANCHOR[0] - w // 2, CREW_ANCHOR[1] - (h - 1)
    noz = [(ox + 10, oy + 38), (ox + 13, oy + 38)]
    frames = []
    for name in ('standing', 'fire1', 'fire2'):
        im = new(*CREW_CELL)
        if name != 'standing':
            lander_plume(im, noz, 13 if name == 'fire1' else 11, 1 if name == 'fire1' else 2)
        for (x, y), c in pix.items():
            px(im, ox + x, oy + y, c)
        bells(im, noz)
        frames.append(im)
    return frames


if __name__ == '__main__':
    for fn, fs in (('cargo', cargo_frames()), ('crew', crew_frames()), ('dust', dust_frames())):
        s = strip(fs)
        bg = Image.new('RGBA', s.size, (176, 100, 70, 255))
        bg.alpha_composite(s)
        zoom(bg, 8).save(os.path.join(SHEETS, 'mr', f'lander_{fn}.png'))

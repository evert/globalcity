"""Wind turbine: one land turbine on its own small lot, no border, with turning rotors (frames 30 degrees apart: a
3-blade rotor repeats every 120, so 4 frames loop). Meant to be placed many times, like trees, instead of the 4x4 farm.

  python3 wind_turbine.py  ->  wind_turbine_2x2.png / wind_turbine_1x1.png (frames side by side) and
                               ~/.cache/globalcity/view/wind/ previews (GIFs and a field of turbines)
"""
import os, sys
sys.dont_write_bytecode = True
from _style import *

FRAMES = 4
STEP = 30  # degrees between frames


def turbine(im, bx, by, H, ang, L, shadow=(9, 6)):
    """The land farm's turbine (wind_farm.py): tower from ground (bx, by) rising H px up-right, a 3-blade rotor of
    blade length L at angle `ang`, its shadow on the ground to the bottom-right."""
    sx, sy = bx + shadow[0], by + shadow[1]
    line(im, [(bx + 1, by + 1), (sx, sy)], SAND)
    for k in range(3):
        a = math.radians(ang + 120 * k)
        line(im, [(sx, sy), (sx + round(math.cos(a) * (L - 2)), sy + round(math.sin(a) * (L - 3)))], SAND)
    rect(im, bx - 1, by - 1, bx + 1, by + 1, LIGHT)
    px(im, bx - 1, by - 1, WHITE)  # concrete pad
    hx, hy = bx + H, by - H
    line(im, [(bx, by), (hx, hy)], LIGHT)  # tower
    line(im, [(bx, by - 1), (hx - 1, hy)], WHITE)  # sunlit west edge
    line(im, [(bx + 1, by), (bx + H // 2, by - H // 2 + 1)], MID)  # shaded east edge, lower half
    rect(im, hx - 2, hy - 1, hx + 1, hy, MID)
    line(im, [(hx - 2, hy - 1), (hx, hy - 1)], WHITE)  # nacelle
    for k in range(3):
        a = math.radians(ang + 120 * k)
        ex, ey = hx + round(math.cos(a) * L), hy + round(math.sin(a) * L)
        line(im, [(hx, hy), (ex, ey)], WHITE)
        mx, my = hx + round(math.cos(a) * 3), hy + round(math.sin(a) * 3)
        px(im, mx + (1 if math.sin(a) < 0 else 0), my + 1, LIGHT)  # blade root
    rect(im, hx, hy, hx + 1, hy + 1, DARK)
    px(im, hx, hy, BLACK)  # hub
    px(im, hx - 2, hy - 1, RED)  # aviation light


def lot(tiles, off, seed='turbine'):
    """One turbine on a grass lot of `tiles` x `tiles`, rotor turned by `off` degrees."""
    im = ground(tiles, 'dirt', seed)  # bare ground: the game paints it the biome's ground (CUSTOM_BUILDINGS biomeArt)
    if tiles == 2:
        track(im, [(0, 29), (6, 27)], LIGHT, 1)  # the service track in from the west
        turbine(im, 8, 27, 14, -100 + off, 8, shadow=(7, 3))
    else:
        turbine(im, 4, 13, 7, -100 + off, 4, shadow=(3, 2))
    return im


if __name__ == '__main__':
    out = os.path.expanduser('~/.cache/globalcity/view/wind')
    os.makedirs(out, exist_ok=True)
    here = os.path.dirname(os.path.abspath(__file__))
    for tiles in (2, 1):
        frames = [lot(tiles, k * STEP) for k in range(FRAMES)]
        strip = Image.new('RGB', (tiles * 16 * FRAMES, tiles * 16))
        for k, f in enumerate(frames): strip.paste(f, (k * tiles * 16, 0))
        bad = {strip.getpixel((x, y)) for y in range(strip.height) for x in range(strip.width)} - set(PALETTE)
        assert not bad, f'off-palette {list(bad)[:4]}'
        strip.save(os.path.join(here, f'wind_turbine_{tiles}x{tiles}.png'))
        if tiles == 2:  # the game's image (CUSTOM_BUILDINGS.windturbine): the 4 frames side by side
            strip.save(os.path.join(here, '..', '..', '..', 'client', 'public', 'assets', 'buildings', 'windturbine.png'))
        big = [f.resize((f.width * 8 // tiles, f.height * 8 // tiles), Image.NEAREST) for f in frames]
        big[0].save(f'{out}/turbine_{tiles}x{tiles}.gif', save_all=True, append_images=big[1:], duration=150, loop=0)
        # a field: turbines dragged out in a loose row, each a frame out of step, on grass
        W, H = 10, 6
        field = []
        spots = [(0, 0), (2, 1), (4, 0), (6, 1), (8, 0), (1, 3), (3, 4), (5, 3), (7, 4)] if tiles == 2 else \
                [(x, y) for y in range(0, 6, 2) for x in range(y % 4 // 2, 10, 2)]
        for k in range(FRAMES):
            im = ground(max(W, H), 'dirt', 'field').crop((0, 0, W * 16, H * 16))
            for n, (tx, ty) in enumerate(spots):
                if tx + tiles <= W and ty + tiles <= H:
                    im.paste(frames[(k + n) % FRAMES], (tx * 16, ty * 16))
            field.append(im.resize((im.width * 3, im.height * 3), Image.NEAREST))
        field[0].save(f'{out}/turbine_field_{tiles}x{tiles}.gif', save_all=True, append_images=field[1:], duration=150, loop=0)
    print('ok')

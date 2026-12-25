"""The smelter, 4x4 tiles: a melt hall with twin shaft furnaces through its roof, fed by a bridge from the dock over the
track (its east column, the hall as long as the footprint). The melt runs out to a casting wheel; its moulds cool as they go
round, and an arm lifts the bars out to the stack by the dock.

python3 art/prototype/mars/smelter.py          # the sprites, into client/public/assets

buildings/mars_smelter.png         standing still, all of it cold; -night: its lights at work; -work: FRAMES frames at work
Each on a canvas with room for what stands out past its 4x4 tiles (solid.py: 8 px left and below, 24 above and right).
"""
from iron import *  # noqa: F401,F403
from iron import DUG, SLAG, billets, molten, radiators, slab, ORANGE, BLUE, OCHRE, OCHRE2, INK, COAL, IRON, ASH, PALE, WARM, HOT, HOT2, HOT3, HOT4, STEEL, STEEL2, STEEL3, TOP, SOUTH, WEST, tone, hsh

FRAMES = 16                                              # the wheel goes on by one mould
MOULDS = 14
WX, WY = 19, 50                                          # the wheel's middle
COOLING = (HOT, HOT2, HOT2, HOT3, HOT3, (196, 70, 24), HOT4, (120, 44, 28), (96, 52, 44), STEEL2, STEEL2, None, None, None)
TURN = (0,) * 11 + (.1, .3, .55, .8, .95)               # how far on the wheel is, of a mould, each frame


def furnace(s, cx, cy, z1, run):
    """A shaft through the roof: a collar on the roof, a ring of gas ports aglow, the barrel's bands, up to the bridge."""
    def col(x, y, z, n):
        if z == 11: return IRON
        if z in (13, 14): return (HOT2 if run else INK, HOT2 if run else None)
        if z in (12, 15): return DARK
        if z == 19: return OCHRE if tone(*n) != MID else OCHRE2
        return None
    s.post(cx, cy, 11, z1, lambda z: 5.6 if z < 12 else 4.8, col)


def still(run):
    s = Solid(4, 4)
    slab(s, 1, 6, 47, 63)
    radiators(s, 2, 5, 38, 11)
    s.ball(6, 21, 5, band=ORANGE); s.ball(6, 32, 5, band=BLUE)
    s.box(12, 18, 1, 46, 34, 11, roof=LIGHT, base=False)             # the melt hall, its electrolysers behind the windows
    for u in range(13, 32, 3):
        for z in (4, 7): s.face(12 + u, 33, z, SOUTH, (102, 102, 230) if z == 7 else DARK, ((120, 170, 255) if z == 7 else WARM) if run else None)
    for u in range(34): s.face(12 + u, 33, 9, SOUTH, OCHRE2)
    for u in range(3, 11):                                           # its door, the melt behind it
        for z in range(1, 8):
            c = HOT2 if z < 4 else HOT3; frame = u in (3, 10) or z == 7
            s.face(12 + u, 33, z, SOUTH, WHITE if frame else c if run else INK, c if run and not frame else None)
    for x in range(13, 45, 4):                                       # its roof's seams
        for y in range(19, 33): s.face(x, y, 10, TOP, (168, 168, 168))
    for cx in (19, 33): furnace(s, cx, 26, 24, run)
    s.hall('y', 0, 64, 56, run, vents=True)
    s.box(51, 22, 11, 60, 30, 26, roof=WHITE, base=False)            # the lift out of the dock, the bridge over the shafts
    for z in range(14, 25, 3):
        for u in range(1, 8): s.face(51 + u, 29, z, SOUTH, (104, 104, 104))
    for u in range(1, 8): s.face(51 + u, 29, 12, SOUTH, YELLOW if u // 2 % 2 else DARK)
    s.box(16, 24, 23, 52, 28, 27, roof=WHITE, base=False)
    for u in range(0, 36, 6): s.face(16 + u, 27, 25, SOUTH, DARK); s.face(16 + u, 27, 24, SOUTH, DARK)
    s.put(59, 22, 26, RED, light=(255, 60, 40) if run else None)
    for u in range(42, 56):                                          # the dock's side door by the stack
        for z in range(1, 7): s.face(48, u, z, WEST, OCHRE if u in (42, 55) or z == 6 else (52, 54, 60) if z % 2 else (74, 76, 82))
    # the wheel's bed, the runner from the furnaces to it, the arm's beam, the stack
    for x in range(WX - 13, WX + 13):
        for y in range(WY - 13, WY + 13):
            d = math.hypot(x + .5 - WX, y + .5 - WY)
            if d < 12: s.put(x, y, 1, COAL if d > 11 or d < 4.6 else (86, 86, 88))
    for y in range(34, WY - 9): s.put(WX - 2, y, 2, DARK); s.put(WX + 1, y, 2, DARK)
    s.post(WX, WY, 1, 4, 2.6)
    billets(s, 34, 43, 5, 15, 2, 'y', run=run)
    for x in (32, 45):
        for z in range(1, 9): s.put(x, WY, z, ASH, IRON, ASH)
    s.heap(6, 45, 4, 3, SLAG, ry=5)
    return s


def move(f, run=True):
    """What moves: the melt in the runner, the wheel, the arm with a bar. f: the frame; standing still, all of it cold."""
    def put(s):
        for y in range(34, WY - 9):
            for x in (WX - 1, WX): s.put(x, y, 2, **molten(HOT if (y - f) % 8 else (255, 250, 214), run))
        for k in range(MOULDS):
            a = -math.pi / 2 - (k + (TURN[f] if run else 0)) * 2 * math.pi / MOULDS
            hot = COOLING[k] if run else None
            if run and k == 10 and f >= 5: hot = None                # (the arm has it)
            ux, uy = math.cos(a), math.sin(a)
            for x in range(WX - 13, WX + 13):
                for y in range(WY - 13, WY + 13):
                    u, v = (x + .5 - WX) * ux + (y + .5 - WY) * uy, -(x + .5 - WX) * uy + (y + .5 - WY) * ux
                    if 5 < u < 10.4 and abs(v) < 1.25: s.put(x, y, 2, hot or (52, 52, 56), DARK, light=hot if hot and k < 8 else None)
        # the arm: a trolley on a beam from the wheel to the stack, down at the wheel, up, over, down, and back
        at = (0, 0, 0, 0, 0, 0, .25, .5, .75, 1, 1, 1, .75, .5, .25, 0)[f] if run else 1
        up = (4, 3, 2, 2, 3, 5, 5, 5, 5, 5, 4, 5, 5, 5, 5, 5)[f] if run else 5
        x0 = round(28 + 11 * at)
        for x in range(26, 47):
            for y in (WY - 1, WY): s.put(x, y, 9, OCHRE if y < WY else (232, 178, 96), OCHRE2, OCHRE)
        for x in range(x0 - 1, x0 + 3):
            for y in range(WY - 2, WY + 2): s.put(x, y, 10, WHITE if y < WY else LIGHT, MID)
        for z in range(up + 1, 9): s.put(x0, WY, z, DARK)
        if run and 4 <= f <= 10:
            for x in range(x0 - 2, x0 + 4): s.put(x, WY, up, (226, 232, 240), STEEL3)
    return put


def pictures(frames=range(FRAMES)):
    """Standing still, its lights, and at work."""
    cold, hot = still(False), still(True)
    base = cold.picture(); parked = cold.frame(move(0, False), base)
    s = still(True); move(0)(s); day, lit = s.picture()
    work0 = hot.picture()
    return parked, lit, [hot.frame(move(f), work0) for f in frames]


if __name__ == '__main__': bake('smelter', *pictures())

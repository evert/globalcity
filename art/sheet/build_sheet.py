"""Build client/public/assets/micropolis/tiles.png = the original Micropolis sheet (960 tiles, 16 per row)
plus GlobalCity additions appended as extra rows. Each addition is a footprint image whose tiles are laid
out row-major (dy*size+dx) starting at its base tile id, matching shared/src/tiles.ts.

Run: python3 art/sheet/build_sheet.py. The game recolours tiles.png for each biome itself (shared/src/looks.ts).
"""
import json, os
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
ORIG = os.path.join(ROOT, 'art/sheet/micropolis-tiles-original.png')
OUT = os.path.join(ROOT, 'client/public/assets/micropolis/tiles.png')
T, COLS = 16, 16
# (base id, footprint size, source image) -- keep in sync with shared/src/tiles.ts
ADDITIONS = [
    (960, 4, 'art/prototype/civic/city_hall_v3.png'),  # CITYHALLBASE (oblique redraw)
    (976, 3, 'art/prototype/civic/school.png'),        # SCHOOLBASE
    (985, 4, 'art/prototype/utilities/wind_farm.png'), # WINDBASE
]
# Parks (PARKBASE 1024 on, one tile each, in shared/src/tiles.ts PARK_ART's order): art/prototype/parks.
PARKBASE = 1024
PARK_ART = ['lawn_a', 'lawn_b', 'lawn_c', 'lawn_mown', 'tree_one', 'tree_two', 'tree_big', 'bush', 'wildflowers', 'bench',
            'lamp', 'flowerbeds', 'duckpond', 'playground', 'shadetree', 'gazebo', 'statue']
for k, name in enumerate(PARK_ART):
    ADDITIONS.append((PARKBASE + k, 1, f'art/prototype/parks/{name}.png'))
# Burnt woods (BURNTBASE 1041-1044): art/prototype/terrain/burnt.py
for k in range(4):
    ADDITIONS.append((1041 + k, 1, f'art/prototype/terrain/burnt_{k}.png'))
# The fire station as a city's Venus landers leave it (FIRE_STATION_BASE 1552, a 3x3 each): art/prototype/venus/firestation/steps.py
# (a city without any keeps Micropolis' own, FIRESTBASE 761)
for k in range(1, 4):
    ADDITIONS.append((1552 + 9 * (k - 1), 3, f'art/prototype/venus/firestation/fire_{k}.png'))
ART_KINDS = 1680  # shared/src/tiles.ts: the sheet holds this many kinds (Micropolis' 1024, parks, bike lanes, roundabouts, fire stations, buried lines, diagonal track, a free row, sinkholes)
# Roads with bike lanes (BIKE_GREEN_BASE 1056, BIKE_ORANGE_BASE 1200, BIKE_BLUE_BASE 1344): each a copy of the road kinds
# 64..206 (art/prototype/roads/bikeroads.py writes them 16 a row, tile k = kind base + k)
BIKE_SETS = [(1056, 'art/prototype/roads/bike_green.png'), (1200, 'art/prototype/roads/bike_orange.png'),
             (1344, 'art/prototype/roads/bike_blue.png')]
# OFFSHOREBASE (1001, 4x4) is added when art/prototype/utilities/offshore_wind_base.png exists (no blades: the game turns them,
# client/public/assets/buildings/offshore-rotor.png)
if os.path.exists(os.path.join(ROOT, 'art/prototype/utilities/offshore_wind_base.png')):
    ADDITIONS.append((1001, 4, 'art/prototype/utilities/offshore_wind_base.png'))
orig = Image.open(ORIG).convert('RGB')
count = max([960] + [b + s * s for b, s, _ in ADDITIONS])
rows = (max(count, ART_KINDS) + COLS - 1) // COLS
sheet = Image.new('RGB', (COLS * T, rows * T), (0, 0, 0))
sheet.paste(orig, (0, 0))
for base, size, src in ADDITIONS:
    im = Image.open(os.path.join(ROOT, src)).convert('RGB')
    assert im.size == (size * T, size * T), f'{src}: expected {size*T}px, got {im.size}'
    for k in range(size * size):
        dy, dx = divmod(k, size)
        tid = base + k
        sheet.paste(im.crop((dx * T, dy * T, dx * T + T, dy * T + T)), ((tid % COLS) * T, (tid // COLS) * T))
for base, src in BIKE_SETS:
    im = Image.open(os.path.join(ROOT, src)).convert('RGB')
    for k in range(143):
        tid = base + k
        sheet.paste(im.crop(((k % 16) * T, (k // 16) * T, (k % 16) * T + T, (k // 16) * T + T)), ((tid % COLS) * T, (tid // COLS) * T))
    count = max(count, base + 143)
# Roundabouts (ROUNDABOUT_BASE 1488): a row of 16 per road set (plain, green, orange, blue); art/prototype/roads/roundabout.py
ROUNDABOUT_BASE = 1488
im = Image.open(os.path.join(ROOT, 'art/prototype/roads/roundabout.png')).convert('RGB')
for k in range(64):
    tid = ROUNDABOUT_BASE + k
    sheet.paste(im.crop(((k % 16) * T, (k // 16) * T, (k % 16) * T + T, (k // 16) * T + T)), ((tid % COLS) * T, (tid // COLS) * T))
count = max(count, ROUNDABOUT_BASE + 64)
# Custom-building layer tiles (CUSTOMFILL 1017, CUSTOMCENTRE 1018): plain pavement; the client draws the
# building image on top, so these only show if that image fails to load.
from PIL import ImageDraw
for tid in (1017, 1018):
    t = Image.new('RGB', (T, T), (0x7f, 0x7f, 0x7f))
    d = ImageDraw.Draw(t)
    for i in range(0, T, 4): d.point((i + (tid % 2) * 2, (i * 3) % T), fill=(0x3f, 0x3f, 0x3f))
    sheet.paste(t, ((tid % COLS) * T, (tid // COLS) * T))
# Underwater power line corners (UWPOWER_NE/SE/SW/NW = 1019..1022), in the style of 208/209: two dotted
# cables on water. Straights run at x=6,9 (north-south) and y=5,8 (east-west); a corner bends the outer
# cable around the inner one so both meet the neighbouring straights at the tile edges.
WATER, LIGHT, DARK = (0x66, 0x66, 0xe6), (0xbf, 0xbf, 0xbf), (0x7f, 0x7f, 0x7f)
def corner(vert, horiz):
    # vert: 'N' or 'S' (which edge the cables leave through), horiz: 'E' or 'W'
    t = Image.new('RGB', (T, T), WATER)
    px = t.load()
    lanes_x = [6, 9] if horiz == 'E' else [9, 6]   # outer first (farther from the E/W edge)
    lanes_y = [8, 5] if vert == 'N' else [5, 8]    # outer first (farther from the N/S edge)
    for lx, ly in zip(lanes_x, lanes_y):
        ys = range(0, ly + 1) if vert == 'N' else range(ly, T)
        for y in ys:
            if y % 2 == 0: px[lx, y] = LIGHT if y % 4 == 0 else DARK
        xs = range(lx + 1, T) if horiz == 'E' else range(0, lx)
        for x in xs:
            if x % 2 == 0: px[x, ly] = DARK if x % 4 == 0 else LIGHT
    return t
for tid, (v, h) in zip(range(1019, 1023), [('N', 'E'), ('S', 'E'), ('S', 'W'), ('N', 'W')]):
    sheet.paste(corner(v, h), ((tid % COLS) * T, (tid // COLS) * T))
count = max(count, 1023)
# Buried power lines (BURIEDBASE 1584 + the sides linked, N 1 E 2 S 4 W 8): the underwater line's two dotted cables on
# bare ground. A straight for none or one side or two opposite ones, a corner for two, and for three or four the
# straight pair runs through with the other pair branching off it to the edge.
BURIEDBASE = 1584
DIRT_TILE = orig.crop((0, 0, T, T))
def vcable(px, lx, y0, y1):
    for y in range(y0, y1):
        if y % 2 == 0: px[lx, y] = LIGHT if y % 4 == 0 else DARK
def hcable(px, ly, x0, x1):
    for x in range(x0, x1):
        if x % 2 == 0: px[x, ly] = DARK if x % 4 == 0 else LIGHT
def buried(m):
    n, e, s, w = m & 1, m & 2, m & 4, m & 8
    if bin(m).count('1') == 2 and (n or s) and (e or w):
        t = corner('N' if n else 'S', 'E' if e else 'W')
        px = t.load(); dp = DIRT_TILE.load()
        for y in range(T):
            for x in range(T):
                if px[x, y] == WATER: px[x, y] = dp[x, y]
        return t
    t = DIRT_TILE.copy()
    px = t.load()
    ns, ew = bool(n or s), bool(e or w)
    if (ns and not ew) or (ns and ew and (n and s)):   # north-south through (with any branch east or west)
        for lx in (6, 9): vcable(px, lx, 0, T)
        if e:
            for ly in (5, 8): hcable(px, ly, 10, T)
        if w:
            for ly in (5, 8): hcable(px, ly, 0, 6)
    else:                                              # east-west through (or alone), with any branch north or south
        for ly in (5, 8): hcable(px, ly, 0, T)
        if n:
            for lx in (6, 9): vcable(px, lx, 0, 5)
        if s:
            for lx in (6, 9): vcable(px, lx, 9, T)
    return t
for m in range(16):
    tid = BURIEDBASE + m
    sheet.paste(buried(m), ((tid % COLS) * T, (tid // COLS) * T))
count = max(count, BURIEDBASE + 16)
# Diagonal track (RAIL_DIAGONAL_BASE 1600, 12 of them): art/prototype/roads/diagonal_rail.py
RAIL_DIAGONAL_BASE = 1600
im = Image.open(os.path.join(ROOT, 'art/prototype/roads/diagonal_rail.png')).convert('RGB')
for k in range(12):
    tid = RAIL_DIAGONAL_BASE + k
    sheet.paste(im.crop((k * T, 0, k * T + T, T)), ((tid % COLS) * T, (tid // COLS) * T))
# Sinkholes (SINKHOLEBASE 1632, 47 shapes): art/prototype/terrain/sinkhole.py
SINKHOLEBASE = 1632
im = Image.open(os.path.join(ROOT, 'art/prototype/terrain/sinkhole.png')).convert('RGB')
for m in range(47):
    tid = SINKHOLEBASE + m
    sheet.paste(im.crop((m * T, 0, m * T + T, T)), ((tid % COLS) * T, (tid // COLS) * T))
count = max(count, ART_KINDS)
assert count <= ART_KINDS, f'{count} tiles: grow ART_KINDS here and in shared/src/tiles.ts'
sheet.save(OUT)
json.dump({'tileSize': T, 'width': sheet.width, 'height': sheet.height, 'cols': COLS, 'count': count},
          open(os.path.join(os.path.dirname(OUT), 'tiles.json'), 'w'))
print(f'wrote {OUT}: {sheet.width}x{sheet.height}, {count} tiles')

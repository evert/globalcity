"""The Moon toolbar's icons: one 32x32 picture of each module (and of Pick up and the power line), on the Moon's own
regolith, written as a strip to client/public/assets/ui/moon-tools.png (moontools.ts draws from it).

The toolbar used to scale each module's map sprite into its button on the Earth's dirt: brown squares, and the big
modules (the 5x5 ice mine, the 8x8 helium 3 mine) shrunk to mush. Here each icon is drawn at one pixel per CSS
pixel of the 32 px button, so it stays crisp at 1x, 2x and 3x: the small modules are their own sprite (minus the
astronaut and bootprints), the rest are drawn again in small with the same helpers and colours, showing the part
that says what the module is (the dome, the pit and its excavator, the bucket-wheel digger). Oblique view as on
the map: heights go up-right, the lit west wall, the darker south wall, shadows fall east.

Run after moonbase.py: python3 art/prototype/moon/toolicons.py
"""
import os, sys, math
import moonbase as mb
from moonbase import *  # noqa: F401,F403  (the palette and the drawing helpers)
import _civ
sys.path.insert(0, os.path.join(HERE, '..', '..', 'icons'))
import tool_icons
from PIL import Image, ImageDraw

S = 32                                              # an icon's size, in px
DEBUG = bool(os.environ.get('DEBUG'))
REG, SPECK = (0x9b, 0x98, 0x92), (0x7c, 0x79, 0x74)   # the regolith, as composite.py draws it
UI = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'ui')

# the strip's order: moontools.ts MOON_TOOL_ICONS must list them the same
ORDER = ['query', 'bulldozer', 'wire', 'lander', 'habitat', 'control', 'lab', 'hydroponics', 'icemine', 'he3mine', 'fuelcell',
         'tank', 'dish', 'garage', 'pad', 'solar']


class quiet:
    """Draw a module without its astronauts and bootprints (specks at icon size)."""
    def __enter__(self):
        self.saved = mb.person, mb.bootprints
        mb.person = mb.bootprints = lambda *a, **k: None
    def __exit__(self, *a):
        mb.person, mb.bootprints = self.saved


def framed(im, box=None):
    """The 32x32 window of a drawing: `box`'s top-left if given, else centred on what's drawn (shadows too)."""
    m = Image.new('L', im.size, 0)
    m.putdata([0 if c == KEY else 255 for c in im.getdata()])
    x0, y0, x1, y1 = m.getbbox()
    if box is None:
        box = (round((x0 + x1 - S) / 2), round((y0 + y1 - S) / 2))
    if DEBUG: print(f'  drawn {x1 - x0}x{y1 - y0}, window at {box}')
    out = Image.new('RGB', (S, S), KEY)
    out.paste(im.crop((box[0], box[1], box[0] + S, box[1] + S)), (0, 0), m.crop((box[0], box[1], box[0] + S, box[1] + S)))
    return out


# ---- the modules

def lander():
    with quiet(): im, _ = mb.lander()
    return framed(im)


def tank():
    with quiet(): im, _ = mb.tank()
    return framed(im)


def solar():
    im, _ = mb.solar()
    return framed(im)


def habitat():
    """The dome on its drum, portholes round it, the airlock to the south-west."""
    im = canvas(3, 3)
    CX, CY, R, DH = 21, 14, 9, 3
    rotunda(im, CX, CY, R, DH, body=(LIGHT, MID, DARK, BLACK), top=(WHITE, WHITE, LIGHT, MID), band={1: MID})
    for a in range(-60, 61, 40):
        t = math.radians(a + 135)
        for k in range(3, R - 1):
            px(im, CX + round(k * math.cos(t) * 0.9), CY + round(k * math.sin(t) * 0.9), LIGHT)
    for t in range(25, 170, 28):
        px(im, CX - 2 + round((R - 1) * math.cos(math.radians(t))), CY + 2 + round((R - 1) * math.sin(math.radians(t))), BLACK)
    X, Y, W, D, H = 8, 23, 6, 4, 4
    block(im, X, Y, W, D, H, roof=WHITE, west=LIGHT, south=MID, skew=1, sh=(2, 2))
    hx, hy = south_px(X, Y, W, D, H, 1, 3, 1)
    rect(im, hx - 1, hy, hx, hy + 2, DARK); px(im, hx, hy + 1, YELLOW)
    block(im, X + W - 1, Y + 1, 3, 2, 2, roof=LIGHT, west=MID, south=DARK, skew=1, sh=(1, 1), edge=False)
    return framed(im)


def control():
    """The white block with its blue band and windows, a dish on the roof, radiator fins, the beacon mast."""
    im = canvas(3, 3)
    X, Y, W, D, H = 12, 14, 17, 9, 6
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(3, 3))
    for u in range(W): px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLUE)
    for u in range(2, W - 1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 3), BLACK)
    for u in range(2, D - 1, 3): px(im, *west_px(X, Y, W, D, H, 1, u, 3), DARK)
    door = south_px(X, Y, W, D, H, 1, 4, 5)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 1, DARK)
    small_dish(im, X + 6, Y + 3, 4, 3, stand=3)
    for k in range(3):
        line(im, [(X + W - 4 + k, Y + 2), (X + W - 4 + k + 3, Y - 1)], WHITE if k % 2 == 0 else MID)
    beacon_mast(im, X + 12, Y + 6, 8, top=RED)
    return framed(im)


def lab():
    """Two cylinder modules with their orange band, the node joining them at the west end, portholes."""
    im = canvas(3, 3)
    band = lambda x, th, shade: ORANGE if 1.2 < th < 1.45 else None
    vault(im, 14, 28, 18, 5, glass=band, ribs=4)
    rotunda(im, 13, 22, 4, 2)
    vault(im, 12, 26, 29, 5, glass=band, ribs=4)
    for (x0, x1, gy) in ((14, 28, 18), (12, 26, 29)):
        for x in range(x0 + 2, x1 - 1, 4):
            th = 2.3; h, g = 5 * math.sin(th), gy - 5 * math.cos(th)
            px(im, round(x + h), round(g - h), BLACK)
    return framed(im)


def hydroponics():
    """The map's own hydroponics bay at one to one, from its west end: the service module with its water tank and the
    glass tunnel with its rows of green, running on out of the picture as it does on the map."""
    with quiet(): im, _ = mb.hydroponics()
    return framed(im, (1, -2))


def icemine():
    """The benched pit with ice in its floor and the orange excavator on a bench, digging."""
    im = canvas(3, 3)
    levels = mb.pit(im, 24, 18, 12, 9, 3, step=3, drop=2, seed='ice')
    fx, fy = round(levels[-1][0]), round(levels[-1][1])
    for (dx, dy) in [(-3, 0), (0, 2), (2, -1), (4, 1), (-4, 2), (1, 0), (-1, -2), (3, -2)]:
        px(im, fx + dx, fy + dy, WATER if (dx + dy) % 2 else WHITE)
    # the excavator on the west bench: tracks, the cab, its boom up and the stick down to the bucket in the floor
    ex, ey = 12, 17
    rect(im, ex - 2, ey + 3, ex + 4, ey + 4, BLACK)
    line(im, [(ex - 2, ey + 3), (ex + 4, ey + 3)], DARK)
    block(im, ex, ey - 1, 5, 3, 3, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=(1, 1), edge=False)
    px(im, ex + 1, ey, BLACK)
    line(im, [(ex + 4, ey - 2), (ex + 9, ey - 6)], YELLOW)
    line(im, [(ex + 9, ey - 6), (fx + 1, fy - 1)], YELLOW)
    rect(im, fx, fy, fx + 2, fy + 1, DARK); px(im, fx, fy, MID)
    return framed(im)


def he3mine():
    """The bucket-wheel digger at the head of its scraped strip, a berm either side, its belt behind it."""
    im = canvas(3, 3)
    def berm(x0, x1, yb):
        for x in range(x0, x1 + 1):
            r = rnd(x, yb, 'ib')
            if r % 13 == 0: continue
            px(im, x + 1, yb - 1, LIGHT if r % 5 else MID)
            px(im, x, yb, MID if r % 7 else DARK)
            if r % 3: deep(im, x + 1, yb + 1)
    # the strip being dug (freshly scraped, darkest) and the dug one south of it
    for y in range(18, 25):
        for x in range(0, 26): px(im, x, y, KEY_DEEP)
    for y in range(28, 35):
        for x in range(0, 48):
            if y in (29, 33) and (x + 2 * y) % 5 < 3: px(im, x, y, KEY_DEEP)
            else: px(im, x, y, KEY_SHADE)
    berm(0, 26, 16); berm(0, 48, 26); berm(0, 48, 36)
    # the digger: crawler tracks, the orange house, its mast and stay, the boom out east to the wheel
    gy, DX, TW, TD = 23, 2, 9, 4
    _civ.shade_poly(im, [(DX + 2, gy + 2), (DX + TW + 3, gy + 2), (DX + TW + 6, gy - 2), (DX + 5, gy - 2)])
    block(im, DX + 1, gy - TD, TW, TD, 1, roof=DARK, west=DARK, south=BLACK, skew=1, sh=None, edge=False, base_line=None)
    for x in range(DX, DX + TW, 2): px(im, x, gy, DARK)
    X, W, D, H = DX + 3, 6, 3, 4
    Y = gy - TD + 1 - H - 1
    block(im, X, Y, W, D, H, roof=ORANGE, west=YELLOW, south=ORANGE, skew=1, sh=None, edge=False, base_line=DARK)
    line(im, [(X, Y), (X + W - 1, Y)], YELLOW)
    for u in (1, 2): px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLACK)
    R = 5
    WG = (X + W + 3, gy - 1)                            # the ground point under its hub
    HUB = (WG[0] + R, WG[1] - R)
    def wheel_px(e, z): return (HUB[0] + round(e + z), HUB[1] - round(z))
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon([(WG[0] + R * math.cos(t) + 3, WG[1] + 1 - R * 0.35 * (1 + math.sin(t))) for t in [math.radians(a) for a in range(0, 360, 10)]], fill=255)
    _civ.shade_mask(im, m)
    MT = (X + 4, Y - 5)
    line(im, [(X + 2, Y + 1), MT], LIGHT); line(im, [(X + 3, Y + 1), (MT[0] + 1, MT[1])], MID)
    line(im, [MT, (HUB[0] - 2, HUB[1] - 3)], DARK)
    line(im, [(X + W - 2, Y + 1), (HUB[0] - 1, HUB[1])], YELLOW)
    line(im, [(X + W - 2, Y + 2), (HUB[0] - 1, HUB[1] + 1)], ORANGE)
    NB = 8
    for y in range(HUB[1] - R - 3, HUB[1] + R + 4):
        for x in range(HUB[0] - 2 * R - 3, HUB[0] + 2 * R + 4):
            dx, dy = x - HUB[0], y - HUB[1]
            e, z = dx + dy, -dy
            d, ang = math.hypot(e, z), math.atan2(z, e)
            bucket = (ang / (2 * math.pi) * NB) % 1 < 0.45
            if R - 1.1 < d <= R + 0.45: px(im, x, y, YELLOW if z - e > 1 else ORANGE)
            elif R + 0.45 < d <= R + 1.6 and bucket: px(im, x, y, DARK if z - e > 1 else BLACK)
    for a in range(0, 360, 90):
        t = math.radians(a + 22)
        for k in range(1, R - 1): px(im, *wheel_px(k * math.cos(t), k * math.sin(t)), ORANGE)
    px(im, *HUB, DARK); px(im, HUB[0] - 1, HUB[1], YELLOW)
    return framed(im, (0, 4))


def fuelcell():
    """The white cabinet with its two ribbed stacks, the big hydrogen sphere and the small oxygen one."""
    im = canvas(3, 3)
    def ball(gx, gy, r, L):
        cx, cy = gx + L + r, gy - L - r
        m = Image.new('L', im.size, 0)
        ImageDraw.Draw(m).ellipse([cx - r + 2, cy - r + L + 3, cx + r + 2, cy + r + L + 1], fill=255)
        _civ.shade_mask(im, m)
        for dx in (-(r // 2), r // 2):
            top = cy + int(math.sqrt(r * r - dx * dx))
            line(im, [(cx + dx, top), (cx + dx - L - 1, top + L + 1)], DARK)
        sphere(im, cx, cy, r)
    X, Y, W, D, H = 14, 12, 12, 9, 4
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(2, 2))
    for p in [south_px(X, Y, W, D, H, 1, u, 1) for u in (8, 11)]: px(im, *p, BLACK)
    door = south_px(X, Y, W, D, H, 1, 4, 1)
    rect(im, door[0] - 1, door[1], door[0], door[1] + 2, DARK)
    SW, SD, SH = 9, 2, 2
    for sy in (Y, Y + 4):
        sx = X + 2
        block(im, sx, sy, SW, SD, SH, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=(1, 1), edge=False, base_line=DARK)
        for u in range(1, SW - 1, 2):
            line(im, [(sx + u, sy), (sx + u, sy + SD - 1)], MID)
            for v in range(SH): px(im, *south_px(sx, sy, SW, SD, SH, 1, u, v), DARK)
        line(im, [(sx + SW - 1, sy), (sx + SW - 1, sy + SD - 1)], DARK)
    line(im, [(13, 26), (13, 30)], LIGHT); px(im, 13, 29, BLUE)
    line(im, [(22, 26), (24, 26)], LIGHT); px(im, 23, 26, RED)
    ball(12, 36, 3, 2)
    ball(20, 36, 6, 2)
    return framed(im)


def dish():
    """The big white dish on its mount."""
    with quiet(): im, _ = mb.dish()
    # (its receiver hut, south-east, left out: the dish fills the icon)
    return framed(im, (10, 3))


def garage():
    """The hangar vault, its door dark in the lit west end."""
    im = canvas(3, 3)
    vault(im, 12, 30, 22, 7, body=(WHITE, LIGHT, MID, DARK), ribs=4)
    for th10 in range(4, 28):
        th = math.pi * th10 / 32
        h, gy = 7 * math.sin(th), 22 - 7 * math.cos(th)
        for s in range(0, max(0, round(h) - 2)):
            px(im, round(12 + s), round(gy - s), DARK)
    px(im, 13, 19, YELLOW)
    return framed(im)


def pad():
    """The sintered disc with its ring and cross, the edge lights, the blast berm round the north-east."""
    im = canvas(3, 3)
    CX, CY, R = 21, 26, 12
    for y in range(CY - R, CY + R + 1):
        for x in range(CX - R, CX + R + 1):
            d = math.hypot(x - CX, y - CY)
            if d <= R:
                c = MID if d > R - 1.2 else DARK
                if d < 5 and rnd(x, y, 'pad') % 100 < (5 - d) * 14: c = BLACK
                px(im, x, y, c)
    for a in range(0, 360, 4):
        t = math.radians(a)
        px(im, CX + round(8 * math.cos(t)), CY + round(8 * math.sin(t)), WHITE if a % 24 < 18 else DARK)
    for k in range(-3, 4):
        px(im, CX + k, CY, YELLOW); px(im, CX, CY + k, YELLOW)
    for a in range(0, 360, 90):
        t = math.radians(a)
        px(im, CX + round((R - 1) * math.cos(t)), CY + round((R - 1) * math.sin(t)), RED if a in (0, 180) else YELLOW)
    for a in range(-110, 10, 3):
        t = math.radians(a)
        for rr in (R + 2, R + 3):
            x, y = CX + round(rr * math.cos(t)), CY + round(rr * math.sin(t))
            for hgt in range(0, 2):
                px(im, x + hgt, y - hgt, LIGHT if hgt == 1 else MID)
            deep(im, x + 2, y)
    return framed(im)


# ---- the tools

def pick_up():
    """Pick up (the tool's id is 'bulldozer'): a module lifted straight off its plot, the corners of where it stood
    marked on the ground, and an arrow up."""
    im = Image.new('RGB', (S, S), KEY)
    X, Y, W, D, H, LIFT = 11, 11, 16, 7, 5, 6
    # where it stood: its shadow, and white corners round it
    x0, y0, x1, y1 = X - H - 1, Y + H + LIFT - 1, X + W - H, Y + D + H + LIFT
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rectangle([x0 + 2, y0 + 2, x1 - 2, y1 - 2], fill=255)
    _civ.shade_mask(im, m)
    for cx, sx in ((x0, 1), (x1, -1)):
        for cy, sy in ((y0, 1), (y1, -1)):
            for k in range(4): px(im, cx + sx * k, cy, WHITE); px(im, cx, cy + sy * k, WHITE)
    block(im, X, Y, W, D, H, roof=LIGHT, west=WHITE, south=MID, skew=1, sh=None)
    for u in range(2, W - 1, 3): px(im, *south_px(X, Y, W, D, H, 1, u, 1), BLACK)
    rect(im, X + W - 4, Y + 2, X + W - 3, Y + 3, DARK)
    # the arrow, from its roof
    AX, TOP, HEAD, LONG = X + W // 2 - 1, 1, 6, 14
    arrow = {(x, TOP + k) for k in range(HEAD) for x in range(AX - k, AX + k + 2)}
    arrow |= {(x, y) for y in range(TOP + HEAD, TOP + LONG) for x in range(AX - 1, AX + 3)}
    for x, y in arrow:
        for p in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if p not in arrow: px(im, *p, BLACK)
    for p in arrow: px(im, *p, YELLOW)
    return im


# the power line's pole: a wooden pole with its crossarm and wires (moonui.ts drew it on the fly), at 2x
POLE = ['................',
        '................',
        '..i....ii....i..',
        '.aaaaaaaaaaaaaa.',
        'w.....pPPp.....w',
        '.w....pPPp....w.',
        '..w...pPPp...w..',
        '...ww.pPPp.ww...',
        '.....wpPPpw.....',
        '......pPPp......',
        '......pPPp......',
        '......pPPp......',
        '......pPPp......',
        '......pPPp......',
        '.....ssssss.....',
        '................']
POLE_INK = {'i': (0xe8, 0xec, 0xf2), 'a': (0x6b, 0x52, 0x36), 'p': (0x9a, 0x7a, 0x50), 'P': (0x5e, 0x45, 0x29),
            'w': (0x1d, 0x22, 0x2c), 's': KEY_SHADE}


def wire():
    out = Image.new('RGB', (S, S), KEY)
    for y, row in enumerate(POLE):
        for x, ch in enumerate(row):
            if ch in POLE_INK: rect(out, 2 * x, 2 * y, 2 * x + 1, 2 * y + 1, POLE_INK[ch])
    return out


def query():
    """The Earth toolbar's magnifying glass at 2x, on regolith."""
    im = tool_icons.draw('query').resize((S, S), Image.NEAREST)
    out = Image.new('RGB', (S, S), KEY)
    out.paste(im, (0, 0), im)
    return out


ICONS = {'query': query, 'bulldozer': pick_up, 'wire': wire, 'lander': lander, 'habitat': habitat, 'control': control, 'lab': lab,
         'hydroponics': hydroponics, 'icemine': icemine, 'he3mine': he3mine, 'fuelcell': fuelcell, 'tank': tank,
         'dish': dish, 'garage': garage, 'pad': pad, 'solar': solar}


def on_regolith(im, seed):
    """An icon's key colours over speckled regolith: the ground shows through, shadows darken it."""
    g = Image.new('RGBA', (S, S), REG + (255,))
    p = g.load()
    for y in range(S):
        for x in range(S):
            if rnd(x, y, seed) % 37 == 0: p[x, y] = SPECK + (255,)
    g.alpha_composite(finish(im))
    return g


if __name__ == '__main__':
    strip = Image.new('RGBA', (S * len(ORDER), S))
    for i, name in enumerate(ORDER):
        if DEBUG: print(name)
        im = ICONS[name]()
        if name == 'wire':
            # (its wood isn't in the palette: finish() would refuse it)
            g = Image.new('RGBA', (S, S), REG + (255,))
            gp = g.load()
            for y in range(S):
                for x in range(S):
                    c = im.getpixel((x, y))
                    if c == KEY_SHADE: gp[x, y] = (0x6f, 0x6f, 0x6f, 255)
                    elif c != KEY: gp[x, y] = c + (255,)
                    elif rnd(x, y, 'icon-wire') % 37 == 0: gp[x, y] = SPECK + (255,)
            strip.paste(g, (i * S, 0))
        else:
            strip.paste(on_regolith(im, f'icon-{name}'), (i * S, 0))
    os.makedirs(UI, exist_ok=True)
    strip.save(os.path.join(UI, 'moon-tools.png'))
    strip.save(os.path.join(HERE, 'toolicons.png'))
    strip.resize((strip.width * 4, strip.height * 4), Image.NEAREST).save(os.path.join(HERE, 'toolicons@4x.png'))
    print('wrote', len(ORDER), 'icons to client/public/assets/ui/moon-tools.png')

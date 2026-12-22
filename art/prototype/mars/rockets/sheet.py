"""Review sheets for the Mars cargo and crew vehicles, beside the art already in the game, at game scale and zoomed:
writes $SHEETS/mars-rockets-{pad,stages,ships,landers,flight}.png. Run make.py first.

    python3 art/prototype/mars/rockets/sheet.py
"""
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _rk import *  # noqa: F401,F403,E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

SPACE = (12, 14, 28, 255)
MARS = (172, 98, 66, 255)
INK = (235, 235, 235, 255)
FONT = ImageFont.load_default()


def img(rel):
    return Image.open(os.path.join(ASSETS, rel)).convert('RGBA')


def cells(im, w, h=None):
    h = h or im.height
    return [im.crop((i * w, 0, i * w + w, h)) for i in range(im.width // w)]


def label(g, x, y, text, k=1):
    """A label drawn at 1x then (for a zoomed board) scaled up with the board."""
    g.text((x, y), text, fill=INK, font=FONT)


def board(items, bg, gap=6, top=14, pad=6, k=1, labels=True):
    """items: [(label, image)] in a row, bottoms aligned; drawn at 1x, returned at k x."""
    h = max(i.height for _, i in items) + top + pad
    w = sum(i.width for _, i in items) + gap * (len(items) + 1)
    out = Image.new('RGBA', (w, h), bg)
    x = gap
    for _, i in items:
        out.alpha_composite(i, (x, h - pad - i.height))
        x += i.width + gap
    out = zoom(out, k)
    g = ImageDraw.Draw(out)
    x = gap
    for t, i in items:
        if labels:
            g.text((x * k, 2), t, fill=INK, font=FONT)
        x += i.width + gap
    return out


def stack(boards, bg, gap=8, title=None):
    w = max(b.width for b in boards)
    h = sum(b.height for b in boards) + gap * (len(boards) + 1) + (16 if title else 0)
    out = Image.new('RGBA', (w + 2 * gap, h), bg)
    y = gap
    if title:
        ImageDraw.Draw(out).text((gap, 4), title, fill=INK, font=FONT)
        y += 16
    for b in boards:
        out.alpha_composite(b, (gap, y))
        y += b.height + gap
    return out


def on_pad(rocket, base, fr):
    """The spaceport with a rocket frame on its pad (rockets.ts PAD), room above for the tall ones."""
    sp = img('buildings/spaceport.png')
    out = Image.new('RGBA', (176, 184), (0, 0, 0, 0))
    out.alpha_composite(sp, (0, 40))
    out.alpha_composite(rocket, (92 - base[0], 112 + 40 - base[1]))
    return out


def main():
    old = cells(img('buildings/rocket.png'), 64)
    cargo = cells(img('buildings/marscargo-rocket.png'), 84)
    crew = cells(img('buildings/marscrew-rocket.png'), 92)
    CB, RB = (23, 60), (26, 65)

    # ---------- pad: the spaceport with each rocket, 1x, then the rockets alone at 4x
    row1 = board([('existing rocket', on_pad(old[0], (19, 44), 0)), ('marscargo', on_pad(cargo[0], CB, 0)),
                  ('marscargo firing', on_pad(cargo[1], CB, 1)), ('marscrew', on_pad(crew[0], RB, 0)),
                  ('marscrew firing', on_pad(crew[2], RB, 2))], (40, 40, 60, 255), k=2)
    row2 = board([('existing', old[0]), ('', old[1]), ('marscargo', cargo[0]), ('', cargo[1]), ('', cargo[2]),
                  ('marscrew', crew[0]), ('', crew[1]), ('', crew[2])], (40, 40, 60, 255), k=4)
    stack([row1, row2], (30, 30, 44, 255), title='Mars cargo and crew rockets on the pad: 2x on the spaceport, 4x alone').save(
        os.path.join(SHEETS, 'mars-rockets-pad.png'))

    # ---------- stages: the parts apart, each drawn on the rocket's own anchor, pulled apart along the axis
    def exploded(parts, fw, fh, gaps):
        out = Image.new('RGBA', (fw + 60, fh + 60), (0, 0, 0, 0))
        for p, d in zip(parts, gaps):
            out.alpha_composite(p, (int(d[0]), 60 + int(d[1])))
        return out
    s1 = cells(img('marscargo-stage1.png'), 84)
    s2 = cells(img('marscargo-stage2.png'), 84)
    fa = cells(img('marscargo-fairing.png'), 84)
    c1 = cells(img('marscrew-stage1.png'), 92)
    c2 = cells(img('marscrew-stage2.png'), 92)
    tw = cells(img('marscrew-tower.png'), 92)
    old_st = img('rocket-stages.png').crop((8 * 25, 0, 9 * 25, 25))
    row1 = board([('existing (orbit)', old_st),
                  ('cargo: S1 falls away', exploded([s1[0], s2[1], fa[0], fa[1]], 84, 84, [(0, 0), (10, -10), (10, -10), (10, -10)])),
                  ('fairing opens', exploded([s2[2], img('marscargo-payload.png'), fa[0], fa[1]], 84, 84, [(4, -4), (4, -4), (2, -12), (16, 0)])),
                  ('ship out', exploded([s2[0], img('marscargo-ship.png').crop((0, 0, 32, 32))], 84, 84, [(0, 0), (50, -60)])),
                  ('crew: side cores off', exploded([c1[0], c1[1], c1[2], c2[0]], 92, 88, [(-8, 0), (8, 6), (0, 0), (0, 0)])),
                  ('core off', exploded([c1[2], c2[1]], 92, 88, [(0, 0), (10, -10)])),
                  ('tower off', exploded([tw[0], c2[3]], 92, 88, [(14, -20), (4, -4)]))], (40, 40, 60, 255), k=3)
    row2 = board([('cargo parts', s1[0]), ('', s2[0]), ('', s2[1]), ('', fa[0]), ('', fa[1]), ('', img('marscargo-payload.png')),
                  ('crew parts', c1[0]), ('', c1[1]), ('', c1[2]), ('', c2[0]), ('', c2[3]), ('', tw[0])],
                 (40, 40, 60, 255), k=2)
    stack([row1, row2], (30, 30, 44, 255), title='Stage separation: parts share the rocket\'s frame and base (3x, then 2x)').save(
        os.path.join(SHEETS, 'mars-rockets-stages.png'))

    # ---------- ships, beside the rover's craft and the Venus ship
    old_mars = img('mars-flight.png').crop((0, 0, 15, 15))
    old_ven = img('venus-ship.png')
    cs = cells(img('marscargo-ship.png'), 32)
    rs = cells(img('marscrew-ship.png'), 72)
    items = [('rover craft', old_mars), ('venus ship', old_ven), ('cargo: cruise', cs[0]), ('aeroshell', cs[1]),
             ('entry', cs[2]), ('', cs[3]), ('cruise stage', cs[4]), ('crew ship', rs[0]), ('firing', rs[1]),
             ('lander parts', rs[3])]
    stack([board(items, SPACE, k=1, labels=False, top=4), board(items, SPACE, k=4)], (30, 30, 44, 255),
          title='Mars-bound craft, nose right (1x, 4x); in flight they turn (marscargo/marscrew-ship-flight.png)').save(
        os.path.join(SHEETS, 'mars-rockets-ships.png'))

    # ---------- landers on Mars' ground, beside the rover, its landing, the Moon and Venus landers
    rover = img('buildings/mars-rover.png').crop((0, 0, 12, 11))
    landing = cells(img('buildings/mars-landing.png'), 24)
    moon = img('buildings/moon_lander.png')
    venus = img('buildings/venus_lander.png').crop((0, 0, 32, 32))
    cl = cells(img('buildings/marscargo-lander.png'), 48)
    cr = cells(img('buildings/marscrew-lander.png'), 32)
    du = cells(img('buildings/mars-touchdown-dust.png'), 56)

    def with_dust(fr, cell_anchor, d):
        w = max(fr.width, d.width)
        out = Image.new('RGBA', (w, fr.height), (0, 0, 0, 0))
        out.alpha_composite(d, ((w - d.width) // 2 + 0, cell_anchor[1] - 13))
        out.alpha_composite(fr, ((w - fr.width) // 2, 0))
        return out
    items = [('rover', rover), ('rover landing', landing[1]), ('', landing[12]), ('moon lander', moon),
             ('venus lander', venus),
             ('cargo', cl[0]), ('fire', cl[1]), ('', with_dust(cl[2], (24, 33), du[2])), ('unloaded', cl[3]),
             ('crew', cr[0]), ('fire', cr[1]), ('', with_dust(cr[2], (16, 46), du[1])),
             ('dust', du[0]), ('', du[1]), ('', du[2]), ('', du[3])]
    stack([board(items, MARS, k=1, labels=False, top=4), board(items, MARS, k=4)], (30, 30, 44, 255),
          title='Landers on Mars\' map, upright (1x, 4x)').save(os.path.join(SHEETS, 'mars-rockets-landers.png'))

    # ---------- flight sheets: a few headings of each, beside the existing rocket's, at 3x
    def some(rel, cell, rows):
        sh = img(rel)
        out = Image.new('RGBA', (cell * 8, cell * len(rows)), SPACE)
        for r, row in enumerate(rows):
            for i, hd in enumerate(range(0, 32, 4)):
                out.alpha_composite(sh.crop((hd * cell, row * cell, hd * cell + cell, row * cell + cell)), (i * cell, r * cell))
        return out
    boards = [board([('existing lander-flight', some('lander-flight.png', 42, [0, 3]))], SPACE, k=3),
              board([('marscargo-flight', some('marscargo-flight.png', 70, [0, 3]))], SPACE, k=3),
              board([('marscrew-flight', some('marscrew-flight.png', 73, [0, 3]))], SPACE, k=3),
              board([('marscargo-stages', some('marscargo-stages.png', 29, [0, 3, 6, 9])),
                     ('marscrew-stages', some('marscrew-stages.png', 32, [0, 3, 6, 9, 12]))], SPACE, k=3),
              board([('marscargo-ship-flight', some('marscargo-ship-flight.png', 25, [0, 3, 6])),
                     ('marscrew-ship-flight', some('marscrew-ship-flight.png', 44, [0, 3, 9]))], SPACE, k=3)]
    stack(boards, (30, 30, 44, 255), title='Flight sheets (every 4th heading, 3x)').save(
        os.path.join(SHEETS, 'mars-rockets-flight.png'))


if __name__ == '__main__':
    main()

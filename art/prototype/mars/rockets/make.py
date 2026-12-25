"""Writes the Mars cargo and crew vehicles' sprites into client/public/assets (see README.md for the layouts), their
flight sheets, and review sheets (mars-rockets-*.png) into $SHEETS.

    ~/.cache/gc-art-venv/bin/python art/prototype/mars/rockets/make.py
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', '..', 'moon', 'rocket'))
from _rk import *  # noqa: F401,F403,E402
from PIL import Image, ImageDraw  # noqa: E402
import pad  # noqa: E402
import ships  # noqa: E402
import landers  # noqa: E402
from rocket_sheet import HEADINGS, LENGTHS, SCALE, crop, frame, scale2x  # noqa: E402

STEP = 8 / SCALE


def save(im, rel):
    path = os.path.join(ASSETS, rel)
    im.save(path)
    return path


def big8(im):
    return scale2x(scale2x(scale2x(im)))


def heading_sheet(bigs, align=True):
    """bigs: 8x sprites, nose right. One row per length per sprite, a column per heading (lander-flight.png's
    layout). align: pad each later one on the nose side to the first's length (the firing ones: flame at the tail),
    so their bodies sit where the first's does."""
    if align:
        w0 = bigs[0].width
        out = [bigs[0]]
        for b in bigs[1:]:
            extra = b.width - w0
            if extra > 0:
                p = Image.new('RGBA', (b.width + extra, b.height))
                p.paste(b, (0, 0))
                b = p
            out.append(b)
        bigs = out
    cell = math.ceil(max(math.hypot(*b.size) if not align else b.width for b in bigs) / STEP) + 2
    sheet = Image.new('RGBA', (cell * HEADINGS, cell * len(LENGTHS) * len(bigs)))
    for k, b in enumerate(bigs):
        for j, ln in enumerate(LENGTHS):
            for i in range(HEADINGS):
                sheet.paste(frame(b, i * 360 / HEADINGS, ln, cell, STEP), (i * cell, (k * len(LENGTHS) + j) * cell))
    return sheet, cell


def lean_big(fr):
    """A pad-view (leaning) frame at 8x, turned nose right."""
    return big8(fr).rotate(-45, resample=Image.NEAREST, expand=True)


def main():
    notes = []
    built = {}
    for kind in ('marscargo', 'marscrew'):
        sets, base = pad.build(kind)
        built[kind] = (sets, base)
        fw, fh = sets['rocket'][0].size
        save(strip(sets['rocket']), f'buildings/{kind}-rocket.png')
        notes.append(f'{kind}-rocket.png: {len(sets["rocket"])} frames {fw}x{fh}, base {base}')
        for name, fs in sets.items():
            if name == 'rocket':
                continue
            save(strip(fs), f'{kind}-{name}.png')
            notes.append(f'{kind}-{name}.png: {len(fs)} frames {fw}x{fh}, base {base}')

        # the whole rocket in flight: coasting and firing, every heading, at half size
        bigs = [crop(lean_big(sets['rocket'][f])) for f in (0, 1)]
        # (crop: the coasting one from its body; the firing one keeps the same nose end, its flame off the tail)
        sheet, cell = heading_sheet(bigs)
        save(sheet, f'{kind}-flight.png')
        notes.append(f'{kind}-flight.png: cells {cell}px, {HEADINGS} headings x {len(LENGTHS)} lengths, coasting then firing')

        # its parts apart: each turned about its own middle; where that middle is from the whole rocket's
        whole = lean_big(sets['rocket'][0])
        wb = whole.getbbox()
        wcx, wcy = (wb[0] + wb[2]) / 2, (wb[1] + wb[3]) / 2
        parts = [sets['stage1'][i] for i in range(len(sets['stage1']))] + [sets['stage2'][0]] + \
            (sets['fairing'] + sets['payload'] if kind == 'marscargo' else sets['tower'])
        names = (['stage 1'] if kind == 'marscargo' else ['side core, west', 'side core, east', 'core']) + \
            ['upper stage' if kind == 'marscargo' else 'upper stage, capsule, tower'] + \
            (['fairing, west half', 'fairing, east half', 'payload (the ship packed)'] if kind == 'marscargo' else ['escape tower'])
        pbigs = []
        offs = []
        for n, p in zip(names, parts):
            b = lean_big(p)
            bb = b.getbbox()
            cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
            offs.append(f'{n}: along {(cx - wcx) / STEP:.1f}, across {(cy - wcy) / STEP:.1f}')
            pbigs.append(b.crop(bb))
        cell = math.ceil(max(math.hypot(*b.size) for b in pbigs) / STEP) + 2
        sheet = Image.new('RGBA', (cell * HEADINGS, cell * len(LENGTHS) * len(pbigs)))
        for k, b in enumerate(pbigs):
            for j, ln in enumerate(LENGTHS):
                for i in range(HEADINGS):
                    sheet.paste(frame(b, i * 360 / HEADINGS, ln, cell, STEP), (i * cell, (k * len(LENGTHS) + j) * cell))
        save(sheet, f'{kind}-stages.png')
        notes.append(f'{kind}-stages.png: cells {cell}px, parts in rows of {len(LENGTHS)} lengths: ' + '; '.join(offs))

        # the Mars-bound craft
        sf = [to_rgba(f) for f in ships.frames(kind)]
        save(strip(sf), f'{kind}-ship.png')
        notes.append(f'{kind}-ship.png: {len(sf)} frames {sf[0].size[0]}x{sf[0].size[1]}, nose right')
        sheet, cell = heading_sheet([big8(f) for f in sf], align=False)
        save(sheet, f'{kind}-ship-flight.png')
        notes.append(f'{kind}-ship-flight.png: cells {cell}px, {len(sf)} frames x {len(LENGTHS)} lengths in rows')

    cl = [to_rgba(f) for f in landers.cargo_frames()]
    save(strip(cl), 'buildings/marscargo-lander.png')
    notes.append(f'marscargo-lander.png: {len(cl)} frames {landers.CELL}, anchor {landers.ANCHOR}')
    cr = [to_rgba(f) for f in landers.crew_frames()]
    save(strip(cr), 'buildings/marscrew-lander.png')
    notes.append(f'marscrew-lander.png: {len(cr)} frames {landers.CELL}, anchor {landers.ANCHOR}')
    du = [to_rgba(f) for f in landers.dust_frames()]
    save(strip(du), 'buildings/mars-touchdown-dust.png')
    notes.append(f'mars-touchdown-dust.png: {len(du)} frames {landers.DUST_CELL}, anchor {landers.DUST_ANCHOR}')
    print('\n'.join(notes))
    return built, cl, cr, du


if __name__ == '__main__':
    main()

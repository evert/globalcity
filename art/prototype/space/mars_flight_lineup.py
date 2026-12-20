"""The craft in flight side by side, as the globe draws them (2 screen px an art px; 4 when followed): the Moon rocket
(lander-flight.png), the probe, a satellite, the crew in orbit, the crew coming home (capsule.ts), the Venus ship
(venus-flight.png), and the Mars rover's craft at a few sizes (mars_flight_sheet.py's SCALE), to pick its size.

    python3 art/prototype/space/mars_flight_lineup.py    (needs numpy)
"""
import os
import re
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
import mars_flight_sheet as mf  # noqa: E402

A = os.path.join(ROOT, 'client', 'public', 'assets')
BG = (12, 14, 28, 255)
SIZES = (0.6, 0.35, 0.25, 0.18)


def pixels(name):
    """A picture from capsule.ts: its rows and palette."""
    src = open(os.path.join(ROOT, 'client', 'src', 'capsule.ts')).read()
    consts = dict(re.findall(r"^(?:const )?\s*([A-Z_]+) = '(#[0-9a-f]{6})'", src, re.M))
    body = src[src.index(f'export const {name}: Pixels') :]
    body = body[: body.index('};')]
    rows = re.findall(r"'([^']+)'", body[: body.index('palette')])
    pal = {}
    for k, v in re.findall(r"(\w):\s*('#[0-9a-f]{6}'|[A-Z_]+)", body[body.index('palette') :]):
        pal[k] = v.strip("'") if v.startswith("'") else consts.get(v, '#ff00ff')
    im = Image.new('RGBA', (max(len(r) for r in rows), len(rows)))
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if c in pal:
                h = pal[c]
                im.putpixel((x, y), (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255))
    return im


def cell(path, c, col, row):
    return Image.open(path).convert('RGBA').crop((col * c, row * c, (col + 1) * c, (row + 1) * c))


def mars(scale, heading_i, pitch_i):
    mf.SCALE = scale
    n = max(9, int(round(37 * scale / 0.6 * 0.6)) | 1)
    mf.CELL = n + 4
    return mf.down(mf.view(mf.axes(heading_i * 360 / mf.HEADINGS, mf.PITCHES[pitch_i]), 'coasting'))


def trim(im):
    b = im.getbbox()
    return im.crop(b) if b else im


def main():
    crafts = [
        ('Moon rocket', [cell(os.path.join(A, 'lander-flight.png'), 42, c, 0) for c in (0, 4)]),
        ('probe', [pixels('PROBE')]),
        ('satellite', [cell(os.path.join(A, 'satellite.png'), 19, 0, 0)]),
        ('crew in orbit', [pixels('SPACECRAFT')]),
        ('crew home', [pixels('HOMEWARD')]),
        ('Venus ship', [cell(os.path.join(A, 'venus-flight.png'), 41, c, 8) for c in (0, 4)]),
    ] + [(f'Mars {round(s * 100)}%', [mars(s, 0, 2), mars(s, 4, 1)]) for s in SIZES]
    for k, name in ((2, 'mars_flight_lineup.png'), (4, 'mars_flight_lineup_followed.png')):
        pics = [(label, [trim(p).resize((trim(p).width * k, trim(p).height * k), Image.NEAREST) for p in ims]) for label, ims in crafts]
        wide = [max(sum(p.width for p in ims) + 12 * len(ims), 7 * len(label)) + 24 for label, ims in pics]
        W = sum(wide) + 24
        H = max(p.height for _, ims in pics for p in ims) + 60
        out = Image.new('RGBA', (W, H), BG)
        d = ImageDraw.Draw(out)
        x = 24
        for (label, ims), w in zip(pics, wide):
            x0 = x
            for p in ims:
                out.alpha_composite(p, (x, 20 + (H - 60 - p.height) // 2))
                x += p.width + 12
            d.text((x0, H - 28), label, fill=(200, 210, 230, 255))
            x = x0 + w
        out.save(os.path.join(HERE, name))
        if k == 2:
            out.resize((out.width * 3, out.height * 3), Image.NEAREST).save(os.path.join(HERE, 'mars_flight_lineup@3x.png'))
        print(name, out.size)


if __name__ == '__main__':
    main()

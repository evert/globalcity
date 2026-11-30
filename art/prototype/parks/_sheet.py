"""The park designs at 5x on a dark background, with today's parks (Micropolis tiles 40-43 and the fountain) first
for comparison -> _sheet.png"""
import json, os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
TILES = os.path.join(HERE, '..', '..', '..', 'client', 'public', 'assets', 'micropolis', 'tiles.png')
ROWS = [('Today', ['@40', '@41', '@42', '@43', '@840']),
        ('New 1x1', ['flowerbeds', 'duckpond', 'playground', 'shadetree', 'gazebo', 'statue']),
        ('New 2x2', ['formal_garden', 'pond_park', 'playground_park', 'japanese_garden', 'community_garden', 'bandstand'])]
S, GAP, LABEL, BG = 5, 18, 16, (0x1e, 0x1e, 0x28)
meta = json.load(open(os.path.join(HERE, 'meta.json')))
tiles = Image.open(TILES).convert('RGB')
font = ImageFont.load_default()
NAMES = {'@40': 'Woods', '@41': 'Woods', '@42': 'Woods', '@43': 'Woods', '@840': 'Fountain'}

def img(slug):
    if slug.startswith('@'):
        i = int(slug[1:]); return tiles.crop(((i % 16) * 16, (i // 16) * 16, (i % 16) * 16 + 16, (i // 16) * 16 + 16))
    return Image.open(os.path.join(HERE, f'{slug}.png'))

rows = []
for title, slugs in ROWS:
    ims = [img(s) for s in slugs]
    rows.append((title, slugs, ims, sum(i.width * S for i in ims) + GAP * (len(ims) + 1), max(i.height * S for i in ims) + LABEL + GAP + 14))
W = max(r[3] for r in rows) + 80; H = sum(r[4] for r in rows) + GAP
sheet = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(sheet)
y = GAP
for title, slugs, ims, w, h in rows:
    d.text((GAP, y), title, fill=(160, 200, 255), font=font)
    x = GAP
    yy = y + 14
    for im, slug in zip(ims, slugs):
        big = im.resize((im.width * S, im.height * S), Image.NEAREST)
        sheet.paste(big, (x, yy))
        name = NAMES.get(slug) or meta[slug]['name']
        tw = d.textlength(name, font=font)
        d.text((x + (big.width - tw) / 2, yy + big.height + 3), name, fill=(220, 220, 220), font=font)
        x += big.width + GAP
    y += h
sheet.save(os.path.join(HERE, '_sheet.png'))
print('wrote', sheet.size)

"""Game-scale comparison: the probe, the Moon lander's rocket, the Venus ship and the Mars craft, at 2x (as the globe draws them) and 6x.

    python3 art/prototype/space/mars_flight_compare.py . art/prototype/space/mars_flight_compare.png
"""
import sys
from PIL import Image

root = sys.argv[1]
out = sys.argv[2]
venus = Image.open(f'{root}/client/public/assets/venus-flight.png').convert('RGBA')
mars = Image.open(f'{root}/client/public/assets/mars-flight.png').convert('RGBA')
rocket = Image.open(f'{root}/client/public/assets/lander-flight.png').convert('RGBA')
RC = 42
VC, MC = 41, 15
PROBE = ['k......k', '.k....k.', '..kkkk..', '..kwgk..', '..kggk..', '..kkkk..', '.k....k.', 'k......k']
pal = {'k': (31, 31, 31, 255), 'w': (236, 236, 236, 255), 'g': (168, 168, 168, 255)}
probe = Image.new('RGBA', (8, 8))
for y, r in enumerate(PROBE):
    for x, c in enumerate(r):
        if c in pal:
            probe.putpixel((x, y), pal[c])


def vframe(col, pitch_i, roll=0, look=0):
    row = (look * 5 + pitch_i) * 4 + roll
    return venus.crop((col * VC, row * VC, (col + 1) * VC, (row + 1) * VC))


def mframe(col, pitch_i, look=0):
    row = look * 5 + pitch_i
    return mars.crop((col * MC, row * MC, (col + 1) * MC, (row + 1) * MC))


bg = (12, 14, 28, 255)
# row A: at 2x: probe, venus ship (3 headings, pitch 0), mars craft (pitch 0 and 35, 6 headings, coasting + firing)
items = [probe, rocket.crop((0, 0, RC, RC)), rocket.crop((4 * RC, 0, 5 * RC, RC))] + [vframe(c, 2) for c in (0, 4, 10)] + [mframe(c, p) for p in (2, 1) for c in (0, 4, 8, 12)] + [mframe(c, 2, 1) for c in (0, 6)]
W = sum(i.width * 2 + 16 for i in items) + 16
H1 = 2 * VC + 32
big = [mframe(c, p) for p, c in ((2, 0), (2, 4), (2, 8), (1, 6), (3, 2), (0, 0))] + [mframe(4, 2, 1)]
W2 = sum(i.width * 6 + 16 for i in big) + 16
canvas = Image.new('RGBA', (max(W, W2), H1 + 6 * MC + 32), bg)
x = 16
for it in items:
    s = it.resize((it.width * 2, it.height * 2), Image.NEAREST)
    canvas.alpha_composite(s, (x, 16 + (2 * VC - s.height) // 2))
    x += s.width + 16
x = 16
for it in big:
    s = it.resize((it.width * 6, it.height * 6), Image.NEAREST)
    canvas.alpha_composite(s, (x, H1 + 16))
    x += s.width + 16
canvas.save(out)
print(out, canvas.size)

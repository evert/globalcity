# saturn-raw.ppm -> saturn-fixed.ppm: missing pixels (0) get their row's mean (Saturn is banded), rows with nothing take
# the nearest row that has; then one stretch for all three channels, from the 1st to the 99.8th percentile.
import sys
d = open(sys.argv[1], 'rb').read()
head, px = d.split(b'\n', 1)
_, w, h, _ = head.split()
w, h = int(w), int(h)
px = bytearray(px)
row = w * 3
means = []
for y in range(h):
    r = px[y * row:(y + 1) * row]
    s = [0, 0, 0]; n = 0
    for x in range(0, row, 3 * 7):
        if r[x] or r[x + 1] or r[x + 2]:
            s[0] += r[x]; s[1] += r[x + 1]; s[2] += r[x + 2]; n += 1
    means.append([v / n for v in s] if n > w // 70 else None)
# the rings' shadow: rows much darker than the rows round them are treated as missing too
lum = [sum(m) if m else None for m in means]
dark = set()
for y in range(h):
    near = [lum[j] for j in range(max(0, y - 120), min(h, y + 120), 8) if lum[j]]
    if lum[y] and near and lum[y] < 0.9 * sorted(near)[len(near) // 2]:
        dark.add(y)
for y in sorted(dark):
    for j in range(max(0, y - 8), min(h, y + 9)):
        means[j] = None
        px[j * row:(j + 1) * row] = bytes(row)
valid = [y for y in range(h) if means[y]]
import bisect
filled = list(means)
for y in range(h):
    if not means[y]:
        i = bisect.bisect(valid, y)
        a = valid[i - 1] if i > 0 else None
        b = valid[i] if i < len(valid) else None
        # (a little way off the gap: its own edge rows are still a little shaded)
        a2 = valid[max(0, i - 12)] if a is not None else None
        b2 = valid[min(len(valid) - 1, i + 11)] if b is not None else None
        if a is None: filled[y] = means[b2]
        elif b is None: filled[y] = means[a2]
        else:
            t = (y - a) / (b - a)
            filled[y] = [means[a2][c] * (1 - t) + means[b2][c] * t for c in range(3)]
means = filled
vals = sorted(px[i] for i in range(0, len(px), 101) if px[i])
lo, hi = vals[len(vals) // 100] * 0.75, vals[-len(vals) // 500]
lut = bytes(max(0, min(255, round(max(0, (v - lo) / (hi - lo)) ** 1.25 * 255))) for v in range(256))
for y in range(h):
    m = means[y]; b = y * row
    for x in range(b, b + row, 3):
        if not (px[x] or px[x + 1] or px[x + 2]):
            px[x], px[x + 1], px[x + 2] = round(m[0]), round(m[1]), round(m[2])
print('lo', lo, 'hi', hi)
px = px.translate(lut)
warm = [bytes(round(v * k) for v in range(256)) for k in (1.0, 0.9, 0.7)]
for c in range(3):
    px[c::3] = px[c::3].translate(warm[c])
open(sys.argv[2], 'wb').write(head + b'\n' + px)

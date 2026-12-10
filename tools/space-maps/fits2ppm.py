# saturn.fits (3 big-endian float32 planes, -999.9 where missing) -> a PPM, each plane stretched by its own 0.5..99.5 percentiles
import sys, array
src, dst = sys.argv[1], sys.argv[2]
f = open(src, 'rb')
hdr = {}
while True:
    block = f.read(2880)
    cards = [block[i:i + 80].decode('ascii') for i in range(0, 2880, 80)]
    done = False
    for c in cards:
        k = c[:8].strip()
        if k == 'END':
            done = True
            break
        if '=' in c[:10]:
            hdr[k] = c[10:].split('/')[0].strip()
    if done:
        break
w, h, n = int(hdr['NAXIS1']), int(hdr['NAXIS2']), int(hdr['NAXIS3'])
planes = []
for p in range(n):
    a = array.array('f')
    a.frombytes(f.read(w * h * 4))
    if sys.byteorder == 'little':
        a.byteswap()
    planes.append(a)
out = bytearray(w * h * 3)
for p, a in enumerate(planes):
    good = sorted(v for v in a[::97] if v > -900)
    lo, hi = good[len(good) // 200], good[-len(good) // 200]
    k = 255 / (hi - lo)
    out[p::3] = bytes(0 if v < -900 else max(0, min(255, int((v - lo) * k))) for v in a)
    print('plane', p, 'lo', lo, 'hi', hi, 'missing', sum(1 for v in a[::97] if v < -900) * 97)
open(dst, 'wb').write(b'P6 %d %d 255\n' % (w, h) + out)

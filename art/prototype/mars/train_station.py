"""The enclosed train station, a sketch to pick from: a long pressurised hall, 5 x 2 tiles (2 x 5 at the east and west
gates). The track runs through its outer row, in at one short end and out at the other; a crossing hall in the middle
joins it to the dome's gate through an airlock. Alone in the base, a loading dock stands where the airlock would be.

A solid in the buildings' view (domes2.py): a point z up shows z px to the right and z px higher. On train_concepts.py's sheet.
"""
from dome import *  # noqa: F401,F403
import buildings as B

LONG, DEEP = 5, 2
LEN = LONG * T
RISE = 16                                                 # nothing is taller
GLASS, GLASS2 = (78, 104, 126), (142, 170, 188)
DUST = (122, 78, 56)
SUN = (-.52, -.52, .68)


def arch(c, half, wall, rise):
    """How high a barrel vault is at c from its middle."""
    q = 1 - (c / half) ** 2
    return wall + rise * math.sqrt(q) if q > 0 else -1


class Station:
    """side: the dome's gate it stands at ('N', 'E', 'S', 'W'), or 'base' (alone, its dock to the south)."""

    def __init__(self, side):
        self.side, self.alone = side, side == 'base'
        self.face = 'N' if self.alone else side
        self.flat = self.face in 'NS'
        self.w, self.h = (LONG, DEEP) if self.flat else (DEEP, LONG)

    def local(self, x, y):
        """(along the hall, across it: 0 the track, + towards the dome) of ground px (x, y)."""
        return {'S': (x, 24 - y), 'N': (x, y - 8), 'E': (y, 24 - x), 'W': (y, x - 8)}[self.face]

    def world(self, ns, nc):
        return {'S': (ns, -nc), 'N': (ns, nc), 'E': (-nc, ns), 'W': (nc, ns)}[self.face]

    def part(self, s, c, z):
        """What is at (s, c, z): (part, its normal along s, across c, up), or None."""
        m = s - LEN / 2; end = min(s, LEN - s)
        if z < 0 or end < 0: return None
        # the way in, at either end
        if abs(c) <= 5.2 and z <= arch(c, 5.3, 4.5, 4.7) and end < 7: return ('dark', 0, 0, 1) if end >= 2.5 else None
        if end < 4 and end >= .5 and z <= arch(c, 8, 4.6, 7.6): return ('portal', 0, c / 8, max(.1, 1 - abs(c) / 8))
        if abs(m) <= 9 and -8 <= c <= (8 if not self.alone else 11) and z <= arch(m, 9, 5, 9):
            return 'cross', m / 9 if z > 4 else math.copysign(1, m), 0, math.sqrt(max(0, 1 - (m / 9) ** 2)) if z > 4 else 0
        rib = end >= 4 and (s - 7) % 11 < 1.01
        if end >= 4 and abs(c) <= 7.5 and z <= arch(c, 7.5, 4.2, 6.6) + (.8 if rib else 0):
            up = z > 4
            return 'rib' if rib else 'hall', 0, c / 7.5 if up else math.copysign(1, c), math.sqrt(max(0, 1 - (c / 7.5) ** 2)) if up else 0
        if not self.alone and 8 < c <= 24 and abs(m) <= 6 and z <= arch(m, 6, 3, 5.6):
            return 'lock', m / 6 if z > 3 else math.copysign(1, m), 0, math.sqrt(max(0, 1 - (m / 6) ** 2)) if z > 3 else 0
        if self.alone: return self.dock(s, c, z)
        return None

    CRATES = [(7, 14, 12, 18, 3, 6), (15, 22, 12, 18, 3, 6), (23, 30, 12, 18, 3, 6)]

    def dock(self, s, c, z):
        for s0, s1, c0, c1, z0, z1 in self.CRATES:
            if s0 <= s < s1 and c0 <= c < c1 and z0 <= z <= z1:
                return 'crate', s - s0, c - c0, z1 - z
        if 54 <= s < 74 and 12 <= c < 19 and 3 <= z <= 6 and (z < 5 or 13 <= c < 18):
            return 'steel', s, c, z
        if 4 <= s <= LEN - 4 and 7 < c <= 22 and z <= 2: return 'dock', s, c, z
        return None

    def paint(self, x, y, z, face):
        """(day's colour, its light by night or None)."""
        s, c = self.local(x, y); what, ns, nc, up = self.part(s, c, z); m = s - LEN / 2; end = min(s, LEN - s)
        if what == 'dark': return ((24, 22, 24), None) if z < 8 else (YELLOW, B.WARM)
        if what == 'dock':
            if face == 'top': return (LIGHT if c < 20.5 else (YELLOW if int(s) // 3 % 2 else DARK)), None
            return MID if face == 'south' else LIGHT, None
        if what == 'crate':
            if face == 'top': return ((76, 128, 66) if 1 <= ns < 6 and 1 <= nc < 5 else WHITE), None
            return (MID if up == 0 else (150, 150, 148)) if face == 'south' else (LIGHT if up else WHITE), None
        if what == 'steel':
            if int(s) in (58, 69): return (206, 140, 52), None
            return ((150, 164, 184) if int(nc) % 2 else (104, 118, 140)) if face == 'top' else (88, 100, 120) if z % 2 else (58, 66, 80), None
        l = math.sqrt(ns * ns + nc * nc + up * up) or 1; wx, wy = self.world(ns / l, nc / l)
        # an end wall is flat
        gable = (what == 'cross' and (c < -7 or self.alone and c > 10)) and face == ('south' if self.flat else 'west') and \
            (self.face in 'SW' and c < 0 or self.alone and c > 0)
        ending = what == 'portal' and (face == 'west' and s < 2 if self.flat else face == 'south' and s > LEN - 2)
        if gable or ending: wx, wy, uu = (0, 1, 0) if face == 'south' else (-1, 0, 0)
        else: uu = up / l
        b = wx * SUN[0] + wy * SUN[1] + uu * SUN[2]
        tone = WHITE if b > .5 else (214, 214, 212) if b > .25 else (170, 170, 170) if b > -.1 else MID
        if gable:
            a = arch(m, 7, 4, 7.4)
            if self.alone and abs(m) <= 5 and z <= 8: return ((24, 22, 24), None) if z < 8 else (YELLOW, B.WARM)
            if not self.alone and 1 <= z <= a and abs(m) < 7:
                if abs(m) < .6 or int(z) == 5 or abs(abs(m) - 4) < .5: return tone, None
                return (GLASS2 if z > 5 and m < 0 else GLASS), B.WARM
            return tone, None
        if what == 'portal':
            if abs(c) < .8 and end < 1.6 and z > 10: return (206, 140, 52), B.BRIGHT           # a lamp at the top
            if ending: return (YELLOW if z < 2 else (150, 150, 150) if face == 'south' else (226, 226, 224)), None
            return ((206, 140, 52) if b > -.1 else (160, 108, 40)) if end < 2.6 else DARK, None
        if what in ('hall', 'rib') and z == 0: return DUST if B.hsh('d', int(s), int(c)) % 3 else DARK, None
        if what == 'hall':
            if abs(c) <= 2.6: return (GLASS2 if (s - 8) % 11 < 3 else GLASS), B.WARM + (235 if abs(c) < 1.1 else 130,)
            if 2 <= z <= 4 and abs(c) > 6.4 and face != 'top' and 1.5 <= (s - 7) % 11 < 10 and (s - 8.5) % 3 < 2: return DARK, B.WARM
            return tone, None
        if what == 'rib': return {WHITE: (160, 160, 160), MID: DARK}.get(tone, MID), None
        if what == 'cross':
            if abs(m) <= 1.6 and -6 < c < 6: return (GLASS2 if int(c + 40) % 4 == 0 else GLASS), B.WARM + (235 if int(c + 40) % 4 else 130,)
            if c < -6.6 or c > 6.6: return {WHITE: LIGHT, MID: DARK}.get(tone, MID), None
            return tone, None
        if what == 'lock':
            if int(c) % 4 == 0: return MID if tone != MID else DARK, None
            if abs(m) < 1: return LIGHT, (B.WARM if int(c) % 4 == 2 else None)
            return tone, None
        return tone, None

    def pictures(self):
        """Its picture and its lights, on a canvas with RISE px to spare above and to the right, and 8 left and below."""
        W, H = self.w * T + RISE + 16, self.h * T + RISE + 8
        day, lit = Image.new('RGBA', (W, H)), Image.new('RGBA', (W, H))
        at = lambda x, y, z: self.part(*self.local(x, y), z) if 0 <= x < self.w * T and 0 <= y < self.h * T else None
        for py in range(H):
            for px_ in range(W):
                X, Y = px_ + .5 - 8, py + .5 - RISE
                for z in range(RISE - 1, -1, -1):
                    x, y = X - z, Y + z
                    if not at(x, y, z): continue
                    face = 'top' if not at(x, y, z + 1) else 'south' if not at(x, y + 1, z) else 'west'
                    c, l = self.paint(x, y, z, face)
                    day.putpixel((px_, py), tuple(c) + (255,))
                    if l: lit.putpixel((px_, py), (*l, 255)[:4])
                    break
                else:
                    if any(at(X - t, Y - t * .5, t) for t in (1, 2, 3, 4, 5)): day.putpixel((px_, py), (0, 0, 0, 80))
        # the lamps' light on the ground outside the doors
        for py in range(H):
            for px_ in range(W):
                s, c = self.local(px_ + .5 - 8, py + .5 - RISE); out = -min(s, LEN - s)
                if -1 < out < 7 and abs(c) < 3.5 + out * .4 and day.getpixel((px_, py))[3] < 200:
                    lit.putpixel((px_, py), B.WARM + (110 if out < 3 else 60,))
        return day, lit


def beside(side, tx, ty):
    """The footprint's top-left tile of a station at that gate of a dome at tile (tx, ty)."""
    a = (D - LONG) // 2
    return {'S': (tx + a, ty + D), 'N': (tx + a, ty - DEEP), 'E': (tx + D, ty + a), 'W': (tx - DEEP, ty + a)}[side]

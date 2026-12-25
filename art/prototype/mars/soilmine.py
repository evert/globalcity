"""The soil mine: robots scrape shallow terraces, tip into a hopper, a belt lifts the soil over the train's dock.

python3 art/prototype/mars/soilmine.py [n]     # the sprites, into client/public/assets, n x n tiles (7 or 9)

The robots, the dock and the belt keep their size, the pit grows. The track goes through its south row; the hall over it is
5 tiles long, in the middle.

buildings/mars_soilmine.png        standing still; -night: its lights at work; -work: FRAMES frames at work
Each on a canvas with room for what stands out past its tiles (solid.py: 8 px left and below, 24 above and right).
"""
from iron import *  # noqa: F401,F403
from iron import DUG, noise, charger, OCHRE, INK, IRON, ASH, PALE, WARM, BRIGHT, TOP, SOUTH, WEST, PADL, PADT, tone, hsh

FRAMES = 64
HALL = 5                                                 # tiles


def super_(a, p):
    """The point at angle a of a superellipse of exponent p, radii 1."""
    c, s = math.cos(a), math.sin(a); r = (abs(c) ** p + abs(s) ** p) ** (-1 / p)
    return c * r, s * r


class Mine:
    P, STEP = 2.5, 3                                     # the pit's roundness, a terrace's height

    def __init__(self, n):
        self.n, self.W = n, n * T
        self.dock = (n - 1) * T                          # the dock row's top
        self.levels = 3 + (n - 5) // 2
        self.cut = .56 / (self.levels - 1)
        self.rx, self.ry = self.W / 2 - 5, (self.dock - 25) / 2
        self.cx, self.cy = self.W / 2 + 1, self.ry + 4
        self.h0 = ((n - HALL) // 2) * T                  # the hall's west end
        self.house = self.h0 + HALL * T // 2 + 4
        end = self.on(self.levels - 1, math.radians(200), .0)
        self.ramp_ = (30, self.dock - 27), end
        self.soil = {(x, y): self.deep(x, y) for x in range(self.W) for y in range(self.dock - 18)}
        self.still = [self.solid(run) for run in (False, True)]

    def middle(self, k): return self.cx + k * 2.2, self.cy - k * 1.2

    def on(self, k, a, out=.5):
        """A point on terrace k at angle a; out: 0 its middle's edge, 1 the wall above it."""
        f = 1 - (k + 1 - out) * self.cut if k < self.levels - 1 else (1 - k * self.cut) * out
        x, y = super_(a, self.P); cx, cy = self.middle(k + (1 - out) * (k < self.levels - 1))
        return cx + self.rx * f * x, cy + self.ry * f * y

    def deep(self, x, y):
        d = 0
        for k in range(self.levels):
            cx, cy = self.middle(k); f = 1 - k * self.cut
            q = (abs((x - cx) / self.rx / f) ** self.P + abs((y - cy) / self.ry / f) ** self.P) ** (1 / self.P)
            if q + noise(f't{k}', x, y, 13) * .035 / f + noise(f'u{k}', x, y, 5) * .012 / f > 1: break
            d -= self.STEP
        # the ramp the robots come up by
        (ax, ay), (bx, by) = self.ramp_; L_ = math.dist(*self.ramp_); ux, uy = (bx - ax) / L_, (by - ay) / L_
        t, off = (x - ax) * ux + (y - ay) * uy, -(x - ax) * uy + (y - ay) * ux
        if -4 < t < L_ and abs(off) < 6: return -round(max(0, t) / L_ * self.levels * self.STEP)
        return d

    # ---- what stands still ----------------------------------------------------------------------------------------------

    def solid(self, run):
        s = Solid(self.n, self.n); W, y0 = self.W, self.dock
        s.soil.update(self.soil)
        for (x, y), z in self.soil.items():              # long combed lines, as the drums leave them
            if z and (y + int(noise('p', x, y, 14) * 2)) % 4 == 0 and hsh('pass', x // 7, y) % 4: s.stain[x, y] = 20
        for t in range(-10, int(math.dist(*self.ramp_)) + 14):                    # wheel marks up the ramp and to the hopper
            (ax, ay), (bx, by) = self.ramp_; L_ = math.dist(*self.ramp_); ux, uy = (bx - ax) / L_, (by - ay) / L_
            for o in (-2.5, 2.5):
                if t % 4 < 3: s.stain[int(ax + ux * t - uy * o), int(ay + uy * t + ux * o)] = 30
        hopper(s, 5, y0 - 17, 13, 11, 5)
        s.hall('x', self.h0, self.h0 + HALL * T, y0 + 8, run)
        self.belt(s, 0)
        h = self.house
        s.box(h, y0 - 13, 10, h + 8, y0 + 12, 17, roof=LIGHT, base=False)
        for u in range(8): s.face(h + u, y0 + 11, 11, SOUTH, YELLOW if u // 2 % 2 else DARK)
        for u in (2, 4, 6): s.face(h + u, y0 + 11, 14, SOUTH, DARK, WARM if run else None)
        charger(s, W - 17, y0 - 13, 13, 8, run)
        # lamps on masts round the pit, their light on the terraces
        for x, y, tx, ty in self.masts():
            for z in range(11): s.put(x, y, z, ASH, IRON, ASH)
            for i in range(-1, 2): s.put(x + i, y, 11, WHITE, (255, 255, 224), LIGHT, light=BRIGHT if run else None)
            if run:
                for gx in range(int(tx) - 17, int(tx) + 18):
                    for gy in range(int(ty) - 12, int(ty) + 13):
                        d = math.hypot((gx - tx) / 16.5, (gy - ty) / 11.5) + (hsh('l', gx, gy) % 3 - 1) * .02
                        if d < 1: s.beam_lit[gx, gy] = max(s.beam_lit.get((gx, gy), 0), 74 if d < .5 else 48 if d < .78 else 24)
        for i in range(self.n * 3):
            x, y = hsh('ra', i, 'x') % W, hsh('ra', i, 'y') % (y0 - 22)
            if s.ground(x, y) == 0 and s.ground(x + 1, y) == 0: s.put(x, y, 0, RUSTS[1], RUSTS[0], RUSTS[2])
        return s

    def masts(self):
        for a, k in ((-125, 1), (-35, 1), (20, 2) if self.n > 7 else (28, 1)):
            x, y = self.on(0, math.radians(a), 1.05); yield (round(x), round(y), *self.on(k, math.radians(a), .1))

    def belt(self, s, f):
        """The belt from the hopper to the house over the dock: open, the soil on it going up."""
        x0, x1, y0 = 18, self.house, self.dock - 12; n = x1 - x0
        for i in range(n + 1):
            x, z = x0 + i, 3 + round(9 * i / n)
            for c in range(5):
                y = y0 + c; edge = c in (0, 4)
                lump = DUG[0] if (i - f) % 8 in (0, 1) and c < 3 else DUG[2] if (i - f) % 8 == 5 else DUG[1]
                s.put(x, y, z + 1, (WHITE if c == 0 else LIGHT) if edge else lump, MID if i % 8 else IRON, (214, 214, 212) if edge else lump)
                s.put(x, y, z, INK, DARK, DARK)
                if edge: s.put(x, y, z + 2, WHITE if c == 0 else (226, 226, 224) if i % 8 else ASH, MID if i % 8 else IRON, LIGHT)
            if i % 14 in (9, 10) and i < n - 4:
                for c in (0, 4):
                    for k in range(z): s.put(x, y0 + c, k, ASH, IRON, ASH)

    # ---- the robots -----------------------------------------------------------------------------------------------------

    def jobs(self):
        """Each robot's way: its points from where it digs to where it tips (None: it digs its way along and back), and when."""
        bench = lambda k, a, b, out=.55: [self.on(k, math.radians(a + (b - a) * i / 10), out) for i in range(11)]
        (ax, ay), (bx, by) = self.ramp_
        end = 24, self.dock - 24
        yield [(bx + 15, by - 3), (bx + 4, by), (ax, ay), end], 'haul', 0
        yield bench(1, -120, -78), 'dig', 10
        yield bench(0, -62, -30), 'dig', 40
        yield bench(1, 2, 38), 'dig', 24
        if self.n > 7:
            yield bench(2, -100, -50), 'dig', 50
            yield bench(2, -8, 25), 'dig', 4
            yield bench(3, -122, -84), 'dig', 33
        yield bench(0, -140, -112), 'dig', 56

    def at_(self, way, what, t):
        """Robot at time t (0 to FRAMES): (x, y, heading's angle, drums up, digging, tipping)."""
        L_ = [0]
        for p, q in zip(way, way[1:]): L_.append(L_[-1] + math.dist(p, q))
        if what == 'haul':                               # digs, drives up, tips, drives back
            t %= FRAMES
            d = 0 if t < 10 else (t - 10) / 20 if t < 30 else 1 if t < 40 else 1 - (t - 40) / 20 if t < 60 else 0
            up, dig, tip = (0 if t < 10 or t >= 58 else 5 if 28 < t < 42 else 2), t < 10 or t >= 60, 31 <= t < 40
        else:
            d = 1 - abs((t % FRAMES) / (FRAMES / 2) - 1); up, dig, tip = 0, True, False
        d *= L_[-1]
        i = max(k for k in range(len(way) - 1) if L_[k] <= d)
        p, q = way[i], way[i + 1]; u = (d - L_[i]) / (L_[i + 1] - L_[i])
        return p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, math.atan2(q[1] - p[1], q[0] - p[0]), up, dig, tip

    def robots(self, s, f):
        for way, what, t0 in self.jobs():
            x, y, a, up, dig, tip = self.at_(way, what, f + t0)
            robot8(s, x, y, a, up, f if dig else 0, tip)

    def move(self, f):
        def put(s):
            self.belt(s, f * 8 / FRAMES * 8); self.robots(s, f)
        return put

    def pictures(self, frames=range(FRAMES)):
        """Standing still, its lights, and at work: the frames asked for."""
        base = self.still[0].picture(); lit = self.still[1].picture()
        if not hasattr(self, 'parked'): self.parked = self.still[0].frame(lambda s: self.robots(s, 0), base)
        return self.parked, lit[1], [self.still[1].frame(self.move(f), lit) for f in frames]


def robot8(s, cx, cy, a, up=0, spin=0, tip=False):
    """A digging robot (11 px long) turned to the nearest of eight ways: a toothed drum on an arm at either end, they turn
    against each other; a slim white body on four wheels."""
    k8 = round(a / (math.pi / 4)); ux, uy = math.cos(k8 * math.pi / 4), math.sin(k8 * math.pi / 4)
    cx, cy = round(cx), round(cy); z0 = max(s.ground(cx, cy), s.ground(cx + round(ux * 3), cy + round(uy * 3)), s.ground(cx - round(ux * 3), cy - round(uy * 3)))
    for i in range(-8, 9):
        for j in range(-8, 9):
            u, v = (i + .5) * ux + (j + .5) * uy, -(i + .5) * uy + (j + .5) * ux
            au, av = abs(u), abs(v); put = lambda k, *c: s.put(cx + i, cy + j, z0 + k, *c)
            if au < 3 and av < 2.1:
                put(1, IRON); put(2, WHITE if v < 1 else LIGHT, MID, (226, 226, 224))
                if au < 1.1 and av < 1.3: put(3, BLUE if u + v < .5 else (0, 0, 150))
            if 1 < au < 2.6 and 1.9 < av < 3.1: put(0, INK); put(1, INK)
            if 3 <= au < 6 and av < 3.1:
                r = au - 4.5; lift = up
                for k in range(3):
                    if abs(r) > .9 and k == 2: continue
                    tooth = (math.floor(v) + math.floor(u) + spin) % 3 == 0 and abs(r) > .4
                    put(k + lift, PALE if tooth else (150, 146, 140) if r * (1 if u > 0 else -1) < -.4 else (118, 114, 108) if abs(r) < .8 else (84, 80, 76), (62, 58, 56) if (i + j) % 2 else IRON, IRON)
                if lift > 2 and av < 1:                  # its arm
                    for k in range(2, lift): put(k, ASH, IRON, ASH)
                if tip and u > 3.6 and hsh('fall', i, j, spin) % 3:
                    for k in range(max(0, lift - 4), lift): put(k, DUG[(i + k) % 2])


if __name__ == '__main__': bake('soilmine', *Mine(int((sys.argv + ['9'])[1])).pictures())

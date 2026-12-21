"""Buildings from one pixel cubes, seen as the game's are: a unit up moves a point one pixel up and one to the right, so
that the roof, the south wall and the west wall show. (Used by civic/grandcentral.py; vehicles/terminal.py has its own.)
"""


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


class Scene:
    def __init__(self, south=0.6, west=0.8):
        self.v = {}
        self.south, self.west = south, west

    def box(self, x, y, z, w, d, h, c):
        """w along x, d along y, h up; c a colour, or a function of (dx, dy, dz) that may say None."""
        for i in range(w):
            for j in range(d):
                for k in range(h):
                    q = c(i, j, k) if callable(c) else c
                    if q:
                        self.v[(x + i, y + j, z + k)] = q

    def shadow(self, im, c, ground):
        """On the ground (its colours `ground`) to the east."""
        px = im.load()
        for (x, y, z) in self.v:
            a, b = x + z // 2 + 1, y
            if 0 <= a < im.width and 0 <= b < im.height and px[a, b][:3] in ground:
                px[a, b] = c + (255,)

    def paint(self, im, ox=0, oy=0):
        px = im.load()
        for (x, y, z) in sorted(self.v, key=lambda p: (p[1], p[2], -p[0])):
            c = self.v[(x, y, z)]
            if (x, y, z + 1) in self.v:
                c = shade(c, self.south if (x, y + 1, z) not in self.v else self.west)
            a, b = x + z + ox, y - z + oy
            if 0 <= a < im.width and 0 <= b < im.height:
                px[a, b] = c + (255,)

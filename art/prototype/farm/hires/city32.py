"""The city's 16 px art beside a 32 px farm: doubled, or made to belong there without drawing any of it again.

  smooth()  twice the size with its slanting edges cut fine (as Scale2x, but only along a slope: corners and letters stay
            square). It only ever copies a neighbour's colour, so the palette stays Micropolis'
  settle()  the open ground and lawns of its lots, which are drawn as coarse specks, give way to the detailed ones
"""
from PIL import Image
from land32 import *  # noqa


def double(im):
    return im.resize((im.width * 2, im.height * 2), 0)


def smooth(im):
    o = Image.new('RGBA', (im.width * 2, im.height * 2))
    s, d = im.load(), o.load()
    w, hh = im.size
    for y in range(hh):
        for x in range(w):
            p = s[x, y]
            for i, j in ((0, 0), (1, 0), (0, 1), (1, 1)):
                d[2 * x + i, 2 * y + j] = p
            if x in (0, w - 1) or y in (0, hh - 1):
                continue
            for i, j in ((0, 0), (1, 0), (0, 1), (1, 1)):
                u, v = 2 * i - 1, 2 * j - 1  # towards this corner
                q = s[x + u, y]
                # beside a slanting edge, that goes on: not the corner of something square, or of a letter
                if q != p and q == s[x, y + v] and q != s[x - u, y] and q != s[x, y - v] and p in (s[x + u, y - v], s[x - u, y + v]):
                    d[2 * x + i, 2 * y + j] = q
    return o


def bare(im, soil=DIRT, most=2):
    """The places (16 px) of `soil`, and of the lone specks lying on it."""
    px = im.load()
    out = {(x, y) for y in range(im.height) for x in range(im.width) if px[x, y][:3] == soil}
    seen = set()
    for y in range(im.height):
        for x in range(im.width):
            if (x, y) in out or (x, y) in seen or px[x, y][:3] not in (DK, SAND, LEAF, FOREST, DIRT, K):
                continue
            group, todo = {(x, y)}, [(x, y)]
            while todo and len(group) <= most + 1:
                a, b = todo.pop()
                for i in (-1, 0, 1):
                    for j in (-1, 0, 1):
                        q = (a + i, b + j)
                        if q in group or not (0 <= q[0] < im.width and 0 <= q[1] < im.height):
                            continue
                        if px[q][:3] != soil:
                            group.add(q)
                            todo.append(q)
            if len(group) <= most:
                seen |= group
    return out | seen


def settle(im, x, y, w, hh):
    """A lot of w x hh tiles (its 16 px picture im) for its place (x, y) on the 32 px map."""
    o = smooth(im)
    land, lawn = Image.new('RGBA', ((x + w) * T, (y + hh) * T)), Image.new('RGBA', ((x + w) * T, (y + hh) * T))
    for a in range(x, x + w):
        for b in range(y, y + hh):
            ground(land, a, b)
            lawn.paste(LEAF + (255,), (a * T, b * T, a * T + T, b * T + T))
            for n in range(6):
                sprig(lawn, a * T + 2 + int(h(a, b, n + 130) * 26), b * T + 2 + int(h(a, b, n + 140) * 26))
    for pic, places in ((land, bare(im)), (lawn, bare(im, LEAF))):
        for (a, b) in places:
            for i in (0, 1):
                for j in (0, 1):
                    q = (2 * a + i, 2 * b + j)
                    # (where smoothing brought in the edge of a building, that stays)
                    if o.getpixel(q) == im.getpixel((a, b)):
                        o.putpixel(q, pic.getpixel((x * T + q[0], y * T + q[1])))
    return o

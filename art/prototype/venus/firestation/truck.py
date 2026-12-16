"""The fire truck with its nose out of a fire station's open door (Dec 16), on all five: used by steps.py (the station) and
art/nightlights/lights.py (its light at night)."""
BLACK, DARK, MID, LIGHT, WHITE = (0, 0, 0), (63, 63, 63), (127, 127, 127), (191, 191, 191), (255, 255, 255)
C = {'W': WHITE, 'L': LIGHT, 'M': MID, 'K': BLACK, 'R': (255, 0, 0), 'Y': (255, 255, 0), 'B': (0, 0, 230)}
GROUND, BOTTOM = 42, 46                              # where the front wall stands, and the truck's bumper
# From the top: the ladder on its silver roof, the white cab with the light bar, the windscreen, the red nose and the bumper
# with its headlights; each row with how far it leans to the right, as the walls do. The bigger one is for the bigger doors.
# Tried and worse: cast as a box like the walls (so small, its nose falls apart), a blue windscreen (one blob with the light
# bar), white or yellow all over (a van, a taxi), a dark ladder (lost in the dark hall).
SMALL = [(1, 'LMLML'), (1, 'LMLML'), (1, 'WWWWW'), (1, 'BBWRR'), (0, 'RKKKR'), (0, 'RRRRR'), (0, 'YWWWY')]
LARGE = [(1, 'LMLLML'), (1, 'LMMMML'), (1, 'LMLLML'), (1, 'WWWWWW'), (1, 'BBWWRR'), (0, 'RKKKKR'), (0, 'RRRRRR'), (0, 'YWWWWY')]


def door(big):
    """The open door's pixels: its left edge, how wide and how high it is inside."""
    x, w, h = 20, 6 if big else 5, 6 if big else 4
    return {(x + i + z, GROUND - z): BLACK if z >= h - 1 else DARK for i in range(w) for z in range(h)}


def truck(big):
    """(x, y, colour, its light at night with how strong) for each of its pixels that can be seen."""
    hall, rows = door(big), LARGE if big else SMALL
    for j, (lean, row) in enumerate(rows):
        y = BOTTOM - len(rows) + 1 + j
        for i, k in enumerate(row):
            x, c = 20 + lean + i, C[k]
            if y <= GROUND and (x, y) not in hall: continue
            # the hall's light falls on its roof from behind; its nose is dim, but for the headlights
            if k == 'Y': lit = (255, 240, 190), 235
            elif 'B' in row and k in 'BR': lit = c, 150
            elif y <= GROUND + 1: lit = tuple(round(v * m) for v, m in zip(c, (1, .85, .6))), 170
            else: lit = c, 80
            yield x, y, c, *lit


def opened(im, big):
    """The station with that door open and the truck in it (changes im)."""
    p = im.load()
    for at, c in door(big).items(): p[at] = c
    for x, y, c, _, _ in truck(big): p[x, y] = c
    return im

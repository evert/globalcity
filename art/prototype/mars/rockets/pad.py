"""The Mars cargo and crew rockets on the spaceport's pad, leaning up-right at 45 degrees as rocket.png does, and their
parts drawn alone (so the stages can come apart).

  marscargo: one wide core; a methane/oxygen first stage in orange foam, a white upper stage, a bulbous payload
             fairing round the Mars craft (marscargo-ship).
  marscrew:  three equal white cores side by side, a dark interstage, an upper stage, the service module and the
             crew capsule under its red escape tower.

Every frame and part of one rocket is the same size with its base at the same spot (BASE), so drawn on the same
anchor the parts make up the whole rocket.
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _rk import *  # noqa: F401,F403,E402

BIG = 140          # drawn on a big canvas first, then cropped to the frame
B0 = (34, 104)     # the base there


def ogive(t0, t1, r0):
    """Radius of a nose tapering from r0 at t0 to a point at t1."""
    def f(t):
        k = (t - t0) / max(1, t1 - t0)
        return r0 * (1 - k * k) ** 0.6 if k < 1 else 0
    return f


# ----------------------------------------------------------------------------------------------- the cargo rocket
CARGO_PARTS = ['stage1', 'stage2', 'payload', 'fairing_w', 'fairing_e']


def cargo(parts=None, fire=0, nozzle=False):
    """The cargo rocket, or only `parts` of it (nozzle: the upper stage's engine bell, shown once it is apart)."""
    parts = parts or CARGO_PARTS
    im = new(BIG, BIG)
    bx, by = B0
    if fire and 'stage1' in parts:
        plume(im, [(bx, by)], 14 if fire == 1 else 12, 3.2, 0.4, fire)
    if fire and 'stage2' in parts and 'stage1' not in parts:
        plume(im, [(bx + 29, by - 29)], 9 if fire == 1 else 8, 1.2, 0.3, fire, smoke=False)
    if 'stage1' in parts:
        body(im, bx, by, [(0, 1, 4, DARK_BODY), (2, 15, 4, FOAM_BODY), (16, 17, 4, (SAND, SAND, DARK, DARK)),
                          (18, 27, 4, FOAM_BODY), (28, 30, 4, DARK_BODY)])
        # grid fins folded at the top, and the cable tray down the lit side
        stripe(im, bx, by, 4, 26, SAND, off=-3)
        for t in (27,):
            px(im, bx + t - 5, by - t + 1, DARK)
            px(im, bx + t + 5, by - t - 1, BLACK)
    if 'stage2' in parts:
        if nozzle:
            body(im, bx, by, [(26, 27, 2, METAL_BODY), (28, 30, 3, METAL_BODY)])
        body(im, bx, by, [(31, 38, 4, WHITE_BODY), (35, 35, 4, GREY_BODY)])
    if 'payload' in parts:
        # the Mars craft packed in the fairing (marscargo-ship): its cruise stage, the backshell, the heat shield up
        body(im, bx, by, [(39, 40, 3.5, (MID, DARK, DARK, BLACK)), (41, 46, lambda t: 2.5 + (t - 41) * 0.4, WHITE_BODY),
                          (47, 47, 4.6, (SAND, SAND, DARK, BLACK)), (48, 48, 3.6, (SAND, DARK, DARK, BLACK)),
                          (49, 49, 2, (DARK, DARK, BLACK, BLACK))])
    for side in ('fairing_w', 'fairing_e'):
        if side not in parts:
            continue
        half = new(BIG, BIG)
        body(half, bx, by, [(39, 39, 4.5, WHITE_BODY), (40, 50, 5, WHITE_BODY), (40, 40, 5, GREY_BODY),
                            (51, 58, ogive(50, 58, 5), WHITE_BODY)])
        stripe(half, bx, by, 44, 47, RED, off=-4)
        hp = half.load()
        for y in range(BIG):
            for x in range(BIG):
                c = hp[x, y]
                if c == KEY:
                    continue
                # the seam runs along the axis: which side of it (across the axis: x + y against the base's)
                a = (x - bx) + (y - by)
                if (side == 'fairing_w' and a <= 0) or (side == 'fairing_e' and a > 0):
                    im.putpixel((x, y), c)
    return im


# ----------------------------------------------------------------------------------------------- the crew rocket
CREW_BODY = (WHITE, WHITE, LIGHT, MID)
CREW_PARTS = ['side_e', 'side_w', 'core', 'stage2', 'capsule', 'tower']
SIDE = 6


def crew(parts=None, fire=0, nozzle=False):
    parts = parts or CREW_PARTS
    im = new(BIG, BIG)
    bx, by = B0
    if fire:
        bases = [(bx + o, by) for o, p in ((-SIDE, 'side_w'), (0, 'core'), (SIDE, 'side_e')) if p in parts]
        if bases:
            plume(im, bases, 13 if fire == 1 else 11, 2.4, 0.35, fire)
        elif 'stage2' in parts:
            plume(im, [(bx + 36, by - 36)], 8 if fire == 1 else 7, 1.0, 0.28, fire, smoke=False)

    def side_core(ox):
        body(im, bx, by, [(0, 1, 3, DARK_BODY), (2, 31, 3, CREW_BODY), (2, 3, 3, GREY_BODY), (12, 12, 3, DARK_BODY),
                          (29, 29, 3, DARK_BODY), (32, 38, ogive(31, 38, 3), CREW_BODY)], ox=ox)
        stripe(im, bx, by, 2, 6, DARK, off=-2, ox=ox)

    if 'side_e' in parts:
        side_core(SIDE)
    if 'core' in parts:
        body(im, bx, by, [(0, 1, 3, DARK_BODY), (2, 33, 3, CREW_BODY), (2, 3, 3, GREY_BODY), (12, 12, 3, DARK_BODY),
                          (29, 29, 3, DARK_BODY), (34, 36, 3, DARK_BODY)])
        # the struts that tie the side cores to it, near the top
        for t in (30,):
            px(im, bx + t - 3, by - t + 3, MID)
    if 'stage2' in parts:
        if nozzle:
            body(im, bx, by, [(33, 34, 1.5, METAL_BODY), (35, 36, 2, METAL_BODY)])
        body(im, bx, by, [(37, 44, 3, CREW_BODY), (41, 41, 3, GREY_BODY)])
    if 'capsule' in parts:
        body(im, bx, by, [(45, 47, 3, GREY_BODY), (48, 48, 3.4, DARK_BODY),
                          (49, 53, lambda t: 3.2 - (t - 49) * 0.55, WHITE_BODY)])
    if 'side_w' in parts:
        side_core(-SIDE)
    if 'tower' in parts:
        for t in range(54, 58):
            px(im, bx + t, by - t, RED if t % 2 else DARK)
            px(im, bx + t + 1, by - t, DARK if t % 2 else RED)
        body(im, bx, by, [(58, 61, 1, WHITE_BODY), (62, 63, 0.6, (RED, RED, RED, RED))])
    return im


# ----------------------------------------------------------------------------------------------- frames
def bbox_of(ims):
    l, t, r, b = BIG, BIG, 0, 0
    for im in ims:
        bb = to_rgba(im).getbbox()
        if bb:
            l, t, r, b = min(l, bb[0]), min(t, bb[1]), max(r, bb[2]), max(b, bb[3])
    return l - 1, t - 1, r + 1, b + 1


def build(kind):
    """{name: [frames]} for one rocket, all cropped to one box, and its base in that box."""
    draw, parts = (cargo, CARGO_PARTS) if kind == 'marscargo' else (crew, CREW_PARTS)
    sets = {'rocket': [draw(None, 0), draw(None, 1), draw(None, 2)]}
    if kind == 'marscargo':
        sets['stage1'] = [draw(['stage1'], 0)]
        sets['stage2'] = [draw(['stage2'], 0, True), draw(['stage2'], 1, True), draw(['stage2'], 2, True)]
        sets['fairing'] = [draw(['fairing_w']), draw(['fairing_e'])]
        sets['payload'] = [draw(['payload'])]
    else:
        sets['stage1'] = [draw(['side_w']), draw(['side_e']), draw(['core'])]
        sets['stage2'] = [draw(['stage2', 'capsule', 'tower'], 0, True), draw(['stage2', 'capsule', 'tower'], 1, True),
                          draw(['stage2', 'capsule', 'tower'], 2, True), draw(['stage2', 'capsule'], 1, True)]
        sets['tower'] = [draw(['tower'])]
    box = bbox_of([f for fs in sets.values() for f in fs])
    out = {k: [to_rgba(f).crop(box) for f in fs] for k, fs in sets.items()}
    return out, (B0[0] - box[0], B0[1] - box[1])


if __name__ == '__main__':
    for kind in ('marscargo', 'marscrew'):
        sets, base = build(kind)
        print(kind, 'frame', sets['rocket'][0].size, 'base', base)

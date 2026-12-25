# Mars cargo and crew vehicles

Sprites for the `marscargo` and `marscrew` missions. They are not wired into the game yet.

    ~/.cache/gc-art-venv/bin/python art/prototype/mars/rockets/make.py    # writes the sprites into client/public/assets
    python3 art/prototype/mars/rockets/sheet.py   # review sheets, $SHEETS/mars-rockets-*.png

- `pad.py`: the rockets, leaning up-right as rocket.png does, and their parts.
- `ships.py`: the Mars-bound craft.
- `landers.py`: the landers, leaning too, modelled as solids (`oblique.py`, needs numpy).
- `make.py`: the flight sheets, made with `moon/rocket/rocket_sheet.py`'s RotSprite.

The cargo rocket is a single wide methane/oxygen core in orange foam with a bulbous fairing. The crew rocket has three
grey-white cores, a capsule and an escape tower.

## Layouts

The frames in each file sit side by side. All the frames of one rocket are the same size and share one base, so a
part drawn on the rocket's anchor sits where it does in the whole rocket.

| file | frames | anchor |
|---|---|---|
| buildings/marscargo-rocket.png | standing, firing, firing (84x84) | base (23, 60) on rockets.ts PAD |
| marscargo-stage1.png | first stage alone | base (23, 60) |
| marscargo-stage2.png | upper stage with its engine bell: coasting, firing, firing | " |
| marscargo-fairing.png | west half, east half | " |
| marscargo-payload.png | the Mars craft packed (heat shield up) | " |
| buildings/marscrew-rocket.png | standing, firing, firing (92x88) | base (26, 65) |
| marscrew-stage1.png | west side core, east side core, centre core | " |
| marscrew-stage2.png | upper stage + capsule + tower: coasting, firing, firing; then firing without the tower | " |
| marscrew-tower.png | escape tower alone | " |
| marscargo-ship.png | cruising, aeroshell alone, entry glow x2, cruise stage alone (32x32, nose right) | same spot in each |
| marscrew-ship.png | coasting, firing x2, the crew lander alone (72x40, nose right) | same spot in each |
| buildings/marscargo-lander.png | standing, firing, firing, unloaded (64x64) | ground (31, 35) |
| buildings/marscrew-lander.png | standing, firing, firing (64x64) | ground (31, 35) |
| buildings/mars-touchdown-dust.png | dust growing x3, thinning (56x16) | ground under the engines (28, 13) |

The landers lean up-right as buildings do, and the plume runs down-left along that axis, past the feet, so they can
be drawn hovering. The game draws the parked ones (`../modules`), landing and lifting off too, and their flames. The
dust goes on the ground separately. The game draws the shadows.

## Flight sheets

These sheets use the layouts of lander-flight.png and rocket-stages.png: a column for each of the 32 headings,
counter-clockwise from nose right, and a row for each length (1, 0.7, 0.45). They are drawn at half the pad size.

- `marscargo-flight.png` (cells 70), `marscrew-flight.png` (73): coasting rows, then firing rows.
- `marscargo-stages.png` (29): stage 1, upper stage, fairing W, fairing E, payload. Each part turns about its own
  middle. Offsets from the whole rocket's middle, in px along/across: stage 1 -9.0/0; upper 3.6/0; fairing 13.7/-1.2
  and 13.7/1.4; payload 11.2/0.
- `marscrew-stages.png` (32): side W -10.2/-2.1, side E -5.9/2.1, core -8.0/0, upper stage + capsule + tower 13.1/0,
  tower 20.9/0.
- `marscargo-ship-flight.png` (25), `marscrew-ship-flight.png` (44): each ship frame in 3 length rows. Every frame
  turns about the canvas middle, so the parts stay lined up.

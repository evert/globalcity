# Mars base modules

Mars versions of the Moon base modules, and the modules only Mars has. They are not wired into the game yet. On Mars
the client is to draw `buildings/mars_<id>.png` where it exists, and fall back to `moon_<id>.png`.

    python3 art/prototype/mars/modules/modules.py   # the Moon's modules made again for Mars, the landers, the pad
    python3 art/prototype/mars/modules/new.py       # battery, fuel plant, crate, dry store, workshop
    python3 art/prototype/mars/modules/sheet.py     # review sheets, $SHEETS/mars-modules-*.png

- `_mars.py`: shared code. It imports the Moon's drawing code (`moon/moonbase.py`). `tops()` records the up-facing
  surfaces the helpers draw (block roofs, cylinder lids, vault crests). `dust()` lays Mars dust over a drawing: it
  banks in the foot of every wall and part, coats grey roofs in an even lattice, and drifts along the south edge of
  every top. White parts and round lids get only the drift. The colours are DIRT on white and light grey, SAND on mid
  grey. `recoloured()` makes a Moon helper draw rust where it drew grey. `save_mars()` saves a sprite.
- `modules.py`: the Moon modules drawn again by the Moon's own functions, with dust over them. The habitat's drum is
  rust sandbags laid like bricks. The ice mine's pit berm and benches, its haul ramp and its tailings are in rust. The parked landers come
  from `mars/rockets/landers.py`, and the pad is the Moon pad scaled up.
- `new.py`: the new modules, drawn the way the Moon modules are.

All of them use the 14 Micropolis colours, on see-through ground, in the oblique view. Shadows are translucent black,
as on the Moon.

| file | px | footprint | night frames |
|---|---|---|---|
| mars_habitat.png | 48x48 | 3x3 | 2 |
| mars_control.png | 48x48 | 3x3 | 2 |
| mars_lab.png | 48x48 | 3x3 | 1 |
| mars_hydroponics.png | 64x32 | 4x2 | 1 |
| mars_icemine.png | 80x80 | 5x5 | 1 |
| mars_tank.png (lying on its side; the Moon's stands) | 32x32 | 2x2 | - |
| mars_dish.png | 48x48 | 3x3 | 2 |
| mars_garage.png | 48x32 | 3x2 | 1 |
| mars_solar.png, -dusty, -verydusty | 32x32 | 2x2 | - |
| mars_canister_water / oxygen / hydrogen / food.png | 16x16 | 1x1 | - |
| mars_lander.png (cargo lander, unloaded) | 48x48 | **3x3** (Moon: 2x2) | 2 |
| mars_lander_crew.png (crew lander) | 48x48 | **3x3** | 2 |
| mars_pad.png | 80x80 | **5x5** (Moon: 4x4) | 1 |
| mars_battery.png (new; `-charging`, `-discharging`: 4 frames each; `-empty`: 2) | 48x32 | 3x2 | 2 |
| mars_fuelplant.png (new) | 48x48 | 3x3 | 2 |
| mars_canister_steel / glass.png (new) | 16x16 | 1x1 | - |
| mars_crate.png (new) | 16x16 | 1x1 | 1 |
| mars_store.png (new) | 32x32 | 2x2 | - |
| mars_workshop.png (new; `-work`: 64 frames, its gantry carrying a plate from the steel to the door, a weld glowing) | 64x64 | 4x4 | 2 |

A night strip (`-night.png`) has one frame for each footprint's width, side by side, with only the lights in it. It
works the way the Moon's does: frame 1 has the beacons on and frame 2 has them off.

## Landers and pad

The landers keep their real size next to the modules. The cargo lander is about 42 px across its legs, a little
wider than the habitat dome. The crew lander stands 44 px tall. So both take 3x3, and each stands with its feet
centred at (24, 44) of its image. A parked lander goes at tile (1, 1) of a 5x5 pad, which puts its feet at (40, 60)
on the pad. The pad's disc is centred at (40, 49) with radius 28, so it lies under the lander's bulk. In the north, an
apron with two parking marks joins the disc by a taxi lane, so the pad doesn't look bottom-heavy when it's empty.
The rust blast berm runs round the east.

Of the Moon's only the helium 3 mine has a `-work` strip, and Mars doesn't have that; of Mars's own the workshop has one. The Moon-only fuel cell plant
isn't drawn here either.

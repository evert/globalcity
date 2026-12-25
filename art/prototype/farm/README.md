# Farm art

Everything is generated; run a script again after changing it (`python3 art/prototype/farm/<name>.py`, needs Pillow).
Output: `client/public/assets/farm/`. This is the map's set, 16 px a tile; the set for playing the farm is
`client/public/assets/farm32/`, 32 px a tile (below). Pictures to look at: `scenes/`, `hires/`, `options.png`, `cows_options.png`.
`scene.py` shows how each sheet is put together (`lay_field`, `scene`).

| File | Size | Cells |
| --- | --- | --- |
| fields.png | 384x1536 | 64x64 (4x4 tiles). Columns: stage 0-5 (sprout, young, half, full, flower/ear, ripe). Rows: crop * 4 + state. Crops: wheat, canola, corn, soy, potato, clover. States: healthy, poor, pest, frost |
| soil.png | 448x64 | 64x64: ploughed dry, ploughed wet, stubble, corn stubble, then dry, stubble, corn stubble under snow |
| edge.png | 320x16 | 16x16, over the field. Columns 0-15: the OPEN sides (1 N, 2 E, 4 S, 8 W). 16-19: inner corners NE, SE, SW, NW (both sides field, the diagonal not) |
| ruts.png | 256x32 | 16x16, over the crop, under edge.png. Column: the sides the ruts go on to (1 N, 2 E, 4 S, 8 W). Row 0 light, row 1 heavy |
| track.png | 320x32 | 16x16. Column: the sides it JOINS (track, road or a yard's way out). 16-19: over a ROAD tile whose N, E, S, W neighbour is track. Row 1 under snow |
| pasture.png | 96x32 | 32x32 (2x2 tiles): lush, grazed, bare |
| fence.png | 384x16 | 16x16. Columns 0-15 as edge.png; 16-19 a gate N, E, S, W (instead of that side); 20-23 inner corners as edge.png |
| yard_red, yard_tile, yard_shed | 64x48 | farmhouse and barn, 4x3 tiles, three directions. Way out: bottom of the second tile column |
| cowbarn | 48x32 | 3x2 tiles, way out the same |
| silo | 32x32 | 2x2 tiles |
| pump | 64x16 | 1x1 tile, four frames (the wheel) |
| vehicles.png | 256x160 | 32x32, columns `dirFrame` (0 north, clockwise). Rows: tractor, with seed drill, with harvester, truck empty, truck loaded |
| cows.png | 96x360 | 12x12, columns `dirFrame`. Row: animal * 6 + pose. Animals: four black-and-white, one red-brown. Poses: graze, graze with the head turned, lie, stand, walk, walk (other step). The cow stands on the middle of its frame |

Buildings also have `-snow.png` and, where something is lit, `-night.png` (as `nightlights.ts` reads them; the silo has none).

- **Which part of a field cell:** the tile at map (x, y) takes (x & 3, y & 3), so patches run on across tiles. Pasture: & 1.
- **Order:** field or soil, ruts, edge; land, track, road joins; pasture, fence; buildings; vehicles and cows.
- **Biomes:** the greens are Micropolis' leaf colours. Fields, edges: swap leaf and leafDark only; soils stay brown.
  Track: bank and leafDark. Fence: bank. Pasture and buildings: dirt, bank, leaf, leafDark, NOT the specks (DARK is
  used in walls). In the growing season on boreal or snowy land use the oceanic greens, or crops turn white.
- **Winter:** the `-snow` pictures, with the boreal swap.
- **Half zoom:** crops are drawn in 2x2 blocks, because half zoom keeps one pixel of every two and which one varies.

## The 32 px set (`hires/`, output `client/public/assets/farm32/`)

Same cells in the same order as the 16 px sheets, everything twice the size, unless noted. `hires/scene32.py` shows how
it goes together and writes `hires/scenes/`.

| File | Size | Cells |
| --- | --- | --- |
| fields.png, soil.png | 768x3072, 896x128 | 128x128, as above |
| edge.png, ruts.png | 640x32, 512x64 | 32x32, as above |
| track.png | 640x128 | 32x32, as above; rows 2, 3 are rows 0, 1 again with other grass, for tiles where x + y is odd |
| pasture.png, fence.png | 192x64, 768x32 | as above |
| yard_red, cowbarn, silo, pump | 128x96, 96x64, 64x64, 128x32 | as above, with `-snow`; `-night` for all but the silo |
| vehicles.png | 576x360 | **72x72** (not 64: the harvester needs it), rows and columns as above, middle on the vehicle |
| cows.png | 192x720 | 24x24, as above |
| tiles.png | 512x3360 | 32x32: every kind of `micropolis/tiles.png` in its own place. Ground, woods, water, shores and straight roads are redrawn; the rest is the 16 px art smoothed, its lot's ground matched |
| woods.png | 640x512 | 32x32, by place, instead of kinds 21-37 and 40-43 of tiles.png (those are only a stand-in, and repeat). Row: (x & 3) + 4 * (y & 3). Columns 0-15: the sides where the NEIGHBOUR is woods (1 N, 2 E, 4 S, 8 W), from the map, not from the kind. Then over it 16-19: the corner NE, SE, SW, NW, wherever both its sides and the diagonal are woods. Crowns cross tile edges, so a change of a tile redraws all eight around it. `woods32.py`, `place()` |
| ground.png | 128x128 | 4x4 tiles of bare ground, use (x & 3, y & 3) instead of kind 0 |
| buildings/*.png | twice the original | the city's own buildings from `assets/buildings/`, smoothed |
| colours.json | | biome swaps: [part][biome] = {from: to}. Parts: ground (kinds 0-1), shore (2-20), woods (woods.png; kinds 21-43), parks, other, fields (also edge), track, fence, pasture, buildings. `ice`: add for frozen water |

- Use colours.json, not biomeart.ts: this art has a few in-between colours of its own (deep leaf, wet bank, shallows).
- City night lights: `tiles-night.png` drawn at twice its size.
- Scripts: `fields32.py`; `pieces32.py` (edge to fence, vehicles); `things32.py` (buildings; the models of the vehicles,
  which the 16 px sheet uses too); `woods32.py`; `tiles32.py` (tiles, ground, buildings/, colours); `land32.py`, `city32.py` (helpers).
  Cows: `../herd.py`, both sizes (its `options` argument draws the three takes; the first is used).

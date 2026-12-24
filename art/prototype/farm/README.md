# Farm art

Everything is generated; run a script again after changing it (`python3 art/prototype/farm/<name>.py`, needs Pillow).
Output: `client/public/assets/farm/`. Pictures to look at: `options.png`, `fields_preview.png`, `scenes/`.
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
| cows.png | 192x20 | 12x10. Rows: black-and-white, brown. Columns: walk E 0-3, graze E 4-5, walk W 6-9, graze W 10-11, walk S 12-13, walk N 14-15 |

Buildings also have `-snow.png` and, where something is lit, `-night.png` (as `nightlights.ts` reads them; the silo has none).

- **Which part of a field cell:** the tile at map (x, y) takes (x & 3, y & 3), so patches run on across tiles. Pasture: & 1.
- **Order:** field or soil, ruts, edge; land, track, road joins; pasture, fence; buildings; vehicles and cows.
- **Biomes:** the greens are Micropolis' leaf colours. Fields, edges: swap leaf and leafDark only; soils stay brown.
  Track: bank and leafDark. Fence: bank. Pasture and buildings: dirt, bank, leaf, leafDark, NOT the specks (DARK is
  used in walls). In the growing season on boreal or snowy land use the oceanic greens, or crops turn white.
- **Winter:** the `-snow` pictures, with the boreal swap.
- **Half zoom:** crops are drawn in 2x2 blocks, because half zoom keeps one pixel of every two and which one varies.

## 32 px trial (`hires/`)

One summer scene redrawn at 32 px a tile, for when the farm is played; the art above stays as the map's.
`python3 art/prototype/farm/hires/scene32.py` writes the pictures there. `land32.py`: ground, woods, shore, road, track,
pasture, fields. `things32.py`: buildings, vehicles, cows. `city32.py`: how the city's 16 px art is fitted beside it.
Nothing of it is in `client/public/assets` yet.

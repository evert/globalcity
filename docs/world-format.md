# The world format

A world is a directory of files. The server plays on the one in `WORLD_DIR` (relative to the repo root; default
`data/world-16384x8192`, the generated Earth). Three things write this format:

- the world generator, `npm run gen:world` (`tools/src/gen-world.ts`), which makes the Earth (16384 x 8192, or
  another size with `WORLD_SIZE=<w>x<h>`, written to `data/world-<w>x<h>`);
- the gameplay tests' fixture world (`server/test/support/fixture.ts`), 1024 x 512 tiles built in code;
- any custom world, as long as it follows this page.

## Geometry

- The world is a grid of `w` x `h` tiles, row-major, `y * w + x`. Both sides must be multiples of 256 (a region of
  the zoomed-out map). 64 x 64 tiles make a chunk, which is also a plot: a world has `w/64` x `h/64` of them.
- It is drawn as a planet in equirectangular projection: x runs from longitude -180 to 180, y from latitude 90 at the
  top to -90 at the bottom, whatever the size. That is where day and night fall (the real sun, by the real clock).
  The world wraps east to west at the date line: planes, ships and Santa take the short way round. A world twice as
  wide as it is high has square tiles on that planet; the corner minimap is drawn 2:1.
- The size comes from `base.json`. The server sets the game up for it at boot and sends it to every client in the
  welcome; a save is stamped with it (`world.txt`, `<w>x<h>`) and is never loaded into a world of another size.

## Files

| file            | size              | required | what                                                                 |
| --------------- | ----------------- | -------- | -------------------------------------------------------------------- |
| `base.json`     | small             | yes      | the world's description, below                                       |
| `base.bin`      | `w * h` bytes     | yes      | the landscape, a byte per tile, below                                |
| `elevation.bin` | `w * h * 2` bytes | no       | Int16 little-endian per tile: metres above sea level, negative below |
| `hazards.bin`   | `w/64 * h/64`     | no       | a byte per chunk, row-major: bit `d` set = `Disaster` `d` can strike |
| `roughness.bin` | `w * h` bytes     | no       | Venus only: how rough a tile is, 1 (smooth) to 5                     |
| `ice.bin`       | `w/4 * h/4 * 2`   | no       | seasonal ice: a 12-month frozen mask per 4 x 4 tiles, below          |
| `places.json`   | any               | no       | populated places, to name cities after                               |
| `preview.png`   | any               | no       | the generator's preview picture; the game doesn't read it            |

Without `ice.bin` the ice stays as generated all year. Without `base.bin` the server makes up a noise world (handy for a quick look, not for play). Without
`elevation.bin` elevation is 0 everywhere (floods then rise anywhere by the water); without `hazards.bin` no
disasters strike; without `roughness.bin` Venus is rough where it is steep; without `places.json` new cities are called "Settlement cx,cy". A file of the wrong size stops
the server at boot.

### base.json

```json
{
  "w": 16384,
  "h": 8192,
  "version": 2,
  "generatedAt": "2026-11-26T20:06:24.028Z"
}
```

- `w`, `h`: the size in tiles. A world without them is taken to be 16384 x 8192 (the generated Earth).
- `generatedAt`: any string that changes whenever the landscape does. It names the world to clients: the zoomed-out
  map images of untouched land are cached by it.
- `version`: the `base.bin` layout, 2.
- `planet`: `"moon"` for the Moon (`npm run gen:moon -w tools`, `tools/src/gen-moon.ts`, loaded from `MOON_DIR`,
  default `data/world-moon`); absent for the Earth. The Moon's ground is its own six biomes, the shades of regolith
  9-14 (`shared/src/terrain.ts`). One server holds every world it has a landscape for (`shared/src/worlds.ts`):
  cities are built on the Earth, their bases on the Moon.
- `"mars"` for Mars (`npm run gen:mars -w tools`, `tools/src/gen-mars.ts`, written to `data/world-mars`, 8192 x 4096
  tiles of about 2.6 km): its ground is six shades of rust 15-20 and the polar caps 21. Only looked at.
- `"venus"` for Venus (`npm run gen:venus -w tools`, `tools/src/gen-venus.ts`, written to `data/world-venus`): only 1024 x
  512 tiles (about 37 km each), as little happens there; its ground is six shades of basalt 22-27. The cities' landers
  come down there (`docs/venus.md`).
- Anything else is for people: the generator records its sources and the layout, the fixture its named sites.

### base.bin

One byte per tile (`shared/src/terrain.ts`). It never changes after generation: the game builds its tiles from it at
boot, and it decides each tile's look, whether water is frozen, and what grows back on rubble.

| bits   | meaning                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0-4    | biome: 0 temperate, 1 desert, 2 steppe, 3 tundra, 4 boreal, 5 snow (ice sheet), 6 oceanic, 7 tropical, 8 mediterranean; the Moon's 9-14; Mars' 15-21; Venus' 22-27 |
| `0x20` | trees (land only)                                                                                                                                                  |
| `0x40` | frozen (water only): ice for half the year or more (with `ice.bin`, the game sets it to the current month's); ships can't cross it, no ports on it                 |
| `0x80` | water                                                                                                                                                              |

Water tiles carry the biome of the land next to them, so their shores draw that ground. The biome was bits 0-3 until
Mars needed more than 16; bit 4 was always clear before, so older worlds read the same.

### ice.bin

Uint16 little-endian per 4 x 4 tiles (`ICE_BLOCK`), row-major (`w/4` x `h/4`): bit `m` set = the water there is
frozen in month `m` (0 = January). The server sets the frozen bit of every water tile to the current month's (the real
UTC month, or `SEASON_MONTH`) at boot and whenever the month turns: ships re-route, seaports on frozen water pause,
the map and the chunks players watch are drawn again. The generator takes the sea from NSIDC's monthly sea ice extent
(frozen in a month in at least half of 2015-2024), and lakes and rivers from the climate (`inlandIceMonths`,
`shared/src/terrain.ts`: from two months in a hot-summer continental climate to all year on an ice sheet).

### roughness.bin

A byte per tile, row-major, 1 to 5, Venus' only: the radar's brightness with the steepness of the heights mixed in, cut so
that 22% of the tiles are 4 or 5 (the tesserae and the volcanoes) and the lava plains 1 or 2. `npm run gen:venus -w tools
-- --roughness` makes this file alone, for a Venus made before there was one. `venusGround` (`shared/src/venusground.ts`)
reads a tile's height, roughness and temperature, on the server and the client.

### hazards.bin

A byte per chunk, row-major (`cy * w/64 + cx`), bit `1 << d` for each `Disaster` `d` (`shared/src/disasters.ts`:
0 earthquake, 1 flood, 2 tornado, 3 storm, 4 wildfire, 5 blizzard) that can strike a city there. Floods also need
low land by the water in `elevation.bin` (10 m or less).

### places.json

```json
{ "generatedAt": "...", "source": "...", "places": [["London", 8186, 1751, 9000000, "United Kingdom"], ...] }
```

`places` is `[name, x, y, population, country]` with x and y in tiles, sorted by population, largest first. A new
city takes the name of a big place nearby (within 160 tiles; otherwise the nearest), made unique.

## Generated at first start

A server generates the worlds it doesn't have when it starts (`GENERATE_WORLDS`, on unless `0`;
`server/src/generate.ts`): the Earth before anything else (the game can't run without it: minutes, on the first start
only), the other worlds in the background, each added to the running server when it's made. The generators are
deterministic, so the same code makes the same landscape on any machine. Each save keeps its landscape's fingerprint
(`landscape.sha256`, the SHA-256 of `base.bin`) and the server refuses to start on a save whose land changed.

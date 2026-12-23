# GlobalCity

A massively multiplayer, browser-based city builder in the style of SimCity Classic,
played on a single tile map of the whole Earth. Everyone shares one world. You find
your spot (optionally from your browser's geolocation), claim a 64x64-tile plot, and
start zoning, wiring and paving. Neighbours see each other's cities grow in real time.

The artwork and tile semantics come from **Micropolis**, the GPLv3 release of the original
SimCity Classic, designed by Will Wright and published by Maxis in 1989, open-sourced by
Electronic Arts in 2008 through the work of Don Hopkins. See [ATTRIBUTION.md](ATTRIBUTION.md).
SimCity is a trademark of Electronic Arts; this project is not affiliated with EA or Maxis.

## How it works

- The world is a 16384 x 8192 tile grid in equirectangular projection (about 2.4 km per
  tile at the equator). Coastlines, lakes, major rivers, glaciers and ice shelves come from
  Natural Earth; biomes (desert, steppe, tundra, snowy boreal forest, ice sheets) from the
  Beck et al. Koppen-Geiger climate map; forests from 1 km satellite tree cover; frozen seas
  from 10 years of NSIDC sea ice (frozen where there was ice at least half of the time).
  Frozen water is still water, but ships can't cross it.
- Natural disasters (earthquake, flood, tornado, tropical storm, wildfire, blizzard) strike only
  where they happen on Earth: the generator writes a hazard byte per chunk (hazards.bin) from plate
  boundaries, elevation (elevation.bin, metres per tile, from ETOPO 2022), climate and storm and
  tornado regions. A disaster strikes about every 15 minutes in the whole world, always a city whose
  mayor is online, and everyone playing is told (shared/src/disasters.ts, server/src/disasters.ts).
- Tiles are Micropolis' tile kind + flags. How a tile looks (shared/src/looks.ts: the biome it is
  drawn in, frozen water, a transition at a biome border or an ice edge) the client works out from
  the landscape, which comes with each chunk, and paints the Micropolis art in that biome's colours
  as it is needed (shared/src/biomeart.ts, client/src/skins.ts).
- The grid is split into 64 x 64 tile chunks. A chunk is the unit players claim and the
  unit the client streams. Your first claim is free; each further plot costs more than the last
  ($25,000 for the second, rising 1.75x per plot, 15 plots max) and must touch a chunk you already own.
- A Node server holds the world in memory (one `Uint32Array`, Micropolis tile encoding plus looks),
  runs a simplified Micropolis simulation for every active city once per game month
  (5 seconds), and pushes tile deltas over WebSockets to clients subscribed to those chunks.
- Persistence is plain files under `data/save/` (edited chunks + players/claims JSON),
  flushed every 10 seconds and on shutdown. A save is stamped with its world size
  (`world.txt`) and the server refuses to load it into a world of another size.
- The client is Vite + vanilla TypeScript + Canvas 2D. Zoomed in you see Micropolis tiles.
  Zoomed out you see map images the server renders (`/map/...`, a 7-level pyramid of
  256 x 256 palette PNGs with versioned, cacheable URLs; see shared/src/maptiles.ts), so
  the client only fetches and draws what is on screen at the detail the zoom needs.

## Running it

Requires Node 22+ (24 recommended).

```sh
npm install
bash tools/fetch-terrain-data.sh   # climate, tree cover, elevation, sea ice, plates (~640 MB, one-off, from our terrain-data-v2 release mirror)
npm run gen:world      # downloads Natural Earth data and rasterises the world (one-off, ~2 min)
npm run dev            # server on :8787, Vite client on :5173 (proxies /ws)
```

Open http://localhost:5173.

Production: `npm run build && npm start` serves the built client and the WebSocket
endpoint from the same port (`PORT`, default 8787). The server is a single long-lived
process with in-memory state, so run it on a VM or container, not on a serverless platform.

Server settings can go in a `.env` file at the repo root: copy [.env.example](.env.example), which lists
every one with its default. Variables set in the shell win over the file.

Server environment variables: `PORT`, `HOST`, `DATA_DIR` (save directory relative to the repo
root, default `data/save`), `WORLD_DIR` (the world to play on, default the generated Earth in
`data/world-16384x8192`; see [docs/world-format.md](docs/world-format.md)), `TICK_MS` (simulation step length,
default 5000) and `DEV_HOOKS=1`, which is for tests only: it accepts non-protocol socket messages (start a
fire, grant money, reset the server, change test settings, ...) and turns random fire outbreaks off.

Tests use [Vitest](https://vitest.dev/): `npm test` runs them all, `npm test -w server -- water social`
a few. Pure logic tests live in `shared/test/` and `client/test/`. The server tests (`server/test/`) are
end to end: Vitest boots one real server per worker (4 by default, `TEST_WORKERS`; ports from 8791,
`TEST_PORT`), and every test file starts with `resetServer()`, which puts its server back to a fresh boot
on an empty save (`devReset`) with the settings that file needs (`devConfig`). They play on a small
fixture world (1024 x 512 tiles) built in code in `server/test/support/fixture.ts`, and ask for its named
sites (`site('coast')`, `at('inland')`), so they need no generated world. Server logs and
temporary files end up in `$TMPDIR/globalcity-tests.*`, kept only when a test fails. The world generator tests (`tools/test/`) check the generated Earth itself
(real geography, file sizes, hazards, places); they are skipped when there is none. CI
(`.github/workflows/ci.yml`) checks formatting, lints, typechecks, builds the client and runs the tests;
a separate job generates the world and runs the world generator tests only when the generator, its inputs
or those tests change.

Ready-made recipes: a Raspberry Pi behind a Cloudflare Tunnel in [deploy/pi/README.md](deploy/pi/README.md),
or an Oracle Cloud Always Free VM with Caddy TLS in [deploy/oracle/README.md](deploy/oracle/README.md).

## Layout

```
shared/   constants, Micropolis tile ids/tables, tool defs, wire protocol (shared by all)
server/   world state, simulation, WebSocket server, persistence
client/   canvas renderer, input, UI, networking
tools/    gen-world: Natural Earth + climate/tree cover/sea ice rasters -> data/world-<W>x<H>/ (run tools/fetch-terrain-data.sh first)
docs/     the world format (docs/world-format.md)
data/     generated world + save data (git-ignored)
LICENSES/ GPL-3.0 and the Micropolis additional terms
```

## License

GPL-3.0-or-later. See [LICENSE](LICENSE) and [LICENSES/](LICENSES/).

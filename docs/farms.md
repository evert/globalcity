# Farms

A player can have a farm in place of a city, or beside one. It lies on the same map, on a plot of its own (64x64 tiles),
and is played in the same client with other tools.

- **Rules:** `shared/src/farm.ts` (class `Farm`), `farmcrops.ts` (crops, animals, prices), `farmsteps.ts` (what
  opens when), `farmclimate.ts`, `farmtiles.ts` (tile kinds:
  `TRACKBASE`, `FIELDBASE`), `farmmsg.ts` (messages). Constants there are the source for every number.
- **Server:** `server/src/farms.ts` (plots, orders, offers, `farms.json`), `koppen.ts` (climate).
- **Client:** `farm.ts` (my farm's state), `farmui.ts` (tools, panels, overlay), `farmart.ts` (pictures), `fence.ts` (camera).
- **Art:** `art/prototype/farm/README.md`. The map has 16 px a tile. While a farm is played its land and what lies round it are
  drawn at 32 px (`client/src/detail.ts`, `assets/farm32/`), where the screen has the pixels; cities never fetch it. A plot
  takes 16 MB then, nine are kept at most.

## Rules

- **Plot.** `players.farms` reserves it; it is no claim, so the cities' simulation doesn't see it. A city can't claim it or
  build on it. One farm a player. The farm starts with one lot of 16x8 tiles and buys more next to its own. No farm can
  start where it would fail (`farmFails`): too cold, or a desert without water its first lot can pump from.
- **Time.** A day of the farm with each step of the game (`TICK_MS`), 360 a year. Like a city it stands still once its
  farmer has been away for `CITY_FREEZE_MS`, and goes on from the same day (`behind`: how far its date is behind the game's). South
  of the equator the farm's year is half a year on.
- **Weather.** Made from the climate of the place (`farmclimate.ts`, baked by `tools/src/gen-farmclimate.ts`), snow
  included. The real weather isn't drawn on the plot and does nothing there.
- **Fields.** A box of land, up to six years of crops in turn. Soil water, nutrients, pests and health go tile by tile.
- **Tractors.** They sow, harvest and bring the crop to the barn or a silo, two rows at a time, 24 tiles a load, a field each
  where they can, else well apart (`APART`). They look for the cheapest
  way: paved road, track, open ground, crop. Crossing a growing crop hurts that tile, except where they work.
- **Stages.** `FARM_STAGES`: what a farm may use opens with its first harvest, then by what it has sold in all (`s.sold`). The
  server refuses the rest (`cant.locked`), the client shows only the next stage's, with a lock. A desert has the pump from
  the start, a place too cool for corn has canola in its stead (`farmStages`). A farm from before keeps all it has (`reckon`).
- **Cows.** `ANIMALS`. A pasture is a fenced field (`FarmField.pasture`), its grass kept in `t.grown`; a cow barn holds a
  hundred cows. They graze, else eat clover from the store, else bought feed (automatic). Hungry ones give less milk and
  never die. Milk is sold each day in its own market; dung feeds fields within `DUNG_REACH` of a barn or pasture.
- **Growth.** A lot costs its first price times the lots owned (`lotMore`), and a crop's price sinks with what the farm
  sells of it (`deep`), potatoes soonest.
- **Money** is the farm's own, apart from the mayor's. No upkeep before a new farm's first spring (`free`).
- **Buyout.** A city next door offers at least what the plot would cost it (`claimCost`). If the farmer accepts, the city
  has the plot and the farmer the money. Up to eight offers at a time, one a city.
- **Screen.** The city's own dock (`FARM_DOCK`), ☰ on phones, top bar and Claim button serve the farm too; `farmui.ts` adds
  only its tools, map views and panels. A lot is bought like a city's plot: with the lot in the middle of the screen (or
  clicked), the top bar offers it.
- **Camera.** 32 tiles beyond the lots at most (`FENCE_TILES`), steps 1, 2, 4. No globe, minimap or other world.

## Messages

`farm` (an order, `FarmOp`) from the client. `myFarm` after each order and at the new year; `farmDay` with each step;
`farmShow` to everyone watching the plot, when its snow, rain or tractors change, and where cows graze (up to 40 drawn, one for ten). Fields are ordinary tile changes.

## Not yet

Other animals, orchards, spraying, loans (to open with the first harvest), selling ahead, trucks to cities over a paved road, food for cities. `CROPS` and
`FARM_BUILDINGS` are tables to add to; `FarmShow.tractors` has a `job` for a truck.

## Testing

- `npx vitest run --project shared farm`, `--project server farm`, `--project client farm`
- `tools/prototype/farm/check.sh 10 60`: yearly profit by plan and place; `10 16 game sizes [cows]` by size of farm.
  `npx tsx tools/prototype/farm/check.ts 1 1 stages stages`: the years at which stages open. `load.ts 50 3 [cows]`: fifty farms
  on a server.
- `npx tsx tools/src/farms.ts http://localhost:8990 <page> 3 52.62,1.3` on a server with `DEV_HOOKS=1`: a farm some years on
  beside a city, with links (`new` in place of the years: one just begun). `{t:'devFarm', money, days, level}` gives money, opens stages
  and runs the last days over again.

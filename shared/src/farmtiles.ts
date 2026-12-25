// A farm on the map's tiles: its fields and what grows there are tiles like any other (saved, sent and drawn with them),
// their kind worked out from the farm's state.
import { CROPS, FARM_BUILDINGS, type FarmBuildingKind } from './farmcrops.ts';
import { Cover, FARM_LOTS, FARM_W, FarmGround, LOTS_X, LOT_H, LOT_W, farmLotOf, type FarmTiles } from './farm.ts';
import { fixTile, type BuildWorld } from './build.ts';
import {
  BULLBIT,
  CROP_STAGES,
  CROP_STATES,
  CUSTOMCENTRE,
  CUSTOMFILL,
  DIRT,
  FIELD_SOILS,
  LOMASK,
  PASTURE_LOOK,
  describeField,
  fieldKind,
  isBuried,
  isFieldId,
  isFieldTile,
  isRoad,
  isRubble,
  isTrack,
  isTree,
  isWater,
  ZONEBIT,
} from './tiles.ts';

/** share grown from which each stage after the first shows */
const STAGE_AT = [0.07, 0.2, 0.4, 0.62, 1];
const CORN = CROPS.findIndex((c) => c.id === 'corn');

/** What a map tile is to a farm. */
export function farmCover(v: number): Cover {
  if (isTrack(v)) return Cover.Track;
  if (isRoad(v)) return Cover.Road;
  if (isTree(v) || isRubble(v)) return Cover.Trees;
  const id = v & LOMASK;
  return id === DIRT || id === 1 || isFieldId(id) || isBuried(v) ? Cover.Open : Cover.Other;
}

/** pests eat visible holes in a crop from here on; fewer show in the Pests view and its health */
const PESTS_SHOW = 0.65;

/** The kind of field tile i, now `was` (soil dries and wets, and pasture greens, with some play, so that it doesn't change with every
 *  shower); `holds`: the water its ground holds. */
export function fieldTile(t: FarmTiles, i: number, holds: number, was: number, pasture = false): number {
  if (pasture) {
    const now = isFieldId(was) ? describeField(was).look - PASTURE_LOOK : -1,
      g = t.grown[i];
    return fieldKind(PASTURE_LOOK + (g < (now === 2 ? 0.2 : 0.13) ? 2 : g < (now === 0 ? 0.42 : 0.5) ? 1 : 0), 0, t.field[i]);
  }
  const c = t.crop[i],
    ruts = t.worn[i] === 0 ? 0 : t.worn[i] < 3 ? 1 : 2;
  let look: number;
  if (c) {
    let stage = 0;
    while (stage < CROP_STAGES - 1 && t.grown[i] >= STAGE_AT[stage]) stage++;
    const state = t.dead[i] ? 3 : t.pests[c - 1][i] > PESTS_SHOW ? 2 : t.health[i] < 0.6 ? 1 : 0;
    look = FIELD_SOILS + ((c - 1) * CROP_STAGES + stage) * CROP_STATES + state;
  } else if (t.stubble[i]) look = t.stubble[i] - 1 === CORN ? 3 : 2;
  else {
    const wasWet = isFieldId(was) && describeField(was).look === 1;
    look = t.water[i] / holds > (wasWet ? 0.55 : 0.75) ? 1 : 0;
  }
  return fieldKind(look, ruts, t.field[i]);
}

/** The map a farm is on, as far as putting things on it goes. */
type FarmMap = Pick<BuildWorld, 'W' | 'H' | 'get' | 'set'> & { readonly buildings: BuildWorld['buildings'] };

/** The ground of the plot whose top left tile is (x0, y0). */
export function farmGround(map: { W: number; H: number; get(x: number, y: number): number }, x0: number, y0: number): FarmGround {
  return new FarmGround(
    (dx, dy) => {
      const x = x0 + dx,
        y = y0 + dy;
      return x >= 0 && y >= 0 && x < map.W && y < map.H && isWater(map.get(x, y));
    },
    x0,
    y0,
  );
}

/** Put a farm's building on the map, its top left tile at (x, y); what stood there goes. */
export function putFarmBuilding(map: BuildWorld, kind: FarmBuildingKind, x: number, y: number): void {
  const { custom, w, h } = FARM_BUILDINGS[kind];
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) map.set(x + dx, y + dy, dx === 1 && dy === 1 ? CUSTOMCENTRE | ZONEBIT | BULLBIT : CUSTOMFILL | BULLBIT);
  map.buildings.add(custom, x, y);
  joinRound(map, x, y, w, h);
}
export function takeFarmBuilding(map: BuildWorld, kind: FarmBuildingKind, x: number, y: number): void {
  const { custom, w, h } = FARM_BUILDINGS[kind],
    b = map.buildings.at(x, y);
  if (b?.kind === custom) map.buildings.remove(b);
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) map.set(x + dx, y + dy, DIRT);
  joinRound(map, x, y, w, h);
}
/** The tracks and roads beside a box take their shape again. */
function joinRound(map: BuildWorld, x: number, y: number, w: number, h: number): void {
  for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) if (dx < 0 || dy < 0 || dx === w || dy === h) fixTile(map, x + dx, y + dy);
}
/** Has a farm's map tile changed, and to what? Its fields as they look now; no field there, bare ground. */
export function paintField(map: FarmMap, t: FarmTiles, i: number, holds: number, x: number, y: number, pasture = false): void {
  const v = map.get(x, y);
  if (t.field[i]) {
    const kind = fieldTile(t, i, holds, v & LOMASK, pasture);
    if ((v & LOMASK) !== kind) map.set(x, y, kind | BULLBIT);
  } else if (isFieldTile(v)) map.set(x, y, DIRT);
}

/** Where a new farm can begin on a plot: a lot, mostly dry, with room for its house; the lot tile (x, y) is in if it will
 *  do. Null when there is none. */
export function farmStart(ground: FarmGround, cover: Uint8Array, x: number, y: number): { lot: number; home: { x: number; y: number } } | null {
  const want = farmLotOf(y * FARM_W + x);
  let best: { lot: number; home: { x: number; y: number }; score: number } | null = null;
  const { w, h } = FARM_BUILDINGS.home;
  for (let lot = 0; lot < FARM_LOTS; lot++) {
    const lx = (lot % LOTS_X) * LOT_W,
      ly = Math.floor(lot / LOTS_X) * LOT_H;
    let dry = 0;
    for (let dy = 0; dy < LOT_H; dy++)
      for (let dx = 0; dx < LOT_W; dx++) if (!ground.wet[(ly + dy) * FARM_W + lx + dx] && cover[(ly + dy) * FARM_W + lx + dx] <= Cover.Trees) dry++;
    if (dry < 96) continue;
    const far = Math.abs((lot % LOTS_X) - (want % LOTS_X)) + Math.abs(Math.floor(lot / LOTS_X) - Math.floor(want / LOTS_X));
    // (a corner of the lot: the rest of it in one piece; a row below the house for the yard)
    for (const [hx, hy] of [
      [LOT_W - w, 0],
      [0, 0],
      [LOT_W - w, LOT_H - h - 1],
      [0, LOT_H - h - 1],
      [6, 0],
      [6, LOT_H - h - 1],
    ]) {
      let ok = true;
      for (let dy = 0; dy <= h && ok; dy++)
        for (let dx = 0; dx < w && ok; dx++)
          ok = !ground.wet[(ly + hy + dy) * FARM_W + lx + hx + dx] && cover[(ly + hy + dy) * FARM_W + lx + hx + dx] <= Cover.Trees;
      if (!ok) continue;
      const score = dry - far * 40;
      if (!best || score > best.score) best = { lot, home: { x: lx + hx, y: ly + hy }, score };
      break;
    }
  }
  return best && { lot: best.lot, home: best.home };
}

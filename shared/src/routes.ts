// Routes (the server's route check, ROUTE_CHECK): can a zone's people get where they need to go? A zone needs a road
// or rail tile touching it (on one of the 12 tiles along its sides), and within ROUTE_BUDGET of road from there (a
// rail tile costs RAIL_ROUTE_COST of one; road and rail connect where they touch or cross) a zone of the kind it
// needs, right beside the road or track: homes need jobs (shops, industry, or almost any other building with
// people working in it: isJobsTile), shops and industry need homes. The server runs it to decide which zones are served; the client runs it for the Routes map view.
import { ROUTE_BUDGET, RAIL_ROUTE_COST, WORLD_W, WORLD_H } from './constants.ts';
import { inWorld } from './geo.ts';
import {
  isRoad,
  isRail,
  isResZone,
  isComZone,
  isIndZone,
  isZoneCenter,
  isCustomTile,
  LOMASK,
  HRAILROAD,
  VRAILROAD,
  CITYHALLBASE,
  LASTCITYHALL,
  HOSPITALBASE,
  LASTZONE,
  SCHOOLBASE,
  LASTSCHOOL,
  RADAR0,
  RADAR7,
  SMOKEBASE,
  TINYEXP,
  TINYEXPLAST,
  VBRDG0,
  NUKESWIRL1,
  NUKESWIRL4,
} from './tiles.ts';
import { TERMINAL_KINDS } from './terminal.ts';

/** Custom buildings with jobs in them: homes beside the road to one have a route to jobs. (Not the parks, the
 *  Christmas tree, wind turbines or solar farms.) */
export const JOB_BUILDINGS: ReadonlySet<string> = new Set([
  'university',
  'observatory',
  'grandcentral',
  'spaceport',
  'tidal',
  'moonrockmuseum',
  'missioncontrol',
  'helibase',
  'groundstation',
  ...TERMINAL_KINDS,
]);

/** Is tile v (at x, y) somewhere homes can go to work: shops and industry, and almost every other building: the
 *  hospital, church, seaport, airport, coal and nuclear plants, fire and police stations, stadium, school and city
 *  hall on the tile layer (with the animated cells their buildings swap in), and the JOB_BUILDINGS on the custom layer
 *  (`buildingAt`: the kind of custom building covering a tile; without it those don't count). Not the wind farms. */
export function isJobsTile(v: number, x: number, y: number, buildingAt?: (x: number, y: number) => string | undefined): boolean {
  const t = v & LOMASK;
  if (t >= HOSPITALBASE && t <= LASTZONE) return true; // hospital, church, shops, industry, ... the nuclear plant
  if ((t >= CITYHALLBASE && t <= LASTCITYHALL) || (t >= SCHOOLBASE && t <= LASTSCHOOL)) return true;
  // animated cells: airport radar, industrial and coal smoke, the stadium's game, the nuclear swirl
  if ((t >= RADAR0 && t <= RADAR7) || (t >= SMOKEBASE && t < TINYEXP) || (t > TINYEXPLAST && t < VBRDG0) || (t >= NUKESWIRL1 && t <= NUKESWIRL4)) return true;
  return !!buildingAt && isCustomTile(v) && JOB_BUILDINGS.has(buildingAt(x, y) ?? '');
}

/** A zone's route: found, no road or rail touching it, or nothing it needs within reach. */
export type RouteResult = 'ok' | 'noRoad' | 'none';
export type RouteZone = 'res' | 'com' | 'ind';

/** The kind of zone centred on tile v for the route check (null: not a zone centre, or not homes, shops or industry). */
export function routeZoneKind(v: number): RouteZone | null {
  if (!isZoneCenter(v)) return null;
  return isResZone(v) ? 'res' : isComZone(v) ? 'com' : isIndZone(v) ? 'ind' : null;
}

/** The route from the `kind` zone centred at (x, y), on the tiles `get` gives. A cheapest-first search over road
 *  and rail, costs in quarter road tiles. `opts`: the tiles it may use instead (`way`; bike trips: roads with bike
 *  lanes), how far it may go (`budget`, in road tiles; default ROUTE_BUDGET), and `out`, told whether the route found
 *  rides a train (`rail`: any track on it, a road's level crossing aside); `buildingAt`, the kind of custom building
 *  covering a tile (JOB_BUILDINGS). */
export function findRoute(
  get: (x: number, y: number) => number,
  x: number,
  y: number,
  kind: RouteZone,
  opts: {
    way?: (v: number) => boolean;
    budget?: number;
    out?: { rail: boolean };
    w?: number;
    h?: number;
    buildingAt?: (x: number, y: number) => string | undefined;
  } = {},
): RouteResult {
  const W = opts.w ?? WORLD_W,
    H = opts.h ?? WORLD_H; // (the world's size: the configured world's unless given)
  const wanted = kind === 'res' ? (v: number, tx: number, ty: number): boolean => isJobsTile(v, tx, ty, opts.buildingAt) : (v: number): boolean => isResZone(v);
  const way = opts.way ?? ((v: number): boolean => isRoad(v) || isRail(v));
  const max = (opts.budget ?? ROUTE_BUDGET) * 4;
  const best = new Map<number, number>();
  /** tiles reached by a route that has ridden a train on the way */
  const byTrain = new Set<number>();
  const buckets: number[][] = Array.from({ length: max + 1 }, () => []);
  const reach = (tx: number, ty: number, from: number, train: boolean): void => {
    if (!inWorld(tx, ty, W, H)) return;
    const v = get(tx, ty);
    if (!way(v)) return;
    const c = from + (isRail(v) ? RAIL_ROUTE_COST * 4 : 4);
    const j = ty * W + tx;
    if (c > max || (best.get(j) ?? Infinity) <= c) return;
    best.set(j, c);
    const id = v & LOMASK;
    if (train || (isRail(v) && id !== HRAILROAD && id !== VRAILROAD)) byTrain.add(j);
    else byTrain.delete(j);
    buckets[c].push(j);
  };
  for (let k = -1; k <= 1; k++) {
    reach(x + k, y - 2, 0, false);
    reach(x + k, y + 2, 0, false);
    reach(x - 2, y + k, 0, false);
    reach(x + 2, y + k, 0, false);
  }
  if (best.size === 0) return 'noRoad';
  const DX = [0, 1, 0, -1],
    DY = [-1, 0, 1, 0];
  for (let c = 0; c <= max; c++) {
    for (const j of buckets[c]) {
      if (best.get(j) !== c) continue;
      const tx = j % W,
        ty = (j - tx) / W;
      for (let d = 0; d < 4; d++) {
        const nx = tx + DX[d],
          ny = ty + DY[d];
        if (!inWorld(nx, ny, W, H)) continue;
        if (wanted(get(nx, ny), nx, ny)) {
          if (opts.out) opts.out.rail = byTrain.has(j);
          return 'ok';
        }
        reach(nx, ny, c, byTrain.has(j));
      }
    }
  }
  return 'none';
}

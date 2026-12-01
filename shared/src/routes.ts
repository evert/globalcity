// Routes (the server's route check, ROUTE_CHECK): can a zone's people get where they need to go? A zone needs a road
// or rail tile touching it (on one of the 12 tiles along its sides), and within ROUTE_BUDGET of road from there (a
// rail tile costs RAIL_ROUTE_COST of one; road and rail connect where they touch or cross) a zone of the kind it
// needs, right beside the road or track: homes need jobs (commercial or industrial), shops and industry need homes.
// The server runs it to decide which zones are served; the client runs it for the Routes map view.
import { ROUTE_BUDGET, RAIL_ROUTE_COST, WORLD_W } from './constants.ts';
import { inWorld } from './geo.ts';
import { isRoad, isRail, isResZone, isComZone, isIndZone, isZoneCenter } from './tiles.ts';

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
 *  lanes) and how far it may go (`budget`, in road tiles; default ROUTE_BUDGET). */
export function findRoute(
  get: (x: number, y: number) => number,
  x: number,
  y: number,
  kind: RouteZone,
  opts: { way?: (v: number) => boolean; budget?: number } = {},
): RouteResult {
  const wanted = kind === 'res' ? (v: number): boolean => isComZone(v) || isIndZone(v) : (v: number): boolean => isResZone(v);
  const way = opts.way ?? ((v: number): boolean => isRoad(v) || isRail(v));
  const max = (opts.budget ?? ROUTE_BUDGET) * 4;
  const best = new Map<number, number>();
  const buckets: number[][] = Array.from({ length: max + 1 }, () => []);
  const reach = (tx: number, ty: number, from: number): void => {
    if (!inWorld(tx, ty)) return;
    const v = get(tx, ty);
    if (!way(v)) return;
    const c = from + (isRail(v) ? RAIL_ROUTE_COST * 4 : 4);
    const j = ty * WORLD_W + tx;
    if (c > max || (best.get(j) ?? Infinity) <= c) return;
    best.set(j, c);
    buckets[c].push(j);
  };
  for (let k = -1; k <= 1; k++) {
    reach(x + k, y - 2, 0);
    reach(x + k, y + 2, 0);
    reach(x - 2, y + k, 0);
    reach(x + 2, y + k, 0);
  }
  if (best.size === 0) return 'noRoad';
  const DX = [0, 1, 0, -1],
    DY = [-1, 0, 1, 0];
  for (let c = 0; c <= max; c++) {
    for (const j of buckets[c]) {
      if (best.get(j) !== c) continue;
      const tx = j % WORLD_W,
        ty = (j - tx) / WORLD_W;
      for (let d = 0; d < 4; d++) {
        const nx = tx + DX[d],
          ny = ty + DY[d];
        if (!inWorld(nx, ny)) continue;
        if (wanted(get(nx, ny))) return 'ok';
        reach(nx, ny, c);
      }
    }
  }
  return 'none';
}

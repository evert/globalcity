// The freight trains on Mars and their track as the map draws them (shared marsfreight.ts; art/prototype/mars/freight.py).
import {
  FREIGHT_CARS,
  FREIGHT_GAP,
  HRAIL,
  LHRAIL,
  LOMASK,
  RAILHPOWERV,
  RAILVPOWERH,
  RAIL_DIAGONAL_BASE,
  RAIL_TABLE,
  VRAIL,
  freightAt,
  type FreightLine,
} from '@globalcity/shared';
import { dirFrame } from './sprites.ts';
import { carsOf } from './traincars.ts';

/** The images keys of both sheets (custom.ts, in vehicles/). */
export const MARS_TRAIN = 'marstrain',
  MARS_TRACK = 'marstrack';
const CAR = 32;

/** The sides joined (north 1, east 2, south 4, west 8) of each rail tile. */
const SIDES = new Map<number, number>([
  [LHRAIL, 10],
  [HRAIL, 10],
  [VRAIL, 5],
  [RAILHPOWERV, 10],
  [RAILVPOWERH, 5],
]);
RAIL_TABLE.forEach((id, m) => {
  if (!SIDES.has(id)) SIDES.set(id, m === 1 || m === 4 ? 5 : m);
});
/** Where in the track's sheet (tiles) the picture of rail `id` is, a tile's or diagonal track's; null: it is no rail. */
export function trackFrame(id: number): { x: number; y: number } | null {
  if (id >= RAIL_DIAGONAL_BASE && id < RAIL_DIAGONAL_BASE + 12) return { x: id - RAIL_DIAGONAL_BASE, y: 1 };
  const m = SIDES.get(id & LOMASK);
  return m === undefined ? null : { x: m, y: 0 };
}

/** The trains of `lines` in sight at `now` (the server's clock); one whose station stands still (`stopped`, "x,y") waits
 *  there. Returns the ms till one is to be drawn again. */
export function drawFreight(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  lines: readonly FreightLine[],
  now: number,
  stopped: ReadonlySet<string> | null,
  toPx: (tx: number, ty: number) => { x: number; y: number } | null,
  tile: number,
): number {
  const k = tile / 16,
    w = Math.round(CAR * k);
  let next = Infinity;
  for (const l of lines) {
    const still = !!stopped?.has(l.stops[0].id),
      at = freightAt(l, still ? 0 : now);
    if (!at) continue;
    // (each a pixel of the track at a time)
    const cars = carsOf(at.pts, at.d, FREIGHT_CARS, FREIGHT_GAP, toPx, () => undefined);
    for (const c of cars) {
      const row = at.back ? FREIGHT_CARS - 1 - c.i : c.i,
        s = at.back ? -1 : 1;
      g.drawImage(img, dirFrame(s * c.vx, s * c.vy) * CAR, row * CAR, CAR, CAR, Math.round(c.x - w / 2), Math.round(c.y - w / 2), w, w);
    }
    if (cars.length && !still) next = Math.min(next, Math.max(33, Math.floor(1000 / tile)));
  }
  return next;
}

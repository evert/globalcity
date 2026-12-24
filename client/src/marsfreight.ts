// The freight trains on Mars, their track and the pipes as the map draws them (shared marsfreight.ts; art/prototype/mars/freight.py).
import {
  DIRT,
  DOME_STOCKS,
  FREIGHT_CARGO,
  FREIGHT_CARS,
  FREIGHT_GAP,
  HRAIL,
  LHRAIL,
  LHPOWER,
  LOMASK,
  LVPOWER,
  PIPEBASE,
  PIPEHPOWERV,
  PIPEHRAILV,
  PIPEVPOWERH,
  PIPEVRAILH,
  RAILHPOWERV,
  RAILVPOWERH,
  RAIL_DIAGONAL_BASE,
  RAIL_TABLE,
  VRAIL,
  freightAt,
  isPlainPipe,
  type FreightLine,
} from '@globalcity/shared';
import { dirFrame } from './sprites.ts';
import { carsOf } from './traincars.ts';

/** The images keys of the sheets (custom.ts, in vehicles/). */
export const MARS_TRAIN = 'marstrain',
  MARS_TRACK = 'marstrack',
  MARS_PIPE = 'marspipe';
const CAR = 32;
/** The row of each car in the train's sheet: its engine, then a car for each of a dome's stocks. */
const CAR_ROWS = [0, ...FREIGHT_CARGO.map((k) => 1 + DOME_STOCKS.indexOf(k))];

/** The sides joined (north 1, east 2, south 4, west 8) of each rail tile. */
const SIDES = new Map<number, number>([
  [LHRAIL, 10],
  [HRAIL, 10],
  [VRAIL, 5],
  [RAILHPOWERV, 10],
  [RAILVPOWERH, 5],
  [PIPEHRAILV, 5],
  [PIPEVRAILH, 10],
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

/** Where in the pipes' sheet (tiles) the picture of pipe `id` is: by the sides it goes on at, then its crossings; null: it
 *  is no pipe. */
export function pipeFrame(id: number): { x: number; y: number } | null {
  const k = id & LOMASK;
  if (isPlainPipe(k)) return { x: k - PIPEBASE, y: 0 };
  const over = [PIPEHPOWERV, PIPEVPOWERH, PIPEHRAILV, PIPEVRAILH].indexOf(k);
  return over < 0 ? null : { x: over, y: 1 };
}
/** What lies under the track or pipe on tile `v`: the power line it crosses, or bare ground. */
export const underLine = (v: number): number => {
  const id = v & LOMASK;
  return id === RAILHPOWERV || id === PIPEHPOWERV ? LVPOWER : id === RAILVPOWERH || id === PIPEVPOWERH ? LHPOWER : DIRT;
};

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
      const row = CAR_ROWS[at.back ? FREIGHT_CARS - 1 - c.i : c.i],
        s = at.back ? -1 : 1;
      g.drawImage(img, dirFrame(s * c.vx, s * c.vy) * CAR, row * CAR, CAR, CAR, Math.round(c.x - w / 2), Math.round(c.y - w / 2), w, w);
    }
    if (cars.length && !still) next = Math.min(next, Math.max(33, Math.floor(1000 / tile)));
  }
  return next;
}

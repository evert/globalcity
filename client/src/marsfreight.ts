// The freight trains on Mars, their track and the pipes as the map draws them (shared marsfreight.ts;
// art/prototype/mars/maglev.py, pipe.py). Where a car goes among the stations and domes: marsstation.ts.
import {
  DIRT,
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
  alongLine,
  freightAt,
  isPlainPipe,
  cargoOf,
  type FreightCargo,
  type FreightLine,
} from '@globalcity/shared';
import type { CarAt } from './marsstation.ts';
import { dirFrame } from './sprites.ts';
import { carsOf } from './traincars.ts';

/** The images keys of the sheets (custom.ts, in vehicles/). */
export const MARS_TRAIN = 'marstrain',
  MARS_TRAIN_LIGHTS = 'marstrain-night',
  MARS_TRACK = 'marstrack',
  MARS_PIPE = 'marspipe';
export const CAR = 32;
/** The goods with a car in the train's sheet, in its order. */
const CARS_DRAWN: readonly FreightCargo[] = ['food', 'soil', 'steel'];
/** Car `i` of a train with cars for `cargo`, its engine 0, in the sheet of its pictures and in that of its lights (null: it has none), its
 *  engine pushing or not. */
export function carRows(cargo: readonly FreightCargo[], i: number, back: boolean): { pic: number; lights: number | null } {
  if (i === 0) return { pic: 0, lights: back ? 1 : 0 };
  const n = CARS_DRAWN.indexOf(cargo[i - 1]),
    last = i === cargo.length;
  return { pic: 1 + 2 * n + (last ? 1 : 0), lights: last ? 2 + 2 * n + (back ? 1 : 0) : null };
}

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

/** A car in sight: its middle, in tiles and in device px, the way it goes, its frames. */
export interface CarNow extends CarAt {
  px: number;
  py: number;
  /** the heading's column in both sheets */
  frame: number;
  pic: number;
  lights: number | null;
}
/** The cars of the trains of `lines` in sight at `now` (the server's clock), each train's together, those in front last; one
 *  whose station stands still (`stopped`, "x,y") waits there. */
export function freightCars(
  lines: readonly FreightLine[],
  now: number,
  stopped: ReadonlySet<string> | null,
  toPx: (tx: number, ty: number) => { x: number; y: number } | null,
): CarNow[][] {
  return lines.flatMap((l) => {
    const at = freightAt(l, stopped?.has(l.stops[0].id) ? 0 : now);
    if (!at) return [];
    const cargo = cargoOf(l),
      n = 1 + cargo.length;
    const cars = carsOf(at.pts, at.d, n, FREIGHT_GAP, toPx, () => undefined).map((c): CarNow => {
      const p = alongLine(at.pts, at.d - c.i * FREIGHT_GAP)!,
        s = at.back ? -1 : 1;
      const rows = carRows(cargo, at.back ? n - 1 - c.i : c.i, at.back);
      return { x: p.x, y: p.y, vx: c.vx, vy: c.vy, px: c.x, py: c.y, frame: dirFrame(s * c.vx, s * c.vy), ...rows };
    });
    return cars.length ? [cars] : [];
  });
}

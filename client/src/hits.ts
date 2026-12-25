// What a click with the Query tool opens when it lands on something drawn over the tiles (a plane, a ship, a rover, a
// craft on its way down) rather than the tile under it. Whatever draws such a thing adds its box here as it draws it,
// each frame (the renderer empties the list as a frame starts), so a click finds what is on the screen just then,
// topmost first. Nothing is made per frame: the boxes go in arrays kept from frame to frame.
import type { ActiveDisaster, Flight, MarsGoalKind, PassengerLine, Shipment, Voyage } from '@globalcity/shared';
import type { ThingId } from './things.ts';

/** What each kind of hit carries: what its card is opened from. */
export interface HitRefs {
  /** a plane between two cities' airports (flights.ts) */
  plane: Flight;
  /** a ship between two seaports */
  ship: Voyage;
  /** goods on their way, by train or ship (tradecraft.ts) */
  trade: Shipment;
  /** a passenger train between Grand Centrals (passengertrain.ts): its line */
  passenger: PassengerLine;
  /** a mission's craft near the ground (shared/src/journey.ts): the flight's id */
  flight: string;
  /** a rover on Mars (marsmap.ts): its mayor's id */
  marsRover: string;
  /** a city's claimed base site on Mars (marsmap.ts drawMarsSites): its mayor's id */
  marsSite: string;
  /** one of my rover's goals on Mars, its flag, drill area or the photo's hill (marsmap.ts goals) */
  marsGoal: MarsGoalKind;
  /** a tornado or a monster; zoomed out, any disaster's marker */
  disaster: ActiveDisaster;
  /** anything else that moves, by its name (things.ts), over the tile (tx, ty): whose that is */
  thing: ThingId;
  /** something whose card is a tile's: the click goes to that tile (the hit's tx, ty), as if it landed there */
  tile: null;
}
export type HitKind = keyof HitRefs;
/** A hit: its kind, what it carries, and for a `tile` hit the tile it stands for. */
export type Hit = { [K in HitKind]: { kind: K; ref: HitRefs[K]; tx: number; ty: number } }[HitKind];

/** A box smaller than this on the screen (CSS px) is taken as this big round its middle, and every box reaches this
 *  much further: a rover is a few pixels across zoomed out, and a finger is not. */
export const HIT_MIN_PX = 24,
  HIT_PAD_PX = 4;

export class Hits {
  private n = 0;
  private readonly kinds: HitKind[] = [];
  private readonly refs: unknown[] = [];
  /** per hit: its box (x0, y0, x1, y1, device px) and the tile it stands for (tx, ty; -1: none) */
  private readonly nums: number[] = [];

  /** How many there are: (with cut) what was added after this is taken away again. */
  get size(): number {
    return this.n;
  }
  clear(): void {
    this.n = 0;
  }
  cut(n: number): void {
    this.n = Math.min(this.n, n);
  }

  /** A thing drawn in the box (x0, y0)-(x1, y1) (device px), over those added before it. */
  add<K extends HitKind>(kind: K, ref: HitRefs[K], x0: number, y0: number, x1: number, y1: number, tx = -1, ty = -1): void {
    const i = this.n++,
      j = i * 6;
    this.kinds[i] = kind;
    this.refs[i] = ref;
    const q = this.nums;
    q[j] = x0;
    q[j + 1] = y0;
    q[j + 2] = x1;
    q[j + 3] = y1;
    q[j + 4] = tx;
    q[j + 5] = ty;
  }
  /** ...drawn `r` (device px) either way of (cx, cy). */
  around<K extends HitKind>(kind: K, ref: HitRefs[K], cx: number, cy: number, r: number, tx = -1, ty = -1): void {
    this.add(kind, ref, cx - r, cy - r, cx + r, cy + r, tx, ty);
  }

  /** What is at (x, y) (device px; `dpr` device px to a CSS px): the topmost whose box it is in; else, of those whose
   *  box it is near (HIT_MIN_PX, HIT_PAD_PX), the one whose middle is nearest. */
  at(x: number, y: number, dpr = 1): Hit | null {
    const q = this.nums,
      half = (HIT_MIN_PX / 2) * dpr,
      pad = HIT_PAD_PX * dpr;
    for (let i = this.n - 1; i >= 0; i--) {
      const j = i * 6;
      if (x >= q[j] && x <= q[j + 2] && y >= q[j + 1] && y <= q[j + 3]) return this.hit(i);
    }
    let best = -1,
      bestD = Infinity;
    for (let i = this.n - 1; i >= 0; i--) {
      const j = i * 6,
        cx = (q[j] + q[j + 2]) / 2,
        cy = (q[j + 1] + q[j + 3]) / 2,
        rx = Math.max(half, (q[j + 2] - q[j]) / 2) + pad,
        ry = Math.max(half, (q[j + 3] - q[j + 1]) / 2) + pad,
        dx = Math.abs(x - cx),
        dy = Math.abs(y - cy);
      if (dx > rx || dy > ry) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best < 0 ? null : this.hit(best);
  }

  private hit(i: number): Hit {
    return { kind: this.kinds[i], ref: this.refs[i], tx: this.nums[i * 6 + 4], ty: this.nums[i * 6 + 5] } as Hit;
  }
}

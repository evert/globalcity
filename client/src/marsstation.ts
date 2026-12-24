// Mars' freight stations and the trains in and out of them, as the map draws them (shared marsstation.ts;
// art/prototype/mars/maglev.py). A station's picture stands out up-right past its tiles; so it, the domes and the trains'
// cars are drawn in an order: what is south or west of a thing stands in front of it. A car in a station is hidden: cut
// off at the door by which it is seen going in (at the west or the south end), and at the other covered by the station.
import { CUSTOM_BUILDINGS, STATION_SIDES, stationFlat, stationKind, stationSide, stationStop, type CustomBuilding } from '@globalcity/shared';

/** The room the pictures leave round the tiles (train_station.py pictures). */
const PAD = { left: 0.5, top: 1, right: 1.5, bottom: 0.5 };
export const STATION_KINDS: ReadonlySet<string> = new Set(['moon_freight', ...STATION_SIDES.map(stationKind)]);
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Where the picture of a station whose top-left tile is (x, y) goes, tiles. */
export function stationPicture(kind: string, x: number, y: number): Box {
  const { w, h } = CUSTOM_BUILDINGS[kind];
  return { x: x - PAD.left, y: y - PAD.top, w: w + PAD.left + PAD.right, h: h + PAD.top + PAD.bottom };
}

/** Is `a` anywhere in front of `b`, as the pictures lean (up and to the right)? */
export const infront = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.y + a.h > b.y;
/** Something to draw among the others; `over`: drawn straight after the item of that number, whatever the boxes say, or
 *  (`under`) before it. */
export interface Item {
  box: Box;
  draw: () => void;
  over?: number;
  under?: number;
}
/** The order to draw them in, back to front: their numbers. */
export function backToFront(items: readonly Item[]): number[] {
  const out: number[] = [],
    seen = new Set<number>();
  const visit = (i: number): void => {
    if (seen.has(i)) return;
    seen.add(i);
    const a = items[i];
    items.forEach((b, j) => {
      if (j === i || b.over === i || a.under === j) return;
      if (a.over === j || b.under === i || (infront(a.box, b.box) && !infront(b.box, a.box))) visit(j);
    });
    out.push(i);
  };
  items.forEach((_, i) => visit(i));
  return out;
}

/** Half a car's length and width, tiles. */
const HALF = 10 / 16,
  SIDE = 3 / 16;
/** How far in from the edge of its tiles the door of a station is that a car is seen going in at. */
const DOOR = 1.5 / 16;
export interface CarAt {
  /** its middle, and the way it goes (a unit's length) */
  x: number;
  y: number;
  vx: number;
  vy: number;
}
/** The tiles a car stands on. */
export const carBox = (c: CarAt): Box => {
  const w = Math.abs(c.vx) * HALF + Math.abs(c.vy) * SIDE,
    h = Math.abs(c.vy) * HALF + Math.abs(c.vx) * SIDE;
  return { x: c.x - w, y: c.y - h, w: 2 * w, h: 2 * h };
};
/** A car at a station: out of sight in it, half in at the door it is seen going in at, or at the other end; null: not in
 *  it at all. */
export function carIn(c: CarAt, s: Pick<CustomBuilding, 'kind' | 'x' | 'y'>): 'hidden' | 'front' | 'back' | null {
  const side = stationSide(s.kind),
    stop = stationStop(side),
    { w, h } = CUSTOM_BUILDINGS[s.kind];
  if (stationFlat(side)) {
    if (Math.abs(c.y - (s.y + stop.y + 0.5)) > 0.1 || Math.abs(c.vy) > 0.1) return null;
    if (c.x + HALF <= s.x + DOOR || c.x - HALF >= s.x + w) return null;
    return c.x - HALF < s.x + DOOR ? 'front' : c.x + HALF > s.x + w ? 'back' : 'hidden';
  }
  if (Math.abs(c.x - (s.x + stop.x + 0.5)) > 0.1 || Math.abs(c.vx) > 0.1) return null;
  if (c.y - HALF >= s.y + h - DOOR || c.y + HALF <= s.y) return null;
  return c.y + HALF > s.y + h - DOOR ? 'front' : c.y - HALF < s.y ? 'back' : 'hidden';
}
/** What shows of a car half in at the front door of station `s`: rectangles (device px) to clip to, a step an art pixel, as
 *  the cut leans. `x`, `y`: its middle; `k`: device px to an art pixel; `to`: a tile's place. */
export function cutAtDoor(
  s: Pick<CustomBuilding, 'kind' | 'x' | 'y'>,
  x: number,
  y: number,
  k: number,
  to: { dx: (tx: number) => number; dy: (ty: number) => number },
): [number, number, number, number][] {
  const far = 40 * k,
    out: [number, number, number, number][] = [],
    r = Math.round;
  // (a unit up in the art is one px up and half a px right: trade.py render; a car stands 2 to 6 up, 3 px to either side)
  if (stationFlat(stationSide(s.kind))) {
    const door = to.dx(s.x + DOOR);
    const row = (y0: number, y1: number, x1: number): void => void out.push([r(x - far), r(y0), r(x1) - r(x - far), r(y1) - r(y0)]);
    row(y - far, y - 3 * k, door + 3 * k);
    for (let z = 6; z > 2; z--) row(y + (3 - z) * k, y + (4 - z) * k, door + (z / 2) * k);
    row(y + k, y + far, door + k);
    return out;
  }
  const door = to.dy(s.y + CUSTOM_BUILDINGS[s.kind].h - DOOR);
  const col = (x0: number, x1: number, y0: number): void => void out.push([r(x0), r(y0), r(x1) - r(x0), r(y + far) - r(y0)]);
  col(x - far, x - 2 * k, door - 2 * k);
  for (let z = 2; z < 6; z++) col(x + (z / 2 - 3) * k, x + ((z + 1) / 2 - 3) * k, door - z * k);
  col(x, x + far, door - 6 * k);
  return out;
}

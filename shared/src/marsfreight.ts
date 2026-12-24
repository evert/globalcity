// Mars' freight trains (docs/mars-colony.md, "Trains"): the mayor lays track from station to station; a train runs by
// itself from the base's freight station round those at the domes and back. It loads food from the base's stores (air and
// water come by pipe: marspipe.ts). Where a train is follows from its line and the server's clock (trainround.ts), and
// what it brought from the rounds it did: nothing is simulated. Its ways along the track are the Earth trains'
// (trackline.ts). Every number a default to confirm.
import type { DomeId } from './dome.ts';
import { addKept, domeHolds, takeKept, type DomeLife, type DomeStock, type Kept } from './domelife.ts';
import { fillDomes, shareOut } from './marspipe.ts';
import { hallTrack } from './marsstation.ts';
import { CHUNK } from './constants.ts';
import { LOMASK, PIPEHRAILV, PIPEVRAILH, RAILHPOWERV, RAILVPOWERH, isRail } from './tiles.ts';
import { lineLength } from './trade.ts';
import { trackLines, type RailNet } from './trackline.ts';
import { makeRound, roundAt, roundsDone, type Leg, type Round, type TrainNow } from './trainround.ts';

/** The most track a base may have, and stations of its own (those at its domes: one a gate). */
export const TRACK_MAX = 200,
  STATIONS_MAX = 2;
/** What a train carries: a car of each behind the engine. */
export const FREIGHT_CARGO = ['food'] as const satisfies readonly DomeStock[];
export type FreightCargo = (typeof FREIGHT_CARGO)[number];
/** What a round brings of each, kg, all its domes together. */
export const CAR_KG: Record<FreightCargo, number> = { food: 250 };
/** The engine and its cars, this far apart (tiles, middle to middle); tiles a second; how long it stands at a stop. */
export const FREIGHT_CARS = 1 + FREIGHT_CARGO.length,
  FREIGHT_GAP = 1.3,
  FREIGHT_SPEED = 1,
  FREIGHT_STOP_MS = 10_000;
// (a hair more than its cars, so that the last is never off the end; and half of it: a train at a stop has its middle on
// the station's, all of it inside: up to three cars and an engine's length)
const LENGTH = (FREIGHT_CARS - 1) * FREIGHT_GAP + 1e-6,
  HALF = LENGTH / 2;
/** A dome's food is brought up to this much of what it holds; what it grows beyond this much goes back to the base. */
export const FOOD_FILL = 0.6,
  FOOD_SPARE = 0.8;

/** A place a train stops: the middle tile of the track in a station. */
export interface FreightStop {
  /** the station's top-left tile, as its key */
  id: string;
  /** the dome it stands at; none: the base's own */
  dome?: string;
  x: number;
  y: number;
}
export interface FreightLine {
  /** the base's station first, then the domes' in the order it reaches them */
  stops: FreightStop[];
  /** the track from each to the next */
  track: number[][];
}

/** The track on the CHUNK x CHUNK plot at (x0, y0), through its freight stations too: track beside track is joined, but
 *  where it crosses a power line or a pipe, and in a station, there only straight on. */
export function trackNet(
  world: { W: number; H: number; get(x: number, y: number): number | undefined; readonly buildings: Parameters<typeof hallTrack>[0] },
  x0: number,
  y0: number,
): RailNet {
  const at = (x: number, y: number): number => (y - y0) * CHUNK + x - x0;
  const on = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + CHUNK && y < y0 + CHUNK;
  const rail = (x: number, y: number): boolean => on(x, y) && (isRail(world.get(x, y) ?? 0) || !!hallTrack(world.buildings, x, y));
  // (whether a tile's track goes that way: a crossing's only one way)
  const goes = (x: number, y: number, ew: boolean): boolean => {
    const hall = hallTrack(world.buildings, x, y);
    if (hall) return (hall === 'ew') === ew;
    const id = (world.get(x, y) ?? 0) & LOMASK;
    return id === RAILHPOWERV || id === PIPEVRAILH ? ew : id === RAILVPOWERH || id === PIPEHRAILV ? !ew : true;
  };
  const joined = (x: number, y: number, nx: number, ny: number): boolean => rail(x, y) && rail(nx, ny) && goes(x, y, y === ny) && goes(nx, ny, y === ny);
  const pieces = new Map<number, number>();
  for (let y = y0; y < y0 + CHUNK; y++)
    for (let x = x0; x < x0 + CHUNK; x++) {
      if (pieces.has(at(x, y)) || !rail(x, y)) continue;
      const piece = at(x, y),
        queue: [number, number][] = [[x, y]];
      pieces.set(piece, piece);
      for (let q; (q = queue.pop());)
        for (const [nx, ny] of [
          [q[0], q[1] - 1],
          [q[0] + 1, q[1]],
          [q[0], q[1] + 1],
          [q[0] - 1, q[1]],
        ]) {
          if (pieces.has(at(nx, ny)) || !joined(q[0], q[1], nx, ny)) continue;
          pieces.set(at(nx, ny), piece);
          queue.push([nx, ny]);
        }
    }
  return { W: world.W, H: world.H, track: (x, y) => (on(x, y) ? pieces.get(at(x, y)) : undefined), joined };
}

/** The lines of a base with these stations: one from each of its own whose piece of track has none yet, to those at domes
 *  on it, each the nearest after the one before. */
export function freightLines(net: RailNet, stations: readonly FreightStop[]): FreightLine[] {
  const out: FreightLine[] = [],
    served = new Set<number>();
  for (const s of stations) {
    const piece = s.dome === undefined ? net.track(s.x, s.y) : undefined;
    if (piece === undefined || served.has(piece)) continue;
    const stops: FreightStop[] = [s],
      track: number[][] = [];
    let left = stations.filter((q) => q.dome !== undefined && net.track(q.x, q.y) === piece);
    while (left.length) {
      const ways = trackLines(net, stops[stops.length - 1], left);
      let best = -1,
        len = Infinity;
      ways.forEach((w, i) => {
        const n = w ? lineLength(w) : Infinity;
        if (n < len) [best, len] = [i, n];
      });
      if (best < 0) break;
      const to = left[best];
      track.push(ways[best]!);
      stops.push(to);
      left = left.filter((p) => p !== to);
    }
    if (!track.length) continue;
    served.add(piece);
    out.push({ stops, track });
  }
  return out;
}

const reversed = (pts: readonly number[]): number[] => {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
};
/** A line from the middle of one station to that of another, HALF longer at both ends: straight on in their halls. */
function longer(t: readonly number[]): number[] {
  const n = t.length,
    d0 = Math.hypot(t[2] - t[0], t[3] - t[1]),
    d1 = Math.hypot(t[n - 2] - t[n - 4], t[n - 1] - t[n - 3]);
  return [
    t[0] - ((t[2] - t[0]) / d0) * HALF,
    t[1] - ((t[3] - t[1]) / d0) * HALF,
    ...t.slice(2, -2),
    t[n - 2] + ((t[n - 2] - t[n - 4]) / d1) * HALF,
    t[n - 1] + ((t[n - 1] - t[n - 3]) / d1) * HALF,
  ];
}
/** A stretch of the round, and whether its engine is behind, pushing. */
interface FreightLeg extends Leg<FreightStop> {
  back: boolean;
}
const roundsOf = new WeakMap<FreightLine, Round<FreightStop>>();
/** The line's round: out along its domes, then straight back from the last. */
function roundOf(l: FreightLine): Round<FreightStop> {
  let r = roundsOf.get(l);
  if (r) return r;
  const n = l.stops.length - 1;
  const ways = [
    ...l.track.map((t, i) => ({ from: l.stops[i], to: l.stops[i + 1], t })),
    ...l.track.map((t, i) => ({ from: l.stops[i + 1], to: l.stops[i], t: reversed(t) })).reverse(),
  ];
  // (out of a station by the end it came in at, its engine goes from one end of it to the other; off from the base's the
  // engine is in front: it always comes back the way it went)
  let before = ways[2 * n - 1].t,
    back = true;
  const legs = ways.map(({ from, to, t }): FreightLeg => {
    const e = before.length;
    if ((before[e - 2] - before[e - 4]) * (t[2] - t[0]) + (before[e - 1] - before[e - 3]) * (t[3] - t[1]) < 0) back = !back;
    before = t;
    const pts = longer(t);
    return { from, to, pts, d0: LENGTH, d1: lineLength(pts), back };
  });
  r = makeRound(legs, FREIGHT_SPEED, FREIGHT_STOP_MS);
  roundsOf.set(l, r);
  return r;
}

export interface FreightNow extends TrainNow<FreightStop> {
  /** the engine is its last car: it pushes */
  back: boolean;
}
/** Where line `l`'s train is at `now` (the server's clock). */
export function freightAt(l: FreightLine, now: number): FreightNow | null {
  const r = roundOf(l),
    at = roundAt(r, now);
  if (!at) return null;
  const leg = r.runs.find((q) => q.pts === at.pts) as FreightLeg | undefined;
  return { ...at, back: !!leg?.back };
}
export const freightRoundMs = (l: FreightLine): number => roundOf(l).ms;
/** The rounds it ended after `from`, up to `to`: each brought up to CAR_KG of each. */
export const freightRounds = (l: FreightLine, from: number, to: number): number => roundsDone(roundOf(l), from, to);

/** What `rounds` of a line's train move: from the base's `spare` (what it can do without) to the domes' stores, and the
 *  food they grew too much of back, up to `foodRoom` kg. */
export function haul(
  spare: Record<FreightCargo, Kept>,
  domes: readonly { id: DomeId; life: DomeLife }[],
  rounds: number,
  foodRoom: number,
): { spare: Record<FreightCargo, Kept>; domes: DomeLife[] } {
  const base = { ...spare },
    to = domes.map(({ id, life }) => ({ id, life }));
  if (rounds <= 0) return { spare: base, domes: to.map((d) => d.life) };
  for (const k of FREIGHT_CARGO) base[k] = fillDomes(base[k], k, to, CAR_KG[k] * rounds, FOOD_FILL);
  const spareFood = domes.map(({ id, life }) => Math.max(0, life.stock.food.kg - domeHolds(id, 'food') * FOOD_SPARE));
  shareOut(Math.min(CAR_KG.food * rounds, Math.max(0, foodRoom)), spareFood).forEach((kg, i) => {
    const { life } = to[i],
      { left, got } = takeKept(life.stock.food, kg);
    to[i].life = { ...life, stock: { ...life.stock, food: left } };
    base.food = addKept(base.food, got);
  });
  return { spare: base, domes: to.map((d) => d.life) };
}

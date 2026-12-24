// Mars' freight trains (docs/mars-colony.md, "Trains"): the mayor lays track; a train runs by itself from a freight
// station round the domes linked to it and back. The station loads from the base's stores and its air plants. Where a train
// is follows from its line and the server's clock (trainround.ts), and what it brought from the rounds it did: nothing
// is simulated. Its ways along the track are the Earth trains' (trackline.ts). Every number a default to confirm.
import { DOMES, type DomeId } from './dome.ts';
import { DOME_STOCKS, addKept, domeHolds, kept, takeKept, type DomeLife, type DomeStock, type Kept } from './domelife.ts';
import { CHUNK } from './constants.ts';
import { LOMASK, RAILHPOWERV, RAILVPOWERH, isRail } from './tiles.ts';
import { MODULES } from './lunar.ts';
import { alongLine, lineLength } from './trade.ts';
import { trackLines, type RailNet } from './trackline.ts';
import { makeRound, roundAt, roundsDone, type Leg, type Round, type TrainNow } from './trainround.ts';

/** The most track and stations a base may have. */
export const TRACK_MAX = 200,
  STATIONS_MAX = 2;
/** What a round brings of each, kg, all its domes together: a car of each behind the engine. */
export const CAR_KG: Record<DomeStock, number> = { air: 500, water: 500, food: 250 };
/** The engine and its cars, this far apart (tiles, middle to middle); tiles a second; how long it stands at a stop. */
export const FREIGHT_CARS = 1 + DOME_STOCKS.length,
  FREIGHT_GAP = 0.9,
  FREIGHT_SPEED = 1,
  FREIGHT_STOP_MS = 10_000;
// (a hair more than its cars, so that the last is never off the end)
const LENGTH = (FREIGHT_CARS - 1) * FREIGHT_GAP + 1e-6;
/** A dome's food is brought up to this much of what it holds; what it grows beyond this much goes back to the base. */
export const FOOD_FILL = 0.6,
  FOOD_SPARE = 0.8;

/** A place a train stops: a tile of track. */
export interface FreightStop {
  /** the station's or the dome's top-left tile, as its key */
  id: string;
  x: number;
  y: number;
}
export interface FreightLine {
  /** the station first, then the domes in the order it reaches them */
  stops: FreightStop[];
  /** the track from each to the next */
  track: number[][];
}

/** The tiles outside a dome's four ports, where track ends: north, east, south, west. */
export function portTiles(dome: DomeId, x: number, y: number): { x: number; y: number }[] {
  const { size } = DOMES[dome],
    c = (size - 1) / 2;
  return [
    { x: x + c, y: y - 1 },
    { x: x + size, y: y + c },
    { x: x + c, y: y + size },
    { x: x - 1, y: y + c },
  ];
}
/** The track tile a station loads at: under the middle of its dock, on its south side. */
export const stationTile = (x: number, y: number): { x: number; y: number } => ({ x: x + Math.floor(MODULES.freight.w / 2), y: y + MODULES.freight.h });

/** The track on the CHUNK x CHUNK plot at (x0, y0): track beside track is joined, but where it crosses a power line, there
 *  only straight on. */
export function trackNet(world: { W: number; H: number; get(x: number, y: number): number | undefined }, x0: number, y0: number): RailNet {
  const at = (x: number, y: number): number => (y - y0) * CHUNK + x - x0;
  const on = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + CHUNK && y < y0 + CHUNK;
  const rail = (x: number, y: number): boolean => on(x, y) && isRail(world.get(x, y) ?? 0);
  // (whether a tile's track goes that way: a crossing's only one way)
  const goes = (x: number, y: number, ew: boolean): boolean => {
    const id = (world.get(x, y) ?? 0) & LOMASK;
    return id === RAILHPOWERV ? ew : id === RAILVPOWERH ? !ew : true;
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

/** The lines of a base: one from each station whose piece of track has none yet, to the domes on it, each the nearest
 *  after the one before, at its nearest port. */
export function freightLines(
  net: RailNet,
  stations: readonly { id: string; x: number; y: number }[],
  domes: readonly { id: string; dome: DomeId; x: number; y: number }[],
): FreightLine[] {
  const out: FreightLine[] = [],
    served = new Set<number>();
  for (const s of stations) {
    const at = stationTile(s.x, s.y),
      piece = net.track(at.x, at.y);
    if (piece === undefined || served.has(piece)) continue;
    const stops: FreightStop[] = [{ id: s.id, ...at }],
      track: number[][] = [];
    let left = domes.flatMap((d) => portTiles(d.dome, d.x, d.y).flatMap((p) => (net.track(p.x, p.y) === piece ? [{ id: d.id, ...p }] : [])));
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
      left = left.filter((p) => p.id !== to.id);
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
/** The last `long` tiles of a line, up to its end. */
function tailOf(pts: readonly number[], long: number): number[] {
  const len = lineLength(pts);
  if (len <= long) return [...pts];
  const p = alongLine(pts, len - long)!,
    out = [p.x, p.y];
  let d = 0;
  for (let i = 2; i < pts.length; i += 2) {
    d += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (d > len - long + 1e-9) out.push(pts[i], pts[i + 1]);
  }
  return out;
}
/** The first `long` tiles of a line. */
const headOf = (pts: readonly number[], long: number): number[] => reversed(tailOf(reversed(pts), long));
/** How far two lines from the same place go together, tiles (to a twentieth). */
function together(a: readonly number[], b: readonly number[]): number {
  const most = Math.min(lineLength(a), lineLength(b));
  for (let d = 0.05; d < most; d += 0.05) {
    const p = alongLine(a, d)!,
      q = alongLine(b, d)!;
    if (Math.hypot(p.x - q.x, p.y - q.y) > 1e-6) return d - 0.05;
  }
  return most;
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
  const legs: FreightLeg[] = [];
  // (on the way back it starts where the way there began: standing at the station, its cars along the track it came in on)
  let before = ways[2 * n - 1].t,
    back = true;
  for (const { from, to, t } of ways) {
    // (out of a dome's branch, shorter than the train, and on another way: it backs out past the points first)
    const out = reversed(before),
      c = together(out, t);
    if (c > 0 && c < LENGTH - 1e-6 && c < lineLength(t) - 0.1) {
      const o = headOf(out, c + LENGTH),
        len = lineLength(o);
      legs.push({ from, to: from, pts: o, d0: Math.min(LENGTH, len), d1: len, back: !back });
      const on = [...reversed(tailOf(o, len - c)), ...tailOf(t, lineLength(t) - c).slice(2)];
      legs.push({ from, to, pts: on, d0: Math.min(LENGTH, len - c), d1: lineLength(on), back, goes: true });
      before = on;
      continue;
    }
    const turns = (out[0] - out[2]) * (t[2] - t[0]) + (out[1] - out[3]) * (t[3] - t[1]) < -1e-9;
    let pts = t,
      d0 = Math.min(LENGTH, lineLength(t));
    if (turns) back = !back;
    else {
      // (straight on: its cars are still on the track it came by)
      const tail = tailOf(before, LENGTH);
      d0 = lineLength(tail);
      pts = [...tail, ...t.slice(2)];
    }
    legs.push({ from, to, pts, d0, d1: lineLength(pts), back });
    before = pts;
  }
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

/** `kg` shared out over `rooms`, as much of each as of the others. */
function shareOut(kg: number, rooms: readonly number[]): number[] {
  const all = rooms.reduce((n, r) => n + r, 0);
  return rooms.map((r) => (all > 0 ? r * Math.min(1, kg / all) : 0));
}
/** What `rounds` of a line's train move: from the base's `spare` (what it can do without, its air plants' air) to the domes'
 *  stores, and the food they grew too much of back, up to `foodRoom` kg. */
export function haul(
  spare: Record<DomeStock, Kept>,
  domes: readonly { dome: DomeId; life: DomeLife }[],
  rounds: number,
  foodRoom: number,
): { spare: Record<DomeStock, Kept>; domes: DomeLife[] } {
  const base = { ...spare },
    lives = domes.map(({ life }) => ({ ...life, stock: { ...life.stock } }));
  if (rounds <= 0) return { spare: base, domes: lives };
  for (const k of DOME_STOCKS) {
    const room = domes.map(({ dome, life }) => Math.max(0, domeHolds(dome, k) * (k === 'food' ? FOOD_FILL : 1) - life.stock[k].kg));
    shareOut(Math.min(CAR_KG[k] * rounds, base[k].kg), room).forEach((kg, i) => {
      const { left, got } = takeKept(base[k], kg);
      base[k] = left;
      lives[i].stock[k] = addKept(lives[i].stock[k], got);
    });
  }
  const spareFood = domes.map(({ dome, life }) => Math.max(0, life.stock.food.kg - domeHolds(dome, 'food') * FOOD_SPARE));
  shareOut(Math.min(CAR_KG.food * rounds, Math.max(0, foodRoom)), spareFood).forEach((kg, i) => {
    const { left, got } = takeKept(lives[i].stock.food, kg);
    lives[i].stock.food = left;
    base.food = addKept(base.food, got);
  });
  return { spare: base, domes: lives };
}
/** Nothing to spare. */
export const noSpare = (): Record<DomeStock, Kept> => ({ air: kept(), water: kept(), food: kept() });

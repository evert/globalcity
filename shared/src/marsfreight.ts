// Mars' freight trains (docs/mars-colony.md, "Trains"): the mayor lays track from station to station; a train runs by
// itself from the base's freight station round those at the domes, and the docks of its soil mines and smelters, and back. It
// takes food from the base's stores to the domes (air and water come by pipe: marspipe.ts), soil from the mines to the
// smelters, and their steel to the stores (marssteel.ts). Where a train is follows from its line and the server's clock (trainround.ts), and
// what it brought from the rounds it did: nothing is simulated. Its ways along the track are the Earth trains'
// (trackline.ts). Every number a default to confirm.
import type { DomeId } from './dome.ts';
import { addKept, domeHolds, takeKept, type DomeLife, type Kept } from './domelife.ts';
import { fillDomes, shareOut } from './marspipe.ts';
import { hallTrack } from './marsstation.ts';
import { eachTile, type Land } from './plots.ts';
import { SMELTER, works, type SteelWork, type Works } from './marssteel.ts';
import { LOMASK, PIPEHRAILV, PIPEVRAILH, RAILHPOWERV, RAILVPOWERH, isRail } from './tiles.ts';
import { lineLength } from './trade.ts';
import { trackLines, type RailNet } from './trackline.ts';
import { makeRound, roundAt, roundsDone, type Leg, type TrainRound, type TrainNow } from './trainround.ts';

/** The most track a base may have, and stations of its own (those at its domes: one a gate). */
export const TRACK_MAX = 200,
  STATIONS_MAX = 2;
/** What trains carry, a car of each behind the engine, in this order: what the stops on its line take or give. */
export const FREIGHT_CARGO = ['food', 'soil', 'steel'] as const;
export type FreightCargo = (typeof FREIGHT_CARGO)[number];
/** What a round brings of each, kg, all its stops together. */
export const CAR_KG: Record<FreightCargo, number> = { food: 250, soil: 5_000, steel: 2_000 };
/** The engine and its cars are this far apart (tiles, middle to middle); tiles a second; how long it stands at a stop. */
export const FREIGHT_GAP = 1.3,
  FREIGHT_SPEED = 1,
  FREIGHT_STOP_MS = 10_000;
/** A dome's food is brought up to this much of what it holds; what it grows beyond this much goes back to the base. */
export const FOOD_FILL = 0.6,
  FOOD_SPARE = 0.8;

/** A place a train stops: the middle tile of the track in a station. */
export interface FreightStop {
  /** the station's top-left tile, as its key */
  id: string;
  /** the dome it stands at, or the mine or smelter whose dock it is (`id`: that one's key); neither: the base's own */
  dome?: string;
  works?: SteelWork;
  x: number;
  y: number;
}
export interface FreightLine {
  /** the base's station first, then the domes' and the docks in the order it reaches them */
  stops: FreightStop[];
  /** the track from each to the next */
  track: number[][];
}

/** Is it the base's own station, where a line starts? */
const ownStop = (s: FreightStop): boolean => s.dome === undefined && s.works === undefined;
/** The cars of line `l`'s train: those its stops have something for. */
export const cargoOf = (l: Pick<FreightLine, 'stops'>): FreightCargo[] =>
  FREIGHT_CARGO.filter((k) => l.stops.some((s) => (k === 'food' ? s.dome !== undefined : k === 'soil' ? s.works === 'soilmine' : s.works === 'smelter')));
/** Its cars, the engine among them. */
export const freightCarsOf = (l: Pick<FreightLine, 'stops'>): number => 1 + cargoOf(l).length;
// (a hair more than its cars, so that the last is never off the end. A train at a stop has its middle on the station's, all
// of it inside: up to three cars and an engine's length)
const lengthOf = (l: FreightLine): number => (freightCarsOf(l) - 1) * FREIGHT_GAP + 1e-6;

/** The track on a base's land, through its freight stations too: track beside track is joined, but
 *  where it crosses a power line or a pipe, and in a station, there only straight on. */
export function trackNet(
  world: { W: number; H: number; get(x: number, y: number): number | undefined; readonly buildings: Parameters<typeof hallTrack>[0] },
  land: Land,
): RailNet {
  const { at } = land;
  const rail = (x: number, y: number): boolean => at(x, y) >= 0 && (isRail(world.get(x, y) ?? 0) || !!hallTrack(world.buildings, x, y));
  // (whether a tile's track goes that way: a crossing's only one way)
  const goes = (x: number, y: number, ew: boolean): boolean => {
    const hall = hallTrack(world.buildings, x, y);
    if (hall) return (hall === 'ew') === ew;
    const id = (world.get(x, y) ?? 0) & LOMASK;
    return id === RAILHPOWERV || id === PIPEVRAILH ? ew : id === RAILVPOWERH || id === PIPEHRAILV ? !ew : true;
  };
  const joined = (x: number, y: number, nx: number, ny: number): boolean => rail(x, y) && rail(nx, ny) && goes(x, y, y === ny) && goes(nx, ny, y === ny);
  const pieces = new Map<number, number>();
  eachTile(land, (x, y, piece) => {
    if (pieces.has(piece) || !rail(x, y)) return;
    const queue: [number, number][] = [[x, y]];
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
  });
  return { W: world.W, H: world.H, track: (x, y) => pieces.get(at(x, y)), joined };
}

/** The lines of a base with these stations: one from each of its own whose piece of track has none yet, to those at domes
 *  and the docks on it, each the nearest after the one before. */
export function freightLines(net: RailNet, stations: readonly FreightStop[]): FreightLine[] {
  const out: FreightLine[] = [],
    served = new Set<number>();
  for (const s of stations) {
    const piece = ownStop(s) ? net.track(s.x, s.y) : undefined;
    if (piece === undefined || served.has(piece)) continue;
    const stops: FreightStop[] = [s],
      track: number[][] = [];
    let left = stations.filter((q) => !ownStop(q) && net.track(q.x, q.y) === piece);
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
/** A line from the middle of one station to that of another, `half` longer at both ends: straight on in their halls. */
function longer(t: readonly number[], half: number): number[] {
  const n = t.length,
    d0 = Math.hypot(t[2] - t[0], t[3] - t[1]),
    d1 = Math.hypot(t[n - 2] - t[n - 4], t[n - 1] - t[n - 3]);
  return [
    t[0] - ((t[2] - t[0]) / d0) * half,
    t[1] - ((t[3] - t[1]) / d0) * half,
    ...t.slice(2, -2),
    t[n - 2] + ((t[n - 2] - t[n - 4]) / d1) * half,
    t[n - 1] + ((t[n - 1] - t[n - 3]) / d1) * half,
  ];
}
/** A stretch of the round, and whether its engine is behind, pushing. */
interface FreightLeg extends Leg<FreightStop> {
  back: boolean;
}
const roundsOf = new WeakMap<FreightLine, TrainRound<FreightStop>>();
/** The line's round: out along its stops, then straight back from the last. */
function roundOf(l: FreightLine): TrainRound<FreightStop> {
  let r = roundsOf.get(l);
  if (r) return r;
  const n = l.stops.length - 1,
    length = lengthOf(l);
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
    const pts = longer(t, length / 2);
    return { from, to, pts, d0: length, d1: lineLength(pts), back };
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

/** What `rounds` of a line's train take of its domes' food: from the base's `spare` (what it can do without) to the domes' stores, and the
 *  food they grew too much of back, up to `foodRoom` kg. */
export function haul(
  spare: Record<'food', Kept>,
  domes: readonly { id: DomeId; life: DomeLife }[],
  rounds: number,
  foodRoom: number,
): { spare: Record<'food', Kept>; domes: DomeLife[] } {
  const base = { ...spare },
    to = domes.map(({ id, life }) => ({ id, life }));
  if (rounds <= 0) return { spare: base, domes: to.map((d) => d.life) };
  base.food = fillDomes(base.food, 'food', to, CAR_KG.food * rounds, FOOD_FILL);
  const spareFood = domes.map(({ id, life }) => Math.max(0, life.stock.food.kg - domeHolds(id, 'food') * FOOD_SPARE));
  shareOut(Math.min(CAR_KG.food * rounds, Math.max(0, foodRoom)), spareFood).forEach((kg, i) => {
    const { life } = to[i],
      { left, got } = takeKept(life.stock.food, kg);
    to[i].life = { ...life, stock: { ...life.stock, food: left } };
    base.food = addKept(base.food, got);
  });
  return { spare: base, domes: to.map((d) => d.life) };
}
/** What `rounds` of a line's train move from its mines' heaps to its smelters, and of the steel they made to the base's stores,
 *  up to `steelRoom` tonnes. What there is no room for stays where it is. */
export function haulSteel(
  mines: readonly Works[],
  smelters: readonly Works[],
  rounds: number,
  steelRoom: number,
): { mines: Works[]; smelters: Works[]; steel: number } {
  const sum = (n: readonly number[]): number => n.reduce((a, v) => a + v, 0);
  const most = (k: 'soil' | 'steel'): number => (CAR_KG[k] / 1000) * Math.max(0, rounds);
  const heaps = mines.map((w) => w.soil),
    room = smelters.map((w) => Math.max(0, SMELTER.soil - w.soil)),
    made = smelters.map((w) => w.steel);
  const soil = Math.min(most('soil'), sum(heaps), sum(room)),
    steel = Math.min(most('steel'), sum(made), Math.max(0, steelRoom));
  const dug = shareOut(soil, heaps),
    fed = shareOut(soil, room),
    taken = shareOut(steel, made);
  return {
    mines: mines.map((w, i) => works(w.soil - dug[i], w.steel)),
    smelters: smelters.map((w, i) => works(w.soil + fed[i], w.steel - taken[i])),
    steel,
  };
}

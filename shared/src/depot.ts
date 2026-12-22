// The repair depot (docs/mars-rover.md, Phase 3): a city's reward for its Mars rover's survey. Its robot crews drive
// out from it after a disaster and lay again, one tile at a time and for the tile's price, the roads, rail and power
// lines it knocked down; once the rover has drilled all of its base site too, the zoned buildings that burned or fell. The
// server records what a disaster destroyed in a city with a depot and sends the crews (server/src/depots.ts); it tells
// everyone a crew's leg as it starts, and the client drives it from that and the clock (client/src/crews.ts).
import { copy } from './copy/index.ts';
import type { MarsGoalKind } from './marsground.ts';

/** The milestone the depot comes with: the city's Mars rover's survey complete (Dec 22; till then, any one of the
 *  drive's goals: DEPOT_OLD_GOALS, and cities that had it so keep it). Kept for good (PlayerRecord.marsDepot), till a
 *  fresh start. */
export const DEPOT_MILESTONE = {
  id: 'marsdepot',
  name: copy.depot.milestone.name,
} as const;
/** The goals that unlocked the depot till Dec 22 (any one): a save from before then keeps it for the cities that did
 *  one (server players.ts). */
export const DEPOT_OLD_GOALS: readonly MarsGoalKind[] = ['rim', 'river', 'shield', 'far'];
/** The goals that let its crews rebuild zones too (any one: the base site; the shallow ice, scrapped Dec 20, for the
 *  cities that did it). */
export const DEPOT_ZONES_GOALS: readonly MarsGoalKind[] = ['site', 'ice'];
/** What a city with the depot's milestone or not (`depot`) and these Mars goals done gets: the depot, and its crews
 *  rebuilding zones. */
export function depotOf(done: readonly MarsGoalKind[] | undefined, depot: boolean): { depot: boolean; zones: boolean } {
  return { depot, zones: depot && !!done?.some((k) => DEPOT_ZONES_GOALS.includes(k)) };
}

/** What a crew lays again, one layer of a tile at a time (a crossing is two), or a zone it places again (the empty
 *  zone, which grows back as any does). A road with bike lanes is laid as one, in the city's colour. */
export type RepairLay = 'road' | 'bikelane' | 'rail' | 'wire' | 'residential' | 'commercial' | 'industrial';
export const ZONE_LAYS: readonly RepairLay[] = ['residential', 'commercial', 'industrial'];
/** Which damage a crew takes first (lower first, the nearest of it): power lines, then roads and rail, then zones. */
export function repairOrder(lay: readonly RepairLay[]): number {
  if (lay.includes('wire')) return 0;
  return ZONE_LAYS.includes(lay[0]) ? 2 : 1;
}
/** How near a fire a crew doesn't work (tiles, either way): what is closer waits till it is out. */
export const CREW_FIRE_CLEAR = 3;

/** Depots a city may build. */
export const DEPOTS_MAX = 4;
/** Crews a depot has. */
export const CREWS_A_DEPOT = 2;
/** How far from its depot a crew goes (tiles, either way): a 128x128 square round it. */
export const DEPOT_REACH = 64;
/** How long a crew takes over a tile driven (ms): a little quicker on a road. */
export const CREW_ROAD_MS = 400,
  CREW_OFFROAD_MS = 900;
/** How long its work takes once there (ms), at least: it is done at the simulation's next step after. */
export const CREW_WORK_MS: Readonly<Record<'line' | 'zone', number>> = { line: 4_000, zone: 10_000 };

/** Where a crew parks at its depot, by crew: its middle, in pixels from the depot's top left (art/prototype/mars/depot.py
 *  BAYS, the middle of a crew there). */
export const DEPOT_BAYS_PX: readonly { x: number; y: number }[] = [
  { x: 17.5, y: 41.5 },
  { x: 30.5, y: 41.5 },
];
/** The same in tiles, for the depot whose footprint's top left is (x, y). */
export const bayAt = (x: number, y: number, crew: number): { x: number; y: number } => {
  const b = DEPOT_BAYS_PX[crew % DEPOT_BAYS_PX.length];
  return { x: x + b.x / 16, y: y + b.y / 16 };
};

/** One leg of a crew's drive: from where it was, tile by tile, to work at the end, or home to its bay. */
export interface CrewLeg {
  id: number;
  /** its depot's footprint top left, and its bay there */
  depot: [number, number];
  bay: number;
  /** the tiles it drives over, x, y pairs, the first where it starts (none: it stays where it is) */
  path: number[];
  /** how long each step to the next tile takes (ms), a step a pair after the first */
  ms: number[];
  /** when it started (server clock, ms) */
  at: number;
  /** how long it works at the end (ms; 0: none, it is going home) */
  work: number;
  /** it leaves its bay first, or ends in it (the bay's place, not a tile's middle) */
  out?: boolean;
  home?: boolean;
}

export interface CrewNow {
  x: number;
  y: number;
  /** east (1) or west (3): the way it faces (north and south keep the last of these) */
  dir: 1 | 3;
  /** it is working at the end of its leg */
  working: boolean;
  /** the leg is over: home, or its work done */
  done: boolean;
}
/** Where a crew on this leg is at `now` (server clock, ms): the middle of its tiles, the bay's place at a home end. */
export function crewNow(leg: CrewLeg, now: number): CrewNow {
  const n = leg.path.length / 2;
  const bay = bayAt(leg.depot[0], leg.depot[1], leg.bay);
  const pt = (i: number): { x: number; y: number } =>
    (i === 0 && leg.out) || (i === n - 1 && leg.home) ? bay : { x: leg.path[2 * i] + 0.5, y: leg.path[2 * i + 1] + 0.5 };
  let t = Math.max(0, now - leg.at);
  let dir: 1 | 3 = 1;
  for (let i = 0; i + 1 < n; i++) {
    const a = pt(i),
      b = pt(i + 1);
    if (b.x !== a.x) dir = b.x > a.x ? 1 : 3;
    const ms = leg.ms[i] ?? 0;
    if (t < ms) {
      const k = t / ms;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dir, working: false, done: false };
    }
    t -= ms;
  }
  const end = pt(Math.max(0, n - 1));
  return { ...end, dir, working: leg.work > 0 && t < leg.work, done: leg.work > 0 ? t >= leg.work : true };
}
/** How long a leg takes, its work with it (ms). */
export const crewLegMs = (leg: Pick<CrewLeg, 'ms' | 'work'>): number => leg.ms.reduce((a, b) => a + b, 0) + leg.work;

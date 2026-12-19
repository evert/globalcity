// The city's rover on the real Mars map (docs/mars-rover.md, Phase 2): its rules, and what the server tells pages of it.
// The machine is rovervm.ts's, the ground and goals marsground.ts's; the server runs it (server/src/marsrovers.ts).
// Every command to a rover (Land here, a program, Stop) reaches it a light time after it is sent; what it does is seen
// on the Earth as it happens (Dec 18: the delay is one way, the commands').
import { planetKm } from './missions.ts';
import { LEVELS, firmware } from './roveryard.ts';
import type { Dir, Kit, Op, Why } from './rovervm.ts';
import type { GoalProgress, MarsGoal, MarsGoalKind } from './marsground.ts';

/** The most instructions a rover holds (labels free). */
export const ROVER_MEMORY = 24;
/** Its battery, full (register P). */
export const ROVER_CAP = 200;
/** What its heaters take at night, an hour. */
export const HEAT_PER_H = 10;
/** The wear a bad failure does (a rock not looked for, sand, an empty battery at night); at ROVER_WORN it is lost. */
export const WEAR = { rock: 30, sand: 20, night: 25 } as const;
export const ROVER_WORN = 100;
/** What every rover can run, whatever the yard has taught: drive, turn, drill, a photo and an air sample (enough for
 *  every goal, a program at a time). The rest comes from the yard's levels. */
export const ROVER_BASE: readonly Op[] = ['FWD', 'LFT', 'RGT', 'DRL', 'PIC', 'AIR'];
/** What a rover in orbit runs: one Land, at the tile picked on the map (client marspanel.ts; the server's roverLand). */
export const ORBIT_KIT: readonly Op[] = ['LAND'];

/** A landing, from high under its parachute to the rover standing on its opened lander (ms): it is on the ground, and
 *  runs, only after. It starts as Land here reaches Mars, and is seen as it happens (client/src/marslanding.ts). */
export const ROVER_LANDING_MS = 30_000;

/** How long light takes between the Earth and Mars at `ms` (ms), one way: 3 to 22 minutes. A command takes as long. */
export const lightMs = (ms: number): number => Math.round((planetKm('mars', ms) / 299_792.458) * 1000);

/** What a city's rover can run: its base, and what its mayor's yard has unlocked. */
export function roverKit(solved: Iterable<number>): Kit {
  const k = firmware(solved);
  return { ops: new Set([...ROVER_BASE, ...k.ops]), regs: k.regs };
}
/** The yard level that unlocks each instruction the base hasn't (the first that adds it). */
export const unlockedBy = (op: Op): number => LEVELS.find((l) => l.adds.includes(op))?.id ?? 0;

/** Why a rover stopped, on top of the machine's: Stop from the Earth, a slope too steep, lost. */
export type RoverWhy = Why | 'stop' | 'steep' | 'lost';

/** Something the rover did, as the Earth sees it: an instruction (only those that do something out there, and the
 *  last one of a run), or what happened to it ('LAND', 'UP' a program arrived, 'STOP' arrived, 'END' a run ended without an instruction, 'NIGHT' the battery
 *  ran out in the dark, 'LOST'). With where it was after it, its battery, wear and registers. */
export interface RoverLogEntry {
  /** when it happened on Mars (ms epoch); `seen` is the same (seen as it happens; kept for saves and pages) */
  at: number;
  seen: number;
  op: Op | 'LAND' | 'UP' | 'STOP' | 'END' | 'NIGHT' | 'LOST';
  /** the program's line (-1: none) */
  line: number;
  x: number;
  y: number;
  dir: Dir;
  /** a b c L D P */
  regs: [number, number, number, number, number, number];
  wear: number;
  /** a reading (DRL: ice depth, cm) */
  value?: number;
  /** the run ended here, and why */
  why?: RoverWhy;
  /** wear it did */
  hurt?: number;
  /** goals it met */
  goals?: MarsGoalKind[];
  /** how long it took (ms): FWD's two minutes */
  ms: number;
}

/** What a mayor is told of their own rover (ServerMsg 'marsRover'), as the Earth sees it now. */
export interface MyMarsRover {
  /** on its way, in orbit round Mars waiting for a landing spot, on the ground, or lost (and none since) */
  stage: 'flying' | 'orbit' | 'ground' | 'lost';
  /** flying: when it gets there */
  arriveAt?: number;
  /** what it can run */
  ops: Op[];
  regs: string[];
  /** the last thing seen of it (none yet: Land here on its way, or it is still coming down) */
  last: RoverLogEntry | null;
  /** is a program running, as last seen */
  running: boolean;
  /** the program it has, as last seen */
  program: string;
  /** a program on its way to it: sent, arrives */
  uplink: { program: string; at: number; arrives: number } | null;
  /** Stop on its way */
  stop: { at: number; arrives: number } | null;
  /** Land here on its way, or the rover coming down: sent, reaches Mars (the descent starts), touchdown, and where */
  landing: { at: number; arrives: number; down: number; x: number; y: number } | null;
  /** the latest of what it did, the newest last */
  log: RoverLogEntry[];
  goals: MarsGoal[];
  progress: GoalProgress;
  /** the goals the city has done, and when (any of its rovers) */
  done: Partial<Record<MarsGoalKind, number>>;
  landedAt: number;
  light: number;
  /** a test server's: its dev buttons */
  dev?: boolean;
}
/** A rover on everyone's Mars map (ServerMsg 'marsRovers'), as the Earth sees it now. */
export interface MarsRoverInfo {
  ownerId: string;
  cityName: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  /** its last move, to draw it driving: from, starting at, for */
  from?: { x: number; y: number; at: number; ms: number };
  /** the tiles it drove over, oldest first: x, y pairs */
  tracks: number[];
  /** when its landing is over (ms): it is seen coming down for ROVER_LANDING_MS before */
  landed?: number;
}
export interface MarsWreck {
  cityName: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  /** lost when (ms) */
  at: number;
}

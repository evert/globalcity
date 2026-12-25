// The city's rover on the real Mars map (docs/mars-rover.md, Phase 2): its rules, and what the server tells pages of it.
// The machine is rovervm.ts's, the ground and goals marsground.ts's; the server runs it (server/src/marsrovers.ts).
// Every command to a rover (Land here, a program, Stop) reaches it a light time after it is sent; what it does is seen
// on the Earth as it happens (Dec 18: the delay is one way, the commands').
import { copy } from './copy/index.ts';
import { planetKm } from './missions.ts';
import { LEVELS, firmware } from './roveryard.ts';
import { ACTS, type Dir, type Kit, type Op, type Why } from './rovervm.ts';
import type { ModuleId } from './lunar.ts';
import { marsPlotKey, type GoalProgress, type MarsGoal, type MarsGoalKind } from './marsground.ts';
import { hasPlot, type PlotAt } from './plots.ts';

/** The most instructions a rover holds (labels free). */
export const ROVER_MEMORY = 10;
/** The science a city's first photo and first air samples bring (Dec 19, the user: science points; the other goals
 *  bring the repair depot, depot.ts). Half the Mars probe's, each. */
export const MARS_GOAL_SCIENCE: Partial<Record<MarsGoalKind, number>> = { photo: 100_000, air: 100_000 };
/** ...and what it holds once the city has solved each yard level (by level id; the levels open in this order). Dec 19,
 *  the user: "lets make instruction count fully dependent on the level. starting with 10 instructions". 10 is the
 *  Battery level, dropped Dec 21: its solves keep their memory. */
export const MEMORY_BY_LEVEL: Readonly<Record<number, number>> = { 12: 12, 13: 14, 3: 16, 4: 20, 5: 24, 6: 28, 14: 30, 7: 40, 8: 60, 9: 70, 10: 80, 11: 100 };
/** The instructions the city's rover holds, from the yard levels it has solved. */
export const roverMemory = (solved: Iterable<number>): number => Math.max(ROVER_MEMORY, ...[...solved].map((id) => MEMORY_BY_LEVEL[id] ?? 0));
/** At the base (Base Building on), a rover holds at least this many (Dec 22, the user: "automatically 40 steps if the
 *  user hadn't got to 40 instructions yet"). */
export const BASE_ROVER_MEMORY = 40;
/** The instructions a rover at the city's Mars base holds. */
export const baseRoverMemory = (solved: Iterable<number>): number => Math.max(BASE_ROVER_MEMORY, roverMemory(solved));
/** Its battery, full (register P): 600 Wh since Dec 20 (the user: doubled from 300). */
export const ROVER_CAP = 600;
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
/** Its heat shield lets go this long into the landing (under the parachute), and takes this long to hit the ground
 *  where it falls (marsground.ts heatShieldAt): it is on the map from then (client/src/marslanding.ts draws its fall). */
export const SHIELD_DROP_MS = 4_000,
  SHIELD_FALL_MS = 5_000;

/** A goal's name, as its row and its news give it: its crater's or valley's name when it has one. */
export function marsGoalName(g: Pick<MarsGoal, 'kind' | 'name'> | undefined, kind: MarsGoalKind = g?.kind ?? 'air'): string {
  const C = copy.marsRover;
  if (g?.name && g.kind === 'rim') return C.named.rim(g.name);
  if (g?.name && g.kind === 'river') return C.named.river(g.name);
  return C.goals[kind];
}

/** How long light takes between the Earth and Mars at `ms` (ms), one way: 3 to 22 minutes. A command takes as long. */
export const lightMs = (ms: number): number => Math.round((planetKm('mars', ms) / 299_792.458) * 1000);

/** The clean-up: break a rock, fill sand (everyone's ground). Every machine of a city has it once the city's first cargo
 *  is down (marsbase.ts machineKit), or once its mayor has solved the yard's level that teaches it (B3; Dec 21). */
export const CLEAN_OPS: readonly Op[] = ['SMASH', 'FILL'];
/** What a city's survey rover can run: its base, and what its mayor's yard has unlocked (but the arm, which its base
 *  rovers have in place of the sensors: marsbase.ts machineKit). The clean-up once the base level teaching it is solved, before any base. */
export function roverKit(solved: Iterable<number>): Kit {
  const ids = new Set(solved);
  const k = firmware(ids);
  const ops = new Set([...ROVER_BASE, ...k.ops].filter((o) => !ACTS.includes(o)));
  for (const l of LEVELS) if (l.base && ids.has(l.id)) for (const o of l.adds) if (CLEAN_OPS.includes(o)) ops.add(o);
  return { ops, regs: k.regs };
}
/** The yard level that unlocks each instruction the base hasn't (the first that adds it). */
export const unlockedBy = (op: Op): number => LEVELS.find((l) => l.adds.includes(op))?.id ?? 0;

/** Why a rover stopped, on top of the machine's: Stop from the Earth, a slope too steep, lost. */
export type RoverWhy = Why | 'stop' | 'steep' | 'lost' | 'crushed';

/** Something the rover did, as the Earth sees it: an instruction (only those that do something out there, and the
 *  last one of a run), or what happened to it ('LAND', 'UP' a program arrived, 'STOP' arrived, 'DONE' a run ended without an instruction (an End is the instruction), 'CHARGE' too little
 *  battery for its line: it waits there, charging, and goes on, 'NIGHT' the battery
 *  ran out in the dark, 'LOST'). With where it was after it, its battery, wear and registers. */
export interface RoverLogEntry {
  /** when it happened on Mars (ms epoch); `seen` is the same (seen as it happens; kept for saves and pages) */
  at: number;
  seen: number;
  op: Op | 'LAND' | 'UP' | 'STOP' | 'DONE' | 'CHARGE' | 'NIGHT' | 'LOST' | 'PARK' | 'JOIN';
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
  /** AIR: what it read: pressure (Pa), temperature (°C), dust (optical depth) */
  air?: [number, number, number];
  /** AIR: the sample didn't count for the air goal, too close to one that did */
  close?: true;
  /** how long it took (ms): FWD's 1.2 seconds */
  ms: number;
  /** a base rover's GRAB or DROP: what it picked up or set down (marsbase.ts) */
  item?: ModuleId;
}

/** What a mayor is told of their own rover (ServerMsg 'marsRover'), as the Earth sees it now. */
export interface MyMarsRover {
  /** on its way, in orbit round Mars waiting for a landing spot, on the ground, parked (its survey done) or lost (and
   *  none since) */
  stage: 'flying' | 'orbit' | 'ground' | 'parked' | 'lost';
  /** flying: when it gets there */
  arriveAt?: number;
  /** what it can run, and how many instructions it holds (roverMemory) */
  ops: Op[];
  regs: string[];
  memory: number;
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
  /** the goals this rover has done, and when */
  done: Partial<Record<MarsGoalKind, number>>;
  /** the city's survey reports, a landing each, the newest first (this rover's among them) */
  reports: SurveyReport[];
  /** the report whose base site is the city's claimed one (MarsSite), if any */
  claim?: string;
  landedAt: number;
  light: number;
  /** a test server's: its dev buttons */
  dev?: boolean;
  /** in orbit, to go on with the survey of the rover lost before it: its goals and what was done of them (goals,
   *  done, progress), and it comes down on any clear tile (marsground dropWhy), no base site of its own */
  resume?: boolean;
  /** one of the city's base rovers (marsbase.ts), not its survey rover: which, its number and what its arm holds */
  machine?: { id: string; n: number; carry?: ModuleId };
  /** its survey done, it joined the city's base (marsbase.ts): one of the base's machines now */
  joined?: boolean;
}
/** Where a city's newest rover is, as the Earth sees it (the Mars stats): on its way, in orbit, coming down (from
 *  Land here sent), at work, parked (its survey complete), lost. */
export type MarsRoverStage = 'flying' | 'orbit' | 'landing' | 'working' | 'parked' | 'lost';
/** A city with a rover on Mars, or one on its way (ServerMsg 'marsStats'): its newest rover's stage, the Mars goals
 *  the city has done, the base sites its rovers drilled (of the reports it keeps). */
export interface MarsCityInfo {
  ownerId: string;
  cityName: string;
  mayor: string;
  color: string;
  rover: MarsRoverStage;
  goals: number;
  sites: number;
  /** its Mars base, once it has one: its machines at work and its crew on Mars */
  base?: { machines: number; crew: number };
}
/** A rover on everyone's Mars map (ServerMsg 'marsRovers'), as the Earth sees it now. */
export interface MarsRoverInfo {
  ownerId: string;
  cityName: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  /** its latest steps, oldest first, while it is (or was a moment ago) busy: to draw it driving a moment behind
   *  (client marsmap.ts). The first only where it stood. */
  path?: RoverStep[];
  /** the tiles it drove over, oldest first: x, y pairs */
  tracks: number[];
  /** when its landing is over (ms): it is seen coming down for ROVER_LANDING_MS before */
  landed?: number;
  /** its survey done (when): parked there for good, drawn as a rover with its tracks */
  parked?: number;
  /** coming down: where its heat shield falls */
  shield?: { x: number; y: number };
  /** a base rover (marsbase.ts): its id, and what its arm holds */
  mid?: string;
  carry?: ModuleId;
}
/** A landing's heat shield where it fell, on everyone's map (kept as wrecks are): it hit the ground when (ms). */
export interface MarsShield {
  x: number;
  y: number;
  at: number;
}
/** A step of a rover (a log entry): what it was, its pose after it, its start and how long it took (ms). */
export interface RoverStep {
  op: RoverLogEntry['op'];
  x: number;
  y: number;
  dir: Dir;
  at: number;
  ms: number;
}
/** A rover parked for good, its survey done (kept as wrecks are). */
export interface MarsParked {
  ownerId: string;
  cityName: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  /** parked when (ms) */
  at: number;
  /** the tiles it drove over: x, y pairs */
  tracks: number[];
}
/** An air sample: when, pressure (Pa), temperature (°C), dust (optical depth). */
export interface AirSample {
  at: number;
  pa: number;
  c: number;
  dust: number;
}
/** What a rover's survey of its landing site found, facts only (server marsrovers.ts; shown in its panel). One a
 *  landing, kept by the city: Phase 3 lets the city claim a surveyed site (`site`) as its Mars base's. */
export interface SurveyReport {
  /** the rover's */
  id: string;
  /** the landing site, and its latitude (degrees, north +) */
  x: number;
  y: number;
  lat: number;
  landedAt: number;
  /** the survey over: when, and how (all goals done, or the rover lost) */
  endAt?: number;
  done?: boolean;
  lost?: boolean;
  /** its goals done, and when */
  goals: Partial<Record<MarsGoalKind, number>>;
  /** the shallowest ice it drilled (cm), and where */
  ice?: { cm: number; x: number; y: number };
  /** the base site, all drilled: where, and the ice under it on average (cm) */
  site?: { x: number; y: number; w: number; h: number; iceCm: number };
  /** the rocks and sand of the area surveyed (% of its tiles) */
  rock: number;
  sand: number;
  /** the photo of the hill: when, and how much higher the hill is than where it was taken (m) */
  photo?: { at: number; hillM: number };
  /** the photo from a crater's rim: its name (if it has one), how much higher the rim is than its floor (m) */
  rim?: { name?: string; depthM: number };
  /** the drill at the end of an old riverbed: its name (if it has one), the ice there (cm) */
  river?: { name?: string; iceCm: number };
  /** the photo of the heat shield: how far it fell from the landing site (km) */
  shield?: { km: number };
  /** the air samples that counted for its goal, the first first (at most AIR_SAMPLES) */
  air: AirSample[];
  /** the sun: hours of daylight over the last sol at the site, the longest night the rover saw (h) */
  dayH?: number;
  nightH?: number;
}
export interface MarsWreck {
  cityName: string;
  color: string;
  x: number;
  y: number;
  dir: Dir;
  /** lost when (ms) */
  at: number;
  /** a base's cargo lander that crashed, on the 3x3 from (x, y) (not a rover) */
  lander?: true;
}

// --- the claimed base site (Phase 3) ------------------------------------------------------------------------------------

/** A city's claimed base site on Mars (docs/mars-rover.md, Phase 3): the base site one of its rovers drilled (5x5; 4x4 before Dec 22), where
 *  its Mars base goes (docs/mars-colony.md). On everyone's Mars map. One a city; moved to another site it surveyed
 *  till a base stands on it. */
export interface MarsSite {
  ownerId: string;
  cityName: string;
  color: string;
  /** its top-left tile and size (the base site's) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** its plot when not the one its middle is in (marsground marsPlotKey) */
  plot?: [number, number];
  /** its base's plots after that one (plots.ts) */
  plots?: PlotAt[];
  /** its base's landing pad stands on it (Dec 22): the site's square no longer drawn */
  zone?: true;
}
/** The city whose Mars plot (cx, cy) is: its claimed site's, or one more of its base's. */
export const plotOwner = (sites: readonly MarsSite[], cx: number, cy: number): MarsSite | undefined =>
  sites.find((o) => marsPlotKey(o) === `${cx},${cy}` || (!!o.plots && hasPlot(o.plots, cx, cy)));
/** Another city's plot a site at (x, y, w, h) is in (marsground marsPlotKey: a city's first plot is
 *  the one its site is in, Dec 20): that city, if any. */
export function claimClash(sites: readonly MarsSite[], ownerId: string, s: { x: number; y: number; w: number; h: number }): MarsSite | undefined {
  const [cx, cy] = marsPlotKey(s).split(',').map(Number);
  return plotOwner(
    sites.filter((o) => o.ownerId !== ownerId),
    cx,
    cy,
  );
}

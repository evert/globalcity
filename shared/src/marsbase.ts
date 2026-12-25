// The Mars base (docs/mars-colony.md, stage 3; docs/base-engine.md): the Moon's base engine (lunar.ts, lunarlife.ts,
// server basecore.ts) on Mars (baseworld.ts MARS_BASE), with what is Mars's own. Once a city's rover survey is complete,
// its cargo rockets (missions.ts `marscargo`) wait in orbit till the mayor sends Land, a light time away; what they bring
// comes off round the lander: rovers drive off, modules stay packed as crates (lunar.ts crateKind), cable and
// supplies go to the stock. Rovers set the modules up with their arm (GRAB, DROP) and lay cable (CABLE), programmed as
// the survey rover is and with the same light delay; once the first cargo is down every machine can break rocks and fill sand (SMASH, FILL).
// Once the tanks hold the fuel to fly a crew home and a powered habitat has room, the crew rocket (`marscrew`) unlocks;
// with crew there, the mayor builds by click as on the Moon, with no delay. The rules here are pure: the server runs
// them (server/src/marsbase.ts), pages show them.
import type { Kit, Op } from './rovervm.ts';
import { MARS_W, marsPlotKey, offMap, wrapX } from './marsground.ts';
import { CHUNK } from './constants.ts';
import { CLEAN_OPS, roverKit } from './marsrover.ts';
import { defOf, type StationSide, type Manifest, type ModuleId, type MoonBaseInfo, type MyMoonBase } from './lunar.ts';
import { MARS_BASE } from './baseworld.ts';
import { settled } from './lunarlife.ts';
import { ROOMS, isRoomId, type DomeId, type DomeRoom } from './dome.ts';
import type { DomeInfo } from './domebase.ts';
import type { FreightLine } from './marsfreight.ts';
import { stationSize } from './marsstation.ts';
import type { MeteoriteId, SteelWork } from './marssteel.ts';
import { isLineId, type ShopItem } from './workshop.ts';

// --- bounds (the server runs for months; a dozen cities) ---------------------------------------------------------------

/** Machines a base may have working (rovers, on the ground or on their way). */
export const MACHINES_MAX = 8;
/** Cargo rockets on their way or in orbit at once. */
export const CARGO_FLYING_MAX = 3;
/** Tiles a city may clear (rocks broken, sand filled), and all cities' kept at most (shared: everyone's ground, Dec 20). */
export const CLEARED_MAX = 600;
export const CLEARED_ALL_MAX = 6_000;
/** Lost machines kept where they stopped. */
export const BASE_WRECKS_MAX = 8;
/** Blueprints a base may have waiting to be built. */
export const PLANS_MAX = 24;

// --- blueprints (Dec 21, the user: "the user places a shadow building and then use the robot to complete the task") ---

/** A blueprint: a module the mayor has placed as a ghost on the plot, at any time, for a rover to build. A rover
 *  carrying a crate of it that sets it down (DROP) facing any of its tiles builds it there, and the blueprint is used
 *  up. Machines drive over it; nothing else may stand on it. `shop`: an outline for the base's workshop to build there
 *  (or a tile of power cable, track or pipe, or a room on the floor of a dome), in their order; `done`: started, its materials taken: the tonnes of it made. */
export interface MarsPlan extends ShopItem {
  shop?: true;
  /** its footprint's top-left tile */
  x: number;
  y: number;
  /** a freight station's: the gate of a dome it goes at (none: the base's) */
  side?: StationSide;
}
/** A blueprint's footprint. */
export function planRect(p: MarsPlan): { x: number; y: number; w: number; h: number } {
  const d = isLineId(p.id) ? { w: 1, h: 1 } : isRoomId(p.id) ? ROOMS[p.id] : p.side ? stationSize(p.side) : defOf(p.id, MARS_BASE);
  return { x: p.x, y: p.y, w: d.w, h: d.h };
}
/** The outlines among blueprints, in the workshop's order. */
export const shopPlans = <P extends MarsPlan>(plans: readonly P[] | undefined): P[] => plans?.filter((p) => p.shop) ?? [];
/** ... as its panel lists them: a line of power cable, track or pipe, tiles drawn one after the other side by side, together. */
export function shopRows(plans: readonly MarsPlan[] | undefined): MarsPlan[][] {
  const rows: MarsPlan[][] = [];
  for (const p of shopPlans(plans)) {
    const last = rows[rows.length - 1]?.at(-1);
    const dx = last ? Math.abs(wrapX(p.x) - wrapX(last.x)) : 0;
    if (isLineId(p.id) && last?.id === p.id && Math.min(dx, MARS_W - dx) + Math.abs(p.y - last.y) === 1) rows[rows.length - 1].push(p);
    else rows.push([p]);
  }
  return rows;
}
/** The blueprint over tile (x, y), if any (the map wraps east-west). */
export function planAt<P extends MarsPlan>(plans: readonly P[] | undefined, x: number, y: number): P | undefined {
  const tx = wrapX(x);
  return plans?.find((p) => {
    const r = planRect(p);
    return y >= r.y && y < r.y + r.h && wrapX(tx - r.x) < r.w;
  });
}

export interface SiteBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** its plot when not the one its middle is in (a claim from before plots that shared one: marsrovers.ts) */
  plot?: [number, number];
}
/** The middle tile of a site. */
export const siteMid = (s: SiteBox): { x: number; y: number } => ({ x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });
/** How far tile (x, y) is from a site's middle (tiles, the larger way; x wrapping). */
export function fromSite(s: SiteBox, x: number, y: number): number {
  const m = siteMid(s);
  let dx = Math.abs(wrapX(x) - wrapX(m.x));
  dx = Math.min(dx, MARS_W - dx);
  return Math.max(dx, Math.abs(y - m.y));
}
/** A city's first Mars plot: the CHUNK x CHUNK plot (Earth's and the Moon's grid) its claimed site's middle is in
 *  (Dec 20). Landers land, modules are set down and cable laid in it; rocks are broken and sand filled anywhere. */
export function plotOf(s: SiteBox): { cx: number; cy: number; x: number; y: number; w: number; h: number } {
  const [cx, cy] = marsPlotKey(s).split(',').map(Number);
  return { cx, cy, x: cx * CHUNK, y: cy * CHUNK, w: CHUNK, h: CHUNK };
}
export const inBase = (s: SiteBox, x: number, y: number): boolean => {
  if (offMap(y)) return false;
  const p = plotOf(s);
  return Math.floor(wrapX(x) / CHUNK) === p.cx && Math.floor(y / CHUNK) === p.cy;
};
/** A tile's key (x wrapped). */
export const tileKey = (x: number, y: number): number => y * MARS_W + wrapX(x);
export const keyX = (k: number): number => k % MARS_W;
export const keyY = (k: number): number => Math.floor(k / MARS_W);

// --- the machines' kits -----------------------------------------------------------------------------------------------------

/** A base rover's arm: what it has in place of the survey rover's drill, camera and air sampler (Dec 21: one machine
 *  kind, the rover, with the arm and no sensors). */
export const ARM_OPS: readonly Op[] = ['GRAB', 'DROP', 'CABLE'];
export const SENSOR_OPS: readonly Op[] = ['DRL', 'PIC', 'AIR'];
export { CLEAN_OPS };
/** What a base rover can run: the survey rover's kit from the yard levels solved (roverKit: the clean-up too, once its
 *  level is solved), its arm for the sensors, and the clean-up once the city's first cargo is down (`clean`). Its
 *  battery is the survey rover's (marsrover.ts ROVER_CAP). */
export function machineKit(solved: Iterable<number>, clean: boolean): Kit {
  const k = roverKit(solved);
  const ops = new Set(k.ops);
  for (const o of SENSOR_OPS) ops.delete(o);
  for (const o of ARM_OPS) ops.add(o);
  if (clean) for (const o of CLEAN_OPS) ops.add(o);
  return { ops, regs: k.regs };
}
/** A machine on or by a powered grid charges this much every ten minutes. */
export const GRID_CHARGE_WH = 60;

// --- what the pages are told -----------------------------------------------------------------------------------------------

/** A city's base on everyone's Mars map (ServerMsg 'marsBases'): the Moon's (its modules stand in the Mars world's
 *  tiles) and its site, its cargo landers parked on pads and those coming down. */
export interface MarsBaseInfo extends MoonBaseInfo {
  site: SiteBox;
  /** of `parked`, the cargo landers (the rest: crew landers) */
  parkedCargo?: { x: number; y: number }[];
  /** landers on their way down: where (their top-left tile), and touchdown (ms; seen coming down for
   *  CARGO_LANDING_MS before) */
  coming?: { x: number; y: number; down: number; crew?: true }[];
  /** landers lifting off: where they stood (their top-left tile), and liftoff (ms; seen for LANDER_UP_MS after) */
  leaving?: { x: number; y: number; up: number; crew?: true }[];
  /** its domes (their top-left tile) and the rooms in them */
  domes?: DomeSeen[];
  /** its freight trains' lines (marsfreight.ts freightAt says where each is) */
  freight?: FreightLine[];
  /** the iron meteorite it can have (marssteel.ts), while it lies on the ground */
  meteorite?: { x: number; y: number };
  /** the workshop melting it now (its top-left tile) */
  melts?: { x: number; y: number };
}
/** What a base rover's arm holds: a module, packed, or the meteorite. */
export type ArmLoad = ModuleId | MeteoriteId;
/** A soil mine or smelter of my base, for its panel. */
export interface WorksInfo {
  id: SteelWork;
  /** its top-left tile */
  x: number;
  y: number;
  /** what it holds, tonnes */
  soil: number;
  steel: number;
  /** its trains: no track to a base station; that one stands still (off or no power); (a mine) no smelter on the line; they come */
  train: 'track' | 'off' | 'smelter' | 'runs';
}
export interface DomeSeen {
  x: number;
  y: number;
  id: DomeId;
  rooms: DomeRoom[];
}
/** Of my base's crew, those who live in its domes (lunarlife.ts settled). */
export const domeHomes = (b: Pick<MyMarsBase, 'domeLife'> | null | undefined): number => settled(b?.domeLife ?? []);
/** A lander's way down, from Land reaching Mars to touchdown. */
export const CARGO_LANDING_MS = 30_000;
/** A lander lifting off, seen from its engines lighting till it's gone from sight. */
export const LANDER_UP_MS = 14_000;
/** A cargo rocket of mine (MyMarsBase): on its way, in orbit waiting for Land, coming down (Land sent: it reaches Mars
 *  `arrives`, is down `down`), and what it carries. */
export interface MyCargo {
  id: string;
  /** a crew rocket's: the crew aboard */
  crew?: number;
  stage: 'flying' | 'orbit' | 'landing';
  /** a landing pad is its own (taken at liftoff): it lands there by itself once at Mars */
  pad?: true;
  /** as things stand it finds no free landing pad, and may crash (MARS_BASE bareCrashOdds) */
  bare?: true;
  arriveAt: number;
  manifest: Manifest;
  landing: { at: number; arrives: number; down: number; x: number; y: number } | null;
}
/** My base, as the Earth sees it (ServerMsg 'marsBase'): the Moon's (its stock, its life) and Mars's own. */
export interface MyMarsBase extends Omit<MyMoonBase, keyof MarsBaseInfo>, MarsBaseInfo {
  /** its domes' life support */
  domeLife?: DomeInfo[];
  /** its air plants (their top-left tile): their air, kg, and what each holds; made a day now; the domes a pipe takes it to */
  air?: { x: number; y: number; kg: number; holds: number; made: number; domes: number }[];
  /** its soil mines and smelters */
  works?: WorksInfo[];
  /** the meteorite in its workshop: how much of the melting is done, 0..1 */
  melting?: number;
  /** the clean-up (SMASH, FILL) open: the first cargo is down */
  clean: boolean;
  /** plots it may claim now */
  plotsLeft?: number;
  /** a rocket packed now would find no free landing pad at Mars, and may crash (MARS_BASE bareCrashOdds) */
  nextBare?: true;
  cargo: MyCargo[];
  /** its machines (ids), each as a rover's panel shows it: 'marsMachine' messages carry each */
  machines: MachineSummary[];
  /** crew on their way home: how many, home when */
  home: { n: number; at: number }[];
  /** crew on their way there */
  crewComing: number;
  /** a command's way there now (ms): the light time, none while crew are there */
  delay: number;
  /** its blueprints, waiting to be built (its own mayor's only: no one else sees them) */
  plans?: MarsPlan[];
  /** a test server's workshops build this many times faster (SHOP_SPEED) */
  shopSpeed?: number;
}
/** A machine in my base's list: what to pick it by. */
export interface MachineSummary {
  id: string;
  /** its number among its city's ("Rover 2") */
  n: number;
  x: number;
  y: number;
  P: number;
  wear: number;
  lost: boolean;
  running: boolean;
  /** what its arm holds */
  carry?: ArmLoad;
}

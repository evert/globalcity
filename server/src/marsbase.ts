// The cities' Mars bases (docs/mars-colony.md, stage 3; docs/base-engine.md): the Moon's base engine (basecore.ts) on
// Mars (baseworld.ts MARS_BASE). A base stands in the Mars world's tiles as a Moon base stands in the Moon's: its modules
// are custom buildings, its power lines wire tiles, its first plot the CHUNK x CHUNK plot its claimed site is in, with more
// claimed beside it as its people grow in number (claimPlot). Once a city's
// rover survey is complete (marsrovers.ts; its Base Building rockets once the site is claimed: missions.ts), its cargo
// rockets (launches.ts `marscargo`) wait in orbit till the mayor sends
// Land, which reaches Mars a light time later, on a free landing pad (or, with none, on the bare ground). The drilled
// site becomes the base's first pad as the base starts (zoneUp): a rocket that takes a free pad at liftoff lands on it
// by itself.
// What a lander brings comes off round it: rovers drive off, modules stay packed as crates (moon_crate_<id>, the
// base's cargo), cable and supplies go to the stock. Each rover runs its own program on the rover's machine (rovervm.ts),
// sent with the light delay: with its arm it picks crates up and sets the modules up (GRAB, DROP, by the same rules as
// a click) and lays cable (CABLE); a rover that grabs an empty cargo lander scraps it into a storage tank, freeing its
// pad; once the first cargo is down (or the yard's B3 solved: the survey rover too, before any base) every machine can
// break rocks and fill sand anywhere (SMASH, FILL: everyone's ground). With no crew the base runs on (no standby on Mars): the ice mine digs, the fuel plant fills the tanks with
// methane and oxygen. Once they hold the fuel to fly a crew home and a powered habitat has room, the crew rocket
// (`marscrew`) unlocks. With crew there the mayor builds by click as on the Moon, and commands go with no delay; down to
// MARS_BASE.evac days of a supply, the crew flies home a lander at a time, as far as the fuel goes. Kept in
// marsbase.json; bounded: machines, cargo rockets, cleared tiles, wrecks a city; logs, tracks and programs a machine.
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  type CargoId,
  AHEAD,
  CARGO_FLYING_MAX,
  CARGO_LANDING_MS,
  LANDER_UP_MS,
  BASE_WRECKS_MAX,
  CHUNK,
  eachTile,
  hasPlot,
  marsPlotsMax,
  onPlots,
  plotsBeside,
  plotsOf,
  type PlotAt,
  MARS_H,
  MARS_W,
  CLEARED_MAX,
  CLEARED_ALL_MAX,
  CONDBIT,
  DIRT,
  DX,
  DY,
  GRID_CHARGE_WH,
  HEAT_PER_H,
  MACHINES_MAX,
  MARS_BASE,
  launchPlace,
  MARS_CREW_LANDER_KIND,
  MARS_PEOPLE,
  marsModuleLock,
  marsPeopleSteps,
  crewSupplies,
  MARS_STEPS,
  MINE,
  PLANS_MAX,
  TOOLS,
  ROVER_CAP,
  ROVER_WORN,
  SENSORS,
  SPEC,
  WEAR,
  addManifest,
  applyBuildRules,
  boot,
  checkManifest,
  clearFootprint,
  copy,
  crateKind,
  crateOfKind,
  footprintOrigin,
  fromSite,
  groundAt,
  halt,
  iceAt,
  inBase,
  keyX,
  keyY,
  lifeFlows,
  lightMs,
  machineKit,
  moduleOfKind,
  moduleTool,
  noProgress,
  noStocks,
  offMap,
  oldMachines,
  manifestFromUnits,
  OLD_MARS_SUPPLY_UNIT_KG,
  SUPPLY_IDS,
  onPad,
  parse,
  planAt,
  planRect,
  plotOf,
  programText,
  baseRoverMemory,
  siteMid,
  SHOP_CABLE_MAX,
  isShopId,
  shopBack,
  addGood,
  shopNeeds,
  shopPlans,
  shopTake,
  shopTonnes,
  size,
  steep,
  step,
  stockOf,
  sunAt,
  sunPower,
  tileKey,
  wrapX,
  type BuildOpts,
  type BuildResult,
  type BuildWorld,
  type Dir,
  type Ground,
  type Heights,
  type LifeResult,
  type Machine,
  type MachineSummary,
  type Manifest,
  type MarsBaseInfo,
  type MarsPlan,
  type MarsRoverInfo,
  type MarsWreck,
  type ModuleId,
  type MyCargo,
  type MyMarsBase,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverLogEntry,
  type RoverStep,
  type ShopId,
  type SiteBox,
  type ToolId,
  type Why,
  forecastLife,
  AIR_PLANT,
  CREW_FOOD_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_WATER_KG_DAY,
  DOMES,
  DOMES_MAX,
  HABITAT_ROOM,
  LIFE_STEP_MS,
  LOMASK,
  MATERIAL_IDS,
  STATIONS_MAX,
  TRACK_MAX,
  addKept,
  airMade,
  cantRoom,
  cleanDome,
  domeBeds,
  domeFed,
  domeInfo,
  domeJobs,
  domePeople,
  domeRoom,
  domeWorkers,
  domesStep,
  fitPeople,
  freightLines,
  gateAt,
  gateStation,
  isStationKind,
  stationDome,
  stationKind,
  stationSide,
  stationStop,
  type FreightStop,
  type StationSide,
  freightRounds,
  haul,
  homeOxygen,
  isDomeId,
  isLineId,
  isModuleId,
  isRail,
  isRoomId,
  isSustained,
  kept,
  newDome,
  roomAt,
  roomOfTool,
  roomSpot,
  roomsKw,
  trackNet,
  LINE_TOOL,
  METEORITE,
  STEEL_MILESTONE,
  cleanWorks,
  dig,
  DOCKS,
  haulSteel,
  ironShare,
  isSteelWork,
  meteoriteSpot,
  reachable,
  smelt,
  takeKept,
  works,
  worksWait,
  isDirt,
  type ArmLoad,
  type SteelWork,
  type Works,
  type WorksInfo,
  PIPE_MAX,
  allKept,
  fillDomes,
  isPipe,
  lineOfTool,
  pipePieces,
  pipedTo,
  type BaseDome,
  type DomeRoom,
  type DomeInfo,
  type PipePiece,
  type FreightLine,
  type Kept,
  type LifeBase,
  type LifeFlows,
  type RoomId,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import type { PlayerRecord } from './players.ts';
import type { World } from './world.ts';
import { log, warn } from './util.ts';
import { BaseCore, gridFloor, key, type BaseHooks, type BaseSays, type CoreRec, type LanderRec, type OutLander, type Rect, type Placed } from './basecore.ts';

/** Days of its crew's water, oxygen and food a base keeps back from the domes: a day over what sends them home. */
const DOME_SPARE_DAYS = MARS_BASE.evac!.days + 1;
const MIN = 60_000,
  H = 3_600_000;
/** A step of the base's life, hours. */
const STEP_H = LIFE_STEP_MS / H;
/** The machines' batteries go by steps this long. */
export const BASE_STEP_MS = 10 * MIN;
/** Pages hear of a landing this long before it starts (the tick is a few seconds). */
export const LANDING_LEAD_MS = 10_000;
/** A machine's log, tracks (tiles) and power readings kept; its log sent to its panel. */
export const MACHINE_LOG_MAX = 120,
  MACHINE_TRACKS_MAX = 200,
  MACHINE_LOG_SENT = 30;
/** A machine's steps sent for the map (as a rover's: marsrovers.ts PATH_MS, PATH_MAX). */
const PATH_MS = 4_000,
  PATH_MAX = 10;
/** The battery empty at night hurts at most once a night. */
const NIGHT_GAP_MS = 12 * H;
const SAVE_MS = 30_000;
/** At most this many instructions a machine runs in one go. */
const STEPS_A_TICK = 5_000;
/** A crew rocket's flight, when its own isn't known (a dev crew). */
const TRIP_MS = 30 * 24 * H;
/** Crews on their way home kept (the oldest let go). */
const HOME_MAX = 20;
/** How far from the spot picked a bare lander may come down (tiles). */
const LAND_NEAR = 4;
/** Landers lifting off a base keeps to show at once. */
const LEAVING_MAX = 8;
/** How far off a landing pad being made a rover on it looks for a free tile (tiles); a tile of that drive (ms). */
const OFF_R = 6;
export const DRIVE_MS = SPEC.FWD.secs * 1000;
/** A tile of a rover's short drive: where it is after it, facing the way it went. */
export interface Step {
  x: number;
  y: number;
  dir: Dir;
}

interface Mach {
  id: string;
  /** its number among its city's ("Rover 2"; none twice) */
  n: number;
  m: Machine;
  program: string;
  running: boolean;
  busyUntil: number;
  /** too little battery for its line: the Wh it waits for */
  need?: number;
  clock: number;
  frac: number;
  wear: number;
  lost: boolean;
  look: string | null;
  nightAt: number;
  uplink: { program: string; at: number; arrives: number } | null;
  stop: { at: number; arrives: number } | null;
  log: RoverLogEntry[];
  programs: { seen: number; text: string }[];
  /** tiles driven over: x, y, at */
  tracks: number[];
  /** what its arm holds: a module, packed, or the base's meteorite */
  carry?: ArmLoad;
  /** on the ground since (it came off its lander) */
  landedAt: number;
}
/** A rocket of the city's to Mars: what it carries, the pad it took at liftoff (it lands there by itself, as the Moon's
 *  do), and its landing once sent (onto the pad `pad`, or bare: `bare` a later one, which may crash). */
interface Cargo {
  manifest: Manifest;
  /** a crew rocket's: the crew aboard, and its flight's length (the way home takes as long) */
  crew?: number;
  trip?: number;
  /** the starter load it carries (MARS_BASE.kits, by number) */
  load?: number;
  pad?: string;
  land?: { x: number; y: number; at: number; arrives: number; down: number; pad?: string; bare?: true };
}
/** A base's iron meteorite (marssteel.ts): on the ground, in a rover's arm, in the workshop (`hours` of the melting done),
 *  or steel by now. */
type Meteorite = { at: 'ground'; x: number; y: number } | { at: 'rover' } | { at: 'shop'; hours: number } | { at: 'made' };
/** A Mars base: the Moon's record (basecore.ts) and Mars's own. */
export interface MarsRec extends CoreRec {
  site: SiteBox;
  machines: Mach[];
  /** its machines lost where they stopped, and its cargo landers crashed (`lander`: on the 3x3 from (x, y)) */
  wrecks: { x: number; y: number; dir: Dir; at: number; lander?: true }[];
  /** landers lifting off (their top-left tile; when), each for LANDER_UP_MS */
  leaving?: { x: number; y: number; at: number; cargo?: true }[];
  /** the first cargo is down: SMASH and FILL open */
  clean: boolean;
  /** rockets of its, by flight id */
  cargo: Record<string, Cargo>;
  /** when the map was last told of its landings */
  told: number;
  /** crews on their way home; the last crew rocket's flight (ms: the way home takes as long) */
  home: { n: number; at: number; flight?: string }[];
  trip: number;
  /** it could first take a crew: its city has the Mars base milestone (marsmilestone.ts), told once */
  ready?: true;
  /** the steps before it (marsmilestone.ts MARS_STEPS) it reached, told once each: how many */
  steps?: number;
  /** the people of the last step of the population ladder (marsmilestone.ts MARS_PEOPLE) it reached, told once each */
  people?: number;
  /** its drilled site made a landing pad (Dec 22), once: the pad's key, or null (none fitted). None yet: a base saved
   *  before, or its site not drilled yet (zoneUp) */
  zone?: string | null;
  /** the starter loads (MARS_BASE.kits, by number) sent. None yet: a base saved
   *  before Dec 23 (oldLoads) */
  loads?: number[];
  /** its domes (domebase.ts), by their module's key */
  domes?: Record<string, BaseDome>;
  /** one has lived on what Mars makes for SUSTAINED_SOLS: its city has that milestone */
  sustained?: true;
  /** its air plants' air, by their module's key */
  airs?: Record<string, Kept>;
  /** ... all of theirs together, as a save from before pipes (Dec 24) had it: shared out as it goes on (plantAir) */
  air?: Kept;
  /** what its soil mines and smelters hold, by their module's key */
  works?: Record<string, Works>;
  /** its iron meteorite; null: there is no place for one. None yet: a base saved before (tick) */
  meteorite?: Meteorite | null;
  /** of its stocks, what came from the Earth, kg: what Mars makes is used first (domelife.ts Kept) */
  earth?: Partial<Record<'water' | 'oxygen' | 'food', number>>;
}
interface SaveFile {
  /** 7 since a greenhouse is 2x2 and rooms have spots (Dec 24; before, 4x2, anywhere on the floor);
   *  4 since a new storage tank holds nothing till its mayor picks (Dec 22; before, one with none picked held water);
   *  3 since supplies are goods, by the kg (Dec 22); 2: by the 1 t unit (OLD_MARS_SUPPLY_UNIT_KG) */
  v: 2 | 3 | 4 | 5 | 6 | 7;
  bases: MarsRec[];
  /** the tiles cleared, and by whom (tile key, mayor id) */
  cleared: [number, string][];
}

const poseKey = (m: Machine): string => `${m.pose.x},${m.pose.y},${m.pose.dir}`;
/** Is manifest m just `load`? */
export const sameLoad = (m: Manifest, load: Manifest): boolean =>
  ([...Object.keys(m), ...Object.keys(load)] as CargoId[]).every((id) => (m[id] ?? 0) === (load[id] ?? 0));

/** Is wreck w on (x, y)? A machine's on its tile, a crashed lander's on its 3x3. */
const wreckOn = (w: { x: number; y: number; lander?: true }, x: number, y: number): boolean =>
  w.lander ? wrapX(x - w.x) < 3 && y >= w.y && y < w.y + 3 : w.x === wrapX(x) && w.y === y;
/** What a freight station was made of till Dec 24 (3x2). */
const OLD_STATION_STEEL = 4;
/** The click that puts a tool's footprint's top-left on (x, y) (tools.ts footprintOrigin, the other way). */
const clickFor = (w: number, h: number, x: number, y: number): { x: number; y: number } => (w === 1 && h === 1 ? { x, y } : { x: x + 1, y: y + 1 });

export interface MarsBaseHooks {
  toast: BaseHooks['toast'];
  /** mayor `id`'s base changed (its panel) */
  mine(id: string): void;
  /** machine `mid` of mayor `id` changed (its panel, for the pages watching it) */
  machine(id: string, mid: string): void;
  /** what everyone sees of the bases changed */
  bases(): void;
  /** the machines on the map moved or changed */
  map(): void;
  /** mayor `id`'s rockets to Mars: on their way (arrival) or in orbit */
  flights(id: string): { id: string; arriveAt: number; arrived: boolean }[];
  /** `crew` of mayor `id`'s lifted off from `from` for home, there `at`: their flight in space (its id; null: none,
   *  they are just home then) */
  flyHome(id: string, crew: number, from: { x: number; y: number }, now: number, at: number): string | null;
  /** flight `fid` touched down: its flight is over */
  landed(fid: string): void;
  /** flight `fid` was sent Land: its flight has its landing now */
  landing(fid: string): void;
  /** mayor `id`'s claimed base site (marsrovers.ts siteOf), once their survey is complete */
  site(id: string): SiteBox | null;
  /** mayor `id`'s survey rover, parked, joins the base (its first cargo down; Dec 20): where it is and how it is, and it
   *  is the base's from now (null: none to join) */
  adopt(id: string, t: number): { x: number; y: number; dir: Dir; P: number; wear: number; tracks: number[] } | null;
  /** mayor `id`'s labs on Mars did this much science */
  science(id: string, amount: number): void;
  /** a survey rover (any city's: at work, parked or a wreck; marsrovers.ts) on (x, y), but rover `not`: in a machine's
   *  way as a base's machines are */
  roverAt(x: number, y: number, not?: string): boolean;
  /** a lander came down on `at` at t: the survey rovers under it are crushed (marsrovers.ts) */
  crush(at: Rect, t: number): void;
  /** whose plot (cx, cy) is (marsrovers.ts sites) */
  plotOwner(cx: number, cy: number): { cityName: string } | undefined;
  /** the claimed sites changed: one is under its base's landing pad now (MarsSite zone) */
  sites(): void;
  /** a survey rover (any city's, at work or parked: not a wreck) on (x, y): it can drive off */
  movable(x: number, y: number): boolean;
  /** a landing pad is made on `at` at t: the survey rovers on it drive off it, each by the tiles `way` gives it */
  moveOff(at: Rect, t: number, way: (x: number, y: number, not: string) => Step[] | null): void;
  /** mayor `id`'s base can take a crew for the first time: the Mars base milestone */
  milestone(id: string): void;
  /** mayor `id`'s base reached step `k` of those before it (marsmilestone.ts MARS_STEPS), with those before */
  step(id: string, k: number): void;
  /** mayor `id`'s base has `people` housed at once, a new step of the population ladder (marsmilestone.ts MARS_PEOPLE),
   *  or (`news` false) has what that step unlocks from before it was locked */
  people(id: string, people: number, news: boolean): void;
  /** a dome of mayor `id`'s has sustained itself (domelife.ts isSustained): that milestone */
  sustained(id: string): void;
  /** mayor `id`'s workshop made the first steel on Mars (marssteel.ts): that milestone */
  steel(id: string): void;
}

export class MarsBases extends BaseCore<MarsRec> {
  private readonly programs = new Map<string, Program>();
  private dirty = false;
  /** the save's version as written (SaveFile v): 3 while its tanks wait for a Mars world to say what they hold */
  private saveV: 3 | 4 | 5 | 6 | 7 = 7;
  private savedAt = 0;
  /** the tiles each base's machines charge on (by a powered grid), as of the base's life (`at`) */
  private readonly charging = new Map<string, { at: string; tiles: Set<number> }>();
  /** each machine's battery as its mayor was last told of it (a whole percent): a machine charging or draining with
   *  nothing in its log is told of as its percent changes */
  private readonly toldCharge = new Map<string, number>();
  /** a crew lander lifting off now is an evacuation (flyHome's news) */
  private evacuating = false;
  marsHooks: MarsBaseHooks = {
    toast: () => {},
    mine: () => {},
    machine: () => {},
    bases: () => {},
    map: () => {},
    flights: () => [],
    flyHome: () => null,
    landed: () => {},
    landing: () => {},
    site: () => null,
    adopt: () => null,
    science: () => {},
    roverAt: () => false,
    crush: () => {},
    plotOwner: () => undefined,
    sites: () => {},
    movable: () => false,
    moveOff: () => {},
    milestone: () => {},
    step: () => {},
    people: () => {},
    sustained: () => {},
    steel: () => {},
  };
  /** every tile cleared, and by whom (key: tileKey): everyone's ground, clear now (the heights' `cleared`, read by
   *  groundAt) */
  private readonly clearedBy = new Map<number, string>();

  /** file: where they are saved; mars: the Mars world (null: none here); heights: the Mars map's, its `cleared` the
   *  tiles cleared here (filled from the save, kept up to date) */
  constructor(
    file: string,
    mars: { world: World } | null,
    readonly heights: Heights | null,
    private readonly cleared: Set<number> = new Set(),
    rand: () => number = Math.random,
  ) {
    super(file, mars, MARS_BASE, rand);
    // (the engine's hooks: the Earth's toasts, the base's owner's panel, everyone's map; science)
    this.hooks = {
      changed: () => this.marsHooks.bases(),
      changedFor: (id) => this.marsHooks.mine(id),
      toast: (t) => this.marsHooks.toast(t),
      science: (id, amount) => this.marsHooks.science(id, amount),
    };
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile | { bases?: { ownerId: string }[]; cleared?: [number, string][] };
        for (const [k, id] of f.cleared ?? []) this.clearedBy.set(k, id);
        for (const k of this.clearedBy.keys()) this.cleared.add(k);
        if ('v' in f && (f.v === 2 || f.v === 3 || f.v === 4 || f.v === 5 || f.v === 6 || f.v === 7))
          for (const b of f.bases) {
            if (oneRover(b)) log(`Mars base ${b.cityName}: its robots are rovers now`);
            if (f.v < 3 && suppliesInKg(b)) {
              log(`Mars base ${b.cityName}: its rockets' supplies now in kg`);
              this.dirty = true;
            }
            this.bases.set(b.id, b);
            if (shopGone(b)) this.dirty = true;
            if (f.v < 7 && roomsToSpots(b)) {
              log(`Mars base ${b.cityName}: its domes' rooms on their spots now`);
              this.dirty = true;
            }
            cleanDomes(b);
            cleanSteel(b);
            // (materials went in all at once till v6)
            if (f.v < 6 && mars && unspent(b)) this.dirty = true;
            if (f.v < 6 && !mars) this.saveV = f.v === 5 ? 5 : f.v === 4 ? 4 : 3;
            else if (f.v < 5) {
              const n = f.v < 4 ? this.tanksHoldWater(b) : 0;
              if (n) log(`Mars base ${b.cityName}: ${n} storage tanks hold water`);
              this.storesHoldFood(b);
              this.dirty = true;
            }
          }
        // (bases from before the base engine, Dec 21, kept their own modules: dropped, their cleared ground kept)
        else if (f.bases?.length) log(`Mars bases: ${f.bases.length} from before the base engine dropped (${f.bases.map((b) => b.ownerId).join(', ')})`);
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    this.growStations();
  }

  // ---- Mars in the base engine (basecore.ts) ----

  protected readonly says: BaseSays = {
    crewMoved: copy.marsBase.events.crewMoved,
    stormTitle: copy.marsBase.events.title,
    overLimit: copy.marsBase.events.overLimit,
    groundedHome: copy.marsBase.events.groundedHome,
    stormFor: copy.marsBase.events.stormFor,
    stormIn: copy.marsBase.events.stormIn,
    ranOutCrewLeft: copy.marsBase.events.ranOutCrewLeft,
    ranOutCrewStranded: copy.marsBase.events.ranOutCrewStranded,
    crewStrandedAt: copy.marsBase.events.crewStrandedAt,
    runningAgain: copy.marsBase.events.runningAgain,
    rescuedLast: copy.marsBase.events.rescuedLast,
    crewWasLost: copy.marsBase.news.crewLost,
    lostCrewOn: copy.marsBase.news.sCrewLost,
    noBase: copy.marsBase.events.noBase,
    onlyModules: copy.marsBase.events.onlyModules,
  };
  protected readonly name = 'Mars';
  protected readonly page = '/?world=mars';
  protected override readonly rules: BuildOpts = { moonBase: true, blocked: (x: number, y: number) => this.blockedAt(x, y) };
  /** (a power line goes under a machine: the one laying it stands there; a blueprint too: machines drive over it) */
  private readonly cableRules: BuildOpts = { moonBase: true, track: true, blocked: (x: number, y: number) => this.blockedAt(x, y, false) };
  /** Its rockets on their way or in orbit, as the engine counts landers on their way. */
  protected out(b: MarsRec): OutLander[] {
    return Object.values(b.cargo).map((c) => ({
      manifest: c.manifest,
      ...(c.crew ? { crew: c.crew } : {}),
      ...((c.land?.pad ?? c.pad) ? { landPad: c.land?.pad ?? c.pad } : {}),
    }));
  }
  protected write(): void {
    this.dirty = true;
  }
  private saveNow(): void {
    atomicWrite(this.file, JSON.stringify({ v: this.saveV, bases: [...this.bases.values()], cleared: [...this.clearedBy] } satisfies SaveFile));
    this.dirty = false;
    this.savedAt = Date.now();
  }
  flush(): void {
    if (this.dirty) this.saveNow();
  }
  /** (Mars' solar storms are news only for a mayor with crew there) */
  protected unlocked(id: string): boolean {
    return (this.baseOf(id)?.crew ?? 0) > 0;
  }
  protected override iceLocked(): boolean {
    return false;
  }
  /** (`k`: its blueprint, which says what gate a freight station goes at) */
  protected override toolOf(id: ModuleId, k?: MarsPlan): ToolId {
    return k?.side ? stationKind(k.side) : id === 'lander' ? 'mars_lander' : id === 'pad' ? 'mars_pad' : moduleTool(id);
  }
  /** Crew the tanks (and supply crates) hold the fuel to fly home. */
  protected override fuelFor(b: MarsRec, l?: LanderRec): number {
    const f = MARS_BASE.returnFuel!;
    // (the oxygen in the stores: what is aboard a lander isn't in the tanks, but `l`'s comes off as it leaves)
    const oxygen = Math.max(0, b.stocks.oxygen - (this.aboard(b).oxygen ?? 0) + (l?.aboard?.oxygen ?? 0));
    return Math.floor(Math.min(stockOf(b.stocks, 'methane') / f.methane, oxygen / f.oxygen) + 1e-9);
  }
  protected override cantFlyHome(b: MarsRec, l: LanderRec, crew: number): string | null {
    if (!this.seatsIn(l)) return copy.moonEvents.sendHome.thatIsntLander;
    // (with no one aboard, only an empty one: its goods come off just so that crew can leave)
    if (l.aboard && !crew) return copy.moonEvents.scrapLander.loaded;
    return crew > this.fuelFor(b, l) ? copy.marsBase.cant.crewFuel : null;
  }
  /** A crew lander lifts off for home with `crew`, burning their fuel; everyone sees it go from `liftoff` (its top-left
   *  tile). */
  protected flyHome(b: MarsRec, l: LanderRec, crew: number, now: number, liftoff?: { x: number; y: number }): void {
    if (liftoff) {
      const gone = (b.leaving ?? []).filter((q) => now - q.at < LANDER_UP_MS);
      b.leaving = [...gone.slice(-(LEAVING_MAX - 1)), { x: liftoff.x, y: liftoff.y, at: now, ...(l.cargo ? { cargo: true as const } : {}) }];
    }
    const f = MARS_BASE.returnFuel!;
    b.stocks.methane = Math.max(0, stockOf(b.stocks, 'methane') - f.methane * crew);
    b.stocks.oxygen = Math.max(0, b.stocks.oxygen - f.oxygen * crew);
    const flight = (b.ownerId && liftoff && this.marsHooks.flyHome(b.ownerId, crew, liftoff, now, now + b.trip)) || null;
    b.home.push({ n: crew, at: now + b.trip, ...(flight ? { flight } : {}) });
    if (b.home.length > HOME_MAX) b.home.splice(0, b.home.length - HOME_MAX);
    log(`${b.cityName}'s Mars crew: ${crew} lifted off for home${this.evacuating ? ' (evacuated)' : ''}`);
    // (one sent home empty: no news of a crew)
    if (b.ownerId && crew > 0) {
      const N = copy.marsBase.news;
      this.marsHooks.toast({
        playerId: b.ownerId,
        kind: this.evacuating ? 'error' : 'success',
        big: true,
        msg: this.evacuating ? N.evac(crew) : N.leave(crew),
        ...this.atBase(b),
        ...(flight ? { open: { flight } } : {}),
      });
    }
  }
  /** A module went into the cargo: a crate of it on open ground by where it was. */
  protected override stocked(b: MarsRec, id: ModuleId, at: Rect): void {
    const [t] = this.openGround(b, at, 1);
    if (!t || !applyBuildRules(this.surface!.world, this.builder(b), crateKind(id), t.x, t.y, this.rules).ok)
      warn(`Mars base ${b.cityName}: no room for a crate`);
  }
  /** A module of the cargo was set up: a crate of it goes (the one furthest out). */
  protected override unstocked(b: MarsRec, id: ModuleId): void {
    const c = this.crates(b)
      .filter((q) => q.id === id)
      .pop();
    if (c) clearFootprint(this.surface!.world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => DIRT);
  }

  // ---- the ground ----

  /** The crates on the base's land, the nearest the middle of its first plot first. */
  private crates(b: MarsRec): { id: ModuleId; x: number; y: number }[] {
    const w = this.surface?.world;
    if (!w || b.cx === null || b.cy === null) return [];
    const mx = b.cx * CHUNK + CHUNK / 2,
      my = b.cy * CHUNK + CHUNK / 2,
      plots = plotsOf(b);
    return w.buildings
      .list()
      .flatMap((q) => {
        const id = crateOfKind(q.kind);
        return id && onPlots(plots, q.x, q.y) ? [{ id, x: q.x, y: q.y }] : [];
      })
      .sort((p, q) => Math.hypot(p.x - mx, p.y - my) - Math.hypot(q.x - mx, q.y - my));
  }
  /** Ground nothing can go on: rock or sand no one has cleared, the map's edge, a blueprint (but the one being built),
   *  or (`machines`) a machine there. */
  private blockedAt(x: number, y: number, machines = true): boolean {
    if (offMap(y)) return true;
    const h = this.heights;
    if ((h && groundAt(h, x, y) !== AHEAD.clear) || this.meteoriteAt(x, y)) return true;
    for (const b of this.bases.values()) if (b.plans?.length && planAt(b.plans, x, y)) return true;
    return machines && this.machineAt(x, y);
  }
  /** Ground a machine can't stand on: rock or sand no one has cleared, the map's edge, a machine there. */
  private groundBlocked(x: number, y: number): boolean {
    return offMap(y) || (!!this.heights && groundAt(this.heights, x, y) !== AHEAD.clear) || this.machineAt(x, y);
  }
  /** A machine of any base (or a wreck, or its meteorite), or any city's survey rover (marsrovers.ts), on (x, y), but `not`. */
  machineAt(x: number, y: number, not?: string): boolean {
    for (const b of this.bases.values()) {
      for (const r of b.machines) if (!r.lost && r.id !== not && r.m.pose.x === wrapX(x) && r.m.pose.y === y) return true;
      for (const w of b.wrecks) if (wreckOn(w, x, y)) return true;
    }
    if (this.meteoriteAt(x, y)) return true;
    return this.marsHooks.roverAt(wrapX(x), y, not);
  }
  /** A wreck of any base's on (x, y). */
  private wreckAt(x: number, y: number): boolean {
    for (const b of this.bases.values()) for (const w of b.wrecks) if (wreckOn(w, x, y)) return true;
    return false;
  }
  /** What a machine sees ahead at (x, y): a building (but a landing pad and power line, flat) or a machine is in its
   *  way as a rock is; else the ground. */
  private aheadAt(x: number, y: number, not?: string): (typeof AHEAD)[keyof typeof AHEAD] {
    if (offMap(y)) return AHEAD.edge;
    const at = this.surface?.world.buildings.at(wrapX(x), y);
    if ((at && moduleOfKind(at.kind) !== 'pad') || this.machineAt(x, y, not)) return AHEAD.rock;
    return this.heights ? groundAt(this.heights, x, y) : AHEAD.clear;
  }
  /** The tiles base b's machines charge on: by a power line or module on a grid with power now (sun on its arrays, or
   *  charge in its batteries). */
  private chargeTiles(b: MarsRec): Set<number> {
    const at = `${this.saves}|${b.lifeAt}`;
    const was = this.charging.get(b.id);
    if (was?.at === at) return was.tiles;
    const tiles = new Set<number>();
    const placed = this.placed(b);
    const g = this.plotGrids(b, placed);
    if (g) {
      const { lb, f } = this.flowsNow(b, b.lifeAt);
      const live = new Set<number>();
      lb.modules.forEach((m) => {
        if ((m.id === 'solar' && f.sunUp) || (m.id === 'battery' && stockOf(b.stocks, 'kwh') > 0)) live.add(m.grid!);
      });
      eachTile(g.land, (x, y, i) => {
        if (!g.conducts(i) || !live.has(g.root(i))) return;
        tiles.add(tileKey(x, y));
        for (let d = 0; d < 4; d++) tiles.add(tileKey(x + DX[d], y + DY[d]));
      });
    }
    this.charging.set(b.id, { at, tiles });
    return tiles;
  }

  // ---- what the mayor does ----

  /** Has mayor `id` a base (a rocket sent)? Its site can't be moved then. */
  has(id: string): boolean {
    return !!this.baseOf(id);
  }
  /** Mayor id's base's plot moved (marsrovers.ts movePlots). */
  setPlot(id: string, plot: [number, number]): void {
    const b = this.baseOf(id);
    if (!b) return;
    b.site = { ...b.site, plot };
    [b.cx, b.cy] = plot;
    if (b.meteorite?.at === 'ground') this.placeMeteorite(b);
    this.offPlot(b);
    this.dirty = true;
  }
  /** Mayor id's base's plots after its first. */
  morePlots(id: string): PlotAt[] {
    return this.baseOf(id)?.plots ?? [];
  }
  /** How many plots base b may claim now (marsmilestone.ts MARS_PEOPLE). */
  private plotsLeft(b: MarsRec): number {
    return Math.max(0, marsPlotsMax(b.people ?? 0) - plotsOf(b).length);
  }
  /** Mayor p claims plot (cx, cy) for their base: one beside those it has, for good, its ground as it lies. Why not, or
   *  null. */
  claimPlot(p: PlayerRecord, cx: number, cy: number): string | null {
    const C = copy.marsBase.plots.cant,
      b = this.baseOf(p.id);
    if (!b) return this.says.noBase;
    const plots = plotsOf(b);
    if (hasPlot(plots, cx, cy)) return null;
    if (!plots.length || !this.plotsLeft(b)) return C.none;
    if (!hasPlot(plotsBeside(plots, this.surface?.world.W ?? MARS_W, MARS_H), cx, cy)) return C.beside;
    if (offMap(cy * CHUNK) && offMap(cy * CHUNK + CHUNK - 1)) return C.pole;
    const owner = this.marsHooks.plotOwner(cx, cy) ?? this.baseAt(cx, cy);
    if (owner) return C.taken(owner.cityName);
    (b.plots ??= []).push([cx, cy]);
    log(`${p.name} (${p.cityName}) claimed plot ${cx},${cy} for their Mars base`);
    this.offPlot(b);
    this.saveNow();
    this.marsHooks.mine(p.id);
    this.marsHooks.bases();
    this.marsHooks.sites();
    return null;
  }
  /** Mayor id's base for the Mars stats: its machines at work, its crew on Mars; null: none. */
  statOf(id: string): { machines: number; crew: number } | null {
    const b = this.baseOf(id);
    return b ? { machines: b.machines.filter((r) => !r.lost).length, crew: b.crew } : null;
  }

  /** Why p can't send a cargo rocket with `manifest` now (the launch's own checks are launches.ts'), or null. */
  cantCargo(p: PlayerRecord, manifest: Manifest): string | null {
    if (!this.marsHooks.site(p.id)) return copy.marsBase.cant.noSite;
    return this.cantLoad(p, manifest, 0);
  }
  /** Why `manifest` and `crew` aboard can't fly to p's base, or null. */
  private cantLoad(p: PlayerRecord, manifest: Manifest, crew: number): string | null {
    const C = copy.marsBase.cant;
    const b = this.baseOf(p.id);
    const why = checkManifest(manifest, crew, (id) => !!b && this.hasModule(b, id), MARS_BASE);
    if (why) return why;
    // (a module its city hasn't unlocked yet: marsmilestone.ts MARS_PEOPLE)
    const unlocked = marsPeopleSteps(p.marsPeople ?? 0).map((s) => s.id);
    for (const [id, n] of Object.entries(manifest)) {
      const lock = n ? marsModuleLock(id, unlocked) : null;
      if (lock) return lock.unlock;
    }
    const coming = Object.values(b?.cargo ?? {});
    if (coming.length >= CARGO_FLYING_MAX) return C.tooMany;
    const machines = (b?.machines.filter((r) => !r.lost).length ?? 0) + coming.reduce((a, c) => a + (c.manifest.rover ?? 0), 0);
    if (machines + (manifest.rover ?? 0) > MACHINES_MAX) return C.machines(MACHINES_MAX);
    if (p.funds < launchPlace('marscargo').price) return copy.launchEvents.cantLaunch.thisLaunchCosts(launchPlace('marscargo').price);
    return null;
  }
  /** p's rocket `fid` lifted off with `manifest` (and a crew rocket's crew) (launches.ts): their base starts with it. */
  launched(p: PlayerRecord, fid: string, manifest: Manifest, now = this.now(), crew?: { n: number; trip: number }): void {
    const site = this.marsHooks.site(p.id);
    if (!site) return;
    let b = this.baseOf(p.id);
    if (!b) {
      const plot = plotOf(site);
      b = {
        id: crypto.randomUUID(),
        ownerId: p.id,
        cityName: p.cityName,
        mayor: p.name,
        color: p.color,
        cx: plot.cx,
        cy: plot.cy,
        launches: 0,
        stock: {},
        crew: 0,
        stocks: noStocks(MARS_BASE),
        lifeAt: gridFloor(now),
        landers: [],
        switches: {},
        emergency: null,
        lost: 0,
        site: { ...site },
        machines: [],
        wrecks: [],
        clean: false,
        cargo: {},
        told: now,
        home: [],
        trip: TRIP_MS,
        loads: [],
      };
      this.bases.set(b.id, b);
      log(`${p.name} (${p.cityName}) started a Mars base at ${site.x},${site.y}`);
      this.placeMeteorite(b);
      this.offPlot(b);
    }
    Object.assign(b, { cityName: p.cityName, mayor: p.name, color: p.color });
    b.launches++;
    b.cargo[fid] = { manifest: { ...manifest }, ...(crew ? { crew: crew.n, trip: crew.trip } : {}) };
    const next = this.nextLoad(p.id);
    if (next !== null && !crew && sameLoad(manifest, MARS_BASE.kits![next])) {
      (b.loads ??= []).push(next);
      b.cargo[fid].load = next;
    }
    // (its drilled site a landing pad first: the first rocket takes it, Dec 22)
    this.zoneUp(b, now);
    // (a free pad, those under way with none served first: it's this rocket's, and it lands there by itself once at Mars: arrived; Dec 21, the user)
    this.claimPads(b);
    this.saveNow();
    this.marsHooks.mine(p.id);
  }
  /** The crew on Mars and on the way there (the crew rocket's lock counts them all). */
  private crewOf(b: MarsRec): { here: number; coming: number } {
    return { here: b.crew, coming: Object.values(b.cargo).reduce((a, c) => a + (c.crew ?? 0), 0) };
  }
  /** Those of them a flight home is kept for: all but the people living in its domes. */
  private flyBack(b: MarsRec): number {
    const { here, coming } = this.crewOf(b);
    return Math.max(0, here - domePeople(Object.values(b.domes ?? {}))) + coming;
  }
  /** Why p can't send a crew rocket with `n` aboard (and `cargo`) now, or null: the tanks
   *  hold the fuel to fly everyone home (on Mars but for the domes' people, on the way, aboard), and the habitats with power have room for them
   *  all. */
  cantCrew(p: PlayerRecord, n: number, now = this.now(), cargo: Manifest = {}): string | null {
    const C = copy.marsBase.cant;
    const b = this.baseOf(p.id);
    if (!b || b.cx === null) return C.crewFuel;
    if (!Number.isInteger(n) || n < 1 || n > MARS_BASE.crewSeats) return C.seats(MARS_BASE.crewSeats);
    const why = this.crewReady(b, n, now);
    if (why) return why;
    if (Object.keys(b.cargo).length >= CARGO_FLYING_MAX) return C.tooMany;
    // (and a free landing pad: a crew never comes down on the bare ground, Dec 21, the user)
    if (!this.freePads(b).length) return this.noPad(b) ?? copy.moonEvents.noPad.yourBaseHasNoLanding;
    return this.cantLoad(p, cargo, n);
  }
  /** The crew aboard mayor id's rocket `fid` on its way (a crew rocket's), if any. */
  crewAboard(id: string, fid: string): number | undefined {
    return this.baseOf(id)?.cargo[fid]?.crew;
  }
  /** Rocket `fid` of mayor id's has reached Mars (launches.ts): with its pad still free for it, it comes down there by
   *  itself, no Land needed; else it waits in orbit for one. Whether it is landing. */
  arrived(id: string, fid: string, now = this.now()): boolean {
    const b = this.baseOf(id),
      c = b?.cargo[fid];
    if (!b || !c?.pad || c.land) return false;
    const pad = c.pad;
    delete c.pad;
    if (!this.placed(b).some((q) => q.id === 'pad' && q.key === pad) || b.landers.some((l) => l.pad === pad)) return false;
    const [x, y] = pad.split(',').map(Number);
    c.land = { ...onPad({ x, y }), pad, at: now, arrives: now, down: now + CARGO_LANDING_MS };
    log(`${b.cityName}'s rocket is coming down on its pad on Mars`);
    this.saveNow();
    this.marsHooks.landing(fid);
    this.marsHooks.mine(id);
    this.marsHooks.bases();
    return true;
  }
  /** Why base b can't take `n` more crew now, or null: its tanks hold the fuel to fly everyone home (on Mars, on the
   *  way, aboard), and its powered habitats have room for them all. (With n = 1, the Mars base milestone.) */
  private crewReady(b: MarsRec, n: number, now: number): string | null {
    const C = copy.marsBase.cant;
    if (b.cx === null) return C.crewFuel;
    const { here, coming } = this.crewOf(b);
    const all = here + coming + n;
    if (this.fuelFor(b) < this.flyBack(b) + n) return C.crewFuel;
    const { lb } = this.flowsNow(b, now);
    // (the room as the habitats run with power, by day: a crew rocket flies for weeks)
    const room = lifeFlows({ ...lb, crew: Math.max(1, b.crew) }, b.stocks, 1).room;
    if (!room) return C.habitat;
    if (all > room) return C.room(room);
    return null;
  }
  /** Base b reached Mars step k (MARS_STEPS), and those before it: its city's milestones, told once. */
  private reach(b: MarsRec, k: number): void {
    if (b.ready || !b.ownerId || (b.steps ?? 0) > k) return;
    b.steps = k + 1;
    this.dirty = true;
    log(`Mars base ${b.cityName}: step ${k + 1} of ${MARS_STEPS.length} (${MARS_STEPS[k].id})`);
    this.marsHooks.step(b.ownerId, k);
  }
  /** A module that draws power runs on a grid with a solar array in the sun. */
  private solarRuns(b: MarsRec, now: number): boolean {
    const { lb, f } = this.flowsNow(b, now);
    if (!f.sunUp || f.solarKw <= 0) return false;
    const sunny = new Set(lb.modules.filter((m) => m.id === 'solar').map((m) => m.grid));
    return f.running.some((i) => this.def(lb.modules[i].id).kw > 0 && sunny.has(lb.modules[i].grid));
  }
  /** (the fuel plant's first methane: Mars step 2) */
  protected override lifeMade(b: MarsRec, r: LifeResult): void {
    if ((b.steps ?? 0) < 2 && stockOf(r.stocks, 'methane') > stockOf(b.stocks, 'methane')) this.reach(b, 1);
  }
  /** Mars steps as base b reaches them; the first time it can take a crew, its city's Mars base milestone, for good
   *  (with the steps it skipped). */
  private checkMilestone(b: MarsRec, now: number): void {
    if (b.ready || !b.ownerId) return;
    if ((b.steps ?? 0) < 1 && this.solarRuns(b, now)) this.reach(b, 0);
    if ((b.steps ?? 0) < 3 && this.fuelFor(b) >= 1) this.reach(b, 2);
    if (this.crewReady(b, 1, now)) return;
    this.reach(b, MARS_STEPS.length - 1);
    b.ready = true;
    this.dirty = true;
    log(`Mars base ${b.cityName}: ready for a crew (the Mars base milestone)`);
    this.marsHooks.milestone(b.ownerId);
  }
  /** The population ladder (marsmilestone.ts MARS_PEOPLE): base b's people with a bed, against its next steps; its city's
   *  for good once reached. */
  private checkPeople(b: MarsRec, now: number): void {
    const had = b.people ?? 0,
      next = MARS_PEOPLE.filter((s) => s.people > had);
    const id = b.ownerId;
    if (!next.length || !id) return;
    const reach = (people: number, news: boolean): void => {
      b.people = people;
      this.dirty = true;
      log(`Mars base ${b.cityName}: ${news ? `${people} people housed` : `has what ${people} people unlock already`}`);
      this.marsHooks.people(id, people, news);
      this.marsHooks.mine(id); // (a plot to claim)
    };
    if (b.crew >= next[0].people) {
      const most = marsPeopleSteps(this.flowsNow(b, now).f.housed).at(-1);
      if (most && most.people > had) return reach(most.people, true);
    }
    // (one that has a step's module, or has it on its way, from before it was locked, keeps it: that step is reached)
    const old = next.filter(({ module: m }) => m && (this.hasModule(b, m) || b.machines.some((r) => !r.lost && r.carry === m))).at(-1);
    if (old) reach(old.people, false);
  }
  /** Mayor id's survey rover, parked (its survey complete), joins their base at t as one of its rovers. Whether it did. */
  private join(b: MarsRec, id: string, t: number): boolean {
    const a = this.marsHooks.adopt(id, t);
    if (!a) return false;
    const r = this.addMachine(b, a.x, a.y, a.dir, t);
    r.m.regs.P = Math.min(ROVER_CAP, a.P);
    r.wear = a.wear;
    for (let i = 0; i + 1 < a.tracks.length && r.tracks.length < MACHINE_TRACKS_MAX * 3; i += 2) r.tracks.push(a.tracks[i], a.tracks[i + 1], t);
    return true;
  }
  /** Mayor id's survey is complete, its rover parked at t (marsrovers.ts): with a cargo already down at their base (a
   *  Base Building rocket's, sent before the survey was complete), it joins it now. */
  surveyParked(id: string, t: number): void {
    const b = this.baseOf(id);
    if (!b?.clean || !this.join(b, id, t)) return;
    this.saveNow();
    this.marsHooks.mine(id);
    this.marsHooks.map();
  }
  /** Rocket `fid` of mayor `id` is gone before it landed (it failed on its climb). */
  cargoGone(id: string, fid: string): void {
    const b = this.baseOf(id);
    if (!b?.cargo[fid]) return;
    delete b.cargo[fid];
    this.dirty = true;
    this.marsHooks.mine(id);
  }

  /** Mayor p's rocket `fid`, in orbit, lands near (x, y) (its lander's top-left): on the free landing pad nearest it, or
   *  (the base's first, with no pad) on the bare ground there. Land reaches it a light time later. Why not, or null. */
  land(p: PlayerRecord, fid: string, x: number, y: number, now = this.now()): string | null {
    const C = copy.marsBase.cant;
    const b = this.baseOf(p.id),
      c = b?.cargo[fid],
      f = this.marsHooks.flights(p.id).find((q) => q.id === fid);
    if (!b || !c || !f?.arrived || c.land) return C.notInOrbit;
    delete c.pad; // (the pad it took at liftoff, if it's still waiting: free to it again)
    const spot = this.landingSpot(b, wrapX(Math.round(x)), Math.round(y), !!c.crew);
    if (typeof spot === 'string') return spot;
    const arrives = now + this.delay(b, now);
    c.land = { ...spot, at: now, arrives, down: arrives + CARGO_LANDING_MS };
    log(`${p.name} (${p.cityName}) sent a lander down at ${spot.x},${spot.y}${spot.pad ? ' (a pad)' : ''}`);
    this.saveNow();
    this.marsHooks.landing(fid);
    this.marsHooks.mine(p.id);
    this.marsHooks.bases();
    return null;
  }
  /** Where a lander sent down near (x, y) comes down: on the free pad nearest it; with no pad, a cargo lander on the bare
   *  ground there or near it (`bare`: not the base's first, so it may crash, touchdown). Or why not. */
  private landingSpot(b: MarsRec, x: number, y: number, crew: boolean): { x: number; y: number; pad?: string; bare?: true } | string {
    const pads = this.freePads(b).map((k) => {
      const [px, py] = k.split(',').map(Number);
      return { k, x: px, y: py };
    });
    if (pads.length) {
      const near = pads.sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
      return { ...onPad(near), pad: near.k };
    }
    if (crew) return this.noPad(b) ?? copy.moonEvents.noPad.yourBaseHasNoLanding;
    const bare = !this.firstLanding(b);
    for (let r = 0; r <= LAND_NEAR; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++)
          if (Math.max(Math.abs(i), Math.abs(j)) === r && this.bareFits(b, x + i, y + j))
            return { x: x + i, y: y + j, ...(bare ? { bare: true as const } : {}) };
    return copy.marsBase.cant.land.blocked;
  }
  /** Would a lander sent down now be base b's first (none down or coming down)? It lands safely on the bare ground. */
  private firstLanding(b: MarsRec): boolean {
    return !b.landers.length && !Object.values(b.cargo).some((q) => q.land);
  }
  /** May rocket c of b crash for want of a free landing pad, as things stand? Not one with a pad, the first down, or a
   *  starter load. */
  private comesBare(b: MarsRec, fid: string, c: Cargo): boolean {
    if (c.crew || c.load !== undefined || c.pad) return false;
    if (c.land) return !!c.land.bare;
    if (this.freePads(b).length) return false;
    const at = this.arrivals(b);
    return b.landers.length > 0 || Object.entries(b.cargo).some(([id, q]) => id !== fid && (q.land || (at.get(id) ?? 0) < (at.get(fid) ?? 0)));
  }
  /** The same of a rocket packed now. */
  private nextBare(b: MarsRec): boolean {
    return !!b.ownerId && this.nextLoad(b.ownerId) === null && !this.freePads(b).length && (b.landers.length > 0 || Object.keys(b.cargo).length > 0);
  }
  /** When each of b's rockets gets to Mars. */
  private arrivals(b: MarsRec): Map<string, number> {
    return new Map(this.marsHooks.flights(b.ownerId ?? '').map((f) => [f.id, f.arriveAt]));
  }
  /** The pads that came free go to b's rockets under way with none, a crew's first, then the first to get there. Whether
   *  any did. */
  private claimPads(b: MarsRec): boolean {
    const waiting = Object.entries(b.cargo).filter(([, c]) => !c.pad && !c.land);
    if (!waiting.length) return false;
    const free = this.freePads(b);
    if (!free.length) return false;
    const at = this.arrivals(b);
    waiting.sort(([i, p], [j, q]) => Number(!!q.crew) - Number(!!p.crew) || (at.get(i) ?? 0) - (at.get(j) ?? 0));
    for (const [k, [, c]] of waiting.entries()) if (free[k]) c.pad = free[k];
    this.dirty = true;
    if (b.ownerId) this.marsHooks.mine(b.ownerId);
    return true;
  }
  /** Can a lander come down on the bare ground with its top-left on (x, y)? (Tried on the world as it is.) */
  private bareFits(b: MarsRec, x: number, y: number): boolean {
    const dry = this.dry();
    if (!dry) return false;
    const c = clickFor(3, 3, x, y);
    // (machines under it not minded: crushed, touchdown, Dec 22; a wreck is)
    return applyBuildRules(dry, this.builder(b), 'mars_lander', c.x, c.y, {
      ...this.cableRules,
      blocked: (tx, ty) => this.blockedAt(tx, ty, false) || this.wreckAt(tx, ty),
    }).ok;
  }
  /** The Mars world for trying a build on: nothing changes. */
  private dry(): BuildWorld | null {
    const w = this.surface?.world;
    if (!w) return null;
    return {
      W: w.W,
      H: w.H,
      get: (tx, ty) => w.get(tx, ty),
      set: () => {},
      frozen: (tx, ty) => w.frozen(tx, ty),
      buildings: { at: (tx, ty) => w.buildings.at(tx, ty), add: () => {}, remove: () => {} },
    };
  }

  // ---- the landing zone (Dec 22) ----

  /** Base b's drilled site becomes a landing pad, once (b.zone): free, by the rules a rover sets one up by; over the
   *  site, else the nearest place touching it. Rovers on it drive off first. Whether a pad was made. (Its site claimed
   *  is its site drilled: marsrovers.ts claims only a site its survey drilled.) */
  private zoneUp(b: MarsRec, t: number): boolean {
    if (b.zone !== undefined || !b.ownerId || !this.surface || b.cx === null || b.cy === null || !this.marsHooks.site(b.ownerId)) return false;
    const s = b.site;
    const covers = (r: Rect): boolean => r.x <= s.x && r.y <= s.y && r.x + r.w >= s.x + s.w && r.y + r.h >= s.y + s.h;
    // (a pad over it already: a base saved before, its mayor's own)
    const had = this.placed(b).find((q) => q.id === 'pad' && covers(q));
    if (had) {
      b.zone = had.key;
      this.dirty = true;
      return false;
    }
    const { w, h } = this.def('pad');
    const dry = this.dry()!;
    // (a rover can drive off; a wreck, rock, sand, a building or a blueprint can't)
    const opts: BuildOpts = { moonBase: true, blocked: (x, y) => this.blockedAt(x, y, false) || (this.machineAt(x, y) && !this.movableAt(x, y)) };
    const rovers = (r: Rect): number => {
      let n = 0;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (this.movableAt(x, y)) n++;
      return n;
    };
    const tries: (Rect & { d: number; n: number })[] = [];
    for (let y = s.y - h; y <= s.y + s.h; y++)
      for (let x = s.x - w; x <= s.x + s.w; x++) {
        // (over it, or sharing an edge with it; not by a corner only)
        const ox = Math.min(x + w, s.x + s.w) - Math.max(x, s.x),
          oy = Math.min(y + h, s.y + s.h) - Math.max(y, s.y);
        if (ox < 0 || oy < 0 || (ox === 0 && oy === 0)) continue;
        const r = { x, y, w, h };
        const d = covers(r) ? -1 : Math.hypot(x + w / 2 - (s.x + s.w / 2), y + h / 2 - (s.y + s.h / 2));
        tries.push({ ...r, d, n: rovers(r) });
      }
    // (over the site first, the fewest rovers to move; then the nearest)
    tries.sort((p, q) => p.d - q.d || p.n - q.n);
    this.live(b, t); // (what was, worked out before the change)
    for (const r of tries) {
      const c = clickFor(w, h, wrapX(r.x), r.y);
      if (!applyBuildRules(dry, this.builder(b), 'mars_pad', c.x, c.y, opts).ok) continue;
      this.moveOff(r, t);
      if (!this.setUp(b, null, 'pad', 'mars_pad', c.x, c.y, t).ok) continue;
      b.zone = key(wrapX(r.x), r.y);
      log(`Mars base ${b.cityName}: its site is a landing pad at ${b.zone}`);
      this.saveNow();
      this.marsHooks.mine(b.ownerId);
      this.marsHooks.bases();
      this.marsHooks.sites();
      return true;
    }
    b.zone = null;
    this.dirty = true;
    log(`Mars base ${b.cityName}: no room for a landing pad by its site at ${s.x},${s.y}`);
    return false;
  }
  /** Does mayor id's base's landing zone pad stand on its site (its square no longer drawn: MarsSite zone)? */
  paved(id: string): boolean {
    const b = this.baseOf(id);
    if (!b?.zone || !this.surface) return false;
    const [x, y] = b.zone.split(',').map(Number);
    const at = this.surface.world.buildings.at(x, y);
    return !!at && at.x === x && at.y === y && moduleOfKind(at.kind) === 'pad';
  }
  /** A rover that can drive off on (x, y): any base's, or a survey rover; not a wreck. */
  private movableAt(x: number, y: number): boolean {
    for (const b of this.bases.values()) for (const r of b.machines) if (!r.lost && r.m.pose.x === wrapX(x) && r.m.pose.y === y) return true;
    return this.marsHooks.movable(wrapX(x), y);
  }
  /** The rovers on `at` (every base's, and the survey rovers) drive off it at t, each to the nearest free tile beside
   *  it, with their tracks. One with no way off stays. */
  private moveOff(at: Rect, t: number): void {
    const under = (x: number, y: number): boolean => wrapX(x - at.x) < at.w && y >= at.y && y < at.y + at.h;
    const way = (x: number, y: number, not: string): Step[] | null => this.wayOff(at, x, y, not);
    for (const b of this.bases.values()) {
      let moved = false;
      for (const r of b.machines) {
        if (r.lost || !under(r.m.pose.x, r.m.pose.y)) continue;
        const steps = way(r.m.pose.x, r.m.pose.y, r.id);
        if (!steps) continue;
        let s = t;
        for (const p of steps) {
          r.m.pose = { ...p };
          Object.assign(r.m.regs, { X: p.x, Y: p.y, H: p.dir });
          this.entry(r, s, 'FWD', -1, DRIVE_MS);
          s += DRIVE_MS;
          r.tracks.push(p.x, p.y, s);
        }
        if (r.tracks.length > MACHINE_TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - MACHINE_TRACKS_MAX * 3);
        log(`${b.cityName}'s Mars rover ${r.n} drove off to ${r.m.pose.x},${r.m.pose.y}`);
        if (b.ownerId) this.marsHooks.machine(b.ownerId, r.id);
        moved = true;
      }
      if (moved && b.ownerId) this.marsHooks.mine(b.ownerId);
    }
    this.marsHooks.moveOff(at, t, way);
    this.marsHooks.map();
  }
  /** The tiles a rover on (x, y) drives to get off `at`: to the nearest free tile beside it (cleared ground, no
   *  building, no machine but itself `not`), round anything in its way; null: none within OFF_R. */
  private wayOff(at: Rect, x0: number, y0: number, not: string): Step[] | null {
    const w = this.surface?.world;
    const inside = (x: number, y: number): boolean => wrapX(x - at.x) < at.w && y >= at.y && y < at.y + at.h;
    const near = (x: number, y: number): boolean => x >= at.x - OFF_R && x < at.x + at.w + OFF_R && y >= at.y - OFF_R && y < at.y + at.h + OFF_R;
    const open = (x: number, y: number): boolean => {
      if (offMap(y) || (this.heights && groundAt(this.heights, wrapX(x), y) !== AHEAD.clear) || this.machineAt(x, y, not)) return false;
      const q = w?.buildings.at(wrapX(x), y);
      return !q || moduleOfKind(q.kind) === 'pad';
    };
    // (x unwrapped round the pad, so the search doesn't jump the map's seam)
    const sx = at.x + wrapX(x0 - at.x);
    const prev = new Map<string, { x: number; y: number; d: number } | null>([[`${sx},${y0}`, null]]);
    const q: { x: number; y: number }[] = [{ x: sx, y: y0 }];
    while (q.length) {
      const c = q.shift()!;
      if (!inside(c.x, c.y) && !w?.buildings.at(wrapX(c.x), c.y)) {
        const out: Step[] = [];
        for (let k = c; ;) {
          const p = prev.get(`${k.x},${k.y}`);
          if (!p) break;
          out.unshift({ x: wrapX(k.x), y: k.y, dir: p.d as Dir });
          k = p;
        }
        return out;
      }
      for (let d = 0; d < 4; d++) {
        const nx = c.x + DX[d],
          ny = c.y + DY[d];
        if (prev.has(`${nx},${ny}`) || !near(nx, ny) || !open(nx, ny)) continue;
        prev.set(`${nx},${ny}`, { x: c.x, y: c.y, d });
        q.push({ x: nx, y: ny });
      }
    }
    return null;
  }

  /** A cargo lander coming down with no pad crashes: it and its cargo are lost (the Moon's crash), its wreck left there. */
  private crash(b: MarsRec, l: { x: number; y: number }, t: number): void {
    const id = b.ownerId ?? '';
    log(`${b.cityName}'s cargo lander crashed on Mars at ${l.x},${l.y}`);
    this.addWreck(b, { x: l.x, y: l.y, dir: 0, at: t, lander: true });
    this.changedNow(b, t);
    this.save();
    const at = this.onWorld(l);
    const C = copy.moonEvents.crash;
    this.marsHooks.toast({ playerId: id, kind: 'error', big: true, msg: C.yourLanderCrashedLandingWithout(C.noOneWasAboard), ...at });
    this.marsHooks.toast({ playerId: '*', except: id, kind: 'info', msg: copy.marsBase.news.sCrash(b.cityName), ...at });
    this.marsHooks.mine(id);
    this.marsHooks.bases();
  }
  /** A rocket's landing, while it is on its way down (for the space view: launches.ts describe). */
  landingOf(id: string, fid: string, now = this.now()): { x: number; y: number; at: number; down: number } | null {
    const l = this.baseOf(id)?.cargo[fid]?.land;
    return l && now < l.down ? { x: l.x, y: l.y, at: l.down - CARGO_LANDING_MS, down: l.down } : null;
  }

  /** How long a command takes to reach b: the light time, none while its crew are there to pass it on (Dec 20). */
  private delay(b: MarsRec, now: number): number {
    return b.crew > 0 ? 0 : lightMs(now);
  }

  /** p clicks with the Moon's toolbar (basecore.ts build). Before crew, a module's tool places a blueprint (Dec 21);
   *  with crew there, they build from the crates landed, as on the Moon (on a blueprint of it just there: used up).
   *  With none left of it in the cargo and a workshop on the base, a click places an outline for that to build (a tile
   *  of power cable too, with crew there). Pick up takes a blueprint away, any time, or a wreck of its own (a crashed lander's, a lost machine's); else
   *  (with crew) what stands there. */
  override build(p: PlayerRecord, tool: ToolId, x: number, y: number, now = this.now()): BuildResult {
    const b = this.baseOf(p.id);
    if (!b) return super.build(p, tool, x, y, now);
    this.live(b, now); // (what was, worked out before the change: an outline may be done)
    const k = tool === 'bulldozer' && Number.isInteger(x) && Number.isInteger(y) ? planAt(b.plans, x, y) : undefined;
    if (k) return this.unplan(b, k, now);
    const w = tool === 'bulldozer' && Number.isInteger(x) && Number.isInteger(y) ? b.wrecks.find((q) => wreckOn(q, x, y)) : undefined;
    if (w) return this.clearWreck(b, w);
    const mod = moduleOfKind(TOOLS[tool]?.custom ?? '');
    let side: StationSide | undefined;
    if (mod === 'freight') {
      // (at a dome's gate, turned to it: marsstation.ts)
      const g = this.gateAt(b, x, y);
      if (g && isPipe(this.surface?.world.get(g.port.x, g.port.y) ?? 0)) return { ok: false, msg: copy.marsBase.cant.gatePiped, kind: 'info' };
      tool = g ? stationKind(g.side) : moduleTool(mod);
      if (g) [x, y] = [g.x + 1, g.y + 1];
      side = g?.side;
    }
    const make = lineOfTool(tool) ?? roomOfTool(tool) ?? mod;
    if (make && isShopId(make, MARS_BASE) && (b.crew > 0 || !isLineId(make)) && this.hasShop(b) && !this.unplanned(b, make))
      return this.outline(b, make, tool, x, y, now, side);
    if (make && !isModuleId(make) && make !== 'cable') return { ok: false, msg: copy.marsBase.cant.noShop, kind: 'info' };
    if (b.crew > 0) {
      if (tool === 'wire') {
        // (over an outline of it: laid from the stock instead)
        const on = planAt(b.plans, x, y);
        if (on?.id !== 'cable') return super.build(p, tool, x, y, now);
        const r = this.onPlan(b, on, () => super.build(p, tool, x, y, now));
        if (r.ok) this.giveBack(b, on);
        return r;
      }
      const o = mod && TOOLS[tool] ? footprintOrigin(TOOLS[tool], x, y) : null;
      const on = o ? b.plans?.find((q) => q.id === mod && q.x === wrapX(o.x0) && q.y === o.y0) : undefined;
      const r = on ? this.onPlan(b, on, () => super.build(p, tool, x, y, now)) : super.build(p, tool, x, y, now);
      if (r.ok && on) this.giveBack(b, on);
      if (r.ok) this.prunePlans(b);
      return r;
    }
    if (!mod || mod === 'lander' || mod === 'canister') return { ok: false, msg: copy.marsBase.cant.noCrew, kind: 'info' };
    return this.plan(b, mod, tool, x, y);
  }

  // ---- blueprints ----

  /** A blueprint of module `mod` (its tool `tool`) clicked at (x, y): where the module could go by the rules of a click
   *  (on the plot, on clear ground, nothing standing there; a machine may), on no other blueprint. */
  private plan(b: MarsRec, mod: ModuleId, tool: ToolId, x: number, y: number): BuildResult {
    const w = this.surface?.world;
    if (!w || !TOOLS[tool]) return { ok: false, msg: this.says.noBase, kind: 'info' };
    const plans = b.plans ?? [];
    if (this.plansFull(b)) return { ok: false, msg: copy.marsBase.cant.plans(PLANS_MAX), kind: 'info' };
    // (each crate of it on the plot, or in a rover's arm, backs one blueprint: Dec 21, the user)
    if (this.unplanned(b, mod) <= 0) return { ok: false, msg: copy.moonEvents.moonBases.noAtBase(this.def(mod).name.toLowerCase()), kind: 'info' };
    if (this.def(mod).unique && (this.placed(b).some((q) => q.id === mod) || plans.some((q) => q.id === mod)))
      return { ok: false, msg: copy.moonEvents.moonBases.baseOnlyGetsOne(this.def(mod).name.toLowerCase()), kind: 'info' };
    const r = this.fits(b, tool, x, y);
    if (!r.ok) return r;
    const o = footprintOrigin(TOOLS[tool], x, y);
    b.plans = [...plans, { id: mod, x: wrapX(o.x0), y: o.y0 }];
    this.planned(b);
    return { ok: true, cost: 0 };
  }
  /** Modules blueprinted, all it may have at once? */
  private plansFull(b: MarsRec): boolean {
    return (b.plans ?? []).filter((q) => !isLineId(q.id)).length >= PLANS_MAX;
  }
  /** What a click of `tool` at (x, y) would do, nothing built. */
  private fits(b: MarsRec, tool: ToolId, x: number, y: number): BuildResult {
    return applyBuildRules(this.dry()!, this.builder(b), tool, x, y, this.cableRules);
  }
  /** Has the base a workshop? */
  private hasShop(b: MarsRec): boolean {
    return this.placed(b).some((q) => q.id === 'workshop');
  }
  /** What the cargo has of `id` to place by a click: with crew, all of it; before, the crates with no blueprint yet. */
  private unplanned(b: MarsRec, id: ShopId): number {
    if (!isModuleId(id) && id !== 'cable') return 0; // (only ever made there)
    if (id === 'cable' || b.crew > 0) return b.stock[id] ?? 0;
    return Math.max(0, this.cratesOf(b, id) - (b.plans ?? []).filter((q) => q.id === id && !q.shop).length);
  }
  /** An outline of `id` clicked at (x, y), where a blueprint of it could go: for the workshop to build, after those
   *  before it. */
  private outline(b: MarsRec, id: ShopId, tool: ToolId, x: number, y: number, now: number, side?: StationSide): BuildResult {
    if (!this.surface) return { ok: false, msg: this.says.noBase, kind: 'info' };
    const no = (msg: string): BuildResult => ({ ok: false, msg, kind: 'info' });
    const lock = marsModuleLock(id, [...marsPeopleSteps(b.people ?? 0).map((s) => s.id), ...(b.meteorite?.at === 'made' ? [STEEL_MILESTONE.id] : [])]);
    if (lock) return no(lock.unlock);
    if (isRoomId(id)) return this.outlineRoom(b, id, x, y, now);
    if (isLineId(id)) {
      const n = (b.plans ?? []).filter((q) => q.id === id).length;
      const T = copy.marsBase.cant;
      if (n >= SHOP_CABLE_MAX) return no({ cable: T.cablePlans, track: T.trackPlans, pipe: T.pipePlans }[id](SHOP_CABLE_MAX));
      if (id === 'track' && n + this.tilesOf(b, isRail) >= TRACK_MAX) return no(T.track(TRACK_MAX));
      if (id === 'pipe' && n + this.tilesOf(b, isPipe) >= PIPE_MAX) return no(T.pipe(PIPE_MAX));
    } else {
      if (id === 'freight' && !side && this.ownStations(b).length + (b.plans ?? []).filter((q) => q.id === id && !q.side).length >= STATIONS_MAX)
        return no(copy.marsBase.cant.stations(STATIONS_MAX));
      if (isDomeId(id) && [...this.placed(b), ...(b.plans ?? [])].filter((q) => isDomeId(q.id)).length >= DOMES_MAX)
        return no(copy.marsBase.cant.domes(DOMES_MAX));
      if (this.plansFull(b)) return { ok: false, msg: copy.marsBase.cant.plans(PLANS_MAX), kind: 'info' };
      if (this.def(id).unique && (this.hasModule(b, id) || b.plans?.some((q) => q.id === id)))
        return { ok: false, msg: copy.moonEvents.moonBases.baseOnlyGetsOne(this.def(id).name.toLowerCase()), kind: 'info' };
    }
    const r = this.fits(b, tool, x, y);
    if (!r.ok) return r;
    const o = footprintOrigin(TOOLS[tool], x, y);
    return this.outlined(b, { id, x: wrapX(o.x0), y: o.y0, shop: true, ...(side ? { side } : {}) }, now);
  }
  private outlined(b: MarsRec, k: MarsPlan, now: number): BuildResult {
    b.plans = [...(b.plans ?? []), k];
    this.fitHoused(b, now); // (the workshop at work draws power: a habitat may get less)
    this.planned(b);
    return { ok: true, cost: 0 };
  }
  /** (a rover standing there drives off first; one at work is waited for) */
  protected override raise(b: MarsRec, k: MarsPlan, now: number): boolean {
    if (isLineId(k.id)) {
      const line = LINE_TOOL[k.id];
      return this.onPlan(b, k, () => {
        const r = applyBuildRules(this.surface!.world, this.builder(b), line, k.x, k.y, this.cableRules);
        if (r.ok) this.fitHoused(b, now); // (grids joined: one short of power can take a habitat's)
        return r;
      }).ok;
    }
    if (isRoomId(k.id)) return this.raiseRoom(b, k, k.id);
    const d = planRect(k),
      id = k.id,
      c = clickFor(d.w, d.h, d.x, d.y);
    const on = (m: Machine): boolean => wrapX(m.pose.x - d.x) < d.w && m.pose.y >= d.y && m.pose.y < d.y + d.h;
    for (const o of this.bases.values()) if (o.machines.some((q) => !q.lost && q.running && on(q.m))) return false;
    this.moveOff(d, now);
    return this.onPlan(b, k, () => {
      const r = this.setUp(b, null, id, this.toolOf(id, k), c.x, c.y, now, true);
      if (r.ok && isDomeId(id)) (b.domes ??= {})[key(d.x, d.y)] = newDome(id);
      return r;
    }).ok;
  }
  // ---- domes (shared domebase.ts) ----

  /** The dome on (x, y), any tile of it. */
  private domeAt(b: MarsRec, x: number, y: number): { k: string; x: number; y: number; d: BaseDome } | null {
    const at = this.surface?.world.buildings.at(wrapX(x), y),
      d = at && b.domes?.[key(at.x, at.y)];
    return at && d ? { k: key(at.x, at.y), x: at.x, y: at.y, d } : null;
  }
  // ---- freight stations (shared marsstation.ts) ----

  /** b's freight stations and docks: where their trains stop, and which dome each is at (one whose dome is gone: left out). */
  private stationsOf(b: MarsRec): FreightStop[] {
    const { buildings } = this.surface!.world;
    return this.placed(b).flatMap((p): FreightStop[] => {
      if (isSteelWork(p.id)) {
        const { flat, at, stop } = DOCKS[p.id];
        return [{ id: p.key, works: p.id, x: p.x + (flat ? stop : at), y: p.y + (flat ? at : stop) }];
      }
      const at = p.id === 'freight' && buildings.at(p.x, p.y);
      if (!at) return [];
      const side = stationSide(at.kind),
        dome = stationDome(buildings, at),
        s = stationStop(side);
      if (side && !dome) return [];
      return [{ id: p.key, ...(dome ? { dome: key(dome.x, dome.y) } : {}), x: p.x + s.x, y: p.y + s.y }];
    });
  }
  /** ... those of the base's own, at no dome. */
  private ownStations(b: MarsRec): Placed[] {
    return this.placed(b).filter((p) => p.id === 'freight' && !stationSide(this.surface!.world.buildings.at(p.x, p.y)!.kind));
  }
  /** The gate of a dome of b's that a freight station clicked at (x, y) goes at; null: none, it is the base's own. */
  private gateAt(b: MarsRec, x: number, y: number): ReturnType<typeof gateAt> {
    const domes = Object.entries(b.domes ?? {}).map(([k, d]) => ({ id: d.id, x: Number(k.split(',')[0]), y: Number(k.split(',')[1]) }));
    return gateAt(domes, x, y, (tx, ty) => isStationKind(this.surface?.world.buildings.at(tx, ty)?.kind ?? '') || planAt(b.plans, tx, ty)?.id === 'freight');
  }
  /** Freight stations from before they were halls (3x2 beside their track, till Dec 24): each is the base's new one over
   *  the track it loaded at, or else on its own ground, where one fits; where none does, its steel is back in the stores.
   *  The track under the new one comes back as steel too, the rest stays. Once: what it leaves is the new size. */
  private growStations(): void {
    const w = this.surface?.world;
    if (!w) return;
    const def = this.def('freight');
    for (const old of w.buildings.resized()) {
      if (moduleOfKind(old.kind) !== 'freight') continue;
      const b = this.baseAt(Math.floor((old.x + 1) / CHUNK), Math.floor((old.y + 1) / CHUNK)),
        k = key(old.x, old.y);
      clearFootprint(w, { cx: old.x + 1, cy: old.y + 1, w: old.w, h: old.h }, () => DIRT);
      if (!b) continue;
      const row = old.y + old.h;
      const spots = [-1, 0, -2, -3, 1].map((dx) => ({ x: old.x + dx, y: row })).concat([-1, 0, -2].map((dx) => ({ x: old.x + dx, y: old.y })));
      // (its track may lie along it, but not turn off under it; no cable is built over)
      const onTrack = ({ x, y }: { x: number; y: number }): number[] | null => {
        const under: number[] = [];
        for (let i = 0; i < def.w; i++) {
          if ([y, y + 1].some((q) => planAt(b.plans, x + i, q) || w.get(x + i, q) & CONDBIT)) return null;
          if (!isRail(w.get(x + i, y))) continue;
          if (isRail(w.get(x + i, y - 1)) || isRail(w.get(x + i, y + 1)) || isPipe(w.get(x + i, y))) return null;
          under.push(x + i);
        }
        return under;
      };
      const put = (s: { x: number; y: number }, dry: boolean): boolean => {
        const under = onTrack(s);
        if (!under) return false;
        const was = under.map((x) => w.get(x, s.y));
        for (const x of under) w.set(x, s.y, DIRT);
        const ok = applyBuildRules(dry ? this.dry()! : w, this.builder(b), moduleTool('freight'), s.x + 1, s.y + 1, this.rules).ok;
        if (dry || !ok) under.forEach((x, i) => w.set(x, s.y, was[i]));
        else for (let n = under.length; n > 0; n--) b.goods = shopTake('track', b.goods, MARS_BASE, 1);
        return ok;
      };
      const fit = spots.filter((s) => put(s, true));
      const conducts = (x: number, y: number): boolean => !!(w.get(x, y) & CONDBIT) || !!w.buildings.at(x, y);
      // (by power: one that touches a line or another module)
      const live = (s: { x: number; y: number }): boolean => {
        for (let i = -1; i <= def.w; i++)
          for (let j = -1; j <= def.h; j++) {
            if ((i < 0 || i === def.w) === (j < 0 || j === def.h)) continue;
            if (conducts(s.x + i, s.y + j)) return true;
          }
        return false;
      };
      const at = fit.find((s) => s.y === row && live(s)) ?? fit.find((s) => s.y === row) ?? fit.find(live) ?? fit[0];
      const sw = b.switches[k],
        made = !!b.made?.includes(k);
      delete b.switches[k];
      b.made = b.made?.filter((q) => q !== k);
      if (at) {
        const lit = live(at);
        put(at, false);
        // (over its track, off the cable that came to the old one: that goes on to it over the old one's ground)
        if (!lit && at.y === row) {
          const way = [1, 2]
            .flatMap((n) => Array.from({ length: def.w }, (_, i) => ({ n, x: at.x + i })))
            .find(({ n, x }) => {
              const ends = conducts(x - 1, row - n) || conducts(x + 1, row - n) || conducts(x, row - n - 1);
              return ends && Array.from({ length: n }, (_, j) => row - 1 - j).every((y) => !w.get(x, y) && !planAt(b.plans, x, y));
            });
          for (let j = way?.n ?? 0; j > 0; j--) applyBuildRules(w, this.builder(b), 'wire', way!.x, row - j, this.cableRules);
        }
        if (sw) b.switches[key(at.x, at.y)] = sw;
        if (made) (b.made ??= []).push(key(at.x, at.y));
        log(`Mars base ${b.cityName}: its freight station at ${k} is a hall now, at ${key(at.x, at.y)}`);
      } else {
        b.goods = addGood(b.goods, 'steel', OLD_STATION_STEEL);
        log(`Mars base ${b.cityName}: no room for a hall where its freight station at ${k} stood: ${OLD_STATION_STEEL} t of steel back`);
      }
      this.dirty = true;
    }
  }

  /** The rooms outlined in the dome at (x, y), from its top-left. */
  private roomPlans(b: MarsRec, at: { x: number; y: number; d: BaseDome }): { k: MarsPlan; room: DomeRoom }[] {
    const { size: s } = DOMES[at.d.id];
    return (b.plans ?? []).flatMap((k) =>
      isRoomId(k.id) && k.x >= at.x && k.y >= at.y && k.x < at.x + s && k.y < at.y + s ? [{ k, room: { id: k.id, x: k.x - at.x, y: k.y - at.y } }] : [],
    );
  }
  /** An outline of room `id` clicked at (x, y), on the floor of a dome. */
  private outlineRoom(b: MarsRec, id: RoomId, x: number, y: number, now: number): BuildResult {
    if (this.plansFull(b)) return { ok: false, msg: copy.marsBase.cant.plans(PLANS_MAX), kind: 'info' };
    const at = this.domeAt(b, x, y),
      spot = at && roomSpot(at.d.id, [...at.d.rooms, ...this.roomPlans(b, at).map((q) => q.room)], id, wrapX(x) - at.x, y - at.y);
    if (!at || !spot) return { ok: false, msg: copy.marsBase.cant.roomSpot[at ? 'taken' : 'edge'], kind: 'info' };
    return this.outlined(b, { id, x: at.x + spot.x, y: at.y + spot.y, shop: true }, now);
  }
  private raiseRoom(b: MarsRec, k: MarsPlan, id: RoomId): boolean {
    const at = this.domeAt(b, k.x, k.y);
    if (!at || cantRoom(at.d.id, at.d.rooms, id, k.x - at.x, k.y - at.y)) return false;
    return this.onPlan(b, k, () => {
      at.d.rooms.push({ id, x: k.x - at.x, y: k.y - at.y });
      return { ok: true, cost: 0 };
    }).ok;
  }
  /** Why what was made of `id` doesn't fit in the stores as steel and glass, or null. */
  private noRoomBack(b: MarsRec, id: ShopId): string | null {
    const over = MATERIAL_IDS.filter((m) => (MARS_BASE.recipes[id]?.[m] ?? 0) > this.storeRoom(b, m) + 1e-6);
    return over.length ? copy.moonEvents.moonBases.noRoomFor(over) : null;
  }
  /** Pick up on a dome: the room clicked, or an empty dome itself, back into steel and glass. Why it can't be, or null:
   *  gone (`dome`: that is the module's to do). */
  private takeRoom(b: MarsRec, at: NonNullable<ReturnType<MarsBases['domeAt']>>, x: number, y: number, now: number): BuildResult | 'dome' {
    const no = (msg: string): BuildResult => ({ ok: false, msg, kind: 'info' });
    const { d } = at,
      r = roomAt(d.rooms, wrapX(x) - at.x, y - at.y);
    if (!r) {
      if (d.rooms.length) return no(copy.marsBase.cant.domeInUse);
      if (this.stationsOf(b).some((s) => s.dome === at.k)) return no(copy.marsBase.cant.domeStations);
      const full = this.noRoomBack(b, d.id);
      if (full) return no(full);
      const atGate = (k: MarsPlan): boolean => {
        const g = k.side && gateStation(DOMES[d.id].size, at.x, at.y, k.side);
        return !!g && g.x === k.x && g.y === k.y;
      };
      for (const k of [...this.roomPlans(b, at).map((q) => q.k), ...(b.plans ?? []).filter(atGate)]) this.unplan(b, k, now);
      return 'dome';
    }
    const rooms = d.rooms.filter((q) => q !== r),
      out = d.people - domeBeds(rooms);
    if (out > 0) {
      // (its people need a bed: in the habitats, or the other domes)
      const { lb, f } = this.flowsNow(b, now),
        here = lb.keys.indexOf(at.k);
      if (out > f.room - (f.running.includes(here) ? (lb.modules[here].beds ?? 0) : 0) - (b.crew - d.people))
        return no(copy.moonEvents.cantClear.crewLiveHere(out));
    }
    const full = this.noRoomBack(b, r.id);
    if (full) return no(full);
    d.rooms = rooms;
    if (out > 0) d.people -= out;
    d.workers = Math.min(d.workers, d.people, domeJobs(rooms));
    b.goods = shopTake(r.id, b.goods, MARS_BASE, 1);
    this.settle(b);
    this.fitHoused(b, now);
    this.planned(b);
    return { ok: true, cost: 0 };
  }
  protected override takeUp(b: MarsRec, x: number, y: number, now: number, keep = true, gone = false): BuildResult {
    const at = this.domeAt(b, x, y),
      w = this.surface!.world;
    if (at && !gone) {
      const r = this.takeRoom(b, at, x, y, now);
      if (r !== 'dome') return r;
    }
    // (a smelter's steel goes to the stores: with no room there it stays. A heap of soil is left on the ground)
    const on = w.buildings.at(x, y),
      k = on && key(on.x, on.y),
      steel = (k && b.works?.[k]?.steel) || 0;
    if (!gone && steel > this.storeRoom(b, 'steel') + 1e-6) return { ok: false, msg: copy.moonEvents.moonBases.noRoomFor(['steel']), kind: 'info' };
    // (track, pipe: their steel back; what they cross comes up with them)
    const was = w.buildings.at(x, y) ? 0 : (w.get(x, y) ?? 0),
      lines = [...(isRail(was) ? (['track'] as const) : []), ...(isPipe(was) ? (['pipe'] as const) : [])];
    const r = super.takeUp(b, x, y, now, keep, gone);
    if (!r.ok) return r;
    if (at) delete b.domes![at.k];
    if (k && b.works?.[k]) {
      delete b.works[k];
      if (steel && !gone) b.goods = addGood(b.goods, 'steel', steel);
    }
    if (lines.length) {
      for (const id of lines) b.goods = shopTake(id, b.goods, MARS_BASE, 1);
      this.settle(b);
      this.planned(b);
    }
    return r;
  }
  protected override crewLeave(b: MarsRec, n: number): void {
    super.crewLeave(b, n);
    if (b.domes) fitPeople(Object.values(b.domes), b.crew);
  }

  // ---- their life support ----

  /** The tiles of a line (`is`) on b's land. */
  private tilesOf(b: MarsRec, is: (v: number) => boolean): number {
    const w = this.surface?.world,
      land = this.landOf(b);
    let n = 0;
    if (w && land) eachTile(land, (x, y) => is(w.get(x, y)) && n++);
    return n;
  }
  /** Its freight lines (marsfreight.ts), worked out again when its track, stations or domes may have changed. */
  private linesOf(b: MarsRec): FreightLine[] {
    const w = this.surface?.world,
      land = this.landOf(b);
    if (!w || !land) return [];
    const stations = this.stationsOf(b),
      own = stations.filter((s) => !s.dome && !s.works).length;
    if (!own || own === stations.length) return [];
    const net = trackNet(w, land);
    let track = '';
    eachTile(land, (x, y) => {
      if (net.track(x, y) !== undefined) track += `${tileKey(x, y)}:${w.get(x, y) & LOMASK} `;
    });
    const of = `${track}|${stations.map((s) => `${s.id}:${s.dome ?? s.works ?? ''}`).join(' ')}`,
      was = this.lines.get(b.id);
    if (was?.of === of) return was.lines;
    const lines = freightLines(net, stations);
    this.lines.set(b.id, { of, lines });
    return lines;
  }
  private readonly lines = new Map<string, { of: string; lines: FreightLine[] }>();

  /** Its pieces of pipe (marspipe.ts), worked out again when its pipes or what they end at may have changed. */
  private pipesOf(b: MarsRec): PipePiece[] {
    const w = this.surface?.world,
      land = this.landOf(b);
    if (!w || !land) return [];
    let of = '';
    eachTile(land, (x, y) => {
      if (isPipe(w.get(x, y))) of += `${tileKey(x, y)}:${w.get(x, y) & LOMASK} `;
    });
    if (!of) return [];
    of += this.placed(b)
      .map((p) => `${p.id}${p.key}`)
      .join(' ');
    const was = this.pipes.get(b.id);
    if (was?.of === of) return was.pieces;
    const pieces = pipePieces(w, land);
    this.pipes.set(b.id, { of, pieces });
    return pieces;
  }
  private readonly pipes = new Map<string, { of: string; pieces: PipePiece[] }>();
  /** Is the tank at key `k` one for water? */
  private waterTank(b: MarsRec, k: string): boolean {
    return b.switches[k]?.holds === 'water';
  }
  /** The air of each of its air plants (`plants`: their keys). */
  private plantAir(b: MarsRec, plants: readonly string[]): Record<string, Kept> {
    const old = b.air && { kg: b.air.kg / plants.length, earth: b.air.earth / plants.length };
    return Object.fromEntries(plants.map((k) => [k, b.airs?.[k] ?? old ?? kept()]));
  }
  private plantKeys(b: MarsRec): string[] {
    return this.placed(b)
      .filter((p) => p.id === 'airplant')
      .map((p) => p.key);
  }
  /** What the pipes carry into the domes now: the air of the plants on each piece, and the water the base's crew can
   *  spare, up to what the domes hold. In place. */
  private flowPipes(b: MarsRec): void {
    const pieces = this.pipesOf(b).filter((p) => p.domes.length);
    if (!pieces.length || !b.domes) return;
    const domes = (keys: readonly string[]): BaseDome[] => keys.flatMap((k) => (b.domes![k] ? [b.domes![k]] : []));
    for (const p of pieces) {
      const plants = p.plants.filter((k) => b.airs?.[k]),
        had = allKept(plants.map((k) => b.airs![k]));
      if (had.kg <= 0) continue;
      const left = fillDomes(had, 'air', domes(p.domes)),
        part = left.kg / had.kg;
      // (as much of each plant's: what is left of the Earth's stays by how much each had)
      for (const k of plants) {
        const a = b.airs![k];
        b.airs![k] = kept(a.kg * part, had.earth > 0 ? (left.earth * a.earth) / had.earth : 0);
      }
    }
    const wet = pieces.filter((p) => p.mines.length || p.tanks.some((k) => this.waterTank(b, k)));
    if (!wet.length) return;
    const was = this.spare(b, 'water');
    this.spent(b, 'water', was, fillDomes(was, 'water', domes([...new Set(wet.flatMap((p) => p.domes))])));
  }
  /** What base b can do without of a supply: all in its stores but DOME_SPARE_DAYS of what those who live on them use,
   *  and the oxygen of the flight home of all but the domes' people. What Mars made first. */
  private spare(b: MarsRec, k: 'water' | 'oxygen' | 'food'): Kept {
    const fed = b.crew - domeFed(Object.values(b.domes ?? {})),
      day = k === 'water' ? CREW_WATER_KG_DAY : k === 'oxygen' ? CREW_O2_KG_DAY : CREW_FOOD_KG_DAY;
    const keep = fed * day * DOME_SPARE_DAYS + (k === 'oxygen' ? homeOxygen(this.flyBack(b), MARS_BASE) : 0);
    const all = b.stocks[k],
      kg = Math.max(0, all - (this.aboard(b)[k] ?? 0) - keep);
    return kept(kg, Math.max(0, kg - (all - Math.min(all, b.earth?.[k] ?? 0))));
  }
  /** `was` of a supply is `is` now: the base's stocks, and how much of them came from the Earth, follow. */
  private spent(b: MarsRec, k: 'water' | 'oxygen' | 'food', was: Kept, is: Kept): void {
    b.stocks[k] = Math.max(0, b.stocks[k] + is.kg - was.kg);
    this.fromEarth(b, k, is.earth - was.earth);
  }
  private fromEarth(b: MarsRec, k: 'water' | 'oxygen' | 'food', kg: number): void {
    const n = Math.min(b.stocks[k], Math.max(0, (b.earth?.[k] ?? 0) + kg));
    if (n > 1e-6) (b.earth ??= {})[k] = n;
    else if (b.earth) delete b.earth[k];
  }
  protected override unload(b: MarsRec, manifest: Manifest, now: number, into?: LanderRec): Manifest {
    const rest = super.unload(b, manifest, now, into);
    for (const k of ['water', 'oxygen', 'food'] as const) if (manifest[k]) this.fromEarth(b, k, manifest[k]);
    return rest;
  }
  protected override lifeBase(b: MarsRec): LifeBase & { keys: string[] } {
    const lb = super.lifeBase(b),
      domes = Object.values(b.domes ?? {});
    // (with nothing to do they draw no power; the workshop has the meteorite to melt)
    if (this.toMelt(b)) for (const m of lb.modules) if (m.id === 'workshop') delete m.idle;
    if (lb.modules.some((m) => isSteelWork(m.id))) {
      const water = this.spare(b, 'water').kg;
      lb.modules.forEach((m, i) => {
        if (isSteelWork(m.id) && worksWait(m.id, this.worksAt(b, lb.keys[i]), water, STEP_H)) m.idle = true;
      });
    }
    const plants = lb.modules.filter((m) => m.id === 'airplant');
    if (!domes.length && !plants.length) return lb;
    lb.modules.forEach((m, i) => {
      const d = b.domes?.[lb.keys[i]];
      if (d) Object.assign(m, { kw: roomsKw(d.rooms), beds: domeRoom(d), people: d.people });
    });
    // (full, or no oxygen to spare: they stand still)
    if (plants.length) {
      const dry = this.spare(b, 'oxygen').kg < 1;
      lb.modules.forEach((m, i) => {
        if (m.id === 'airplant' && (dry || this.airFull(b, lb.keys[i]))) m.idle = true;
      });
    }
    return { ...lb, ...(domes.length ? { domed: Math.min(b.crew, domeFed(domes)), farmers: domeWorkers(domes) } : {}) };
  }
  protected override idleAs(b: MarsRec, id: ModuleId, k: string): 'unstaffed' | 'full' | 'dry' {
    if (id !== 'airplant') return 'unstaffed';
    return this.airFull(b, k) ? 'full' : 'dry';
  }
  private airFull(b: MarsRec, k: string): boolean {
    return this.plantAir(b, this.plantKeys(b))[k].kg >= AIR_PLANT.holds - 1;
  }
  /** (step by step with a dome, an air plant, a soil mine or a smelter: what they do goes between the base's own steps) */
  protected override live(b: MarsRec, now: number): void {
    if (gridFloor(now) <= b.lifeAt) return this.liveOn(b, now);
    if (!b.domes && !b.air && !b.airs && !b.works && !this.placed(b).some((p) => p.id === 'airplant' || isSteelWork(p.id))) return this.liveOn(b, now);
    while (gridFloor(now) > b.lifeAt) {
      const from = b.lifeAt;
      this.liveOn(b, Math.min(now, from + LIFE_STEP_MS));
      if (b.lifeAt <= from) break;
      if (!b.emergency) this.liveDomes(b, from, b.lifeAt);
    }
  }
  private liveOn(b: MarsRec, now: number): void {
    super.live(b, now);
    if (b.earth) for (const k of ['water', 'oxygen', 'food'] as const) if (b.earth[k]) this.fromEarth(b, k, 0);
  }
  /** Base b's air plants, pipes, soil mines, smelters, trains and domes from `from` to `to`, a life step. */
  private liveDomes(b: MarsRec, from: number, to: number): void {
    const hours = (to - from) / H;
    const { lb, f } = this.flowsNow(b, to);
    const runs = new Set(f.running.map((i) => lb.keys[i]));
    const plants = lb.keys.filter((_, i) => lb.modules[i].id === 'airplant');
    const airs = this.plantAir(b, plants);
    delete b.air;
    if (plants.length) b.airs = airs;
    else delete b.airs;
    const domes = Object.entries(b.domes ?? {});
    // (once; with AIR_SPEED, again and again till that much is made: a plant holds no more than AIR_PLANT.holds)
    const full = (AIR_PLANT.holds / AIR_PLANT.airDay) * 24;
    for (let left = hours * config.airSpeed; left > 1e-9; left -= full) {
      for (const k of plants) {
        if (!runs.has(k)) continue;
        const was = this.spare(b, 'oxygen'),
          r = airMade(was, 1, Math.max(0, AIR_PLANT.holds - b.airs![k].kg), Math.min(left, full));
        this.spent(b, 'oxygen', was, r.oxygen);
        b.airs![k] = addKept(b.airs![k], r.air);
      }
      if (domes.length) this.flowPipes(b);
    }
    this.liveWorks(b, lb, f, hours);
    for (const l of this.linesOf(b)) {
      if (!runs.has(l.stops[0].id)) continue;
      const rounds = freightRounds(l, from, to);
      if (!rounds) continue;
      this.haulSteel(b, l, rounds, lb.modules);
      const // (a station with no power isn't unloaded at; a dome with two counts once)
        served = [...new Set(l.stops.slice(1).flatMap((s) => (s.dome && b.domes![s.dome] && runs.has(s.id) ? [b.domes![s.dome]] : [])))];
      if (!served.length) continue;
      const was = { food: this.spare(b, 'food') };
      const r = haul(was, served, rounds, this.storeRoom(b, 'food'));
      r.domes.forEach((life, i) => (served[i].life = life));
      this.spent(b, 'food', was.food, r.spare.food);
    }
    this.dirty = true;
    if (!domes.length) return;
    const all = domes.map(([, d]) => d),
      living = domePeople(all),
      room = lb.modules.reduce((n, m, i) => n + (m.id === 'habitat' && runs.has(lb.keys[i]) ? HABITAT_ROOM : 0), 0);
    domesStep(
      all,
      domes.map(([k]) => runs.has(k)),
      { crew: b.crew, free: f.idle + domeWorkers(all), habitats: room },
      hours,
    );
    if (living !== domePeople(all)) this.fitHoused(b, to);
    if (all.some((d) => isSustained(d.life))) this.sustain(b);
  }
  // ---- steel (shared marssteel.ts) ----

  /** What the soil mine or smelter at key `k` holds. */
  private worksAt(b: MarsRec, k: string): Works {
    return b.works?.[k] ?? works();
  }
  /** Its soil mines dig and its smelters smelt for `hours`, as they run now (`f`). The oxygen goes into the tanks as far as they
   *  have room, the rest into the air. */
  private liveWorks(b: MarsRec, lb: LifeBase & { keys: string[] }, f: LifeFlows, hours: number): void {
    const all: Record<string, Works> = {};
    lb.modules.forEach((m, i) => {
      if (!isSteelWork(m.id)) return;
      const k = lb.keys[i],
        w = this.worksAt(b, k),
        staff = f.running.includes(i) ? f.workers[i] / this.def(m.id).workers : 0;
      all[k] = w;
      if (!staff) return;
      if (m.id === 'soilmine') {
        all[k] = dig(w, this.ironUnder(k, m.id), staff, hours);
        return;
      }
      const was = this.spare(b, 'water'),
        r = smelt(w, staff, hours, was.kg);
      all[k] = r.works;
      this.spent(b, 'water', was, takeKept(was, r.water).left);
      b.stocks.oxygen += Math.min(r.oxygen, this.storeRoom(b, 'oxygen', lb.modules));
    });
    if (Object.keys(all).length) b.works = all;
    else delete b.works;
  }
  /** How rich in iron the ground under the module at key `k` is, of the average (ironShare): at its middle. */
  private ironUnder(k: string, id: SteelWork): number {
    const [x, y] = k.split(',').map(Number),
      { w, h } = this.def(id);
    return ironShare(x + (w >> 1), y + (h >> 1));
  }
  /** `rounds` of line l's train between b's mines, its smelters and its stores. */
  private haulSteel(b: MarsRec, l: FreightLine, rounds: number, modules: LifeBase['modules']): void {
    const at = (id: SteelWork): string[] => l.stops.flatMap((s) => (s.works === id ? [s.id] : []));
    const mines = at('soilmine'),
      smelters = at('smelter');
    if (!smelters.length) return;
    const on = (keys: readonly string[]): Works[] => keys.map((k) => this.worksAt(b, k));
    const r = haulSteel(on(mines), on(smelters), rounds, this.storeRoom(b, 'steel', modules));
    [...mines, ...smelters].forEach((k, i) => ((b.works ??= {})[k] = [...r.mines, ...r.smelters][i]));
    if (r.steel > 0) b.goods = addGood(b.goods, 'steel', r.steel);
  }
  /** Its soil mines and smelters, for its panel. */
  private worksInfo(b: MarsRec, now: number): WorksInfo[] {
    const placed = this.placed(b).filter((p) => isSteelWork(p.id));
    if (!placed.length) return [];
    const { lb, f } = this.flowsNow(b, now),
      runs = new Set(f.running.map((i) => lb.keys[i])),
      lines = this.linesOf(b);
    return placed.map((p) => {
      const line = lines.find((l) => l.stops.some((s) => s.id === p.key));
      const train = !line ? 'track' : !runs.has(line.stops[0].id) ? 'off' : line.stops.some((s) => s.works === 'smelter') ? 'runs' : 'smelter';
      return { id: p.id as SteelWork, x: p.x, y: p.y, ...this.worksAt(b, p.key), train };
    });
  }

  // ---- its iron meteorite (shared marssteel.ts) ----

  /** The base whose meteorite lies on (x, y). */
  private meteoriteAt(x: number, y: number): MarsRec | null {
    for (const b of this.bases.values()) if (b.meteorite?.at === 'ground' && b.meteorite.y === y && b.meteorite.x === wrapX(x)) return b;
    return null;
  }
  /** Could b's meteorite lie on (x, y)? Clear, open ground, with nothing on it, in no other base's plot. */
  private meteoriteFits(b: MarsRec, x: number, y: number): boolean {
    const w = this.surface?.world;
    if (offMap(y) || !w || w.buildings.at(wrapX(x), y) || !isDirt(w.get(wrapX(x), y)) || this.blockedAt(wrapX(x), y)) return false;
    for (const o of this.bases.values()) if (o !== b && onPlots(landPlots(o), x, y)) return false;
    return true;
  }
  /** b's meteorite where it was all along: out past a corner of its plot. */
  private placeMeteorite(b: MarsRec): void {
    if (!this.heights || !this.surface || b.cx === null || b.cy === null) return;
    b.meteorite = null; // (its old tile is free again)
    const at = meteoriteSpot(this.heights, { cx: b.cx, cy: b.cy }, homeOf(b.site), (x, y) => !onPlots(landPlots(b), x, y) && this.meteoriteFits(b, x, y));
    if (at) b.meteorite = { at: 'ground', ...at };
    else warn(`Mars base ${b.cityName}: no place for its meteorite`);
    this.dirty = true;
  }
  /** Base b has a plot now: any other's meteorite lying in it lies elsewhere. */
  private offPlot(b: MarsRec): void {
    for (const o of this.bases.values())
      if (o !== b && o.meteorite?.at === 'ground' && onPlots(landPlots(b), o.meteorite.x, o.meteorite.y)) this.placeMeteorite(o);
  }
  /** Has b's workshop the meteorite to melt: in it, or lying in the base? */
  private toMelt(b: MarsRec): boolean {
    const m = b.meteorite;
    return m?.at === 'shop' || (m?.at === 'ground' && onPlots(plotsOf(b), m.x, m.y));
  }
  /** (the meteorite first, then what is outlined) */
  protected override shopRan(b: MarsRec, hours: number): void {
    if (this.toMelt(b)) {
      const was = b.meteorite!,
        had = was.at === 'shop' ? was.hours : 0,
        h = Math.min(hours, METEORITE.hours - had);
      hours -= h;
      b.meteorite = { at: 'shop', hours: had + h };
      if (was.at === 'ground') this.marsHooks.bases(); // (off the ground)
      if (had + h >= METEORITE.hours - 1e-6) this.melted(b);
    }
    super.shopRan(b, hours);
  }
  /** b's workshop has melted its meteorite: the first steel made on Mars. */
  private melted(b: MarsRec): void {
    b.meteorite = { at: 'made' };
    b.goods = addGood(b.goods, 'steel', METEORITE.steel);
    const shop = this.placed(b).find((p) => p.id === 'workshop');
    if (shop) this.stowCrates(b, shop); // (the stores full: a crate by the workshop)
    log(`Mars base ${b.cityName}: its meteorite is ${METEORITE.steel} t of steel`);
    this.marsHooks.bases(); // (its workshop melts no more)
    if (b.ownerId) this.marsHooks.steel(b.ownerId);
  }
  /** Rover r's arm lets go of the meteorite onto (x, y): into its base's workshop there, or on the ground. Why not, or null. */
  private dropMeteorite(b: MarsRec, r: Mach, x: number, y: number): Why | null {
    const on = offMap(y) ? undefined : this.surface!.world.buildings.at(x, y);
    if (on && moduleOfKind(on.kind) === 'workshop' && onPlots(plotsOf(b), x, y)) b.meteorite = { at: 'shop', hours: 0 };
    else if (this.meteoriteFits(b, x, y)) b.meteorite = { at: 'ground', x, y };
    else return 'blocked';
    delete r.carry;
    return this.acted(b);
  }
  /** Rover r is lost with the meteorite in its arm: it lies on the free ground nearest it, or back where it was found. */
  private loseMeteorite(b: MarsRec, r: Mach): void {
    delete r.carry;
    const { x, y } = r.m.pose,
      near = this.heights && reachable(this.heights, x, y, OFF_R);
    for (let d = 1; near && d <= OFF_R; d++)
      for (let j = -d; j <= d; j++)
        for (let i = -d; i <= d; i++)
          if (Math.max(Math.abs(i), Math.abs(j)) === d && near.has(x + i, y + j) && this.meteoriteFits(b, x + i, y + j)) {
            b.meteorite = { at: 'ground', x: wrapX(x + i), y: y + j };
            return;
          }
    this.placeMeteorite(b);
  }
  /** A dome of b's has lived on what Mars makes for SUSTAINED_SOLS: its city's milestone, once. */
  private sustain(b: MarsRec): void {
    if (b.sustained || !b.ownerId) return;
    b.sustained = true;
    log(`Mars base ${b.cityName}: a dome sustains itself`);
    this.marsHooks.sustained(b.ownerId);
  }

  /** What the workshop put in outline `k`, back in the stores. */
  private giveBack(b: MarsRec, k: MarsPlan): void {
    if (k.done === undefined) return;
    b.goods = shopBack(k, b.goods, MARS_BASE);
    this.settle(b);
  }
  /** The crates of module `mod` the base has: packed on its plot, or in its rovers' arms. */
  private cratesOf(b: MarsRec, mod: ModuleId): number {
    return (b.stock[mod] ?? 0) + b.machines.filter((r) => !r.lost && r.carry === mod).length;
  }
  /** Blueprints with no crate left to back them (used, scrapped): the latest go. */
  private prunePlans(b: MarsRec): void {
    if (!b.plans?.length) return;
    const left = new Map<ModuleId, number>();
    const keep = b.plans.filter((q) => {
      if (q.shop || !isModuleId(q.id)) return true;
      const n = left.get(q.id) ?? this.cratesOf(b, q.id);
      left.set(q.id, n - 1);
      return n > 0;
    });
    if (keep.length === b.plans.length) return;
    if (keep.length) b.plans = keep;
    else delete b.plans;
    this.planned(b);
  }
  /** Blueprint k taken away (an outline: what the workshop took for it comes back). */
  private unplan(b: MarsRec, k: MarsPlan, now: number): BuildResult {
    this.giveBack(b, k);
    b.plans = (b.plans ?? []).filter((q) => q !== k);
    if (!b.plans.length) delete b.plans;
    if (k.shop) this.fitHoused(b, now);
    this.planned(b);
    return { ok: true, cost: 0 };
  }
  /** Wreck w of b's cleared away (Pick up, Dec 22, the user): free. */
  private clearWreck(b: MarsRec, w: MarsRec['wrecks'][number]): BuildResult {
    b.wrecks = b.wrecks.filter((q) => q !== w);
    log(`Mars base ${b.cityName}: a wreck cleared at ${w.x},${w.y}`);
    this.save();
    this.marsHooks.map();
    return { ok: true, cost: 0 };
  }
  /** b's blueprints changed: saved, everyone's map, its owner's panel. */
  private planned(b: MarsRec): void {
    this.save();
    if (b.ownerId) this.marsHooks.mine(b.ownerId);
    this.marsHooks.bases();
  }
  /** Blueprint k built by `f` (out of the way while it is): used up if it was, kept if not. */
  private onPlan(b: MarsRec, k: MarsPlan, f: () => BuildResult): BuildResult {
    const was = b.plans ?? [];
    b.plans = was.filter((q) => q !== k);
    const r = f();
    if (!r.ok) b.plans = was;
    else {
      if (!b.plans.length) delete b.plans;
      this.planned(b);
    }
    return r;
  }
  /** p sends a lander of crew home (as many as it seats, as the tanks' fuel goes). Why not, or null. */
  marsSendHome(p: PlayerRecord, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    if (!b?.crew) return copy.marsBase.cant.noCrew;
    return this.sendHome(p, Math.min(MARS_BASE.crewSeats, b.crew, Math.max(1, this.fuelFor(b))), undefined, now);
  }

  private machineOf(p: PlayerRecord, mid: string): { b: MarsRec; r: Mach } | null {
    const b = this.baseOf(p.id),
      r = b?.machines.find((q) => q.id === mid);
    return b && r && !r.lost ? { b, r } : null;
  }
  /** Mayor p sends machine `mid` a program. Why not, or null. */
  uplink(p: PlayerRecord, mid: string, text: string, now = this.now()): string | null {
    const o = this.machineOf(p, mid);
    if (!o) return copy.marsRover.cant.noRover;
    const { b, r } = o;
    if (r.uplink) return copy.marsRover.cant.onItsWay;
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const { program, error } = parse(String(text), machineKit(solved, b.clean));
    if (error >= 0) return copy.marsRover.cant.line(error + 1);
    if (!program.length) return copy.marsRover.cant.empty;
    const memory = baseRoverMemory(solved);
    if (size(program) > memory) return copy.marsRover.cant.memory(memory);
    r.uplink = { program: programText(program), at: now, arrives: Math.max(r.landedAt, now + this.delay(b, now)) };
    this.saveNow();
    this.marsHooks.machine(p.id, r.id);
    this.marsHooks.mine(p.id);
    return null;
  }
  /** Mayor p sends machine `mid` Stop. */
  stop(p: PlayerRecord, mid: string, now = this.now()): string | null {
    const o = this.machineOf(p, mid);
    if (!o) return copy.marsRover.cant.noRover;
    o.r.stop ??= { at: now, arrives: Math.max(o.r.landedAt, now + this.delay(o.b, now)) };
    this.saveNow();
    this.marsHooks.machine(p.id, o.r.id);
    this.marsHooks.mine(p.id);
    return null;
  }

  // ---- time going by ----

  /** Is a machine running, or a command or a landing on its way? (Mars ticks each second then.) */
  busy(): boolean {
    for (const b of this.bases.values()) {
      if (Object.values(b.cargo).some((c) => c.land)) return true;
      for (const r of b.machines) if (!r.lost && (r.running || r.uplink || r.stop)) return true;
    }
    return false;
  }

  private readonly fastAt = new Map<MarsRec, number>();
  /** SHOP_SPEED: what base `b`'s workshops make on top of the usual, since the last tick (not by the life's ten minutes:
   *  a test sees it go up). */
  private shopFast(b: MarsRec, now: number): void {
    const ms = Math.min(60_000, now - (this.fastAt.get(b) ?? now));
    this.fastAt.set(b, now);
    if (ms <= 0 || !(shopPlans(b.plans).length || this.toMelt(b))) return;
    const n = this.life(b, now)?.modules.filter((m) => m.id === 'workshop' && m.state === 'running').length ?? 0;
    if (!n) return;
    this.shopRan(b, (n * (config.shopSpeed - 1) * ms) / 3_600_000);
    this.dirty = true;
    this.marsHooks.mine(b.ownerId ?? '');
  }

  tick(now = this.now()): void {
    let map = false;
    for (const b of this.bases.values()) {
      const id = b.ownerId ?? '';
      // (rockets whose flights are gone: failed on the climb)
      const flights = new Set(this.marsHooks.flights(id).map((f) => f.id));
      for (const fid of Object.keys(b.cargo))
        if (!flights.has(fid) && !b.cargo[fid].land) {
          delete b.cargo[fid];
          this.dirty = true;
          this.marsHooks.mine(id);
        }
      // the landings as their times come, each before the machines go on
      for (const [fid, c] of Object.entries(b.cargo))
        if (c.land && now >= c.land.down) {
          this.touchdown(b, fid, c, c.land.down);
          map = true;
        }
      // (its site a landing pad: a base saved before, or its site drilled since)
      if (b.zone === undefined && this.zoneUp(b, now)) map = true;
      if (b.meteorite === undefined) {
        this.placeMeteorite(b);
        this.marsHooks.bases();
      }
      this.claimPads(b);
      // the base's life (basecore.ts): power, the ice mine and fuel plant, the crew; then the crew's way out
      const was = b.lifeAt;
      this.live(b, now);
      if (config.shopSpeed > 1) this.shopFast(b, now);
      this.evac(b, now);
      this.checkMilestone(b, now);
      this.checkPeople(b, now);
      this.prunePlans(b);
      this.raiseMade(b, now);
      if (b.lifeAt !== was) this.dirty = true;
      // (crews home on Earth)
      while (b.home.length && b.home[0].at <= now) {
        const h = b.home.shift()!;
        this.dirty = true;
        // (one with a flight: its splashdown says so, launches.ts)
        if (!h.flight && h.n > 0) this.marsHooks.toast({ playerId: id, kind: 'success', big: true, msg: copy.marsBase.news.home(h.n) });
        this.marsHooks.mine(id);
      }
      let changed = false;
      for (const r of b.machines) {
        if (r.lost) continue;
        const before = r.log.length ? r.log[r.log.length - 1] : null;
        this.advance(b, r, now);
        const after = r.log.length ? r.log[r.log.length - 1] : null;
        const pct = Math.round((r.m.regs.P / ROVER_CAP) * 100),
          told = this.toldCharge.get(r.id);
        this.toldCharge.set(r.id, pct);
        if (after !== before) {
          changed = map = true;
          this.marsHooks.machine(id, r.id);
        } else if (told !== undefined && told !== pct) {
          changed = true;
          this.marsHooks.machine(id, r.id);
        }
      }
      if (changed) this.marsHooks.mine(id);
      // (pages hear of a landing early enough to show it from its start)
      for (const c of Object.values(b.cargo)) if (c.land && now >= c.land.down - CARGO_LANDING_MS - LANDING_LEAD_MS && c.land.at > b.told) map = true;
      b.told = now;
    }
    this.stormNews(now);
    if (map) this.marsHooks.map();
    if (this.dirty && Date.now() - this.savedAt >= SAVE_MS) this.saveNow();
  }

  /** b's crew, down to MARS_BASE.evac days of a supply: a lander of them flies home, as far as the fuel goes (the next
   *  when it is so again: Dec 20). */
  private evac(b: MarsRec, now: number): void {
    const e = MARS_BASE.evac!;
    if (b.crew <= 0 || b.emergency || b.cx === null) return;
    const fc = forecastLife(this.lifeBase(b), b.stocks, Math.max(now, b.lifeAt));
    if (!fc.runsOut || fc.runsOut.at - Math.max(now, b.lifeAt) > e.days * 24 * H) return;
    // (an empty one first; a loaded one's goods stay: liftOff)
    const crewed = b.landers.filter((q) => this.seatsIn(q) > 0);
    const l = crewed.find((q) => !q.aboard) ?? crewed[0];
    const n = Math.min(e.batch, b.crew, this.fuelFor(b, l), l ? this.seatsIn(l) : 0);
    if (!l || n <= 0) return;
    this.evacuating = true;
    try {
      this.leave(b, l, n, now);
    } finally {
      this.evacuating = false;
    }
    this.crewLeave(b, n);
    this.fitWorkers(b);
    this.changedNow(b, now);
    this.save();
    if (b.ownerId) this.marsHooks.mine(b.ownerId);
    this.marsHooks.bases();
  }

  /** Rocket c of b touches down: on its pad, or (the first) on the bare ground; what it brought round it. */
  private touchdown(b: MarsRec, fid: string, c: Cargo, t: number): void {
    const l = c.land!;
    const id = b.ownerId ?? '';
    delete b.cargo[fid];
    this.marsHooks.landed(fid);
    this.live(b, t);
    // (any rover under it, any city's, is crushed: Dec 22, the user)
    this.crush({ x: l.x, y: l.y, w: 3, h: 3 }, t);
    // (a starter load comes down whole, pad or no pad: Dec 23, the user)
    if (l.bare && c.load === undefined && this.rand() < MARS_BASE.bareCrashOdds) return this.crash(b, l, t);
    const world = this.surface?.world;
    let at: Rect = { x: l.x, y: l.y, w: 3, h: 3 };
    if (l.pad) {
      const [px, py] = l.pad.split(',').map(Number);
      at = { x: px, y: py, w: 5, h: 5 };
      b.landers.push({ pad: l.pad, ...(c.crew ? {} : { cargo: true as const }) });
    } else {
      // (its own building on the bare ground: a crew lander only from the dev hooks)
      const kind = c.crew ? MARS_CREW_LANDER_KIND : 'mars_lander';
      const click = clickFor(3, 3, l.x, l.y);
      if (!world || !applyBuildRules(world, this.builder(b), kind as ToolId, click.x, click.y, { moonBase: true }).ok)
        warn(`Mars base ${b.cityName}: no room for the lander at ${l.x},${l.y}`);
      b.landers.push({ pad: null, at: key(l.x, l.y), ...(c.crew ? {} : { cargo: true as const }) });
    }
    const lander = b.landers[b.landers.length - 1];
    this.blast(b, l.pad ?? null, l);
    // (the first cargo down: the survey rover, parked, joins the base as its first rover, Dec 20; still surveying (a
    // Base Building rocket, Dec 22), once its survey is complete: surveyParked)
    const first = !b.clean;
    if (first) this.join(b, id, t);
    // the crew
    if (c.crew) {
      b.crew += c.crew;
      b.trip = c.trip ?? b.trip;
      this.seat(b);
    }
    // what it brought (a crew rocket: its crew's days of supplies too): machines drive off; modules stay packed, crates
    // round it; cable to the stock; goods to the stores, or they stay aboard till there is room (settle)
    const m = c.crew ? addManifest(c.manifest, crewSupplies(c.crew, MARS_BASE.crewSupplyDays)) : c.manifest;
    const spots = this.aroundLander(b, at);
    let machines = 0,
      crates = 0;
    for (let i = 0; i < (m.rover ?? 0); i++) {
      const s = spots.shift();
      if (!s) break;
      this.addMachine(b, s.x, s.y, s.dir, t);
      machines++;
    }
    const modules = this.unload(b, m, t, lander);
    delete modules.rover;
    b.stock = addManifest(b.stock, modules);
    for (const k of MARS_BASE.modules)
      for (let i = 0; i < (m[k] ?? 0); i++) {
        this.stocked(b, k, at);
        crates++;
      }
    this.settle(b);
    b.clean = true;
    if (b.emergency) this.relieve(b, t);
    this.changedNow(b, t);
    this.save();
    log(`${b.cityName}'s lander touched down on Mars at ${l.x},${l.y}${c.crew ? ` with ${c.crew} crew` : ''}`);
    // (its news goes to where it came down)
    const down = this.onWorld(l);
    if (c.crew) {
      this.marsHooks.toast({ playerId: id, kind: 'success', big: true, msg: copy.marsBase.news.crewDown(c.crew), ...down });
      this.marsHooks.toast({ playerId: '*', except: id, kind: 'info', msg: copy.marsBase.news.sCrewDown(b.cityName), ...down });
    } else {
      this.marsHooks.toast({ playerId: id, kind: 'success', big: true, msg: copy.marsBase.news.down(machines, crates), ...down });
      this.marsHooks.toast({ playerId: '*', except: id, kind: 'info', msg: copy.marsBase.news.sDown(b.cityName), ...down });
    }
    if (first) this.marsHooks.toast({ playerId: id, kind: 'success', msg: copy.marsBase.news.clean, ...this.atBase(b) });
    this.marsHooks.mine(id);
    this.marsHooks.bases();
    this.saveNow();
  }
  /** Open ground round a lander (its footprint `at`) for its machines to drive off to, nearest first, each facing out. */
  private aroundLander(b: MarsRec, at: Rect): { x: number; y: number; dir: Dir }[] {
    const out: { x: number; y: number; dir: Dir; d: number }[] = [];
    const w = this.surface?.world;
    for (let r = 1; r <= 6; r++)
      for (let y = at.y - r; y < at.y + at.h + r; y++)
        for (let x = at.x - r; x < at.x + at.w + r; x++) {
          const ring = Math.max(at.x - x, x - (at.x + at.w - 1), at.y - y, y - (at.y + at.h - 1));
          if (ring !== r || this.groundBlocked(x, y) || w?.buildings.at(wrapX(x), y) || out.some((q) => q.x === x && q.y === y)) continue;
          const dir = (y < at.y ? 0 : x >= at.x + at.w ? 1 : y >= at.y + at.h ? 2 : 3) as Dir;
          out.push({ x: wrapX(x), y, dir, d: r });
        }
    return out.sort((p, q) => p.d - q.d);
  }
  private addMachine(b: MarsRec, x: number, y: number, dir: Dir, t: number): Mach {
    const m = boot({ x, y, dir }, {}, ROVER_CAP);
    m.end = 'pass';
    const r: Mach = {
      id: crypto.randomUUID(),
      n: nextN(b.machines),
      m,
      program: '',
      running: false,
      busyUntil: t,
      clock: t,
      frac: 0,
      wear: 0,
      lost: false,
      look: null,
      nightAt: 0,
      uplink: null,
      stop: null,
      log: [],
      programs: [],
      tracks: [],
      landedAt: t,
    };
    b.machines.push(r);
    this.entry(r, t, 'LAND', -1, 0);
    return r;
  }

  /** Machine r up to `now`: its battery, what arrives, its instructions. */
  private advance(b: MarsRec, r: Mach, now: number): void {
    for (let n = 0; n < STEPS_A_TICK && !r.lost; n++) {
      const tStep = r.running ? r.busyUntil : Infinity,
        tUp = r.uplink?.arrives ?? Infinity,
        tStop = r.stop?.arrives ?? Infinity;
      const next = Math.min(tStep, tUp, tStop);
      if (next > now) {
        this.charge(b, r, now);
        return;
      }
      this.charge(b, r, next);
      if (r.lost) return;
      if (next === tStop) {
        r.stop = null;
        if (r.running) {
          halt(r.m, 'stop');
          r.running = false;
        }
        delete r.need;
        this.entry(r, next, 'STOP', r.m.pc, 0, { why: 'stop' });
      } else if (next === tUp) {
        const u = r.uplink!;
        r.uplink = null;
        const old = r.m.regs;
        r.m = boot(r.m.pose, {}, ROVER_CAP);
        Object.assign(r.m.regs, { P: old.P, L: old.L, D: old.D });
        r.program = u.program;
        delete r.need;
        this.programs.delete(r.id);
        r.running = true;
        r.busyUntil = next;
        this.entry(r, next, 'UP', 0, 0);
        r.programs.push({ seen: next, text: u.program });
        if (r.programs.length > 3) r.programs.shift();
      } else this.run(b, r, next);
      this.dirty = true;
    }
  }

  /** The battery from r.clock to `to`: by a powered grid it charges; else the sun charges one with no program and the
   *  heaters drain it at night, and empty at night it is hurt. */
  private charge(b: MarsRec, r: Mach, to: number): void {
    const { x, y } = r.m.pose;
    const cap = ROVER_CAP;
    const grid = this.chargeTiles(b).has(tileKey(x, y));
    while (r.clock < to) {
      const end = Math.min(to, r.clock + BASE_STEP_MS),
        mid = (r.clock + end) / 2,
        h = (end - r.clock) / H;
      const night = sunAt(x, y, mid) <= 0;
      if (grid) r.frac += GRID_CHARGE_WH * 6 * h;
      else if (night) r.frac -= HEAT_PER_H * h;
      else if (!r.running || r.need) r.frac += sunPower(x, y, mid) * h * 6;
      r.clock = end;
      const whole = Math.trunc(r.frac);
      if (!whole) continue;
      r.frac -= whole;
      const P = Math.max(0, Math.min(cap, r.m.regs.P + whole));
      if (P === r.m.regs.P) r.frac = 0;
      r.m.regs.P = P;
      if (!grid && night && P <= 0 && end - r.nightAt >= NIGHT_GAP_MS) {
        r.nightAt = end;
        r.wear = Math.min(ROVER_WORN, r.wear + WEAR.night);
        this.entry(r, end, 'NIGHT', -1, 0, { hurt: WEAR.night });
        this.checkLost(b, r, end);
        if (r.lost) return;
      }
    }
  }

  /** The ground machine r drives over and works on, at `t`. */
  private groundFor(b: MarsRec, r: Mach, t: number): Ground {
    const h = this.heights!;
    return {
      at: (x, y) => {
        if (offMap(y)) return AHEAD.edge;
        const p = r.m.pose;
        if (steep(h, p.x, p.y, x, y)) return AHEAD.edge;
        return this.aheadAt(x, y, r.id);
      },
      ice: (x, y) => iceAt(h, x, y),
      sun: (mm) => sunPower(mm.pose.x, mm.pose.y, t),
      act: (op, m) => this.act(b, r, op, m, t),
    };
  }

  /** An arm's or clean-up instruction: why it couldn't, or null. */
  private act(b: MarsRec, r: Mach, op: Op, m: Machine, t: number): Why | null {
    const w = this.surface?.world;
    const { x, y, dir } = m.pose;
    const ax = wrapX(x + DX[dir]),
      ay = y + DY[dir];
    if ((op === 'GRAB' || op === 'DROP' || op === 'CABLE') && !w) return 'act';
    if (op === 'GRAB') {
      if (r.carry) return 'full';
      const whose = this.meteoriteAt(ax, ay);
      if (whose) {
        if (whose !== b) return 'nothing';
        b.meteorite = { at: 'rover' };
        r.carry = 'meteorite';
        return this.acted(b);
      }
      const at = offMap(ay) ? undefined : w!.buildings.at(ax, ay);
      if (!at || !onPlots(plotsOf(b), ax, ay)) return 'nothing';
      const crate = crateOfKind(at.kind);
      if (crate) {
        // (a crate: off the ground into its arm, out of the base's cargo)
        clearFootprint(w!, { cx: at.x + 1, cy: at.y + 1, w: 1, h: 1 }, () => DIRT);
        b.stock = addManifest(b.stock, { [crate]: 1 }, -1);
        r.carry = crate;
        return this.acted(b);
      }
      const id = moduleOfKind(at.kind);
      if (!id || id === 'canister') return 'nothing';
      // (a cargo lander, empty: scrapped into a storage tank, freeing its pad; a crew lander waits for its crew)
      const k = key(at.x, at.y);
      const l = id === 'lander' ? this.landerAt(b, at) : b.landers.find((q) => id === 'pad' && q.pad === k);
      if (l && typeof l !== 'string') {
        if (!l.cargo) return 'nothing';
        if (l.aboard) return 'blocked';
        this.scrap(b, l, { x: at.x, y: at.y }, t);
        return this.acted(b);
      }
      if (id === 'lander' || isDomeId(id)) return 'nothing';
      const done = this.takeUp(b, ax, ay, t, false);
      if (!done.ok) return 'blocked';
      r.carry = id;
      return this.acted(b);
    }
    if (op === 'DROP') {
      // (facing a blueprint: the module built on it, if it is what the arm holds, and the blueprint used up (Dec 21);
      // else the crate set down on the tile ahead, still packed)
      const held = r.carry;
      if (!held) return 'empty';
      if (held === 'meteorite') return this.dropMeteorite(b, r, ax, ay);
      if (offMap(ay)) return 'blocked';
      const k = planAt(b.plans, ax, ay);
      if (k) {
        if (k.id !== held) return 'wrong';
        const d = planRect(k);
        const c = clickFor(d.w, d.h, d.x, d.y);
        if (!this.onPlan(b, k, () => this.setUp(b, null, held, this.toolOf(held, k), c.x, c.y, t)).ok) return 'blocked';
        this.giveBack(b, k);
        delete r.carry;
        return this.acted(b);
      }
      if (!onPlots(plotsOf(b), ax, ay)) return 'far';
      if (!applyBuildRules(w!, this.builder(b), crateKind(held) as ToolId, ax, ay, this.rules).ok) return 'blocked';
      b.stock = addManifest(b.stock, { [held]: 1 });
      delete r.carry;
      return this.acted(b);
    }
    if (op === 'CABLE') {
      if (!onPlots(plotsOf(b), x, y)) return 'far';
      if (w!.get(x, y) & CONDBIT) return 'laid';
      if ((b.stock.cable ?? 0) < 1) return 'noCable';
      const lay = (): BuildResult => applyBuildRules(w!, this.builder(b), 'wire', x, y, this.cableRules);
      // (an outline of it there: laid now)
      const on = planAt(b.plans, x, y);
      if (!(on?.id === 'cable' ? this.onPlan(b, on, lay) : lay()).ok) return 'blocked';
      if (on) this.giveBack(b, on);
      b.stock = addManifest(b.stock, { cable: 1 }, -1);
      this.fitHoused(b, t);
      return this.acted(b);
    }
    // (the clean-up: its kit says if it has it, the first cargo down or its level solved)
    if (op === 'SMASH' || op === 'FILL') return this.clearAhead(b.ownerId ?? '', op, m, r.id);
    return 'act';
  }
  /** Machine m of mayor `id` breaks the rock or fills the sand ahead of it (SMASH, FILL): a base's machine, or their
   *  survey rover before there is a base (marsrovers.ts; Dec 21). Anywhere it can reach, in a base or out of it: the
   *  ground is everyone's (Dec 20). Why it couldn't, or null. */
  clearAhead(id: string, op: 'SMASH' | 'FILL', m: Machine, self?: string): Why | null {
    const { x, y, dir } = m.pose;
    const ax = wrapX(x + DX[dir]),
      ay = y + DY[dir];
    const want = op === 'SMASH' ? AHEAD.rock : AHEAD.sand;
    const h = this.heights;
    const ground = h ? groundAt(h, ax, ay) : AHEAD.clear;
    if (offMap(ay) || this.surface?.world.buildings.at(ax, ay) || this.machineAt(ax, ay, self) || ground !== want) return op === 'SMASH' ? 'noRock' : 'noSand';
    if (this.clearedBy.size >= CLEARED_ALL_MAX || this.clearedOf(id) >= CLEARED_MAX) return 'clearedMax';
    const k = tileKey(ax, ay);
    this.clearedBy.set(k, id);
    this.cleared.add(k);
    this.dirty = true;
    this.marsHooks.bases();
    return null;
  }
  /** What a rover's arm did changed the base: everyone's map, its owner's panel. */
  private acted(b: MarsRec): null {
    this.save();
    if (b.ownerId) this.marsHooks.mine(b.ownerId);
    this.marsHooks.bases();
    return null;
  }
  /** How many tiles mayor id has cleared. */
  private clearedOf(id: string): number {
    let n = 0;
    for (const who of this.clearedBy.values()) if (who === id) n++;
    return n;
  }
  /** Every tile cleared: x, y pairs. */
  clearedTiles(): number[] {
    return [...this.clearedBy.keys()].flatMap((k) => [keyX(k), keyY(k)]);
  }

  /** Machine r's next instruction, starting at `t`. */
  private run(b: MarsRec, r: Mach, t: number): void {
    let p = this.programs.get(r.id);
    if (!p) this.programs.set(r.id, (p = parse(r.program).program));
    if (r.need) {
      if (r.m.regs.P < r.need) {
        r.busyUntil = t + BASE_STEP_MS;
        return;
      }
      delete r.need;
    }
    const m = r.m,
      before = poseKey(m),
      looked = r.look === before && m.regs.L === AHEAD.rock,
      held = r.carry;
    const from = { x: m.pose.x, y: m.pose.y };
    const ev = step(p, m, this.groundFor(b, r, t));
    if (!ev && m.why === 'power') {
      r.need = SPEC[p[m.pc].op].power;
      m.end = '';
      m.why = '';
      delete m.whyN;
      r.busyUntil = t + BASE_STEP_MS;
      this.entry(r, t, 'CHARGE', m.pc, 0);
      return;
    }
    if (!ev) {
      r.running = false;
      this.entry(r, t, 'DONE', m.pc, 0, { why: m.why });
      return;
    }
    if (m.pose.x !== wrapX(m.pose.x)) m.regs.X = m.pose.x = wrapX(m.pose.x);
    const ms = SPEC[ev.op].secs * 1000;
    r.busyUntil = t + ms;
    if (ev.op === 'LOOK') r.look = poseKey(m);
    else if (poseKey(m) !== before) r.look = null;
    let hurt = 0;
    if (m.why === 'rock' && !looked) hurt = WEAR.rock;
    else if (m.why === 'sand') hurt = WEAR.sand;
    else if (m.why === 'edge' && !offMap(m.pose.y + DY[ev.op === 'BCK' ? (m.pose.dir + 2) % 4 : m.pose.dir])) m.why = 'steep';
    if (from.x !== m.pose.x || from.y !== m.pose.y) {
      r.tracks.push(m.pose.x, m.pose.y, t);
      if (r.tracks.length > MACHINE_TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - MACHINE_TRACKS_MAX * 3);
    }
    if (hurt) r.wear = Math.min(ROVER_WORN, r.wear + hurt);
    if (m.end) r.running = false;
    const item = ev.op === 'GRAB' ? r.carry : ev.op === 'DROP' ? held : undefined;
    if (ev.op !== 'LABEL' && ev.op !== 'NOTE')
      this.entry(r, t, ev.op, ev.line, ms, {
        ...(ev.value !== undefined ? { value: ev.value } : {}),
        ...(m.end ? { why: m.why } : {}),
        ...(hurt ? { hurt } : {}),
        ...(item && !m.end ? { item } : {}),
      });
    this.checkLost(b, r, t);
  }

  /** The machines under a lander come down on `at` at t, every base's, and the survey rovers: wrecks. */
  private crush(at: Rect, t: number): void {
    const under = (x: number, y: number): boolean => wrapX(x - at.x) < at.w && y >= at.y && y < at.y + at.h;
    for (const b of this.bases.values()) for (const r of [...b.machines]) if (!r.lost && under(r.m.pose.x, r.m.pose.y)) this.wreck(b, r, t, true);
    this.marsHooks.crush(at, t);
  }
  /** A wreck left on b's ground: the oldest go past BASE_WRECKS_MAX. */
  private addWreck(b: MarsRec, w: MarsRec['wrecks'][number]): void {
    b.wrecks.push(w);
    if (b.wrecks.length > BASE_WRECKS_MAX) b.wrecks.splice(0, b.wrecks.length - BASE_WRECKS_MAX);
  }
  /** Worn out: it stops for good where it is, a wreck. */
  private checkLost(b: MarsRec, r: Mach, t: number): void {
    if (r.wear < ROVER_WORN || r.lost) return;
    this.wreck(b, r, t, false);
  }
  /** Machine r stops for good where it is, a wreck (worn out, or `crushed` by a lander); what it held goes back into
   *  the base's cargo, a crate. */
  private wreck(b: MarsRec, r: Mach, t: number, crushed: boolean): void {
    r.lost = true;
    r.running = false;
    r.uplink = r.stop = null;
    this.entry(r, t, 'LOST', -1, 0, { why: crushed ? 'crushed' : 'lost' });
    this.addWreck(b, { x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, at: t });
    if (r.carry === 'meteorite') this.loseMeteorite(b, r);
    else if (r.carry) {
      b.stock = addManifest(b.stock, { [r.carry]: 1 });
      this.stocked(b, r.carry, { x: r.m.pose.x, y: r.m.pose.y, w: 1, h: 1 });
      delete r.carry;
    }
    b.machines.splice(b.machines.indexOf(r), 1);
    this.save();
    const name = machineName(r.n);
    if (b.ownerId)
      this.marsHooks.toast({
        playerId: b.ownerId,
        kind: 'error',
        msg: crushed ? copy.marsBase.news.crushed(name) : copy.marsBase.news.lost(name),
        ...this.onWorld(r.m.pose),
      });
    if (crushed && b.ownerId) this.marsHooks.mine(b.ownerId);
    this.marsHooks.bases();
    log(`${b.cityName}'s Mars rover ${r.n} is ${crushed ? 'crushed' : 'lost'} at ${r.m.pose.x},${r.m.pose.y}`);
  }

  private entry(r: Mach, at: number, op: RoverLogEntry['op'], line: number, ms: number, more: Partial<RoverLogEntry> = {}): void {
    const g = r.m.regs;
    r.log.push({ at, seen: at, op, line, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, regs: [g.a, g.b, g.c, g.L, g.D, g.P], wear: r.wear, ms, ...more });
    if (r.log.length > MACHINE_LOG_MAX) r.log.splice(0, r.log.length - MACHINE_LOG_MAX);
    this.dirty = true;
  }

  // ---- what the pages are told ----

  /** A base as everyone sees it (the Moon's info, and Mars's own). */
  private info(b: MarsRec, now = this.now()): MarsBaseInfo {
    const parked = (cargo: boolean) =>
      b.landers.flatMap((l) => {
        if (!l.pad || !!l.cargo !== cargo) return [];
        const [x, y] = l.pad.split(',').map(Number);
        return [onPad({ x, y })];
      });
    const coming = Object.values(b.cargo).flatMap((c) =>
      c.land ? [{ x: c.land.x, y: c.land.y, down: c.land.down, ...(c.crew ? { crew: true as const } : {}) }] : [],
    );
    const cargo = parked(true);
    const leaving = (b.leaving ?? []).flatMap((q) =>
      now - q.at < LANDER_UP_MS ? [{ x: q.x, y: q.y, up: q.at, ...(q.cargo ? {} : { crew: true as const }) }] : [],
    );
    return {
      id: b.id,
      ownerId: b.ownerId,
      cityName: b.cityName,
      mayor: b.mayor,
      color: b.color,
      cx: b.cx,
      cy: b.cy,
      ...(b.plots?.length ? { plots: b.plots } : {}),
      launches: b.launches,
      complete: false,
      crew: b.crew,
      stranded: b.emergency ? { resource: b.emergency.resource, until: b.emergency.until } : null,
      lost: b.lost,
      modules: this.placed(b).filter((p) => p.id !== 'lander' && p.id !== 'canister').length,
      landers: b.landers.length,
      parked: [...parked(false), ...cargo],
      science: Math.round(b.science ?? 0),
      site: { ...b.site },
      ...(cargo.length ? { parkedCargo: cargo } : {}),
      ...(coming.length ? { coming } : {}),
      ...(leaving.length ? { leaving } : {}),
      ...(b.suppliedAt !== undefined ? { suppliedAt: b.suppliedAt } : {}),
      ...(b.cx === null ? {} : this.dustSeen(b)),
      ...this.stoppedSeen(b, now),
      ...this.domesSeen(b),
      ...(b.meteorite?.at === 'ground' ? { meteorite: { x: b.meteorite.x, y: b.meteorite.y } } : {}),
      ...this.meltsSeen(b, now),
    };
  }
  private meltsSeen(b: MarsRec, now: number): Pick<MarsBaseInfo, 'melts'> {
    if (b.meteorite?.at !== 'shop') return {};
    const still = new Set(this.stoppedSeen(b, now).stopped?.map(([x, y]) => key(x, y)));
    const shop = this.placed(b).find((p) => p.id === 'workshop' && !still.has(p.key));
    return shop ? { melts: { x: shop.x, y: shop.y } } : {};
  }
  private domesSeen(b: MarsRec): Pick<MarsBaseInfo, 'domes' | 'freight'> {
    const domes = Object.entries(b.domes ?? {}),
      freight = this.linesOf(b);
    return {
      ...(domes.length
        ? {
            domes: domes.map(([k, d]) => {
              const [x, y] = k.split(',').map(Number);
              return { x, y, id: d.id, rooms: d.rooms.map((r) => ({ ...r })) };
            }),
          }
        : {}),
      ...(freight.length ? { freight } : {}),
    };
  }
  /** Its domes' life support and its air, for its panel. */
  private domeLife(b: MarsRec, now: number): Pick<MyMarsBase, 'domeLife' | 'air'> {
    const domes = Object.entries(b.domes ?? {}),
      plants = this.plantKeys(b);
    if (!domes.length && !plants.length) return {};
    const { lb, f } = this.flowsNow(b, now),
      runs = new Set(f.running.map((i) => lb.keys[i])),
      pieces = this.pipesOf(b),
      piped = pipedTo(pieces, (k) => this.waterTank(b, k)),
      lines = this.linesOf(b),
      airs = this.plantAir(b, plants);
    const at = (k: string): { x: number; y: number } => ({ x: Number(k.split(',')[0]), y: Number(k.split(',')[1]) });
    const stations = this.surface ? this.stationsOf(b) : [],
      on = (s: string): boolean => lb.modules[lb.keys.indexOf(s)]?.on ?? false;
    const train = (k: string): DomeInfo['train'] => {
      if (!stations.some((s) => s.dome === k)) return 'none';
      // (each of its stations a train comes to, with the one that train is from)
      const to = lines.flatMap((l) => l.stops.flatMap((s) => (s.dome === k ? [[s.id, l.stops[0].id]] : [])));
      if (!to.length) return 'track';
      return to.some((q) => q.every((s) => runs.has(s))) ? 'runs' : to.some((q) => q.every(on)) ? 'dark' : 'off';
    };
    return {
      ...(domes.length
        ? { domeLife: domes.map(([k, d]) => domeInfo(d, at(k).x, at(k).y, piped.get(k) ?? { pipe: false, air: false, water: false }, train(k))) }
        : {}),
      ...(plants.length
        ? {
            air: plants.map((k) => ({
              ...at(k),
              kg: airs[k].kg,
              holds: AIR_PLANT.holds,
              made: runs.has(k) ? AIR_PLANT.airDay * config.airSpeed : 0,
              domes: new Set(pieces.filter((p) => p.plants.includes(k)).flatMap((p) => p.domes)).size,
            })),
          }
        : {}),
    };
  }
  /** Every base, for everyone's Mars map. */
  infos(): MarsBaseInfo[] {
    return [...this.bases.values()].map((b) => this.info(b));
  }
  /** The starter load (MARS_BASE.kits, by number) mayor id's next rocket carries, and nothing else; null: all sent, any
   *  cargo and crew from then on. */
  nextLoad(id: string): number | null {
    const sent = this.baseOf(id)?.loads ?? [];
    const i = (MARS_BASE.kits ?? []).findIndex((_, k) => !sent.includes(k));
    return i < 0 ? null : i;
  }
  /** At the start: the starter loads of the bases saved before they were kept (Dec 23). `flown`: those the city
   *  launched. All of them once a rocket went with anything else or a crew could come; else those launched. Those
   *  still under way are known by what they carry. */
  oldLoads(flown: (id: string) => readonly number[]): void {
    const kits = MARS_BASE.kits ?? [];
    let any = false;
    for (const b of this.bases.values()) {
      if (b.loads) continue;
      any = true;
      const sent = b.ownerId ? flown(b.ownerId) : [];
      b.loads = b.ready || b.launches > sent.length || sent.length >= kits.length ? kits.map((_, i) => i) : [...sent];
      for (const c of Object.values(b.cargo)) {
        const i = c.crew ? -1 : kits.findIndex((k, n) => sent.includes(n) && sameLoad(c.manifest, k));
        if (i >= 0) c.load = i;
      }
    }
    if (any) this.saveNow();
  }
  /** Mayor p's base, for them (null: none). */
  mine(p: PlayerRecord, now = this.now()): MyMarsBase | null {
    const b = this.baseOf(p.id);
    if (!b) return null;
    const steel = this.worksInfo(b, now);
    const flights = this.marsHooks.flights(p.id);
    const cargo: MyCargo[] = Object.entries(b.cargo).flatMap(([id, c]) => {
      const f = flights.find((q) => q.id === id);
      if (!f) return [];
      return [
        {
          id,
          stage: c.land ? ('landing' as const) : f.arrived ? ('orbit' as const) : ('flying' as const),
          arriveAt: f.arriveAt,
          manifest: { ...c.manifest },
          ...(c.crew ? { crew: c.crew } : {}),
          ...(c.pad ? { pad: true as const } : {}),
          ...(this.comesBare(b, id, c) ? { bare: true as const } : {}),
          landing: c.land ? { at: c.land.at, arrives: c.land.arrives, down: c.land.down, x: c.land.x, y: c.land.y } : null,
        },
      ];
    });
    return {
      ...this.info(b, now),
      stock: { ...b.stock },
      ...(b.goods && Object.keys(b.goods).length ? { goods: { ...b.goods } } : {}),
      inFlight: [],
      homeward: [],
      uniques: [],
      tracking: false,
      life: this.life(b, now),
      clean: b.clean,
      ...(this.plotsLeft(b) ? { plotsLeft: this.plotsLeft(b) } : {}),
      ...(this.nextBare(b) ? { nextBare: true as const } : {}),
      cargo,
      machines: b.machines.map((r) => this.summary(r)),
      home: b.home.map((h) => ({ n: h.n, at: h.at })),
      crewComing: this.crewOf(b).coming,
      ...(b.plans?.length ? { plans: b.plans.map((q) => ({ ...q })) } : {}),
      ...(config.shopSpeed !== 1 ? { shopSpeed: config.shopSpeed } : {}),
      delay: this.delay(b, now),
      ...this.domeLife(b, now),
      ...(steel.length ? { works: steel } : {}),
      ...(b.meteorite?.at === 'shop' ? { melting: b.meteorite.hours / METEORITE.hours } : {}),
    };
  }
  private summary(r: Mach): MachineSummary {
    return {
      id: r.id,
      n: r.n,
      x: r.m.pose.x,
      y: r.m.pose.y,
      P: r.m.regs.P,
      wear: r.wear,
      lost: r.lost,
      running: r.running,
      ...(r.carry ? { carry: r.carry } : {}),
    };
  }
  /** Mayor p's machine `mid`, as its panel shows it (the rover panel's shape: MyMarsRover), or null. */
  machine(p: PlayerRecord, mid: string, now = this.now()): MyMarsRover | null {
    const b = this.baseOf(p.id),
      r = b?.machines.find((q) => q.id === mid);
    if (!b || !r) return null;
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const kit = machineKit(solved, b.clean);
    const seen = r.log.filter((e) => e.seen <= now);
    let last = seen[seen.length - 1] ?? null;
    if (last && last.regs[5] !== r.m.regs.P && !r.running) last = { ...last, regs: [...last.regs.slice(0, 5), r.m.regs.P] as RoverLogEntry['regs'] };
    return {
      stage: r.lost ? 'lost' : 'ground',
      ops: [...kit.ops],
      regs: [...MINE, ...SENSORS.filter((s) => kit.regs.has(s))],
      memory: baseRoverMemory(solved),
      last,
      running: r.running,
      program: [...r.programs].reverse().find((q) => q.seen <= now)?.text ?? '',
      uplink: r.uplink && { ...r.uplink },
      stop: r.stop && { ...r.stop },
      landing: null,
      log: seen.slice(-MACHINE_LOG_SENT),
      goals: [],
      progress: noProgress(),
      done: {},
      reports: [],
      landedAt: r.landedAt,
      light: this.delay(b, now),
      machine: { id: r.id, n: r.n, ...(r.carry ? { carry: r.carry } : {}) },
    };
  }
  /** The base rovers on the map (each with its id), and the wrecks; landers coming down. */
  map(now = this.now()): { rovers: MarsRoverInfo[]; wrecks: MarsWreck[]; landing: { ownerId: string; x: number; y: number; down: number; crew?: true }[] } {
    const rovers: MarsRoverInfo[] = [],
      wrecks: MarsWreck[] = [],
      landing: { ownerId: string; x: number; y: number; down: number; crew?: true }[] = [];
    for (const b of this.bases.values()) {
      const ownerId = b.ownerId ?? '';
      for (const r of b.machines) {
        if (r.landedAt > now) continue;
        const tracks: number[] = [];
        for (let i = 0; i < r.tracks.length; i += 3) tracks.push(r.tracks[i], r.tracks[i + 1]);
        const info: MarsRoverInfo = {
          ownerId,
          cityName: b.cityName,
          color: b.color,
          x: r.m.pose.x,
          y: r.m.pose.y,
          dir: r.m.pose.dir,
          tracks,
          mid: r.id,
          ...(r.carry ? { carry: r.carry } : {}),
        };
        const path = pathOf(r.log, now);
        if (path) info.path = path;
        rovers.push(info);
      }
      for (const w of b.wrecks)
        wrecks.push({ cityName: b.cityName, color: b.color, x: w.x, y: w.y, dir: w.dir, at: w.at, ...(w.lander ? { lander: true as const } : {}) });
      for (const c of Object.values(b.cargo))
        if (c.land && now >= c.land.down - CARGO_LANDING_MS - LANDING_LEAD_MS)
          landing.push({ ownerId, x: c.land.x, y: c.land.y, down: c.land.down, ...(c.crew ? { crew: true as const } : {}) });
    }
    return { rovers, wrecks, landing };
  }

  // ---- the rest ----

  /** p's city is gone: its base with it, all it built taken off the ground. */
  cityEnded(id: string): void {
    const b = this.baseOf(id);
    if (!b) return;
    this.clearPlot(b);
    this.bases.delete(b.id);
    for (const r of b.machines) this.toldCharge.delete(r.id);
    this.saveNow();
    this.marsHooks.bases();
    this.marsHooks.map();
  }
  /** Everything base b built on its land gone: its modules, crates, landers, power lines, track and pipes. */
  private clearPlot(b: MarsRec): void {
    const w = this.surface?.world,
      land = this.landOf(b);
    if (!w || !land) return;
    for (const q of w.buildings.list()) {
      const at = w.buildings.at(q.x, q.y);
      if (at && land.at(q.x, q.y) >= 0 && (moduleOfKind(q.kind) || crateOfKind(q.kind)))
        clearFootprint(w, { cx: q.x + 1, cy: q.y + 1, w: at.w, h: at.h }, () => DIRT);
    }
    eachTile(land, (x, y) => {
      const v = w.get(x, y);
      if (v & CONDBIT || isRail(v) || isPipe(v)) w.set(x, y, DIRT);
    });
  }
  /** devBase: mayor id's base lives `ms` on at once (its times moved back). */
  devSkip(id: string, ms: number, now = this.now()): boolean {
    const b = this.baseOf(id);
    if (!b) return false;
    const back = (t: number): number => t - ms;
    b.lifeAt = gridFloor(back(b.lifeAt));
    if (b.emergency) b.emergency = { ...b.emergency, since: back(b.emergency.since), until: back(b.emergency.until) };
    for (const h of b.home) h.at = back(h.at);
    for (const c of Object.values(b.cargo)) if (c.land) c.land = { ...c.land, at: back(c.land.at), arrives: back(c.land.arrives), down: back(c.land.down) };
    for (const r of b.machines) {
      r.busyUntil = back(r.busyUntil);
      r.clock = back(r.clock);
      r.nightAt = back(r.nightAt);
      r.landedAt = back(r.landedAt);
      if (r.uplink) r.uplink = { ...r.uplink, at: back(r.uplink.at), arrives: back(r.uplink.arrives) };
      if (r.stop) r.stop = { at: back(r.stop.at), arrives: back(r.stop.arrives) };
      for (const e of r.log) e.at = e.seen = back(e.at);
      for (const q of r.programs) q.seen = back(q.seen);
      for (let i = 2; i < r.tracks.length; i += 3) r.tracks[i] = back(r.tracks[i]);
    }
    this.tick(now);
    this.saveNow();
    return true;
  }
  /** devBase: a lander with `manifest` (and `crew`) down at once by mayor id's site, as if flown (a base made for it; the
   *  locks not checked; with no free pad, on the bare ground). */
  devLand(p: PlayerRecord, manifest: Manifest, crew = 0, now = this.now()): boolean {
    if (!this.marsHooks.site(p.id)) return false;
    const fid = `dev-${crypto.randomUUID()}`;
    this.launched(p, fid, manifest, now, crew ? { n: crew, trip: TRIP_MS } : undefined);
    const b = this.baseOf(p.id)!;
    delete b.cargo[fid].pad; // (the pad it took: free to it again, as Land)
    const mid = homeOf(b.site);
    let spot = this.landingSpot(b, mid.x + (crew ? -6 : 3), mid.y - 1, false);
    if (typeof spot === 'string') {
      // (no pad free: the bare ground nearest, as a first lander)
      spot = { x: 0, y: 0 };
      let found = false;
      for (let r = 0; r <= 12 && !found; r++)
        for (let j = -r; j <= r && !found; j++)
          for (let i = -r; i <= r && !found; i++)
            if (Math.max(Math.abs(i), Math.abs(j)) === r && this.bareFits(b, mid.x + i, mid.y + j)) {
              spot = { x: mid.x + i, y: mid.y + j };
              found = true;
            }
      if (!found) {
        delete b.cargo[fid];
        return false;
      }
    }
    const { bare: _, ...safe } = spot as { x: number; y: number; pad?: string; bare?: true };
    b.cargo[fid].land = { ...safe, at: now - 1, arrives: now - 1, down: now - 1 };
    this.touchdown(b, fid, b.cargo[fid], now);
    return true;
  }
  /** devBase: every crate of mayor id's base set up at once, as its rovers would (a row from its plot's top-left, each
   *  where it first fits, on ground its machines cleared first: one grid). How many. */
  devSetUp(id: string, now = this.now()): number {
    const b = this.baseOf(id);
    if (!b || !this.surface || b.cx === null || b.cy === null) return 0;
    const x0 = b.cx * CHUNK,
      y0 = b.cy * CHUNK;
    for (let y = y0 + 1; y < y0 + 7; y++)
      for (let x = x0 + 1; x < x0 + CHUNK - 1; x++)
        if (this.heights && groundAt(this.heights, x, y) !== AHEAD.clear && this.clearedOf(id) < CLEARED_MAX) {
          this.clearedBy.set(tileKey(x, y), id);
          this.cleared.add(tileKey(x, y));
        }
    let n = 0;
    for (const c of this.crates(b)) {
      const d = this.def(c.id);
      clearFootprint(this.surface.world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => DIRT);
      let done = false;
      for (let y = y0 + 1; y + d.h < y0 + CHUNK && !done; y++)
        for (let x = x0 + 1; x + d.w < x0 + CHUNK && !done; x++) {
          const k = clickFor(d.w, d.h, x, y);
          done = this.setUp(b, null, c.id, this.toolOf(c.id), k.x, k.y, now).ok;
        }
      if (done) {
        b.stock = addManifest(b.stock, { [c.id]: 1 }, -1);
        n++;
      } else this.stocked(b, c.id, { x: c.x, y: c.y, w: 1, h: 1 });
    }
    this.saveNow();
    this.marsHooks.mine(id);
    this.marsHooks.bases();
    return n;
  }
  /** devBase: the base's stocks at these numbers (kg; kwh: the batteries' charge). */
  devStock(id: string, s: Partial<Record<'water' | 'oxygen' | 'food' | 'methane' | 'kwh', number>>): void {
    const b = this.baseOf(id);
    if (!b) return;
    const aboard = this.aboard(b);
    for (const [k, n] of Object.entries(s) as [keyof typeof s, number][]) b.stocks[k] = n + (k === 'methane' || k === 'kwh' ? 0 : (aboard[k] ?? 0));
    this.saveNow();
    this.marsHooks.mine(id);
  }
  /** devBase: mayor id's base's flights home take `ms` from now on (till the next crew lands). */
  devTrip(id: string, ms: number): void {
    const b = this.baseOf(id);
    if (!b) return;
    b.trip = ms;
    this.saveNow();
  }
  /** devBase: mayor id's base gone. */
  devClear(id: string): void {
    this.cityEnded(id);
  }
  reset(): void {
    for (const b of this.bases.values()) this.clearPlot(b);
    this.bases.clear();
    this.clearedBy.clear();
    this.cleared.clear();
    this.charging.clear();
    this.toldCharge.clear();
    fs.rmSync(this.file, { force: true });
  }
  /** (tests) how far a tile is from mayor id's site */
  fromSite(id: string, x: number, y: number): number {
    const b = this.baseOf(id);
    return b ? fromSite(b.site, x, y) : Infinity;
  }
  /** (tests) mayor id's base's stocks, cargo and crew */
  stateOf(id: string): ({ stocks: MarsRec['stocks']; stock: Manifest; crew: number; landers: LanderRec[] } & Pick<MarsRec, 'goods' | 'plans'>) | null {
    const b = this.baseOf(id);
    return b ? { stocks: { ...b.stocks }, stock: { ...b.stock }, crew: b.crew, landers: structuredClone(b.landers), goods: b.goods, plans: b.plans } : null;
  }
}
const BASE_R_DEV = 10;
/** Where a base's dev landings go: by its site, or its plot's middle when its plot was moved off the site. */
function homeOf(s: SiteBox): { x: number; y: number } {
  const m = siteMid(s);
  if (inBase(s, m.x, m.y) && inBase(s, m.x - BASE_R_DEV, m.y) && inBase(s, m.x + BASE_R_DEV, m.y)) return m;
  const p = plotOf(s);
  return { x: p.x + p.w / 2, y: p.y + p.h / 2 };
}

/** "Rover 2". */
export const machineName = (n: number): string => copy.marsBase.machine.rover(n);
/** A new machine's number: one past its base's highest (lost ones are let go, so never one twice). */
const nextN = (machines: readonly { n: number }[]): number => machines.reduce((a, q) => Math.max(a, q.n), 0) + 1;

/** A base saved before supplies were goods (Dec 22): its rockets' supplies from packed units (1 t) to kg. In place; true
 *  if it had any. */
export function suppliesInKg(b: MarsRec): boolean {
  let old = false;
  for (const c of Object.values(b.cargo))
    if (SUPPLY_IDS.some((id) => c.manifest[id])) {
      c.manifest = manifestFromUnits(c.manifest, OLD_MARS_SUPPLY_UNIT_KG);
      old = true;
    }
  return old;
}

/** A base from when a dome's rooms stood anywhere on its floor and a greenhouse was 4x2 (Dec 24): each room, built or
 *  outlined, on the free spot nearest it, a greenhouse as two of half its size. In place; true if it had any. */
export function roomsToSpots(b: MarsRec): boolean {
  let any = false;
  for (const [k, d] of Object.entries(b.domes ?? {})) {
    if (!isDomeId(d?.id) || !Array.isArray(d.rooms)) continue;
    const [x, y] = k.split(',').map(Number),
      { size } = DOMES[d.id],
      on: DomeRoom[] = [];
    const put = (r: DomeRoom): DomeRoom[] => {
      any = true;
      return (r.id === 'greenhouse' ? [0, 2] : [0]).flatMap((dx) => {
        // (by the tile of the spot next to its corner: the rooms put so far may be on its own)
        const free = DOMES[d.id].spots.filter((s) => !cantRoom(d.id, on, r.id, s.x, s.y)),
          far = (s: { x: number; y: number }): number => Math.hypot(s.x - r.x - dx, s.y - r.y);
        if (!free.length) return [];
        const s = free.reduce((p, q) => (far(q) < far(p) ? q : p)),
          room: DomeRoom = { id: r.id, x: s.x, y: s.y };
        on.push(room);
        return [room];
      });
    };
    d.rooms = d.rooms.filter((r) => isRoomId(r?.id)).flatMap(put);
    b.plans = b.plans?.flatMap((p) => {
      if (!isRoomId(p.id) || p.x < x || p.y < y || p.x >= x + size || p.y >= y + size) return [p];
      const rooms = put({ id: p.id, x: p.x - x, y: p.y - y });
      return rooms.map((r) => ({ ...p, x: x + r.x, y: y + r.y, ...(p.done === undefined ? {} : { done: p.done / rooms.length }) }));
    });
  }
  return any;
}

/** A saved base's domes, air and what of its stocks came from the Earth, whatever is in the save. In place. */
export function cleanDomes(b: MarsRec): void {
  if (b.domes) {
    const all = Object.entries(b.domes).flatMap(([k, v]) => {
      const d = cleanDome(v);
      return d && /^\d+,\d+$/.test(k) ? [[k, d] as const] : [];
    });
    if (all.length) b.domes = Object.fromEntries(all);
    else delete b.domes;
    if (b.domes) fitPeople(Object.values(b.domes), b.crew);
  }
  const air = (a: Kept): Kept => kept(Math.max(0, Number(a?.kg) || 0), Math.max(0, Number(a?.earth) || 0));
  if (b.air) b.air = air(b.air);
  if (b.airs) b.airs = Object.fromEntries(Object.entries(b.airs).flatMap(([k, a]) => (/^\d+,\d+$/.test(k) ? [[k, air(a)]] : [])));
}

/** A base's plots, its claimed one before anything has landed too. */
const landPlots = (b: MarsRec): PlotAt[] => {
  const p = plotOf(b.site);
  return [[p.cx, p.cy], ...(b.plots ?? [])];
};
/** A saved base's soil mines, smelters and meteorite, whatever is in the save; a meteorite no rover holds lies where it was
 *  found again (none here: tick places it). In place. */
export function cleanSteel(b: MarsRec): void {
  if (b.works) {
    const all = Object.entries(b.works).flatMap(([k, w]) => (/^\d+,\d+$/.test(k) ? [[k, cleanWorks('smelter', w)] as const] : []));
    if (all.length) b.works = Object.fromEntries(all);
    else delete b.works;
  }
  const m = b.meteorite,
    held = b.machines.filter((r) => !r.lost && r.carry === 'meteorite');
  const ok =
    !m ||
    (m.at === 'rover'
      ? held.length > 0
      : m.at === 'ground'
        ? Number.isInteger(m.x) && Number.isInteger(m.y)
        : m.at === 'shop'
          ? m.hours >= 0
          : m.at === 'made');
  if (!ok) delete b.meteorite;
  // (one rover has it at most)
  held.forEach((r, i) => {
    if (i || b.meteorite?.at !== 'rover') delete r.carry;
  });
}

/** A base whose workshop took all an outline's materials as it started it (till Dec 24): what isn't in it yet, back in
 *  its stores. In place; true if there was any. */
export function unspent(b: MarsRec): boolean {
  const started = shopPlans(b.plans).filter((k) => k.done !== undefined && k.done < shopTonnes(k.id, MARS_BASE));
  for (const k of started) {
    const needs = shopNeeds(k, MARS_BASE);
    for (const id of MATERIAL_IDS) b.goods = addGood(b.goods, id, needs[id]);
  }
  return started.length > 0;
}

/** A base saved with a workshop's queue from before it built on the spot (Dec 22, never live): dropped, what was taken
 *  for the one being made back in its stores. In place; true if it had one. */
export function shopGone(b: MarsRec): boolean {
  const old = b as MarsRec & { shop?: ({ id: string; done?: number } | null)[] };
  if (!old.shop) return false;
  // (cable was made by 20 tiles)
  for (const i of old.shop)
    if (i?.done !== undefined && isShopId(i.id, MARS_BASE)) for (let n = i.id === 'cable' ? 20 : 1; n > 0; n--) b.goods = shopTake(i.id, b.goods, MARS_BASE, 1);
  delete old.shop;
  return true;
}

/** A base from before there was only the rover (Dec 21: the robots and rovers both are rovers, with the arm): its
 *  machines' and wrecks' kinds dropped, its robots numbered on after its rovers, its rockets' robots rovers. In place;
 *  true if it had any of the old. */
export function oneRover(b: MarsRec): boolean {
  let old = false;
  type Old = { kind?: string };
  const kindOf = (q: Old): string | undefined => {
    const k = q.kind;
    if (k !== undefined) old = true;
    delete q.kind;
    return k;
  };
  // (the rovers keep their numbers; the robots, in their order, get the next ones)
  const robots = b.machines.filter((q) => kindOf(q as Old) === 'robot');
  for (const q of robots) q.n = 0;
  for (const q of robots) {
    q.n = nextN(b.machines);
    q.m.cap = ROVER_CAP;
  }
  // (two rovers of one number, whatever the reason: the later one numbered on)
  const seen = new Set<number>();
  for (const q of b.machines) {
    if (seen.has(q.n)) q.n = nextN(b.machines);
    seen.add(q.n);
  }
  for (const w of b.wrecks) kindOf(w as Old);
  for (const c of Object.values(b.cargo)) if (oldMachines(c.manifest)) old = true;
  if (oldMachines(b.stock)) old = true;
  return old;
}

/** A machine's steps seen by `now` that ended within PATH_MS, and the one before (as marsrovers.ts pathOf). */
function pathOf(seen: readonly RoverLogEntry[], now: number): RoverStep[] | undefined {
  let i = seen.length;
  while (i > 0 && seen[i - 1].seen + seen[i - 1].ms >= now - PATH_MS) i--;
  if (i === seen.length) return undefined;
  return seen.slice(Math.max(0, i - 1, seen.length - PATH_MAX)).map((e) => ({ op: e.op, x: e.x, y: e.y, dir: e.dir, at: e.seen, ms: e.ms }));
}

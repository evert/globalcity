// Moon bases (shared/src/lunar.ts, lunarlife.ts, docs/moon-survival.md): the launches from the Earth's spaceports,
// the landers on their way, and the bases they build on the Moon, with the crews that live there. Kept by the Earth's
// game (moonbases.json in its save), which has the mayors and their money; the bases themselves stand in the Moon's
// world, which nobody plays: only a base's own city builds there, and only the modules that have landed. Both worlds'
// Nets serve it: the Earth's page shows the missions, the Moon's the bases. The landers' flights, out and home, are
// in the one store of flights (spaceflights.ts) with every other mission's, which brings each touchdown and
// splashdown here in its time.
//
// A base's life runs on the real clock: its stocks are kept as of a step on lunarlife's grid (lifeAt), and the tick
// brings them up to date. When something runs out the crew leaves on the parked landers, four to a lander; those left
// wait RESCUE_MS for a lander to land, and are lost if none does.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  onPad,
  type BuildWorld,
  CHUNK,
  CONDBIT,
  LOMASK,
  CUSTOMFILL,
  CUSTOMCENTRE,
  DIRT,
  CANISTER_HOLDS,
  CANISTERS_MAX,
  canisterChange,
  canisterKind,
  canisterOfKind,
  canisterVent,
  cantHire,
  isDirt,
  PWRBIT,
  HABITAT_ROOM,
  LANDER_SCRAP,
  LANDER_SEATS,
  LAUNCH_COST,
  LIFE_STEP_MS,
  MOON_TECH,
  LAB_SCIENCE_PER_RESEARCHER,
  MISSIONS,
  FIRST_LANDING_SCIENCE,
  missionLower,
  missionWaitsFor,
  rocketArrives,
  needsResearch,
  scienceNews,
  FLIGHT_MS,
  HOME_MS,
  TRACKED_TRIP,
  NO_STOCKS,
  RESOURCE_NAMES,
  SOLAR_NIGHT,
  SUPPLY_IDS,
  type SupplyId,
  arrivesAt,
  advanceLife,
  CORE_MODULES,
  MODULES,
  MODULE_IDS,
  cityHolds,
  GOODS,
  SPACE_GOOD_IDS,
  addGood,
  type GoodId,
  type GoodsStock,
  fmtHe3,
  hasTech,
  isResearched,
  techById,
  TECHS,
  TOOLS,
  applyBuildRules,
  parkLanderRules,
  padAt,
  cargoName,
  addManifest,
  checkManifest,
  checkFirstLander,
  chunkKey,
  clearFootprint,
  countCustomIn,
  habitatCrew,
  HYDRO_WATER_KG_DAY,
  lifeFlows,
  lifeRates,
  STAFF_ORDER,
  forecastLife,
  dustTrouble,
  lifeCaps,
  isFuelCellMode,
  isTankHolds,
  tankVent,
  TANK_HOLDS,
  moduleKind,
  moduleMinWorkers,
  moduleOfKind,
  moduleTool,
  newLifeModule,
  tileToLonLat,
  lunarSurface,
  awaitingSite,
  ICE_LOCK,
  ROVER_STRETCH_MS,
  RoverRoute,
  iceOdds,
  roverTrip,
  ROVER_CYCLE_MS,
  DEPOSIT_MINE,
  DEPOSIT_NAMES,
  DEPOSIT_SHARE,
  DEPOSIT_SPACING,
  DEPOSITS_MAX,
  DEPOSITS_PER_KIND,
  FIND_ODDS,
  RICH_BONUS,
  SURVEY_LOG_MAX,
  sampleAt,
  touches,
  blasted,
  DUST_MAX,
  DUST_SEEN,
  dustLook,
  tilesApart,
  mineDust,
  toClean,
  type DustLook,
  type DepositKind,
  type SurveyInfo,
  type BuildPlayer,
  type BuildResult,
  type CanisterHolds,
  type ClaimInfo,
  type FuelCellMode,
  type IceFind,
  type RoverInfo,
  type LifeBase,
  type LifeFlows,
  type LifeModule,
  type LifeStocks,
  type Manifest,
  type ModuleId,
  type MoonBaseInfo,
  type MoonLife,
  type MoonModuleInfo,
  type MyMoonBase,
  type Resource,
  type TankHolds,
  type ToolId,
  type FlareInfo,
  type StormSwitch,
  DOSE_LIMIT,
  crewJobs,
  crewLeaving,
  doseFor,
  stormRate,
  groundedOf,
  hasStormSwitch,
  isStormSwitch,
  shelters,
  stormOn,
  stormsOn,
  stormHeardAt,
  copy,
  type ToastOpen,
  type NewsAt,
} from '@globalcity/shared';
import type { World } from './world.ts';
import { madeStats, spend, steelShort, useSteel, refreshMilestoneStats, type Players, type PlayerRecord } from './players.ts';
import type { Launches } from './launches.ts';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { Splashdowns } from './splash.ts';
import { SpaceFlights, flightNews, type FlightRec } from './spaceflights.ts';
import { log, warn } from './util.ts';

const HOUR_MS = 3_600_000;
/** How often a base is checked for trouble from dust (warnDust). */
const DUST_LOOK_MS = 6 * HOUR_MS;
/** A mayor told that dust gets their base in trouble hears it again this much later, if it still does: half a lunar day. */
const DUST_TELL_MS = 14 * 24 * HOUR_MS;
/** How long a crew left without a ride home can wait for rescue. */
export const RESCUE_MS = 48 * HOUR_MS;

/** (saves from before the one store of flights, Dec 14) A lander on its way, as a base kept it. */
interface MissionRec {
  manifest: Manifest;
  /** crew aboard */
  crew?: number;
  launchAt: number;
  landAt: number;
  /** the launch's number for its base, 1 for the first */
  n?: number;
  /** (the first, with no plot yet) reached lunar orbit: its mayor has heard to pick a plot */
  arrived?: boolean;
  /** the pad it will land on (its key, padKey); absent for the first lander, which lands bare */
  pad?: string;
  /** a later lander to a base with no pad and no lander: it lands on the bare ground beside the base, and may crash */
  bare?: boolean;
  /** its city's spaceport (tile) it lifted off from, for its path in the space view; absent in old saves */
  spaceport?: { x: number; y: number };
  /** (old saves) landed: such missions are dropped on load */
  landed?: boolean;
}
/** A lander parked at a base: on a pad (its key), or on the bare ground where it came down (pad null). */
interface LanderRec {
  pad: string | null;
  /** the launch it came on (MissionRec.n); absent in old saves */
  n?: number;
}
/** (saves from before the one store of flights) A lander flying home from a base, to splash down at sea at landAt. */
interface HomeRec {
  crew: number;
  /** helium 3 aboard, kg: all the base had when it left */
  he3?: number;
  launchAt: number;
  landAt: number;
  n: number;
  /** where it splashes down (splash.ts), when its city's spaceport was known */
  splash?: { x: number; y: number };
}
interface BaseRec {
  id: string;
  /** the Earth city (its mayor's record) the base belongs to; null once that city is gone: a monument */
  ownerId: string | null;
  /** as they were when last known (the city's, while it has one) */
  cityName: string;
  mayor: string;
  color: string;
  /** its plot on the Moon; null till its first lander reaches the Moon and its mayor picks one (landHere) */
  cx: number | null;
  cy: number | null;
  /** (saves from before the one store of flights: its landers on their way, taken over by it) */
  missions?: MissionRec[];
  /** launches flown, all told */
  launches: number;
  /** landed, not yet placed */
  stock: Manifest;
  /** the Moon base milestone reached */
  complete?: boolean;
  /** crew living there */
  crew: number;
  /** its stocks, kg, as of lifeAt (a step on lunarlife's grid) */
  stocks: LifeStocks;
  /** goods from the Earth in its store (goods.ts), kg: they stay till its mayor sends them on. What its mines dig is
   *  in `stocks` */
  goods?: GoodsStock;
  lifeAt: number;
  /** landers parked there */
  landers: LanderRec[];
  /** (saves from before the one store of flights: its landers flying home) */
  homeward?: HomeRec[];
  /** the placed modules' switches (by the module's key, padKey); absent: on, with its kind's night setting. A solar
   *  array's: its dust (lunardust.ts; absent: clean, as all in saves from before dust) */
  switches: Record<string, { on: boolean; night: boolean; workers?: number; mode?: FuelCellMode; holds?: TankHolds; dust?: number; storm?: StormSwitch }>;
  /** the solar array its crew is cleaning (its key) */
  cleaning?: string;
  /** the dust on the solar arrays in its stock, all told: one taken up is no cleaner when it's placed again */
  stockDust?: number;
  /** when its mayor was last told that dust gets it in trouble (warnDust) */
  dustTold?: number;
  /** its crew is waiting for rescue: what ran out, since when, and when they are lost */
  emergency: { resource: Resource; since: number; until: number } | null;
  /** crew lost, all told */
  lost: number;
  /** all told (the Moon stats; absent in old saves): helium 3 its mines dug, and that landers brought home, kg; its
   *  research labs' science */
  he3Mined?: number;
  he3Home?: number;
  science?: number;
  /** ice found (rover.ts): the ice mine is unlocked. Absent: not yet */
  ice?: IceFind;
  /** its rover (rover.ts), once it has had a garage: the seed of its way, ms driven as of lifeAt (below
   *  ROVER_CYCLE_MS once ice is found), and whether it's out driving from lifeAt on */
  rover?: { seed: number; driven: number; out: boolean };
  /** what its rover found after the ice (rover.ts SurveyInfo): totals, at most DEPOSITS_MAX rich patches and the last
   *  SURVEY_LOG_MAX finds */
  survey?: SurveyInfo;
  /** when a lander last brought it supplies (food, water, oxygen or hydrogen), ms epoch; absent: none since this was
   *  kept (Dec 18), unless the save's resupplied.json gave it */
  suppliedAt?: number;
  /** each crew member's dose from solar storms, mSv (lunarlife.ts doseFor: as many as the crew); absent: all 0 */
  dose?: number[];
  /** beside `dose`: the module each works at (its key), '' for none (lunarlife.ts crewJobs) */
  doseAt?: string[];
  /** the start of the last solar storm its mayor was told is coming, and was told crew got grounded in */
  stormTold?: number;
  groundTold?: number;
  /** the start of the last solar storm its mayor was told is on, and for how long */
  stormOnTold?: number;
}

/** What the bases tell the rest of the server. */
/** A mission's news as a push notification: its title (the text is the toast's), its flight, what it opens. */
export interface MissionPush {
  title: string;
  flight: string;
  url?: string;
}
/** Beside the save: the bases' last supplies from before they were kept (backfillSupplied). */
export const RESUPPLIED_FILE = 'resupplied.json';
/** The Moon's page, and the Earth's map at a tile (a push's link). */
const MOON_PAGE = '/?world=moon';
export const mapLink = (at: { x: number; y: number }): string => `/#x=${at.x}&y=${at.y}&z=1`;

export interface MoonBaseHooks {
  /** the public list changed (a launch, a landing, a base's milestone, a base's city gone) */
  changed(): void;
  /** this mayor's own base changed (send them 'myMoonBase') */
  changedFor(ownerId: string): void;
  /** news for everyone (except `except`), or for one mayor; `push`: also a push notification to that mayor's devices
   *  signed up for their missions (notify.ts missionNotice) */
  toast(t: {
    playerId: string;
    except?: string;
    msg: string;
    kind: 'info' | 'success' | 'error';
    big?: boolean;
    /** where it happened (sim.ts SimToast) */
    at?: NewsAt;
    push?: MissionPush;
    /** only for mayors who have reached the Moon (true) or haven't (false) */
    moon?: boolean;
    /** what a click on it opens first (the Mars rover's survey report, a craft to follow) */
    open?: ToastOpen;
  }): void;
  /** science for the world's pool, credited to mayor `ownerId` (a research lab's work, a mission that made it) */
  science(ownerId: string, amount: number): void;
}

const key = (x: number, y: number): string => `${x},${y}`;
/** A tile on the Moon, for news there (a click goes to it). */
const onMoon = (at: { x: number; y: number }): { at: NewsAt } => ({ at: { world: 'moon', x: at.x, y: at.y } });
/** News of base b: a click goes to it (the middle of its plot; none before it has one). */
const atBase = (b: Pick<BaseRec, 'cx' | 'cy'>): { at?: NewsAt } =>
  b.cx === null || b.cy === null ? {} : onMoon({ x: b.cx * CHUNK + CHUNK / 2, y: b.cy * CHUNK + CHUNK / 2 });
const gridFloor = (ms: number): number => Math.floor(ms / LIFE_STEP_MS) * LIFE_STEP_MS;
const cityOf = (cityName: string, mayor: string): string => cityName || copy.moonEvents.cityOf.sCity(mayor);
/** A module that needs power, switched on, on a grid with nothing that makes power (`lit`: the grids that have):
 *  dark by day or night, and in standby too (the layout is wrong, whatever the time). */
const isDark = (m: LifeModule, lit: ReadonlySet<number | undefined>): boolean => MODULES[m.id].kw > 0 && m.on && !lit.has(m.grid);
/** A tank's or a supply canister's contents vented (the toasts): "Vented 400 kg of water". */
const ventText = (kg: number, holds: CanisterHolds): string => copy.moonEvents.ventText.vented(fmtKg(kg), holds);
const fmtKg = (kg: number): string => `${kg < 10 ? +kg.toFixed(1) : Math.round(kg).toLocaleString('en-US')} kg`;
/** Supplies vented for want of room, by stock (stow): "Vented 400 kg of water and 50 kg of food". */
const ventedText = (v: Partial<Record<CanisterHolds, number>>): string => {
  const parts = CANISTER_HOLDS.filter((k) => (v[k] ?? 0) > 1e-6).map((k) => copy.moonEvents.ventedText.of(fmtKg(v[k]!), k));
  return parts.length ? copy.moonEvents.ventedText.vented(parts) : '';
};
/** Why supplies were vented rather than put in canisters. */
const NO_ROOM = copy.moonEvents.noRoom(CANISTERS_MAX);
/** A footprint on a plot (a module's: where new supply canisters go next to). */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A placed module: its key (its top-left tile), kind, footprint, and a supply canister's contents. */
interface Placed extends Rect {
  key: string;
  id: ModuleId;
  contents?: CanisterHolds;
}
/** What to do about modules with no power (the build toasts). */
const LINK_IT = (n: number): string => copy.moonEvents.linkIt.linkItThemSolarArray(n);

export class MoonBases {
  private readonly bases = new Map<string, BaseRec>();
  /** the other missions (launches.ts): a city's crewed orbit opens its base */
  launches: Launches | null = null;
  /** what a city has offered on the goods market and has coming (market.ts), kg: its tanks keep room for it */
  spokenFor: (id: string, good: GoodId) => number = () => 0;
  hooks: MoonBaseHooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  /** the solar flares that have flashed (flares.ts): the Earth's storms are the Moon's */
  flares: () => readonly FlareInfo[] = () => [];
  /** Has mayor `id` a solar watch probe in place (sunwatch.ts)? They hear of a storm at its flare. */
  watching: (id: string) => boolean = () => false;
  /** capsules down at sea (crews home from orbit and from the Moon) */
  readonly splashes = new Splashdowns();
  /** the Moon's clock runs this far ahead of the real one (devMoon: tests skip hours of life) */
  private skew = 0;
  now(): number {
    return Date.now() + this.skew;
  }

  /**
   * file: where they are saved; earth: the Earth's world and mayors; moon: the Moon's world (null on a server without
   * one: no launches); rand: the dice (the rovers' ways and finds; seeded in tests).
   */
  constructor(
    private readonly file: string,
    private readonly earth: { world: World; players: Players },
    private readonly moon: { world: World } | null,
    private readonly rand: () => number = Math.random,
    /** every flight (spaceflights.ts; by default one of its own, beside `file`) */
    readonly flights: SpaceFlights = new SpaceFlights(path.join(path.dirname(file), 'flights.json')),
  ) {
    flights.on(['lander'], {
      near: (f, now) => this.nearMoon(f, now),
      arrived: (f, now) => this.landerArrived(f, now),
      describe: (f) => {
        const b = f.base ? this.bases.get(f.base) : undefined;
        if (b) this.refresh(b);
        const land = b && this.landSpot(b, f);
        return {
          cityName: b?.cityName ?? '',
          mayor: b?.mayor ?? '',
          color: b?.color ?? '#ffffff',
          cx: b?.cx ?? null,
          cy: b?.cy ?? null,
          ...(land ? { land } : {}),
        };
      },
    });
    const old: FlightRec[] = [];
    try {
      if (fs.existsSync(file)) for (const b of JSON.parse(fs.readFileSync(file, 'utf8')) as BaseRec[]) this.bases.set(b.id, this.norm(b, old));
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    // (landers saved with their bases, before the one store of flights: it takes them over, re-timed as it does)
    if (old.length) {
      flights.adopt(old);
      this.save();
    }
    this.backfillSupplied(path.join(path.dirname(file), RESUPPLIED_FILE));
    // (bases from before the rovers that have an ice mine, placed, landed or on its way, have found their ice)
    for (const b of this.bases.values()) if (!b.ice && this.hasIceMine(b)) b.ice = { at: 0 };
    // (bases from before the helium 3 milestone that mined some: their city has it, no news)
    const homeHe3 = new Set(
      this.flights
        .all()
        .filter((f) => f.home && f.goods?.he3)
        .map((f) => f.base),
    );
    for (const b of this.bases.values()) {
      const p = b.ownerId ? this.earth.players.players.get(b.ownerId) : undefined;
      if (!p || p.helium3 || !((b.he3Mined ?? 0) > 0 || (b.he3Home ?? 0) > 0 || (b.stocks?.he3 ?? 0) > 0 || homeHe3.has(b.id))) continue;
      p.helium3 = true;
      refreshMilestoneStats(p);
      this.earth.players.dirty = true;
    }
    this.growOldModules();
    this.capWorkers();
    this.dropControl();
    // (bases from before crew in a lander got no work, Dec 14, or crew on their way, Dec 17: their work is freed)
    for (const b of this.bases.values()) {
      const freed = b.cx === null ? 0 : this.fitWorkers(b);
      if (freed) log(`moon base ${b.cityName}: ${freed} jobs freed, their crew isn't housed at the base`);
    }
    // (bases from before supply canisters holding more than their stores do, the surplus of cargo: it goes into
    // canisters by the pad now; a base in line changes nothing)
    let stowed = false;
    for (const b of this.bases.values()) {
      const r = this.stow(b);
      if (r.added || Object.keys(r.vented).length) stowed = true;
    }
    if (stowed) this.save();
  }

  /** Workers over what a module takes now (the ice mine went back to 3, Dec 14) are freed, to be put to work again. */
  private capWorkers(): void {
    for (const b of this.bases.values())
      for (const p of this.placed(b)) {
        const sw = b.switches[p.key];
        if (sw?.workers && sw.workers > MODULES[p.id].workers) {
          log(`moon base ${b.cityName}: its ${MODULES[p.id].name.toLowerCase()} at ${p.key} keeps ${MODULES[p.id].workers} of ${sw.workers} workers`);
          sw.workers = MODULES[p.id].workers;
          if (!sw.workers) delete sw.workers;
        }
      }
  }

  /** Control centres (disabled Dec 14 till they do something: lunar.ts) still waiting at a base or on their way are
   *  dropped, none to be placed; one placed stays, idle. */
  private dropControl(): void {
    let flying = false;
    for (const b of this.bases.values())
      for (const man of [b.stock, ...this.out(b).map((m) => m.manifest ?? {})])
        if (man.control) {
          log(`moon base ${b.cityName}: its control centre ${man === b.stock ? 'waiting' : 'on its way'} dropped`);
          delete man.control;
          flying ||= man !== b.stock;
        }
    if (flying) this.flights.save();
  }

  /** Modules placed before their kind grew (the mines, 3×3 till they were 5×5, the helium 3 mine 8×8 since;
   *  Buildings keeps the size a save gives them): each grows to its new size where a new one could be placed over
   *  it, its top-left corner kept if it can be (its switches and workers go with it); where it can't, it's taken up
   *  into its base's stock, to be placed again. Runs once: what it leaves is the new size. */
  private growOldModules(): void {
    const w = this.moon?.world;
    if (!w) return;
    let changed = false;
    for (const old of w.buildings.resized()) {
      const id = moduleOfKind(old.kind);
      if (!id) continue;
      const def = MODULES[id];
      const b = this.baseAt(Math.floor((old.x + 1) / CHUNK), Math.floor((old.y + 1) / CHUNK));
      const k = key(old.x, old.y);
      clearFootprint(w, { cx: old.x + 1, cy: old.y + 1, w: old.w, h: old.h }, () => DIRT);
      // (the new footprints that cover the old one: the same corner first, then centred on it, then the rest)
      const spots: [number, number][] = [[0, 0]];
      const cx = Math.floor((def.w - old.w) / 2),
        cy = Math.floor((def.h - old.h) / 2);
      spots.push([-cx, -cy]);
      for (let dy = 0; dy <= def.h - old.h; dy++) for (let dx = 0; dx <= def.w - old.w; dx++) spots.push([-dx, -dy]);
      const at = b
        ? spots
            .map(([dx, dy]) => ({ x: old.x + dx, y: old.y + dy }))
            .find((p) => applyBuildRules(w, this.builder(b), moduleTool(id), p.x + 1, p.y + 1, { moonBase: true }).ok)
        : undefined;
      changed = true;
      if (!b) {
        log(`moon: a ${def.name.toLowerCase()} on no base at ${k} taken up`);
        continue;
      }
      const sw = b.switches[k];
      delete b.switches[k];
      if (at) {
        if (sw) b.switches[key(at.x, at.y)] = sw;
        if (b.doseAt) b.doseAt = b.doseAt.map((q) => (q === k ? key(at.x, at.y) : q));
        log(`moon base ${b.cityName}: its ${def.name.toLowerCase()} at ${k} grew to ${def.w}×${def.h} at ${key(at.x, at.y)}`);
      } else {
        b.stock = addManifest(b.stock, { [id]: 1 });
        log(`moon base ${b.cityName}: its ${def.name.toLowerCase()} at ${k} had no room to grow to ${def.w}×${def.h}: taken up into its stock`);
      }
    }
    if (changed) this.save();
  }

  /** A base as saved by an older server, brought up to date: landed missions dropped, no crew; its landers in flight
   *  (out and home), kept with it before the one store of flights, into `flights` for the store. */
  private norm(b: BaseRec, flights: FlightRec[] = []): BaseRec {
    const missions = b.missions ?? [];
    const landed = missions.filter((m) => m.landed).length;
    b.launches ??= missions.length;
    missions
      .filter((m) => !m.landed)
      .forEach((m, i) =>
        flights.push({
          id: `${b.id}:out:${m.launchAt}`,
          kind: 'lander',
          ownerId: b.ownerId,
          base: b.id,
          launchAt: m.launchAt,
          arriveAt: m.landAt,
          leaveAt: null,
          endAt: null,
          n: m.n ?? landed + i + 1,
          manifest: m.manifest,
          ...(m.crew ? { crew: m.crew } : {}),
          ...(m.pad ? { landPad: m.pad } : {}),
          ...(m.bare ? { bare: true } : {}),
          ...(m.spaceport ? { pad: m.spaceport } : {}),
          ...(m.arrived ? { near: true } : {}),
        }),
      );
    for (const h of b.homeward ?? [])
      flights.push({
        id: `${b.id}:home:${h.launchAt}`,
        kind: 'lander',
        ownerId: b.ownerId,
        base: b.id,
        home: true,
        launchAt: h.launchAt,
        arriveAt: h.landAt,
        leaveAt: null,
        endAt: null,
        n: h.n,
        crew: h.crew,
        ...(h.he3 ? { goods: { he3: h.he3 } } : {}),
        ...(h.splash ? { splash: h.splash } : {}),
      });
    delete b.missions;
    delete b.homeward;
    b.crew ??= 0;
    b.stocks = { ...NO_STOCKS, ...b.stocks };
    b.lifeAt ??= gridFloor(Date.now());
    b.landers ??= b.cx !== null ? [{ pad: null }] : [];
    b.switches ??= {};
    b.emergency ??= null;
    b.lost ??= 0;
    return b;
  }

  private save(): void {
    atomicWrite(this.file, JSON.stringify([...this.bases.values()]));
    this.saves++;
  }
  /** saves so far: what's kept of the bases from before one may be out of date (stoppedSeen) */
  private saves = 0;

  /** Base `b`'s landers on their way to it, in the order they flew. */
  private out(b: BaseRec): FlightRec[] {
    return this.flights.all().filter((f) => f.base === b.id && f.kind === 'lander' && !f.home);
  }
  /** Base `b`'s landers flying home from it. */
  private homeward(b: BaseRec): FlightRec[] {
    return this.flights.all().filter((f) => f.base === b.id && f.kind === 'lander' && !!f.home);
  }

  /** The base of the city of mayor `ownerId`. */
  baseOf(ownerId: string): BaseRec | undefined {
    for (const b of this.bases.values()) if (b.ownerId === ownerId) return b;
    return undefined;
  }
  private baseAt(cx: number, cy: number): BaseRec | undefined {
    for (const b of this.bases.values()) if (b.cx === cx && b.cy === cy) return b;
    return undefined;
  }
  /** Is plot (cx, cy) on the Moon free for a new base? */
  private plotFree(cx: number, cy: number): boolean {
    const w = this.moon?.world;
    if (!w || !Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= w.CX || cy >= w.CY) return false;
    return !this.baseAt(cx, cy);
  }

  // ---- the base's modules ----

  /** The modules placed on the base's plot, with their keys (their top-left tiles). */
  private placed(b: BaseRec): Placed[] {
    if (!this.moon || b.cx === null || b.cy === null) return [];
    const out: Placed[] = [];
    for (const pb of this.moon.world.buildings.list()) {
      const id = moduleOfKind(pb.kind);
      if (!id) continue;
      const { w, h } = MODULES[id];
      // (the plot it stands on: its hot-spot tile's, (1, 1) in; a 1x1's own)
      if (Math.floor((pb.x + Math.min(1, w - 1)) / CHUNK) !== b.cx || Math.floor((pb.y + Math.min(1, h - 1)) / CHUNK) !== b.cy) continue;
      const contents = canisterOfKind(pb.kind);
      out.push({ key: key(pb.x, pb.y), id, x: pb.x, y: pb.y, w, h, ...(contents ? { contents } : {}) });
    }
    return out.sort((p, q) => p.y - q.y || p.x - q.x);
  }
  /** The base as lunarlife.ts sees it. */
  private lifeBase(b: BaseRec): LifeBase & { keys: string[] } {
    const placed = this.placed(b);
    const w = this.moon?.world;
    const mid = (v: number | null) => (v ?? 0) * CHUNK + CHUNK / 2;
    const { lat, lon } = w ? tileToLonLat(mid(b.cx), mid(b.cy), w.W, w.H) : { lat: 0, lon: 0 };
    const grid = this.grids(b, placed);
    // (a mine on or beside a rich patch of what it digs: rover.ts)
    const rich = (p: (typeof placed)[number]) => !!b.survey?.deposits.some((d) => DEPOSIT_MINE[d.kind] === p.id && touches(p, d));
    // (the helium 3 mines close enough to throw dust on an array: lunardust.ts)
    const mines = (p: (typeof placed)[number]): Pick<LifeModule, 'mines'> => {
      const near = placed.flatMap((m, mine) => {
        const dust = m.id === 'he3mine' ? mineDust(tilesApart(m, p)) : 0;
        return dust > 0 ? [{ mine, dust }] : [];
      });
      return near.length ? { mines: near } : {};
    };
    const modules: LifeModule[] = placed.map((p, i) => ({
      ...newLifeModule(p.id),
      ...b.switches[p.key],
      grid: grid[i],
      ...(p.contents ? { contents: p.contents } : {}),
      ...(rich(p) ? { rich: true } : {}),
      ...(p.id === 'solar' ? mines(p) : {}),
    }));
    // (the storm switch is there only with the city's solar watch probe in place: without, they work through a storm;
    // a setting from before is kept, for when it comes)
    if (!this.stormSwitches(b)) for (const m of modules) delete m.storm;
    const cleaning = b.cleaning === undefined ? -1 : placed.findIndex((p) => p.key === b.cleaning);
    const storms = stormsOn(this.flares(), 'earth');
    const dose = b.dose?.length ? doseFor(b.dose, b.crew) : undefined;
    // (a save from before jobs were kept: they're given out now)
    const was = b.doseAt?.length === b.dose?.length ? b.doseAt?.map((k) => (k ? placed.findIndex((p) => p.key === k) : -1)) : undefined;
    return {
      ...{ lat, lon, crew: b.crew, seats: b.landers.length * LANDER_SEATS, modules, keys: placed.map((p) => p.key) },
      ...(cleaning >= 0 ? { cleaning } : {}),
      ...(storms.length ? { storms } : {}),
      ...(dose ? { dose, jobs: crewJobs(dose, was, modules) } : {}),
      ...(b.goods?.he3 ? { he3Kept: b.goods.he3 } : {}),
    };
  }
  /** Each placed module's power grid (lunarlife.ts LifeModule.grid): modules share one when they touch, or when power
   *  cable links them (side by side, not corner to corner, as on the Earth). A supply canister links nothing (it comes
   *  and goes by itself: it mustn't cut power when it goes), and is a grid of its own. */
  private grids(b: BaseRec, placed: readonly Placed[]): number[] {
    const w = this.moon?.world;
    if (!w || b.cx === null || b.cy === null) return placed.map(() => 0);
    const x0 = b.cx * CHUNK,
      y0 = b.cy * CHUNK;
    // the plot's tiles: -1 nothing, else a union-find parent (cable and module tiles conduct)
    const up = new Int32Array(CHUNK * CHUNK).fill(-1);
    for (let dy = 0; dy < CHUNK; dy++)
      for (let dx = 0; dx < CHUNK; dx++) {
        const v = w.get(x0 + dx, y0 + dy),
          id = v & LOMASK;
        // (a module's own tiles conduct too, but only those of the modules asked about: see below)
        if (v & CONDBIT && id !== CUSTOMFILL && id !== CUSTOMCENTRE) up[dy * CHUNK + dx] = dy * CHUNK + dx;
      }
    for (const p of placed)
      for (let dy = 0; dy < (p.id === 'canister' ? 0 : p.h); dy++)
        for (let dx = 0; dx < p.w; dx++) {
          const tx = p.x + dx - x0,
            ty = p.y + dy - y0;
          if (tx >= 0 && ty >= 0 && tx < CHUNK && ty < CHUNK) up[ty * CHUNK + tx] = ty * CHUNK + tx;
        }
    const root = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
    for (let i = 0; i < up.length; i++) {
      if (up[i] < 0) continue;
      if (i % CHUNK < CHUNK - 1 && up[i + 1] >= 0) up[root(i + 1)] = root(i);
      if (i + CHUNK < up.length && up[i + CHUNK] >= 0) up[root(i + CHUNK)] = root(i);
    }
    return placed.map((p, i) => {
      const tx = p.x - x0,
        ty = p.y - y0;
      return p.id !== 'canister' && tx >= 0 && ty >= 0 && tx < CHUNK && ty < CHUNK ? root(ty * CHUNK + tx) : -1 - i;
    });
  }
  /** The placed modules that need power but are on a grid with nothing that makes power (switched off ones aside):
   *  their keys. */
  private darkModules(b: BaseRec): Set<string> {
    const lb = this.lifeBase(b);
    const lit = new Set(lb.modules.filter((m) => m.id === 'solar' || m.id === 'fuelcell').map((m) => m.grid));
    return new Set(lb.keys.filter((_, i) => isDark(lb.modules[i], lit)));
  }
  /** How the base runs now: its power, and who lives in the habitats and who in the landers. */
  private flowsNow(b: BaseRec, now: number): { lb: LifeBase & { keys: string[] }; f: LifeFlows } {
    const lb = this.lifeBase(b);
    const t = gridFloor(Math.max(now, b.lifeAt));
    return { lb, f: lifeFlows(lb, b.stocks, lunarSurface(lb.lat, lb.lon, t).sunUp, stormOn(lb, t)) };
  }
  /** Good `id` at the base and on its way there, kg: what came from the Earth and what its mines dug. */
  private goodsHeld(b: BaseRec, id: GoodId): number {
    return (b.goods?.[id] ?? 0) + (id === 'he3' ? b.stocks.he3 : 0) + this.out(b).reduce((n, m) => n + (m.manifest?.[id] ?? 0), 0);
  }
  /** The crew there and on their way. */
  private crewToCome(b: BaseRec): number {
    return b.crew + this.out(b).reduce((n, m) => n + (m.crew ?? 0), 0);
  }
  /** Crew put to work on the base's modules. */
  private assigned(b: BaseRec): number {
    return this.placed(b).reduce((n, p) => n + (b.switches[p.key]?.workers ?? 0), 0);
  }
  /** The base's workforce (lunarlife.ts cantHire): its crew there (not those on their way: they get work once they've
   *  landed), and the room the habitats with power have for them, with the work as `lb` gives it (by night a fuel cell
   *  plant needs its worker to power the habitats), at `now` (no earlier than its life). */
  private workforce(b: BaseRec, lb = this.lifeBase(b), now = b.lifeAt): { crew: number; room: number } {
    // (the grounded don't work)
    const crew = b.crew - groundedOf(lb.dose);
    if (crew <= 0) return { crew, room: 0 };
    const sunUp = lunarSurface(lb.lat, lb.lon, gridFloor(Math.max(now, b.lifeAt))).sunUp;
    return { crew, room: lifeFlows({ ...lb, crew }, b.stocks, sunUp).room };
  }
  /** Why the module at `k` can't have `workers` (more than now), or null. */
  private cantWork(b: BaseRec, k: string, workers: number, now = b.lifeAt): string | null {
    const lb = this.lifeBase(b);
    const modules = lb.modules.map((m, i) => (lb.keys[i] === k ? { ...m, workers } : m));
    const { crew, room } = this.workforce(b, { ...lb, modules }, now);
    return cantHire(
      modules.reduce((n, m) => n + m.workers, 0),
      crew,
      room,
    );
  }
  /** More jobs than the workforce (crew flew home or were lost, or moved into a lander: the habitats with power have
   *  no room for them): the rest leave their work, the least needed first (the other way round from who works first,
   *  lunarlife.ts STAFF_ORDER). A module left with fewer than it runs with (a mine's shift of 3) stops: all its crew
   *  leave it, free for other work. Returns the jobs freed. */
  private fitWorkers(b: BaseRec, now = b.lifeAt): number {
    let freed = 0;
    if (!this.assigned(b)) return 0;
    // (again till it fits: freeing a fuel cell plant's worker can take the habitats' power by night, and their room)
    for (let k = 0; k <= STAFF_ORDER.length; k++) {
      const { crew, room } = this.workforce(b, undefined, now);
      let over = this.assigned(b) - Math.min(crew, room);
      if (over <= 0) break;
      for (const id of [...STAFF_ORDER].reverse())
        for (const p of this.placed(b)) {
          const sw = b.switches[p.key];
          if (over <= 0 || p.id !== id || !sw?.workers) continue;
          const left = sw.workers - Math.min(over, sw.workers);
          const n = left < moduleMinWorkers(p.id) ? sw.workers : sw.workers - left;
          sw.workers -= n;
          if (!sw.workers) delete sw.workers;
          over -= n;
          freed += n;
        }
    }
    if (freed) this.seat(b);
    return freed;
  }
  /** fitWorkers after the base changed (its life went on, a module was placed or taken up, switched or set): the
   *  mayor is told of work stopped because crew moved into a lander. */
  private fitHoused(b: BaseRec, now = b.lifeAt): void {
    const freed = this.fitWorkers(b, now);
    if (!freed) return;
    log(`Moon base ${b.cityName}: ${freed} jobs freed, the habitats with power have no room for their crew`);
    if (b.ownerId)
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'info',
        msg: copy.moonEvents.fitHoused.someYourMoonCrewMoved(freed),
        ...atBase(b),
      });
  }

  /** Why no lander can fly to landed base b: every pad taken (Dec 14: the mayor has to bring more), or no pad at all
   *  while landers stand there or are on their way. With no pad and no lander, one may come down beside the base. */
  private noPad(b: BaseRec): string | null {
    if (this.freePads(b).length > 0) return null;
    if (this.placed(b).some((p) => p.id === 'pad')) return copy.moonEvents.noPad.everyLandingPadTaken;
    if (!b.landers.length && !this.out(b).length) return null;
    return (b.stock.pad ?? 0) > 0 ? copy.moonEvents.noPad.placeYourLandingPadFirst : copy.moonEvents.noPad.yourBaseHasNoLanding;
  }
  /** Pads on the plot that no lander stands on or is on its way to. */
  private freePads(b: BaseRec): string[] {
    const taken = new Set([...b.landers.map((l) => l.pad), ...this.out(b).map((m) => m.landPad)]);
    return this.placed(b)
      .filter((p) => p.id === 'pad' && !taken.has(p.key))
      .map((p) => p.key);
  }
  /** Habitats placed (one that's off can be switched on for the crew), waiting on the Moon, and on their way. */
  private habitats(b: BaseRec): number {
    return this.placed(b).filter((p) => p.id === 'habitat').length + (b.stock.habitat ?? 0) + this.out(b).reduce((n, m) => n + (m.manifest?.habitat ?? 0), 0);
  }
  /** An ice mine placed, waiting on the Moon, or on its way. */
  private hasIceMine(b: BaseRec): boolean {
    return this.placed(b).some((p) => p.id === 'icemine') || (b.stock.icemine ?? 0) > 0 || this.out(b).some((m) => (m.manifest?.icemine ?? 0) > 0);
  }
  /** A module `id` placed, waiting on the Moon, or on its way (for the ones a base gets one of: MODULES unique). */
  private has(b: BaseRec, id: ModuleId): boolean {
    return this.placed(b).some((p) => p.id === id) || (b.stock[id] ?? 0) > 0 || this.out(b).some((m) => (m.manifest?.[id] ?? 0) > 0);
  }
  /** Whether the base's radio dish runs now: a tracking station, so a lander launched to or from it now takes
   *  TRACKED_TRIP of the time. */
  private tracking(b: BaseRec, now: number): boolean {
    if (b.cx === null) return false;
    const { lb, f } = this.flowsNow(b, now);
    return lb.modules.some((m, i) => m.id === 'dish' && f.running.includes(i));
  }
  /** A lander's flight time from base `b` (or to it) launched now, ms at today's MISSION_SPEED, and the share of the
   *  usual it takes (TRACKED_TRIP with the base's dish running; fixed for the flight). */
  private tripOf(b: BaseRec, usual: number, now: number): { ms: number; trip?: number } {
    const trip = this.tracking(b, now) ? TRACKED_TRIP : undefined;
    return { ms: Math.round((usual * (trip ?? 1)) / Math.max(1e-6, config.missionSpeed)), ...(trip ? { trip } : {}) };
  }

  // ---- supply canisters ----

  /**
   * The base's supply canisters brought in line with its stocks (lunarlife.ts canisterChange): what its stores and
   * canisters can't hold goes into new canisters on the open ground nearest `near` (the pad a lander came down on, a
   * module taken up), filling outwards, as far as CANISTERS_MAX and the plot's room go; the rest is vented. Canisters
   * no longer needed (the stock fits without them: they're empty) go. Returns the canisters put down and the kg
   * vented, by stock.
   */
  private stow(b: BaseRec, near?: Rect): { added: number; vented: Partial<Record<CanisterHolds, number>> } {
    const none = { added: 0, vented: {} };
    if (!this.moon || b.cx === null || b.cy === null) return none;
    const placed = this.placed(b);
    const cans = placed.filter((p) => p.id === 'canister');
    const have: Partial<Record<CanisterHolds, number>> = {};
    for (const c of cans) have[c.contents!] = (have[c.contents!] ?? 0) + 1;
    // (the caps need no power grids: lifeBase's modules without them)
    const caps = lifeCaps(placed.map((p) => ({ ...newLifeModule(p.id), ...b.switches[p.key], ...(p.contents ? { contents: p.contents } : {}) })));
    let ch = canisterChange(b.stocks, caps, have, Infinity);
    const need = CANISTER_HOLDS.reduce((n, k) => n + ch.add[k], 0);
    const at = near ?? this.stowAt(b, placed);
    const tiles = need > 0 ? this.openGround(b, at, Math.min(need, Math.max(0, CANISTERS_MAX - cans.length))) : [];
    if (need > 0) ch = canisterChange(b.stocks, caps, have, tiles.length);
    // (the empty ones: the furthest from where they'd be put down first)
    const far = (p: Rect): number => Math.hypot(p.x - (at.x + at.w / 2), p.y - (at.y + at.h / 2));
    const world = this.moon.world;
    for (const k of CANISTER_HOLDS) {
      const mine = cans.filter((c) => c.contents === k).sort((p, q) => far(q) - far(p));
      for (const c of mine.slice(0, ch.remove[k])) clearFootprint(world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => DIRT);
    }
    let t = 0;
    for (const k of CANISTER_HOLDS)
      for (let i = 0; i < ch.add[k]; i++, t++) {
        const r = applyBuildRules(world, this.builder(b), canisterKind(k), tiles[t].x, tiles[t].y, { moonBase: true });
        if (!r.ok) warn(`Moon base ${b.id}: no canister at ${tiles[t].x},${tiles[t].y}: ${r.msg}`);
      }
    const vented: Partial<Record<CanisterHolds, number>> = {};
    for (const k of CANISTER_HOLDS)
      if (ch.vent[k] > 0) {
        b.stocks[k] -= ch.vent[k];
        vented[k] = ch.vent[k];
      }
    const removed = CANISTER_HOLDS.reduce((n, k) => n + ch.remove[k], 0);
    if (t || removed || Object.keys(vented).length)
      log(`Moon base ${b.cityName}: ${t} supply canisters put down, ${removed} empty ones gone${Object.keys(vented).length ? `; ${ventedText(vented)}` : ''}`);
    return { added: t, vented };
  }
  /** Where a base's supply canisters go when nothing says: by the pad a lander stands on, else the lander module, else
   *  any pad, else the plot's middle. */
  private stowAt(b: BaseRec, placed: readonly Placed[]): Rect {
    const parked = new Set(b.landers.map((l) => l.pad));
    const mid = { x: (b.cx ?? 0) * CHUNK + CHUNK / 2, y: (b.cy ?? 0) * CHUNK + CHUNK / 2, w: 1, h: 1 };
    return placed.find((p) => p.id === 'pad' && parked.has(p.key)) ?? placed.find((p) => p.id === 'lander') ?? placed.find((p) => p.id === 'pad') ?? mid;
  }
  /** Up to `n` tiles of open ground on the base's plot (no module, no power line; not its edge), the nearest `at`
   *  first: ring by ring round it, each ring from its south-west (in rows, as unloaded off a lander). */
  private openGround(b: BaseRec, at: Rect, n: number): { x: number; y: number }[] {
    if (!this.moon || b.cx === null || b.cy === null || n <= 0) return [];
    const w = this.moon.world;
    const out: { x: number; y: number; d: number }[] = [];
    for (let dy = 1; dy < CHUNK - 1; dy++)
      for (let dx = 1; dx < CHUNK - 1; dx++) {
        const x = b.cx * CHUNK + dx,
          y = b.cy * CHUNK + dy;
        if (w.buildings.at(x, y) || !isDirt(w.get(x, y))) continue;
        const d = Math.max(at.x - x, x - (at.x + at.w - 1), at.y - y, y - (at.y + at.h - 1));
        out.push({ x, y, d });
      }
    return out
      .sort((p, q) => p.d - q.d || q.y - p.y || p.x - q.x)
      .slice(0, n)
      .map(({ x, y }) => ({ x, y }));
  }

  // ---- launches ----

  /** p's city's spaceport (its middle tile), and whether it has power. */
  private spaceport(p: PlayerRecord): { powered: boolean; x: number; y: number } | null {
    const mine = new Set(p.chunks);
    const w = this.earth.world;
    let found: { powered: boolean; x: number; y: number } | null = null;
    for (const b of w.buildings.list()) {
      if (b.kind !== 'spaceport' || !mine.has(chunkKey(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK)))) continue;
      found = { powered: (w.get(b.x + 1, b.y + 1) & PWRBIT) !== 0, x: b.x + 4, y: b.y + 4 };
      if (found.powered) break;
    }
    return found;
  }

  /** p's city's spaceport (tile), for a flight's climb and its crew's splashdown. */
  padOf(p: PlayerRecord): { x: number; y: number } | null {
    const sp = this.spaceport(p);
    return sp && { x: sp.x, y: sp.y };
  }
  earthWidth(): number {
    return this.earth.world.W;
  }
  /** Where a flight from spaceport `pad` splashes down at `at` (the open sea nearest it, off the ice), picked by `seed`. */
  splashFor(pad: { x: number; y: number }, seed: string, at: number): { x: number; y: number } | null {
    return this.splashes.spot(this.earth.world, pad, seed, at);
  }

  /** Why p can't launch anything now (launches.ts asks too), or null when they can. A launch says when (`at`): there
   *  must be a rocket on the pad by then (spaceflights.ts rocketWait). Left out, that isn't said: the client counts down
   *  itself (PadWait), and has what else stops it ready for when the rocket is there. */
  cantFly(p: PlayerRecord, at?: number): string | null {
    if (p.monument) return copy.moonEvents.cantFly.monumentDoesntLaunch;
    const tech = TECHS.find((t) => t.id === MOON_TECH)!;
    if (this.earth.players.science < tech.cost) return copy.moonEvents.cantFly.worldHasntResearchedYet(tech.name.toLowerCase());
    const sp = this.spaceport(p);
    if (!sp) return copy.moonEvents.cantFly.yourCityNeedsSpaceportLaunch;
    if (!sp.powered) return copy.moonEvents.cantFly.yourSpaceportNeedsPower;
    const wait = at === undefined ? 0 : this.flights.rocketWait(p.id, at);
    if (wait) return rocketArrives(wait);
    return null;
  }

  /** Why p can't launch a lander now, or null when they can. `at`: as cantFly's. */
  cantLaunch(p: PlayerRecord, at?: number): string | null {
    if (!this.moon) return copy.moonEvents.cantLaunch.thisServerHasNoMoon;
    const why = this.cantFly(p, at);
    if (why) return why;
    const b = this.baseOf(p.id);
    const needs = MISSIONS.lander.needs;
    if (this.launches && needs && !this.launches.hasDone(p.id, needs)) return copy.moonEvents.cantLaunch.firstFly(missionLower(needs));
    // research a lander waits for (none now: the Moon base research went Dec 15)
    const tech = missionWaitsFor('lander', this.earth.players.science);
    if (tech) return needsResearch(tech);
    if (b && b.cx === null) return copy.moonEvents.cantLaunch.yourFirstLanderHasLand;
    const pad = b && b.cx !== null ? this.noPad(b) : null;
    if (pad) return pad;
    if (p.funds < LAUNCH_COST) return copy.moonEvents.cantLaunch.launchCosts(LAUNCH_COST);
    return steelShort(p);
  }

  /** Launch for p: `manifest` and `crew` on the lander (the first goes into lunar orbit and waits there for p to pick
   *  a plot, landHere, and lands bare; later ones land on a free pad at the base). Returns why not, or null. */
  launch(p: PlayerRecord, manifest: unknown, crew = 0, now = this.now()): string | null {
    const why = this.cantLaunch(p, now);
    if (why) return why;
    let b = this.baseOf(p.id);
    const bad = checkManifest(manifest, crew, (id) => !!b && this.has(b, id));
    if (bad) return bad;
    const man = manifest as Manifest;
    // a module that waits on research (the helium 3 mine) can't be packed yet
    const locked = MODULE_IDS.map((id) => (man[id] ? MODULES[id].tech : undefined)).find((t) => t && !hasTech(t, this.earth.players.science));
    if (locked) return needsResearch(techById(locked)?.name ?? locked);
    // the ice mine waits on the base's rover finding ice
    if ((man.icemine ?? 0) > 0 && !b?.ice) return ICE_LOCK;
    const first = b ? null : checkFirstLander(man, crew);
    if (first) return first;
    // goods come out of the city's stock (those free on the Earth: from nowhere), as far as the base's store has room
    // for them (its supplies: what its stores can't hold goes into canisters, stow)
    for (const id of SPACE_GOOD_IDS) {
      const kg = man[id] ?? 0;
      if (!kg) continue;
      const def = GOODS[id];
      if (!def.free && kg > (p.goods?.[id] ?? 0) + 1e-9) return copy.market.notInStock;
      if (def.baseMax === undefined) continue;
      const room = def.baseMax - (b ? this.goodsHeld(b, id) : 0);
      if (kg > room + 1e-9) return copy.moonEvents.launch.goodsRoom(def.fmt(Math.max(0, room)), def.name.toLowerCase());
    }
    if (crew > 0) {
      const room = ((b ? this.habitats(b) : 0) + (man.habitat ?? 0)) * HABITAT_ROOM;
      const coming = (b ? this.crewToCome(b) : 0) + crew;
      if (coming > room) return room === 0 ? copy.moonEvents.launch.crewNeedsHabitat : copy.moonEvents.launch.yourHabitatsHaveRoomFor(room);
    }
    if (!b) {
      b = this.norm({
        id: crypto.randomUUID(),
        ownerId: p.id,
        cityName: p.cityName,
        mayor: p.name,
        color: p.color,
        cx: null,
        cy: null,
        stock: {},
      } as unknown as BaseRec);
      this.bases.set(b.id, b);
    }
    spend(p, 'construction', LAUNCH_COST);
    useSteel(p);
    for (const id of SPACE_GOOD_IDS) if (man[id] && !GOODS[id].free) p.goods = addGood(p.goods, id, -man[id]!);
    madeStats(p);
    this.earth.players.dirty = true;
    // (it counts down on the pad first: the flight is from its ignition)
    const ignite = now + config.countdownMs;
    const flight = this.tripOf(b, FLIGHT_MS, ignite);
    flight.ms = Math.max(flight.ms, config.liftoffMs); // (its rocket leaves the pad first, however fast missions fly)
    const n = ++b.launches;
    const pad = b.cx === null ? undefined : this.freePads(b)[0];
    const bare = b.cx !== null && !pad;
    const spaceport = this.padOf(p) ?? undefined;
    const flightId = crypto.randomUUID();
    this.flights.launch(
      {
        id: flightId,
        kind: 'lander',
        ownerId: p.id,
        base: b.id,
        launchAt: ignite,
        arriveAt: ignite + flight.ms,
        leaveAt: null,
        endAt: null,
        ...(flight.trip ? { trip: flight.trip } : {}),
        n,
        manifest: { ...man },
        ...(crew ? { crew } : {}),
        ...(pad ? { landPad: pad } : {}),
        ...(bare ? { bare } : {}),
        ...(spaceport ? { pad: spaceport } : {}),
      },
      now,
    );
    this.save();
    log(`${p.name} (${p.cityName}) launched to the Moon, mission ${n}, ${crew} crew${b.cx === null ? '' : `, to ${b.cx},${b.cy}`}`);
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.moonEvents.launch.launchesLanderBuildBaseOn(cityOf(p.cityName, p.name), n),
      ...flightNews({ id: flightId, pad: spaceport }),
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Why p can't land its waiting lander on plot (cx, cy) now, or null when it can. */
  cantLand(p: PlayerRecord, cx: number, cy: number, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    const m = b && this.out(b)[0];
    if (!b || !m) return copy.moonEvents.cantLand.youHaveNoLanderOn;
    if (b.cx !== null) return copy.moonEvents.cantLand.yourBaseAlreadyOnMoon;
    if (now < arrivesAt(m)) return copy.moonEvents.cantLand.yourLanderIsntAtMoon;
    if (!this.plotFree(cx, cy)) return copy.moonEvents.cantLand.thisPlotTaken;
    return null;
  }

  /** p's first lander, waiting in lunar orbit, lands on plot (cx, cy): the base's from now on. Returns why not, or null. */
  landHere(p: PlayerRecord, cx: number, cy: number, now = this.now()): string | null {
    const why = this.cantLand(p, cx, cy, now);
    if (why) return why;
    const b = this.baseOf(p.id)!;
    Object.assign(b, { cx, cy });
    this.touchDown(b, this.out(b)[0], now);
    return null;
  }

  /** Life on the bases goes on (the landers' flights are the store's: spaceflights.ts, which brings their steps). */
  tick(now = this.now()): void {
    for (const b of this.bases.values()) this.live(b, now);
    this.stormNews(now);
  }

  /** Lander `f` is in lunar orbit: a base's first, with no plot yet, waits there for its mayor to pick one. */
  private nearMoon(f: FlightRec, _now: number): void {
    const b = f.base ? this.bases.get(f.base) : undefined;
    if (!b || b.cx !== null) return;
    log(`Moon base ${b.cityName}: its lander is in lunar orbit, waiting for a plot`);
    if (b.ownerId) {
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'success',
        big: true,
        msg: copy.moonEvents.nearMoon.yourLanderOrbitingMoon,
        ...flightNews(f),
        push: { title: copy.moonEvents.nearMoon.pickLandingPlot, flight: f.id, url: MOON_PAGE },
      });
      this.hooks.changedFor(b.ownerId);
    }
  }
  /** Lander `f`'s time has come: out, it touches down (the first, with no plot yet, waits in lunar orbit for its
   *  mayor: false); home, it splashes down. */
  private landerArrived(f: FlightRec, now: number): boolean {
    const b = f.base ? this.bases.get(f.base) : undefined;
    if (!b) {
      this.flights.drop(f); // (its base is gone)
      return true;
    }
    if (f.home) this.splashDown(b, f);
    else if (b.cx === null) return false;
    else this.touchDown(b, f, now);
    return true;
  }

  /** Lander `m` touches down: the first on the bare plot (the lander itself goes on it), the rest on their pads, or
   *  with no pad beside the base, where one in four crash (crash). Its crew and cargo join the base, and it stays,
   *  parked, as a lifeboat. */
  private touchDown(b: BaseRec, m: FlightRec, now: number): void {
    this.live(b, now);
    const spot = this.landSpot(b, m);
    this.flights.drop(m);
    this.blast(b, m.landPad ?? null, spot);
    if (m.bare && Math.random() < config.bareCrashOdds) return this.crash(b, m);
    const first = m.landPad === undefined && !m.bare;
    if (m.landPad === undefined) this.placeLander(b);
    b.landers.push({ pad: m.landPad ?? null, ...(m.n ? { n: m.n } : {}) });
    const crew = m.crew ?? 0;
    b.crew += crew;
    this.seat(b);
    const manifest = m.manifest ?? {};
    // (fuel cell charge, by the tonne: hydrogen and 8 times as much oxygen. Not packed since Dec 16: this can go once
    // the landers launched before then have landed, when flights.json has no "charge")
    const charge = (manifest as { charge?: number }).charge ?? 0;
    b.stocks.hydrogen += (charge * 1000) / 9;
    b.stocks.oxygen += (charge * 8000) / 9;
    if (charge > 0 || SUPPLY_IDS.some((s) => (manifest[s] ?? 0) > 0)) b.suppliedAt = now;
    // its goods into the base's store: its supplies into the stocks the base lives on, the rest kept apart
    const modules = { ...manifest };
    for (const id of SPACE_GOOD_IDS) {
      const kg = modules[id] ?? 0;
      delete modules[id];
      if (!kg) continue;
      if (GOODS[id].supply) b.stocks[id as SupplyId] += kg;
      else b.goods = addGood(b.goods, id, kg);
    }
    b.stock = addManifest(b.stock, modules);
    // (what the stores can't hold goes into supply canisters by the pad, or by the lander module: the first lander's)
    const near = this.placed(b).find((p) => (m.landPad !== undefined ? p.key === m.landPad : p.id === 'lander'));
    const stowed = this.stow(b, near);
    if (b.lifeAt < gridFloor(now)) b.lifeAt = gridFloor(now); // (a base in standby starts its clock now)
    log(`Moon base ${b.cityName}: lander ${m.n ?? '?'} touched down at ${b.cx},${b.cy} with ${crew} crew`);
    const down = spot ? onMoon(spot) : atBase(b);
    if (b.ownerId) {
      // a city's first lander to land adds its science (missions.ts) and FIRST_LANDING_SCIENCE, credited to its mayor;
      // the landers after it add none (Dec 14: the crewed orbit is the one to repeat for science)
      const sci = this.launches?.landed(b.ownerId) ? MISSIONS.lander.science + FIRST_LANDING_SCIENCE : 0;
      if (sci > 0) this.hooks.science(b.ownerId, sci);
      const news = sci > 0 ? ` ${scienceNews(sci)}.` : '';
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'success',
        big: true,
        msg: first ? copy.moonEvents.touchDown.touchdownYourLanderOnMoon(news) : copy.moonEvents.touchDown.touchdownLanderDownBesideYour(m.bare, crew, news),
        ...down,
        push: { title: copy.moonEvents.touchDown.touchdown, flight: m.id, url: MOON_PAGE },
      });
      const canned = stowed.added ? copy.moonEvents.touchDown.supplyCanisterSupplyCanistersPut(stowed.added) : '';
      const vented = ventedText(stowed.vented);
      if (canned || vented)
        this.hooks.toast({
          playerId: b.ownerId,
          kind: 'info',
          msg: [canned, vented ? `💨 ${vented}: ${NO_ROOM}.` : ''].filter(Boolean).join(' '),
          ...down,
        });
      this.hooks.toast({
        playerId: '*',
        except: b.ownerId,
        kind: 'info',
        msg: copy.moonEvents.touchDown.sLanderTouchedDownOn(cityOf(b.cityName, b.mayor)),
        ...down,
      });
    }
    if (b.emergency) this.relieve(b, now);
    this.changedNow(b, now);
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  /** Lander `h`, flying home, splashes down at sea: its crew is home. */
  private splashDown(b: BaseRec, h: FlightRec): void {
    this.flights.drop(h);
    const crew = h.crew ?? 0,
      aboard = h.goods?.he3 ?? 0;
    log(`Moon base ${b.cityName}: lander ${h.n || '?'} splashed down with ${crew} crew${aboard ? ` and ${fmtHe3(aboard)} of helium 3` : ''}`);
    // its helium 3 into the city's stock on the Earth, as far as there's room
    const owner = b.ownerId ? this.earth.players.players.get(b.ownerId) : undefined;
    let he3: string | null = null,
      lost: string | null = null;
    // (its own: helium 3 that had come from the Earth is no news to the Moon stats)
    if (aboard) b.he3Home = (b.he3Home ?? 0) + aboard - (h.fromEarth?.he3 ?? 0);
    if (aboard && owner) {
      const room = cityHolds('he3', owner.stats.built) - (owner.goods?.he3 ?? 0) - this.spokenFor(owner.id, 'he3');
      const kept = Math.max(0, Math.min(aboard, room));
      owner.goods = addGood(owner.goods, 'he3', kept);
      this.earth.players.dirty = true;
      he3 = fmtHe3(aboard);
      if (kept < aboard - 1e-9) lost = fmtHe3(aboard - kept);
    }
    const at = h.splash;
    if (at) this.splashes.add({ id: `${b.id}:${h.launchAt}`, ownerId: b.ownerId, cityName: b.cityName, color: b.color, x: at.x, y: at.y, at: h.arriveAt });
    if ((crew > 0 || he3) && b.ownerId) {
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'success',
        big: true,
        msg: copy.moonEvents.splashDown.splashdownYourLanderYourAstronaut(crew, he3, lost, fmtHe3(cityHolds('he3', owner?.stats.built))),
        ...flightNews(h),
        push: { title: copy.moonEvents.splashDown.splashdown, flight: h.id, ...(at ? { url: mapLink(at) } : {}) },
      });
    }
    if (crew > 0 && b.ownerId) {
      this.hooks.toast({
        playerId: '*',
        except: b.ownerId,
        kind: 'info',
        msg: copy.moonEvents.splashDown.sMoonCrewSplashedDown(cityOf(b.cityName, b.mayor)),
        ...flightNews(h),
      });
    }
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  /** Lander `m`, coming down with no pad, crashes: it, its cargo and its crew are lost. */
  private crash(b: BaseRec, m: FlightRec): void {
    const crew = m.crew ?? 0;
    b.lost += crew;
    log(`Moon base ${b.cityName}: lander ${m.n ?? '?'} crashed landing without a pad, ${crew} crew lost`);
    const lost = crew ? copy.moonEvents.crash.crewAndCargoWereLost(crew) : copy.moonEvents.crash.noOneWasAboard;
    this.tell(b, copy.moonEvents.crash.yourLanderCrashedLandingWithout(lost), { title: copy.moonEvents.crash.landerLost, flight: m.id, url: MOON_PAGE });
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: copy.moonEvents.crash.sLanderCrashedOnMoon(cityOf(b.cityName, b.mayor)),
      ...atBase(b),
    });
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  /** Where lander `f`, on its way out, comes down (its top-left tile): the middle of its pad, or with no pad the free
   *  ground it would be put on now; flying home, where it lifted off from. */
  private landSpot(b: BaseRec, f: FlightRec): { x: number; y: number } | null {
    if (f.home) return f.liftoff ?? null;
    if (b.cx === null) return null;
    if (!f.landPad) return f.bare ? (this.roomForLander(b)?.at ?? null) : null;
    const [x, y] = f.landPad.split(',').map(Number);
    return onPad({ x, y });
  }

  /** The middle of the plot, or the free ground nearest it: where the lander's tool puts it, and its top-left tile. */
  private roomForLander(b: BaseRec): { x: number; y: number; at: { x: number; y: number } } | null {
    if (!this.moon || b.cx === null || b.cy === null) return null;
    const p = this.builder(b),
      w = this.moon.world;
    // (tried on the world as it is, changing nothing)
    let at: { x: number; y: number } | null = null;
    const dry: BuildWorld = {
      W: w.W,
      H: w.H,
      get: (x, y) => w.get(x, y),
      set: () => {},
      frozen: (x, y) => w.frozen(x, y),
      buildings: { at: (x, y) => w.buildings.at(x, y), add: (_kind, x, y) => (at = { x, y }), remove: () => {} },
    };
    const mid = CHUNK / 2;
    for (let r = 0; r < mid - 2; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = b.cx * CHUNK + mid + dx,
            y = b.cy * CHUNK + mid + dy;
          if (applyBuildRules(dry, p, moduleTool('lander'), x, y, { moonBase: true }).ok && at) return { x, y, at };
        }
    return null;
  }

  /** The lander, in the middle of the plot (or as near it as there is room). */
  private placeLander(b: BaseRec): void {
    if (b.cx === null || b.cy === null) return;
    const r = this.roomForLander(b);
    if (!r || !applyBuildRules(this.moon!.world, this.builder(b), moduleTool('lander'), r.x, r.y, { moonBase: true }).ok)
      warn(`Moon base ${b.id}: no room for the lander`);
  }
  /** A lander coming down with no pad may have to make way for what was just built (or have room again): its spot's
   *  news to everyone. */
  private bareComing(b: BaseRec): boolean {
    return this.out(b).some((m) => m.bare);
  }

  // ---- life ----

  /** Bring the base's life up to `now`: its stocks, its lab's science, and what happens when something runs out. */
  private live(b: BaseRec, now: number): void {
    if (b.cx === null) return;
    if (b.emergency) {
      if (now >= b.emergency.until) this.lose(b);
      else if (gridFloor(now) > b.lifeAt) {
        b.lifeAt = gridFloor(now);
        this.relieve(b, now);
        this.save();
        if (b.ownerId) this.hooks.changedFor(b.ownerId);
      }
      return;
    }
    if (b.crew <= 0) {
      b.lifeAt = Math.max(b.lifeAt, gridFloor(now));
      if (b.rover?.out && this.changedNow(b, now)) this.hooks.changed();
      return;
    }
    if (gridFloor(now) <= b.lifeAt) return;
    const lb = this.lifeBase(b);
    const from = b.lifeAt;
    // (the garage its rover drives from)
    const garage = b.rover ? this.roverGarage(b) : null;
    const r = advanceLife(lb, b.stocks, b.lifeAt, now);
    // (helium 3 only grows here: what the mines dug)
    b.he3Mined = (b.he3Mined ?? 0) + Math.max(0, r.stocks.he3 - b.stocks.he3);
    this.firstHelium3(b);
    b.stocks = r.stocks;
    b.lifeAt = r.at;
    this.setDose(b, r.dose, r.jobs, lb.keys);
    // (the grounded left their work)
    r.workers.forEach((n, i) => {
      const sw = b.switches[lb.keys[i]];
      if (!sw?.workers || n >= sw.workers) return;
      if (n) sw.workers = n;
      else delete sw.workers;
    });
    // (crew over the dose limit: their work stops, and their mayor hears once a storm)
    if (r.grounded !== null)
      this.grounded(
        b,
        lb,
        r.grounded,
        lb.modules.reduce((n, m, i) => n + m.workers - r.workers[i], 0),
      );
    lb.modules.forEach((m, i) => m.id === 'solar' && this.setDust(b, lb.keys[i], r.dust[i]));
    if (r.cleaning === undefined) delete b.cleaning;
    else b.cleaning = lb.keys[r.cleaning];
    // (supply canisters emptied: they go)
    if (lb.modules.some((m) => m.id === 'canister')) this.stow(b);
    // (crew who moved into a lander, the habitats short of power: their work stops)
    this.fitHoused(b);
    // (each researcher's hours: the lab's science grows with the crew working there)
    const sci = r.labHours * LAB_SCIENCE_PER_RESEARCHER * config.researchSpeed;
    if (sci > 0) b.science = (b.science ?? 0) + sci;
    if (sci > 0 && b.ownerId) this.hooks.science(b.ownerId, sci);
    if (garage) this.survey(b, garage, Math.round((r.roverHours * 3_600_000) / ROVER_STRETCH_MS) * ROVER_STRETCH_MS, from);
    if (r.ranOut) this.runOut(b, r.ranOut, r.at);
    else if (Math.floor(from / DUST_LOOK_MS) !== Math.floor(r.at / DUST_LOOK_MS)) this.warnDust(b);
    if (this.changedNow(b, now)) this.hooks.changed();
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
  }

  // ---- solar storms (flares.ts, docs/solar-storms.md) ----

  /** The crew's work changed, or some came: who works where, kept beside their doses (lunarlife.ts crewJobs). */
  private seat(b: BaseRec): void {
    if (!b.dose) return;
    const lb = this.lifeBase(b);
    this.setDose(b, lb.dose ?? [], lb.jobs ?? [], lb.keys);
  }
  /** `n` of the crew leave the base (lunarlife.ts crewLeaving), and their work with them: a mine short of its shift
   *  stops. */
  private crewLeave(b: BaseRec, n: number): void {
    const lb = this.lifeBase(b);
    const dose = doseFor(lb.dose, b.crew),
      jobs = lb.jobs ?? crewJobs(dose, undefined, lb.modules);
    const gone = new Set(crewLeaving(dose, jobs, lb.modules, n));
    for (const i of gone) {
      const sw = jobs[i] < 0 ? undefined : b.switches[lb.keys[jobs[i]]];
      if (sw?.workers && --sw.workers < moduleMinWorkers(lb.modules[jobs[i]].id)) delete sw.workers;
    }
    b.crew -= n;
    const stay = <T>(list: readonly T[]) => list.filter((_, i) => !gone.has(i));
    this.setDose(b, stay(dose), stay(jobs), lb.keys);
    this.seat(b);
  }
  /** Kept only while some of the crew has a dose (with none, who is who makes no difference). */
  private setDose(b: BaseRec, dose: readonly number[], jobs: readonly number[], keys: readonly string[]): void {
    if (dose.some((d) => d > 0)) {
      // (rounding grounds no one)
      b.dose = dose.map((d) => (d < DOSE_LIMIT ? Math.min(DOSE_LIMIT - 0.001, Math.round(d * 1000) / 1000) : d));
      b.doseAt = jobs.map((m) => keys[m] ?? '');
    } else {
      delete b.dose;
      delete b.doseAt;
    }
  }
  /** Crew went over DOSE_LIMIT at step `at` of a life run from `lb`: their work stopped (`freed` jobs), and their mayor
   *  hears, once in a storm. */
  private grounded(b: BaseRec, lb: LifeBase, at: number, freed: number): void {
    const n = groundedOf(b.dose);
    log(`Moon base ${b.cityName}: ${n} crew over ${DOSE_LIMIT} mSv${freed ? `, ${freed} jobs freed` : ''}`);
    const storm = lb.storms?.find(([s, e]) => s <= at && at < e);
    const told = storm ? storm[0] : at;
    if (b.groundTold === told) return;
    b.groundTold = told;
    this.tell(b, copy.moonEvents.storm.overLimit(n, DOSE_LIMIT), { title: copy.moonEvents.storm.title, flight: `storm-${b.id}`, url: MOON_PAGE });
  }
  /** Has mayor `id` reached the Moon: a base standing there, or its first lander in lunar orbit waiting for a plot (the
   *  client's state.ts hasMoonBase, moonReached: the Moon tab)? The solar storms are news only for them. */
  moonUnlocked(id: string, now = this.now()): boolean {
    const b = this.baseOf(id);
    return !!b && (b.cx !== null || this.out(b).some((f) => awaitingSite(this.flights.info(f), now)));
  }
  /** The flares changed (one flashed): the mayors on the Moon hear of a storm coming (stormNews). */
  flaresChanged(now = this.now()): void {
    this.stormNews(now);
  }
  /** The storms that mayors on the Moon (moonUnlocked) hear of by `now`, each once: one coming, how long till it comes
   *  (heard with a solar watch probe at the flare, else STORM_SHORT_WARN_MS before: flares.ts stormHeardAt); one that
   *  has come, how long it lasts. Their phones hear of one coming only if their crew would take an outside dose. */
  private stormNews(now: number): void {
    const hits = this.flares().flatMap((f) => f.hits.filter((h) => h.world === 'earth' && now < h.end).map((h) => ({ at: f.at, start: h.start, end: h.end })));
    if (!hits.length) return;
    let told = false;
    for (const b of this.bases.values()) {
      if (!b.ownerId || !this.moonUnlocked(b.ownerId, now)) continue;
      const watch = this.watching(b.ownerId);
      for (const { at, start, end } of hits) {
        if (now >= start) {
          // (on now: how long for; a storm heard of only now, as it comes, is told this once)
          if ((b.stormOnTold ?? 0) >= start) continue;
          b.stormOnTold = start;
          b.stormTold = Math.max(b.stormTold ?? 0, start);
          told = true;
          this.tell(b, copy.moonEvents.storm.stormFor(Math.max(1, Math.round((end - now) / 3_600_000))));
          continue;
        }
        if ((b.stormTold ?? 0) >= start || now < stormHeardAt({ start }, at, watch)) continue;
        b.stormTold = start;
        told = true;
        const min = Math.max(1, Math.round((start - now) / 60_000));
        const msg = copy.moonEvents.storm.stormIn(min >= 90 ? Math.round(min / 60) : 0, min);
        if (b.cx === null || b.crew <= 0 || b.emergency || !this.outsideIn(b, now, start)) this.tell(b, msg);
        else this.tell(b, msg, { title: copy.moonEvents.storm.title, flight: `storm-${b.id}`, url: MOON_PAGE });
      }
    }
    if (told) this.save();
  }
  /** Has base `b` the storm switches: its city's solar watch probe is in place (sunwatch.ts)? */
  private stormSwitches(b: BaseRec): boolean {
    return !!b.ownerId && this.watching(b.ownerId);
  }
  /** Would base `b`'s crew take an outside dose in a storm from `start` (its outside work not sheltering then)? */
  private outsideIn(b: BaseRec, now: number, start: number): boolean {
    this.live(b, now);
    const lb = this.lifeBase(b);
    return lifeFlows(lb, b.stocks, lunarSurface(lb.lat, lb.lon, gridFloor(start)).sunUp, true).outside > 0;
  }

  // ---- dust on the solar arrays (lunardust.ts) ----

  private setDust(b: BaseRec, k: string, dust: number): void {
    // (an array has no switches: its dust is all that's kept)
    if (dust > 0) b.switches[k] = { on: true, night: MODULES.solar.nightOn, dust };
    else delete b.switches[k];
  }
  /** A lander came down or lifted off, on the pad at `pad` or on the bare ground at `at` (its top-left tile): dust on
   *  the solar arrays close by. */
  private blast(b: BaseRec, pad: string | null, at?: { x: number; y: number } | null): void {
    const placed = this.placed(b);
    const from = pad !== null ? placed.find((p) => p.key === pad) : at && { x: at.x, y: at.y, w: MODULES.lander.w, h: MODULES.lander.h };
    if (!from) return;
    for (const p of placed) if (p.id === 'solar') this.setDust(b, p.key, blasted(b.switches[p.key]?.dust ?? 0, tilesApart(from, p), pad !== null));
  }
  /** What everyone sees of it: which arrays look dusty, and the one its crew is cleaning (while there's dust worth it). */
  private dustSeen(b: BaseRec): Pick<MoonBaseInfo, 'dust' | 'cleaning'> {
    const arrays = this.placed(b).filter((p) => p.id === 'solar');
    const dust = arrays.map((p) => b.switches[p.key]?.dust ?? 0);
    if (!dust.some((d) => d >= DUST_SEEN)) return {};
    const looks = arrays.flatMap((p, i): [number, number, DustLook][] => (dustLook(dust[i]) ? [[p.x, p.y, dustLook(dust[i])]] : []));
    const at =
      !b.emergency && this.flowsNow(b, b.lifeAt).f.cleaners > 0
        ? arrays[
            toClean(
              dust,
              arrays.findIndex((p) => p.key === b.cleaning),
            )
          ]
        : undefined;
    return { ...(looks.length ? { dust: looks } : {}), ...(at ? { cleaning: { x: at.x, y: at.y } } : {}) };
  }
  /** What everyone sees of its modules at work: those that need power or crew and stand still now, as its panel has
   *  them (life), each its top-left tile. Kept till the bases are saved or its life steps on; `fresh`: worked out anew. */
  private stoppedSeen(b: BaseRec, now = this.now(), fresh = false): Pick<MoonBaseInfo, 'stopped' | 'shelter'> {
    if (b.cx === null) return {};
    const at = `${this.saves}|${gridFloor(Math.max(now, b.lifeAt))}`,
      was = this.stoppedKept.get(b.id);
    if (was && was.at === at && !fresh) return was.seen;
    const { lb, f } = this.flowsNow(b, now);
    const lit = new Set(lb.modules.filter((m) => m.id === 'solar' || m.id === 'fuelcell').map((m) => m.grid));
    const stopped = lb.modules.flatMap((m, i): [number, number][] => {
      const def = MODULES[m.id];
      if (!(def.kw || def.workers) || (b.crew > 0 && f.running.includes(i) && !isDark(m, lit))) return [];
      const [x, y] = lb.keys[i].split(',').map(Number);
      return [[x, y]];
    });
    // (the modules whose crew walk to a habitat in a storm: set to shelter, and at work but for the storm)
    const sheltering = b.crew > 0 && !b.emergency ? lb.modules.flatMap((m, i) => (shelters(m) && m.workers > 0 ? [i] : [])) : [];
    const g = sheltering.length && f.storm ? lifeFlows(lb, b.stocks, f.sunUp, false) : f;
    const shelter = sheltering.flatMap((i): [number, number, number][] => {
      if (!g.running.includes(i) || !g.workers[i]) return [];
      const [x, y] = lb.keys[i].split(',').map(Number);
      return [[x, y, g.workers[i]]];
    });
    const seen = { ...(stopped.length ? { stopped } : {}), ...(shelter.length ? { shelter } : {}) };
    this.stoppedKept.set(b.id, { at, seen });
    return seen;
  }
  private readonly stoppedKept = new Map<string, { at: string; seen: Pick<MoonBaseInfo, 'stopped' | 'shelter'> }>();
  /** Whether what everyone sees of the base moving by itself changed since last asked: its rover (roverNow), the dust on
   *  its arrays, who cleans them, which modules stand still. */
  private changedNow(b: BaseRec, now: number): boolean {
    const seen = JSON.stringify({ ...this.dustSeen(b), ...this.stoppedSeen(b, now, true) }),
      was = this.seenWas.get(b.id) ?? '{}';
    this.seenWas.set(b.id, seen);
    return this.roverNow(b, now) || seen !== was;
  }
  private readonly seenWas = new Map<string, string>();
  /** Tell its mayor when dust gets the base in trouble within a lunar day (lunarlife.ts dustTrouble). */
  private warnDust(b: BaseRec): void {
    if (!b.ownerId || b.crew <= 0 || b.emergency || b.lifeAt < (b.dustTold ?? 0) + DUST_TELL_MS) return;
    const at = dustTrouble(this.lifeBase(b), b.stocks, b.lifeAt);
    if (at === null) return;
    b.dustTold = b.lifeAt;
    this.tell(b, copy.moonEvents.dust.powerRunsShort(Math.max(1, Math.round((at - b.lifeAt) / (24 * HOUR_MS)))), {
      title: copy.moonEvents.dust.title,
      flight: `dust-${b.id}`,
      url: MOON_PAGE,
    });
  }

  // ---- the rover (rover.ts) ----

  /** The garage the base's rover drives from: the first whose driver is at work and that runs now (at lifeAt), else
   *  the first placed; null with none placed. */
  private roverGarage(b: BaseRec, now = b.lifeAt): { x: number; y: number; running: boolean } | null {
    const { lb, f } = this.flowsNow(b, now);
    let first: { x: number; y: number; running: boolean } | null = null;
    for (let i = 0; i < lb.modules.length; i++) {
      if (lb.modules[i].id !== 'garage') continue;
      const [x, y] = lb.keys[i].split(',').map(Number);
      if (f.running.includes(i) && f.workers[i] > 0) return { x, y, running: true };
      first ??= { x, y, running: false };
    }
    return first;
  }
  /** Whether its rover is out driving from now on (a garage running with its driver, the crew not stranded), brought
   *  up to date; true when that changed what everyone sees (rover.ts RoverInfo). */
  private roverNow(b: BaseRec, now: number): boolean {
    const garage = b.cx === null ? null : this.roverGarage(b, now);
    if (!garage && !b.rover) return false;
    b.rover ??= { seed: Math.floor(this.rand() * 2 ** 31), driven: 0, out: false };
    const out = !!garage?.running && !b.emergency && b.crew > 0;
    const was = b.rover.out;
    b.rover.out = out;
    return was !== out;
  }
  /** `ms` more driven from `garage`: till it has found ice, each stretch it may (rover.ts iceOdds), and by
   *  ICE_SURE_MS it has. After that it just drives on. */
  private survey(b: BaseRec, garage: { x: number; y: number }, ms: number, from = b.lifeAt): void {
    const r = b.rover;
    if (!r || ms <= 0 || b.cx === null || b.cy === null) return;
    const before = r.driven;
    const k0 = Math.floor(r.driven / ROVER_STRETCH_MS);
    r.driven += ms;
    const k1 = Math.floor(r.driven / ROVER_STRETCH_MS);
    if (b.ice) {
      // each stretch it may find something (when: as if it drove from `from` on, as it does but at night)
      for (let k = k0 + 1; k <= k1; k++) this.find(b, garage, k * ROVER_STRETCH_MS, Math.min(b.lifeAt, from + k * ROVER_STRETCH_MS - before));
      // (the trips come round again: the time saved stays bounded, and the rover drives on the same way)
      if (r.driven >= ROVER_CYCLE_MS) r.driven %= ROVER_CYCLE_MS;
      return;
    }
    for (let k = k0 + 1; k <= k1; k++) {
      if (this.rand() >= iceOdds(k)) continue;
      const driven = k * ROVER_STRETCH_MS;
      // where it is then: the same way every page draws it
      const trip = roverTrip(r.seed, driven);
      const at = new RoverRoute(trip.seed, garage.x, garage.y, b.cx, b.cy, this.placed(b)).tileAt(trip.tiles);
      b.ice = { ...at, at: b.lifeAt, driven };
      log(`Moon base ${b.cityName}: its rover found ice at ${at.x},${at.y} after ${Math.round(driven / 60_000)} min of driving`);
      if (b.ownerId)
        this.hooks.toast({
          playerId: b.ownerId,
          kind: 'success',
          big: true,
          msg: copy.moonEvents.survey.yourRoverFoundIce,
          ...onMoon(at),
        });
      this.hooks.toast({
        playerId: '*',
        except: b.ownerId ?? undefined,
        kind: 'info',
        msg: copy.moonEvents.survey.sRoverFoundIceOn(cityOf(b.cityName, b.mayor)),
        ...onMoon(at),
      });
      this.hooks.changed();
      return;
    }
  }

  /** A stretch surveyed after the ice, `driven` into its driving: now and then a find (rover.ts FIND_ODDS), mostly a
   *  rock sample for the world's research, sometimes a rich patch for a mine, marked where the rover is. */
  private find(b: BaseRec, garage: { x: number; y: number }, driven: number, when: number): void {
    const r = b.rover;
    if (!r || b.cx === null || b.cy === null || this.rand() >= FIND_ODDS) return;
    const trip = roverTrip(r.seed, driven);
    const route = new RoverRoute(trip.seed, garage.x, garage.y, b.cx, b.cy, this.placed(b));
    // (back in its garage between trips: nothing to find)
    if (route.home(trip.tiles)) return;
    const s = (b.survey ??= { samples: 0, science: 0, deposits: [], log: [] });
    const note = (f: SurveyInfo['log'][number]) => (s.log = [f, ...s.log].slice(0, SURVEY_LOG_MAX));
    // a rich patch: the helium 3 kind only once its research is known (till then it's rock to the rover), none beside
    // another of its kind, and no more of a kind than DEPOSITS_PER_KIND
    if (s.deposits.length < DEPOSITS_MAX && this.rand() < DEPOSIT_SHARE) {
      const kind: DepositKind = this.rand() < 0.5 ? 'ice' : 'he3';
      const at = route.tileAt(trip.tiles);
      const tech = MODULES.he3mine.tech;
      const known = kind === 'ice' || !tech || hasTech(tech, this.earth.players.science);
      const near = s.deposits.some((d) => d.kind === kind && Math.abs(d.x - at.x) <= DEPOSIT_SPACING && Math.abs(d.y - at.y) <= DEPOSIT_SPACING);
      const room = s.deposits.filter((d) => d.kind === kind).length < DEPOSITS_PER_KIND;
      if (known && !near && room) {
        s.deposits.push({ kind, ...at, at: when });
        const name = DEPOSIT_NAMES[kind];
        const what = `${kind === 'ice' ? 'an' : 'a'} ${name}`;
        note({ kind, what, at: when });
        const pct = `${Math.round(RICH_BONUS * 100)}%`;
        const mine = kind === 'ice' ? copy.moonEvents.find.iceMine : copy.moonEvents.find.helium3Mine;
        log(`Moon base ${b.cityName}: its rover found ${name} at ${at.x},${at.y}`);
        if (b.ownerId)
          this.hooks.toast({
            playerId: b.ownerId,
            kind: 'success',
            big: true,
            msg: copy.moonEvents.find.yourRoverFound(kind === 'ice', what, mine, pct),
            ...onMoon(at),
          });
        this.hooks.changed();
        return;
      }
    }
    const k = sampleAt(this.rand());
    const sci = k.science * config.researchSpeed;
    s.samples++;
    s.science += sci;
    note({ kind: 'sample', what: k.name, science: sci, at: when });
    if (b.ownerId) {
      this.hooks.science(b.ownerId, sci);
      this.hooks.toast({
        playerId: b.ownerId,
        kind: k.rare ? 'success' : 'info',
        ...(k.rare ? { big: true } : {}),
        msg: copy.moonEvents.find.yourRoverFoundSample(k.name, Math.round(sci), k.rare),
        ...onMoon(route.tileAt(trip.tiles)),
      });
    }
  }

  /** `resource` ran out at `at`: the crew leaves on the parked landers, four to each; any left wait for rescue. */
  private runOut(b: BaseRec, resource: Resource, at: number): void {
    const what = RESOURCE_NAMES[resource].toLowerCase();
    const before = b.crew;
    this.board(b, at);
    log(`Moon base ${b.cityName}: ${what} ran out; ${before - b.crew} of ${before} crew left on landers`);
    if (b.crew === 0) {
      this.tell(b, copy.moonEvents.runOut.ranOutCrewLeft(what));
      return;
    }
    b.emergency = { resource, since: at, until: at + RESCUE_MS };
    this.tell(b, copy.moonEvents.runOut.ranOutCrewStranded(what, b.crew));
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: copy.moonEvents.runOut.crewStrandedAtSMoon(b.crew, cityOf(b.cityName, b.mayor), what),
      ...atBase(b),
    });
    this.hooks.changed();
  }

  /** The crew boards the parked landers, as many as fit, and they fly home (the first lander's spot is cleared; a
   *  pad's lander leaves the pad free). */
  private board(b: BaseRec, now: number): void {
    // landers on pads first: the bare first lander is the last to go
    b.landers.sort((p, q) => (p.pad === null ? 1 : 0) - (q.pad === null ? 1 : 0));
    while (b.crew > 0 && b.landers.length > 0) {
      const crew = Math.min(LANDER_SEATS, b.crew);
      this.leave(b, b.landers[0], crew, now);
      this.crewLeave(b, crew);
    }
    this.fitWorkers(b);
  }
  /** Parked lander `l` lifts off for the Earth with `crew` aboard, and flies home (a bare one: the lander module at
   *  `where`, else any, leaves the plot). */
  private leave(b: BaseRec, l: LanderRec, crew: number, now: number, where?: { x: number; y: number }, take?: GoodsStock): void {
    b.landers = b.landers.filter((x) => x !== l);
    const owner = b.ownerId ? this.earth.players.players.get(b.ownerId) : undefined;
    const pad = owner && this.padOf(owner);
    // it takes the helium 3 its mines dug home, and none that came from the Earth, unless told how much (light: it fits
    // beside any crew): what they dug first
    const he3 = Math.min(take?.he3 ?? b.stocks.he3, b.stocks.he3 + (b.goods?.he3 ?? 0));
    const own = Math.min(he3, b.stocks.he3);
    b.stocks.he3 -= own;
    if (he3 > own) b.goods = addGood(b.goods, 'he3', own - he3);
    const flight = this.tripOf(b, HOME_MS, now);
    const splash = (pad && this.splashFor(pad, `${b.id}:${now}`, now + flight.ms)) ?? undefined;
    // where it stands: in the middle of its pad, or the lander module on the bare ground
    const at = this.bareLander(b, l, where);
    const [px, py] = (l.pad ?? '').split(',').map(Number);
    const liftoff = l.pad !== null ? onPad({ x: px, y: py }) : at && { x: at.x, y: at.y };
    this.flights.add({
      id: crypto.randomUUID(),
      kind: 'lander',
      ownerId: b.ownerId,
      base: b.id,
      home: true,
      launchAt: now,
      arriveAt: now + flight.ms,
      leaveAt: null,
      endAt: null,
      ...(flight.trip ? { trip: flight.trip } : {}),
      n: l.n ?? 0,
      crew,
      ...(he3 > 0 ? { goods: { he3 }, ...(he3 > own ? { fromEarth: { he3: he3 - own } } : {}) } : {}),
      ...(splash ? { splash } : {}),
      ...(liftoff ? { liftoff } : {}),
    });
    this.blast(b, l.pad, at);
    if (at) this.clearLander(at);
  }

  /** A stranded crew's base, a step on: back to normal if it can run again (a lander brought what ran out, the sun
   *  rose), else onto any lander there now. */
  private relieve(b: BaseRec, now: number): void {
    if (!b.emergency) return;
    const step = advanceLife(this.lifeBase(b), b.stocks, gridFloor(now), gridFloor(now) + LIFE_STEP_MS);
    if (!step.ranOut) {
      b.emergency = null;
      b.lifeAt = gridFloor(now);
      this.tell(b, copy.moonEvents.relieve.yourMoonBaseRunningAgain, undefined, 'success');
      this.hooks.changed();
      return;
    }
    if (b.landers.length === 0) return;
    this.board(b, now);
    if (b.crew === 0) {
      b.emergency = null;
      this.tell(b, copy.moonEvents.relieve.rescuedLastYourMoonCrew, undefined, 'success');
      this.hooks.changed();
    }
  }

  /** The time ran out for a stranded crew. */
  private lose(b: BaseRec): void {
    const n = b.crew;
    b.lost += n;
    this.crewLeave(b, n);
    this.fitWorkers(b);
    b.emergency = null;
    this.changedNow(b, this.now());
    log(`Moon base ${b.cityName}: ${n} crew lost`);
    this.tell(b, copy.moonEvents.lose.yourMoonCrewWasLost(n));
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: copy.moonEvents.lose.lostCrewOnMoon(cityOf(b.cityName, b.mayor), n),
      ...atBase(b),
    });
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  private tell(b: BaseRec, msg: string, push?: MissionPush, kind: 'success' | 'error' = 'error'): void {
    if (b.ownerId) this.hooks.toast({ playerId: b.ownerId, kind, big: true, msg, ...atBase(b), ...(push ? { push } : {}) });
  }

  /** p switches their base's module at (x, y) on or off, sets whether it runs at night, its workers, or (a fuel cell
   *  plant) its mode. Returns why not, or null. */
  setSwitch(
    p: PlayerRecord,
    x: number,
    y: number,
    on?: boolean,
    night?: boolean,
    workers?: number,
    mode?: FuelCellMode,
    now = this.now(),
    storm?: StormSwitch,
  ): string | null {
    const b = this.baseOf(p.id);
    const mod = b && this.placed(b).find((m) => m.x === x && m.y === y);
    if (!b || !mod) return `no module of the base at ${x}, ${y}`; // (only a stale or hand-made request: not player copy)
    const def = MODULES[mod.id],
      name = def.name.toLowerCase();
    if (on !== undefined || night !== undefined) {
      if (mod.id === 'fuelcell') return copy.moonEvents.switch.cantBeSwitchedOff(name);
      if (!def.kw) return copy.moonEvents.switch.doesntUsePower(name);
    }
    if (mode !== undefined) {
      if (mod.id !== 'fuelcell') return copy.moonEvents.switch.hasNoModes(name);
      if (!isFuelCellMode(mode)) return copy.moonEvents.switch.fuelCellPlantsModeAuto;
    }
    if (storm !== undefined && (!hasStormSwitch(mod.id) || !isStormSwitch(storm) || !this.stormSwitches(b))) return copy.moonEvents.storm.stormSwitchOnly(name);
    this.live(b, now);
    if (mod.id === 'habitat') {
      night = undefined; // (just on or off)
      if (on === false && !this.fitsWithout(b, mod.key, now)) return copy.moonEvents.switch.crewDoesntFit;
    }
    this.seat(b); // (who works where before the change)
    const sw = b.switches[mod.key];
    const cur = { on: sw?.on ?? true, night: sw?.night ?? def.nightOn, workers: sw?.workers ?? 0, mode: mode ?? sw?.mode ?? 'auto' };
    if (workers !== undefined) {
      if (!def.workers) return copy.moonEvents.switch.noOneWorksIn(name);
      if (!Number.isInteger(workers) || workers < 0 || workers > def.workers) return copy.moonEvents.switch.takesOneWorkerUpWorkers(name, def.workers);
      // (only the crew the habitats with power house: crew on their way get no work till they land. Taking work away
      // is always fine)
      const why = workers > cur.workers ? this.cantWork(b, mod.key, workers, now) : null;
      if (why) return why;
      cur.workers = workers;
    }
    b.switches[mod.key] = {
      on: on ?? cur.on,
      night: night ?? cur.night,
      ...(cur.workers ? { workers: cur.workers } : {}),
      ...(cur.mode !== 'auto' ? { mode: cur.mode } : {}),
      ...(sw?.holds ? { holds: sw.holds } : {}),
      ...(sw?.dust ? { dust: sw.dust } : {}),
      ...((storm ?? sw?.storm) ? { storm: storm ?? sw?.storm } : {}),
    };
    this.seat(b);
    // (a fuel cell plant's worker taken off, or its mode, can take the habitats' power by night; a habitat off, its room)
    this.fitHoused(b, now);
    if (this.changedNow(b, now)) this.hooks.changed();
    this.save();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Whether all the crew has somewhere to live with the habitat at `k` off: in the others that run then (one may get
   *  the power it frees) and the parked landers' seats. */
  private fitsWithout(b: BaseRec, k: string, now: number): boolean {
    const lb = this.lifeBase(b);
    const modules = lb.modules.map((m, i) => (lb.keys[i] === k ? { ...m, on: false } : m));
    const sunUp = lunarSurface(lb.lat, lb.lon, gridFloor(Math.max(now, b.lifeAt))).sunUp;
    return lifeFlows({ ...lb, modules }, b.stocks, sunUp).inLander <= (lb.seats ?? 0);
  }

  /** p sets what their base's storage tank at (x, y) holds. What the other stores can't take of what it held is
   *  vented (tankVent), and they're told. Returns why not, or null. */
  setTank(p: PlayerRecord, x: number, y: number, holds: TankHolds, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    const mod = b && this.placed(b).find((m) => m.x === x && m.y === y);
    if (!b || !mod) return `no module of the base at ${x}, ${y}`; // (only a stale or hand-made request: not player copy)
    if (mod.id !== 'tank') return copy.moonEvents.tank.isntStorageTank(MODULES[mod.id].name.toLowerCase());
    if (!isTankHolds(holds)) return copy.moonEvents.tank.storageTankHolds(TANK_HOLDS.join(', ').replace(/, (?=[^,]*$)/, ' or '));
    this.live(b, now);
    const sw = b.switches[mod.key],
      was = sw?.holds ?? 'water';
    if (holds === was) return null;
    const vented = this.ventTank(b, mod.key);
    b.switches[mod.key] = { on: sw?.on ?? true, night: sw?.night ?? MODULES.tank.nightOn, ...(holds !== 'water' ? { holds } : {}) };
    this.stow(b, mod); // (room for what supply canisters hold: they go)
    this.fitHoused(b, now); // (hydrogen vented: by night the habitats may be short of power)
    this.save();
    this.hooks.changedFor(p.id);
    if (vented) this.hooks.toast({ playerId: p.id, kind: 'info', msg: `💨 ${ventText(vented, was)}`, ...onMoon({ x, y }) });
    return null;
  }

  /** What the storage tank at `k` holds, as far as the other stores can't take it, vented now (it's switched or taken
   *  up): kg. */
  private ventTank(b: BaseRec, k: string): number {
    const lb = this.lifeBase(b);
    const holds = lb.modules[lb.keys.indexOf(k)]?.holds ?? 'water';
    const kg = tankVent(b.stocks, lifeCaps(lb.modules), holds);
    b.stocks[holds] -= kg;
    return kg;
  }

  /** p sends one of their base's parked landers home with `crew` aboard, freeing its pad. Returns why not, or null. */
  sendHome(p: PlayerRecord, crew: number, at?: { x: number; y: number }, now = this.now(), take?: GoodsStock): string | null {
    const b = this.baseOf(p.id);
    if (!b || b.landers.length === 0) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    if (!Number.isInteger(crew) || crew < 0 || crew > Math.min(LANDER_SEATS, b.crew)) return copy.moonEvents.sendHome.landerSeats(LANDER_SEATS, b.crew);
    const l = at ? this.landerAt(b, at) : (b.landers.find((x) => x.pad !== null) ?? b.landers[0]);
    if (typeof l === 'string') return l;
    this.live(b, now);
    const { inLander, must } = this.livingIn(b, now);
    if (crew < must) return copy.moonEvents.sendHome.crewLiveInLanderS(inLander, b.landers.length, must);
    this.leave(b, l, crew, now, at, take);
    this.crewLeave(b, crew);
    this.fitWorkers(b);
    this.changedNow(b, now);
    log(`Moon base ${b.cityName}: a lander went home with ${crew} crew`);
    this.save();
    this.hooks.changedFor(p.id);
    this.hooks.changed();
    return null;
  }

  /** The parked lander clicked: on the pad at `at`, or a lander module there (one standing on the bare ground); or why
   *  there's none. */
  private landerAt(b: BaseRec, at: { x: number; y: number }): LanderRec | string {
    const mod = this.placed(b).find((m) => m.x === at.x && m.y === at.y);
    if (!mod) return copy.moonEvents.sendHome.noLanderYourBaseThere;
    if (mod.id === 'pad') return b.landers.find((x) => x.pad === mod.key) ?? copy.moonEvents.sendHome.noLanderOnThisPad;
    return (mod.id === 'lander' && b.landers.find((x) => x.pad === null)) || copy.moonEvents.sendHome.thatIsntLander;
  }
  /** The crew living in the landers, with no room in a habitat with power, and how many of them the others couldn't
   *  seat if one went. */
  private livingIn(b: BaseRec, now: number): { inLander: number; must: number } {
    const { inLander } = this.flowsNow(b, now).f;
    return { inLander, must: Math.min(LANDER_SEATS, inLander - (b.landers.length - 1) * LANDER_SEATS) };
  }

  /** p's crew scraps the base's parked lander at (x, y), freeing its pad: LANDER_SCRAP goes into the base's cargo.
   *  Returns why not, or null. */
  scrapLander(p: PlayerRecord, x: number, y: number, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    if (!b || b.landers.length === 0) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    const l = this.landerAt(b, { x, y });
    if (typeof l === 'string') return l;
    this.live(b, now);
    // (its life up to now can have flown the crew home, on this lander too)
    if (!b.landers.includes(l)) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    if (b.crew === 0) return copy.moonEvents.scrapLander.noCrew;
    const { inLander, must } = this.livingIn(b, now);
    if (must > 0) return copy.moonEvents.scrapLander.crewLiveInIt(inLander);
    const dark = this.darkModules(b);
    b.landers = b.landers.filter((q) => q !== l);
    const at = this.bareLander(b, l, { x, y });
    if (at) this.clearLander(at);
    b.stock = addManifest(b.stock, LANDER_SCRAP);
    // (one on the bare ground links the modules it touches: what it cuts off has no power, as when a module is taken up)
    this.fitHoused(b, now);
    this.changedNow(b, now);
    const cut = [...this.darkModules(b)].filter((k) => !dark.has(k)).length;
    if (cut) this.hooks.toast({ playerId: p.id, kind: 'info', msg: copy.moonEvents.moonBases.moduleHasModulesHaveNo(cut, LINK_IT(cut)), ...atBase(b) });
    log(`Moon base ${b.cityName}: a lander was scrapped`);
    this.save();
    this.hooks.changedFor(p.id);
    this.hooks.changed();
    return null;
  }
  /** The lander module of parked lander `l`, if it stands on the bare ground: the one at `where`, else any. */
  private bareLander(b: BaseRec, l: LanderRec, where?: { x: number; y: number }): Placed | undefined {
    const landers = l.pad === null ? this.placed(b).filter((p) => p.id === 'lander') : [];
    return landers.find((p) => p.x === where?.x && p.y === where?.y) ?? landers[0];
  }
  /** A lander module leaves the plot. */
  private clearLander(at: Placed): void {
    if (this.moon) clearFootprint(this.moon.world, { cx: at.x + 1, cy: at.y + 1, w: at.w, h: at.h }, () => DIRT);
  }

  // ---- building ----

  /** The build rules' view of a base's city: its one plot, money no object (modules come from what has landed). */
  private builder(b: BaseRec): BuildPlayer {
    return {
      funds: Number.MAX_SAFE_INTEGER,
      ownsChunk: (cx, cy) => cx === b.cx && cy === b.cy,
      unlocked: () => [],
      inSeason: () => true,
      railLinked: false,
      countMilestone: () => 0,
      countCustom: () => 0,
      sciencePool: 0,
    };
  }

  /** p places a module (its tool) at (x, y) on the Moon, or takes one back up (Pick up: the tool 'bulldozer'). */
  build(p: PlayerRecord, tool: ToolId, x: number, y: number, now = this.now()): BuildResult {
    const b = this.baseOf(p.id);
    if (!b || !this.moon) return { ok: false, msg: copy.moonEvents.moonBases.yourCityHasNoMoon, kind: 'info' };
    const world = this.moon.world;
    this.live(b, now); // (what was, worked out before the change)
    if (tool === 'bulldozer') {
      const at = Number.isInteger(x) && Number.isInteger(y) ? world.buildings.at(x, y) : undefined;
      const mod = at ? moduleOfKind(at.kind) : null;
      if (at && mod === 'pad' && b.landers.some((l) => l.pad === key(at.x, at.y)))
        return { ok: false, msg: copy.moonEvents.moonBases.theresLanderOnThisPad, kind: 'info' };
      if (at && mod === 'pad' && this.out(b).some((m) => m.landPad === key(at.x, at.y)))
        return { ok: false, msg: copy.moonEvents.moonBases.landerComingInThisPad, kind: 'info' };
      if (at && mod === 'habitat') {
        const why = this.cantClear(b, key(at.x, at.y), now);
        if (why) return { ok: false, msg: why, kind: 'info' };
      }
      const cable = !at && Number.isInteger(x) && Number.isInteger(y) && (world.get(x, y) & CONDBIT) !== 0;
      // (as on the Earth, anything can be taken up: what it cuts off just has no power, and the mayor is told)
      const dark = this.darkModules(b);
      // (a tank's or a supply canister's contents: what the other stores can't take is vented, as when it's switched)
      const contents = at ? canisterOfKind(at.kind) : null;
      const holds = at && mod === 'tank' ? (b.switches[key(at.x, at.y)]?.holds ?? 'water') : contents;
      const caps = holds ? lifeCaps(this.lifeBase(b).modules) : null;
      const vent = !holds || !caps ? 0 : contents ? canisterVent(b.stocks, caps, contents) : tankVent(b.stocks, caps, holds as TankHolds);
      const r = applyBuildRules(world, this.builder(b), 'bulldozer', x, y, { moonBase: true });
      if (r.ok && (mod || cable)) {
        if (cable) b.stock = addManifest(b.stock, { cable: 1 });
        if (mod && at) {
          // (a canister isn't cargo, and a control centre is disabled (lunar.ts): they're gone)
          if (mod !== 'canister' && mod !== 'control') b.stock = addManifest(b.stock, { [mod]: 1 });
          // (its dust goes with it)
          if (mod === 'solar') b.stockDust = (b.stockDust ?? 0) + (b.switches[key(at.x, at.y)]?.dust ?? 0);
          delete b.switches[key(at.x, at.y)];
          this.seat(b);
        }
        if (holds && vent) b.stocks[holds] -= vent;
        // (a store taken up: what's left over goes into supply canisters where it stood)
        const stowed = at && mod !== 'canister' ? this.stow(b, at) : { added: 0, vented: {} };
        // (a habitat, or its power, taken up: crew who move into a lander stop work)
        this.fitHoused(b, now);
        if (this.changedNow(b, now) || mod === 'garage' || this.bareComing(b)) this.hooks.changed(); // (a garage, and its rover, gone)
        this.save();
        this.hooks.changedFor(p.id);
        const cut = [...this.darkModules(b)].filter((k) => !dark.has(k)).length;
        const spilt = ventedText(stowed.vented);
        const msg = [
          holds && vent ? `💨 ${ventText(vent, holds)}` : '',
          stowed.added ? copy.moonEvents.moonBases.whatItsStoresHeldIn(stowed.added) : '',
          spilt ? `💨 ${spilt}: ${NO_ROOM}` : '',
          cut ? copy.moonEvents.moonBases.moduleHasModulesHaveNo(cut, LINK_IT(cut)) : '',
        ]
          .filter(Boolean)
          .join('. ');
        if (msg) return { ...r, msg };
      }
      return r;
    }
    if (tool === 'wire') {
      if (!(b.stock.cable ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noPowerLineLeftAt, kind: 'info' };
      const r = applyBuildRules(world, this.builder(b), 'wire', x, y, { moonBase: true });
      if (!r.ok) return r;
      b.stock = addManifest(b.stock, { cable: 1 }, -1);
      this.fitHoused(b, now); // (grids joined: one short of power can take a habitat's)
      this.save();
      this.hooks.changedFor(p.id);
      return r;
    }
    const mod = moduleOfKind(TOOLS[tool]?.custom ?? '');
    if (mod === 'lander') return this.parkLander(b, p, x, y, now);
    if (!mod) return { ok: false, msg: copy.moonEvents.moonBases.onlyBasesModulesCanBe, kind: 'info' };
    if (mod === 'canister') return { ok: false, msg: copy.moonEvents.moonBases.supplyCanistersArentPlaced, kind: 'info' };
    if (!(b.stock[mod] ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noAtBase(MODULES[mod].name.toLowerCase()), kind: 'info' };
    if (mod === 'icemine' && !b.ice) return { ok: false, msg: ICE_LOCK, kind: 'info' };
    if (MODULES[mod].unique && this.placed(b).some((q) => q.id === mod))
      return { ok: false, msg: copy.moonEvents.moonBases.baseOnlyGetsOne(MODULES[mod].name.toLowerCase()), kind: 'info' };
    const r = applyBuildRules(world, this.builder(b), tool, x, y, { moonBase: true });
    if (!r.ok) return r;
    const at = world.buildings.at(x, y);
    if (mod === 'solar' && at && b.stockDust) {
      // (its share of the dust on those in the stock)
      const dust = Math.min(DUST_MAX, b.stockDust / (b.stock.solar ?? 1));
      this.setDust(b, key(at.x, at.y), dust);
      b.stockDust -= dust;
    }
    b.stock = addManifest(b.stock, { [mod]: 1 }, -1);
    if (!b.stock.solar) delete b.stockDust;
    this.stow(b); // (a new store: supply canisters it has room for go)
    this.checkMilestone(b, p);
    if (this.changedNow(b, now) || mod === 'garage' || this.bareComing(b)) this.hooks.changed(); // (a rover to draw)
    this.save();
    this.hooks.changedFor(p.id);
    // (as on the Earth, it can go anywhere: with no power where it stands it just doesn't work yet)
    if (at && this.darkModules(b).has(key(at.x, at.y))) return { ...r, msg: copy.moonEvents.moonBases.notPoweredYet(LINK_IT(1)) };
    if (mod === 'solar' && !this.flowsNow(b, now).f.sunUp) return { ...r, msg: SOLAR_NIGHT };
    return r;
  }

  /** p puts an extra lander from the base's cargo on the landing pad at (x, y) (any tile of it), parked there like one
   *  that flew in: seats home, till it flies or is scrapped. */
  private parkLander(b: BaseRec, p: PlayerRecord, x: number, y: number, now: number): BuildResult {
    if (!(b.stock.lander ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noAtBase(cargoName('lander').toLowerCase()), kind: 'info' };
    const world = this.moon!.world;
    const r = parkLanderRules(world, this.builder(b), x, y, (pad) => {
      const k = key(pad.x, pad.y);
      return b.landers.some((l) => l.pad === k) ? 'parked' : this.out(b).some((m) => m.landPad === k) ? 'coming' : undefined;
    });
    if (!r.ok) return r;
    const pad = padAt(world, x, y)!;
    b.stock = addManifest(b.stock, { lander: 1 }, -1);
    b.landers.push({ pad: key(pad.x, pad.y) });
    log(`Moon base ${b.cityName}: an extra lander was put on the pad at ${pad.x},${pad.y}`);
    // (a stranded crew boards it, as one that lands)
    if (b.emergency) this.relieve(b, now);
    this.changedNow(b, now);
    this.save();
    this.hooks.changedFor(p.id);
    this.hooks.changed(); // (everyone's map shows it)
    return r;
  }

  /** Why the habitat at `k` can't be taken up now, or null: crew live in it, and the other habitats with power and the
   *  parked landers' seats can't take them all (crew moving into a lander stop work, but have somewhere to live). A
   *  habitat that's off or has no power houses no one, and goes. */
  private cantClear(b: BaseRec, k: string, now: number): string | null {
    const { lb, f } = this.flowsNow(b, now);
    const here = habitatCrew(lb, f)[lb.keys.indexOf(k)] ?? 0;
    if (here <= 0 || b.crew <= f.room - HABITAT_ROOM + (lb.seats ?? 0)) return null;
    return copy.moonEvents.cantClear.crewLiveHere(here);
  }

  /** The core base stands: the Moon base milestone, for good. */
  private checkMilestone(b: BaseRec, p: PlayerRecord): void {
    if (b.complete || !this.moon || b.cx === null || b.cy === null) return;
    const keys = [chunkKey(b.cx, b.cy)];
    if (!CORE_MODULES.every((m) => countCustomIn(this.moon!.world, keys, moduleKind(m)) > 0)) return;
    b.complete = true;
    p.moonBase = true;
    refreshMilestoneStats(p);
    this.earth.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the Moon base milestone`);
    this.hooks.toast({
      playerId: p.id,
      kind: 'success',
      big: true,
      msg: copy.moonEvents.checkMilestone.yourMoonBaseComplete,
      ...atBase(b),
    });
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.moonEvents.checkMilestone.builtMoonBase(cityOf(p.cityName, p.name), p.name),
      ...atBase(b),
    });
    this.hooks.changed();
  }

  /** Its first helium 3 is mined: its city's helium 3 milestone, for good, which unlocks the fusion plant. (The plant
   *  is named only once it can be built.) */
  private firstHelium3(b: BaseRec): void {
    const p = b.ownerId && (b.he3Mined ?? 0) > 0 ? this.earth.players.players.get(b.ownerId) : undefined;
    if (!p || p.helium3) return;
    p.helium3 = true;
    refreshMilestoneStats(p);
    this.earth.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the helium 3 milestone`);
    const canBuild = isResearched('fusion', this.earth.players.science);
    this.hooks.toast({ playerId: p.id, kind: 'success', big: true, msg: copy.moonEvents.firstHelium3.yourMoonBaseMined(canBuild), ...atBase(b) });
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.moonEvents.firstHelium3.minedHelium3(cityOf(p.cityName, p.name), p.name),
      ...atBase(b),
    });
  }

  /**
   * p's city is gone (abandoned, released, or retired: `monument` its new record): a retired city's base goes with
   * it; otherwise the base stays on the Moon as it is, a monument to the city. Its crew is flown home either way: no
   * one is lost because a mayor left.
   */
  cityEnded(p: PlayerRecord, monument: PlayerRecord | null): void {
    const b = this.baseOf(p.id);
    if (!b) return;
    if (b.cx === null) {
      // nothing on the Moon yet (its lander never landed): it goes with the city
      this.bases.delete(b.id);
      this.flights.dropWhere((f) => f.base === b.id);
      this.save();
      this.hooks.changed();
      return;
    }
    if (b.crew > 0) log(`Moon base ${b.cityName}: its city is gone; ${b.crew} crew flown home`);
    this.crewLeave(b, b.crew);
    this.fitWorkers(b);
    b.emergency = null;
    this.flights.dropWhere((f) => f.base === b.id && !f.home);
    this.changedNow(b, this.now());
    b.ownerId = monument ? monument.id : null;
    // (its landers flying home go on, the monument's now)
    for (const f of this.homeward(b)) f.ownerId = b.ownerId;
    this.flights.save();
    if (monument && b.complete) monument.moonBase = true;
    this.save();
    this.hooks.changed();
  }

  // ---- what the pages see ----

  /** The owner's record, with the names it has now. */
  private refresh(b: BaseRec): PlayerRecord | undefined {
    const o = b.ownerId ? this.earth.players.players.get(b.ownerId) : undefined;
    if (o && o.cityName) Object.assign(b, { cityName: o.cityName, mayor: o.name, color: o.color });
    return o;
  }

  /** Bases from before suppliedAt was kept (Dec 18): their time from `file` ({ base's city name: ms epoch }, made
   *  from the server log's touchdowns at the deploy), once. */
  private backfillSupplied(file: string): void {
    if (!fs.existsSync(file)) return;
    let at: Record<string, number>;
    try {
      at = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, number>;
    } catch (e) {
      warn(`Could not read ${file}: ${(e as Error).message}`);
      return;
    }
    let n = 0;
    for (const b of this.bases.values()) {
      const t = at[b.cityName];
      if (b.suppliedAt !== undefined || b.cx === null || typeof t !== 'number' || !Number.isFinite(t)) continue;
      b.suppliedAt = t;
      n++;
    }
    if (n) {
      log(`moon bases: last supplies of ${n} base(s) from ${RESUPPLIED_FILE}`);
      this.save();
    }
  }

  private info(b: BaseRec): MoonBaseInfo {
    this.refresh(b);
    return {
      id: b.id,
      ownerId: b.ownerId,
      cityName: b.cityName,
      mayor: b.mayor,
      color: b.color,
      cx: b.cx,
      cy: b.cy,
      launches: b.launches,
      complete: !!b.complete,
      crew: b.crew,
      stranded: b.emergency ? { resource: b.emergency.resource, until: b.emergency.until } : null,
      lost: b.lost,
      modules: this.placed(b).filter((p) => p.id !== 'lander' && p.id !== 'canister').length,
      landers: b.landers.length,
      parked: b.landers.flatMap((l) => {
        if (!l.pad) return [];
        const [x, y] = l.pad.split(',').map(Number);
        return [onPad({ x, y })];
      }),
      he3Mined: b.he3Mined ?? 0,
      he3Home: b.he3Home ?? 0,
      science: Math.round(b.science ?? 0),
      ...(b.suppliedAt !== undefined ? { suppliedAt: b.suppliedAt } : {}),
      ...(b.ice ? { ice: { ...b.ice } } : {}),
      ...(b.survey ? { survey: { ...b.survey, deposits: b.survey.deposits.map((d) => ({ ...d })), log: b.survey.log.map((f) => ({ ...f })) } } : {}),
      ...(b.cx === null ? {} : this.dustSeen(b)),
      ...this.stoppedSeen(b),
      ...(() => {
        const r = this.roverInfo(b);
        return r ? { rover: r } : {};
      })(),
    };
  }
  /** Its rover as everyone sees it: while a garage stands. */
  private roverInfo(b: BaseRec): RoverInfo | null {
    if (!b.rover || b.cx === null) return null;
    const g = this.roverGarage(b);
    return g && { x: g.x, y: g.y, seed: b.rover.seed, driven: b.rover.driven, at: b.lifeAt, out: b.rover.out };
  }
  /** Every base. (Their landers in flight are in the store's list: spaceflights.ts.) */
  list(): { bases: MoonBaseInfo[] } {
    return { bases: [...this.bases.values()].map((b) => this.info(b)) };
  }

  /** Life on base `b` now, for its panel. */
  private life(b: BaseRec, now: number): MoonLife | null {
    if (b.cx === null) return null;
    const lb = this.lifeBase(b);
    const fc = forecastLife(lb, b.stocks, Math.max(now, b.lifeAt));
    const f = fc.now;
    const lit = new Set(lb.modules.filter((m) => m.id === 'solar' || m.id === 'fuelcell').map((m) => m.grid));
    const state = (i: number): MoonModuleInfo['state'] =>
      isDark(lb.modules[i], lit)
        ? 'dark'
        : b.crew <= 0
          ? 'off'
          : f.running.includes(i)
            ? 'running'
            : f.shed.includes(i)
              ? 'shed'
              : f.unstaffed.includes(i)
                ? 'unstaffed'
                : f.dry.includes(i)
                  ? 'dry'
                  : f.storm && shelters(lb.modules[i]) && lb.modules[i].on && (f.sunUp || lb.modules[i].night)
                    ? 'storm'
                    : 'off';
    const pads = lb.modules.filter((m) => m.id === 'pad').length;
    const home = habitatCrew(lb, f);
    const room = lb.modules.filter((m, i) => m.id === 'habitat' && m.on && state(i) !== 'dark' && state(i) !== 'shed').length * HABITAT_ROOM;
    const housed = Math.min(b.crew, room);
    const jobs = lb.modules.reduce((n, m) => n + m.workers, 0);
    const force = this.workforce(b, lb, now);
    const free = Math.max(0, Math.min(force.crew, force.room) - jobs);
    const dose = doseFor(lb.dose, b.crew);
    return {
      crew: b.crew,
      // (those given no work: crew given work in a mine short of its shift wait there. The grounded don't work)
      idle: Math.max(0, Math.min(housed, b.crew - f.grounded) - jobs),
      dose: dose.map((d) => Math.round(d)).sort((p, q) => p - q),
      grounded: f.grounded,
      ...(f.storm && b.crew > 0 && !b.emergency
        ? {
            storm: {
              outside: f.outside,
              modules: f.inside - f.inLander,
              landers: f.inLander,
              rateOut: stormRate('icemine', f.sunUp),
              rateIn: stormRate('lander', f.sunUp),
            },
          }
        : {}),
      free,
      // (the habitats that work: one that's off or has no power houses no one)
      room,
      housed,
      inLander: b.crew - housed,
      toDry: b.crew > 0 && !b.emergency ? fc.toDry : null,
      landers: b.landers.length,
      pads,
      padsFree: this.freePads(b).length,
      stocks: { ...b.stocks },
      caps: lifeCaps(lb.modules),
      // (a stranded crew's base is frozen: nothing changes)
      rates: b.crew > 0 && !b.emergency ? lifeRates(lb, b.stocks, Math.max(now, b.lifeAt)) : { ...NO_STOCKS },
      sunUp: f.sunUp,
      sunChange: fc.sunChange,
      runsOut: b.crew > 0 && !b.emergency ? fc.runsOut : null,
      power: { load: f.loadKw, solar: f.solarKw, fuelCell: f.fuelCellKw, split: f.splitKw, waste: f.wasteKw },
      modules: lb.modules.map((m, i) => {
        const [x, y] = lb.keys[i].split(',').map(Number);
        const k = lb.keys[i];
        const lander =
          m.id === 'lander' || b.landers.some((l) => l.pad === k)
            ? ('parked' as const)
            : this.out(b).some((mi) => mi.landPad === k)
              ? ('coming' as const)
              : undefined;
        const info: MoonModuleInfo = { id: m.id, x, y, on: m.on, night: m.night, state: state(i), workers: m.workers };
        // (none free, but staffing it gives a habitat the power to house one more: by night, a fuel cell plant)
        if (!free && m.id === 'fuelcell' && m.workers < MODULES.fuelcell.workers && !this.cantWork(b, k, m.workers + 1, now)) info.hire = true;
        if (m.id === 'habitat') info.crew = home[i];
        if (m.id === 'fuelcell') info.mode = m.mode ?? 'auto';
        if (m.id === 'tank') info.holds = m.holds ?? 'water';
        if (hasStormSwitch(m.id) && this.stormSwitches(b)) info.storm = shelters(m) ? 'shelter' : 'work';
        const doses = dose.flatMap((d, c) => (lb.jobs?.[c] === i ? [Math.round(d)] : []));
        if (doses.length) info.dose = doses.sort((p, q) => p - q);
        if (f.storm && !b.emergency && f.running.includes(i) && f.workers[i] && stormRate(m.id, f.sunUp)) info.rate = stormRate(m.id, f.sunUp);
        if (m.contents) info.contents = m.contents;
        if (m.rich) info.rich = true;
        if ((m.dust ?? 0) >= DUST_SEEN) info.dust = Math.round(m.dust! * 1000) / 1000;
        if (m.id === 'hydroponics' && info.state === 'running') {
          info.water = f.workers[i] * HYDRO_WATER_KG_DAY * f.bays.share;
          if (f.bays.short) info.short = true;
        }
        if (lander) info.lander = lander;
        return info;
      }),
    };
  }

  /** p's own base, for them. */
  mine(p: PlayerRecord, now = this.now()): MyMoonBase | null {
    const b = this.baseOf(p.id);
    if (!b) return null;
    return {
      ...this.info(b),
      stock: { ...b.stock },
      ...(b.goods ? { goods: { ...b.goods } } : {}),
      goodsHeld: Object.fromEntries(SPACE_GOOD_IDS.filter((id) => GOODS[id].baseMax !== undefined).map((id) => [id, this.goodsHeld(b, id)])),
      inFlight: this.out(b).map((m) => this.flights.info(m)),
      homeward: this.homeward(b).map((h) => this.flights.info(h)),
      uniques: MODULE_IDS.filter((id) => MODULES[id].unique && this.has(b, id)),
      tracking: this.tracking(b, now),
      life: this.life(b, now),
    };
  }

  /** The bases' plots, as the Moon's page shows claims (a monument's base: one of the monuments). */
  claims(): ClaimInfo[] {
    return [...this.bases.values()].flatMap((b) => {
      if (b.cx === null || b.cy === null) return [];
      const o = this.refresh(b);
      const c: ClaimInfo = {
        cx: b.cx,
        cy: b.cy,
        ownerId: b.ownerId ?? `moonbase:${b.id}`,
        ownerName: b.mayor,
        cityName: copy.moonEvents.claims.moonBase(b.cityName),
        color: b.color,
        pop: b.crew,
        idleDays: 0,
      };
      if (!o || o.monument) c.monument = true;
      return [c];
    });
  }

  /** Earth mayor (id, token) as a base's owner sees the Moon's page: who they are, or null. */
  verify(id: unknown, token: unknown): PlayerRecord | null {
    return this.earth.players.verify(id, token);
  }

  /** devMoon: the Moon's clock jumps `ms` ahead (life, and landers' times), then the bases catch up. */
  devSkip(ms: number): void {
    this.skew += ms;
    this.flights.tick(this.now());
    this.tick();
  }

  /** devMoonCargo: `cargo` added to p's base's unplaced cargo (tests, and unsticking a test base). */
  devCargo(p: PlayerRecord, cargo: unknown): boolean {
    const b = this.baseOf(p.id);
    if (!b || b.cx === null || checkManifest(cargo, 0)) return false;
    b.stock = addManifest(b.stock, cargo as Manifest);
    // (an ice mine sent this way: as a base from before the rovers, its ice found)
    if ((cargo as Manifest).icemine && !b.ice) {
      b.ice = { at: 0 };
      this.hooks.changed();
    }
    this.save();
    this.hooks.changedFor(p.id);
    return true;
  }

  /** devMoon fill: every crewed base's stocks up to what it can hold (tests, whatever the time of day on the Moon). */
  devFill(): void {
    for (const b of this.bases.values()) {
      if (b.cx === null || b.crew === 0) continue;
      const cap = lifeCaps(this.lifeBase(b).modules, false);
      for (const k of Object.keys(cap) as (keyof LifeStocks)[]) b.stocks[k] = Math.max(b.stocks[k], cap[k]);
      if (b.ownerId) this.hooks.changedFor(b.ownerId);
    }
    this.save();
  }

  /** devReset: no bases. */
  reset(): void {
    this.bases.clear();
    this.skew = 0;
    fs.rmSync(this.file, { force: true });
  }
}

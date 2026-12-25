// One base engine (docs/base-engine.md): a base's modules, power grids, stores, crew and life, as they stand in a
// world's tiles, for the Moon (moonbases.ts) and Mars (marsbase.ts) alike. Moved out of moonbases.ts as it was; what
// differs by world comes from its BaseWorld (shared/src/baseworld.ts) and the few hooks below each world fills in.
//
// A base's life runs on the real clock: its stocks are kept as of a step on lunarlife's grid (lifeAt), and the tick
// brings them up to date. When something runs out the crew leaves on the parked landers, four to a lander; those left
// wait RESCUE_MS for a lander to land, and are lost if none does.
import {
  onPad,
  eachTile,
  hasPlot,
  landOf,
  onPlots,
  plotsOf,
  type Land,
  type PlotAt,
  type BaseWorld,
  type BuildOpts,
  type BuildWorld,
  CHUNK,
  CONDBIT,
  LOMASK,
  CUSTOMFILL,
  CUSTOMCENTRE,
  DIRT,
  CANISTER_HOLDS,
  CANISTERS_MAX,
  CRATE_HOLDS,
  CRATES_EACH,
  canisterChange,
  canisterKind,
  canisterOfKind,
  canisterVent,
  cantHire,
  isDirt,
  HABITAT_ROOM,
  LANDER_SCRAP,
  LANDER_STEEL,
  LIFE_STEP_MS,
  LAB_SCIENCE_PER_RESEARCHER,
  RESOURCE_NAMES,
  SOLAR_NIGHT,
  advanceLife,
  TOOLS,
  applyBuildRules,
  parkLanderRules,
  padAt,
  cargoName,
  addManifest,
  clearFootprint,
  defOf,
  habitatCrew,
  HYDRO_WATER_KG_DAY,
  lifeFlows,
  modulesMaking,
  lifeRates,
  STAFF_ORDER,
  forecastLife,
  lifeCaps,
  isFuelCellMode,
  isAnyTankHolds,
  isCanisterHolds,
  isStoreHolds,
  inCrates,
  noRoomWithout,
  emptyLoses,
  overStored,
  materialCap,
  stockOf,
  withAboard,
  tankVent,
  moduleMinWorkers,
  moduleOfKind,
  isStationKind,
  stationSide,
  stationSize,
  moduleTool,
  newModuleOn,
  noStocks,
  tileToLonLat,
  ICE_LOCK,
  DEPOSIT_MINE,
  touches,
  blasted,
  DUST_MAX,
  DUST_SEEN,
  dustLook,
  tilesApart,
  mineDust,
  toClean,
  type DustLook,
  type SurveyInfo,
  type BuildPlayer,
  type BuildResult,
  type CanisterHolds,
  type CrateHolds,
  type Stores,
  type FuelCellMode,
  type IceFind,
  type LifeBase,
  type LifeFlows,
  type LifeModule,
  type LifeResult,
  type LifeStocks,
  type Manifest,
  type MarsPlan,
  type ModuleDef,
  type ModuleId,
  type MoonBaseInfo,
  type ModuleMakes,
  type MoonLife,
  type MoonModuleInfo,
  type Resource,
  type ScrapInto,
  type StoreHolds,
  type TankHolds,
  type ToolId,
  type FlareInfo,
  type StormSwitch,
  DOSE_LIMIT,
  GROUNDED_HOME,
  doseFor,
  groundedOf,
  hasStormSwitch,
  isStormSwitch,
  shelters,
  stormBy,
  stormsOn,
  stormHeardAt,
  copy,
  type NewsAt,
  type ToastOpen,
  GOODS,
  GOOD_IDS,
  MATERIAL_IDS,
  SUPPLY_IDS,
  isShopId,
  shopBusy,
  shopMade,
  shopPlans,
  shopTake,
  shopWork,
  addGood,
  isSupplyId,
  type GoodId,
  type GoodsStock,
  crewJobs,
  crewLeaving,
  stormRate,
} from '@globalcity/shared';
import type { World } from './world.ts';
import type { PlayerRecord } from './players.ts';
import { config } from './config.ts';
import type { FlightRec } from './spaceflights.ts';
import { log, warn } from './util.ts';

export const HOUR_MS = 3_600_000;
/** How long a crew left without a ride home can wait for rescue. */
export const RESCUE_MS = 48 * HOUR_MS;

/** A lander parked at a base: on a pad (its key), or on the bare ground where it came down (pad null). */
export interface LanderRec {
  pad: string | null;
  /** the launch it came on (MissionRec.n); absent in old saves */
  n?: number;
  /** (Mars) a cargo lander: no seats */
  cargo?: true;
  /** (Mars) one on the bare ground: where it stands (its top-left tile's key); absent in old saves */
  at?: string;
  /** (baseworld.ts landerHolds) the goods it brought that are still aboard: a share of the base's stocks and goods.
   *  Absent: none */
  aboard?: GoodsStock;
}
/** A base as every world keeps it (the Moon's field names: moonbases.json is the first of them). */
export interface CoreRec {
  id: string;
  /** the city (its mayor's record) the base belongs to; null once that city is gone: a monument */
  ownerId: string | null;
  /** as they were when last known (the city's, while it has one) */
  cityName: string;
  mayor: string;
  color: string;
  /** its plot; null till its first lander gets there and its mayor picks one */
  cx: number | null;
  cy: number | null;
  /** its plots after that one, in the order claimed (plots.ts) */
  plots?: PlotAt[];
  /** launches flown, all told */
  launches: number;
  /** landed, not yet placed */
  stock: Manifest;
  /** crew living there */
  crew: number;
  /** its stocks, kg, as of lifeAt (a step on lunarlife's grid) */
  stocks: LifeStocks;
  /** goods from the Earth in its store (goods.ts), each in its unit: they stay till its mayor sends them on. What its mines dig is
   *  in `stocks` */
  goods?: GoodsStock;
  /** its blueprints (marsbase.ts MarsPlan), in the order placed: modules for its rovers to build (at most PLANS_MAX),
   *  and its workshop's outlines */
  plans?: MarsPlan[];
  /** the modules its workshop built (their keys): taken up, they give back what they were made of */
  made?: string[];
  lifeAt: number;
  /** landers parked there */
  landers: LanderRec[];
  /** the placed modules' switches (by the module's key, padKey); absent: on, with its kind's night setting. A solar
   *  array's: its dust (lunardust.ts; absent: clean, as all in saves from before dust). A storage tank's `holds`:
   *  absent, none picked yet (tanksHoldWater: saves from before, Dec 22, said water) */
  switches: Record<
    string,
    { on: boolean; night: boolean; workers?: number; mode?: FuelCellMode; holds?: TankHolds | StoreHolds; dust?: number; storm?: StormSwitch }
  >;
  /** the solar array its crew is cleaning (its key) */
  cleaning?: string;
  /** the dust on the solar arrays in its stock, all told: one taken up is no cleaner when it's placed again */
  stockDust?: number;
  /** its crew is waiting for rescue: what ran out, since when, and when they are lost */
  emergency: { resource: Resource; since: number; until: number } | null;
  /** crew lost, all told */
  lost: number;
  /** its research labs' science, all told */
  science?: number;
  /** (the Moon) ice found (rover.ts): the ice mine is unlocked. Absent: not yet */
  ice?: IceFind;
  /** (the Moon) what its rover found after the ice (rover.ts SurveyInfo) */
  survey?: SurveyInfo;
  /** when a lander last brought it supplies (food, water, oxygen or hydrogen), ms epoch */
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

/** A lander on its way to a base, as the engine counts it (spaceflights.ts FlightRec). */
export type OutLander = Pick<FlightRec, 'manifest' | 'crew' | 'landPad' | 'bare'>;

/** A mission's news as a push notification: its title (the text is the toast's), its flight, what it opens. */
export interface MissionPush {
  title: string;
  flight: string;
  url?: string;
}
export const mapLink = (at: { x: number; y: number }): string => `/#x=${at.x}&y=${at.y}&z=1`;

/** What the bases tell the rest of the server. */
export interface BaseHooks {
  /** the public list changed (a launch, a landing, a base's milestone, a base's city gone) */
  changed(): void;
  /** this mayor's own base changed (send them their base) */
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
    /** a toast only, not kept in their inbox */
    passing?: boolean;
    /** only for mayors who have reached the Moon (true) or haven't (false) */
    moon?: boolean;
    /** what a click on it opens first (the Mars rover's survey report, a craft to follow) */
    open?: ToastOpen;
  }): void;
  /** science for the world's pool, credited to mayor `ownerId` (a research lab's work, a mission that made it) */
  science(ownerId: string, amount: number): void;
}

/** The news that names the world. */
export interface BaseSays {
  crewMoved(freed: number): string;
  stormTitle: string;
  overLimit(count: number, mSv: number): string;
  groundedHome(count: number, mSv: number): string;
  stormFor(h: number): string;
  stormIn(h: number, min: number): string;
  ranOutCrewLeft(what: string): string;
  ranOutCrewStranded(what: string, crew: number): string;
  crewStrandedAt(crew: number, cityName: string, what: string): string;
  runningAgain: string;
  rescuedLast: string;
  crewWasLost(count: number): string;
  lostCrewOn(cityName: string, count: number): string;
  noBase: string;
  onlyModules: string;
}

export const key = (x: number, y: number): string => `${x},${y}`;
export const gridFloor = (ms: number): number => Math.floor(ms / LIFE_STEP_MS) * LIFE_STEP_MS;
export const cityOf = (cityName: string, mayor: string): string => cityName || copy.moonEvents.cityOf.sCity(mayor);
/** A tank's or a supply canister's contents vented (the toasts): "Vented 400 kg of water". */
const ventText = (kg: number, holds: CanisterHolds | TankHolds): string => copy.moonEvents.ventText.vented(fmtKg(kg), holds);
const fmtKg = (kg: number): string => `${kg < 10 ? +kg.toFixed(1) : Math.round(kg).toLocaleString('en-US')} kg`;
/** Supplies vented for want of room, by stock (stow): "Vented 400 kg of water and 50 kg of food". */
export const ventedText = (v: Partial<Record<CanisterHolds, number>>): string => {
  const parts = CANISTER_HOLDS.filter((k) => (v[k] ?? 0) > 1e-6).map((k) => copy.moonEvents.ventedText.of(fmtKg(v[k]!), k));
  return parts.length ? copy.moonEvents.ventedText.vented(parts) : '';
};
/** Why supplies were vented rather than put in canisters. */
export const NO_ROOM = copy.moonEvents.noRoom(CANISTERS_MAX);
/** The supplies (goods.ts) in `goods`. */
const suppliesOf = (goods: GoodsStock): GoodsStock => Object.fromEntries(Object.entries(goods).filter(([id]) => isSupplyId(id)));
/** A footprint on a plot (a module's: where new supply canisters go next to). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A placed module: its key (its top-left tile), kind, footprint, and a supply canister's contents. */
export interface Placed extends Rect {
  key: string;
  id: ModuleId;
  contents?: CrateHolds;
}
/** What to do about modules with no power (the build toasts). */
const LINK_IT = (n: number): string => copy.moonEvents.linkIt.linkItThemSolarArray(n);
/** What makes power on a grid. */
const POWER_MAKERS: readonly ModuleId[] = ['solar', 'fuelcell', 'battery'];

export abstract class BaseCore<B extends CoreRec> {
  protected readonly bases = new Map<string, B>();
  hooks: BaseHooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  /** the solar flares that have flashed (flares.ts): the storms that reach the world (BaseWorld storms) */
  flares: () => readonly FlareInfo[] = () => [];
  /** Has mayor `id` a solar watch probe in place (sunwatch.ts)? They hear of a storm at its flare. */
  watching: (id: string) => boolean = () => false;
  /** the world's clock runs this far ahead of the real one (dev hooks: tests skip hours of life) */
  protected skew = 0;

  /**
   * file: where they are saved; surface: the world the bases stand in (null on a server without one); world: its
   * rules; rand: the dice (seeded in tests).
   */
  constructor(
    protected readonly file: string,
    protected readonly surface: { world: World } | null,
    readonly world: BaseWorld,
    protected readonly rand: () => number = Math.random,
  ) {}

  // ---- what each world fills in ----

  /** the news that names the world */
  protected abstract readonly says: BaseSays;
  /** its name in the log ("Moon base ...") */
  protected abstract readonly name: string;
  /** the world's page (a push's link) */
  protected abstract readonly page: string;
  /** Base `b`'s landers on their way to it, in the order they flew. */
  protected abstract out(b: B): readonly OutLander[];
  /** The bases to the save file. */
  protected abstract write(): void;
  /** Parked lander `l`, gone from the base, lifts off with `crew` aboard from `liftoff` (its top-left tile). */
  protected abstract flyHome(b: B, l: LanderRec, crew: number, now: number, liftoff?: { x: number; y: number }, take?: GoodsStock): void;
  /** Does mayor `id` hear of the world's storms (they have reached it)? */
  protected abstract unlocked(id: string, now: number): boolean;

  /** the build rules' options for the world */
  protected readonly rules: BuildOpts = { moonBase: true };
  /** A tile on the world, for news there (a click goes to it). */
  protected onWorld(at: { x: number; y: number }): { at: NewsAt } {
    return { at: { world: this.world.id, x: at.x, y: at.y } };
  }
  /** News of base b: a click goes to it (the middle of its first plot; none before it has one). */
  protected atBase(b: Pick<CoreRec, 'cx' | 'cy'> | undefined): { at?: NewsAt } {
    return !b || b.cx === null || b.cy === null ? {} : this.onWorld({ x: b.cx * CHUNK + CHUNK / 2, y: b.cy * CHUNK + CHUNK / 2 });
  }
  /** ...mayor `id`'s base (news of it from elsewhere: its milestone). */
  newsAt(id: string): { at?: NewsAt } {
    return this.atBase(this.baseOf(id));
  }
  /** Module `id` as it is on the world. */
  protected def(id: ModuleId): ModuleDef {
    return defOf(id, this.world);
  }
  /** The build tool that places module `id`. */
  protected toolOf(id: ModuleId): ToolId {
    return moduleTool(id);
  }
  /** Seats home in parked lander `l`. */
  protected seatsIn(l: LanderRec): number {
    return l.cargo ? 0 : this.world.crewSeats;
  }
  /** Seats home in base `b`'s parked landers. */
  protected seats(b: B): number {
    return b.landers.reduce((n, l) => n + this.seatsIn(l), 0);
  }
  /** Crew the base has the fuel to fly home (the Moon: no limit); on lander `l`: what is still aboard it comes off
   *  first. */
  protected fuelFor(_b: B, _l?: LanderRec): number {
    return Infinity;
  }
  /** Why `crew` can't fly home in parked lander `l` (no fuel, a cargo lander), or null. */
  protected cantFlyHome(_b: B, _l: LanderRec, _crew: number): string | null {
    return null;
  }
  /** The ice mine is locked (the Moon: till its rover finds ice). */
  protected iceLocked(b: B): boolean {
    return !b.ice;
  }
  /** A module `id` went into the base's cargo, taken up or scrapped where `at` was (Mars: a crate there). */
  protected stocked(_b: B, _id: ModuleId, _at: Rect): void {}
  /** A module `id` of the base's cargo was set up (Mars: a crate of it gone). */
  protected unstocked(_b: B, _id: ModuleId): void {}
  /** How module `id` with nothing to do, and no one needed in it, shows (Mars: an air plant). */
  protected idleAs(_b: B, _id: ModuleId, _key: string): 'unstaffed' | 'full' | 'dry' {
    return 'unstaffed';
  }
  /** The workshop's outline `k` is made: set up there, no longer an outline. False: something is in its way. */
  protected raise(_b: B, _k: MarsPlan, _now: number): boolean {
    return false;
  }
  /** Module `mod` was placed by p (the Moon base milestone). */
  protected built(_b: B, _p: PlayerRecord): void {}
  /** Something there moves with no crew (the Moon: its rover drives out). */
  protected idleMoves(_b: B): boolean {
    return false;
  }
  /** Before a stretch of life: what lifeEnds needs of the base as it was (the Moon: its rover's garage). */
  protected lifeStarts(_b: B): unknown {
    return null;
  }
  /** A stretch of life `r` worked out, its stocks not yet taken (the Moon: helium 3 mined). */
  protected lifeMade(_b: B, _r: LifeResult): void {}
  /** A stretch of life from `from` taken (the Moon: its rover's survey). */
  protected lifeEnds(_b: B, _r: LifeResult, _from: number, _before: unknown): void {}
  /** Whether what everyone sees of the base moving by itself changed (the Moon: its rover). */
  protected roverNow(_b: B, _now: number): boolean {
    return false;
  }
  /** The power grids with something that makes power on them. */
  protected lit(lb: LifeBase): Set<number | undefined> {
    return new Set(lb.modules.filter((m) => POWER_MAKERS.includes(m.id)).map((m) => m.grid));
  }
  /** A module that needs power, switched on, on a grid with nothing that makes power (`lit`: the grids that have):
   *  dark by day or night, and in standby too (the layout is wrong, whatever the time). */
  protected isDark(m: LifeModule, lit: ReadonlySet<number | undefined>): boolean {
    return this.def(m.id).kw > 0 && m.on && !lit.has(m.grid);
  }

  now(): number {
    return Date.now() + this.skew;
  }

  protected save(): void {
    this.write();
    this.saves++;
  }

  /** saves so far: what's kept of the bases from before one may be out of date (stoppedSeen) */
  protected saves = 0;

  /** The base of the city of mayor `ownerId`. */
  baseOf(ownerId: string): B | undefined {
    for (const b of this.bases.values()) if (b.ownerId === ownerId) return b;
    return undefined;
  }

  protected baseAt(cx: number, cy: number): B | undefined {
    for (const b of this.bases.values()) if (hasPlot(plotsOf(b), cx, cy)) return b;
    return undefined;
  }

  /** Base `b`'s land, all its plots; null: it has none yet. */
  protected landOf(b: Pick<CoreRec, 'cx' | 'cy' | 'plots'>): Land | null {
    const plots = plotsOf(b);
    return plots.length ? landOf(plots) : null;
  }

  /** The modules placed on the base's land, with their keys (their top-left tiles). */
  protected placed(b: B): Placed[] {
    const plots = plotsOf(b);
    if (!this.surface || !plots.length) return [];
    const out: Placed[] = [];
    for (const pb of this.surface.world.buildings.list()) {
      const id = moduleOfKind(pb.kind);
      if (!id) continue;
      const { w, h } = isStationKind(pb.kind) ? stationSize(stationSide(pb.kind)) : this.def(id);
      // (the plot it stands on: its hot-spot tile's, (1, 1) in; a 1x1's own)
      if (!onPlots(plots, pb.x + Math.min(1, w - 1), pb.y + Math.min(1, h - 1))) continue;
      const contents = canisterOfKind(pb.kind);
      out.push({ key: key(pb.x, pb.y), id, x: pb.x, y: pb.y, w, h, ...(contents ? { contents } : {}) });
    }
    return out.sort((p, q) => p.y - q.y || p.x - q.x);
  }

  /** The base as lunarlife.ts sees it. */
  protected lifeBase(b: B): LifeBase & { keys: string[] } {
    const placed = this.placed(b);
    const w = this.surface?.world;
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
    const idle = !shopBusy(shopPlans(b.plans), b.goods, this.world);
    const modules: LifeModule[] = placed.map((p, i) => ({
      ...newModuleOn(p.id, this.world),
      ...b.switches[p.key],
      grid: grid[i],
      ...(p.contents ? { contents: p.contents } : {}),
      ...(rich(p) ? { rich: true } : {}),
      ...(p.id === 'solar' ? mines(p) : {}),
      ...(p.id === 'workshop' && idle ? { idle } : {}),
    }));
    // (the storm switch is there only with the city's solar watch probe in place: without, they work through a storm;
    // a setting from before is kept, for when it comes)
    if (!this.stormSwitches(b)) for (const m of modules) delete m.storm;
    const cleaning = b.cleaning === undefined ? -1 : placed.findIndex((p) => p.key === b.cleaning);
    const storms = stormsOn(this.flares(), this.world.storms);
    const dose = b.dose?.length ? doseFor(b.dose, b.crew) : undefined;
    // (a save from before jobs were kept: they're given out now)
    const was = b.doseAt?.length === b.dose?.length ? b.doseAt?.map((k) => (k ? placed.findIndex((p) => p.key === k) : -1)) : undefined;
    return {
      ...{ lat, lon, crew: b.crew, seats: this.seats(b), modules, keys: placed.map((p) => p.key), world: this.world },
      ...(cleaning >= 0 ? { cleaning } : {}),
      ...(storms.length ? { storms } : {}),
      ...(dose ? { dose, jobs: crewJobs(dose, was, modules) } : {}),
      ...(b.goods?.he3 ? { he3Kept: b.goods.he3 } : {}),
      ...this.suppliesAboard(b),
    };
  }

  // ---- goods still aboard the landers (baseworld.ts landerHolds) ----

  /** All that is aboard base `b`'s landers. */
  protected aboard(b: B): GoodsStock {
    let all: GoodsStock = {};
    for (const l of b.landers) for (const id of GOOD_IDS) if (l.aboard?.[id]) all = addGood(all, id, l.aboard[id]);
    return all;
  }
  /** ... of the stocks it lives on, as lunarlife.ts takes it. */
  private suppliesAboard(b: B): Pick<LifeBase, 'aboard'> {
    const all = suppliesOf(this.aboard(b));
    return Object.keys(all).length ? { aboard: all } : {};
  }
  /** `amount` of good `id` comes off lander `only`, or the landers in the order they came. */
  private offLanders(b: B, id: GoodId, amount: number, only?: LanderRec): void {
    for (const l of only ? [only] : b.landers) {
      const had = l.aboard?.[id] ?? 0;
      if (!had || amount <= 0) continue;
      const left = had - amount;
      amount -= had;
      if (left > 1e-6) l.aboard![id] = left;
      else delete l.aboard![id];
      if (!Object.keys(l.aboard!).length) delete l.aboard;
    }
  }
  /** All the base has of good `id`, aboard its landers too. */
  private held(b: B, id: GoodId): number {
    return isSupplyId(id) ? b.stocks[id] : (b.goods?.[id] ?? 0);
  }
  /** Room in base `b`'s stores for good `id`, past what they hold. */
  protected storeRoom(b: B, id: GoodId, modules: readonly LifeModule[] = this.lifeBase(b).modules): number {
    const cap = isSupplyId(id) ? lifeCaps(modules, false, this.world)[id] : id === 'he3' ? 0 : materialCap(modules, id, this.world);
    return Math.max(0, cap - (this.held(b, id) - (this.aboard(b)[id] ?? 0)));
  }
  /** What the stores have room for comes off the landers (`only`: off that one). */
  protected settle(b: B, ids: readonly GoodId[] = GOOD_IDS, only?: LanderRec): void {
    const goods = only ? (only.aboard ?? {}) : this.aboard(b);
    const some = ids.filter((id) => goods[id]);
    if (!some.length) return;
    const { modules } = this.lifeBase(b);
    for (const id of some) this.offLanders(b, id, Math.min(goods[id]!, this.storeRoom(b, id, modules)), only);
  }

  /** Each placed module's power grid (lunarlife.ts LifeModule.grid): modules share one when they touch, or when power
   *  cable links them (side by side, not corner to corner, as on the Earth). A supply canister links nothing (it comes
   *  and goes by itself: it mustn't cut power when it goes), and is a grid of its own. */
  protected grids(b: B, placed: readonly Placed[]): number[] {
    const g = this.plotGrids(b, placed);
    if (!g) return placed.map(() => 0);
    return placed.map((p, i) => {
      const at = p.id === 'canister' ? -1 : g.land.at(p.x, p.y);
      return at >= 0 ? g.root(at) : -1 - i;
    });
  }
  /** The base's tiles as power grids (grids): each tile's root (by its place on the land: plots.ts), or -1 for one that
   *  conducts nothing. */
  protected plotGrids(b: B, placed: readonly Placed[]): { land: Land; root: (i: number) => number; conducts: (i: number) => boolean } | null {
    const w = this.surface?.world,
      land = this.landOf(b);
    if (!w || !land) return null;
    // its tiles: -1 nothing, else a union-find parent (cable and module tiles conduct)
    const up = new Int32Array(land.w * land.h).fill(-1);
    eachTile(land, (x, y, i) => {
      const v = w.get(x, y),
        id = v & LOMASK;
      // (a module's own tiles conduct too, but only those of the modules asked about: see below)
      if (v & CONDBIT && id !== CUSTOMFILL && id !== CUSTOMCENTRE) up[i] = i;
    });
    for (const p of placed)
      for (let dy = 0; dy < (p.id === 'canister' ? 0 : p.h); dy++)
        for (let dx = 0; dx < p.w; dx++) {
          const i = land.at(p.x + dx, p.y + dy);
          if (i >= 0) up[i] = i;
        }
    const root = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]];
      return i;
    };
    for (let i = 0; i < up.length; i++) {
      if (up[i] < 0) continue;
      if (i % land.w < land.w - 1 && up[i + 1] >= 0) up[root(i + 1)] = root(i);
      if (i + land.w < up.length && up[i + land.w] >= 0) up[root(i + land.w)] = root(i);
    }
    return { land, root, conducts: (i) => up[i] >= 0 };
  }

  /** The placed modules that need power but are on a grid with nothing that makes power (switched off ones aside):
   *  their keys. */
  protected darkModules(b: B): Set<string> {
    const lb = this.lifeBase(b);
    const lit = this.lit(lb);
    return new Set(lb.keys.filter((_, i) => this.isDark(lb.modules[i], lit)));
  }

  /** How the base runs now: its power, and who lives in the habitats and who in the landers. */
  protected flowsNow(b: B, now: number, detail = false): { lb: LifeBase & { keys: string[] }; f: LifeFlows } {
    const lb = this.lifeBase(b);
    const t = gridFloor(Math.max(now, b.lifeAt));
    return { lb, f: lifeFlows(lb, b.stocks, this.world.sun(lb.lat, lb.lon, t), stormBy(lb, t), detail) };
  }

  /** A lander's goods (goods.ts) into base `b` at `now`: its supplies into the stocks the base lives on, the rest into
   *  its store, kept apart. `into`: aboard that lander till the stores have room (settle). Returns the rest of
   *  `manifest`. */
  protected unload(b: B, manifest: Manifest, now: number, into?: LanderRec): Manifest {
    const rest = { ...manifest };
    for (const id of GOOD_IDS) {
      const kg = rest[id] ?? 0;
      delete rest[id];
      if (!kg) continue;
      if (into) into.aboard = addGood(into.aboard, id, kg);
      if (isSupplyId(id)) {
        b.stocks[id] += kg;
        b.suppliedAt = now;
      } else b.goods = addGood(b.goods, id, kg);
    }
    return rest;
  }
  /** Good `id` at the base and on its way there, kg: what came from the Earth and what its mines dug. */
  protected goodsHeld(b: B, id: GoodId): number {
    return (b.goods?.[id] ?? 0) + (id === 'he3' ? b.stocks.he3 : 0) + this.out(b).reduce((n, m) => n + (m.manifest?.[id] ?? 0), 0);
  }
  /** The crew there and on their way. */
  protected crewToCome(b: B): number {
    return b.crew + this.out(b).reduce((n, m) => n + (m.crew ?? 0), 0);
  }

  /** Crew put to work on the base's modules. */
  protected assigned(b: B): number {
    return this.placed(b).reduce((n, p) => n + (b.switches[p.key]?.workers ?? 0), 0);
  }

  /** The base's workforce (lunarlife.ts cantHire): its crew there (not those on their way: they get work once they've
   *  landed), and the room the habitats with power have for them, with the work as `lb` gives it (by night a fuel cell
   *  plant needs its worker to power the habitats), at `now` (no earlier than its life). */
  protected workforce(b: B, lb = this.lifeBase(b), now = b.lifeAt): { crew: number; room: number } {
    // (the grounded don't work)
    const crew = b.crew - groundedOf(lb.dose);
    if (crew <= 0) return { crew, room: 0 };
    const sunUp = this.world.sun(lb.lat, lb.lon, gridFloor(Math.max(now, b.lifeAt)));
    return { crew, room: lifeFlows({ ...lb, crew }, b.stocks, sunUp).room };
  }

  /** Why the module at `k` can't have `workers` (more than now), or null. */
  protected cantWork(b: B, k: string, workers: number, now = b.lifeAt): string | null {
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
  protected fitWorkers(b: B, now = b.lifeAt): number {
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
          const n = left < moduleMinWorkers(p.id, this.world) ? sw.workers : sw.workers - left;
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
  protected fitHoused(b: B, now = b.lifeAt): void {
    const freed = this.fitWorkers(b, now);
    if (!freed) return;
    log(`${this.name} base ${b.cityName}: ${freed} jobs freed, the habitats with power have no room for their crew`);
    if (b.ownerId)
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'info',
        msg: this.says.crewMoved(freed),
        ...this.atBase(b),
      });
  }

  /** Why a lander that needs a pad can't fly to landed base b (a Mars crew's; on the Moon one that has no room beside
   *  the base either): every pad taken, or no pad at all while landers stand there or are on their way. */
  protected noPad(b: B): string | null {
    if (this.freePads(b).length > 0) return null;
    if (this.placed(b).some((p) => p.id === 'pad')) return copy.moonEvents.noPad.everyLandingPadTaken;
    if (!b.landers.length && !this.out(b).length) return null;
    return (b.stock.pad ?? 0) > 0 ? copy.moonEvents.noPad.placeYourLandingPadFirst : copy.moonEvents.noPad.yourBaseHasNoLanding;
  }

  /** Pads on the plot that no lander stands on or is on its way to. */
  protected freePads(b: B): string[] {
    const taken = new Set([...b.landers.map((l) => l.pad), ...this.out(b).map((m) => m.landPad)]);
    return this.placed(b)
      .filter((p) => p.id === 'pad' && !taken.has(p.key))
      .map((p) => p.key);
  }

  /** Habitats placed (one that's off can be switched on for the crew), waiting on the Moon, and on their way. */
  protected habitats(b: B): number {
    return this.placed(b).filter((p) => p.id === 'habitat').length + (b.stock.habitat ?? 0) + this.out(b).reduce((n, m) => n + (m.manifest?.habitat ?? 0), 0);
  }

  /** A module `id` placed, waiting on the Moon, on its way, or outlined for the workshop (for the ones a base gets one of: MODULES unique). */
  protected hasModule(b: B, id: ModuleId): boolean {
    return (
      this.placed(b).some((p) => p.id === id) ||
      (b.stock[id] ?? 0) > 0 ||
      this.out(b).some((m) => (m.manifest?.[id] ?? 0) > 0) ||
      shopPlans(b.plans).some((i) => i.id === id)
    );
  }

  /** The module at `k` was built by the base's workshop (`made`), or wasn't. */
  private setMade(b: B, k: string, made: boolean): void {
    const rest = (b.made ?? []).filter((q) => q !== k);
    if (made) rest.push(k);
    if (rest.length) b.made = rest;
    else delete b.made;
  }
  /** The base's goods are `goods` now: what is gone came out of the stores, and off the landers what those were short
   *  of; then the landers fill the stores. */
  private used(b: B, goods: GoodsStock): void {
    const aboard = this.aboard(b);
    for (const id of MATERIAL_IDS) this.offLanders(b, id, (aboard[id] ?? 0) - (goods[id] ?? 0));
    b.goods = goods;
    this.settle(b, MATERIAL_IDS);
  }
  /** The base's workshops ran `hours`, all told: what they made stands where it was outlined. */
  protected shopRan(b: B, hours: number): void {
    // (cable in the stock goes down first)
    for (const k of shopPlans(b.plans)) {
      if (!(b.stock.cable ?? 0)) break;
      if (k.id === 'cable' && k.done === undefined && this.raise(b, k, b.lifeAt)) b.stock = addManifest(b.stock, { cable: 1 }, -1);
    }
    const r = shopWork(shopPlans(b.plans), b.goods, hours, this.world);
    const left = r.queue.values();
    b.plans = b.plans?.map((k) => (k.shop ? left.next().value! : k));
    this.used(b, r.goods);
    this.raiseMade(b, b.lifeAt);
  }
  /** The outlines made and not yet standing, set up (one with something in its way waits). */
  protected raiseMade(b: B, now: number): void {
    for (const k of shopPlans(b.plans))
      if (shopMade(k, this.world) && this.raise(b, k, now) && k.id !== 'cable') log(`${this.name} base ${b.cityName}: its workshop built ${k.id}`);
  }

  /**
   * The base's supply canisters brought in line with its stocks (lunarlife.ts canisterChange): what its stores and
   * canisters can't hold goes into new canisters on the open ground nearest `near` (the pad a lander came down on, a
   * module taken up), filling outwards, as far as CANISTERS_MAX and the plot's room go; the rest is vented. Canisters
   * no longer needed (the stock fits without them: they're empty) go. Returns the canisters put down and the kg
   * vented, by stock.
   */
  protected stow(b: B, near?: Rect): { added: number; vented: Partial<Record<CanisterHolds, number>> } {
    const none = { added: 0, vented: {} };
    if (!this.surface || b.cx === null || b.cy === null) return none;
    if (this.world.landerHolds) return (this.stowCrates(b), none);
    const placed = this.placed(b);
    const cans = placed.filter((p) => p.id === 'canister');
    const have: Partial<Record<CanisterHolds, number>> = {};
    for (const c of cans) if (isCanisterHolds(c.contents)) have[c.contents] = (have[c.contents] ?? 0) + 1;
    // (the caps need no power grids: lifeBase's modules without them)
    const caps = lifeCaps(
      placed.map((p) => ({ ...newModuleOn(p.id, this.world), ...b.switches[p.key], ...(p.contents ? { contents: p.contents } : {}) })),
      true,
      this.world,
    );
    let ch = canisterChange(b.stocks, caps, have, Infinity);
    const need = CANISTER_HOLDS.reduce((n, k) => n + ch.add[k], 0);
    const at = near ?? this.stowAt(b, placed);
    const tiles = need > 0 ? this.openGround(b, at, Math.min(need, Math.max(0, CANISTERS_MAX - cans.length))) : [];
    if (need > 0) ch = canisterChange(b.stocks, caps, have, tiles.length);
    // (the empty ones: the furthest from where they'd be put down first)
    const far = (p: Rect): number => Math.hypot(p.x - (at.x + at.w / 2), p.y - (at.y + at.h / 2));
    const world = this.surface.world;
    for (const k of CANISTER_HOLDS) {
      const mine = cans.filter((c) => c.contents === k).sort((p, q) => far(q) - far(p));
      for (const c of mine.slice(0, ch.remove[k])) clearFootprint(world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => DIRT);
    }
    let t = 0;
    for (const k of CANISTER_HOLDS)
      for (let i = 0; i < ch.add[k]; i++, t++) {
        const r = applyBuildRules(world, this.builder(b), canisterKind(k), tiles[t].x, tiles[t].y, this.rules);
        if (!r.ok) warn(`${this.name} base ${b.id}: no canister at ${tiles[t].x},${tiles[t].y}: ${r.msg}`);
      }
    const vented: Partial<Record<CanisterHolds, number>> = {};
    for (const k of CANISTER_HOLDS)
      if (ch.vent[k] > 0) {
        b.stocks[k] -= ch.vent[k];
        vented[k] = ch.vent[k];
      }
    const removed = CANISTER_HOLDS.reduce((n, k) => n + ch.remove[k], 0);
    if (t || removed || Object.keys(vented).length)
      log(
        `${this.name} base ${b.cityName}: ${t} supply canisters put down, ${removed} empty ones gone${Object.keys(vented).length ? `; ${ventedText(vented)}` : ''}`,
      );
    return { added: t, vented };
  }

  /** The same where landers keep their goods (baseworld.ts landerHolds). `put`: a lander left what it still held there:
   *  what the stores can't hold goes into crates on the open ground nearest it, at most CRATES_EACH of a good, the last
   *  with all the rest (or as many as there is ground for: the base has it all the same). They're only ever used up:
   *  the ones no longer needed go. */
  protected stowCrates(b: B, put?: Rect): void {
    if (!this.surface || b.cx === null || b.cy === null) return;
    const placed = this.placed(b),
      cans = placed.filter((p) => p.id === 'canister');
    if (!put && !cans.length) return;
    const over = overStored(this.stores(b, placed)),
      world = this.surface.world,
      at = put ?? this.stowAt(b, placed),
      far = (p: Rect): number => Math.hypot(p.x - (at.x + at.w / 2), p.y - (at.y + at.h / 2));
    const more: CrateHolds[] = [];
    let gone = 0;
    for (const k of CRATE_HOLDS) {
      const mine = cans.filter((c) => c.contents === k).sort((p, q) => far(q) - far(p));
      const need = over[k] ? Math.min(CRATES_EACH, Math.ceil(over[k] / (this.world.crateKg[k] ?? Infinity) - 1e-6)) : 0;
      for (const c of mine.slice(0, Math.max(0, mine.length - need))) {
        clearFootprint(world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => DIRT);
        gone++;
      }
      if (put) for (let i = mine.length; i < need; i++) more.push(k);
    }
    // (short of ground: one of each good first)
    const first = new Set<CrateHolds>();
    const order = [...more.filter((k) => !first.has(k) && first.add(k)), ...CRATE_HOLDS.flatMap((k) => more.filter((q) => q === k).slice(1))];
    const tiles = this.openGround(b, at, order.length);
    tiles.forEach(({ x, y }, i) => {
      const r = applyBuildRules(world, this.builder(b), canisterKind(order[i]), x, y, this.rules);
      if (!r.ok) warn(`${this.name} base ${b.id}: no crate at ${x},${y}: ${r.msg}`);
    });
    if (tiles.length < order.length) warn(`${this.name} base ${b.cityName}: ground for ${tiles.length} of ${order.length} supply crates`);
    if (order.length || gone) log(`${this.name} base ${b.cityName}: ${tiles.length} supply crates put down, ${gone} empty ones gone`);
  }
  /** The base's stores and all it has, as lunarlife.ts takes them (overStored, noRoomWithout). */
  protected stores(b: B, placed: readonly Placed[] = this.placed(b)): Stores {
    return {
      modules: placed.map((p) => ({ id: p.id, holds: b.switches[p.key]?.holds, ...(p.contents ? { contents: p.contents } : {}) })),
      stocks: b.stocks,
      goods: b.goods,
      aboard: this.aboard(b),
      world: this.world,
    };
  }
  /** Why the module at `k` can't be taken up or hold something else, where no good is ever lost (landerHolds): the other
   *  stores have no room for what it holds. Or null. */
  private wouldLose(b: B, k: string): string | null {
    if (!this.world.landerHolds) return null;
    const placed = this.placed(b),
      i = placed.findIndex((p) => p.key === k),
      s = this.stores(b, placed);
    const lost = i < 0 ? [] : noRoomWithout(s, s.modules[i]);
    return lost.length ? copy.moonEvents.moonBases.noRoomFor(lost) : null;
  }

  /** Where a base's supply canisters go when nothing says: by the pad a lander stands on, else the lander module, else
   *  any pad, else the plot's middle. */
  protected stowAt(b: B, placed: readonly Placed[]): Rect {
    const parked = new Set(b.landers.map((l) => l.pad));
    const mid = { x: (b.cx ?? 0) * CHUNK + CHUNK / 2, y: (b.cy ?? 0) * CHUNK + CHUNK / 2, w: 1, h: 1 };
    return placed.find((p) => p.id === 'pad' && parked.has(p.key)) ?? placed.find((p) => p.id === 'lander') ?? placed.find((p) => p.id === 'pad') ?? mid;
  }

  /** Up to `n` tiles of open ground on the base's land (no module, no power line; not its edge), the nearest `at`
   *  first: ring by ring round it, each ring from its south-west (in rows, as unloaded off a lander). */
  protected openGround(b: B, at: Rect, n: number): { x: number; y: number }[] {
    const land = this.landOf(b);
    if (!this.surface || !land || n <= 0) return [];
    const w = this.surface.world;
    const out: { x: number; y: number; d: number }[] = [];
    eachTile(land, (x, y) => {
      if (land.at(x - 1, y) < 0 || land.at(x + 1, y) < 0 || land.at(x, y - 1) < 0 || land.at(x, y + 1) < 0) return;
      if (w.buildings.at(x, y) || !isDirt(w.get(x, y)) || this.rules.blocked?.(x, y)) return;
      const d = Math.max(at.x - x, x - (at.x + at.w - 1), at.y - y, y - (at.y + at.h - 1));
      out.push({ x, y, d });
    });
    return out
      .sort((p, q) => p.d - q.d || q.y - p.y || p.x - q.x)
      .slice(0, n)
      .map(({ x, y }) => ({ x, y }));
  }

  /** The middle of its plot, or the free ground nearest it; with more plots, the first with room: where the lander's tool puts it, and its top-left tile. */
  protected roomForLander(b: B): { x: number; y: number; at: { x: number; y: number } } | null {
    if (!this.surface || b.cx === null || b.cy === null) return null;
    const p = this.builder(b),
      w = this.surface.world;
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
    for (const [cx, cy] of plotsOf(b))
      for (let r = 0; r < mid - 2; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = cx * CHUNK + mid + dx,
              y = cy * CHUNK + mid + dy;
            if (applyBuildRules(dry, p, this.toolOf('lander'), x, y, this.rules).ok && at) return { x, y, at };
          }
    return null;
  }

  /** No pad free on base b, and no room beside it: a lander coming down now crashes into what stands there. */
  protected full(b: B): boolean {
    return b.cx !== null && !!this.surface && !this.freePads(b).length && !this.roomForLander(b);
  }
  /** What a lander comes down on with no room on b's plot: the building nearest its middle, and the lander's top-left. */
  protected underLander(b: B): { hit: Placed; x: number; y: number } | null {
    if (b.cx === null || b.cy === null) return null;
    const x = b.cx * CHUNK + CHUNK / 2,
      y = b.cy * CHUNK + CHUNK / 2;
    // (how far each is from the middle, by its nearest tile)
    const far = (p: Placed): number => Math.max(p.x - x, x - (p.x + p.w - 1), p.y - y, y - (p.y + p.h - 1), 0);
    let hit: Placed | undefined;
    for (const p of this.placed(b)) if (!hit || far(p) < far(hit)) hit = p;
    if (!hit) return null;
    const into = (v: number, from: number, size: number): number => Math.max(from, Math.min(from + Math.max(0, size - 2), v));
    return { hit, x: into(x, hit.x, hit.w), y: into(y, hit.y, hit.h) };
  }
  /** Building `hit` on b's plot is destroyed, and any lander parked on it. */
  protected destroy(b: B, hit: Placed, now: number): void {
    if (hit.id === 'lander') {
      const i = b.landers.findIndex((l) => l.pad === null);
      if (i >= 0) b.landers.splice(i, 1);
      this.clearLander(hit);
      this.fitHoused(b, now);
      return;
    }
    if (hit.id === 'pad') b.landers = b.landers.filter((l) => l.pad !== hit.key);
    this.takeUp(b, hit.x, hit.y, now, false, true);
  }

  /** The lander, in the middle of the plot (or as near it as there is room). */
  protected placeLander(b: B): void {
    if (b.cx === null || b.cy === null) return;
    const r = this.roomForLander(b);
    if (!r || !applyBuildRules(this.surface!.world, this.builder(b), this.toolOf('lander'), r.x, r.y, this.rules).ok)
      warn(`${this.name} base ${b.id}: no room for the lander`);
  }

  /** A lander coming down with no pad may have to make way for what was just built (or have room again): its spot's
   *  news to everyone. */
  protected bareComing(b: B): boolean {
    return this.out(b).some((m) => m.bare);
  }

  /** Bring the base's life up to `now`: its stocks, its lab's science, and what happens when something runs out. */
  protected live(b: B, now: number): void {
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
    if (b.crew <= 0 && this.world.standby) {
      b.lifeAt = Math.max(b.lifeAt, gridFloor(now));
      if (this.idleMoves(b) && this.changedNow(b, now)) this.hooks.changed();
      return;
    }
    if (gridFloor(now) <= b.lifeAt) return;
    const lb = this.lifeBase(b);
    const from = b.lifeAt;
    const before = this.lifeStarts(b);
    const r = advanceLife(lb, b.stocks, b.lifeAt, now);
    this.lifeMade(b, r);
    b.stocks = r.stocks;
    b.lifeAt = r.at;
    for (const id of SUPPLY_IDS) if (lb.aboard?.[id]) this.offLanders(b, id, lb.aboard[id] - (r.aboard?.[id] ?? 0));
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
    this.lifeEnds(b, r, from, before);
    if (r.ranOut) this.runOut(b, r.ranOut, r.at);
    this.groundedHome(b, now);
    if (r.shopHours) this.shopRan(b, r.shopHours);
    if (this.changedNow(b, now)) this.hooks.changed();
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
  }

  /** The crew's work changed, or some came: who works where, kept beside their doses (lunarlife.ts crewJobs). */
  protected seat(b: B): void {
    if (!b.dose) return;
    const lb = this.lifeBase(b);
    this.setDose(b, lb.dose ?? [], lb.jobs ?? [], lb.keys);
  }
  /** `n` of the crew leave the base (lunarlife.ts crewLeaving), and their work with them: a mine short of its shift
   *  stops. */
  protected crewLeave(b: B, n: number): void {
    const lb = this.lifeBase(b);
    const dose = doseFor(lb.dose, b.crew),
      jobs = lb.jobs ?? crewJobs(dose, undefined, lb.modules);
    const gone = new Set(crewLeaving(dose, jobs, lb.modules, n));
    for (const i of gone) {
      const sw = jobs[i] < 0 ? undefined : b.switches[lb.keys[jobs[i]]];
      if (sw?.workers && --sw.workers < moduleMinWorkers(lb.modules[jobs[i]].id, this.world)) delete sw.workers;
    }
    b.crew -= n;
    const stay = <T>(list: readonly T[]) => list.filter((_, i) => !gone.has(i));
    this.setDose(b, stay(dose), stay(jobs), lb.keys);
    this.seat(b);
  }
  /** Kept only while some of the crew has a dose (with none, who is who makes no difference). */
  protected setDose(b: B, dose: readonly number[], jobs: readonly number[], keys: readonly string[]): void {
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
  protected grounded(b: B, lb: LifeBase, at: number, freed: number): void {
    const n = groundedOf(b.dose);
    log(`${this.name} base ${b.cityName}: ${n} crew over ${DOSE_LIMIT} mSv${freed ? `, ${freed} jobs freed` : ''}`);
    const storm = lb.storms?.find(([s, e]) => s <= at && at < e);
    const told = storm ? storm[0] : at;
    if (b.groundTold === told) return;
    b.groundTold = told;
    this.tell(b, this.says.overLimit(n, DOSE_LIMIT), { title: this.says.stormTitle, flight: `storm-${b.id}`, url: this.page });
  }

  /** Every GROUNDED_HOME grounded crew fly home on a parked lander with seats for them, the last one too, as far as the
   *  fuel goes. Fewer of them, or with no lander there, they wait. */
  protected groundedHome(b: B, now: number): void {
    let n = 0;
    while (!b.emergency && groundedOf(b.dose) >= GROUNDED_HOME) {
      // (an empty one first)
      const free = b.landers.filter((l) => this.seatsIn(l) >= GROUNDED_HOME).sort((p, q) => (p.aboard ? 1 : 0) - (q.aboard ? 1 : 0)),
        l = free.find((x) => x.pad !== null && !x.aboard) ?? free[0];
      if (!l || this.fuelFor(b, l) < GROUNDED_HOME) break;
      this.leave(b, l, GROUNDED_HOME, now);
      this.crewLeave(b, GROUNDED_HOME);
      n += GROUNDED_HOME;
    }
    if (!n) return;
    this.fitWorkers(b);
    log(`${this.name} base ${b.cityName}: ${n} grounded crew flew home`);
    this.tell(b, this.says.groundedHome(n, DOSE_LIMIT), { title: this.says.stormTitle, flight: `storm-${b.id}`, url: this.page });
    this.hooks.changed();
  }

  /** The flares changed (one flashed): the mayors who hear of the world's storms (unlocked) hear of one coming. */
  flaresChanged(now = this.now()): void {
    this.stormNews(now);
  }

  /** The storms that mayors on the world (unlocked) hear of by `now`, each once: one coming, how long till it comes
   *  (heard with a solar watch probe at the flare, else STORM_SHORT_WARN_MS before: flares.ts stormHeardAt); one that
   *  has come, how long it lasts. Their phones hear of one coming only if their crew would take an outside dose. */
  protected stormNews(now: number): void {
    const hits = this.flares().flatMap((f) =>
      f.hits.filter((h) => h.world === this.world.storms && now < h.end).map((h) => ({ at: f.at, start: h.start, end: h.end })),
    );
    if (!hits.length) return;
    let told = false;
    for (const b of this.bases.values()) {
      if (!b.ownerId || !this.unlocked(b.ownerId, now)) continue;
      const watch = this.watching(b.ownerId);
      for (const { at, start, end } of hits) {
        if (now >= start) {
          // (on now: how long for; a storm heard of only now, as it comes, is told this once)
          if ((b.stormOnTold ?? 0) >= start) continue;
          b.stormOnTold = start;
          b.stormTold = Math.max(b.stormTold ?? 0, start);
          told = true;
          this.tell(b, this.says.stormFor(Math.max(1, Math.round((end - now) / 3_600_000))));
          continue;
        }
        if ((b.stormTold ?? 0) >= start || now < stormHeardAt({ start }, at, watch)) continue;
        b.stormTold = start;
        told = true;
        const min = Math.max(1, Math.round((start - now) / 60_000));
        const msg = this.says.stormIn(min >= 90 ? Math.round(min / 60) : 0, min);
        if (b.cx === null || b.crew <= 0 || b.emergency || !this.outsideIn(b, now, start)) this.tell(b, msg);
        else this.tell(b, msg, { title: this.says.stormTitle, flight: `storm-${b.id}`, url: this.page });
      }
    }
    if (told) this.save();
  }

  /** Has base `b` the storm switches: its city's solar watch probe is in place (sunwatch.ts)? */
  protected stormSwitches(b: B): boolean {
    return !!b.ownerId && this.watching(b.ownerId);
  }

  /** Would base `b`'s crew take an outside dose in a storm from `start` (its outside work not sheltering then)? */
  protected outsideIn(b: B, now: number, start: number): boolean {
    this.live(b, now);
    const lb = this.lifeBase(b);
    return lifeFlows(lb, b.stocks, this.world.sun(lb.lat, lb.lon, gridFloor(start)), true).outside > 0;
  }

  protected setDust(b: B, k: string, dust: number): void {
    // (an array has no switches: its dust is all that's kept)
    if (dust > 0) b.switches[k] = { on: true, night: this.def('solar').nightOn, dust };
    else delete b.switches[k];
  }

  /** A lander came down or lifted off, on the pad at `pad` or on the bare ground at `at` (its top-left tile): dust on
   *  the solar arrays close by. */
  protected blast(b: B, pad: string | null, at?: { x: number; y: number } | null): void {
    const placed = this.placed(b);
    const from = pad !== null ? placed.find((p) => p.key === pad) : at && { x: at.x, y: at.y, w: this.def('lander').w, h: this.def('lander').h };
    if (!from) return;
    for (const p of placed) if (p.id === 'solar') this.setDust(b, p.key, blasted(b.switches[p.key]?.dust ?? 0, tilesApart(from, p), pad !== null));
  }

  /** What everyone sees of it: which arrays look dusty, and the one its crew is cleaning (while there's dust worth it). */
  protected dustSeen(b: B): Pick<MoonBaseInfo, 'dust' | 'cleaning'> {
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
   *  them (life), and what its fuel cell plants and batteries do, each its top-left tile. Kept till the bases are saved or its life steps on; `fresh`: worked out anew. */
  protected stoppedSeen(b: B, now = this.now(), fresh = false): Pick<MoonBaseInfo, 'stopped' | 'shelter' | 'making'> {
    if (b.cx === null) return {};
    const at = `${this.saves}|${gridFloor(Math.max(now, b.lifeAt))}`,
      was = this.stoppedKept.get(b.id);
    if (was && was.at === at && !fresh) return was.seen;
    const { lb, f } = this.flowsNow(b, now, true);
    const lit = this.lit(lb);
    const stopped = lb.modules.flatMap((m, i): [number, number][] => {
      const def = this.def(m.id);
      if (!(def.kw || def.workers) || (b.crew > 0 && f.running.includes(i) && !this.isDark(m, lit))) return [];
      const [x, y] = lb.keys[i].split(',').map(Number);
      return [[x, y]];
    });
    // (the modules whose crew walk to a habitat in a storm: set to shelter, and at work but for the storm)
    const sheltering = b.crew > 0 && !b.emergency ? lb.modules.flatMap((m, i) => (shelters(m, this.world) && m.workers > 0 ? [i] : [])) : [];
    const g = sheltering.length && f.storm ? lifeFlows(lb, b.stocks, f.sunUp, false) : f;
    const shelter = sheltering.flatMap((i): [number, number, number][] => {
      if (!g.running.includes(i) || !g.workers[i]) return [];
      const [x, y] = lb.keys[i].split(',').map(Number);
      return [[x, y, g.workers[i]]];
    });
    const making = [...modulesMaking(lb, b.stocks, f)].map(([i, makes]): [number, number, ModuleMakes] => {
      const [x, y] = lb.keys[i].split(',').map(Number);
      return [x, y, makes];
    });
    const seen = { ...(stopped.length ? { stopped } : {}), ...(shelter.length ? { shelter } : {}), ...(making.length ? { making } : {}) };
    this.stoppedKept.set(b.id, { at, seen });
    return seen;
  }

  protected readonly stoppedKept = new Map<string, { at: string; seen: Pick<MoonBaseInfo, 'stopped' | 'shelter' | 'making'> }>();

  /** Whether what everyone sees of the base moving by itself changed since last asked: its rover (roverNow), the dust on
   *  its arrays, who cleans them, which modules stand still, what its fuel cell plants and batteries do. */
  protected changedNow(b: B, now: number): boolean {
    const seen = JSON.stringify({ ...this.dustSeen(b), ...this.stoppedSeen(b, now, true) }),
      was = this.seenWas.get(b.id) ?? '{}';
    this.seenWas.set(b.id, seen);
    return this.roverNow(b, now) || seen !== was;
  }

  protected readonly seenWas = new Map<string, string>();

  /** `resource` ran out at `at`: the crew leaves on the parked landers, four to each; any left wait for rescue. */
  protected runOut(b: B, resource: Resource, at: number): void {
    const what = RESOURCE_NAMES[resource].toLowerCase();
    const before = b.crew;
    this.board(b, at);
    log(`${this.name} base ${b.cityName}: ${what} ran out; ${before - b.crew} of ${before} crew left on landers`);
    if (b.crew === 0) {
      this.tell(b, this.says.ranOutCrewLeft(what));
      return;
    }
    b.emergency = { resource, since: at, until: at + RESCUE_MS };
    this.tell(b, this.says.ranOutCrewStranded(what, b.crew));
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: this.says.crewStrandedAt(b.crew, cityOf(b.cityName, b.mayor), what),
      ...this.atBase(b),
    });
    this.hooks.changed();
  }

  /** The crew boards the parked landers, as many as fit, and they fly home (the first lander's spot is cleared; a
   *  pad's lander leaves the pad free). */
  protected board(b: B, now: number): void {
    // landers on pads first: the bare first lander is the last to go
    // (and of those, the empty ones first)
    b.landers.sort((p, q) => (p.pad === null ? 1 : 0) - (q.pad === null ? 1 : 0) || (p.aboard ? 1 : 0) - (q.aboard ? 1 : 0));
    while (b.crew > 0 && b.landers.length > 0) {
      const l = b.landers.find((x) => this.seatsIn(x) > 0);
      if (!l) break;
      const crew = Math.min(this.seatsIn(l), b.crew, this.fuelFor(b, l));
      if (crew <= 0) break;
      this.leave(b, l, crew, now);
      this.crewLeave(b, crew);
    }
    this.fitWorkers(b);
  }

  /** Parked lander `l` lifts off for the Earth with `crew` aboard, and flies home (a bare one: the lander module at
   *  `where`, else any, leaves the plot). */
  protected leave(b: B, l: LanderRec, crew: number, now: number, where?: { x: number; y: number }, take?: GoodsStock): void {
    this.liftOff(b, l, where, (from) => this.flyHome(b, l, crew, now, from, take));
  }
  /** Parked lander `l` lifts off, and `fly` has its flight from there (its top-left tile). What was still aboard stays:
   *  in the stores as far as they have room, the rest in supply crates by where it stood. */
  protected liftOff(b: B, l: LanderRec, where: { x: number; y: number } | undefined, fly: (from?: { x: number; y: number }) => void): void {
    const loaded = !!l.aboard;
    delete l.aboard;
    b.landers = b.landers.filter((x) => x !== l);
    // where it stands: in the middle of its pad, or the lander module on the bare ground
    const at = this.bareLander(b, l, where);
    const [px, py] = (l.pad ?? '').split(',').map(Number);
    const liftoff = l.pad !== null ? onPad({ x: px, y: py }) : at && { x: at.x, y: at.y };
    fly(liftoff ?? undefined);
    this.blast(b, l.pad, at);
    if (at) this.clearLander(at);
    if (!loaded) return;
    const pad = l.pad !== null ? this.placed(b).find((q) => q.key === l.pad) : undefined;
    this.stowCrates(b, pad ?? (at ? { x: at.x, y: at.y, w: this.def('lander').w, h: this.def('lander').h } : this.stowAt(b, this.placed(b))));
  }

  /** A stranded crew's base, a step on: back to normal if it can run again (a lander brought what ran out, the sun
   *  rose), else onto any lander there now. */
  protected relieve(b: B, now: number): void {
    if (!b.emergency) return;
    const step = advanceLife(this.lifeBase(b), b.stocks, gridFloor(now), gridFloor(now) + LIFE_STEP_MS);
    if (!step.ranOut) {
      b.emergency = null;
      b.lifeAt = gridFloor(now);
      this.tell(b, this.says.runningAgain, undefined, 'success');
      this.hooks.changed();
      return;
    }
    if (b.landers.length === 0) return;
    this.board(b, now);
    if (b.crew === 0) {
      b.emergency = null;
      this.tell(b, this.says.rescuedLast, undefined, 'success');
      this.hooks.changed();
    }
  }

  /** The time ran out for a stranded crew. */
  protected lose(b: B): void {
    const n = b.crew;
    b.lost += n;
    this.crewLeave(b, n);
    this.fitWorkers(b);
    b.emergency = null;
    this.changedNow(b, this.now());
    log(`${this.name} base ${b.cityName}: ${n} crew lost`);
    this.tell(b, this.says.crewWasLost(n));
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: this.says.lostCrewOn(cityOf(b.cityName, b.mayor), n),
      ...this.atBase(b),
    });
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  protected tell(b: B, msg: string, push?: MissionPush, kind: 'success' | 'error' = 'error'): void {
    if (b.ownerId) this.hooks.toast({ playerId: b.ownerId, kind, big: true, msg, ...this.atBase(b), ...(push ? { push } : {}) });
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
    const def = this.def(mod.id),
      name = def.name.toLowerCase();
    if (on !== undefined || night !== undefined) {
      if (mod.id === 'fuelcell') return copy.moonEvents.switch.cantBeSwitchedOff(name);
      if (!def.kw) return copy.moonEvents.switch.doesntUsePower(name);
    }
    if (mode !== undefined) {
      if (mod.id !== 'fuelcell') return copy.moonEvents.switch.hasNoModes(name);
      if (!isFuelCellMode(mode)) return copy.moonEvents.switch.fuelCellPlantsModeAuto;
    }
    if (storm !== undefined && (!hasStormSwitch(mod.id, this.world) || !isStormSwitch(storm) || !this.stormSwitches(b)))
      return copy.moonEvents.storm.stormSwitchOnly(name);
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
  protected fitsWithout(b: B, k: string, now: number): boolean {
    const lb = this.lifeBase(b);
    const modules = lb.modules.map((m, i) => (lb.keys[i] === k ? { ...m, on: false } : m));
    const sunUp = this.world.sun(lb.lat, lb.lon, gridFloor(Math.max(now, b.lifeAt)));
    return lifeFlows({ ...lb, modules }, b.stocks, sunUp).inLander <= (lb.seats ?? 0);
  }

  /** p sets what their base's storage tank or store at (x, y) holds. What the other stores can't take of what it held is
   *  vented (tankVent), and they're told; or, where nothing is ever lost, it can't (wouldLose). Returns why not, or null. */
  setTank(p: PlayerRecord, x: number, y: number, holds: TankHolds | StoreHolds, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    const mod = b && this.placed(b).find((m) => m.x === x && m.y === y);
    if (!b || !mod) return `no module of the base at ${x}, ${y}`; // (only a stale or hand-made request: not player copy)
    if (mod.id !== 'tank' && mod.id !== 'store') return copy.moonEvents.tank.isntStorageTank(this.def(mod.id).name.toLowerCase());
    if (mod.id === 'store') {
      if (!isStoreHolds(holds) || !this.world.storeHolds.includes(holds)) return `a store holds no ${holds}`; // (only a hand-made request)
    } else if (!isAnyTankHolds(holds) || !this.world.tankHolds.includes(holds))
      return copy.moonEvents.tank.storageTankHolds(this.world.tankHolds.join(', ').replace(/, (?=[^,]*$)/, ' or '));
    this.live(b, now);
    const sw = b.switches[mod.key],
      was = sw?.holds;
    if (holds === was) return null;
    const why = this.wouldLose(b, mod.key);
    if (why) return why;
    const vented = was && !this.world.landerHolds ? this.ventTank(b, mod.key) : 0;
    b.switches[mod.key] = { on: sw?.on ?? true, night: sw?.night ?? this.def(mod.id).nightOn, holds };
    this.settle(b);
    this.stow(b, mod); // (room for what supply canisters hold: they go)
    this.fitHoused(b, now); // (hydrogen vented: by night the habitats may be short of power)
    this.save();
    this.hooks.changedFor(p.id);
    if (vented && was) this.hooks.toast({ playerId: p.id, kind: 'info', msg: `💨 ${ventText(vented, was as TankHolds)}`, ...this.onWorld({ x, y }) });
    return null;
  }

  /** p empties their base's storage tank or store at (x, y), of `holds`: the other stores take what they can, the rest is
   *  thrown away (ventTank), and it holds nothing till they pick again, so nothing refills it. Only where a full one
   *  can't be switched (landerHolds). Returns why not, or null. */
  emptyTank(p: PlayerRecord, x: number, y: number, holds: TankHolds | StoreHolds, now = this.now()): string | null {
    const b = this.baseOf(p.id);
    const mod = b && this.placed(b).find((m) => m.x === x && m.y === y);
    if (!b || !mod || !this.world.landerHolds) return `nothing to empty at ${x}, ${y}`; // (only a stale or hand-made request)
    if (mod.id !== 'tank' && mod.id !== 'store') return copy.moonEvents.tank.isntStorageTank(this.def(mod.id).name.toLowerCase());
    this.live(b, now);
    const sw = b.switches[mod.key];
    if (!sw || sw.holds !== holds) return null; // (switched or emptied since they asked)
    const lost = this.ventTank(b, mod.key);
    delete sw.holds;
    this.stow(b);
    log(`${this.name} base ${b.cityName}: a ${mod.id} emptied, ${+lost.toFixed(1)} of ${holds} thrown away`);
    this.save();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Base b's storage tanks from a save before a new one held nothing till its mayor picked (Dec 22), when one with
   *  none picked held water: water, said now. Once, as the save's world has it (moonbases.ts, marsbase.ts). How many. */
  protected tanksHoldWater(b: B): number {
    let n = 0;
    for (const p of this.placed(b)) {
      const sw = b.switches[p.key];
      if (p.id !== 'tank' || sw?.holds) continue;
      b.switches[p.key] = { ...sw, on: sw?.on ?? true, night: sw?.night ?? this.def('tank').nightOn, holds: 'water' };
      n++;
    }
    return n;
  }

  /** Base b's stores from a save before a mayor picked what one holds (Dec 22): food, as then. */
  protected storesHoldFood(b: B): void {
    for (const p of this.placed(b)) {
      const sw = b.switches[p.key];
      if (p.id !== 'store' || sw?.holds) continue;
      b.switches[p.key] = { ...sw, on: sw?.on ?? true, night: sw?.night ?? this.def('store').nightOn, holds: 'food' };
    }
  }

  /** What the storage tank (or store: landerHolds) at `k` holds, as far as the other stores can't take it, vented now
   *  (it's switched, taken up or emptied), in the good's unit. */
  protected ventTank(b: B, k: string): number {
    if (this.world.landerHolds) {
      const placed = this.placed(b),
        s = this.stores(b, placed),
        m = s.modules[placed.findIndex((q) => q.key === k)];
      const lost = m ? emptyLoses(s, m) : 0;
      if (!lost) return 0;
      const good = m.holds!;
      if (good === 'steel' || good === 'glass') b.goods = addGood(b.goods, good, -lost);
      else b.stocks[good] = stockOf(b.stocks, good) - lost;
      return lost;
    }
    const lb = this.lifeBase(b);
    const holds = lb.modules[lb.keys.indexOf(k)]?.holds;
    if (!isAnyTankHolds(holds)) return 0;
    const kg = tankVent(b.stocks, lifeCaps(lb.modules, true, this.world), holds, this.world);
    b.stocks[holds] = stockOf(b.stocks, holds) - kg;
    return kg;
  }

  /** p sends one of their base's parked landers home with `crew` aboard, freeing its pad. Returns why not, or null. */
  sendHome(p: PlayerRecord, crew: number, at?: { x: number; y: number }, now = this.now(), take?: GoodsStock): string | null {
    const b = this.baseOf(p.id);
    if (!b || b.landers.length === 0) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    const most = this.world.crewSeats;
    if (!Number.isInteger(crew) || crew < 0 || crew > Math.min(most, b.crew)) return copy.moonEvents.sendHome.landerSeats(most, b.crew);
    const crewed = b.landers.filter((x) => this.seatsIn(x) > 0);
    const l = at ? this.landerAt(b, at) : (crewed.find((x) => x.pad !== null && !x.aboard) ?? crewed.find((x) => !x.aboard) ?? crewed[0] ?? b.landers[0]);
    if (typeof l === 'string') return l;
    const why = this.cantFlyHome(b, l, crew);
    if (why) return why;
    this.live(b, now);
    // (its life up to now can have flown crew home, on this lander too)
    if (!b.landers.includes(l)) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    if (crew > b.crew) return copy.moonEvents.sendHome.landerSeats(most, b.crew);
    const { inLander, must } = this.livingIn(b, now, l);
    if (crew < must) return copy.moonEvents.sendHome.crewLiveInLanderS(inLander, b.landers.length, must);
    this.leave(b, l, crew, now, at, take);
    this.crewLeave(b, crew);
    this.fitWorkers(b);
    this.changedNow(b, now);
    log(`${this.name} base ${b.cityName}: a lander went home with ${crew} crew`);
    this.save();
    this.hooks.changedFor(p.id);
    this.hooks.changed();
    return null;
  }

  /** The parked lander clicked: on the pad at `at`, or a lander module there (one standing on the bare ground); or why
   *  there's none. */
  protected landerAt(b: B, at: { x: number; y: number }): LanderRec | string {
    const mod = this.placed(b).find((m) => m.x === at.x && m.y === at.y);
    if (!mod) return copy.moonEvents.sendHome.noLanderYourBaseThere;
    if (mod.id === 'pad') return b.landers.find((x) => x.pad === mod.key) ?? copy.moonEvents.sendHome.noLanderOnThisPad;
    const bare = b.landers.filter((x) => x.pad === null);
    return (mod.id === 'lander' && (bare.find((x) => x.at === mod.key) ?? bare.find((x) => !x.at))) || copy.moonEvents.sendHome.thatIsntLander;
  }

  /** The crew living in the landers, with no room in a habitat with power, and how many of them the others couldn't
   *  seat if one went. */
  protected livingIn(b: B, now: number, l?: LanderRec): { inLander: number; must: number } {
    const { inLander } = this.flowsNow(b, now).f;
    const seats = l ? this.seatsIn(l) : this.world.crewSeats;
    return { inLander, must: Math.min(seats, inLander - (this.seats(b) - seats)) };
  }

  /** p's crew scraps the base's parked lander at (x, y), freeing its pad: LANDER_SCRAP goes into the base's cargo, or
   *  what else it can become (`into`). One with goods aboard can't be. Returns why not, or null. */
  scrapLander(p: PlayerRecord, x: number, y: number, now = this.now(), into: ScrapInto = 'tank'): string | null {
    const b = this.baseOf(p.id);
    if (!this.world.scrap.includes(into)) return `no ${into} out of a lander here`; // (only a hand-made request)
    if (!b || b.landers.length === 0) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    const l = this.landerAt(b, { x, y });
    if (typeof l === 'string') return l;
    this.live(b, now);
    // (its life up to now can have flown the crew home, on this lander too)
    if (!b.landers.includes(l)) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    if (b.crew === 0) return copy.moonEvents.scrapLander.noCrew;
    if (l.aboard) return copy.moonEvents.scrapLander.loaded;
    const { inLander, must } = this.livingIn(b, now, l);
    if (must > 0) return copy.moonEvents.scrapLander.crewLiveInIt(inLander);
    if (into === 'steel' && this.storeRoom(b, 'steel') < LANDER_STEEL - 1e-9) return copy.moonEvents.scrapLander.noRoom(GOODS.steel.fmt(LANDER_STEEL));
    this.scrap(b, l, { x, y }, now, into);
    return null;
  }
  /** Parked lander `l` (at `where`) is scrapped, freeing its pad: LANDER_SCRAP goes into the base's cargo, or a
   *  store, or LANDER_STEEL into its stores. */
  protected scrap(b: B, l: LanderRec, where: { x: number; y: number }, now: number, into: ScrapInto = 'tank'): void {
    const dark = this.darkModules(b);
    b.landers = b.landers.filter((q) => q !== l);
    const at = this.bareLander(b, l, where);
    if (at) this.clearLander(at);
    const gives: Manifest = into === 'tank' ? LANDER_SCRAP : into === 'store' ? { store: 1 } : {};
    if (into === 'steel') b.goods = addGood(b.goods, 'steel', LANDER_STEEL);
    b.stock = addManifest(b.stock, gives);
    for (const id of Object.keys(gives) as ModuleId[]) this.stocked(b, id, at ?? { ...where, w: 1, h: 1 });
    // (one on the bare ground links the modules it touches: what it cuts off has no power, as when a module is taken up)
    this.fitHoused(b, now);
    this.changedNow(b, now);
    const cut = [...this.darkModules(b)].filter((k) => !dark.has(k)).length;
    if (cut && b.ownerId)
      this.hooks.toast({ playerId: b.ownerId, kind: 'info', msg: copy.moonEvents.moonBases.moduleHasModulesHaveNo(cut, LINK_IT(cut)), ...this.atBase(b) });
    log(`${this.name} base ${b.cityName}: a lander was scrapped (${into})`);
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  /** The lander module of parked lander `l`, if it stands on the bare ground: the one at `where`, else any. */
  protected bareLander(b: B, l: LanderRec, where?: { x: number; y: number }): Placed | undefined {
    const landers = l.pad === null ? this.placed(b).filter((p) => p.id === 'lander') : [];
    return landers.find((p) => (l.at ? p.key === l.at : p.x === where?.x && p.y === where?.y)) ?? landers[0];
  }

  /** A lander module leaves the plot. */
  protected clearLander(at: Placed): void {
    if (this.surface) clearFootprint(this.surface.world, { cx: at.x + 1, cy: at.y + 1, w: at.w, h: at.h }, () => DIRT);
  }

  /** The build rules' view of a base's city: its base's plots, money no object (modules come from what has landed). */
  protected builder(b: B): BuildPlayer {
    const plots = plotsOf(b);
    return {
      funds: Number.MAX_SAFE_INTEGER,
      ownsChunk: (cx, cy) => hasPlot(plots, cx, cy),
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
    if (!b || !this.surface) return { ok: false, msg: this.says.noBase, kind: 'info' };
    const world = this.surface.world;
    this.live(b, now); // (what was, worked out before the change)
    if (tool === 'bulldozer') return this.takeUp(b, x, y, now);
    if (tool === 'wire') {
      if (!(b.stock.cable ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noPowerLineLeftAt, kind: 'info' };
      const r = applyBuildRules(world, this.builder(b), 'wire', x, y, this.rules);
      if (!r.ok) return r;
      b.stock = addManifest(b.stock, { cable: 1 }, -1);
      this.fitHoused(b, now); // (grids joined: one short of power can take a habitat's)
      this.save();
      this.hooks.changedFor(p.id);
      return r;
    }
    const mod = moduleOfKind(TOOLS[tool]?.custom ?? '');
    if (mod === 'lander') return this.parkLander(b, p, x, y, now);
    if (!mod) return { ok: false, msg: this.says.onlyModules, kind: 'info' };
    if (mod === 'canister') return { ok: false, msg: copy.moonEvents.moonBases.supplyCanistersArentPlaced, kind: 'info' };
    if (!(b.stock[mod] ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noAtBase(this.def(mod).name.toLowerCase()), kind: 'info' };
    return this.setUp(b, p, mod, tool, x, y, now);
  }

  /** What stands at (x, y) on the base's land is taken up (Pick up): a module into the base's cargo (`keep` false: it
   *  goes nowhere, a machine holds it), a power line's cable back too. `gone`: destroyed, whatever would keep it there. */
  protected takeUp(b: B, x: number, y: number, now: number, keep = true, gone = false): BuildResult {
    const world = this.surface!.world;
    {
      const at = Number.isInteger(x) && Number.isInteger(y) ? world.buildings.at(x, y) : undefined;
      const mod = at ? moduleOfKind(at.kind) : null;
      if (!gone && at && mod === 'pad' && b.landers.some((l) => l.pad === key(at.x, at.y)))
        return { ok: false, msg: copy.moonEvents.moonBases.theresLanderOnThisPad, kind: 'info' };
      if (!gone && at && mod === 'pad' && this.out(b).some((m) => m.landPad === key(at.x, at.y)))
        return { ok: false, msg: copy.moonEvents.moonBases.landerComingInThisPad, kind: 'info' };
      if (!gone && at && mod === 'habitat') {
        const why = this.cantClear(b, key(at.x, at.y), now);
        if (why) return { ok: false, msg: why, kind: 'info' };
      }
      const full = !gone && at && mod ? this.wouldLose(b, key(at.x, at.y)) : null;
      if (full) return { ok: false, msg: full, kind: 'info' };
      const cable = !at && Number.isInteger(x) && Number.isInteger(y) && (world.get(x, y) & CONDBIT) !== 0;
      // (as on the Earth, anything can be taken up: what it cuts off just has no power, and the mayor is told)
      const dark = this.darkModules(b);
      // (a tank's or a supply canister's contents: what the other stores can't take is vented, as when it's switched;
      // where nothing is ever lost, it stayed: wouldLose)
      const contents = at ? canisterOfKind(at.kind) : null;
      const holds = at && !this.world.landerHolds ? (mod === 'tank' ? b.switches[key(at.x, at.y)]?.holds : contents) : null;
      let vent = 0;
      if (holds) {
        const caps = lifeCaps(this.lifeBase(b).modules, true, this.world);
        vent = isCanisterHolds(contents) ? canisterVent(b.stocks, caps, contents) : tankVent(b.stocks, caps, holds as TankHolds, this.world);
      }
      // (the workshop's own: what it was made of comes back; in a rover's arm (`keep` false) it is packed as any other)
      const made = keep && !!at && !!b.made?.includes(key(at.x, at.y));
      const r = applyBuildRules(world, this.builder(b), 'bulldozer', x, y, this.rules);
      if (r.ok && (mod || cable)) {
        if (cable) b.stock = addManifest(b.stock, { cable: 1 });
        if (mod && at) {
          // (a canister isn't cargo, and a control centre is disabled (lunar.ts): they're gone)
          if (made && isShopId(mod, this.world)) {
            b.goods = shopTake(mod, b.goods, this.world, 1);
            this.settle(b);
          } else if (mod !== 'canister' && mod !== 'control' && keep) {
            b.stock = addManifest(b.stock, { [mod]: 1 });
            this.stocked(b, mod, at);
          }
          // (its dust goes with it)
          if (mod === 'solar' && !made && !gone) b.stockDust = (b.stockDust ?? 0) + (b.switches[key(at.x, at.y)]?.dust ?? 0);
          delete b.switches[key(at.x, at.y)];
          this.setMade(b, key(at.x, at.y), false);
          this.seat(b);
        }
        if (vent) b.stocks[holds as CanisterHolds] -= vent;
        // (a store taken up: what's left over goes into supply canisters where it stood)
        const stowed = at && mod !== 'canister' ? this.stow(b, at) : { added: 0, vented: {} };
        // (a habitat, or its power, taken up: crew who move into a lander stop work)
        this.fitHoused(b, now);
        if (this.changedNow(b, now) || mod === 'garage' || this.bareComing(b)) this.hooks.changed(); // (a garage, and its rover, gone)
        this.save();
        if (b.ownerId) this.hooks.changedFor(b.ownerId);
        const cut = [...this.darkModules(b)].filter((k) => !dark.has(k)).length;
        const spilt = ventedText(stowed.vented);
        const msg = [
          vent ? `💨 ${ventText(vent, holds as CanisterHolds)}` : '',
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
  }

  /** Module `mod` set up with its tool at (x, y), from the base's cargo (`p`: its mayor, by click), or (`p` null) from a
   *  machine's arm, or (`made`) built there by the workshop. */
  protected setUp(b: B, p: PlayerRecord | null, mod: ModuleId, tool: ToolId, x: number, y: number, now: number, made = false): BuildResult {
    const world = this.surface!.world;
    if (mod === 'icemine' && this.iceLocked(b)) return { ok: false, msg: ICE_LOCK, kind: 'info' };
    if (this.def(mod).unique && this.placed(b).some((q) => q.id === mod))
      return { ok: false, msg: copy.moonEvents.moonBases.baseOnlyGetsOne(this.def(mod).name.toLowerCase()), kind: 'info' };
    const r = applyBuildRules(world, this.builder(b), tool, x, y, this.rules);
    if (!r.ok) return r;
    const at = world.buildings.at(x, y);
    if (at) this.setMade(b, key(at.x, at.y), made);
    if (mod === 'solar' && at && b.stockDust && !made) {
      // (its share of the dust on those in the stock)
      const dust = Math.min(DUST_MAX, b.stockDust / (b.stock.solar ?? 1));
      this.setDust(b, key(at.x, at.y), dust);
      b.stockDust -= dust;
    }
    if (p) {
      b.stock = addManifest(b.stock, { [mod]: 1 }, -1);
      this.unstocked(b, mod);
    }
    if (!b.stock.solar) delete b.stockDust;
    this.settle(b);
    this.stow(b); // (a new store: supply canisters it has room for go)
    if (p) this.built(b, p);
    if (this.changedNow(b, now) || mod === 'garage' || this.bareComing(b)) this.hooks.changed(); // (a rover to draw)
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    // (as on the Earth, it can go anywhere: with no power where it stands it just doesn't work yet)
    if (at && this.darkModules(b).has(key(at.x, at.y))) return { ...r, msg: copy.moonEvents.moonBases.notPoweredYet(LINK_IT(1)) };
    if (mod === 'solar' && !this.flowsNow(b, now).f.sunUp) return { ...r, msg: SOLAR_NIGHT };
    return r;
  }

  /** p puts an extra lander from the base's cargo on the landing pad at (x, y) (any tile of it), parked there like one
   *  that flew in: seats home, till it flies or is scrapped. */
  protected parkLander(b: B, p: PlayerRecord, x: number, y: number, now: number): BuildResult {
    if (!(b.stock.lander ?? 0)) return { ok: false, msg: copy.moonEvents.moonBases.noAtBase(cargoName('lander').toLowerCase()), kind: 'info' };
    const world = this.surface!.world;
    const r = parkLanderRules(world, this.builder(b), x, y, (pad) => {
      const k = key(pad.x, pad.y);
      return b.landers.some((l) => l.pad === k) ? 'parked' : this.out(b).some((m) => m.landPad === k) ? 'coming' : undefined;
    });
    if (!r.ok) return r;
    const pad = padAt(world, x, y)!;
    b.stock = addManifest(b.stock, { lander: 1 }, -1);
    b.landers.push({ pad: key(pad.x, pad.y) });
    log(`${this.name} base ${b.cityName}: an extra lander was put on the pad at ${pad.x},${pad.y}`);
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
  protected cantClear(b: B, k: string, now: number): string | null {
    const { lb, f } = this.flowsNow(b, now);
    const here = habitatCrew(lb, f)[lb.keys.indexOf(k)] ?? 0;
    if (here <= 0 || b.crew <= f.room - HABITAT_ROOM + (lb.seats ?? 0)) return null;
    return copy.moonEvents.cantClear.crewLiveHere(here);
  }

  /** Life on base `b` now, for its panel. */
  protected life(b: B, now: number): MoonLife | null {
    if (b.cx === null) return null;
    const lb = this.lifeBase(b);
    const fc = forecastLife(lb, b.stocks, Math.max(now, b.lifeAt), undefined, true);
    const crated = this.world.landerHolds ? inCrates(this.stores(b)) : {};
    const f = fc.now;
    const lit = this.lit(lb);
    const state = (i: number): MoonModuleInfo['state'] =>
      this.isDark(lb.modules[i], lit)
        ? 'dark'
        : b.crew <= 0 && this.world.standby
          ? 'off'
          : f.running.includes(i)
            ? 'running'
            : f.shed.includes(i)
              ? 'shed'
              : f.unstaffed.includes(i)
                ? 'unstaffed'
                : f.dry.includes(i)
                  ? 'dry'
                  : f.storm && shelters(lb.modules[i], this.world) && lb.modules[i].on && (f.sunUp || lb.modules[i].night)
                    ? 'storm'
                    : f.full?.includes(i)
                      ? 'full'
                      : lb.modules[i].idle && lb.modules[i].on && lb.modules[i].workers
                        ? 'idle'
                        : lb.modules[i].idle && lb.modules[i].on
                          ? this.idleAs(b, lb.modules[i].id, lb.keys[i])
                          : 'off';
    // (the power grids with something on them that makes or draws power: not a supply canister's, nor a pad's)
    const grids = (f.grids ?? []).filter((g) => g.lit || g.modules.some((i) => this.def(lb.modules[i].id).kw > 0));
    const pads = lb.modules.filter((m) => m.id === 'pad').length;
    const home = habitatCrew(lb, f);
    const room = lb.modules.reduce(
      (n, m, i) => n + (m.on && state(i) !== 'dark' && state(i) !== 'shed' ? (m.id === 'habitat' ? HABITAT_ROOM : (m.beds ?? 0)) : 0),
      0,
    );
    const housed = Math.min(b.crew, room);
    const jobs = lb.modules.reduce((n, m) => n + m.workers, 0);
    const force = this.workforce(b, lb, now);
    const free = Math.max(0, Math.min(force.crew, force.room) - jobs);
    const dose = doseFor(lb.dose, b.crew);
    return {
      crew: b.crew,
      // (those given no work: crew given work in a mine short of its shift wait there. The grounded don't work)
      idle: Math.max(0, Math.min(housed, b.crew - f.grounded) - jobs - (lb.farmers ?? 0)),
      dose: dose.map((d) => Math.round(d)).sort((p, q) => p - q),
      grounded: f.grounded,
      ...(f.storm && b.crew > 0 && !b.emergency
        ? {
            storm: {
              outside: f.outside,
              modules: f.inside - f.inLander,
              landers: f.inLander,
              rateOut: stormRate('icemine', f.sunUp) * (f.stormBy ?? 1),
              rateIn: stormRate('lander', f.sunUp) * (f.stormBy ?? 1),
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
      seats: this.seats(b),
      pads,
      padsFree: this.freePads(b).length,
      stocks: { ...b.stocks },
      caps: withAboard(withAboard(lifeCaps(lb.modules, !this.world.landerHolds, this.world), lb.aboard), suppliesOf(crated)),
      ...(Object.keys(crated).length ? { crated } : {}),
      ...(b.landers.some((l) => l.aboard) ? { aboard: this.aboard(b) } : {}),
      // (a stranded crew's base is frozen: nothing changes)
      rates: b.crew > 0 && !b.emergency ? lifeRates(lb, b.stocks, Math.max(now, b.lifeAt)) : noStocks(this.world),
      sunUp: f.sunUp,
      sunChange: fc.sunChange,
      runsOut: b.crew > 0 && !b.emergency ? fc.runsOut : null,
      power: {
        load: f.loadKw,
        solar: f.solarKw,
        fuelCell: f.fuelCellKw,
        split: f.splitKw,
        waste: f.wasteKw,
        ...(f.batteryKw !== undefined ? { battery: f.batteryKw, charge: f.chargeKw ?? 0 } : {}),
        sun: f.sun,
        grids: grids.map((g) => ({
          lit: g.lit,
          load: g.load,
          solar: g.solar,
          fuelCell: g.fuelCell,
          battery: g.battery,
          charge: g.charge,
          split: g.split,
          waste: g.waste,
        })),
      },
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
        const grid = grids.findIndex((g) => g.modules.includes(i));
        if (grid >= 0) info.grid = grid;
        // (none free, but staffing it gives a habitat the power to house one more: by night, a fuel cell plant)
        if (!free && m.id === 'fuelcell' && m.workers < this.def('fuelcell').workers && !this.cantWork(b, k, m.workers + 1, now)) info.hire = true;
        if (m.id === 'habitat') info.crew = home[i];
        if (m.people !== undefined) info.crew = m.people;
        if (m.id === 'fuelcell') info.mode = m.mode ?? 'auto';
        if ((m.id === 'tank' || m.id === 'store') && m.holds) info.holds = m.holds;
        if (lander === 'parked') {
          const goods = b.landers.find((l) => (l.pad ?? l.at) === k)?.aboard;
          if (goods) info.aboard = { ...goods };
        }
        if (hasStormSwitch(m.id, this.world) && this.stormSwitches(b)) info.storm = shelters(m, this.world) ? 'shelter' : 'work';
        const doses = dose.flatMap((d, c) => (lb.jobs?.[c] === i ? [Math.round(d)] : []));
        if (doses.length) info.dose = doses.sort((p, q) => p - q);
        if (f.storm && !b.emergency && f.running.includes(i) && f.workers[i] && stormRate(m.id, f.sunUp))
          info.rate = stormRate(m.id, f.sunUp) * (f.stormBy ?? 1);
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

  /** devMoon fill: every crewed base's stocks up to what it can hold (tests, whatever the time of day on the Moon). */
  devFill(): void {
    for (const b of this.bases.values()) {
      if (b.cx === null || b.crew === 0) continue;
      const cap = lifeCaps(this.lifeBase(b).modules, false, this.world);
      for (const k of Object.keys(cap) as (keyof LifeStocks)[]) b.stocks[k] = Math.max(b.stocks[k] ?? 0, cap[k] ?? 0);
      if (b.ownerId) this.hooks.changedFor(b.ownerId);
    }
    this.save();
  }
}

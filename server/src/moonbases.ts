// Moon bases (shared/src/lunar.ts, lunarlife.ts, docs/moon-survival.md): the launches from the Earth's spaceports,
// the landers on their way, and the bases they build on the Moon, with the crews that live there. Kept by the Earth's
// game (moonbases.json in its save), which has the mayors and their money; the bases themselves stand in the Moon's
// world, which nobody plays: only a base's own city builds there, and only the modules that have landed. Both worlds'
// Nets serve it: the Earth's page shows the missions, the Moon's the bases. The landers' flights, out and home, are
// in the one store of flights (spaceflights.ts) with every other mission's, which brings each touchdown and
// splashdown here in its time.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  onPad,
  CHUNK,
  DIRT,
  PWRBIT,
  HABITAT_ROOM,
  launchPlace,
  MOON_TECH,
  MISSIONS,
  FIRST_LANDING_SCIENCE,
  missionLower,
  missionWaitsFor,
  rocketArrives,
  needsResearch,
  scienceNews,
  FLIGHT_MS,
  HOP_MS,
  HOME_MS,
  TRACKED_TRIP,
  NO_STOCKS,
  arrivesAt,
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
  applyBuildRules,
  addManifest,
  checkManifest,
  checkRescueCargo,
  checkFirstLander,
  chunkKey,
  clearFootprint,
  countCustomIn,
  moduleKind,
  moduleOfKind,
  moduleTool,
  awaitingSite,
  ICE_LOCK,
  ROVER_STRETCH_MS,
  RoverRoute,
  iceOdds,
  roverTrip,
  ROVER_CYCLE_MS,
  DEPOSIT_NAMES,
  DEPOSIT_SHARE,
  DEPOSIT_SPACING,
  DEPOSITS_MAX,
  DEPOSITS_PER_KIND,
  FIND_ODDS,
  RICH_BONUS,
  SURVEY_LOG_MAX,
  sampleAt,
  type DepositKind,
  type SurveyInfo,
  type ClaimInfo,
  type RoverInfo,
  type Manifest,
  type MoonBaseInfo,
  type MyMoonBase,
  copy,
  MOON_BASE,
  type LifeResult,
  homeward,
  hops,
  splashOf,
  type Trip,
} from '@globalcity/shared';
import type { World } from './world.ts';
import { madeStats, spend, rocketShort, useGoods, refreshMilestoneStats, type Players, type PlayerRecord } from './players.ts';
import type { Launches } from './launches.ts';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { Splashdowns } from './splash.ts';
import { SpaceFlights, flightNews, type FlightRec, type OldFlight } from './spaceflights.ts';
import { log, warn } from './util.ts';
import { BaseCore, cityOf, gridFloor, key, ventedText, NO_ROOM, type BaseHooks, type BaseSays, type CoreRec, type LanderRec, type Placed } from './basecore.ts';

export { RESCUE_MS, mapLink, type MissionPush } from './basecore.ts';
import { mapLink } from './basecore.ts';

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
interface BaseRec extends CoreRec {
  /** (saves from before the one store of flights: its landers on their way, taken over by it) */
  missions?: MissionRec[];
  /** the Moon base milestone reached */
  complete?: boolean;
  /** (saves from before the one store of flights: its landers flying home) */
  homeward?: HomeRec[];
  /** all told (the Moon stats; absent in old saves): helium 3 its mines dug, and that landers brought home, kg */
  he3Mined?: number;
  he3Home?: number;
  /** its rover (rover.ts), once it has had a garage: the seed of its way, ms driven as of lifeAt (below
   *  ROVER_CYCLE_MS once ice is found), and whether it's out driving from lifeAt on */
  rover?: { seed: number; driven: number; out: boolean };
  /** its record's version: 1 since its storage tanks hold only what their mayor picked (Dec 22); absent: from before,
   *  its tanks with none picked held water (tanksHoldWater, once on load) */
  v?: 1;
}

/** Beside the save: the bases' last supplies from before they were kept (backfillSupplied). */
export const RESUPPLIED_FILE = 'resupplied.json';
/** The Moon's page, and the Earth's map at a tile (a push's link). */
const MOON_PAGE = '/?world=moon';

export type MoonBaseHooks = BaseHooks;

export class MoonBases extends BaseCore<BaseRec> {
  /** the other missions (launches.ts): a city's crewed orbit opens its base */
  launches: Launches | null = null;
  /** a lander mayor `id` launched from the Earth has reached the Moon */
  landerThere: (id: string) => void = () => {};
  /** what a city has offered on the goods market and has coming (market.ts), kg: its tanks keep room for it */
  spokenFor: (id: string, good: GoodId) => number = () => 0;
  /** capsules down at sea (crews home from orbit and from the Moon) */
  readonly splashes = new Splashdowns();

  /**
   * file: where they are saved; earth: the Earth's world and mayors; moon: the Moon's world (null on a server without
   * one: no launches); rand: the dice (the rovers' ways and finds; seeded in tests).
   */
  constructor(
    file: string,
    private readonly earth: { world: World; players: Players },
    moon: { world: World } | null,
    rand: () => number = Math.random,
    /** every flight (spaceflights.ts; by default one of its own, beside `file`) */
    readonly flights: SpaceFlights = new SpaceFlights(path.join(path.dirname(file), 'flights.json')),
  ) {
    super(file, moon, MOON_BASE, rand);
    flights.on(['lander'], {
      near: (f, now) => this.nearMoon(f, now),
      arrived: (f, now) => this.landerArrived(f, now),
      describe: (f) => {
        const b = f.base ? this.bases.get(f.base) : undefined;
        if (b) this.refresh(b);
        const land = b && this.landSpot(b, f);
        const by = f.rescue ? this.helper(f) : b;
        return {
          cityName: by?.cityName ?? '',
          mayor: by?.mayor ?? '',
          color: by?.color ?? '#ffffff',
          cx: b?.cx ?? null,
          cy: b?.cy ?? null,
          ...(land ? { land } : {}),
        };
      },
    });
    const old: OldFlight[] = [];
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
        .filter((f) => homeward(f) && f.goods?.he3)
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
    // (bases from before a new storage tank held nothing till its mayor picked: their tanks held water, kept)
    if (this.moon) {
      let said = false;
      for (const b of this.bases.values()) {
        if (b.v) continue;
        const n = this.tanksHoldWater(b);
        if (n) log(`moon base ${b.cityName}: ${n} storage tanks hold water`);
        b.v = 1;
        said = true;
      }
      if (said) this.save();
    }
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

  // ---- the Moon in the base engine (basecore.ts) ----

  protected readonly says: BaseSays = {
    crewMoved: copy.moonEvents.fitHoused.someYourMoonCrewMoved,
    stormTitle: copy.moonEvents.storm.title,
    overLimit: copy.moonEvents.storm.overLimit,
    groundedHome: copy.moonEvents.storm.groundedHome,
    stormFor: copy.moonEvents.storm.stormFor,
    stormIn: copy.moonEvents.storm.stormIn,
    ranOutCrewLeft: copy.moonEvents.runOut.ranOutCrewLeft,
    ranOutCrewStranded: copy.moonEvents.runOut.ranOutCrewStranded,
    crewStrandedAt: copy.moonEvents.runOut.crewStrandedAtSMoon,
    runningAgain: copy.moonEvents.relieve.yourMoonBaseRunningAgain,
    rescuedLast: copy.moonEvents.relieve.rescuedLastYourMoonCrew,
    crewWasLost: copy.moonEvents.lose.yourMoonCrewWasLost,
    lostCrewOn: copy.moonEvents.lose.lostCrewOnMoon,
    noBase: copy.moonEvents.moonBases.yourCityHasNoMoon,
    onlyModules: copy.moonEvents.moonBases.onlyBasesModulesCanBe,
  };
  protected readonly name = 'Moon';
  protected readonly page = MOON_PAGE;
  private get moon(): { world: World } | null {
    return this.surface;
  }
  protected write(): void {
    atomicWrite(this.file, JSON.stringify([...this.bases.values()]));
  }
  protected unlocked(id: string, now: number): boolean {
    return this.moonUnlocked(id, now);
  }
  protected override built(b: BaseRec, p: PlayerRecord): void {
    this.checkMilestone(b, p);
  }
  protected override idleMoves(b: BaseRec): boolean {
    return !!b.rover?.out;
  }
  /** (the garage its rover drives from) */
  protected override lifeStarts(b: BaseRec): { x: number; y: number; running: boolean } | null {
    return b.rover ? this.roverGarage(b) : null;
  }
  protected override lifeMade(b: BaseRec, r: LifeResult): void {
    // (helium 3 only grows here: what the mines dug)
    b.he3Mined = (b.he3Mined ?? 0) + Math.max(0, r.stocks.he3 - b.stocks.he3);
    this.firstHelium3(b);
  }
  protected override lifeEnds(b: BaseRec, r: LifeResult, from: number, garage: unknown): void {
    const g = garage as { x: number; y: number } | null;
    if (g) this.survey(b, g, Math.round((r.roverHours * 3_600_000) / ROVER_STRETCH_MS) * ROVER_STRETCH_MS, from);
  }
  /** Parked lander `l` lifts off for the Earth with `crew` aboard, and flies home. */
  protected flyHome(b: BaseRec, l: LanderRec, crew: number, now: number, liftoff?: { x: number; y: number }, take?: GoodsStock): void {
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
    this.flights.add({
      id: crypto.randomUUID(),
      kind: 'lander',
      ownerId: b.ownerId,
      base: b.id,
      from: { on: 'moon', ...(liftoff ? { at: liftoff } : {}) },
      to: { on: 'earth', ...(splash ? { at: splash } : {}) },
      launchAt: now,
      arriveAt: now + flight.ms,
      leaveAt: null,
      endAt: null,
      ...(flight.trip ? { trip: flight.trip } : {}),
      n: l.n ?? 0,
      crew,
      ...(he3 > 0 ? { goods: { he3 }, ...(he3 > own ? { fromEarth: { he3: he3 - own } } : {}) } : {}),
    });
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
  private norm(b: BaseRec, flights: OldFlight[] = []): BaseRec {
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

  /** Base `b`'s landers on their way to it, in the order they flew. */
  protected out(b: BaseRec): FlightRec[] {
    return this.flights.all().filter((f) => f.base === b.id && f.kind === 'lander' && !homeward(f));
  }
  /** Base `b`'s landers flying home from it. */
  private homeward(b: BaseRec): FlightRec[] {
    return this.flights.all().filter((f) => f.base === b.id && f.kind === 'lander' && homeward(f));
  }

  /** Is plot (cx, cy) on the Moon free for a new base? */
  private plotFree(cx: number, cy: number): boolean {
    const w = this.moon?.world;
    if (!w || !Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= w.CX || cy >= w.CY) return false;
    return !this.baseAt(cx, cy);
  }

  // ---- the base's modules ----

  /** An ice mine placed, waiting on the Moon, or on its way. */
  private hasIceMine(b: BaseRec): boolean {
    return this.placed(b).some((p) => p.id === 'icemine') || (b.stock.icemine ?? 0) > 0 || this.out(b).some((m) => (m.manifest?.icemine ?? 0) > 0);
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
    const why = this.cantSend(p, at);
    if (why) return why;
    const b = this.baseOf(p.id);
    if (b && b.cx === null) return copy.moonEvents.cantLaunch.yourFirstLanderHasLand;
    // (with no free pad it comes down beside the base, and may crash, or surely does if there is no room: Dec 24, the user)
    return this.cantPay(p);
  }
  /** Why p can't launch a lander to another city's base now (whatever its base: cantHelp), or null when they can. */
  cantRescue(p: PlayerRecord, at?: number): string | null {
    return this.cantSend(p, at) ?? this.cantPay(p);
  }
  /** Why p can't send a lander to the Moon at all, its price and where it would land aside. */
  private cantSend(p: PlayerRecord, at?: number): string | null {
    if (!this.moon) return copy.moonEvents.cantLaunch.thisServerHasNoMoon;
    const why = this.cantFly(p, at);
    if (why) return why;
    const needs = MISSIONS.lander.needs;
    if (this.launches && needs && !this.launches.hasDone(p.id, needs)) return copy.moonEvents.cantLaunch.firstFly(missionLower(needs));
    // research a lander waits for (none now: the Moon base research went Dec 15)
    const tech = missionWaitsFor('lander', this.earth.players.science);
    return tech ? needsResearch(tech) : null;
  }
  private cantPay(p: PlayerRecord): string | null {
    if (p.funds < launchPlace('lander').price) return copy.moonEvents.cantLaunch.launchCosts(launchPlace('lander').price);
    return rocketShort(p, 'lander');
  }

  /** Launch for p: `manifest` and `crew` on the lander (the first goes into lunar orbit and waits there for p to pick
   *  a plot, landHere, and lands bare; later ones land on a free pad at the base). Returns why not, or null. */
  launch(p: PlayerRecord, manifest: unknown, crew = 0, now = this.now()): string | null {
    const why = this.cantLaunch(p, now);
    if (why) return why;
    let b = this.baseOf(p.id);
    const bad = checkManifest(manifest, crew, (id) => !!b && this.hasModule(b, id));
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
    const short = this.cantLoad(p, man, b, crew);
    if (short) return short;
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
        v: 1,
      } as unknown as BaseRec);
      this.bases.set(b.id, b);
    }
    this.pay(p, man, crew);
    // (it counts down on the pad first: the flight is from its ignition)
    const ignite = now + config.countdownMs;
    const flight = this.tripOf(b, FLIGHT_MS, ignite);
    flight.ms = Math.max(flight.ms, config.liftoffMs); // (its rocket leaves the pad first, however fast missions fly)
    const n = ++b.launches;
    const pad = b.cx === null ? undefined : this.freePads(b)[0];
    const bare = b.cx !== null && !pad;
    const spaceport = this.padOf(p) ?? undefined;
    const flightId = crypto.randomUUID();
    const trip: Trip = { from: { on: 'earth', ...(spaceport ? { at: spaceport } : {}) }, to: { on: 'moon' } };
    this.flights.launch(
      {
        id: flightId,
        kind: 'lander',
        ownerId: p.id,
        base: b.id,
        ...trip,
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
      ...flightNews({ id: flightId, ...trip }),
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Why the goods in `man` can't be loaded for base `b` (undefined: none yet), or its rocket fuelled, or null. */
  private cantLoad(p: PlayerRecord, man: Manifest, b: BaseRec | undefined, crew: number): string | null {
    for (const id of SPACE_GOOD_IDS) {
      const kg = man[id] ?? 0;
      if (!kg) continue;
      const def = GOODS[id];
      if (!def.free && kg > (p.goods?.[id] ?? 0) + 1e-9) return copy.market.notInStock;
      if (def.baseMax === undefined) continue;
      const room = def.baseMax - (b ? this.goodsHeld(b, id) : 0);
      if (kg > room + 1e-9) return copy.moonEvents.launch.goodsRoom(def.fmt(Math.max(0, room)), def.name.toLowerCase());
    }
    return rocketShort(p, 'lander', man, crew);
  }
  /** p pays for a lander's launch: its price, steel, fuel, and the goods aboard that aren't free. */
  private pay(p: PlayerRecord, man: Manifest, crew: number): void {
    spend(p, 'construction', launchPlace('lander').price);
    useGoods(p, 'lander', man, crew);
    madeStats(p);
    this.earth.players.dirty = true;
  }

  // ---- rescues (another city's lander to a stranded crew) ----

  /** The city that sent rescue `f`: as it is now, or as it was then if it's gone. */
  private helper(f: FlightRec): { cityName: string; mayor: string; color: string } | undefined {
    const o = f.ownerId ? this.earth.players.players.get(f.ownerId) : undefined;
    return o && o.cityName ? { cityName: o.cityName, mayor: o.name, color: o.color } : f.rescue;
  }
  /** The base p's lander, there at `arriveAt`, would help, or why it can't. */
  private cantHelp(p: PlayerRecord, id: string, arriveAt: number): BaseRec | string {
    const b = this.bases.get(id);
    if (!b || b.cx === null || !b.ownerId || !b.emergency) return copy.rescue.noOneStranded;
    if (b.ownerId === p.id) return copy.rescue.yourOwnBase;
    if (arriveAt >= b.emergency.until) return copy.rescue.tooLate;
    // (it would crash into another city's building: Dec 24, the user)
    if (this.full(b)) return copy.rescue.noRoom;
    return b;
  }
  /** A rescue's landing at base `b`: on a free pad, or with none beside it, bare (and it may crash). */
  private rescueTo(
    b: BaseRec,
    p: PlayerRecord,
  ): Pick<FlightRec, 'id' | 'kind' | 'ownerId' | 'base' | 'to' | 'leaveAt' | 'endAt' | 'rescue' | 'landPad' | 'bare'> {
    const pad = this.freePads(b)[0];
    return {
      id: crypto.randomUUID(),
      kind: 'lander',
      ownerId: p.id,
      base: b.id,
      to: { on: 'moon' },
      leaveAt: null,
      endAt: null,
      rescue: { cityName: p.cityName, mayor: p.name, color: p.color },
      ...(pad ? { landPad: pad } : { bare: true }),
    };
  }
  /** Everyone hears of rescue `f`, on its way to base `b`. */
  private rescueNews(b: BaseRec, p: PlayerRecord, f: FlightRec): void {
    this.refresh(b);
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.rescue.onItsWay(cityOf(p.cityName, p.name), cityOf(b.cityName, b.mayor)),
      ...flightNews(f),
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
  }

  /** p launches a lander from the Earth to base `id`, whose crew is stranded, with supplies or empty. Returns why not,
   *  or null. */
  rescue(p: PlayerRecord, id: string, manifest: unknown, now = this.now()): string | null {
    const why = this.cantRescue(p, now);
    if (why) return why;
    const ignite = now + config.countdownMs;
    const arriveAt = ignite + Math.max(Math.round(FLIGHT_MS / Math.max(1e-6, config.missionSpeed)), config.liftoffMs);
    const b = this.cantHelp(p, id, arriveAt);
    if (typeof b === 'string') return b;
    const man = (manifest ?? {}) as Manifest;
    const bad = checkRescueCargo(man) ?? this.cantLoad(p, man, b, 0);
    if (bad) return bad;
    this.pay(p, man, 0);
    const spaceport = this.padOf(p) ?? undefined;
    const f: FlightRec = {
      ...this.rescueTo(b, p),
      from: { on: 'earth', ...(spaceport ? { at: spaceport } : {}) },
      launchAt: ignite,
      arriveAt,
      manifest: { ...man },
    };
    this.flights.launch(f, now);
    log(`${p.name} (${p.cityName}) launched a rescue to ${b.cityName}'s Moon base`);
    this.rescueNews(b, p, f);
    return null;
  }

  /** p's parked lander at `at` flies to base `id`, whose crew is stranded: it's that base's from then on. Returns why
   *  not, or null. */
  hop(p: PlayerRecord, id: string, at: { x: number; y: number }, now = this.now()): string | null {
    const mine = this.baseOf(p.id);
    if (!mine || mine.landers.length === 0) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    const l = this.landerAt(mine, at);
    if (typeof l === 'string') return l;
    const arriveAt = now + Math.max(Math.round(HOP_MS / Math.max(1e-6, config.missionSpeed)), config.liftoffMs);
    const b = this.cantHelp(p, id, arriveAt);
    if (typeof b === 'string') return b;
    this.live(mine, now);
    // (its life up to now can have flown the crew home, on this lander too)
    if (!mine.landers.includes(l)) return copy.moonEvents.sendHome.yourBaseHasNoLander;
    const { inLander, must } = this.livingIn(mine, now, l);
    if (must > 0) return copy.moonEvents.scrapLander.crewLiveInIt(inLander);
    let f: FlightRec | undefined;
    this.liftOff(mine, l, at, (from) => {
      f = { ...this.rescueTo(b, p), from: { on: 'moon', at: from ?? { x: at.x, y: at.y } }, launchAt: now, arriveAt };
      this.flights.add(f);
    });
    this.fitHoused(mine, now);
    this.changedNow(mine, now);
    log(`${p.name} (${p.cityName}) sent a parked lander to ${b.cityName}'s Moon base`);
    this.save();
    this.rescueNews(b, p, f!);
    return null;
  }

  /** What rescue `f`, down at base `b`, did for the `before` crew stranded there, for everyone. */
  private rescued(b: BaseRec, f: FlightRec, before: number): void {
    const by = this.helper(f),
      who = cityOf(by?.cityName ?? '', by?.mayor ?? ''),
      whose = cityOf(b.cityName, b.mayor),
      saved = before - b.crew;
    const [mine, theirs] = !before
      ? [copy.rescue.youLanded(whose), copy.rescue.landed(who, whose)]
      : saved > 0
        ? [copy.rescue.youRescued(saved, whose), copy.rescue.rescued(who, saved, whose)]
        : !b.emergency
          ? [copy.rescue.youSupplied(whose), copy.rescue.supplied(who, whose)]
          : [copy.rescue.youLanded(whose), copy.rescue.landed(who, whose)];
    if (f.ownerId)
      this.hooks.toast({
        playerId: f.ownerId,
        kind: 'success',
        big: true,
        msg: mine,
        ...this.atBase(b),
        push: { title: copy.moonEvents.touchDown.touchdown, flight: f.id, url: MOON_PAGE },
      });
    this.hooks.toast({ playerId: '*', except: f.ownerId ?? undefined, kind: 'info', msg: theirs, ...this.atBase(b) });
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

  /** The pads that came free go to the landers on their way to b with none, the first to get there first. Whether any
   *  did. */
  private claimPads(b: BaseRec): boolean {
    if (b.cx === null) return false;
    const waiting = this.out(b).filter((f) => f.bare);
    if (!waiting.length) return false;
    const free = this.freePads(b);
    if (!free.length) return false;
    waiting.sort((f, g) => f.arriveAt - g.arriveAt);
    for (const [i, f] of waiting.entries())
      if (free[i]) {
        f.landPad = free[i];
        delete f.bare;
      }
    this.save();
    for (const id of new Set([b.ownerId, ...waiting.map((f) => f.ownerId)])) if (id) this.hooks.changedFor(id);
    return true;
  }

  /** Life on the bases goes on (the landers' flights are the store's: spaceflights.ts, which brings their steps). */
  tick(now = this.now()): void {
    for (const b of this.bases.values()) {
      this.live(b, now);
      if (this.claimPads(b)) this.hooks.changed();
    }
    this.stormNews(now);
  }

  /** The landers from the Earth that have reached the Moon, by who sent them, as far as the bases there now and the
   *  flights tell: each base's launches but those still on their way, and the rescues in orbit there. */
  landersThere(): Map<string, number> {
    const n = new Map<string, number>();
    const add = (id: string | null | undefined, k: number): void => void (id && k > 0 && n.set(id, (n.get(id) ?? 0) + k));
    for (const b of this.bases.values()) add(b.ownerId, b.launches - this.out(b).filter((f) => !f.rescue && !f.near).length);
    for (const f of this.flights.all()) if (f.kind === 'lander' && f.rescue && !hops(f) && f.near) add(f.ownerId, 1);
    return n;
  }
  /** Lander `f` is in lunar orbit: a base's first, with no plot yet, waits there for its mayor to pick one. */
  private nearMoon(f: FlightRec, _now: number): void {
    if (f.ownerId && !hops(f)) this.landerThere(f.ownerId);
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
    if (homeward(f)) this.splashDown(b, f);
    else if (b.cx === null) return false;
    else this.touchDown(b, f, now);
    return true;
  }

  /** Lander `m` touches down: the first on the bare plot (the lander itself goes on it), the rest on their pads, or
   *  with no pad beside the base, where one in four crash (crash). Its crew and cargo join the base, and it stays,
   *  parked, as a lifeboat. */
  private touchDown(b: BaseRec, m: FlightRec, now: number): void {
    this.live(b, now);
    this.claimPads(b);
    const spot = this.landSpot(b, m);
    this.flights.drop(m);
    this.blast(b, m.landPad ?? null, spot);
    // (no room at all: it comes down on a building, and both are lost, Dec 24, the user; a rescue, its base filled up since
    // it left, alone)
    const under = m.bare && this.full(b) ? this.underLander(b) : null;
    if (m.bare && (under || Math.random() < config.bareCrashOdds)) return this.crash(b, m, now, m.rescue ? undefined : under?.hit);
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
    if (charge > 0) b.suppliedAt = now;
    b.stock = addManifest(b.stock, this.unload(b, manifest, now));
    // (what the stores can't hold goes into supply canisters by the pad, or by the lander module: the first lander's)
    const near = this.placed(b).find((p) => (m.landPad !== undefined ? p.key === m.landPad : p.id === 'lander'));
    const stowed = this.stow(b, near);
    if (b.lifeAt < gridFloor(now)) b.lifeAt = gridFloor(now); // (a base in standby starts its clock now)
    log(`Moon base ${b.cityName}: ${m.rescue ? 'a rescue lander' : `lander ${m.n ?? '?'}`} touched down at ${b.cx},${b.cy} with ${crew} crew`);
    const down = spot ? this.onWorld(spot) : this.atBase(b);
    if (b.ownerId && !m.rescue) {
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
    const before = b.emergency ? b.crew : 0;
    if (b.emergency) this.relieve(b, now);
    if (m.rescue) this.rescued(b, m, before);
    this.changedNow(b, now);
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    if (m.rescue && m.ownerId) this.hooks.changedFor(m.ownerId);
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
    const at = splashOf(h);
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

  /** Lander `m`, coming down with no pad, crashes: it, its cargo and its crew are lost, and building `hit` under it. */
  private crash(b: BaseRec, m: FlightRec, now: number, hit?: Placed): void {
    if (hit) {
      // (one on its way to that pad has none now)
      for (const f of this.out(b))
        if (f.landPad === hit.key) {
          delete f.landPad;
          f.bare = true;
        }
      this.destroy(b, hit, now);
      this.changedNow(b, now);
    }
    const crew = m.crew ?? 0;
    b.lost += crew;
    log(`Moon base ${b.cityName}: lander ${m.n ?? '?'} crashed landing without a pad, ${crew} crew lost`);
    if (m.rescue) {
      const by = this.helper(m);
      if (m.ownerId)
        this.hooks.toast({
          playerId: m.ownerId,
          kind: 'error',
          msg: copy.rescue.youCrashed(cityOf(b.cityName, b.mayor)),
          ...this.atBase(b),
          push: { title: copy.moonEvents.crash.landerLost, flight: m.id, url: MOON_PAGE },
        });
      this.hooks.toast({
        playerId: '*',
        except: m.ownerId ?? undefined,
        kind: 'info',
        msg: copy.moonEvents.crash.sLanderCrashedOnMoon(cityOf(by?.cityName ?? '', by?.mayor ?? '')),
        ...this.atBase(b),
      });
      this.save();
      for (const id of [b.ownerId, m.ownerId]) if (id) this.hooks.changedFor(id);
      this.hooks.changed();
      return;
    }
    const lost = crew ? copy.moonEvents.crash.crewAndCargoWereLost(crew) : copy.moonEvents.crash.noOneWasAboard;
    const what = hit
      ? copy.moonEvents.crash.yourLanderCrashedInto(this.def(hit.id).name.toLowerCase(), lost)
      : copy.moonEvents.crash.yourLanderCrashedLandingWithout(lost);
    this.tell(b, what, { title: copy.moonEvents.crash.landerLost, flight: m.id, url: MOON_PAGE });
    this.hooks.toast({
      playerId: '*',
      except: b.ownerId ?? undefined,
      kind: 'info',
      msg: copy.moonEvents.crash.sLanderCrashedOnMoon(cityOf(b.cityName, b.mayor)),
      ...this.atBase(b),
    });
    this.save();
    if (b.ownerId) this.hooks.changedFor(b.ownerId);
    this.hooks.changed();
  }

  /** Where lander `f`, on its way out, comes down (its top-left tile): the middle of its pad, or with no pad the free
   *  ground it would be put on now; flying home, nowhere there. */
  private landSpot(b: BaseRec, f: FlightRec): { x: number; y: number } | null {
    if (homeward(f)) return null;
    if (b.cx === null) return null;
    if (!f.landPad) return f.bare ? (this.roomForLander(b)?.at ?? this.underLander(b)) : null;
    const [x, y] = f.landPad.split(',').map(Number);
    return onPad({ x, y });
  }

  // ---- life ----

  // ---- solar storms (flares.ts, docs/solar-storms.md) ----

  /** Has mayor `id` reached the Moon: a base standing there, or its first lander in lunar orbit waiting for a plot (the
   *  client's state.ts hasMoonBase, moonReached: the Moon tab)? The solar storms are news only for them. */
  moonUnlocked(id: string, now = this.now()): boolean {
    const b = this.baseOf(id);
    return !!b && (b.cx !== null || this.out(b).some((f) => awaitingSite(this.flights.info(f), now)));
  }

  // ---- dust on the solar arrays (lunardust.ts) ----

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
  protected override roverNow(b: BaseRec, now: number): boolean {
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
          ...this.onWorld(at),
        });
      this.hooks.toast({
        playerId: '*',
        except: b.ownerId ?? undefined,
        kind: 'info',
        msg: copy.moonEvents.survey.sRoverFoundIceOn(cityOf(b.cityName, b.mayor)),
        ...this.onWorld(at),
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
            ...this.onWorld(at),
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
        ...this.onWorld(route.tileAt(trip.tiles)),
      });
    }
  }

  // ---- building ----

  /** mayor `id` reached the Moon base milestone (game.ts: a Mars base may open) */
  milestone: (id: string) => void = () => {};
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
      ...this.atBase(b),
    });
    this.milestone(p.id);
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.moonEvents.checkMilestone.builtMoonBase(cityOf(p.cityName, p.name), p.name),
      ...this.atBase(b),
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
    this.hooks.toast({ playerId: p.id, kind: 'success', big: true, msg: copy.moonEvents.firstHelium3.yourMoonBaseMined(canBuild), ...this.atBase(b) });
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.moonEvents.firstHelium3.minedHelium3(cityOf(p.cityName, p.name), p.name),
      ...this.atBase(b),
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
    this.flights.dropWhere((f) => f.base === b.id && !homeward(f));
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
      ...(b.emergency ? { padsFree: this.freePads(b).length, ...(this.full(b) ? { noRoom: true as const } : {}) } : {}),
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

  /** p's own base, for them. */
  mine(p: PlayerRecord, now = this.now()): MyMoonBase | null {
    const b = this.baseOf(p.id);
    if (!b) return null;
    return {
      ...this.info(b),
      ...(this.full(b) ? { noRoom: true as const } : {}),
      stock: { ...b.stock },
      ...(b.goods ? { goods: { ...b.goods } } : {}),
      goodsHeld: Object.fromEntries(SPACE_GOOD_IDS.filter((id) => GOODS[id].baseMax !== undefined).map((id) => [id, this.goodsHeld(b, id)])),
      inFlight: this.out(b).map((m) => this.flights.info(m)),
      homeward: this.homeward(b).map((h) => this.flights.info(h)),
      uniques: MODULE_IDS.filter((id) => MODULES[id].unique && this.hasModule(b, id)),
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

  /** devReset: no bases. */
  reset(): void {
    this.bases.clear();
    this.skew = 0;
    fs.rmSync(this.file, { force: true });
  }
}

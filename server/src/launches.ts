// The spaceports' missions but for the Moon base landers (shared/src/missions.ts, docs/rockets.md): the probe, the
// weather and communications satellites, the probes to other worlds, the ships with Venus landers and crewed orbit. One unlocks
// the next for its city. Each flies at the real pace (scaled on a sped-up server), and may fail on its climb
// (failChance, rolled at launch and kept from everyone till it happens). The probe beeps a few days and re-enters;
// crew come home and splash down; the satellites stay and work, till a space hazard destroys one: debris strikes in
// Earth orbit, rolled once a real day for each, and the solar storms at the Earth (flares.ts) that put every
// satellite in Earth orbit at risk at once, at each storm's start (less for a city with a solar watch probe). A ship with Venus landers waits in orbit there till they are gone (venusmissions.ts has them). Kept with the Earth's save (launches.json: what each city has flown, and the hazards' clock);
// the flights themselves are in the one store of flights (spaceflights.ts), which brings each step in its time to this
// module. A city's go with it when it ends. The spaceport, research and money checks are the Moon bases' (moonbases.ts
// cantFly), as the landers share them.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sameLoad } from './marsbase.ts';
import {
  DEBRIS_PER_DAY,
  MISSIONS,
  STORM_LOSS_WATCHED,
  type FlareInfo,
  asteroidTrip,
  failChance,
  missionScience,
  flightMsAt,
  bodyInText,
  LAUNCH_KINDS,
  isLaunchKind,
  isMissionKind,
  missionLower,
  missionWaitsFor,
  MISSION_KINDS,
  marsBaseOpen,
  MOONBASE_MILESTONE,
  needsResearch,
  discoveryOf,
  isPlanetKind,
  deepSpaceOpen,
  isDeepSpaceTarget,
  planetOf,
  type MissionPlanet,
  geoSlot,
  scienceNews,
  YARD_AFTER_LAUNCH_MS,
  type FlightInfo,
  type LaunchKind,
  type Manifest,
  type MissionKind,
  type SatelliteKind,
  copy,
  MARS_BASE,
  launchPlace,
  mayFail,
  homeward,
  bodyOf,
  type Spot,
  padOf,
  splashOf,
  tripOf,
} from '@globalcity/shared';
import { settings } from './settings.ts';
import { atCity, refreshMilestoneStats, spend, rocketShort, unlockedOf, useGoods, type Players, type PlayerRecord } from './players.ts';
import { mapLink, type MoonBaseHooks } from './moonbases.ts';
import { atomicWrite } from './persist.ts';
import { SpaceFlights, flightNews, type FlightRec } from './spaceflights.ts';
import type { Splashdowns } from './splash.ts';
import type { VenusMissions } from './venusmissions.ts';
import type { MarsRovers } from './marsrovers.ts';
import type { Asteroids } from './asteroids.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

const DAY = 86_400_000;
/** A Mars rover in orbit this long without being landed: its mayor is reminded, this often, while they play. */
const ROVER_WAITS_MS = DAY,
  ROVER_REMIND_MS = 3_600_000;
/** Days of debris rolls made up after the server was down (beyond that, the time is let go). */
const CATCH_UP_DAYS = 30;

interface SaveFile {
  /** (saves from before the one store of flights, Dec 14: the flights, taken over by it) */
  flights?: FlightRec[];
  /** each mayor's missions done (a satellite: one that reached its orbit, ever; the landers: one landed) */
  done: Record<string, MissionKind[]>;
  /** each mayor's launches (failChance): those that got there and, since Dec 23, those that failed and the Moon base
   *  landers */
  madeIt: Record<string, number>;
  /** the landers from before Dec 23 are in madeIt (countOldLanders) */
  landers?: true;
  /** how often each mayor's missions made it, by kind (missionScience; absent in saves from before Dec 15) */
  flown?: Record<string, Partial<Record<MissionKind, number>>>;
  /** the last day's debris roll (ms epoch) */
  rolledAt: number;
  /** the start of the last solar storm at the Earth its satellites were put at risk by (ms epoch; absent: none yet.
   *  Saves from before Dec 19 had `stormAt`, a random storm's time: dropped) */
  stormRolled?: number;
}

/** The checks the Moon bases make for every launch (the spaceport, the research, a monument). */
export interface LaunchSite {
  cantFly(p: PlayerRecord, at?: number): string | null;
  now(): number;
  /** p's spaceport, where crew from it splash down, and the capsules at sea */
  padOf?(p: PlayerRecord): { x: number; y: number } | null;
  splashFor?(pad: { x: number; y: number }, seed: string, at: number): { x: number; y: number } | null;
  splashes?: Splashdowns;
  /** the Earth's width (tiles), for a spaceport's longitude */
  earthWidth?(): number;
}

const lossNews: Record<'debris' | 'storm', string> = { debris: copy.launchEvents.lossNews.debris, storm: copy.launchEvents.lossNews.storm };

/** Missions saves may hold that are gone, and what stands for each: the Moon landing (Dec 14), and the Mars base's two
 *  fixed loads (Dec 23), done as they lifted off: loads of the cargo rocket, and flown as one. */
const OLD_KINDS: Record<string, MissionKind | undefined> = { landing: 'lander', marsbuild1: 'marscargo', marsbuild2: 'marscargo' };

/** The Mars base's starter loads (MARS_BASE.kits) as the missions they were. */
const OLD_LOADS = ['marsbuild1', 'marsbuild2'];

export class Launches {
  private done = new Map<string, Set<MissionKind>>();
  private tries = new Map<string, number>();
  private landersIn = false;
  /** the OLD_LOADS mayors launched, from a save before Dec 23 (grantOldLoads) */
  private readonly oldLoads = new Map<string, number[]>();
  private flown = new Map<string, Partial<Record<MissionKind, number>>>();
  private rolledAt = 0;
  private stormRolled = 0;
  /** the solar flares shown (flares.ts flashed), on this module's clock */
  flares: () => readonly FlareInfo[] = () => [];
  hooks: MoonBaseHooks & {
    /** mayor `id`'s mission found a world (the Mars probe): its discovery milestone, unless their city has it; true
     *  when it's new (its news is told then) */
    discover?(id: string, world: 'mars'): boolean;
    /** what everyone sees of p's city changed (its fire level) */
    cityChanged?(p: PlayerRecord): void;
    /** is mayor `id` connected now? */
    online?(id: string): boolean;
  } = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  /** the Moon bases: the checks every launch shares */
  site: LaunchSite | null = null;
  /** the cities' work on Venus */
  venus: VenusMissions | null = null;
  /** the cities' rovers on Mars */
  mars: MarsRovers | null = null;
  /** the asteroid on its way, if any */
  asteroids: Asteroids | null = null;

  /** file: where they are saved; players: the Earth's mayors; rand: the dice (failures, hazards; seeded in tests);
   *  store: every flight (spaceflights.ts; by default one of its own, beside `file`). */
  constructor(
    private readonly file: string,
    private readonly players: Players,
    private readonly rand: () => number = Math.random,
    readonly store: SpaceFlights = new SpaceFlights(path.join(path.dirname(file), 'flights.json')),
  ) {
    store.on(LAUNCH_KINDS, {
      failed: (f, now) => this.failed(f, now),
      arrived: (f) => this.arrived(f),
      left: (f) => this.left(f),
      ended: (f) => this.ended(f),
      describe: (f) => {
        const o = f.ownerId ? this.players.players.get(f.ownerId) : undefined;
        const venus = f.kind === 'venus' && f.arrived && f.ownerId ? this.venus?.ship(f.ownerId) : undefined;
        const marsLand =
          (f.kind === 'marsrover' && f.ownerId && this.mars?.landingOf(f.ownerId)) ||
          ((f.kind === 'marscargo' || f.kind === 'marscrew') && f.ownerId && this.mars?.base.landingOf(f.ownerId, f.id)) ||
          undefined;
        // (a crew rocket saved before its crew was its own: the crew its base waits for)
        const crew = f.kind === 'marscrew' && f.crew === undefined && f.ownerId ? this.mars?.base.crewAboard(f.ownerId, f.id) : undefined;
        return {
          cityName: o?.cityName ?? f.city?.cityName ?? '',
          mayor: o?.name ?? f.city?.mayor ?? '',
          color: o?.color ?? f.city?.color ?? '#ffffff',
          venus,
          ...(marsLand && { marsLand }),
          ...(crew !== undefined && { crew }),
        };
      },
    });
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<SaveFile>;
        // (flights saved here before the one store: it takes them over. The Moon landing is gone, Dec 14: its
        // flights go, and a mayor who flew it has had the first touchdown's science, as one whose lander has landed)
        if (f.flights) {
          store.adopt(f.flights.filter((x) => isLaunchKind(x.kind)));
          this.save();
        }
        for (const [id, ks] of Object.entries(f.done ?? {})) {
          const loads = OLD_LOADS.flatMap((k, i) => ((ks as string[]).includes(k) ? [i] : []));
          if (loads.length) this.oldLoads.set(id, loads);
          this.done.set(id, new Set(ks.map((k) => OLD_KINDS[k] ?? k).filter(isMissionKind)));
        }
        for (const [id, n] of Object.entries(f.madeIt ?? {})) this.tries.set(id, n);
        for (const [id, n] of Object.entries(f.flown ?? {})) this.flown.set(id, n);
        this.landersIn = !!f.landers;
        this.rolledAt = f.rolledAt ?? 0;
        this.stormRolled = f.stormRolled ?? 0;
        if ('stormAt' in f) this.save(); // (the random storm's time, from before Dec 19: gone from the file now)
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    // (the Venus landers flew one by one till Dec 16: those flights are over)
    store.dropWhere((f) => f.kind === 'venus' && f.n !== undefined);
  }

  /** Mayor `id`'s city has had `n` requests answered on Venus: its fire level is at least that. */
  venusAnswered(id: string, n: number): void {
    const p = this.players.players.get(id);
    if (!p || (p.fireLevel ?? 0) >= n) return;
    p.fireLevel = n;
    this.players.dirty = true;
    this.hooks.cityChanged?.(p);
    this.hooks.changedFor(id);
  }
  /** At the start: the Mars bases from before Dec 23 are told which starter loads their cities launched. */
  grantOldLoads(): void {
    this.mars?.base.oldLoads((id) => this.oldLoads.get(id) ?? []);
  }
  /** The ship of mayor `id` at Venus has no landers left: it's gone. */
  venusShipDone(id: string): void {
    this.store.dropWhere((f) => f.kind === 'venus' && f.ownerId === id && !!f.arrived);
    this.hooks.changed();
    this.hooks.changedFor(id);
  }

  private save(): void {
    const f: SaveFile = {
      done: Object.fromEntries([...this.done].map(([id, s]) => [id, [...s]])),
      madeIt: Object.fromEntries(this.tries),
      ...(this.landersIn ? { landers: true as const } : {}),
      flown: Object.fromEntries(this.flown),
      rolledAt: this.rolledAt,
      ...(this.stormRolled ? { stormRolled: this.stormRolled } : {}),
    };
    atomicWrite(this.file, JSON.stringify(f));
  }
  private now(): number {
    return this.site?.now() ?? Date.now();
  }

  /** Has mayor `id` done mission `kind` (a satellite: ever had one reach its orbit; the landers: one landed)? */
  hasDone(id: string, kind: MissionKind): boolean {
    return !!this.done.get(id)?.has(kind);
  }
  /** The science mayor `id`'s next mission `kind` adds. (One done before they were counted counts as one.) */
  nextScience(id: string, kind: MissionKind): number {
    return missionScience(kind, this.timesFlown(id, kind));
  }
  private timesFlown(id: string, kind: MissionKind): number {
    return this.flown.get(id)?.[kind] ?? (this.hasDone(id, kind) ? 1 : 0);
  }
  /** The missions mayor `id` has done. */
  doneBy(id: string): MissionKind[] {
    return [...(this.done.get(id) ?? [])];
  }
  /** The chance mayor `id`'s next launch fails. */
  failChance(id: string): number {
    return failChance(this.tries.get(id) ?? 0);
  }
  /** The flights this module flies (all but the landers). */
  private get flights(): FlightRec[] {
    return this.store.all().filter((f) => f.kind !== 'lander');
  }
  /** Mayor `id` has a satellite of this kind at work. */
  working(id: string, kind: SatelliteKind): boolean {
    return this.flights.some((f) => f.ownerId === id && f.kind === kind && f.arrived);
  }
  /** Mayor `id`'s flight of this kind in progress, if any: one still on its way up, or with crew aboard (a satellite at
   *  work or a probe beeping in orbit doesn't count, nor a crew flying home from Mars). Other kinds may fly at the same time:
   *  what depends on a mission waits for it to be done anyway. */
  private flying(id: string, kind: LaunchKind): FlightRec | undefined {
    return this.flights.find((f) => f.ownerId === id && f.kind === kind && !homeward(f) && (!f.arrived || MISSIONS[f.kind].crew > 0));
  }

  /** The research mission `kind` still waits for (its name), or null. */
  waitsFor(kind: MissionKind): string | null {
    return missionWaitsFor(kind, this.players.science ?? 0);
  }

  /** Has p found this planet: seen it up close in space, discovered it, or flown there? */
  private found(p: PlayerRecord, planet: MissionPlanet): boolean {
    const d = discoveryOf(planet);
    return (
      !!p.bodiesSeen?.includes(planet) ||
      (!!d && !!p.discovered?.includes(d.id)) ||
      this.flights.some((f) => f.ownerId === p.id && isPlanetKind(f.kind) && planetOf(f.kind) === planet)
    );
  }
  /** May p's city send research probes: the world has the research, and its own Mars and Venus probes got there? */
  private deepSpace(p: PlayerRecord): boolean {
    return deepSpaceOpen(this.doneBy(p.id), this.players.science ?? 0);
  }
  /** Is p shown mission `kind`, and may launch it? Those to a planet only once they have found it; the Venus landers
   *  only while the venusLanders setting is on too; with it off, only as
   *  something to look forward to, locked for as long as it waits for its research. */
  knows(p: PlayerRecord, kind: MissionKind): boolean {
    if (kind === 'venus') return (settings.venusLanders || !!this.waitsFor('venus')) && (this.found(p, 'venus') || this.hasDone(p.id, 'venusprobe'));
    // (the solar watch probe: a secret till the Sun is found in space, or one has flown)
    if (kind === 'sunprobe')
      return !!p.bodiesSeen?.includes('sun') || this.flights.some((f) => f.ownerId === p.id && f.kind === kind) || this.hasDone(p.id, kind);
    // (only while one is on its way: every city's)
    if (kind === 'asteroid') return !!this.asteroids?.coming(this.now());
    if (kind === 'marsrover') return this.found(p, 'mars') || this.hasDone(p.id, 'mars') || !!this.mars?.hasRover(p.id);
    // (the Mars base: once the city's rover has claimed a base site, its survey complete or not (Dec 22: then the Base
    // Building rockets, since Dec 23 loads of this one); with crew aboard once the survey is complete, locked till the
    // Mars base milestone)
    if (kind === 'marscargo') return !!this.mars?.claimedSite(p.id);
    if (kind === 'marscrew') return !!this.mars?.surveyDone(p.id);
    // (the research probes: a secret till the world has researched Deep space probes; from then on locked till the city's
    // Mars and Venus probes have got there, for a mayor who has found both planets, as what they wait for names them)
    if (MISSIONS[kind].researchOnly) {
      if (!isDeepSpaceTarget(kind) || this.waitsFor(kind)) return false;
      if (!this.deepSpace(p) && !(this.found(p, 'mars') && this.found(p, 'venus'))) return false;
    }
    return !isPlanetKind(kind) || this.found(p, planetOf(kind));
  }
  /** Mayor `id`'s rover on its way to Mars (when it gets there), or in orbit there; null: neither. */
  marsRoverFlight(id: string): { arriveAt: number; arrived: boolean } | null {
    const f = this.flights.find((x) => x.ownerId === id && x.kind === 'marsrover');
    return f ? { arriveAt: f.arriveAt, arrived: !!f.arrived } : null;
  }
  /** Mayor `id`'s cargo rockets on their way to Mars, or in orbit there. */
  marsCargoFlights(id: string): { id: string; arriveAt: number; arrived: boolean }[] {
    return this.flights
      .filter((x) => x.ownerId === id && !homeward(x) && (x.kind === 'marscargo' || x.kind === 'marscrew'))
      .map((f) => ({ id: f.id, arriveAt: f.arriveAt, arrived: !!f.arrived }));
  }
  /** `crew` of mayor `id`'s lifted off from their Mars base at `from` (the lander's top-left tile), to be home at
   *  `arriveAt`. */
  marsHome(id: string, crew: number, from: Spot | undefined, now: number, arriveAt: number): string {
    const p = this.players.players.get(id),
      pad = p && this.site?.padOf?.(p);
    const sea = pad && this.site?.splashFor?.(pad, `${id}:${now}`, arriveAt);
    const f = this.store.flyHome({ kind: 'marscrew', ownerId: id, crew, launchAt: now, arriveAt }, { on: 'mars', ...(from ? { at: { ...from } } : {}) }, sea);
    this.hooks.changed();
    this.hooks.changedFor(id);
    return f.id;
  }
  /** Mayor `id`'s crews on their way home from Mars: how many, home when. */
  marsHomeward(id: string): { n: number; at: number }[] {
    return this.flights.filter((f) => f.ownerId === id && homeward(f) && bodyOf(f.from) === 'mars').map((f) => ({ n: f.crew ?? 0, at: f.arriveAt }));
  }
  /** Cargo flight `fid` touched down on Mars, or was sent Land: everyone hears of its flight. */
  marsCargoLanded(fid: string, over: boolean): void {
    const f = this.flights.find((x) => x.id === fid);
    if (!f) return;
    if (over) this.store.drop(f);
    this.hooks.changed();
    if (f.ownerId) this.hooks.changedFor(f.ownerId);
  }
  /** The cities with a rover on its way to Mars, or in orbit there (the Mars stats). */
  marsRoverOwners(): string[] {
    return this.flights.flatMap((f) => (f.kind === 'marsrover' && f.ownerId ? [f.ownerId] : []));
  }
  /** Mayor `id`'s rover was sent Land here: everyone hears of its flight's landing (describe's marsLand). */
  marsRoverLanding(id: string): void {
    this.hooks.changed();
    this.hooks.changedFor(id);
  }
  /** Mayor `id`'s rover has landed: its flight is over. */
  marsRoverLanded(id: string): void {
    this.store.dropWhere((f) => f.kind === 'marsrover' && f.ownerId === id);
    this.hooks.changed();
    this.hooks.changedFor(id);
  }

  /** Has mayor `id`'s city started its Mars base: one there, or a rocket for one sent? */
  marsStarted(id: string): boolean {
    return (
      !!this.mars?.base.has(id) ||
      MISSION_KINDS.some((k) => MISSIONS[k].moonBase && this.hasDone(id, k)) ||
      this.flights.some((f) => f.ownerId === id && MISSIONS[f.kind].moonBase)
    );
  }
  /** The starter load p's next Mars base rocket carries (SpaceProgram marsLoad), or null: none left, or no site yet. */
  marsLoad(p: PlayerRecord): number | null {
    return this.mars?.claimedSite(p.id) ? this.mars.base.nextLoad(p.id) : null;
  }
  /** Can p's city build a base on Mars: a base site claimed there, and the Moon base milestone (missions.ts
   *  marsBaseOpen)? Its rockets go by it, and the rover test yard's base levels. */
  canBuildMars(p: PlayerRecord): boolean {
    return !!this.mars?.claimedSite(p.id) && marsBaseOpen(unlockedOf(p), this.marsStarted(p.id));
  }

  /** Why p can't launch mission `kind` now, or null when they can. `at`: as cantFly's; `cargo`: a Mars cargo rocket's
   *  manifest (without one, its row's state: can one go at all). */
  cantLaunch(p: PlayerRecord, kind: LaunchKind, at?: number, cargo?: Manifest, crew?: number): string | null {
    if (!this.knows(p, kind)) return copy.launchEvents.cantLaunch.noSuchMission;
    const common = this.site?.cantFly(p, at);
    if (common) return common;
    const m = MISSIONS[kind];
    // (a milestone first: what earns it; missionLock)
    if (m.moonBase && !marsBaseOpen(unlockedOf(p), this.marsStarted(p.id))) return MOONBASE_MILESTONE.unlock;
    if (m.lockedBy) {
      if (!unlockedOf(p).includes(m.lockedBy.id) && !this.hasDone(p.id, kind)) return m.lockedBy.unlock;
    } else if (m.needs && !this.hasDone(p.id, m.needs) && !this.hasDone(p.id, kind)) return copy.launchEvents.cantLaunch.firstFly(missionLower(m.needs));
    const tech = this.waitsFor(kind);
    if (tech) return needsResearch(tech);
    if (isDeepSpaceTarget(kind) && !this.deepSpace(p))
      return copy.launchEvents.cantLaunch.firstFly(missionLower(this.hasDone(p.id, 'mars') ? 'venusprobe' : 'mars'));
    // (a Mars base's first rockets: its starter loads, in order, as they are)
    const next = m.moonBase ? this.marsLoad(p) : null;
    if (next !== null) {
      const kit = MARS_BASE.kits![next];
      if (kind === 'marscrew' || crew || !sameLoad((cargo ??= kit), kit)) return copy.marsBase.cant.starterFirst(next + 1);
    }
    if (kind === 'asteroid' && asteroidTrip(this.asteroids!.now!, (at ?? this.now()) + config.countdownMs) === null) return copy.asteroid.cant.late;
    if (kind === 'venus') {
      if (this.venus?.allAnswered(p.id)) return copy.launchEvents.cantLaunch.yourCityHasDoneThis;
      if (this.flights.some((f) => f.ownerId === p.id && f.kind === kind && f.arrived)) return copy.venusMissions.cantDrop.landersLeft;
      if (this.flying(p.id, kind)) return copy.venusMissions.cantDrop.onItsWay;
    } else if (kind === 'marscargo') {
      return this.mars ? (this.mars.base.cantCargo(p, cargo ?? { cable: 1 }) ?? rocketShort(p, kind, cargo, crew)) : copy.launchEvents.cantLaunch.noSuchMission;
    } else if (kind === 'marscrew') {
      // (locked till the tanks hold everyone's fuel home and a powered habitat has room: marsbase.ts cantCrew)
      const why = this.mars ? this.mars.base.cantCrew(p, crew ?? 1, at, cargo) : copy.launchEvents.cantLaunch.noSuchMission;
      if (why) return why;
    } else if (kind === 'marsrover') {
      // (one survey a city, Dec 20: once it is complete, the base; a rover lost before it was can still be replaced)
      if (this.mars?.surveyDone(p.id)) return copy.launchEvents.cantLaunch.yourCityHasDoneThis;
      if (this.flying(p.id, kind)) return copy.launchEvents.cantLaunch.yourCitysUnderWay(missionLower(kind));
      if (this.mars?.hasRover(p.id) || this.flights.some((f) => f.ownerId === p.id && f.kind === kind))
        return copy.launchEvents.cantLaunch.yourCityAlreadyHas(a(missionLower(kind)));
    } else if (m.satellite && !m.repeatable) {
      if (this.flights.some((f) => f.ownerId === p.id && f.kind === kind)) return copy.launchEvents.cantLaunch.yourCityAlreadyHas(a(missionLower(kind)));
    } else if (this.hasDone(p.id, kind) && !m.repeatable) return copy.launchEvents.cantLaunch.yourCityHasDoneThis;
    if (this.flying(p.id, kind)) return copy.launchEvents.cantLaunch.yourCitysUnderWay(missionLower(kind));
    const { price } = launchPlace(kind);
    if (p.funds < price) return copy.launchEvents.cantLaunch.thisLaunchCosts(price);
    return rocketShort(p, kind, cargo, crew);
  }

  /** When mission `kind` launched at `now` gets there: it counts down on its pad first. */
  private arrival(kind: LaunchKind, now: number): number {
    const ignite = now + config.countdownMs;
    // (to the asteroid: the two close in on each other)
    const rock = kind === 'asteroid' ? this.asteroids?.coming(now) : null;
    if (rock) return ignite + (asteroidTrip(rock, ignite) ?? 0);
    return ignite + Math.max(Math.round(flightMsAt(kind, ignite) / Math.max(1e-6, config.missionSpeed)), config.liftoffMs);
  }

  /** Launch mission `kind` for p: paid for, its failure rolled now. Returns why not, or null. `cargo`: a Mars cargo
   *  (or crew) rocket's manifest. */
  launch(p: PlayerRecord, kind: LaunchKind, now = this.now(), cargo?: Manifest, crew?: number): string | null {
    if (kind === 'marscargo' && !cargo) return copy.marsBase.cant.empty;
    if (kind === 'marscrew' && !crew) return copy.marsBase.cant.seats(MARS_BASE.crewSeats);
    const why = this.cantLaunch(p, kind, now, cargo, crew);
    if (why) return why;
    const m = MISSIONS[kind];
    spend(p, 'construction', launchPlace(kind).price);
    useGoods(p, kind, cargo, crew);
    this.players.dirty = true;
    const pace = (ms: number): number => Math.round(ms / Math.max(1e-6, config.missionSpeed));
    // (it counts down on the pad first: the flight is from its ignition, no sooner over than its rocket is seen to leave
    // the pad, however fast missions fly)
    const ignite = now + config.countdownMs;
    const arriveAt = this.arrival(kind, now);
    const leaveAt = m.stayMs === null ? null : arriveAt + pace(m.stayMs);
    const f: FlightRec = {
      id: crypto.randomUUID(),
      ownerId: p.id,
      kind,
      ...tripOf(kind),
      launchAt: ignite,
      arriveAt,
      leaveAt,
      endAt: leaveAt === null ? null : leaveAt + pace(m.homeMs),
    };
    if (kind === 'marscrew') f.crew = crew;
    if (kind === 'asteroid') f.rock = this.asteroids!.now!.id;
    // (a Mars base's starter loads always make it: Dec 23, the user)
    if (config.launchFails && mayFail(kind) && !(m.moonBase && this.marsLoad(p) !== null) && this.rand() < this.failChance(p.id)) f.fails = true;
    const pad = this.site?.padOf?.(p);
    const splash = pad && m.crew > 0 && f.endAt !== null ? this.site?.splashFor?.(pad, f.id, f.endAt) : null;
    Object.assign(f, tripOf(kind, pad, splash));
    if (kind === 'comms') this.placeInRing(f);
    this.store.launch(f, now);
    if (kind === 'marscargo') this.mars?.base.launched(p, f.id, cargo!, now);
    if (kind === 'marscrew') this.mars?.base.launched(p, f.id, cargo ?? {}, now, { n: crew!, trip: arriveAt - ignite });
    if (kind === 'marsrover' && p.roverLiftoffAt === undefined) p.roverLiftoffAt = ignite; // (the rover milestone's clock: roverYards)
    log(`${p.name} (${p.cityName}) launched the ${missionLower(kind)}${f.fails ? ' (fails)' : ''}`);
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.launchEvents.launch.launches(this.cityOf(p.id), a(missionLower(kind))),
      ...flightNews(f),
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** The hazards as their times come (the flights' own steps are the store's: spaceflights.ts), and the rover
   *  milestones due. */
  tick(now = this.now()): void {
    if (this.hazards(now)) {
      this.save();
      this.hooks.changed();
    }
    this.roverYards(now);
    this.remindRovers(now);
  }

  /** The mayors playing whose Mars rover has waited in orbit over ROVER_WAITS_MS, not sent Land here: told once every
   *  ROVER_REMIND_MS. A toast only, not kept in their inbox. */
  private remindRovers(now: number): void {
    let any = false;
    for (const f of this.flights) {
      if (f.kind !== 'marsrover' || !f.arrived || !f.ownerId || now <= f.arriveAt + ROVER_WAITS_MS) continue;
      if (f.reminded !== undefined && now < f.reminded + ROVER_REMIND_MS) continue;
      // (sent Land here, its flight is there till it is down)
      if (this.mars?.hasRover(f.ownerId) || !this.hooks.online?.(f.ownerId)) continue;
      f.reminded = now;
      any = true;
      this.hooks.toast({ playerId: f.ownerId, kind: 'info', passing: true, msg: copy.marsRover.news.orbitWaiting(MISSIONS.marsrover.emoji), ...flightNews(f) });
    }
    if (any) this.store.save();
  }

  /** YARD_AFTER_LAUNCH_MS after a city's first Mars rover lifted off: the rover milestone, which unlocks the Rover Test
   *  Yard, with news for its mayor. */
  private roverYards(now: number): void {
    for (const p of this.players.players.values()) {
      if (p.roverLiftoffAt === undefined || p.roverLaunched || p.monument || now < p.roverLiftoffAt + YARD_AFTER_LAUNCH_MS) continue;
      p.roverLaunched = true;
      refreshMilestoneStats(p);
      this.players.dirty = true;
      log(`${p.name} (${p.cityName}) reached the rover milestone`);
      this.hooks.toast({ playerId: p.id, kind: 'success', msg: copy.marsRover.milestone.news, ...atCity(p) });
    }
  }

  /** On load: the rover milestone, without news, for the cities that had a Mars rover before it came (one sent before
   *  lift-offs were kept, on its way or there, landed or lost) or have a Rover Test Yard (`yards`: their mayors' ids).
   *  Nothing they had is taken away. */
  grantOldRovers(yards: ReadonlySet<string>): void {
    for (const p of this.players.players.values()) {
      if (p.roverLaunched) continue;
      const f = this.flights.find((x) => x.ownerId === p.id && x.kind === 'marsrover');
      const sent = !!f && p.roverLiftoffAt === undefined;
      if (sent) p.roverLiftoffAt = f.launchAt;
      // (done: one got there)
      const had = sent || yards.has(p.id) || this.hasDone(p.id, 'marsrover') || !!this.mars?.hasRover(p.id);
      if (!had) continue;
      p.roverLaunched = true;
      refreshMilestoneStats(p);
      this.players.dirty = true;
    }
  }

  /** News of flight `f` for its mayor (`title`: as a push notification too), and for everyone else. */
  private own(f: FlightRec, title: string | null, msg: string, kind: 'info' | 'success' | 'error' = 'success', big = true): void {
    this.hooks.toast({ playerId: f.ownerId!, kind, big, msg, ...flightNews(f), ...(title ? { push: { title, flight: f.id } } : {}) });
  }
  private all(f: FlightRec, msg: string): void {
    this.hooks.toast({ playerId: '*', except: f.ownerId!, kind: 'info', msg, ...flightNews(f) });
  }

  /** One more launch of mayor `id`'s for failChance, once it's seen how it went (at liftoff, the chance would tell). */
  private tried(id: string, n = 1): void {
    this.tries.set(id, (this.tries.get(id) ?? 0) + n);
  }
  /** A Moon base lander of mayor `id`'s from the Earth has reached the Moon (moonbases.ts): a launch like any. */
  landerThere(id: string): void {
    this.tried(id);
    this.save();
    this.hooks.changedFor(id);
  }
  /** At the start: the landers that had reached the Moon before they counted (`past`, by mayor), once. */
  countOldLanders(past: ReadonlyMap<string, number>): void {
    if (this.landersIn) return;
    this.landersIn = true;
    for (const [id, n] of past) this.tried(id, n);
    if (past.size) this.save();
  }
  /** Flight `f`'s rocket failed on its climb (the crew safe): it's gone. */
  private failed(f: FlightRec, _now: number): void {
    this.tried(f.ownerId!);
    this.save();
    this.hooks.changedFor(f.ownerId!);
    if (f.kind === 'marscargo' || f.kind === 'marscrew') this.mars?.base.cargoGone(f.ownerId!, f.id);
    log(`${this.cityOf(f.ownerId!)}'s ${missionLower(f.kind)} failed on its climb`);
    this.own(
      f,
      copy.launchEvents.failed.launchFailed,
      f.kind === 'venus' ? copy.launchEvents.failed.yourVenusShip : copy.launchEvents.failed.yourSRocketFailedOn(missionLower(f.kind)),
      'error',
    );
    this.all(f, copy.launchEvents.failed.sRocketFailedOnIts(this.cityOf(f.ownerId!)));
  }

  /** Flight `f` is in orbit (or at its planet): it made it. */
  private arrived(f: FlightRec): void {
    if (homeward(f)) {
      this.store.drop(f);
      return this.ended(f);
    }
    const m = MISSIONS[f.kind];
    const id = f.ownerId!;
    this.tried(id);
    // (a probe flown again takes over from its city's last one there: one at work at each planet)
    if (m.satellite && m.repeatable) this.store.dropWhere((x) => x !== f && x.ownerId === id && x.kind === f.kind && !!x.arrived);
    if (f.kind === 'mars') {
      // at work in Mars orbit (its city found Mars before it could fly; a probe from before that rule finds it now)
      const sci = this.succeeded(id, 'mars');
      this.own(f, copy.launchEvents.arrived.yourProbeAtMars, copy.launchEvents.arrived.yourProbeReachedMarsAnd(m.emoji, sci));
      if (!this.hooks.discover?.(id, 'mars')) this.all(f, copy.launchEvents.arrived.sProbeReachedMars(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'venusprobe') {
      const sci = this.succeeded(id, 'venusprobe');
      this.own(f, copy.launchEvents.arrived.yourProbeAtVenus, copy.launchEvents.arrived.yourProbeReachedVenusAnd(m.emoji, sci));
      this.all(f, copy.launchEvents.arrived.sProbeReachedVenus(m.emoji, this.cityOf(id)));
    } else if (m.researchOnly && isPlanetKind(f.kind)) {
      const body = bodyInText(planetOf(f.kind)),
        sci = this.succeeded(id, f.kind);
      this.own(f, copy.launchEvents.arrived.yourProbeAt(body), copy.launchEvents.arrived.yourProbeReachedAnd(m.emoji, body, sci));
      this.all(f, copy.launchEvents.arrived.sProbeReached(m.emoji, this.cityOf(id), body));
    } else if (f.kind === 'venus') {
      this.succeeded(id, 'venus');
      this.venus?.shipThere(id);
      this.own(f, copy.venusMissions.news.shipTitle, copy.venusMissions.news.ship(m.emoji));
      this.all(f, copy.venusMissions.news.sShip(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'sunprobe') {
      // (in place: storms heard at the flare, and the ground station unlocked: sunwatch.ts)
      const sci = this.succeeded(id, 'sunprobe');
      const o = this.players.players.get(id);
      if (o) {
        o.sunWatch = true;
        this.players.dirty = true;
        this.hooks.cityChanged?.(o);
      }
      this.own(f, copy.launchEvents.arrived.sunProbeInPlace, copy.launchEvents.arrived.yourSunProbeInPlace(m.emoji, sci));
      this.all(f, copy.launchEvents.arrived.sSunProbeInPlace(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'marscargo') {
      // (in orbit, till its mayor picks where it lands; with its own pad, coming down on it: marsbase.ts arrived)
      this.succeeded(id, 'marscargo');
      const pad = !!this.mars?.base.arrived(id, f.id);
      this.own(f, copy.marsBase.news.orbitTitle, (pad ? copy.marsBase.news.padLanding : copy.marsBase.news.orbit)(m.emoji));
      this.all(f, copy.marsBase.news.sOrbit(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'marscrew') {
      this.succeeded(id, 'marscrew');
      const pad = !!this.mars?.base.arrived(id, f.id);
      this.own(f, copy.marsBase.news.crewOrbitTitle, (pad ? copy.marsBase.news.crewPadLanding : copy.marsBase.news.crewOrbit)(m.emoji));
      this.all(f, copy.marsBase.news.sCrewOrbit(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'marsrover') {
      // (in orbit, till its mayor picks where it lands: marsrovers.ts)
      this.succeeded(id, 'marsrover');
      this.own(f, copy.marsRover.news.orbitTitle, copy.marsRover.news.orbit(m.emoji));
      this.all(f, copy.marsRover.news.sOrbit(m.emoji, this.cityOf(id)));
    } else if (f.kind === 'asteroid') {
      // (it hits the rock: nothing of it is left)
      this.store.drop(f);
      const o = this.players.players.get(id),
        r = o && this.asteroids?.struck(o, f.arriveAt, f.rock);
      if (r) {
        const N = copy.asteroid.news,
          sci = this.succeeded(id, 'asteroid');
        this.own(f, N.hitTitle, N.yourHit(r.hits, r.need, sci));
        this.all(f, N.sHit(this.cityOf(id), r.hits, r.need));
        this.asteroids!.missNews();
      } else this.own(f, null, copy.asteroid.news.late, 'info', false);
    } else if (f.kind === 'probe') {
      const sci = this.succeeded(id, 'probe');
      this.own(f, copy.launchEvents.arrived.probeInOrbit, copy.launchEvents.arrived.yourProbeInOrbitAnd(this.afterProbe(), sci));
      this.all(f, copy.launchEvents.arrived.sProbeInOrbit(this.cityOf(id)));
    } else if (m.satellite) {
      const sci = this.succeeded(id, f.kind);
      this.own(f, copy.launchEvents.arrived.inOrbit(m.name), copy.launchEvents.arrived.yourInOrbit(m.emoji, missionLower(f.kind), m.does, sci));
      this.all(f, copy.launchEvents.arrived.sInOrbit(m.emoji, this.cityOf(id), missionLower(f.kind)));
    } else if (f.kind === 'crewed') {
      this.own(f, copy.launchEvents.arrived.crewInOrbit, copy.launchEvents.arrived.yourAstronautsInOrbit, 'success', false);
      this.all(f, copy.launchEvents.arrived.sAstronautsInOrbit(this.cityOf(id)));
    }
    this.save();
  }

  /** Flight `f`'s stay is over: the probe re-enters and burns up (its flight ends with it), crew head for home. */
  private left(f: FlightRec): void {
    if (f.kind !== 'probe') return;
    this.store.drop(f);
    this.hooks.changedFor(f.ownerId!);
    this.own(f, null, copy.launchEvents.left.yourProbeReEnteredAtmosphere, 'info', false);
  }

  /** Crew flight `f` splashes down: they're home. */
  private ended(f: FlightRec): void {
    const id = f.ownerId;
    if (id) this.hooks.changedFor(id);
    const home = homeward(f),
      first = !home && !!id && !this.hasDone(id, f.kind);
    const sci = home || !id ? '' : this.succeeded(id, f.kind);
    this.save();
    const at = splashOf(f);
    if (at) {
      const o = (id && this.players.players.get(id)) || f.city;
      this.site?.splashes?.add({
        id: f.id,
        ownerId: id,
        cityName: o?.cityName ?? '',
        color: o?.color ?? '#ffffff',
        x: at.x,
        y: at.y,
        at: f.endAt ?? f.arriveAt,
      });
    }
    this.hooks.changed();
    if (!id) return; // (its city is gone: no one to tell)
    const toast = (msg: string, mine: boolean): void =>
      this.hooks.toast({
        playerId: mine ? id : '*',
        ...(mine ? { big: true, push: { title: copy.launchEvents.ended.splashdown, flight: f.id, ...(at ? { url: mapLink(at) } : {}) } } : { except: id }),
        kind: mine ? 'success' : 'info',
        msg,
        ...flightNews(f),
      });
    // (a crew home from Mars; an empty lander: no news)
    if (home) return void (f.crew && toast(copy.marsBase.news.home(f.crew), true));
    // (what the first crew opens, said once)
    toast(copy.launchEvents.ended.splashdownYourAstronautsHome(first ? ` ${this.afterCrewed()}` : '', sci), true);
    toast(copy.launchEvents.ended.sAstronautsSplashedDown(this.cityOf(id)), false);
  }

  /** What the probe opens, for its news: crewed flight, and the satellites the world has the research for. */
  private afterProbe(): string {
    const sats = (['weather', 'comms'] as const).filter((k) => !this.waitsFor(k));
    const waiting = (['weather', 'comms'] as const).filter((k) => this.waitsFor(k));
    if (!waiting.length) return copy.launchEvents.afterProbe.crewedFlightAndSatellitesUnlocked;
    const open = [copy.launchEvents.afterProbe.crewedFlight, ...sats.map((k) => copy.launchEvents.afterProbe.the(missionLower(k)))];
    const wait = waiting.map((k, i) => (i ? copy.launchEvents.afterProbe.the : copy.launchEvents.afterProbe.theFirst)(missionLower(k)));
    return copy.launchEvents.afterProbe.unlockedAtYourSpaceport(open, wait);
  }

  /** What crewed orbit opens, for its news: the Moon base landers, or that they wait for research. */
  private afterCrewed(): string {
    const tech = this.waitsFor('lander');
    return tech ? copy.launchEvents.afterCrewed.landersBuildMoonBaseWait(tech) : copy.launchEvents.afterCrewed.youCanNowLaunchLanders;
  }

  /** Mayor `id`'s lander touched down on the Moon (moonbases.ts): true the first time, their city's first Moon
   *  landing, which adds FIRST_LANDING_SCIENCE (missions.ts). */
  landed(id: string): boolean {
    if (this.hasDone(id, 'lander')) return false;
    this.markDone(id, 'lander');
    this.save();
    return true;
  }

  /** Mayor `id`'s mission `kind` made it: done, and the first time (a repeatable one's, every time, less each time), its science
   *  into the world's research, credited to them (a satellite that replaces one lost adds none). Returns the news of it for
   *  their toast (" +6,000 ..."). */
  private succeeded(id: string, kind: MissionKind): string {
    const n = this.nextScience(id, kind);
    this.flown.set(id, { ...this.flown.get(id), [kind]: this.timesFlown(id, kind) + 1 });
    this.markDone(id, kind);
    if (n <= 0) return '';
    this.hooks.science(id, n);
    return ` ${scienceNews(n)}.`;
  }
  private markDone(id: string, kind: MissionKind): void {
    let s = this.done.get(id);
    if (!s) this.done.set(id, (s = new Set()));
    s.add(kind);
    this.hooks.changedFor(id);
  }
  /** Communications satellite `f`'s place in the geostationary ring: over its spaceport's longitude, unless another
   *  is too near there (geoSlot). Needs its pad and the Earth's width; without them it is drawn over its pad. */
  private placeInRing(f: FlightRec): void {
    const w = this.site?.earthWidth?.();
    const pad = padOf(f);
    if (!pad || !w) return;
    const taken = this.flights.filter((x) => x !== f && x.kind === 'comms' && x.slot !== undefined).map((x) => x.slot!);
    f.slot = geoSlot(((pad.x + 0.5) / w) * 360 - 180, taken);
  }
  /** Communications satellites from before their places were picked (Dec 14), in the order they went up. */
  placeOldInRing(): void {
    let any = false;
    for (const f of [...this.flights].sort((a, b) => a.launchAt - b.launchAt))
      if (f.kind === 'comms' && f.slot === undefined) {
        this.placeInRing(f);
        any ||= f.slot !== undefined;
      }
    if (any) {
      this.store.save();
      this.hooks.changed();
    }
  }
  private drop(f: FlightRec): void {
    this.store.drop(f);
    this.hooks.changedFor(f.ownerId!);
  }

  /** The day's debris rolls and any solar storm due. True when a satellite was lost. */
  private hazards(now: number): boolean {
    let lost = false;
    if (!this.rolledAt || now - this.rolledAt > CATCH_UP_DAYS * DAY) this.rolledAt = now;
    const atWork = (): FlightRec[] => this.flights.filter((x) => x.arrived && MISSIONS[x.kind].satellite);
    while (now - this.rolledAt >= DAY) {
      this.rolledAt += DAY;
      for (const s of atWork().filter((x) => MISSIONS[x.kind].earthOrbit))
        if (this.rand() < DEBRIS_PER_DAY) {
          this.lose(s, 'debris');
          lost = true;
        }
    }
    // a solar storm at the Earth, once at its start (one that was over while the server was down: none)
    const starts = this.flares().flatMap((f) =>
      f.hits.filter((h) => h.world === 'earth' && h.start <= now && now < h.end && h.start > this.stormRolled).map((h) => h.start),
    );
    if (starts.length) {
      this.stormRolled = Math.max(...starts);
      const at = atWork().filter((x) => MISSIONS[x.kind].stormLoss > 0); // (the probes at other worlds are out of its way)
      log(`A solar storm: ${at.length} satellite(s) at risk`);
      // (news as a disaster's, for the mayors not on the Moon: those on it hear of it from their base, moonbases.ts)
      this.hooks.toast({ playerId: '*', kind: 'error', big: true, moon: false, msg: copy.disasterEvents.solarStorm.earth });
      for (const s of at) {
        const watched = !!s.ownerId && this.working(s.ownerId, 'sunprobe');
        if (this.rand() < MISSIONS[s.kind].stormLoss * (watched ? STORM_LOSS_WATCHED : 1)) {
          this.lose(s, 'storm');
          lost = true;
        }
      }
      this.save();
    }
    return lost;
  }

  private cityOf(id: string | null): string {
    const o = id ? this.players.players.get(id) : undefined;
    return o?.cityName || copy.launchEvents.cityOf.mayorSCity(o?.name);
  }

  /** A space hazard destroys a satellite: its slot is free for a new one. */
  private lose(s: FlightRec, by: 'debris' | 'storm'): void {
    this.drop(s);
    const name = missionLower(s.kind);
    log(`${lossNews[by]} ${this.cityOf(s.ownerId)}'s ${name}`);
    this.own(s, copy.launchEvents.lose.lost(MISSIONS[s.kind].name), copy.launchEvents.lose.yourLaunchNewOneFrom(lossNews[by], name), 'error');
    this.all(s, `${lossNews[by]} ${this.cityOf(s.ownerId)}'s ${name}`);
  }

  /** p's city is gone: its flights and its missions with it. */
  cityEnded(p: PlayerRecord): void {
    // (a crew flying home goes on, its city gone, as the Moon's do)
    const gone = this.store.dropWhere((s) => s.kind !== 'lander' && s.ownerId === p.id && !homeward(s));
    for (const f of this.flights)
      if (f.ownerId === p.id && f.kind !== 'lander') {
        f.city = { cityName: p.cityName, mayor: p.name, color: p.color };
        f.ownerId = null;
      }
    this.store.save();
    const had = [this.done, this.tries, this.flown].map((m) => m.delete(p.id)).some(Boolean);
    this.venus?.cityEnded(p.id); // (last: they aren't told of the landers any more)
    this.mars?.cityEnded(p.id);
    if (!gone && !had) return;
    this.save();
    this.hooks.changed();
  }

  /** Every flight of this module's under way, and every satellite at work. */
  list(): FlightInfo[] {
    return this.flights.map((f) => this.store.info(f));
  }

  /** devFresh: p's city goes on, but as if it had never launched anything (a test server's cities): its flights, bases
   *  and rover gone, and the milestones they gave. What it found with its observatory stays. */
  devFresh(p: PlayerRecord): void {
    this.cityEnded(p);
    this.store.dropWhere((f) => f.ownerId === p.id);
    this.store.devNoWait(p.id);
    for (const k of ['moonBase', 'marsBase', 'marsSteps', 'helium3', 'sunWatch', 'asteroidHit', 'roverLiftoffAt', 'roverLaunched', 'marsDone'] as const)
      delete p[k];
    p.unlockOrder = p.unlockOrder?.filter((id) => !/^(moonbase|marsbase|marspower|marsfuel|marsreturnfuel|marsrover_launched)$/.test(id));
    refreshMilestoneStats(p);
    this.players.dirty = true;
    this.save();
    this.hooks.changed();
  }

  /** devSpace: p has flown these missions (tests, and a test server's cities). */
  devDone(p: PlayerRecord, kinds: MissionKind[]): void {
    for (const k of kinds) {
      // (a Venus ship: in orbit there, full; a probe at work there, as after its flight)
      if ((k === 'venus' || k === 'venusprobe' || k === 'sunprobe') && !this.flights.some((f) => f.kind === k && f.ownerId === p.id && f.arrived)) {
        const at = this.now() - 60_000;
        this.store.dropWhere((f) => f.kind === k && f.ownerId === p.id);
        this.store.add({
          id: crypto.randomUUID(),
          kind: k,
          ownerId: p.id,
          ...tripOf(k),
          launchAt: at - 60_000,
          arriveAt: at,
          leaveAt: null,
          endAt: null,
          arrived: true,
        });
        this.hooks.changed();
      }
      if (k === 'venus') this.venus?.shipThere(p.id);
      if (k === 'sunprobe') {
        p.sunWatch = true;
        this.players.dirty = true;
        this.hooks.cityChanged?.(p);
      }
      // (a Mars rover: in orbit there, waiting for its landing spot)
      if (k === 'marsrover' && !this.mars?.hasRover(p.id) && !this.flights.some((f) => f.kind === k && f.ownerId === p.id && f.arrived)) {
        const at = this.now() - 60_000;
        this.store.dropWhere((f) => f.kind === k && f.ownerId === p.id);
        this.store.add({
          id: crypto.randomUUID(),
          kind: k,
          ownerId: p.id,
          ...tripOf(k),
          launchAt: at - 60_000,
          arriveAt: at,
          leaveAt: null,
          endAt: null,
          arrived: true,
        });
        this.hooks.changed();
      }
      // (as if it lifted off long ago: the rover milestone comes with the next tick)
      if (k === 'marsrover') p.roverLiftoffAt ??= this.now() - YARD_AFTER_LAUNCH_MS;
      this.markDone(p.id, k);
    }
    this.save();
  }

  /** devBase: a cargo rocket with `cargo`, or a crew rocket with `crew` aboard, in Mars orbit now as if flown (no
   *  spaceport, nothing paid, no lock checked), waiting for its landing spot. Whether it is. */
  devMarsOrbit(p: PlayerRecord, kind: 'marscargo' | 'marscrew', cargo: Manifest, crew = 0, arriveIn = 0): boolean {
    if (!this.mars?.baseSite(p.id)) return false;
    // (arriveIn ms: still on its way, getting there then as a flown one does: its pad, if it took one, by itself)
    const at = this.now() + (arriveIn > 0 ? arriveIn : -60_000);
    const f: FlightRec = {
      id: crypto.randomUUID(),
      kind,
      ownerId: p.id,
      ...tripOf(kind),
      launchAt: at - 30 * 86_400_000,
      arriveAt: at,
      leaveAt: null,
      endAt: null,
      arrived: arriveIn <= 0,
    };
    if (kind === 'marscrew') f.crew = crew;
    this.store.add(f);
    this.mars.base.launched(p, f.id, cargo, at, kind === 'marscrew' ? { n: crew, trip: 30 * 86_400_000 } : undefined);
    this.markDone(p.id, 'marscargo');
    if (kind === 'marscrew') this.markDone(p.id, 'marscrew');
    this.save();
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return true;
  }

  /** devReset: none. */
  reset(): void {
    this.store.dropWhere((f) => f.kind !== 'lander');
    this.done.clear();
    this.tries.clear();
    this.flown.clear();
    this.rolledAt = this.stormRolled = 0;
    fs.rmSync(this.file, { force: true });
  }
}

/** "a probe", "an Io probe", "a Uranus probe", and no article for a plural ("Venus landers") */
const a = (name: string): string => (name.endsWith('s') ? name : `${/^(?!eu|ura)[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`);

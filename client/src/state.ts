// The game's state, shared by net, renderer, input and ui: the mayor, their city and base, the date, the research, the
// flights, the same whichever world is on the screen. What only that world's map has is in `here` (worldview.ts).
import type {
  ClaimInfo,
  AsteroidInfo,
  FlareInfo,
  GameTime,
  LeaderboardEntry,
  MonumentEntry,
  PlayerPublic,
  PlayerStats,
  Presence,
  ToolId,
  WorldId,
} from '@globalcity/shared';
import {
  ABANDON_IDLE_DAYS,
  ABANDON_FREE_DAYS,
  chunkKey,
  parseChunkKey,
  STARTING_FUNDS,
  START_YEAR,
  WORLD_IDS,
  copy,
  groundLegAt,
  homeward,
} from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import { WorldView } from './worldview.ts';
import { WORLD_DEFS } from './worlddefs.ts';
import type { FarmModel } from './farm.ts';
import { ServerClock } from './serverclock.ts';
import {
  awaitingSite,
  isMissionKind,
  type ScienceInfo,
  type MoonBaseInfo,
  type MyMoonBase,
  type SpaceProgram,
  type FlightInfo,
  type SplashInfo,
  type BurstInfo,
  type PadWait,
  type MyVenus,
  landerJobNow,
  type LanderJobId,
  type VenusCityInfo,
  type VenusLanderInfo,
  type VenusRecord,
  type YardBoard,
  type YardInfo,
  type RoverProgram,
  type MarsRoverInfo,
  type MarsBaseInfo,
  type MyMarsBase,
  type MarsShield,
  type MarsCityInfo,
  type MarsSite,
  type MarsWreck,
  type MyMarsRover,
  applyMarsMapDelta,
  applyMyMarsDelta,
  type MarsMapDelta,
  type MyMarsDelta,
} from '@globalcity/shared';

export type StateEvents = {
  me: PlayerPublic | null;
  /** my city name changed (from a claim update or a rename); cheaper than 'me' which rebuilds chunk canvases */
  city: string;
  /** the worlds the server has (from the welcome) */
  worlds: readonly WorldId[];
  stats: PlayerStats | null;
  /** another world is on the screen (`here`), its claims in */
  world: WorldView;
  /** the claims on the world on the screen changed */
  claims: void;
  time: void;
  connection: boolean;
  tool: ToolId;
  leaderboard: void;
  presence: void;
  /** the world's shared research changed */
  science: void;
  /** the Moon bases, the landers on their way, or my own base changed (lunar.ts) */
  moon: void;
  /** what goes on on Venus, or my own work there, changed (venuslander.ts) */
  venus: void;
  /** a solar flare flashed, or one is over (flares.ts) */
  flares: void;
  /** an asteroid was found, a rocket hit it, or it is over (asteroid.ts) */
  asteroid: void;
  /** my rover test yard's solved levels came (roveryard.ts) */
  roverYard: void;
  /** a yard level's leaderboard, or my ranks on them, came */
  roverBoard: void;
  /** my stored rover programs came (roversandbox.ts) */
  roverPrograms: void;
  /** the rovers on Mars, or my own, changed (marsrover.ts) */
  mars: void;
  /** every city's rover on Mars came (the Mars stats) */
  marsStats: void;
  /** my farm changed, a day went by on it, or I went to or from it (farm.ts) */
  farm: void;
  /** my city's offers for farms changed */
  farmOffers: void;
};

export interface LeaderboardMe {
  rank: number;
  population: number;
}

/** Days of inactivity after which a claim gets the subtle "idle" suffix. */
export const IDLE_HINT_DAYS = 7;

export type ClaimIdle = 'active' | 'idle' | 'abandoned';

/** Old servers omit these fields; treat them as "no city name / seen today". */
export function claimCity(c: ClaimInfo): string {
  return c.cityName ?? '';
}
export function claimIdleDays(c: ClaimInfo): number {
  return Math.max(0, Math.floor(c.idleDays ?? 0));
}

/** The server's releaseIdleCities setting: off, idle cities are never released, so none is shown idle or abandoned. */
let releaseIdleCities = true;
export function setReleaseIdleCities(on: boolean): void {
  releaseIdleCities = on;
}

export function claimIdleState(c: ClaimInfo): ClaimIdle {
  if (c.monument) return 'active'; // monuments are never abandoned
  if (!releaseIdleCities) return 'active'; // nobody's city is going anywhere
  const d = claimIdleDays(c);
  if (d >= ABANDON_IDLE_DAYS) return 'abandoned';
  if (d >= IDLE_HINT_DAYS) return 'idle';
  return 'active';
}

/** Short label: the city name if the mayor has one, else the mayor. */
export function claimShortLabel(c: ClaimInfo): string {
  if (c.farm) return copy.farm.label(c.ownerName);
  return claimCity(c) || c.ownerName;
}

/** Full label for the tile view: "Tilburg — Evert (you) (abandoned, up for grabs in 19 days)". */
export function claimLabel(c: ClaimInfo, own: boolean): string {
  if (c.farm) return copy.farm.label(c.ownerName);
  const city = claimCity(c);
  let s = city ? `${city} — ${c.ownerName}` : c.ownerName;
  if (own) s += copy.state.claimLabel.you;
  if (c.monument) s += copy.state.claimLabel.monument;
  const idle = claimIdleState(c);
  if (idle === 'abandoned') s += copy.state.claimLabel.abandonedUpForGrabsIn(Math.max(0, ABANDON_FREE_DAYS - claimIdleDays(c)));
  else if (idle === 'idle') s += copy.state.claimLabel.idleD(claimIdleDays(c));
  return s;
}

export class AppState extends Emitter<StateEvents> {
  me: PlayerPublic | null = null;
  stats: PlayerStats | null = null;
  /** the world on the screen */
  here: WorldView;
  time: GameTime = { year: START_YEAR, month: 0 };
  online = 0;
  /** every world the server has, the Earth first (the welcome's; an old server's: the Earth alone): only these can be
   *  shown (?world=...) */
  worlds: readonly WorldId[] = ['earth'];
  connected = false;
  tool: ToolId = 'query';
  /** last top list from the server (kept so the panel opens instantly) */
  leaderboard: LeaderboardEntry[] = [];
  leaderboardMe: LeaderboardMe | null = null;
  /** retired cities, largest first (null: the server doesn't send them) */
  monuments: MonumentEntry[] | null = null;
  leaderboardAt = 0; // performance.now() of the last update, 0 = never

  /** my farm (null: none; undefined: not heard), and am I playing it now (the map kept to its land: farmui.ts) */
  farm: FarmModel | null | undefined = undefined;
  farming = false;
  setFarm(f: FarmModel | null): void {
    this.farm = f;
    if (!f) this.farming = false;
    this.emit('farm', undefined);
  }
  /** my city's offers for farms */
  farmOffers: { cx: number; cy: number; price: number }[] = [];
  setFarmOffers(list: AppState['farmOffers']): void {
    this.farmOffers = list;
    this.emit('farmOffers', undefined);
  }

  /** what there is to build with: my city's, or my farm's while I play that */
  get funds(): number {
    if (this.farming && this.farm) return this.farm.farm.s.money;
    return this.stats?.funds ?? STARTING_FUNDS;
  }
  get cityName(): string {
    return this.me?.cityName ?? '';
  }
  /** How many plots my city has (0: I have no city). */
  get cityPlots(): number {
    return this.stats?.chunks ?? 0;
  }
  get hasCity(): boolean {
    return this.cityPlots > 0;
  }

  constructor(world: WorldId = 'earth') {
    super();
    this.here = new WorldView(world, this);
  }

  /** Another world on the screen, with the claims on it: everything of the last one's map goes. */
  lookAt(world: WorldId, claims: ClaimInfo[]): void {
    this.here = new WorldView(world, this);
    for (const c of claims) this.here.claims.set(chunkKey(c.cx, c.cy), c);
    this.emit('world', this.here);
    this.replaceClaims(claims);
    this.setPresence([]);
  }

  setMe(me: PlayerPublic | null): void {
    this.me = me ? { ...me, cityName: me.cityName ?? '' } : null;
    this.emit('me', this.me);
    if (this.me) this.syncCityFromClaims();
  }
  /** Rename my city locally (the server confirms through the next claims update). */
  setCityName(name: string): void {
    if (!this.me || this.me.cityName === name) return;
    this.me = { ...this.me, cityName: name };
    this.emit('city', name);
  }
  /** the world's shared research (science.ts), from the server every half minute */
  science: ScienceInfo | null = null;
  setScience(s: ScienceInfo): void {
    this.science = s;
    this.emit('science', undefined);
  }
  setStats(stats: PlayerStats): void {
    this.stats = stats;
    this.emit('stats', stats);
  }
  setTime(time: GameTime, online: number): void {
    this.time = time;
    this.online = online;
    this.emit('time', undefined);
  }
  setWorlds(worlds: readonly WorldId[]): void {
    this.worlds = worlds;
    this.emit('worlds', worlds);
  }
  setConnected(v: boolean): void {
    if (this.connected !== v) {
      this.connected = v;
      this.emit('connection', v);
    }
  }
  /** every Moon base, with the server's clock offset (server - local, ms) */
  moonBases: MoonBaseInfo[] = [];
  /** my city's own base (null: none yet; undefined: not heard), and why I can't launch now (null: I can) */
  myMoonBase: MyMoonBase | null | undefined = undefined;
  cantLaunch: string | null = null;
  /** why I can't launch a rescue to another city's Moon base now (null: I can) */
  cantRescue: string | null = null;
  /** my city's missions: done, and why each can't launch now (null till heard) */
  space: SpaceProgram | null = null;
  /** every flight under way, the Moon base landers' too, and every satellite at work (missions.ts) */
  flights: FlightInfo[] = [];
  /** capsules floating at sea after their splashdown (splash.ts) */
  splashdowns: SplashInfo[] = [];
  /** rockets just lost on their climb, their pieces falling (burst.ts) */
  bursts: BurstInfo[] = [];
  /** the spaceports waiting for their next rocket, by mayor (some may have it by now: rocketWait) */
  pads = new Map<string, PadWait>();
  /** the server's clock as heard (serverclock.ts) */
  private readonly clock = new ServerClock();
  /** The server's clock less this page's (ms), eased: Date.now() + it is the server's time now. */
  get serverOffset(): number {
    return this.clock.offset();
  }
  /** solar flares that have flashed and still show (flares.ts), and the server's clock less ours as they came */
  flares: FlareInfo[] = [];
  flaresOffset = 0;
  setFlares(list: FlareInfo[], now: number): void {
    this.flares = list;
    this.flaresOffset = now - Date.now();
    this.emit('flares', undefined);
  }
  /** the asteroid on its way to a city, or just over (asteroid.ts), and the server's clock less ours as it came */
  asteroid: AsteroidInfo | null = null;
  asteroidOffset = 0;
  /** those that went by, on their way out of the solar system */
  asteroidsLeaving: readonly AsteroidInfo[] = [];
  setAsteroid(a: AsteroidInfo | null, now: number, leaving: readonly AsteroidInfo[] = []): void {
    this.asteroid = a;
    this.asteroidsLeaving = leaving;
    this.asteroidOffset = now - Date.now();
    this.emit('asteroid', undefined);
  }
  /** Has my city's lander reached the Moon: landed at its base, or in lunar orbit waiting for me to pick a plot?
   *  (Till then the Moon is only seen from space.) */
  moonReached(): boolean {
    const b = this.myMoonBase;
    if (!b) return false;
    return b.cx !== null || (!!b.inFlight[0] && awaitingSite(b.inFlight[0], Date.now() + this.serverOffset));
  }
  /** Is world `w`'s flat map open to me? The Earth's is; any other's once something of my city's has landed there (the
   *  Moon's: once my lander has reached it; Venus': once its first ship is in orbit). Till then there is its globe only, with what is on its way to it. */
  canLookAt(w: WorldId = this.here.world): boolean {
    const { home } = WORLD_DEFS[w];
    return home === 'city' || (home === 'base' ? this.moonReached() : this.landedOn(w));
  }
  private landedOn(w: WorldId): boolean {
    if (w === 'venus') return !!this.myVenus?.open;
    if (w === 'mars' && this.myMars && this.myMars.stage !== 'flying') return true;
    const now = Date.now() + this.serverOffset,
      id = this.me?.id;
    return this.flights.some((f) => {
      if (f.ownerId !== id) return false;
      const leg = groundLegAt(f, now);
      return leg?.way === 'down' && leg.world === w && now >= leg.to;
    });
  }
  /** What I have on the world on the screen isn't known yet (my base: asked for as we get there; else the flights). */
  get homeUnheard(): boolean {
    const { home } = this.here.def;
    return (
      !!this.me &&
      home !== 'city' &&
      (home === 'base'
        ? this.myMoonBase === undefined
        : this.here.world === 'venus'
          ? this.myVenus === undefined
          : this.here.world === 'mars'
            ? this.myMars === undefined && !this.flightsHeard
            : !this.flightsHeard)
    );
  }
  private flightsHeard = false;
  /** my city's work on Venus (null: it isn't told of it; undefined: not heard), and its landers' records as far as asked */
  myVenus: MyVenus | null | undefined = undefined;
  readonly venusRecords = new Map<number, VenusRecord>();
  /** every city's landers on Venus and how many more there were (by square), what each city has done there, and where it
   *  smokes, while its map is watched */
  venusLanders: VenusLanderInfo[] = [];
  readonly venusOlder = new Map<number, number>();
  venusCities: VenusCityInfo[] = [];
  venusSmoke: { x: number; y: number } | null = null;
  setVenus(landers: VenusLanderInfo[], older: [number, number][], cities: VenusCityInfo[], smoke: { x: number; y: number } | null, now: number): void {
    this.venusLanders = landers;
    this.venusOlder.clear();
    for (const [no, n] of older) this.venusOlder.set(no, n);
    this.venusCities = cities;
    this.venusSmoke = smoke;
    this.clock.heard(now);
    this.emit('venus', undefined);
  }
  /** Landers there that are new or changed, those only counted from now on, the counts, and what their city has done. */
  changeVenus(landers: VenusLanderInfo[], gone: number[], older: [number, number][], cities: VenusCityInfo[], now: number): void {
    const out = new Set([...gone, ...landers.map((l) => l.id)]);
    this.venusLanders = [...this.venusLanders.filter((l) => !out.has(l.id)), ...landers];
    for (const [no, n] of older) this.venusOlder.set(no, n);
    this.venusCities = [...this.venusCities.filter((c) => !cities.some((x) => x.ownerId === c.ownerId)), ...cities];
    this.clock.heard(now);
    this.emit('venus', undefined);
  }
  /** What my lander at work does now. */
  myVenusJob(): { id: number; job: LanderJobId | null } | null {
    const l = this.venusLanders.find((x) => x.ownerId === this.me?.id && x.end === undefined),
      r = l && this.venusRecords.get(l.n);
    return l && r ? { id: l.id, job: landerJobNow(r) } : null;
  }
  setMyVenus(mine: MyVenus | null): void {
    this.myVenus = mine;
    // (started over: none of them are there)
    for (const n of this.venusRecords.keys()) if (n > (mine?.records.at(-1)?.n ?? 0) + 1) this.venusRecords.delete(n);
    this.emit('venus', undefined);
  }
  /** my rover on Mars as the Earth sees it (null: none, nor one on its way; undefined: not heard) */
  myMars: MyMarsRover | null | undefined = undefined;
  /** every rover and wreck on Mars, while its map is watched */
  marsRovers: MarsRoverInfo[] = [];
  marsWrecks: MarsWreck[] = [];
  /** the landings' heat shields where they fell */
  marsShields: MarsShield[] = [];
  /** the versions of the Mars map and of my rover as last heard (their changes come from there: marsdelta.ts) */
  marsV = -1;
  myMarsV = -1;
  setMyMars(mine: MyMarsRover | null, now: number, v = -1): void {
    this.myMars = mine;
    this.myMarsV = v;
    this.clock.heard(now);
    this.emit('mars', undefined);
  }
  /** every city's base on Mars (modules, crates, cable, landers), while its map is watched */
  marsBases: MarsBaseInfo[] = [];
  /** the tiles cleared at the bases, everyone's: x, y pairs */
  marsCleared: number[] = [];
  setMarsBases(bases: MarsBaseInfo[], now: number, cleared: number[] = []): void {
    this.marsBases = bases;
    this.marsCleared = cleared;
    this.clock.heard(now);
    this.emit('mars', undefined);
  }
  /** my Mars base as the Earth sees it (null: none; undefined: not heard) */
  myBase: MyMarsBase | null | undefined = undefined;
  setMyBase(base: MyMarsBase | null, now: number): void {
    this.myBase = base;
    this.clock.heard(now);
    this.emit('mars', undefined);
  }
  /** the base machine my Mars panel watches, as its panel shows it (null: none or gone) */
  marsMachine: { id: string; mine: MyMarsRover | null } | null = null;
  setMarsMachine(id: string, mine: MyMarsRover | null, now: number): void {
    this.marsMachine = { id, mine };
    this.clock.heard(now);
    this.emit('mars', undefined);
  }
  /** every city's claimed base site on Mars, while its map is watched */
  marsSites: MarsSite[] = [];
  setMarsSites(sites: MarsSite[]): void {
    this.marsSites = sites;
    this.emit('mars', undefined);
  }
  /** every city with a rover on Mars or on its way, as last asked for (the Mars stats) */
  marsCities: MarsCityInfo[] = [];
  setMarsCities(cities: MarsCityInfo[]): void {
    this.marsCities = cities;
    this.emit('marsStats', undefined);
  }
  /** What changed of my rover; false: not from the version heard (ask for it all again). */
  changeMyMars(d: MyMarsDelta, now: number): boolean {
    const mine = this.myMars ? applyMyMarsDelta(this.myMars, this.myMarsV, d) : null;
    if (!mine) return false;
    this.setMyMars(mine, now, d.v);
    return true;
  }
  setMarsRovers(rovers: MarsRoverInfo[], wrecks: MarsWreck[], now: number, shields: MarsShield[] = [], v = -1): void {
    this.marsRovers = rovers;
    this.marsWrecks = wrecks;
    this.marsShields = shields;
    this.marsV = v;
    this.clock.heard(now);
    this.emit('mars', undefined);
  }
  /** What changed on the Mars map; false: not from the version heard (ask for the whole map again). */
  changeMarsRovers(d: MarsMapDelta, now: number): boolean {
    const m = applyMarsMapDelta({ v: this.marsV, rovers: this.marsRovers, wrecks: this.marsWrecks, shields: this.marsShields }, d);
    if (!m) return false;
    this.setMarsRovers(m.rovers, m.wrecks, now, m.shields, m.v);
    return true;
  }
  /** my rover test yard: the levels solved (null: not heard yet) */
  roverYard: YardInfo | null = null;
  setRoverYard(y: YardInfo): void {
    this.roverYard = y;
    this.emit('roverYard', undefined);
  }
  /** the yard's leaderboards heard, by level (null: refused, not solved by me) */
  roverBoards = new Map<number, YardBoard | null>();
  /** my best rank on each level I have solved */
  roverRanks: Record<number, number> = {};
  setRoverBoard(level: number, b: YardBoard | null): void {
    this.roverBoards.set(level, b);
    this.emit('roverBoard', undefined);
  }
  /** my stored rover programs (null: not heard yet) */
  roverPrograms: RoverProgram[] | null = null;
  setRoverPrograms(list: RoverProgram[]): void {
    this.roverPrograms = list;
    this.emit('roverPrograms', undefined);
  }
  setRoverRanks(r: Record<number, number>): void {
    this.roverRanks = r;
    this.emit('roverBoard', undefined);
  }
  setVenusRecord(r: VenusRecord): void {
    this.venusRecords.set(r.n, r);
    this.emit('venus', undefined);
  }
  /** My base, while its world is on the screen: the Moon's, or Mars' (the same engine: docs/base-engine.md). */
  get baseHere(): MyMoonBase | null {
    if (this.here.world === 'mars') return this.myBase ?? null;
    return (this.here.def.home === 'base' && this.myMoonBase) || null;
  }
  /** The people on the world on the screen: mine, everyone's, and in how many cities (on another world: bases with a crew;
   *  nobody lives on Venus). */
  populationHere(): { mine: number; total: number; places: number } {
    const w = this.here.world;
    if (w === 'earth') {
      const { total, cities } = this.here.population();
      return { mine: this.stats?.population ?? 0, total, places: cities };
    }
    const bases: readonly MoonBaseInfo[] = w === 'moon' ? this.moonBases : w === 'mars' ? this.marsBases : [];
    const lived = bases.filter((b) => b.cx !== null && b.crew > 0),
      me = this.me?.id,
      base = this.baseHere;
    return {
      mine: base?.life?.crew ?? base?.crew ?? lived.find((b) => !!me && b.ownerId === me)?.crew ?? 0,
      total: lived.reduce((t, b) => t + b.crew, 0),
      places: lived.length,
    };
  }
  /** My base its panels show: the one on the screen, else the Moon's. */
  get baseShown(): MyMoonBase | null | undefined {
    return this.here.world === 'mars' ? this.myBase : this.myMoonBase;
  }
  /** Space beyond the world on the screen: from the Earth, with an observatory in my city. */
  get spaceOpen(): boolean {
    return this.here.def.home !== 'city' || (this.stats?.built?.observatory ?? 0) > 0;
  }
  /** My city has a base standing on the Moon (my base once heard, else the public list). */
  /** The other cities' Moon bases whose crew waits for rescue, the one with the least time left first. */
  strandedBases(): (MoonBaseInfo & { stranded: NonNullable<MoonBaseInfo['stranded']> })[] {
    const now = Date.now() + this.serverOffset;
    return this.moonBases
      .flatMap((b) => (b.stranded && b.stranded.until > now && b.cx !== null && b.ownerId && b.ownerId !== this.me?.id ? [{ ...b, stranded: b.stranded }] : []))
      .sort((a, b) => a.stranded.until - b.stranded.until);
  }
  /** How many landers are on their way to base `b`. */
  landersTo(b: MoonBaseInfo): number {
    return this.flights.filter((f) => f.kind === 'lander' && !homeward(f) && f.cx === b.cx && f.cy === b.cy).length;
  }
  hasMoonBase(): boolean {
    if (this.myMoonBase) return this.myMoonBase.cx !== null;
    const id = this.me?.id;
    return !!id && this.moonBases.some((b) => b.ownerId === id && b.cx !== null);
  }
  /** The worlds my city can go to, in WORLD_IDS' order: the Earth, the Moon once my base stands there, any other once
   *  its map is open to me (canLookAt). The top bar's world switch (just the Earth and the Moon), else its menu. */
  openWorlds(): WorldId[] {
    return WORLD_IDS.filter((w) => this.worlds.includes(w) && (w === 'earth' || (w === 'moon' ? this.hasMoonBase() : this.canLookAt(w))));
  }
  /** My lander is in lunar orbit, waiting for me to pick its plot. */
  moonLanderWaiting(): boolean {
    const m = this.myMoonBase?.inFlight[0];
    return !!m && awaitingSite(m, Date.now() + this.serverOffset);
  }
  setMoonBases(
    bases: MoonBaseInfo[],
    flights: FlightInfo[],
    now: number,
    splashdowns: SplashInfo[] = [],
    pads: PadWait[] = [],
    bursts: BurstInfo[] = [],
  ): void {
    this.moonBases = bases;
    // (only the kinds this client knows)
    this.flights = flights.filter((f) => isMissionKind(f.kind));
    this.flightsHeard = true;
    this.splashdowns = splashdowns;
    this.bursts = bursts.filter((b) => isMissionKind(b.f.kind));
    this.pads = new Map(pads.map((p) => [p.ownerId, p]));
    this.clock.heard(now);
    this.emit('moon', undefined);
  }
  /** How long (ms) till the next rocket is on mayor `id`'s pad; 0: it's there. */
  rocketWait(id: string | undefined): number {
    const p = id ? this.pads.get(id) : undefined;
    return p ? Math.max(0, p.readyAt - (Date.now() + this.serverOffset)) : 0;
  }
  setMyMoonBase(base: MyMoonBase | null, cantLaunch: string | null, cantRescue: string | null, space: SpaceProgram | null, now: number): void {
    this.myMoonBase = base;
    this.cantLaunch = cantLaunch;
    this.cantRescue = cantRescue;
    this.space = space;
    this.clock.heard(now);
    this.emit('moon', undefined);
  }
  /** my dome being edited (its panel open): its glass is off, its rooms are in the toolbar */
  domeOpen: { x: number; y: number } | null = null;
  setDomeOpen(at: { x: number; y: number } | null): void {
    if (this.domeOpen?.x === at?.x && this.domeOpen?.y === at?.y) return;
    this.domeOpen = at;
    this.emit('tool', this.tool);
  }
  setTool(t: ToolId): void {
    if (this.tool !== t) {
      this.tool = t;
      this.emit('tool', t);
    }
  }
  setLeaderboard(entries: LeaderboardEntry[], me?: LeaderboardMe, monuments?: MonumentEntry[]): void {
    this.leaderboard = entries;
    this.leaderboardMe = me ?? null;
    this.monuments = monuments ?? null;
    this.leaderboardAt = performance.now();
    this.emit('leaderboard', undefined);
  }
  setPresence(players: Presence[], now = performance.now()): void {
    this.here.presence = players;
    this.here.presenceAt = now;
    this.emit('presence', undefined);
  }

  replaceClaims(list: ClaimInfo[]): void {
    this.here.claims.clear();
    this.mergeClaims(list);
  }
  /** Periodic 'claims' message: update pops/names of listed claims (and add unknown ones). */
  mergeClaims(list: ClaimInfo[]): void {
    for (const c of list) this.here.claims.set(chunkKey(c.cx, c.cy), c);
    this.syncCityFromClaims();
    this.emit('claims', undefined);
  }
  setClaim(c: ClaimInfo): void {
    this.mergeClaims([c]);
  }
  /** 'unclaim': a chunk was released. Returns the removed claim, if any. */
  removeClaim(cx: number, cy: number): ClaimInfo | undefined {
    const prev = this.here.claimAt(cx, cy);
    if (!prev) return undefined;
    this.here.claims.delete(chunkKey(cx, cy));
    this.emit('claims', undefined);
    return prev;
  }
  /** `me.cityName` follows the first of my city's claims that carries a name (the server names the city on the first
   *  claim); a Moon base's claim has the base's. */
  private syncCityFromClaims(): void {
    if (!this.me || this.here.def.home !== 'city') return;
    const city = this.here.myChunks().map(claimCity).find(Boolean);
    if (city) this.setCityName(city);
  }
}

export { parseChunkKey };

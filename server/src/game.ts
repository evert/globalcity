// The game (docs/one-simulation.md): its worlds' maps (worldmap.ts), the mayors, the simulation of their cities on the
// Earth, their Moon bases, launches and flights, the history, and the network layer. One calendar, one save.

import fs from 'node:fs';
import path from 'node:path';
import {
  BUDGET_YEARS_SENT,
  CHUNK,
  COMMS_INCOME_BONUS,
  MARS_STEPS,
  METEORITE,
  GOODS,
  STEEL_MILESTONE,
  SUSTAINED_MILESTONE,
  copy,
  scienceNews,
  treesComeDown,
  type FlareInfo,
  type FlareWorld,
  type WorldId,
} from '@globalcity/shared';
import { settings } from './settings.ts';
import type { WorldMap } from './worldmap.ts';
import { Players, grantMarsBase, grantMarsPeople, grantMarsSteel, grantMarsSustained, grantMarsStep } from './players.ts';
import { marsRewards } from './depots.ts';
import { Places } from './places.ts';
import { Sim, type SimOptions } from './sim.ts';
import { Net } from './net.ts';
import { History } from './history.ts';
import { GoodsMarket } from './market.ts';
import { PassengerTrains } from './passengers.ts';
import { MoonBases, type MoonBaseHooks } from './moonbases.ts';
import { cityOf } from './basecore.ts';
import { Farms } from './farms.ts';
import { Launches } from './launches.ts';
import { VenusMissions } from './venusmissions.ts';
import { MarsRovers, readMarsPlaces } from './marsrovers.ts';
import { SpaceFlights } from './spaceflights.ts';
import type { StormResult } from './admin.ts';
import { Asteroids } from './asteroids.ts';
import { Flares, stormsFrom } from './flares.ts';
import { moonReset } from './moonreset.ts';
import { buildingToPark } from './topark.ts';
import { missionNotice, type Notify } from './notify.ts';
import type { Weather } from './weather.ts';
import { config, resetConfig } from './config.ts';
import { log, warn } from './util.ts';

export interface GameOptions {
  /** every world there is a landscape for, the Earth first (a world made later: addMap) */
  maps: WorldMap[];
  /** the save (the Earth's map is in it too) */
  saveDir: string;
  clientDist: string;
  root: string;
  devHooks: boolean;
  weather: Weather;
  /** push notification sign-ups */
  notify: Notify;
}

export class Game {
  /** every world of the game, the Earth first */
  readonly maps = new Map<WorldId, WorldMap>();
  /** where the cities are */
  readonly earth: WorldMap;
  readonly net: Net;
  readonly history: History;
  // (new ones after a devReset)
  players: Players;
  sim: Sim;
  /** the Moon bases: built on the Moon, kept with the save */
  moonBases: MoonBases | null = null;
  /** the other missions: probe, satellites, the Mars probe, crewed orbit */
  launches: Launches | null = null;
  /** the cities' landers on Venus, and what goes on there */
  venus: VenusMissions | null = null;
  /** the cities' rovers on Mars */
  mars: MarsRovers | null = null;
  private venusTimer: NodeJS.Timeout | null = null;
  private marsTimer: NodeJS.Timeout | null = null;
  /** the goods market (docs/goods-market.md) */
  market: GoodsMarket | null = null;
  /** the passenger trains between Grand Centrals */
  passengers: PassengerTrains | null = null;
  /** the farms (docs/farms.md) */
  farms!: Farms;
  /** every flight, the landers' and the other missions' */
  flights: SpaceFlights | null = null;
  /** the Sun's active regions and their flares (docs/solar-storms.md) */
  readonly flares: Flares;
  /** the asteroid on its way to a city, if any (docs/asteroid.md) */
  readonly asteroids: Asteroids;
  private readonly places = new Places();
  private readonly simOptions: SimOptions;
  /** the parts of the save it booted from (the players, worlds built on): devReset refuses then */
  private readonly saved = new Set<WorldId>();
  private started = false;

  constructor(private readonly opts: GameOptions) {
    const { saveDir, devHooks, weather, notify } = opts;
    for (const m of opts.maps) this.maps.set(m.id, m);
    this.earth = opts.maps[0];
    const { world, dir, elevation, persist } = this.earth;
    this.places.load(path.join(dir, 'places.json'));
    this.players = persist.players = new Players(world, this.places);
    const hadState = persist.loadState();
    if (hadState) this.saved.add('earth');
    for (const m of this.maps.values()) if (m.savedChunks > 0) this.saved.add(m.id);
    const t = this.players.time;
    log(
      `${hadState ? `${this.players.players.size} players, ${this.players.claims.size} claims` : 'A fresh game'}; clock ${t.year}-${String(t.month + 1).padStart(2, '0')}`,
    );
    this.history = new History(path.join(saveDir, 'history.db'));
    this.flares = new Flares(path.join(saveDir, 'flares.json'));
    this.asteroids = new Asteroids(path.join(saveDir, 'asteroid.json'));
    this.simOptions = {
      randomFires: !devHooks,
      hazards: this.loadHazards(),
      elevation,
      weather,
      history: this.history,
      depotsFile: path.join(saveDir, 'depots.json'),
    };
    // the books a save still holds (from before history.db) go there; the save keeps the last few years
    const carried = this.history.importBudgets(this.players.players.values(), BUDGET_YEARS_SENT);
    if (carried) {
      log(`history: ${carried} year(s) of city budgets carried over to history.db`);
      this.players.dirty = true;
    }
    this.sim = this.newSim();
    this.net = new Net(this, opts.clientDist, opts.root, { devHooks, dataDir: saveDir, notify, weather });
    notify.identify = (id, token) => this.players.verify(id, token)?.id ?? null;
    this.startSpace();
  }

  /** Which disasters can strike where (a byte per chunk, from the world generator), or undefined without. */
  private loadHazards(): Uint8Array | undefined {
    const { dir, world } = this.earth;
    const f = path.join(dir, 'hazards.bin');
    if (!fs.existsSync(f)) {
      warn(`${f} not found: no natural disasters (regenerate the world)`);
      return undefined;
    }
    const h = new Uint8Array(fs.readFileSync(f));
    const n = world.CX * world.CY;
    if (h.length !== n) throw new Error(`${f} has ${h.length} bytes, expected ${n} (a byte per chunk)`);
    return h;
  }

  private newSim(): Sim {
    const sim = new Sim(this.earth.world, this.players, this.simOptions);
    this.simOptions.shippingWater = sim.shipping.water;
    // (a solar storm at the Earth trips power grids: gridtrip.ts)
    sim.storms = { flares: () => this.flares.flashed(Date.now()), watching: (id) => this.launches?.working(id, 'sunprobe') ?? false };
    return sim;
  }

  /** The Moon bases, launches and flights, from the save (again after a devReset, and when the Moon is made later). */
  private startSpace(): void {
    this.mars?.flush(); // (the one before, made again below)
    const { saveDir, notify } = this.opts;
    const { players, sim, net } = this;
    const earth = { world: this.earth.world, players, persist: this.earth.persist };
    const moon = this.maps.get('moon') ?? null;
    // (first: bases from before Moon survival go, once, before the flights store, MoonBases and their migrations see them)
    moonReset({ saveDir, earth, moon, notify });
    const flights = (this.flights = new SpaceFlights(path.join(saveDir, 'flights.json')));
    const bases = (this.moonBases = new MoonBases(path.join(saveDir, 'moonbases.json'), earth, moon, Math.random, flights));
    bases.flares = () => this.flares.flashed(bases.now()); // (the Earth's solar storms are the Moon's)
    bases.watching = (id) => launches.working(id, 'sunprobe');
    moon?.persist.flush(); // (modules it grew or took up, moonbases.ts growOldModules: saved with the bases' stock)
    const hooks: MoonBaseHooks = {
      changed: () => net.moonBasesChanged(),
      changedFor: (id) => net.moonBaseChangedFor(id),
      toast: ({ push, ...t }) => {
        // (everyone's news from space only for those who have got there themselves)
        // (a world event for the mayors not on the Moon, as a disaster's news: everyone of them)
        net.deliverToast(t.playerId === '*' && t.moon === undefined ? { ...t, space: true } : t);
        // (each flight's steps come once, restarts and all: spaceflights.ts)
        if (push && t.playerId !== '*') void notify.sendMission(t.playerId, missionNotice(t.msg, push)).catch((e: unknown) => warn('mission push:', e));
      },
      science: (id, amount) => {
        const p = players.players.get(id);
        if (p) sim.creditScience(p, amount);
      },
    };
    bases.hooks = hooks;
    bases.milestone = (id) => this.mars?.moonBaseDone(id, launches.marsStarted(id));
    flights.changed = hooks.changed;
    const launches = (this.launches = new Launches(path.join(saveDir, 'launches.json'), players, Math.random, flights));
    launches.flares = () => this.flares.flashed(bases.now()); // (a storm at the Earth puts its satellites at risk)
    launches.hooks = {
      ...hooks,
      discover: (id, world) => net.discoverByMission(id, world),
      cityChanged: (p) => net.cityChanged(p),
      online: (id) => net.isOnline(id),
    };
    launches.site = bases;
    launches.asteroids = this.asteroids;
    this.asteroids.hooks = {
      changed: () => net.asteroidChanged(),
      toast: (t) => net.deliverToast(t),
      spot: (p) => this.sim.disasters.impactSpot(p),
      impact: (x, y, now) => net.impact(x, y, now),
      reward: (id) => {
        const p = players.players.get(id);
        if (!p || p.monument || p.asteroidHit) return false;
        p.asteroidHit = true;
        players.dirty = true;
        net.cityChanged(p);
        return true;
      },
      saveWorld: () => {
        try {
          this.earth.persist.flush();
        } catch (e) {
          warn('Save failed:', e); // (tried again with the next periodic save)
        }
      },
      // (a city that can: its probe flown, played these last days)
      ready: () =>
        [...players.players.values()].filter((p) => p.chunks.length && !p.monument && launches.hasDone(p.id, 'probe') && !this.sim.isFrozen(p.id)).length,
    };
    const venusMap = this.maps.get('venus');
    const venus =
      (this.venus =
      launches.venus =
        new VenusMissions(
          path.join(saveDir, 'venus.json'),
          players,
          venusMap?.ground?.sites ?? null,
          this.opts.devHooks,
          Math.random,
          (x, y) => venusMap?.elevation.at(x, y) ?? 0,
        ));
    venus.hooks = {
      toast: hooks.toast,
      changed: (c, id) => {
        net.venusChanged(c, id);
        net.moonBasesChanged(); // (the landers each ship has left, and their way down: every flight is in there)
      },
      mine: (id) => net.myVenusChanged(id),
      minute: (id, record) => net.venusMinute(id, record),
      answered: (id, n) => launches.venusAnswered(id, n),
      shipDone: (id) => launches.venusShipDone(id),
      busy: () => this.watchVenus(),
    };
    for (const [id, n] of venus.answers()) launches.venusAnswered(id, n);
    const marsMap = this.maps.get('mars');
    const mars =
      (this.mars =
      launches.mars =
        new MarsRovers(
          path.join(saveDir, 'marsrovers.json'),
          marsMap?.elevation.available ? { at: (x, y) => marsMap.elevation.at(x, y) } : null,
          marsMap ? readMarsPlaces(path.join(marsMap.dir, 'places.json')) : [],
          marsMap ?? null,
        ));
    mars.hooks = {
      toast: hooks.toast,
      mine: (id) => net.myMarsRoverChanged(id),
      map: () => net.marsRoversChanged(),
      landed: (id) => launches.marsRoverLanded(id),
      landing: (id) => launches.marsRoverLanding(id),
      flight: (id) => launches.marsRoverFlight(id),
      sites: () => net.marsSitesChanged(),
      goals: (id) => this.marsRewards(id, true),
      canBuild: (id) => {
        const p = players.players.get(id);
        return !!p && launches.canBuildMars(p);
      },
      yard: (id) => net.hasYard(id),
      building: (id) => net.marsBuilding(id),
    };
    // (Mars' own solar storms. None that was over before the server started: a base's life catching up takes no dose)
    const boot = Date.now();
    mars.base.flares = () => stormsFrom(this.flares.flashed(mars.base.now()), boot);
    mars.base.watching = (id) => launches.working(id, 'sunprobe');
    Object.assign(mars.base.marsHooks, {
      toast: hooks.toast,
      mine: (id: string) => net.myMarsBaseChanged(id),
      machine: (id: string, mid: string) => net.marsMachineChanged(id, mid),
      bases: () => net.marsBasesChanged(),
      map: () => net.marsRoversChanged(),
      flights: (id: string) => launches.marsCargoFlights(id),
      flyHome: (id: string, crew: number, from: { x: number; y: number } | undefined, now: number, at: number) => launches.marsHome(id, crew, from, now, at),
      homeward: (id: string) => launches.marsHomeward(id),
      landed: (fid: string) => launches.marsCargoLanded(fid, true),
      landing: (fid: string) => launches.marsCargoLanded(fid, false),
      science: (id: string, amount: number) => {
        const p = players.players.get(id);
        if (p) sim.creditScience(p, amount);
      },
      milestone: (id: string) => this.marsBaseMilestone(id),
      step: (id: string, k: number) => this.marsStep(id, k),
      people: (id: string, people: number, news: boolean) => this.marsPeople(id, people, news),
      sustained: (id: string) => this.marsSustained(id),
      steel: (id: string) => this.marsSteel(id),
    });
    // (the rewards of what the cities' rovers had done: no news)
    for (const p of players.players.values()) if (mars.doneOf(p.id).length || p.marsDone) this.marsRewards(p.id, false);
    this.watchVenus();
    launches.placeOldInRing(); // (satellites from before their places were picked)
    // (the rover milestone for cities from before it: those with a Rover Test Yard, or a rover sent)
    const yards = new Set<string>();
    for (const b of this.earth.world.buildings.list())
      if (b.kind === 'roveryard') {
        const owner = players.ownerOf(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK));
        if (owner) yards.add(owner.id);
      }
    launches.grantOldRovers(yards);
    launches.grantOldLoads();
    bases.launches = launches;
    launches.countOldLanders(bases.landersThere());
    bases.landerThere = (id) => launches.landerThere(id);
    const market = (this.market = new GoodsMarket(path.join(saveDir, 'market.json'), this.earth.world, players, sim));
    market.toast = (t) => net.deliverToast(t);
    market.changed = () => net.shipmentsChanged();
    const passengers = (this.passengers = new PassengerTrains(market, () => market.passengerStops()));
    passengers.changed = () => net.passengersChanged();
    this.farms?.flush(); // (the ones before, read again)
    const farms = (this.farms = new Farms(path.join(saveDir, 'farms.json'), this.earth.world, players));
    farms.hooks = net.farmHooks();
    bases.spokenFor = (id, good) => market.spokenFor(id, good);
    sim.space = { taxBonus: (id) => (launches.working(id, 'comms') ? COMMS_INCOME_BONUS : 0), warned: (id) => launches.working(id, 'weather') };
    players.cityEnded = (p, m) => {
      market.cityEnded(p);
      bases.cityEnded(p, m);
      launches.cityEnded(p);
      farms.cityEnded(p);
    };
  }

  /** Mayor id's Mars base can take a crew for the first time: the Mars base milestone (marsmilestone.ts), for good. */
  private marsBaseMilestone(id: string): void {
    const p = this.players.players.get(id);
    if (!p || !grantMarsBase(p)) return;
    this.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the Mars base milestone`);
    const M = copy.marsBase.milestone;
    // (its news goes to the base)
    const at = this.mars?.base.newsAt(p.id) ?? {};
    this.net.deliverToast({ playerId: p.id, kind: 'success', big: true, msg: M.news, ...at });
    this.net.deliverToast({ playerId: '*', except: p.id, kind: 'info', msg: M.sNews(cityOf(p.cityName, p.name), p.name), space: true, ...at });
    this.net.moonBaseChangedFor(p.id); // (its crew rocket unlocks: the Launch panel)
  }

  /** Mayor id's Mars base reached step k (marsmilestone.ts MARS_STEPS), with those before it: those milestones. */
  private marsStep(id: string, k: number): void {
    const p = this.players.players.get(id);
    if (!p) return;
    const got = grantMarsStep(p, k);
    if (!got.length) return;
    this.players.dirty = true;
    const at = this.mars?.base.newsAt(p.id) ?? {};
    for (const i of got) {
      log(`${p.name} (${p.cityName}) reached the ${MARS_STEPS[i].id} milestone`);
      this.net.deliverToast({ playerId: p.id, kind: 'success', msg: copy.marsBase.steps.news(MARS_STEPS[i].name), ...at });
    }
  }

  /** Mayor id's Mars base has had `people` housed at once: the steps of its population ladder up to it (marsmilestone.ts
   *  MARS_PEOPLE), with news of each (`news`). */
  private marsPeople(id: string, people: number, news: boolean): void {
    const p = this.players.players.get(id);
    if (!p) return;
    const got = grantMarsPeople(p, people);
    if (!got.length) return;
    this.players.dirty = true;
    const at = this.mars?.base.newsAt(p.id) ?? {};
    for (const s of got) {
      log(`${p.name} (${p.cityName}) reached the ${s.id} milestone`);
      if (!news) continue;
      this.net.deliverToast({ playerId: p.id, kind: 'success', big: true, msg: s.news, ...at });
      const others = copy.marsBase.people.sNews(cityOf(p.cityName, p.name), p.name, s.people);
      this.net.deliverToast({ playerId: '*', except: p.id, kind: 'info', msg: others, space: true, ...at });
    }
    // (what it unlocks, at once: the Launch panel)
    this.net.cityChanged(p);
    this.net.moonBaseChangedFor(p.id);
  }

  /** A dome of mayor id's has lived on what Mars makes: that milestone, with its news. */
  private marsSustained(id: string): void {
    const p = this.players.players.get(id);
    if (!p || !grantMarsSustained(p)) return;
    this.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the ${SUSTAINED_MILESTONE.id} milestone`);
    this.net.deliverToast({
      playerId: p.id,
      kind: 'success',
      big: true,
      msg: copy.marsBase.steps.news(SUSTAINED_MILESTONE.name),
      ...this.mars?.base.newsAt(p.id),
    });
    this.net.cityChanged(p);
  }

  /** The workshop of mayor id's Mars base made the first steel there: that milestone, with its news. */
  private marsSteel(id: string): void {
    const p = this.players.players.get(id);
    if (!p || !grantMarsSteel(p)) return;
    this.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the ${STEEL_MILESTONE.id} milestone`);
    const at = this.mars?.base.newsAt(p.id) ?? {},
      S = copy.marsBase.steel;
    this.net.deliverToast({ playerId: p.id, kind: 'success', big: true, msg: S.news(GOODS.steel.fmt(METEORITE.steel)), ...at });
    this.net.deliverToast({ playerId: '*', except: p.id, kind: 'info', msg: S.sNews(cityOf(p.cityName, p.name), p.name), space: true, ...at });
    // (what it unlocks, at once)
    this.net.cityChanged(p);
    this.net.moonBaseChangedFor(p.id);
  }

  /** Mayor id's city's Mars goals done, as Mars knows them: the repair depot's milestone, and what its crews do
   *  (depot.ts), with news of each when it comes (`news`). */
  private marsRewards(id: string, news: boolean): void {
    const p = this.players.players.get(id);
    if (!p || !this.mars || p.monument) return;
    const got = marsRewards(p, this.mars.doneOf(id), this.mars.surveyDone(id));
    if (!got) return;
    this.players.dirty = true;
    if (!news) return;
    // (science from the photo and the air samples; none at a boot: what was done before was had then)
    if (got.science) {
      this.sim.creditScience(p, got.science);
      this.net.deliverToast({ playerId: id, kind: 'success', msg: `${scienceNews(got.science)}.` });
    }
    if (got.depot) {
      log(`${p.name} (${p.cityName}) can build a Repair Depot`);
      this.net.deliverToast({ playerId: id, kind: 'success', msg: copy.depot.news.unlocked });
    }
    if (got.zones) this.net.deliverToast({ playerId: id, kind: 'success', msg: copy.depot.news.zones });
  }

  /** While a lander is at work on Venus, its minutes go by. */
  private watchVenus(): void {
    this.venusTimer ??= setInterval(
      () => {
        let busy = true;
        try {
          busy = this.venus!.tick();
        } catch (e) {
          warn('Venus:', e);
        }
        if (busy) return;
        clearInterval(this.venusTimer!);
        this.venusTimer = null;
      },
      Math.max(5, config.landerMinuteMs / 3),
    ).unref();
  }

  /** A world whose landscape was made while the server runs. */
  addMap(map: WorldMap): void {
    this.maps.set(map.id, map);
    this.net.addMap(map);
    if (map.savedChunks > 0) this.saved.add(map.id);
    if (this.started) map.persist.start();
    if (map.id === 'moon' || map.id === 'venus' || map.id === 'mars') this.startSpace();
  }

  /** One step of the game, and what came of it to the clients; a failing simulation step is logged and the next tick
   *  tries again. */
  tick(): void {
    try {
      this.net.afterTick(this.sim.tick());
      this.newIceMonth();
      this.treesToParks();
    } catch (e) {
      warn(`tick #${this.sim.tickCount} failed:`, e);
    }
    // (the flights' steps first, a lander's touchdown before its base's life goes on; the time the Moon's: devMoon)
    if (this.moonBases) this.flights?.tick(this.moonBases.now());
    this.moonBases?.tick();
    this.launches?.tick();
    this.market?.tick();
    this.passengers?.tick();
    try {
      this.farms.tick();
    } catch (e) {
      warn('farms:', e);
    }
    if (this.venus?.tick()) this.watchVenus();
    try {
      this.mars?.tick();
    } catch (e) {
      warn('Mars:', e);
    }
    if (this.mars?.busy()) this.watchMars();
    if (this.flares.tick(Date.now(), settings.solarFlares)) this.flaresChanged();
    this.asteroids.tick(Date.now());
  }

  /** A flare flashed or one is over: every page hears, and the mayors on the worlds its storms hit. */
  flaresChanged(): void {
    this.net.flaresChanged();
    this.moonBases?.flaresChanged();
    this.mars?.base.flaresChanged();
  }
  /** The storm on a world now, or coming, made `by` times as strong (admin.ts /admin/storm). */
  strengthenStorm(world: FlareWorld, by: number): StormResult {
    const h = this.flares.strengthen(Date.now(), world, by);
    if (!h) return { ok: false, error: `no storm on or coming at ${world}` };
    this.flaresChanged();
    return { ok: true, world, by, start: h.start, end: h.end };
  }

  /** A flare fired by hand (admin.ts /admin/flare, devFlare: Flares.devFire), heard at once. */
  fireFlare(now: number, aim: FlareWorld | 'none' | number | null, half?: number, ago = 0): FlareInfo {
    const f = this.flares.devFire(now, aim, half, ago);
    this.flares.tick(Date.now(), settings.solarFlares);
    this.flaresChanged();
    return f;
  }

  /** While a rover drives (a tile takes about a second) or something is on its way, Mars goes by the second. */
  private watchMars(): void {
    this.marsTimer ??= setInterval(() => {
      let busy = false;
      try {
        this.mars!.tick();
        busy = this.mars!.busy();
      } catch (e) {
        warn('Mars:', e);
      }
      if (busy) return;
      clearInterval(this.marsTimer!);
      this.marsTimer = null;
    }, 1000).unref();
  }

  /** A new month: the water freezes or thaws, and the map, the ship routes and the watched chunks follow. */
  private newIceMonth(): void {
    const t = performance.now();
    const chunks = this.earth.newIceMonth();
    if (!chunks) return;
    this.sim.shipping.refreshWater();
    this.net.resendChunks(this.earth, chunks);
    log(`Seasonal ice: month ${this.earth.world.iceMonth + 1}, ${chunks.size} chunk(s) froze or thawed (${(performance.now() - t).toFixed(0)} ms)`);
  }

  /** After the holidays every Christmas tree on the Earth becomes a park (a test server's SEASON_MONTH=1: all January). */
  private treesToParks(): void {
    if (config.seasonMonth !== null ? config.seasonMonth !== 1 : !treesComeDown(Date.now())) return;
    const { world } = this.earth;
    const trees = world.buildings.list().filter((b) => b.kind === 'christmastree');
    if (!trees.length) return;
    for (const b of trees) buildingToPark(world, b.x, b.y);
    log(`Christmas is over: ${trees.length} Christmas tree(s) became parks`);
  }

  /** The zoomed-out maps catch up with what was built. */
  refreshMaps(): void {
    for (const m of this.maps.values()) m.mapTiles.refresh();
  }

  /** Start saving every few seconds. */
  start(): void {
    this.started = true;
    for (const m of this.maps.values()) m.persist.start();
  }

  /** The final save (shutdown). */
  flush(): void {
    this.mars?.flush();
    this.sim.depots.flush();
    this.farms.flush();
    for (const m of this.maps.values())
      try {
        m.flush();
      } catch (e) {
        warn(`Final save of the ${m.id} failed:`, e);
      }
  }

  /**
   * devReset (DEV_HOOKS only, for the tests): the game as it was when the server booted on an empty save, keeping the
   * generated worlds in memory: built chunks restored, custom buildings gone, the save and history deleted, new players
   * (the clock starts over) and a new sim, every socket closed, the settings back to the environment's, no weather
   * override and no notification sign-ups. Returns why not on a server that booted from a save, so a dev server's
   * cities can't be wiped by a stray message.
   */
  devReset(): string | null {
    if (this.saved.size) return `this server booted from a save (${[...this.saved].join(', ')}); devReset only resets servers that started on an empty one`;
    for (const m of this.maps.values()) log(`devReset: ${m.id}: ${m.reset()} chunk(s) restored`);
    this.history.clear();
    this.players = this.earth.persist.players = new Players(this.earth.world, this.places);
    fs.rmSync(this.simOptions.depotsFile!, { force: true });
    this.sim = this.newSim();
    this.net.reset();
    for (const m of this.maps.values()) m.persist.start();
    this.market?.reset();
    this.farms.reset();
    this.moonBases?.reset();
    this.launches?.reset();
    this.venus?.reset();
    this.mars?.reset();
    this.flights?.reset();
    this.flares.reset();
    this.asteroids.reset();
    this.startSpace(); // (with the new players)
    resetConfig();
    this.opts.weather.override = null;
    this.opts.notify.resetForTests();
    return null;
  }
}

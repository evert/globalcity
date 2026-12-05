// One world's game (worlds.ts): its landscape, mayors, save, simulation, network layer, map images and history. The
// server holds one per world it has (index.ts), all set up the same way here; only the Earth's (the front: its Net
// listens, has the admin and hands the other worlds' sockets over) gets the Earth's extras: the real weather,
// seasonal ice and notification sign-ups.

import fs from 'node:fs';
import path from 'node:path';
import { BUDGET_YEARS_SENT, type WorldId } from '@globalcity/shared';
import { bootWorld, BASE_VERSION, type World } from './world.ts';
import { Players, seasonMonth } from './players.ts';
import { Places } from './places.ts';
import { Persist } from './persist.ts';
import { Sim, type SimOptions, type TickResult } from './sim.ts';
import { Net } from './net.ts';
import { MapTiles } from './maptiles.ts';
import { Elevation } from './elevation.ts';
import { History } from './history.ts';
import type { Notify } from './notify.ts';
import type { Weather } from './weather.ts';
import { log, warn, timed } from './util.ts';

/** A world's description (base.json): its size, format version, and generatedAt, which identifies it. */
export interface WorldInfo {
  w?: unknown;
  h?: unknown;
  version?: unknown;
  generatedAt?: unknown;
}

/** A world directory's base.json, or {} without one. */
export function readWorldInfo(dir: string): WorldInfo {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'base.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** Is there a generated world in `dir` (a base.json with its size, and base.bin)? */
export function hasWorld(dir: string): boolean {
  const info = readWorldInfo(dir);
  return typeof info.w === 'number' && typeof info.h === 'number' && fs.existsSync(path.join(dir, 'base.bin'));
}

export interface GameOptions {
  id: WorldId;
  /** the generated world (docs/world-format.md) */
  worldDir: string;
  /** its save */
  saveDir: string;
  /** the world a save without world.txt is of (Persist) */
  unstamped: string;
  clientDist: string;
  root: string;
  devHooks: boolean;
  /** the front world (the Earth): its Net listens, has the admin, and hands sockets for the other worlds over */
  front?: boolean;
  /** seasonal ice (ice.bin), the Earth's */
  ice?: boolean;
  /** the real weather, the Earth's */
  weather?: Weather;
  /** world reset notification sign-ups (the front's) */
  notify?: Notify;
  /** devReset (the front's Net, dev hooks only): every game back to a fresh boot, or why not */
  devReset?: () => string | null;
}

export class Game {
  readonly id: WorldId;
  readonly world: World;
  readonly places: Places;
  players: Players;
  persist: Persist;
  sim: Sim;
  readonly net: Net;
  readonly mapTiles: MapTiles;
  readonly history: History;
  /** booted from a save (its state, or any saved chunk): devReset refuses then */
  readonly hadSave: boolean;
  private readonly simOptions: SimOptions;
  private readonly info: WorldInfo;

  constructor(private readonly opts: GameOptions) {
    const { id, worldDir, saveDir } = opts;
    this.id = id;
    this.info = readWorldInfo(worldDir);
    const info = this.info;
    // a base.json without a version is a version 1 world (the `main` branch's): bootWorld converts it; without a
    // base.json at all, bootWorld makes a fallback world of the configured size
    const version = typeof info.version === 'number' ? info.version : fs.existsSync(path.join(worldDir, 'base.json')) ? 1 : BASE_VERSION;
    const size = typeof info.w === 'number' && typeof info.h === 'number' ? { w: info.w, h: info.h } : undefined;
    this.world = bootWorld(path.join(worldDir, 'base.bin'), version, size);
    const world = this.world;
    fs.mkdirSync(saveDir, { recursive: true });
    this.places = new Places();
    this.places.load(path.join(worldDir, 'places.json'));
    this.players = new Players(world, this.places);
    this.persist = this.newPersist();
    const hadState = this.persist.loadState();
    const chunks = timed(`${id}: saved chunks`, () => this.persist.loadChunks());
    this.hadSave = hadState || chunks > 0;
    const t = this.players.time;
    log(
      `${id}: ${hadState ? `${this.players.players.size} players, ${this.players.claims.size} claims` : 'fresh'}; ${chunks} saved chunk(s); clock ${t.year}-${String(t.month + 1).padStart(2, '0')}`,
    );

    // seasonal ice (ice.bin): the water freezes and thaws with the real month (or SEASON_MONTH)
    if (opts.ice) {
      const f = path.join(worldDir, 'ice.bin');
      if (world.loadIce(f)) {
        const n = timed('Seasonal ice', () => world.applyIceMonth(seasonMonth()).size);
        log(`Seasonal ice: month ${seasonMonth() + 1}, ${n} chunk(s) differ from the generated ice`);
      } else warn(`${f} not found: the ice stays as generated all year (regenerate the world)`);
    }
    this.mapTiles = timed(`${id}: map tiles`, () => new MapTiles(world, this.mapWorldId()));
    this.history = new History(path.join(saveDir, 'history.db'));
    this.simOptions = {
      randomFires: !opts.devHooks,
      hazards: this.loadHazards(),
      elevation: new Elevation(path.join(worldDir, 'elevation.bin'), world.W, world.H),
      weather: opts.weather,
      history: this.history,
    };
    // the books a save still holds (from before history.db) go there; the save keeps the last few years
    const carried = this.history.importBudgets(this.players.players.values(), BUDGET_YEARS_SENT);
    if (carried) {
      log(`${id}: history: ${carried} year(s) of city budgets carried over to history.db`);
      this.players.dirty = true;
    }
    this.sim = this.newSim();
    this.net = new Net(world, this.players, this.sim, opts.clientDist, opts.root, {
      devHooks: opts.devHooks,
      dataDir: saveDir,
      mapTiles: this.mapTiles,
      worldId: id,
      front: opts.front,
      notify: opts.notify,
      weather: opts.weather,
      history: this.history,
      devReset: opts.devReset,
    });
  }

  /** Names the landscape for the map images: the world, the generated landscape, and the month of its ice. */
  private mapWorldId(): string {
    const gen = this.info.generatedAt !== undefined ? String(this.info.generatedAt) : 'fallback';
    return (this.id === 'earth' ? '' : `${this.id}|`) + gen + (this.world.iceMonths ? `|ice${this.world.iceMonth + 1}` : '');
  }

  /** Which disasters can strike where (a byte per chunk, from the world generator), or undefined without. */
  private loadHazards(): Uint8Array | undefined {
    const f = path.join(this.opts.worldDir, 'hazards.bin');
    if (!fs.existsSync(f)) {
      warn(`${f} not found: no natural disasters on the ${this.id} (regenerate the world)`);
      return undefined;
    }
    const h = new Uint8Array(fs.readFileSync(f));
    const n = this.world.CX * this.world.CY;
    if (h.length !== n) throw new Error(`${f} has ${h.length} bytes, expected ${n} (a byte per chunk)`);
    return h;
  }

  private newPersist(): Persist {
    return new Persist(this.world, this.players, this.opts.saveDir, this.opts.unstamped);
  }

  private newSim(): Sim {
    const sim = new Sim(this.world, this.players, this.simOptions);
    this.simOptions.shippingWater = sim.shipping.water;
    return sim;
  }

  /** One simulation step, and what came of it to the clients; a failure is logged and the next tick tries again. */
  tick(): void {
    try {
      const result: TickResult = this.sim.tick();
      this.net.afterTick(result);
      if (this.world.iceMonths && seasonMonth() !== this.world.iceMonth) this.newIceMonth();
    } catch (e) {
      warn(`${this.id}: tick #${this.sim.tickCount} failed:`, e);
    }
  }

  /** A new month: the water freezes or thaws, and the map, the ship routes and the watched chunks follow. */
  private newIceMonth(): void {
    const t = performance.now();
    const chunks = this.world.applyIceMonth(seasonMonth());
    this.mapTiles.rebuildAll(this.mapWorldId());
    this.sim.shipping.refreshWater(this.world);
    this.net.resendChunks(chunks);
    log(`Seasonal ice: month ${seasonMonth() + 1}, ${chunks.size} chunk(s) froze or thawed (${(performance.now() - t).toFixed(0)} ms)`);
  }

  /** Start saving every few seconds. */
  start(): void {
    this.persist.start();
  }

  /** The final save (shutdown). */
  flush(): void {
    this.persist.stop();
    const r = this.persist.flush();
    log(`Saved the ${this.id}: ${r.chunks} chunk(s)${r.state ? ' and state.json' : ''}`);
  }

  /**
   * devReset: this game as it was when the server booted on an empty save, keeping the generated world in memory:
   * built chunks restored, custom buildings gone, the save and history deleted, new players (the clock starts
   * over) and a new sim (no fires, disasters, rail networks, ports or airports), and every socket on it closed.
   */
  reset(): number {
    this.persist.stop();
    const chunks = this.world.resetToBoot();
    this.persist.wipe();
    this.history.clear();
    this.players = new Players(this.world, this.places);
    this.persist = this.newPersist();
    this.sim = this.newSim();
    this.net.resetGame(this.players, this.sim);
    this.persist.start();
    return chunks;
  }

  close(): void {
    this.net.close();
  }

  /** For the boot log. */
  describe(root: string): string {
    const dir = this.opts.worldDir.startsWith(root + path.sep) ? path.relative(root, this.opts.worldDir) : this.opts.worldDir;
    return `${this.world.W} x ${this.world.H} tiles, ${this.world.CX} x ${this.world.CY} chunks (${dir}), ${this.players.players.size} mayor(s)`;
  }
}

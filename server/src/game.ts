// One world's game (worlds.ts): its landscape, mayors, save, simulation, network layer, map images and history. The
// server holds one per world it has (index.ts), all set up the same way here; only the Earth's (the front: its Net
// listens, has the admin and hands the other worlds' sockets over) gets the Earth's extras: the real weather,
// seasonal ice and notification sign-ups.

import fs from 'node:fs';
import path from 'node:path';
import { BUDGET_YEARS_SENT, type WorldId } from '@globalcity/shared';
import type { World } from './world.ts';
import { WorldMap } from './worldmap.ts';
import { Players } from './players.ts';
import { Places } from './places.ts';
import type { Persist } from './persist.ts';
import { Sim, type SimOptions, type TickResult } from './sim.ts';
import { Net } from './net.ts';
import type { MapTiles } from './maptiles.ts';
import { History } from './history.ts';
import type { Notify } from './notify.ts';
import type { Weather } from './weather.ts';
import { log, warn } from './util.ts';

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
  readonly map: WorldMap;
  readonly world: World;
  readonly places: Places;
  players: Players;
  readonly persist: Persist;
  sim: Sim;
  readonly net: Net;
  readonly mapTiles: MapTiles;
  readonly history: History;
  /** booted from a save (its state, or any saved chunk): devReset refuses then */
  readonly hadSave: boolean;
  private readonly simOptions: SimOptions;

  constructor(private readonly opts: GameOptions) {
    const { id, worldDir, saveDir } = opts;
    this.id = id;
    this.map = new WorldMap({ id, dir: worldDir, saveDir, unstamped: opts.unstamped, ice: opts.ice });
    const world = (this.world = this.map.world);
    this.mapTiles = this.map.mapTiles;
    this.persist = this.map.persist;
    this.places = new Places();
    this.places.load(path.join(worldDir, 'places.json'));
    this.players = this.persist.players = new Players(world, this.places);
    const hadState = this.persist.loadState();
    this.hadSave = hadState || this.map.savedChunks > 0;
    const t = this.players.time;
    log(
      `${id}: ${hadState ? `${this.players.players.size} players, ${this.players.claims.size} claims` : 'fresh'}; ${this.map.savedChunks} saved chunk(s); clock ${t.year}-${String(t.month + 1).padStart(2, '0')}`,
    );

    this.history = new History(path.join(saveDir, 'history.db'));
    this.simOptions = {
      randomFires: !opts.devHooks,
      hazards: this.loadHazards(),
      elevation: this.map.elevation,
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
      this.newIceMonth();
    } catch (e) {
      warn(`${this.id}: tick #${this.sim.tickCount} failed:`, e);
    }
  }

  /** A new month: the water freezes or thaws, and the map, the ship routes and the watched chunks follow. */
  private newIceMonth(): void {
    const t = performance.now();
    const chunks = this.map.newIceMonth();
    if (!chunks) return;
    this.sim.shipping.refreshWater();
    this.net.resendChunks(chunks);
    log(`Seasonal ice: month ${this.world.iceMonth + 1}, ${chunks.size} chunk(s) froze or thawed (${(performance.now() - t).toFixed(0)} ms)`);
  }

  /** Start saving every few seconds. */
  start(): void {
    this.persist.start();
  }

  /** The final save (shutdown). */
  flush(): void {
    this.map.flush();
  }

  /**
   * devReset: this game as it was when the server booted on an empty save, keeping the generated world in memory:
   * built chunks restored, custom buildings gone, the save and history deleted, new players (the clock starts
   * over) and a new sim (no fires, disasters, rail networks, ports or airports), and every socket on it closed.
   */
  reset(): number {
    const chunks = this.map.reset();
    this.history.clear();
    this.players = this.persist.players = new Players(this.world, this.places);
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
    return `${this.map.describe(root)}, ${this.players.players.size} mayor(s)`;
  }
}

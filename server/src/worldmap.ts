// One world's map in the game (docs/one-simulation.md): its generated landscape, what stands on it, its elevation, its
// zoomed-out images, and its saved chunks and buildings. No mayors, clock or simulation: those are the game's (game.ts).

import fs from 'node:fs';
import path from 'node:path';
import { venusMapIndices, venusTiles, type WorldId } from '@globalcity/shared';
import { bootWorld, BASE_VERSION, type ChunkIndex, type World } from './world.ts';
import { seasonMonth } from './players.ts';
import { Persist } from './persist.ts';
import { MapTiles } from './maptiles.ts';
import { Elevation } from './elevation.ts';
import { VenusGroundFile } from './venusground.ts';
import { log, warn, timed } from './util.ts';

/** Part of the name of Venus' images: another one when what lies on it is drawn otherwise (clients keep them). */
const VENUS_DRAWN = '|see3';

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

export interface WorldMapOptions {
  id: WorldId;
  /** the generated world (docs/world-format.md) */
  dir: string;
  /** its save */
  saveDir: string;
  /** the world a save without world.txt is of (Persist); its own size unless given */
  unstamped?: string;
  /** seasonal ice (ice.bin), the Earth's */
  ice?: boolean;
}

export class WorldMap {
  readonly id: WorldId;
  readonly dir: string;
  readonly world: World;
  readonly elevation: Elevation;
  /** Venus' ground (height, roughness, heat: shared venusGround); null for the other worlds */
  readonly ground: VenusGroundFile | null;
  readonly mapTiles: MapTiles;
  readonly persist: Persist;
  /** saved chunks it booted with */
  readonly savedChunks: number;
  private readonly info: WorldInfo;

  constructor(opts: WorldMapOptions) {
    const { id, dir, saveDir } = opts;
    this.id = id;
    this.dir = dir;
    this.info = readWorldInfo(dir);
    const info = this.info;
    // a base.json without a version is a version 1 world (the `main` branch's): bootWorld converts it; without a
    // base.json at all, bootWorld makes a fallback world of the configured size
    const version = typeof info.version === 'number' ? info.version : fs.existsSync(path.join(dir, 'base.json')) ? 1 : BASE_VERSION;
    const size = typeof info.w === 'number' && typeof info.h === 'number' ? { w: info.w, h: info.h } : undefined;
    const world = (this.world = bootWorld(path.join(dir, 'base.bin'), version, size));
    fs.mkdirSync(saveDir, { recursive: true });
    this.persist = new Persist(world, null, saveDir, opts.unstamped ?? `${world.W}x${world.H}`);
    this.savedChunks = timed(`${id}: saved chunks`, () => this.persist.loadMap());

    // seasonal ice (ice.bin): the water freezes and thaws with the real month (or SEASON_MONTH)
    if (opts.ice) {
      const f = path.join(dir, 'ice.bin');
      if (world.loadIce(f)) {
        const n = timed('Seasonal ice', () => world.applyIceMonth(seasonMonth()).size);
        log(`Seasonal ice: month ${seasonMonth() + 1}, ${n} chunk(s) differ from the generated ice`);
      } else warn(`${f} not found: the ice stays as generated all year (regenerate the world)`);
    }
    this.elevation = new Elevation(path.join(dir, 'elevation.bin'), world.W, world.H);
    this.ground = id === 'venus' ? new VenusGroundFile(dir, world.W, world.H) : null;
    this.mapTiles = timed(`${id}: map tiles`, () => new MapTiles(world, this.mapWorldId(), this.ground && venusMapIndices(venusTiles(this.ground.map))));
  }

  /** Names the landscape for the map images: the world, the generated landscape, the month of its ice, and how Venus'
   *  ground is drawn. */
  private mapWorldId(): string {
    const gen = this.info.generatedAt !== undefined ? String(this.info.generatedAt) : 'fallback';
    return (
      (this.id === 'earth' ? '' : `${this.id}|`) +
      gen +
      (this.world.iceMonths ? `|ice${this.world.iceMonth + 1}` : '') +
      (this.id === 'venus' ? VENUS_DRAWN : '')
    );
  }

  /** The water as this month has it, when the month changed: the chunks that froze or thawed (none: null). */
  newIceMonth(): Set<ChunkIndex> | null {
    if (!this.world.iceMonths || seasonMonth() === this.world.iceMonth) return null;
    const chunks = this.world.applyIceMonth(seasonMonth());
    this.mapTiles.rebuildAll(this.mapWorldId());
    return chunks;
  }

  /** As generated, with nothing saved (devReset). Returns the chunks restored. */
  reset(): number {
    this.persist.stop();
    const chunks = this.world.resetToBoot();
    this.persist.wipe();
    return chunks;
  }

  /** The final save (shutdown). */
  flush(): void {
    this.persist.stop();
    const r = this.persist.flush();
    log(`Saved the ${this.id}: ${r.chunks} chunk(s)${r.state ? ' and state.json' : ''}`);
  }

  /** For the boot log. */
  describe(root: string): string {
    const dir = this.dir.startsWith(root + path.sep) ? path.relative(root, this.dir) : this.dir;
    return `${this.world.W} x ${this.world.H} tiles, ${this.world.CX} x ${this.world.CY} chunks (${dir})`;
  }
}

// World state: one Uint32Array of tile values for the whole Earth: the tile kind (bits 0-15), its flags (16-21:
// ZONEBIT, PWRBIT, ...) and the tile's look (22-30, shared/src/looks.ts),
// which set() stamps from the place and the kind, so the rest of the server never deals with it.

import fs from 'node:fs';
import { Buildings } from './buildings.ts';
import {
  withoutLook,
  WORLD_W,
  WORLD_H,
  CHUNK,
  CHUNKS_X,
  CHUNKS_Y,
  MIN_LAND_TILES_TO_CLAIM,
  RIVER,
  DIRT,
  WOODS,
  BLBNBIT,
  LOMASK,
  WATER_LOW,
  WATER_HIGH,
  WOODS_LOW,
  WOODS_HIGH,
  RIVER_EDGE_TABLE,
  TREE_EDGE_TABLE,
  isRail,
  isTree,
  isZoneTile,
  isHouse,
  BASE_WATER,
  BASE_TREES,
  BASE_FROZEN,
  ICE_BLOCK,
  Biome,
  baseIsFrozen,
  baseIsForest,
  lookAt,
  LOOK_SHIFT,
  fromBaseV1,
} from '@globalcity/shared';
import { log, warn, timed } from './util.ts';

/** Chunk index = cy * CHUNKS_X + cx; used as a compact Map/Set key everywhere on the server. */
export type ChunkIndex = number;
export const chunkIndex = (cx: number, cy: number): ChunkIndex => cy * CHUNKS_X + cx;
export const chunkCoords = (ci: ChunkIndex): { cx: number; cy: number } => ({ cx: ci % CHUNKS_X, cy: Math.floor(ci / CHUNKS_X) });
export const validChunk = (cx: number, cy: number): boolean =>
  Number.isInteger(cx) && Number.isInteger(cy) && cx >= 0 && cy >= 0 && cx < CHUNKS_X && cy < CHUNKS_Y;
const zoneLike = (v: number): boolean => isZoneTile(v) || isHouse(v);

export class World {
  readonly tiles = new Uint32Array(WORLD_W * WORLD_H);
  /** The generated landscape (base.bin, see shared/terrain.ts): biome, forest, water, frozen. Never changes, but
   *  for the frozen bit of water with seasonal ice (iceMonths): that one is this month's (applyIceMonth). */
  base: Uint8Array = new Uint8Array(WORLD_W * WORLD_H);
  /** Seasonal ice (ice.bin): a 12-month frozen mask per ICE_BLOCK x ICE_BLOCK tiles, or null (the frozen bit then
   *  stays as generated: ice for half the year or more). */
  iceMonths: Uint16Array | null = null;
  /** the month (0 = January) the water's frozen bits are for; -1 before applyIceMonth */
  iceMonth = -1;
  /** custom-building layer (non-square buildings drawn as images) */
  readonly buildings = new Buildings();
  /** Chunks modified since the last save (only ever-edited chunks get a file). */
  readonly dirty = new Set<ChunkIndex>();
  /** Chunks changed since the zoomed-out map (MapTiles) last caught up. */
  readonly mapDirty = new Set<ChunkIndex>();
  /** Tile updates since the last network flush, grouped by chunk as flat [x, y, v, ...]. */
  readonly pending = new Map<ChunkIndex, number[]>();
  /** A tile gained/lost rail or zone-ness since the sim last rebuilt its rail networks (cleared by the sim). */
  railDirty = true;
  /** Chunks overlaid from a save at boot (the sim normalises their traffic tiles once). */
  readonly loaded = new Set<ChunkIndex>();
  /** The untouched landscape of every chunk that has been built on, copied just before its first change
   *  (so rubble can grow back into what was there). Rebuilt each boot from the base map. */
  readonly pristine = new Map<ChunkIndex, Uint32Array>();
  private landCache = new Int32Array(CHUNKS_X * CHUNKS_Y).fill(-1);

  get(x: number, y: number): number {
    return this.tiles[y * WORLD_W + x];
  }

  /** Any rail tile within 3 tiles of (x,y)? (A 3x3 zone touching rail has track within 3 of each of its tiles.) */
  private railAround(x: number, y: number): boolean {
    for (let dy = -3; dy <= 3; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= WORLD_H) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < WORLD_W && isRail(this.tiles[yy * WORLD_W + xx])) return true;
      }
    }
    return false;
  }

  /** The value tile `v` (kind + flags) has at (x, y): with the look for that place stamped on. */
  withLook(x: number, y: number, v: number): number {
    return (withoutLook(v) | (lookAt(this.base, x, y, v & LOMASK) << LOOK_SHIFT)) >>> 0;
  }

  /** Set a tile (its look is stamped here); marks the chunk dirty and queues the change for broadcast. No-op if unchanged. */
  set(x: number, y: number, v: number): void {
    const i = y * WORLD_W + x;
    v = this.withLook(x, y, v);
    const old = this.tiles[i];
    if (old === v) return;
    const cx = Math.floor(x / CHUNK),
      cy = Math.floor(y / CHUNK);
    if (!this.pristine.has(chunkIndex(cx, cy))) this.pristine.set(chunkIndex(cx, cy), this.chunkView(cx, cy));
    this.tiles[i] = v;
    if (this.trees >= 0 && isTree(old) !== isTree(v)) this.trees += isTree(v) ? 1 : -1;
    // Rail networks only care about rail tiles and the zones that touch them: a zone/house change only
    // dirties them when there is track next to it (zone growth elsewhere happens every tick).
    if (isRail(old) !== isRail(v) || (zoneLike(old) !== zoneLike(v) && this.railAround(x, y))) this.railDirty = true;
    const ci = chunkIndex(cx, cy);
    this.dirty.add(ci);
    this.mapDirty.add(ci);
    let arr = this.pending.get(ci);
    if (!arr) {
      arr = [];
      this.pending.set(ci, arr);
    }
    arr.push(x, y, v);
    this.landCache[ci] = -1;
  }

  /**
   * Put every chunk that was built on back as boot left it (from `pristine`) and forget all edits: no custom
   * buildings, nothing dirty or pending (devReset; the generated landscape is kept, so this takes milliseconds).
   * Restored chunks are marked for the zoomed-out map, which then catches up as usual.
   */
  resetToBoot(): number {
    const n = this.pristine.size;
    for (const [ci, view] of this.pristine) {
      const { cx, cy } = chunkCoords(ci);
      const base = cy * CHUNK * WORLD_W + cx * CHUNK;
      for (let dy = 0; dy < CHUNK; dy++) this.tiles.set(view.subarray(dy * CHUNK, dy * CHUNK + CHUNK), base + dy * WORLD_W);
      this.landCache[ci] = -1;
      this.mapDirty.add(ci);
    }
    this.pristine.clear();
    this.dirty.clear();
    this.pending.clear();
    this.loaded.clear();
    this.railDirty = true;
    this.buildings.clear();
    this.trees = -1;
    return n;
  }

  /** Tree tiles in the whole world (the climate's forest carbon): counted once, then kept up to date by set(). */
  treeCount(): number {
    if (this.trees < 0) {
      let n = 0;
      const t = this.tiles;
      for (let i = 0; i < t.length; i++) if (isTree(t[i])) n++;
      this.trees = n;
    }
    return this.trees;
  }
  /** -1: not counted yet (or a bulk load since) */
  private trees = -1;

  /** Copy of a chunk's tiles, row-major CHUNK*CHUNK, for sending/saving. */
  chunkView(cx: number, cy: number): Uint32Array {
    const out = new Uint32Array(CHUNK * CHUNK);
    const base = cy * CHUNK * WORLD_W + cx * CHUNK;
    for (let dy = 0; dy < CHUNK; dy++) {
      out.set(this.tiles.subarray(base + dy * WORLD_W, base + dy * WORLD_W + CHUNK), dy * CHUNK);
    }
    return out;
  }

  /** Read ice.bin (seasonal ice); false when there is none. A file of the wrong size stops the server. */
  loadIce(file: string): boolean {
    if (!fs.existsSync(file)) return false;
    const buf = fs.readFileSync(file);
    const n = (WORLD_W / ICE_BLOCK) * (WORLD_H / ICE_BLOCK);
    if (buf.length !== n * 2) throw new Error(`${file} has ${buf.length} bytes, expected ${n * 2} (a Uint16 per ${ICE_BLOCK}x${ICE_BLOCK} tiles)`);
    this.iceMonths = new Uint16Array(n);
    for (let i = 0; i < n; i++) this.iceMonths[i] = buf.readUInt16LE(i * 2);
    return true;
  }

  /**
   * Freeze and thaw the water for month `m` (0 = January) from iceMonths: the frozen bits in `base`, then the looks
   * of the tiles that changed and their neighbours (the borders between ice and open water). Tiles change only in
   * memory: nothing is saved (looks never are) or queued; the caller re-sends the chunks to whoever watches them.
   * Returns the chunks that changed.
   */
  applyIceMonth(m: number): Set<ChunkIndex> {
    const touched = new Set<ChunkIndex>();
    const ice = this.iceMonths;
    this.iceMonth = m;
    if (!ice) return touched;
    const b = this.base,
      BW = WORLD_W / ICE_BLOCK;
    const changed: number[] = [];
    for (let by = 0; by < WORLD_H / ICE_BLOCK; by++)
      for (let bx = 0; bx < BW; bx++) {
        const want = ((ice[by * BW + bx] >> m) & 1) === 1;
        for (let dy = 0; dy < ICE_BLOCK; dy++) {
          const row = (by * ICE_BLOCK + dy) * WORLD_W + bx * ICE_BLOCK;
          for (let dx = 0; dx < ICE_BLOCK; dx++) {
            const i = row + dx;
            if (!(b[i] & BASE_WATER) || ((b[i] & BASE_FROZEN) !== 0) === want) continue;
            b[i] ^= BASE_FROZEN;
            changed.push(i);
          }
        }
      }
    for (const i of changed) {
      const x = i % WORLD_W,
        y = (i - x) / WORLD_W;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(WORLD_H - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(WORLD_W - 1, x + 1); xx++) {
          const j = yy * WORLD_W + xx;
          this.tiles[j] = this.withLook(xx, yy, this.tiles[j]);
        }
      touched.add(chunkIndex(Math.floor(x / CHUNK), Math.floor(y / CHUNK)));
    }
    return touched;
  }

  /** Water here is frozen (this month, with seasonal ice; otherwise ice for at least half of the year): ships can't
   *  cross it and it isn't open water for ports or offshore wind. */
  frozen(x: number, y: number): boolean {
    return baseIsFrozen(this.base[y * WORLD_W + x]);
  }

  /** Overlay saved chunk data without marking dirty or broadcasting (boot only). */
  loadChunk(cx: number, cy: number, data: Uint32Array): void {
    if (!this.pristine.has(chunkIndex(cx, cy))) this.pristine.set(chunkIndex(cx, cy), this.chunkView(cx, cy));
    const base = cy * CHUNK * WORLD_W + cx * CHUNK;
    for (let dy = 0; dy < CHUNK; dy++) {
      this.tiles.set(data.subarray(dy * CHUNK, dy * CHUNK + CHUNK), base + dy * WORLD_W);
    }
    this.stampLooks(cx * CHUNK, cy * CHUNK, CHUNK, CHUNK); // saves made before a look change still draw right
    this.landCache[chunkIndex(cx, cy)] = -1;
    this.loaded.add(chunkIndex(cx, cy));
    this.trees = -1;
  }

  /** Stamp the right look on every tile of a rectangle (boot: after building the landscape, and on loaded chunks). */
  stampLooks(x0: number, y0: number, w: number, h: number): void {
    const t = this.tiles;
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const i = y * WORLD_W + x;
        t[i] = this.withLook(x, y, t[i]);
      }
  }

  /** Number of non-water tiles in a chunk (lazily cached). */
  landCount(cx: number, cy: number): number {
    const ci = chunkIndex(cx, cy);
    let n = this.landCache[ci];
    if (n >= 0) return n;
    n = 0;
    const base = cy * CHUNK * WORLD_W + cx * CHUNK;
    const t = this.tiles;
    for (let dy = 0; dy < CHUNK; dy++) {
      const row = base + dy * WORLD_W;
      for (let dx = 0; dx < CHUNK; dx++) {
        const id = t[row + dx] & LOMASK;
        if (id < WATER_LOW || id > WATER_HIGH) n++;
      }
    }
    this.landCache[ci] = n;
    return n;
  }

  /** Terrain-wise claimable (at least `min` land tiles; see minLandToClaim). Ownership is checked by Players. */
  hasEnoughLand(cx: number, cy: number, min = MIN_LAND_TILES_TO_CLAIM): boolean {
    return this.landCount(cx, cy) >= min;
  }
}

// ---------------------------------------------------------------------------
// Boot: base.bin -> tiles, then Micropolis-style shoreline and tree smoothing.
// ---------------------------------------------------------------------------

export function loadBaseOrFallback(file: string, version = BASE_VERSION): Uint8Array {
  if (fs.existsSync(file)) {
    const buf = fs.readFileSync(file);
    if (buf.length !== WORLD_W * WORLD_H)
      throw new Error(`${file} has ${buf.length} bytes, expected ${WORLD_W * WORLD_H}: regenerate it with \`npm run gen:world\``);
    log(`Loaded base world ${file} (${(buf.length / 1e6).toFixed(1)} MB)`);
    const base = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
    if (version === 1) {
      // the `main` branch's world (water, land or forest a tile): converted as it loads, all of it temperate
      for (let i = 0; i < base.length; i++) base[i] = fromBaseV1(base[i]);
      log(`${file} is a version 1 world (no biomes): converted, all temperate`);
    }
    return base;
  } else {
    warn(`${file} not found. Run \`npm run gen:world\` to build the Earth map. Using a tiny deterministic noise world for now.`);
  }
  return timed('Generated fallback noise world', generateFallbackBase);
}

/** Deterministic value-noise world so the server runs standalone without data/world/base.bin. */
export function generateFallbackBase(): Uint8Array {
  const out = new Uint8Array(WORLD_W * WORLD_H);
  const hash = (ix: number, iy: number, seed: number): number => {
    let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, cell: number, seed: number): number => {
    const gx = x / cell,
      gy = y / cell;
    const ix = Math.floor(gx),
      iy = Math.floor(gy);
    const fx = smooth(gx - ix),
      fy = smooth(gy - iy);
    const a = hash(ix, iy, seed),
      b = hash(ix + 1, iy, seed),
      c = hash(ix, iy + 1, seed),
      d = hash(ix + 1, iy + 1, seed);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  for (let y = 0; y < WORLD_H; y++) {
    const polar = Math.abs(y / WORLD_H - 0.5) * 2; // 0 equator .. 1 poles
    for (let x = 0; x < WORLD_W; x++) {
      const i = y * WORLD_W + x;
      const n = noise(x, y, 96, 1) * 0.6 + noise(x, y, 24, 2) * 0.3 + noise(x, y, 6, 3) * 0.1;
      const biome = polar > 0.85 ? Biome.Snow : polar > 0.7 ? Biome.Boreal : Biome.Temperate;
      if (n + (polar > 0.9 ? 0.2 : 0) <= 0.52) {
        out[i] = BASE_WATER | biome;
        continue;
      }
      const f = noise(x, y, 20, 4);
      out[i] = biome | (f > 0.58 && biome !== Biome.Snow ? BASE_TREES : 0);
    }
  }
  return out;
}

export function buildFromBase(world: World, base: Uint8Array): void {
  const t = world.tiles;
  const woods = WOODS | BLBNBIT;
  world.base = base;
  for (let i = 0; i < t.length; i++) {
    const b = base[i];
    t[i] = b & BASE_WATER ? RIVER : baseIsForest(b) ? woods : DIRT;
  }
}

/**
 * Shoreline smoothing (Micropolis generate.cpp smoothRiver): every RIVER tile becomes the edge
 * tile from RIVER_EDGE_TABLE indexed by which 4-neighbours are water (N:1 E:2 S:4 W:8).
 * The world boundary counts as water. Odd (x^y) tiles use the +1 variant for variety, as Micropolis does.
 * In-place single pass is safe: outputs are still water tiles, so later neighbour reads stay correct.
 */
export function smoothRivers(world: World): void {
  const t = world.tiles;
  const W = WORLD_W,
    H = WORLD_H;
  const isWaterV = (v: number): boolean => {
    const id = v & LOMASK;
    return id >= WATER_LOW && id <= WATER_HIGH;
  };
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      if ((t[i] & LOMASK) !== RIVER) continue;
      let idx = 0;
      if (y === 0 || isWaterV(t[i - W])) idx |= 1;
      if (x === W - 1 || isWaterV(t[i + 1])) idx |= 2;
      if (y === H - 1 || isWaterV(t[i + W])) idx |= 4;
      if (x === 0 || isWaterV(t[i - 1])) idx |= 8;
      let v = RIVER_EDGE_TABLE[idx];
      if ((v & LOMASK) !== RIVER && (x ^ y) & 1) v += 1;
      t[i] = v;
    }
  }
}

/**
 * Tree smoothing (Micropolis generate.cpp smoothTrees): a tree tile becomes TREE_EDGE_TABLE[neighbour
 * woods mask]; 0 removes the tree (dirt), any other value != WOODS gets -8 on odd (x+y). Trees keep BLBNBIT.
 * In-place like Micropolis (results depend on scan order, which is fine for terrain).
 */
export function smoothTrees(world: World): void {
  const t = world.tiles;
  const W = WORLD_W,
    H = WORLD_H;
  const isTreeV = (v: number): boolean => {
    const id = v & LOMASK;
    return id >= WOODS_LOW && id <= WOODS_HIGH;
  };
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      if (!isTreeV(t[i])) continue;
      let idx = 0;
      if (y > 0 && isTreeV(t[i - W])) idx |= 1;
      if (x < W - 1 && isTreeV(t[i + 1])) idx |= 2;
      if (y < H - 1 && isTreeV(t[i + W])) idx |= 4;
      if (x > 0 && isTreeV(t[i - 1])) idx |= 8;
      let v = TREE_EDGE_TABLE[idx];
      if (v === 0) {
        t[i] = DIRT;
        continue;
      }
      if (v !== WOODS && (x + y) & 1) v -= 8;
      t[i] = v | BLBNBIT;
    }
  }
}

/** The base.bin layout this server reads (base.json "version"; a world without one is version 1, converted on load). */
export const BASE_VERSION = 2;

export function bootWorld(baseFile: string, version = BASE_VERSION): World {
  const world = new World();
  const base = loadBaseOrFallback(baseFile, version);
  timed('Base -> tiles', () => buildFromBase(world, base));
  timed('Shoreline smoothing', () => smoothRivers(world));
  timed('Tree smoothing', () => smoothTrees(world));
  timed('Looks', () => world.stampLooks(0, 0, WORLD_W, WORLD_H));
  return world;
}

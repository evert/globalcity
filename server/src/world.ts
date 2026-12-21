// World state: one Uint32Array of tile values for the whole Earth: the tile kind (bits 0-15) and its flags (16-21:
// ZONEBIT, PWRBIT, ...), and the landscape it was generated from (base). How a tile looks (its biome's colours, the
// borders) is the client's business: it gets each chunk's landscape with the tiles (chunkTerrain).

import fs from 'node:fs';
import { Buildings } from './buildings.ts';
import {
  withoutLook,
  WORLD_W,
  WORLD_H,
  CHUNK,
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
  BASE_VERSION,
  BASE_TREES,
  BASE_FROZEN,
  ICE_BLOCK,
  Biome,
  baseIsFrozen,
  baseIsForest,
  fromBaseV1,
  ringWidth,
  isBuried,
  isWater,
  buriedPiece,
  CONDBIT,
  BULLBIT,
} from '@globalcity/shared';
import { log, warn, timed } from './util.ts';

/** Chunk index = cy * world.CX + cx (World.ci); used as a compact Map/Set key everywhere on the server. */
export type ChunkIndex = number;
const zoneLike = (v: number): boolean => isZoneTile(v) || isHouse(v);

export class World {
  /** Its size: tiles across and down, and chunks (the configured world's, the Earth's, unless given). */
  readonly W: number;
  readonly H: number;
  readonly CX: number;
  readonly CY: number;
  readonly tiles: Uint32Array;
  /** The generated landscape (base.bin, see shared/terrain.ts): biome, forest, water, frozen. Never changes, but
   *  for the frozen bit of water with seasonal ice (iceMonths): that one is this month's (applyIceMonth). */
  base: Uint8Array;
  /** Seasonal ice (ice.bin): a 12-month frozen mask per ICE_BLOCK x ICE_BLOCK tiles, or null (the frozen bit then
   *  stays as generated: ice for half the year or more). */
  iceMonths: Uint16Array | null = null;
  /** the month (0 = January) the water's frozen bits are for; -1 before applyIceMonth */
  iceMonth = -1;
  /** custom-building layer (non-square buildings drawn as images) */
  readonly buildings: Buildings;
  /** Buried power lines (y * W + x): bare, or under what was built on them since. A tile here conducts whatever stands
   *  on it, and shows the line again when it is bare ground once more (set). Saved in buried.json. */
  readonly buried = new Set<number>();
  /** `buried` changed since the last save */
  buriedDirty = false;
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
  private landCache: Int32Array;

  constructor(w = WORLD_W, h = WORLD_H) {
    this.W = w;
    this.H = h;
    this.buildings = new Buildings(w);
    this.CX = w / CHUNK;
    this.CY = h / CHUNK;
    this.tiles = new Uint32Array(w * h);
    this.base = new Uint8Array(w * h);
    this.landCache = new Int32Array(this.CX * this.CY).fill(-1);
  }

  /** Is (cx, cy) a chunk of this world? */
  validChunk(cx: number, cy: number): boolean {
    return Number.isInteger(cx) && Number.isInteger(cy) && cx >= 0 && cy >= 0 && cx < this.CX && cy < this.CY;
  }

  /** A chunk index's chunk in this world (ci). */
  coords(ci: ChunkIndex): { cx: number; cy: number } {
    return { cx: ci % this.CX, cy: Math.floor(ci / this.CX) };
  }

  /** A chunk's index in this world. */
  ci(cx: number, cy: number): ChunkIndex {
    return cy * this.CX + cx;
  }

  get(x: number, y: number): number {
    return this.tiles[y * this.W + x];
  }

  /** Any rail tile within 3 tiles of (x,y)? (A 3x3 zone touching rail has track within 3 of each of its tiles.) */
  private railAround(x: number, y: number): boolean {
    for (let dy = -3; dy <= 3; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= this.H) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < this.W && isRail(this.tiles[yy * this.W + xx])) return true;
      }
    }
    return false;
  }

  /** Set a tile (kind + flags); marks the chunk dirty and queues the change for broadcast. No-op if unchanged. */
  set(x: number, y: number, v: number): void {
    const i = y * this.W + x;
    v = withoutLook(v);
    // a buried power line: laid (its shape from the lines beside it), or something on it that now conducts, or bare
    // ground again that shows it (water, which can't hold one, ends it)
    let linked = false;
    if (isBuried(v)) {
      linked = !this.buried.has(i);
      if (linked) this.buried.add(i);
      v = (v & ~LOMASK) | buriedPiece(this, x, y) | CONDBIT;
    } else if (this.buried.size && this.buried.has(i)) {
      if ((v & LOMASK) === DIRT) v = (v & ~LOMASK) | buriedPiece(this, x, y) | CONDBIT | BULLBIT;
      else if (isWater(v)) linked = this.buried.delete(i);
      else v |= CONDBIT;
    }
    if (linked) {
      this.buriedDirty = true;
      this.relinkBuried(x, y);
    }
    const old = this.tiles[i];
    if (old === v) return;
    const cx = Math.floor(x / CHUNK),
      cy = Math.floor(y / CHUNK);
    if (!this.pristine.has(this.ci(cx, cy))) this.pristine.set(this.ci(cx, cy), this.chunkView(cx, cy));
    this.tiles[i] = v;
    if (this.trees >= 0 && isTree(old) !== isTree(v)) this.trees += isTree(v) ? 1 : -1;
    // Rail networks only care about rail tiles and the zones that touch them: a zone/house change only
    // dirties them when there is track next to it (zone growth elsewhere happens every tick).
    if (isRail(old) !== isRail(v) || (zoneLike(old) !== zoneLike(v) && this.railAround(x, y))) this.railDirty = true;
    const ci = this.ci(cx, cy);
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

  /** Is a buried power line at (x, y), bare or under something? */
  buriedAt(x: number, y: number): boolean {
    return this.buried.has(y * this.W + x);
  }

  /** Take away the buried power line at (x, y): a bare one leaves dirt; one under something leaves it as it is, but
   *  no longer conducting unless it would anyway. */
  unbury(x: number, y: number): void {
    const i = y * this.W + x;
    if (!this.buried.delete(i)) return;
    this.buriedDirty = true;
    const v = this.tiles[i];
    if (isBuried(v)) this.set(x, y, DIRT);
    this.relinkBuried(x, y);
  }

  /** The bare buried lines beside (x, y) take their shape again (one there came or went). */
  private relinkBuried(x: number, y: number): void {
    for (const [nx, ny] of [
      [x, y - 1],
      [x + 1, y],
      [x, y + 1],
      [x - 1, y],
    ])
      if (nx >= 0 && ny >= 0 && nx < this.W && ny < this.H && isBuried(this.tiles[ny * this.W + nx])) this.set(nx, ny, this.tiles[ny * this.W + nx]);
  }

  /** The buried lines to save (tile indexes, sorted). */
  buriedList(): number[] {
    return [...this.buried].sort((a, b) => a - b);
  }
  /** The buried lines as saved. */
  loadBuried(list: unknown): void {
    this.buried.clear();
    if (Array.isArray(list)) for (const i of list) if (Number.isInteger(i) && i >= 0 && i < this.tiles.length) this.buried.add(i);
  }

  /** Put chunk (cx, cy) back to its untouched landscape (from `pristine`), tile by tile so the change is saved and
   *  broadcast like any edit, and remove the custom buildings on it (admin: reset a city). Returns the tiles changed. */
  restoreChunk(cx: number, cy: number): number {
    const gone = new Set<ReturnType<Buildings['at']>>();
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++) for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) gone.add(this.buildings.at(x, y));
    for (const b of gone) if (b) this.buildings.remove(b);
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) if (this.buried.delete(y * this.W + x)) this.buriedDirty = true;
    const view = this.pristine.get(this.ci(cx, cy));
    if (!view) return 0; // never built on
    let n = 0;
    for (let dy = 0; dy < CHUNK; dy++)
      for (let dx = 0; dx < CHUNK; dx++) {
        const x = cx * CHUNK + dx,
          y = cy * CHUNK + dy,
          v = view[dy * CHUNK + dx];
        if (this.get(x, y) !== v) {
          this.set(x, y, v);
          n++;
        }
      }
    return n;
  }

  /**
   * Put every chunk that was built on back as boot left it (from `pristine`) and forget all edits: no custom
   * buildings, nothing dirty or pending (devReset; the generated landscape is kept, so this takes milliseconds).
   * Restored chunks are marked for the zoomed-out map, which then catches up as usual.
   */
  resetToBoot(): number {
    const n = this.pristine.size;
    for (const [ci, view] of this.pristine) {
      const cx = ci % this.CX,
        cy = Math.floor(ci / this.CX);
      const base = cy * CHUNK * this.W + cx * CHUNK;
      for (let dy = 0; dy < CHUNK; dy++) this.tiles.set(view.subarray(dy * CHUNK, dy * CHUNK + CHUNK), base + dy * this.W);
      this.landCache[ci] = -1;
      this.mapDirty.add(ci);
    }
    this.pristine.clear();
    this.dirty.clear();
    this.pending.clear();
    this.loaded.clear();
    this.railDirty = true;
    this.buildings.clear();
    this.buried.clear();
    this.buriedDirty = false;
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
    const base = cy * CHUNK * this.W + cx * CHUNK;
    for (let dy = 0; dy < CHUNK; dy++) {
      out.set(this.tiles.subarray(base + dy * this.W, base + dy * this.W + CHUNK), dy * CHUNK);
    }
    return out;
  }

  /** Read ice.bin (seasonal ice); false when there is none. A file of the wrong size stops the server. */
  loadIce(file: string): boolean {
    if (!fs.existsSync(file)) return false;
    const buf = fs.readFileSync(file);
    const n = (this.W / ICE_BLOCK) * (this.H / ICE_BLOCK);
    if (buf.length !== n * 2) throw new Error(`${file} has ${buf.length} bytes, expected ${n * 2} (a Uint16 per ${ICE_BLOCK}x${ICE_BLOCK} tiles)`);
    this.iceMonths = new Uint16Array(n);
    for (let i = 0; i < n; i++) this.iceMonths[i] = buf.readUInt16LE(i * 2);
    return true;
  }

  /**
   * Freeze and thaw the water for month `m` (0 = January) from iceMonths: the frozen bits in `base`. Nothing is
   * saved or queued; the caller re-sends the chunks whose landscape changed (with their ring: chunkTerrain) to
   * whoever watches them. Returns those chunks.
   */
  applyIceMonth(m: number): Set<ChunkIndex> {
    const touched = new Set<ChunkIndex>();
    const ice = this.iceMonths;
    this.iceMonth = m;
    if (!ice) return touched;
    const b = this.base,
      BW = this.W / ICE_BLOCK;
    const changed: number[] = [];
    for (let by = 0; by < this.H / ICE_BLOCK; by++)
      for (let bx = 0; bx < BW; bx++) {
        const want = ((ice[by * BW + bx] >> m) & 1) === 1;
        for (let dy = 0; dy < ICE_BLOCK; dy++) {
          const row = (by * ICE_BLOCK + dy) * this.W + bx * ICE_BLOCK;
          for (let dx = 0; dx < ICE_BLOCK; dx++) {
            const i = row + dx;
            if (!(b[i] & BASE_WATER) || ((b[i] & BASE_FROZEN) !== 0) === want) continue;
            b[i] ^= BASE_FROZEN;
            changed.push(i);
          }
        }
      }
    for (const i of changed) {
      const x = i % this.W,
        y = (i - x) / this.W;
      // its chunk, and a neighbour's whose ring it is in
      for (let yy = Math.max(0, y - 1); yy <= Math.min(this.H - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(this.W - 1, x + 1); xx++) touched.add(this.ci(Math.floor(xx / CHUNK), Math.floor(yy / CHUNK)));
    }
    return touched;
  }

  /** Water here is frozen (this month, with seasonal ice; otherwise ice for at least half of the year): ships can't
   *  cross it and it isn't open water for ports or offshore wind. */
  frozen(x: number, y: number): boolean {
    return baseIsFrozen(this.base[y * this.W + x]);
  }

  /** Overlay saved chunk data without marking dirty or broadcasting (boot only). */
  loadChunk(cx: number, cy: number, data: Uint32Array): void {
    if (!this.pristine.has(this.ci(cx, cy))) this.pristine.set(this.ci(cx, cy), this.chunkView(cx, cy));
    const base = cy * CHUNK * this.W + cx * CHUNK;
    for (let dy = 0; dy < CHUNK; dy++) {
      this.tiles.set(data.subarray(dy * CHUNK, dy * CHUNK + CHUNK), base + dy * this.W);
    }
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) this.tiles[y * this.W + x] = withoutLook(this.tiles[y * this.W + x]); // (old saves' look bits)
    this.landCache[this.ci(cx, cy)] = -1;
    this.loaded.add(this.ci(cx, cy));
    this.trees = -1;
  }

  /** The landscape of chunk (cx, cy) and a tile all round it (ringWidth(CHUNK) square, see looks.ts): what the
   *  client draws its tiles' looks from. Beyond the world's edge, the edge tile again. */
  chunkTerrain(cx: number, cy: number): Uint8Array {
    const w = ringWidth(CHUNK),
      out = new Uint8Array(w * w);
    for (let dy = -1; dy <= CHUNK; dy++) {
      const y = Math.min(this.H - 1, Math.max(0, cy * CHUNK + dy));
      for (let dx = -1; dx <= CHUNK; dx++) {
        const x = Math.min(this.W - 1, Math.max(0, cx * CHUNK + dx));
        out[(dy + 1) * w + dx + 1] = this.base[y * this.W + x];
      }
    }
    return out;
  }

  /** Number of non-water tiles in a chunk (lazily cached). */
  landCount(cx: number, cy: number): number {
    const ci = this.ci(cx, cy);
    let n = this.landCache[ci];
    if (n >= 0) return n;
    n = 0;
    const base = cy * CHUNK * this.W + cx * CHUNK;
    const t = this.tiles;
    for (let dy = 0; dy < CHUNK; dy++) {
      const row = base + dy * this.W;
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

export function loadBaseOrFallback(file: string, version = BASE_VERSION, w = WORLD_W, h = WORLD_H): Uint8Array {
  if (fs.existsSync(file)) {
    const buf = fs.readFileSync(file);
    if (buf.length !== w * h) throw new Error(`${file} has ${buf.length} bytes, expected ${w * h}: regenerate it with \`npm run gen:world\``);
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
  return timed('Generated fallback noise world', () => generateFallbackBase(w, h));
}

/** Deterministic value-noise world so the server runs standalone without data/world/base.bin. */
export function generateFallbackBase(w = WORLD_W, h = WORLD_H): Uint8Array {
  const out = new Uint8Array(w * h);
  const hash = (ix: number, iy: number, seed: number): number => {
    let v = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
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
  for (let y = 0; y < h; y++) {
    const polar = Math.abs(y / h - 0.5) * 2; // 0 equator .. 1 poles
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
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
  const W = world.W,
    H = world.H;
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
  const W = world.W,
    H = world.H;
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

/** The base.bin layout this server reads (shared/src/terrain.ts). */
export { BASE_VERSION };

/** Load a world from its base.bin: the configured world (the Earth) unless another size is given. */
export function bootWorld(baseFile: string, version = BASE_VERSION, size?: { w: number; h: number }): World {
  const world = new World(size?.w, size?.h);
  const base = loadBaseOrFallback(baseFile, version, world.W, world.H);
  timed('Base -> tiles', () => buildFromBase(world, base));
  timed('Shoreline smoothing', () => smoothRivers(world));
  timed('Tree smoothing', () => smoothTrees(world));
  return world;
}

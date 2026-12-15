// The rover (docs/moon-survival.md, "Ice and the rover"): a base doesn't know where its ice is until its rover finds
// some, and until then it can't pack or place an ice mine. The rover garage carries one rover; placed, powered and
// given a driver, the garage sends it out over the base's plot (by day, unless its night switch says otherwise), and
// every stretch of driving it may find ice.
//
// Its way over the plot is worked out here from a seed, the garage's place and the modules standing on the plot, so
// the server only says how long it has driven: every page draws it in the same place (renderer.ts), and the server
// finds the spot it found ice at the same way. Pure: no clock; the randomness is the seed's.
import { CHUNK } from './constants.ts';
import { LIFE_STEP_MS } from './lunarlife.ts';

/** How fast the rover drives, tiles an hour (a tile every 3 s: slow enough to watch). */
export const ROVER_TILES_PER_H = 1200;
/** A stretch of driving: one roll for ice (the life steps', so a base advanced in pieces rolls the same). */
export const ROVER_STRETCH_MS = LIFE_STEP_MS;
/** The k-th stretch driven finds ice with the chance k / ICE_STRETCHES: 1 in 72 at first, more and more likely the
 *  more of the plot it has seen. Half the rovers find it within 1 h 40 min of driving, nine in ten within 2 h 50 min,
 *  and every one by 12 h (ICE_STRETCHES stretches). */
export const ICE_STRETCHES = 72;
export const iceOdds = (k: number): number => Math.max(0, Math.min(1, k / ICE_STRETCHES));
/** The most a rover drives before it finds ice: its way is never longer than this. */
export const ROVER_MAX_MS = ICE_STRETCHES * ROVER_STRETCH_MS;
/** Tiles from the plot's edge the rover keeps off (its neighbours'). */
export const ROVER_MARGIN = 2;
/** Tiles driven in `ms` of driving. */
export const roverTiles = (ms: number): number => (Math.max(0, ms) / 3_600_000) * ROVER_TILES_PER_H;
/** Why the ice mine can't be packed or placed until the base has found ice (the Launch panel shows it with a 🔒). */
export const ICE_LOCK = 'Find ice first: send out a rover';

/** A base's rover as every page sees it (MoonBaseInfo.rover): enough to draw it where it is. */
export interface RoverInfo {
  /** the garage it drives from (its top-left tile) */
  x: number;
  y: number;
  seed: number;
  /** ms driven, all told, as of `at` (the server's clock) */
  driven: number;
  at: number;
  /** out driving from `at` on (false: parked in its garage) */
  out: boolean;
}
/** Where a base found its ice (MoonBaseInfo.ice): the tile and when (a base that had an ice mine before rovers: no
 *  tile, at 0). */
export interface IceFind {
  x?: number;
  y?: number;
  at: number;
}
/** How long the rover has driven at `now`, ms (as far as ROVER_MAX_MS). */
export const roverDriven = (r: RoverInfo, now: number): number => Math.min(ROVER_MAX_MS, r.driven + (r.out ? Math.max(0, now - r.at) : 0));

/** A footprint on the plot the rover drives round (a module's). */
export interface RoverBlock {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RoverPos {
  /** the tile it's on, with how far it is towards the next (its middle is x + 0.5, y + 0.5) */
  x: number;
  y: number;
  /** which way it faces: east (1) or west (-1); driving north or south it keeps the way it last faced */
  facing: 1 | -1;
}

/** The plot's tiles the rover may drive on: inside the margin, not under a module. */
function freeGrid(cx: number, cy: number, blocks: readonly RoverBlock[]): Uint8Array {
  const free = new Uint8Array(CHUNK * CHUNK);
  for (let y = ROVER_MARGIN; y < CHUNK - ROVER_MARGIN; y++) for (let x = ROVER_MARGIN; x < CHUNK - ROVER_MARGIN; x++) free[y * CHUNK + x] = 1;
  const x0 = cx * CHUNK,
    y0 = cy * CHUNK;
  for (const b of blocks)
    for (let y = Math.max(0, b.y - y0); y < Math.min(CHUNK, b.y - y0 + b.h); y++)
      for (let x = Math.max(0, b.x - x0); x < Math.min(CHUNK, b.x - x0 + b.w); x++) free[y * CHUNK + x] = 0;
  return free;
}

/** A small seeded generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A rover's way over its base's plot (cx, cy), from garage (gx, gy) (top-left tile, 3x2) round the modules
 * (`blocks`): it leaves by the door in the garage's west end, then drives a wandering line of straight runs along the
 * rows and columns, now near where it is, now across the plot, never under a module or into the margin. Worked out
 * as far as it is asked for, and no further than ROVER_MAX_MS of driving.
 */
export class RoverRoute {
  private readonly free: Uint8Array;
  private readonly rand: () => number;
  /** the corners of its way (plot tiles), and the tiles driven to each */
  private readonly pts: { x: number; y: number }[] = [];
  private readonly cum: number[] = [];
  /** boxed in: it can go nowhere from its last corner */
  private stuck = false;
  private readonly x0: number;
  private readonly y0: number;

  constructor(seed: number, gx: number, gy: number, cx: number, cy: number, blocks: readonly RoverBlock[]) {
    this.free = freeGrid(cx, cy, blocks);
    this.rand = rng(seed);
    this.x0 = cx * CHUNK;
    this.y0 = cy * CHUNK;
    const door = this.door(gx - this.x0, gy - this.y0);
    if (door) this.push(door.x, door.y);
    else {
      // (no free tile round its garage: it stays in)
      this.push(Math.max(0, Math.min(CHUNK - 1, gx - this.x0 - 1)), Math.max(0, Math.min(CHUNK - 1, gy - this.y0 + 1)));
      this.stuck = true;
    }
  }

  /** Where it is after driving `tiles` tiles (world tiles). */
  at(tiles: number): RoverPos {
    const d = Math.max(0, Math.min(tiles, roverTiles(ROVER_MAX_MS)));
    while (!this.stuck && this.cum[this.cum.length - 1] < d) this.extend();
    // the run it's on: the last corner at or before d
    let lo = 0,
      hi = this.cum.length - 1;
    if (d >= this.cum[hi]) lo = hi;
    else
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (this.cum[mid] <= d) lo = mid;
        else hi = mid;
      }
    const p = this.pts[lo],
      q = this.pts[Math.min(lo + 1, this.pts.length - 1)];
    const f = lo + 1 < this.pts.length ? Math.min(1, (d - this.cum[lo]) / Math.max(1e-9, this.cum[lo + 1] - this.cum[lo])) : 0;
    return { x: this.x0 + p.x + (q.x - p.x) * f, y: this.y0 + p.y + (q.y - p.y) * f, facing: this.facing(lo + 1 < this.pts.length ? lo : lo - 1) };
  }

  /** The tile it's on after `tiles` tiles, rounded to the nearest (where it found ice). */
  tileAt(tiles: number): { x: number; y: number } {
    const p = this.at(tiles);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  /** Its way home from world tile (x, y) to its garage's door, by the shortest way round the modules: the corners
   *  (world tiles), and the tiles to drive. */
  home(x: number, y: number): { pts: { x: number; y: number }[]; tiles: number } {
    const door = this.pts[0];
    const sx = x - this.x0,
      sy = y - this.y0;
    const ok = (i: number) => this.free[i] === 1;
    const prev = new Int32Array(CHUNK * CHUNK).fill(-1);
    const start = sy * CHUNK + sx,
      goal = door.y * CHUNK + door.x;
    const straight = { pts: [this.world(sx, sy), this.world(door.x, door.y)], tiles: Math.abs(sx - door.x) + Math.abs(sy - door.y) };
    if (sx < 0 || sy < 0 || sx >= CHUNK || sy >= CHUNK || !ok(start)) return straight;
    prev[start] = start;
    const queue = [start];
    for (let k = 0; k < queue.length && prev[goal] < 0; k++) {
      const i = queue[k],
        ix = i % CHUNK;
      for (const j of [i - CHUNK, i + CHUNK, ix > 0 ? i - 1 : -1, ix < CHUNK - 1 ? i + 1 : -1]) {
        if (j < 0 || j >= CHUNK * CHUNK || prev[j] >= 0 || !ok(j)) continue;
        prev[j] = i;
        queue.push(j);
      }
    }
    if (prev[goal] < 0) return straight;
    const cells: number[] = [];
    for (let i = goal; ; i = prev[i]) {
      cells.push(i);
      if (i === start) break;
    }
    cells.reverse();
    // (the corners only)
    const pts = [this.world(sx, sy)];
    for (let k = 1; k < cells.length - 1; k++) {
      const a = cells[k - 1],
        b = cells[k],
        c = cells[k + 1];
      if (b - a !== c - b) pts.push(this.world(b % CHUNK, Math.floor(b / CHUNK)));
    }
    if (cells.length > 1) pts.push(this.world(door.x, door.y));
    return { pts, tiles: cells.length - 1 };
  }

  /** Where it is `tiles` tiles into its way home from world tile (x, y) (where it found ice), or null once home. */
  homeAt(x: number, y: number, tiles: number): RoverPos | null {
    if (this.homeFrom?.x !== x || this.homeFrom.y !== y) this.homeFrom = { x, y, ...this.home(x, y) };
    const { pts } = this.homeFrom;
    if (tiles >= this.homeFrom.tiles) return null;
    let left = Math.max(0, tiles),
      facing: 1 | -1 = -1;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1],
        b = pts[k];
      const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (b.x !== a.x) facing = b.x > a.x ? 1 : -1;
      if (left <= len) {
        const f = len ? left / len : 0;
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, facing };
      }
      left -= len;
    }
    return null;
  }
  private homeFrom: { x: number; y: number; pts: { x: number; y: number }[]; tiles: number } | null = null;

  private world(x: number, y: number): { x: number; y: number } {
    return { x: this.x0 + x, y: this.y0 + y };
  }

  /** The tile it leaves its garage by: west of the garage's south-west tile (the hangar's door), else the first free
   *  tile round the garage. */
  private door(gx: number, gy: number): { x: number; y: number } | null {
    const round: [number, number][] = [
      [gx - 1, gy + 1],
      [gx - 1, gy],
      [gx, gy + 2],
      [gx + 1, gy + 2],
      [gx + 2, gy + 2],
      [gx + 3, gy + 1],
      [gx + 3, gy],
      [gx, gy - 1],
      [gx + 1, gy - 1],
      [gx + 2, gy - 1],
    ];
    for (const [x, y] of round) if (this.ok(x, y)) return { x, y };
    return null;
  }

  private ok(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < CHUNK && y < CHUNK && this.free[y * CHUNK + x] === 1;
  }

  private push(x: number, y: number): void {
    const last = this.pts[this.pts.length - 1];
    this.cum.push(last ? this.cum[this.cum.length - 1] + Math.abs(x - last.x) + Math.abs(y - last.y) : 0);
    this.pts.push({ x, y });
  }

  /** The way east or west along run `i` (from corner i to i + 1), or the last run that went either way. */
  private facing(i: number): 1 | -1 {
    for (let k = i; k >= 0; k--) {
      const dx = this.pts[k + 1].x - this.pts[k].x;
      if (dx) return dx > 0 ? 1 : -1;
    }
    return -1; // (out of the door: west)
  }

  /** Is the straight run from (ax, ay) to (bx, by) (along a row or a column) all free? */
  private clear(ax: number, ay: number, bx: number, by: number): boolean {
    const sx = Math.sign(bx - ax),
      sy = Math.sign(by - ay);
    for (let x = ax, y = ay; ;) {
      if (!this.ok(x, y)) return false;
      if (x === bx && y === by) return true;
      x += sx;
      y += sy;
    }
  }

  /** One more leg: to a free tile near by or anywhere on the plot, along its row then its column or the other way
   *  round, whichever is clear; or, boxed in, a step to any free tile beside it. */
  private extend(): void {
    const p = this.pts[this.pts.length - 1];
    const lo = ROVER_MARGIN,
      hi = CHUNK - 1 - ROVER_MARGIN;
    const pick = (c: number, r: number) => Math.max(lo, Math.min(hi, Math.round(c + (this.rand() * 2 - 1) * r)));
    for (let tries = 0; tries < 12; tries++) {
      const far = this.rand() < 0.35;
      const tx = far ? pick((lo + hi) / 2, (hi - lo) / 2) : pick(p.x, 14),
        ty = far ? pick((lo + hi) / 2, (hi - lo) / 2) : pick(p.y, 14);
      if (Math.abs(tx - p.x) + Math.abs(ty - p.y) < 4 || !this.ok(tx, ty)) continue;
      const rowFirst = this.rand() < 0.5;
      for (const row of rowFirst ? [true, false] : [false, true]) {
        const cx = row ? tx : p.x,
          cy = row ? p.y : ty;
        if (!this.clear(p.x, p.y, cx, cy) || !this.clear(cx, cy, tx, ty)) continue;
        if (cx !== p.x || cy !== p.y) this.push(cx, cy);
        if (cx !== tx || cy !== ty) this.push(tx, ty);
        return;
      }
    }
    const steps: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const k = Math.floor(this.rand() * 4);
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = steps[(k + i) % 4];
      if (this.ok(p.x + dx, p.y + dy)) return this.push(p.x + dx, p.y + dy);
    }
    this.stuck = true;
  }
}

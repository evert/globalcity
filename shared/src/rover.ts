// The rover (docs/moon-survival.md, "Ice and the rover"): a base doesn't know where its ice is until its rover finds
// some, and until then it can't pack or place an ice mine. The rover garage carries one rover; placed, powered and
// given a driver, the garage sends it out over the base's plot (by day, unless its night switch says otherwise), and
// every stretch of driving it may find ice. Once it has, it goes on surveying the plot for as long as it has a driver
// and power.
//
// Its way over the plot is worked out here from a seed, the garage's place and the modules standing on the plot, so
// the server only says how long it has driven: every page draws it in the same place (renderer.ts), and the server
// finds the spot it found ice at the same way. The driving is cut into trips of ROVER_TRIP_MS, out of the garage and
// back, each from its own seed: a page works out one trip's way, however long the rover has driven. Pure: no clock;
// the randomness is the seed's.
import { copy } from './copy/index.ts';
import { CHUNK } from './constants.ts';
import { LIFE_STEP_MS } from './lunarlife.ts';

/** How fast the rover drives, tiles an hour (a tile every 3 s: slow enough to watch). */
export const ROVER_TILES_PER_H = 1200;
/** A stretch of driving: one roll for ice (the life steps', so a base advanced in pieces rolls the same). */
export const ROVER_STRETCH_MS = LIFE_STEP_MS;
/** The k-th stretch driven finds ice with the chance k / ICE_STRETCHES: 1 in 72 at first, more and more likely the
 *  more of the plot it has seen. Half the rovers find it within 1 h 40 min of driving, nine in ten within 2 h 50 min,
 *  and every one by 12 h (ICE_STRETCHES stretches: ICE_SURE_MS). */
export const ICE_STRETCHES = 72;
export const iceOdds = (k: number): number => Math.max(0, Math.min(1, k / ICE_STRETCHES));
/** The most a rover drives before it finds ice. */
export const ICE_SURE_MS = ICE_STRETCHES * ROVER_STRETCH_MS;
/** A trip: the rover drives out of its garage, wanders over the plot and is back at its door by the trip's end (it
 *  waits there what's left of it), then sets out on the next, on a new way. Its driving time is cut into trips, each
 *  worked out from its own seed (roverTrip), so however long it drives, a page only ever works out one trip's way. */
export const ROVER_TRIP_MS = 2 * 3_600_000;
/** Tiles from the plot's edge the rover keeps off (its neighbours'). */
export const ROVER_MARGIN = 2;
/** Tiles driven in `ms` of driving. */
export const roverTiles = (ms: number): number => (Math.max(0, ms) / 3_600_000) * ROVER_TILES_PER_H;
/** Tiles in a trip. */
export const ROVER_TRIP_TILES = roverTiles(ROVER_TRIP_MS);
// ---- what it finds after the ice ----
/** The rover's surveying, once ice is found: every stretch it drives it may find something (FIND_ODDS), a rock
 *  sample for the world's research mostly, now and then a rich patch for a mine (DEPOSIT_SHARE of the finds, while
 *  the base has room for one: DEPOSITS_MAX marked, DEPOSITS_PER_KIND of a kind). About one find every two hours of
 *  driving. */
export const FIND_ODDS = 1 / 12;
export const DEPOSIT_SHARE = 0.2;
export const DEPOSITS_MAX = 6;
/** ... at most half of them of a kind: room is kept for the helium 3-rich ones, which it can only tell once Helium 3
 *  mining is researched. */
export const DEPOSITS_PER_KIND = DEPOSITS_MAX / 2;
/** A rich patch keeps this far (tiles, either way) from another of its kind: one nearer is just rock. */
export const DEPOSIT_SPACING = 4;
/** The finds the mayor's rover lists (the last few, newest first). */
export const SURVEY_LOG_MAX = 5;
export type DepositKind = 'ice' | 'he3';
export const DEPOSIT_NAMES: Record<DepositKind, string> = { ice: copy.rover.depositNames.ice, he3: copy.rover.depositNames.he3 };
/** Which mine digs a rich patch of each kind. */
export const DEPOSIT_MINE = { ice: 'icemine', he3: 'he3mine' } as const;
/** A rich patch: the tile its marker stands on; a mine on it or beside it digs RICH_BONUS more (lunarlife.ts). */
export interface Deposit {
  kind: DepositKind;
  x: number;
  y: number;
  at: number;
}
/** The rock samples, as likely as their weight; science each (times the server's research speed, as the labs'). The
 *  rarer ones are worth more; on average a sample gives about 490 science, so a rover's driver adds roughly a third of
 *  what a researcher in a lab does (720 an hour): about 240 an hour. */
export interface SampleKind {
  name: string;
  science: number;
  weight: number;
  /** rare: bigger news */
  rare?: boolean;
}
export const SAMPLES: readonly SampleKind[] = [
  { name: copy.rover.samples.anorthosite.name, science: 250, weight: 45 },
  { name: copy.rover.samples.basaltSample.name, science: 400, weight: 35 },
  { name: copy.rover.samples.orangeGlassBeads.name, science: 900, weight: 15, rare: true },
  { name: copy.rover.samples.meteoriteFragment.name, science: 2000, weight: 5, rare: true },
];
/** The sample at `u` (0 to 1) along the weights. */
export function sampleAt(u: number): SampleKind {
  const all = SAMPLES.reduce((t, k) => t + k.weight, 0);
  let left = u * all;
  for (const k of SAMPLES) if ((left -= k.weight) < 0) return k;
  return SAMPLES[SAMPLES.length - 1];
}
/** One of its last finds (SurveyInfo.log). */
export interface SurveyFind {
  kind: 'sample' | DepositKind;
  /** "orange glass beads", "an ice-rich patch" */
  what: string;
  /** a sample's science */
  science?: number;
  at: number;
}
/** What a base's rover found after the ice: a running total of the samples and their science (nothing kept of each),
 *  the rich patches (at most DEPOSITS_MAX) and the last SURVEY_LOG_MAX finds. */
export interface SurveyInfo {
  samples: number;
  science: number;
  deposits: Deposit[];
  log: SurveyFind[];
}
/** Does a module's footprint stand on or beside (edges and corners) tile (x, y)? */
export const touches = (m: { x: number; y: number; w: number; h: number }, d: { x: number; y: number }): boolean =>
  d.x >= m.x - 1 && d.x <= m.x + m.w && d.y >= m.y - 1 && d.y <= m.y + m.h;

/** Why the ice mine can't be packed or placed until the base has found ice (the Launch panel shows it with a 🔒). */
export const ICE_LOCK = copy.rover.iceLock;

/** A base's rover as every page sees it (MoonBaseInfo.rover): enough to draw it where it is. */
export interface RoverInfo {
  /** the garage it drives from (its top-left tile) */
  x: number;
  y: number;
  seed: number;
  /** ms driven, all told, as of `at` (the server's clock) */
  driven: number;
  at: number;
  /** out driving from `at` on (false: stopped where it is, or in its garage) */
  out: boolean;
}
/** Where a base found its ice (MoonBaseInfo.ice): the tile, when, and after how long a drive (a base that had an ice
 *  mine before rovers: no tile, at 0). */
export interface IceFind {
  x?: number;
  y?: number;
  at: number;
  /** ms its rover had driven then */
  driven?: number;
}
/** How long the rover has driven at `now`, ms. */
export const roverDriven = (r: RoverInfo, now: number): number => r.driven + (r.out ? Math.max(0, now - r.at) : 0);
/** The trips' ways come round again after this many (341 days of driving), so the server keeps a rover's driving
 *  time below ROVER_CYCLE_MS (moonbases.ts takes it off, once ice is found): nothing it saves grows for ever. */
export const ROVER_CYCLE_TRIPS = 4096;
export const ROVER_CYCLE_MS = ROVER_CYCLE_TRIPS * ROVER_TRIP_MS;
/** Which trip `driven` ms of driving is on: the seed of its way (from the rover's), and the tiles driven on it. */
export function roverTrip(seed: number, driven: number): { seed: number; tiles: number } {
  const trip = Math.floor(Math.max(0, driven) / ROVER_TRIP_MS);
  return { seed: mix(seed, trip % ROVER_CYCLE_TRIPS), tiles: roverTiles(Math.max(0, driven) - trip * ROVER_TRIP_MS) };
}
/** A seed for trip `n` of the rover with `seed` (a small hash: the trips' ways look nothing alike). */
function mix(seed: number, n: number): number {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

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
 * One trip of a rover over its base's plot (cx, cy), from garage (gx, gy) (top-left tile, 3x2) round the modules
 * (`blocks`): it leaves by the door in the garage's west end, drives a wandering line of straight runs along the rows
 * and columns, now near where it is, now across the plot, never under a module or into the margin, and comes back to
 * its door by the shortest way in time to end the trip (`tripTiles` long, at most). Worked out as far as it is asked
 * for: never more than one trip's corners.
 */
export class RoverRoute {
  private readonly free: Uint8Array;
  private readonly rand: () => number;
  /** the corners of its way (plot tiles), and the tiles driven to each */
  private readonly pts: { x: number; y: number }[] = [];
  private readonly cum: number[] = [];
  /** its way is all worked out: back at its door, or boxed in there */
  private ended = false;
  /** each free tile's distance from the door (-1: no way there), and the next tile on the way to it */
  private readonly dist: Int32Array;
  private readonly next: Int32Array;
  private readonly x0: number;
  private readonly y0: number;

  constructor(
    seed: number,
    gx: number,
    gy: number,
    cx: number,
    cy: number,
    blocks: readonly RoverBlock[],
    private readonly tripTiles = ROVER_TRIP_TILES,
  ) {
    this.free = freeGrid(cx, cy, blocks);
    this.rand = rng(seed);
    this.x0 = cx * CHUNK;
    this.y0 = cy * CHUNK;
    this.dist = new Int32Array(CHUNK * CHUNK).fill(-1);
    this.next = new Int32Array(CHUNK * CHUNK).fill(-1);
    const door = this.door(gx - this.x0, gy - this.y0);
    if (door) {
      this.push(door.x, door.y);
      this.paths(door.y * CHUNK + door.x);
    } else {
      // (no free tile round its garage: it stays in)
      this.push(Math.max(0, Math.min(CHUNK - 1, gx - this.x0 - 1)), Math.max(0, Math.min(CHUNK - 1, gy - this.y0 + 1)));
      this.ended = true;
    }
  }

  /** Where it is after driving `tiles` tiles of its trip (world tiles); back at its door from the trip's end on. */
  at(tiles: number): RoverPos {
    const d = Math.max(0, Math.min(tiles, this.tripTiles));
    while (!this.ended && this.cum[this.cum.length - 1] < d) this.extend();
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
    // (right on a corner it still faces the way it came)
    const run = lo + 1 < this.pts.length && (lo === 0 || d > this.cum[lo]) ? lo : lo - 1;
    return { x: this.x0 + p.x + (q.x - p.x) * f, y: this.y0 + p.y + (q.y - p.y) * f, facing: this.facing(run) };
  }

  /** The tile it's on after `tiles` tiles, rounded to the nearest (where it found something). */
  tileAt(tiles: number): { x: number; y: number } {
    const p = this.at(tiles);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  /** Back in its garage after `tiles` tiles of its trip: its way home driven (or boxed in at its door). */
  home(tiles: number): boolean {
    this.at(tiles);
    return this.ended && tiles >= this.cum[this.cum.length - 1];
  }

  /** The length of its trip's way, tiles (worked out to the end). */
  length(): number {
    this.at(this.tripTiles);
    return this.cum[this.cum.length - 1];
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

  /** The shortest ways back to the door (tile `goal`) from every free tile, round the modules. */
  private paths(goal: number): void {
    this.dist[goal] = 0;
    this.next[goal] = goal;
    const queue = [goal];
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k],
        ix = i % CHUNK;
      for (const j of [i - CHUNK, i + CHUNK, ix > 0 ? i - 1 : -1, ix < CHUNK - 1 ? i + 1 : -1]) {
        if (j < 0 || j >= CHUNK * CHUNK || this.dist[j] >= 0 || this.free[j] !== 1) continue;
        this.dist[j] = this.dist[i] + 1;
        this.next[j] = i;
        queue.push(j);
      }
    }
  }

  private ok(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < CHUNK && y < CHUNK && this.free[y * CHUNK + x] === 1;
  }

  private push(x: number, y: number): void {
    const last = this.pts[this.pts.length - 1];
    this.cum.push(last ? this.cum[this.cum.length - 1] + Math.abs(x - last.x) + Math.abs(y - last.y) : 0);
    this.pts.push({ x, y });
    // (its time all driven: it can only be back at its door, inTime saw to that)
    if (this.cum[this.cum.length - 1] >= this.tripTiles) this.ended = true;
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

  /** Can it drive `more` tiles to (x, y) and still be home by the trip's end? */
  private inTime(more: number, x: number, y: number): boolean {
    return this.cum[this.cum.length - 1] + more + this.dist[y * CHUNK + x] <= this.tripTiles;
  }

  /** One more leg: to a free tile near by or anywhere on the plot, along its row then its column or the other way
   *  round, whichever is clear; or, boxed in, a step to any free tile beside it; or, with the trip nearly over (or
   *  nowhere to go), home. */
  private extend(): void {
    const p = this.pts[this.pts.length - 1];
    const lo = ROVER_MARGIN,
      hi = CHUNK - 1 - ROVER_MARGIN;
    const pick = (c: number, r: number) => Math.max(lo, Math.min(hi, Math.round(c + (this.rand() * 2 - 1) * r)));
    for (let tries = 0; tries < 12; tries++) {
      const far = this.rand() < 0.35;
      const tx = far ? pick((lo + hi) / 2, (hi - lo) / 2) : pick(p.x, 14),
        ty = far ? pick((lo + hi) / 2, (hi - lo) / 2) : pick(p.y, 14);
      const len = Math.abs(tx - p.x) + Math.abs(ty - p.y);
      if (len < 4 || !this.ok(tx, ty) || !this.inTime(len, tx, ty)) continue;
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
      if (this.ok(p.x + dx, p.y + dy) && this.inTime(1, p.x + dx, p.y + dy)) return this.push(p.x + dx, p.y + dy);
    }
    this.goHome();
  }

  /** Its way back to the door from where it is, by the shortest way (the corners only), and the trip's way is done. */
  private goHome(): void {
    this.ended = true;
    const p = this.pts[this.pts.length - 1];
    let i = p.y * CHUNK + p.x;
    if (this.dist[i] <= 0) return;
    let dir = 0;
    for (;;) {
      const j = this.next[i];
      if (dir && j - i !== dir) this.push(i % CHUNK, Math.floor(i / CHUNK));
      dir = j - i;
      i = j;
      if (this.dist[i] === 0) break;
    }
    this.push(i % CHUNK, Math.floor(i / CHUNK));
  }
}

// The ground of the real Mars rover (docs/mars-rover.md, Phase 2): what the rover's machine (rovervm.ts) drives over on
// the game's Mars map, and the goals of a landing. All of it follows from the map's heights (MOLA, metres) and a hash of
// each tile, the same for everyone, on every page and after every restart: rocks and sand are there to be found, never
// drawn. Pure: the heights come through `Heights`, the time as a number.
import { AHEAD, DX, DY, type Ahead, type Dir, type Ground, type Machine } from './rovervm.ts';
import { marsSubsolarPoint, sunElevation } from './sun.ts';

/** The Mars map (tiles): data/world-mars. A tile is about 2.6 km. */
export const MARS_W = 8192,
  MARS_H = 4096;
/** Rows this close to the top or bottom (the polar caps, past 80°) are the edge: no driving, no landing. */
export const POLE_ROWS = Math.round((10 / 180) * MARS_H);
/** A step up or down more than this (m) is too steep: the rover won't drive it (a safe stop). */
export const STEEP_M = 500;
/** What a WAIT (10 minutes) charges with the sun straight overhead; less as it is lower, nothing at night. */
export const SUN_PEAK = 30;

/** How high a tile is (m). */
export interface Heights {
  at(x: number, y: number): number;
  /** tiles cleared at the Mars bases (y * MARS_W + x: rocks broken, sand filled, marsbase.ts): clear ground now, for
   *  everyone */
  cleared?: ReadonlySet<number>;
}
export const wrapX = (x: number): number => ((x % MARS_W) + MARS_W) % MARS_W;
/** The plot (CHUNK x CHUNK, Earth's and the Moon's grid: constants.ts) a site's middle is in: a city's first Mars
 *  plot, "cx,cy" (Dec 20). */
export const marsPlotKey = (s: { x: number; y: number; w: number; h: number; plot?: readonly [number, number] }): string =>
  s.plot ? `${s.plot[0]},${s.plot[1]}` : `${Math.floor(wrapX(s.x + Math.floor(s.w / 2)) / MARS_PLOT)},${Math.floor((s.y + Math.floor(s.h / 2)) / MARS_PLOT)}`;
/** The free plot nearest a site (its middle to the plot's), `taken` the plots held ("cx,cy"): for a claim from before
 *  plots that shares one (Dec 20: both keep a plot). */
export function nearestFreePlot(s: { x: number; y: number; w: number; h: number }, taken: ReadonlySet<string>): [number, number] | null {
  const mx = wrapX(s.x + Math.floor(s.w / 2)),
    my = s.y + Math.floor(s.h / 2);
  const pcx = Math.floor(mx / MARS_PLOT),
    pcy = Math.floor(my / MARS_PLOT),
    cols = MARS_W / MARS_PLOT,
    rows = MARS_H / MARS_PLOT;
  for (let r = 0; r <= 8; r++) {
    let best: [number, number] | null = null,
      bd = Infinity;
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const cy = pcy + j,
          cx = (((pcx + i) % cols) + cols) % cols;
        if (cy < 0 || cy >= rows || taken.has(`${cx},${cy}`)) continue;
        const d = Math.hypot(pcx + i + 0.5 - mx / MARS_PLOT, cy + 0.5 - my / MARS_PLOT);
        if (d < bd) [best, bd] = [[cx, cy], d];
      }
    if (best) return best;
  }
  return null;
}
/** a Mars plot's side (tiles): the CHUNK of constants.ts */
export const MARS_PLOT = 64;
/** Off the drivable band (the poles), or off the map. */
export const offMap = (y: number): boolean => y < POLE_ROWS || y >= MARS_H - POLE_ROWS;

const hash = (a: number, b: number, c: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 2_147_483_647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h = Math.imul(h ^ (h >>> 15), 1_103_515_245);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
/** ... for what else lies on Mars, the same for everyone (marssteel.ts). */
export const tileHash = hash;

/** How rough the ground is round a tile: the most its 3x3 differs in height (m). */
export function relief(h: Heights, x: number, y: number): number {
  let lo = Infinity,
    hi = -Infinity;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const v = h.at(wrapX(x + dx), Math.max(0, Math.min(MARS_H - 1, y + dy)));
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  return hi - lo;
}

/** How many of the rocks and sand there are (Dec 20, the user: a quarter fewer, then half; Dec 21: a quarter). Every tile clear before is still clear,
 *  so goals placed on clear ground stay so. */
const HAZARDS = 0.25;
/** What lies on tile (x, y), slopes aside: clear, a rock, sand. Rougher ground has more rocks, smooth low plains more
 *  sand (dunes). */
export function groundAt(h: Heights, x: number, y: number): Ahead {
  x = wrapX(x);
  if (offMap(y)) return AHEAD.edge;
  if (h.cleared?.has(y * MARS_W + x)) return AHEAD.clear;
  const r = relief(h, x, y);
  const rock = HAZARDS * Math.min(0.3, 0.04 + r / 2500),
    sand = HAZARDS * (r < 150 ? 0.09 : 0.03);
  const u = hash(x, y, 11);
  return u < rock ? AHEAD.rock : u < rock + sand ? AHEAD.sand : AHEAD.clear;
}
/** Is the step from tile a to the next tile b too steep? */
export const steep = (h: Heights, ax: number, ay: number, bx: number, by: number): boolean => Math.abs(h.at(wrapX(bx), by) - h.at(wrapX(ax), ay)) > STEEP_M;

/** The latitude of row y (degrees, north +). */
export const latOf = (y: number): number => 90 - ((y + 0.5) / MARS_H) * 180;
export const lonOf = (x: number): number => ((wrapX(x) + 0.5) / MARS_W) * 360 - 180;

/** How deep the ice is under tile (x, y) (cm): a few tens near the poles, a metre or so in the middle latitudes, many
 *  metres by the equator, deeper on high ground; each tile a bit different. */
export function iceAt(h: Heights, x: number, y: number): number {
  x = wrapX(x);
  const lat = Math.abs(latOf(y));
  const base = lat >= 55 ? 20 + (90 - lat) * 3 : lat >= 35 ? 125 + (55 - lat) * 40 : 925 + (35 - lat) * 60;
  const high = Math.max(0, h.at(x, y)) / 40;
  return Math.max(5, Math.min(9999, Math.round((base + high) * (0.6 + 0.8 * hash(x, y, 23)))));
}

/** The sun's height over tile (x, y) at `ms` (degrees; below 0: night). */
export const sunAt = (x: number, y: number, ms: number): number => sunElevation(latOf(y), lonOf(x), marsSubsolarPoint(ms));
/** What ten minutes of sun charge at tile (x, y) at `ms` (a WAIT; a rover with no program charges as much). */
export const sunPower = (x: number, y: number, ms: number): number => {
  const e = sunAt(x, y, ms);
  return e <= 0 ? 0 : Math.round(SUN_PEAK * Math.sin((e * Math.PI) / 180));
};

/** The rover's ground: `now` the time of the instruction being run (for a WAIT's sun). Ahead of the rover a step too
 *  steep reads as the edge, as the poles do (marsrovers.ts tells them apart). */
export function marsGround(h: Heights, m: () => Machine, now: () => number): Ground {
  return {
    at: (x, y) => {
      if (offMap(y)) return AHEAD.edge;
      const p = m().pose;
      if (steep(h, p.x, p.y, x, y)) return AHEAD.edge;
      return groundAt(h, x, y);
    },
    ice: (x, y) => iceAt(h, x, y),
    sun: (mm) => sunPower(mm.pose.x, mm.pose.y, now()),
  };
}

/** Can a rover land on (x, y)? Clear ground, off the poles, nothing too steep round it. */
export function landable(h: Heights, x: number, y: number): boolean {
  if (offMap(y - 1) || offMap(y + 1) || groundAt(h, x, y) !== AHEAD.clear) return false;
  return !steep(h, x, y, x + 1, y) && !steep(h, x, y, x - 1, y) && !steep(h, x, y, x, y + 1) && !steep(h, x, y, x, y - 1);
}

// --- goals ---------------------------------------------------------------------------------------------------------------

/** A landing's goals (docs/mars-rover.md): drill all of a base site, a photo from
 *  a place facing a hill, air samples from AIR_SAMPLES places AIR_APART apart (anywhere), and a drive with a reason:
 *  a photo from the rim of a crater near by looking in (`rim`), a drill at the end of an old riverbed (`river`), or,
 *  with neither in range, a photo of the landing's heat shield where it fell (`shield`). `far` (drive to a flag far
 *  away) is the long drive of rovers landed before Dec 19: they keep it. */
export type MarsGoalKind = 'ice' | 'site' | 'rim' | 'river' | 'shield' | 'far' | 'photo' | 'air';
/** The goals, in the order they are listed: the base site first, where the rover lands. */
export const MARS_GOAL_KINDS: readonly MarsGoalKind[] = ['site', 'ice', 'rim', 'river', 'shield', 'far', 'photo', 'air'];
export interface MarsGoal {
  kind: MarsGoalKind;
  /** its area: top-left tile and size (the ice patch 3x3, the site 5x5 (4x4 before Dec 22: kept by the rovers and sites that had it), the flag, the photo's place, the rim's place,
   *  the riverbed's end and the heat shield 1x1); air: none */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the photo's hill, and the way the rover must face from its place (the photo's, the rim's: towards the crater's
   *  middle) */
  hill?: { x: number; y: number };
  facing?: Dir;
  /** rim: the crater's middle; river: where the channel's tiles found start (its highest, upstream) */
  centre?: { x: number; y: number };
  /** rim, river: its IAU name, when it has one */
  name?: string;
  /** rim: how much higher the rim is than the crater's floor (m) */
  depthM?: number;
}
/** Air samples the air goal needs, each this far (tiles, straight, x wrapping) from every one counted before. */
export const AIR_SAMPLES = 3,
  AIR_APART = 15;
/** How far each goal is from the landing (tiles, from..to; rim and river straight, the rest as placed; the base site
 *  at the landing, SITE_NEAR). The rim and the riverbed: from as near as the photo's place to 63 (Dec 20, the user: 3/4 of
 *  Merauke's 84 to the rim of Maggini, which was too far). */
export const GOAL_FAR: Readonly<Record<Exclude<MarsGoalKind, 'air'>, readonly [number, number]>> = {
  ice: [25, 30],
  site: [0, 3],
  rim: [20, 63],
  river: [20, 63],
  shield: [40, 80],
  far: [60, 80],
  photo: [20, 30],
};
const SIZE: Readonly<Record<MarsGoalKind, number>> = { ice: 3, site: 5, rim: 1, river: 1, shield: 1, far: 1, photo: 1, air: 0 };
/** How far round where a goal should be its clear ground is looked for (tiles), and the photo's hill round its place. */
const NEAR_R = 8,
  HILL_R = 8;

/** A named crater or valley (IAU, data/world-mars/places.json): its middle tile and size (km: a crater's diameter, a
 *  valley's length). */
export interface MarsPlace {
  name: string;
  kind: 'crater' | 'vallis';
  x: number;
  y: number;
  km: number;
}
/** A tile is about this wide (km). */
export const MARS_TILE_KM = (3389.5 * 2 * Math.PI) / MARS_W;
/** places.json's rows (name, x, y, size weighted by kind, kind; tools/src/gen-mars.ts: a crater's diameter squared
 *  times 20, a valley's length squared times 10): its craters and valleys. */
export function marsPlaces(rows: readonly (readonly [string, number, number, number, string])[]): MarsPlace[] {
  const out: MarsPlace[] = [];
  for (const [name, x, y, n, type] of rows)
    if (type === 'Crater') out.push({ name, kind: 'crater', x, y, km: Math.sqrt(n / 20) });
    else if (type === 'Vallis') out.push({ name, kind: 'vallis', x, y, km: Math.sqrt(n / 10) });
  return out;
}

// --- where a rover can get to ----------------------------------------------------------------------------------------

/** How far from a landing (tiles, each way) the drive is followed: the farthest goal (a rim or a riverbed 90 tiles off;
 *  the long drive's flag 80, and the room looked round it for clear ground), with a margin. */
export const REACH_R = 96;
/** The tiles a rover landed on (x, y) can drive to, within `r` tiles of it each way: moves to the next tile east, west,
 *  north or south, blocked only by a step too steep and the poles (rocks and sand are hazards to go round, not walls). */
export interface Reach {
  x: number;
  y: number;
  r: number;
  /** how many tiles */
  size: number;
  has(x: number, y: number): boolean;
  /** the heights of the box round it, (2r+1)² row by row from its top left (NaN off the drivable band) */
  heights: Float64Array;
}
/** Flood-fills the tiles a rover can drive to from (x, y), within `r` each way: (2r+1)² heights read once, then each
 *  tile's four steps compared. REACH_R: about 37,000 tiles, a few ms. */
export function reachable(h: Heights, x: number, y: number, r = REACH_R): Reach {
  x = wrapX(x);
  const n = 2 * r + 1,
    seen = new Uint8Array(n * n),
    hs = new Float64Array(n * n);
  const reach: Reach = {
    x,
    y,
    r,
    size: 0,
    has(tx, ty) {
      let dx = wrapX(tx) - x;
      if (dx > MARS_W / 2) dx -= MARS_W;
      if (dx < -MARS_W / 2) dx += MARS_W;
      const dy = ty - y;
      return Math.abs(dx) <= r && Math.abs(dy) <= r && seen[(dy + r) * n + dx + r] === 1;
    },
    heights: hs,
  };
  if (offMap(y)) return reach;
  // (the heights, once: NaN off the drivable band)
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) hs[(dy + r) * n + dx + r] = offMap(y + dy) ? NaN : h.at(wrapX(x + dx), y + dy);
  const q = new Int32Array(n * n);
  let head = 0,
    tail = 0;
  q[tail++] = r * n + r;
  seen[r * n + r] = 1;
  while (head < tail) {
    const i = q[head++],
      ix = i % n,
      iy = (i - ix) / n,
      v = hs[i];
    for (let d = 0; d < 4; d++) {
      const jx = ix + (d === 1 ? 1 : d === 3 ? -1 : 0),
        jy = iy + (d === 2 ? 1 : d === 0 ? -1 : 0);
      if (jx < 0 || jy < 0 || jx >= n || jy >= n) continue;
      const j = jy * n + jx;
      // (NaN: the poles, never within STEEP_M)
      if (seen[j] || !(Math.abs(hs[j] - v) <= STEEP_M)) continue;
      seen[j] = 1;
      q[tail++] = j;
    }
  }
  reach.size = tail;
  return reach;
}

/** Every tile of an area clear (landable ground, so it can be driven onto and worked on) and within reach. */
function clearArea(h: Heights, reach: Reach, x: number, y: number, n: number): boolean {
  for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) if (!reach.has(x + dx, y + dy) || !landable(h, x + dx, y + dy)) return false;
  return true;
}
/** The nearest clear n x n area within reach to (x, y), searching outwards up to `r` tiles; null if there is none. */
function clearNear(h: Heights, reach: Reach, x: number, y: number, n: number, r = NEAR_R): { x: number; y: number } | null {
  for (let d = 0; d <= r; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const cx = wrapX(x + dx),
          cy = y + dy;
        if (clearArea(h, reach, cx, cy, n)) return { x: cx, y: cy };
      }
  return null;
}
/** The way to face from a to b: the larger of the two steps decides (x wraps round). */
export function facingTo(a: { x: number; y: number }, b: { x: number; y: number }): Dir {
  let dx = b.x - a.x;
  if (dx > MARS_W / 2) dx -= MARS_W;
  if (dx < -MARS_W / 2) dx += MARS_W;
  const dy = b.y - a.y;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 1 : 3) : dy >= 0 ? 2 : 0;
}

// --- a drive with a reason: a crater's rim, an old riverbed, the heat shield ---------------------------------------------

/** Straight distance (tiles) from a to b, x wrapping round. */
export function marsApart(ax: number, ay: number, bx: number, by: number): number {
  let dx = Math.abs(wrapX(ax) - wrapX(bx));
  if (dx > MARS_W / 2) dx = MARS_W - dx;
  return Math.hypot(dx, ay - by);
}
/** A dip: a tile this much lower (m) than the highest ground 2 to 6 tiles from it on both sides, one way across at
 *  least (east-west, north-south or a diagonal). Joined up, dips are crater bowls (round) and channels (long). */
const DIP_M = 150;
/** A crater's rim is this much higher than its floor at least (m), and the crater this wide (radius, tiles) at least:
 *  a smaller one has no rim to stand on at 2.6 km a tile. */
const RIM_M = 150,
  RIM_MIN_R = 2.5;
/** A riverbed: dips joined up at least this long end to end (tiles), long for their width (length² over tiles), no
 *  wider than this on average (tiles), this deep on average (m), and running downhill: its lowest tile this much lower
 *  than its highest (m), the two at least half its length apart. Shorter, rounder, shallower or level: a bowl, a
 *  crater's ring, a trough between hills. */
const CHANNEL_LONG = 30,
  CHANNEL_THIN = 8,
  CHANNEL_WIDE = 10,
  CHANNEL_DEEP = 250,
  CHANNEL_DROP = 300,
  /** Nearer the poles than this (degrees), the troughs and hollows are the ice caps' layers, not riverbeds or
   *  craters (only named craters there). */
  CHANNEL_LAT = 65;

/** The dips of a reach's box, joined up: each its tiles (box indices, `tiles` from..to), its size, how deep on
 *  average, its middle, and its lowest and highest tiles. */
interface Dip {
  from: number;
  to: number;
  /** how far end to end, how many tiles, how wide and tall: in tiles north-south (as on Mars, not as on the map) */
  ext: number;
  area: number;
  w: number;
  h: number;
  /** its middle's offset from its box's (tiles, as on Mars): small for a bowl or a crater's ring */
  off: number;
  deep: number;
  cx: number;
  cy: number;
  low: number;
  high: number;
}
function dipsOf(reach: Reach): { dips: Dip[]; tiles: Int32Array; label: Int32Array } {
  const n = 2 * reach.r + 1,
    N = n * n,
    hs = reach.heights;
  const g = new Float64Array(N);
  for (let i = 0; i < N; i++) g[i] = hs[i] === hs[i] ? hs[i] : -Infinity;
  // (each way across: m5[i] the highest of the five tiles from i on; then a tile's sides are m5 2 and 6 tiles off)
  const dep = new Float32Array(N),
    m1 = new Float64Array(N),
    m5 = new Float64Array(N);
  for (const s of [1, n, n + 1, n - 1]) {
    for (let i = 0; i < N - s; i++) m1[i] = g[i] > g[i + s] ? g[i] : g[i + s];
    for (let i = 0; i < N - 4 * s; i++) {
      const a = m1[i],
        b = m1[i + 2 * s],
        c = g[i + 4 * s];
      const ab = a > b ? a : b;
      m5[i] = ab > c ? ab : c;
    }
    for (let iy = 6; iy < n - 6; iy++)
      for (let ix = 6, i = iy * n + 6; ix < n - 6; ix++, i++) {
        const v = g[i];
        if (v === -Infinity) continue;
        const p = m5[i + 2 * s],
          q = m5[i - 6 * s];
        const d = (p < q ? p : q) - v;
        if (d > dep[i]) dep[i] = d;
      }
  }
  // (joined up, corners too)
  const label = new Int32Array(N).fill(-1),
    tiles = new Int32Array(N),
    dips: Dip[] = [];
  let tail = 0;
  for (let i0 = 0; i0 < N; i0++) {
    if (label[i0] >= 0 || dep[i0] < DIP_M) continue;
    const id = dips.length,
      from = tail;
    label[i0] = id;
    tiles[tail++] = i0;
    let x0 = n,
      x1 = 0,
      y0 = n,
      y1 = 0,
      sum = 0,
      sx = 0,
      sy = 0,
      low = i0,
      high = i0;
    for (let head = from; head < tail; head++) {
      const i = tiles[head],
        ix = i % n,
        iy = (i - ix) / n;
      if (ix < x0) x0 = ix;
      if (ix > x1) x1 = ix;
      if (iy < y0) y0 = iy;
      if (iy > y1) y1 = iy;
      sum += dep[i];
      sx += ix;
      sy += iy;
      if (hs[i] < hs[low]) low = i;
      if (hs[i] > hs[high]) high = i;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const jx = ix + dx,
            jy = iy + dy;
          if (jx < 0 || jy < 0 || jx >= n || jy >= n) continue;
          const j = jy * n + jx;
          if (label[j] >= 0 || dep[j] < DIP_M) continue;
          label[j] = id;
          tiles[tail++] = j;
        }
    }
    // (its shape as it is on Mars: a tile narrower east-west than north-south away from the equator, by the cosine)
    const k = tail - from,
      cos = Math.max(0.15, Math.cos((latOf(reach.y - reach.r + sy / k) * Math.PI) / 180));
    const w = (x1 - x0 + 1) * cos,
      hh = y1 - y0 + 1;
    dips.push({
      from,
      to: tail,
      ext: Math.hypot(w, hh),
      area: k * cos,
      w,
      h: hh,
      off: Math.hypot((sx / k - (x0 + x1) / 2) * cos, sy / k - (y0 + y1) / 2),
      deep: sum / k,
      cx: sx / k,
      cy: sy / k,
      low,
      high,
    });
  }
  return { dips, tiles, label };
}

/** The rim of a crater with its middle at (cx, cy), `r` tiles round, nearest to a landing on (x, y) and within the
 *  rim goal's distance of it: the highest tile 0.6 to 1.4 radii out along each of a few dozen ways from the middle,
 *  RIM_M above the floor (the lowest tile within 0.4 radii), within reach and clear. */
function rimOf(h: Heights, reach: Reach, cx: number, cy: number, r: number): { x: number; y: number; d: number; depthM: number } | null {
  const [lo, hi] = GOAL_FAR.rim;
  // (wider east-west on the map away from the equator, as a tile is narrower there)
  const cos = Math.max(0.15, Math.cos((latOf(cy) * Math.PI) / 180));
  let floor = Infinity;
  const r0 = Math.max(1, Math.round(r * 0.4)),
    rx = Math.round(r0 / cos);
  for (let dy = -r0; dy <= r0; dy++)
    for (let dx = -rx; dx <= rx; dx++) if ((dx * cos) ** 2 + dy * dy <= r0 * r0 && !offMap(cy + dy)) floor = Math.min(floor, h.at(wrapX(cx + dx), cy + dy));
  if (floor === Infinity) return null;
  const rays = Math.max(16, Math.min(64, Math.round((2 * Math.PI * r) / cos)));
  const s0 = Math.max(1, Math.floor(r * 0.6)),
    s1 = Math.ceil(r * 1.4);
  let best: { x: number; y: number; d: number; depthM: number } | null = null;
  for (let k = 0; k < rays; k++) {
    const a = (k * 2 * Math.PI) / rays,
      c = Math.cos(a) / cos,
      si = Math.sin(a);
    let top = -Infinity,
      tx = 0,
      ty = 0;
    for (let s = s0; s <= s1; s++) {
      const qx = wrapX(Math.round(cx + s * c)),
        qy = Math.round(cy + s * si);
      if (offMap(qy)) continue;
      const v = h.at(qx, qy);
      if (v > top) {
        top = v;
        tx = qx;
        ty = qy;
      }
    }
    if (top - floor < RIM_M) continue;
    const d = marsApart(reach.x, reach.y, tx, ty);
    if (d < lo || d > hi || (best && d >= best.d) || !reach.has(tx, ty) || !landable(h, tx, ty)) continue;
    best = { x: tx, y: ty, d, depthM: Math.round(top - floor) };
  }
  return best;
}

/** The rim goal of a landing (its reach): the nearest rim of a named crater (`places`) in range, else of a bowl found in
 *  the heights (named after the named crater it is in, if any; not by the poles). Null: none in range. */
function rimGoal(h: Heights, reach: Reach, places: readonly MarsPlace[], dips: Dip[]): MarsGoal | null {
  const [lo, hi] = GOAL_FAR.rim;
  const { x, y } = reach;
  const goal = (rim: NonNullable<ReturnType<typeof rimOf>>, cx: number, cy: number, name?: string): MarsGoal => ({
    kind: 'rim',
    x: rim.x,
    y: rim.y,
    w: 1,
    h: 1,
    centre: { x: wrapX(cx), y: cy },
    facing: facingTo(rim, { x: wrapX(cx), y: cy }),
    depthM: rim.depthM,
    ...(name ? { name } : {}),
  });
  let best: MarsGoal | null = null,
    bestD = Infinity;
  for (const p of places) {
    if (p.kind !== 'crater') continue;
    const r = p.km / 2 / MARS_TILE_KM;
    if (r < RIM_MIN_R) continue;
    const d = marsApart(x, y, p.x, p.y),
      far = (1.4 * r) / Math.max(0.15, Math.cos((latOf(p.y) * Math.PI) / 180));
    if (d - far > hi || d + 1.4 * r < lo) continue;
    const rim = rimOf(h, reach, p.x, p.y, r);
    if (rim && rim.d < bestD) {
      bestD = rim.d;
      best = goal(rim, p.x, p.y, p.name);
    }
  }
  if (best || Math.abs(latOf(y)) > CHANNEL_LAT) return best;
  // (bowls: round dips, filled or (a flat floor wider than the dips' reach) a ring round it; a crater's floor and
  // walls, its middle the crater's, a bit narrower than the crater)
  for (const q of dips) {
    if (q.area < 8 || q.w > 1.5 * q.h || q.h > 1.5 * q.w || q.off > 0.15 * (q.w + q.h)) continue;
    const r = (q.w + q.h) / 4 + 0.5;
    if (r < RIM_MIN_R) continue;
    const cx = wrapX(x - reach.r + Math.round(q.cx)),
      cy = y - reach.r + Math.round(q.cy);
    const rim = rimOf(h, reach, cx, cy, r);
    if (!rim || rim.d >= bestD) continue;
    bestD = rim.d;
    const named = places.find((p) => p.kind === 'crater' && marsApart(p.x, p.y, cx, cy) <= Math.max(2, p.km / 2 / MARS_TILE_KM));
    best = goal(rim, cx, cy, named?.name);
  }
  return best;
}

/** The riverbed goal of a landing (its reach): a channel found in the heights (long dips; named after a named valley
 *  whose middle it passes within 4 tiles of), its end: the lowest of its tiles in range, within reach and clear (where
 *  it runs out of the reach, the lowest it gets to there). Named channels first, then the longest. Null: none (nor
 *  by the poles). */
function riverGoal(h: Heights, reach: Reach, places: readonly MarsPlace[], dips: Dip[], tiles: Int32Array, label: Int32Array): MarsGoal | null {
  const [lo, hi] = GOAL_FAR.river;
  const { x, y, r } = reach,
    n = 2 * r + 1,
    hs = reach.heights;
  if (Math.abs(latOf(y)) > CHANNEL_LAT) return null;
  // (the valleys' names, by the dips at their middles)
  const names = new Map<number, string>();
  for (const p of places) {
    if (p.kind !== 'vallis') continue;
    let dx = wrapX(p.x) - x;
    if (dx > MARS_W / 2) dx -= MARS_W;
    if (dx < -MARS_W / 2) dx += MARS_W;
    const dy = p.y - y;
    if (Math.abs(dx) > r + 4 || Math.abs(dy) > r + 4) continue;
    for (let ey = -4; ey <= 4; ey++)
      for (let ex = -4; ex <= 4; ex++) {
        const ix = dx + ex + r,
          iy = dy + ey + r;
        if (ix < 0 || iy < 0 || ix >= n || iy >= n || ex * ex + ey * ey > 16) continue;
        const id = label[iy * n + ix];
        if (id >= 0 && !names.has(id)) names.set(id, p.name);
      }
  }
  // (a named crater's ring or moat isn't a channel: none whose middle is within one of them)
  const craters = places.filter((p) => p.kind === 'crater' && marsApart(p.x, p.y, x, y) < r * 1.5 + p.km / MARS_TILE_KM / 0.15);
  const inCrater = (cx: number, cy: number): boolean => {
    const cos = Math.max(0.15, Math.cos((latOf(cy) * Math.PI) / 180));
    return craters.some((p) => {
      let dx = Math.abs(wrapX(p.x) - wrapX(cx));
      if (dx > MARS_W / 2) dx = MARS_W - dx;
      return Math.hypot(dx * cos, p.y - cy) < (1.3 * p.km) / 2 / MARS_TILE_KM;
    });
  };
  let best: MarsGoal | null = null,
    rank = -Infinity;
  for (let id = 0; id < dips.length; id++) {
    const q = dips[id];
    if (q.ext < CHANNEL_LONG || (q.ext * q.ext) / q.area < CHANNEL_THIN || q.area / q.ext > CHANNEL_WIDE || q.deep < CHANNEL_DEEP) continue;
    const lx = q.low % n,
      hx = q.high % n;
    if (hs[q.high] - hs[q.low] < CHANNEL_DROP || Math.hypot(lx - hx, (q.low - lx) / n - (q.high - hx) / n) < q.ext / 2) continue;
    if (inCrater(wrapX(x - r + Math.round(q.cx)), y - r + Math.round(q.cy))) continue;
    const name = names.get(id);
    const score = (name ? 1e6 : 0) + q.ext;
    if (score <= rank) continue;
    let end = -1;
    for (let t = q.from; t < q.to; t++) {
      const i = tiles[t];
      if (end >= 0 && hs[i] >= hs[end]) continue;
      const ix = i % n,
        iy = (i - ix) / n,
        tx = wrapX(x - r + ix),
        ty = y - r + iy;
      const d = marsApart(x, y, tx, ty);
      if (d < lo || d > hi || !reach.has(tx, ty) || !landable(h, tx, ty)) continue;
      end = i;
    }
    if (end < 0) continue;
    rank = score;
    const ix = end % n;
    best = { kind: 'river', x: wrapX(x - r + ix), y: y - r + (end - ix) / n, w: 1, h: 1, ...(name ? { name } : {}) };
  }
  return best;
}

/** Where the heat shield of a landing on (x, y) comes down: a clear tile in reach with a clear one in reach beside it
 *  (to photograph it from), GOAL_FAR.shield away, the way the long drive's flag was. Null: none, a dead end. */
export function heatShieldAt(h: Heights, x: number, y: number, reach: Reach = reachable(h, x, y)): { x: number; y: number } | null {
  const [lo, hi] = GOAL_FAR.shield;
  const d = lo + hash(x, y, 42) * (hi - lo);
  const a0 = hash(x, y, 31) * Math.PI * 2 + Math.PI + (hash(x, y, 52) - 0.5) * 0.6;
  const ok = (tx: number, ty: number): boolean =>
    reach.has(tx, ty) && landable(h, tx, ty) && [0, 1, 2, 3].some((k) => reach.has(tx + DX[k], ty + DY[k]) && landable(h, wrapX(tx + DX[k]), ty + DY[k]));
  return along(x, y, d, a0, 1, (tx, ty) => near(tx, ty, ok));
}
/** Round (x, y) at distance d, the way a0 or a little round, either side, a sixteenth of a turn at a time up to a
 *  quarter: the first place `find` finds. */
function along(x: number, y: number, d: number, a0: number, n: number, find: (x: number, y: number) => { x: number; y: number } | null) {
  for (let t = 0; t <= 8; t++) {
    const a = a0 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * (Math.PI / 8);
    const ty = Math.max(POLE_ROWS + 1, Math.min(MARS_H - POLE_ROWS - 1 - n, Math.round(y + d * Math.sin(a)))),
      tx = wrapX(Math.round(x + d * Math.cos(a)));
    const at = find(tx, ty);
    if (at) return at;
  }
  return null;
}
/** The nearest tile to (x, y) that is `ok`, searching outwards up to NEAR_R tiles. */
function near(x: number, y: number, ok: (x: number, y: number) => boolean): { x: number; y: number } | null {
  for (let d = 0; d <= NEAR_R; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        const cx = wrapX(x + dx),
          cy = y + dy;
        if (ok(cx, cy)) return { x: cx, y: cy };
      }
  return null;
}

/** How far from the landing tile its base site may be (tiles, to the site's nearest tile). */
export const SITE_NEAR = 3;
/** The base site of a landing on (x, y) (Dec 19: picking where to land is picking the plot of the city's Mars base,
 *  docs/mars-colony.md): the 5x5 (a landing pad's size, Dec 22) of clear ground within reach nearest it, one with the landing tile in it if it can,
 *  else one at most SITE_NEAR tiles off. Null: no room for a base there. */
export function baseSiteAt(h: Heights, reach: Reach, x: number, y: number): { x: number; y: number } | null {
  const n = SIZE.site;
  let best: { x: number; y: number } | null = null,
    bestD = Infinity;
  for (let dy = -SITE_NEAR - n + 1; dy <= SITE_NEAR; dy++)
    for (let dx = -SITE_NEAR - n + 1; dx <= SITE_NEAR; dx++) {
      // (nearest by its middle; the same way every time)
      const d = Math.hypot(dx + (n - 1) / 2, dy + (n - 1) / 2);
      if (d >= bestD || !clearArea(h, reach, wrapX(x + dx), y + dy, n)) continue;
      bestD = d;
      best = { x: wrapX(x + dx), y: y + dy };
    }
  return best;
}

/** The goals of a landing on (x, y): the base site at the landing (baseSiteAt), the rest each a different way, its distance in GOAL_FAR, all on ground the rover can drive
 *  to from there (`reach`). Null when one finds none near where it should be: a dead end, no landing there (the heat
 *  shield's place too, needed or not). The same for the same tile. (A rover keeps the goals it landed with: server
 *  marsrovers.ts.) The drive with a reason: a crater's rim and an old riverbed, either or both if in range (`places`
 *  for their names), else the heat shield; `places` null: not looked for (the heat shield's place stands in: enough to
 *  tell whether it can land). */
export function goalsFor(h: Heights, x: number, y: number, reach: Reach = reachable(h, x, y), places: readonly MarsPlace[] | null = null): MarsGoal[] | null {
  const out: MarsGoal[] = [];
  const turn = hash(x, y, 31) * Math.PI * 2;
  // (the base site where it lands: the plot picked; none with room for it near by, no landing there)
  const site = baseSiteAt(h, reach, x, y);
  if (!site) return null;
  // (the shallow ice, drill the shallowest of a 3x3 patch, scrapped Dec 20: drilling all 9 always found it. Its kind
  // stays for the cities that did it; the photo's place as it was)
  const kinds = ['photo'] as const;
  const ks = [3];
  for (let j = 0; j < kinds.length; j++) {
    const kind = kinds[j],
      k = ks[j];
    const [lo, hi] = GOAL_FAR[kind];
    const d = lo + hash(x, y, 40 + k) * (hi - lo);
    const a0 = turn + (k * Math.PI) / 2 + (hash(x, y, 50 + k) - 0.5) * 0.6;
    const n = SIZE[kind];
    // (no clear ground in reach that way: the same distance a little round; none at all, a dead end)
    const at = along(x, y, d, a0, n, (tx, ty) => clearNear(h, reach, tx, ty, n));
    if (!at) return null;
    const g: MarsGoal = { kind, x: at.x, y: at.y, w: n, h: n };
    if (kind === 'photo') {
      // the highest ground within reach 3 to 8 tiles round the place
      let best: { x: number; y: number } | null = null,
        top = -Infinity;
      for (let dy = -HILL_R; dy <= HILL_R; dy++)
        for (let dx = -HILL_R; dx <= HILL_R; dx++) {
          const r = Math.max(Math.abs(dx), Math.abs(dy));
          if (r < 3 || !reach.has(at.x + dx, at.y + dy)) continue;
          const v = h.at(wrapX(at.x + dx), at.y + dy);
          if (v > top) {
            top = v;
            best = { x: wrapX(at.x + dx), y: at.y + dy };
          }
        }
      if (!best) return null;
      g.hill = best;
      g.facing = facingTo(at, best);
    }
    out.push(g);
  }
  const shield = heatShieldAt(h, x, y, reach);
  if (!shield) return null;
  const drive: MarsGoal[] = [];
  if (places) {
    const { dips, tiles, label } = dipsOf(reach);
    const rim = rimGoal(h, reach, places, dips),
      river = riverGoal(h, reach, places, dips, tiles, label);
    // (one of them: the riverbed where there is one, the rarer; else the rim)
    if (river) drive.push(river);
    else if (rim) drive.push(rim);
  }
  if (!drive.length) drive.push({ kind: 'shield', x: shield.x, y: shield.y, w: 1, h: 1 });
  out.splice(0, 0, { kind: 'site', x: site.x, y: site.y, w: SIZE.site, h: SIZE.site });
  out.splice(1, 0, ...drive);
  out.push({ kind: 'air', x, y, w: 0, h: 0 });
  return out;
}
/** Why a rover going on with a lost one's survey (its goals as they were, no base site of its own) can't come down on
 *  (x, y), null if it can: the pole, rock or sand on the tile, or steep ground round it. */
export function dropWhy(h: Heights, x: number, y: number): LandingWhy | null {
  x = wrapX(Math.round(x));
  y = Math.round(y);
  if (offMap(y - 1) || offMap(y + 1)) return 'pole';
  const g = groundAt(h, x, y);
  if (g === AHEAD.rock) return 'rock';
  if (g === AHEAD.sand) return 'sand';
  return landable(h, x, y) ? null : 'steep';
}
/** Why a rover can't land on (x, y), null if it can: the pole, rock or sand on the tile, steep ground round it, no
 *  base site near, or its goals out of its reach. (As landingGoals, without the crater and valley names.) */
export type LandingWhy = 'pole' | 'rock' | 'sand' | 'steep' | 'site' | 'boxed';
export function landingWhy(h: Heights, x: number, y: number): LandingWhy | null {
  x = wrapX(Math.round(x));
  y = Math.round(y);
  if (offMap(y - 1) || offMap(y + 1)) return 'pole';
  const g = groundAt(h, x, y);
  if (g === AHEAD.rock) return 'rock';
  if (g === AHEAD.sand) return 'sand';
  if (!landable(h, x, y)) return 'steep';
  const reach = reachable(h, x, y);
  if (!baseSiteAt(h, reach, x, y)) return 'site';
  return goalsFor(h, x, y, reach) ? null : 'boxed';
}
/** Can a rover land on (x, y), and what are its goals there? Null: no. Clear ground, off the poles, nothing too steep
 *  round it, and every goal within its reach (goalsFor; `places` as there: null, only whether it can land, quick
 *  enough to ask on every pick). */
export function landingGoals(h: Heights, x: number, y: number, places: readonly MarsPlace[] | null = null): MarsGoal[] | null {
  x = wrapX(Math.round(x));
  y = Math.round(y);
  return landable(h, x, y) ? goalsFor(h, x, y, reachable(h, x, y), places) : null;
}
/** Is tile (x, y) in goal g's area? */
export const inGoal = (g: MarsGoal, x: number, y: number): boolean => {
  let dx = wrapX(x) - g.x;
  if (dx < 0) dx += MARS_W;
  return dx < g.w && y >= g.y && y < g.y + g.h;
};
/** How far a rover has got with its goals: the site's tiles drilled (a bit each, row by row), where the air samples
 *  that counted were taken (x, y; at most AIR_SAMPLES). */
export interface GoalProgress {
  site: number;
  air: [number, number][];
}
export const noProgress = (): GoalProgress => ({ site: 0, air: [] });
/** Does an air sample at (x, y) count: AIR_APART from every one counted before? */
export function airCounts(p: GoalProgress, x: number, y: number): boolean {
  return (
    p.air.length < AIR_SAMPLES &&
    p.air.every(([ax, ay]) => {
      let dx = Math.abs(wrapX(x) - wrapX(ax));
      if (dx > MARS_W / 2) dx = MARS_W - dx;
      return Math.hypot(dx, y - ay) >= AIR_APART;
    })
  );
}

/** What one of the rover's steps did, as the goals see it. */
export interface GoalStep {
  op: string;
  x: number;
  y: number;
  dir: Dir;
  /** the time it was done (for the sun) */
  at: number;
}
/** The goals that step `s` completes (of those not done yet), updating `p`. */
export function goalsMet(h: Heights, goals: readonly MarsGoal[], done: ReadonlySet<MarsGoalKind>, p: GoalProgress, s: GoalStep): MarsGoalKind[] {
  const out: MarsGoalKind[] = [];
  for (const g of goals) {
    if (done.has(g.kind)) continue;
    if (g.kind === 'far' && (s.op === 'FWD' || s.op === 'BCK') && inGoal(g, s.x, s.y)) out.push('far');
    else if (g.kind === 'river' && s.op === 'DRL' && inGoal(g, s.x, s.y)) out.push('river');
    else if (g.kind === 'rim' && s.op === 'PIC' && inGoal(g, s.x, s.y) && s.dir === g.facing) out.push('rim');
    else if (g.kind === 'shield' && s.op === 'PIC' && inGoal(g, s.x + DX[s.dir], s.y + DY[s.dir])) out.push('shield');
    else if (g.kind === 'site' && s.op === 'DRL' && inGoal(g, s.x, s.y)) {
      let dx = wrapX(s.x) - g.x;
      if (dx < 0) dx += MARS_W;
      p.site |= 1 << ((s.y - g.y) * g.w + dx);
      if (p.site === (1 << (g.w * g.h)) - 1) out.push('site');
    } else if (g.kind === 'photo' && s.op === 'PIC' && inGoal(g, s.x, s.y) && s.dir === g.facing) out.push('photo');
    else if (g.kind === 'air' && s.op === 'AIR' && airCounts(p, s.x, s.y)) {
      p.air.push([wrapX(s.x), s.y]);
      if (p.air.length >= AIR_SAMPLES) out.push('air');
    }
  }
  return out;
}

// --- what a survey finds (its report: server marsrovers.ts) ------------------------------------------------------------

/** Mars' air at the datum (Pa), and its scale height (m). */
const DATUM_PA = 610,
  SCALE_M = 11_100;
/** A sol (ms). */
export const SOL_MS = 88_775_244;
/** An air sample at tile (x, y) at `ms`: the pressure (Pa) from the height, the temperature (°C) from the sun and the
 *  latitude, and the dust (its optical depth); each a little different by place and sol. */
export function airAt(h: Heights, x: number, y: number, ms: number): { pa: number; c: number; dust: number } {
  x = wrapX(x);
  const sol = Math.floor(ms / SOL_MS);
  const pa = Math.round(DATUM_PA * Math.exp(-h.at(x, y) / SCALE_M) * (0.97 + 0.06 * hash(x, y, sol)));
  const sun = Math.max(0, Math.sin((sunAt(x, y, ms) * Math.PI) / 180));
  const c = Math.round(-75 - 0.45 * Math.abs(latOf(y)) + 80 * sun + 6 * (hash(x, y, sol + 7) - 0.5));
  const dust = Math.round((0.3 + 0.9 * hash(x >> 6, y >> 6, sol) ** 3) * 100) / 100;
  return { pa, c, dust };
}
/** How deep the ice is under area g, on average (cm). */
export function siteIce(h: Heights, g: MarsGoal): number {
  let sum = 0;
  for (let dy = 0; dy < g.h; dy++) for (let dx = 0; dx < g.w; dx++) sum += iceAt(h, g.x + dx, g.y + dy);
  return Math.round(sum / Math.max(1, g.w * g.h));
}
/** How much higher the photo's hill is than its place (m). */
export const hillHeight = (h: Heights, g: MarsGoal): number => (g.hill ? Math.round(h.at(wrapX(g.hill.x), g.hill.y) - h.at(wrapX(g.x), g.y)) : 0);
/** The rocks and sand (% of the tiles) of a survey's area: the box round a landing on (x, y) and its goals. */
export function groundShare(h: Heights, x: number, y: number, goals: readonly MarsGoal[]): { rock: number; sand: number } {
  x = wrapX(x);
  const rel = (gx: number): number => {
    let d = wrapX(gx) - x;
    if (d > MARS_W / 2) d -= MARS_W;
    if (d < -MARS_W / 2) d += MARS_W;
    return d;
  };
  let x0 = 0,
    x1 = 0,
    y0 = y,
    y1 = y;
  for (const g of goals) {
    if (g.kind === 'air') continue;
    for (const [px, py] of [[g.x, g.y], [g.x + g.w - 1, g.y + g.h - 1], ...(g.hill ? [[g.hill.x, g.hill.y]] : [])]) {
      const d = rel(px);
      x0 = Math.min(x0, d);
      x1 = Math.max(x1, d);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
  }
  let n = 0,
    rock = 0,
    sand = 0;
  for (let ty = y0; ty <= y1; ty++) {
    if (offMap(ty)) continue;
    for (let dx = x0; dx <= x1; dx++) {
      const g = groundAt(h, x + dx, ty);
      n++;
      if (g === AHEAD.rock) rock++;
      else if (g === AHEAD.sand) sand++;
    }
  }
  return { rock: n ? Math.round((100 * rock) / n) : 0, sand: n ? Math.round((100 * sand) / n) : 0 };
}
/** Hours of sun at tile (x, y) over the sol before `to`, to the ten minutes. */
export function daylightH(x: number, y: number, to: number): number {
  const STEP = 600_000;
  let n = 0;
  for (let t = to - SOL_MS + STEP / 2; t < to; t += STEP) if (sunAt(x, y, t) > 0) n++;
  return (n * STEP) / 3_600_000;
}

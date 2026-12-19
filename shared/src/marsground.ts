// The ground of the real Mars rover (docs/mars-rover.md, Phase 2): what the rover's machine (rovervm.ts) drives over on
// the game's Mars map, and the goals of a landing. All of it follows from the map's heights (MOLA, metres) and a hash of
// each tile, the same for everyone, on every page and after every restart: rocks and sand are there to be found, never
// drawn. Pure: the heights come through `Heights`, the time as a number.
import { AHEAD, type Ahead, type Dir, type Ground, type Machine } from './rovervm.ts';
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
}
export const wrapX = (x: number): number => ((x % MARS_W) + MARS_W) % MARS_W;
/** Off the drivable band (the poles), or off the map. */
export const offMap = (y: number): boolean => y < POLE_ROWS || y >= MARS_H - POLE_ROWS;

const hash = (a: number, b: number, c: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 2_147_483_647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h = Math.imul(h ^ (h >>> 15), 1_103_515_245);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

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

/** What lies on tile (x, y), slopes aside: clear, a rock, sand. Rougher ground has more rocks, smooth low plains more
 *  sand (dunes). */
export function groundAt(h: Heights, x: number, y: number): Ahead {
  x = wrapX(x);
  if (offMap(y)) return AHEAD.edge;
  const r = relief(h, x, y);
  const rock = Math.min(0.3, 0.04 + r / 2500),
    sand = r < 150 ? 0.09 : 0.03;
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

/** A landing's goals (docs/mars-rover.md): drill the shallowest tile of a patch, drill all of a base site, drive to a
 *  flag far away, a photo from a place facing a hill, and air samples from AIR_SAMPLES places AIR_APART apart (anywhere). */
export type MarsGoalKind = 'ice' | 'site' | 'far' | 'photo' | 'air';
export const MARS_GOAL_KINDS: readonly MarsGoalKind[] = ['ice', 'site', 'far', 'photo', 'air'];
export interface MarsGoal {
  kind: MarsGoalKind;
  /** its area: top-left tile and size (the ice patch 3x3, the site 4x4, the flag and the photo's place 1x1); air: none */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the photo's hill, and the way the rover must face from its place */
  hill?: { x: number; y: number };
  facing?: Dir;
}
/** Air samples the air goal needs, each this far (tiles, straight, x wrapping) from every one counted before. */
export const AIR_SAMPLES = 3,
  AIR_APART = 15;
/** How far each goal is from the landing (tiles, from..to). */
export const GOAL_FAR: Readonly<Record<Exclude<MarsGoalKind, 'air'>, readonly [number, number]>> = {
  ice: [25, 30],
  site: [30, 40],
  far: [60, 80],
  photo: [20, 30],
};
const SIZE: Readonly<Record<MarsGoalKind, number>> = { ice: 3, site: 4, far: 1, photo: 1, air: 0 };
/** How far round where a goal should be its clear ground is looked for (tiles), and the photo's hill round its place. */
const NEAR_R = 8,
  HILL_R = 8;

// --- where a rover can get to ----------------------------------------------------------------------------------------

/** How far from a landing (tiles, each way) the drive is followed: the farthest goal, the room looked round it for clear
 *  ground, and its size, with a margin. */
export const REACH_R = GOAL_FAR.far[1] + NEAR_R + 4 + 4;
/** The tiles a rover landed on (x, y) can drive to, within `r` tiles of it each way: moves to the next tile east, west,
 *  north or south, blocked only by a step too steep and the poles (rocks and sand are hazards to go round, not walls). */
export interface Reach {
  x: number;
  y: number;
  r: number;
  /** how many tiles */
  size: number;
  has(x: number, y: number): boolean;
}
/** Flood-fills the tiles a rover can drive to from (x, y), within `r` each way: (2r+1)² heights read once, then each
 *  tile's four steps compared. REACH_R: about 37,000 tiles, a few ms. */
export function reachable(h: Heights, x: number, y: number, r = REACH_R): Reach {
  x = wrapX(x);
  const n = 2 * r + 1,
    seen = new Uint8Array(n * n);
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
  };
  if (offMap(y)) return reach;
  // (the heights, once: NaN off the drivable band)
  const hs = new Float64Array(n * n);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) hs[(dy + r) * n + dx + r] = offMap(y + dy) ? NaN : h.at(wrapX(x + dx), y + dy);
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

/** The goals of a landing on (x, y): each a different way, its distance in GOAL_FAR, all on ground the rover can drive
 *  to from there (`reach`). Null when one finds none near where it should be: a dead end, no landing there. The same
 *  for the same tile. (A rover keeps the goals it landed with: server marsrovers.ts.) */
export function goalsFor(h: Heights, x: number, y: number, reach: Reach = reachable(h, x, y)): MarsGoal[] | null {
  const out: MarsGoal[] = [];
  const turn = hash(x, y, 31) * Math.PI * 2;
  const kinds = ['ice', 'site', 'far', 'photo'] as const;
  for (let k = 0; k < kinds.length; k++) {
    const kind = kinds[k];
    const [lo, hi] = GOAL_FAR[kind];
    const d = lo + hash(x, y, 40 + k) * (hi - lo);
    const a0 = turn + (k * Math.PI) / 2 + (hash(x, y, 50 + k) - 0.5) * 0.6;
    const n = SIZE[kind];
    // (no clear ground in reach that way: the same distance a little round, either side, a sixteenth of a turn at a
    // time up to a quarter; none at all, a dead end)
    let at: { x: number; y: number } | null = null;
    for (let t = 0; t <= 8 && !at; t++) {
      const a = a0 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * (Math.PI / 8);
      const ty = Math.max(POLE_ROWS + 1, Math.min(MARS_H - POLE_ROWS - 1 - n, Math.round(y + d * Math.sin(a)))),
        tx = wrapX(Math.round(x + d * Math.cos(a)));
      at = clearNear(h, reach, tx, ty, n);
    }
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
  out.push({ kind: 'air', x, y, w: 0, h: 0 });
  return out;
}
/** Can a rover land on (x, y), and what are its goals there? Null: no. Clear ground, off the poles, nothing too steep
 *  round it, and every goal within its reach (goalsFor). Quick enough to ask on every pick (reachable). */
export function landingGoals(h: Heights, x: number, y: number): MarsGoal[] | null {
  x = wrapX(Math.round(x));
  y = Math.round(y);
  return landable(h, x, y) ? goalsFor(h, x, y) : null;
}
/** Is tile (x, y) in goal g's area? */
export const inGoal = (g: MarsGoal, x: number, y: number): boolean => {
  let dx = wrapX(x) - g.x;
  if (dx < 0) dx += MARS_W;
  return dx < g.w && y >= g.y && y < g.y + g.h;
};
/** The ice patch's shallowest tile (the first of them, row by row, if two are alike). */
export function shallowestOf(h: Heights, g: MarsGoal): { x: number; y: number; cm: number } {
  let best = { x: g.x, y: g.y, cm: Infinity };
  for (let dy = 0; dy < g.h; dy++)
    for (let dx = 0; dx < g.w; dx++) {
      const cm = iceAt(h, g.x + dx, g.y + dy);
      if (cm < best.cm) best = { x: wrapX(g.x + dx), y: g.y + dy, cm };
    }
  return best;
}

/** How far a rover has got with its goals: the site's tiles drilled (a bit each, row by row), where the air samples
 *  that counted were taken (x, y; at most AIR_SAMPLES). */
export interface GoalProgress {
  site: number;
  air: [number, number][];
}
export const noProgress = (): GoalProgress => ({ site: 0, air: [] });
/** Does an air sample at (x, y) count: AIR_APART from every one counted before? */
export function airCounts(p: GoalProgress, x: number, y: number): boolean {
  return p.air.length < AIR_SAMPLES && p.air.every(([ax, ay]) => {
    let dx = Math.abs(wrapX(x) - wrapX(ax));
    if (dx > MARS_W / 2) dx = MARS_W - dx;
    return Math.hypot(dx, y - ay) >= AIR_APART;
  });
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
    else if (g.kind === 'ice' && s.op === 'DRL' && inGoal(g, s.x, s.y)) {
      const b = shallowestOf(h, g);
      if (b.x === wrapX(s.x) && b.y === s.y) out.push('ice');
    } else if (g.kind === 'site' && s.op === 'DRL' && inGoal(g, s.x, s.y)) {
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

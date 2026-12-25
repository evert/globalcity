// The monster (Disaster.Monster, disasters.ts), after Micropolis's: it comes out of the water, or in from open ground,
// heads for the worst pollution, then the next worst nearby, tramples what it walks over, and goes back where it came
// from. It smells the city again at every stop. It walks diagonally, as its sprite does, zigzagging along the line to where it is going.
// Where it may go and what it wrecks is the ground's to say (MonsterGround, disasters.ts): its own city, and the cities
// beside it that a tornado could cross into. When a mayor leaves while it is in their city, it wrecks nothing more there
// and goes home.
import { CHUNK, isDirt, isTree, isWater, parseChunkKey, pollutionSource } from '@globalcity/shared';

/** Tiles it walks a step, along each axis. */
export const MONSTER_STRIDE = 3;
/** Polluted spots it visits, at most. */
export const MONSTER_VISITS = 3;
/** It turns back after this many steps, wherever it is... */
export const MONSTER_ROAM_STEPS = 60;
/** ...and is gone after this many, home or not. */
export const MONSTER_MAX_STEPS = 100;
/** It appears this far from the first spot (tiles), if the city is big enough. */
const ENTRY_NEAR = 24,
  ENTRY_FAR = 60;
/** How likely what it treads on is destroyed: each tile of its path, and the one beside it. */
const TREAD_P = 0.8,
  SIDE_P = 0.35;
/** The city's pollution is summed over squares this wide (tiles). */
const CELL = 8;
/** It goes for the next spot no nearer than this to one it has been to (tiles). */
const SPOT_GAP = 16;

export interface Spot {
  x: number;
  y: number;
  strength: number;
}
export interface MonsterGround {
  /** may it walk here? */
  mayEnter(x: number, y: number): boolean;
  /** are these two places in the same city? (going home, it may walk out of the one it is in) */
  sameCity(a: { x: number; y: number }, b: { x: number; y: number }): boolean;
  /** what stands here is trampled */
  trample(x: number, y: number): void;
  /** the pollution it can smell now, the worst first (pollutedSpots) */
  smell(): Spot[];
}

/** One monster on the loose. */
export interface Monster {
  x: number;
  y: number;
  /** where it came from, and goes back to */
  home: { x: number; y: number };
  /** the leg it is on: from where, to where */
  from: { x: number; y: number };
  to: { x: number; y: number };
  visited: { x: number; y: number }[];
  steps: number;
  goingHome: boolean;
  /** the tiles walked in the last step, trampled in the next (the clients see it get there first) */
  trail: { x: number; y: number }[];
  gone: boolean;
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** The polluted squares of these plots, the worst first, each at its strongest source. */
export function pollutedSpots(tiles: Uint32Array, W: number, plots: readonly string[]): Spot[] {
  const cells = new Map<number, Spot & { top: number }>();
  for (const key of plots) {
    const { cx, cy } = parseChunkKey(key);
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
        const s = pollutionSource(tiles[y * W + x]);
        if (!s) continue;
        const k = Math.floor(y / CELL) * W + Math.floor(x / CELL);
        const c = cells.get(k);
        if (!c) cells.set(k, { x, y, strength: s.strength, top: s.strength });
        else {
          c.strength += s.strength;
          if (s.strength > c.top) [c.x, c.y, c.top] = [x, y, s.strength];
        }
      }
  }
  return [...cells.values()].map(({ x, y, strength }) => ({ x, y, strength })).sort((a, b) => b.strength - a.strength);
}

/** Can it walk straight from a to b? */
function clear(ground: MonsterGround, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const n = Math.max(1, Math.ceil(dist(a, b) / 4));
  for (let k = 0; k <= n; k++) if (!ground.mayEnter(Math.round(a.x + ((b.x - a.x) * k) / n), Math.round(a.y + ((b.y - a.y) * k) / n))) return false;
  return true;
}

/** A monster on its way to `to`. `cityTiles`: the tiles it can
 *  come from (indices). Null if there is nowhere to come from. */
export function newMonster(
  tiles: Uint32Array,
  W: number,
  cityTiles: readonly number[],
  to: { x: number; y: number },
  ground: MonsterGround,
  rand = Math.random,
): Monster | null {
  const far = (min: number, pred: (v: number) => boolean): { x: number; y: number }[] =>
    cityTiles
      .filter((i) => pred(tiles[i]))
      .map((i) => ({ x: i % W, y: Math.floor(i / W) }))
      .filter((p) => dist(p, to) >= min && dist(p, to) <= ENTRY_FAR);
  // the water, or else the woods and open ground (no building, road or anything built)
  const open = (v: number): boolean => isTree(v) || isDirt(v);
  for (const pool of [far(ENTRY_NEAR, isWater), far(ENTRY_NEAR, open), far(MONSTER_STRIDE * 2, open), far(MONSTER_STRIDE * 2, () => true)])
    for (let tries = 0; tries < 60 && pool.length; tries++) {
      const at = pool[Math.floor(rand() * pool.length)];
      if (!clear(ground, at, to)) continue;
      return { ...at, home: at, from: at, to: { x: to.x, y: to.y }, visited: [], steps: 0, goingHome: false, trail: [], gone: false };
    }
  return null;
}

/** One simulation step. */
export function stepMonster(m: Monster, ground: MonsterGround, rand = Math.random): void {
  trample(m, ground, rand);
  m.steps++;
  if (m.steps > MONSTER_MAX_STEPS) {
    m.gone = true;
    return;
  }
  const here = { x: m.x, y: m.y };
  const arrived = dist(here, m.to) < MONSTER_STRIDE;
  if (m.goingHome) {
    if (arrived) {
      m.gone = true;
      return;
    }
  } else if (m.steps > MONSTER_ROAM_STEPS || !ground.mayEnter(here.x, here.y)) goHome(m);
  else if (arrived) nextSpot(m, ground);
  if (!walk(m, ground)) {
    // no way on: somewhere else, or home; a monster that can't get home either is gone
    if (m.goingHome) m.gone = true;
    else {
      nextSpot(m, ground);
      if (!walk(m, ground)) goHome(m);
    }
  }
}

function goHome(m: Monster): void {
  m.goingHome = true;
  m.from = { x: m.x, y: m.y };
  m.to = m.home;
}

/** Been here: on to the next polluted spot, near ones before worse ones far off, or home. */
function nextSpot(m: Monster, ground: MonsterGround): void {
  m.visited.push({ x: m.to.x, y: m.to.y });
  const here = { x: m.x, y: m.y };
  if (m.visited.length < MONSTER_VISITS) {
    const next = ground
      .smell()
      .filter((s) => !m.visited.some((v) => dist(v, s) < SPOT_GAP))
      .map((s) => ({ s, worth: s.strength / (1 + dist(here, s) / 20) }))
      .sort((a, b) => b.worth - a.worth)
      .find(({ s }) => clear(ground, here, s));
    if (next) {
      m.from = here;
      m.to = { x: next.s.x, y: next.s.y };
      return;
    }
  }
  goHome(m);
}

/** A stride along the diagonal that keeps nearest to the line of this leg. False if there is no way. */
function walk(m: Monster, ground: MonsterGround): boolean {
  const dx = m.to.x - m.from.x,
    dy = m.to.y - m.from.y,
    len = Math.hypot(dx, dy) || 1;
  const left = dist(m, m.to);
  let best: { x: number; y: number; sx: number; sy: number; off: number } | null = null;
  for (const sx of [1, -1])
    for (const sy of [1, -1]) {
      const x = m.x + sx * MONSTER_STRIDE,
        y = m.y + sy * MONSTER_STRIDE;
      if (dist({ x, y }, m.to) >= Math.max(left, MONSTER_STRIDE) || !(ground.mayEnter(x, y) || (m.goingHome && ground.sameCity(m, { x, y })))) continue; // (closer every step)
      const off = Math.abs((x - m.from.x) * dy - (y - m.from.y) * dx) / len;
      if (!best || off < best.off) best = { x, y, sx, sy, off };
    }
  if (!best) return false;
  for (let k = 1; k <= MONSTER_STRIDE; k++) m.trail.push({ x: m.x + best.sx * k, y: m.y + best.sy * k });
  m.x = best.x;
  m.y = best.y;
  return true;
}

function trample(m: Monster, ground: MonsterGround, rand: () => number): void {
  for (const t of m.trail) {
    if (rand() < TREAD_P) ground.trample(t.x, t.y);
    if (rand() < SIDE_P) ground.trample(t.x + (rand() < 0.5 ? 1 : -1), t.y);
  }
  m.trail = [];
}

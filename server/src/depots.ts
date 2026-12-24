// The repair depots' robot crews (shared/src/depot.ts, docs/mars-rover.md Phase 3). In a city with a depot, what a
// disaster or a fire destroys is written down as it goes (`wrecked`, before the tile is overwritten): a road, rail or
// power line tile (a crossing is two layers), or a zone's centre and kind (residential, commercial, industrial). Each
// powered depot has CREWS_A_DEPOT crews, which go anywhere in the city they can drive to (a road tile is quicker than
// open ground): what is to be rebuilt goes to the free crew that is there soonest, whichever depot it's of, so a city
// with fewer depots waits longer. It drives there along its path, works, and lays it again for the tool's price; then the next, or home to its bay. Something not
// ready yet (still burning, flooded, fallout) waits; something built over by the mayor is forgotten. Bounded: the
// records (DAMAGE_MAX a city, the oldest go first), the crews (a few a depot, DEPOTS_MAX a city), one search a crew a
// step at most, over the city's box only (and what none can get to is left alone for CUT_OFF_STEPS). The records are saved (depots.json); the crews are not (home after a
// restart).
import fs from 'node:fs';
import {
  CREWS_A_DEPOT,
  CREW_OFFROAD_MS,
  CREW_ROAD_MS,
  CREW_WORK_MS,
  CREW_FIRE_CLEAR,
  MARS_GOAL_SCIENCE,
  FIRE,
  LASTFIRE,
  LOMASK,
  RADTILE,
  RUBBLE,
  TICK_MS,
  TOOLS,
  ZONE_LAYS,
  crewLegMs,
  findZoneCenter,
  isBuildingTile,
  isCustomTile,
  isDirt,
  isHouse,
  isBikeRoad,
  isLevelCrossing,
  isOverWater,
  isRail,
  isRoad,
  isRubble,
  isSinkhole,
  isTree,
  isWater,
  isWire,
  isZoneTile,
  depotOf,
  type CrewLeg,
  type MarsGoalKind,
  repairOrder,
  type RepairLay,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { refreshMilestoneStats, type PlayerRecord } from './players.ts';
import { warn } from './util.ts';
import { zoneKind } from './zones.ts';
import type { World } from './world.ts';

/** Records kept a city at most (the oldest go first). */
export const DAMAGE_MAX = 500;
/** What no free crew could drive to isn't looked for again for this long (steps): each such search covers all of the city. */
const CUT_OFF_STEPS = 12;
/** Saved at most this often. */
const SAVE_MS = 30_000;
/** Legs started and not yet taken (nobody takes them: a simulation on its own), at most. */
const STARTED_MAX = 1000;

/** What was destroyed on a tile: its index, what to lay there again in order, when. */
export interface Damage {
  i: number;
  lay: RepairLay[];
  at: number;
}
/** A depot as the simulation found it this step: its owner, its footprint's top left (tile index), powered or not. */
export interface DepotSite {
  ownerId: string;
  i: number;
  powered: boolean;
}
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface DepotHost {
  world: World;
  /** the city whose tile (x, y) is */
  ownerAt(x: number, y: number): string | undefined;
  /** what a city may do: its crews go out (playing, not frozen), its funds, its crews rebuild zones too; frozen (its
   *  mayor away: its depots weren't looked at, what it has to rebuild is kept) */
  city(id: string): { working: boolean; frozen: boolean; funds: number; zones: boolean } | null;
  /** the box round all its plots (tiles, the last ones in it), null without any */
  bounds(id: string): Box | null;
  /** lay `lay` on (x, y) for city `id`, charged its price: whether it was */
  build(id: string, lay: RepairLay, x: number, y: number): boolean;
}
interface Crew {
  id: number;
  ownerId: string;
  /** its depot's footprint top left (tile index), its bay there */
  depot: number;
  bay: number;
  leg: CrewLeg;
  /** what it's on its way to rebuild (null: home) */
  target: Damage | null;
  /** the tile it ends its leg on (-1: its bay) */
  end: number;
  /** its leg's first step, and the one it's done at */
  from: number;
  due: number;
}
/** A crew free to go out: its depot, its bay, and itself if it is out already. */
interface Free {
  d: DepotSite;
  bay: number;
  c: Crew | undefined;
}
type Ready = 'ready' | 'wait' | 'gone';

const isFire = (v: number): boolean => (v & LOMASK) >= FIRE && (v & LOMASK) <= LASTFIRE;
const isFlood = (v: number): boolean => (v & LOMASK) >= RUBBLE + 4 && (v & LOMASK) < RUBBLE + 8;
/** A tile something can be laid on again: bare, rubble, burnt; one that will be (burning, flooded, fallout, a sinkhole); or not. */
function groundState(v: number): Ready {
  if (isDirt(v) || isRubble(v)) return 'ready';
  if (isFire(v) || isFlood(v) || (v & LOMASK) === RADTILE || isSinkhole(v)) return 'wait';
  return 'gone';
}
/** How long a crew takes to drive onto tile v (ms, at the real step's pace), Infinity: it can't. */
export function driveMs(v: number): number {
  if (isRoad(v) || isLevelCrossing(v)) return CREW_ROAD_MS;
  if (isWater(v) || isOverWater(v) || isFire(v) || isFlood(v) || (v & LOMASK) === RADTILE) return Infinity;
  if (isBuildingTile(v) || isCustomTile(v) || isZoneTile(v) || isHouse(v)) return Infinity;
  if (isDirt(v) || isRubble(v) || isTree(v) || isRail(v) || isWire(v)) return CREW_OFFROAD_MS;
  return Infinity;
}
/** driveMs by tile value (0: can't), as a search asks it of every tile of a city: a few thousand values at most. */
const driveOf = new Map<number, number>();
function driveCost(v: number): number {
  let ms = driveOf.get(v);
  if (ms === undefined) {
    ms = driveMs(v);
    if (ms === Infinity) ms = 0;
    if (driveOf.size >= 20_000) driveOf.clear();
    driveOf.set(v, ms);
  }
  return ms;
}
/** What to lay on a line tile again (a crossing is two layers), none if it isn't one. */
function linesOf(v: number): RepairLay[] {
  if (isOverWater(v)) return [];
  const out: RepairLay[] = [];
  if (isRoad(v) || isLevelCrossing(v)) out.push(isBikeRoad(v) ? 'bikelane' : 'road');
  if (isRail(v)) out.push('rail');
  if (isWire(v)) out.push('wire');
  return out;
}
const ZONE_OF: Partial<Record<ReturnType<typeof zoneKind>, RepairLay>> = { res: 'residential', com: 'commercial', ind: 'industrial' };

/** City p's Mars goals done are `done` now (marsrovers.ts doneOf): kept, its milestones with them. What it newly got
 *  (the depot, its crews rebuilding zones), null if nothing changed. */
export function marsRewards(p: PlayerRecord, done: MarsGoalKind[], surveyed = false): { depot: boolean; zones: boolean; science: number } | null {
  const same = done.length === (p.marsDone?.length ?? 0) && done.every((k) => p.marsDone!.includes(k));
  if (same && (!surveyed || p.marsDepot)) return null;
  const before = depotOf(p.marsDone, !!p.marsDepot),
    after = depotOf(done, !!p.marsDepot || surveyed);
  // (the photo's and the air samples' science, the first time each is done)
  const science = done.reduce((n, k) => n + (p.marsDone?.includes(k) ? 0 : (MARS_GOAL_SCIENCE[k] ?? 0)), 0);
  p.marsDone = done;
  p.marsDepot = after.depot;
  if (after.depot !== before.depot) refreshMilestoneStats(p);
  return { depot: after.depot && !before.depot, zones: after.zones && !before.zones, science };
}

/** The crews' path search's scratch, as large as the largest city's box so far: one search runs at a time (the server's
 *  one thread), each stamped with its number (gen) so none is cleared. */
const makeScratch = (cells: number) => ({
  cells,
  gen: 0,
  seen: new Uint32Array(cells),
  /** ms to drive onto a cell: 0 can't, -1 a goal */
  walk: new Int32Array(cells),
  dist: new Int32Array(cells),
  prev: new Int32Array(cells),
});
let scratch = makeScratch(0);
/** What is still to be looked at, by its cost in turn: a step costs a few whole COST_MS, so as many lists as the dearest
 *  step has, used round and round, keep it in order. */
const COST_MS = 100,
  buckets: number[][] = Array.from({ length: CREW_OFFROAD_MS / COST_MS + 1 }, () => []);

export class Depots {
  /** what is to be rebuilt, by city, the oldest first */
  private readonly damage = new Map<string, Damage[]>();
  /** by depot and bay ("i:bay") */
  private readonly crews = new Map<string, Crew>();
  /** the cities with a depot (powered or not), as of the last step: only theirs is written down */
  private withDepot = new Set<string>();
  /** what no free crew could drive to, and the step it's looked for again */
  private readonly cutOff = new WeakMap<Damage, number>();
  private started: CrewLeg[] = [];
  private nextId = 1;
  private dirty = false;
  private savedAt = 0;
  /** how long a step takes (ms): a test server's are shorter, and its crews as much quicker */
  static tickMs = TICK_MS;

  constructor(
    private readonly host: DepotHost,
    private readonly file: string | null = null,
  ) {
    try {
      if (file && fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as { damage?: Record<string, Damage[]>; cities?: string[] };
        for (const [id, list] of Object.entries(f.damage ?? {})) this.damage.set(id, list.slice(-DAMAGE_MAX));
        this.withDepot = new Set(f.cities ?? []);
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }
  private save(): void {
    if (!this.file) return;
    atomicWrite(this.file, JSON.stringify({ damage: Object.fromEntries(this.damage), cities: [...this.withDepot] }));
    this.dirty = false;
  }
  flush(): void {
    if (this.dirty) this.save();
  }

  /** What is to be rebuilt in city id (for tests and the dev hook). */
  damageOf(id: string): readonly Damage[] {
    return this.damage.get(id) ?? [];
  }
  /** Every crew's leg now (for someone starting to watch). */
  legs(): CrewLeg[] {
    return [...this.crews.values()].map((c) => c.leg);
  }
  takeStarted(): CrewLeg[] {
    const s = this.started;
    this.started = [];
    return s;
  }

  /** Tile (x, y) is about to be destroyed (a disaster, a fire): what stands there written down, in a city with a
   *  depot. A building's whole footprint goes with it: its zone, at its centre. */
  wrecked(x: number, y: number, now = Date.now()): void {
    const w = this.host.world;
    if (x < 0 || y < 0 || x >= w.W || y >= w.H) return;
    const owner = this.host.ownerAt(x, y);
    if (!owner || !this.withDepot.has(owner)) return;
    const v = w.get(x, y);
    if (isBuildingTile(v)) {
      const z = findZoneCenter(w, x, y);
      const lay = z && !isCustomTile(w.get(z.cx, z.cy)) ? ZONE_OF[zoneKind(w.get(z.cx, z.cy))] : undefined;
      if (lay && z!.w === 3 && this.host.ownerAt(z!.cx, z!.cy) === owner) this.note(owner, z!.cy * w.W + z!.cx, [lay], now);
      return;
    }
    const lay = linesOf(v);
    if (lay.length) this.note(owner, y * w.W + x, lay, now);
  }
  private note(owner: string, i: number, lay: RepairLay[], now: number): void {
    const list = this.damage.get(owner) ?? [];
    if (list.some((d) => d.i === i)) return;
    list.push({ i, lay, at: now });
    if (list.length > DAMAGE_MAX) list.splice(0, list.length - DAMAGE_MAX);
    this.damage.set(owner, list);
    this.dirty = true;
  }

  /** Is damage d ready to be rebuilt, still to wait, or gone (built over, out of the city)? */
  private ready(owner: string, d: Damage): Ready {
    const w = this.host.world,
      x = d.i % w.W,
      y = Math.floor(d.i / w.W);
    if (this.host.ownerAt(x, y) !== owner) return 'gone';
    const zone = ZONE_LAYS.includes(d.lay[0]);
    let state: Ready = zone ? 'ready' : groundState(w.get(x, y));
    if (zone)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const s = groundState(w.get(x + dx, y + dy));
          if (s === 'gone') return 'gone';
          if (s === 'wait') state = 'wait';
        }
    // (nobody works near a fire: it waits till the fire is out)
    return state === 'ready' && this.nearFire(x, y, CREW_FIRE_CLEAR + (zone ? 1 : 0)) ? 'wait' : state;
  }
  private nearFire(x: number, y: number, r: number): boolean {
    const w = this.host.world;
    for (let yy = Math.max(0, y - r); yy <= Math.min(w.H - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(w.W - 1, x + r); xx++) if (isFire(w.tiles[yy * w.W + xx])) return true;
    return false;
  }

  /** One step of the simulation: crews done with their legs rebuild or are home; idle ones go out to the next thing,
   *  or home. `depots`: every depot the simulation found this step. */
  step(step: number, now: number, depots: readonly DepotSite[]): void {
    const was = this.withDepot;
    this.withDepot = new Set(depots.map((d) => d.ownerId));
    // (a frozen city's depots weren't looked at: kept as they were)
    for (const id of was) if (!this.withDepot.has(id) && this.host.city(id)?.frozen) this.withDepot.add(id);
    if (was.size !== this.withDepot.size || [...was].some((id) => !this.withDepot.has(id))) this.dirty = true;
    // (a city without a depot any more: its records go)
    for (const id of this.damage.keys())
      if (!this.withDepot.has(id)) {
        this.damage.delete(id);
        this.dirty = true;
      }
    const sites = new Map(depots.map((d) => [d.i, d]));
    for (const [key, c] of this.crews) {
      const site = sites.get(c.depot);
      // its depot gone (or its city frozen): gone with it
      if (!site || site.ownerId !== c.ownerId) {
        this.crews.delete(key);
        continue;
      }
      if (c.due > step) continue;
      if (c.target) {
        this.repair(c.ownerId, c.target);
        c.target = null;
      } else if (c.end < 0) this.crews.delete(key);
    }
    const free = new Map<string, Free[]>();
    for (const d of depots)
      for (let bay = 0; bay < CREWS_A_DEPOT; bay++) {
        const c = this.crews.get(`${d.i}:${bay}`);
        if (c && c.due > step) continue;
        const list = free.get(d.ownerId);
        if (list) list.push({ d, bay, c });
        else free.set(d.ownerId, [{ d, bay, c }]);
      }
    for (const [owner, crews] of free) {
      const city = this.host.city(owner);
      // (at home: nothing to do while its depot isn't powered, or its city can't pay or isn't playing)
      const go = city?.working && city.funds > 0 ? crews.filter((f) => f.d.powered) : [];
      const want = go.length ? this.wanted(owner, city!.zones, step) : [];
      while (go.length && want.length) {
        const job = this.nextJob(owner, go, want, step);
        if (!job) break;
        const { d, bay, c } = job.crew;
        this.start(step, now, d, bay, c, job.path, job.damage);
        go.splice(go.indexOf(job.crew), 1);
        crews.splice(crews.indexOf(job.crew), 1);
        want.splice(want.indexOf(job.damage), 1);
      }
      for (const { d, bay, c } of crews) if (c && c.end >= 0) this.start(step, now, d, bay, c, this.pathHome(d, c.end), null);
    }
    if (this.dirty && now - this.savedAt >= SAVE_MS) {
      this.savedAt = now;
      this.save();
    }
  }

  /** Lay damage d again for its city: every layer, each for its price. Done (or gone): forgotten; not ready, or the
   *  city couldn't pay: kept for later. */
  private repair(owner: string, d: Damage): void {
    const list = this.damage.get(owner);
    if (!list?.includes(d)) return;
    const state = this.ready(owner, d);
    if (state === 'wait') return;
    const w = this.host.world,
      x = d.i % w.W,
      y = Math.floor(d.i / w.W);
    if (state === 'ready')
      for (const [n, lay] of d.lay.entries()) {
        if (this.host.build(owner, lay, x, y)) continue;
        // (the first layer not laid: for want of money, later; else it can't be any more)
        if (n === 0 && (this.host.city(owner)?.funds ?? 0) < TOOLS[lay].cost + 9) return;
        break;
      }
    list.splice(list.indexOf(d), 1);
    this.dirty = true;
  }

  /** What a free crew of city `owner` could rebuild now: ready, nobody on the way to it, not lately found cut off. */
  private wanted(owner: string, zones: boolean, step: number): Damage[] {
    const list = this.damage.get(owner);
    if (!list?.length) return [];
    const taken = new Set<Damage>();
    for (const o of this.crews.values()) if (o.target) taken.add(o.target);
    const want: Damage[] = [];
    for (let k = list.length - 1; k >= 0; k--) {
      const q = list[k];
      if (taken.has(q) || (!zones && ZONE_LAYS.includes(q.lay[0])) || (this.cutOff.get(q) ?? 0) > step) continue;
      const s = this.ready(owner, q);
      if (s === 'gone') {
        list.splice(k, 1);
        this.dirty = true;
      } else if (s === 'ready') want.push(q);
    }
    return want;
  }
  /** The next of `want` to rebuild, which of the crews `free` is there soonest (from where it is, or its depot), and its
   *  way there. What none of them can drive to is taken out of `want`. */
  private nextJob(owner: string, free: readonly Free[], want: Damage[], step: number): { damage: Damage; crew: Free; path: number[] } | null {
    const crewAt = new Map<number, Free>();
    for (const f of free) for (const i of f.c && f.c.end >= 0 ? [f.c.end] : this.exits(f.d)) if (!crewAt.has(i)) crewAt.set(i, f);
    if (!crewAt.size) return null;
    // (the first in repairOrder they can reach, the nearest of that)
    while (want.length) {
      const tier = Math.min(...want.map((q) => repairOrder(q.lay)));
      const goals = new Map(want.filter((q) => repairOrder(q.lay) === tier).map((q) => [q.i, q]));
      const path = this.search(owner, [...crewAt.keys()], (i) => goals.has(i));
      if (path) return { damage: goals.get(path[path.length - 1])!, crew: crewAt.get(path[0])!, path };
      for (const q of goals.values()) {
        this.cutOff.set(q, step + CUT_OFF_STEPS);
        want.splice(want.indexOf(q), 1);
      }
    }
    return null;
  }
  /** The way home from tile `at` to a tile by its depot. */
  private pathHome(d: DepotSite, at: number): number[] {
    const exits = new Set(this.exits(d));
    return this.search(d.ownerId, [at], (i) => exits.has(i)) ?? [at];
  }
  /** The tiles round a depot's footprint a crew leaves and comes home by: the south side first (its yard opens
   *  south), those it can drive on. */
  private exits(d: DepotSite): number[] {
    const w = this.host.world,
      x0 = d.i % w.W,
      y0 = Math.floor(d.i / w.W);
    const out: number[] = [];
    const add = (x: number, y: number): void => {
      if (x >= 0 && y >= 0 && x < w.W && y < w.H && driveMs(w.get(x, y)) < Infinity) out.push(y * w.W + x);
    };
    for (let x = x0; x < x0 + 4; x++) add(x, y0 + 4);
    for (let y = y0 + 3; y >= y0; y--) {
      add(x0 - 1, y);
      add(x0 + 4, y);
    }
    for (let x = x0; x < x0 + 4; x++) add(x, y0 - 1);
    return out;
  }
  /** The quickest drive (tile indices, the first a start) from any of `from` to a tile `goal` says yes to, within the
   *  box round city `owner`: a road tile is quicker than open ground. The goal itself needn't be drivable (a zone's rubble is). */
  private search(owner: string, from: readonly number[], goal: (i: number) => boolean): number[] | null {
    const w = this.host.world,
      W = w.W;
    const box = this.host.bounds(owner);
    if (!box) return null;
    // (2 tiles round it too: the way round a depot at its edge)
    const x0 = box.x0 - 2,
      y0 = box.y0 - 2,
      S = box.x1 - x0 + 3,
      H = box.y1 - y0 + 3;
    if (S * H > scratch.cells) scratch = makeScratch(S * H);
    // (the scratch arrays are shared and stamped with the search's number, so nothing is cleared or made a search)
    const g = ++scratch.gen;
    const { seen, dist, prev, walk } = scratch;
    for (const b of buckets) b.length = 0;
    let left = 0;
    const push = (cost: number, j: number): void => {
      buckets[(cost / COST_MS) % buckets.length].push(j);
      left++;
    };
    /** what it takes to drive onto local cell j (ms; -1: a goal, reached from beside it whatever it is; 0: can't) */
    const onto = (j: number): number => {
      if (seen[j] === g) return walk[j];
      const gx = x0 + (j % S),
        gy = y0 + Math.floor(j / S);
      let v = 0;
      if (gx >= 0 && gy >= 0 && gx < W && gy < w.H) {
        const gi = gy * W + gx;
        if (goal(gi)) v = -1;
        else v = driveCost(w.tiles[gi]);
      }
      seen[j] = g;
      walk[j] = v;
      dist[j] = 0x7fffffff;
      prev[j] = -1;
      return v;
    };
    for (const i of from) {
      const x = (i % W) - x0,
        y = Math.floor(i / W) - y0;
      if (x < 0 || y < 0 || x >= S || y >= H) continue;
      const j = y * S + x;
      onto(j);
      dist[j] = 0;
      prev[j] = -1;
      push(0, j);
    }
    const back = (j: number): number[] => {
      const path: number[] = [];
      for (let k = j; k >= 0; k = prev[k]) path.push((y0 + Math.floor(k / S)) * W + x0 + (k % S));
      return path.reverse();
    };
    for (let cost = 0; left > 0;) {
      const j = buckets[(cost / COST_MS) % buckets.length].pop();
      if (j === undefined) {
        cost += COST_MS;
        continue;
      }
      left--;
      if (cost > dist[j]) continue;
      const here = walk[j];
      if (here === -1) return back(j);
      // (a start is left whatever it is; other tiles only if they can be driven on)
      if (cost > 0 && here === 0) continue;
      const lx = j % S;
      for (let a = 0; a < 4; a++) {
        const k = a === 0 ? (lx + 1 < S ? j + 1 : -1) : a === 1 ? (lx > 0 ? j - 1 : -1) : a === 2 ? (j + S < S * H ? j + S : -1) : j - S;
        if (k < 0) continue;
        const v = onto(k);
        if (v === 0) continue;
        const c = cost + (v === -1 ? CREW_OFFROAD_MS : v);
        if (c >= dist[k]) continue;
        dist[k] = c;
        prev[k] = j;
        push(c, k);
      }
    }
    return null;
  }

  /** A crew's next leg: along `path` (tile indices), to rebuild `damage` at its end, or home (null). */
  private start(step: number, now: number, d: DepotSite, bay: number, c: Crew | undefined, path: number[], damage: Damage | null): void {
    const w = this.host.world,
      W = w.W;
    const k = Depots.tickMs / TICK_MS;
    const out = !c || c.end < 0;
    const tiles = out ? [path[0], ...path] : path;
    const ms: number[] = [];
    for (let n = 1; n < tiles.length; n++)
      ms.push(Math.round(k * (out && n === 1 ? CREW_ROAD_MS : driveMs(w.tiles[tiles[n]]) === Infinity ? CREW_OFFROAD_MS : driveMs(w.tiles[tiles[n]]))));
    // (home: on into its bay from the last tile)
    if (!damage) {
      tiles.push(tiles[tiles.length - 1]);
      ms.push(Math.round(k * CREW_ROAD_MS));
    }
    const work = damage ? Math.round(k * CREW_WORK_MS[ZONE_LAYS.includes(damage.lay[0]) ? 'zone' : 'line']) : 0;
    const leg: CrewLeg = {
      id: c?.id ?? this.nextId++,
      depot: [d.i % W, Math.floor(d.i / W)],
      bay,
      path: tiles.flatMap((i) => [i % W, Math.floor(i / W)]),
      ms,
      at: now,
      work,
    };
    if (out) leg.out = true;
    if (!damage) leg.home = true;
    const steps = Math.max(1, Math.ceil(crewLegMs(leg) / Depots.tickMs));
    this.crews.set(`${d.i}:${bay}`, {
      id: leg.id,
      ownerId: d.ownerId,
      depot: d.i,
      bay,
      leg,
      target: damage,
      end: damage ? path[path.length - 1] : -1,
      from: step,
      due: step + steps,
    });
    this.started.push(leg);
    if (this.started.length > STARTED_MAX) this.started.shift();
  }
}

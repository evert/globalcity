// Natural disasters (shared/src/disasters.ts): which kinds a city can get comes from the world's hazard map; at
// most one strikes every 10 minutes in the whole world (about one every 15 on average), always in a city whose mayor is online (for
// 10 minutes or more: DISASTER_JOIN_GRACE_MS, sim.ts) and that hasn't been struck in the last 4 hours (DISASTER_CITY_GAP_MS), and everyone playing is
// told; a disaster only ever touches the plots of the city it strikes, but for a tornado and a monster, which can cross into
// the next (mayStrike). A monster comes by itself far more rarely than the rest (MONSTER_P). Damage is Micropolis-style: buildings hit become rubble (or catch fire),
// floods cover low land next to water and then recede, a tornado tears a path across town. A nuclear plant melts down
// (meltdown) when an earthquake or tornado brings it down, and very rarely by itself (MELTDOWN_RANDOM_MS); it is
// fire-proof (sim.ts ignite).
import {
  CHUNK,
  LOMASK,
  BULLBIT,
  BURNBIT,
  RUBBLE,
  FLOOD,
  DIRT,
  isCustomTile,
  isDirt,
  Disaster,
  DISASTERS,
  DISASTER_COUNT,
  DISASTER_MIN_GAP_MS,
  DISASTER_CITY_GAP_MS,
  DISASTER_STEP_P,
  DISASTER_MIN_POP,
  hazardBit,
  FLOOD_RAIN_MM_H,
  isWater,
  isTree,
  isWire,
  isRoad,
  isRail,
  isOverWater,
  isOffshoreTile,
  chunkKey,
  parseChunkKey,
  type ActiveDisaster,
  WILDFIRE_SURGE_MS,
  NUCLEAR,
  RADTILE,
  FIRE,
  LASTFIRE,
  ZONEBIT,
  isHouse,
  MELTDOWN_FALLOUT,
  MELTDOWN_RADIUS,
  MELTDOWN_RANDOM_MS,
  MELTDOWN_UNIVERSITY_FACTOR,
  TICK_MS,
  copy,
  SINKHOLEBASE,
  SINKHOLE_MS,
  SINKHOLE_SPREAD_P,
  SINKHOLE_WIDER_MAX,
  SINKHOLE_WIDER_STEPS,
  fixSinkhole,
  isSinkhole,
  sinkholeSites,
  CUSTOMCENTRE,
  CUSTOMFILL,
  IMPACT,
} from '@globalcity/shared';
import type { World } from './world.ts';
import type { Players, PlayerRecord } from './players.ts';
import type { Elevation } from './elevation.ts';
import { MONSTER_MAX_STEPS, newMonster, pollutedSpots, stepMonster, type Monster, type MonsterGround } from './monster.ts';
import { findZoneCenter, clearFootprint, isBuildingTile } from './zones.ts';
import { config } from './config.ts';
import { settings } from './settings.ts';

/** DISASTER_EVERY_MS (testing, config.ts): a disaster exactly this often, instead of the usual gap (DISASTER_MIN_GAP_MS) and the random
 *  wait after it, and no rest for a city that was just struck (DISASTER_CITY_GAP_MS) */
const minGapMs = (): number => config.disasterEveryMs || DISASTER_MIN_GAP_MS;
const stepP = (): number => (config.disasterEveryMs ? 1 : DISASTER_STEP_P);
const cityGapMs = (): number => (config.disasterEveryMs ? 0 : DISASTER_CITY_GAP_MS);

/** Land no higher than this (metres) next to water floods. */
const FLOOD_MAX_ELEV = 10;
/** The weather's disasters, which a weather satellite warns of (missions.ts): they do this share of the damage. */
const WEATHER_KINDS = new Set([Disaster.Flood, Disaster.Storm, Disaster.Tornado, Disaster.Blizzard]);
const WARNED_SHARE = 0.5;
const FLOOD_RISE_STEPS = 8,
  FLOOD_SPREAD_P = 0.35,
  FLOOD_RECEDE_P = 0.12,
  FLOOD_STRETCH = 12;
const TORNADO_STEPS = 36,
  TORNADO_SPEED = 1.6,
  TORNADO_HIT_P = 0.7;
const QUAKE_SHAKE_MS = 12_000;
/** The share of the random strikes that are a monster instead (the monsters setting). */
const MONSTER_P = 1 / 30;
/** The share of the rest that are a sinkhole instead (the sinkholes setting): nearly every big city has somewhere for one,
 *  so as one more kind among its hazards it would be the commonest of all. */
const SINKHOLE_P = 1 / 10;
/** What a monster treads on burns, now and then, instead of falling to rubble. */
const MONSTER_FIRE_P = 0.08;
/** A blizzard brings lines down this far round its middle (tiles, the least and how much more it can be): wider than
 *  an earthquake (10-17), within the snow the map draws (48), never all over a big city. */
const BLIZZARD_RADIUS = 28,
  BLIZZARD_RADIUS_MORE = 13;

const rand = Math.random;
const randInt = (n: number): number => Math.floor(rand() * n);
/** A random index, each in proportion to its weight. */
const pickWeighted = (weights: number[]): number => {
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
};
const rubble = (): number => (RUBBLE + randInt(4)) | BULLBIT;
const floodTile = (): number => (FLOOD + randInt(4)) | BULLBIT;
const isFlood = (v: number): boolean => {
  const id = v & LOMASK;
  return id >= FLOOD && id < FLOOD + 4;
};

interface Run {
  id: number;
  kind: Disaster;
  p: PlayerRecord;
  x: number;
  y: number;
  until: number;
  steps: number;
  /** tornado heading */
  dx?: number;
  dy?: number;
  /** flood: the water's edge it spreads from, and the tiles it has covered */
  flooded?: Set<number>;
  /** flood rising (spreads) for this many more steps, then recedes */
  rise?: number;
  /** blizzard / storm: hits left to make */
  hits?: number;
  /** blizzard: how far from its middle it brings lines down (tiles) */
  radius?: number;
  /** sinkhole: its tiles, and how many more it may take */
  hole?: number[];
  wider?: number;
  /** its city's weather satellite gave warning: half the damage (WARNED_SHARE) */
  warned?: boolean;
  /** one that moves: the cities it has been in (ids) */
  been: Set<string>;
  monster?: Monster;
}

export interface DisasterHooks {
  ignite(x: number, y: number): boolean;
  /** what stands on (x, y) is about to be destroyed (the repair depots write it down: depots.ts) */
  wrecked?(x: number, y: number): void;
  /** a wildfire broke out in this city: its fires surge (spread faster, past fire stations) until `until` (ms) */
  wildfire?(playerId: string, until: number): void;
  isFrozen(id: string): boolean;
  /** this city has a powered university (its plants melt down by themselves less often: MELTDOWN_UNIVERSITY_FACTOR) */
  poweredUniversity?(id: string): boolean;
  /** the real weather at a tile (heavy rain makes floods likelier), if the server has it */
  weatherAt?(x: number, y: number): { rate: number } | null;
  /** this city has a weather satellite at work: storms come with a warning, and do half the damage */
  warned?(id: string): boolean;
  /** where the disasters are kept across restarts (history.db), if anywhere */
  log?: { recordDisaster(kind: number, at: number): void; disastersSince(since: number): { kind: number; at: number }[] };
}

/** `playerId` '*': for everyone else playing (the stricken city's mayor gets their own message). */
export interface DisasterToast {
  playerId: string;
  kind: 'error' | 'info';
  msg: string;
  at: { x: number; y: number };
  except?: string;
  big: true;
}

export class Disasters {
  private runs: Run[] = [];
  /** when the last disaster struck anywhere (ms epoch): at most one per DISASTER_MIN_GAP_MS in the whole world */
  private lastStrike = 0;
  /** announcements not yet delivered (the simulation hands them on every step; the dev hook straight away) */
  private toasts: DisasterToast[] = [];
  private nextId = 1;
  /** the mayors playing now, and for a while (as of the last step): whose cities can be struck, or crossed into */
  private online = new Set<string>();
  /** bumps when the active list changes (the network layer re-publishes) */
  version = 0;

  constructor(
    private readonly world: World,
    private readonly players: Players,
    private readonly hazards: Uint8Array,
    private readonly elevation: Elevation,
    private readonly hooks: DisasterHooks,
  ) {
    // survive restarts: the last strike is the latest one any city remembers, and the last day's from history.db
    for (const p of players.players.values()) this.lastStrike = Math.max(this.lastStrike, p.lastDisaster ?? 0);
    this.past = (hooks.log?.disastersSince(Date.now() - 86_400_000) ?? []) as { kind: Disaster; at: number }[];
  }

  /** Disasters started since `since` (ms epoch), for the world stats; a day of them is kept. */
  history(since: number): { kind: Disaster; at: number }[] {
    return this.past.filter((e) => e.at >= since);
  }
  private past: { kind: Disaster; at: number }[] = [];
  /** A disaster started: kept for the last day's list, and in history.db. */
  private remember(kind: Disaster, at: number): void {
    this.past = this.past.filter((e) => at - e.at < 86_400_000);
    this.past.push({ kind, at });
    this.hooks.log?.recordDisaster(kind, at);
  }

  /** Take the announcements made since the last call. */
  takeToasts(): DisasterToast[] {
    const t = this.toasts;
    this.toasts = [];
    return t;
  }

  /** How much likelier a flood is in city p right now: up to 5x in heavy rain (FLOOD_RAIN_MM_H) at its first plot. */
  floodWeight(p: PlayerRecord): number {
    const first = p.chunks[0] ? parseChunkKey(p.chunks[0]) : null;
    const w = first ? this.hooks.weatherAt?.((first.cx + 0.5) * CHUNK, (first.cy + 0.5) * CHUNK) : null;
    return 1 + 4 * Math.min(1, (w?.rate ?? 0) / FLOOD_RAIN_MM_H);
  }

  /** Disasters possible somewhere in a city (HAZARD bits over its plots). */
  hazardsOf(p: PlayerRecord): number {
    let h = 0;
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      h |= this.hazards[cy * this.world.CX + cx] ?? 0;
    }
    return h;
  }

  /** The disasters on the go, for clients. */
  active(): ActiveDisaster[] {
    return this.runs.map((r) => ({ id: r.id, kind: r.kind, x: r.x, y: r.y, ownerId: r.p.id, city: r.p.cityName || r.p.name, until: r.until }));
  }

  /**
   * One simulation step: move the disasters on the go, and maybe start one in a city whose mayor is online.
   * `online` are the cities whose mayor is playing right now (and not frozen).
   */
  step(online: PlayerRecord[], now: number, random: boolean): void {
    this.online = new Set(online.map((p) => p.id));
    const before = this.runs.length;
    for (const r of this.runs) this.advance(r, now);
    const moved = this.runs.some((r) => r.kind === Disaster.Tornado || r.kind === Disaster.Monster);
    this.runs = this.runs.filter((r) => !this.done(r, now));
    // at most one disaster per gap in the whole world: once the gap is up, now and then one strikes a city
    // that can be struck (its mayor online, big enough, a hazard on its land, not struck in the last few hours),
    // picked at random
    if (random && now - this.lastStrike >= minGapMs() && rand() < stepP()) {
      // each possible disaster weighs 1, but a flood more while it is raining hard there (real weather); a city weighs
      // the average of its disasters', so without weather every city is as likely as before
      const candidates: { p: PlayerRecord; kinds: Disaster[]; weights: number[]; weight: number }[] = [];
      for (const p of online) {
        if (p.stats.population < DISASTER_MIN_POP || p.monument) continue;
        if (now - (p.lastDisaster ?? 0) < cityGapMs()) continue; // spared a while after the last one
        const h = this.hazardsOf(p);
        const kinds: Disaster[] = [];
        for (let d = 0; d < DISASTER_COUNT; d++) if (h & hazardBit(d)) kinds.push(d);
        if (!kinds.length) continue;
        const weights = kinds.map((k) => (k === Disaster.Flood ? this.floodWeight(p) : 1));
        candidates.push({ p, kinds, weights, weight: weights.reduce((a, b) => a + b, 0) / weights.length });
      }
      if (candidates.length) {
        const c = candidates[pickWeighted(candidates.map((x) => x.weight))];
        const monster = settings.monsters && rand() < MONSTER_P && this.start(c.p, Disaster.Monster, now);
        const sinkhole = !monster && settings.sinkholes && rand() < SINKHOLE_P && this.start(c.p, Disaster.Sinkhole, now);
        if (!monster && !sinkhole) this.start(c.p, c.kinds[pickWeighted(c.weights)], now);
      }
    }
    // now and then a nuclear plant melts down by itself (MELTDOWN_RANDOM_MS: rare; half as often with a powered university), in
    // a city that can be struck
    if (random)
      for (const p of online) {
        const plants = p.stats.powerSources?.find((s) => s.kind === 'nuclear')?.count ?? 0;
        if (!plants || p.monument || now - (p.lastDisaster ?? 0) < cityGapMs()) continue;
        const odds = ((plants * TICK_MS) / MELTDOWN_RANDOM_MS) * (this.hooks.poweredUniversity?.(p.id) ? MELTDOWN_UNIVERSITY_FACTOR : 1);
        if (rand() < odds && this.meltdownIn(p)) {
          p.lastDisaster = now;
          this.players.dirty = true;
        }
      }
    if (moved || this.runs.length !== before) this.version++;
  }

  /** Start a disaster in city p now (dev hook and tests use this directly). Returns false if nothing to hit. */
  start(p: PlayerRecord, kind: Disaster, now: number): boolean {
    const tiles = this.cityTiles(p);
    if (!tiles.length) return false;
    const info = DISASTERS[kind];
    const run: Run = { id: this.nextId++, kind, p, x: 0, y: 0, until: now + 60_000, steps: 0, been: new Set() };
    if (WEATHER_KINDS.has(kind) && this.hooks.warned?.(p.id)) run.warned = true;
    const share = (n: number): number => (run.warned ? Math.ceil(n * WARNED_SHARE) : n);
    const pick = (pred: (v: number, i: number) => boolean): number | null => {
      const pool = tiles.filter((i) => pred(this.world.tiles[i], i));
      return pool.length ? pool[randInt(pool.length)] : null;
    };
    const built = (v: number) => (v & BULLBIT) !== 0 && !isWater(v) && !isTree(v);
    let at: number | null = null;
    switch (kind) {
      case Disaster.Earthquake: {
        at = pick(built);
        if (at === null) return false;
        this.quake(p, at % this.world.W, Math.floor(at / this.world.W));
        run.until = now + QUAKE_SHAKE_MS;
        break;
      }
      case Disaster.Flood:
      case Disaster.Storm: {
        // floods rise from the water's edge onto low land
        // floods rise along one stretch of shore (about 25 tiles), not the whole waterline at once
        const shore = tiles.filter((i) => isWater(this.world.tiles[i]) && this.landBeside(i, p));
        if (kind === Disaster.Flood && !shore.length) return false;
        const e0 = shore.length ? shore[randInt(shore.length)] : 0,
          ex = e0 % this.world.W,
          ey = Math.floor(e0 / this.world.W);
        const edge = shore.filter((i) => Math.max(Math.abs((i % this.world.W) - ex), Math.abs(Math.floor(i / this.world.W) - ey)) <= FLOOD_STRETCH);
        run.flooded = new Set();
        run.rise = share(kind === Disaster.Flood ? FLOOD_RISE_STEPS : 5);
        for (const i of edge) run.flooded.add(i); // spreads from here (water tiles are never changed)
        if (kind === Disaster.Storm) run.hits = share(12 + Math.min(60, Math.floor(tiles.length / 400)));
        at = edge.length ? e0 : pick(built);
        if (at === null) return false;
        run.until = now + 10 * 60_000;
        break;
      }
      case Disaster.Tornado: {
        // touches down at the edge of town and crosses it
        const b = this.bounds(p);
        const side = randInt(4);
        const x = side === 0 ? b.x0 : side === 1 ? b.x1 : b.x0 + randInt(b.x1 - b.x0 + 1);
        const y = side === 2 ? b.y0 : side === 3 ? b.y1 : b.y0 + randInt(b.y1 - b.y0 + 1);
        const tx = (b.x0 + b.x1) / 2 + (rand() - 0.5) * (b.x1 - b.x0) * 0.6,
          ty = (b.y0 + b.y1) / 2 + (rand() - 0.5) * (b.y1 - b.y0) * 0.6;
        const len = Math.hypot(tx - x, ty - y) || 1;
        run.x = x;
        run.y = y;
        run.dx = ((tx - x) / len) * TORNADO_SPEED;
        run.dy = ((ty - y) / len) * TORNADO_SPEED;
        run.until = now + 5 * 60_000;
        at = y * this.world.W + x;
        break;
      }
      case Disaster.Wildfire: {
        // several fires start in the woods (or anything that burns) and spread
        let lit = 0;
        for (let k = 0; k < 40 && lit < 5; k++) {
          const i = pick((v) => isTree(v)) ?? pick((v) => (v & BURNBIT) !== 0);
          if (i === null) break;
          if (this.hooks.ignite(i % this.world.W, Math.floor(i / this.world.W))) {
            lit++;
            at ??= i;
          }
        }
        if (!lit || at === null) return false;
        run.until = now + 30_000;
        this.hooks.wildfire?.(p.id, now + WILDFIRE_SURGE_MS);
        break;
      }
      case Disaster.Blizzard: {
        // snow and ice bring power lines down over the next minute, in the part of the city it strikes (round one
        // of its lines, so that there is something to bring down)
        at = pick((v) => isWire(v) && !isOverWater(v)) ?? pick(built);
        if (at === null) return false;
        run.radius = BLIZZARD_RADIUS + randInt(BLIZZARD_RADIUS_MORE);
        run.hits = share(15 + Math.min(45, Math.floor(tiles.length / 600)));
        run.until = now + 2 * 60_000;
        break;
      }
      case Disaster.Monster: {
        const i = pick(built);
        if (i === null) return false;
        const W = this.world.W;
        const to = pollutedSpots(this.world.tiles, W, p.chunks)[0] ?? { x: i % W, y: Math.floor(i / W) };
        const m = newMonster(this.world.tiles, W, tiles, to, this.monsterGround(run, now));
        if (!m) return false;
        run.monster = m;
        run.been.add(p.id);
        run.until = now + MONSTER_MAX_STEPS * TICK_MS;
        at = m.y * W + m.x;
        break;
      }
      case Disaster.Sinkhole: {
        // the ground gives way under one building of the city's densest blocks, then round it (widen)
        const sites = this.sinkholeSites(p);
        if (!sites.length) return false;
        at = sites[pickWeighted(sites.map((s) => s.weight))].i;
        run.hole = [];
        run.wider = SINKHOLE_WIDER_MAX;
        run.until = now + SINKHOLE_MS;
        const x = at % this.world.W,
          y = Math.floor(at / this.world.W);
        this.hooks.wrecked?.(x, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.sink(run, x + dx, y + dy);
        break;
      }
      case Disaster.Meltdown:
        return false; // not started like the others: a nuclear plant burns (meltdown, meltdownIn)
      case Disaster.Asteroid:
        return false; // (nor this: asteroids.ts)
    }
    run.x ||= at % this.world.W;
    run.y ||= Math.floor(at / this.world.W);
    p.lastDisaster = now;
    this.lastStrike = now;
    this.remember(kind, now);
    this.players.dirty = true;
    this.runs.push(run);
    this.version++;
    const where = { x: run.x, y: run.y };
    this.toasts.push({
      playerId: p.id,
      kind: 'error',
      msg: copy.disasterEvents.start.yourCity(info.emoji, info.verb, p.cityName, !!run.warned),
      at: where,
      big: true,
    });
    // the news for everyone else playing (click to fly there and watch)
    this.toasts.push({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.disasterEvents.start.sCity(info.emoji, info.verb, p.cityName, p.name),
      at: where,
      big: true,
    });
    return true;
  }

  /**
   * The nuclear plant centred at (x, y) in city p was brought down by an earthquake or a tornado, or failed by itself
   * (meltdownIn): it melts down. Fire breaks out all round it, and radioactive fallout (RADTILE) covers open ground, roads,
   * rail, power lines and woods around it, thicker near the plant, only in city p. The fallout can't be bulldozed or built on, fades
   * over the hours (sim.ts fadeFallout, on the plots in players.fallout), and empties the homes and workplaces beside it. Everyone playing hears of it.
   */
  meltdown(p: PlayerRecord, x: number, y: number, now = Date.now()): void {
    const w = this.world;
    // the explosion: fires all round the plant (its 4x4 footprint is x - 1 .. x + 2)
    for (let dy = -3; dy <= 4; dy++) for (let dx = -3; dx <= 4; dx++) if (this.inCity(p, x + dx, y + dy) && rand() < 0.6) this.hooks.ignite(x + dx, y + dy);
    // the fallout
    let n = 0;
    for (let k = 0; k < MELTDOWN_FALLOUT * 4 && n < MELTDOWN_FALLOUT; k++) {
      const a = rand() * Math.PI * 2,
        d = MELTDOWN_RADIUS * Math.sqrt(rand()) ** 1.5;
      const xx = Math.round(x + 0.5 + Math.cos(a) * d),
        yy = Math.round(y + 0.5 + Math.sin(a) * d);
      if (!this.inCity(p, xx, yy)) continue;
      const v = w.get(xx, yy),
        id = v & LOMASK;
      if (
        v & ZONEBIT ||
        isBuildingTile(v) ||
        isHouse(v) ||
        isWater(v) ||
        isOverWater(v) ||
        isOffshoreTile(v) ||
        id === RADTILE ||
        isSinkhole(v) ||
        (id >= FIRE && id <= LASTFIRE)
      )
        continue;
      this.hooks.wrecked?.(xx, yy);
      w.set(xx, yy, RADTILE);
      this.players.fallout.set(chunkKey(Math.floor(xx / CHUNK), Math.floor(yy / CHUNK)), now);
      n++;
    }
    this.players.dirty = true;
    const run: Run = { id: this.nextId++, kind: Disaster.Meltdown, p, x, y, until: now + 2 * 60_000, steps: 0, been: new Set() };
    this.runs.push(run);
    this.version++;
    this.remember(Disaster.Meltdown, now);
    const info = DISASTERS[Disaster.Meltdown];
    const where = { x, y };
    this.toasts.push({
      playerId: p.id,
      kind: 'error',
      msg: copy.disasterEvents.meltdown.yourCity(info.emoji, info.verb, p.cityName),
      at: where,
      big: true,
    });
    this.toasts.push({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.disasterEvents.meltdown.sCity(info.emoji, info.verb, p.cityName, p.name),
      at: where,
      big: true,
    });
  }

  /** Where in city p an asteroid would come down: something built, with room for its crater round it if there is any. */
  impactSpot(p: PlayerRecord): { x: number; y: number } | null {
    const W = this.world.W,
      built = this.cityTiles(p).filter((i) => {
        const v = this.world.tiles[i];
        return (v & BULLBIT) !== 0 && !isWater(v) && !isOverWater(v) && !isTree(v) && !isDirt(v);
      });
    if (!built.length) return null;
    const at = (i: number) => ({ x: i % W, y: Math.floor(i / W) });
    for (let k = 0; k < 300; k++) {
      const c = at(built[randInt(built.length)]);
      if (this.craterFits(p, c.x, c.y)) return c;
    }
    return at(built[randInt(built.length)]);
  }
  private craterFits(p: PlayerRecord, x: number, y: number): boolean {
    const n = IMPACT.crater,
      x0 = x - Math.floor(n / 2),
      y0 = y - Math.floor(n / 2);
    for (let yy = y0; yy < y0 + n; yy++)
      for (let xx = x0; xx < x0 + n; xx++) {
        if (!this.inCity(p, xx, yy)) return false;
        const v = this.world.get(xx, yy);
        if (isWater(v) || isOverWater(v) || isOffshoreTile(v)) return false;
      }
    return true;
  }

  /** The top left corner of the crater of a hit on (x, y): round it, or as near as there is room with (x, y) still in it. */
  private craterSpot(p: PlayerRecord, x: number, y: number): { x: number; y: number } | null {
    const n = IMPACT.crater,
      h = Math.floor(n / 2);
    let best: { x: number; y: number } | null = null,
      bestD = Infinity;
    for (let dy = -h; dy <= h; dy++)
      for (let dx = -h; dx <= h; dx++) {
        const d = dx * dx + dy * dy,
          at = { x: x + dx - h, y: y + dy - h };
        if (d >= bestD || !this.craterFits(p, x + dx, y + dy)) continue;
        let clear = true;
        for (let k = 0; k < n * n && clear; k++) clear = !isBuildingTile(this.world.get(at.x + (k % n), at.y + Math.floor(k / n)));
        if (clear) [best, bestD] = [at, d];
      }
    return best;
  }

  /** An asteroid comes down on (x, y) (asteroids.ts): all is gone in the middle, less and less further out, some of it on
   *  fire, and a crater is left for good; in the city there alone, unless IMPACT.crossesCities. False when it is nobody's land. */
  impact(x0: number, y0: number, now: number): boolean {
    const w = this.world,
      p = this.ownerAt(x0, y0);
    if (!p || p.monument) return false;
    const R = IMPACT.reach;
    for (let y = y0 - R; y <= y0 + R; y++)
      for (let x = x0 - R; x <= x0 + R; x++) {
        const d = Math.hypot(x - x0, y - y0);
        if (d > R || rand() > (d <= IMPACT.core ? 1 : (R - d) / (R - IMPACT.core))) continue;
        const o = this.ownerAt(x, y);
        if (!o || o.monument || (o !== p && !IMPACT.crossesCities)) continue;
        if (d <= IMPACT.core || rand() < 0.7 || !this.hooks.ignite(x, y)) this.smash(o, x, y, true);
      }
    const n = IMPACT.crater;
    // (its own crater, half saved or whole, from before a crash: made anew)
    const own = w.buildings.at(x0, y0);
    if (own?.kind === 'crater') w.buildings.remove(own);
    for (let y = y0 - n + 1; y < y0 + n; y++)
      for (let x = x0 - n + 1; x < x0 + n; x++) if (this.inCity(p, x, y) && isCustomTile(w.get(x, y)) && !w.buildings.at(x, y)) w.set(x, y, DIRT);
    const spot = this.craterSpot(p, x0, y0);
    if (spot) {
      const { x: cx, y: cy } = spot;
      // (no BULLBIT nor BURNBIT: no fire, flood or other disaster takes it away either)
      for (let y = cy; y < cy + n; y++)
        for (let x = cx; x < cx + n; x++) {
          w.unbury(x, y);
          w.set(x, y, x === cx + 1 && y === cy + 1 ? CUSTOMCENTRE | ZONEBIT : CUSTOMFILL);
        }
      w.buildings.add('crater', cx, cy);
    }
    this.runs.push({ id: this.nextId++, kind: Disaster.Asteroid, p, x: x0, y: y0, until: now + QUAKE_SHAKE_MS, steps: 0, been: new Set() });
    this.version++;
    p.lastDisaster = this.lastStrike = now;
    this.remember(Disaster.Asteroid, now);
    this.players.dirty = true;
    const info = DISASTERS[Disaster.Asteroid],
      at = { x: x0, y: y0 };
    this.toasts.push({ playerId: p.id, kind: 'error', msg: copy.disasterEvents.start.yourCity(info.emoji, info.verb, p.cityName, false), at, big: true });
    this.toasts.push({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: copy.disasterEvents.start.sCity(info.emoji, info.verb, p.cityName, p.name),
      at,
      big: true,
    });
    return true;
  }
  private ownerAt(x: number, y: number): PlayerRecord | undefined {
    if (x < 0 || y < 0 || x >= this.world.W || y >= this.world.H) return undefined;
    return this.players.players.get(this.players.claims.get(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK))) ?? '');
  }

  /** A nuclear plant of city p fails by itself (MELTDOWN_RANDOM_MS; test servers start it at will): it falls to rubble
   *  and melts down. False if the city has none. */
  meltdownIn(p: PlayerRecord): boolean {
    const plants = this.nuclearPlants(p);
    if (!plants.length) return false;
    const i = plants[randInt(plants.length)],
      x = i % this.world.W,
      y = (i - x) / this.world.W;
    const z = findZoneCenter(this.world, x, y);
    if (z) clearFootprint(this.world, z, () => rubble());
    this.meltdown(p, x, y);
    return true;
  }

  /** The centres (tile indices) of city p's nuclear plants. */
  nuclearPlants(p: PlayerRecord): number[] {
    return this.cityTiles(p).filter((i) => {
      const v = this.world.tiles[i];
      return (v & ZONEBIT) !== 0 && (v & LOMASK) === NUCLEAR;
    });
  }

  private done(r: Run, now: number): boolean {
    switch (r.kind) {
      case Disaster.Flood:
      case Disaster.Storm:
        return (r.rise ?? 0) <= 0 && (r.hits ?? 0) <= 0 && !this.anyFlood(r);
      case Disaster.Tornado:
        return r.steps >= TORNADO_STEPS || (!this.mayStrike(r, Math.round(r.x), Math.round(r.y), now) && r.steps > 3);
      case Disaster.Monster:
        return r.monster!.gone;
      case Disaster.Blizzard:
        return now >= r.until; // snows for its whole time, bringing lines down while there are any
      default:
        return now >= r.until;
    }
  }

  private advance(r: Run, now: number): void {
    r.steps++;
    if (r.monster) {
      stepMonster(r.monster, this.monsterGround(r, now));
      r.x = r.monster.x;
      r.y = r.monster.y;
      this.crossed(r, r.x, r.y, now);
      return;
    }
    if (r.kind === Disaster.Tornado) {
      // wander a little, smash what's under the funnel
      const a = (rand() - 0.5) * 0.5,
        c = Math.cos(a),
        s = Math.sin(a);
      [r.dx, r.dy] = [r.dx! * c - r.dy! * s, r.dx! * s + r.dy! * c];
      r.x += r.dx!;
      r.y += r.dy!;
      const x = Math.round(r.x),
        y = Math.round(r.y);
      this.crossed(r, x, y, now);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const p = this.mayStrike(r, x + dx, y + dy, now);
          if (!p) continue;
          // (each city by its own weather satellite)
          const warned = p === r.p ? r.warned : this.hooks.warned?.(p.id);
          if (rand() < TORNADO_HIT_P * (warned ? WARNED_SHARE : 1)) this.smash(p, x + dx, y + dy, p === r.p);
        }
      return;
    }
    if (r.kind === Disaster.Flood || r.kind === Disaster.Storm) {
      if (r.kind === Disaster.Storm && (r.hits ?? 0) > 0) {
        // wind: a few things torn apart every step, mostly near the coast
        for (let k = 0; k < 4 && r.hits! > 0; k++, r.hits!--) {
          const x = r.x + randInt(41) - 20,
            y = r.y + randInt(41) - 20;
          this.smash(r.p, x, y);
        }
      }
      if ((r.rise ?? 0) > 0) {
        r.rise!--;
        this.spreadFlood(r);
      } else this.recede(r);
      return;
    }
    if (r.kind === Disaster.Blizzard && (r.hits ?? 0) > 0) {
      // power lines come down, where the snow falls
      const tiles: number[] = [],
        R = r.radius!;
      for (let y = r.y - R; y <= r.y + R; y++)
        for (let x = r.x - R; x <= r.x + R; x++) {
          if ((x - r.x) ** 2 + (y - r.y) ** 2 > R * R || !this.inCity(r.p, x, y)) continue;
          const v = this.world.get(x, y);
          if (isWire(v) && !isOverWater(v)) tiles.push(y * this.world.W + x);
        }
      for (let k = 0; k < 3 && r.hits! > 0; k++, r.hits!--) {
        if (!tiles.length) {
          r.hits = 0;
          break;
        }
        const i = tiles.splice(randInt(tiles.length), 1)[0];
        this.hooks.wrecked?.(i % this.world.W, Math.floor(i / this.world.W));
        this.world.set(i % this.world.W, Math.floor(i / this.world.W), rubble());
      }
    }
    if (r.kind === Disaster.Sinkhole && r.steps <= SINKHOLE_WIDER_STEPS) this.widen(r);
    void now;
  }

  /**
   * The city at (x, y), if a disaster that moves may strike there, else null: the city it struck, or, once it has been
   * there, one it crosses into, whose mayor is online. That one is spared as from a disaster of its own: a mayor who just
   * came online (`online`), a small town, a city struck in the last few hours.
   */
  private mayStrike(r: Run, x: number, y: number, now: number): PlayerRecord | null {
    const p = this.cityAt(x, y);
    if (!p || p === r.p) return p;
    if (!r.been.has(r.p.id) || !this.online.has(p.id) || p.monument) return null;
    if (r.been.has(p.id)) return p;
    return p.stats.population >= DISASTER_MIN_POP && now - (p.lastDisaster ?? 0) >= cityGapMs() ? p : null;
  }

  /** A disaster that moves is at (x, y) now: the first time in a city other than the one it struck, its mayor is told,
   *  and it counts as that city's disaster. A nuclear plant a tornado brings down there falls to
   *  rubble without melting down; under a monster it melts down in any city. */
  private crossed(r: Run, x: number, y: number, now: number): void {
    const p = this.mayStrike(r, x, y, now);
    if (!p || r.been.has(p.id)) return;
    r.been.add(p.id);
    if (p === r.p) return;
    p.lastDisaster = now;
    this.players.dirty = true;
    const info = DISASTERS[r.kind];
    this.toasts.push({
      playerId: p.id,
      kind: 'error',
      msg: copy.disasterEvents.start.yourCity(info.emoji, info.verb, p.cityName, WEATHER_KINDS.has(r.kind) && !!this.hooks.warned?.(p.id)),
      at: { x, y },
      big: true,
    });
  }

  /** The city that owns the plot at (x, y). */
  private cityAt(x: number, y: number): PlayerRecord | null {
    if (x < 0 || y < 0 || x >= this.world.W || y >= this.world.H) return null;
    const id = this.players.claims.get(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK)));
    return (id !== undefined && this.players.players.get(id)) || null;
  }

  /** Where a monster may walk, what it wrecks and what it smells: in the city it struck, and beyond by the same rule as
   *  a tornado (mayStrike). It may always walk home out of a city whose mayor has left, but wrecks nothing there. */
  private monsterGround(r: Run, now: number): MonsterGround {
    return {
      mayEnter: (x, y) => this.mayStrike(r, x, y, now) !== null,
      sameCity: (a, b) => {
        const p = this.cityAt(a.x, a.y);
        return !!p && p === this.cityAt(b.x, b.y);
      },
      trample: (x, y) => {
        const p = this.mayStrike(r, x, y, now);
        if (p && (rand() >= MONSTER_FIRE_P || !this.hooks.ignite(x, y))) this.smash(p, x, y, true);
      },
      smell: () => {
        // the city it struck, the one it is in, and those beside that one
        const here = (r.monster && this.cityAt(r.monster.x, r.monster.y)) || r.p;
        const near = new Set([r.p, here]);
        for (const key of here.chunks) {
          const { cx, cy } = parseChunkKey(key);
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const p = this.mayStrike(r, (cx + dx) * CHUNK, (cy + dy) * CHUNK, now);
            if (p) near.add(p);
          }
        }
        return pollutedSpots(
          this.world.tiles,
          this.world.W,
          [...near].flatMap((p) => p.chunks),
        );
      },
    };
  }

  /** Where a sinkhole can open in city p, each with its weight (shared sinkhole.ts). */
  private sinkholeSites(p: PlayerRecord): { i: number; weight: number }[] {
    const centres = this.cityTiles(p).filter((i) => (this.world.tiles[i] & ZONEBIT) !== 0);
    return sinkholeSites(centres, this.world.W, (i) => this.world.tiles[i]).filter(({ i }) => {
      const x = i % this.world.W,
        y = Math.floor(i / this.world.W);
      return this.inCity(p, x - 1, y - 1) && this.inCity(p, x + 1, y - 1) && this.inCity(p, x - 1, y + 1) && this.inCity(p, x + 1, y + 1);
    });
  }

  /** (x, y) falls into the hole. */
  private sink(r: Run, x: number, y: number): void {
    this.world.unbury(x, y);
    this.world.set(x, y, SINKHOLEBASE);
    fixSinkhole(this.world, x, y);
    r.hole!.push(y * this.world.W + x);
  }

  /** The hole's edge crumbles: open ground, roads, rail and lines beside it fall in. Buildings and water stop it, and so
   *  does the city's border; what the mayor has filled in already doesn't spread it. */
  private widen(r: Run): void {
    const w = this.world,
      edge = new Set<number>();
    for (const i of r.hole!) {
      if (!isSinkhole(w.tiles[i])) continue;
      const x = i % w.W,
        y = (i - x) / w.W;
      for (const [xx, yy] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (!this.inCity(r.p, xx, yy)) continue;
        const v = w.get(xx, yy);
        if (isSinkhole(v) || isBuildingTile(v) || isHouse(v) || isWater(v) || isOverWater(v) || isOffshoreTile(v) || w.buildings.at(xx, yy)) continue;
        if ((v & LOMASK) === RADTILE || ((v & LOMASK) >= FIRE && (v & LOMASK) <= LASTFIRE)) continue;
        edge.add(yy * w.W + xx);
      }
    }
    for (const i of edge) {
      if (r.wider! <= 0) return;
      if (rand() >= SINKHOLE_SPREAD_P) continue;
      const x = i % w.W,
        y = (i - x) / w.W;
      this.hooks.wrecked?.(x, y);
      this.sink(r, x, y);
      r.wider!--;
    }
  }

  /** An earthquake: rubble and fires among what stands around the epicentre (bare ground and water just shake). */
  private quake(p: PlayerRecord, x0: number, y0: number): void {
    const r = 10 + randInt(8),
      w = this.world;
    const standing: number[] = [];
    for (let y = y0 - r; y <= y0 + r; y++)
      for (let x = x0 - r; x <= x0 + r; x++) {
        if ((x - x0) ** 2 + (y - y0) ** 2 > r * r || !this.inCity(p, x, y)) continue;
        const v = w.get(x, y);
        if (v & BULLBIT && !isWater(v) && !isOverWater(v) && !isDirt(v) && !((v & LOMASK) >= RUBBLE && (v & LOMASK) < RUBBLE + 4))
          standing.push(y * this.world.W + x);
      }
    const hits = Math.min(standing.length, 30 + Math.min(120, Math.floor(this.cityTiles(p).length / 150)));
    for (let k = 0; k < hits; k++) {
      const i = standing.splice(randInt(standing.length), 1)[0],
        x = i % this.world.W,
        y = (i - x) / this.world.W;
      if (rand() < 0.15) this.hooks.ignite(x, y);
      else this.smash(p, x, y, true);
    }
  }

  /** Destroy what stands on (x, y) if it belongs to city p: a building's whole footprint, or the tile. A nuclear plant
   *  brought down by an earthquake or a tornado (`melts`) melts down. */
  private smash(p: PlayerRecord, x: number, y: number, melts = false): void {
    if (!this.inCity(p, x, y)) return;
    const w = this.world,
      v = w.get(x, y);
    if (!(v & BULLBIT) || isWater(v) || isOverWater(v) || isOffshoreTile(v) || isDirt(v)) return;
    if ((v & LOMASK) >= RUBBLE && (v & LOMASK) < RUBBLE + 4) return;
    if (isBuildingTile(v)) {
      const z = findZoneCenter(w, x, y);
      if (z && this.inCity(p, z.cx, z.cy)) {
        const nuclear = (w.get(z.cx, z.cy) & LOMASK) === NUCLEAR;
        this.hooks.wrecked?.(x, y);
        clearFootprint(w, z, () => rubble());
        if (nuclear && melts) this.meltdown(p, z.cx, z.cy);
        return;
      }
    }
    if (isTree(v) || isRoad(v) || isRail(v) || isWire(v) || v & BURNBIT) {
      this.hooks.wrecked?.(x, y);
      w.set(x, y, rubble());
    }
  }

  private spreadFlood(r: Run): void {
    const w = this.world,
      next: number[] = [];
    for (const i of r.flooded!) {
      const x = i % this.world.W,
        y = (i - x) / this.world.W;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const xx = x + dx,
          yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= this.world.W || yy >= this.world.H || !this.inCity(r.p, xx, yy)) continue;
        const j = yy * this.world.W + xx;
        if (r.flooded!.has(j) || rand() >= FLOOD_SPREAD_P) continue;
        const v = w.tiles[j],
          id = v & LOMASK;
        if (isWater(v) || isOverWater(v) || isOffshoreTile(v)) continue; // (bridges, underwater lines and wind farms stand in water already)
        if (!(v & BULLBIT) && id !== DIRT) continue; // what can't be bulldozed can't be flooded either
        if (this.elevation.at(xx, yy) > FLOOD_MAX_ELEV) continue; // the water stays below the high ground
        this.hooks.wrecked?.(xx, yy);
        if (isBuildingTile(v)) {
          const z = findZoneCenter(w, xx, yy);
          if (z && this.inCity(r.p, z.cx, z.cy)) clearFootprint(w, z, () => rubble());
        }
        w.set(xx, yy, floodTile());
        next.push(j);
      }
    }
    for (const j of next) r.flooded!.add(j);
  }

  private recede(r: Run): void {
    for (const i of [...r.flooded!]) {
      const v = this.world.tiles[i];
      if (isWater(v)) {
        r.flooded!.delete(i);
        continue;
      } // the edge it rose from
      if (!isFlood(v)) {
        r.flooded!.delete(i);
        continue;
      } // bulldozed or rebuilt meanwhile
      if (rand() < FLOOD_RECEDE_P) {
        this.world.set(i % this.world.W, Math.floor(i / this.world.W), DIRT);
        r.flooded!.delete(i);
      }
    }
  }

  private anyFlood(r: Run): boolean {
    for (const i of r.flooded ?? []) if (isFlood(this.world.tiles[i])) return true;
    return false;
  }

  private landBeside(i: number, p: PlayerRecord): boolean {
    const x = i % this.world.W,
      y = (i - x) / this.world.W;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const xx = x + dx,
        yy = y + dy;
      if (!this.inCity(p, xx, yy)) continue;
      const v = this.world.get(xx, yy);
      if (!isWater(v) && !isOverWater(v) && !isOffshoreTile(v) && this.elevation.at(xx, yy) <= FLOOD_MAX_ELEV) return true;
    }
    return false;
  }

  private inCity(p: PlayerRecord, x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.world.W || y >= this.world.H) return false;
    return this.players.claims.get(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK))) === p.id;
  }

  private cityTiles(p: PlayerRecord): number[] {
    const out: number[] = [];
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      for (let y = cy * CHUNK; y < cy * CHUNK + CHUNK; y++) for (let x = cx * CHUNK; x < cx * CHUNK + CHUNK; x++) out.push(y * this.world.W + x);
    }
    return out;
  }

  private bounds(p: PlayerRecord): { x0: number; y0: number; x1: number; y1: number } {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      x0 = Math.min(x0, cx * CHUNK);
      y0 = Math.min(y0, cy * CHUNK);
      x1 = Math.max(x1, cx * CHUNK + CHUNK - 1);
      y1 = Math.max(y1, cy * CHUNK + CHUNK - 1);
    }
    return { x0, y0, x1, y1 };
  }
}

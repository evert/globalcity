// The numbers in the world stats dialog: the whole planet at a glance. Counted over every claimed plot, so it is
// cached for WORLD_STATS_MS and only computed when someone asks.
import {
  CHUNK,
  LOMASK,
  ZONEBIT,
  BIOME_COUNT,
  BASE_WATER,
  BASE_BIOME_MASK,
  MIN_LAND_TILES_TO_CLAIM,
  MAP_CLASS_OF_ID,
  OvClass,
  DISASTER_KINDS,
  parseChunkKey,
  type WorldStats,
  POWERPLANT,
  NUCLEAR,
  WINDFARM,
  OFFSHORE,
  COAL_POWER,
  NUCLEAR_POWER,
  WIND_FARM_POWER,
  OFFSHORE_POWER,
  SOLAR_POWER,
  TIDAL_POWER,
  CUSTOMCENTRE,
  warming,
  totalEmissions,
} from '@globalcity/shared';
import type { World } from './world.ts';
import type { Players } from './players.ts';
import type { Sim } from './sim.ts';

const WORLD_STATS_MS = 30_000;
/** Points of the population history sent to clients: plenty for a chart, small however long the server runs. */
const HISTORY_POINTS = 500;

/** The history with a live point for now at the end (the yearly points lag up to a year behind). */
export function withNow(points: [number, number][], t: number, v: number): [number, number][] {
  return points.length && points[points.length - 1][0] >= t ? points : [...points, [t, v]];
}

/** At most `n` points: consecutive stretches averaged (time and value, the value to `decimals` places), the last point kept exact. */
export function bucketed(points: readonly [number, number][], n: number, decimals = 0): [number, number][] {
  if (points.length <= n) return points.slice();
  const out: [number, number][] = [];
  const size = (points.length - 1) / (n - 1);
  for (let b = 0; b < n - 1; b++) {
    const i0 = Math.floor(b * size),
      i1 = Math.max(i0 + 1, Math.floor((b + 1) * size));
    let t = 0,
      v = 0;
    for (let i = i0; i < i1; i++) {
      t += points[i][0];
      v += points[i][1];
    }
    const f = 10 ** decimals;
    out.push([t / (i1 - i0), Math.round((v / (i1 - i0)) * f) / f]);
  }
  out.push(points[points.length - 1]);
  return out;
}
/** what each kind of plant supplies (counted from the plants standing, so frozen cities count too) */
const PLANT_POWER = new Map([
  [POWERPLANT, COAL_POWER],
  [NUCLEAR, NUCLEAR_POWER],
  [WINDFARM, WIND_FARM_POWER],
  [OFFSHORE, OFFSHORE_POWER],
]);

export class WorldStatsCounter {
  private cache: { at: number; stats: WorldStats } | null = null;
  /** claimable plots in the world (land never changes, so counted once) */
  private landPlots = -1;
  /** each chunk's commonest land biome, counted once */
  private readonly biomeOf = new Map<number, number>();
  /** the biomes this world's land has (the Earth's, the Moon's...), found once */
  private hasBiome: boolean[] | null = null;

  constructor(
    private readonly world: World,
    private readonly players: Players,
    private readonly sim: Sim,
  ) {}

  /** The game time now, in years (month / 12 as the fraction). */
  private now(): number {
    return this.players.time.year + this.players.time.month / 12;
  }

  get(online: number, range?: number): WorldStats {
    const now = Date.now();
    if (!this.cache || now - this.cache.at >= WORLD_STATS_MS) this.cache = { at: now, stats: this.compute(online, now) };
    const stats = { ...this.cache.stats, online };
    if (!range) return stats;
    // the graphs over the last `range` game years only (still at most HISTORY_POINTS)
    const since = this.now() - range;
    const recent = (h: [number, number][]): [number, number][] => h.filter(([t]) => t >= since);
    return {
      ...stats,
      history: withNow(bucketed(recent(this.players.popHistory), HISTORY_POINTS), this.now(), stats.population),
      ...(stats.climate
        ? {
            climate: {
              ...stats.climate,
              history: withNow(bucketed(recent(this.players.climateHistory), HISTORY_POINTS, 3), this.now(), stats.climate.history.at(-1)?.[1] ?? 0),
            },
          }
        : {}),
    };
  }

  private compute(online: number, now: number): WorldStats {
    const w = this.world,
      t = w.tiles;
    if (this.landPlots < 0) {
      let n = 0;
      for (let cy = 0; cy < w.CY; cy++) for (let cx = 0; cx < w.CX; cx++) if (w.landCount(cx, cy) >= MIN_LAND_TILES_TO_CLAIM) n++;
      this.landPlots = n;
    }
    if (!this.hasBiome) {
      // every 4th tile each way is plenty (a biome it misses still shows once a city is on it)
      const has = new Array<boolean>(BIOME_COUNT).fill(false);
      for (let y = 0; y < w.H; y += 4)
        for (let x = 0; x < w.W; x += 4) {
          const v = w.base[y * w.W + x];
          if (!(v & BASE_WATER)) has[v & BASE_BIOME_MASK] = true;
        }
      this.hasBiome = has;
    }
    let population = 0,
      cities = 0,
      monuments = 0,
      abandoned = 0,
      powerSupply = 0,
      cleanSupply = 0,
      plants = 0;
    let biggest: WorldStats['biggest'] = null,
      newest: WorldStats['newest'] = null;
    for (const p of this.players.players.values()) {
      if (!p.chunks.length) continue;
      if (p.monument) {
        monuments++;
        continue;
      }
      cities++;
      population += p.stats.population;
      if (now - p.lastSeen > 30 * 86_400_000) abandoned++;
      const c = parseChunkKey(p.chunks[0]);
      const name = p.cityName || p.name;
      if (!biggest || p.stats.population > biggest.population) biggest = { name, population: p.stats.population, cx: c.cx, cy: c.cy };
      if (!newest || p.createdAt > newest.at) newest = { name, at: p.createdAt, cx: c.cx, cy: c.cy };
    }
    // what stands on the claimed plots
    const biomes = new Array(BIOME_COUNT).fill(0);
    let roads = 0,
      rail = 0,
      powerLines = 0,
      res = 0,
      com = 0,
      ind = 0;
    for (const key of this.players.claims.keys()) {
      const { cx, cy } = parseChunkKey(key),
        ci = w.ci(cx, cy);
      let b = this.biomeOf.get(ci);
      if (b === undefined) {
        const counts = new Array(16).fill(0);
        for (let y = cy * CHUNK; y < cy * CHUNK + CHUNK; y++)
          for (let x = cx * CHUNK; x < cx * CHUNK + CHUNK; x++) {
            const v = w.base[y * w.W + x];
            if (!(v & BASE_WATER)) counts[v & BASE_BIOME_MASK]++;
          }
        b = counts.indexOf(Math.max(...counts));
        this.biomeOf.set(ci, b);
      }
      if (b < BIOME_COUNT) biomes[b]++;
      for (let y = cy * CHUNK; y < cy * CHUNK + CHUNK; y++) {
        const row = y * w.W;
        for (let x = cx * CHUNK; x < cx * CHUNK + CHUNK; x++) {
          const v = t[row + x],
            c = MAP_CLASS_OF_ID[v & LOMASK];
          if (c === OvClass.Road || c === OvClass.Traffic) roads++;
          else if (c === OvClass.Rail) rail++;
          else if (c === OvClass.Wire) powerLines++;
          else if (v & ZONEBIT && (v & LOMASK) === OFFSHORE) {
            plants++;
            powerSupply += OFFSHORE_POWER;
            cleanSupply += OFFSHORE_POWER;
          } // drawn as water on the map
          else if (v & ZONEBIT && (v & LOMASK) === CUSTOMCENTRE && w.buildings.at(x, y)?.kind === 'solar') {
            plants++;
            powerSupply += SOLAR_POWER; // typical: what it makes averaged over day and night
            cleanSupply += SOLAR_POWER;
          } else if (v & ZONEBIT && (v & LOMASK) === CUSTOMCENTRE && w.buildings.at(x, y)?.kind === 'fusion') {
            plants++;
            const mw = this.sim.plantPower(x, y)?.now ?? 0; // only as far as it has helium 3
            powerSupply += mw;
            cleanSupply += mw;
          } else if (v & ZONEBIT && (v & LOMASK) === CUSTOMCENTRE && w.buildings.at(x, y)?.kind === 'tidal') {
            plants++;
            powerSupply += TIDAL_POWER; // typical: averaged over a month of tides
            cleanSupply += TIDAL_POWER;
          } else if (v & ZONEBIT) {
            if (c === OvClass.Res) res++;
            else if (c === OvClass.Com) com++;
            else if (c === OvClass.Ind) ind++;
            else if (c === OvClass.Power) {
              plants++;
              const supply = PLANT_POWER.get(v & LOMASK) ?? 0;
              powerSupply += supply;
              if ((v & LOMASK) !== POWERPLANT) cleanSupply += supply; // nuclear and wind: no CO2
            }
          }
        }
      }
    }
    const disasters = new Array(DISASTER_KINDS).fill(0);
    for (const e of this.sim.disasters.history(now - 86_400_000)) disasters[e.kind] = (disasters[e.kind] ?? 0) + 1;
    const src = this.players.climate.sources ?? { power: 0, industry: 0, traffic: 0, land: 0 };
    return {
      year: this.players.time.year,
      population,
      history: withNow(bucketed(this.players.popHistory, HISTORY_POINTS), this.now(), population),
      climate: {
        cleanShare: powerSupply ? cleanSupply / powerSupply : 0,
        emissions: Math.round(totalEmissions(src)),
        sources: { power: Math.round(src.power), industry: Math.round(src.industry), traffic: Math.round(src.traffic), land: Math.round(src.land) },
        co2: Math.round(this.players.climate.co2 * 10) / 10,
        warming: Math.round(warming(this.players.climate) * 100) / 100,
        history: withNow(bucketed(this.players.climateHistory, HISTORY_POINTS, 3), this.now(), Math.round(warming(this.players.climate) * 1000) / 1000),
      },
      cities,
      monuments,
      abandoned,
      online,
      plots: this.players.claims.size,
      landPlots: this.landPlots,
      biggest,
      newest,
      roads,
      rail,
      powerLines,
      zones: { res, com, ind },
      plants,
      powerSupply,
      airports: this.sim.airports.length,
      seaports: this.sim.shipping.ports.length,
      seaRoutes: this.sim.shipping.routes.length,
      disasters,
      activeDisasters: this.sim.disasters.active().length,
      biomes: biomes.map((c, b) => (this.hasBiome![b] || c ? c : null)),
    };
  }
}

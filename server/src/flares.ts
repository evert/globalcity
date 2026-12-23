// The Sun's active regions and their flares (docs/solar-storms.md; shared/src/flares.ts). A few regions are active at
// a time; each lives some weeks, turns with the Sun and fires now and then, aimed where it is then. When a region will
// fire next is kept here alone (never sent: clients hear of a flare as it flashes), saved in DATA_DIR/flares.json. All
// of it is bounded: at most REGION_MAX regions and FLARES_KEPT flares of the last FLARES_KEPT_MS. They fire by
// themselves only while the solarFlares setting is on (settings.ts; off by default): else only by hand (fire: the
// admin's /admin/flare, or devFlare).
import fs from 'node:fs';
import { FLARE_SHOWN_MS, SUN_TURN_DAYS, flareHits, footOf, lonNorm, stormNext, type FlareHit, type FlareInfo, type FlareWorld } from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { log, warn } from './util.ts';

const HOUR_MS = 3_600_000,
  DAY_MS = 24 * HOUR_MS;
/** Active regions at a time: a new one is born when there are fewer than the least, and now and then up to the most. */
export const REGION_MIN = 2,
  REGION_MAX = 4;
/** A region lives this long (days, uniform)... */
export const REGION_LIFE_DAYS = [10, 40] as const;
/** ... a new one comes on average this often while there's room... */
export const REGION_BIRTH_MS = 8 * DAY_MS;
/** ... and each fires on average this often (exponential gaps, never closer than REGION_GAP_MIN_MS). */
export const REGION_FLARE_MS = 30 * HOUR_MS;
export const REGION_GAP_MIN_MS = HOUR_MS;
/** A cone's half-width: most HALF_USUAL (degrees, uniform); one in WIDE_ODDS a wide one, HALF_WIDE. */
export const HALF_USUAL = [10, 35] as const;
export const HALF_WIDE = [70, 110] as const;
export const WIDE_ODDS = 20;
/** Flares kept: the last FLARES_KEPT, none older than FLARES_KEPT_MS. */
export const FLARES_KEPT = 20;
export const FLARES_KEPT_MS = 2 * DAY_MS;
/** A flare missed while the server was down longer ago than this is skipped (no storms out of the past). */
const MISSED_MS = FLARE_SHOWN_MS;
const TURN_MS = SUN_TURN_DAYS * DAY_MS;

/** `flares` without the storms that were over by `ms`. */
export const stormsFrom = (flares: readonly FlareInfo[], ms: number): FlareInfo[] => flares.map((f) => ({ ...f, hits: f.hits.filter((h) => h.end > ms) }));

interface Region {
  id: number;
  born: number;
  dies: number;
  /** its heliocentric longitude when born (degrees): it turns with the Sun from there */
  lon: number;
  /** its latitude on the Sun (degrees) */
  lat: number;
  /** when it fires next */
  next: number;
}

interface Saved {
  regions: Region[];
  flares: FlareInfo[];
  /** when a new region may be born next (while there are fewer than REGION_MAX) */
  birth: number;
  nextId: number;
}

/** A region's longitude at `ms`. */
const regionLon = (r: Region, ms: number): number => lonNorm(r.lon + (360 * (ms - r.born)) / TURN_MS);

export class Flares {
  private s: Saved = { regions: [], flares: [], birth: 0, nextId: 1 };
  /** the flares shown at the last tick (their ids), to tell when that changes */
  private shownWas = '';

  /** file: where they are saved (null: not saved, tests); rand: the dice. */
  constructor(
    private readonly file: string | null,
    private readonly rand: () => number = Math.random,
  ) {
    if (!file) return;
    try {
      if (fs.existsSync(file)) {
        const j = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Saved>;
        this.s = {
          regions: (j.regions ?? []).slice(0, REGION_MAX),
          flares: (j.flares ?? []).slice(-FLARES_KEPT),
          birth: j.birth ?? 0,
          nextId: j.nextId ?? 1,
        };
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    if (this.file) atomicWrite(this.file, JSON.stringify(this.s));
  }

  private between = (lo: number, hi: number): number => lo + (hi - lo) * this.rand();
  private gap = (mean: number): number => Math.max(REGION_GAP_MIN_MS, -Math.log(1 - this.rand()) * mean);

  private newRegion(now: number): void {
    const life = this.between(REGION_LIFE_DAYS[0], REGION_LIFE_DAYS[1]) * DAY_MS;
    const lat = (this.rand() < 0.5 ? -1 : 1) * this.between(8, 30);
    this.s.regions.push({ id: this.s.nextId++, born: now, dies: now + life, lon: this.between(0, 360), lat, next: now + this.gap(REGION_FLARE_MS) });
  }

  /** A new flare at `at` from `lon` (degrees), `lat` on the Sun, `half` wide. */
  private flare(at: number, lon: number, lat: number, half: number): FlareInfo {
    const f: FlareInfo = {
      id: this.s.nextId++,
      at,
      lon: Math.round(lon * 100) / 100,
      lat: Math.round(lat * 10) / 10,
      half: Math.round(half),
      hits: flareHits(lon, half, at),
    };
    this.s.flares.push(f);
    log(`Solar flare #${f.id} at ${f.lon}°, ${f.half}° wide each side${f.hits.length ? `: hits ${f.hits.map((h) => h.world).join(', ')}` : ''}`);
    return f;
  }
  private half(): number {
    return this.rand() * WIDE_ODDS < 1 ? this.between(HALF_WIDE[0], HALF_WIDE[1]) : this.between(HALF_USUAL[0], HALF_USUAL[1]);
  }

  /** The Sun at `now`: regions are born and die, they fire, old flares go. Returns true when the flares shown changed
   *  (one flashed, or one is over). */
  tick(now = Date.now(), auto = true): boolean {
    let dirty = false;
    // (off: no regions, so none fire; hand-fired flares still show and go)
    if (!auto && this.s.regions.length) {
      this.s.regions = [];
      this.s.birth = 0;
      dirty = true;
    }
    if (auto) dirty = this.regionsTick(now) || dirty;
    const kept = this.s.flares.filter((f) => f.at > now - FLARES_KEPT_MS).slice(-FLARES_KEPT);
    if (kept.length !== this.s.flares.length) {
      this.s.flares = kept;
      dirty = true;
    }
    if (dirty) this.save();
    const shown = this.list(now)
      .map((f) => f.id)
      .join(',');
    const changed = shown !== this.shownWas;
    this.shownWas = shown;
    return changed;
  }

  /** The regions at `now`: born, dead, firing. Returns true when they changed. */
  private regionsTick(now: number): boolean {
    let dirty = false;
    // (regions that died; a server down for long: no flares out of the past)
    const before = this.s.regions.length;
    this.s.regions = this.s.regions.filter((r) => r.dies > now);
    if (this.s.regions.length !== before) dirty = true;
    while (this.s.regions.length < REGION_MIN) {
      this.newRegion(now);
      this.s.birth = now + this.gap(REGION_BIRTH_MS);
      dirty = true;
    }
    if (now >= this.s.birth) {
      if (this.s.regions.length < REGION_MAX) this.newRegion(now);
      this.s.birth = now + this.gap(REGION_BIRTH_MS);
      dirty = true;
    }
    for (const r of this.s.regions) {
      // (at most a few each tick: a region's gap is never under an hour)
      for (let k = 0; k < 4 && r.next <= now; k++) {
        if (r.next > now - MISSED_MS && r.next < r.dies) this.flare(r.next, regionLon(r, r.next), r.lat, this.half());
        r.next += this.gap(REGION_FLARE_MS);
        dirty = true;
      }
      if (r.next <= now) r.next = now + this.gap(REGION_FLARE_MS);
    }
    return dirty;
  }

  /** The flares that have flashed by `now` and still show (their cones, their storms). */
  list(now = Date.now()): FlareInfo[] {
    return this.s.flares.filter((f) => f.at <= now && now < f.at + FLARE_SHOWN_MS);
  }

  /** Every flare kept that has flashed by `now` (the storms on the Moon: step B). */
  flashed(now = Date.now()): FlareInfo[] {
    return this.s.flares.filter((f) => f.at <= now);
  }

  /** How many regions are active and flares kept (tests: bounded). */
  sizes(): { regions: number; flares: number } {
    return { regions: this.s.regions.length, flares: this.s.flares.length };
  }

  /** A flare fired by hand (the admin's /admin/flare; devFlare): now (or `ago` ms back), aimed at a world's field line
   *  (or at random: null, or away from both: 'none', or at heliocentric longitude `aim` degrees), `half` wide (default:
   *  as the dice say). */
  devFire(now: number, aim: FlareWorld | 'none' | number | null, half?: number, ago = 0): FlareInfo {
    const at = now - Math.max(0, Math.min(ago, FLARE_SHOWN_MS));
    const h = half ?? this.half();
    let lon = typeof aim === 'number' ? aim : this.between(0, 360);
    if (aim === 'earth' || aim === 'mars') lon = footOf(aim, at) + this.between(-h, h) * 0.5;
    else if (aim === 'none') {
      // (the middle of the widest stretch no world's field line is in)
      const feet = (['earth', 'mars'] as const).map((w) => footOf(w, at)).sort((a, b) => a - b);
      const gaps = feet.map((a, i) => ({ from: a, size: lonNorm((feet[(i + 1) % feet.length] ?? a + 360) - a) || 360 }));
      const g = gaps.reduce((a, b) => (b.size > a.size ? b : a));
      lon = g.from + g.size / 2;
    }
    const f = this.flare(at, lonNorm(lon), (this.rand() < 0.5 ? -1 : 1) * this.between(8, 30), aim === 'none' ? Math.min(h, 40) : h);
    this.save();
    return f;
  }

  /** The storm on `world` now, or the next one coming, takes its dose times `by` from now on (1: as usual). Null: none. */
  strengthen(now: number, world: FlareWorld, by: number): FlareHit | null {
    const next = stormNext(this.s.flares, world, now);
    if (!next) return null;
    if (by === 1) delete next.strength;
    else next.strength = { by, from: now };
    this.save();
    return next;
  }

  /** devReset. */
  reset(): void {
    this.s = { regions: [], flares: [], birth: 0, nextId: 1 };
    this.shownWas = '';
    this.save();
  }
}

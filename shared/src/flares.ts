// Solar flares (docs/solar-storms.md). The flash goes everywhere; the particles follow the Sun's magnetic field, which
// the turning Sun winds into a spiral (the Parker spiral), so a flare hits a world only when it is aimed where that
// world's field line starts on the Sun: about 60 degrees west of the Sun's centre as seen from the Earth, more from
// Mars. A flare is a direction on the Sun (heliocentric ecliptic longitude, J2000) and a half-width; its cone grows
// out along the spiral. The server (server/src/flares.ts) keeps the Sun's active regions and fires them; clients hear
// of a flare as it flashes, with whom it hits and when.
import { AU_KM, eclToSky, heliocentric, skyToEcl } from './sky.ts';

const RAD = Math.PI / 180;
const HOUR_MS = 3_600_000;

/** The Sun turns once in this many days (sidereal, at its active latitudes). */
export const SUN_TURN_DAYS = 25.38;
/** The solar wind's speed, km/s: how tightly the field is wound. */
export const WIND_KMS = 400;
/** Degrees the field line turns back by a distance of 1 AU: the Sun's turn while the wind crosses it (about 61). */
export const SPIRAL = ((2 * Math.PI) / (SUN_TURN_DAYS * 86_400) / RAD) * (AU_KM / WIND_KMS);
/** Hours from the flash to the storm at 1 AU (a game choice; really minutes to a few hours): in proportion further out. */
export const STORM_WARN_MS = 3 * HOUR_MS;
/** How long a storm lasts where it hits. */
export const STORM_MS = 6 * HOUR_MS;
/** How far out (AU) a flare's cone is drawn: past Mars. */
export const FLARE_REACH_AU = 2;
/** How long a flare is shown: its cone out to FLARE_REACH_AU, then a storm's length to fade. */
export const FLARE_SHOWN_MS = STORM_WARN_MS * FLARE_REACH_AU + STORM_MS;

/** The worlds a flare's storm matters on. The Moon shares the Earth's. */
export type FlareWorld = 'earth' | 'mars';
export const FLARE_WORLDS: readonly FlareWorld[] = ['earth', 'mars'];

export interface FlareHit {
  world: FlareWorld;
  /** the storm there, ms epoch */
  start: number;
  end: number;
  /** made stronger (or weaker) by hand: its dose times `by`, from `from` on (ms epoch) */
  strength?: { by: number; from: number };
}

export interface FlareInfo {
  id: number;
  /** when it flashes, ms epoch */
  at: number;
  /** where it is aimed: heliocentric ecliptic longitude (J2000), degrees, 0..360 */
  lon: number;
  /** its active region's latitude on the Sun, degrees (where the flash shows on the disc) */
  lat: number;
  /** half its cone's width, degrees */
  half: number;
  /** the worlds it hits */
  hits: FlareHit[];
}

/** a - b, -180..180 degrees. */
export const lonApart = (a: number, b: number): number => ((((a - b) % 360) + 540) % 360) - 180;
/** 0..360 degrees. */
export const lonNorm = (a: number): number => ((a % 360) + 360) % 360;

/** A world's place round the Sun at `ms`: heliocentric ecliptic longitude (degrees) and distance (AU). */
export function eclipticPlace(world: FlareWorld, ms: number): { lon: number; r: number } {
  const e = skyToEcl(heliocentric(world, ms));
  return { lon: lonNorm(Math.atan2(e[1], e[0]) / RAD), r: Math.hypot(e[0], e[1], e[2]) };
}

/** Where on the Sun (heliocentric longitude) the field line through a world at `ms` starts. */
export function footOf(world: FlareWorld, ms: number): number {
  const p = eclipticPlace(world, ms);
  return lonNorm(p.lon + SPIRAL * p.r);
}

/** The field line from longitude `foot` on the Sun: its longitude at `r` AU. */
export const spiralLon = (foot: number, r: number): number => foot - SPIRAL * r;

/** The worlds a flare at `at`, aimed at `lon` with `half`, hits, and when. */
export function flareHits(lon: number, half: number, at: number): FlareHit[] {
  const out: FlareHit[] = [];
  for (const world of FLARE_WORLDS) {
    if (Math.abs(lonApart(lon, footOf(world, at))) > half) continue;
    const start = at + Math.round(STORM_WARN_MS * eclipticPlace(world, at).r);
    out.push({ world, start, end: start + STORM_MS });
  }
  return out;
}

/** How far out (AU) a flare's particles are at `ms`. */
export const flareFront = (f: Pick<FlareInfo, 'at'>, ms: number): number => Math.max(0, (ms - f.at) / STORM_WARN_MS);

/** The storm on `world` at `ms` (the Moon: 'earth'), or null. */
export function stormAt(flares: readonly FlareInfo[], world: FlareWorld, ms: number): FlareHit | null {
  for (const f of flares) for (const h of f.hits) if (h.world === world && h.start <= ms && ms < h.end) return h;
  return null;
}

/** The next storm on `world` from a flare that has flashed by `ms`, not yet over (the one on now first), or null. */
export function stormNext(flares: readonly FlareInfo[], world: FlareWorld, ms: number): FlareHit | null {
  let best: FlareHit | null = null;
  for (const f of flares) {
    if (f.at > ms) continue;
    for (const h of f.hits) if (h.world === world && ms < h.end && (!best || h.start < best.start)) best = h;
  }
  return best;
}

/** A storm is heard of this long before it comes by a city without a solar watch probe (sunwatch.ts); one with it
 *  hears at the flare, STORM_WARN_MS before. */
export const STORM_SHORT_WARN_MS = 30 * 60_000;
/** When a city hears of storm `h`: at its flare with a solar watch probe (`watch`), else STORM_SHORT_WARN_MS before. */
export const stormHeardAt = (h: Pick<FlareHit, 'start'>, flareAt: number, watch: boolean): number =>
  watch ? flareAt : Math.max(flareAt, h.start - STORM_SHORT_WARN_MS);
/** stormNext, as a city hears of it at `ms` (stormHeardAt): one that hasn't come yet is left out till it is heard of. */
export function stormHeard(flares: readonly FlareInfo[], world: FlareWorld, ms: number, watch: boolean): FlareHit | null {
  let best: FlareHit | null = null;
  for (const f of flares) {
    if (f.at > ms) continue;
    for (const h of f.hits) if (h.world === world && ms < h.end && ms >= stormHeardAt(h, f.at, watch) && (!best || h.start < best.start)) best = h;
  }
  return best;
}

/** A direction at ecliptic longitude and latitude (degrees) as a skyUnit vector (J2000 equator: solarSystem's axes). */
export function eclipticDir(lon: number, lat = 0): [number, number, number] {
  const c = Math.cos(lat * RAD);
  return eclToSky([c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]);
}

/** A storm at a base: its start and end, ms epoch, and its dose, times the usual (absent: 1). */
export type StormSpan = readonly [start: number, end: number, by?: number];
/** Every storm on `world` among `flares`; one whose strength was changed partway is two. */
export const stormsOn = (flares: readonly FlareInfo[], world: FlareWorld): StormSpan[] =>
  flares.flatMap((f) =>
    f.hits
      .filter((h) => h.world === world)
      .flatMap((h): StormSpan[] => {
        if (!h.strength) return [[h.start, h.end]];
        const from = Math.min(h.end, Math.max(h.start, h.strength.from));
        const spans: StormSpan[] = [
          [h.start, from],
          [from, h.end, h.strength.by],
        ];
        return spans.filter(([a, b]) => a < b);
      }),
  );

// ---- the dose a Moon base's crew takes in a storm (lunarlife.ts). Working answers (docs/solar-storms.md), not yet
// confirmed by the user: all here, to tune ----

/** mSv an hour outside: at a mine, driving the rover. */
export const DOSE_OUT = 50;
/** mSv an hour inside a work module (a lab, a hydroponics bay, the fuel cell plant) or a parked lander. A running
 *  habitat: none. */
export const DOSE_IN = 10;
/** In each storm, each of the crew takes up to this share more or less than the others at the same work (lunarlife.ts
 *  crewLuck), so they don't all go over DOSE_LIMIT at once. */
export const DOSE_SPREAD = 0.2;
/** The dose a base takes by lunar night, of the day's (DOSE_OUT, DOSE_IN): hour by hour, by its own sun. */
export const NIGHT_DOSE = 0.5;
/** Over this (mSv) a crew member is grounded: no work, no cleaning, till a lander takes them home. */
export const DOSE_LIMIT = 600;
/** This many grounded at a base with a lander fly home by themselves. */
export const GROUNDED_HOME = 4;
/** mSv a day a crew member's dose falls (not while grounded). */
export const DOSE_HEAL = 10;
/** A dose is kept no higher than this, mSv. */
export const DOSE_MAX = 1000;
/** The modules whose crew are outside (DOSE_OUT): these have the storm switch (work on, or shelter in a habitat). */
export const STORM_OUTSIDE = ['icemine', 'he3mine', 'garage', 'soilmine'] as const;
/** The work modules whose crew are inside (DOSE_IN), with no switch. */
export const STORM_INSIDE = ['lab', 'hydroponics', 'fuelcell', 'workshop', 'smelter'] as const;
/** By default an outside module works on through a storm (false: its crew shelter). */
export const STORM_WORK_DEFAULT = true;

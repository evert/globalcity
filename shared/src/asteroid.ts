// An asteroid on its way to a city (docs/asteroid.md): seen ASTEROID_WARN_MS ahead, it hits one place on the Earth at one
// moment, unless enough rockets (the 'asteroid' mission, missions.ts) hit it first. The server has one at a time,
// started by the admin alone (server asteroids.ts); everyone sees it: the alert, the ring round where it falls, the rock in the space view.
//
// Where it is, for the space view: a straight line down to its spot, from FAR_KM out when it is found. Enough rockets
// push it off that line, a little more each hour, so that it goes by the Earth.
import { EARTH_KM, MISSION_SPEED } from './lunar.ts';

const DAY = 86_400_000;
/** Found this long before it hits (real time; the server's config asteroidWarnMs). */
export const ASTEROID_WARN_MS = 2 * DAY;
/** A rocket flies out to it as fast as it comes in (this many times its speed): the two meet half way in time, so the
 *  closer it is, the shorter the flight (Dec 24, the user). */
export const ROCKET_SPEED = 1;
/** The last rocket leaves this long before it hits, at the live game's pace (MISSION_SPEED; asteroidLimit). */
export const ASTEROID_LAST_MS = 3_600_000;
/** ...on a server whose missions fly at `speed`, where a flight takes `least` ms at least (its liftoff). */
export const asteroidLimit = (speed: number, least: number): number =>
  Math.max((ASTEROID_LAST_MS * MISSION_SPEED) / Math.max(1e-6, speed), least * (1 + ROCKET_SPEED));
/** How long a rocket whose engines light at `at` flies till it meets it (ms); null when that is too late. */
export const asteroidTrip = (a: Pick<AsteroidInfo, 'hitsAt' | 'lastAt'>, at: number): number | null =>
  at > a.lastAt || at >= a.hitsAt ? null : Math.round((a.hitsAt - at) / (1 + ROCKET_SPEED));
/** How many rockets it takes: one for each city that can send one, within these. */
export const ASTEROID_NEED = [2, 6] as const;
export const asteroidNeed = (cities: number): number => Math.max(ASTEROID_NEED[0], Math.min(ASTEROID_NEED[1], cities));
/** Over (it hit, or went by), it is still told of this long: its blast, its way out past the Earth. */
export const ASTEROID_SHOWN_MS = 10 * 60_000;

/** What it does to the ground, in tiles from where it hits. */
export const IMPACT = {
  /** all is gone within `core`, less and less out to `reach` */
  core: 4,
  reach: 12,
  /** its crater (a custom building, tools.ts), this many tiles a side: there for good, nothing is built on it */
  crater: 3,
  /** does it wreck the cities next to the one it hits too? */
  crossesCities: false,
  /** can the crater be bulldozed? (Dec 24, the user: no) */
  craterClears: false,
};

export interface AsteroidInfo {
  id: number;
  foundAt: number;
  hitsAt: number;
  /** no rocket's engines light after this (asteroidTrip) */
  lastAt: number;
  /** where (tile), and the city there when it was found */
  x: number;
  y: number;
  ownerId: string;
  city: string;
  /** the rockets it takes, and those that hit it, by city */
  need: number;
  hits: { ownerId: string; city: string; n: number }[];
  /** pushed off its way (it goes by at hitsAt), or down; absent: on its way */
  end?: 'missed' | 'hit';
  /** when it was pushed off its way */
  pushedAt?: number;
}
export const asteroidHits = (a: AsteroidInfo): number => a.hits.reduce((n, h) => n + h.n, 0);
/** Is it still going to hit? */
export const asteroidComing = (a: AsteroidInfo | null | undefined, now: number): a is AsteroidInfo => !!a && !a.end && now < a.hitsAt;

type Vec3 = readonly number[];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): number[] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return a.map((v) => v / l);
};
/** How far out it is found (km), and how far to the side of its spot it goes by once pushed (km). */
export const ASTEROID_FAR_KM = 2_600_000;
export const ASTEROID_MISS_KM = 24_000;

/** Where it is at `ms` (km from the Earth's centre, J2000). `spot`: where it hits, as it is then (unit); `pole`: the
 *  Earth's. */
export function asteroidAt(a: AsteroidInfo, spot: Vec3, pole: Vec3, ms: number): number[] {
  // (down out of the north-east sky, as the flat map has it fall)
  const east = norm(cross(pole, spot)),
    north = cross(spot, east);
  const from = norm([0, 1, 2].map((i) => spot[i] + east[i] * 0.7 + north[i] * 0.5)),
    side = norm(cross(from, pole));
  const out = (ASTEROID_FAR_KM * (a.hitsAt - ms)) / Math.max(1, a.hitsAt - a.foundAt);
  const push = a.pushedAt === undefined ? 0 : (ASTEROID_MISS_KM * Math.max(0, ms - a.pushedAt)) / Math.max(1, a.hitsAt - a.pushedAt);
  return [0, 1, 2].map((i) => spot[i] * EARTH_KM + from[i] * out + side[i] * push);
}

/** A rocket's way out to it: from `from` (its parking orbit, going `way`, unit) to where it meets it (`to`), at share
 *  `s` (0..1). */
export function asteroidOut(from: Vec3, way: Vec3, to: Vec3, s: number): number[] {
  const k = Math.max(0, Math.min(1, s)),
    lead = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * 0.1;
  const b = [(1 - k) ** 3, 3 * (1 - k) ** 2 * k, 3 * (1 - k) * k * k, k ** 3];
  return [0, 1, 2].map((i) => b[0] * from[i] + b[1] * (from[i] + way[i] * lead) + b[2] * (from[i] + (to[i] - from[i]) * 0.6) + b[3] * to[i]);
}

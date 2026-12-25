// An asteroid on its way to a city (docs/asteroid.md): seen ASTEROID_WARN_MS ahead, it hits one place on the Earth at one
// moment, unless enough rockets (the 'asteroid' mission, missions.ts) hit it first. The server has one at a time,
// started by the admin alone (server asteroids.ts); everyone sees it: the alert, the ring round where it falls, the rock in the space view.
//
// Where it is, for the space view (asteroidPath): a straight line down to its spot, from FAR_KM out when it is found.
// Enough rockets bend it off that line, so that it passes MISS_KM from the Earth's middle at the moment it would have
// hit. From there it leaves: a parabola round the sun (the orbit of what has just the speed to escape) that starts out
// the way it goes by, and so mostly along with the Earth, till it is past Neptune. A real one takes 13 years to get
// there; this one flies it in ASTEROID_OUT_MS, about as far each day, slow at first. All of it follows from the
// asteroid's own few numbers and the time: nothing is worked out or kept as it goes.
import { EARTH_H, EARTH_W } from './constants.ts';
import { tileToLonLat } from './geo.ts';
import { EARTH_KM, MISSION_SPEED } from './lunar.ts';
import { AU_KM } from './sky.ts';
import { applyFrame, bodyAt, bodyFrame } from './solar.ts';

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
/** Over (it hit, or went by), it is still the asteroid told of this long: its blast. One that went by is then one of
 *  those leaving (server asteroids.ts), at most so many, the oldest dropped. */
export const ASTEROID_SHOWN_MS = 10 * 60_000;
export const ASTEROIDS_LEAVING = 5;
/** From the Earth out past Neptune (30 AU; ASTEROID_EDGE_AU), where it is gone for good: at the live game's pace. */
export const ASTEROID_OUT_MS = 30 * DAY;
export const ASTEROID_EDGE_AU = 33;
/** ...on a server whose missions fly at `speed`. */
export const asteroidOutMs = (speed: number): number => Math.round((ASTEROID_OUT_MS * MISSION_SPEED) / Math.max(1e-6, speed));

/** What it does to the ground, in tiles from where it hits. */
export const IMPACT = {
  /** all is gone within `core`, less and less out to `reach` */
  core: 12,
  reach: 36,
  /** its crater (a custom building, tools.ts), this many tiles a side: there for good, nothing is built on it */
  crater: 5,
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
  /** when it was pushed off its way, and when it is out past the last planet */
  pushedAt?: number;
  goneAt?: number;
  /** it went by the Earth, and everyone was told */
  passed?: boolean;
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
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: Vec3, b: Vec3, s: number): number[] => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * s);
/** 0 to 1, level at both ends (smoother: its rate too) */
const smooth = (s: number): number => s * s * (3 - 2 * s);
const smoother = (s: number): number => s * s * s * (s * (6 * s - 15) + 10);
/** How far out it is found (km), and how close it passes the Earth's middle once pushed (km): a ninth of the Moon's way. */
export const ASTEROID_FAR_KM = 2_600_000;
export const ASTEROID_MISS_KM = 45_000;
/** the share of its way out over which it goes over from its line past the Earth to its way round the sun */
const TURN = 0.05;

/** Where it is at `ms` (km from the Earth's centre, J2000), on its way in and by. `spot`: where it hits, as it is then
 *  (unit); `pole`: the Earth's; `side` (1 or -1): which side of the Earth it goes by once pushed. */
export function asteroidAt(a: AsteroidInfo, spot: Vec3, pole: Vec3, ms: number, side = 1): number[] {
  const from = cameFrom(spot, pole);
  const out = (ASTEROID_FAR_KM * (a.hitsAt - ms)) / Math.max(1, a.hitsAt - a.foundAt);
  const p = [0, 1, 2].map((i) => spot[i] * EARTH_KM + from[i] * out);
  if (a.pushedAt === undefined || ms <= a.pushedAt) return p;
  // (from the line down to its spot over to the one beside it, square to the Earth's middle at hitsAt; level at both
  // ends, so it bends off, and is nearest right then)
  const s = smooth(Math.min(1, (ms - a.pushedAt) / Math.max(1, a.hitsAt - a.pushedAt))),
    by = norm(cross(from, pole));
  return [0, 1, 2].map((i) => p[i] + (by[i] * side * ASTEROID_MISS_KM - spot[i] * EARTH_KM) * s);
}
/** The way it comes from: down out of the north-east sky over its spot, as the flat map has it fall. */
function cameFrom(spot: Vec3, pole: Vec3): number[] {
  const east = norm(cross(pole, spot)),
    north = cross(spot, east);
  return norm([0, 1, 2].map((i) => spot[i] + east[i] * 0.7 + north[i] * 0.5));
}

/** A parabola round the sun from `from` (km from the sun) going `way`: where it is at share `u` (0..1) of its time out
 *  to `edge` km from the sun. */
function escape(from: Vec3, way: Vec3, edge: number): (u: number) => number[] {
  const r0 = Math.hypot(from[0], from[1], from[2]),
    up = norm(from),
    d = norm(way),
    pole = norm(cross(up, d)),
    along = cross(pole, up);
  // its nearest to the sun (q), and D = tan(half its angle from there): r = q (1 + D²), and the time goes as D + D³/3
  const c = dot(d, up),
    s2 = Math.max(1e-6, 1 - c * c),
    q = r0 * s2,
    D0 = c / Math.sqrt(s2),
    D1 = Math.sqrt(edge / q - 1);
  const time = (D: number): number => D + D ** 3 / 3;
  const T0 = time(D0),
    T1 = time(D1);
  // (the way to its nearest point, and square to that)
  const nu = 2 * Math.atan(D0),
    P = up.map((v, i) => v * Math.cos(nu) - along[i] * Math.sin(nu)),
    Q = cross(pole, P);
  return (u) => {
    const D = 2 * Math.sinh(Math.asinh(1.5 * (T0 + (T1 - T0) * u)) / 3);
    return [0, 1, 2].map((i) => q * ((1 - D * D) * P[i] + 2 * D * Q[i]));
  };
}

export interface AsteroidPath {
  /** Where it is at `ms` (km from the sun, J2000). By the Earth its way moves with the Earth, so for its line, seen at
   *  another time than `ms`: `earth`, where the Earth is as it is seen. */
  at(ms: number, earth: Vec3): number[];
  /** ...from the Earth's centre, on its way in and by (asteroidAt). */
  near(ms: number): number[];
}
/** The whole way of asteroid `a`. `clock`: the server's time as the sky's (planetflight.ts). */
export function asteroidPath(a: AsteroidInfo, clock: (ms: number) => number = (ms) => ms): AsteroidPath {
  const at = clock(a.hitsAt),
    F = bodyFrame('earth', at),
    pole = applyFrame(F, [0, 1, 0], true),
    { lat, lon } = tileToLonLat(a.x + 0.5, a.y + 0.5, EARTH_W, EARTH_H),
    la = (lat * Math.PI) / 180,
    lo = (lon * Math.PI) / 180,
    spot = applyFrame(F, [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)], true);
  const sum = (p: Vec3, q: Vec3): number[] => [0, 1, 2].map((i) => p[i] + q[i]);
  if (a.pushedAt === undefined || a.goneAt === undefined) {
    const near = (ms: number): number[] => asteroidAt(a, spot, pole, ms);
    return { near, at: (ms, earth) => sum(near(ms), earth) };
  }
  const { hitsAt } = a,
    span = Math.max(1, a.goneAt - hitsAt),
    turn = span * TURN;
  // off with the Earth's own speed and its own past the Earth (at the usual warning's pace, however short this one's was)
  const earth = bodyAt('earth', at),
    later = bodyAt('earth', at + 60_000),
    kmS = ASTEROID_FAR_KM / (ASTEROID_WARN_MS / 1000),
    way = cameFrom(spot, pole).map((v, i) => (later[i] - earth[i]) / 60 - v * kmS);
  const out = escape(earth, way, ASTEROID_EDGE_AU * AU_KM);
  const whole = (side: number): AsteroidPath => {
    const near = (ms: number): number[] => asteroidAt(a, spot, pole, ms, side);
    return {
      near,
      at: (ms, seen) => {
        const by = sum(near(ms), seen);
        if (ms <= hitsAt) return by;
        // (u^1.5: a parabola's distance goes as its time to the 2/3, so about as far each day)
        const far = out(Math.min(1, (ms - hitsAt) / span) ** 1.5);
        return ms >= hitsAt + turn ? far : mix(by, far, smoother((ms - hitsAt) / turn));
      },
    };
  };
  // by on the side of the Earth that is further from the Moon, all the way
  const clear = (p: AsteroidPath): number => {
    let least = Infinity;
    for (const [t0, t1] of [
      [a.pushedAt!, hitsAt],
      [hitsAt, hitsAt + turn],
    ])
      for (let k = 0; k <= 60; k++) {
        const t = t0 + ((t1 - t0) * k) / 60,
          moon = bodyAt('moon', clock(t)),
          v = p.at(t, bodyAt('earth', clock(t)));
        least = Math.min(least, Math.hypot(v[0] - moon[0], v[1] - moon[1], v[2] - moon[2]));
      }
    return least;
  };
  const one = whole(1),
    other = whole(-1);
  return clear(one) >= clear(other) ? one : other;
}

/** A rocket's way out to it: from `from` (its parking orbit, going `way`, unit) to where it meets it (`to`), at share
 *  `s` (0..1). */
export function asteroidOut(from: Vec3, way: Vec3, to: Vec3, s: number): number[] {
  const k = Math.max(0, Math.min(1, s)),
    lead = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * 0.1;
  const b = [(1 - k) ** 3, 3 * (1 - k) ** 2 * k, 3 * (1 - k) * k * k, k ** 3];
  return [0, 1, 2].map((i) => b[0] * from[i] + b[1] * (from[i] + way[i] * lead) + b[2] * (from[i] + (to[i] - from[i]) * 0.6) + b[3] * to[i]);
}

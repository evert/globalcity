// The way between any two places (places.ts), for any craft: up off the ground into orbit round its world, across to the
// other, and down to the ground there, each part left out where a flight doesn't need it; to another spot on the same
// world, a hop. No part knows which worlds it is between: a world is its size, its air and how it moves (solar.ts), so a
// new route needs nothing here.
//
// Across, it is a transfer arc (flightplan.ts arcPoint, a track moving with the worlds at its ends) round what both go
// round: the sun between planets, a planet between its moons, or between one of them and the planet itself.
//
// Positions are km from `centre` (J2000 axes), itself moving; times the server's (ms epoch), `clock` the sky's time then.
import { CLIMB_LEAST_MS, LIFTOFF_MS } from './liftoff.ts';
import { arcPoint, hermite, makeTrack, trackAt, type Arc, type Track } from './flightplan.ts';
import { EARTH_KM } from './lunar.ts';
import { LANDER_UP_MS } from './marsbase.ts';
import { ENTRY_RAD, entryAt } from './orbits.ts';
import { bodyOf, onGround, type Landfall, type FlightPlace, type Trip } from './places.ts';
import { BODY, bodyAt, type BodyId } from './solar.ts';

type Vec3 = readonly number[];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): number[] => scale(a, 1 / (len(a) || 1));
const turn = (v: Vec3, k: Vec3, a: number): number[] => plus(plus(scale(v, Math.cos(a)), cross(k, v), Math.sin(a)), k, dot(k, v) * (1 - Math.cos(a)));
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap2pi = (a: number): number => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
/** A unit vector square to `a`; the pole of the way round from `a` towards `b` (any, when they are in line). */
const square = (a: Vec3): number[] => norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
const poleOf = (a: Vec3, b: Vec3): number[] => {
  const n = cross(norm(a), norm(b));
  return len(n) > 1e-4 ? norm(n) : square(a);
};

/** A body's size for flights (km from its middle to the ground): the Earth's, its mean, as the rest of the flight code has it. */
export const bodyKm = (id: BodyId): number => (id === 'earth' ? EARTH_KM : BODY[id].r);

/** How high a craft goes round a body before it leaves it, or once there (km up; the others: a fifth of its size). */
const PARK_KM: Partial<Record<BodyId, number>> = { earth: 300, moon: 111, mars: 400, venus: 400 };
export const parkKm = (id: BodyId): number => PARK_KM[id] ?? Math.max(5, bodyKm(id) * 0.2);
/** How long a world's flat map shows a craft lift off (ms, real time), and come down. */
const MAP_UP_MS: Partial<Record<BodyId, number>> = { earth: LIFTOFF_MS };
export const mapUpMs = (id: BodyId): number => MAP_UP_MS[id] ?? LANDER_UP_MS;
const MAP_DOWN_MS = 30_000;
/** From there into orbit, and out of it down to there (ms), how high the flat map loses it (km), and how far round its
 *  world it goes in that time (radians). */
const RISE_MS = 15_000,
  SINK_MS = 15_000,
  MAP_KM = 7,
  RISE_RAD = 0.35;
/** The Earth's way down (orbits.ts entryAt) takes this share of a flight, as a climb from there does, or the least. */
const EARTH_DOWN = 10 / (30 * 24 * 60);
/** The ends take no more than this share of a flight between them, however short. */
const ENDS_MOST = 0.6;
/** Off its arc, into the way round a world, over this far at the most (km), and this share of the way across; near a
 *  world the way moves with it, out to this many times as far. */
const SWING_KM = 500_000,
  SWING_SHARE = 0.2,
  CARRY = 6;
/** Between a world and its moon the arc goes at least this far round (radians). */
const SWEEP_MIN = (150 * Math.PI) / 180;

export interface RouteEnv {
  /** the server's time as the sky's */
  clock(t: number): number;
  /** the way to a spot from its world's middle at server time `t` (unit), null when the spot isn't known */
  spot(g: Landfall, t: number): Vec3 | null;
}
export type RouteLeg = 'climb' | 'cross' | 'hop' | 'descent' | 'orbit';
export interface RoutePoint {
  leg: RouteLeg;
  /** what `p` is from the middle of */
  centre: BodyId;
  p: number[];
  /** its engine lit */
  burning: boolean;
}
/** A flight's way, worked out once (planRoute). `t`: liftoff, in orbit, out of it, there (ms epoch; equal where there is
 *  no such part). */
export interface Route {
  from: FlightPlace;
  to: FlightPlace;
  t: readonly [number, number, number, number];
  /** when it leaves its first orbit for the other world */
  leaves: number;
  at(t: number): RoutePoint;
  /** its last part, for one coming down on the Earth: from where (km from its middle) and to where (unit) */
  entry: { from: number[]; to: number[] } | null;
}

/** What two bodies both go round: one of them, for a planet and its moon. */
export function between(a: BodyId, b: BodyId): BodyId {
  const up = (id: BodyId): BodyId => BODY[id].parent ?? 'sun';
  return up(a) === b ? b : up(b) === a ? a : up(a) === up(b) ? up(a) : 'sun';
}

/** When a flight of `span` ms is in orbit, and when it leaves it to come down (ms after its liftoff). */
function endsOf(from: FlightPlace, to: FlightPlace, span: number): { up: number; down: number } {
  const down = (id: BodyId): number => (id === 'earth' ? Math.max(span * EARTH_DOWN, CLIMB_LEAST_MS) : SINK_MS + MAP_DOWN_MS);
  const a = onGround(from) ? mapUpMs(from.on) + RISE_MS : 0,
    b = onGround(to) ? down(to.on) : 0,
    k = Math.min(1, (span * ENDS_MOST) / Math.max(1, a + b));
  return { up: a * k, down: b * k };
}
/** How long the last of the way to the Earth takes, through its air (ms), in a flight of `span` ms. */
export const earthEntryMs = (f: Trip & { launchAt: number; arriveAt: number }): number => endsOf(f.from, f.to, f.arriveAt - f.launchAt).down;

/** A craft where it leaves an orbit, or comes into it: from its body's middle (km), the way it goes (unit), the pole it
 *  goes round. */
interface OrbitEnd {
  p: number[];
  way: number[];
  pole: number[];
}
/** Round body `id`, `rad` radians on from over `spot` (before it: less than 0), going the way nearest `way`; with no
 *  spot, where it goes that way. */
function orbitEnd(id: BodyId, spot: Vec3 | null, way: Vec3, rad: number): OrbitEnd {
  const pole = spot ? poleOf(spot, way) : square(way),
    e = spot ? turn(norm(spot), pole, rad) : cross(way, pole);
  return { p: scale(e, bodyKm(id) + parkKm(id)), way: cross(pole, e), pole };
}

/** The longest way across between `A` and `B` (ms): a small part of the time either moon goes round in, as its arc is for
 *  a moon that hardly moves meanwhile; what is left of the flight it waits in orbit where it is. */
function crossMost(A: BodyId, B: BodyId): number {
  const days = [A, B].map((id) => (BODY[id].kind === 'moon' ? (BODY[id].period ?? Infinity) : Infinity));
  return Math.min(...days) * 0.2 * 86_400_000;
}

/** Its pace round body `id` in orbit (radians a ms): near enough what its size makes it (90 minutes round the Earth). */
const orbitRate = (id: BodyId): number => (2 * Math.PI) / (90 * 60_000 * (1 + parkKm(id) / bodyKm(id)) ** 1.5);

/** The share of its time by which a craft has gone share `s` of half an ellipse, from its nearer end (Kepler). */
function keplerShare(e: number, s: number): number {
  const nu = Math.PI * s,
    E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return (E - e * Math.sin(E)) / Math.PI;
}

interface Crossing {
  centre: BodyId;
  a: OrbitEnd;
  b: OrbitEnd;
  track: Track;
}
/** Across from body `A` at `t0` to body `B` at `t1`: from over `spotA` (or wherever suits) to over `spotB`. */
function crossing(A: BodyId, B: BodyId, t0: number, t1: number, spotA: Vec3 | null, spotB: Vec3 | null, clock: (t: number) => number): Crossing {
  const centre = between(A, B),
    // (a moon's place from what it goes round, not from the sun and back)
    of = (id: BodyId, t: number): number[] => (id === centre ? [0, 0, 0] : plus(bodyAt(id, clock(t)), bodyAt(centre, clock(t)), -1));
  const pa = of(A, t0),
    pb = of(B, t1);
  const N = 2400,
    down = entryRad(B);
  let a: OrbitEnd, b: OrbitEnd;
  let mid: { p: number[]; k: number }[] = [];
  const lay = (arc: Arc, keep: (p: number[]) => boolean): void => {
    const e = Math.abs(arc.r1 - arc.r0) / (arc.r1 + arc.r0);
    for (let i = 0; i <= N; i++) {
      const s = (1 - Math.cos((Math.PI * i) / N)) / 2,
        p = arcPoint(arc, s);
      if (keep(p)) mid.push({ p, k: arc.r1 < arc.r0 ? 1 - keplerShare(e, 1 - s) : keplerShare(e, s) });
    }
  };
  const apart = len(plus(pb, pa, -1)),
    swing = (id: BodyId): number => Math.max(1.5 * (bodyKm(id) + parkKm(id)), Math.min(SWING_KM, SWING_SHARE * apart));
  if (centre !== A && centre !== B) {
    // round what both go round, in the plane A goes round it in, the short way
    const n = poleOf(pa, of(A, t0 + 3_600_000)),
      flat = (p: Vec3): number[] => plus(p, n, -dot(p, n)),
      e1 = norm(flat(pa)),
      e2 = cross(n, e1);
    lay({ e1, e2, n, r0: len(flat(pa)), r1: len(flat(pb)), sweep: Math.atan2(dot(pb, e2), dot(pb, e1)), z0: dot(pa, n), z1: dot(pb, n) }, (p) => {
      return len(plus(p, pa, -1)) >= swing(A) && len(plus(p, pb, -1)) >= swing(B);
    });
    a = orbitEnd(A, spotA, norm(plus(mid[1].p, mid[0].p, -1)), RISE_RAD);
    b = orbitEnd(B, spotB, norm(plus(mid[mid.length - 1].p, mid[mid.length - 2].p, -1)), -down);
  } else {
    // between a world and its moon: half an ellipse or so, from the world's own orbit out to the moon, or back
    const out = centre === A,
      id = out ? B : A,
      far = out ? pb : pa,
      spot = out ? spotA : spotB,
      rad = out ? RISE_RAD : -down;
    let pole = spot ? poleOf(spot, far) : poleOf(far, plus(of(id, (out ? t1 : t0) + 3_600_000), [0, 0, 0]));
    // (the way the moon goes round, so far as the spot allows)
    if (dot(pole, cross(far, of(id, (out ? t1 : t0) + 3_600_000))) < 0) pole = scale(pole, -1);
    const F = norm(plus(far, pole, -dot(far, pole)));
    const e = spot ? turn(norm(plus(spot, pole, -dot(spot, pole))), pole, rad) : turn(F, pole, out ? -Math.PI : Math.PI);
    // (round from the one to the other, as flown)
    const sweep0 = wrap2pi(out ? Math.atan2(dot(cross(e, F), pole), dot(e, F)) : Math.atan2(dot(cross(F, e), pole), dot(F, e)));
    const sweep = sweep0 < SWEEP_MIN ? sweep0 + 2 * Math.PI : sweep0;
    const r = bodyKm(centre) + parkKm(centre),
      near: OrbitEnd = { p: scale(e, r), way: cross(pole, e), pole };
    // (laid from the world out; back, the same turned round)
    const n = out ? pole : scale(pole, -1);
    lay({ e1: e, e2: cross(n, e), n, r0: r, r1: len(plus(far, pole, -dot(far, pole))), sweep, z0: 0, z1: dot(far, n), wide: true }, (p) => {
      return len(plus(p, far, -1)) >= swing(id);
    });
    if (!out) mid = mid.reverse().map((q) => ({ p: q.p, k: 1 - q.k }));
    const last = mid.length - 1;
    if (out) {
      a = near;
      b = orbitEnd(B, spotB, norm(plus(mid[last].p, mid[last - 1].p, -1)), -down);
    } else {
      a = orbitEnd(A, spotA, norm(plus(mid[1].p, mid[0].p, -1)), RISE_RAD);
      b = near;
    }
  }
  // out of the one's orbit onto the arc, and off it into the other's, at the pace the arc has there
  const last = mid.length - 1,
    pace = (i: number, j: number): number => (mid[j].k - mid[i].k) / Math.max(1e-9, len(plus(mid[j].p, mid[i].p, -1)));
  const start = plus(pa, a.p),
    end = plus(pb, b.p);
  const pts: number[][] = [start],
    ks: number[] = [0];
  const go = (p: number[], per: number): void => {
    ks.push(ks[ks.length - 1] + Math.max(1e-12, per * len(plus(p, pts[pts.length - 1], -1))));
    pts.push(p);
  };
  if (centre !== A) for (const p of hermite(start, a.way, mid[0].p, norm(plus(mid[1].p, mid[0].p, -1)), 500)) go(p, pace(0, 1));
  const k0 = ks[ks.length - 1] - mid[0].k;
  for (const q of mid.slice(1)) {
    pts.push(q.p);
    ks.push(k0 + q.k);
  }
  if (centre !== B) for (const p of hermite(mid[last].p, norm(plus(mid[last].p, mid[last - 1].p, -1)), end, b.way, 500)) go(p, pace(last - 1, last));
  const total = ks[ks.length - 1],
    t = ks.map((k) => t0 + (k / total) * (t1 - t0));
  // (with each world near it: all of the way within its swing, less and less further out; neither end with the other)
  const near = (c: Vec3, id: BodyId, other: Vec3): number[] => {
    const off = len(plus(other, c, -1)),
      all = Math.min(swing(id), off * 0.3);
    return pts.map((p) => 1 - smooth((len(plus(p, c, -1)) - all) / (Math.min(CARRY * all, off * 0.9) - all)));
  };
  const by = [
    ...(centre === A ? [] : [{ w: near(pa, A, end), at: (tt: number) => of(A, tt) }]),
    ...(centre === B ? [] : [{ w: near(pb, B, start), at: (tt: number) => of(B, tt) }]),
  ];
  return { centre, a, b, track: makeTrack(pts, t, by) };
}
/** How far round its world a craft goes on its way down (radians). */
const entryRad = (id: BodyId): number => (id === 'earth' ? ENTRY_RAD : RISE_RAD);

/** How high a hop between spots `apart` radians round world `id` from each other goes (km). */
export const hopTop = (id: BodyId, apart: number): number => Math.max(5, Math.min(100, apart * bodyKm(id) * 0.2));

/** Flight `f`'s way. */
export function planRoute(f: Trip & { launchAt: number; arriveAt: number }, env: RouteEnv): Route {
  const { from, to, launchAt: T0, arriveAt: T1 } = f,
    A = bodyOf(from),
    B = bodyOf(to);
  const spotA = onGround(from) ? env.spot(from, T0) : null,
    spotB = onGround(to) ? env.spot(to, T1) : null;
  const span = Math.max(1, T1 - T0);
  if (A === B && onGround(from) && onGround(to)) {
    // a hop: one arc, over the ground
    const a = norm(spotA ?? [1, 0, 0]),
      b = norm(spotB ?? a),
      pole = poleOf(a, b),
      apart = Math.atan2(len(cross(a, b)), dot(a, b)),
      top = hopTop(A, apart);
    return {
      ...{ from, to, t: [T0, T0, T1, T1], leaves: T0, entry: null },
      at: (t) => {
        const s = Math.max(0, Math.min(1, (t - T0) / span));
        return { leg: 'hop', centre: A, p: scale(turn(a, pole, apart * s), bodyKm(A) + 4 * top * s * (1 - s)), burning: s < 0.1 || s > 0.9 };
      },
    };
  }
  const { up, down } = endsOf(from, to, span),
    t0 = T0 + up,
    t1 = T1 - down;
  let a: OrbitEnd,
    b: OrbitEnd,
    x: Crossing | null = null,
    leaves = t0,
    waits = 0;
  if (A === B) {
    // (up into its orbit, or down out of it: all in one plane, over whichever spot it has)
    const spot = norm(spotA ?? spotB ?? [1, 0, 0]),
      pole = poleOf(spot, square(spot)),
      round = orbitRate(A) * (t1 - t0),
      e = turn(spot, pole, spotA ? RISE_RAD : -entryRad(A) - round),
      p = scale(e, bodyKm(A) + parkKm(A));
    a = { p, way: cross(pole, e), pole };
    b = { p: turn(p, pole, round), way: turn(a.way, pole, round), pole };
  } else {
    if (between(A, B) !== 'sun') leaves = Math.max(t0, t1 - crossMost(A, B));
    // (whole times round, to leave from where it came up)
    if (leaves > t0) waits = (2 * Math.PI * Math.max(1, Math.round((orbitRate(A) * (leaves - t0)) / (2 * Math.PI)))) / (leaves - t0);
    x = crossing(A, B, leaves, t1, spotA, spotB, env.clock);
    a = x.a;
    b = x.b;
  }
  const mapUp = up * (mapUpMs(A) / (mapUpMs(A) + RISE_MS)),
    mapDown = down * (MAP_DOWN_MS / (MAP_DOWN_MS + SINK_MS));
  const groundB = spotB ? norm(spotB) : onGround(to) ? turn(norm(b.p), b.pole, entryRad(B)) : null,
    groundA = spotA ? norm(spotA) : onGround(from) ? turn(norm(a.p), a.pole, -RISE_RAD) : null;
  const entry = B === 'earth' && groundB ? { from: b.p, to: groundB } : null;
  /** Up from over `g` to `e`, share `u` of the way after the flat map: faster and faster, bending over. */
  const rise = (id: BodyId, g: Vec3, e: OrbitEnd, sign: 1 | -1, u: number): number[] =>
    scale(turn(g, e.pole, sign * RISE_RAD * u * u), bodyKm(id) + MAP_KM + (parkKm(id) - MAP_KM) * (1 - (1 - u) ** 2) * u ** 0.5);
  return {
    ...{ from, to, t: [T0, t0, t1, T1], leaves, entry },
    at: (t) => {
      if (t < t0 && groundA) {
        const s = t - T0 - mapUp;
        if (s <= 0) return { leg: 'climb', centre: A, p: scale(groundA, bodyKm(A) + MAP_KM * Math.max(0, (t - T0) / mapUp) ** 2), burning: t >= T0 };
        return { leg: 'climb', centre: A, p: rise(A, groundA, a, 1, s / (up - mapUp)), burning: true };
      }
      if (t < t1) {
        if (x) {
          if (t < leaves) return { leg: 'orbit', centre: A, p: turn(a.p, a.pole, waits * (Math.max(t, t0) - leaves)), burning: false };
          const w = Math.min(60_000, (t1 - leaves) * 0.03);
          return { leg: 'cross', centre: x.centre, p: trackAt(x.track, t), burning: t < leaves + w || t > t1 - w };
        }
        return { leg: 'orbit', centre: A, p: turn(a.p, a.pole, orbitRate(A) * (Math.max(t, t0) - t0)), burning: false };
      }
      if (!groundB) return { leg: 'orbit', centre: B, p: turn(b.p, b.pole, orbitRate(B) * (t - t1)), burning: false };
      const s = Math.min(1, (t - t1) / Math.max(1, down));
      if (entry) return { leg: 'descent', centre: B, p: entryAt(entry.from, entry.to, s).pos, burning: false };
      const left = T1 - t - mapDown;
      if (left > 0) return { leg: 'descent', centre: B, p: rise(B, groundB, b, -1, left / (down - mapDown)), burning: true };
      return { leg: 'descent', centre: B, p: scale(groundB, bodyKm(B) + MAP_KM * Math.max(0, (T1 - t) / mapDown)), burning: t < T1 };
    },
  };
}

/** Route `r` as drawn at `now`, `n` points each: the way flown and the way ahead, through the craft, by what each stretch
 *  is from the middle of. */
export function routePath(r: Route, now: number, n = 160): { flown: RouteStretch[]; ahead: RouteStretch[] } {
  const [T0, t0, t1, T1] = r.t;
  const parts = [
    [T0, t0],
    [t0, r.leaves],
    [r.leaves, t1],
    [t1, T1],
  ].filter(([a, b]) => b > a);
  const stretch = (a: number, b: number): RouteStretch => {
    // (closer together at its ends, where it bends)
    const pts = Array.from({ length: n + 1 }, (_, i) => r.at(a + (b - a - 1e-3) * ((1 - Math.cos((Math.PI * i) / n)) / 2)));
    return { centre: pts[0].centre, pts: pts.map((q) => q.p) };
  };
  const flown: RouteStretch[] = [],
    ahead: RouteStretch[] = [];
  for (const [a, b] of parts) {
    if (b <= now) flown.push(stretch(a, b));
    else if (a >= now) ahead.push(stretch(a, b));
    else {
      flown.push(stretch(a, now));
      ahead.push(stretch(now, b));
    }
  }
  return { flown, ahead };
}
export interface RouteStretch {
  centre: BodyId;
  pts: number[][];
}

// The way between any two places (places.ts), for any craft: up off the ground into orbit round its world, across to the
// other, and down to the ground there, each part left out where a flight doesn't need it; to another spot on the same
// world, a hop. No part knows which worlds it is between: a world is its size, its air and how it moves (solar.ts), so a
// new route needs nothing here.
//
// Across, it is a transfer arc (flightplan.ts arcPoint, a track moving with the worlds at its ends) round what both go
// round: the sun between planets, a planet between its moons, or between one of them and the planet itself.
//
// Positions are km from `centre` (J2000 axes), itself moving; times the server's (ms epoch), `clock` the sky's time then.
import { arcPoint, hermite, makeTrack, trackAt, trackPath, type Arc, type Track } from './flightplan.ts';
import { entryAt } from './orbits.ts';
import { bodyKm, paceOf, parkKm, type Pace, type Round, type Timed } from './pace.ts';
import { bodyOf, onGround, type Landfall, type FlightPlace } from './places.ts';
import { applyFrame, BODY, bodyAt, bodyFrame, type BodyId } from './solar.ts';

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

/** Off its arc, into the way round a world, over this far at the most (km), and this share of the way across; near a
 *  world the way moves with it, out to this many times as far. */
const SWING_KM = 500_000,
  SWING_SHARE = 0.2,
  CARRY = 6;
/** Between a world and its moon: its share of the way, and how much of that it moves with the moon, and out to where. */
const MOON_SWING = 0.105,
  MOON_HOLD = 0.25,
  MOON_LET = 1.5;
/** Where it may join its orbit anywhere, it turns this far off its arc (radians) to meet it side on; the pole it goes
 *  round turns to the orbit's over this share of the way across. */
const SWING_TURN = 0.6,
  POLE_SHARE = 0.11;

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
  /** the pole of its way round */
  pole: number[];
  /** its engine lit */
  burning: boolean;
}
/** A flight's way, worked out once (planRoute). `when` (ms epoch, equal where there is no such part): liftoff, in orbit,
 *  out of it for the other world, in orbit there, out of that, there. */
export interface Route {
  from: FlightPlace;
  to: FlightPlace;
  when: { start: number; up: number; leaves: number; gets: number; sinks: number; ends: number };
  at(t: number): RoutePoint;
  /** as drawn at `now`: the way flown and the way ahead, through the craft, by what each stretch is from the middle of */
  path(now: number): { flown: RouteStretch[]; ahead: RouteStretch[] };
  /** its last part, for one coming down on the Earth: from where (km from its middle) and to where (unit) */
  entry: { from: number[]; to: number[] } | null;
  /** across: the pole of the way round, and the world at its far end, from what it goes round (km) */
  plane: { pole: number[]; far: number[] } | null;
  /** where it comes into its orbit there */
  joins: OrbitEnd;
}

/** What two bodies both go round: one of them, for a planet and its moon. */
export function between(a: BodyId, b: BodyId): BodyId {
  const up = (id: BodyId): BodyId => BODY[id].parent ?? 'sun';
  return up(a) === b ? b : up(b) === a ? a : up(a) === up(b) ? up(a) : 'sun';
}

/** A craft where it leaves an orbit, or comes into it: from its body's middle (km), the way it goes (unit), the pole it
 *  goes round. */
export interface OrbitEnd {
  p: number[];
  way: number[];
  pole: number[];
}
/** Round body `id`, `rad` radians on from over `spot` (before it: less than 0), going the way nearest `way`; `free`, or
 *  with no spot: where it turns SWING_TURN off `way`, about `n`, there (`rad` 0 or less) or on leaving, still over `spot`. */
function orbitEnd(id: BodyId, spot: Vec3 | null, way: Vec3, rad: number, n: Vec3, free: boolean, leaving: boolean): OrbitEnd {
  const km = bodyKm(id) + parkKm(id);
  if (spot && !free) {
    const pole = poleOf(spot, way),
      e = turn(norm(spot), pole, rad);
    return { p: scale(e, km), way: cross(pole, e), pole };
  }
  const flat = norm(plus(way, n, -dot(way, n))),
    e = turn(flat, n, (leaving ? -SWING_TURN : SWING_TURN) - Math.PI / 2),
    over = spot ? cross(e, spot) : [0, 0, 0],
    pole = len(over) > 1e-3 ? scale(norm(over), dot(over, n) < 0 ? -1 : 1) : [...n];
  return { p: scale(e, km), way: cross(pole, e), pole };
}

/** The share of its time by which a craft has gone share `s` of half an ellipse, from its nearer end (Kepler). */
function keplerShare(e: number, s: number): number {
  const nu = Math.PI * s,
    E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return (E - e * Math.sin(E)) / Math.PI;
}

/** Ends given for a way across between two worlds round the sun, for a craft with orbits of its own there: `out`, where it
 *  leaves its orbit round the one, `into` the other's by the way it comes in, how far from each it swings (km), and how far
 *  from there the way still moves with the world. */
export interface OwnEnds {
  out: OrbitEnd;
  into: (way: number[]) => OrbitEnd;
  swing: readonly [number, number];
  carry: readonly [number, number];
}
export interface Crossing {
  centre: BodyId;
  a: OrbitEnd;
  b: OrbitEnd;
  track: Track;
  /** the pole of its way round */
  pole: number[];
  /** the world at its far end then */
  far: number[];
  /** the worlds it moves with (makeTrack's `by`) at server time `t` */
  worlds: (t: number) => number[][];
}
/** Across from body `A` at `t0` to body `B` at `t1`: from over `spotA` (or wherever suits) to over `spotB`, straight from
 *  the one's ground and to the other's, or where it waits in orbit there (`pace`), from and to anywhere round. */
export function crossing(
  A: BodyId,
  B: BodyId,
  t0: number,
  t1: number,
  spotA: Vec3 | null,
  spotB: Vec3 | null,
  ends: Pace | OwnEnds,
  clock: (t: number) => number,
): Crossing {
  const own = 'swing' in ends ? ends : null,
    pace = 'swing' in ends ? null : ends;
  const centre = between(A, B),
    // (a moon's place from what it goes round, not from the sun and back)
    of = (id: BodyId, t: number): number[] => (id === centre ? [0, 0, 0] : plus(bodyAt(id, clock(t)), bodyAt(centre, clock(t)), -1));
  const pa = of(A, t0),
    pb = of(B, t1);
  const N = 2400,
    down = pace?.down ?? 0,
    up0 = pace?.out(pace.leaves).rad ?? 0,
    freeA = !!pace && pace.leaves > pace.up,
    freeB = !!pace && pace.sinks > pace.gets;
  let n: number[];
  let a: OrbitEnd, b: OrbitEnd;
  let mid: { p: number[]; k: number }[] = [];
  const lay = (arc: Arc, keep: (p: number[]) => boolean): void => {
    const e = Math.abs(arc.r1 - arc.r0) / (arc.r1 + arc.r0);
    // (with a pace of its own: by how far along half an ellipse, the natural way, it is)
    const half = { ...arc, sweep: Math.PI, wide: false };
    let gone = 0,
      was = arcPoint(half, 0);
    for (let i = 0; i <= N; i++) {
      const s = (1 - Math.cos((Math.PI * i) / N)) / 2,
        p = arcPoint(arc, s);
      if (pace?.cross) {
        const q = arcPoint(half, s);
        gone += len(plus(q, was, -1));
        was = q;
      }
      if (keep(p)) mid.push({ p, k: pace?.cross ? gone : arc.r1 < arc.r0 ? 1 - keplerShare(e, 1 - s) : keplerShare(e, s) });
    }
  };
  const apart = len(plus(pb, pa, -1)),
    share = centre === A || centre === B ? MOON_SWING : SWING_SHARE,
    swing = (id: BodyId): number => own?.swing[id === A ? 0 : 1] ?? Math.max(1.5 * (bodyKm(id) + parkKm(id)), Math.min(SWING_KM, share * apart));
  if (centre !== A && centre !== B) {
    // round what both go round, in the plane A goes round it in, the short way
    const up = poleOf(pa, of(A, t0 + 3_600_000)),
      flat = (p: Vec3): number[] => plus(p, up, -dot(p, up)),
      e1 = norm(flat(pa)),
      e2 = cross(up, e1),
      sweep = Math.atan2(dot(pb, e2), dot(pb, e1));
    n = scale(up, sweep < 0 ? -1 : 1);
    lay({ e1, e2, n: up, r0: len(flat(pa)), r1: len(flat(pb)), sweep, z0: dot(pa, up), z1: dot(pb, up) }, (p) => {
      return len(plus(p, pa, -1)) >= swing(A) && len(plus(p, pb, -1)) >= swing(B);
    });
    a = own?.out ?? orbitEnd(A, spotA, wayAt(mid, 0), up0, n, freeA, true);
    b = own?.into(wayAt(mid, mid.length - 2)) ?? orbitEnd(B, spotB, wayAt(mid, mid.length - 2), -down, n, freeB, false);
  } else {
    // between a world and its moon: half an ellipse or so, from the world's own orbit out to the moon, or back
    const out = centre === A,
      id = out ? B : A,
      far = out ? pb : pa,
      spot = out ? spotA : spotB,
      free = !spot || (out ? freeA : freeB),
      later = of(id, (out ? t1 : t0) + 3_600_000);
    // (in the plane of its spot there: with that world's own turning where it can leave from anywhere, and straight from the
    // ground, or to it, the long way round, as the short one would fall straight in)
    n = spot ? poleOf(spot, far) : poleOf(far, later);
    const axis = applyFrame(bodyFrame(centre, clock(out ? t0 : t1)), [0, 1, 0], true);
    if (spot && (free ? dot(n, axis) < 0 : out)) n = scale(n, -1);
    const F = norm(plus(far, n, -dot(far, n)));
    const e = free ? scale(F, -1) : turn(norm(plus(spot, n, -dot(spot, n))), n, out ? up0 : -down);
    const sweep = free ? Math.PI : wrap2pi(out ? Math.atan2(dot(cross(e, F), n), dot(e, F)) : Math.atan2(dot(cross(F, e), n), dot(F, e)));
    const near: OrbitEnd = { p: scale(e, bodyKm(centre) + parkKm(centre)), way: cross(n, e), pole: n };
    // (laid from the world out; back, the same turned round)
    const up = out ? n : scale(n, -1);
    lay(
      {
        e1: e,
        e2: cross(up, e),
        n: up,
        r0: bodyKm(centre) + parkKm(centre),
        r1: len(plus(far, up, -dot(far, up))),
        sweep,
        z0: 0,
        z1: dot(far, up),
        wide: true,
      },
      (p) => len(plus(p, far, -1)) >= swing(id),
    );
    if (out) {
      a = near;
      b = orbitEnd(B, spotB, wayAt(mid, mid.length - 2), -down, n, freeB, false);
    } else {
      mid = mid.reverse().map((q) => ({ p: q.p, k: -q.k }));
      a = orbitEnd(A, spotA, wayAt(mid, 0), up0, n, freeA, true);
      b = near;
    }
  }
  // out of the one's orbit onto the arc, and off it into the other's, at the pace the arc has there
  const last = mid.length - 1,
    per = (i: number, j: number): number => (mid[j].k - mid[i].k) / Math.max(1e-9, len(plus(mid[j].p, mid[i].p, -1)));
  const start = plus(pa, a.p),
    end = plus(pb, b.p);
  const pts: number[][] = [start],
    ks: number[] = [0];
  const go = (p: number[], k: number): void => {
    ks.push(ks[ks.length - 1] + Math.max(1e-12, k * len(plus(p, pts[pts.length - 1], -1))));
    pts.push(p);
  };
  if (centre !== A) for (const p of hermite(start, a.way, mid[0].p, wayAt(mid, 0), 500)) go(p, per(0, 1));
  const k0 = ks[ks.length - 1] - mid[0].k;
  for (const q of mid.slice(1)) {
    pts.push(q.p);
    ks.push(k0 + q.k);
  }
  if (centre !== B) for (const p of hermite(mid[last].p, wayAt(mid, last - 1), end, b.way, 500)) go(p, per(last - 1, last));
  const total = ks[ks.length - 1],
    // (a pace of its own: from the end nearer what it goes round)
    share01 = (s: number): number => (!pace?.cross ? s : centre === B ? 1 - pace.cross(1 - s) : pace.cross(s)),
    t = ks.map((k) => t0 + share01(k / total) * (t1 - t0));
  // (with each world near it: all of the way within its swing, less and less further out; neither end with the other)
  const near = (c: Vec3, id: BodyId, other: Vec3): number[] => {
    const off = len(plus(other, c, -1)),
      moons = centre === A || centre === B,
      all = own ? swing(id) : moons ? swing(id) * MOON_HOLD : Math.min(swing(id), off * 0.3),
      none = own ? own.carry[id === A ? 0 : 1] : moons ? swing(id) * MOON_LET : Math.min(CARRY * all, off * 0.9);
    return pts.map((p) => 1 - smooth((len(plus(p, c, -1)) - all) / (none - all)));
  };
  const by = [
    ...(centre === A ? [] : [{ w: near(pa, A, end), at: (tt: number) => of(A, tt) }]),
    ...(centre === B ? [] : [{ w: near(pb, B, start), at: (tt: number) => of(B, tt) }]),
  ];
  return { centre, a, b, pole: n, far: centre === B ? pa : pb, track: makeTrack(pts, t, by), worlds: (tt) => by.map((w) => w.at(tt)) };
}
/** The way it goes from point `i` of `mid` to the next (unit). */
const wayAt = (mid: readonly { p: number[] }[], i: number): number[] => norm(plus(mid[i + 1].p, mid[i].p, -1));
/** From `a` to `b` round `pole` (radians, 0..2π), and as many times round as come nearest to `ideal`. */
function rounds(a: Vec3, b: Vec3, pole: Vec3, ideal: number): number {
  const once = wrap2pi(Math.atan2(dot(cross(a, b), pole), dot(a, b)) + 1e-9) - 1e-9;
  return once + 2 * Math.PI * Math.max(0, Math.round((ideal - once) / (2 * Math.PI)));
}

/** How high a hop between spots `apart` radians round world `id` from each other goes (km). */
export const hopTop = (id: BodyId, apart: number): number => Math.max(5, Math.min(100, apart * bodyKm(id) * 0.2));

/** Flight `f`'s way. */
export function planRoute(f: Timed, env: RouteEnv): Route {
  const { from, to, launchAt: T0, arriveAt: T1 } = f,
    A = bodyOf(from),
    B = bodyOf(to);
  const spotA = onGround(from) ? env.spot(from, T0) : null,
    spotB = onGround(to) ? env.spot(to, T1) : null;
  if (A === B && onGround(from) && onGround(to)) return hop(f, norm(spotA ?? [1, 0, 0]), spotB && norm(spotB));
  const pace = paceOf(f),
    when = { start: T0, up: T0 + pace.up, leaves: T0 + pace.leaves, gets: T0 + pace.gets, sinks: T0 + pace.sinks, ends: T0 + pace.ends };
  const outRad = pace.out(pace.leaves).rad,
    inRad = !pace.waits ? pace.into(pace.ends).rad : 0;
  let a: OrbitEnd,
    b: OrbitEnd,
    x: Crossing | null = null;
  if (A === B) {
    // (up into its orbit, or down out of it: all in one plane, over whichever spot it has)
    const spot = norm(spotA ?? spotB ?? [1, 0, 0]),
      pole = poleOf(spot, square(spot)),
      e = turn(spot, pole, spotA ? outRad : -inRad);
    a = b = { p: scale(e, bodyKm(A) + parkKm(A)), way: cross(pole, e), pole };
  } else {
    x = crossing(A, B, when.leaves, when.gets, spotA, spotB, pace, env.clock);
    a = x.a;
    b = x.b;
  }
  // round the one from over its spot to where it leaves, and the other from where it comes in to over its spot: as many
  // times as suit its pace, that a little faster or slower to fit
  const ground = (spot: Vec3 | null, e: OrbitEnd, rad: number): number[] => (spot ? norm(spot) : turn(norm(e.p), e.pole, rad)),
    startA = ground(spotA, a, -outRad),
    ratio = (spot: Vec3 | null, rad: number, all: () => number): number => (spot && rad > 0 ? all() / rad : 1),
    kA = ratio(spotA, outRad, () => {
      const all = rounds(startA, norm(a.p), a.pole, outRad);
      return all < Math.min(1, outRad) - 1e-6 ? all + 2 * Math.PI : all; // (the climb alone goes this far)
    }),
    kB = ratio(spotB, inRad, () => rounds(norm(b.p), norm(spotB!), b.pole, inRad)),
    groundB = !pace.waits ? ground(spotB, b, inRad) : null;
  const entry = B === 'earth' && groundB ? { from: b.p, to: groundB } : null;
  const poleAt = (c: Crossing, t: number): number[] => {
    const s = (t - when.leaves) / (when.gets - when.leaves),
      w0 = 1 - smooth(s / POLE_SHARE),
      w1 = smooth((s - 1) / POLE_SHARE + 1);
    return norm(plus(plus(scale(c.pole, 1 - w0 - w1), c.a.pole, w0), c.b.pole, w1));
  };
  const at = (t: number): RoutePoint => {
    const ms = t - T0,
      burning = pace.burning(ms);
    if (t < when.leaves) {
      const r = pace.out(ms);
      return { leg: t < when.up ? 'climb' : 'orbit', centre: A, p: scale(turn(startA, a.pole, r.rad * kA), bodyKm(A) + r.km), pole: a.pole, burning };
    }
    if (x && t < when.gets) return { leg: 'cross', centre: x.centre, p: trackAt(x.track, t), pole: poleAt(x, t), burning };
    if (entry && t >= when.sinks)
      return { leg: 'descent', centre: B, p: entryAt(entry.from, entry.to, (t - when.sinks) / (when.ends - when.sinks)).pos, pole: b.pole, burning };
    const r = pace.into(!pace.waits ? Math.min(ms, pace.ends) : ms);
    return {
      leg: t < when.sinks || !groundB ? 'orbit' : 'descent',
      centre: B,
      p: scale(turn(norm(b.p), b.pole, r.rad * kB), bodyKm(B) + r.km),
      pole: b.pole,
      burning,
    };
  };
  // (a way round a world is drawn once round at the most)
  const lap = (r: (t: number) => Round, t: number): number => (2 * Math.PI) / Math.max(1e-12, (r(t).rad - r(t - 1000).rad) / 1000);
  const parts: Part[] = [
    { from: when.start, to: when.up },
    { from: when.up, to: when.leaves, lap: lap(pace.out, (pace.up + pace.leaves) / 2) },
    ...(x ? [{ from: when.leaves, to: when.gets, x }] : []),
    { from: when.gets, to: pace.waits ? Infinity : when.sinks, lap: lap(pace.into, (pace.gets + pace.sinks) / 2 + 1000) },
    ...(pace.waits ? [] : [{ from: when.sinks, to: when.ends }]),
  ];
  return { from, to, when, entry, plane: x && { pole: x.pole, far: x.far }, joins: b, at, path: pathOf(at, parts) };
}

/** A hop from over `a` to over `b` (unit) on one world: one arc, over the ground. */
function hop({ from, to, launchAt: T0, arriveAt: T1 }: Timed, a: number[], over: number[] | null): Route {
  const b = over ?? a,
    A = bodyOf(from),
    pole = poleOf(a, b),
    apart = Math.atan2(len(cross(a, b)), dot(a, b)),
    top = hopTop(A, apart);
  const at = (t: number): RoutePoint => {
    const s = Math.max(0, Math.min(1, (t - T0) / Math.max(1, T1 - T0)));
    return { leg: 'hop', centre: A, p: scale(turn(a, pole, apart * s), bodyKm(A) + 4 * top * s * (1 - s)), pole, burning: s < 0.1 || s > 0.9 };
  };
  const when = { start: T0, up: T0, leaves: T0, gets: T1, sinks: T1, ends: T1 };
  return {
    from,
    to,
    when,
    entry: null,
    plane: null,
    joins: { p: scale(b, bodyKm(A)), way: cross(pole, b), pole },
    at,
    path: pathOf(at, [{ from: T0, to: T1 }]),
  };
}

export interface RouteStretch {
  leg: RouteLeg;
  centre: BodyId;
  pts: number[][];
}
/** A part of a route, by its times: `lap`, round a world, the time once round takes; `x`, the way across. */
interface Part {
  from: number;
  to: number;
  lap?: number;
  x?: Crossing;
}

/** A route's path (Route.path): its parts, the crossing's its track's own points. */
function pathOf(at: Route['at'], parts: readonly Part[]): Route['path'] {
  const stretch = (a: number, b: number): RouteStretch | null => {
    if (!(b - a > 1e-3)) return null;
    const n = 64,
      qs = Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a - 1e-3) * i) / n));
    return { leg: qs[0].leg, centre: qs[0].centre, pts: qs.map((q) => q.p) };
  };
  // (a part all flown, or all ahead, is the same every time: worked out once)
  const wholes = new Map<Part, RouteStretch | null>();
  const whole = (part: Part): RouteStretch | null => {
    let had = wholes.get(part);
    if (had === undefined) {
      const { from, to, lap = Infinity } = part,
        end = Number.isFinite(to) ? to : from + lap; // (one it stays in)
      wholes.set(part, (had = stretch(Math.max(from, end - lap), end)));
    }
    return had;
  };
  return (now) => {
    const flown: RouteStretch[] = [],
      ahead: RouteStretch[] = [];
    const add = (list: RouteStretch[], s: RouteStretch | null): void => {
      if (s) list.push(s);
    };
    for (const part of parts) {
      const { from, to, lap = Infinity, x } = part;
      if (!(to > from)) continue;
      if (x) {
        const v = trackPath(x.track, now, x.worlds(now));
        if (v.flown.length > 1) flown.push({ leg: 'cross', centre: x.centre, pts: v.flown });
        if (v.ahead.length > 1) ahead.push({ leg: 'cross', centre: x.centre, pts: v.ahead });
      } else if (to <= now) add(flown, whole(part));
      else if (from >= now) add(ahead, whole(part));
      else {
        const on = Math.min(to, now + lap);
        add(flown, stretch(Math.max(from, on - lap), now));
        add(ahead, stretch(now, on));
      }
    }
    return { flown, ahead };
  };
}

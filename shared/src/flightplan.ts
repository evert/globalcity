// Flight plans: the way a flight between worlds goes, worked out once, then read both for where the craft is and for
// the dashed path drawn through it, so that the craft is always on its path and the path never jumps. Earth orbit is
// orbits.ts's (the climb from the spaceport, round and round, the way down to the sea); here are the ways between
// worlds: out to the Moon and home from it (lunarPlan), and out to Mars and Venus (planetflight.ts).
//
// A way between worlds is a transfer arc: in one plane, sweeping round, its distance from the middle growing (or
// shrinking) as a Hohmann transfer ellipse's, level at both ends (arcPoint). It is laid down as a track,
// points close together with the time the craft passes each (makeTrack). Out in space the track stays put: round the
// Earth in a frame that doesn't turn (the Moon's flights), round the sun (Mars's). Near a world it moves with the
// world: each point is moved by a share of the world's move (all of it close to the world, none far off) to where it
// is when the craft passes the point, so the way leaves from where the world is then and arrives where it will be.
// Before the craft starts on its way, the way moves on with the world it leaves, the craft going round it; after it
// gets there, the way flown moves on with the world it arrived at (trackPath).
//
// Times are the server's (ms epoch), each flight at the server's pace; the worlds go round at their real pace, on the
// sky's clock (`clock`: the page's sunAt, the identity on the server and in tests).
import {
  ENTRY_H,
  FLIGHT_BURN_H,
  FLIGHT_H,
  EARTH_KM,
  LUNAR_ORBIT_KM,
  MOON_R_KM,
  PARKING_ORBIT_KM,
  coastHour,
  kmFromPad,
  kmRoundMoon,
  landerClimb,
  missionTimeAt,
} from './lunar.ts';
import type { FlightInfo } from './missions.ts';
import { entryAt } from './orbits.ts';
import { moonFromEarthKm } from './sky.ts';
import { homeward } from './places.ts';

type Vec3 = readonly number[];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): number[] => scale(a, 1 / (len(a) || 1));
/** `v` turned by `a` radians round the unit axis `k`. */
const turn = (v: Vec3, k: Vec3, a: number): number[] => plus(plus(scale(v, Math.cos(a)), cross(k, v), Math.sin(a)), k, dot(k, v) * (1 - Math.cos(a)));
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrap2pi = (a: number): number => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
/** Any unit vector square to `a`. */
const square = (a: Vec3): number[] => norm(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));

// ---- the arc ----

/** A transfer arc: in the plane (e1, e2) round its pole n, from r0 out along e1 (z0 off the plane) to r1 out at angle
 *  `sweep` (z1 off it). `wide`: sweeping round as half an ellipse does (half a turn, most of it near r0, the nearer
 *  end), any more or less than half a turn taken far out, towards r1 (else evenly all the way). */
export interface Arc {
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
  r0: number;
  r1: number;
  sweep: number;
  z0: number;
  z1: number;
  wide?: boolean;
}
/** Where a wide arc starts going round more (or less) than half an ellipse would (a share of its sweep: from about
 *  a seventh of the way out on a flight to the Moon). */
const WIDE_FROM = 0.75;
/** The arc at share `s` of its sweep: its distance as a transfer ellipse's between r0 and r1 (each end an apsis, so
 *  level there), sweeping round, easing from one height off the plane to the other. */
export function arcPoint(a: Arc, s: number): number[] {
  const e = (a.r1 - a.r0) / (a.r1 + a.r0);
  const r = (a.r0 * (1 + e)) / (1 + e * Math.cos(Math.PI * s)),
    u = a.wide ? Math.PI * s + (a.sweep - Math.PI) * smooth((s - WIDE_FROM) / (1 - WIDE_FROM)) : a.sweep * s,
    z = a.z0 + ((a.z1 - a.z0) * (1 - Math.cos(Math.PI * s))) / 2;
  return plus(plus(scale(a.e1, r * Math.cos(u)), a.e2, r * Math.sin(u)), a.n, z);
}

/** A smooth curve (cubic Hermite) from p0 going way t0 (unit) to p1 going way t1 (unit), `n` points after p0. Its
 *  ends' pull is the distance between them, which keeps it from looping for turns of up to a right angle or so. */
export function hermite(p0: Vec3, t0: Vec3, p1: Vec3, t1: Vec3, n: number): number[][] {
  const L = len(plus(p1, p0, -1));
  return Array.from({ length: n }, (_, i) => {
    const s = (i + 1) / n,
      a = 2 * s ** 3 - 3 * s ** 2 + 1,
      b = s ** 3 - 2 * s ** 2 + s,
      c = -2 * s ** 3 + 3 * s ** 2,
      d = s ** 3 - s ** 2;
    return [0, 1, 2].map((k) => a * p0[k] + b * L * t0[k] + c * p1[k] + d * L * t1[k]);
  });
}

// ---- the track ----

/** A world a track moves with near it: its share at each point, where it is at the track's end it is near (`ref`),
 *  and whether that is the arrival (the way flown then stays with it as it goes on, the craft with it) or the
 *  departure (it goes on without the way flown). */
interface Carry {
  w: number[];
  ref: number[];
  arrive: boolean;
}
/** A way laid down point by point (km), in the order flown: each point where the craft passes it, near a world as
 *  that world is then, and when (server ms, rising); the worlds it moves with, and the points a path drawn through it
 *  needs (the rest are too close to show: a new one wherever it has turned a degree or gone a 300th of the way). */
export interface Track {
  pts: number[][];
  t: number[];
  carry: Carry[];
  draw: number[];
}
/** A world for a track to move with: its share at each point (0..1, more at one end than the other) and where it is
 *  at server time `t` (km). */
export interface CarryBy {
  w: number[];
  at: (t: number) => number[];
}

/** The track through `pts` (as if the worlds stood still where they are at its ends), passed at times `t`, moving with
 *  each of `by` near it: each point moved by its share of the world's move from that end to where it is then. */
export function makeTrack(pts: readonly number[][], t: number[], by: readonly CarryBy[]): Track {
  const t0 = t[0],
    t1 = t[t.length - 1];
  const moved = pts.map((p) => [...p]);
  const carry = by.map(({ w, at }): Carry => {
    const arrive = w[w.length - 1] >= w[0];
    const ref = at(arrive ? t1 : t0);
    w.forEach((wi, i) => {
      if (wi > 0) moved[i] = plus(moved[i], plus(at(t[i]), ref, -1), wi);
    });
    return { w, ref, arrive };
  });
  let total = 0;
  for (let i = 1; i < moved.length; i++) total += len(plus(moved[i], moved[i - 1], -1));
  const draw = [0];
  let bent = 0,
    gone = 0;
  for (let i = 1; i < moved.length - 1; i++) {
    const a = plus(moved[i], moved[i - 1], -1),
      b = plus(moved[i + 1], moved[i], -1);
    bent += Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b) || 1))));
    gone += len(a);
    if (bent > Math.PI / 180 || gone > total / 300) {
      draw.push(i);
      bent = gone = 0;
    }
  }
  draw.push(moved.length - 1);
  return { pts: moved, t, carry, draw };
}

/** Where the worlds a track moves with are now (km, the track's frame), one each, in its order. */
export type WorldsNow = readonly Vec3[];

/** How far the track is moved at `now` with each world, while the craft is with it: with the world it leaves before
 *  it starts on its way, with the world it arrives at once it is there (the way flown stays with it); none on the
 *  way, nor with the other world, the plan's place for it already where it is when it matters. */
function shiftsAt(tr: Track, now: number, worlds: WorldsNow): number[][] {
  const T = tr.t;
  return tr.carry.map((c, k) => {
    return (c.arrive ? now <= T[T.length - 1] : now >= T[0]) ? [0, 0, 0] : plus(worlds[k], c.ref, -1);
  });
}

/** The segment of the track the craft is on at `t`: its first point and the share of the way to the next. */
function segment(tr: Track, t: number): { i: number; f: number } {
  const T = tr.t;
  if (t <= T[0]) return { i: 0, f: 0 };
  if (t >= T[T.length - 1]) return { i: T.length - 2, f: 1 };
  let lo = 0,
    hi = T.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (T[mid] <= t) lo = mid;
    else hi = mid;
  }
  return { i: lo, f: (t - T[lo]) / Math.max(1e-9, T[lo + 1] - T[lo]) };
}

/** Where the craft is on the track at `t` (server ms; held to its ends, with the worlds where they are then). */
export function trackAt(tr: Track, t: number, worlds: WorldsNow = []): number[] {
  const { i, f } = segment(tr, t);
  let p = plus(tr.pts[i], plus(tr.pts[i + 1], tr.pts[i], -1), f);
  if (t < tr.t[0] || t > tr.t[tr.t.length - 1])
    shiftsAt(tr, t, worlds).forEach((d, k) => {
      p = plus(p, d, tr.carry[k].w[i] + (tr.carry[k].w[i + 1] - tr.carry[k].w[i]) * f);
    });
  return p;
}

/** The track as drawn at `now` (server ms), with the worlds where they are now: the way flown and the way ahead,
 *  each through the craft while it is on the track. */
export function trackPath(tr: Track, now: number, worlds: WorldsNow): { flown: number[][]; ahead: number[][] } {
  const T = tr.t;
  const shifts = shiftsAt(tr, now, worlds);
  const pointAt = (i: number): number[] => shifts.reduce((p, d, k) => (tr.carry[k].w[i] > 0 ? plus(p, d, tr.carry[k].w[i]) : p), tr.pts[i]);
  const at = now > T[0] && now < T[T.length - 1] ? [trackAt(tr, now)] : [];
  const flown: number[][] = [],
    ahead: number[][] = [];
  for (const i of tr.draw) (T[i] <= now ? flown : ahead).push(pointAt(i));
  return { flown: [...flown, ...at], ahead: [...at, ...ahead] };
}

// ---- out to the Moon and home ----

/** The coast leaves its arc this far from the Moon (km), its pull taking over, and swings round it, turning this far
 *  (radians) to meet lunar orbit side on: so it bends into the orbit rather than meeting it head on. */
const SWING_KM = 40_000,
  SWING_TURN = 0.6;
/** Near the Moon the coast moves with it: all of it within the first distance (km), none beyond the second. */
const MOON_HOLD_KM = 10_000,
  MOON_LET_KM = 60_000;
/** Flying home, the way down to the sea goes this far round the Earth from the coast's end (radians, ~3,200 km: as
 *  far as the capsule goes at the coast's speed, slowing in the air), and the coast at least this far round from the
 *  Moon (radians); the rest of the way round to the splashdown spot is the coast's, far out (Arc.wide). */
const ENTRY_RAD = 0.5,
  HOME_SWEEP_MIN = (150 * Math.PI) / 180;
/** The flight's pole turns to its lunar orbit's over this long before it gets there (hours). */
const POLE_TURN_H = 8;

/** A lander's flight to the Moon or home from it, worked out once (lunarPlan). Positions are from the Earth's centre
 *  (km, J2000 axes, not turning with the Earth). */
export interface LunarPlan extends Pick<FlightInfo, 'from' | 'to'> {
  home: boolean;
  /** its launch, or liftoff from the Moon, and its arrival (server ms) */
  launchAt: number;
  arriveAt: number;
  /** the flight's plane: its pole (n), the way to the coast's Earth end (e1), a quarter turn on round n (e2) */
  e1: number[];
  e2: number[];
  n: number[];
  /** the pole of the craft's way round (n out; home, the other way) */
  pole: number[];
  /** the Moon at the coast's Moon end (km), and then (server ms) */
  moonEnd: number[];
  tMoon: number;
  /** the coast, in the order flown */
  coast: Track;
  /** its orbit round the Moon: the way (unit) to where the coast meets it, a quarter turn on, and how far round it goes
   *  for each km of kmRoundMoon (radians): over its landing spot at touchdown, where that is known */
  o1: number[];
  o2: number[];
  orbitRate: number;
  /** out: the spaceport's angle round the plane at liftoff, how far off the plane it is (the sine), and how far round
   *  the climb and the parking orbit go to the burn for the Moon (radians) */
  uPad: number;
  padOff: number;
  parkSweep: number;
  /** home: the way down from the coast's end (km from the Earth's centre) to the sea at splashdown (unit) */
  entry: { from: number[]; to: number[] } | null;
}

export interface LunarPlanFrom {
  /** the Earth's pole (unit) */
  pole: Vec3;
  /** the city's spaceport where it is at liftoff (unit), null when unknown */
  pad?: Vec3 | null;
  /** home: where it splashes down, where that is at splashdown (unit), null when unknown */
  splash?: Vec3 | null;
  /** where on the Moon it comes down, or lifts off from (unit, from the Moon's centre, the Moon turned as it is then),
   *  null when unknown */
  site?: Vec3 | null;
  /** the server's time as the sky's */
  clock: (t: number) => number;
}

/** The coast's end with the Moon: the flight hour (as the flight out's) of each end of each part. */
const COAST_END_HOME = FLIGHT_H.land - FLIGHT_H.tli;

/**
 * Mission `m`'s flight plan. Out: up from the spaceport into a parking orbit in the plane through the spaceport and
 * the Moon where it will be at lunar orbit insertion, round it (as many times as fit its time, near enough its real
 * period) to the burn on the far side of the Earth from there, then half an ellipse out to the Moon, swinging into
 * lunar orbit as it gets there. Home: the same backwards, off the Moon and round it, the coast in the plane through
 * the Moon as it leaves and the splashdown spot as it will be at splashdown, round the far side of the Earth to it
 * (the way round that keeps the coast near half an ellipse), and down through the air on the same way round. Its
 * orbit round the Moon is the one over its landing spot: the coast swings into it, and it goes round as many times as
 * fit its time, to be there at touchdown (or at liftoff).
 */
export function lunarPlan(m: Pick<FlightInfo, 'launchAt' | 'arriveAt' | 'from' | 'to'>, from: LunarPlanFrom): LunarPlan {
  const home = homeward(m);
  // (server ms at flight hour `hx` of the flight out: flying home, its timeline backwards)
  const timeAt = (hx: number): number => missionTimeAt(m, home ? FLIGHT_H.land - hx : hx);
  const moon = (t: number): number[] => moonFromEarthKm(from.clock(t));
  const tMoon = timeAt(FLIGHT_H.loi);
  const moonEnd = moon(tMoon);
  const M = norm(moonEnd);
  // the Moon's own pole: its way round the Earth then
  let moonPole = norm(cross(moonEnd, moon(tMoon + 3_600_000)));
  if (Math.abs(dot(moonPole, M)) > 0.5) moonPole = square(M);
  // (a plane's pole square to `v`: `k` less its part along v)
  const squareTo = (k: Vec3, v: Vec3): number[] => {
    const q = plus(k, v, -dot(k, v));
    return len(q) > 1e-6 ? norm(q) : square(v);
  };
  let n: number[],
    sweep: number,
    entry: LunarPlan['entry'] = null;
  if (!home) {
    // round going east over the spaceport (not backwards round the Earth), through it and the Moon
    const pad = from.pad ? norm(from.pad) : null;
    const c = pad ? cross(pad, M) : [0, 0, 0];
    if (pad && len(c) > 1e-3) n = norm(dot(c, from.pole) >= 0 ? c : scale(c, -1));
    else n = pad ? squareTo(from.pole, pad) : squareTo(moonPole, M);
    sweep = Math.PI;
  } else {
    // round the far side of the Earth from the Moon to the splashdown spot: the long way round from the Moon to it
    // (the short way would fall straight in), the coast as near half an ellipse as fits
    const S = from.splash ? norm(from.splash) : null;
    const c = S ? cross(S, M) : [0, 0, 0];
    const nc = S && len(c) > 1e-3 ? norm(c) : squareTo(moonPole, M);
    let sigma = Math.PI + ENTRY_RAD;
    if (S) sigma = wrap2pi(Math.atan2(dot(cross(M, S), nc), dot(M, S)));
    if (sigma < Math.PI / 2) sigma += 2 * Math.PI; // (S in line with the Moon, near enough: round the far side)
    sweep = Math.max(HOME_SWEEP_MIN, sigma - ENTRY_RAD);
    const Mp = squareTo(M, nc);
    const E = turn(Mp, nc, sweep);
    entry = { from: scale(E, PARKING_ORBIT_KM), to: S ?? turn(E, nc, ENTRY_RAD) };
    n = scale(nc, -1);
  }
  // the coast's Earth end, opposite the Moon's way (out: the burn; home: the coast's end, before the way down)
  const e1 = norm(turn(squareTo(M, n), n, -sweep)),
    e2 = cross(n, e1);
  // the coast, from the Earth end to lunar orbit: the arc, left where the Moon's pull takes over for the swing into
  // its orbit
  const mx = dot(moonEnd, e1),
    my = dot(moonEnd, e2),
    mz = dot(moonEnd, n);
  const arc: Arc = { e1, e2, n, r0: PARKING_ORBIT_KM, r1: Math.hypot(mx, my), sweep: wrap2pi(Math.atan2(my, mx) - 1e-9) + 1e-9, z0: 0, z1: mz, wide: true };
  const pts: number[][] = [];
  // (and how far along it the craft is at each point for its pace: as far as along half an ellipse, the coast's
  // natural shape, so that a wide arc goes round further out where it is slow, at the same pace near the Earth)
  const paced: number[] = [];
  const N = 3000;
  let ellipse = arcPoint({ ...arc, sweep: Math.PI, wide: false }, 0);
  for (let i = 0; i <= N; i++) {
    const p = arcPoint(arc, i / N),
      q = arcPoint({ ...arc, sweep: Math.PI, wide: false }, i / N);
    if (i > 1 && len(plus(p, moonEnd, -1)) < SWING_KM) break;
    paced.push(i ? paced[i - 1] + len(plus(q, ellipse, -1)) : 0);
    ellipse = q;
    pts.push(p);
  }
  const p0 = pts[pts.length - 1],
    way = norm(plus(p0, pts[pts.length - 2], -1));
  const wayA = Math.atan2(dot(way, e2), dot(way, e1)),
    at = wayA + SWING_TURN - Math.PI / 2;
  const o1 = plus(scale(e1, Math.cos(at)), e2, Math.sin(at));
  // (in the flight's own plane, or with a landing spot the one through that)
  const site = from.site ? norm(from.site) : null;
  const over = site ? cross(o1, site) : [0, 0, 0];
  const q = site && len(over) > 1e-3 ? norm(dot(over, n) >= 0 ? over : scale(over, -1)) : n;
  const o2 = cross(q, o1);
  const roundKm = kmRoundMoon(FLIGHT_H.land);
  let orbitRate = 1 / LUNAR_ORBIT_KM;
  if (site) {
    const round = wrap2pi(Math.atan2(dot(site, o2), dot(site, o1)));
    orbitRate = (round + 2 * Math.PI * Math.max(1, Math.round((roundKm / LUNAR_ORBIT_KM - round) / (2 * Math.PI)))) / roundKm;
  }
  // (the swing at the pace the arc left off at: no sudden change of speed, which the Moon's move would bend the way at)
  const z = pts.length - 1,
    pace = (paced[z] - paced[z - 1]) / Math.max(1e-9, len(plus(pts[z], pts[z - 1], -1)));
  for (const p of hermite(p0, way, plus(moonEnd, o1, LUNAR_ORBIT_KM), o2, 400)) {
    paced.push(paced[paced.length - 1] + pace * len(plus(p, pts[pts.length - 1], -1)));
    pts.push(p);
  }
  // when the craft passes each point: at the coast's pace, fast near the Earth, slower and slower out to the Moon
  const total = paced[paced.length - 1];
  const t = paced.map((k) => timeAt(coastHour(k / total)));
  const w = pts.map((p) => 1 - smooth((len(plus(p, moonEnd, -1)) - MOON_HOLD_KM) / (MOON_LET_KM - MOON_HOLD_KM)));
  // (home: flown the other way)
  if (home) [pts, t, w].forEach((a) => a.reverse());
  const coast = makeTrack(pts, t, [{ w, at: moon }]);
  // out: the climb and the parking orbit, from the spaceport round to the burn, as many times round as come nearest
  // to its real pace
  let uPad = 0,
    padOff = 0,
    parkSweep = 0;
  if (!home) {
    const ideal = kmFromPad(FLIGHT_H.tli) / PARKING_ORBIT_KM;
    if (from.pad) {
      const pad = norm(from.pad);
      uPad = Math.atan2(dot(pad, e2), dot(pad, e1));
      padOff = dot(pad, n);
      const base = wrap2pi(-uPad);
      parkSweep = base + 2 * Math.PI * Math.max(0, Math.round((ideal - base) / (2 * Math.PI)));
      if (parkSweep < 1) parkSweep += 2 * Math.PI; // (the climb alone goes this far)
    } else {
      // (no spaceport known: from wherever its real pace takes it round from)
      uPad = -ideal;
      parkSweep = ideal;
    }
  }
  return {
    home,
    from: m.from,
    to: m.to,
    launchAt: m.launchAt,
    arriveAt: m.arriveAt,
    e1,
    e2,
    n,
    pole: home ? scale(n, -1) : n,
    moonEnd,
    tMoon,
    coast,
    o1,
    o2,
    orbitRate,
    uPad,
    padOff,
    parkSweep,
    entry,
  };
}

/** Plan `p`'s flight hour (as the flight out's) at its own flight hour `h` (missionHours): flying home, the flight
 *  out's backwards. */
const outHour = (p: LunarPlan, h: number): number => (p.home ? FLIGHT_H.land - h : h);
/** When (server ms) plan `p` is at its own flight hour `h`. */
export const lunarTime = (p: LunarPlan, h: number): number => missionTimeAt(p, h);

/**
 * Where the lander of plan `p` is at its flight hour `h` (missionHours: held in lunar orbit while it waits for a plot),
 * km from the Earth's centre, with the Moon where it is now (`moonNow`, km from the Earth's centre).
 */
export function lunarAt(p: LunarPlan, h: number, moonNow: Vec3): number[] {
  h = Math.max(0, h);
  if (p.home && h >= COAST_END_HOME) return entryAt(p.entry!.from, p.entry!.to, (h - COAST_END_HOME) / ENTRY_H).pos;
  const hx = outHour(p, h);
  if (hx < FLIGHT_H.tli) {
    // up from the pad (liftoff.ts) and round the parking orbit to the burn, coming into its plane
    const up = hx < FLIGHT_BURN_H.ascent ? landerClimb(lunarTime(p, h) - p.launchAt, p.arriveAt - p.launchAt) : null,
      r = up ? EARTH_KM + up.km : PARKING_ORBIT_KM;
    const u = p.uPad + (p.parkSweep * (up ? kmFromPad(FLIGHT_BURN_H.ascent) * up.along : kmFromPad(hx))) / kmFromPad(FLIGHT_H.tli);
    const inPlane = plus(scale(p.e1, Math.cos(u)), p.e2, Math.sin(u));
    return scale(norm(plus(scale(inPlane, Math.sqrt(1 - p.padOff ** 2)), p.n, p.padOff * (1 - smooth(up?.along ?? 1)))), r);
  }
  if (hx < FLIGHT_H.loi) return trackAt(p.coast, lunarTime(p, h), [moonNow]);
  // round the Moon (the coast ends on its orbit), then down to the surface; home, up from it and round the other way
  const r =
    hx < FLIGHT_H.descent
      ? LUNAR_ORBIT_KM
      : LUNAR_ORBIT_KM + (MOON_R_KM - LUNAR_ORBIT_KM) * Math.min(1, (hx - FLIGHT_H.descent) / (FLIGHT_H.land - FLIGHT_H.descent));
  const a = kmRoundMoon(hx) * p.orbitRate;
  return plus(plus(moonNow, p.o1, r * Math.cos(a)), p.o2, r * Math.sin(a));
}

/** The pole of the way plan `p`'s craft goes round at its flight hour `h`: its flight's, turning over the last hours
 *  out to the Moon (the first home from it) to its orbit's there. */
export function lunarPole(p: LunarPlan, h: number): number[] {
  const w = smooth((outHour(p, h) - FLIGHT_H.loi) / POLE_TURN_H + 1),
    q = cross(p.o1, p.o2);
  return norm(plus(scale(p.pole, 1 - w), q, p.home ? -w : w));
}

/** Is the lander of plan `p` on its coast at flight hour `h`. */
export const lunarCoasting = (p: LunarPlan, h: number): boolean => {
  const hx = outHour(p, h);
  return hx >= FLIGHT_H.tli && hx < FLIGHT_H.loi && !(p.home && h >= COAST_END_HOME);
};

/** Plan `p`'s coast as drawn at `now` (server ms), the Moon where it is now: flown and ahead, through the lander while
 *  it coasts. */
export const lunarCoastPath = (p: LunarPlan, now: number, moonNow: Vec3): { flown: number[][]; ahead: number[][] } => trackPath(p.coast, now, [moonNow]);

/** Plan `p`'s orbit round the Moon where it is now, `n` + 1 points (km from the Earth's centre). */
export const lunarOrbitRing = (p: LunarPlan, moonNow: Vec3, n: number): number[][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return plus(plus(moonNow, p.o1, LUNAR_ORBIT_KM * Math.cos(a)), p.o2, LUNAR_ORBIT_KM * Math.sin(a));
  });

/** Plan `p`'s parking orbit round the Earth, `n` + 1 points (km from the Earth's centre). */
export const parkingRing = (p: LunarPlan, n: number): number[][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return plus(scale(p.e1, PARKING_ORBIT_KM * Math.cos(a)), p.e2, PARKING_ORBIT_KM * Math.sin(a));
  });

/** Home: plan `p`'s way down at flight hour `h`, from the coast's end to the sea (orbits.ts entryAt), and its share of
 *  that way; null before it starts down. */
export function lunarEntry(p: LunarPlan, h: number): { from: number[]; to: number[]; s: number } | null {
  if (!p.home || !p.entry || h < COAST_END_HOME) return null;
  return { ...p.entry, s: Math.min(1, (h - COAST_END_HOME) / ENTRY_H) };
}

/** Plan `p` as flat (km) in its own plane for a small map of it (the cockpit's): the Earth in the middle, +x the way
 *  to the Moon at the coast's Moon end, +y a quarter turn on the way the lander goes round. */
export function lunarFlat(p: LunarPlan, v: Vec3): { x: number; y: number } {
  const x = norm(plus(p.moonEnd, p.n, -dot(p.moonEnd, p.n))),
    y = cross(p.pole, x);
  return { x: dot(v, x), y: dot(v, y) };
}

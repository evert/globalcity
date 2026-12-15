// The Mars probe's way (missions.ts), for the space view: the climb from its city's spaceport into a parking orbit
// (orbits.ts, as the other flights), then the cruise out to Mars, then round and round Mars in a polar orbit, there to
// stay.
//
// The cruise is a month long at the real pace (a real one takes seven), so it can't be a true transfer orbit. It is
// drawn as one looks (flightplan.ts): an arc round the sun from where the Earth is as it leaves to where Mars will be
// as it gets there, its distance from the sun growing as a transfer ellipse's (level at both ends), the short way
// round, faster at the start as a transfer is. At each end it swings: out of the parking orbit the way it was going,
// and into its orbit round Mars where that goes the way it comes in. Near the Earth the way moves with the Earth as it is when the probe passes, near Mars
// with Mars, so it leaves from the Earth and arrives at Mars; once there, the way flown moves on with Mars.
//
// Places are from the sun's centre (km, J2000 equator, as solar.ts). Times are the server's (ms epoch); `clock` turns
// one into the sky's time for the planets (the page's sunAt; the identity on the server and in tests).
import { AU_KM, heliocentric } from './sky.ts';
import { applyFrame, bodyFrame } from './solar.ts';
import type { FlightInfo } from './missions.ts';
import { marsClimb, orbitAt, type OrbitPlan } from './orbits.ts';
import { arcPoint, hermite, makeTrack, trackAt, trackPath, type Arc, type Track } from './flightplan.ts';

type Vec3 = readonly number[];

/** Mars's gravity (km³/s²). */
export const MARS_MU = 42_828;
/** The probe's orbit round Mars: this far from its centre (km, ~1,500 km up), a polar one, as the mapping orbiters'. */
export const MARS_ORBIT_KM = 4_900;
/** The cruise swings out of the Earth's parking orbit onto its arc round the sun over this far (km, past the Moon),
 *  and off its arc into its orbit round Mars over this far. */
const EARTH_SWING_KM = 500_000,
  MARS_SWING_KM = 200_000;
/** Near each world the way moves with it: all of the way within the swing, less and less out to this far (km). */
const CARRY_KM = 5_000_000;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): number[] => scale(a, 1 / (len(a) || 1));
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The Earth and Mars at sky time `ms` (km from the sun). */
export const earthAt = (ms: number): number[] => heliocentric('earth', ms).map((v) => v * AU_KM);
export const marsAt = (ms: number): number[] => heliocentric('mars', ms).map((v) => v * AU_KM);

/** When the Mars probe's cruise starts: its climb done (server ms). */
export const marsCruiseStart = (f: Pick<FlightInfo, 'launchAt' | 'arriveAt'>): number => f.launchAt + (f.arriveAt - f.launchAt) * marsClimb(f.launchAt);

/** A Mars probe's way, worked out once (marsTransfer). */
export interface MarsTransfer {
  /** the cruise's start and end (server ms) */
  t0: number;
  t1: number;
  /** the cruise (km from the sun), moving with the Earth near its start and with Mars near its end */
  track: Track;
  /** its orbit round Mars: towards the sun at arrival (a) and the pole (b), where round it arrives (radians from a)
   *  and how fast it goes round (rad/ms) */
  a: number[];
  b: number[];
  u0: number;
  rate: number;
}

/** The share of a transfer's time (0..1) by which it has gone share `s` of the way round, half an ellipse of
 *  eccentricity `e` from its nearer end (Kepler's equation: fast near the sun, slower out). */
function keplerShare(e: number, s: number): number {
  const nu = Math.PI * s;
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return (E - e * Math.sin(E)) / Math.PI;
}

/** Mars probe `f`'s way, from the parking orbit `plan` (orbitPlan). */
export function marsTransfer(
  f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt' | 'leaveAt' | 'endAt'>,
  plan: OrbitPlan,
  clock: (t: number) => number,
): MarsTransfer {
  const t0 = marsCruiseStart(f),
    t1 = f.arriveAt;
  const earth0 = earthAt(clock(t0)),
    mars1 = marsAt(clock(t1));
  // round Mars: over its poles, the plane through the sun at arrival
  const b = applyFrame(bodyFrame('mars', clock(t1)), [0, 1, 0], true);
  const sunward = scale(mars1, -1);
  const a = norm(plus(sunward, b, -dot(sunward, b)));
  const rate = (2 * Math.PI) / (2 * Math.PI * Math.sqrt(MARS_ORBIT_KM ** 3 / MARS_MU) * 1000);
  // from the parking orbit, the way it goes there, to the orbit round Mars, the way it goes round
  const park = orbitAt(f, plan, t0).pos;
  const from = plus(earth0, park),
    fromWay = norm(plus(park, orbitAt(f, plan, t0 - (t0 - f.launchAt) * 0.01).pos, -1));
  // the arc: in the plane of the Earth's orbit, going round as it does (the short way: backwards if Mars is behind)
  const n = norm(cross(earth0, earthAt(clock(t0) + 86_400_000)));
  const flat = (p: Vec3): number[] => plus(p, n, -dot(p, n));
  const e1 = norm(flat(earth0)),
    e2 = cross(n, e1);
  const arc: Arc = {
    e1,
    e2,
    n,
    r0: len(flat(earth0)),
    r1: len(flat(mars1)),
    sweep: Math.atan2(dot(mars1, e2), dot(mars1, e1)),
    z0: dot(earth0, n),
    z1: dot(mars1, n),
  };
  const e = Math.abs(arc.r1 - arc.r0) / (arc.r1 + arc.r0);
  // into its orbit round Mars where that goes the way the arc comes in, as near as it can
  const inWay = norm(plus(arcPoint(arc, 1), arcPoint(arc, 0.999), -1));
  const u0 = Math.atan2(-dot(inWay, a), dot(inWay, b));
  const to = plus(mars1, onMarsOrbit(a, b, u0));
  // the arc's points between the two swings, each with its share of the time: closer together towards the ends,
  // where it meets the swings and moves with the worlds
  const N = 3000;
  const mid: { p: number[]; k: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const s = (1 - Math.cos((Math.PI * i) / N)) / 2,
      p = arcPoint(arc, s);
    if (len(plus(p, earth0, -1)) < EARTH_SWING_KM || len(plus(p, mars1, -1)) < MARS_SWING_KM) continue;
    mid.push({ p, k: keplerShare(e, s) });
  }
  // the swings, at the pace the arc has where they meet it (no sudden change of speed)
  const pace = (i: number, j: number): number => (mid[j].k - mid[i].k) / Math.max(1e-9, len(plus(mid[j].p, mid[i].p, -1)));
  const first = mid[0],
    last = mid[mid.length - 1];
  const out = hermite(from, fromWay, first.p, norm(plus(mid[1].p, first.p, -1)), 300),
    into = hermite(last.p, norm(plus(last.p, mid[mid.length - 2].p, -1)), to, plus(scale(a, -Math.sin(u0)), b, Math.cos(u0)), 300);
  const pts: number[][] = [from],
    ks: number[] = [first.k - pace(0, 1) * out.reduce((s, p, i) => s + len(plus(p, i ? out[i - 1] : from, -1)), 0)];
  for (let i = 0; i < out.length - 1; i++) {
    ks.push(ks[ks.length - 1] + pace(0, 1) * len(plus(out[i], pts[pts.length - 1], -1)));
    pts.push(out[i]);
  }
  for (const q of mid) {
    pts.push(q.p);
    ks.push(q.k);
  }
  const endPace = pace(mid.length - 2, mid.length - 1);
  for (const p of into) {
    ks.push(ks[ks.length - 1] + endPace * len(plus(p, pts[pts.length - 1], -1)));
    pts.push(p);
  }
  // (the whole cruise in its time)
  const k0 = ks[0],
    k1 = ks[ks.length - 1];
  const t = ks.map((k) => t0 + ((k - k0) / (k1 - k0)) * (t1 - t0));
  const near = (c: Vec3, swing: number) => pts.map((p) => 1 - smooth((len(plus(p, c, -1)) - swing) / (CARRY_KM - swing)));
  const track = makeTrack(pts, t, [
    { w: near(earth0, EARTH_SWING_KM), at: (tt) => earthAt(clock(tt)) },
    { w: near(mars1, MARS_SWING_KM), at: (tt) => marsAt(clock(tt)) },
  ]);
  return { t0, t1, track, a, b, u0, rate };
}

/** The point `u` radians round the orbit round Mars from `a` towards `b` (km from Mars's centre). */
const onMarsOrbit = (a: Vec3, b: Vec3, u: number): number[] => plus(scale(a, MARS_ORBIT_KM * Math.cos(u)), b, MARS_ORBIT_KM * Math.sin(u));

/** Where on its orbit round Mars the probe is at `t` (km from Mars's centre). */
export const marsOrbitAt = (tr: MarsTransfer, t: number): number[] => onMarsOrbit(tr.a, tr.b, tr.u0 + tr.rate * (t - tr.t1));

/** Where the Mars probe is at `t` once it has climbed (km from the sun): on its cruise, or in its orbit round Mars. */
export function marsProbeAt(tr: MarsTransfer, t: number, clock: (t: number) => number): number[] {
  if (t >= tr.t1) return plus(marsAt(clock(t)), marsOrbitAt(tr, t));
  return trackAt(tr.track, t, [earthAt(clock(t)), marsAt(clock(t))]);
}

/** The cruise as the space view draws it at `now` (server ms), with the Earth at `earth` then (km from the sun):
 *  where the craft is, and its path through it, flown and ahead. */
export function marsCruiseView(
  tr: MarsTransfer,
  now: number,
  earth: Vec3,
  clock: (t: number) => number,
): { at: number[]; flown: number[][]; ahead: number[][] } {
  const v = trackPath(tr.track, now, [earth, marsAt(clock(now))]);
  return { at: marsProbeAt(tr, now, clock), ...v };
}

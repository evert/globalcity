// The Mars probe's way (missions.ts), for the space view: the climb from its city's spaceport into a parking orbit
// (orbits.ts, as the other flights), then the cruise out to Mars, then round and round Mars in a polar orbit, there to
// stay.
//
// The cruise is a month long at the real pace (a real one takes seven), so it can't be a true transfer orbit. It is
// drawn as one looks: an arc round the sun from the Earth to where Mars will be at arrival, its distance from the sun
// growing as a transfer ellipse's (level at both ends), the short way round. The craft goes along it at an even pace,
// carried along with the Earth as it leaves and with Mars as it gets there, so that it leaves from the Earth's parking
// orbit and arrives in its orbit round Mars.
//
// Places are from the sun's centre (km, J2000 equator, as solar.ts). Times are the server's (ms epoch); `clock` turns
// one into the sky's time for the planets (the page's sunAt; the identity on the server and in tests).
import { AU_KM, heliocentric } from './sky.ts';
import { applyFrame, bodyFrame } from './solar.ts';
import type { FlightInfo } from './missions.ts';
import { MARS_CLIMB, orbitAt, type OrbitPlan } from './orbits.ts';

type Vec3 = readonly number[];

/** Mars's gravity (km³/s²). */
export const MARS_MU = 42_828;
/** The probe's orbit round Mars: this far from its centre (km, ~1,500 km up), a polar one, as the mapping orbiters'. */
export const MARS_ORBIT_KM = 4_900;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: Vec3): number[] => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

/** The Earth and Mars at sky time `ms` (km from the sun). */
export const earthAt = (ms: number): number[] => heliocentric('earth', ms).map((v) => v * AU_KM);
export const marsAt = (ms: number): number[] => heliocentric('mars', ms).map((v) => v * AU_KM);

/** When the Mars probe's cruise starts: its climb done (server ms). */
export const marsCruiseStart = (f: Pick<FlightInfo, 'launchAt' | 'arriveAt'>): number => f.launchAt + (f.arriveAt - f.launchAt) * MARS_CLIMB;

/** A Mars probe's way, worked out once (marsTransfer). */
export interface MarsTransfer {
  /** the cruise's start and end (server ms) */
  t0: number;
  t1: number;
  /** the Earth at the start and Mars at the end (km from the sun) */
  earth0: number[];
  mars1: number[];
  /** the arc's plane: towards the start (e1), a quarter turn on (e2), its pole (n, the Earth's orbit's) */
  e1: number[];
  e2: number[];
  n: number[];
  /** how far round the arc goes (radians, either way), how far from the sun and how far off the plane at each end */
  phi: number;
  rho0: number;
  rho1: number;
  z0: number;
  z1: number;
  /** its orbit round Mars: towards the sun at arrival (a) and the pole (b), and how fast it goes round (rad/ms) */
  a: number[];
  b: number[];
  rate: number;
}

/** Mars probe `f`'s way, on the parking orbit `plan` (orbitPlan). */
export function marsTransfer(
  f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt' | 'leaveAt' | 'endAt'>,
  plan: OrbitPlan,
  clock: (t: number) => number,
): MarsTransfer {
  const t0 = marsCruiseStart(f),
    t1 = f.arriveAt;
  const earth0 = earthAt(clock(t0)),
    mars1 = marsAt(clock(t1));
  // round Mars: over its poles, the plane through the sun at arrival, coming in on the sunward side
  const b = applyFrame(bodyFrame('mars', clock(t1)), [0, 1, 0], true);
  const sunward = scale(mars1, -1);
  const a = norm(plus(sunward, b, -dot(sunward, b)));
  const rate = (2 * Math.PI) / (2 * Math.PI * Math.sqrt(MARS_ORBIT_KM ** 3 / MARS_MU) * 1000);
  const from = plus(earth0, orbitAt(f, plan, t0).pos),
    to = plus(mars1, scale(a, MARS_ORBIT_KM));
  // the plane of the Earth's orbit, going round as it does
  const n = norm(cross(earth0, earthAt(clock(t0) + 86_400_000)));
  const flat = (p: Vec3): number[] => plus(p, n, -dot(p, n));
  const e1 = norm(flat(from)),
    e2 = cross(n, e1);
  const phi = Math.atan2(dot(to, e2), dot(to, e1));
  return {
    t0,
    t1,
    earth0,
    mars1,
    e1,
    e2,
    n,
    phi,
    rho0: Math.hypot(...flat(from)),
    rho1: Math.hypot(...flat(to)),
    z0: dot(from, n),
    z1: dot(to, n),
    a,
    b,
    rate,
  };
}

/** Where on its orbit round Mars the probe is at `t` (km from Mars's centre). */
export function marsOrbitAt(tr: MarsTransfer, t: number): number[] {
  const u = tr.rate * (t - tr.t1);
  return plus(scale(tr.a, MARS_ORBIT_KM * Math.cos(u)), tr.b, MARS_ORBIT_KM * Math.sin(u));
}

/** The arc alone at share `k` of the cruise (km from the sun): from the parking orbit as it was at the start to the
 *  orbit round Mars as it will be at the end, its distance from the sun as a transfer ellipse's. */
function arcAt(tr: MarsTransfer, k: number): number[] {
  k = clamp01(k);
  const e = (tr.rho1 - tr.rho0) / (tr.rho1 + tr.rho0);
  const rho = (tr.rho0 * (1 + e)) / (1 + e * Math.cos(Math.PI * k));
  const u = tr.phi * k;
  return plus(plus(scale(tr.e1, rho * Math.cos(u)), tr.e2, rho * Math.sin(u)), tr.n, tr.z0 + (tr.z1 - tr.z0) * k);
}

/**
 * The cruise at share `k` (km from the sun), with the Earth at `earth` and Mars at `mars` (km from the sun): the arc,
 * carried along by as much as the Earth has moved since the start (all of it at first, none at the end) and Mars by
 * the end. With both at the time of share `k`, that is where the craft is then; with the Earth as it is now, a path
 * drawn through it leaves from the Earth where it is.
 */
export function marsCruiseAt(tr: MarsTransfer, k: number, earth: Vec3, mars: Vec3): number[] {
  k = clamp01(k);
  return plus(plus(arcAt(tr, k), plus(earth, tr.earth0, -1), 1 - k), plus(mars, tr.mars1, -1), k);
}

/** Where the Mars probe is at `t` once it has climbed (km from the sun): on its cruise, or in its orbit round Mars. */
export function marsProbeAt(tr: MarsTransfer, t: number, clock: (t: number) => number): number[] {
  if (t >= tr.t1) return plus(marsAt(clock(t)), marsOrbitAt(tr, t));
  return marsCruiseAt(tr, (t - tr.t0) / Math.max(1, tr.t1 - tr.t0), earthAt(clock(t)), marsAt(clock(t)));
}

/** The shares of the cruise its path is drawn through: evenly along it, and ever closer together towards both ends,
 *  so that it reaches the Earth and Mars seen close up. */
const PATH_SHARES: readonly number[] = (() => {
  const out = Array.from({ length: 193 }, (_, i) => i / 192);
  for (let e = 1.5; e <= 9; e += 0.25) out.push(10 ** -e, 1 - 10 ** -e);
  return [...new Set(out)].sort((a, b) => a - b);
})();

/** The cruise as the space view draws it at `now` (server ms), with the Earth at `earth` then (km from the sun):
 *  where the craft is, and its path through it, flown and ahead: from the Earth where it is now to where Mars will be
 *  at arrival, each share of it by Mars where it is then. */
export function marsCruiseView(
  tr: MarsTransfer,
  now: number,
  earth: Vec3,
  clock: (t: number) => number,
): { at: number[]; flown: number[][]; ahead: number[][] } {
  const span = Math.max(1, tr.t1 - tr.t0),
    k = (now - tr.t0) / span;
  const pathAt = (q: number): number[] => marsCruiseAt(tr, q, earth, marsAt(clock(tr.t0 + span * q)));
  const at = marsCruiseAt(tr, k, earth, marsAt(clock(now)));
  return { at, flown: [...PATH_SHARES.filter((q) => q < k).map(pathAt), at], ahead: [at, ...PATH_SHARES.filter((q) => q > k).map(pathAt)] };
}

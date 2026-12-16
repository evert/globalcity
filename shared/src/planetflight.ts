// The way to another planet (missions.ts: the Mars and Venus probes, the Venus landers), for the space view: the climb
// from its city's spaceport into a parking orbit (orbits.ts, as the other flights), then the cruise. A probe goes round
// and round its planet in a polar orbit, there to stay; a lander round to over its city's landing field on Venus and
// down to it (venus.ts).
//
// The cruise is weeks long at the real pace (a real one takes months), so it can't be a true transfer orbit. It is
// drawn as one looks (flightplan.ts): an arc round the sun from where the Earth is as it leaves to where the planet
// will be as it gets there, its distance from the sun changing as a transfer ellipse's (level at both ends), the short
// way round, faster near the sun as a transfer is. At each end it swings: out of the parking orbit the way it was
// going, and into its orbit round the planet where that goes the way it comes in. Near the Earth the way moves with the
// Earth as it is when the craft passes, near the planet with that, so it leaves from the one and arrives at the other;
// once there, the way flown moves on with the planet.
//
// Places are from the sun's centre (km, J2000 equator, as solar.ts). Times are the server's (ms epoch); `clock` turns
// one into the sky's time for the planets (the page's sunAt; the identity on the server and in tests).
import { AU_KM, heliocentric } from './sky.ts';
import { applyFrame, bodyFrame } from './solar.ts';
import { isPlanetKind, planetOf, type FlightInfo, type MissionKind, type MissionPlanet, type PlanetKind } from './missions.ts';
import { venusDownAt, venusSite } from './venus.ts';
import { planetClimb, orbitAt, type OrbitPlan } from './orbits.ts';
import { arcPoint, hermite, makeTrack, trackAt, trackPath, type Arc, type Track } from './flightplan.ts';

type Vec3 = readonly number[];

/** Each mission's planet: its gravity (km³/s²), its size (km) and the orbit round it, from its centre (km): the Mars
 *  probe's ~1,500 km up, as the mapping orbiters'; the Venus probe's as far out for its size; the landers' just over the
 *  clouds. */
export const PLANET_ORBIT: Readonly<Record<PlanetKind, { mu: number; r: number; orbitKm: number }>> = {
  mars: { mu: 42_828, r: 3_396, orbitKm: 4_900 },
  venusprobe: { mu: 324_859, r: 6_051.8, orbitKm: 8_700 },
  venus: { mu: 324_859, r: 6_051.8, orbitKm: 6_400 },
};
/** The cruise swings out of the Earth's parking orbit onto its arc round the sun over this far (km, past the Moon),
 *  and off its arc into its orbit round the planet over this far. */
const EARTH_SWING_KM = 500_000,
  PLANET_SWING_KM = 200_000;
/** Near each world the way moves with it: all of the way within the swing, less and less out to this far (km). */
const CARRY_KM = 5_000_000;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): number[] => scale(a, 1 / (len(a) || 1));
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The Earth and a planet at sky time `ms` (km from the sun). */
export const earthAt = (ms: number): number[] => heliocentric('earth', ms).map((v) => v * AU_KM);
export const planetAt = (k: MissionPlanet, ms: number): number[] => heliocentric(k, ms).map((v) => v * AU_KM);

/** A flight to a planet. */
export type PlanetFlight = Pick<FlightInfo, 'launchAt' | 'arriveAt' | 'leaveAt' | 'endAt' | 'ownerId'> & { kind: PlanetKind };
export const toPlanet = <F extends { kind: MissionKind }>(f: F): f is F & { kind: PlanetKind } => isPlanetKind(f.kind);

/** When flight `f`'s cruise starts: its climb done (server ms). */
export const cruiseStart = (f: Pick<PlanetFlight, 'kind' | 'launchAt' | 'arriveAt'>): number =>
  f.launchAt + (f.arriveAt - f.launchAt) * planetClimb(f.kind, f.launchAt);

/** A flight's way to a planet, worked out once (planetTransfer). */
export interface PlanetTransfer {
  kind: PlanetKind;
  planet: MissionPlanet;
  /** the cruise's start and end (server ms) */
  t0: number;
  t1: number;
  /** the cruise (km from the sun), moving with the Earth near its start and with the planet near its end */
  track: Track;
  /** its orbit round the planet, from `a` towards `b`: where round it arrives (radians from a) and how fast it goes
   *  round (rad/ms). A probe: towards the sun at arrival (a) and the pole (b); a lander: over its landing field (a), the way
   *  it comes in */
  a: number[];
  b: number[];
  u0: number;
  rate: number;
  /** a lander: when it is down, how far round it goes on the way (radians), and its field (a unit vector in the
   *  planet's own axes) */
  down: { at: number; round: number; site: number[] } | null;
}

/** The share of a transfer's time (0..1) by which it has gone share `s` of the way round, half an ellipse of
 *  eccentricity `e` from its nearer end (Kepler's equation: fast near the sun, slower out). */
function keplerShare(e: number, s: number): number {
  const nu = Math.PI * s;
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  return (E - e * Math.sin(E)) / Math.PI;
}

/** Flight `f`'s way to its planet, from the parking orbit `plan` (orbitPlan). */
export function planetTransfer(f: PlanetFlight, plan: OrbitPlan, clock: (t: number) => number): PlanetTransfer {
  const t0 = cruiseStart(f),
    lands = f.kind === 'venus',
    t1 = lands ? venusDownAt(f) : f.arriveAt;
  const planet = planetOf(f.kind),
    { mu, orbitKm } = PLANET_ORBIT[f.kind];
  const earth0 = earthAt(clock(t0)),
    there = planetAt(planet, clock(t1));
  // from the parking orbit, the way it goes there, to the orbit round the planet, the way it goes round
  const park = orbitAt(f, plan, t0).pos;
  const from = plus(earth0, park),
    fromWay = norm(plus(park, orbitAt(f, plan, t0 - (t0 - f.launchAt) * 0.01).pos, -1));
  // the arc: in the plane of the Earth's orbit, going round as it does (the short way: backwards if the planet is behind)
  const n = norm(cross(earth0, earthAt(clock(t0) + 86_400_000)));
  const flat = (p: Vec3): number[] => plus(p, n, -dot(p, n));
  const e1 = norm(flat(earth0)),
    e2 = cross(n, e1);
  const arc: Arc = {
    e1,
    e2,
    n,
    r0: len(flat(earth0)),
    r1: len(flat(there)),
    sweep: Math.atan2(dot(there, e2), dot(there, e1)),
    z0: dot(earth0, n),
    z1: dot(there, n),
  };
  const e = Math.abs(arc.r1 - arc.r0) / (arc.r1 + arc.r0);
  const inWay = norm(plus(arcPoint(arc, 1), arcPoint(arc, 0.999), -1));
  let a: number[], b: number[];
  let down: PlanetTransfer['down'] = null;
  if (lands) {
    // round Venus: the plane through its field as it will be at touchdown and the way it comes in
    const { lat, lon } = venusSite(f),
      R = Math.PI / 180;
    const site = [Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R), Math.cos(lat * R) * Math.cos(lon * R)];
    a = applyFrame(bodyFrame(planet, clock(f.arriveAt)), site, true);
    b = norm(plus(inWay, a, -dot(inWay, a)));
    down = { at: f.arriveAt, round: 0, site };
  } else {
    // a probe: over the planet's poles, the plane through the sun at arrival
    b = applyFrame(bodyFrame(planet, clock(t1)), [0, 1, 0], true);
    const sunward = scale(there, -1);
    a = norm(plus(sunward, b, -dot(sunward, b)));
  }
  const rate = 1 / (Math.sqrt(orbitKm ** 3 / mu) * 1000);
  // into that orbit where it goes the way the arc comes in, as near as it can
  const u0 = Math.atan2(-dot(inWay, a), dot(inWay, b));
  // (on to over the field, at least a good part of the way round)
  if (down) down.round = u0 < -MIN_ROUND ? -u0 : 2 * Math.PI - u0;
  const to = plus(there, onOrbit(a, b, u0, orbitKm));
  // the arc's points between the two swings, each with its share of the time: closer together towards the ends,
  // where it meets the swings and moves with the worlds
  const N = 3000;
  const mid: { p: number[]; k: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const s = (1 - Math.cos((Math.PI * i) / N)) / 2,
      p = arcPoint(arc, s);
    if (len(plus(p, earth0, -1)) < EARTH_SWING_KM || len(plus(p, there, -1)) < PLANET_SWING_KM) continue;
    mid.push({ p, k: arc.r1 < arc.r0 ? 1 - keplerShare(e, 1 - s) : keplerShare(e, s) }); // (in towards the sun: slow at first)
  }
  // the swings, at the pace the arc has where they meet it (no sudden change of speed)
  const pace = (i: number, j: number): number => (mid[j].k - mid[i].k) / Math.max(1e-9, len(plus(mid[j].p, mid[i].p, -1)));
  const first = mid[0],
    last = mid[mid.length - 1];
  const out = hermite(from, fromWay, first.p, norm(plus(mid[1].p, first.p, -1)), 600),
    into = hermite(last.p, norm(plus(last.p, mid[mid.length - 2].p, -1)), to, plus(scale(a, -Math.sin(u0)), b, Math.cos(u0)), 600);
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
    { w: near(there, PLANET_SWING_KM), at: (tt) => planetAt(planet, clock(tt)) },
  ]);
  return { kind: f.kind, planet, t0, t1, track, a, b, u0, rate, down };
}

/** The least a lander goes round Venus on its way down (radians). */
const MIN_ROUND = 0.6;
/** The share of its way down at which it starts to fall from its orbit (its capsule off its craft). */
export const FALL_FROM = 0.4;

/** The point `u` radians round from `a` towards `b`, `r` km from the centre. */
const onOrbit = (a: Vec3, b: Vec3, u: number, r: number): number[] => plus(scale(a, r * Math.cos(u)), b, r * Math.sin(u));

/** Where the craft is at `t` once it has reached its planet (km from the planet's centre): on its orbit; a lander, on
 *  its way down, then in its field, turning with the planet (`clock`). */
export function planetOrbitAt(tr: PlanetTransfer, t: number, clock: (t: number) => number): number[] {
  const { r, orbitKm } = PLANET_ORBIT[tr.kind];
  if (!tr.down) return onOrbit(tr.a, tr.b, tr.u0 + tr.rate * (t - tr.t1), orbitKm);
  if (t >= tr.down.at) return scale(applyFrame(bodyFrame(tr.planet, clock(t)), tr.down.site, true), r);
  const s = Math.max(0, (t - tr.t1) / Math.max(1, tr.down.at - tr.t1));
  return onOrbit(tr.a, tr.b, tr.u0 + tr.down.round * (1 - (1 - s) ** 2), orbitKm - (orbitKm - r) * smooth((s - FALL_FROM) / (1 - FALL_FROM)));
}

/** Where the craft is at `t` once it has climbed (km from the sun): on its cruise, or at its planet (planetOrbitAt). */
export function planetProbeAt(tr: PlanetTransfer, t: number, clock: (t: number) => number): number[] {
  if (t >= tr.t1) return plus(planetAt(tr.planet, clock(t)), planetOrbitAt(tr, t, clock));
  return trackAt(tr.track, t, [earthAt(clock(t)), planetAt(tr.planet, clock(t))]);
}

/** The cruise as the space view draws it at `now` (server ms), with the Earth at `earth` then (km from the sun):
 *  where the craft is, and its path through it, flown and ahead. */
export function cruiseView(tr: PlanetTransfer, now: number, earth: Vec3, clock: (t: number) => number): { at: number[]; flown: number[][]; ahead: number[][] } {
  const v = trackPath(tr.track, now, [earth, planetAt(tr.planet, clock(now))]);
  return { at: planetProbeAt(tr, now, clock), ...v };
}

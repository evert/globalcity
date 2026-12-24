// The way to another planet (missions.ts: the Mars and Venus probes, the ships with Venus landers), for the space view: the climb
// from its city's spaceport into a parking orbit (orbits.ts, as the other flights), then the cruise. Each goes round
// and round its planet in a near-polar orbit of its own (orbitTurn: each flight's plane its own), there to stay. The
// research probes go to every other body the same way, a planet's moon as the planet. The Moon is too near for a way
// round the sun: its probe flies as the landers do (route.ts), and stays in lunar orbit.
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
import { applyFrame, BODY, bodyAt, bodyFrame } from './solar.ts';
import {
  isPlanetKind,
  planetOf,
  RESEARCH_BODIES,
  type FlightInfo,
  type MissionKind,
  type MissionPlanet,
  type PlanetKind,
  type ResearchBody,
  type ResearchProbe,
} from './missions.ts';
import { FLIGHT_BURN_H, FLIGHT_H, LUNAR_ORBIT_KM, MOON_R_KM } from './lunar.ts';
import { crossing, planRoute, type OrbitEnd, type Route, type RouteStretch } from './route.ts';
import { climbEnd, orbitAt, type OrbitPlan } from './orbits.ts';
import { makeTrack, trackAt, trackPath, type Track } from './flightplan.ts';

type Vec3 = readonly number[];

/** Each body's gravity (km³/s²), for a research probe's period round it. */
const RESEARCH_MU: Record<ResearchBody, number> = {
  mercury: 22_032,
  moon: 4_902.8,
  phobos: 0.000711,
  deimos: 0.0000985,
  jupiter: 126_686_534,
  io: 5_959.9,
  europa: 3_202.7,
  ganymede: 9_887.8,
  callisto: 7_179.3,
  saturn: 37_931_187,
  enceladus: 7.2,
  tethys: 41.2,
  dione: 73.1,
  rhea: 153.9,
  titan: 8_978.1,
  iapetus: 120.5,
  uranus: 5_793_939,
  titania: 228.2,
  oberon: 192.4,
  neptune: 6_836_529,
  triton: 1_427.6,
};
/** How far out a research probe's orbit is, in the body's radii: as the Mars probe's; Saturn's outside its rings. */
const researchOrbit = (id: ResearchBody): number => (id === 'moon' ? LUNAR_ORBIT_KM : BODY[id].r * (id === 'saturn' ? 2.6 : 1.45));
const researchOrbits = Object.fromEntries(
  RESEARCH_BODIES.map((id) => [`${id}probe`, { mu: RESEARCH_MU[id], r: id === 'moon' ? MOON_R_KM : BODY[id].r, orbitKm: researchOrbit(id) }]),
) as Record<ResearchProbe, { mu: number; r: number; orbitKm: number }>;

/** Each mission's planet: its gravity (km³/s²), its size (km) and the orbit round it, from its centre (km): the Mars
 *  probe's ~1,500 km up, as the mapping orbiters'; the Venus probe's as far out for its size; the landers' ship
 *  closer in. */
export const PLANET_ORBIT: Readonly<Record<PlanetKind, { mu: number; r: number; orbitKm: number }>> = {
  mars: { mu: 42_828, r: 3_396, orbitKm: 4_900 },
  marsrover: { mu: 42_828, r: 3_396, orbitKm: 4_200 },
  marscargo: { mu: 42_828, r: 3_396, orbitKm: 4_000 },
  marscrew: { mu: 42_828, r: 3_396, orbitKm: 4_000 },
  venusprobe: { mu: 324_859, r: 6_051.8, orbitKm: 8_700 },
  venus: { mu: 324_859, r: 6_051.8, orbitKm: 7_600 },
  ...researchOrbits,
};
/** The cruise swings out of the Earth's parking orbit onto its arc round the sun over this far (km, past the Moon),
 *  and off its arc into its orbit round the planet over this far. */
const EARTH_SWING_KM = 500_000,
  PLANET_SWING_KM = 200_000;
/** Near each world the way moves with it: all of the way within the swing, less and less out to this far (km). */
const CARRY_KM = 5_000_000;
/** ...further by a big planet (its swing starts further out too) and by a moon on a wide orbit, which moves far. */
const swingKm = (k: PlanetKind): number => Math.max(PLANET_SWING_KM, isResearch(k) ? 20 * PLANET_ORBIT[k].orbitKm : 0);
const carryKm = (k: PlanetKind): number => Math.max(CARRY_KM, 2.5 * swingKm(k), 8 * (BODY[planetOf(k)].orbit?.a ?? 0));
const isResearch = (k: PlanetKind): k is ResearchProbe => Object.hasOwn(researchOrbits, k);

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): number[] => scale(a, 1 / (len(a) || 1));

/** The Earth and a planet at sky time `ms` (km from the sun). */
export const earthAt = (ms: number): number[] => bodyAt('earth', ms);
export const planetAt = (k: MissionPlanet, ms: number): number[] => bodyAt(k, ms);

/** A flight to a planet. */
export type PlanetFlight = Pick<FlightInfo, 'from' | 'to' | 'launchAt' | 'arriveAt' | 'leaveAt' | 'endAt' | 'ownerId'> & { kind: PlanetKind };

const MAX_TILT = (10 * Math.PI) / 180;
/** What picks a flight's orbit: its mayor and launch time, which a Venus lander on its way down shares with its ship
 *  (venusdrop.ts withDrops gives it an id of its own). */
export const orbitSeed = (f: Pick<PlanetFlight, 'ownerId' | 'launchAt'>): string => `${f.ownerId}:${f.launchAt}`;
/** Each flight's orbit round its planet, from `seed` (orbitSeed), the same on the server, every page and in tests: how
 *  far its plane is turned round the pole from the sun's direction at arrival (radians, 0..2π), and how far it is
 *  tipped off the poles (radians, ±MAX_TILT), so craft at one planet don't all share a track. */
export function orbitTurn(seed: string): { turn: number; tilt: number } {
  // (FNV-1a, mixed at the end, twice: two numbers 0..1)
  const hash = (salt: string): number => {
    let h = 0x811c9dc5;
    for (const c of salt + seed) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  return { turn: hash('turn:') * 2 * Math.PI, tilt: (hash('tilt:') * 2 - 1) * MAX_TILT };
}
export const toPlanet = <F extends { kind: MissionKind }>(f: F): f is F & { kind: PlanetKind } => isPlanetKind(f.kind);

/** When flight `f`'s cruise starts: its climb done (server ms). (The Moon probe's way is one plan from liftoff.) */
export const cruiseStart = (f: Pick<PlanetFlight, 'kind' | 'launchAt' | 'arriveAt'>): number => (f.kind === 'moonprobe' ? f.launchAt : climbEnd(f));

/** A flight's way to a planet, worked out once (planetTransfer). */
export interface PlanetTransfer {
  kind: PlanetKind;
  planet: MissionPlanet;
  /** the cruise's start and end (server ms) */
  t0: number;
  t1: number;
  /** the cruise (km from the sun), moving with the Earth near its start and with the planet near its end */
  track: Track;
  /** to the Moon: its way there from liftoff, round the Earth (route.ts), its `track` empty */
  lunar?: Route;
  /** its orbit round the planet, from `a` towards `b`: where round it arrives (radians from a) and how fast it goes
   *  round (rad/ms): `b` near the pole, `a` across it (orbitTurn) */
  a: number[];
  b: number[];
  u0: number;
  rate: number;
}

/** Flight `f`'s way to its planet, from the parking orbit `plan` (orbitPlan). */
export function planetTransfer(f: PlanetFlight, plan: OrbitPlan, clock: (t: number) => number): PlanetTransfer {
  if (f.kind === 'moonprobe') return moonTransfer(f, plan, clock);
  const t0 = cruiseStart(f),
    t1 = f.arriveAt;
  const planet = planetOf(f.kind),
    { mu, orbitKm } = PLANET_ORBIT[f.kind];
  // out of the parking orbit, the way it goes there
  const park = orbitAt(f, plan, t0).pos,
    out = { p: park, way: norm(plus(park, orbitAt(f, plan, t0 - (t0 - f.launchAt) * 0.01).pos, -1)), pole: plan.P };
  // near the planet's poles: the plane through the pole and the sun at arrival, turned round the pole and tipped off
  // it by the flight's own amounts (orbitTurn)
  const pole = applyFrame(bodyFrame(planet, clock(t1)), [0, 1, 0], true),
    sunward = scale(planetAt(planet, clock(t1)), -1),
    s0 = norm(plus(sunward, pole, -dot(sunward, pole))),
    { turn, tilt } = orbitTurn(orbitSeed(f));
  const a = plus(scale(s0, Math.cos(turn)), cross(pole, s0), Math.sin(turn)),
    b = plus(scale(pole, Math.cos(tilt)), cross(a, pole), Math.sin(tilt));
  const rate = 1 / (Math.sqrt(orbitKm ** 3 / mu) * 1000);
  // into that orbit where it goes the way the arc comes in, as near as it can
  let u0 = 0;
  const into = (way: number[]): OrbitEnd => {
    u0 = Math.atan2(-dot(way, a), dot(way, b));
    return { p: onOrbit(a, b, u0, orbitKm), way: plus(scale(a, -Math.sin(u0)), b, Math.cos(u0)), pole: cross(a, b) };
  };
  const ends = { out, into, swing: [EARTH_SWING_KM, swingKm(f.kind)], carry: [CARRY_KM, carryKm(f.kind)] } as const,
    { track } = crossing('earth', planet, t0, t1, null, null, ends, clock);
  return { kind: f.kind, planet, t0, t1, track, a, b, u0, rate };
}

/** The Moon probe's way: a lander's, from liftoff to lunar orbit, where it then stays. */
function moonTransfer(f: PlanetFlight, plan: OrbitPlan, clock: (t: number) => number): PlanetTransfer {
  const pad = norm(orbitAt(f, plan, f.launchAt).pos),
    lunar = planRoute(f, { clock, spot: () => pad });
  const { mu, orbitKm } = PLANET_ORBIT.moonprobe;
  const rate = 1 / (Math.sqrt(orbitKm ** 3 / mu) * 1000),
    a = norm(lunar.joins.p);
  return { kind: f.kind, planet: 'moon', t0: f.launchAt, t1: f.arriveAt, track: makeTrack([], [], []), lunar, a, b: cross(lunar.joins.pole, a), u0: 0, rate };
}
/** When the Moon probe's burn for the Moon, on way `r`, is over (server ms). */
const moonBurnEnd = ({ when }: Route): number => when.leaves + ((when.gets - when.leaves) * FLIGHT_BURN_H.burn) / (FLIGHT_H.loi - FLIGHT_H.tli);
/** The Moon probe is still under its rocket at `t` (round the Earth, till its burn for the Moon is over), and whether
 *  that is burning; null once it is on its own (and for a flight to anywhere else). */
export function moonRocket(tr: PlanetTransfer, t: number): { burning: boolean } | null {
  if (!tr.lunar || t >= moonBurnEnd(tr.lunar)) return null;
  return { burning: t >= tr.lunar.when.leaves || tr.lunar.at(t).burning };
}

/** When flight `tr`'s rocket lets its craft go (server ms): its stages fall away from then. Out of its parking orbit;
 *  the Moon probe's after its burn for the Moon. */
export const stagesFrom = (tr: PlanetTransfer): number => (tr.lunar ? moonBurnEnd(tr.lunar) : tr.t0);

/** The point `u` radians round from `a` towards `b`, `r` km from the centre. */
const onOrbit = (a: Vec3, b: Vec3, u: number, r: number): number[] => plus(scale(a, r * Math.cos(u)), b, r * Math.sin(u));

/** Where the craft is at `t` once it has reached its planet (km from the planet's centre): on its orbit. */
export const planetOrbitAt = (tr: PlanetTransfer, t: number): number[] => onOrbit(tr.a, tr.b, tr.u0 + tr.rate * (t - tr.t1), PLANET_ORBIT[tr.kind].orbitKm);

/** Where the craft is at `t` once it has climbed (km from the sun): on its cruise, or at its planet (planetOrbitAt). */
export function planetProbeAt(tr: PlanetTransfer, t: number, clock: (t: number) => number): number[] {
  if (t >= tr.t1) return plus(planetAt(tr.planet, clock(t)), planetOrbitAt(tr, t));
  if (tr.lunar) return plus(earthAt(clock(t)), tr.lunar.at(t).p);
  return trackAt(tr.track, t, [earthAt(clock(t)), planetAt(tr.planet, clock(t))]);
}

/** The cruise as the space view draws it at `now` (server ms), with the Earth at `earth` then (km from the sun):
 *  where the craft is, and its path through it, flown and ahead. */
export function cruiseView(tr: PlanetTransfer, now: number, earth: Vec3, clock: (t: number) => number): { at: number[]; flown: number[][]; ahead: number[][] } {
  if (tr.lunar) return moonView(tr.lunar, now, earth);
  const v = trackPath(tr.track, now, [earth, planetAt(tr.planet, clock(now))]);
  return { at: planetProbeAt(tr, now, clock), ...v };
}
/** cruiseView of the Moon probe: the last of its parking orbit still ahead, then the coast. */
function moonView(r: Route, now: number, earth: Vec3): { at: number[]; flown: number[][]; ahead: number[][] } {
  const W = (p: Vec3): number[] => plus(earth, p),
    coast = (part: readonly RouteStretch[]): number[][] => part.filter((s) => s.leg === 'cross').flatMap((s) => s.pts.map(W));
  const at = W(r.at(now).p),
    v = r.path(now);
  if (now >= r.when.leaves) return { at, flown: coast(v.flown), ahead: coast(v.ahead) };
  const N = 96;
  const park = Array.from({ length: N }, (_, i) => W(r.at(now + ((r.when.leaves - now) * (i + 1)) / (N + 1)).p));
  return { at, flown: [], ahead: [at, ...park, ...coast(v.ahead)] };
}

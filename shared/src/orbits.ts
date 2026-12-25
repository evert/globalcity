// The flights in Earth orbit (missions.ts: the probe, the satellites, crewed orbit), where they are, for the space
// view: the climb from the city's spaceport into its orbit (for the communications satellite, on up the transfer
// orbit to the geostationary ring), round and round there, and for crew the way down again: the burn out of orbit,
// the fire of re-entry, the parachutes and the splashdown at the spot splash.ts picked. A flight home from the Moon
// comes down the same way (entryAt). What flies to a planet climbs to its parking orbit here too; its cruise is
// planetflight.ts's.
//
// Everything is in an Earth-centred frame that doesn't turn with the Earth (km), whose axes the caller gives: the
// Earth's pole, the spaceport where it was at liftoff and the splashdown spot where it will be at splashdown. Times
// are the server's (ms epoch), each step of the flight already at the server's pace; the orbits themselves go round
// at their real periods.
import { climbAt, climbMs } from './liftoff.ts';
import { EARTH_KM } from './lunar.ts';
import { asteroidOut } from './asteroid.ts';
import { haloAt, sunProbeOut } from './sunwatch.ts';
import { flightMsAt, isPlanetKind, MISSIONS, type FlightInfo, type MissionKind, type PlanetKind } from './missions.ts';

export type Vec3 = readonly number[];

/** The Earth's gravity (km³/s²), for the periods. */
export const EARTH_MU = 398_600;
/** Each orbit's inclination (degrees): the probe as Sputnik's, the weather satellite polar (sun-synchronous), crew
 *  as the space station's, the communications satellite on the equator (it climbs in a tilted orbit, as steep as its
 *  spaceport is far from the equator, and levels out on the way up). A spaceport further from the equator than this
 *  launches as steep as it must. (What flies to another world and isn't here: as the Mars probe.) */
export const ORBIT_INC: Partial<Record<MissionKind, number>> = {
  probe: 65,
  weather: 98.7,
  crewed: 51.6,
  comms: 0,
  mars: 28.5,
  marsrover: 28.5,
  venusprobe: 51.6,
  venus: 51.6,
  sunprobe: 28.5,
  asteroid: 28.5,
};
/** How far round the Earth the climb goes, its pull and the speed it gains bending it over (radians, ~2,200 km). */
export const CLIMB_RAD = 0.35;
/** The communications satellite and what flies to a planet climb to a parking orbit this high (km) before the transfer. */
export const PARK_ALT_KM = 300;
/** The climb's share of the time of a flight to a planet: ten minutes at the real pace, as the other climbs (the rest, the
 *  cruise: planetflight.ts). */
export const planetClimb = (k: PlanetKind, launchAt: number): number => (10 * 60_000) / flightMsAt(k, launchAt);
/** The climb's share of the communications satellite's way up (the rest: the transfer, half an ellipse). */
const COMMS_CLIMB = 10 / (10 + 5.3 * 60);
/** When flight `f`'s climb ends (server ms): it is in orbit, or in its parking orbit. */
export function climbEnd(f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt'>): number {
  const share =
    f.kind === 'comms'
      ? COMMS_CLIMB
      : isPlanetKind(f.kind)
        ? planetClimb(f.kind, f.launchAt)
        : f.kind === 'sunprobe'
          ? (10 * 60_000) / MISSIONS.sunprobe.flightMs
          : f.kind === 'asteroid'
            ? Math.min(0.5, 60_000 / Math.max(1, f.arriveAt - f.launchAt)) // (a minute, as the live game's others, however long its flight: asteroid.ts asteroidTrip)
            : 1;
  return f.launchAt + climbMs(f.arriveAt - f.launchAt, share);
}
/** How far round the Earth the way down goes, the burn out of orbit to the splashdown (radians, ~5,500 km). */
export const ENTRY_RAD = 0.85;

/** The way down, by its share s (0..1): the burn out of orbit, the coast down to the top of the air, the fire of
 *  re-entry, then the parachutes, open from CHUTES_AT, all the way down to the sea. */
export const ENTRY_STEPS = { burn: 0.06, air: 0.14, fire: 0.62, chutes: 0.66 } as const;
/** Heights (km) on the way down: the top of the air, where the fire is over, the parachutes open. */
const AIR_KM = 120,
  COOL_KM = 30,
  CHUTE_KM = 8;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: Vec3): number[] => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
/** `v` turned by `a` radians round the unit axis `k`. */
const turn = (v: Vec3, k: Vec3, a: number): number[] => plus(plus(scale(v, Math.cos(a)), cross(k, v), Math.sin(a)), k, dot(k, v) * (1 - Math.cos(a)));
/** Unit vectors a share `t` of the way from `a` to `b` along the great circle. */
export function slerp3(a: Vec3, b: Vec3, t: number): number[] {
  const c = Math.max(-1, Math.min(1, dot(a, b))),
    w = Math.acos(c);
  if (w < 1e-6) return [...b];
  if (Math.PI - w < 1e-4) return norm(plus(scale(a, 1 - t), b, t)); // (opposite: no one way; doesn't happen)
  const s = Math.sin(w);
  return plus(scale(a, Math.sin((1 - t) * w) / s), b, Math.sin(t * w) / s);
}
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
/** The angle `a` brought into [0, 2π). */
const wrap2pi = (a: number): number => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
/** The angle `a` brought into [-π, π). */
const wrapPi = (a: number): number => wrap2pi(a + Math.PI) - Math.PI;

/** A circular orbit's period (ms) at `r` km from the Earth's centre. */
export const periodMs = (r: number): number => 2 * Math.PI * Math.sqrt(r ** 3 / EARTH_MU) * 1000;

/** A flight's orbit, worked out once: its plane (the ascending node N, east of it E, the pole P, its inclination),
 *  where round it the spaceport was at liftoff, where it gets to at arrival, and how fast it goes round there. */
export interface OrbitPlan {
  N: number[];
  E: number[];
  P: number[];
  inc: number;
  /** the spaceport's angle round the plane (from N) at liftoff */
  uPad: number;
  /** where it is round its orbit at arrival, and how fast it goes round (rad/ms) */
  uArrive: number;
  /** the communications satellite's catch-up on its transfer (radians): from where half an ellipse would take it to
   *  over its city's longitude (0 for the rest) */
  phase: number;
  rate: number;
  /** its orbit's radius (km from the Earth's centre) */
  r: number;
  /** where it comes down (unit, at splashdown), for crew */
  splash: number[] | null;
  /** where it meets the asteroid (km from the Earth's centre), for a rocket to one (asteroid.ts) */
  meet?: number[];
}

/** The point at angle `u` round a plane (N, E, P, inc), `r` km out. */
const onPlane = (p: Pick<OrbitPlan, 'N' | 'E' | 'P'>, inc: number, u: number, r: number): number[] =>
  scale(plus(scale(p.N, Math.cos(u)), plus(scale(p.E, Math.cos(inc)), p.P, Math.sin(inc)), Math.sin(u)), r);

/** The plane of inclination `inc` (radians; as steep as it must be) through `pad`, going north over it (or south). */
function planeThrough(pad: Vec3, P: Vec3, inc: number, north: boolean): { N: number[]; E: number[]; inc: number; uPad: number } {
  const lat = Math.asin(Math.max(-1, Math.min(1, dot(pad, P))));
  // (an orbit can't be less steep than its spaceport's latitude: retrograde ones mirrored)
  if (Math.sin(inc) < Math.abs(Math.sin(lat))) inc = inc > Math.PI / 2 ? Math.PI - Math.abs(lat) : Math.abs(lat);
  const s = Math.sin(inc) < 1e-9 ? 0 : Math.max(-1, Math.min(1, Math.sin(lat) / Math.sin(inc)));
  const u = north ? Math.asin(s) : Math.PI - Math.asin(s);
  // the pad's way round the equator from N
  const along = Math.atan2(Math.cos(inc) * Math.sin(u), Math.cos(u));
  let eq = plus(pad, P, -dot(pad, P));
  if (Math.hypot(eq[0], eq[1], eq[2]) < 1e-9) eq = norm(cross(P, Math.abs(P[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])); // (at a pole)
  const N = norm(turn(norm(eq), P, -along));
  return { N, E: cross(P, N), inc, uPad: u };
}

/** A seed's two picks: north or south over the spaceport, and a share for where a seeded orbit starts. */
const seedOf = (id: string): number => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Flight `f`'s orbit. `P`: the Earth's pole; `pad`: the city's spaceport at liftoff (unit), or null when unknown
 * (then a plane from the flight's id, the climb starting under its start); `splash`: where crew come down (unit, at
 * splashdown), null for none. A crewed orbit goes round in the plane through its spaceport and its splashdown spot,
 * as many times as its stay lasts, so that the way down ends there. `over`: for the communications satellite, its city
 * where it will be at arrival and an hour later (unit): its place in the geostationary ring is over the city's
 * longitude, going round as the Earth turns, there to stay.
 */
export function orbitPlan(
  f: Pick<FlightInfo, 'id' | 'kind' | 'launchAt' | 'arriveAt' | 'leaveAt'>,
  P: Vec3,
  pad: Vec3 | null,
  splash: Vec3 | null = null,
  over: { at: Vec3; hourLater: Vec3 } | null = null,
): OrbitPlan {
  const def = MISSIONS[f.kind];
  const seed = seedOf(f.id);
  const r = EARTH_KM + (isPlanetKind(f.kind) || f.kind === 'sunprobe' || f.kind === 'asteroid' ? PARK_ALT_KM : def.altKm);
  let inc = ((ORBIT_INC[f.kind] ?? (isPlanetKind(f.kind) ? 28.5 : 0)) * Math.PI) / 180;
  const north = seed % 2 === 0;
  if (!pad) {
    // no spaceport known: a plane by the flight's id, at its own inclination, the climb from under its start
    const node = ((seed % 3600) / 3600) * 2 * Math.PI;
    const N = [Math.sin(node), 0, Math.cos(node)];
    const base = { N: norm(plus(N, P, -dot(N, P))), P: [...P] };
    const E = cross(base.P, base.N);
    const i0 = f.kind === 'comms' ? 0.5 : inc;
    pad = norm(onPlane({ ...base, E }, i0, (((seed >>> 12) % 3600) / 3600) * 2 * Math.PI, 1));
  }
  let plane = planeThrough(pad, P, f.kind === 'comms' ? 0 : inc, north);
  const uUp = plane.uPad + CLIMB_RAD;
  let uArrive = f.kind === 'comms' ? uUp + Math.PI : uUp;
  let rate = (2 * Math.PI) / periodMs(r);
  let target: number[] | null = null;
  if (f.kind === 'crewed' && f.leaveAt !== null) {
    // through the spaceport and the splashdown spot, going east; round as many times as the stay lasts, near enough
    // its real period, to come down there
    if (splash) {
      const n = cross(pad, splash);
      if (Math.hypot(n[0], n[1], n[2]) > 0.05) {
        const k = norm(dot(n, P) < 0 ? scale(n, -1) : n);
        inc = Math.acos(Math.max(-1, Math.min(1, dot(k, P))));
        const N = norm(cross(P, k));
        const E = cross(P, N);
        const Q = plus(scale(E, Math.cos(inc)), P, Math.sin(inc));
        plane = { N, E, inc, uPad: Math.atan2(dot(pad, Q), dot(pad, N)) };
        uArrive = plane.uPad + CLIMB_RAD;
      }
      target = [...splash];
    }
    const Q = plus(scale(plane.E, Math.cos(plane.inc)), P, Math.sin(plane.inc));
    const uEnd = target ? Math.atan2(dot(target, Q), dot(target, plane.N)) : uArrive + rate * (f.leaveAt - f.arriveAt) + ENTRY_RAD;
    const stay = Math.max(1, f.leaveAt - f.arriveAt);
    const D = wrap2pi(uEnd - ENTRY_RAD - uArrive);
    const turns = Math.max(0, Math.round((rate * stay - D) / (2 * Math.PI)));
    rate = (D + 2 * Math.PI * turns) / stay;
  }
  let phase = 0;
  if (f.kind === 'comms') {
    // over the city: on the equator at its longitude (the transfer catching up or holding back on the way)
    if (over) {
      const u = Math.atan2(dot(over.at, plane.E), dot(over.at, plane.N));
      phase = wrapPi(u - uArrive);
      uArrive = u;
      // and going round exactly as the Earth turns, to stay there for good (not near enough its period: a drift)
      rate = wrapPi(Math.atan2(dot(over.hourLater, plane.E), dot(over.hourLater, plane.N)) - u) / 3_600_000;
    }
    uArrive = wrap2pi(uArrive);
  }
  return { N: plane.N, E: plane.E, P: [...P], inc: plane.inc, uPad: plane.uPad, uArrive, phase, rate, r, splash: target };
}

/** What a flight in Earth orbit is doing: climbing, on the transfer up (the communications satellite), round its
 *  orbit, or on its way down. */
export type OrbitStep = 'climb' | 'transfer' | 'orbit' | 'down' | 'over';

/** Where a flight is at `t` (km from the Earth's centre), what it is doing, and whether its engine burns; on the way
 *  down also how hot (`fire`, 0..1) and how far its parachutes are open (`chutes`, 0..1). */
export interface OrbitState {
  pos: number[];
  step: OrbitStep;
  burning: boolean;
  fire: number;
  chutes: number;
}

/** The way down at share `s` (0..1): from `from` (km from the Earth's centre, in orbit) to the sea at `to` (unit),
 *  along the great circle between them; burning at first, then on fire, then under parachutes. */
export function entryAt(from: Vec3, to: Vec3, s: number): Omit<OrbitState, 'step'> {
  const S = ENTRY_STEPS;
  s = clamp01(s);
  const r0 = Math.hypot(from[0], from[1], from[2]),
    alt0 = Math.max(AIR_KM, r0 - EARTH_KM);
  let alt: number;
  if (s < S.air) alt = alt0 + (AIR_KM - alt0) * smooth(s / S.air);
  else if (s < S.chutes) {
    // (dropping fastest in the thick of the fire, slowing as the air brakes it)
    const k = (s - S.air) / (S.chutes - S.air);
    alt = AIR_KM + (CHUTE_KM - AIR_KM) * (1 - (1 - k) ** 1.6);
  } else alt = CHUTE_KM * (1 - (s - S.chutes) / (1 - S.chutes));
  // round the Earth: fast at first, hardly moving under the parachutes
  const g = 1 - (1 - clamp01(s / S.chutes)) ** 2;
  const dir = slerp3(norm(from), to, g * 0.995 + 0.005 * clamp01((s - S.chutes) / (1 - S.chutes)));
  const fireK = s < S.air || s >= S.fire ? 0 : Math.sin((Math.PI * (s - S.air)) / (S.fire - S.air));
  // (still glowing a little down to COOL_KM)
  const fire = alt > COOL_KM || s < S.air ? Math.max(0, Math.min(1, fireK * 1.3)) : Math.min(fireK, 0.3);
  return {
    pos: scale(dir, EARTH_KM + Math.max(0, alt)),
    burning: s < S.burn,
    fire,
    chutes: s < S.chutes ? 0 : clamp01((s - S.chutes) / 0.04),
  };
}

/** The transfer up to the geostationary ring: half an ellipse from the parking orbit (perigee) to the ring (apogee),
 *  at the speeds Kepler gives (fast at the bottom, slow at the top): radius and angle from the perigee at share `k`
 *  (0..1) of its time. */
export function transferAt(rp: number, ra: number, k: number): { r: number; nu: number } {
  const a = (rp + ra) / 2,
    e = (ra - rp) / (ra + rp);
  const M = Math.PI * clamp01(k);
  // Kepler's equation, M = E - e sin E, by Newton's steps
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 20; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  return { r: a * (1 - e * Math.cos(E)), nu };
}

/** Flight `f` at `t` (server ms), on the orbit `plan` (orbitPlan). */
export function orbitAt(f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt' | 'leaveAt' | 'endAt'>, plan: OrbitPlan, t: number): OrbitState {
  const quiet = { burning: false, fire: 0, chutes: 0 };
  // the solar watch probe: out of its parking orbit to L1 and round its loop there (sunwatch.ts)
  if (f.kind === 'sunprobe' && t >= climbEnd(f)) {
    if (t >= f.arriveAt) return { pos: haloAt(t, f.arriveAt), step: 'orbit', ...quiet };
    const up = climbEnd(f),
      at = (u: number): number[] => onPlane(plan, plan.inc, plan.uPad + CLIMB_RAD + plan.rate * (u - up), plan.r);
    const from = at(up),
      way = norm(plus(at(up + 1000), from, -1));
    const k = (t - up) / Math.max(1, f.arriveAt - up);
    return { pos: sunProbeOut(from, way, up, f.arriveAt, t), step: 'transfer', burning: k < 0.01 || k > 0.99, fire: 0, chutes: 0 };
  }
  // a rocket to an asteroid: out of its parking orbit to where the two meet (asteroid.ts)
  if (f.kind === 'asteroid' && plan.meet && t >= climbEnd(f)) {
    const up = climbEnd(f),
      at = (u: number): number[] => onPlane(plan, plan.inc, plan.uPad + CLIMB_RAD + plan.rate * (u - up), plan.r);
    const from = at(up),
      k = (t - up) / Math.max(1, f.arriveAt - up);
    return { pos: asteroidOut(from, norm(plus(at(up + 1000), from, -1)), plan.meet, k), step: 'transfer', burning: k < 0.01, fire: 0, chutes: 0 };
  }
  if (t < f.arriveAt) {
    const up = climbEnd(f);
    // (to a planet: only its climb is round the Earth, its parking orbit reached at the end of it)
    if (f.kind !== 'comms' || t < up) {
      const { km, along } = climbAt(Math.max(0, t - f.launchAt), Math.max(1, up - f.launchAt), f.kind === 'comms' ? PARK_ALT_KM : plan.r - EARTH_KM);
      // (on the pad, counting down, till its ignition: its engines not lit yet)
      return { pos: onPlane(plan, plan.inc, plan.uPad + CLIMB_RAD * along, EARTH_KM + km), step: 'climb', burning: t >= f.launchAt, fire: 0, chutes: 0 };
    }
    // the transfer: its plane levels out to the equator on the way up; the burns at each end
    const kt = clamp01((t - up) / Math.max(1, f.arriveAt - up));
    const { r, nu } = transferAt(EARTH_KM + PARK_ALT_KM, plan.r, kt);
    const inc = plan.inc * (1 - smooth(nu / Math.PI));
    return {
      pos: onPlane(plan, inc, plan.uPad + CLIMB_RAD + nu + plan.phase * smooth(kt), r),
      step: 'transfer',
      burning: kt < 0.03 || kt > 0.97,
      fire: 0,
      chutes: 0,
    };
  }
  const inc = f.kind === 'comms' ? 0 : plan.inc;
  const round = (at: number): number[] => onPlane(plan, inc, plan.uArrive + plan.rate * (at - f.arriveAt), plan.r);
  if (f.leaveAt === null || t < f.leaveAt) return { pos: round(t), step: 'orbit', ...quiet };
  const down = descentOf(f, plan);
  if (!down || f.endAt === null || t >= f.endAt) return { pos: round(f.leaveAt), step: 'over', ...quiet };
  return { ...entryAt(down.from, down.to, (t - f.leaveAt) / (f.endAt - f.leaveAt)), step: 'down' };
}

/** A crewed flight's way down (entryAt): from where it leaves its orbit to where it splashes down (unit); null for
 *  one that doesn't come down. */
export function descentOf(f: Pick<FlightInfo, 'kind' | 'arriveAt' | 'leaveAt' | 'endAt'>, plan: OrbitPlan): { from: number[]; to: number[] } | null {
  if (f.leaveAt === null || f.endAt === null || f.endAt <= f.leaveAt) return null;
  const u = plan.uArrive + plan.rate * (f.leaveAt - f.arriveAt);
  return { from: onPlane(plan, plan.inc, u, plan.r), to: plan.splash ?? norm(onPlane(plan, plan.inc, u + ENTRY_RAD, 1)) };
}

/** Flight `f`'s path from `t0` to `t1` (server ms), `n` + 1 points (km from the Earth's centre), for a dashed line. */
export function flightPath(f: Parameters<typeof orbitAt>[0], plan: OrbitPlan, t0: number, t1: number, n: number): number[][] {
  return Array.from({ length: n + 1 }, (_, i) => orbitAt(f, plan, t0 + ((t1 - t0) * i) / n).pos);
}

/** Its orbit once there, whole, `n` + 1 points (km from the Earth's centre). */
export function orbitRing(f: Pick<FlightInfo, 'kind'>, plan: OrbitPlan, n: number): number[][] {
  if (f.kind === 'sunprobe' || f.kind === 'asteroid') return []; // (its parking orbit only for a moment: no ring to go to)
  const inc = f.kind === 'comms' ? 0 : plan.inc;
  return Array.from({ length: n + 1 }, (_, i) => onPlane(plan, inc, (2 * Math.PI * i) / n, plan.r));
}

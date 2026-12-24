// When a flight between any two places does what, and how fast: up off the ground into orbit, round it, across, round the
// other world, down to the ground there. route.ts has where that takes it. Between the Earth and the Moon it is the
// timeline of the lander's missions (lunar.ts, Apollo 11's); anywhere else, one worked out from how big the worlds are.
//
// Times are ms after liftoff.
import { ENTRY_H, EARTH_KM, FLIGHT_BURN_H, FLIGHT_H, LUNAR_ORBIT_KM, MOON_R_KM, PARKING_ORBIT_KM } from './lunar.ts';
import { coastHour, engineBurning, kmFromPad, kmRoundMoon, landerClimb, missionHours, missionTimeAt } from './lunar.ts';
import { climbAt } from './liftoff.ts';
import { ENTRY_RAD } from './orbits.ts';
import { bodyOf, homeward, onGround, type Trip } from './places.ts';
import { endsOf, moonRun } from './routetimes.ts';
import { BODY, type BodyId } from './solar.ts';

/** A body's size for flights (km from its middle to the ground): the Earth's, its mean, as the rest of the flight code has it. */
export const bodyKm = (id: BodyId): number => (id === 'earth' ? EARTH_KM : BODY[id].r);
/** How high a craft goes round a body before it leaves it, or once there (km up; the others: a fifth of its size). */
const PARK_KM: Partial<Record<BodyId, number>> = { moon: 111, mars: 400, venus: 400 };
export const parkKm = (id: BodyId): number => (id === 'earth' ? PARKING_ORBIT_KM - EARTH_KM : (PARK_KM[id] ?? Math.max(5, bodyKm(id) * 0.2)));
/** How high a flat map loses a craft, and has one coming down (km), and how far round its world one goes between there and
 *  its orbit (radians). */
const MAP_KM = 7,
  RISE_RAD = 0.35;
/** A capsule from the Moon goes this far round the Earth on its way down (radians, ~3,200 km: as far as it goes at the
 *  coast's speed, slowing in the air). */
const MOON_ENTRY_RAD = 0.5;

/** How far round its world a craft has gone (radians), and how high it is (km up). */
export interface Round {
  rad: number;
  km: number;
}
export interface Pace {
  /** in orbit, out of it, in the other's, out of that, there; `waits`: it stays in orbit there, for a place to land */
  up: number;
  leaves: number;
  gets: number;
  sinks: number;
  ends: number;
  waits: boolean;
  /** from its liftoff on, till it leaves; and from when it gets there on */
  out(t: number): Round;
  into(t: number): Round;
  /** the share of the time across by which it has gone share `s` of the way, from the end nearer what it goes round;
   *  absent: as a craft goes round an ellipse there (Kepler) */
  cross?: (s: number) => number;
  /** on its way down: as far round as this from the orbit's end (radians) */
  down: number;
  burning(t: number): boolean;
}
export type Timed = Trip & { launchAt: number; arriveAt: number };

export const paceOf = (f: Timed): Pace => (moonRun(f) || toLunarOrbit(f) ? moonPace(f) : plainPace(f));
/** (a probe goes there as the landers do, and stays) */
const toLunarOrbit = ({ from, to }: Trip): boolean => onGround(from) && from.on === 'earth' && !onGround(to) && to.round === 'moon';

/** Its pace round body `id` in orbit (radians a ms): near enough what its size makes it (90 minutes round the Earth). */
const orbitRate = (id: BodyId): number => (2 * Math.PI) / (90 * 60_000 * (1 + parkKm(id) / bodyKm(id)) ** 1.5);

/** The longest way across between `A` and `B` (ms): a small part of the time either moon goes round in, as its arc is for
 *  a moon that hardly moves meanwhile; what is left of the flight it waits in orbit where it is. */
function crossMost(A: BodyId, B: BodyId): number {
  const up = (id: BodyId): BodyId => BODY[id].parent ?? 'sun';
  if (A === B || !(up(A) === B || up(B) === A || (up(A) === up(B) && up(A) !== 'sun'))) return Infinity;
  const days = [A, B].map((id) => (BODY[id].kind === 'moon' ? (BODY[id].period ?? Infinity) : Infinity));
  return Math.min(...days) * 0.2 * 86_400_000;
}

function plainPace({ from, to, launchAt, arriveAt }: Timed): Pace {
  const A = bodyOf(from),
    B = bodyOf(to),
    ends = Math.max(1, arriveAt - launchAt),
    { map, up, down, mapDown } = endsOf(from, to, ends),
    gets = ends - down,
    // (to and from one world's own orbit: round it till it comes down)
    leaves = A === B ? gets : Math.max(up, gets - crossMost(A, B)),
    far = B === 'earth' ? ENTRY_RAD : RISE_RAD,
    burn = Math.min(60_000, (gets - leaves) * 0.03);
  const orbit = (id: BodyId, rad: number, t: number): Round => ({ rad: rad + orbitRate(id) * t, km: parkKm(id) });
  /** Share `u` of the way up from a flat map's sight into orbit: faster and faster, bending over. */
  const rise = (id: BodyId, u: number): Round => ({ rad: RISE_RAD * u * u, km: MAP_KM + (parkKm(id) - MAP_KM) * (1 - (1 - u) ** 2) * u ** 0.5 });
  return {
    up,
    leaves,
    gets,
    sinks: gets,
    ends,
    waits: !onGround(to),
    down: far,
    out: (t) => {
      if (!onGround(from)) return orbit(A, 0, t);
      // (off the Earth, as every rocket: liftoff.ts)
      if (A === 'earth' && t < up) {
        const c = climbAt(Math.max(0, t), up, parkKm(A));
        return { rad: RISE_RAD * c.along, km: c.km };
      }
      if (t <= map) return { rad: 0, km: MAP_KM * Math.max(0, t / map) ** 2 };
      return t < up ? rise(A, (t - map) / (up - map)) : orbit(A, RISE_RAD, t - up);
    },
    into: (t) => {
      if (!onGround(to)) return orbit(B, 0, t - gets);
      const left = ends - t - mapDown;
      if (left <= 0) return { rad: far, km: MAP_KM * Math.max(0, (ends - t) / mapDown) };
      const r = rise(B, Math.min(1, left / (down - mapDown)));
      return { rad: far - r.rad, km: r.km };
    },
    burning: (t) =>
      t >= 0 &&
      t < ends &&
      ((onGround(from) && t < up) ||
        (A !== B && ((t >= leaves && t < leaves + burn) || (t > gets - burn && t < gets))) ||
        (onGround(to) && B !== 'earth' && t >= gets)),
  };
}

/** Between the Earth and the Moon: the timeline of the lander's missions (a probe to lunar orbit: as far as that). */
function moonPace(f: Timed): Pace {
  const home = homeward(f),
    H = FLIGHT_H,
    span = Math.max(1, f.arriveAt - f.launchAt),
    m = { ...f };
  // (to lunar orbit alone: the lander's flight that gets there then)
  if (!onGround(f.to)) for (let i = 0; i < 12; i++) m.arriveAt += ((f.arriveAt - missionTimeAt(m, H.loi)) * H.land) / H.loi;
  const when = (h: number): number => missionTimeAt(m, h) - f.launchAt,
    hour = (t: number): number => missionHours(m, f.launchAt + t);
  // (the coast's pace, from the Earth's end)
  const cross = (s: number): number => (coastHour(s) - H.tli) / (H.loi - H.tli);
  /** Round the Moon at hour `h` of the way out. */
  const byMoon = (h: number): Round => ({
    rad: kmRoundMoon(h) / LUNAR_ORBIT_KM,
    km: (LUNAR_ORBIT_KM - MOON_R_KM) * (1 - Math.max(0, Math.min(1, (h - H.descent) / (H.land - H.descent)))),
  });
  if (home) {
    const all = byMoon(H.land).rad;
    return {
      up: when(H.land - H.descent),
      leaves: when(H.land - H.loi),
      gets: when(H.land - H.tli),
      sinks: when(H.land - H.tli),
      ends: span,
      waits: false,
      down: MOON_ENTRY_RAD,
      cross,
      out: (t) => {
        const r = byMoon(H.land - Math.max(0, hour(t)));
        return { rad: all - r.rad, km: r.km };
      },
      // (through the air: orbits.ts entryAt)
      into: (t) => ({ rad: (MOON_ENTRY_RAD * (hour(t) - H.land + H.tli)) / ENTRY_H, km: parkKm('earth') }),
      burning: (t) => t >= 0 && engineBurning(H.land - hour(t)) && hour(t) < H.land - H.tli,
    };
  }
  // (with no place to land yet it goes on round the Moon)
  const waits = !onGround(f.to) || !f.to.at,
    rate = (kmRoundMoon(H.descent) - kmRoundMoon(H.descent - 1)) / LUNAR_ORBIT_KM;
  return {
    up: when(FLIGHT_BURN_H.ascent),
    leaves: when(H.tli),
    gets: onGround(f.to) ? when(H.loi) : span,
    sinks: onGround(f.to) ? when(H.descent) : span,
    ends: span,
    waits,
    down: 0,
    cross,
    out: (t) => {
      const h = Math.max(0, hour(t));
      if (h >= FLIGHT_BURN_H.ascent) return { rad: kmFromPad(h) / PARKING_ORBIT_KM, km: parkKm('earth') };
      const c = landerClimb(t, m.arriveAt - m.launchAt);
      return { rad: (kmFromPad(FLIGHT_BURN_H.ascent) * c.along) / PARKING_ORBIT_KM, km: c.km };
    },
    into: (t) => {
      const h = hour(t);
      return waits && h > H.descent - 1 ? { rad: byMoon(H.descent - 1).rad + rate * (h - H.descent + 1), km: parkKm('moon') } : byMoon(h);
    },
    burning: (t) => {
      const h = hour(t);
      return t >= 0 && t < span && engineBurning(h) && !(waits && h >= H.descent);
    },
  };
}

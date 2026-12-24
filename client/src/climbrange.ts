// How far off the space view follows a rocket on its climb (docs/rockets.md): as close as the flat map had it when it
// left the map, back slowly as it bends over, and as far as it keeps from then on once in orbit.
import {
  hops,
  homeward,
  MARS_ENTRY_MS,
  homeFromMars,
  FLIGHT_BURN_H,
  FLIGHT_H,
  climbEnd,
  groundLegs,
  missionTimeAt,
  type FlightInfo,
  type GroundLeg,
} from '@globalcity/shared';

/** Flight `f`'s climb as the space view has it: the part of it the flat map showed before, and when it is in orbit. */
export function climbOf(f: FlightInfo): { leg: GroundLeg; end: number } | null {
  const leg = groundLegs(f).find((l) => l.way === 'up');
  if (!leg) return null;
  const end = hops(f)
    ? (f.launchAt + f.arriveAt) / 2
    : homeFromMars(f)
      ? leg.to + MARS_ENTRY_MS
      : f.kind !== 'lander'
        ? climbEnd(f)
        : missionTimeAt(f, homeward(f) ? FLIGHT_H.land - FLIGHT_H.descent : FLIGHT_BURN_H.ascent);
  return end > leg.to ? { leg, end } : null;
}
/** The distance at `now`, from `near` as it leaves the flat map to `far` in orbit; null before and after. */
export function climbRange(c: { leg: GroundLeg; end: number }, now: number, near: number, far: number): number | null {
  if (now >= c.end) return null;
  const s = Math.max(0, (now - c.leg.to) / (c.end - c.leg.to));
  return near * (far / near) ** (s * s * (3 - 2 * s));
}

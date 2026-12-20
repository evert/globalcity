// The solar watch probe (missions.ts 'sunprobe', docs/solar-storms.md): parked between the Sun and the Earth, as SOHO
// is at the first Lagrange point, it sees a flare's cloud leave the Sun, and its city hears of a storm at the flare
// (flares.ts stormHeard): 3 h ahead, and the flare's cone in the space view. A city without one hears 30 min ahead,
// and sees only the flash. Kept secret till its city has found the Sun in the space view (server launches.ts knows);
// once there it unlocks the ground station (tools.ts), its dish in the city.
//
// Its way, for the space view (orbits.ts orbitAt): the climb to a parking orbit as the other flights, then out along a
// smooth curve to L1, slowing as it gets there, then round a slow halo loop about it. Places are km from the Earth's
// centre (J2000 equator, as orbits.ts), at the server's time (the sky's own clock is within a moment of it).
import { heliocentric } from './sky.ts';

/** L1: this far from the Earth towards the Sun (km). */
export const L1_KM = 1_500_000;
/** Its halo loop about L1: this wide (km), once round in this long (ms: SOHO's is half a year). */
export const HALO_KM = 200_000;
export const HALO_MS = 178 * 86_400_000;

type Vec3 = readonly number[];
const norm = (a: Vec3): number[] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The way to the Sun from the Earth at `ms` (unit). */
export const sunward = (ms: number): number[] => norm(heliocentric('earth', ms).map((v) => -v));

/** Where the probe is at `ms` once there (km from the Earth's centre): on its halo loop about L1, at right angles to
 *  the Sun's way, starting where it arrived (`arriveAt`). */
export function haloAt(ms: number, arriveAt: number): number[] {
  const s = sunward(ms);
  const e = norm(cross(s, [0, 0, 1])),
    n = cross(e, s);
  const u = (2 * Math.PI * (ms - arriveAt)) / HALO_MS;
  // (it arrives at the loop's bottom edge, so the way out runs into it)
  const k = HALO_KM * Math.sin(u),
    j = HALO_KM * (1 - Math.cos(u));
  return [0, 1, 2].map((i) => s[i] * L1_KM + e[i] * k + n[i] * (j - HALO_KM));
}

/** Where it is at `ms` on its way out (km from the Earth's centre), from `from` (its parking orbit at `t0`, going
 *  `way`, unit) to the loop at `t1`: a cubic curve, fast out of the parking orbit, slowing as it gets there. */
export function sunProbeOut(from: Vec3, way: Vec3, t0: number, t1: number, ms: number): number[] {
  const to = haloAt(t1, t1),
    s = Math.max(0, Math.min(1, (ms - t0) / Math.max(1, t1 - t0)));
  // (time to place: quick at first, easing in at the end)
  const k = 1 - (1 - s) ** 2;
  const lead = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * 0.3;
  const c1 = [0, 1, 2].map((i) => from[i] + way[i] * lead),
    c2 = [0, 1, 2].map((i) => to[i] - sunward(t1)[i] * lead * 0.2);
  const b = [(1 - k) ** 3, 3 * (1 - k) ** 2 * k, 3 * (1 - k) * k * k, k ** 3];
  return [0, 1, 2].map((i) => b[0] * from[i] + b[1] * c1[i] + b[2] * c2[i] + b[3] * to[i]);
}

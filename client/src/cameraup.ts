// Which way is up for the camera following a flight to a planet (globe.ts). North, or the pole of its orbit round the
// planet once there: but what it looks along can pass right over either, and the one gives way to the other at once. So
// up is carried along as the camera goes round, and rolls back to where it should be slowly, never in a flip.

type Vec3 = readonly number[];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): number[] => a.map((v) => v / (Math.hypot(a[0], a[1], a[2]) || 1));
/** What of `a` is square to `k` (unit). */
const square = (a: Vec3, k: Vec3): number[] => a.map((v, i) => v - k[i] * dot(a, k));

/** It rolls no faster than this (radians a second), slower over the last of it (s), and takes this long to get going (s). */
const MOST = (6 * Math.PI) / 180,
  SETTLE_S = 3,
  START_S = 0.8;

export interface CameraUp {
  /** square to what the camera looks along */
  up: number[];
  /** how fast it rolls (radians a second) */
  roll: number;
}

/** Up, `dt` s after `was` (null: just now, so where it should be), for a camera out along `out` (unit) that should have
 *  `want` (unit) up. */
export function cameraUp(was: CameraUp | null, out: Vec3, want: Vec3, dt: number): CameraUp {
  const to = square(want, out),
    sure = Math.hypot(to[0], to[1], to[2]); // (0: looking right along it, so any way is up)
  const kept = was && square(was.up, out);
  if (!kept || Math.hypot(kept[0], kept[1], kept[2]) < 1e-3) return { up: sure > 1e-6 ? unit(to) : unit(square([0.3, 0.5, 0.8], out)), roll: 0 };
  const up = unit(kept),
    off = Math.atan2(dot(cross(up, to), out), dot(up, to));
  const goal = Math.max(-MOST, Math.min(MOST, off / SETTLE_S)) * Math.min(1, sure * 2);
  const roll = was.roll + (goal - was.roll) * (1 - Math.exp(-dt / START_S)),
    a = roll * dt,
    side = cross(out, up);
  return { up: up.map((v, i) => v * Math.cos(a) + side[i] * Math.sin(a)), roll };
}

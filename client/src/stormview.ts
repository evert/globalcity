// Where the space view looks at a solar storm from (docs/solar-storms.md): the Sun, seen over the shoulder of the
// world the storm hits. From that world itself the flare's cone, on the plane of the planets, would be edge-on: the
// camera stands behind it and a little above, so that it is in the foreground, below the Sun.
import { eclipticDir } from '@globalcity/shared';

/** How far out the camera is and how far above the planets' plane, in the world's distances from the Sun. */
const BEHIND = 2.2,
  ABOVE = 0.65;

/** The camera for a world at `pos` (km from the Sun): the way to it from the Sun (unit), and how far from the Sun. */
export function stormCam(pos: readonly number[]): { k: number[]; dist: number } {
  const north = eclipticDir(0, 90),
    r = Math.hypot(pos[0], pos[1], pos[2]);
  const at = pos.map((v, i) => v * BEHIND + north[i] * r * ABOVE);
  const dist = Math.hypot(at[0], at[1], at[2]);
  return { k: at.map((v) => v / dist), dist };
}

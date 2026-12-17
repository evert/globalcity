// Where the camera is as a Venus lander goes down (venusdrop.ts), by the ms since its ship let it go: beside the two of
// them to begin with, the way the lander goes to the right and the sky up; then with the lander, further off while it
// goes round the planet, closer as it meets the air, low enough there to look along the clouds. And the way there from
// where the player's own camera was: round the planet, never through it, turning as it goes. Everything in km from
// Venus' centre.
import { DROP, dropAt, type DropPath } from '@globalcity/shared';
import type { Cam } from './globe.ts';

type Vec3 = readonly number[];
const R = 6_051.8;
/** The camera's distance (km) at the ship, and from the capsule as its parachutes open. */
export const SHIP_KM = 430,
  CLOSE_KM = 210;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sum = (...l: (readonly [Vec3, number])[]): number[] => [0, 1, 2].map((i) => l.reduce((s, [v, k]) => s + v[i] * k, 0));
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): number[] => sum([a, 1 / (len(a) || 1)]);
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** From key to key ([ms, value]...), each eased. */
function along(keys: readonly (readonly [number, number])[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [a, b] = [keys[i - 1], keys[i]];
    if (t < b[0]) return a[1] + (b[1] - a[1]) * smooth((t - a[0]) / (b[0] - a[0]));
  }
  return keys[keys.length - 1][1];
}

/** The camera `t` ms after letting go. */
export function dropCam(p: DropPath, t: number): Cam {
  const at = dropAt(p, t),
    ship = dropAt(p, 0);
  const far = Math.log(Math.max(560, Math.min(1_900, p.far * R * 0.2)));
  const dist = Math.exp(
    along(
      [
        [300, Math.log(SHIP_KM)],
        [3_300, far],
        [DROP.slow - 300, Math.log(CLOSE_KM)],
      ],
      t,
    ),
  );
  const deg = Math.PI / 180,
    pitch =
      along(
        [
          [500, 27],
          [3_200, 24],
          [DROP.fire + 400, 8],
          [DROP.open, 5],
        ],
        t,
      ) * deg,
    yaw =
      along(
        [
          [0, -10],
          [3_000, -24],
          [DROP.slow, 0],
        ],
        t,
      ) * deg; // (a little from behind)
  const { up, along: on } = at,
    side = cross(on, up);
  const k = sum([side, Math.cos(pitch) * Math.cos(yaw)], [on, Math.cos(pitch) * Math.sin(yaw)], [up, Math.sin(pitch)]);
  // (from the ship over to the lander)
  const e = smooth((t - 250) / 1_100);
  return { target: e < 1 ? sum([ship.pos, 1 - e], [at.pos, e]) : at.pos, k, up, dist };
}

type Quat = readonly [number, number, number, number]; // x y z w
/** The turn with these columns. */
function quat(x: Vec3, y: Vec3, z: Vec3): Quat {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = 2 * Math.sqrt(t + 1);
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
function between(a: Quat, b: Quat, e: number): Quat {
  let c = a.reduce((s, v, i) => s + v * b[i], 0);
  const sign = c < 0 ? -1 : 1;
  c = Math.min(1, Math.abs(c));
  const w = Math.acos(c),
    [ka, kb] = w < 1e-4 ? [1 - e, e] : [Math.sin((1 - e) * w) / Math.sin(w), Math.sin(e * w) / Math.sin(w)];
  const q = a.map((v, i) => v * ka + b[i] * kb * sign),
    n = Math.hypot(...q);
  return q.map((v) => v / n) as unknown as Quat;
}
const yAxis = ([x, y, z, w]: Quat): number[] => [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)];
const zAxis = ([x, y, z, w]: Quat): number[] => [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];

/** Where a camera is, and how it is turned. */
export const eyeOf = (c: Cam): number[] => sum([c.target, 1], [unit(c.k), c.dist]);

/** The camera `e` (0 to 1) of the way from `a` to `b`: along the great circle between them, higher in between the
 *  further that is, turning evenly as seen from there (so what is level stays level). */
export function camBetween(a: Cam, b: Cam, e: number): Cam {
  if (e <= 0) return a;
  if (e >= 1) return b;
  const pa = eyeOf(a),
    pb = eyeOf(b),
    ua = unit(pa),
    ub = unit(pb);
  const w = Math.acos(Math.max(-1, Math.min(1, dot(ua, ub))));
  // (one right over the other, or right across: the way the second one looks)
  let way = sum([ub, 1], [ua, -dot(ua, ub)]);
  if (len(way) < 1e-5) way = sum([b.k, -1], [ua, dot(b.k, ua)]);
  if (len(way) < 1e-5) way = cross(ua, Math.abs(ua[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  way = unit(way);
  const side = cross(way, ua);
  const up = (u: number): number[] => sum([ua, Math.cos(u)], [way, Math.sin(u)]),
    on = (u: number): number[] => sum([way, Math.cos(u)], [ua, -Math.sin(u)]);
  // how each is turned, as seen from its own place on the circle
  const turned = (c: Cam, u: number): Quat => {
    const back = unit(c.k);
    let right = cross(c.up, back);
    if (len(right) < 1e-6) right = cross(way, back);
    right = unit(right);
    const top = cross(back, right),
      o = on(u),
      h = up(u);
    const seen = (v: Vec3): number[] => [dot(v, o), dot(v, h), dot(v, side)];
    return quat(seen(right), seen(top), seen(back));
  };
  const q = between(turned(a, 0), turned(b, w), e),
    u = w * e,
    o = on(u),
    h = up(u);
  const world = (v: Vec3): number[] => sum([o, v[0]], [h, v[1]], [side, v[2]]);
  const ha = Math.log(len(pa) - R),
    hb = Math.log(len(pb) - R),
    high = Math.exp(ha + (hb - ha) * e) + 0.22 * R * w * Math.sin(Math.PI * e) ** 2;
  const k = world(zAxis(q)),
    dist = a.dist + (b.dist - a.dist) * e;
  return { target: sum([h, R + high], [k, -dist]), k, up: world(yAxis(q)), dist };
}

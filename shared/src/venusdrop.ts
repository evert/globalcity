// A Venus lander's way down (docs/venus.md, "The way down"), a flight of its own as a Moon lander's is: let go by its
// ship in orbit, a burn that turns it out of the ship's way round, down to its spot in a curve, glowing as it meets the
// air, then under its parachutes; near the ground the flat map has it, sinking under its brake disc. Everything goes by
// its touchdown, which the server sets: every page works out the same from that, whenever it looks. (An hour for Venera,
// a quarter of a minute here.)
import type { FlightInfo } from './missions.ts';
import { LANDER_DROP, LANDER_FALL, LANDER_MINUTE_MS } from './venuslander.ts';

type Vec3 = readonly number[];
const R_KM = 6_051.8;

/** How long the flat map shows it come down (ms). */
export const DROP_FALL_MS = LANDER_FALL * LANDER_MINUTE_MS;
/** From letting go to touchdown (ms), and how long before that Land is pressed: for the camera to get to the ship. */
export const DROP_MS = 15_000;
export const DROP_LEAD_MS = LANDER_DROP * LANDER_MINUTE_MS - DROP_MS;
/** Its steps, ms from letting go: its engine burns and is off, the air takes hold, it's slow, under its parachutes, the
 *  flat map's turn. */
export const DROP = { burn: 500, coast: 2_200, fire: 5_000, slow: 7_600, open: 7_800, ground: DROP_MS - DROP_FALL_MS } as const;
/** How high (km): where the fire starts, where the parachutes open and where the flat map has it. */
const FIRE_KM = 130,
  OPEN_KM = 66,
  GROUND_KM = 10;
/** How far along the ship's way round it would go on before it has turned to its spot (radians, at most). */
const ON = 0.45;

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: Vec3): number[] => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** How far along its way round it has come, 0 to 1, `t` ms after letting go: gathering speed in the burn, then steady,
 *  then slowed by the air. */
export function dropRound(t: number): number {
  // (its speed goes up from the burn till `a`, stays till `b`, and is gone at `c`)
  const { burn: o, coast: a, slow: c } = DROP,
    b = DROP.fire + 300;
  const ramp = (x: number): number => (x * x * x * (2 - x)) / 2; // (the area under smooth(), from 0)
  const whole = (a - o) / 2 + (b - a) + (c - b) / 2;
  if (t <= o) return 0;
  if (t < a) return ((a - o) * ramp((t - o) / (a - o))) / whole;
  if (t < b) return ((a - o) / 2 + (t - a)) / whole;
  if (t < c) return 1 - ((c - b) * ramp((c - t) / (c - b))) / whole;
  return 1;
}
/** How high it is (km) `t` ms after letting go at `from` km. */
export function dropHeight(t: number, from: number): number {
  const { burn, fire, open, ground } = DROP;
  if (t <= burn) return from;
  if (t < fire) {
    const k = (t - burn) / (fire - burn);
    return from + (FIRE_KM - from) * (0.3 * k * k + 0.7 * smooth(k));
  }
  if (t < open) return FIRE_KM + (OPEN_KM - FIRE_KM) * (1 - (1 - (t - fire) / (open - fire)) ** 1.6);
  return OPEN_KM + (GROUND_KM - OPEN_KM) * Math.min(1, (t - open) / (ground - open));
}
/** How it glows in the air, 0 to 1. */
export const dropFire = (t: number): number => smooth((t - DROP.fire) / 900) * (1 - smooth((t - (DROP.slow - 900)) / 900));

/** The way from a ship to a spot, worked out once. */
export interface DropPath {
  /** the directions (unit) it starts in, would go on to, and comes down in */
  a: number[];
  on: number[];
  b: number[];
  /** how high the ship is (km) */
  from: number;
  /** the pole it goes round (unit) */
  pole: number[];
}
/** `ship`: where it is, km from the planet's centre; `way`: the way it flies; `spot`: the spot's direction (unit), in the
 *  same axes; `r`: the planet's radius (km; a Mars rover's comes down the same way, marsentry.ts). */
export function dropPath(ship: Vec3, way: Vec3, spot: Vec3, r = R_KM): DropPath {
  const a = norm(ship),
    ahead = norm(plus(way, a, -dot(way, a)));
  const far = Math.acos(Math.max(-1, Math.min(1, dot(a, spot))));
  // (right below it, or right across the planet: the way the ship goes)
  const aside = plus(spot, a, -dot(spot, a)),
    to = Math.hypot(...aside) > 0.02 ? norm(aside) : ahead;
  const pole = cross(a, to);
  // (a spot behind it: the burn all but stops it there, and it turns back close by)
  const u = Math.min(ON, far / 2) * (0.6 + 0.4 * dot(ahead, to));
  return { a, on: plus(scale(a, Math.cos(u)), ahead, Math.sin(u)), b: [...spot], from: Math.hypot(...ship) - r, pole };
}
function between(a: Vec3, b: Vec3, k: number, pole: Vec3): number[] {
  const w = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))),
    s = Math.sin(w);
  if (w < 1e-6) return [...a];
  // (right across: round the pole, the way it goes)
  if (w > 3.13) return norm(plus(scale(a, Math.cos(w * k)), cross(pole, a), Math.sin(w * k)));
  return plus(scale(a, Math.sin((1 - k) * w) / s), b, Math.sin(k * w) / s);
}
/** Its direction from the planet's centre (unit) `k` of the way along (0 to 1). */
export const dropDir = (p: DropPath, k: number): number[] => norm(between(between(p.a, p.on, k, p.pole), between(p.on, p.b, k, p.pole), k, p.pole));
/** Where it is `t` ms after letting go, km from the planet's centre (before that: where its ship let it go). */
export function dropAt(p: DropPath, t: number): number[] {
  return scale(dropDir(p, dropRound(t)), R_KM + dropHeight(t, p.from));
}

/** A drop as everyone hears of it (FlightInfo.venus): the lander's number, the spot it comes
 *  down on (landerSpot), and when it touches down (server ms). */
export interface VenusDropInfo {
  n: number;
  x: number;
  y: number;
  at: number;
}
export const dropId = (ownerId: string | null, n: number): string => `drop:${ownerId}:${n}`;
/** The flights, and with them the Venus landers on their way down from their ships at `now`, each as a flight of its own
 *  (from when Land is pressed: it hangs on its ship till it is let go). */
export function withDrops(flights: readonly FlightInfo[], now: number): readonly FlightInfo[] {
  if (!flights.some((f) => f.venus?.drop && now < f.venus.drop.at)) return flights;
  return flights.flatMap((f) => {
    const d = f.venus?.drop;
    return d && now < d.at ? [f, { ...f, id: dropId(f.ownerId, d.n), n: d.n, drop: d }] : [f];
  });
}

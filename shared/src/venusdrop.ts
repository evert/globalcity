// A Venus lander's way down (docs/venus.md, "The drop"), for the space view: let go by its ship in orbit, round the
// planet to its spot, into the air behind its heat shield, under its parachutes into the clouds; below those the flat
// map has it, sinking under its brake disc. Everything goes by its touchdown, which the server sets: every page works
// out the same from that, whenever it looks. After Venera 9 to 14: the shell's halves come off 65 km up and the
// parachutes open, they are let go some 50 km up. (An hour then, 14 seconds here.)
import { LANDER_DROP, LANDER_FALL, LANDER_MINUTE_MS } from './venuslander.ts';

type Vec3 = readonly number[];
const R_KM = 6_051.8;

/** From letting go to touchdown (ms), and how long before that Land is pressed: for the camera to get to the ship. */
export const DROP_MS = 14_000;
export const DROP_LEAD_MS = LANDER_DROP * LANDER_MINUTE_MS - DROP_MS;
/** Its steps, ms from letting go: it sets off round the planet, the air takes hold, the fire is over, its shell comes
 *  off and the parachutes open, the clouds close over it, the flat map's turn, the parachutes are let go (in the clouds). */
export const DROP = {
  away: 900,
  fire: 5_000,
  slow: 7_700,
  shell: 8_000,
  open: 8_500,
  clouds: 10_200,
  ground: DROP_MS - LANDER_FALL * LANDER_MINUTE_MS,
} as const;
/** How high (km): where the fire starts, where the parachutes open, the top of the clouds and where the flat map has it. */
const FIRE_KM = 130,
  OPEN_KM = 72,
  CLOUD_KM = 50;

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: Vec3): number[] => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** How far round it has come, 0 to 1, `t` ms after letting go: gathering speed, then steady, then slowed by the air. */
export function dropRound(t: number): number {
  // (its speed goes up from `away` till `a`, stays till `b`, and is gone at `c`)
  const { away: o, slow: c } = DROP,
    a = 3_000,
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
  if (t <= 0) return from;
  const { fire, open, ground } = DROP;
  if (t < fire) {
    // (slowly at first)
    const k = t / fire;
    return from + (FIRE_KM - from) * (0.25 * k * k + 0.75 * smooth(k));
  }
  if (t < open) return FIRE_KM + (OPEN_KM - FIRE_KM) * (1 - (1 - (t - fire) / (open - fire)) ** 1.6);
  return OPEN_KM + (CLOUD_KM - OPEN_KM) * Math.min(1, (t - open) / (ground - open));
}
/** How hot its shield glows, 0 to 1. */
export const dropFire = (t: number): number => smooth((t - DROP.fire) / 900) * (1 - smooth((t - (DROP.slow - 900)) / 900));

/** The way from a ship to a spot, worked out once. */
export interface DropPath {
  /** from under the ship (a) towards the spot (b), square to each other, and how far that is (radians) */
  a: number[];
  b: number[];
  far: number;
  /** how high the ship is (km) */
  from: number;
}
/** `ship`: where it is, km from the planet's centre; `way`: the way it flies; `spot`: the spot's direction (unit), in the
 *  same axes. */
export function dropPath(ship: Vec3, way: Vec3, spot: Vec3): DropPath {
  const a = norm(ship);
  const far = Math.acos(Math.max(-1, Math.min(1, dot(a, spot))));
  // (right below it, or right across the planet: the way the ship goes)
  const aside = plus(spot, a, -dot(spot, a)),
    b = norm(Math.hypot(...aside) > 1e-3 ? aside : plus(way, a, -dot(way, a)));
  return { a, b, far, from: Math.hypot(...ship) - R_KM };
}
export interface DropAt {
  /** km from the planet's centre */
  pos: number[];
  /** straight up there, and on along its way (level) */
  up: number[];
  along: number[];
  km: number;
}
/** Where it is `t` ms after letting go (before that: at its ship). */
export function dropAt(p: DropPath, t: number): DropAt {
  const u = p.far * dropRound(t),
    km = dropHeight(t, p.from);
  const up = plus(scale(p.a, Math.cos(u)), p.b, Math.sin(u)),
    along = plus(scale(p.b, Math.cos(u)), p.a, -Math.sin(u));
  return { pos: scale(up, R_KM + km), up, along, km };
}

/** A drop as everyone hears of it (FlightInfo.venus): its spot, and when it touches down (server ms). */
export interface VenusDropInfo {
  x: number;
  y: number;
  at: number;
}
/**
 * The drops a page sees, by their ships: each one's own time, ms after letting go. One brought forward meanwhile (its
 * mayor didn't care to watch) goes on from where it is seen, only faster, to be down in time.
 */
export class DropClock {
  private readonly seen = new Map<string, { at: number; from: number; t: number }>();
  /** Drop `d` of the ship with this `key` at `now` (server ms). */
  time(key: string, d: VenusDropInfo, now: number): number {
    let s = this.seen.get(key);
    const plain = (at: number): number => now - (at - DROP_MS);
    // (another one; or one put off, which nobody does)
    if (!s || d.at > s.at + 1) {
      if (this.seen.size > 64) this.seen.clear(); // (a few at a time: bounded all the same)
      this.seen.set(key, (s = { at: d.at, from: -Infinity, t: 0 }));
    } else if (d.at < s.at - 1) {
      const t = Math.max(0, this.at(s, now));
      s.at = d.at;
      s.from = now;
      s.t = t;
      // (so late that there's nothing to hurry)
      if (plain(d.at) <= t) s.from = -Infinity;
    }
    return this.at(s, now);
  }
  private at(s: { at: number; from: number; t: number }, now: number): number {
    const plain = now - (s.at - DROP_MS);
    if (s.from === -Infinity || now >= s.at) return plain;
    return s.t + (DROP_MS - s.t) * Math.max(0, (now - s.from) / (s.at - s.from));
  }
}

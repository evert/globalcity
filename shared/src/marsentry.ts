// A Mars rover's way down from orbit, as the space view shows it (client globe.ts), before the landing the Mars map
// shows (client marslanding.ts, from FlightInfo.marsLand.at): its craft turns round and fires the cruise stage's
// thrusters to drop out of orbit, lets go of the cruise stage (which drifts off, tumbling), the aeroshell turns heat
// shield first and goes down into the air, glowing, slows, and is under its parachute as the map takes over. On the
// way down it goes round to its spot as a Venus lander does (venusdrop.ts dropPath). Everything goes by marsLand.at,
// which the server sets: every page works out the same from that, whenever it looks.
import type { FlightInfo } from './missions.ts';
import { dropDir, dropPath, type DropPath } from './venusdrop.ts';

type Vec3 = readonly number[];
/** Mars' radius as its orbits go (planetflight.ts PLANET_ORBIT). */
const R_KM = 3_396;
/** From turning round for its burn to the Mars map's landing (ms): it starts this long before marsLand.at. */
export const MARS_ENTRY_MS = 15_000;
/** Its steps, ms from the start: turned round; its burn over; the cruise stage let go; the aeroshell turned heat shield
 *  first; the air takes hold; it's slow; its parachute. */
export const MARS_ENTRY = { turn: 1_200, burn: 2_600, part: 2_800, turned: 4_800, fire: 7_200, slow: 12_400, chute: 13_400 } as const;
/** How high (km): where the glow starts, where its parachute opens, and at the map's landing. */
const FIRE_KM = 125,
  CHUTE_KM = 11,
  MAP_KM = 7;
/** The cruise stage, let go: how far it drifts behind and to the side (km, in all; it stays up as the aeroshell goes
 *  down, which shows little from above) and how long it shows (ms). */
const BEHIND_KM = 50,
  ASIDE_KM = 30,
  CRUISE_SHOWN_MS = 4_000;

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: Vec3): number[] => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const cross = (a: Vec3, b: Vec3): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Its way down: `ship` where its craft is as it starts (km from Mars' centre), `way` the way that flies, `spot` the
 *  tile's direction (unit), in the same axes. */
export const marsEntryPath = (ship: Vec3, way: Vec3, spot: Vec3): DropPath => dropPath(ship, way, spot, R_KM);

/** How far along its way round it has come, 0 to 1, `t` ms in: off once its burn is over, then steady, then slowed by
 *  the air. */
export function marsEntryRound(t: number): number {
  const { burn: o, turned: a, slow: c } = MARS_ENTRY,
    b = MARS_ENTRY.fire + 300;
  const ramp = (x: number): number => (x * x * x * (2 - x)) / 2; // (the area under smooth(), from 0)
  const whole = (a - o) / 2 + (b - a) + (c - b) / 2;
  if (t <= o) return 0;
  if (t < a) return ((a - o) * ramp((t - o) / (a - o))) / whole;
  if (t < b) return ((a - o) / 2 + (t - a)) / whole;
  if (t < c) return 1 - ((c - b) * ramp((c - t) / (c - b))) / whole;
  return 1;
}
/** How high it is (km) `t` ms in, from `from` km; under its parachute on through the map's landing, a little lower. */
export function marsEntryHeight(t: number, from: number): number {
  const { turn, fire, chute } = MARS_ENTRY;
  if (t <= turn) return from;
  if (t < fire) {
    const k = (t - turn) / (fire - turn);
    return from + (FIRE_KM - from) * (0.3 * k * k + 0.7 * smooth(k));
  }
  if (t < chute) return FIRE_KM + (CHUTE_KM - FIRE_KM) * (1 - (1 - (t - fire) / (chute - fire)) ** 1.6);
  return Math.max(MAP_KM - 3, CHUTE_KM + ((MAP_KM - CHUTE_KM) * (t - chute)) / (MARS_ENTRY_MS - chute));
}
/** Where the aeroshell is `t` ms in, km from Mars' centre (before that: where its craft is). */
export const marsEntryAt = (p: DropPath, t: number): number[] => scale(dropDir(p, marsEntryRound(t)), R_KM + marsEntryHeight(t, p.from));
/** How it glows in the air, 0 to 1. */
export const marsEntryFire = (t: number): number => smooth((t - MARS_ENTRY.fire) / 900) * (1 - smooth((t - (MARS_ENTRY.slow - 900)) / 900));
/** How far turned round it is (0: heat shield ahead, 1: behind it), and whether the thrusters fire. */
export function marsEntryTurned(t: number): number {
  return t < MARS_ENTRY.part ? smooth(t / MARS_ENTRY.turn) : 1 - smooth((t - MARS_ENTRY.part) / (MARS_ENTRY.turned - MARS_ENTRY.part));
}
export const marsEntryFiring = (t: number): boolean => t >= MARS_ENTRY.turn && t < MARS_ENTRY.burn;

/** The way it flies `t` ms in (unit): round its orbit till its burn is over, then down its way. */
export function marsEntryWay(p: DropPath, t: number): number[] {
  const a = marsEntryAt(p, t - 300),
    b = marsEntryAt(p, t + 300),
    d = plus(b, a, -1);
  return Math.hypot(d[0], d[1], d[2]) > 0.05 ? norm(d) : norm(cross(p.pole, p.a));
}
/** The cruise stage `t` ms in, once let go: where (km from Mars' centre), its nose (unit: the way its heat shield side
 *  faces, tumbling) and how much it shows (0 to 1); null before or once it is gone. */
export function marsCruiseStageAt(p: DropPath, t: number): { at: number[]; nose: number[]; shown: number } | null {
  const since = t - MARS_ENTRY.part;
  if (since < 0 || since >= CRUISE_SHOWN_MS) return null;
  const shell = marsEntryAt(p, t),
    up = norm(shell),
    way = marsEntryWay(p, t),
    high = R_KM + marsEntryHeight(MARS_ENTRY.part, p.from);
  // (where the aeroshell is, as high as they parted, and pushed off behind and aside, slower and slower)
  const k = 1 - (1 - since / CRUISE_SHOWN_MS) ** 3;
  const at = plus(plus(scale(up, high), way, -BEHIND_KM * k), p.pole, ASIDE_KM * k);
  // (its nose back the way it flies at first, as its craft's was, turning over and over)
  const spin = (since / 1000) * 1.6;
  const nose = plus(scale(way, -Math.cos(spin)), plus(scale(up, Math.sin(spin) * 0.8), p.pole, Math.sin(spin) * 0.6));
  return { at, nose: norm(nose), shown: 1 - smooth((since - 1_500) / (CRUISE_SHOWN_MS - 1_500)) };
}

/** When flight `f`'s way down starts (server ms), or null: no Land here sent. */
export const marsEntryStart = (f: Pick<FlightInfo, 'marsLand'>): number | null => (f.marsLand ? f.marsLand.at - MARS_ENTRY_MS : null);

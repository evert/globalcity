// An asteroid in the space view as a body (docs/asteroid.md): its size, its turning, and where a rocket to it hits it. The
// rocket's nose and the rock's own ground meet at the flight's arriveAt, by the one clock and the one path (asteroid.ts
// asteroidPath) that both are drawn by.
import {
  asteroidPath,
  orbitAt,
  type AsteroidInfo,
  type AsteroidPath,
  type BodyDef,
  type BodyId,
  type FlightInfo,
  type OrbitPlan,
  copy,
} from '@globalcity/shared';
import { rockRadius } from './rockmap.ts';

/** Its longest way out from its middle, km: not to scale (one that wrecks a city and no more is about 100 m), so that
 *  there is something to fly to; a 350th of the Moon's. */
export const ROCK_KM = 5;
/** Once round in this long (ms). */
export const ROCK_TURN_MS = 120_000;
/** Its axis leans this much (radians), as in its small picture. */
const TILT = 0.5;

const norm = (v: readonly number[]): number[] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return v.map((x) => x / l);
};
/** Its axes (J2000 -> its own, rows) at `ms`; without: not turning, for the camera, that goes round it by itself. */
export function rockFrame(ms?: number): number[] {
  const a = ms === undefined ? 0 : ((ms % ROCK_TURN_MS) / ROCK_TURN_MS) * 2 * Math.PI,
    ca = Math.cos(a),
    sa = Math.sin(a),
    ct = Math.cos(TILT),
    st = Math.sin(TILT);
  // (leaned over, then round its own axis)
  return [ca * ct, ca * st, sa, -st, ct, 0, -sa * ct, -sa * st, ca];
}
/** How far its ground is from its middle (km) towards `to` (J2000, unit) at `ms`. */
export function rockGround(to: readonly number[], ms: number): number {
  const F = rockFrame(ms),
    v = [0, 3, 6].map((r) => F[r] * to[0] + F[r + 1] * to[1] + F[r + 2] * to[2]);
  return rockRadius(v[0], v[1], v[2]) * ROCK_KM;
}

export const rockId = (a: Pick<AsteroidInfo, 'id'>): BodyId => `asteroid${a.id}` as BodyId;
export const isRock = (id: BodyId): boolean => id.startsWith('asteroid');
/** One as the space view's bodies are told of. */
export const rockDef = (id: BodyId): BodyDef => ({ id, name: copy.asteroid.space.name, kind: 'moon', r: ROCK_KM, colour: '#cfc4b4', H: 15, rot: 'game' });

/** Asteroid `a`'s way had nothing pushed it: the rockets meet it on that. */
export const unpushed = (a: AsteroidInfo, clock: (ms: number) => number): AsteroidPath =>
  asteroidPath({ ...a, end: undefined, pushedAt: undefined, goneAt: undefined }, clock);
/** The way (unit, J2000) flight `f` goes as it gets there. */
export function lastWay(f: FlightInfo, plan: OrbitPlan): number[] {
  const a = orbitAt(f, plan, f.arriveAt - (f.arriveAt - f.launchAt) * 0.01).pos;
  return norm(orbitAt(f, plan, f.arriveAt).pos.map((v, i) => v - a[i]));
}
/** Where rocket `f` hits it (km from the Earth's centre): its ground on the side the rocket comes from, `way` as it gets
 *  there. */
export function hitPoint(f: FlightInfo, plan: OrbitPlan, way: AsteroidPath, clock: (ms: number) => number): number[] {
  const c = way.near(f.arriveAt),
    d = lastWay(f, { ...plan, meet: c }),
    r = rockGround(
      d.map((v) => -v),
      clock(f.arriveAt),
    );
  return c.map((v, i) => v - d[i] * r);
}
/** Did rocket `f` hit asteroid `a`? Not when that was off its way before the rocket got there (or is gone). */
export const itHits = (f: Pick<FlightInfo, 'arriveAt'>, a: AsteroidInfo | undefined): boolean => !!a && !(a.pushedAt !== undefined && a.pushedAt < f.arriveAt);

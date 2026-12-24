// One rocket, two views: from its ignition till it has left the flat map, the rocket the flat map draws (rockets.ts) and
// the one the space view has (orbits.ts, flightplan.ts) are in the same place at the same time, at every pace.
import { describe, it, expect, vi } from 'vitest';
import {
  EARTH_KM,
  FLIGHT_LEAST_MS,
  FLIGHT_MS,
  HOME_MS,
  LIFTOFF_MS,
  MISSION_KINDS,
  MOON_R_KM,
  PAD_IGNITE_MS,
  climbEnd,
  flightMsAt,
  groundLegs,
  landersNow,
  missionHours,
  missionTimeAt,
  missionFlight,
  moonFromEarthKm,
  onPad,
  orbitAt,
  orbitPlan,
  type FlightInfo,
  type MissionKind,
  tripOf,
  type FlightPlace,
} from '@globalcity/shared';
import { moonFlight, lunarAt } from '../../shared/test/moonflight.ts';
import { CLIMB_TILES, climbNose, climbSmoke, launchedRocketAt } from '../src/rockets.ts';

vi.stubGlobal(
  'Image',
  class {
    src = '';
  },
);
const { landingOffset } = await import('../src/landings.ts');

const T = Date.UTC(2026, 11, 17),
  POLE = [0, 0, 1],
  PAD = [0.8 * Math.cos(1), 0.8 * Math.sin(1), 0.6],
  TILE = { x: 3735, y: 2323 };
const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);

/** Mission `kind` at `speed`: where the space view has it (km from the Earth's centre) at ms after ignition, and how long
 *  its climb takes. */
function inSpace(kind: MissionKind, speed: number): { at: (t: number) => number[]; climb: number } {
  const span = Math.max(flightMsAt(kind, T) / speed, FLIGHT_LEAST_MS);
  const f = { id: `${kind}${speed}`, kind, ...tripOf(kind), launchAt: T, arriveAt: T + span, leaveAt: null, endAt: null };
  if (kind === 'lander') {
    const plan = moonFlight(f, { pad: PAD, clock: (t) => t });
    return { at: (t) => lunarAt(plan, missionHours(f, T + t), moonFromEarthKm(T + t)), climb: missionTimeAt(f, 0.2) - T };
  }
  const plan = orbitPlan(f, POLE, PAD);
  return { at: (t) => orbitAt(f, plan, T + t).pos, climb: climbEnd(f) - T };
}
const height = (p: readonly number[]): number => len(p) - EARTH_KM;
/** km from over the pad, along the ground */
const offPad = (p: readonly number[]): number => EARTH_KM * Math.acos(Math.min(1, (p[0] * PAD[0] + p[1] * PAD[1] + p[2] * PAD[2]) / len(p)));

describe('a launch on the flat map and in space', () => {
  for (const kind of MISSION_KINDS)
    for (const speed of [1, 10, 100, 40_000])
      it(`${kind}, ${speed} times as fast`, () => {
        const { at, climb } = inSpace(kind, speed);
        const stood = launchedRocketAt(TILE, 0),
          gone = height(at(LIFTOFF_MS));
        expect(gone).toBeGreaterThan(5);
        for (let t = 0; t <= LIFTOFF_MS; t += 500) {
          const flat = launchedRocketAt(TILE, t),
            p = at(t);
          // (straight up is up and to the right on the flat map)
          const up = (stood.y - flat.y) / CLIMB_TILES;
          expect(flat.x - stood.x, 'straight up').toBeCloseTo(stood.y - flat.y, 6);
          expect(height(p) / gone, `as high in both, ${t / 1000} s`).toBeCloseTo(up, 3);
          expect(offPad(p), `over its pad, ${t / 1000} s`).toBeLessThan(0.5);
          if (t <= PAD_IGNITE_MS) expect(height(p), `on its pad, ${t / 1000} s`).toBeCloseTo(0, 3);
        }
        // and on from there into its orbit: no stop, no leap, never back
        expect(climb).toBeGreaterThanOrEqual(LIFTOFF_MS * 1.5);
        const v = (t: number): number => len(at(t + 50).map((x, i) => x - at(t)[i])) / 50;
        expect(v(LIFTOFF_MS + 1) / v(LIFTOFF_MS - 51)).toBeCloseTo(1, 1);
        let last = at(LIFTOFF_MS);
        for (let k = 1; k <= 40; k++) {
          const p = at(LIFTOFF_MS + ((climb - LIFTOFF_MS) * k) / 40);
          expect(height(p)).toBeGreaterThan(height(last) - 1e-6);
          expect(offPad(p)).toBeGreaterThan(offPad(last));
          last = p;
        }
        expect(offPad(last)).toBeGreaterThan(1500);
      });
  for (const kind of MISSION_KINDS)
    it(`${kind}: its nose leans as on the map, then turns to the way it goes, never about`, () => {
      const { at, climb } = inSpace(kind, 10);
      const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((s, v, i) => s + v * b[i], 0);
      const way = (t: number): number[] => at(t + 100).map((v, i) => v - at(t)[i]);
      const nose = (t: number): number[] => climbNose(at(t), way(t), POLE);
      const east = [-Math.sin(1), Math.cos(1), 0],
        north = [-0.6 * Math.cos(1), -0.6 * Math.sin(1), 0.8];
      for (let t = 0; t <= LIFTOFF_MS - 200; t += 500) {
        expect(dot(nose(t), east), `${t / 1000} s`).toBeCloseTo(0.5, 2);
        expect(dot(nose(t), north), `${t / 1000} s`).toBeCloseTo(0.5, 2);
        expect(dot(nose(t), PAD), `${t / 1000} s`).toBeCloseTo(Math.SQRT1_2, 2);
      }
      for (let t = 0; t < climb - 400; t += 100) expect(dot(nose(t), nose(t + 100)), `no leap, ${t / 1000} s`).toBeGreaterThan(Math.cos(0.15));
      const w = way(climb - 200);
      expect(dot(nose(climb - 200), w) / len(w)).toBeCloseTo(1, 3);
    });
});

describe('a lander at the Moon and a capsule at sea, on the flat map and in space', () => {
  const SITE = [0.6, 0.64, 0.48],
    SPOT: FlightPlace = { on: 'moon', at: onPad({ x: 1300, y: 660 }) };
  const info = (o: Partial<FlightInfo>): FlightInfo => ({
    ...{ id: 'x', kind: 'lander', ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: 2, launchAt: T, arriveAt: T, leaveAt: null, endAt: null },
    ...{ cx: 20, cy: 10, from: { on: 'earth' }, to: SPOT },
    ...o,
  });
  for (const speed of [1, 10, 1000])
    for (const home of [false, true])
      it(`${home ? 'lifts off' : 'lands'} in the same second, ${speed} times as fast`, () => {
        const f = info({ ...(home ? { from: SPOT, to: { on: 'earth' } } : {}), arriveAt: T + (home ? HOME_MS : FLIGHT_MS) / speed });
        const plan = moonFlight(f, { pad: home ? null : PAD, splash: home ? [0, 1, 0] : null, site: SITE, clock: (t) => t });
        const leg = groundLegs(f).find((l) => l.world === 'moon')!;
        const high = (now: number): number => {
          const m = moonFromEarthKm(now),
            p = lunarAt(plan, missionHours(f, now), m);
          return len(p.map((v, i) => v - m[i])) - MOON_R_KM;
        };
        const ground = home ? leg.from : leg.to,
          far = home ? leg.to : leg.from;
        let last = -1,
          seen = -1;
        for (let k = 0; k <= 20; k++) {
          const now = ground + ((far - ground) * k) / 20 + (home ? 1 : -1) * (k === 20 ? -1 : 1);
          const h = high(now),
            up = -landingOffset(landersNow([f], now)[0]).y;
          if (!k) {
            expect(h, 'on the ground in space').toBeLessThan(0.3);
            expect(up, 'on the ground on the map').toBeLessThan(0.2);
          } else {
            expect(h).toBeGreaterThan(last);
            expect(up).toBeGreaterThanOrEqual(seen);
          }
          last = h;
          seen = up;
        }
        expect(last).toBeGreaterThan(5);
      });
  for (const speed of [1, 10])
    it(`a crew splashes down in the same second, ${speed} times as fast`, () => {
      const arriveAt = T + flightMsAt('crewed', T) / speed,
        leaveAt = arriveAt + 3_600_000;
      const f = info({ kind: 'crewed', ...tripOf('crewed', null, { x: 4100, y: 1520 }), arriveAt, leaveAt, endAt: leaveAt + (20 * 60_000) / speed });
      const plan = orbitPlan(f, POLE, PAD, [0, 1, 0]),
        leg = groundLegs(f).find((l) => l.way === 'down')!;
      const from = height(orbitAt(f, plan, leg.from).pos);
      // (the flat map lets it down at a steady pace: splashdown.ts, capsuleOffset)
      for (let k = 0; k <= 10; k++) expect(height(orbitAt(f, plan, leg.from + ((leg.to - 1 - leg.from) * k) / 10).pos) / from).toBeCloseTo(1 - k / 10, 1);
    });
  it('is climbing, not in orbit, till it is there', () => {
    const f = info({ arriveAt: T + FLIGHT_MS / 10 });
    expect(missionFlight(f, T + LIFTOFF_MS).phase).toBe('climb');
    expect(missionFlight(f, T + 10 * LIFTOFF_MS).phase).toBe('earth-orbit');
  });
  it('keeps its smoke till it has left the flat map, and has none long before it is in orbit', () => {
    const climb = 1.6 * LIFTOFF_MS;
    expect(climbSmoke(LIFTOFF_MS, climb).thin).toBe(0);
    expect(climbSmoke(LIFTOFF_MS + 0.2 * (climb - LIFTOFF_MS), climb).thin).toBeLessThan(1);
    expect(climbSmoke(LIFTOFF_MS + 0.5 * (climb - LIFTOFF_MS), climb).thin).toBe(1);
  });
});

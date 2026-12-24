// The solar watch probe (sunwatch.ts): its way out to L1 and its loop there, and how much warning a city gets of a
// storm with it and without (flares.ts stormHeard).
import { describe, it, expect } from 'vitest';
import {
  EARTH_KM,
  HALO_KM,
  L1_KM,
  MISSIONS,
  STORM_SHORT_WARN_MS,
  climbEnd,
  orbitAt,
  orbitPlan,
  stormHeard,
  sunward,
  type FlareInfo,
  type FlightInfo,
  tripOf,
} from '../src/index.ts';

const T0 = Date.parse('2026-12-19T00:00:00Z');
const DAY = 86_400_000;
const len = (a: readonly number[]): number => Math.hypot(a[0], a[1], a[2]);
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('the solar watch probe', () => {
  const f: FlightInfo = {
    id: 'sun-1',
    kind: 'sunprobe',
    ...tripOf('sunprobe'),
    ownerId: 'a',
    cityName: 'A',
    mayor: 'M',
    color: '#fff',
    launchAt: T0,
    arriveAt: T0 + MISSIONS.sunprobe.flightMs,
    leaveAt: null,
    endAt: null,
    crew: 0,
  };
  const plan = orbitPlan(f, [0, 0, 1], [1, 0, 0]);

  it('climbs to a parking orbit, goes out without a jump, and stays near L1, sunward', () => {
    const up = climbEnd(f);
    expect(up - f.launchAt).toBe(10 * 60_000);
    const before = orbitAt(f, plan, up - 1).pos,
      after = orbitAt(f, plan, up + 1).pos;
    expect(len(before) - EARTH_KM).toBeGreaterThan(200);
    expect(len(after.map((v, i) => v - before[i]))).toBeLessThan(50);
    // out all the way, never back
    let was = 0;
    for (let t = up; t <= f.arriveAt; t += (f.arriveAt - up) / 50) {
      const r = len(orbitAt(f, plan, t).pos);
      expect(r).toBeGreaterThanOrEqual(was - 1);
      was = r;
    }
    // there, and still there months on, round its loop, sunward
    for (const t of [f.arriveAt, f.arriveAt + 30 * DAY, f.arriveAt + 200 * DAY]) {
      const p = orbitAt(f, plan, t).pos;
      expect(Math.abs(dot(p, sunward(t)) - L1_KM)).toBeLessThan(1);
      expect(len(p.map((v, i) => v - sunward(t)[i] * L1_KM))).toBeLessThanOrEqual(2 * HALO_KM + 1);
    }
    expect(len(orbitAt(f, plan, f.arriveAt - 1).pos.map((v, i) => v - orbitAt(f, plan, f.arriveAt).pos[i]))).toBeLessThan(10);
  });

  it('hears of a storm at its flare; without one, half an hour before it', () => {
    const fl: FlareInfo = { id: 1, at: T0, lon: 0, lat: 0, half: 20, hits: [{ world: 'earth', start: T0 + 3 * 3_600_000, end: T0 + 9 * 3_600_000 }] };
    const start = fl.hits[0].start;
    expect(stormHeard([fl], 'earth', T0 + 1000, true)?.start).toBe(start);
    expect(stormHeard([fl], 'earth', T0 + 1000, false)).toBeNull();
    expect(stormHeard([fl], 'earth', start - STORM_SHORT_WARN_MS - 1, false)).toBeNull();
    expect(stormHeard([fl], 'earth', start - STORM_SHORT_WARN_MS, false)?.start).toBe(start);
    // (on: everyone knows)
    expect(stormHeard([fl], 'earth', start + 1, false)?.start).toBe(start);
    expect(stormHeard([fl], 'mars', start + 1, true)).toBeNull();
  });
});

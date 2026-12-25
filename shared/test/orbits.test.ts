// The flights in Earth orbit (orbits.ts): the climb starts on the spaceport and ends on the orbit drawn once there,
// the communications satellite reaches the equator, crew come down on their splashdown spot; and the splashdown spot
// itself (splash.ts): the open sea nearest the spaceport, the same for everyone.
import { describe, it, expect } from 'vitest';
import {
  EARTH_KM,
  MISSIONS,
  FLOAT_MS,
  descentOf,
  entryAt,
  floating,
  openSea,
  orbitAt,
  orbitPlan,
  seaMap,
  splashSpot,
  transferAt,
  type FlightInfo,
  type LaunchKind,
  tripOf,
} from '../src/index.ts';

const P = [0, 1, 0];
const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
const unit = (v: readonly number[]): number[] => v.map((x) => x / len(v));
const at = (lat: number, lon: number): number[] => {
  const la = (lat * Math.PI) / 180,
    lo = (lon * Math.PI) / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
};
const angle = (a: readonly number[], b: readonly number[]): number =>
  Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b)))));

function flight(kind: LaunchKind, speed = 10): FlightInfo {
  const m = MISSIONS[kind],
    launchAt = 1_000_000;
  const arriveAt = launchAt + m.flightMs / speed;
  const leaveAt = m.stayMs === null ? null : arriveAt + m.stayMs / speed;
  return {
    id: `f-${kind}`,
    kind,
    ...tripOf(kind),
    ownerId: 'o',
    cityName: 'Toronto',
    mayor: 'Mayor',
    color: '#f00',
    crew: m.crew,
    launchAt,
    arriveAt,
    leaveAt,
    endAt: leaveAt === null ? null : leaveAt + m.homeMs / speed,
  };
}

describe('the way up', () => {
  const pad = at(43.7, -79.4);
  for (const kind of ['probe', 'weather', 'comms', 'crewed'] as const) {
    it(`${kind}: from the spaceport to its orbit`, () => {
      const f = flight(kind);
      const plan = orbitPlan(f, P, pad, kind === 'crewed' ? at(40, -70) : null);
      const start = orbitAt(f, plan, f.launchAt);
      expect(len(start.pos)).toBeCloseTo(EARTH_KM, 3);
      expect(angle(start.pos, pad)).toBeLessThan(1e-6);
      expect(start.step).toBe('climb');
      expect(start.burning).toBe(true);
      // just before arrival and just after it: the same place, on the orbit's radius
      const before = orbitAt(f, plan, f.arriveAt - 1),
        after = orbitAt(f, plan, f.arriveAt + 1);
      expect(len(before.pos) - EARTH_KM).toBeCloseTo(MISSIONS[kind].altKm, -1);
      expect(len(after.pos) - EARTH_KM).toBeCloseTo(MISSIONS[kind].altKm, 3);
      expect(len(after.pos.map((v, i) => v - before.pos[i]))).toBeLessThan(10);
      expect(after.step).toBe('orbit');
      expect(after.burning).toBe(false);
    });
  }
  it('rises steadily, never below the ground', () => {
    const f = flight('weather');
    const plan = orbitPlan(f, P, pad);
    let last = 0;
    for (let i = 0; i <= 50; i++) {
      const r = len(orbitAt(f, plan, f.launchAt + ((f.arriveAt - f.launchAt) * i) / 50).pos);
      expect(r).toBeGreaterThanOrEqual(last - 1e-6);
      last = r;
    }
  });
  it('the weather satellite flies over the poles; the probe and crew no steeper than they must', () => {
    expect((orbitPlan(flight('weather'), P, pad).inc * 180) / Math.PI).toBeCloseTo(98.7, 3);
    expect((orbitPlan(flight('probe'), P, pad).inc * 180) / Math.PI).toBeCloseTo(65, 3);
    // from a spaceport far north, as steep as its latitude
    expect((orbitPlan(flight('probe'), P, at(70, 20)).inc * 180) / Math.PI).toBeCloseTo(70, 3);
  });
  it('the communications satellite ends on the equator, at the geostationary height', () => {
    const f = flight('comms');
    const plan = orbitPlan(f, P, pad);
    const there = orbitAt(f, plan, f.arriveAt + 3_600_000);
    expect(there.pos[1]).toBeCloseTo(0, 3);
    expect(len(there.pos)).toBeCloseTo(EARTH_KM + 35_786, 3);
    // on the transfer: the burns at each end, a coast between
    expect(orbitAt(f, plan, (f.launchAt + f.arriveAt) / 2).step).toBe('transfer');
    expect(orbitAt(f, plan, (f.launchAt + f.arriveAt) / 2).burning).toBe(false);
  });
  it('without a spaceport known, still a climb from the ground into its orbit', () => {
    const f = flight('probe');
    const plan = orbitPlan(f, P, null);
    expect(len(orbitAt(f, plan, f.launchAt).pos)).toBeCloseTo(EARTH_KM, 3);
  });
});

describe('Kepler’s transfer', () => {
  it('from perigee to apogee, slowest at the top', () => {
    const a = transferAt(6671, 42157, 0),
      b = transferAt(6671, 42157, 1);
    expect(a.r).toBeCloseTo(6671, 3);
    expect(a.nu).toBeCloseTo(0, 6);
    expect(b.r).toBeCloseTo(42157, 3);
    expect(Math.abs(b.nu)).toBeCloseTo(Math.PI, 6);
    // half its time gets it well past half way round
    expect(transferAt(6671, 42157, 0.5).nu).toBeGreaterThan(Math.PI * 0.75);
  });
});

describe('the way down', () => {
  it('crew splash down on their spot, under parachutes at the end', () => {
    const f = flight('crewed');
    const splash = at(40, -70);
    const plan = orbitPlan(f, P, at(43.7, -79.4), splash);
    const end = orbitAt(f, plan, f.endAt! - 1);
    expect(angle(end.pos, splash)).toBeLessThan(0.01);
    expect(len(end.pos) - EARTH_KM).toBeLessThan(1);
    expect(end.chutes).toBe(1);
    // the way down starts where the orbit leaves off
    const before = orbitAt(f, plan, f.leaveAt! - 1),
      after = orbitAt(f, plan, f.leaveAt! + 1);
    expect(len(after.pos.map((v, i) => v - before.pos[i]))).toBeLessThan(20);
    expect(after.step).toBe('down');
    expect(after.burning).toBe(true);
    expect(descentOf(f, plan)).not.toBeNull();
  });
  it('the fire of re-entry comes after the burn, before the parachutes', () => {
    const from = [EARTH_KM + 300, 0, 0],
      to = unit([1, 0.3, 0]);
    expect(entryAt(from, to, 0.02).fire).toBe(0);
    expect(entryAt(from, to, 0.35).fire).toBeGreaterThan(0.5);
    expect(entryAt(from, to, 0.35).chutes).toBe(0);
    expect(entryAt(from, to, 0.9).fire).toBe(0);
    expect(entryAt(from, to, 0.9).chutes).toBe(1);
    expect(len(entryAt(from, to, 1).pos)).toBeCloseTo(EARTH_KM, 3);
  });
  it('a crewed orbit goes round about as often as its stay lasts', () => {
    const f = flight('crewed', 1);
    const plan = orbitPlan(f, P, at(43.7, -79.4), at(40, -70));
    const real = (2 * Math.PI) / (2 * Math.PI * Math.sqrt((EARTH_KM + 300) ** 3 / 398_600) * 1000);
    expect(Math.abs(plan.rate - real) / real).toBeLessThan(0.05);
  });
});

describe('the splashdown spot', () => {
  // a world 64 blocks across: land west of x = 200 tiles, sea east of it, and a lake in the land
  const W = 512,
    H = 256;
  const water = (x: number, y: number): boolean => x >= 200 || (x > 40 && x < 80 && y > 100 && y < 140);
  const sea = seaMap(W, H, water);
  it('is open sea: not the lake, not by the shore', () => {
    const s = splashSpot(sea, { x: 150, y: 120 }, 'abc')!;
    expect(s).not.toBeNull();
    expect(water(s.x, s.y)).toBe(true);
    expect(s.x).toBeGreaterThanOrEqual(200 + 8 * 4);
    expect(s.x).toBeLessThan(200 + 8 * 7);
    expect(openSea(sea, Math.floor(s.x / 8), Math.floor(s.y / 8))).toBe(true);
  });
  it('is the same for the same flight, and differs between flights', () => {
    const a = splashSpot(sea, { x: 150, y: 120 }, 'flight-1');
    expect(splashSpot(sea, { x: 150, y: 120 }, 'flight-1')).toEqual(a);
    const others = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(splashSpot(sea, { x: 150, y: 120 }, `flight-${i}`))));
    expect(others.size).toBeGreaterThan(1);
  });
  it('wraps round the date line', () => {
    const s = splashSpot(sea, { x: 5, y: 120 }, 'x')!;
    expect(s.x).toBeGreaterThan(W - 8 * 6);
  });
  it('is none with no sea anywhere', () => {
    expect(
      splashSpot(
        seaMap(W, H, () => false),
        { x: 5, y: 5 },
        'x',
      ),
    ).toBeNull();
  });
  it('floats a while, then is gone', () => {
    expect(floating({ at: 100 }, 99)).toBe(false);
    expect(floating({ at: 100 }, 100 + FLOAT_MS / 2)).toBe(true);
    expect(floating({ at: 100 }, 100 + FLOAT_MS)).toBe(false);
  });
});

// Venus (worlds.ts, venus.ts, sun.ts): the sun over it against its place in the solar system, its dim nights, its
// ground, and the cities' landing fields on its map.
import { describe, it, expect } from 'vitest';
import {
  BASE_BIOME_MASK,
  Biome,
  CHUNK,
  GROUND_PALETTES,
  VENUS_H,
  VENUS_LANDERS,
  VENUS_W,
  fireBoons,
  fireHelicopters,
  fireSensors,
  fireStationRange,
  MISSIONS,
  copy,
  nextLanderBetter,
  groundLegAt,
  nightLevelOn,
  planetsSeenFrom,
  skyFrameJ2000,
  subsolarPointOn,
  sunElevation,
  sunSeenFrom,
  venusDown,
  venusSite,
  venusSpot,
  venusSurface,
  wildfireGear,
  type FlightInfo,
} from '../src/index.ts';

const MIN = 60_000;

describe('the sun on Venus', () => {
  it('is overhead where the solar system has it', () => {
    for (const ms of [Date.UTC(2000, 0, 6), Date.UTC(2026, 11, 15), Date.UTC(2027, 5, 1)]) {
      const s = sunSeenFrom('venus', ms).dir,
        f = skyFrameJ2000('venus', ms);
      const [x, y, z] = [0, 3, 6].map((r) => f[r] * s[0] + f[r + 1] * s[1] + f[r + 2] * s[2]);
      const at = { lat: (Math.asin(y) * 180) / Math.PI, lon: (Math.atan2(x, z) * 180) / Math.PI };
      expect(sunElevation(at.lat, at.lon, subsolarPointOn('venus', ms))).toBeGreaterThan(89.4);
    }
  });

  it('goes round once in 117 days, backwards', () => {
    const t = Date.UTC(2026, 11, 15);
    const a = subsolarPointOn('venus', t).lon,
      day = subsolarPointOn('venus', t + 86_400_000).lon,
      round = subsolarPointOn('venus', t + 116.75 * 86_400_000).lon;
    expect((day - a + 540) % 360, 'eastwards: it rises in the west').toBeCloseTo(180 + 360 / 116.75, 0);
    expect(Math.abs(((round - a + 540) % 360) - 180)).toBeLessThan(2);
  });

  it('has nights never quite dark', () => {
    expect(nightLevelOn('venus', 40)).toBe(0);
    expect(nightLevelOn('venus', -60)).toBeCloseTo(0.55);
  });

  it('sees the Earth in its sky, not itself', () => {
    const ids = planetsSeenFrom('venus', Date.UTC(2026, 11, 15)).map((p) => p.id);
    expect(ids).toContain('earth');
    expect(ids).not.toContain('venus');
  });
});

describe("Venus' ground", () => {
  it('has its own biomes, in the bits there are', () => {
    for (let b = Biome.Basalt0; b <= Biome.Basalt5; b++) {
      expect(b & BASE_BIOME_MASK).toBe(b);
      expect(GROUND_PALETTES[b]).toBeTruthy();
    }
  });
  it('is hot enough for lead to melt, less so up on Maxwell', () => {
    expect(venusSurface(0).tempC).toBe(462);
    expect(venusSurface(11_000).tempC).toBeCloseTo(377, 0);
    expect(venusSurface(11_000).bar).toBeLessThan(50);
  });
});

describe("the cities' landing fields", () => {
  it('are on the map, off the poles, each lander clear of the others', () => {
    expect([VENUS_W % 256, VENUS_H % 256, VENUS_W % CHUNK]).toEqual([0, 0, 0]);
    for (let i = 0; i < 2000; i++) {
      const at = VENUS_LANDERS.map((_, n) => venusSpot(`mayor-${i}`, n + 1));
      for (const [n, p] of at.entries()) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + 2).toBeLessThanOrEqual(VENUS_W);
        expect(Math.abs(venusSite({ ownerId: `mayor-${i}`, n: n + 1 }).lat)).toBeLessThan(56);
        for (const q of at.slice(n + 1)) expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('show a lander from under the clouds on, and its wreck for good', () => {
    const f = { kind: 'venus', ownerId: 'o', n: 2, launchAt: 0, arriveAt: 2000 * MIN, leaveAt: 2127 * MIN } as FlightInfo;
    const d = venusDown(f)!;
    expect(d.at - d.from).toBe(MIN);
    expect(groundLegAt(f, d.from - 1)).toBeNull();
    for (const t of [d.from, d.at, 3000 * MIN, 1e7 * MIN]) expect(groundLegAt(f, t)).toMatchObject({ world: 'venus', way: 'down', x: d.x + 1, y: d.y + 1 });
  });
});

it('each lander brings its own help against fire', () => {
  expect([0, 1, 2, 3, 4].map(wildfireGear)).toEqual([false, true, true, true, true]);
  expect([0, 1, 2, 3, 4].map(fireSensors)).toEqual([false, false, true, true, true]);
  expect([0, 1, 2, 3, 4].map(fireStationRange)).toEqual([12, 12, 12, 14, 14]);
  expect([0, 1, 2, 3, 4].map(fireHelicopters)).toEqual([false, false, false, false, true]);
});

it('what the landers bring is told after them, not before', () => {
  for (const k of ['venusprobe', 'venus'] as const) expect(`${MISSIONS[k].name} ${MISSIONS[k].where} ${MISSIONS[k].does}`).not.toMatch(/fire|learn|city/i);
  expect([0, 1, 2, 3, 4].map(nextLanderBetter), 'the scientists: after the first, till the last').toEqual([false, true, true, true, false]);
  expect(copy.moonPanel.missionAbout.nextLanderBetter).not.toMatch(/fire|\d/i);
});

it("a fire station's card has what its city's landers brought by now", () => {
  const all = [0, 1, 2, 3, 4].map(fireBoons);
  expect(
    all.map((b) => b.length),
    'the fourth is no station’s',
  ).toEqual([0, 1, 2, 3, 3]);
  for (const n of [1, 2, 3]) expect(all[n].slice(0, -1), 'the newest last').toEqual(all[n - 1]);
  expect(all[3][2]).toContain(String(fireStationRange(3)));
});

// Solar flares (flares.ts): the spiral, whom a flare hits and when.
import { describe, it, expect } from 'vitest';
import {
  FLARE_SHOWN_MS,
  SPIRAL,
  STORM_MS,
  STORM_WARN_MS,
  eclipticPlace,
  flareHits,
  footOf,
  lonApart,
  spiralLon,
  stormAt,
  stormNext,
  type FlareInfo,
} from '../src/index.ts';

const DEC19 = Date.parse('2026-12-19T12:00:00Z');

describe('flares', () => {
  it('winds the field about 61 degrees an AU (a 400 km/s wind, a 25.38-day Sun)', () => {
    expect(SPIRAL).toBeGreaterThan(60);
    expect(SPIRAL).toBeLessThan(63);
  });

  it('puts the Earth where it is: opposite the Sun in the sky (mid-December, near longitude 87)', () => {
    const e = eclipticPlace('earth', DEC19);
    expect(e.r).toBeCloseTo(0.984, 2);
    expect(Math.abs(lonApart(e.lon, 87.6))).toBeLessThan(1);
  });

  it("connects the Earth to the Sun's western side, about 60 degrees from the centre of its face", () => {
    const e = eclipticPlace('earth', DEC19);
    expect(lonApart(footOf('earth', DEC19), e.lon)).toBeCloseTo(SPIRAL * e.r, 6);
    // (the field line from there comes back to the Earth)
    expect(Math.abs(lonApart(spiralLon(footOf('earth', DEC19), e.r), e.lon))).toBeLessThan(1e-9);
  });

  it('hits a world when aimed at its field line, not when aimed at its face', () => {
    const foot = footOf('earth', DEC19),
      face = eclipticPlace('earth', DEC19).lon;
    expect(flareHits(foot, 20, DEC19).map((h) => h.world)).toContain('earth');
    expect(flareHits(face, 20, DEC19).map((h) => h.world)).not.toContain('earth');
  });

  it('reaches the Earth after the warning, Mars later, for a storm each', () => {
    const hits = flareHits(footOf('earth', DEC19), 180, DEC19);
    const earth = hits.find((h) => h.world === 'earth')!,
      mars = hits.find((h) => h.world === 'mars')!;
    expect(Math.abs(earth.start - DEC19 - STORM_WARN_MS)).toBeLessThan(STORM_WARN_MS * 0.05);
    expect(mars.start).toBeGreaterThan(earth.start);
    expect(earth.end - earth.start).toBe(STORM_MS);
    expect(mars.end).toBeLessThanOrEqual(DEC19 + FLARE_SHOWN_MS);
  });

  it('a wide flare hits both; a narrow one aimed at one misses the other (they are apart in Dec 2026)', () => {
    expect(flareHits(footOf('earth', DEC19), 180, DEC19)).toHaveLength(2);
    expect(flareHits(footOf('earth', DEC19), 10, DEC19).map((h) => h.world)).toEqual(['earth']);
    expect(flareHits(footOf('mars', DEC19), 10, DEC19).map((h) => h.world)).toEqual(['mars']);
  });

  it('knows the storm on now and the next one', () => {
    const f: FlareInfo = { id: 1, at: DEC19, lon: footOf('earth', DEC19), lat: 10, half: 20, hits: flareHits(footOf('earth', DEC19), 20, DEC19) };
    const h = f.hits[0];
    expect(stormAt([f], 'earth', h.start - 1)).toBeNull();
    expect(stormAt([f], 'earth', h.start)).toEqual(h);
    expect(stormAt([f], 'mars', h.start)).toBeNull();
    expect(stormNext([f], 'earth', DEC19)).toEqual(h);
    expect(stormNext([f], 'earth', DEC19 - 1)).toBeNull(); // (not flashed yet)
    expect(stormNext([f], 'earth', h.end)).toBeNull();
  });
});

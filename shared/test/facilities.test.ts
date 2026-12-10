// Facilities (facilities.ts): when residents start to expect a park and a school, and what counts as a park.
import { describe, it, expect } from 'vitest';
import {
  facilityStrength,
  facilityShortfall,
  FACILITY_ENOUGH,
  isParkLike,
  inTen,
  PARKS_FROM,
  SCHOOLS_FROM,
  FACILITY_RAMP,
  DIRT,
  WOODS,
  RIVER,
  PARKBASE,
  FOUNTAIN,
  ROADS,
  BIG_PARKS,
  PARK_BUILDINGS,
  STADIUMBASE,
  FULLSTADIUM,
  FOOTBALLGAME1,
  POLICESTBASE,
} from '../src/index.ts';

describe('facilities', () => {
  it('come in over FACILITY_RAMP people from their thresholds', () => {
    expect(facilityStrength(PARKS_FROM - 1, PARKS_FROM)).toBe(0);
    expect(facilityStrength(PARKS_FROM, PARKS_FROM)).toBe(0);
    expect(facilityStrength(PARKS_FROM + FACILITY_RAMP / 2, PARKS_FROM)).toBe(0.5);
    expect(facilityStrength(PARKS_FROM + FACILITY_RAMP * 3, PARKS_FROM)).toBe(1);
    expect(SCHOOLS_FROM, 'schools after parks (and after the school milestone at 50,000)').toBeGreaterThan(PARKS_FROM);
  });

  it('stop mattering once enough homes are covered', () => {
    expect(facilityShortfall(0)).toBe(1);
    expect(facilityShortfall(FACILITY_ENOUGH / 2)).toBeCloseTo(0.5);
    expect(facilityShortfall(FACILITY_ENOUGH)).toBe(0);
    expect(facilityShortfall(0.96)).toBe(0);
  });

  it('count parks, standing woods and water as parks, not bare land or roads', () => {
    expect(isParkLike(WOODS)).toBe(true);
    expect(isParkLike(RIVER)).toBe(true);
    expect(isParkLike(PARKBASE)).toBe(true);
    expect(isParkLike(FOUNTAIN)).toBe(true);
    expect(isParkLike(DIRT), 'bulldozed woods are dirt').toBe(false);
    expect(isParkLike(ROADS)).toBe(false);
    for (const k of BIG_PARKS) expect(PARK_BUILDINGS.has(k)).toBe(true);
    expect(PARK_BUILDINGS.has('christmastree'), 'the Christmas tree').toBe(true);
    for (const t of [STADIUMBASE, FULLSTADIUM, FOOTBALLGAME1]) expect(isParkLike(t), `stadium ${t}`).toBe(true);
    expect(isParkLike(POLICESTBASE)).toBe(false);
  });

  it('say how many homes go without', () => {
    expect(inTen(0.4)).toBe('4 in 10');
    expect(inTen(0.01)).toBe('1 in 10');
  });
});

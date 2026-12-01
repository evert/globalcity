import { describe, it, expect } from 'vitest';
import {
  bikeWeather,
  bikeSetForCountry,
  roadSetOf,
  plainRoadId,
  inRoadSet,
  trafficTile,
  ANI_TILE,
  BIKE_GREEN_BASE,
  BIKE_BLUE_BASE,
  ROADS,
  isRoad,
  isWire,
  HROADPOWER,
} from '../src/index.ts';

describe('bike lanes', () => {
  it('colour by country: orange in most of Europe, blue in Japan, else green', () => {
    expect(bikeSetForCountry('Netherlands')).toBe(2);
    expect(bikeSetForCountry('Germany')).toBe(2);
    expect(bikeSetForCountry('Japan')).toBe(3);
    expect(bikeSetForCountry('Russia')).toBe(1);
    expect(bikeSetForCountry('United States of America')).toBe(1);
    expect(bikeSetForCountry(undefined)).toBe(1);
  });

  it('fewer cycle in rain, snow and cold', () => {
    const fine = { rate: 0, snowing: false, temp: 18, snowDepth: 0 };
    expect(bikeWeather(fine)).toBe(1);
    expect(bikeWeather({ ...fine, rate: 1 })).toBeCloseTo(0.7);
    expect(bikeWeather({ ...fine, rate: 5 })).toBeCloseTo(0.4);
    expect(bikeWeather({ ...fine, snowing: true, temp: -2 })).toBeCloseTo(0.25 * 0.6);
    expect(bikeWeather({ ...fine, temp: 5 })).toBeCloseTo(0.85);
  });

  it('road sets mirror the plain roads, traffic frames and animation included', () => {
    const green = inRoadSet(ROADS, 1);
    expect(green).toBe(BIKE_GREEN_BASE + (ROADS - 64));
    expect(roadSetOf(green)).toBe(1);
    expect(plainRoadId(green)).toBe(ROADS);
    expect(isRoad(green)).toBe(true);
    expect(isWire(inRoadSet(HROADPOWER, 3))).toBe(true);
    const heavy = trafficTile(2, 2, 1, 3);
    expect(roadSetOf(heavy)).toBe(3);
    expect(heavy).toBeLessThan(BIKE_BLUE_BASE + 143);
    // animation steps like the plain road's
    expect(plainRoadId(ANI_TILE[heavy])).toBe(ANI_TILE[plainRoadId(heavy)]);
    expect(roadSetOf(ANI_TILE[heavy])).toBe(3);
  });
});

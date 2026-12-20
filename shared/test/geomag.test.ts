// The magnetic latitudes the auroras and the grids that trip in a storm share (geomag.ts), and a city's odds to trip.
import { describe, expect, it } from 'vitest';
import { GRID_TRIP_MAX, GRID_TRIP_WATCHED, gridTripChance, magLat } from '../src/index.ts';

describe('magnetic latitude', () => {
  it('puts the pole at 90 and the far side of it at -90', () => {
    expect(magLat(80.8, -72.6)).toBeCloseTo(90, 5);
    expect(magLat(-80.8, 107.4)).toBeCloseTo(-90, 5);
  });

  it('leans the band towards North America, away from Siberia', () => {
    expect(magLat(55, -100)).toBeGreaterThan(magLat(55, 100) + 5);
  });
});

describe('a city’s odds to trip in a storm', () => {
  const at = (lat: number, lon: number, lines = 100, watched = false): number => gridTripChance(magLat(lat, lon), lines, watched);
  it('only under the aurora band, round either pole', () => {
    expect(at(59.9, 10.7), 'Oslo').toBeGreaterThan(0);
    expect(at(-42.9, 147.3), 'Hobart').toBeGreaterThan(0);
    expect(at(1.3, 103.8), 'Singapore').toBe(0);
    expect(at(40.4, -3.7), 'Madrid').toBe(0);
    expect(at(59.9, 10.7), 'Oslo more than Hobart').toBeGreaterThan(at(-42.9, 147.3));
  });

  it('rises with its power lines, to a cap, and halves with a solar watch probe', () => {
    expect(at(59.9, 10.7, 300)).toBeGreaterThan(at(59.9, 10.7, 10));
    expect(at(59.9, 10.7, 1e6)).toBe(GRID_TRIP_MAX);
    expect(at(59.9, 10.7, 100, true)).toBeCloseTo(at(59.9, 10.7, 100) * GRID_TRIP_WATCHED, 10);
  });
});

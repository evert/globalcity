// Crime (crime.ts): grows with population, falls with a city hall and police near homes, bites from moderate.
import { describe, it, expect } from 'vitest';
import { crimeBite, crimeLandValueLoss, crimeLevel, crimeWord } from '../src/crime.ts';

describe('crime', () => {
  it('grows with population and bites from 15,000 people without police', () => {
    expect(crimeWord(crimeLevel(10_000, false, 0))).toBe('low');
    expect(crimeLevel(15_000, false, 0)).toBeCloseTo(0.25);
    expect(crimeBite(crimeLevel(15_000, false, 0))).toBe(0);
    expect(crimeWord(crimeLevel(30_000, false, 0))).toBe('high');
    expect(crimeBite(crimeLevel(30_000, false, 0))).toBeCloseTo(1 / 3);
    expect(crimeBite(crimeLevel(60_000, false, 0))).toBe(1);
    expect(crimeLevel(500_000, false, 0)).toBe(1);
  });

  it('falls with police near homes and a city hall', () => {
    expect(crimeLevel(1e6, false, 0.9)).toBeCloseTo(0.1); // 90% cover: crime at most 10%
    expect(crimeLevel(60_000, true, 0)).toBeCloseTo(0.6);
    expect(crimeLevel(1e6, true, 0.9)).toBeCloseTo(0.06); // and a city hall takes it lower
    expect(crimeWord(crimeLevel(1e6, false, 0.7))).toBe('moderate'); // 70% cover alone: some
    expect(crimeBite(crimeLevel(1e6, true, 0.7))).toBe(0); // with a city hall: no harm
  });

  it('costs lots outside police cover a land value step when moderate, two when high, three when severe', () => {
    expect([0.24, 0.25, 0.5, 0.8].map(crimeLandValueLoss)).toEqual([0, 1, 2, 3]);
  });

  it('reads as a word', () => {
    expect([0.1, 0.34, 0.5, 0.79, 0.8].map(crimeWord)).toEqual(['low', 'moderate', 'high', 'high', 'severe']);
  });
});

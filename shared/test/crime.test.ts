// Crime (crime.ts): grows with population, falls with a city hall and police near homes, bites past CRIME_FELT.
import { describe, it, expect } from 'vitest';
import { CRIME_FELT, crimeBite, crimeLandValueLoss, crimeLevel, crimeWord } from '../src/crime.ts';

describe('crime', () => {
  it('grows with population and bites from 30,000 people without police', () => {
    expect(crimeLevel(15_000, false, 0)).toBeCloseTo(0.25);
    expect(crimeLevel(30_000, false, 0)).toBeCloseTo(CRIME_FELT);
    expect(crimeBite(crimeLevel(30_000, false, 0))).toBe(0);
    expect(crimeBite(crimeLevel(60_000, false, 0))).toBe(1);
    expect(crimeLevel(500_000, false, 0)).toBe(1);
  });

  it('falls with police near homes and a city hall', () => {
    expect(crimeLevel(60_000, false, 1)).toBeCloseTo(0.3);
    expect(crimeLevel(60_000, true, 0)).toBeCloseTo(0.6);
    expect(crimeLevel(1e6, true, 1)).toBeCloseTo(0.18);
    expect(crimeBite(crimeLevel(1e6, false, 1))).toBe(0); // a big city with police everywhere: no harm
    expect(crimeBite(crimeLevel(1e6, false, 0.5))).toBeCloseTo(0.3);
  });

  it('costs lots outside police cover a land value step, two when severe', () => {
    expect(crimeLandValueLoss(0.49)).toBe(0);
    expect(crimeLandValueLoss(0.5)).toBe(1);
    expect(crimeLandValueLoss(0.8)).toBe(2);
  });

  it('reads as a word: high where it starts to bite, severe where land value loses two steps', () => {
    expect([0.1, 0.34, 0.5, 0.79, 0.8].map(crimeWord)).toEqual(['low', 'moderate', 'high', 'high', 'severe']);
  });
});

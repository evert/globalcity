// Research costs (science.ts): the first technology (bike lanes) takes 40,000 science, about five and a half hours for
// ten universities at standard funding, and each after it takes 1.75 times the science of the one before.
import { describe, it, expect } from 'vitest';
import { TECHS, scienceAt, SCIENCE_PER_STEP, TICK_MS, estimateText } from '../src/index.ts';

describe('research costs', () => {
  it('bike lanes first, at 40,000: ten universities at 100% take about five and a half hours', () => {
    const perHour = 10 * scienceAt(1) * (3_600_000 / TICK_MS);
    expect(SCIENCE_PER_STEP).toBe(1);
    expect(TECHS[0]).toMatchObject({ id: 'bikelanes', need: 40_000, cost: 40_000 });
    expect(TECHS[0].need / perHour).toBeCloseTo(5.56, 2);
    expect(estimateText(TECHS[0].cost, { pool: 0, perHour, universities: 10, top: [] })).toBe('about 6 hours');
    expect(TECHS[1]).toMatchObject({ id: 'fission', need: 70_000, cost: 110_000 });
  });

  it('each next one needs 1.75 times as much, and the pool thresholds add up', () => {
    for (let i = 1; i < TECHS.length; i++) {
      expect(TECHS[i].need / TECHS[i - 1].need).toBeCloseTo(1.75, 3);
      expect(TECHS[i].cost).toBe(TECHS[i - 1].cost + TECHS[i].need);
    }
    // in history's order, but for Space missions (Sputnik, 1957): it keeps its place after Offshore wind, as a world's
    // progress is a place in the list
    const years = TECHS.filter((t) => t.id !== 'spaceflight').map((t) => t.year);
    expect(years).toEqual([...years].sort((a, b) => a - b));
  });
});

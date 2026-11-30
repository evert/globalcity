// Research costs (science.ts): ten universities at standard funding take about twelve hours for the first
// technology, and each after it takes 1.25 times the science of the one before.
import { describe, it, expect } from 'vitest';
import { TECHS, scienceAt, SCIENCE_PER_STEP, TICK_MS, estimateText } from '../src/index.ts';

describe('research costs', () => {
  it('ten universities at 100% take about twelve hours for the first', () => {
    const perHour = 10 * scienceAt(1) * (3_600_000 / TICK_MS);
    expect(SCIENCE_PER_STEP).toBe(1);
    expect(TECHS[0].need / perHour).toBeCloseTo(12, 5);
    expect(estimateText(TECHS[0].cost, { pool: 0, perHour, universities: 10, top: [] })).toBe('about 12 hours');
  });

  it('each next one needs 1.25 times as much, and the pool thresholds add up', () => {
    for (let i = 1; i < TECHS.length; i++) {
      expect(TECHS[i].need / TECHS[i - 1].need).toBeCloseTo(1.25, 3);
      expect(TECHS[i].cost).toBe(TECHS[i - 1].cost + TECHS[i].need);
    }
    expect(TECHS.map((t) => t.year)).toEqual([...TECHS.map((t) => t.year)].sort((a, b) => a - b));
  });
});

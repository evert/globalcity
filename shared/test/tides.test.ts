// The tides (tides.ts): the tidal stream a tidal power plant runs on, from the real Moon and sun.
import { describe, it, expect } from 'vitest';
import { tideShare, TIDAL_TYPICAL_SHARE } from '../src/index.ts';

describe('the tidal stream', () => {
  const HOUR = 3_600_000;
  it('runs and stops four times a lunar day: slack water at high and low tide', () => {
    const t0 = Date.parse('2026-12-05T00:00:00Z');
    const day = Array.from({ length: 25 * 12 }, (_, i) => tideShare(50, -4, t0 + (i * HOUR) / 12)); // every 5 min, 25 h
    let slack = 0;
    for (let i = 1; i < day.length - 1; i++) if (day[i] < day[i - 1] && day[i] <= day[i + 1] && day[i] < 0.1) slack++;
    expect(slack).toBe(4);
    expect(Math.max(...day)).toBeGreaterThan(0.4);
    expect(Math.min(...day)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...day)).toBeLessThanOrEqual(1);
  });

  it('springs are stronger than neaps, and a month averages its typical share', () => {
    // 2026-11-24 full moon (springs), 2026-12-01 last quarter (neaps)
    const peak = (start: number) => Math.max(...Array.from({ length: 13 * 12 }, (_, i) => tideShare(0, 0, start + (i * HOUR) / 12)));
    expect(peak(Date.parse('2026-11-24T00:00:00Z'))).toBeGreaterThan(peak(Date.parse('2026-12-01T00:00:00Z')) * 1.6);
    const t0 = Date.parse('2026-11-01T00:00:00Z');
    let sum = 0;
    const n = 30 * 24 * 4;
    for (let i = 0; i < n; i++) sum += tideShare(10, 30, t0 + i * (HOUR / 4));
    expect(Math.abs(sum / n - TIDAL_TYPICAL_SHARE)).toBeLessThan(0.05);
  });
});

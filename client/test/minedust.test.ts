// The dust over helium 3 mines at work, on the map (minedust.ts).
import { describe, expect, it } from 'vitest';
import { mineSpecks } from '../src/minedust.ts';

const NOW = Date.UTC(2026, 11, 16);

describe('the dust of a helium 3 mine', () => {
  it('stays over the mine, thinner the higher it gets', () => {
    let low = 0,
      high = 0;
    for (let t = 0; t < 60_000; t += 700)
      for (const s of mineSpecks(20, 10, NOW + t)) {
        expect(s.x).toBeGreaterThanOrEqual(20 * 16 - 16);
        expect(s.x).toBeLessThan(28 * 16 + 16);
        if (s.y > 12 * 16) continue; // (the spoil heap's)
        if (s.y > 10 * 16) low++;
        else high++;
      }
    expect(high).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(high);
  });
  it('is the same at the same time', () => {
    expect(mineSpecks(20, 10, NOW)).toEqual(mineSpecks(20, 10, NOW));
    expect(mineSpecks(20, 10, NOW)).not.toEqual(mineSpecks(20, 10, NOW + 400));
  });
});

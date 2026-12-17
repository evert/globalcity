// Dust thrown by helium 3 mines at work, on the map (minedust.ts).
import { describe, expect, it } from 'vitest';
import { mineSpecks } from '../src/minedust.ts';

const NOW = Date.UTC(2026, 11, 16);

describe('the dust of a helium 3 mine', () => {
  it('comes down mostly on the arrays in reach, on their panels', () => {
    const array = { x: 30, y: 12, w: 2, h: 2 };
    let on = 0,
      down = 0;
    for (let t = 0; t < 60_000; t += 900)
      for (const s of mineSpecks(20, 10, [array], NOW + t)) {
        if (s.z > 0) continue;
        down++;
        if (s.x >= 30 * 16 && s.x < 32 * 16 && s.y >= 12 * 16 && s.y < 14 * 16) on++;
      }
    expect(on / down).toBeGreaterThan(0.5);
    expect(on).toBeLessThan(down);
  });
  it('flies smoothly: the same at the same time, a little further a frame later', () => {
    expect(mineSpecks(20, 10, [], NOW)).toEqual(mineSpecks(20, 10, [], NOW));
    const a = mineSpecks(20, 10, [], NOW),
      b = mineSpecks(20, 10, [], NOW + 80);
    const moved = a.filter((s, i) => Math.hypot(s.x - b[i].x, s.y - b[i].y) < 8);
    expect(moved.length).toBeGreaterThanOrEqual(a.length - 2);
  });
});

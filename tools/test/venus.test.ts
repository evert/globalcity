// The Venus puzzle on the real map (docs/venus.md): every request can be done, by more than one plan. Skipped without the
// world's data.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { VenusTask } from '@globalcity/shared';

const there = existsSync(resolve(import.meta.dirname, '../../data/world-venus/roughness.bin'));
describe.skipIf(!there)('the Venus puzzle on the real map', () => {
  it('has every request within reach at most places that are right for it', { timeout: 120_000 }, async () => {
    const { LIST, activity, sites, solve } = await import('../src/venus-bots.ts');
    const { spotAt } = await import('../../server/src/venusrun.ts');
    const { SHIP_HOLD } = await import('@globalcity/shared');
    let a = 7;
    const r = (): number => (a = (a * 16807) % 2147483647) / 2147483647;
    const where: Record<VenusTask, readonly { x: number; y: number }[] | null> = {
      ...{ frost: LIST.frost, twice: LIST.highTop, late: LIST.low, gas: null, smoke: null, peak: LIST.peak, channel: LIST.channel },
      ...{ floor: LIST.floor, mountain: LIST.mountain, folds: LIST.folds, quakes: LIST.rift, hour: LIST.highTop, high: LIST.highTop, low: LIST.low },
    };
    for (const q of Object.keys(where) as VenusTask[]) {
      let can = 0;
      for (let i = 0; i < 10; i++) {
        const act = activity(r),
          list = where[q] ?? sites.vents(act.volcano);
        if (solve(spotAt(sites, act, list[Math.floor(r() * list.length)]), [q], SHIP_HOLD, 1, 2).length > 1) can++;
      }
      expect(can, q).toBeGreaterThanOrEqual(5);
    }
  });
});

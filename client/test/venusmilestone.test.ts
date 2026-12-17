// Venus' row in the Milestones panel (venusmilestone.ts): its steps, and no word of a reward before the city has it.
import { describe, expect, it } from 'vitest';
import { VENUS_LANDERS, type MyVenus, type VenusAsk } from '@globalcity/shared';
import { venusProgress } from '../src/venusmilestone.ts';

const ASKS: VenusAsk[] = ['peak', 'smoke', 'rocks', 'airs'];
const work = (answered: number, past = 0, open = true): MyVenus => ({
  asks: ASKS.slice(past).map((ask, i) => ({ ask, have: [], done: i < answered })),
  past,
  ship: null,
  records: [],
  working: false,
  open,
});

describe('Venus’ milestone', () => {
  it('has no row before the city’s first ship got there', () => {
    for (const mine of [undefined, null, work(0, 0, false)]) expect(venusProgress(mine, false)).toBeNull();
  });

  it('goes by quarters, with what each answer brought and nothing of the rest', () => {
    for (let n = 0; n <= 4; n++) {
      const v = venusProgress(work(n), n === 4)!;
      expect(v.steps).toEqual([25, 50, 75, 100].map((pct, i) => ({ pct, on: i < n })));
      expect(v.rewards.map((r) => r.name)).toEqual(VENUS_LANDERS.slice(0, n).map((r) => r.name));
      const said = JSON.stringify(v);
      for (const r of VENUS_LANDERS.slice(n)) for (const text of [r.name, r.does, r.news]) expect(said).not.toContain(text);
    }
  });

  it('counts a request that has gone from the game', () => {
    expect(venusProgress(work(1, 1), false)!.steps.filter((s) => s.on)).toHaveLength(2);
  });

  it('stays once it is reached, with the landers switched off too', () => {
    const v = venusProgress(null, true)!;
    expect(v.done && v.steps.every((s) => s.on)).toBe(true);
    expect(v.rewards).toHaveLength(4);
  });
});

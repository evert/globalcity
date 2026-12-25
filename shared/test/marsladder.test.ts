// The Milestones panel shows a Mars base's milestones one to do at a time (marsmilestone.ts MARS_LADDER, upToNext).
import { describe, expect, it } from 'vitest';
import { MARSBASE_MILESTONE, MARS_LADDER, MARS_PEOPLE, MARS_STEPS, STEEL_MILESTONE, SUSTAINED_MILESTONE, TRAINING_MILESTONE, upToNext } from '../src/index.ts';

describe('the Mars milestones shown', () => {
  it('has every one of them, once', () => {
    const all = [TRAINING_MILESTONE, ...MARS_STEPS, MARSBASE_MILESTONE, ...MARS_PEOPLE, STEEL_MILESTONE, SUSTAINED_MILESTONE].map((m) => m.id);
    expect([...MARS_LADDER].sort()).toEqual([...all].sort());
  });
  it('shows what the city has and only the next one', () => {
    for (let n = 0; n <= MARS_LADDER.length; n++) expect(upToNext(MARS_LADDER, MARS_LADDER.slice(0, n))).toEqual(MARS_LADDER.slice(0, n + 1));
  });
  it('keeps one earned out of order, with the first one missed as the next', () => {
    const had = MARS_LADDER.filter((id) => id !== STEEL_MILESTONE.id && id !== SUSTAINED_MILESTONE.id);
    expect(upToNext(MARS_LADDER, had)).toEqual(MARS_LADDER.filter((id) => id !== SUSTAINED_MILESTONE.id));
  });
});

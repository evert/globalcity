// A fire's news takes the mayor to a fire burning now (firespot.ts), not one put out since.
import { describe, expect, it } from 'vitest';
import { copy } from '@globalcity/shared';
import { fireSpot, isFireNews } from '../src/firespot.ts';

describe('where a fire’s news goes', () => {
  const at = { x: 100, y: 100 };
  it('to its own fire while it burns', () => {
    expect(fireSpot(at, [{ x: 101, y: 100 }, at, { x: 300, y: 300 }], true)).toEqual(at);
  });
  it('once that is out, to the nearest fire still burning', () => {
    expect(
      fireSpot(
        at,
        [
          { x: 300, y: 300 },
          { x: 104, y: 98 },
          { x: 90, y: 90 },
        ],
        true,
      ),
    ).toEqual({ x: 104, y: 98 });
  });
  it('with nothing burning, or its plot not loaded, to where it was', () => {
    expect(fireSpot(at, [], true)).toEqual(at);
    expect(fireSpot(at, [{ x: 300, y: 300 }], false)).toEqual(at);
  });
  it('only for news of a fire', () => {
    expect(isFireNews(copy.cityEvents.outbreak.fireBlazeBrokeOutIn)).toBe(true);
    expect(isFireNews(copy.cityEvents.fireStep.fireOut)).toBe(false);
  });
});

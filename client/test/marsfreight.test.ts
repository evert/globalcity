// Mars' track in its sheet (marsfreight.ts).
import { describe, expect, it } from 'vitest';
import { HRAILROAD, LHPOWER, LHRAIL, LVRAIL, LVRAIL2, LVRAIL10, RAILHPOWERV, RAILVPOWERH, RAIL_DIAGONAL_BASE } from '@globalcity/shared';
import { trackFrame } from '../src/marsfreight.ts';

describe('track on Mars', () => {
  it('is drawn by the sides it joins', () => {
    expect(trackFrame(LHRAIL)).toEqual({ x: 10, y: 0 });
    expect(trackFrame(LVRAIL)).toEqual({ x: 5, y: 0 });
    expect(trackFrame(LVRAIL2)).toEqual({ x: 3, y: 0 });
    expect(trackFrame(LVRAIL10)).toEqual({ x: 15, y: 0 });
  });
  it('goes straight over a power line', () => {
    expect(trackFrame(RAILHPOWERV)).toEqual({ x: 10, y: 0 });
    expect(trackFrame(RAILVPOWERH)).toEqual({ x: 5, y: 0 });
  });
  it('has its diagonals in the second row, and nothing for what is no track', () => {
    expect(trackFrame(RAIL_DIAGONAL_BASE + 11)).toEqual({ x: 11, y: 1 });
    expect(trackFrame(LHPOWER)).toBeNull();
    expect(trackFrame(HRAILROAD)).toBeNull();
  });
});

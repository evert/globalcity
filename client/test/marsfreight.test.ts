// Mars' track in its sheet (marsfreight.ts).
import { describe, expect, it } from 'vitest';
import {
  HRAILROAD,
  LHPOWER,
  LHRAIL,
  LVRAIL,
  LVRAIL2,
  LVRAIL10,
  PIPEBASE,
  PIPEHPOWERV,
  PIPEHRAILV,
  PIPEVRAILH,
  LVPOWER,
  DIRT,
  RAILHPOWERV,
  RAILVPOWERH,
  RAIL_DIAGONAL_BASE,
} from '@globalcity/shared';
import { pipeFrame, trackFrame, underLine } from '../src/marsfreight.ts';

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
  it('goes over a pipe, and the pipe with it', () => {
    expect([trackFrame(PIPEHRAILV), trackFrame(PIPEVRAILH)]).toEqual([
      { x: 5, y: 0 },
      { x: 10, y: 0 },
    ]);
    expect([PIPEBASE + 7, PIPEHPOWERV, PIPEVRAILH, LHRAIL].map(pipeFrame)).toEqual([{ x: 7, y: 0 }, { x: 0, y: 1 }, { x: 3, y: 1 }, null]);
    expect([underLine(PIPEHPOWERV), underLine(PIPEHRAILV), underLine(RAILVPOWERH)]).toEqual([LVPOWER, DIRT, LHPOWER]);
  });
  it('has its diagonals in the second row, and nothing for what is no track', () => {
    expect(trackFrame(RAIL_DIAGONAL_BASE + 11)).toEqual({ x: 11, y: 1 });
    expect(trackFrame(LHPOWER)).toBeNull();
    expect(trackFrame(HRAILROAD)).toBeNull();
  });
});

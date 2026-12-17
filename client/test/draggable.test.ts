// Where a sheet along the bottom of a phone comes to rest when it is let go (client draggable.ts).
import { expect, it } from 'vitest';
import { sheetStop } from '../src/draggable.ts';

const at = { folded: 47, half: 234, full: 437 };
it('rests at the nearest stop, or the next one the way it was flicked', () => {
  expect(sheetStop(at, 100, 0)).toBe('folded');
  expect(sheetStop(at, 200, 0)).toBe('half');
  expect(sheetStop(at, 400, 0)).toBe('full');
  expect(sheetStop(at, 60, 1)).toBe('half');
  expect(sheetStop(at, 300, 1)).toBe('full');
  expect(sheetStop(at, 420, -1)).toBe('half');
  expect(sheetStop(at, 200, -1)).toBe('folded');
  expect(sheetStop(at, at.full, 1)).toBe('full');
  expect(sheetStop(at, at.folded, -1)).toBe('folded');
});

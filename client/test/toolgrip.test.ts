// Where a dragged toolbar may go (client toolgrip.ts): kept on the screen, below the top bar.
import { expect, it } from 'vitest';
import { keepOn } from '../src/toolgrip.ts';

it('keeps the toolbar whole across, its top below the top bar and above the bottom', () => {
  expect(keepOn(300, 200, 160, 1280, 800, 40)).toEqual({ x: 300, y: 200 });
  expect(keepOn(-50, 10, 160, 1280, 800, 40)).toEqual({ x: 0, y: 44 });
  expect(keepOn(1250, 790, 160, 1280, 800, 40)).toEqual({ x: 1120, y: 720 });
  expect(keepOn(100.4, 300.6, 160, 1280, 800, 40)).toEqual({ x: 100, y: 301 });
});

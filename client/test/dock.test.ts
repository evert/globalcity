// Each world's dock (worlddefs.ts dock, ui.ts refreshDock): its own buttons in its own order, none of another world's.
import { expect, it } from 'vitest';
import { WORLD_IDS } from '@globalcity/shared';
import { WORLD_DEFS } from '../src/worlddefs.ts';

it("every world has its own way home, and only the Earth has the city's Budget and the World stats", () => {
  for (const w of WORLD_IDS) {
    const dock = WORLD_DEFS[w].dock;
    // (Mars' is its Rover panel's button, which flies to my rover)
    expect(
      dock.filter((k) => k.startsWith('my')),
      w,
    ).toHaveLength(w === 'mars' ? 0 : 1);
    expect(new Set(dock).size, w).toBe(dock.length);
    const earthOnly = dock.filter((k) => k === 'myCity' || k === 'budget' || k === 'worldStats');
    expect(earthOnly, w).toEqual(w === 'earth' ? ['myCity', 'budget', 'worldStats'] : []);
  }
});

it("Venus and Mars start with their own panel, Venus' then what's mine there; Mars has no My rover beside its Rover", () => {
  expect(WORLD_DEFS.venus.dock.slice(0, 2)).toEqual(['venus', 'myLanders']);
  expect(WORLD_DEFS.mars.dock[0]).toBe('rover');
  expect(WORLD_DEFS.mars.dock.some((k) => k.startsWith('my'))).toBe(false);
  expect(WORLD_DEFS.venus.dock.at(-1)).toBe('venusStats');
  expect(WORLD_DEFS.mars.dock.at(-1)).toBe('marsStats');
});

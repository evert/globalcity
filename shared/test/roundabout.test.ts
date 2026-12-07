// Roundabouts (roundabout.ts): a ring of 8 roads round a non-road tile, with 3 or 4 exits from the middle of its sides.
import { describe, it, expect } from 'vitest';
import {
  roundaboutAt,
  roundaboutTile,
  roundaboutClass,
  ROUNDABOUT_BASE,
  ROADS,
  ROADS2,
  DIRT,
  HBRIDGE,
  HROADPOWER,
  BIKE_GREEN_BASE,
  ROADBASE,
  ZONEBIT,
  RIVER,
} from '../src/index.ts';

const green = (id: number): number => id - ROADBASE + BIKE_GREEN_BASE;

/** A 9x9 map of dirt with a ring round (4, 4) and exits on the sides `exits` ('NESW'). */
function map(exits: string, ring = ROADS): Map<string, number> {
  const m = new Map<string, number>();
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) m.set(`${x},${y}`, DIRT);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) m.set(`${4 + dx},${4 + dy}`, ring);
  const at: Record<string, [number, number]> = { N: [4, 2], E: [6, 4], S: [4, 6], W: [2, 4] };
  for (const s of exits) m.set(`${at[s][0]},${at[s][1]}`, s === 'N' || s === 'S' ? ROADS2 : ROADS);
  return m;
}
const getter = (m: Map<string, number>) => (x: number, y: number) => m.get(`${x},${y}`);

describe('roundabouts', () => {
  it('need a ring of 8 roads round a non-road tile, with 3 or 4 exits', () => {
    expect(roundaboutAt(getter(map('NESW')), 4, 4)).toEqual({ set: 0, exits: 15 });
    expect(roundaboutAt(getter(map('NES')), 4, 4)).toEqual({ set: 0, exits: 7 });
    expect(roundaboutAt(getter(map('NS')), 4, 4), 'two exits: just roads').toBeNull();
    const block = map('NESW');
    block.set('4,4', ROADS);
    expect(roundaboutAt(getter(block), 4, 4), 'a 3x3 of roads').toBeNull();
    const gap = map('NESW');
    gap.set('5,5', DIRT);
    expect(roundaboutAt(getter(gap), 4, 4), 'a ring with a gap').toBeNull();
    const pond = map('NESW');
    pond.set('4,4', RIVER);
    expect(roundaboutAt(getter(pond), 4, 4), 'water in the middle').toBeNull();
  });

  it('break when another road touches the ring, or a ring tile is a bridge or a power line crossing', () => {
    const extra = map('NESW');
    extra.set('2,3', ROADS);
    expect(roundaboutAt(getter(extra), 4, 4)).toBeNull();
    for (const odd of [HBRIDGE, HROADPOWER]) {
      const m = map('NESW');
      m.set('4,3', odd);
      expect(roundaboutAt(getter(m), 4, 4)).toBeNull();
    }
  });

  it('have bike lanes when every ring road has them', () => {
    expect(roundaboutAt(getter(map('NESW', green(ROADS))), 4, 4)).toEqual({ set: 1, exits: 15 });
    const mixed = map('NESW', green(ROADS));
    mixed.set('3,3', ROADS);
    expect(roundaboutAt(getter(mixed), 4, 4)?.set).toBe(0);
  });

  it('draw each of the 9 tiles from its art slot, a side by its own exit', () => {
    const g = getter(map('NES', green(ROADS)));
    const base = ROUNDABOUT_BASE + 16;
    expect(roundaboutTile(g, 3, 3)).toBe(base + 0); // NW corner
    expect(roundaboutTile(g, 5, 5)).toBe(base + 2); // SE corner
    expect(roundaboutTile(g, 4, 4)).toBe(base + 4); // the island
    expect(roundaboutTile(g, 4, 3)).toBe(base + 6); // N, with its exit
    expect(roundaboutTile(g, 3, 4)).toBe(base + 11); // W, closed
    expect(roundaboutTile(g, 4, 2), 'an exit road stays a road').toBeNull();
    expect(roundaboutTile(getter(map('NS')), 3, 3)).toBeNull();
  });

  it('tell traffic apart from changes that matter', () => {
    expect(roundaboutClass(ROADS)).toBe(3);
    expect(roundaboutClass(green(ROADS))).toBe(4);
    expect(roundaboutClass(HBRIDGE)).toBe(2);
    expect(roundaboutClass(DIRT)).toBe(1);
    expect(roundaboutClass(DIRT | ZONEBIT)).toBe(0);
  });
});

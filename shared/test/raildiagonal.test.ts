// Diagonal track (raildiagonal.ts): a look for rail corners that alternate.
import { describe, it, expect } from 'vitest';
import { LHRAIL, LVRAIL, LVRAIL2, LVRAIL3, LVRAIL4, LVRAIL5, PWRBIT, RAIL_DIAGONAL_BASE, artKind, railDiagonalTile } from '../src/index.ts';

/** A map of letters: - | straights, L N+E, r E+S, 7 S+W, J N+W. */
function map(...rows: string[]) {
  const kinds: Record<string, number> = { '-': LHRAIL, '|': LVRAIL, L: LVRAIL2, r: LVRAIL3, '7': LVRAIL4, J: LVRAIL5, '.': 0 };
  return (x: number, y: number): number | undefined => {
    const c = rows[y]?.[x];
    return c === undefined ? undefined : kinds[c] | PWRBIT; // (a tile's flags make no difference)
  };
}
const part = (corner: number, p: number): number => RAIL_DIAGONAL_BASE + corner * 3 + p;

describe('diagonal track', () => {
  it('runs down a staircase, bending at its ends', () => {
    const get = map('--7..', '..L7.', '...L7', '....|');
    expect(railDiagonalTile(get, 2, 0)).toBe(part(2, 0)); // on to the south, straight to the west
    expect(railDiagonalTile(get, 2, 1)).toBe(part(0, 2)); // on both ways
    expect(railDiagonalTile(get, 3, 1)).toBe(part(2, 2));
    expect(railDiagonalTile(get, 4, 2)).toBe(part(2, 1));
    expect(railDiagonalTile(get, 0, 0), 'straight track stays').toBeNull();
    expect(railDiagonalTile(get, 4, 3)).toBeNull();
  });
  it('and the other way', () => {
    const get = map('..r-', '.rJ.', '-J..');
    expect(railDiagonalTile(get, 2, 0)).toBe(part(1, 1));
    expect(railDiagonalTile(get, 1, 1)).toBe(part(1, 1 + 1));
    expect(railDiagonalTile(get, 2, 1)).toBe(part(3, 2));
    expect(railDiagonalTile(get, 1, 2)).toBe(part(3, 0));
  });
  it('leaves a corner on its own, and a turn back, their curves', () => {
    expect(railDiagonalTile(map('-7', '.|'), 1, 0)).toBeNull();
    expect(railDiagonalTile(map('-7', '-J'), 1, 0)).toBeNull();
    // the next tile not loaded yet
    expect(railDiagonalTile(map('-7'), 1, 0)).toBeNull();
  });
  it('has its pictures in the sheet', () => {
    for (let k = 0; k < 12; k++) expect(artKind(RAIL_DIAGONAL_BASE + k)).toBe(RAIL_DIAGONAL_BASE + k);
  });
});

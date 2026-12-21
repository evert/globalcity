// Diagonal track: rail corners that alternate (a staircase) are drawn as one straight track at 45 degrees
// (art/prototype/roads/diagonal_rail.py). It is only a look, as roundabouts are (roundabout.ts): to the game they stay
// the corners they are. A corner on its own keeps its curve.
import { LOMASK, LVRAIL2, RAIL_DIAGONAL_BASE } from './tiles.ts';

type Get = (x: number, y: number) => number | undefined;

/** The corners LVRAIL2.. link N+E, E+S, S+W, N+W: where their two neighbours are. */
const ARMS: readonly (readonly [number, number])[][] = [
  [
    [0, -1],
    [1, 0],
  ],
  [
    [1, 0],
    [0, 1],
  ],
  [
    [0, 1],
    [-1, 0],
  ],
  [
    [0, -1],
    [-1, 0],
  ],
];
/** Which rail corner tile `v` is, 0 to 3; -1: none. */
export const railCorner = (v: number): number => {
  const k = (v & LOMASK) - LVRAIL2;
  return k >= 0 && k < 4 ? k : -1;
};
/** The picture of diagonal track to draw for the rail corner at (x, y) in place of its own; null: it isn't part of a
 *  staircase. A tile not loaded counts as none. */
export function railDiagonalTile(get: Get, x: number, y: number): number | null {
  const v = get(x, y),
    c = v === undefined ? -1 : railCorner(v);
  if (c < 0) return null;
  let on = 0;
  for (let i = 0; i < 2; i++) {
    const [dx, dy] = ARMS[c][i],
      n = get(x + dx, y + dy);
    // (the track goes on slanting into the corner that turns the other way)
    if (n !== undefined && railCorner(n) === (c + 2) % 4) on |= 1 << i;
  }
  return on ? RAIL_DIAGONAL_BASE + c * 3 + on - 1 : null;
}

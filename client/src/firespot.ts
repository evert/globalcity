// Where a fire's news (its toast, its inbox line) takes the mayor: the fire it is about while it burns; once that is
// out, the nearest fire still burning in the city; with none, where it was.
import { copy } from '@globalcity/shared';

type XY = { x: number; y: number };

/** Is this news of a fire breaking out? */
export const isFireNews = (msg: string): boolean => msg === copy.cityEvents.outbreak.fireBlazeBrokeOutIn;

/** `burning`: the tiles burning now in the city's loaded plots; `seen`: whether the plot of `at` is loaded (if not,
 *  whether it still burns can't be told, so it is where to go). */
export function fireSpot(at: XY, burning: readonly XY[], seen: boolean): XY {
  if (!seen || !burning.length) return at;
  let best = burning[0],
    bd = Infinity;
  for (const f of burning) {
    const d = (f.x - at.x) ** 2 + (f.y - at.y) ** 2;
    if (d < bd) {
      bd = d;
      best = f;
      if (d === 0) break;
    }
  }
  return best;
}

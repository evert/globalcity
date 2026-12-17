// What Venus' row in the Milestones panel says (ui.ts venusRow): how many of the city's four requests are answered, and
// what those brought. Nothing of what is still to come is in it.
import { VENUS_LANDERS, type MyVenus } from '@globalcity/shared';

export interface VenusProgress {
  /** a step for each request: the milestone's percentage there, and whether the city has got that far */
  steps: { pct: number; on: boolean }[];
  /** what the answers brought, the first to the last */
  rewards: { name: string; does: string }[];
  done: boolean;
}
/** `mine`: the city's work on Venus; `done`: it has the milestone. Null: no row, as no ship of the city has got there. */
export function venusProgress(mine: MyVenus | null | undefined, done: boolean): VenusProgress | null {
  if (!done && !mine?.open) return null;
  const all = VENUS_LANDERS.length,
    n = done ? all : Math.min(all, mine!.past + mine!.asks.filter((a) => a.done).length);
  return {
    steps: VENUS_LANDERS.map((_, i) => ({ pct: Math.round((100 * (i + 1)) / all), on: i < n })),
    rewards: VENUS_LANDERS.slice(0, n).map(({ name, does }) => ({ name, does })),
    done,
  };
}

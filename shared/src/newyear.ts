// New Year: at midnight on January 1 where a city lies (its real time zone, server newyear.ts), fireworks go up over it
// for NEW_YEAR_MS, and everyone playing hears which cities are celebrating. The server says which cities and when; the
// shells themselves are each page's own (client fireworks.ts), the same ones at the same moment.

/** The fireworks over a city last this long (ms). */
export const NEW_YEAR_MS = 10 * 60_000;
/** The pages hear of a city this long before its midnight, so that the first shell goes up on the stroke. */
export const NEW_YEAR_AHEAD_MS = 60_000;

/** A city seeing in the new year: `x`, `y` its middle (tiles), `at` its midnight (ms epoch, the server's clock). */
export interface NewYearCity {
  id: string;
  x: number;
  y: number;
  at: number;
}

// Steel: industry makes it, every rocket launched takes some, and cities sell it to each other (goods.ts, trade.ts).

/** Tonnes a real day for each unit of industry (PlayerStats.indPop): a city of a million has about 1,500 of them. */
export const STEEL_DAY_PER_IND = 0.02;
/** Tonnes in each rocket (server LAUNCH_STEEL). */
export const LAUNCH_STEEL_T = 50;
/** A city's steel: in stock, and made a day (whole tonnes). */
export interface SteelStats {
  t: number;
  day: number;
}
export const steelDay = (industry: number): number => industry * STEEL_DAY_PER_IND;

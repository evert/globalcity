// Steel: industry makes it, every rocket launched takes some, and cities sell it to each other (goods.ts, trade.ts).

/** Tonnes a real day for each unit of industry (PlayerStats.indPop): a city of a million has about 1,500 of them. */
export const STEEL_DAY_PER_IND = 0.04; // (doubled for now, Dec 23, the user; was 0.02)
/** Tonnes in a rocket, by its size (launchplaces.ts; server LAUNCH_STEEL: the same in each). */
export type RocketSize = 'small' | 'medium' | 'heavy';
export const ROCKET_STEEL_T: Record<RocketSize, number> = { small: 10, medium: 25, heavy: 50 };
export const steelDay = (industry: number): number => industry * STEEL_DAY_PER_IND;

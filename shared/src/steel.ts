// Steel: industry makes it, every rocket launched takes some, and cities sell it to each other (goods.ts, trade.ts).

/** Tonnes a real day for each unit of industry (PlayerStats.indPop): a city of a million has about 1,500 of them. */
// (Dec 23, the user: about 3 full Moon landers a day; so a city of a million makes 150 t. Was 0.02)
export const STEEL_DAY_PER_IND = 0.1;
/** Tonnes in a rocket, by its size (launchplaces.ts; server LAUNCH_STEEL: the same in each). */
export type RocketSize = 'small' | 'medium' | 'heavy';
export const ROCKET_STEEL_T: Record<RocketSize, number> = { small: 10, medium: 25, heavy: 50 };
export const steelDay = (industry: number): number => industry * STEEL_DAY_PER_IND;

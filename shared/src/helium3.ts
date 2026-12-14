// Helium 3 (docs/moon-survival.md, docs/rockets.md): mined at Moon bases (lunarlife.ts HE3_KG_DAY), flown home by
// the landers that leave a base (server/src/moonbases.ts), and kept in its city's stock on the Earth, bounded here.

/** The most helium 3 a city keeps on the Earth, kg: what a lander brings beyond that is lost. */
export const HE3_CITY_MAX_KG = 200;

// ---- fusion power (tools.ts FUSION_POWER, server/src/sim.ts he3Step) ----
/** A fusion plant burns this much helium 3 a real day while it stands, kg, and makes nothing without it. About right
 *  for its 3 GW: deuterium and helium 3 give about 70 GWh of power a kilogram of helium 3. */
export const FUSION_BURN_KG_DAY = 1;
/** The world market's fixed price for helium 3, $ a kg: cities short of it for their fusion plants buy it, steadily,
 *  from cities with more than they need, as power is traded on a grid. */
export const HE3_PRICE = 500_000;
/** A city keeps this many days of its own fusion plants' burn and sells only what it has beyond that. */
export const HE3_KEEP_DAYS = 7;
/** What a city with `plants` fusion plants keeps back from the market, kg. */
export const he3Keep = (plants: number): number => plants * FUSION_BURN_KG_DAY * HE3_KEEP_DAYS;

/** A city's helium 3, in its stats: shown once it has some or has a fusion plant. */
export interface He3Stats {
  /** in stock, kg */
  kg: number;
  /** fusion plants standing */
  plants: number;
  /** the share of their burn they got this step (0: no helium 3, no power) */
  fuel: number;
  /** bought from and sold to other cities, kg a day at this step's rate */
  buyKgDay: number;
  sellKgDay: number;
}

/** An amount of helium 3: "0.4 kg", "12.5 kg", "140 kg". */
export function fmtHe3(kg: number): string {
  const v = Math.max(0, kg);
  return `${v >= 100 ? Math.round(v) : v >= 0.05 || v === 0 ? +v.toFixed(1) : +v.toFixed(2)} kg`;
}

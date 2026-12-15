// Helium 3 (docs/moon-survival.md, docs/rockets.md): mined at Moon bases (lunarlife.ts HE3_KG_DAY), flown home by
// the landers that leave a base (server/src/moonbases.ts), and kept in its city's stock on the Earth, bounded here.

/** The most helium 3 a city keeps on the Earth, kg: what a lander brings beyond that is lost. */
export const HE3_CITY_MAX_KG = 200;

// ---- fusion power (tools.ts FUSION_POWER, server/src/sim.ts he3Step) ----
/** A fusion plant burns this much helium 3 a real day while it stands, kg, and makes nothing without it. About right
 *  for its 3 GW: deuterium and helium 3 give about 70 GWh of power a kilogram of helium 3. A city's plants run only on
 *  its own stock: there is no trade in it. */
export const FUSION_BURN_KG_DAY = 1;

/** A city's helium 3, in its stats: shown once it has some or has a fusion plant. */
export interface He3Stats {
  /** in stock, kg */
  kg: number;
  /** fusion plants standing */
  plants: number;
  /** the share of their burn they got this step (0: no helium 3, no power) */
  fuel: number;
}

/** An amount of helium 3: "0.4 kg", "12.5 kg", "140 kg". */
export function fmtHe3(kg: number): string {
  const v = Math.max(0, kg);
  return `${v >= 100 ? Math.round(v) : v >= 0.05 || v === 0 ? +v.toFixed(1) : +v.toFixed(2)} kg`;
}

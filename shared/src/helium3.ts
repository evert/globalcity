// Helium 3 (docs/moon-survival.md, docs/rockets.md): mined at Moon bases (lunarlife.ts HE3_KG_DAY), flown home by
// the landers that leave a base (server/src/moonbases.ts), and kept in its city's stock on the Earth, bounded here.
import { copy } from './copy/index.ts';

/** The most helium 3 a city keeps on the Earth, kg: what a lander brings beyond that is lost. */
export const HE3_CITY_MAX_KG = 200;

// ---- fusion power (tools.ts FUSION_POWER, server/src/sim.ts he3Step) ----
/** A fusion plant burns this much helium 3 a real day while it stands, kg, and makes nothing without it. About right
 *  for its 3 GW: deuterium and helium 3 give about 70 GWh of power a kilogram of helium 3. A city's plants run only on
 *  its own stock: mined at its Moon base, or bought (trade.ts). */
export const FUSION_BURN_KG_DAY = 1;

/** The helium 3 milestone (a special one, like the Moon base's, and the next after it): the city's own Moon base has
 *  mined some, any amount. It unlocks the fusion plant, which the city's toolbar hides until then (tools.ts
 *  toolHidden), researched or not: nothing about this one says so before it's earned. Kept for good (PlayerRecord.helium3). */
export const HELIUM3_MILESTONE = {
  id: 'helium3',
  name: copy.moonBuildings.helium3Milestone.name,
  unlock: copy.moonBuildings.helium3Milestone.unlock,
} as const;
/** The one after it: the city's own fusion plant powers it for the first time (sim.ts settleGrid). It unlocks nothing.
 *  Kept for good (PlayerRecord.fusionPower). */
export const FUSION_MILESTONE = {
  id: 'fusionpower',
  name: copy.moonBuildings.fusionMilestone.name,
  unlock: copy.moonBuildings.fusionMilestone.unlock,
} as const;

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

/** The helium 3 a text speaks of, kg: none when there's too little to show (fmtHe3 gives "0 kg"). */
export function shownHe3(kg = 0): number {
  return fmtHe3(kg) === fmtHe3(0) ? 0 : kg;
}

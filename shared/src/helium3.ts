// Helium 3 (docs/moon-survival.md, docs/rockets.md): mined at Moon bases (lunarlife.ts HE3_KG_DAY), flown home by
// the landers that leave a base (server/src/moonbases.ts), and kept in its city's stock on the Earth, bounded here.

/** The most helium 3 a city keeps on the Earth, kg: what a lander brings beyond that is lost. */
export const HE3_CITY_MAX_KG = 200;

/** An amount of helium 3: "0.4 kg", "12.5 kg", "140 kg". */
export function fmtHe3(kg: number): string {
  const v = Math.max(0, kg);
  return `${v >= 100 ? Math.round(v) : v >= 0.05 || v === 0 ? +v.toFixed(1) : +v.toFixed(2)} kg`;
}

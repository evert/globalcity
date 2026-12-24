// A farm's climate, anywhere on Earth: each month's normal temperature and rain, worked out from the place's
// Koppen-Geiger class (tools/src/gen-farmclimate.ts packs the classes, one a plot, in server/src/koppen.ts) and its latitude. A class says how warm its
// warmest and coldest months are and when it rains; within a class, places nearer the pole are colder, in winter most.
import { FARM_MONTH, type FarmPlace } from './farm.ts';

/** [typical latitude, warmest and coldest month there (degC), rain a year (mm), when it falls (-1 all in winter, 1 all in
 *  summer), share of days with rain] of Koppen classes 1-30 (Beck et al. 2023: 1 Af ... 30 EF) */
// prettier-ignore
const CLASS: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 27, 25.5, 2400, 0, 0.55], [10, 28, 25, 2300, 0.55, 0.45], [12, 28, 23, 1250, 0.85, 0.3], // Af Am Aw
  [25, 33, 15, 90, 0, 0.04], [40, 26, -5, 140, 0.2, 0.09], [18, 31, 19, 430, 0.7, 0.13], [44, 22, -7, 370, 0.4, 0.22], // BWh BWk BSh BSk
  [37, 25.5, 9, 600, -0.8, 0.22], [41, 19, 7, 850, -0.7, 0.3], [47, 14, 0, 900, -0.5, 0.35], // Csa Csb Csc
  [26, 27.5, 14, 1250, 0.8, 0.3], [18, 20, 12.5, 1150, 0.8, 0.34], [18, 13, 6, 900, 0.8, 0.35], // Cwa Cwb Cwc
  [34, 26.5, 6, 1200, 0.1, 0.31], [52, 17.8, 3.3, 830, 0.1, 0.42], [60, 11.5, 1, 1200, -0.2, 0.52], // Cfa Cfb Cfc
  [39, 25, -4, 500, -0.6, 0.24], [43, 20, -5, 600, -0.5, 0.27], [50, 14, -9, 550, -0.4, 0.3], [62, 14, -39, 250, 0, 0.3], // Dsa-d
  [40, 24.5, -8, 640, 0.85, 0.24], [48, 20, -20, 520, 0.8, 0.26], [54, 15.5, -26, 460, 0.75, 0.3], [63, 16, -41, 280, 0.6, 0.3], // Dwa-d
  [42, 24, -4, 960, 0.2, 0.31], [50, 19.6, -11.5, 920, 0.2, 0.34], [60, 15, -20, 520, 0.35, 0.36], [65, 15, -40, 300, 0.4, 0.33], // Dfa-d
  [70, 6, -24, 300, 0.3, 0.38], [75, -4, -30, 200, 0, 0.3], // ET EF
];
/** the warmest month's and the coldest's bounds that make the class what it is: [coldest at least, at most, warmest at least, at most] */
const bounds = (k: number): readonly [number, number, number, number] =>
  k <= 3 ? [18, 40, 18, 40] : k <= 7 ? [-30, 30, 10, 40] : k <= 16 ? [-3, 18, 10, 40] : k <= 28 ? [-60, -0.5, 10, 40] : [-60, 5, -30, 10];
/** How much of the land round plot (cx, cy) is desert or steppe, from the plots' classes. */
export function dryAround(classes: Uint8Array, cx: number, cy: number, W: number): number {
  let land = 0,
    dry = 0;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const k = classes[(cy + dy) * W + ((cx + dx + W) % W)];
      if (!k) continue;
      land++;
      if (k >= 4 && k <= 7) dry++;
    }
  return land ? dry / land : 0;
}
/** a degree of latitude, in degC of the coldest and the warmest month */
const COLDER = 0.95,
  COOLER = 0.27;

/** Do crops do well here most years? Played out over every climate, these two tell the places where all of them pay from
 *  the rest: a warm summer, and rain while it is warm. */
export function goodFarmClimate(p: FarmPlace): boolean {
  const warm = p.rain.filter((_, m) => p.temp[m] >= 10);
  return Math.max(...p.temp) >= 22 && warm.reduce((a, b) => a + b, 0) >= 60 * warm.length;
}

/** Why no farm can last here, null where one can. Too cold: under 1000 degree-days above 5 degC no crop makes up for a
 *  year's upkeep, on any plan. Too dry: in a desert, unless a pump can stand on its land (`pump`). */
export function farmFails(p: FarmPlace, pump: boolean): 'cold' | 'dry' | null {
  if (p.temp.reduce((n, t) => n + Math.max(0, t - 5) * FARM_MONTH, 0) < 1000) return 'cold';
  return !pump && p.rain.reduce((a, b) => a + b, 0) < 200 ? 'dry' : null;
}

/** `dry`: how much of the land around is desert or steppe (0-1): a wetter climate at its edge gets less rain. */
export function farmPlace(koppen: number, lat: number, lon: number, dry = 0): FarmPlace {
  const k = koppen >= 1 && koppen <= 30 ? koppen : 15,
    [at, hot, cold, year, summer, wet] = CLASS[k - 1],
    [c0, c1, h0, h1] = bounds(k),
    off = Math.abs(lat) - at,
    south = lat < 0;
  const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
  // (the warm Atlantic: Europe's winters are milder than its latitude, less so inland)
  const mild = k >= 17 && k <= 28 && lat > 43 && lon > -15 && lon < 65 ? Math.min(10, (65 - lon) / 5) : south && k >= 8 && k <= 16 ? 5 : 0;
  // (deserts and steppes stay hot well away from the equator)
  const arid = k >= 4 && k <= 7,
    [colder, cooler] = arid ? [0.6, 0.05] : [k <= 3 || k === 15 || k === 16 ? COLDER / 3 : COLDER, COOLER],
    drier = arid ? 1 : 1 - 0.65 * clamp(dry * 2.5, 0, 1);
  const warm = clamp(hot - off * cooler, h0, h1),
    cool = Math.min(warm, clamp(cold - off * colder + mild, c0, c1));
  const temp: number[] = [],
    rain: number[] = [];
  for (let m = 0; m < 12; m++) {
    // the warmest is late July (late January in the south)
    const s = (1 + Math.cos(((m - (south ? 0.2 : 6.2)) / 12) * 2 * Math.PI)) / 2;
    temp.push(Math.round((cool + (warm - cool) * s ** 0.9) * 10) / 10);
    rain.push(Math.round(((drier * year) / 12) * (1 + summer * (2 * s - 1))));
  }
  return { temp, rain, wet: Math.round(wet * drier ** 0.35 * 100) / 100, ...(south ? { south } : {}) };
}

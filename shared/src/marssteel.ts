// Steel made on Mars (docs/mars-colony.md, "Steel"): a soil mine's drum robots dig the ground, rich or poor in iron, a
// train takes the soil to a smelter, and one takes its steel to the base's freight station and dry stores
// (marsfreight.ts). The smelter bakes the oxygen out of the soil: into the base's tanks, and a little water is lost. The
// first steel is melted by the workshop out of an iron meteorite that a rover finds and brings: that unlocks the two
// (marsmilestone.ts STEEL_MILESTONE). Pure: the server keeps what each holds. Every number a default to confirm.
import { MARS_H, MARS_PLOT, MARS_W, groundAt, landable, offMap, reachable, tileHash, wrapX, type Heights, type Reach } from './marsground.ts';
import { AHEAD } from './rovervm.ts';
import { IRON_ROWS } from './marsironmap.ts';

// ---- the iron in the ground ----

const COLS = IRON_ROWS[0].length,
  ROWS = IRON_ROWS.length;
const cell = (cx: number, cy: number): number => 10 + (IRON_ROWS[Math.max(0, Math.min(ROWS - 1, cy))].charCodeAt(((cx % COLS) + COLS) % COLS) - 33) / 9;
/** The iron in the ground on tile (x, y), weight percent: 10.6 to 19.3 as Mars Odyssey measured it, smooth between. */
export function ironAt(x: number, y: number): number {
  const u = ((wrapX(x) + 0.5) / MARS_W) * COLS - 0.5,
    v = ((y + 0.5) / MARS_H) * ROWS - 0.5;
  const cx = Math.floor(u),
    cy = Math.floor(v),
    a = u - cx,
    b = v - cy;
  return (cell(cx, cy) * (1 - a) + cell(cx + 1, cy) * a) * (1 - b) + (cell(cx, cy + 1) * (1 - a) + cell(cx + 1, cy + 1) * a) * b;
}
/** All of Mars' ground together. */
export const IRON_MEAN = 14.5;
/** What a mine at (x, y) digs, of what one on average ground does. */
export const ironShare = (x: number, y: number): number => ironAt(x, y) / IRON_MEAN;

// ---- the mine and the smelter ----

/** A soil mine with all its workers, on average ground: tonnes of soil a day, and what its heap holds. */
export const SOIL_MINE = { day: 60, holds: 60 } as const;
/** A smelter with all its workers: tonnes of soil a day; the soil and steel it holds; for each tonne of soil, the steel it
 *  makes (tonnes), the oxygen (kg) and the water lost (kg). */
export const SMELTER = { day: 60, soil: 60, steel: 10, yield: 0.1, oxygen: 40, water: 5 } as const;
export const STEEL_WORKS = ['soilmine', 'smelter'] as const;
export type SteelWork = (typeof STEEL_WORKS)[number];
export const isSteelWork = (id: unknown): id is SteelWork => id === 'soilmine' || id === 'smelter';
/** What a mine or smelter holds, tonnes. */
export interface Works {
  soil: number;
  steel: number;
}
const EPS = 1e-6;
const tidy = (t: number): number => (t < EPS ? 0 : Math.round(t * 1e9) / 1e9);
export const works = (soil = 0, steel = 0): Works => ({ soil: tidy(soil), steel: tidy(steel) });
/** What it can hold of each. */
export const worksHold = (id: SteelWork): Works => (id === 'soilmine' ? { soil: SOIL_MINE.holds, steel: 0 } : { soil: SMELTER.soil, steel: SMELTER.steel });
/** A saved one's, whatever is in the save. */
export function cleanWorks(id: SteelWork, v: unknown): Works {
  const has = (v ?? {}) as Partial<Works>,
    most = worksHold(id);
  const amount = (k: 'soil' | 'steel'): number => Math.max(0, Math.min(most[k], Number(has[k]) || 0));
  return works(amount('soil'), amount('steel'));
}

/** A mine's heap after `hours` with `staff` (0..1) of its workers, on ground with `iron` (ironShare). */
export const dig = (w: Works, iron: number, staff: number, hours: number): Works =>
  works(Math.min(Math.max(w.soil, SOIL_MINE.holds), w.soil + (SOIL_MINE.day * iron * staff * hours) / 24), w.steel);
/** A smelter after `hours` with `staff` of its workers and `water` (kg) to use: what it holds, the oxygen it made and the
 *  water it used, kg. */
export function smelt(w: Works, staff: number, hours: number, water: number): { works: Works; oxygen: number; water: number } {
  const t = Math.max(0, Math.min((SMELTER.day * staff * hours) / 24, w.soil, (SMELTER.steel - w.steel) / SMELTER.yield, water / SMELTER.water));
  return { works: works(w.soil - t, w.steel + t * SMELTER.yield), oxygen: t * SMELTER.oxygen, water: t * SMELTER.water };
}
/** Why it has nothing to do (it draws no power then): its heap or its steel full, no soil, no water; null: it works. A
 *  smelter waits for soil enough for `hours` at work: what a train brings little of, it doesn't burn all day on. */
export function worksWait(id: SteelWork, w: Works, water: number, hours: number): 'full' | 'soil' | 'water' | null {
  if (id === 'soilmine') return w.soil >= SOIL_MINE.holds - EPS ? 'full' : null;
  if (w.steel >= SMELTER.steel - EPS) return 'full';
  const some = (SMELTER.day * hours) / 24;
  return w.soil < some - EPS ? 'soil' : water < some * SMELTER.water ? 'water' : null;
}

// ---- the iron meteorite ----

/** What the workshop makes of the meteorite: tonnes of steel, in so many hours at work. */
export const METEORITE = { steel: 1, hours: 4 } as const;
/** What a rover's arm holds that is no module. */
export type MeteoriteId = 'meteorite';
/** From the edges of its base's plot, tiles, both ways: out past a corner, beyond the plots next to it. */
const METEOR_FAR = [6, 24] as const;
/** Where the iron meteorite of the base on plot (cx, cy) lies: the same for everyone, clear ground a rover can get to from
 *  `home`, past a corner of the plot (never in a plot beside it), where `free` says. Null: nowhere (never seen). */
export function meteoriteSpot(
  h: Heights,
  { cx, cy }: { cx: number; cy: number },
  home: { x: number; y: number },
  free: (x: number, y: number) => boolean,
): { x: number; y: number } | null {
  const x0 = cx * MARS_PLOT,
    y0 = cy * MARS_PLOT;
  const pick = (from: number, to: number, reach: Reach | null): { x: number; y: number } | null => {
    let best: { x: number; y: number } | null = null,
      low = Infinity;
    for (let j = from; j <= to; j++)
      for (let i = from; i <= to; i++)
        for (const [px, y] of [
          [x0 - i, y0 - j],
          [x0 + MARS_PLOT - 1 + i, y0 - j],
          [x0 - i, y0 + MARS_PLOT - 1 + j],
          [x0 + MARS_PLOT - 1 + i, y0 + MARS_PLOT - 1 + j],
        ]) {
          const x = wrapX(px),
            n = tileHash(x, y, 29);
          if (n >= low || offMap(y) || (reach && !reach.has(x, y)) || groundAt(h, x, y) !== AHEAD.clear || !landable(h, x, y) || !free(x, y)) continue;
          [best, low] = [{ x, y }, n];
        }
    return best;
  };
  const reach = reachable(h, home.x, home.y);
  // (cliffs all round: nearer or farther, and at last wherever it is clear)
  return pick(...METEOR_FAR, reach) ?? pick(1, 40, reach) ?? pick(1, 40, null);
}

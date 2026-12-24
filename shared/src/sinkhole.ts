// Sinkholes (Disaster.Sinkhole; the server's disasters.ts): the ground opens under one building of a city's dense
// downtown and swallows it, and for a few steps the hole takes what lies beside it. It stays until the mayor fills it in
// with the bulldozer, a tile at a time (build.ts bulldoze). The game doesn't know how old a building is, so a city's
// "old downtown" is where its dense homes and shops stand closest together.
import { CZB, HOSPITALBASE, INDBASE, LOMASK, RZB, comZonePop, resZonePop } from './tiles.ts';
import { TICK_MS } from './constants.ts';

/** Filling in one tile of a sinkhole costs this; null: it can't be filled, the hole is there for good. */
export const SINKHOLE_FILL_COST: number | null = 500;
/** The hole takes tiles round the building in its first steps, each tile beside it with this chance, at most so many. */
export const SINKHOLE_WIDER_STEPS = 6;
export const SINKHOLE_SPREAD_P = 0.3;
export const SINKHOLE_WIDER_MAX = 12;
/** How long it is listed among the disasters on the go (ms). */
export const SINKHOLE_MS = (SINKHOLE_WIDER_STEPS + 2) * TICK_MS;
/** Only buildings at least this dense (0..1 of the densest of their kind) are swallowed. */
export const SINKHOLE_MIN_DENSITY = 0.6;
/** The blocks around that count towards how likely a building is to go: squares of this many tiles, its own and the 8 round it. */
const BLOCK = 8;

/** How dense the homes or shops with this centre tile are, 0..1 (0 for anything else, or an empty zone). */
export function downtownDensity(v: number): number {
  const id = v & LOMASK;
  if (id >= RZB && id < HOSPITALBASE) return resZonePop(id) / 40;
  if (id >= CZB && id < INDBASE) return comZonePop(id) / 5;
  return 0;
}

/** Of the zone centres `centres` (tile indices on a map `W` wide): the buildings a sinkhole can take, each weighing as
 *  much as the homes and shops round it are dense. */
export function sinkholeSites(centres: readonly number[], W: number, tileAt: (i: number) => number): { i: number; weight: number }[] {
  const blocks = new Map<number, number>();
  const block = (i: number, dx = 0, dy = 0): number => (Math.floor(Math.floor(i / W) / BLOCK) + dy) * W + Math.floor((i % W) / BLOCK) + dx;
  const dense: number[] = [];
  for (const i of centres) {
    const d = downtownDensity(tileAt(i));
    if (!d) continue;
    blocks.set(block(i), (blocks.get(block(i)) ?? 0) + d);
    if (d >= SINKHOLE_MIN_DENSITY) dense.push(i);
  }
  return dense.map((i) => {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += blocks.get(block(i, dx, dy)) ?? 0;
    return { i, weight: sum * sum }; // (squared: the heart of the city, seldom a lone tower)
  });
}

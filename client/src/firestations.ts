// What a city's fire stations look like after its Venus landers (shared/src/tiles.ts fireStationKind): each lander that
// has done its work builds them up, in every mayor's city. The tiles stay what they are; only their pictures change, by
// the city's fire level (ClaimInfo fireLevel). The last one's has an antenna with a red light, which blinks at night.
import { FIRESTBASE, copy, fireBoons, fireStationKind } from '@globalcity/shared';

/** The antenna's light (px from the station's top left: art/prototype/venus/firestation/steps.py). */
export const ANTENNA_PX = { x: 20, y: 2 };
/** It flashes this often, for this long (ms): by the clock, so all see the same. */
const BLINK_MS = 2000,
  FLASH_MS = 650;
export const ANTENNA_RGB = 0xff3c28;
/** Is the light on at `now`, and how long till it changes (ms)? */
export const antennaBlink = (now: number): { on: boolean; next: number } => {
  const t = now % BLINK_MS;
  return t < FLASH_MS ? { on: true, next: FLASH_MS - t } : { on: false, next: BLINK_MS - t };
};

/** The fire stations in a plot: which of its tiles they are, and the fire level they were drawn with. */
export class StationTiles {
  readonly at = new Set<number>();
  drawn = 0;
  /** Tile `idx` is `v`, a fire station's: what to draw there for a city at this fire level. */
  put(idx: number, v: number, level: number): number {
    if (!this.at.size) this.drawn = level;
    this.at.add(idx);
    return fireStationKind(v, this.drawn);
  }
  /** Tile `idx` isn't one (any more). */
  drop(idx: number): void {
    if (this.at.size) this.at.delete(idx);
  }
  /** Has its city another level (or another mayor) since they were drawn? They are to be drawn again then. */
  changed(level: number): boolean {
    if (!this.at.size || this.drawn === level) return false;
    this.drawn = level;
    return true;
  }
  /** The stations whose top left tile is here. */
  *corners(tiles: Uint32Array): Generator<number> {
    for (const i of this.at) if (fireStationKind(tiles[i], 0) === FIRESTBASE) yield i;
  }
}

/** A fire station's card: what its city's landers brought, a line each (`on`: at work now; the others are headings, or
 *  wait for the station's power). None at level 0. */
export function fireStationRows(level: number, powered: boolean): { text: string; on: boolean }[] {
  const { station, city } = fireBoons(level),
    { whenPowered, wholeCity } = copy.venus.station;
  return [
    ...(station.length && !powered ? [{ text: whenPowered, on: false }] : []),
    ...station.map((text) => ({ text, on: powered })),
    ...(city.length ? [{ text: wholeCity, on: false }] : []),
    ...city.map((text) => ({ text, on: true })),
  ];
}

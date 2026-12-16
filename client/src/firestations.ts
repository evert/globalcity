// What a city's fire stations look like after its Venus landers (shared/src/tiles.ts fireStationKind): each lander that
// has done its work builds them up (the first three), in every mayor's city. The tiles stay what they are; only their pictures change, by
// the city's fire level (ClaimInfo fireLevel).
import { copy, fireBoons, fireStationKind } from '@globalcity/shared';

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
}

/** A fire station's card: what its city's landers brought, a line each (`on`: at work now; without power
 *  they wait for it, under a heading). None at level 0. */
export function fireStationRows(level: number, powered: boolean): { text: string; on: boolean }[] {
  const boons = fireBoons(level).map((text) => ({ text, on: powered }));
  return boons.length && !powered ? [{ text: copy.venus.station.whenPowered, on: false }, ...boons] : boons;
}

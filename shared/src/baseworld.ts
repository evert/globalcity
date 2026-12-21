// One base engine for every world (docs/base-engine.md). A base on the Moon and one on Mars are the same thing: modules
// from lunar.ts placed in the world's custom-building layer, power cable on its tiles, life stepped by lunarlife.ts.
// What differs between the worlds is here, as parameters: which modules a world has and how they differ there, the sun,
// whether a base runs with no crew, what the crew must keep to fly home. The Moon's numbers are the defaults: a world
// that leaves a field out has the Moon's.
import { lunarSurface } from './sun.ts';
import type { ModuleDef, ModuleId } from './lunar.ts';
import type { FlareWorld } from './flares.ts';

/** A world with bases. */
export type BaseWorldId = 'moon' | 'mars';

export interface BaseWorld {
  id: BaseWorldId;
  /** how a module differs here from MODULES (lunar.ts): footprint, draw, workers, night setting */
  defs: Partial<Record<ModuleId, Partial<ModuleDef>>>;
  /** the sun at (lat, lon) at `ms`: 0 (night) to 1 (overhead). The Moon's is on or off */
  sun(lat: number, lon: number, ms: number): number;
  /** a base with no crew stands still (the Moon's standby); false: what needs no crew runs on */
  standby: boolean;
  /** whose solar storms hit it (flares.ts) */
  storms: FlareWorld;
}

/** The Moon: every number as it was. */
export const MOON_BASE: BaseWorld = {
  id: 'moon',
  defs: {},
  sun: (lat, lon, ms) => (lunarSurface(lat, lon, ms).sunUp ? 1 : 0),
  standby: true,
  storms: 'earth',
};

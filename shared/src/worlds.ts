// The worlds one game holds: the Earth, where the cities are, and the others (the Moon, Mars, Venus). One server
// process runs the game on every world it has a generated landscape for (data/world-<id>; server/src/index.ts), each
// with its own size and map, all from one save (docs/one-simulation.md). A client shows one at a time (?world=moon in
// its address; the Earth without) and changes with `watch`; the welcome tells it which worlds there are.
//
// A new world: its id here (WorldId, WORLD_IDS, WORLD_NAMES), and its generated landscape in data/world-<id> (or the
// <ID>_DIR setting).

import { copy } from './copy/index.ts';

export type WorldId = 'earth' | 'moon' | 'mars' | 'venus';
/** Every world, the Earth first. */
export const WORLD_IDS: readonly WorldId[] = ['earth', 'moon', 'mars', 'venus'];
export const isWorldId = (v: unknown): v is WorldId => (WORLD_IDS as readonly unknown[]).includes(v);
/** What players see a world called. */
export const WORLD_NAMES: Record<WorldId, string> = {
  earth: copy.worlds.worldNames.earth,
  moon: copy.worlds.worldNames.moon,
  mars: copy.worlds.worldNames.mars,
  venus: copy.worlds.worldNames.venus,
};

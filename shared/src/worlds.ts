// The worlds one game holds: the Earth, where the cities are, and the others (the Moon, Mars). One server process runs
// the game on every world it has a generated landscape for (data/world-<id>; server/src/index.ts), each with its own
// size and map, all from one save (docs/one-simulation.md). A client page shows one world (?world=moon in its address; the Earth without); the welcome
// tells it which worlds the server has.
//
// A new world: its id here (WorldId, WORLD_IDS, WORLD_NAMES), and its generated landscape in data/world-<id> (or the
// <ID>_DIR setting).

export type WorldId = 'earth' | 'moon' | 'mars';
/** Every world, the Earth (the front: the one whose network layer takes every socket) first. */
export const WORLD_IDS: readonly WorldId[] = ['earth', 'moon', 'mars'];
export const isWorldId = (v: unknown): v is WorldId => (WORLD_IDS as readonly unknown[]).includes(v);
/** What players see a world called. */
export const WORLD_NAMES: Record<WorldId, string> = { earth: 'Earth', moon: 'Moon', mars: 'Mars' };

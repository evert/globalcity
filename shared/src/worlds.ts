// The worlds one game holds: the Earth, where the cities are, and the others (the Moon, Mars). One server process runs a
// game for each world it has a generated landscape for (data/world-<id>; server/src/index.ts), all from one save (so
// a mission can one day go from one to the other); each has its own size, map, mayors and simulation. The Earth is
// always played; another world only while the server's PLAY_WORLDS names it (server/src/config.ts), else it can
// only be looked at. A client page shows one world (?world=moon in its address; the Earth without); the welcome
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

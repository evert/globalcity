// The worlds one game holds: the Earth, where the cities are, and the Moon. One server process runs them all from
// one save (so a mission can one day go from one to the other); each has its own generated landscape
// (data/world-*), size and map. A client page shows one world (?world=moon in its address; the Earth without).
// The Moon can only be looked at for now: nobody has a mayor there yet.

// Mars (tools/src/gen-mars.ts, data/world-mars) has its landscape, ground and sun, but no server holds it yet:
// WORLD_IDS and isWorldId are the worlds a server serves, and Mars joins them when it is wired in.

export type WorldId = 'earth' | 'moon' | 'mars';
export const WORLD_IDS: readonly WorldId[] = ['earth', 'moon'];
export const isWorldId = (v: unknown): v is WorldId => v === 'earth' || v === 'moon';
/** What players see a world called. */
export const WORLD_NAMES: Record<WorldId, string> = { earth: 'Earth', moon: 'Moon', mars: 'Mars' };

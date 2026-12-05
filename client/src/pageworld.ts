// The world this page shows (worlds.ts): ?world=moon or ?world=mars in the address; the Earth without. A page shows
// one world, and going to another is going to its page (worldUrl). Away from the Earth: no weather, that world's sun,
// its own surface row, and the player is a visitor unless the server plays that world (PLAY_WORLDS,
// server/src/config.ts).
import { isWorldId, type WorldId } from '@globalcity/shared';

export const PAGE_WORLD: WorldId = ((): WorldId => {
  const w = new URLSearchParams(location.search).get('world');
  return isWorldId(w) ? w : 'earth';
})();
/** This page shows the Moon. */
export const ON_MOON = PAGE_WORLD === 'moon';
/** This page shows Mars. */
export const ON_MARS = PAGE_WORLD === 'mars';
/** This page shows the Earth (real weather, sea level, timezones). */
export const ON_EARTH = PAGE_WORLD === 'earth';
/** The address of a world's page. */
export const worldUrl = (w: WorldId): string => (w === 'earth' ? '/' : `/?world=${w}`);
/** Where a world's map images are (the Earth's at /map, another's at /map/<world>). */
export const mapBase = (w: WorldId = PAGE_WORLD): string => (w === 'earth' ? '/map' : `/map/${w}`);

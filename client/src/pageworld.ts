// The world this page shows (worlds.ts): ?world=moon in the address; the Earth without. A page shows one world, and
// going to another is going to its page (worldUrl). On the Moon: no weather, the lunar sun, no air around the globe,
// and the player is a visitor unless the server plays the Moon (PLAY_WORLDS, server/src/config.ts).
import { isWorldId, type WorldId } from '@globalcity/shared';

export const PAGE_WORLD: WorldId = ((): WorldId => {
  const w = new URLSearchParams(location.search).get('world');
  return isWorldId(w) ? w : 'earth';
})();
/** This page shows the Moon. */
export const ON_MOON = PAGE_WORLD === 'moon';
/** The address of a world's page. */
export const worldUrl = (w: WorldId): string => (w === 'earth' ? '/' : `/?world=${w}`);
/** Where a world's map images are (the Earth's at /map, another's at /map/<world>). */
export const mapBase = (w: WorldId = PAGE_WORLD): string => (w === 'earth' ? '/map' : `/map/${w}`);

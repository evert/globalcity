// The world this page shows (worlds.ts): ?world=moon or ?world=mars in the address; the Earth without. The page moves
// between the worlds without loading again (main.ts: flying to another world in space is going there), so these are
// live: setPageWorld changes them all. Away from the Earth: no weather, that world's sun, its own surface row, and the
// player is a visitor unless the server plays that world (PLAY_WORLDS, server/src/config.ts).
import { isWorldId, type WorldId } from '@globalcity/shared';

/** The world in an address's query (?world=...), the Earth without. */
export const worldOf = (search: string): WorldId => {
  const w = new URLSearchParams(search).get('world');
  return isWorldId(w) ? w : 'earth';
};

export let PAGE_WORLD: WorldId = worldOf(location.search);
/** This page shows the Moon. */
export let ON_MOON = PAGE_WORLD === 'moon';
/** This page shows Mars. */
export let ON_MARS = PAGE_WORLD === 'mars';
/** This page shows the Earth (real weather, sea level, timezones). */
export let ON_EARTH = PAGE_WORLD === 'earth';

/** The page now shows world `w` (main.ts, as it moves there). */
export function setPageWorld(w: WorldId): void {
  PAGE_WORLD = w;
  ON_MOON = w === 'moon';
  ON_MARS = w === 'mars';
  ON_EARTH = w === 'earth';
}

/** The address of a world's page. */
export const worldUrl = (w: WorldId): string => (w === 'earth' ? '/' : `/?world=${w}`);
/** Where a world's map images are (the Earth's at /map, another's at /map/<world>). */
export const mapBase = (w: WorldId = PAGE_WORLD): string => (w === 'earth' ? '/map' : `/map/${w}`);

/** A place on a world's flat map to arrive at: its tile, and the zoom. */
export type WorldSpot = { x: number; y: number; zoom: number };
/** Go to another world in this page (main.ts sets how: flying there in space); a plain click on a world's link.
 *  `home`: straight there, no flight, to my own place on it (my base on the Moon, my city on the Earth); `at`: straight
 *  there, to that place (a city in the World panel, a fire in mine, from another world's page). */
let goer: ((w: WorldId, home: boolean, at?: WorldSpot) => void) | null = null;
export function setWorldGoer(f: (w: WorldId, home: boolean, at?: WorldSpot) => void): void {
  goer = f;
}
export function goToWorld(w: WorldId, home = false, at?: WorldSpot): void {
  if (goer) goer(w, home, at);
  else location.href = `${worldUrl(w)}${at ? `#x=${Math.round(at.x)}&y=${Math.round(at.y)}&z=${at.zoom}` : ''}`;
}
/** A link to a world's page that goes there in this page (a middle click or a new tab still opens its address). */
export function worldLink(a: HTMLAnchorElement, w: WorldId): HTMLAnchorElement {
  a.href = worldUrl(w);
  a.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    goToWorld(w);
  });
  return a;
}

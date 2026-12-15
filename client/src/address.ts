// The page's address: the world on the screen (?world=moon; the Earth without) and, in the hash, where the view is.
// And the links to other worlds and places, which go there in this page.
import { BODY, isWorldId, type BodyId, type WorldId } from '@globalcity/shared';

/** The world in an address's query (?world=...), the Earth without. */
export const worldOf = (search: string): WorldId => {
  const w = new URLSearchParams(search).get('world');
  return isWorldId(w) ? w : 'earth';
};

/** Where the view is, in the address's hash: the flat map's camera (#x=4207&y=855&z=1: tile coords of the view's
 *  middle and the zoom), or the space view's (#globe&x=..&y=..&z=..: this world's tile below the camera and the flat
 *  map's zoom of the same scale; #globe=jupiter: turning round another body). */
export type HashView = { kind: 'flat' | 'globe'; x: number; y: number; z: number } | { kind: 'body'; id: BodyId };

export function readHash(hash = location.hash): HashView | null {
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  const body = q.get('globe');
  if (body && body in BODY) return { kind: 'body', id: body as BodyId };
  const x = Number(q.get('x')),
    y = Number(q.get('y')),
    z = Number(q.get('z'));
  if (!q.has('x') || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || z <= 0) return null;
  return { kind: q.has('globe') ? 'globe' : 'flat', x, y, z };
}

/** The hash for the view now ('' for none: the whole flat map; null: leave it as it is). `world`: the one on the
 *  screen; `globe`: the space view, while it is open. */
export function hashFor(
  world: WorldId,
  cam: { x: number; y: number; zoom: number },
  globe: { focusBody(): BodyId | null; viewReport(): { x: number; y: number; zoom: number } } | null,
): string | null {
  if (globe) {
    const f = globe.focusBody();
    if (f === world) {
      const v = globe.viewReport();
      return `#globe&x=${Math.round(v.x)}&y=${Math.round(v.y)}&z=${+v.zoom.toPrecision(3)}`;
    }
    // (following a lander, flying, or at another world the page is about to move to: as it was)
    if (!f || isWorldId(f)) return null;
    return `#globe=${f}`;
  }
  if (cam.zoom < 0.125) return '';
  return `#x=${Math.round(cam.x)}&y=${Math.round(cam.y)}&z=${+cam.zoom.toFixed(4)}`;
}

/** The address of world `w` with this hash: its ?world=... (none for the Earth), the rest of the query as it was
 *  (?perf...). */
export function addressOf(w: WorldId, hash: string, at: { pathname: string; search: string } = location): string {
  const q = new URLSearchParams(at.search);
  if (w === 'earth') q.delete('world');
  else q.set('world', w);
  const search = q.toString();
  return `${at.pathname}${search ? `?${search.replace(/=(?=&|$)/g, '')}` : ''}${hash}`;
}

/** The address of a world's page. */
export const worldUrl = (w: WorldId): string => (w === 'earth' ? '/' : `/?world=${w}`);
/** Where a world's map images are (the Earth's at /map, another's at /map/<world>). */
export const mapBase = (w: WorldId): string => (w === 'earth' ? '/map' : `/map/${w}`);

/** A place on a world's flat map to arrive at: its tile, and the zoom. */
export type WorldSpot = { x: number; y: number; zoom: number };
/** Go to another world in this page (main.ts sets how: flying there in space); a plain click on a world's link.
 *  `home`: straight there, no flight through space, to my own place on it (my base on the Moon, my city on the Earth);
 *  `at`: straight there, to that place (a city in the World panel, a fire in mine). On the screen already: the flat map
 *  flies there. */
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

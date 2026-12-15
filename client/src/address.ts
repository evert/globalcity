// The page's address: the world on the screen (?world=moon; the Earth without) and, in the hash, where the view is.
import { BODY, isWorldId, type BodyId, type WorldId } from '@globalcity/shared';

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

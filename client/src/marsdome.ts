// A Mars dome as the map draws it (shared dome.ts; art/prototype/mars/dome.py): its floor is the building's own image,
// and over it go, in order, the square in the middle, its rooms, the glass and the ports. While its mayor edits it the
// glass is left out.
import { DOMES, ROOMS, moduleKind, roomAt, type DomeId, type DomeRoom } from '@globalcity/shared';

/** The room the pictures leave round a footprint, tiles: things stand up-right past it (dome.py LEFT, TOP, RIGHT, BOTTOM). */
const PAD = { left: 0.5, top: 2, right: 2, bottom: 0.5 };

/** The domes by the kind of building they are on the map. */
export const DOME_KINDS: ReadonlyMap<string, DomeId> = new Map((Object.keys(DOMES) as DomeId[]).map((id) => [moduleKind(id), id]));

/** One picture (an image in buildings/), and where it goes, in tiles from the dome's top-left. */
export interface DomeLayer {
  image: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export const roomImage = (id: DomeRoom['id']): string => `mars_room_${id}`;
/** A picture over a footprint of w x h at (x, y). */
const over = (image: string, x: number, y: number, w: number, h: number): DomeLayer => ({
  image,
  x: x - PAD.left,
  y: y - PAD.top,
  w: w + PAD.left + PAD.right,
  h: h + PAD.top + PAD.bottom,
});
export const roomLayer = (r: DomeRoom): DomeLayer => over(roomImage(r.id), r.x, r.y, ROOMS[r.id].w, ROOMS[r.id].h);

/** What goes over a dome's floor, back to front; `glass` false: it is being edited. */
export function domeLayers(id: DomeId, rooms: readonly DomeRoom[], glass: boolean): DomeLayer[] {
  const { size } = DOMES[id],
    mid = Math.floor(size / 2);
  const all = (part: string): DomeLayer => over(`mars_${id}-${part}`, 0, 0, size, size);
  // (a room further south stands before one north of it; of two in a row, the west one)
  const south = (r: DomeRoom): number => r.y + ROOMS[r.id].h;
  return [
    ...(roomAt(rooms, mid, mid) ? [] : [all('square')]),
    ...[...rooms].sort((a, b) => south(a) - south(b) || b.x - a.x).map(roomLayer),
    ...(glass ? [all('glass')] : []),
    all('gates'),
  ];
}
/** Every picture a dome can take: to load. */
export const DOME_IMAGES: readonly string[] = [
  ...(Object.keys(DOMES) as DomeId[]).flatMap((id) => ['square', 'glass', 'gates'].map((p) => `mars_${id}-${p}`)),
  ...(Object.keys(ROOMS) as DomeRoom['id'][]).map(roomImage),
];

// A Mars dome as the map draws it (shared dome.ts; art/prototype/mars/dome.py): its floor is the building's own image,
// and over it go, in order, the ports at the back (north, east), the square in the middle, its rooms, the glass and the
// ports in front. While its mayor edits it the glass is left out.
import { DOMES, ROOMS, moduleKind, type DomeId, type DomeRoom } from '@globalcity/shared';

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
/** The looks quarters have (the user, Dec 25), told by the column they stand in, so all see the same: a full dome has every one. */
const QUARTERS_LOOKS = 3;
const lookImage = (id: DomeRoom['id'], n: number): string => `mars_room_${id}${n ? `-${n + 1}` : ''}`;
/** Room `id`'s picture; x: its west column on the map (none: as its icon has it). */
export const roomImage = (id: DomeRoom['id'], x = 0): string => lookImage(id, id === 'quarters' ? x % QUARTERS_LOOKS : 0);
/** A picture over a footprint of w x h at (x, y). */
const over = (image: string, x: number, y: number, w: number, h: number): DomeLayer => ({
  image,
  x: x - PAD.left,
  y: y - PAD.top,
  w: w + PAD.left + PAD.right,
  h: h + PAD.top + PAD.bottom,
});
/** Room `r` of the dome at `at`. */
export const roomLayer = (r: DomeRoom, at = { x: 0 }): DomeLayer => over(roomImage(r.id, at.x + r.x), r.x, r.y, ROOMS[r.id].w, ROOMS[r.id].h);

/** What goes over a dome's floor, back to front; `glass` false: it is being edited. `piped`: the
 *  gates a pipe goes in at (shared marspipe.ts SIDES' order). `at`: where it stands. */
export function domeLayers(id: DomeId, rooms: readonly DomeRoom[], glass: boolean, piped: readonly number[] = [], at = { x: 0 }): DomeLayer[] {
  const { size } = DOMES[id];
  const all = (part: string): DomeLayer => over(`mars_${id}-${part}`, 0, 0, size, size);
  // (a room further south stands before one north of it; of two in a row, the west one)
  const south = (r: DomeRoom): number => r.y + ROOMS[r.id].h;
  // (as the gates: those at the north and the east stand behind)
  const ports = (sides: number[]): DomeLayer[] => sides.filter((q) => piped.includes(q)).map((q) => all(`port-${'nesw'[q]}`));
  return [
    ...ports([0, 1]),
    all('back'),
    all('square'),
    ...[...rooms].sort((a, b) => south(a) - south(b) || b.x - a.x).map((r) => roomLayer(r, at)),
    ...(glass ? [all('glass')] : []),
    all('front'),
    ...ports([2, 3]),
  ];
}
/** Has a dome's picture lights at night (a -night.png)? Not its ports, nor the 7x7's square. */
export const domeLit = (image: string): boolean => !/-port-.$|^mars_dome7-square$/.test(image);
/** A dome being built (art/prototype/mars/dome_build.py): a row of frames on the same canvas, those of its steel, then
 *  those of its glass. */
const BUILD = { steel: 8, glass: 7 };
const FRAMES = BUILD.steel + BUILD.glass;
/** Its frame with `done` tonnes made of its recipe's steel and glass. */
export function domeStage(done: number, need: { steel: number; glass: number }): number {
  if (done < need.steel - 1e-6) return Math.floor((done / need.steel) * BUILD.steel);
  return BUILD.steel + Math.min(BUILD.glass - 1, Math.floor(((done - need.steel + 1e-6) / need.glass) * BUILD.glass));
}
export const domeBuild = (id: DomeId): DomeLayer & { frames: number } => ({
  ...over(`mars_${id}-build`, 0, 0, DOMES[id].size, DOMES[id].size),
  frames: FRAMES,
});

/** Every picture a dome can take: to load. */
export const DOME_IMAGES: readonly string[] = [
  ...(Object.keys(DOMES) as DomeId[]).flatMap((id) =>
    ['square', 'glass', 'back', 'front', 'build', 'port-n', 'port-e', 'port-s', 'port-w'].map((p) => `mars_${id}-${p}`),
  ),
  ...(Object.keys(ROOMS) as DomeRoom['id'][]).flatMap((id) => Array.from({ length: id === 'quarters' ? QUARTERS_LOOKS : 1 }, (_, n) => lookImage(id, n))),
];

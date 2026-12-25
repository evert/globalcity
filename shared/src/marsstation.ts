// Mars' freight stations (docs/mars-colony.md, "Trains"): a closed hall, five tiles long and two deep, the track through
// its outer row and out of both its ends. Against a gate of a dome, turned to suit, it is that dome's station; anywhere
// else it is the base's, its loading dock on its south side. A soil mine and a smelter have such a hall of their own,
// in their tiles (DOCKS). Pure: where one goes, and the track in it.
import { DOMES, isDomeId } from './dome.ts';
import type { SteelWork } from './marssteel.ts';
import { MODULES, STATION_SIDES, isStationKind, moduleOfKind, stationKind, type StationSide } from './lunar.ts';
import { portTiles } from './marspipe.ts';

const LONG = 5,
  DEEP = 2;
/** Tiles of a station: the base's (no `side`), or a dome's at that gate. */
export const stationSize = (side?: StationSide): { w: number; h: number } => (side === 'e' || side === 'w' ? { w: DEEP, h: LONG } : { w: LONG, h: DEEP });
/** The gate a station kind stands at; undefined: the base's. */
export const stationSide = (kind: string): StationSide | undefined => STATION_SIDES.find((s) => stationKind(s) === kind);

/** Where a station's train stops, from its top-left: the middle tile of the track through it. (The base's track is on its
 *  north side.) */
export function stationStop(side?: StationSide): { x: number; y: number } {
  const mid = LONG >> 1;
  return side === 'w' ? { x: 0, y: mid } : side === 'e' ? { x: DEEP - 1, y: mid } : { x: mid, y: side === 's' ? DEEP - 1 : 0 };
}
/** Does its track go east-west? */
export const stationFlat = (side?: StationSide): boolean => side !== 'e' && side !== 'w';

/** The hall over the track through a building: the track goes through all its tiles in row `at` from its top-left, west to east
 *  (`flat`), or in that column, north to south; the hall covers it `from` .. `to`, and a train stops on tile `stop` along it. */
export interface Hall {
  flat: boolean;
  at: number;
  from: number;
  to: number;
  stop: number;
}
/** The loading docks of what makes steel, as their pictures have them (art/prototype/mars/iron.py): the mine's along its
 *  south row, whatever its size, over the middle three tiles; the smelter's down its east column, over all four. */
const dock = (id: SteelWork): Hall => {
  const { w, h } = MODULES[id];
  if (id === 'smelter') return { flat: false, at: w - 1, from: 0, to: h, stop: h >> 1 };
  const from = (w - 3) >> 1;
  return { flat: true, at: h - 1, from, to: from + 3, stop: w >> 1 };
};
export const DOCKS: Readonly<Record<SteelWork, Hall>> = { soilmine: dock('soilmine'), smelter: dock('smelter') };
/** The hall of a placed building of `kind`: a freight station, or a dock (`works`: whose); null: it has none. */
export function hallOf(kind: string): (Hall & { works?: SteelWork }) | null {
  const id = moduleOfKind(kind);
  if (id === 'soilmine' || id === 'smelter') return { ...DOCKS[id], works: id };
  if (!isStationKind(kind)) return null;
  const side = stationSide(kind),
    flat = stationFlat(side),
    s = stationStop(side);
  return { flat, at: flat ? s.y : s.x, from: 0, to: LONG, stop: flat ? s.x : s.y };
}

/** The top-left tile of the station at gate `side` of the dome (size across) at (x, y). */
export function gateStation(size: number, x: number, y: number, side: StationSide): { x: number; y: number } {
  const a = (size - LONG) / 2;
  return { n: { x: x + a, y: y - DEEP }, e: { x: x + size, y: y + a }, s: { x: x + a, y: y + size }, w: { x: x - DEEP, y: y + a } }[side];
}

type Placed = { kind: string; x: number; y: number };
type At = { at(x: number, y: number): Placed | undefined };
/** The top-left tile of the dome that station `b` stands at; null: it is the base's, or its dome is gone. */
export function stationDome(buildings: At, b: Placed): { x: number; y: number } | null {
  const side = stationSide(b.kind);
  if (!side) return null;
  const { w, h } = stationSize(side);
  const at = buildings.at(side === 'w' ? b.x + w : side === 'e' ? b.x - 1 : b.x, side === 'n' ? b.y + h : side === 's' ? b.y - 1 : b.y),
    id = at && moduleOfKind(at.kind);
  if (!at || !isDomeId(id)) return null;
  const g = gateStation(DOMES[id].size, at.x, at.y, side);
  return g.x === b.x && g.y === b.y ? { x: at.x, y: at.y } : null;
}

/** The track inside a station or a dock on tile (x, y): which way it goes; undefined: none there. */
export function hallTrack(buildings: At, x: number, y: number): 'ew' | 'ns' | undefined {
  const b = buildings.at(x, y);
  const h = b && hallOf(b.kind);
  if (!h) return undefined;
  return h.flat ? (y === b.y + h.at ? 'ew' : undefined) : x === b.x + h.at ? 'ns' : undefined;
}

/** Where a freight station goes for a pointer at tile (x, y): at the nearest gate of the dome under or beside it that has
 *  none (`taken`: is there a station, or the outline of one, on a tile?), else null: the base's, where it is clicked. */
export function gateAt(
  domes: readonly { id: string; x: number; y: number }[],
  x: number,
  y: number,
  taken: (x: number, y: number) => boolean,
): { side: StationSide; x: number; y: number; port: { x: number; y: number } } | null {
  let best: ReturnType<typeof gateAt> = null,
    near = Infinity;
  for (const d of domes) {
    if (!isDomeId(d.id)) continue;
    const { size } = DOMES[d.id],
      inside = x >= d.x && y >= d.y && x < d.x + size && y < d.y + size;
    portTiles(d.id, d.x, d.y).forEach((port, i) => {
      const side = STATION_SIDES[i],
        o = gateStation(size, d.x, d.y, side),
        { w, h } = stationSize(side);
      // (a tile round it too)
      if (!inside && !(x >= o.x - 1 && y >= o.y - 1 && x <= o.x + w && y <= o.y + h)) return;
      const far = Math.hypot(x - port.x, y - port.y);
      if (far < near && !taken(port.x, port.y)) [best, near] = [{ side, ...o, port }, far];
    });
  }
  return best;
}

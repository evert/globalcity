// Domes on Mars (docs/mars-colony.md, stage 5): round, in fixed sizes. A dome is one building on the map; the rooms its
// mayor has built inside stand on its spots, round the square or park in the middle, and are a list the dome keeps (DomeRoom, tiles from its top-left),
// so the map knows only the dome and a room can't outlive it. Pure: what fits where, what the rooms hold and use; how a dome lives is domelife.ts. Every
// number a default to confirm.
import { CREW_FOOD_KG_DAY } from './lunarlife.ts';

export type DomeId = 'dome7' | 'dome11';
export type RoomId = 'quarters' | 'greenhouse';
export interface DomeDef {
  id: DomeId;
  /** tiles across */
  size: number;
  /** where its rooms go: the top-left tiles of its 2x2 spots, from its own */
  spots: readonly { x: number; y: number }[];
  /** its air when full, and its own stores, kg (domelife.ts) */
  holds: Record<'air' | 'water' | 'food', number>;
}
export interface RoomDef {
  id: RoomId;
  w: number;
  h: number;
  kw: number;
  beds: number;
  workers: number;
  /** what it makes and takes a day with all its workers, kg */
  food: number;
  air: number;
  water: number;
}
/** A room in a dome: its top-left tile, from the dome's. */
export interface DomeRoom {
  id: RoomId;
  x: number;
  y: number;
}

export const DOMES: Record<DomeId, DomeDef> = {
  dome7: {
    id: 'dome7',
    size: 7,
    spots: [
      { x: 2, y: 1 },
      { x: 4, y: 2 },
      { x: 1, y: 3 },
      { x: 3, y: 4 },
    ],
    holds: { air: 5_000, water: 3_000, food: 1_000 },
  },
  // (the 3x3 in the middle, from (4, 4), is its park, for a building to come; a straight walk from each gate to it)
  dome11: {
    id: 'dome11',
    size: 11,
    spots: [
      { x: 3, y: 1 },
      { x: 6, y: 2 },
      { x: 2, y: 3 },
      { x: 8, y: 3 },
      { x: 1, y: 6 },
      { x: 7, y: 6 },
      { x: 3, y: 7 },
      { x: 6, y: 8 },
    ],
    holds: { air: 8_000, water: 6_000, food: 2_000 },
  },
};
/** People a greenhouse grows food for, fully staffed. */
export const GREENHOUSE_FEEDS = 24;
export const ROOMS: Record<RoomId, RoomDef> = {
  quarters: { id: 'quarters', w: 2, h: 2, kw: 3, beds: 24, workers: 0, food: 0, air: 0, water: 0 },
  greenhouse: {
    id: 'greenhouse',
    w: 2,
    h: 2,
    kw: 4,
    beds: 0,
    workers: 2,
    food: GREENHOUSE_FEEDS * CREW_FOOD_KG_DAY,
    air: 14,
    water: 30,
  },
};
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];
export const isDomeId = (v: unknown): v is DomeId => typeof v === 'string' && Object.hasOwn(DOMES, v);
export const isRoomId = (v: unknown): v is RoomId => typeof v === 'string' && Object.hasOwn(ROOMS, v);
/** Domes a base may have, all sizes together. */
export const DOMES_MAX = 4;

const hits = (r: DomeRoom, x: number, y: number): boolean => x >= r.x && y >= r.y && x < r.x + ROOMS[r.id].w && y < r.y + ROOMS[r.id].h;
/** The room on tile (x, y), if any. */
export const roomAt = (rooms: readonly DomeRoom[], x: number, y: number): DomeRoom | undefined => rooms.find((r) => hits(r, x, y));

/** Why an `id` can't stand with its top-left on tile (x, y): not one of the dome's spots, or a room is on it; null: it can. */
export function cantRoom(dome: DomeId, rooms: readonly DomeRoom[], id: RoomId, x: number, y: number): 'edge' | 'taken' | null {
  if (!DOMES[dome].spots.some((s) => s.x === x && s.y === y)) return 'edge';
  const { w, h } = ROOMS[id];
  return rooms.some((r) => x < r.x + ROOMS[r.id].w && r.x < x + w && y < r.y + ROOMS[r.id].h && r.y < y + h) ? 'taken' : null;
}
/** The spot an `id` goes to by a click on tile (x, y) of the dome: the nearest free one; null: none, or that tile has a room. */
export function roomSpot(dome: DomeId, rooms: readonly DomeRoom[], id: RoomId, x: number, y: number): { x: number; y: number } | null {
  if (roomAt(rooms, x, y)) return null;
  const { w, h } = ROOMS[id],
    far = (s: { x: number; y: number }): number => Math.hypot(s.x + (w - 1) / 2 - x, s.y + (h - 1) / 2 - y);
  const free = DOMES[dome].spots.filter((s) => !cantRoom(dome, rooms, id, s.x, s.y));
  return free.length ? free.reduce((a, b) => (far(b) < far(a) ? b : a)) : null;
}
/** Is there room anywhere for an `id`? */
export const roomFits = (dome: DomeId, rooms: readonly DomeRoom[], id: RoomId): boolean => DOMES[dome].spots.some((s) => !cantRoom(dome, rooms, id, s.x, s.y));
/** The rooms of a save or a message: those that make sense, each where it can stand with those before it. */
export function cleanRooms(dome: DomeId, v: unknown): DomeRoom[] {
  const out: DomeRoom[] = [];
  if (Array.isArray(v))
    for (const r of v as Partial<DomeRoom>[]) if (r && isRoomId(r.id) && !cantRoom(dome, out, r.id, r.x!, r.y!)) out.push({ id: r.id, x: r.x!, y: r.y! });
  return out;
}

export const domeBeds = (rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].beds, 0);
export const domeJobs = (rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].workers, 0);
/** What its rooms draw, kW, on top of the dome's own (lunar.ts MODULES). */
export const roomsKw = (rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].kw, 0);

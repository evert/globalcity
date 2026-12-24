// Domes on Mars (docs/mars-colony.md, stage 5): round, in fixed sizes. A dome is one building on the map; the rooms its
// mayor puts up inside stand anywhere on its floor and are a list the dome keeps (DomeRoom, tiles from its top-left),
// so the map knows only the dome and a room can't outlive it. Pure: what fits where, what the rooms hold and use. Every
// number a default to confirm.
import { CREW_FOOD_KG_DAY, CREW_O2_KG_DAY, CREW_WATER_KG_DAY } from './lunarlife.ts';

export type DomeId = 'dome7';
export type RoomId = 'quarters' | 'greenhouse';
/** One material each, tonnes (as baseworld.ts recipes). */
export interface DomeCost {
  steel: number;
  glass: number;
}
export interface DomeDef {
  id: DomeId;
  /** tiles across */
  size: number;
  cost: DomeCost;
  /** its air and heat */
  kw: number;
}
export interface RoomDef {
  id: RoomId;
  w: number;
  h: number;
  cost: DomeCost;
  kw: number;
  beds: number;
  workers: number;
  /** what it makes and takes a day with all its workers, kg */
  food: number;
  oxygen: number;
  water: number;
}
/** A room in a dome: its top-left tile, from the dome's. */
export interface DomeRoom {
  id: RoomId;
  x: number;
  y: number;
}

export const DOMES: Record<DomeId, DomeDef> = {
  dome7: { id: 'dome7', size: 7, cost: { steel: 20, glass: 40 }, kw: 3 },
};
/** People a greenhouse grows food for, fully staffed. */
export const GREENHOUSE_FEEDS = 48;
export const ROOMS: Record<RoomId, RoomDef> = {
  quarters: { id: 'quarters', w: 2, h: 2, cost: { steel: 3, glass: 1 }, kw: 3, beds: 24, workers: 0, food: 0, oxygen: 0, water: 0 },
  greenhouse: {
    id: 'greenhouse',
    w: 4,
    h: 2,
    cost: { steel: 3, glass: 5 },
    kw: 8,
    beds: 0,
    workers: 4,
    food: GREENHOUSE_FEEDS * CREW_FOOD_KG_DAY,
    oxygen: 28,
    water: 60,
  },
};
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];
export const isDomeId = (v: unknown): v is DomeId => typeof v === 'string' && Object.hasOwn(DOMES, v);
export const isRoomId = (v: unknown): v is RoomId => typeof v === 'string' && Object.hasOwn(ROOMS, v);
/** Domes a base may have. */
export const DOMES_MAX = 4;

/** A tile's px, and how far in from the glass the floor keeps clear, px (art/prototype/mars/domes2.py usable). */
const T = 16,
  MARGIN = 5;
/** Is tile (x, y) of a dome `size` across floor to build on: all of it in from the glass? */
export function domeFloor(size: number, x: number, y: number): boolean {
  const c = (size * T) / 2,
    r = c - 1 - MARGIN;
  return [x, x + 1].every((i) => [y, y + 1].every((j) => Math.hypot(i * T - c, j * T - c) <= r));
}

const hits = (r: DomeRoom, x: number, y: number): boolean => x >= r.x && y >= r.y && x < r.x + ROOMS[r.id].w && y < r.y + ROOMS[r.id].h;
/** The room on tile (x, y), if any. */
export const roomAt = (rooms: readonly DomeRoom[], x: number, y: number): DomeRoom | undefined => rooms.find((r) => hits(r, x, y));

/** Why an `id` can't stand with its top-left on tile (x, y): off the floor, or on another room; null: it can. */
export function cantRoom(dome: DomeId, rooms: readonly DomeRoom[], id: RoomId, x: number, y: number): 'edge' | 'taken' | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'edge';
  const { w, h } = ROOMS[id];
  let taken = false;
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) {
      if (!domeFloor(DOMES[dome].size, i, j)) return 'edge';
      taken ||= !!roomAt(rooms, i, j);
    }
  return taken ? 'taken' : null;
}
/** Is there room anywhere for an `id`? */
export function roomFits(dome: DomeId, rooms: readonly DomeRoom[], id: RoomId): boolean {
  const { size } = DOMES[dome];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!cantRoom(dome, rooms, id, x, y)) return true;
  return false;
}
/** The rooms of a save or a message: those that make sense, each where it can stand with those before it. */
export function cleanRooms(dome: DomeId, v: unknown): DomeRoom[] {
  const out: DomeRoom[] = [];
  if (Array.isArray(v))
    for (const r of v as Partial<DomeRoom>[]) if (r && isRoomId(r.id) && !cantRoom(dome, out, r.id, r.x!, r.y!)) out.push({ id: r.id, x: r.x!, y: r.y! });
  return out;
}

export const domeBeds = (rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].beds, 0);
export const domeJobs = (rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].workers, 0);
/** What it draws, kW, its rooms' too. */
export const domeKw = (dome: DomeId, rooms: readonly DomeRoom[]): number => rooms.reduce((n, r) => n + ROOMS[r.id].kw, DOMES[dome].kw);

/** What a dome takes of each supply a day, kg (less than none: it gives), with `people` living there and `workers` in its
 *  greenhouses. Its own, apart from the base's: with trains (step 3) it comes out of the dome's store. */
export function domeUse(rooms: readonly DomeRoom[], people: number, workers: number): Record<'water' | 'oxygen' | 'food', number> {
  const jobs = domeJobs(rooms),
    at = jobs ? Math.min(1, workers / jobs) : 0;
  const made = (k: 'food' | 'oxygen' | 'water'): number => at * rooms.reduce((n, r) => n + ROOMS[r.id][k], 0);
  return {
    water: people * CREW_WATER_KG_DAY + made('water'),
    oxygen: people * CREW_O2_KG_DAY - made('oxygen'),
    food: people * CREW_FOOD_KG_DAY - made('food'),
  };
}

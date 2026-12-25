// What a farmer's page and the server tell each other (protocol.ts 'farm', 'myFarm', 'farmDay', 'farmShow'). Places are
// the map's tiles.
import type { AnimalId, CropId, FarmPlaced, FarmStep } from './farmcrops.ts';
import { FARM_W, LOTS_X, LOT_H, LOT_W, type FarmPlace, type FarmState } from './farm.ts';

/** what the farm's map can show instead of itself */
export const FARM_VIEWS = ['farm', 'ground', 'water', 'food', 'pests'] as const;
export type FarmView = (typeof FARM_VIEWS)[number];

export type FarmOp =
  /** start my farm on the plot of tile (x, y) */
  | { op: 'found'; x: number; y: number }
  /** a box of land: a new field or pasture, or more of field `into` */
  | { op: 'field'; x0: number; y0: number; x1: number; y1: number; into?: number; pasture?: boolean }
  | { op: 'unfield'; x0: number; y0: number; x1: number; y1: number }
  /** a field's years, and which this one is */
  | { op: 'plan'; id: number; plan: FarmStep[]; at: number }
  | { op: 'cut'; id: number }
  | { op: 'lot'; lot: number }
  | { op: 'place'; kind: FarmPlaced; x: number; y: number }
  | { op: 'tractor' }
  /** buy `n` animals, or sell them (negative) */
  | { op: 'herd'; animal: AnimalId; n: number }
  | { op: 'sell'; crop: CropId; tonnes: number }
  | { op: 'auto'; crop: CropId; on: boolean }
  | { op: 'view'; view: FarmView }
  | { op: 'leave' }
  /** my city's offer for the farm on plot (cx, cy); taking it back */
  | { op: 'offer'; cx: number; cy: number; price: number }
  | { op: 'withdraw'; cx: number; cy: number }
  /** my answer, as the farmer, to city `from`'s offer */
  | { op: 'answer'; from: string; price: number; yes: boolean };

export interface FarmOffer {
  /** the mayor's id */
  from: string;
  city: string;
  price: number;
}
export interface MyFarm {
  cx: number;
  cy: number;
  place: FarmPlace;
  /** (its chance seed left out) */
  s: FarmState;
  /** the field on each tile of its lots, lot by lot, base64 */
  field: string;
  offers: FarmOffer[];
}
/** The parts of a farm's state that go by the day. */
export type FarmDay = Pick<FarmState, 'day' | 'money' | 'temp' | 'week' | 'rain' | 'snow' | 'stock' | 'market' | 'level' | 'sold'> & {
  /** each herd: how well fed, its price (FarmHerd.market), the pasture it is on */
  herds: [number, number, number][];
  /** each field: its id, tiles sown, and the mean growth (of pasture: its grass), health, water (share of what its ground holds), food (share) */
  fields: [number, number, number, number, number, number][];
  /** with a view open: its value on each tile of my lots, 0-255, lot by lot, base64 */
  view?: string;
};
/** A farm on the map: its snow and rain (its own weather, not the real), hail today, and its tractors' way today (FarmTractor
 *  trail, on the map's tiles), sent as they change. */
export interface FarmShow {
  cx: number;
  cy: number;
  snow: boolean;
  rain: number;
  hail?: [number, number, number];
  tractors: { trail: [number, number, number][]; job: '' | 'sow' | 'cut' | 'haul' | 'home' }[];
  /** cows out on a pasture: a tile of it, how many to draw, and its size in tiles */
  cows?: [x: number, y: number, n: number, tiles: number];
}

/** The tiles of some lots, lot by lot, row by row: the order in which a farm's bytes are sent and saved. */
export function lotTiles(lots: readonly number[]): number[] {
  const out: number[] = [];
  for (const l of lots) {
    const at = Math.floor(l / LOTS_X) * LOT_H * FARM_W + (l % LOTS_X) * LOT_W;
    for (let y = 0; y < LOT_H; y++) for (let x = 0; x < LOT_W; x++) out.push(at + y * FARM_W + x);
  }
  return out;
}
export const bytes64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
};
export const from64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

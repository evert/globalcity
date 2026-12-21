// Goods: what a city keeps in stock, sells to the cities it is linked with (trade.ts) and packs on its rockets
// (lunar.ts Manifest). Helium 3 is the only one so far; another is a new entry in GOODS.
import { copy } from './copy/index.ts';
import { HE3_CITY_MAX_KG, fmtHe3 } from './helium3.ts';

export type GoodId = 'he3';
export interface GoodDef {
  id: GoodId;
  name: string;
  icon: string;
  /** the most a city keeps on the Earth, kg */
  cityMax: number;
  /** the most a base on another world holds, kg */
  baseMax: number;
  /** an amount of it, as shown */
  fmt: (kg: number) => string;
}
export const GOODS: Record<GoodId, GoodDef> = {
  he3: { id: 'he3', name: copy.market.goods.he3, icon: '⚛', cityMax: HE3_CITY_MAX_KG, baseMax: 25, fmt: fmtHe3 },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
export const isGoodId = (v: unknown): v is GoodId => typeof v === 'string' && Object.hasOwn(GOODS, v);

/** Goods held somewhere, kg of each (absent: none). */
export type GoodsStock = Partial<Record<GoodId, number>>;

/** `stock` with `kg` more of `id` (less, when negative: never below 0, and gone at next to nothing). */
export function addGood(stock: GoodsStock | undefined, id: GoodId, kg: number): GoodsStock {
  const out = { ...stock };
  const n = (out[id] ?? 0) + kg;
  if (n > 1e-9) out[id] = n;
  else delete out[id];
  return out;
}

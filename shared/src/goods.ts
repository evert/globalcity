// Goods: what a city keeps in stock, sells to the cities it is linked with (trade.ts) and packs on its rockets
// (lunar.ts Manifest). Another is a new entry in GOODS. Amounts called kg here and in trade.ts are in the good's own unit.
import { copy } from './copy/index.ts';
import { HE3_CITY_MAX_KG, fmtHe3 } from './helium3.ts';

export type GoodId = 'he3' | 'steel';
export interface GoodDef {
  id: GoodId;
  name: string;
  icon: string;
  unit: 'kg' | 't';
  /** the least one offers or buys, and the step */
  step: number;
  /** the most a city keeps on the Earth, and one with a container terminal */
  cityMax: number;
  terminalMax: number;
  /** the most a base on another world holds (0: it isn't taken there) */
  baseMax: number;
  /** an amount of it, as shown */
  fmt: (kg: number) => string;
}
export const GOODS: Record<GoodId, GoodDef> = {
  he3: { id: 'he3', name: copy.market.goods.he3, icon: '⚛', unit: 'kg', step: 0.1, cityMax: HE3_CITY_MAX_KG, terminalMax: 500, baseMax: 25, fmt: fmtHe3 },
  steel: {
    id: 'steel',
    name: copy.market.goods.steel,
    icon: '🔩',
    unit: 't',
    step: 1,
    cityMax: 500,
    terminalMax: 1500,
    baseMax: 0,
    fmt: (t) => `${Math.floor(t + 1e-6).toLocaleString('en-US')} t`,
  },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
/** Those that rockets carry to a base and home. */
export const SPACE_GOOD_IDS = GOOD_IDS.filter((id) => GOODS[id].baseMax > 0);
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

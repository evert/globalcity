// Goods: what a city keeps in stock, sells to the cities it is linked with (trade.ts) and packs on its rockets
// (lunar.ts Manifest), and what a base on another world holds. Another is a new entry in GOODS. Amounts called kg here
// and in trade.ts are in the good's own unit.
//
// Some are free on the Earth (water, oxygen, food): plenty everywhere, so no city keeps them, a launch packs them for
// nothing, and nobody sells them there. Off the Earth they are a base's supplies (lunarlife.ts LifeStocks), as
// hard to come by as anything else it has.
import { copy } from './copy/index.ts';
import { HE3_CITY_MAX_KG, fmtHe3 } from './helium3.ts';
import { STEEL_DAY_PER_IND } from './steel.ts';

/** Glass a city's industry makes, tonnes a real day for each unit of it (PlayerStats.indPop). */
export const GLASS_DAY_PER_IND = 0.01;

export type GoodId = 'he3' | 'steel' | 'glass' | 'hydrogen' | 'water' | 'oxygen' | 'food';
/** The materials a base's workshop makes modules of (workshop.ts), by the tonne. */
export type MaterialId = 'steel' | 'glass';
/** The goods a base lives on (lunarlife.ts LifeStocks): its crew and modules use them up. */
export type SupplyId = 'water' | 'oxygen' | 'food' | 'hydrogen';
export interface GoodDef {
  id: GoodId;
  name: string;
  icon: string;
  unit: 'kg' | 't';
  /** the least one offers or buys, and the step */
  step: number;
  /** plenty on the Earth: no city keeps it, a launch packs it for nothing, and it isn't sold there */
  free?: boolean;
  /** the most a city keeps on the Earth, and one with a container terminal (0 for a free one) */
  cityMax: number;
  terminalMax: number;
  /** a city's industry makes it: so much a real day for each unit of it (PlayerStats.indPop) */
  perInd?: number;
  /** what each city with a spaceport got of it, once, when launches came to use it (market.ts) */
  startWith?: number;
  /** the most a lander takes of it to a base (0: it isn't taken there), and the packing list's step */
  landerMax: number;
  packStep: number;
  /** the most a base holds of it, all told; absent: as much as its stores do (lunarlife.ts lifeCaps) */
  baseMax?: number;
  /** a base's supply: into its stocks as it lands (lunarlife.ts LifeStocks) */
  supply?: boolean;
  /** an amount of it, as shown */
  fmt: (kg: number) => string;
}
const fmtKg = (kg: number): string => `${Math.floor(kg + 1e-6).toLocaleString('en-US')} kg`;
/** Always by the tonne, so two amounts compare at a glance (Dec 24, the user): "0.5 t", "12.1 t", and "0.07 t" under 100 kg. */
const fmtT = (kg: number): string => {
  const step = kg < 100 - 1e-6 ? 10 : 100;
  return `${((Math.floor(kg / step + 1e-6) * step) / 1000).toLocaleString('en-US')} t`;
};
/** A supply free on the Earth: 100 kg of each a lander (Dec 14), so a base has to make its own soon. */
const freeSupply = (id: SupplyId, name: string, icon: string): GoodDef => ({
  id,
  name,
  icon,
  unit: 'kg',
  step: 1,
  free: true,
  cityMax: 0,
  terminalMax: 0,
  landerMax: 100,
  packStep: 100,
  supply: true,
  fmt: fmtKg,
});
export const GOODS: Record<GoodId, GoodDef> = {
  he3: {
    id: 'he3',
    name: copy.market.goods.he3,
    icon: '⚛',
    unit: 'kg',
    step: 0.1,
    cityMax: HE3_CITY_MAX_KG,
    terminalMax: 500,
    landerMax: 25,
    packStep: 5,
    baseMax: 25,
    fmt: fmtHe3,
  },
  steel: {
    id: 'steel',
    name: copy.market.goods.steel,
    icon: '🔩',
    unit: 't',
    step: 1,
    cityMax: 500,
    terminalMax: 1500,
    perInd: STEEL_DAY_PER_IND,
    startWith: 500,
    landerMax: 0,
    packStep: 0,
    fmt: (t) => `${Math.floor(t + 1e-6).toLocaleString('en-US')} t`,
  },
  // (Dec 22: made by industry as steel is, a tenth as much (Dec 23: half, till steel went up five times); for a Mars base's workshop, so only Mars's rockets take it:
  // baseworld.ts goodCaps)
  glass: {
    id: 'glass',
    name: copy.market.goods.glass,
    icon: '🪟',
    unit: 't',
    step: 1,
    cityMax: 250,
    terminalMax: 750,
    perInd: GLASS_DAY_PER_IND,
    landerMax: 0,
    packStep: 0,
    fmt: (t) => `${Math.floor(t + 1e-6).toLocaleString('en-US')} t`,
  },
  // (rocket fuel, fuel.ts, and for the fuel cells, which burn it with 8 times its weight of oxygen. Made by industry as
  // steel is: 24 t a day for each 1,000 of industry, so a city of a million makes about 3 full Moon landers' worth, as
  // of steel; it keeps two (Dec 23). Till rockets
  // burned it: 50 kg a day, 1 t kept)
  hydrogen: {
    id: 'hydrogen',
    name: copy.moonBuildings.supplies.hydrogen.name,
    icon: '🔋',
    unit: 'kg',
    step: 1,
    cityMax: 25_000,
    terminalMax: 50_000,
    perInd: 24,
    landerMax: 100,
    packStep: 100,
    supply: true,
    fmt: fmtT,
  },
  water: freeSupply('water', copy.moonBuildings.supplies.water.name, '💧'),
  oxygen: freeSupply('oxygen', copy.moonBuildings.supplies.oxygen.name, '🫧'),
  food: freeSupply('food', copy.moonBuildings.supplies.food.name, '🥫'),
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
/** Those kept, made and sold on the Earth (not free there). */
export const MARKET_GOOD_IDS = GOOD_IDS.filter((id) => !GOODS[id].free);
export const MATERIAL_IDS: readonly MaterialId[] = ['steel', 'glass'];
/** A base's supplies, in the packing list's order. */
export const SUPPLY_IDS = (['water', 'oxygen', 'food', 'hydrogen'] as const).filter((id) => GOODS[id].supply);
/** Those that rockets carry to a base: its supplies first. */
export const SPACE_GOOD_IDS: readonly GoodId[] = [...SUPPLY_IDS, ...GOOD_IDS.filter((id) => GOODS[id].landerMax > 0 && !GOODS[id].supply)];
/** Those a city's industry makes. */
export const MADE_GOOD_IDS = GOOD_IDS.filter((id) => (GOODS[id].perInd ?? 0) > 0);
export const isGoodId = (v: unknown): v is GoodId => typeof v === 'string' && Object.hasOwn(GOODS, v);
export const isMarketGood = (v: unknown): v is GoodId => isGoodId(v) && !GOODS[v].free;
export const isSupplyId = (v: unknown): v is SupplyId => isGoodId(v) && !!GOODS[v].supply;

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

/** What a city's industry makes of good `id` a real day. */
export const madeDay = (id: GoodId, industry: number): number => industry * (GOODS[id].perInd ?? 0);
/** A good a city makes, in its stats (PlayerStats.made): in stock and made a day, in whole units. */
export interface MadeStats {
  t: number;
  day: number;
}

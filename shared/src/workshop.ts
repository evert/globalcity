// A base's workshop (docs/mars-colony.md, stage 4): it builds modules and power cable on the spot out of steel and glass
// (baseworld.ts recipes), one at a time, in the order their outlines were placed (marsbase.ts MarsPlan `shop`). An
// outline takes its materials as it starts; one whose materials aren't all there holds up those after it. Pure: the
// server keeps the outlines (basecore.ts), and lunarlife.ts says how long the workshops ran.
import type { BaseWorld } from './baseworld.ts';
import { MATERIAL_IDS, addGood, type GoodsStock, type MaterialId } from './goods.ts';
import { ROOM_IDS, type RoomId } from './dome.ts';
import type { ModuleId } from './lunar.ts';

/** Tonnes a workshop makes an hour. */
export const SHOP_TONNES_H = 2;
/** Tiles of power cable, and of track, a base may have outlined (its modules: marsbase.ts PLANS_MAX). */
export const SHOP_CABLE_MAX = 100;

/** What a workshop makes: a module, a room inside a dome, or a tile of power cable or track. */
export type ShopId = ModuleId | RoomId | LineId;
/** Laid tile by tile. */
export type LineId = 'cable' | 'track';
export const isLineId = (id: ShopId): id is LineId => id === 'cable' || id === 'track';
/** Something for it to make. `done`: started, its materials taken: the tonnes of it made. */
export interface ShopItem {
  id: ShopId;
  done?: number;
}
type ShopWorld = Pick<BaseWorld, 'recipes'>;

/** What `world`'s workshops make, in its toolbar's order. */
export const shopMakes = (world: Pick<BaseWorld, 'recipes' | 'modules'>): ShopId[] => [...world.modules, ...ROOM_IDS, 'cable' as const, 'track' as const].filter((id) => world.recipes[id]);
export const isShopId = (v: unknown, world: Pick<BaseWorld, 'recipes' | 'modules'>): v is ShopId => (shopMakes(world) as unknown[]).includes(v);
/** What an `id` weighs: its materials, tonnes. */
export const shopTonnes = (id: ShopId, world: ShopWorld): number => MATERIAL_IDS.reduce((t, k) => t + (world.recipes[id]?.[k] ?? 0), 0);
/** Are the materials for an `id` in `goods`? */
export const shopHas = (id: ShopId, goods: GoodsStock | undefined, world: ShopWorld): boolean => {
  const need = world.recipes[id];
  return !!need && MATERIAL_IDS.every((k) => (goods?.[k] ?? 0) >= need[k] - 1e-9);
};
/** Is it made, all but set up (something stands in its way)? */
export const shopMade = (i: ShopItem, world: ShopWorld): boolean => i.done !== undefined && i.done >= shopTonnes(i.id, world) - 1e-6;
/** Has the workshop something to work on: the first in the queue not made started, or its materials there? */
export const shopBusy = (queue: readonly ShopItem[], goods: GoodsStock | undefined, world: ShopWorld): boolean => {
  const next = queue.find((i) => !shopMade(i, world));
  return !!next && (next.done !== undefined || shopHas(next.id, goods, world));
};

/** `goods` with an `id`'s materials taken (`sign` -1) or given back (1). */
export const shopTake = (id: ShopId, goods: GoodsStock | undefined, world: ShopWorld, sign: 1 | -1): GoodsStock =>
  MATERIAL_IDS.reduce<GoodsStock>((g, k) => addGood(g, k, sign * (world.recipes[id]?.[k] ?? 0)), { ...goods });

/** What of `goods` the queue leaves, once all of it is started; less than none: it is short of that much. */
export const shopLeft = (queue: readonly ShopItem[], goods: GoodsStock | undefined, world: ShopWorld): Record<MaterialId, number> => {
  const need = (k: MaterialId): number => queue.reduce((t, i) => t + (i.done === undefined ? (world.recipes[i.id]?.[k] ?? 0) : 0), 0);
  return Object.fromEntries(MATERIAL_IDS.map((k) => [k, Math.round(((goods?.[k] ?? 0) - need(k)) * 1e6) / 1e6])) as Record<MaterialId, number>;
};

/** The queue after `hours` of workshops at work (two at once: twice as many), what is made still in it (shopMade), and
 *  the materials left. */
export function shopWork<T extends ShopItem>(
  queue: readonly T[],
  goods: GoodsStock | undefined,
  hours: number,
  world: ShopWorld,
): { queue: T[]; goods: GoodsStock } {
  const q = queue.map((i) => ({ ...i }));
  let g: GoodsStock = { ...goods },
    left = hours * SHOP_TONNES_H;
  for (const item of q) {
    if (shopMade(item, world)) continue;
    if (left <= 1e-9) break;
    if (item.done === undefined) {
      if (!shopHas(item.id, g, world)) break;
      g = shopTake(item.id, g, world, -1);
      item.done = 0;
    }
    const all = shopTonnes(item.id, world),
      need = all - item.done;
    if (left < need - 1e-6) {
      item.done = Math.round((item.done + left) * 1e9) / 1e9; // (ten-minute steps add up to whole tonnes)
      break;
    }
    left -= need;
    item.done = all;
  }
  return { queue: q, goods: g };
}

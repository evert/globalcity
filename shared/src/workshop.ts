// A base's workshop (docs/mars-colony.md, stage 4): it makes modules and power cable out of steel and glass (baseworld.ts
// recipes), one at a time from the base's one queue: a module set down by it as a crate, cable to the base's stock. An item takes its materials as it starts; one whose
// materials aren't all there waits at the head of the queue. Pure: the server keeps the queue (basecore.ts), and
// lunarlife.ts says how long the workshops ran.
import type { BaseWorld } from './baseworld.ts';
import { MATERIAL_IDS, addGood, type GoodsStock } from './goods.ts';
import type { ModuleId } from './lunar.ts';

/** Tonnes a workshop makes an hour. */
export const SHOP_TONNES_H = 2;
/** The most items in a base's queue. */
export const SHOP_MAX = 8;

/** Tiles of power cable an item of it is. */
export const SHOP_CABLE = 20;

/** What a workshop makes: a module, or SHOP_CABLE tiles of power cable. */
export type ShopId = ModuleId | 'cable';
/** An item in the queue. `done`: started, its materials taken: the tonnes of it made. */
export interface ShopItem {
  id: ShopId;
  done?: number;
}
type ShopWorld = Pick<BaseWorld, 'recipes'>;

/** What `world`'s workshops make, in its toolbar's order. */
export const shopMakes = (world: Pick<BaseWorld, 'recipes' | 'modules'>): ShopId[] => [...world.modules, 'cable' as const].filter((id) => world.recipes[id]);
export const isShopId = (v: unknown, world: Pick<BaseWorld, 'recipes' | 'modules'>): v is ShopId => (shopMakes(world) as unknown[]).includes(v);
/** What an `id` weighs: its materials, tonnes. */
export const shopTonnes = (id: ShopId, world: ShopWorld): number => MATERIAL_IDS.reduce((t, k) => t + (world.recipes[id]?.[k] ?? 0), 0);
/** Are the materials for an `id` in `goods`? */
export const shopHas = (id: ShopId, goods: GoodsStock | undefined, world: ShopWorld): boolean => {
  const need = world.recipes[id];
  return !!need && MATERIAL_IDS.every((k) => (goods?.[k] ?? 0) >= need[k] - 1e-9);
};
/** Has the workshop something to work on: the head of the queue started, or its materials there? */
export const shopBusy = (queue: readonly ShopItem[] | undefined, goods: GoodsStock | undefined, world: ShopWorld): boolean =>
  !!queue?.length && (queue[0].done !== undefined || shopHas(queue[0].id, goods, world));

/** `goods` with an `id`'s materials taken (`sign` -1) or given back (1). */
export const shopTake = (id: ShopId, goods: GoodsStock | undefined, world: ShopWorld, sign: 1 | -1): GoodsStock =>
  MATERIAL_IDS.reduce<GoodsStock>((g, k) => addGood(g, k, sign * (world.recipes[id]?.[k] ?? 0)), { ...goods });

/** The queue after `hours` of workshops at work (two at once: twice as many): what is left of it, the materials left,
 *  and the modules made. */
export function shopWork(
  queue: readonly ShopItem[],
  goods: GoodsStock | undefined,
  hours: number,
  world: ShopWorld,
): { queue: ShopItem[]; goods: GoodsStock; made: ShopId[] } {
  const q = queue.map((i) => ({ ...i })),
    made: ShopId[] = [];
  let g: GoodsStock = { ...goods },
    left = hours * SHOP_TONNES_H;
  while (left > 1e-9 && shopBusy(q, g, world)) {
    const item = q[0];
    if (item.done === undefined) {
      g = shopTake(item.id, g, world, -1);
      item.done = 0;
    }
    const need = shopTonnes(item.id, world) - item.done;
    if (left < need - 1e-6) {
      item.done = Math.round((item.done + left) * 1e9) / 1e9; // (ten-minute steps add up to whole tonnes)
      break;
    }
    left -= need;
    made.push(item.id);
    q.shift();
  }
  return { queue: q, goods: g, made };
}

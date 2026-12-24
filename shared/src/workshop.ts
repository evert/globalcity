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
/** Tiles of power cable, of track and of pipe a base may have outlined (its modules: marsbase.ts PLANS_MAX). */
export const SHOP_CABLE_MAX = 100;

/** What a workshop makes: a module, a room inside a dome, or a tile of power cable, track or pipe. */
export type ShopId = ModuleId | RoomId | LineId;
/** Laid tile by tile. */
export type LineId = 'cable' | 'track' | 'pipe';
export const isLineId = (id: ShopId): id is LineId => id === 'cable' || id === 'track' || id === 'pipe';
/** Something for it to make. `done`: the tonnes of it made, of the materials that went in: its steel first, its glass
 *  last (Dec 24, the user). */
export interface ShopItem {
  id: ShopId;
  done?: number;
}
type ShopWorld = Pick<BaseWorld, 'recipes'>;

/** What `world`'s workshops make, in its toolbar's order. */
export const shopMakes = (world: Pick<BaseWorld, 'recipes' | 'modules'>): ShopId[] =>
  [...world.modules, ...ROOM_IDS, 'cable' as const, 'track' as const, 'pipe' as const].filter((id) => world.recipes[id]);
export const isShopId = (v: unknown, world: Pick<BaseWorld, 'recipes' | 'modules'>): v is ShopId => (shopMakes(world) as unknown[]).includes(v);
/** What an `id` weighs: its materials, tonnes. */
export const shopTonnes = (id: ShopId, world: ShopWorld): number => MATERIAL_IDS.reduce((t, k) => t + (world.recipes[id]?.[k] ?? 0), 0);
/** Is it made, all but set up (something stands in its way)? */
export const shopMade = (i: ShopItem, world: ShopWorld): boolean => i.done !== undefined && i.done >= shopTonnes(i.id, world) - 1e-6;
/** The materials in an `id` with `done` tonnes made: steel first, then glass (MATERIAL_IDS' order). */
export const shopIn = (id: ShopId, done: number | undefined, world: ShopWorld): Record<MaterialId, number> => {
  let left = done ?? 0;
  return Object.fromEntries(
    MATERIAL_IDS.map((k) => {
      const t = Math.min(left, world.recipes[id]?.[k] ?? 0);
      left -= t;
      return [k, t];
    }),
  ) as Record<MaterialId, number>;
};
/** The materials `i` still takes. */
export const shopNeeds = (i: ShopItem, world: ShopWorld): Record<MaterialId, number> => {
  const has = shopIn(i.id, i.done, world);
  return Object.fromEntries(MATERIAL_IDS.map((k) => [k, (world.recipes[i.id]?.[k] ?? 0) - has[k]])) as Record<MaterialId, number>;
};
/** How far `goods` take each of the queue, those before it served first: the tonnes more of it they make, and the
 *  material it then waits for (null: it can be finished). */
export const shopAhead = (queue: readonly ShopItem[], goods: GoodsStock | undefined, world: ShopWorld): { can: number; waits: MaterialId | null }[] => {
  const g = { ...goods };
  return queue.map((i) => {
    const needs = shopNeeds(i, world);
    let can = 0;
    for (const k of MATERIAL_IDS) {
      const t = Math.min(needs[k], g[k] ?? 0);
      can += t;
      g[k] = (g[k] ?? 0) - t;
      if (t < needs[k] - 1e-6) return { can: can > 1e-6 ? can : 0, waits: k };
    }
    return { can, waits: null };
  });
};
/** Has the workshop something to work on: any of the queue its materials take further? */
export const shopBusy = (queue: readonly ShopItem[], goods: GoodsStock | undefined, world: ShopWorld): boolean =>
  shopAhead(queue, goods, world).some((a, i) => a.can > 0 && !shopMade(queue[i], world));

/** `goods` with the materials in `i` given back. */
export const shopBack = (i: ShopItem, goods: GoodsStock | undefined, world: ShopWorld): GoodsStock => {
  const has = shopIn(i.id, i.done, world);
  return MATERIAL_IDS.reduce<GoodsStock>((g, k) => addGood(g, k, has[k]), { ...goods });
};
/** `goods` with an `id`'s materials taken (`sign` -1) or given back (1). */
export const shopTake = (id: ShopId, goods: GoodsStock | undefined, world: ShopWorld, sign: 1 | -1): GoodsStock =>
  MATERIAL_IDS.reduce<GoodsStock>((g, k) => addGood(g, k, sign * (world.recipes[id]?.[k] ?? 0)), { ...goods });

/** What of `goods` the queue leaves, once all of it is made; less than none: it is short of that much. */
export const shopLeft = (queue: readonly ShopItem[], goods: GoodsStock | undefined, world: ShopWorld): Record<MaterialId, number> => {
  const needs = queue.map((i) => shopNeeds(i, world));
  return Object.fromEntries(MATERIAL_IDS.map((k) => [k, Math.round(((goods?.[k] ?? 0) - needs.reduce((t, n) => t + n[k], 0)) * 1e6) / 1e6])) as Record<
    MaterialId,
    number
  >;
};

/** The queue after `hours` of workshops at work (two at once: twice as many), what is made still in it (shopMade), and
 *  the materials left. One out of a material waits as far as it got, and the next is worked on (Dec 24, the user). */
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
    if (left <= 1e-9) break;
    if (shopMade(item, world)) continue;
    const [{ can }] = shopAhead([item], g, world);
    if (can <= 0) continue;
    const was = shopIn(item.id, item.done, world),
      all = shopTonnes(item.id, world),
      made = (item.done ?? 0) + Math.min(can, left);
    left -= Math.min(can, left);
    item.done = made > all - 1e-6 ? all : Math.round(made * 1e9) / 1e9; // (ten-minute steps add up to whole tonnes)
    const now = shopIn(item.id, item.done, world);
    for (const k of MATERIAL_IDS) g = addGood(g, k, was[k] - now[k]);
  }
  return { queue: q, goods: g };
}

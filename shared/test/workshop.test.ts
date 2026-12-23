// The workshop (workshop.ts): what a base's workshop makes out of steel and glass, and how fast.
import { describe, expect, it } from 'vitest';
import {
  CABLE,
  GOODS,
  MARS_BASE,
  MARS_CREW_CARGO,
  MATERIAL_IDS,
  MODULE_IDS,
  MOON_BASE,
  SHOP_CABLE,
  SHOP_TONNES_H,
  checkManifest,
  cleanManifest,
  defOf,
  isShopId,
  madeDay,
  manifestTonnes,
  moduleKw,
  moduleMinWorkers,
  shopBusy,
  shopMakes,
  shopTonnes,
  shopWork,
  type ShopItem,
} from '../src/index.ts';

const W = MARS_BASE;
const work = (queue: ShopItem[], goods: Record<string, number>, hours: number) => shopWork(queue, goods, hours, W);

describe('the workshop’s recipes', () => {
  it('weigh what they make: every module a rocket brings but the lander, and cable', () => {
    for (const id of shopMakes(W)) expect(shopTonnes(id, W), id).toBeCloseTo(id === 'cable' ? SHOP_CABLE * CABLE.tonnesPerTile : defOf(id, W).tonnes, 9);
    const modules = W.modules.filter((id) => defOf(id, W).packable && id !== 'lander');
    expect(shopMakes(W)).toEqual([...modules, 'cable']);
    expect(isShopId('rover', W)).toBe(false);
    expect(isShopId('canister', W)).toBe(false);
    for (const id of MATERIAL_IDS) expect(shopMakes(W).some((m) => W.recipes[m]![id] > 0)).toBe(true);
  });
  it('are Mars’s only: no workshop, and nothing made, on the Moon', () => {
    expect(shopMakes(MOON_BASE)).toEqual([]);
    expect(MODULE_IDS).not.toContain('workshop');
    expect(MOON_BASE.modules).not.toContain('workshop');
  });
});

describe('the workshop as a module', () => {
  it('is 4x4 and 12 t, runs with 2 workers on 30 kW, and is shut down first', () => {
    const d = defOf('workshop', W);
    expect([d.w, d.h, d.tonnes, d.workers, moduleMinWorkers('workshop', W), moduleKw('workshop', 2, W)]).toEqual([4, 4, 12, 2, 2, 30]);
    expect(W.shedOrder[0]).toBe('workshop');
  });
  it('and its materials fly by the whole tonne, within the rocket’s payload', () => {
    expect(manifestTonnes({ steel: 7, glass: 3, water: 1000 }, 0, W)).toBeCloseTo(11, 9);
    expect(checkManifest({ steel: 18, workshop: 1 }, 0, undefined, W)).toBeNull();
    expect(checkManifest({ steel: 19, workshop: 1 }, 0, undefined, W)).not.toBeNull();
    expect(checkManifest({ steel: W.payloadT + 1 }, 0, undefined, W)).not.toBeNull();
    expect(checkManifest({ glass: MARS_CREW_CARGO.payloadT + 1 }, 0, undefined, MARS_CREW_CARGO)).not.toBeNull();
    expect(cleanManifest({ steel: 2.5, glass: 4 }, W)).toEqual({ glass: 4 });
    expect(cleanManifest({ steel: 2, glass: 4 }, MOON_BASE)).toBeNull();
  });
});

describe('glass', () => {
  it('is made by industry, half as much as steel', () => {
    expect(madeDay('glass', 1000)).toBe(10);
    expect(madeDay('glass', 1000)).toBe(madeDay('steel', 1000) / 2);
    expect([GOODS.glass.cityMax, GOODS.glass.terminalMax, GOODS.glass.startWith]).toEqual([250, 750, undefined]);
  });
});

describe('the queue', () => {
  it('takes an item’s materials as it starts, and makes SHOP_TONNES_H an hour', () => {
    const r = work([{ id: 'habitat' }, { id: 'solar' }], { steel: 10, glass: 1 }, 1);
    expect(r).toEqual({ queue: [{ id: 'habitat', done: SHOP_TONNES_H }, { id: 'solar' }], goods: { steel: 1 }, made: [] });
    // half an hour for the cable
    expect(work([{ id: 'cable' }], { steel: 1 }, 0.5)).toEqual({ queue: [], goods: {}, made: ['cable'] });
    expect(work([{ id: 'cable' }], { steel: 1 }, 0.4).made).toEqual([]);
  });
  it('goes on to the next, and stops at one whose materials aren’t all there', () => {
    const r = work([{ id: 'solar' }, { id: 'solar' }, { id: 'store' }], { steel: 9, glass: 1.5 }, 100);
    expect(r.made).toEqual(['solar']);
    expect(r.queue).toEqual([{ id: 'solar' }, { id: 'store' }]);
    expect(r.goods).toEqual({ steel: 8.5, glass: 0.5 });
    expect(shopBusy(r.queue, r.goods, W)).toBe(false);
    expect(shopBusy([{ id: 'solar', done: 0 }], {}, W), 'started: its materials are in it').toBe(true);
    expect(shopBusy(undefined, { steel: 9 }, W)).toBe(false);
  });
  it('loses nothing over many small steps', () => {
    let q: ShopItem[] = [{ id: 'tank' }, { id: 'solar' }, { id: 'lab' }],
      goods: Record<string, number> = { steel: 9, glass: 2 };
    const made: string[] = [];
    for (let i = 0; i < 6 * 5.5; i++) {
      const r = work(q, goods, 1 / 6);
      q = r.queue;
      goods = r.goods;
      made.push(...r.made);
    }
    expect(made).toEqual(['tank', 'solar', 'lab']);
    expect(Object.values(goods).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
  });
});
